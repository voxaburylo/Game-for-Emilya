'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const THREE={...require('../walk/three.min.js'),GLTFLoader:null};
const read=name=>fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8');
const walk=read('walk');
const noop=()=>{};
const element=()=>({style:{},append:noop,querySelector:element});

// Run the game's tap ordering with real Three raycasts and the litter bag.
// Camera at eye height looks through the instanced trunk down the -Z axis.
function tap({trees=[4],side=0,depth=8,item=7,axe=false,float=false,miss=false,willow=false}={}){
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(60,1,.1,100);
    camera.position.set(-50,1,0);camera.updateMatrixWorld();
    const ray=new THREE.Raycaster();ray.setFromCamera({x:0,y:0},camera);
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(.5,4,.5),new THREE.MeshBasicMaterial(),trees.length);
    mesh.geometry.translate(0,2,0);mesh.geometry.computeBoundingBox();
    mesh.userData.trunks=trees.map((d,i)=>{
        mesh.setMatrixAt(i,new THREE.Matrix4().makeTranslation(-50,0,-d));return [-50,-d];
    });
    const ground=()=>1,earth={landscape:new Map(),treeAt:(x,z)=>x===-50&&trees.includes(-z),pileAt:noop};
    if(willow)earth.landscape.set('-50,-5',{x:-50,z:-5,type:'willow'});
    let action='none';
    const ctx=vm.createContext({THREE,clamp:THREE.MathUtils.clamp,document:{createElement:element,body:element()},
        localStorage:{getItem:()=>null,setItem:noop},camera,ray,treeMeshes:[mesh],ground,earth,
        sightTarget:{value:new THREE.Vector3(-side,0,depth)},nearFloat:float,
        garden:{axeMode:axe,chop:()=>action='chop'},orchard:{tap:()=>false},logs:{pick:noop},
        resident:{position:camera.position},hit:{distance:item+.5,point:new THREE.Vector3(-50,1,-item)},
        life:{open:()=>action='tree'},e:{},look:{}
    });
    vm.runInContext(read('litter'),ctx);
    const litter=ctx.litter=ctx.createLitter(THREE,scene,{earth,ground,message:noop,pickupRoute:()=>()=> 'here'});
    const obj=new THREE.Mesh(new THREE.BoxGeometry(.25,.25,.25),new THREE.MeshBasicMaterial());
    obj.position.set(miss?-49.55:-50,1,-item);obj.updateMatrixWorld();
    const s={x:obj.position.x,z:-item,obj,key:'test',kind:'can'};
    obj.userData.litter=s;litter.spots.push(s);
    const helpers=walk.slice(walk.indexOf('    function pointerRay('),walk.indexOf('    function lookDown('));
    const branch=walk.slice(walk.indexOf('            if(!garden.axeMode&&orchard.tap'),walk.indexOf('            else if(nearFloat)fishing.reel'));
    vm.runInContext(helpers+'\n(function(){'+branch+'\n})()',ctx);
    litter.update(camera.position,1,false);
    return litter.bag?'bag':action;
}
test('Видимый мусор за исчезающим деревом попадает в мешок',()=>{
    assert.equal(tap(),'bag');
    assert.equal(tap({trees:[1],side:8}),'bag');
});
test('Предмет перед стволом можно поднять, за непрозрачным стволом нельзя',()=>{
    assert.equal(tap({side:8,item:3}),'bag');
    assert.equal(tap({side:8}),'tree');
    assert.equal(tap({trees:[1,4],side:8}),'tree');
    assert.equal(tap({trees:[1],willow:true}),'tree');
});
test('Промах рядом с мусором оставляет меню дерева, топор и поплавок сохраняют приоритет',()=>{
    assert.equal(tap({trees:[],miss:true}),'bag'); // На открытой земле сохраняется допуск касания.
    assert.equal(tap({miss:true}),'tree');
    assert.equal(tap({axe:true}),'chop');
    assert.equal(tap({float:true}),'tree');
});
