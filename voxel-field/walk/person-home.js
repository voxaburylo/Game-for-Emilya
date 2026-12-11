'use strict';
// Комната для проверки: настоящая мебель из игры и точки, где житель с ней взаимодействует.
const Home=(()=>{
    const loader=new THREE.GLTFLoader();
    const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
    // x — вправо, z — к зрителю. rot — поворот вокруг вертикали.
    const layout={
        sofa:{file:'sofa_02',x:-1.55,z:-1.35,rot:0},
        tvstand:{file:'side_table_01',x:-1.55,z:1.05,rot:Math.PI},
        tv:{file:'Television_01',x:-1.55,z:1.05,y:.55,rot:Math.PI},
        table:{file:'round_wooden_table_02',x:1.45,z:.65,rot:0},
        chair:{file:'dining_chair_02',x:1.45,z:-.05,rot:0},
        bed:{file:'GothicBed_01',x:1.55,z:-1.75,rot:Math.PI/2},
        stove:{file:'electric_stove',x:-2.75,z:-.05,rot:Math.PI/2}
    };
    async function build(scene){
        const group=new THREE.Group();scene.add(group);
        const objects={};
        // Пол и две стены.
        const floorTex=new THREE.CanvasTexture((()=>{const c=document.createElement('canvas');c.width=c.height=512;const g=c.getContext('2d');
            for(let i=0;i<8;i++){g.fillStyle=i%2?'#c79d6d':'#bf9363';g.fillRect(0,i*64,512,64);g.fillStyle='rgba(80,50,20,.25)';g.fillRect(0,i*64,512,2);
                for(let k=0;k<3;k++){g.fillRect(((i*137+k*211)%512),i*64,2,64);}}return c;})());
        floorTex.wrapS=floorTex.wrapT=THREE.RepeatWrapping;floorTex.repeat.set(3,3);floorTex.colorSpace=THREE.SRGBColorSpace;
        const floor=new THREE.Mesh(new THREE.PlaneGeometry(7,5.6),new THREE.MeshStandardMaterial({map:floorTex,roughness:.8}));
        floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;floor.name='floor';group.add(floor);
        const wallMat=new THREE.MeshStandardMaterial({color:'#e9dcc7',roughness:.95});
        const back=new THREE.Mesh(new THREE.BoxGeometry(7,2.6,.1),wallMat);back.position.set(0,1.3,-2.85);back.receiveShadow=true;group.add(back);
        const left=new THREE.Mesh(new THREE.BoxGeometry(.1,2.6,5.6),wallMat);left.position.set(-3.5,1.3,0);left.receiveShadow=true;group.add(left);
        const rug=new THREE.Mesh(new THREE.CircleGeometry(1.0,48),new THREE.MeshStandardMaterial({color:'#7a9a8c',roughness:1}));
        rug.rotation.x=-Math.PI/2;rug.position.set(-1.55,.005,-.15);rug.scale.set(1.25,.85,1);rug.receiveShadow=true;group.add(rug);
        await Promise.all(Object.entries(layout).map(async([key,l])=>{
            const base='furniture/'+l.file+'/'+l.file;
            await Promise.all([Assets.need(base+'.gltf'),Assets.need(base+'.bin')]);
            const g=await loader.loadAsync(base+'.gltf');
            const o=g.scene;o.position.set(l.x,l.y||0,l.z);o.rotation.y=l.rot;
            o.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;m.userData.item=key;}});
            o.userData.item=key;group.add(o);objects[key]=o;
        }));
        // Экран телевизора светится, когда его смотрят.
        const screen=new THREE.Mesh(new THREE.PlaneGeometry(.5,.29),new THREE.MeshBasicMaterial({color:'#1d2430'}));
        screen.position.set(-1.55,.55+.255,1.05-.035);screen.rotation.y=Math.PI;group.add(screen);
        return {group,objects,screen,layout};
    }
    return {build,layout};
})();
