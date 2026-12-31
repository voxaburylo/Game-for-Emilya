'use strict';
// Части города — парки, рынок, улица заведений — каждая в своём файле:
//   CityParts.add('season',kit=>({update,obstacles,pick,dispose}));
// Часть строится, когда герой подходит к её участку (cityLots в city-east.js), и освобождает
// видеопамять, когда он уходит. kit.root — своя группа в координатах мира.
const CityParts=(()=>{
    const makers=new Map();
    return {add(id,create){makers.set(id,create);},makers};
})();
// Столб или балка между камерой и жителем целиком становятся полупрозрачными — то же правило, что у
// деревьев (treeFade в walk.js). low, high — концы вещи в её координатах; вещи только пачкой (InstancedMesh).
// sight — {target,room} из walk.js; без него (проверки) материал остаётся обычным.
function sightFade(material,low,high,sight,reach=.5){
    if(!sight)return material;
    const v=p=>`vec4(${p.map(n=>n.toFixed(3)).join()},1.)`,before=material.onBeforeCompile,key=low+':'+high+':'+reach;
    material.onBeforeCompile=(shader,renderer)=>{
        before?.call(material,shader,renderer);
        Object.assign(shader.uniforms,{sightTarget:sight.target,sightRoom:sight.room});
        shader.vertexShader='uniform vec3 sightTarget;varying float treeFade;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
            {
                vec3 low=(modelViewMatrix*instanceMatrix*${v(low)}).xyz,high=(modelViewMatrix*instanceMatrix*${v(high)}).xyz;
                vec2 a=low.xy/max(.3,-low.z),b=high.xy/max(.3,-high.z),s=-sightTarget.xy/max(.3,sightTarget.z),ab=b-a;
                float t=clamp(dot(s-a,ab)/max(1e-5,dot(ab,ab)),0.,1.),depth=-mix(low.z,high.z,t);
                float miss=length(s-a-ab*t)*max(.3,depth);
                treeFade=(1.-smoothstep(${(reach*.7).toFixed(3)},${(reach*1.25).toFixed(3)},miss))*smoothstep(.2,.8,sightTarget.z-depth);
            }`);
        shader.fragmentShader='uniform float sightRoom;varying float treeFade;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
            if(treeFade>.01&&fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<treeFade*(.8+9.*sightRoom))discard;`);
    };
    material.customProgramCacheKey=()=>'sight-fade:'+key+':'+before;
    return material;
}
function createCityParts(THREE,{scene,mobile,shared,lots=cityLots,makers=CityParts.makers,onChange,...kit}){
    const near=mobile?80:110,live=new Map(),failed=new Set();
    const gap=(l,p)=>Math.hypot(Math.max(Math.abs(p.x-l.x)-l.w/2,0),Math.max(Math.abs(p.z-l.z)-l.d/2,0));
    function open(id){
        const root=new THREE.Group();root.name='city-part-'+id;
        const part={root};
        live.set(id,part);
        try{Object.assign(part,makers.get(id)({THREE,root,lot:{id,...lots[id]},has:other=>makers.has(other),mobile,shared,...kit})||{});}
        // Ошибка в одной части не должна остановить всю игру.
        catch(e){console.error('city part '+id,e);failed.add(id);close(id);return;}
        // Новая часть попадает в сцену, когда видеокарта уже собрала её программы
        // (gpu-warm.js). Иначе кадр, где она впервые видна, замирал на планшете
        // до 1 с (чёрный ящик 22.12). Часть строится за 80–110 м, герой её ещё не видит.
        root.updateMatrixWorld(true);
        const show=()=>{if(live.get(id)===part&&!root.parent){scene.add(root);onChange?.();}};
        const prepare=globalThis.prepareForScreen;
        // part.ready — картинки части: пока их нет, поверхности чёрные. Ждём не дольше 8 с.
        const pictures=()=>part.ready&&Promise.race([part.ready,new Promise(r=>setTimeout(r,8000))]);
        if(typeof prepare==='function')Promise.resolve().then(pictures).then(()=>live.get(id)===part&&prepare(root)).catch(()=>{}).then(show);
        else show();
    }
    function close(id){
        const part=live.get(id);live.delete(id);
        try{part.dispose?.();}catch(e){console.error('city part '+id,e);}
        scene.remove(part.root);
        const maps=new Set(),materials=new Set();
        part.root.traverse(o=>{
            if(o.isInstancedMesh)o.dispose();
            if(o.geometry&&!shared.has(o.geometry))o.geometry.dispose();
            for(const m of [o.material].flat())if(m&&!shared.has(m))materials.add(m);
        });
        for(const m of materials){for(const v of Object.values(m))if(v?.isTexture&&!shared.has(v))maps.add(v);m.dispose();}
        for(const t of maps)t.dispose();
        onChange?.();
    }
    let opened=0,clock=()=>({minute:720,night:0,winter:false});
    // time: minute — минута игровых суток, night — сила ночного света 0…1, winter — зима ли.
    function update(dt,p){
        const time=clock();
        opened=Math.max(0,opened-dt);
        for(const [id,l] of Object.entries(lots)){
            if(!makers.has(id)||failed.has(id))continue;
            const d=gap(l,p),part=live.get(id);
            // Не больше одной новой части за раз: без рывка.
            // allow — работает ли сейчас эта территория, rush — идёт экран загрузки (zones.js): ждать незачем.
            const here=kit.allow?.(l)??true;
            if(!part&&here&&d<near&&(!opened||kit.rush?.())){open(id);opened=.6;}
            else if(part&&(d>near+30||!here))close(id);
        }
        for(const [id,part] of live)try{part.update?.(dt,p,time);}
            catch(e){console.error('city part '+id,e);failed.add(id);close(id);}
    }
    function pick(ray,limit=Infinity){
        let best=null;
        for(const part of live.values()){
            const hit=part.pick?.(ray,best?.distance??limit);
            if(hit&&hit.distance<=(best?.distance??limit))best=hit;
        }
        return best;
    }
    // То, что появляется позже города: житель, столкновения, тени людей, часы и погода (walk.js).
    // Всё, что должно стоять рядом, построено и показано.
    function ready(p){
        for(const part of live.values())if(!part.root.parent)return false;
        for(const [id,l] of Object.entries(lots))if(p&&makers.has(id)&&!failed.has(id)&&!live.has(id)&&gap(l,p)<near&&(kit.allow?.(l)??true))return false;
        return true;
    }
    function provide({time,...more}){if(time)clock=time;Object.assign(kit,more);}
    return {update,pick,live,provide,get ready(){return ready(kit.player?.position);},get obstacles(){return [...live.values()].flatMap(p=>p.obstacles||[]);},
        dispose(){for(const id of [...live.keys()])close(id);}};
}
