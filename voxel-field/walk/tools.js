'use strict';

// The stance solver and the map both use socket locations in metres.
// Scale distances once for the edited height, keeping unit directions intact.
function gardenToolPoses(poses,model,look){
    if(model==='girl')return gardenToolPoses(poses,'elina',{base:'elina',height:1.314});
    if(model!=='elina'||look?.base!==model||!look.height||look.height===1.20)return poses;
    const ratio=look.height/1.20,scaled={};
    for(const [name,pose] of Object.entries(poses)){
        scaled[name]={...pose};
        for(const key of ['origin','toe','target','bowl'])if(pose[key])scaled[name][key]=pose[key].map(v=>v*ratio);
    }
    return scaled;
}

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

// Only the pose is re-timed. The seed, crop and soil still change at the
// original job timestamps, independent of the resident's height.
function gardenFruitHeight(job){
    if(job.kind!=='harvest'||typeof gardenCrops==='undefined')return 0;
    const crop=gardenCrops[job.crop];
    if(!crop)return 0;
    if(crop.habit==='bush')return .36*crop.size;
    if(crop.habit==='stalk')return .54*crop.size;
    if(job.crop==='cucumber'||job.crop==='peas')return .38*crop.size;
    return 0;
}
function gardenWorkPhase(job,t){
    const high=gardenFruitHeight(job);
    if(!high)return t;
    const smooth=THREE.MathUtils.smoothstep;
    return (.34-.24*high)*smooth(t,0,.43)*(1-smooth(t,.54,.98));
}
function poseFieldPickup(actor,pick,dt,ground){
    const t=pick.phase,obj=pick.s||pick,body=actor.body;
    const smooth=THREE.MathUtils.smoothstep;
    pick.entryYaw??=body.rotation.y;
    const turn=pick.yaw-pick.entryYaw;
    body.rotation.y=pick.entryYaw+Math.atan2(Math.sin(turn),Math.cos(turn))*smooth(t,0,.22);
    const berry=pick.i!==undefined;
    actor.play('harvest',24,dt,berry?.25*smooth(t,0,.4)*(1-smooth(t,.6,1)):t);
    if(!Number.isFinite(obj.x)||!Number.isFinite(obj.z))return;
    // Reach the near side of a bush rather than its trunk.
    const edge=berry?.19:0;
    const x=obj.x+edge*Math.sin(pick.yaw),z=obj.z+edge*Math.cos(pick.yaw);
    fitGardenContacts(actor,{kind:'pickup',x,z,surface:ground(x,z),floor:body.position.y,
        contactHeight:berry?.41:.056},t,ground);
}

