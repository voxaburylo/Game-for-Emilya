'use strict';

// The shaft follows +Y from the lower hand to the blade; the socket sets the roll.
async function loadGardenSpade() {
    const { scene } = await new THREE.GLTFLoader().loadAsync('models/garden-spade.glb');
    return scene;
}

const placeGardenSpade = (() => {
    const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
    const basis = new THREE.Matrix4();
    return (spade, joints) => {
        joints.rodgripr.getWorldPosition(spade.position);
        joints.rodguider.getWorldPosition(y).sub(spade.position).normalize();
        joints.toolright.getWorldPosition(x).sub(spade.position);
        x.addScaledVector(y,-x.dot(y)).normalize();
        z.crossVectors(x,y);
        spade.quaternion.setFromRotationMatrix(basis.makeBasis(x,y,z));
    };
})();

// The handle origin is the palm socket. The cutting edge faces local -Z.
function makeWoodAxe(){
    const axe=new THREE.Group(),points=[],index=[];
    const bark=new THREE.MeshStandardMaterial({color:0xb38150,roughness:.85});
    const leather=new THREE.MeshStandardMaterial({color:0x65432c,roughness:.92});
    const steel=new THREE.MeshStandardMaterial({color:0x6b7273,metalness:.48,roughness:.52});
    const edge=new THREE.MeshStandardMaterial({color:0xc5cac6,metalness:.54,roughness:.35});
    const rings=[[-.115,.030,.037,.015],[-.102,.034,.040,.014],[-.06,.026,.033,.007],
        [.02,.024,.030,0],[.17,.023,.032,-.013],[.29,.025,.034,-.006],[.43,.024,.033,0]];
    for(const [y,w,d,offset] of rings){
        for(let j=0;j<12;j++){
            const a=j*Math.PI/6;points.push(w*Math.cos(a),y,offset+d*Math.sin(a));
            const k=points.length/3-1,next=j===11?k-11:k+1;
            if(y>rings[0][0])index.push(k-12,k,next,next,next-12,k-12);
        }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));geo.setIndex(index);geo.computeVertexNormals();
    axe.add(new THREE.Mesh(geo,bark));
    for(let i=0;i<5;i++){
        const wrap=new THREE.Mesh(new THREE.CylinderGeometry(.032,.032,.016,12),leather);
        wrap.position.set(0,-.076+i*.019,.008-i*.0015);wrap.scale.x=.91;axe.add(wrap);
    }
    function blade(profile,width,material){
        const shape=new THREE.Shape();
        profile.forEach(([forward,height],i)=>shape[i?'lineTo':'moveTo'](forward,height));
        shape.closePath();
        const g=new THREE.ExtrudeGeometry(shape,{depth:width,bevelEnabled:true,bevelSize:.003,bevelThickness:.003,bevelSegments:2});
        g.translate(0,0,-width/2);g.rotateY(Math.PI/2);axe.add(new THREE.Mesh(g,material));
    }
    blade([[-.055,.41],[.046,.413],[.12,.432],[.164,.455],[.183,.419],[.19,.37],[.18,.316],
        [.158,.277],[.111,.314],[.049,.335],[-.055,.334]],.052,steel);
    blade([[.161,.453],[.18,.461],[.199,.427],[.209,.379],[.20,.321],[.176,.257],[.157,.277],
        [.18,.316],[.19,.37],[.183,.419]],.021,edge);
    return axe;
}

// Three strokes share the same contact point. The last recovery settles at the hip.
function axeStroke(time){
    const t=Math.min(1,(time%1.0));
    const ease=x=>x*x*(3-2*x);
    const lift=t<.55?ease(t/.55):t<.78?1-ease((t-.55)/.23):0;
    const through=t<.78?0:Math.sin((t-.78)/.22*Math.PI);
    return {lift:time>=3?0:lift,through:time>=3?0:through};
}
function poseWoodAxe(person,axe,time){
    const {joints,body}=person,{lift,through}=axeStroke(time);
    const v=()=>new THREE.Vector3(),q=()=>new THREE.Quaternion();
    body.updateWorldMatrix(true,true);
    // The underlying clip holds a fishing rod with two hands. Put the
    // unused hand beside the near hip, following the actor's rotation,
    // scale and slope rather than leaving it across the working wrist.
    const orientation=body.getWorldQuaternion(q());
    const shoulder=body.worldToLocal(joints.upperarml.getWorldPosition(v()));
    const recovery=THREE.MathUtils.smoothstep(time,2.84,3.57);
    const balance=lift-.18*through-.35*recovery;
    const free=body.localToWorld(shoulder.add(v().set(-.052-.042*balance,
        -.32-.04*balance,-.20+.10*balance)));
    const pole=v().set(-.54,-.85,.65).applyQuaternion(orientation);
    fitLimb(joints.upperarml,joints.lowerarml,joints.handl,
        free.sub(joints.handl.getWorldPosition(v())),pole);
    const hand=joints.handr;
    placeGardenSpade(axe,joints);
    const socket=axe.quaternion.clone(),wrist=hand.getWorldQuaternion(q());
    // Keep the raised prop in front of the face, including for tall
    // avatars. The impact and recovery poses stay on the existing path.
    const desired=orientation.multiply(q().setFromEuler(new THREE.Euler(-1.12+1.24*lift-.12*through,0,-.06-.10*lift,'YXZ')));
    hand.quaternion.copy(hand.parent.getWorldQuaternion(q()).invert().multiply(desired).multiply(socket.invert()).multiply(wrist));
    hand.updateWorldMatrix(false,true);
    const grip=body.localToWorld(new THREE.Vector3(.13+.13*lift+.09*recovery,
        1.12+.40*lift-.14*recovery,-.49+.18*lift+.23*recovery));
    fitLimb(joints.upperarmr,joints.lowerarmr,hand,grip.sub(joints.rodgripr.getWorldPosition(v())));
    placeGardenSpade(axe,joints);
}

