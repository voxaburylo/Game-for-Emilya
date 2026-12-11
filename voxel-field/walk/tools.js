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
    const hand=joints.handr;
    placeGardenSpade(axe,joints);
    const socket=axe.quaternion.clone(),wrist=hand.getWorldQuaternion(q());
    const desired=body.getWorldQuaternion(q()).multiply(q().setFromEuler(new THREE.Euler(-1.12+1.94*lift-.12*through,0,-.06-.30*lift,'YXZ')));
    hand.quaternion.copy(hand.parent.getWorldQuaternion(q()).invert().multiply(desired).multiply(socket.invert()).multiply(wrist));
    hand.updateWorldMatrix(false,true);
    const recovery=THREE.MathUtils.smoothstep(time,2.84,3.57);
    const grip=body.localToWorld(new THREE.Vector3(.13+.16*lift+.09*recovery,
        1.12+.40*lift-.14*recovery,-.49+.46*lift+.23*recovery));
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
