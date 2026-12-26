'use strict';
// Склейка неподвижных кусков одного материала (дороги, тротуары, бордюры, части
// домов) в несколько больших сеток. Каждый кусок видеокарта рисует отдельным
// вызовом; в городе их было 800–1900 за кадр (чёрный ящик 22.12).
//
// Исходные куски остаются на месте со своими флагами visible: касание (Raycaster),
// освобождение памяти, перестройка дорог, срез стен у героя, скрытие дома перед
// камерой и комнаты работают как раньше. Только на время кадра
// (scene.onBeforeRender → onAfterRender, как empty-instances в gpu-warm.js) куски
// прячутся, а склейка рисует подряд идущие видимые куски одним вызовом (группы
// геометрии). Спрятанный игрой дом выпадает из склейки в том же кадре; сдвинутый
// или заменённый кусок рисуется сам, пока склейку не пересоберут. Поэтому
// картинка не меняется никогда, меняется только число вызовов.
// Склейки разбиты на клетки по cell метров, чтобы далёкое отсекалось за кадром.
(function(){
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const merged=new WeakSet();         // куски, которые сейчас рисует склейка
const shaders=new WeakMap();        // материал → {fn,kind}: чья вставка в шейдер проверена

// Шейдер со своей вставкой (onBeforeCompile) можно склеивать, только если он не
// зависит от системы координат куска. Отметка shader(m,kind) действует, пока
// вставка та же (её не обернули ещё раз, например снегом на крыше):
// 'world' — любые повороты и масштаб (мировые координаты, uv, свои атрибуты);
// 'yaw'   — только сдвиг и поворот вокруг вертикали (подъём ленты над снегом).
function shader(m,kind){shaders.set(m,{fn:m.onBeforeCompile,kind});}
function shaderKind(m){const r=shaders.get(m);return r&&r.fn===m.onBeforeCompile?r.kind:null;}
function shaderOk(m,e){
    if(own(m,'onBeforeRender'))return false;
    if(!own(m,'onBeforeCompile'))return true;
    const k=shaderKind(m);
    if(k==='world')return true;
    if(k!=='yaw')return false;
    const near=(a,b)=>Math.abs(a-b)<1e-6;
    return near(e[1],0)&&near(e[9],0)&&near(e[4],0)&&near(e[6],0)&&near(e[5],1)&&
        near(e[0]*e[0]+e[2]*e[2],1)&&near(e[0],e[10])&&near(e[2],-e[8])&&
        near(e[3],0)&&near(e[7],0)&&near(e[11],0)&&near(e[15],1);
}

function createStaticMerge(THREE,source,{scene,cell=120,min=2,name,accept,managed}={}){
    scene=scene||source.parent;
    const out=new THREE.Group();out.name=name||(source.name+'-merged');
    out.matrixAutoUpdate=false;scene.add(out);
    const chunks=new Map();     // ключ → {mesh,pieces,runs}
    const owner=new Map();      // кусок → ключ его склейки
    const restless=new WeakMap();   // кусок → сколько пересборок подряд он оказывался сдвинутым
    let cache=new WeakMap();        // кусок → посчитанный ключ корзины и место
    const sourceWorld=new THREE.Matrix4();
    const inv=new THREE.Matrix4(),rel=new THREE.Matrix4(),nm=new THREE.Matrix3(),v=new THREE.Vector3(),c=new THREE.Vector3();
    const noop=THREE.Object3D.prototype.onBeforeRender;

    function fits(o){
        if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||o.isBatchedMesh||o.morphTargetInfluences)return false;
        const m=o.material;
        if(!m||Array.isArray(m)||m.transparent||!m.visible||m.userData?.noMerge)return false;
        // Общая сетка моделей (GLB) — только у кусков, которые игра сама назвала неподвижными (mergeStatic).
        if(o.userData.sharedGeo&&!o.userData.mergeStatic||o.userData.noMerge||o.customDepthMaterial||o.customDistanceMaterial)return false;
        if((restless.get(o)||0)>=3)return false;   // двигается постоянно — пусть рисуется сам
        if(o.onBeforeRender!==noop||own(o,'onBeforeShadow')||own(o,'onAfterShadow')||own(o,'onAfterRender'))return false;
        const g=o.geometry;
        if(!g?.attributes?.position||!g.attributes.normal||g.attributes.tangent)return false;
        // Группы геометрии при одном материале three.js не смотрит: рисуется вся сетка (BoxGeometry).
        if(Object.keys(g.morphAttributes).length)return false;
        if(Object.values(g.attributes).some(a=>a.isInterleavedBufferAttribute||a.isInstancedBufferAttribute))return false;
        if(g.drawRange.start!==0||(g.drawRange.count!==Infinity&&g.drawRange.count!==g.userData.farCount))return false;
        return !accept||accept(o);
    }
    // Предки видны сейчас (сам кусок может быть спрятан отсечением, которое ведёт игра).
    function chainShown(o){
        for(let p=o.parent;p!==source;p=p.parent)if(!p||!p.visible)return false;
        return true;
    }
    function same(pieces,list){
        if(pieces.length!==list.length)return false;
        for(let i=0;i<list.length;i++){
            const p=pieces[i];
            if(p.o!==list[i].o||!p.world.equals(list[i].w)||!current(p))return false;
        }
        return true;
    }
    function drop(key){
        const ch=chunks.get(key);if(!ch)return;
        out.remove(ch.mesh);ch.mesh.geometry.dispose();chunks.delete(key);
        for(const p of ch.pieces)if(owner.get(p.o)===key){owner.delete(p.o);merged.delete(p.o);}
    }
    function build(list){
        const first=list[0].o,names=Object.keys(first.geometry.attributes).sort();
        let verts=0,ids=0;
        for(const {o} of list){const g=o.geometry,n=g.attributes.position.count;verts+=n;ids+=g.index?g.index.count:n;}
        const geo=new THREE.BufferGeometry(),arrays={};
        for(const n of names){const a=first.geometry.attributes[n];arrays[n]=new (a.array.constructor)(verts*a.itemSize);}
        const index=new (verts>65535?Uint32Array:Uint16Array)(ids);
        const pieces=[];
        let base=0,io=0;
        for(const {o,m:mx,w} of list){
            const g=o.geometry,n=g.attributes.position.count,start=io;
            nm.getNormalMatrix(mx);
            for(const name of names){
                const a=g.attributes[name],s=a.itemSize,dst=arrays[name];
                if(name==='position'){for(let i=0;i<n;i++){v.fromBufferAttribute(a,i).applyMatrix4(mx);dst[(base+i)*3]=v.x;dst[(base+i)*3+1]=v.y;dst[(base+i)*3+2]=v.z;}}
                else if(name==='normal'){for(let i=0;i<n;i++){v.fromBufferAttribute(a,i).applyMatrix3(nm).normalize();dst[(base+i)*3]=v.x;dst[(base+i)*3+1]=v.y;dst[(base+i)*3+2]=v.z;}}
                else dst.set(a.array.subarray(0,n*s),base*s);
            }
            // Зеркальный кусок (отрицательный масштаб): three.js переворачивал ему лицевую сторону, здесь — порядок вершин.
            const flip=mx.determinant()<0,count=g.index?g.index.count:n;
            const at=i=>g.index?g.index.getX(i):i;
            for(let i=0;i+2<count;i+=3){
                index[io++]=at(i)+base;
                index[io++]=at(flip?i+2:i+1)+base;
                index[io++]=at(flip?i+1:i+2)+base;
            }
            for(let i=count-count%3;i<count;i++)index[io++]=at(i)+base;
            pieces.push({o,start,count:io-start,world:w,geometry:g,version:g.attributes.position.version,material:o.material,shader:o.material.onBeforeCompile});
            base+=n;
        }
        for(const n of names){const a=first.geometry.attributes[n];geo.setAttribute(n,new THREE.BufferAttribute(arrays[n],a.itemSize,a.normalized));}
        geo.setIndex(new THREE.BufferAttribute(index,1));
        geo.computeBoundingSphere();geo.computeBoundingBox();
        geo.addGroup(0,io,0);
        // Массив из одного материала: three.js рисует группы — подряд идущие видимые куски.
        const mesh=new THREE.Mesh(geo,[first.material]);
        mesh.name='merged-'+(first.material.name||first.material.type);
        mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;mesh.renderOrder=first.renderOrder;mesh.frustumCulled=first.frustumCulled;
        mesh.layers.mask=first.layers.mask;
        mesh.matrixAutoUpdate=false;mesh.raycast=()=>{};   // касание идёт по исходникам
        mesh.userData.noMerge=true;mesh.userData.staticMerge=true;
        // Only batches with distance-dependent trim need a copy of their complete index.
        const lod=pieces.filter(p=>p.geometry.userData.farCount);
        if(lod.length)for(const p of pieces){p.fullStart=p.start;p.fullCount=p.count;}
        return {mesh,pieces,runs:[[0,io]],lod:lod.length?lod:null,full:lod.length?index.slice():null};
    }
    // Removing an index suffix in the middle must not split a visible run into two draws.
    // Repack indices only when crossing a LOD threshold. Vertex buffers stay untouched.
    function updateRanges(ch){
        if(!ch.lod.some(p=>p.count!==Math.min(p.fullCount,p.geometry.drawRange.count)))return;
        const index=ch.mesh.geometry.index;
        let offset=0;
        for(const p of ch.pieces){
            p.count=p.geometry.userData.farCount?Math.min(p.fullCount,p.geometry.drawRange.count):p.fullCount;
            p.start=offset;
            index.array.set(ch.full.subarray(p.fullStart,p.fullStart+p.count),offset);
            offset+=p.count;
        }
        index.needsUpdate=true;
    }
    // Собрать корзины и перестроить только изменившиеся: новый дом не пересобирает весь город.
    let spent=0,built=0;
    function rebuild(){
        const t0=typeof performance!=='undefined'?performance.now():0;
        source.updateMatrixWorld(true);
        inv.copy(source.matrixWorld).invert();
        out.matrix.copy(source.matrixWorld);out.matrixWorldNeedsUpdate=true;
        if(!sourceWorld.equals(source.matrixWorld)){sourceWorld.copy(source.matrixWorld);cache=new WeakMap();}
        const bins=new Map(),uses=new Map();
        source.traverse(o=>{
            if(o.geometry)uses.set(o.geometry,(uses.get(o.geometry)||0)+1);
            if(o===source||!fits(o)||!chainShown(o))return;
            if(!o.visible&&!(managed&&managed(o)))return;
            // Ключ куска считаем заново, только если у него что-то поменялось: пустая пересборка дешёвая.
            const g=o.geometry,m=o.material;
            let e=cache.get(o);
            if(!e||e.material!==m||e.geometry!==g||e.version!==g.attributes.position.version||e.shader!==m.onBeforeCompile||
                e.kind!==shaderKind(m)||e.cast!==o.castShadow||e.receive!==o.receiveShadow||e.order!==o.renderOrder||
                e.culled!==o.frustumCulled||e.layers!==o.layers.mask||!e.w.equals(o.matrixWorld)){
                rel.multiplyMatrices(inv,o.matrixWorld);
                e={material:m,geometry:g,version:g.attributes.position.version,shader:m.onBeforeCompile,kind:shaderKind(m),
                    cast:o.castShadow,receive:o.receiveShadow,order:o.renderOrder,culled:o.frustumCulled,layers:o.layers.mask,
                    w:o.matrixWorld.clone(),m:rel.clone(),key:null};
                if(shaderOk(m,rel.elements)){
                    const sig=Object.keys(g.attributes).sort().map(n=>{const a=g.attributes[n];return n+a.itemSize+(a.normalized?'n':'')+a.array.constructor.name;}).join();
                    if(!g.boundingSphere)g.computeBoundingSphere();
                    c.copy(g.boundingSphere.center).applyMatrix4(rel);
                    e.key=[m.uuid,o.castShadow,o.receiveShadow,o.renderOrder,o.frustumCulled,o.layers.mask,sig,Math.floor(c.x/cell),Math.floor(c.z/cell)].join('|');
                }
                cache.set(o,e);
            }
            if(e.key===null)return;
            if(!bins.has(e.key))bins.set(e.key,[]);
            bins.get(e.key).push({o,m:e.m,w:e.w});
        });
        for(const ch of chunks.values())for(const p of ch.pieces){
            if(current(p))restless.delete(p.o);else restless.set(p.o,(restless.get(p.o)||0)+1);
        }
        for(const key of [...chunks.keys()])if(!bins.has(key)||bins.get(key).length<min)drop(key);
        const fresh=new Set();
        for(const [key,list] of bins){
            if(list.length<min)continue;
            const old=chunks.get(key);
            if(old&&same(old.pieces,list))continue;
            if(old)drop(key);
            const ch=build(list);built++;
            chunks.set(key,ch);out.add(ch.mesh);
            for(const {o} of list)fresh.add(o.geometry);
            for(const {o} of list){
                const was=owner.get(o);
                if(was!==undefined&&was!==key){const other=chunks.get(was);if(other)other.pieces=other.pieces.filter(p=>p.o!==o);}
                owner.set(o,key);merged.add(o);
                // Отсечение из city-render.js больше не трогает этот кусок: решает склейка.
                if(managed&&managed(o))o.visible=true;
            }
        }
        // Исходники больше не рисуются: их буферы на видеокарте не нужны (данные остаются в JS;
        // если кусок снова нарисуется сам, three.js отправит их заново, как после far-memory.js).
        // Общую сетку (столбы знаков, кольца вывесок) оставляем: её рисуют и куски вне склейки.
        for(const g of fresh)if(uses.get(g)===1)g.dispatchEvent({type:'dispose'});
        out.updateMatrixWorld(true);
        if(t0)spent=performance.now()-t0;
        return chunks.size;
    }

    // ---------- на время кадра ----------
    const hidden=[],shownCache=new Map();let depth=0;
    function shown(p){
        // До самой сцены: дом, снятый со сцены при перестройке, не рисуется.
        if(!p)return false;
        if(p===scene)return true;
        let s=shownCache.get(p);
        if(s===undefined){s=p.visible&&shown(p.parent);shownCache.set(p,s);}
        return s;
    }
    function current(p){
        const o=p.o;
        return o.material===p.material&&o.geometry===p.geometry&&p.version===p.geometry.attributes.position.version&&
            !p.material.transparent&&p.material.onBeforeCompile===p.shader&&o.matrixWorld.equals(p.world);
    }
    function before(){
        if(depth++>0)return;
        shownCache.clear();
        let dirty=false;
        for(const ch of chunks.values()){
            if(ch.lod)updateRanges(ch);
            const runs=[];let open=null;
            for(const p of ch.pieces){
                const o=p.o;
                if(!current(p)){dirty=true;continue;}   // сдвинули или заменили — рисуется сам
                if(!o.visible||!shown(o.parent))continue;
                if(open&&open[0]+open[1]===p.start)open[1]+=p.count;
                else runs.push(open=[p.start,p.count]);
                o.visible=false;hidden.push(o);
            }
            let changed=runs.length!==ch.runs.length;
            for(let i=0;!changed&&i<runs.length;i++)changed=runs[i][0]!==ch.runs[i][0]||runs[i][1]!==ch.runs[i][1];
            if(changed){const g=ch.mesh.geometry;g.clearGroups();for(const [s,n] of runs)g.addGroup(s,n,0);ch.runs=runs;}
            ch.mesh.visible=runs.length>0;
        }
        if(dirty)later(500);
    }
    function after(){
        if(--depth>0)return;
        for(const o of hidden)o.visible=true;
        hidden.length=0;
    }
    let off=false;
    const prevBefore=scene.onBeforeRender,prevAfter=scene.onAfterRender;
    scene.onBeforeRender=function(...a){prevBefore.apply(this,a);if(!off)before();};
    scene.onAfterRender=function(...a){if(!off)after();prevAfter.apply(this,a);};

    let timer=0;
    function later(ms=0){if(timer)return;timer=setTimeout(()=>{timer=0;rebuild();},ms);}
    function dispose(){
        clearTimeout(timer);timer=0;
        for(const key of [...chunks.keys()])drop(key);
        out.removeFromParent();
        off=true;   // обёртку не снимаем: после нас её мог обернуть кто-то ещё
    }
    return {group:out,rebuild,later,dispose,before,after,get pieces(){return owner.size;},
        stats:()=>({chunks:chunks.size,pieces:owner.size,built,ms:Math.round(spent*10)/10})};
}
const api={create:createStaticMerge,merged:o=>merged.has(o),shader,shaderKind};
if(typeof module!=='undefined')module.exports=api;
globalThis.StaticMerge=api;
})();
