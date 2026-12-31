'use strict';
// Мебель дома рисуется пачками (22.12.2026, чёрный ящик iPhone: дома 220–300 команд
// рисования за кадр только от мебели, кадры медленные).
//
// Каждая вещь — модель из нескольких кусков, и каждый кусок видеокарта рисует отдельной
// командой. Одинаковые стулья, лампы, горшки делят одну форму и один материал, а у плиты
// или шкафа десятки кусков одного материала. Здесь на время кадра:
//  - одинаковые куски (одна форма + один материал) всех вещей рисуются одной командой
//    (InstancedMesh, у каждой копии своё положение — ровно matrixWorld исходника);
//  - куски одной вещи с одним материалом, которые давно не двигаются друг относительно
//    друга, склеиваются в одну форму (один раз на модель), и её копии тоже идут пачкой.
// Исходные вещи остаются на месте и не меняются: выбор касанием (raycast), перестановка,
// отмена, двери, ящики, полупрозрачная «примерка» и этажи работают с ними как раньше.
// Только на время самого рисования (scene.onBeforeRender → onAfterRender) их куски,
// которые нарисует пачка, убираются из слоя камеры, а после кадра сразу возвращаются.
// Всё, что пачкой нарисовать нельзя точно так же (прозрачное, со своими шейдерными
// вставками, зеркальное, анимированное костями), рисуется как раньше, само по себе.
// Пачка берётся в дело только после того, как её программа для видеокарты собрана
// (prepare, gpu-warm.js): до этого кадр рисует исходники — рывка от сборки нет.
(function(){
const STABLE=20,IDLE=900,MAX_MERGE=200000;

function createFurnitureBatch(THREE,scene,source,{prepare=null,programs=null,name='furniture-batch'}={}){
    const out=new THREE.Group();out.name=name;out.matrixAutoUpdate=false;scene.add(out);
    const P=THREE.Object3D.prototype,MP=THREE.Material.prototype;
    const groups=new Map();       // ключ пачки → {mesh,geometry,material,units,count,idle,ready,preparing}
    const templates=new Map();    // склейка кусков одной модели → {geometry,id,frame,users}
    const states=new WeakMap();   // вещь → куски, их положение в вещи, сколько кадров не менялось
    const hidden=[];              // куски, убранные из кадра на время рисования
    const units=[];let unitCount=0;
    const inv=new THREE.Matrix4(),rel=new THREE.Matrix4(),nm=new THREE.Matrix3(),v=new THREE.Vector3();
    let frame=0,templateIds=0;
    const api={enabled:true,stats,dispose,flush:restore};

    // Матрица без перекоса и зеркала: так её одинаково понимает и обычный шейдер, и шейдер пачки.
    function plain(e){
        const ax=e[0],ay=e[1],az=e[2],bx=e[4],by=e[5],bz=e[6],cx=e[8],cy=e[9],cz=e[10];
        const la=ax*ax+ay*ay+az*az,lb=bx*bx+by*by+bz*bz,lc=cx*cx+cy*cy+cz*cz;
        if(!(la>1e-12&&lb>1e-12&&lc>1e-12))return false;
        const tol=1e-4;
        if(Math.abs(ax*bx+ay*by+az*bz)>tol*Math.sqrt(la*lb)||Math.abs(ax*cx+ay*cy+az*cz)>tol*Math.sqrt(la*lc)||
            Math.abs(bx*cx+by*cy+bz*cz)>tol*Math.sqrt(lb*lc))return false;
        const det=ax*(by*cz-bz*cy)-bx*(ay*cz-az*cy)+cx*(ay*bz-az*by);
        return det>0&&e[3]===0&&e[7]===0&&e[11]===0&&e[15]===1;
    }
    function eligible(o){
        if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||o.isBatchedMesh||o.morphTargetInfluences)return false;
        if(o.layers.mask!==1||o.frustumCulled!==true||o.userData.noBatch)return false;
        if(o.onBeforeRender!==P.onBeforeRender||o.onAfterRender!==P.onAfterRender||o.customDepthMaterial||o.customDistanceMaterial)return false;
        const m=o.material;
        if(!m||Array.isArray(m)||!m.isMaterial||m.transparent||m.visible===false||m.isShaderMaterial||
            (m.onBeforeCompile!==MP.onBeforeCompile||m.customProgramCacheKey!==MP.customProgramCacheKey)&&!globalThis.homeShine?.is(m))return false;
        const g=o.geometry;
        if(!g?.isBufferGeometry||!g.attributes.position||g.morphAttributes&&Object.keys(g.morphAttributes).length)return false;
        return plain(o.matrixWorld.elements);
    }
    function collect(o,list){
        if(!o.visible)return;
        if(eligible(o))list.push(o);
        for(const c of o.children)collect(c,list);
    }
    function flags(o){return (o.castShadow?1:0)+(o.receiveShadow?2:0)+'|'+o.renderOrder;}
    // Ключ пачки куска; строка собирается заново, только когда у куска сменилась форма, материал или тени.
    const keys=new WeakMap();
    function keyOf(o){
        let k=keys.get(o);
        if(!k||k.g!==o.geometry||k.m!==o.material||k.c!==o.castShadow||k.r!==o.receiveShadow||k.o!==o.renderOrder){
            k={g:o.geometry,m:o.material,c:o.castShadow,r:o.receiveShadow,o:o.renderOrder,key:o.geometry.id+'|'+o.material.id+'|'+flags(o)};
            keys.set(o,k);
        }
        return k.key;
    }
    function attrSig(g){
        let s='';
        for(const n of Object.keys(g.attributes).sort()){
            const a=g.attributes[n];
            s+=n+a.itemSize+(a.normalized?'n':'')+(n==='position'||n==='normal'||n==='tangent'?'f':(a.array?.constructor.name||'?'))+(a.isInterleavedBufferAttribute?'i':'')+',';
        }
        return s;
    }
    // С одним материалом three.js рисует форму целиком, группы (BoxGeometry) не важны.
    const mergeable=g=>g.drawRange.start===0&&g.drawRange.count===Infinity;

    // ---------- склейка кусков одной вещи ----------
    function build(parts){
        // parts: [{geometry,matrix}] в осях вещи; у всех одинаковый набор атрибутов
        const first=parts[0].geometry,names=Object.keys(first.attributes);
        let verts=0,ids=0;
        for(const {geometry:g} of parts){const n=g.attributes.position.count;verts+=n;ids+=g.index?g.index.count:n;}
        if(verts>MAX_MERGE)return null;
        const arrays={};
        for(const n of names){
            const a=first.attributes[n],float=n==='position'||n==='normal'||n==='tangent';
            arrays[n]=new ((float?Float32Array:a.array.constructor))(verts*a.itemSize);
        }
        const index=new (verts>65535?Uint32Array:Uint16Array)(ids);
        let base=0,io=0;
        for(const {geometry:g,matrix:m} of parts){
            const n=g.attributes.position.count;
            nm.getNormalMatrix(m);
            for(const name of names){
                const a=g.attributes[name],s=a.itemSize,dst=arrays[name];
                if(name==='position')for(let i=0;i<n;i++){v.fromBufferAttribute(a,i).applyMatrix4(m);const j=(base+i)*3;dst[j]=v.x;dst[j+1]=v.y;dst[j+2]=v.z;}
                // Нормаль не нормируем: шейдер нормирует её сам, направление то же, что у исходника.
                else if(name==='normal')for(let i=0;i<n;i++){v.fromBufferAttribute(a,i).applyMatrix3(nm);const j=(base+i)*3;dst[j]=v.x;dst[j+1]=v.y;dst[j+2]=v.z;}
                else if(name==='tangent')for(let i=0;i<n;i++){v.set(a.getX(i),a.getY(i),a.getZ(i)).transformDirection(m);const j=(base+i)*4;dst[j]=v.x;dst[j+1]=v.y;dst[j+2]=v.z;dst[j+3]=a.getW(i);}
                // Цвет (запечённая тень COLOR_0), uv: сырые числа того же типа, как в исходнике.
                else if(a.isInterleavedBufferAttribute){
                    const src=a.data.array,stride=a.data.stride,off=a.offset;
                    for(let i=0;i<n;i++)for(let k=0;k<s;k++)dst[(base+i)*s+k]=src[i*stride+off+k];
                }
                else dst.set(a.array.subarray(0,n*s),base*s);
            }
            if(g.index)for(let i=0;i<g.index.count;i++)index[io++]=g.index.getX(i)+base;
            else for(let i=0;i<n;i++)index[io++]=base+i;
            base+=n;
        }
        const geo=new THREE.BufferGeometry();
        for(const n of names){
            const a=first.attributes[n],float=n==='position'||n==='normal'||n==='tangent';
            geo.setAttribute(n,new THREE.BufferAttribute(arrays[n],a.itemSize,float?false:a.normalized));
        }
        geo.setIndex(new THREE.BufferAttribute(index,1));
        geo.computeBoundingSphere();geo.computeBoundingBox();
        geo.name='furniture-merged';
        return geo;
    }
    function templateFor(list,rels,material,key){
        let sig=key;
        for(let i=0;i<list.length;i++){
            sig+=';'+list[i].geometry.id+'@';
            const e=rels[i];for(let k=0;k<16;k++)sig+=(Math.round(e[k]*1e5)/1e5)+',';
        }
        let t=templates.get(sig);
        if(t===undefined){
            const geometry=build(list.map((o,i)=>({geometry:o.geometry,matrix:new THREE.Matrix4().fromArray(rels[i])})));
            t=geometry?{geometry,id:'t'+(++templateIds),frame,sig}:null;
            templates.set(sig,t);
        }
        if(t)t.frame=frame;
        return t;
    }
    // Куски вещи с одним материалом склеиваются, только когда они не двигались друг
    // относительно друга STABLE кадров подряд (дверца шкафа, открытая дверь — отдельно).
    function plan(item,list){
        let st=states.get(item);
        if(!st){st={meshes:[],rels:[],stable:0,parts:null};states.set(item,st);}
        inv.copy(item.matrixWorld).invert();
        let same=st.meshes.length===list.length;
        for(let i=0;i<list.length;i++){
            const o=list[i];
            rel.multiplyMatrices(inv,o.matrixWorld);
            const e=rel.elements;let r=st.rels[i];
            if(!r){r=st.rels[i]=new Float64Array(17);same=false;}
            if(same){
                const m=st.meshes[i];
                if(m.mesh!==o||m.key!==keyOf(o))same=false;
                else for(let k=0;k<16;k++)if(Math.abs(r[k]-e[k])>1e-5){same=false;break;}
            }
            for(let k=0;k<16;k++)r[k]=e[k];
        }
        if(!same){
            st.meshes=list.map(o=>({mesh:o,key:keyOf(o)}));
            st.rels.length=list.length;st.stable=0;st.parts=null;
            return null;
        }
        if(++st.stable<STABLE)return null;
        if(!st.parts){
            const bins=new Map();
            for(let i=0;i<list.length;i++){
                const o=list[i],g=o.geometry;
                if(!mergeable(g))continue;
                rel.fromArray(st.rels[i]);if(rel.determinant()<=0)continue;
                const key=o.material.id+'|'+flags(o)+'|'+attrSig(g);
                let b=bins.get(key);if(!b)bins.set(key,b={key,list:[],rels:[]});
                b.list.push(o);b.rels.push(st.rels[i]);
            }
            st.parts=[];st.parts.merged=new Set();
            for(const b of bins.values()){
                if(b.list.length<2)continue;
                const t=templateFor(b.list,b.rels,b.list[0].material,b.key);
                if(!t)continue;
                const first=b.list[0];
                st.parts.push({template:t,meshes:b.list,first,material:first.material,key:t.id+'|'+first.material.id+'|'+flags(first)});
                for(const o of b.list)st.parts.merged.add(o);
            }
        }
        return st.parts;
    }

    // ---------- пачки ----------
    function unit(key,geometry,material,o,matrix,meshes){
        let u=units[unitCount];if(!u)u=units[unitCount]={};
        u.key=key;u.geometry=geometry;u.material=material;u.source=o;u.matrix=matrix;u.meshes=meshes;unitCount++;
    }
    function gather(){
        unitCount=0;
        for(let p=source;p;p=p.parent)if(!p.visible)return;
        const list=[];
        for(const item of source.children){
            list.length=0;collect(item,list);
            if(!list.length)continue;
            const parts=plain(item.matrixWorld.elements)?plan(item,list):null;
            if(parts)for(const part of parts){
                part.template.frame=frame;
                unit(part.key,part.template.geometry,part.material,part.first,item.matrixWorld,part.meshes);
            }
            for(const o of list){
                if(parts?.length&&parts.merged.has(o))continue;
                unit(keyOf(o),o.geometry,o.material,o,o.matrixWorld,null);
            }
        }
    }
    function makeMesh(g,capacity){
        const m=new THREE.InstancedMesh(g.geometry,g.material,capacity);
        m.name='furniture-batch';m.raycast=()=>{};m.matrixAutoUpdate=false;m.frustumCulled=true;
        m.castShadow=g.castShadow;m.receiveShadow=g.receiveShadow;m.renderOrder=g.renderOrder;
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.count=0;m.visible=false;out.add(m);
        return m;
    }
    function groupFor(u){
        let g=groups.get(u.key);
        if(!g){
            const o=u.source;
            g={key:u.key,geometry:u.geometry,material:u.material,castShadow:o.castShadow,receiveShadow:o.receiveShadow,renderOrder:o.renderOrder,
                list:[],idle:0,ready:!prepare,preparing:false,mesh:null,shown:0};
            g.mesh=makeMesh(g,4);
            groups.set(u.key,g);
        }
        return g;
    }
    function fill(g){
        const n=g.list.length;let mesh=g.mesh,changed=n!==g.shown;
        if(n>mesh.instanceMatrix.count){
            out.remove(mesh);mesh.dispose();
            mesh=g.mesh=makeMesh(g,Math.max(n,mesh.instanceMatrix.count*2));changed=true;
        }
        const a=mesh.instanceMatrix.array;
        for(let i=0;i<n;i++){
            const e=g.list[i].matrix.elements,j=i*16;
            if(!changed){for(let k=0;k<16;k++)if(a[j+k]!==Math.fround(e[k])){changed=true;break;}}
            if(changed)for(let k=0;k<16;k++)a[j+k]=e[k];
        }
        mesh.count=n;
        if(changed){
            mesh.instanceMatrix.needsUpdate=true;
            if(n)mesh.computeBoundingSphere?.();
            g.shown=n;
        }
    }
    // Сборка программ: не больше одной новой программы за кадр (без параллельной сборки
    // браузер собирает её прямо в кадре), пачки на уже собранных программах — сразу.
    function warm(camera){
        if(!prepare)return;
        for(const g of groups.values()){
            if(g.ready||g.preparing||!g.list.length)continue;
            const before=programs?.();
            g.preparing=true;
            let job;try{job=prepare(g.mesh,camera);}catch{}
            Promise.resolve(job).catch(()=>{}).then(()=>{g.preparing=false;if(groups.get(g.key)===g)g.ready=true;});
            if(!programs||programs()!==before)break;
        }
    }
    function restore(){
        for(let i=0;i<hidden.length;i++)hidden[i].layers.mask=1;
        hidden.length=0;
    }
    function begin(camera){
        restore();frame++;
        if(!api.enabled||!(camera?.layers?.mask&1)){for(const g of groups.values())g.mesh.visible=false;return;}
        gather();
        for(const g of groups.values())g.list.length=0;
        for(let i=0;i<unitCount;i++)groupFor(units[i]).list.push(units[i]);
        for(const g of groups.values()){
            if(!g.list.length){
                g.mesh.visible=false;g.mesh.count=0;g.shown=0;
                if(++g.idle>IDLE){groups.delete(g.key);out.remove(g.mesh);g.mesh.dispose();}
                continue;
            }
            g.idle=0;fill(g);
            g.mesh.visible=g.ready;
            if(!g.ready)continue;
            for(const u of g.list){
                if(u.meshes)for(const o of u.meshes){o.layers.mask=0;hidden.push(o);}
                else{u.source.layers.mask=0;hidden.push(u.source);}
            }
        }
        warm(camera);
        if(frame%300===0)sweep();
    }
    // Склейки моделей, которых давно нет в доме, отдаём.
    function sweep(){
        const used=new Set();for(const g of groups.values())used.add(g.geometry);
        for(const [sig,t] of templates){
            if(t===null){templates.delete(sig);continue;}
            if(frame-t.frame>IDLE&&!used.has(t.geometry)){templates.delete(sig);t.geometry.dispose();}
        }
    }
    const before=scene.onBeforeRender,after=scene.onAfterRender;
    scene.onBeforeRender=function(renderer,sc,camera,...rest){
        before.call(this,renderer,sc,camera,...rest);
        try{begin(camera);}catch(e){restore();api.enabled=false;console.warn('furniture-batch',e);}
    };
    scene.onAfterRender=function(...a){
        restore();
        after.apply(this,a);
    };
    function stats(){
        let draws=0,instances=0,merged=0;
        for(const g of groups.values())if(g.mesh.visible&&g.mesh.count){draws++;instances+=g.mesh.count;}
        for(const t of templates.values())if(t)merged++;
        return {groups:groups.size,draws,instances,templates:merged,hidden:hidden.length};
    }
    function dispose(){
        restore();scene.onBeforeRender=before;scene.onAfterRender=after;
        for(const g of groups.values())g.mesh.dispose();groups.clear();
        for(const t of templates.values())t?.geometry.dispose();templates.clear();
        scene.remove(out);
    }
    return api;
}
globalThis.createFurnitureBatch=createFurnitureBatch;
if(typeof module!=='undefined')module.exports={createFurnitureBatch};
})();