function poseGardenSpade(person,spade,phase){
    // The soil sampler reads the blade in spade space. Keep the crossbar,
    // pivot and mesh in that same coordinate system for the shorter handle.
    const small=(person.model==='elina'||person.model==='girl'),size=small?.616*person.height/1.20:1;
    if(small)spade.scale.setScalar(size);
    const held=phase>=.20&&phase<.92;
    if(held)placeGardenSpade(spade,person.joints);
    if(!person.grip)return;
    const weight=THREE.MathUtils.smoothstep(phase,.09,.20)*(1-THREE.MathUtils.smoothstep(phase,.92,1));
    const curl=THREE.MathUtils.smoothstep(phase,.16,.21)*(1-THREE.MathUtils.smoothstep(phase,.90,.95));
    if(!weight)return;
    const {body,joints,grip}=person;
    const forward=new THREE.Vector3(0,0,-1).transformDirection(body.matrixWorld);
    const axis=new THREE.Vector3(0,1,0).applyQuaternion(spade.quaternion);
    const crossbar=spade.position.clone().addScaledVector(axis,-.449*size);
    // Pivot about the buried blade to clear the face without dragging
    // the blade out of the furrow. Let the lower hand slide up the shaft.
    const blade=spade.position.clone().addScaledVector(axis,1.04*size);
    const head=joints.head.getWorldPosition(new THREE.Vector3());
    const shoulder=joints.upperarml.getWorldPosition(new THREE.Vector3());
    // При сбросе земли не складываем локоть до упора рядом с плечом.
    const dump=THREE.MathUtils.smoothstep(phase,.60,.68)*(1-THREE.MathUtils.smoothstep(phase,.82,.89));
    const clearance=Math.max(head.sub(crossbar).dot(forward)+(small?.36:.22)*size,
        shoulder.sub(crossbar).dot(forward)+.15*person.height*dump*THREE.MathUtils.smoothstep(person.height,1.48,1.83));
    if(clearance>0){
        const avoid=THREE.MathUtils.smoothstep(phase,.20,.27)*(1-THREE.MathUtils.smoothstep(phase,.85,.92));
        crossbar.addScaledVector(forward,clearance*avoid);
        const next=blade.clone().sub(crossbar).normalize();
        spade.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(axis,next));
        axis.copy(next);
        spade.position.copy(blade).addScaledVector(axis,-1.04*size);
        crossbar.copy(blade).addScaledVector(axis,-1.489*size);
    }
    const upper=joints.upperarmr.getWorldPosition(new THREE.Vector3());
    const elbow=joints.lowerarmr.getWorldPosition(new THREE.Vector3());
    const reach=upper.distanceTo(elbow)+elbow.distanceTo(joints.handr.getWorldPosition(new THREE.Vector3()));
    const slide=THREE.MathUtils.clamp((upper.distanceTo(spade.position)-reach)*1.6+.022*size*dump,0,.22*size);
    const lower=spade.position.clone().addScaledVector(axis,-slide);
    const pole=new THREE.Vector3(1,-1,.2).transformDirection(body.matrixWorld);
    grip.r.reach(lower,axis.clone().negate(),forward,pole,weight,.018*size);
    const across=new THREE.Vector3(-1,0,0).applyQuaternion(spade.quaternion);
    // При развороте лопаты локоть уходит под кисть, затем возвращается наружу.
    const swing=THREE.MathUtils.smoothstep(phase,.585,.655)*(1-THREE.MathUtils.smoothstep(phase,.85,.915));
    pole.set(-.75+.90*swing,-1,.45-.20*swing).transformDirection(body.matrixWorld);
    const lift=forward.clone().addScaledVector(axis,-.75-.5*swing);
    grip.l.reach(crossbar,across,lift,pole,weight,.014*size);
    grip.l.close(curl,.014*size);
    grip.r.close(curl*(1-.09*swing),.018*size);

    // Верхняя кромка полотна измерена на garden-spade.glb. Подносим
    // носок ботинка над выступом, нажимаем и снимаем до подъёма кома.
    const smooth=THREE.MathUtils.smoothstep;
    const press=smooth(phase,.345,.427)*(1-smooth(phase,.489,.59));
    if(press>0){
        const foot=joints.footr.getWorldPosition(new THREE.Vector3());
        const step=spade.localToWorld(new THREE.Vector3(.070,.746,.004));
        const ankle=body.worldToLocal(foot.clone()).y;
        const up=new THREE.Vector3(0,1,0).applyQuaternion(body.quaternion);
        const height=step.clone().sub(foot).dot(up)+ankle;
        const target=step.addScaledVector(forward,-(small?.15:.125)*size)
            .addScaledVector(up,ankle+Math.max(0,-height));
        const delta=target.sub(foot).multiplyScalar(press)
            .addScaledVector(up,.105*size*Math.sin(Math.PI*press));
        const knee=forward.clone().addScaledVector(pole.set(1,0,0).applyQuaternion(body.quaternion),.34);
        fitLimb(joints.thighr,joints.shinr,joints.footr,delta,knee);
    }
}

// The world rod has a fixed crank. In the fishing scene the detailed
// tackle exposes its moving knob instead (poseFishingGrip below).
function poseFishingRod(actor,rod,equip){
    const {body,joints,grip}=actor;
    placeGardenSpade(rod,joints);
    if(!grip)return;
    const smooth=THREE.MathUtils.smoothstep;
    if(actor.model!=='elina'&&actor.model!=='girl'){
        grip.r.close(smooth(equip,.3,.37),.013);
        return;
    }
    const dir=(x,y,z)=>new THREE.Vector3(x,y,z).applyQuaternion(rod.quaternion);
    const local=(x,y,z)=>new THREE.Vector3(x,y,z).applyQuaternion(body.quaternion);
    // Keep the 1.72 m tip above the ground when lifting from knee height.
    const axis=dir(0,1,0);
    if(axis.y<-.04){
        const target=axis.clone().setY(-.04).normalize();
        rod.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(axis,target));
        axis.copy(target);
    }
    const support=smooth(equip,.44,.65);
    rod.position.addScaledVector(local(-.04,0,.04),support);
    grip.r.reach(rod.position,axis,dir(2.5,0,1),local(.6,-1,.65),smooth(equip,.30,.56));
    grip.r.close(smooth(equip,.30,.37),.013);
    grip.r.point(rod.position);
    if(support>0){
        const knob=rod.localToWorld(new THREE.Vector3(.075,.10,.11));
        grip.l.reach(knob,dir(-1,0,0),dir(0,0,1),local(-.65,-1,.3),support);
        grip.l.close(support,true);
    }
}

