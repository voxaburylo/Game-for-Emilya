'use strict';
// Части города — парки, рынок, улица заведений — каждая в своём файле:
//   CityParts.add('season',kit=>({update,obstacles,pick,dispose}));
// Часть строится, когда герой подходит к её участку (cityLots в city-east.js), и освобождает
// видеопамять, когда он уходит. kit.root — своя группа в координатах мира.
const CityParts=(()=>{
    const makers=new Map();
    return {add(id,create){makers.set(id,create);},makers};
})();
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
        if(typeof prepare==='function')Promise.resolve().then(()=>prepare(root)).catch(()=>{}).then(show);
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
            if(!part&&d<near&&!opened){open(id);opened=.6;}
            else if(part&&d>near+30)close(id);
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
    function provide({time,...more}){if(time)clock=time;Object.assign(kit,more);}
    return {update,pick,live,provide,get obstacles(){return [...live.values()].flatMap(p=>p.obstacles||[]);},
        dispose(){for(const id of [...live.keys()])close(id);}};
}
