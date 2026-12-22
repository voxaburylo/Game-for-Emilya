'use strict';
// Далёкие места не занимают память видеокарты (22.12.2026).
// Раньше всё, что игрок хоть раз видел, оставалось в видеопамяти: на автодроме телефон
// держал город, хутор и дом (479 МБ из 733), и айфон закрывал вкладку с игрой.
// Здесь для каждой картинки и сетки считается расстояние до ближайшей вещи с ней:
//  - сетки и обычные картинки дальше видимости камеры снимаются с видеокарты; three.js
//    сам отправит их снова, но мы делаем это заранее, на подходе, по одной за кадр;
//  - у сжатых KTX2 за сплошной дымкой остаются мелкие уровни (до 64 точек), полный размер
//    распаковывается на подходе (texture-release.js). Даже после телепорта вещь не чёрная.
// Программы (шейдеры) не трогаем: их сборка и есть долгие замирания.
// localStorage 'far-memory' = 'off' выключает.
function createFarMemory(THREE,renderer,scene,camera,{budget=1.2,now=()=>performance.now()}={}){
    const release=THREE.TextureRelease;
    const slots=['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap','bumpMap','lightMap',
        'displacementMap','specularMap','specularColorMap','specularIntensityMap','clearcoatMap','clearcoatNormalMap',
        'clearcoatRoughnessMap','sheenColorMap','sheenRoughnessMap','transmissionMap','thicknessMap','gradientMap','matcap'];
    const LEAD=45,GAP=40,EDGE=25;                 // метры: запас подхода, разрыв туда-обратно, край камеры
    const records=new WeakMap(),spheres=new WeakMap(),custom=new WeakMap();
    const at=new THREE.Vector3(),stats={shrunk:0,textures:0,geometries:0,returned:0,pinned:0};
    let stack=[],seen=[],cycle=0,player=null,limit=null,queue=[],growing=0,last=0,stopped=false;

    // Шар вокруг вещи. У пачек свой расчёт: three.js не пересчитывает его, когда пачку переставили.
    function sphereOf(o){
        const g=o.geometry,m=o.isInstancedMesh?o.instanceMatrix:g.attributes.position;
        if(!m)return null;
        if(!o.isInstancedMesh&&g.boundingSphere)return g.boundingSphere;
        const key=o.isInstancedMesh?o:g;let s=spheres.get(key);
        if(s&&s.version===m.version&&s.count===o.count)return s.sphere;
        if(!s)spheres.set(key,s={changes:0});
        s.version=m.version;s.count=o.count;
        // Пачка, которую всё время переставляют (трава, мусор у ног), всегда рядом.
        if(++s.changes>6)return s.sphere=null;
        s.sphere=null;
        if(o.isInstancedMesh){
            if(!o.count)return null;
            const old=o.boundingSphere;o.boundingSphere=null;
            try{o.computeBoundingSphere();s.sphere=o.boundingSphere;}finally{o.boundingSphere=old;}
        }else{
            g.computeBoundingSphere();s.sphere=g.boundingSphere;g.boundingSphere=null;
        }
        return s.sphere;
    }
    function shown(o){for(;o;o=o.parent)if(!o.visible)return false;return true;}
    function distance(o){
        let radius=3;
        if(o.isSkinnedMesh){
            const bone=o.skeleton?.bones[0];if(!bone)return 0;
            at.setFromMatrixPosition(bone.matrixWorld);
        }else{
            if(!o.frustumCulled&&shown(o))return 0;
            const s=sphereOf(o);if(!s)return 0;
            at.copy(s.center).applyMatrix4(o.matrixWorld);radius=s.radius*o.matrixWorld.getMaxScaleOnAxis();
        }
        const c=camera.position,d=Math.min(Math.hypot(at.x-player.x,at.z-player.z),Math.hypot(at.x-c.x,at.z-c.z))-radius;
        return d>0?d:0;                            // NaN тоже считается «рядом»
    }
    function note(key,d,item){
        let r=records.get(key);
        if(!r)records.set(key,r={key,cycle:0,d:0,far:0,items:new Set(),out:false,pinned:false});
        if(r.cycle!==cycle){r.cycle=cycle;r.d=Infinity;r.items.clear();seen.push(r);}
        if(d<r.d)r.d=d;
        r.items.add(item);
    }
    function texture(t,d){
        if(!t?.isTexture||t.isRenderTargetTexture||t.isVideoTexture||t.isFramebufferTexture||t.isCubeTexture||t.isDataArrayTexture||!t.image)return;
        const g=release?.group?.(t);
        note(g||t.source,d,t);
    }
    // Картинки, подключённые к материалу своим шейдером (onBeforeCompile), видны только в его uniforms.
    function uniforms(m,d){
        const all=m.uniforms||renderer.properties.get(m).uniforms;if(!all)return;
        let c=custom.get(m);
        if(!c||c.all!==all||cycle-c.cycle>20){
            c={all,cycle,list:Object.values(all).filter(u=>u?.value?.isTexture)};custom.set(m,c);
        }
        for(const u of c.list)texture(u.value,d);
    }
    function look(o){
        if(!o.geometry||!o.material)return;
        const d=distance(o);
        note(o.geometry,d,o.geometry);
        for(const m of Array.isArray(o.material)?o.material:[o.material]){
            if(!m)continue;
            for(const k of slots)if(m[k])texture(m[k],d);
            uniforms(m,d);
        }
    }
    const inCard=t=>renderer.properties.get(t).__webglTexture!==undefined;
    function ready(t){
        const img=t.image;
        if(t.isCompressedTexture)return t.mipmaps.length>0&&t.mipmaps.every(m=>m.data?.byteLength>0);
        if(img.data!==undefined)return img.data?.length>0;
        return !Array.isArray(img)&&(img.width||0)>0&&img.complete!==false;
    }
    // Сетку можно вернуть, только если её данные ещё лежат в JS.
    function whole(g){
        for(const a of [g.index,...Object.values(g.attributes),...Object.values(g.morphAttributes).flat()]){
            if(!a)continue;
            const array=(a.data||a).array;
            if(!array?.length)return false;
        }
        return true;
    }
    function decide(r){
        const packed=release?.is?.(r.key),geometry=r.key.isBufferGeometry;
        const near=packed?limit.fog+LEAD:limit.sight,out=packed?near+GAP:near+EDGE;
        if(r.d<near||r.pinned){
            r.far=0;
            if(r.out&&!r.queued&&!(r.wait>last)){r.queued=true;queue.push(r);}
            return;
        }
        if(r.d<out){r.far=0;return;}
        if(r.out){
            // Вернулось само, хотя по расчёту не видно: где-то рядом есть незаметный нам хозяин.
            if(!packed&&!geometry&&[...r.items].some(inCard)){r.pinned=true;r.out=false;stats.pinned++;}
            return;
        }
        if(++r.far<2)return;                       // два круга подряд, чтобы не дёргать на границе
        if(packed){
            if(!release.shrink(r.key))return;
            stats.shrunk++;
        }else if(geometry){
            if(!whole(r.key))return;
            r.key.dispatchEvent({type:'dispose'});stats.geometries++;
            return;                                // сетка вернётся при первом же рисовании
        }else{
            const list=[...r.items];
            if(!list.some(inCard)||!list.every(ready))return;
            for(const t of list)t.dispatchEvent({type:'dispose'});
            stats.textures++;
        }
        r.out=true;
    }
    function upload(r){for(const t of r.items)if(!inCard(t)&&ready(t))try{renderer.initTexture(t);}catch{}}
    function bringBack(r){
        r.queued=false;
        if(!r.out)return;
        r.out=false;stats.returned++;
        if(!release?.is?.(r.key)){upload(r);return;}
        growing++;
        release.grow(r.key).then(()=>upload(r)).catch(()=>{r.out=true;r.wait=now()+3000;}).finally(()=>{growing--;});
    }
    function update(p){
        if(stopped)return;
        last=now();
        // Возврат: одна картинка за кадр, распаковок одновременно не больше трёх (они в фоне).
        if(queue.length&&growing<3)bringBack(queue.shift());
        const end=last+budget;
        if(!stack.length&&!seen.length){
            cycle++;player={x:p.x,z:p.z};
            const fog=scene.fog?.far??camera.far;
            limit={fog:Math.min(fog,camera.far),sight:Math.max(camera.far,0)+EDGE};
            stack.push(scene);
        }
        let n=0;
        while(stack.length){
            const o=stack.pop();
            for(const c of o.children)stack.push(c);
            look(o);
            if(++n%16===0&&now()>end)return;
        }
        while(seen.length){
            decide(seen.pop());
            if(++n%16===0&&now()>end)return;
        }
        queue.sort((a,b)=>a.d-b.d);
    }
    // Новая вещь, которую сейчас покажут: её картинки сразу в полном размере.
    function restore(object){
        const all=new Set();
        object.traverse(o=>{
            for(const m of [o.material].flat())if(m)for(const k of slots){
                const g=m[k]?.isTexture&&release?.group?.(m[k]);if(g&&release.small(g))all.add(g);
            }
        });
        return Promise.all([...all].map(g=>{
            const r=records.get(g);if(r){r.out=false;r.far=0;}
            return release.grow(g).catch(()=>{});
        }));
    }
    // Мелкую картинку взяло другое окно (меню мебели, школа) — ему нужен полный размер.
    if(release)release.onSmallUpload=(t,g)=>{
        if(!inCard(t)||now()-last>500){const r=records.get(g);if(r){r.out=false;r.far=0;}release.grow(g).catch(()=>{});}
    };
    return {update,restore,stats:()=>({...stats,queue:queue.length,cycle}),stop(){stopped=true;}};
}