// Reuse one small batch for the chips at each blade contact.
function woodChips(scene){
    const mesh=new THREE.InstancedMesh(new THREE.TetrahedronGeometry(.033),new THREE.MeshLambertMaterial({color:0xc3915b}),7);
    mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh);
    const pose=new THREE.Object3D(),origin=new THREE.Vector3();
    let age=1,heading=0;
    return (work,axe,dt)=>{
        age+=dt;
        if(work?.kind==='chop'){
            const hits=Math.min(3,Math.floor(work.time+.220001));
            if(hits>(work.chipHits||0)){
                work.chipHits=hits;age=0;heading=work.yaw;
                axe.localToWorld(origin.set(0,.37,-.196));
            }
        }
        mesh.visible=age<.42;
        if(!mesh.visible)return;
        for(let i=0;i<mesh.count;i++){
            const a=heading+(i-3)*.35,speed=.65+.24*(i%3);
            pose.position.copy(origin);pose.position.x+=Math.sin(a)*speed*age;pose.position.z+=Math.cos(a)*speed*age;
            pose.position.y+=(1.05+.16*(i%4))*age-4.9*age*age;
            pose.rotation.set(age*(i+2),a,age*7);pose.scale.set(.66,1.28,.43).multiplyScalar(1-age/.42);
            pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
        }
        mesh.instanceMatrix.needsUpdate=true;
    };
}

// Build a bark cylinder with two cut faces. All timber on the ground shares a draw call.
function groundTimber(scene,earth,ground){
    const vertices=[],colors=[],indices=[],color=new THREE.Color(),segments=14;
    function ring(x,r,tint,bark){
        const start=vertices.length/3;
        for(let j=0;j<segments;j++){
            const a=j*2*Math.PI/segments,radius=r*(1+.045*Math.sin(3*a)+.032*Math.cos(5*a));
            vertices.push(x,radius*Math.cos(a),radius*Math.sin(a));
            color.setHex(tint).multiplyScalar(bark ? .81+.25*Math.cos(j*4.2) : 1);
            colors.push(color.r,color.g,color.b);
        }
        return start;
    }
    function join(a,b,reverse=false){
        for(let j=0;j<segments;j++){
            const k=(j+1)%segments;
            if(reverse)indices.push(a+j,b+j,a+k,a+k,b+j,b+k);
            else indices.push(a+j,a+k,b+j,a+k,b+k,b+j);
        }
    }
    join(ring(-.53,.135,0x77563d,true),ring(.53,.126,0x876047,true));
    for(const sign of [-1,1]){
        let prev=ring(sign*.53,sign<0?.135:.126,0x684933,false);
        for(const [radius,tint] of [[.112,0xd7aa70],[.084,0xe9c18c],[.079,0xb98654],[.051,0xe3b783],[.046,0xbc8c5b],[0,0xdbad77]]){
            const next=ring(sign*.531,radius,tint,false);join(prev,next,sign<0);prev=next;
        }
    }
    const geometry=new THREE.BufferGeometry();geometry.setIndex(indices);
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
    const material=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    const pose=new THREE.Object3D(),along=new THREE.Vector3(),axis=new THREE.Vector3(1,0,0);
    let mesh=null,capacity=0,revision=-1;
    const owners=[];
    function update(){
        if(revision===earth.revision)return;
        revision=earth.revision;owners.length=0;
        const needed=3*earth.piles.size;
        if(needed>capacity){
            if(mesh){scene.remove(mesh);mesh.dispose();}
            capacity=Math.max(needed,capacity*2,12);
            mesh=new THREE.InstancedMesh(geometry,material,capacity);mesh.frustumCulled=false;scene.add(mesh);
        }
        if(!mesh)return;
        for(const pile of earth.piles.values()){
            if(!earth.pileAt(pile.x,pile.z))continue;
            for(let i=0;i<3;i++){
                const a=pile.yaw+.42+(i-1)*.11,dx=Math.cos(a),dz=Math.sin(a);
                const x=pile.x-dz*(i-1)*.26,z=pile.z+dx*(i-1)*.26;
                const low=ground(x-.51*dx,z-.51*dz),high=ground(x+.51*dx,z+.51*dz);
                pose.position.set(x,Math.max(ground(x,z),(low+high)/2)+.13,z);
                pose.quaternion.setFromUnitVectors(axis,along.set(dx,(high-low)/1.02,dz).normalize());
                pose.scale.set(1-.08*i,1,1);pose.updateMatrix();
                mesh.setMatrixAt(owners.length,pose.matrix);owners.push(pile);
            }
        }
        mesh.count=owners.length;mesh.instanceMatrix.needsUpdate=true;mesh.visible=mesh.count>0;
        mesh.computeBoundingSphere();
    }
    return {update,pick(ray,limit){
        if(!mesh?.count)return null;
        const hit=ray.intersectObject(mesh)[0];return hit&&hit.distance<limit+.08?owners[hit.instanceId]:null;
    }};
}
