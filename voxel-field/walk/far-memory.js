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
// Вещь больше не нужна совсем (место закрыли, модель при возвращении прочитается заново):
// отдать видеокарте её сетки и картинки. Программы материалов не трогаем — пригодятся при входе.
function freeModel(object){
    object?.traverse(o=>{
        if(!o.geometry)return;
        if(o.isInstancedMesh)o.dispose();
        o.geometry.dispose();
        for(const m of [o.material].flat())if(m)for(const v of Object.values(m))if(v?.isTexture&&!v.isCubeTexture&&!v.isRenderTargetTexture)v.dispose();
    });
}
function createFarMemory(THREE,renderer,scene,camera,{budget=1.2,now=()=>performance.now(),veil=()=>{}}={}){
    const release=THREE.TextureRelease;
    const slots=['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap','bumpMap','lightMap',
        'displacementMap','specularMap','specularColorMap','specularIntensityMap','clearcoatMap','clearcoatNormalMap',
        'clearcoatRoughnessMap','sheenColorMap','sheenRoughnessMap','transmissionMap','thicknessMap','gradientMap','matcap'];
    const LEAD=45,GAP=40,EDGE=12;                 // метры: запас подхода, разрыв туда-обратно, край камеры
    const records=new WeakMap(),spheres=new WeakMap(),places=new WeakMap(),custom=new WeakMap();
    const at=new THREE.Vector3(),stats={shrunk:0,textures:0,geometries:0,returned:0,pinned:0};
    let stack=[],seen=[],cycle=0,player=null,limit=null,queue=[],growing=0,last=0,started=0,lead=LEAD,hurry=0,arriving=0,looked=false,stopped=false,moved=false;

    // Шар вокруг вещи. Свой boundingSphere мы вещи не оставляем: игра может потом поменять сетку.
    function sphereOf(o){
        const g=o.geometry,m=o.isInstancedMesh?o.instanceMatrix:g.attributes.position;
        if(!m)return null;
        if(!o.isInstancedMesh&&g.boundingSphere)return g.boundingSphere;
        const key=o.isInstancedMesh?o:g,old=key.boundingSphere;
        let s=spheres.get(key);
        // Пачку (траву, кирпичи) переставляют часто: пересчитываем не каждый круг.
        if(s&&(s.version===m.version&&s.count===o.count||cycle-s.cycle<4))return s.sphere;
        if(!s)spheres.set(key,s={});
        s.version=m.version;s.count=o.count;s.cycle=cycle;
        key.boundingSphere=null;
        try{key.computeBoundingSphere();s.sphere=key.boundingSphere;}catch{s.sphere=null;}
        key.boundingSphere=old;
        return s.sphere;
    }
    // Пустая пачка или сетка ничего не рисует, но понадобится там, где её заполняли: стройка — у дома.
    function empty(o){
        const g=o.geometry,full=o.isInstancedMesh?o.count:Math.min(g.drawRange.count,g.attributes.position?.count||0);
        let e=places.get(o);
        if(full||!e){if(!e)places.set(o,e={});e.x=player.x;e.z=player.z;}
        return full?-1:Math.hypot(player.x-e.x,player.z-e.z);
    }
    function shown(o){for(;o;o=o.parent)if(!o.visible)return false;return true;}
    function distance(o){
        let radius=3;
        if(o.isSkinnedMesh){
            const bone=o.skeleton?.bones[0];if(!bone)return 0;
            at.setFromMatrixPosition(bone.matrixWorld);
        }else{
            const e=empty(o);if(e>=0)return e;
            if(!o.isInstancedMesh&&!o.frustumCulled&&shown(o))return 0;
            const s=sphereOf(o);if(!s)return 0;
            at.copy(s.center).applyMatrix4(o.matrixWorld);radius=s.radius*o.matrixWorld.getMaxScaleOnAxis();
        }
        const c=camera.position,d=Math.min(Math.hypot(at.x-player.x,at.z-player.z),Math.hypot(at.x-c.x,at.z-c.z))-radius;
        return d>0?d:0;                            // NaN тоже считается «рядом»
    }
    function note(key,d,item){
        let r=records.get(key);
        if(!r)records.set(key,r={key,cycle:0,d:0,far:0,items:new Set(),out:false,pinned:false,queued:false,wait:0,times:0,last:-99});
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
    function look(o,away){
        if(!o.geometry||!o.material)return;
        const d=away?Infinity:distance(o);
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
    // Возвращается снова и снова — значит, где-то её рисуют: оставить в покое на пару минут.
    function restless(r){
        r.times=cycle-r.last<20?r.times+1:0;r.last=cycle;
        if(r.times<4)return false;
        r.pinned=true;r.times=0;stats.pinned++;return true;
    }
    function decide(r){
        const packed=release?.is?.(r.key),geometry=r.key.isBufferGeometry;
        const near=packed?limit.fog+lead:limit.sight,out=packed?Math.max(limit.fog+LEAD+GAP,near+15):near+EDGE;
        r.near=near;
        if(r.pinned&&cycle-r.last>200)r.pinned=false;
        if(r.d<near||r.pinned){
            r.far=0;
            if(r.out&&!r.queued&&!(r.wait>last)){r.queued=true;queue.push(r);}
            return;
        }
        if(r.d<out){r.far=0;return;}
        if(r.out){
            // Вернулось само: появилась ещё одна такая вещь или её всё-таки рисуют.
            if(packed||![...r.items].some(inCard))return;
            r.out=false;
        }
        if(++r.far<2)return;                       // два круга подряд, чтобы не дёргать на границе
        if(packed){
            if(!release.shrink(r.key))return;
            stats.shrunk++;
        }else if(geometry){
            // Сетка вернётся сама при первом же рисовании. three.js слушает 'dispose' только у тех,
            // что сейчас на видеокарте.
            if(!r.key._listeners?.dispose?.length||!whole(r.key))return;
            if(restless(r))return;
            r.key.dispatchEvent({type:'dispose'});stats.geometries++;
            return;
        }else{
            const list=[...r.items];
            if(!list.some(inCard)||!list.every(ready))return;
            if(restless(r))return;
            for(const t of list)t.dispatchEvent({type:'dispose'});
            stats.textures++;
        }
        r.out=true;
    }
    const closeBy=new Set();                      // видимое вокруг героя, что возвращается прямо сейчас
    const put=t=>{if(!inCard(t)&&ready(t))try{renderer.initTexture(t);}catch{}};
    // jpg и webp браузер распаковывает 20–60 мс; decode() делает это в фоне, а не в кадре.
    async function upload(r){
        for(const t of [...r.items]){
            if(typeof t.image?.decode==='function'&&!inCard(t))await t.image.decode().catch(()=>{});
            put(t);
        }
    }
    function bringBack(r){
        r.queued=false;
        // Пока ждала очереди, герой мог уехать: возвращать её уже незачем.
        if(!r.out||r.d>=r.near)return;
        r.out=false;stats.returned++;
        growing++;if(r.d<limit.fog)closeBy.add(r);
        (release?.is?.(r.key)?release.grow(r.key):Promise.resolve()).then(()=>upload(r)).catch(()=>{r.out=true;r.wait=now()+3000;}).finally(()=>{growing--;closeBy.delete(r);});
    }
    function update(p){
        if(stopped)return;
        const before=last;last=now();
        // Мгновенный перенос (карта, «Домой», в гости): обход начинаем заново и проходим сразу весь,
        // чтобы первыми вернулось то, что стоит у самого героя, а не то, что ждало с прошлого места.
        const jumped=moved||player&&Math.hypot(p.x-player.x,p.z-player.z)>40;moved=false;
        if(jumped){
            for(const r of queue)r.queued=false;
            queue=[];stack=[];seen=[];hurry=last+8000;arriving=last;looked=false;
        }
        // Возврат: распаковка идёт в фоне. После переноса видимое возвращаем в восемь потоков,
        // а то, что за дымкой, не спеша, чтобы не дёргать кадры.
        const rush=last<hurry,close=rush&&queue[0]?.d<limit.fog,most=rush?(close?8:2):4;
        for(let i=0;i<(close?8:2)&&queue.length&&growing<most;i++)bringBack(queue.shift());
        // При редких кадрах работы за кадр чуть больше, чтобы круг не растягивался на минуту.
        const end=last+(jumped?40:0)+Math.max(budget,Math.min(10,(last-before)*.05));
        if(!stack.length&&!seen.length){
            // На машине возвращаем раньше: запас растёт со скоростью (телепорт за скорость не считаем).
            const step=player?Math.hypot(p.x-player.x,p.z-player.z):0,time=(last-started)/1000;
            const speed=step<40&&time>0?step/time:0;
            lead=Math.max(LEAD+Math.min(60,speed*2.5),lead-3);
            cycle++;player={x:p.x,z:p.z};started=last;
            const fog=scene.fog?.far??camera.far;
            limit={fog:Math.min(fog,camera.far),sight:Math.max(camera.far,0)+EDGE};
            stack.push(scene);
            gone=gone.filter(g=>g.rounds-->0);for(const g of gone)stack.push({zoneAway:g});
        }
        let n=0;
        scan(n,end);
        // Пока видимое вокруг ещё мелкое, экран закрыт лёгкой дымкой: размытых вещей ребёнок не увидит.
        // Не дольше 2,5 с, даже если сеть медленная. Пока место не осмотрено, экран не трогаем:
        // если всё уже на месте, дымка не должна мигнуть.
        if(arriving&&(looked||=!stack.length&&!seen.length)){
            const wait=closeBy.size||queue.some(r=>r.d<limit.fog);
            if(!wait||last-arriving>2500)arriving=0;
            veil(!!arriving);
        }
    }
    // Место разобрали (город закрылся): вещей в сцене уже нет, а их картинки и общие сетки ещё на видеокарте.
    // Осматриваем их ещё несколько кругов как далёкие; то, что нужно где-то рядом, останется.
    let gone=[];
    function leave(object){
        const all=new Map();
        object.traverse(o=>{
            if(!o.geometry||!o.material)return;
            for(const material of [o.material].flat())if(material)all.set(o.geometry.id+':'+material.id,{geometry:o.geometry,material,children:[],userData:{}});
        });
        if(all.size)gone.push({children:[...all.values()],userData:{},rounds:4});
    }
    function scan(n,end){
        while(stack.length){
            // Место на другой территории (zones.js) — «далеко», даже если до него два шага.
            let o=stack.pop(),away=false;
            if(o.zoneAway){o=o.zoneAway;away=true;}else away=!!o.userData.zoneAway;
            for(const c of o.children)stack.push(away?{zoneAway:c}:c);
            look(o,away);
            if(++n%4===0&&now()>end)return;
        }
        while(seen.length){
            decide(seen.pop());
            if(++n%4===0&&now()>end)return;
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
    // Герой сменил территорию: осмотреть всё заново и вернуть здешнее первым.
    // До первого обхода (вход с аккаунтом) ещё нечего пересматривать.
    function arrive(){if(limit)moved=true;}
    return {update,restore,arrive,leave,get settled(){return !moved&&!arriving;},record:key=>records.get(key),stats:()=>({...stats,queue:queue.length,cycle}),stop(){stopped=true;}};
}
