'use strict';

// Private to house pets. Props are created on first use and reused for the session.
const PetGear=(()=>{
    function kennel(T,{wood,paint}){
        const group=new T.Group(),planks=wood('brown_planks_09'),roof=wood('roof_planks');
        const trim=paint(0xf0d6a8,.87),cloth=paint(0x45665d,.95),box=new T.BoxGeometry();
        // One batch per finish, including both gables and the doorway trim.
        const parts=new Map();
        function board(mat,x,y,z,w,h,d,angle=0){
            if(!parts.has(mat))parts.set(mat,[]);
            const m=new T.Matrix4().makeRotationZ(angle);
            m.scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
            parts.get(mat).push(m);
        }
        board(planks,0,.035,0,1.16,.07,1.04);
        board(cloth,0,.085,0,1.04,.03,.94);
        board(planks,0,.4,-.49,1.1,.68,.05);
        board(planks,0,.702,.49,1.1,.08,.05);
        for(const side of [-1,1]){
            board(planks,.55*side,.4,0,.05,.68,1.02);
            board(planks,.41*side,.36,.49,.28,.6,.05);
            board(trim,.27*side,.36,.526,.042,.61,.04);
            board(trim,.556*side,.39,.516,.05,.7,.06);
            for(let j=0;j<10;j++)board(planks,0,.754+.028*j,.49*side,1.1-.11*j,.029,.05);
            board(roof,.316*side,.87,0,.735,.055,1.24,-side*.47);
            board(trim,.316*side,.856,.625,.735,.065,.045,-side*.47);
        }
        board(trim,0,.663,.526,.58,.052,.04);
        for(const [mat,matrices] of parts){
            const mesh=new T.InstancedMesh(box,mat,matrices.length);
            matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
            mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
        }
        return group;
    }

    // Fold the seated cat forward onto its front paws. Work in model space
    // because the rig's left and right joints have different local axes.
    function catRest(T,root,seated){
        const mixer=new T.AnimationMixer(root);
        mixer.clipAction(seated).play();mixer.update(0);
        function bend(name,angle){
            const bone=root.getObjectByName(name);
            const parent=bone.parent.getWorldQuaternion(new T.Quaternion());
            const rot=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),angle);
            bone.quaternion.premultiply(parent.clone().invert().multiply(rot).multiply(parent));
        }
        bend('spine_01_60',.98);bend('neck_01_14',.28);bend('head_12',-.24);
        for(const side of ['L','R']){
            bend(side==='L'?'upperarmL_33':'upperarmR_54',-.56);
            bend(side==='L'?'forearmL_31':'forearmR_52',-1.63);
            bend(side==='L'?'handL_29':'handR_50',1.21);
        }
        const tracks=seated.tracks.map(track=>{
            const [name,key]=track.name.split('.'),node=root.getObjectByName(name);
            const value=node?.[key]?.toArray?.()||track.createInterpolant().evaluate(0);
            return new track.constructor(track.name,[0],value);
        });
        mixer.stopAllAction();mixer.uncacheRoot(root);
        return new T.AnimationClip('CatRest',1,tracks);
    }

    function ball(T){
        const g=new T.Group(),mat=new T.MeshStandardMaterial({color:0xd6dc38,roughness:.97});
        g.add(new T.Mesh(new T.SphereGeometry(1,24,16),mat));
        const points=[];
        for(let i=0;i<48;i++){
            const a=i*Math.PI/24,b=.8*Math.sin(2*a);
            points.push(new T.Vector3(Math.cos(a)*Math.cos(b),Math.sin(b),Math.sin(a)*Math.cos(b)));
        }
        g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points,true),48,.04,5,true),new T.MeshStandardMaterial()));
        return g;
    }
    function brush(T){
        const g=new T.Group(),wood=new T.MeshStandardMaterial({color:0xad6538}),bristles=new T.MeshStandardMaterial({color:0x594333});
        const back=new T.Mesh(new T.SphereGeometry(1,20,12),wood);
        back.scale.set(.046,.016,.062);g.add(back);
        const handle=new T.Mesh(new T.CapsuleGeometry(.013,.09,4,10),wood);
        handle.rotation.x=Math.PI/2;handle.position.z=.097;g.add(handle);
        const teeth=new T.InstancedMesh(new T.CylinderGeometry(.004,.003,.023,6),bristles,35),m=new T.Matrix4();
        let i=0;
        for(let x=-2;x<=2;x++)for(let z=-3;z<=3;z++){
            if(x*x+z*z*.5>5)continue;
            teeth.setMatrixAt(i++,m.makeTranslation(x*.016,-.02,z*.016));
        }
        teeth.count=i;g.add(teeth);
        return g;
    }
    function foam(T){
        const mesh=new T.InstancedMesh(new T.SphereGeometry(.018,8,6),
            new T.MeshStandardMaterial({color:0xd6f6ff,transparent:true,opacity:.78,roughness:.12,depthWrite:false}),40);
        const m=new T.Matrix4();
        mesh.frustumCulled=false;
        mesh.userData.rinse=t=>{
            for(let i=0;i<mesh.count;i++){
                const a=i*2.4,u=(i*.133+t*1.7)%1,s=i<20?1.25-u:.38;
                m.makeScale(s,i<20?s:1.5,s).setPosition(Math.sin(a)*.09,
                    i<20?.07*u:.23*(1-u),Math.cos(a)*.18);
                mesh.setMatrixAt(i,m);
            }
            mesh.instanceMatrix.needsUpdate=true;
        };
        return mesh;
    }
    function leash(T){
        const count=14,size=new T.Vector3(),m=new T.Matrix4(),a=new T.Vector3(),b=new T.Vector3(),mid=new T.Vector3();
        const mesh=new T.InstancedMesh(new T.BoxGeometry(.016,.009,1),new T.MeshStandardMaterial({color:0xb5391d}),count);
        mesh.frustumCulled=false;
        mesh.userData.connect=(start,end)=>{
            const sag=Math.min(.23,Math.max(0,2-start.distanceTo(end))*.24);
            a.copy(start);
            for(let i=1;i<=count;i++){
                const t=i/count;
                b.lerpVectors(start,end,t);b.y-=sag*4*t*(1-t);
                mid.lerpVectors(a,b,.5);
                m.lookAt(a,b,mesh.up).scale(size.set(1,1,a.distanceTo(b)+.002)).setPosition(mid);
                mesh.setMatrixAt(i-1,m);a.copy(b);
            }
            mesh.instanceMatrix.needsUpdate=true;
        };
        return mesh;
    }
    return {kennel,catRest,ball,brush,foam,leash};
})();