// The reel stays below the rod. The wrist follows its pitch and the other
// hand moves from the rear grip to the moving crank, independently of roll.
let fishingGripWork;
function poseFishingGrip(actor,holder,knob,blend){
    if(!actor.grip)return;
    const {grip}=actor,small=(actor.model==='elina'||actor.model==='girl'),q=holder.quaternion;
    fishingGripWork??=Array.from({length:7},()=>new THREE.Vector3());
    const [axis,target,leftAxis,approach,centre,tmp,pole]=fishingGripWork;
    axis.set(0,1,0).applyQuaternion(q);
    // Leave enough reach for the far side of the crank's orbit.
    actor.joints.upperarml.getWorldPosition(centre).lerp(actor.joints.upperarmr.getWorldPosition(tmp),.5);
    holder.position.lerp(centre,small?.14:.34).add(tmp.set(-.035,0,0).applyQuaternion(q));
    target.copy(holder.position).addScaledVector(axis,-.112);
    if(knob)target.lerp(knob.getWorldPosition(tmp),blend);
    // Правая рука удерживает удочку. Левая меняет не только ось хвата,
    // но и направление ладони, иначе кисть выворачивается при замахе.
    leftAxis.set(blend,1-blend,0).applyQuaternion(q);
    approach.set(2*(1-blend),.5*blend,-1).applyQuaternion(q);
    grip.l.assist(target,leftAxis,approach,tmp);
    target.sub(holder.position);
    holder.position.add(tmp);
    grip.r.reach(holder.position,axis,tmp.set(small?-2.5:-.82,0,-1).applyQuaternion(q),
        pole.set(.65,-.65,-.8).applyQuaternion(q));
    grip.r.close(1,.013);
    grip.r.point(holder.position);
    grip.l.reach(target.add(holder.position),leftAxis,approach,pole.set(-.65,-.85,.18).applyQuaternion(q));
    grip.l.close(1,.013);
    if(blend>0)grip.l.close(blend,true);
}

// The handle origin is the palm socket. The cutting edge faces local -Z.
function makeWoodAxe(){
    const axe=new THREE.Group(),points=[],index=[];
    const bark=new THREE.MeshStandardMaterial({color:0xb38150,roughness:.85});
    const leather=new THREE.MeshStandardMaterial({color:0x65432c,roughness:.92});
    const steel=new THREE.MeshStandardMaterial({color:0x6b7273,metalness:.48,roughness:.52});
    const edge=new THREE.MeshStandardMaterial({color:0xc5cac6,metalness:.54,roughness:.35});
    const rings=[[-.115,.030,.037,.015],[-.102,.034,.040,.014],[-.06,.015,.017,0],
        [.055,.015,.017,0],[.17,.023,.032,-.013],[.29,.025,.034,-.006],[.43,.024,.033,0]];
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
        const wrap=new THREE.Mesh(new THREE.CylinderGeometry(.018,.018,.016,16),leather);
        wrap.position.set(0,-.043+i*.021,0);wrap.scale.x=.91;axe.add(wrap);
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
    if(!person.grip){placeGardenSpade(axe,joints);return;}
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
    person.grip.l.relax(.13+.09*lift);
    axe.quaternion.copy(orientation).multiply(q().setFromEuler(new THREE.Euler(-1.12+1.24*lift-.12*through,0,-.06-.10*lift,'YXZ')));
    const grip=body.localToWorld(new THREE.Vector3(.13+.13*lift+.09*recovery,
        1.12+.40*lift-.14*recovery,-.49+.18*lift+.23*recovery));
    const axis=v().set(0,1,0).applyQuaternion(axe.quaternion);
    const approach=v().set(0,0,-1).applyQuaternion(axe.quaternion);
    person.grip.r.reach(grip,axis,approach,v().set(.45,-1,.5).applyQuaternion(orientation));
    person.grip.r.close();
    person.grip.r.point(axe.position);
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

// The crop follows seedr in garden-plants.js. Close around the stem at
// detachment, then relax before the produce leaves the hand.
function poseHarvestGrip(actor,work,phase){
    if(!actor.grip||work.kind!=='harvest')return;
    const step=THREE.MathUtils.smoothstep;
    const hold=step(phase,.33,.46)*(1-step(phase,.87,.99));
    if(hold)actor.grip.r.close(hold,work.crop==='carrot'?.016:.025);
}
