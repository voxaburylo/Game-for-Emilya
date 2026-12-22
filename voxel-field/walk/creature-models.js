'use strict';
// Настоящие 3D-модели маленьких животных: зарянка, сизый голубь, ворона, бабочка-монарх
// (Sketchfab, CC BY — авторы в models/CREDITS.md). Файл каждого вида грузится один раз,
// потом модель копируется (свой скелет и свои движения у каждой птицы).
//
// Модели тяжелее птиц, нарисованных кодом, поэтому показываются только самые близкие
// к игроку; дальние остаются прежними (birds.js решает, кому какая).
//
// Local frame of every copy: looks along +Z, up is +Y, feet at y=0. Sizes in metres.
const creatureSpecs={
    // Зарянка вместо воробья: прыгает, клюёт, оглядывается, взлетает и летает.
    sparrow:{url:'models/birds/robin.glb',len:.15,
        clips:{idle:'idle',look:'look',peck:'peck',walk:'hop',fly:'fly',takeoff:'takeoff'}},
    // Сизый голубь: ходит и кивает головой. Летающего голубя в файле нет:
    // в полёте его рисует код (bird-shapes.js).
    pigeon:{url:'models/birds/pigeon.glb',len:.31,noFly:true,
        clips:{idle:'idle',walk:'idle',peck:'idle',look:'idle'}},
    // Ворона: клюёт, оглядывается, машет крыльями (кусок клипа взлёта, 8.07–8.87 с).
    crow:{url:'models/birds/crow.glb',len:.44,
        clips:{idle:'idle',look:'idle',peck:'peck',walk:'idle',fly:['takeoff',8.067,8.867]}},
    // Бабочка-монарх.
    butterfly:{url:'models/birds/butterfly.glb',len:.1,lenAxis:'x',
        clips:{idle:'idle',fly:'fly',takeoff:'takeoff',landing:'landing'}}
};

