'use strict';
// Materials keep their original maps, colours, UVs and garage uniforms.
globalThis.VehicleFinish=(()=>{
    const prepared=new WeakSet(),surfaces=new WeakSet(),models=new WeakMap(),copies=new WeakMap();
    function surface(m,kind){
        if(!m?.isMeshStandardMaterial||surfaces.has(m))return;
        surfaces.add(m);
        const name=m.name;
        if(/^(CarPaint|Hatchback|SUV_Body|Hybrid|kuzov)$/.test(name)){
            m.roughness=.29;m.metalness=.14;
            // Undressed traffic uses one atlas for glass and body. Workshop
            // materials are cloned with their own paint mask and tint shader.
            if(name==='Hatchback'){
                m.onBeforeCompile=sh=>{
                    sh.vertexShader='varying float panelHeight;\n'+sh.vertexShader.replace('#include <begin_vertex>',
                        '#include <begin_vertex>\npanelHeight=position.y;');
                    sh.fragmentShader='varying float panelHeight;\n'+sh.fragmentShader.replace('#include <map_fragment>',`
                        #include <map_fragment>
                        if(panelHeight>.96&&diffuseColor.g>.12&&abs(diffuseColor.r-diffuseColor.b)<.13)
                            diffuseColor.rgb=mix(vec3(.018,.036,.052),vec3(.145,.21,.25),diffuseColor.g);`);
                };
                m.customProgramCacheKey=()=>'traffic-'+name;
            }
            globalThis.WorldWeather?.patchSurface?.(m,false);
        }else if(/^(Windows|Glass|stecloTon|steklo)$/.test(name)){
            m.roughness=.13;m.metalness=.04;m.transparent=true;m.depthWrite=false;
            if(kind==='niva'){m.color.setHex(0x415662);m.opacity=.57;m.forceSinglePass=true;}
        }else if(/^(Metal|Rim|disk|hrom|MetalWhite|GreyMetal|SmoothMetal)$/.test(name)){
            m.metalness=.43;m.roughness=.27;
        }else if(/^(Tyre.*|Wheel|tire|BlackRough)$/.test(name)){
            m.metalness=0;m.roughness=.86;
        }else if(/^(Wheels3|SUV_Wheels)$/.test(name)){
            m.roughness=.72;m.metalness=.03;
        }else if(/^(WhiteMetal|BlackMetal|BlackSmooth)$/.test(name)){
            m.roughness=.34;m.metalness=.18;
        }else if(/^(tractor|trailer|jcb|excavator|dumper|loader)$/.test(kind)){
            // Scans with packed maps already contain rust, grease and dust.
            m.roughness=m.roughnessMap?.88:.59;m.metalness=m.metalnessMap?.58:.1;
        }
    }
    let worker,serial=0,timer;
    const jobs=new Map();
    function stop(){
        worker?.terminate();worker=null;
        for(const done of jobs.values())done(null);
        jobs.clear();
    }
    function reduce(g,mapped){
        if(copies.has(g))return copies.get(g);
        const task=new Promise(done=>{
            try{
                clearTimeout(timer);
                if(!worker){
                    worker=new Worker('vehicle-lod-worker.js?v=2');
                    worker.onerror=stop;
                    worker.onmessage=({data:{id,small}})=>{
                        jobs.get(id)?.(small);jobs.delete(id);
                        if(!jobs.size)timer=setTimeout(stop,3000);
                    };
                }
                const id=++serial,a=g.attributes.position;
                const index=g.index.array.slice(),position=new Float32Array(3*a.count);
                for(let i=0;i<a.count;i++){
                    position[i*3]=a.getX(i);position[i*3+1]=a.getY(i);position[i*3+2]=a.getZ(i);
                }
                const send=[index.buffer,position.buffer],t=mapped&&g.attributes.uv;let uv;
                if(t){
                    uv=new Float32Array(2*t.count);
                    for(let i=0;i<t.count;i++){uv[i*2]=t.getX(i);uv[i*2+1]=t.getY(i);}
                    send.push(uv.buffer);
                }
                jobs.set(id,done);
                worker.postMessage({id,index,position,uv},send);
            }catch{stop();done(null);}
        }).then(small=>{
            if(!small)return null;
            // Only the index buffer is new. No duplication of vertex data or maps.
            const far=new THREE.BufferGeometry();
            for(const [key,a] of Object.entries(g.attributes))far.setAttribute(key,a);
            far.setIndex(new THREE.BufferAttribute(small,1));
            far.boundingSphere=g.boundingSphere;far.boundingBox=g.boundingBox;
            g.addEventListener('dispose',()=>far.dispose());
            return far;
        });
        copies.set(g,task);return task;
    }
    function apply(root,kind){
        if(!root||prepared.has(root))return;
        prepared.add(root);
        root.traverse(o=>{if(o.isMesh)surface(o.material,kind);});
    }
    // Switch individual primitives independently for each clone. Never edit
    // the shared source geometry or the separate collision shapes.
    function detail(root,d2){
        if(!root||typeof Worker==='undefined'||!Number.isFinite(d2))return;
        let model=models.get(root);
        if(!model){
            if(d2<32*32||!root.children.length&&!root.isMesh)return;
            model={far:false,parts:[]};models.set(root,model);
            const pending=[];
            root.traverse(o=>{
                const g=o.geometry;
                if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||!g.index||g.index.count<900||
                   g.groups.length||g.drawRange.count!==Infinity||g.morphAttributes.position||o.userData.kit)return;
                pending.push(reduce(g,!!o.material?.map).then(far=>{
                    if(!far||o.geometry!==g)return;
                    model.parts.push({o,near:g,far});
                    if(model.far)o.geometry=far;
                }));
            });
            model.ready=Promise.all(pending);
        }
        const far=d2>(model.far?26*26:32*32);
        if(far!==model.far){
            model.far=far;
            for(const p of model.parts)if(p.o.geometry===(far?p.near:p.far))p.o.geometry=far?p.far:p.near;
        }
        return model.ready;
    }
    function distance(mesh,p){
        if(p&&mesh?.visible)return detail(mesh,(mesh.position.x-p.x)**2+(mesh.position.z-p.z)**2);
    }
    // Lens centres in metres, in the vehicle's frame (including import scale).
    // One instanced draw for each illuminated end. Daytime lenses are in the scan.
    const lenses={
        tractor:[[.45,1.30,1.53,.079],[.56,1.57,-1.316,.054]],
        jcb:[[.5,2.223,.106,.052],[.478,2.172,-1.164,.058]],
        trailer:[null,[.53,.339,-1.553,.048]],
        ambulance:[[.72,1.02,3.3,.1,.09],[.97,.86,-3.005,.055,.085]],
        fire:[[.8,.75,3.77,.13,.07],[.86,1.02,-4.25,.07,.07]],
        tipper:[[.77,1.093,2.534,.111],[.739,.59,-2.463,.076,.052]],
        dumper:[[1,2.19,2.885,.11,.088,3.005],[.52,1.656,-2.106,.123,.08]],
        loader:[[.82,1.65,1.232,.075],[.743,.675,-2.96,.079,.044,-2.992]]
    };
    const sets=new WeakMap();
    function lights(root,kind,dark,brake){
        if(!root)return;
        let set=sets.get(root);
        if(!set){
            if(!dark&&!brake||!lenses[kind])return;
            set=lenses[kind].map((at,i)=>{
                if(!at)return null;
                const [x,y,z,w,h=w,right=z]=at;
                const mat=new THREE.MeshStandardMaterial({color:0x050505,roughness:.2,emissive:i?0xff1506:0xfff4d5});
                const pair=new THREE.InstancedMesh(new THREE.SphereGeometry(1,10,6),mat,2);
                pair.name='lenses';pair.userData.kit=true;
                const matrix=new THREE.Matrix4().makeScale(w,h,.034);
                pair.setMatrixAt(0,matrix.setPosition(-x,y,z));
                pair.setMatrixAt(1,matrix.setPosition(x,y,right));
                root.add(pair);return pair;
            });
            sets.set(root,set);
        }
        if(set[0])set[0].visible=dark;
        set[1].visible=dark||brake;
        set[1].material.emissiveIntensity=brake?1.55:.32;
    }
    // The quarry files bake both tyres into one axle mesh. Split the index
    // only, so each front wheel can yaw about its own hub, not the axle centre.
    const split=new WeakMap();
    function axle(T,mesh){
        const front=mesh.getObjectByName('wheelF'),rear=mesh.getObjectByName('wheelR');
        const g=front.geometry;
        if(!split.has(g)){
            const pos=g.attributes.position,ix=g.index,groups=[[],[]];
            for(let i=0;i<ix.count;i+=3){
                const a=ix.getX(i),b=ix.getX(i+1),c=ix.getX(i+2);
                groups[Number(pos.getX(a)+pos.getX(b)+pos.getX(c)>0)].push(a,b,c);
            }
            split.set(g,groups.map(indices=>{
                const geo=new T.BufferGeometry(),range=new T.Box3(),v=new T.Vector3();
                for(const [key,a] of Object.entries(g.attributes))geo.setAttribute(key,a);
                geo.setIndex(indices);
                for(const i of indices)range.expandByPoint(v.fromBufferAttribute(pos,i));
                return {geo,x:(range.min.x+range.max.x)/2};
            }));
        }
        const hubs=split.get(g).map(({geo,x})=>{
            const hub=new T.Group(),tyre=new T.Mesh(geo,front.material);
            tyre.castShadow=front.castShadow;tyre.receiveShadow=front.receiveShadow;
            hub.position.copy(front.position);hub.position.x+=x;
            tyre.position.x=-x;hub.add(tyre);front.parent.add(hub);return hub;
        });
        front.removeFromParent();
        return (angle,turn)=>{
            rear.rotation.x=angle;
            for(const hub of hubs)hub.rotation.set(angle,turn,0,'YXZ');
        };
    }
    return {apply,detail,distance,lights,axle};
})();
