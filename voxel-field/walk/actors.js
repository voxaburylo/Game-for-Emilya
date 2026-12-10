'use strict';
async function loadForestActor(type, height, model=type) {
    const {scene,animations}=await new THREE.GLTFLoader().loadAsync('models/'+model+'.glb');
    const body=new THREE.Group();
    body.name=type;
    body.add(scene);
    const mixer=new THREE.AnimationMixer(scene);
    const actions=new Map(animations.map(clip=>[clip.name,mixer.clipAction(clip)]));
    const clips=type==='resident'?{idle:'Idle',walk:'Walking_A',run:'Running_A',swim:'Swim',tread:'Tread',fish:'Fishing',reel:'Reel',equip:'EquipRod',dig:'Dig',plant:'Plant'}:{idle:'Idle',browse:'Eating',walk:'Walk',run:'Gallop'};
    const joints={};
    scene.traverse(node=>{
        if(node.isBone)joints[node.name]=node;
        if(node.isSkinnedMesh)node.frustumCulled=false;
    });
    // glTF bind transforms can differ from the first standing pose. Measure
    // skinned vertices in the posed skeleton before placing the feet on terrain.
    let running=actions.get('Idle');
    running.play();mixer.update(.001);scene.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(scene,true);
    const scale=height/(box.max.y-box.min.y);
    scene.scale.setScalar(scale);
    scene.position.y=-box.min.y*scale;
    scene.rotation.y=Math.PI;
    return {body,joints,duration:name=>actions.get(clips[name]).getClip().duration,play(name,rate,dt,progress){
        const action=actions.get(clips[name]);
        if(action!==running){
            const travel=name==='walk'||name==='run';
            const previousTravel=running===actions.get(clips.walk)||running===actions.get(clips.run);
            const phase=running.time/running.getClip().duration;
            action.reset().setEffectiveWeight(1).play();
            if(travel&&previousTravel)action.time=phase*action.getClip().duration;
            if(name==='reel'||name==='dig'||name==='equip'||name==='plant'){action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;}
            if(running)running.crossFadeTo(action,.22,false);
            running=action;
        }
        action.timeScale=Math.max(.02,Math.min(2.6,rate/24));
        if(progress!==undefined){action.timeScale=0;action.time=Math.min(.999999,progress)*action.getClip().duration;}
        mixer.update(dt);
    }};
}

function fishingRod(){
    const rod=new THREE.Group(), carbon=new THREE.MeshStandardMaterial({color:0x27373a,roughness:.36});
    const cork=new THREE.MeshStandardMaterial({color:0xb88b59,roughness:.88});
    const metal=new THREE.MeshStandardMaterial({color:0x9ba7aa,metalness:.55,roughness:.29});
    function tube(parent,material,r1,r2,length,y){
        const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r2,r1,length,10),material);
        mesh.position.y=y;parent.add(mesh);return mesh;
    }
    tube(rod,cork,.037,.032,.36,.07);
    tube(rod,carbon,.023,.007,1.48,.99);
    tube(rod,metal,.036,.035,.09,.16);
    const reel=tube(rod,metal,.071,.071,.105,.12);
    reel.position.z=.072;reel.rotation.z=Math.PI/2;
    const crank=tube(rod,carbon,.017,.017,.11,.105);
    crank.position.set(.075,.10,.11);crank.rotation.x=.8;
    for(const y of [.42,.78,1.09,1.39,1.70]){
        const r=.024*(1-y/2)+.009;
        const guide=new THREE.Mesh(new THREE.TorusGeometry(r,.005,5,12),metal);
        guide.rotation.x=Math.PI/2;guide.position.set(0,y,r+.012);rod.add(guide);
    }
    rod.scale.set(.38,1,.38);
    return rod;
}

// A small freshwater fish suspended from the hook, with a forked tail and dorsal fin.
function makeCatchFish(){
    const fish=new THREE.Group();
    const coat=new THREE.MeshStandardMaterial({color:0xa6ad70,metalness:.18,roughness:.5});
    const body=new THREE.Mesh(new THREE.SphereGeometry(1,16,10),coat);
    body.scale.set(.22,.085,.048);fish.add(body);
    const fins=new THREE.MeshLambertMaterial({color:0xac724c,side:THREE.DoubleSide});
    function fin(points){
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(points.flatMap(([x,y])=>[x,y,0]),3));
        g.computeVertexNormals();fish.add(new THREE.Mesh(g,fins));
    }
    fin([[-.17,0],[-.32,.095],[-.29,0],[-.17,0],[-.29,0],[-.32,-.08]]);
    fin([[-.08,.06],[-.055,.13],[.065,.07]]);
    const eye=new THREE.SphereGeometry(.012,7,5);
    const iris=new THREE.MeshBasicMaterial({color:0x1c2020});
    for(const side of [-1,1]){
        const e=new THREE.Mesh(eye,iris);e.position.set(.15,.027,side*.034);fish.add(e);
    }
    fish.userData.coat=coat;return fish;
}