// Малиновка из 4 частей, бабочка из 8: GLTFLoader даёт каждой части свой скелет
// (у малиновки по 412 костей), и каждый кадр все кости пересчитывались и
// копировались в видеокарту отдельно для каждой части (ПК пользователя 19.12:
// 44 скелета малиновок на экране). Кости у частей одни и те же, а «обратные
// матрицы» отличаются на одну общую для части матрицу X: B_i = A_i·X. Её можно
// перенести в bindMatrix части (X·bind), и тогда все части считают один скелет.
// Картинка та же: вершина двигается по той же формуле.
function shareSkeletons(THREE,model){
    const groups=new Map();
    model.traverse(m=>{
        if(!m.isSkinnedMesh||!m.skeleton?.bones.length)return;
        const key=m.skeleton.bones[0],list=groups.get(key)||[];list.push(m);groups.set(key,list);
    });
    const inv=new THREE.Matrix4(),x=new THREE.Matrix4(),y=new THREE.Matrix4();
    for(const meshes of groups.values()){
        const base=meshes[0].skeleton,A=base.boneInverses;
        for(const m of meshes.slice(1)){
            const s=m.skeleton,B=s.boneInverses;
            if(m.bindMode!=='attached'||meshes[0].bindMode!=='attached')continue;
            if(s===base||s.bones.length!==base.bones.length||s.bones.some((b,i)=>b!==base.bones[i]))continue;
            x.copy(A[0]).invert().multiply(B[0]);
            let same=true;
            for(let i=1;i<A.length&&same;i++){
                y.copy(A[i]).invert().multiply(B[i]);
                for(let j=0;j<16;j++)if(Math.abs(y.elements[j]-x.elements[j])>1e-4*(1+Math.abs(x.elements[j]))){same=false;break;}
            }
            if(!same)continue;
            // bindMatrixInverse прежняя (в режиме attached её и так каждый кадр берут из matrixWorld).
            const keep=m.bindMatrixInverse.clone();
            m.bind(base,inv.copy(x).multiply(m.bindMatrix).clone());m.bindMatrixInverse.copy(keep);
        }
    }
}
function createCreatureModels(THREE,scene,{mobile,shadows=!mobile,prepare=null,camera=null}){
    const loader=new THREE.GLTFLoader(),kinds={};
    // Камера нужна, чтобы реже считать движения дальних и не считать невидимых.
    const view=new THREE.Frustum(),viewMatrix=new THREE.Matrix4(),sphere=new THREE.Sphere();let frame=0;
    // Copy of a skinned model with its own skeleton (as three.js SkeletonUtils.clone).
    function cloneSkinned(source){
        const src=new Map(),dst=new Map(),made=new Map(),copy=source.clone();
        (function walk(a,b){src.set(b,a);dst.set(a,b);for(let i=0;i<a.children.length;i++)walk(a.children[i],b.children[i]);})(source,copy);
        copy.traverse(node=>{
            if(!node.isSkinnedMesh)return;
            const from=src.get(node);
            // Части одной модели с общим скелетом (shareSkeletons) и в копии делят один.
            let skeleton=made.get(from.skeleton);
            if(!skeleton){
                skeleton=from.skeleton.clone();skeleton.bones=from.skeleton.bones.map(b=>dst.get(b));
                made.set(from.skeleton,skeleton);
            }
            node.bind(skeleton,from.bindMatrix.clone());node.bindMatrixInverse.copy(from.bindMatrixInverse);
        });
        return copy;
    }
    function load(kind){
        const spec=creatureSpecs[kind],K={spec,ready:false,clips:{},pool:[],used:0,flies:!spec.noFly};
        kinds[kind]=K;
        fetch(spec.url).then(r=>{if(!r.ok)throw new Error(spec.url);return r.arrayBuffer();})
            .then(buf=>loader.parseAsync(buf,'models/birds/')).then(gltf=>{
                const find=n=>gltf.animations.find(a=>a.name===n);
                for(const [role,c] of Object.entries(spec.clips)){
                    if(Array.isArray(c)){const base=find(c[0]);if(base)K.clips[role]=THREE.AnimationUtils.subclip(base,role,Math.round(c[1]*30),Math.round(c[2]*30),30);}
                    else if(find(c))K.clips[role]=find(c);
                }
                const model=gltf.scene;
                shareSkeletons(THREE,model);
                model.traverse(m=>{if(m.isMesh){m.frustumCulled=false;m.castShadow=shadows;m.receiveShadow=false;
                    const mat=m.material;if(mat){mat.side=kind==='butterfly'?THREE.DoubleSide:mat.side;}}});
                // Rest pose: the idle clip at its start.
                const mixer=new THREE.AnimationMixer(model);
                if(K.clips.idle){mixer.clipAction(K.clips.idle).play();mixer.update(0);}
                model.updateMatrixWorld(true);
                // Skip birds and butterflies that are off screen (they were always drawn,
                // even behind the camera). The bounds are measured in the rest pose and
                // doubled, so flapping wings never get cut off.
                model.traverse(m=>{
                    if(!m.isMesh)return;
                    if(m.isSkinnedMesh)m.computeBoundingSphere();else if(!m.geometry.boundingSphere)m.geometry.computeBoundingSphere();
                    const sphere=m.isSkinnedMesh?m.boundingSphere:null;
                    if(sphere)sphere.radius=sphere.radius*2+.05;
                    m.frustumCulled=!!sphere||!m.isSkinnedMesh;
                });
                // Which way the model looks: from the tail (or abdomen) to the head.
                let head=null,tail=null;
                model.traverse(b=>{if(!b.isBone)return;const n=b.name.toLowerCase();
                    if(!head&&/head/.test(n))head=b;if(!tail&&/tail|queue|abdomen_04/.test(n))tail=b;});
                const hp=new THREE.Vector3(),tp=new THREE.Vector3();
                if(head)head.getWorldPosition(hp);if(tail)tail.getWorldPosition(tp);
                const yaw=head&&tail?Math.atan2(hp.x-tp.x,hp.z-tp.z):0;
                const box=new THREE.Box3().setFromObject(model);
                // Size along the body (the bird) or across the wings (the butterfly).
                const fx=Math.sin(yaw),fz=Math.cos(yaw);
                const corners=[];for(const x of [box.min.x,box.max.x])for(const z of [box.min.z,box.max.z])corners.push(spec.lenAxis==='x'?x*fz-z*fx:x*fx+z*fz);
                const len=Math.max(...corners)-Math.min(...corners)||1,k=spec.len/len;
                mixer.stopAllAction();
                K.template=model;K.fix={yaw:-yaw,k,lift:-box.min.y*k};
                // Сначала видеокарта собирает программы для птицы/бабочки (gpu-warm.js),
                // и только потом она появляется: иначе на планшете кадр замирает.
                return Promise.resolve(prepare?.(model)).catch(()=>{}).then(()=>{K.ready=true;});
            }).catch(e=>console.warn('creature model',kind,e));
        return K;
    }
    function make(K){
        const inner=cloneSkinned(K.template);
        inner.scale.setScalar(K.fix.k);inner.position.y=K.fix.lift;inner.rotation.y=K.fix.yaw;
        const root=new THREE.Group();root.add(inner);root.rotation.order='YXZ';root.visible=false;scene.add(root);
        const mixer=new THREE.AnimationMixer(inner),actions={};
        for(const [role,clip] of Object.entries(K.clips))actions[role]=mixer.clipAction(clip);
        return {root,mixer,actions,role:null,owner:null};
    }
    // Give an animal a copy (or keep its own), with the clip for what it is doing now.
    function take(kind,owner){
        const K=kinds[kind];if(!K?.ready)return null;
        let c=owner.__model;
        if(c&&c.kind===kind&&c.owner===owner){c.seen=true;c.root.visible=true;return c;}
        c=K.pool.find(x=>!x.owner);
        if(!c){c=make(K);c.kind=kind;K.pool.push(c);}
        c.owner=owner;owner.__model=c;c.role=null;c.root.visible=true;c.seen=true;c.fresh=true;
        return c;
    }
    function play(c,role,{fade=.2,speed=1,once=false}={}){
        const K=kinds[c.kind];if(!K.clips[role])role='idle';if(!K.clips[role])return;
        const a=c.actions[role];a.timeScale=speed;
        if(c.role===role)return;
        const prev=c.role&&c.actions[c.role];
        a.reset();a.setLoop(once?THREE.LoopOnce:THREE.LoopRepeat);a.clampWhenFinished=once;
        if(!prev){a.time=Math.random()*a.getClip().duration;}
        a.play();if(prev){a.crossFadeFrom(prev,fade,false);}
        c.role=role;
    }
    // Hide the copies no one used this frame (call after placing every animal).
    // Движения: за краем экрана не считаем, дальше 12 м — через кадр, дальше 20 м — раз в 3 кадра
    // (птица или бабочка там с ноготок, разницы не видно). Пропущенное время не теряется.
    function sweep(kind,dt){
        const K=kinds[kind];if(!K)return;
        if(camera){frame++;view.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));}
        for(const c of K.pool){
            if(!c.owner)continue;
            if(!c.seen){if(c.owner.__model===c)c.owner.__model=null;c.owner=null;c.root.visible=false;c.mixer.stopAllAction();c.role=null;c.wait=0;continue;}
            c.seen=false;c.wait=(c.wait||0)+dt;
            if(camera&&!c.fresh){
                sphere.center.copy(c.root.position);sphere.radius=K.spec.len*4+.5;
                if(!view.intersectsSphere(sphere))continue;
                const d2=camera.position.distanceToSquared(c.root.position),every=d2>400?3:d2>144?2:1;
                if(every>1&&(frame+K.pool.indexOf(c))%every)continue;
            }
            c.mixer.update(Math.min(c.wait,.25));c.wait=0;c.fresh=false;
        }
    }
    function mark(c){c.seen=true;}
    return {load,take,play,sweep,mark,kind:k=>kinds[k],ready:k=>!!kinds[k]?.ready,flies:k=>!!kinds[k]?.flies,
        _put:(k,K)=>{kinds[k]=K;}};   // _put — только для тестов
}
