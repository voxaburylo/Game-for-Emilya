'use strict';
async function loadForestActor(type, height) {
    const {scene,animations}=await new THREE.GLTFLoader().loadAsync('models/'+type+'.glb');
    const body=new THREE.Group();
    body.name=type;
    body.add(scene);
    const mixer=new THREE.AnimationMixer(scene);
    const actions=new Map(animations.map(clip=>[clip.name,mixer.clipAction(clip)]));
    const clips=type==='resident'?{idle:'Idle',walk:'Walking_A',run:'Running_A'}:{idle:'Idle',browse:'Eating',walk:'Walk',run:'Gallop'};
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
    return {body,joints,play(name,rate,dt){
        const action=actions.get(clips[name]);
        if(action!==running){
            action.reset().play();
            if(running)running.crossFadeTo(action,.22,false);
            running=action;
        }
        action.timeScale=Math.max(.35,Math.min(2,rate/24));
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
    return rod;
}
