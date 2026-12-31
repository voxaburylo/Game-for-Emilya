'use strict';
// 31.12.2026, дом и стройка: дом целиком в кадре, пол на всю комнату, пятно у двери,
// край кровати, ноги в ванне, гость за столом садится на отодвинутый стул.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context,THREE,noop}=require('../tools/actor-harness');
const WALK=path.join(__dirname,'..','walk'),read=f=>fs.readFileSync(path.join(WALK,f),'utf8');
Object.assign(context,{performance,window:{dispatchEvent:noop},CustomEvent:class {},kitchenRecipes:{}});
vm.runInContext(read('object-acts.js'),context);
const v=(...a)=>new THREE.Vector3(...a);

test('Кадр стройки: дом с крышей целиком между верхними кнопками и меню, середина дома на месте',()=>{
    const src=read('walk.js'),at=src.indexOf('function fitBuildView(');
    assert.ok(at>0);
    const ctx=vm.createContext({clamp:(x,a,b)=>Math.min(b,Math.max(a,x))});
    vm.runInContext(src.slice(at,src.indexOf('\nfunction walkingCamera',at)),ctx);
    for(const [w,h,top,bottom,side] of [[390,844,116,420,8],[1024,768,74,325,132],[844,390,55,200,8]])
        for(const [size,high] of [[5,3],[5,5.5],[9,8]])for(const yaw of [0,Math.PI/2])for(const pitch of [.62,.95]){
            const box=new THREE.Box3(v(-size/2,9,-size/2),v(size/2,9+high,size/2)),focus=v(0,9,0);
            const camera=new THREE.PerspectiveCamera(48,w/h,.1,500);
            const {zoom,lift}=ctx.fitBuildView(THREE,camera,{box,focus,yaw,pitch,top,bottom,side,w,h});
            const d=9*zoom;
            camera.position.set(-Math.sin(yaw)*d*Math.cos(pitch),9+1.35+d*Math.sin(pitch),-Math.cos(yaw)*d*Math.cos(pitch));
            camera.lookAt(0,9.6,0);camera.setViewOffset(w,h,0,Math.round(lift),w,h);camera.updateMatrixWorld();
            const ys=[];for(let i=0;i<8;i++)ys.push((1-v(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z).project(camera).y)/2*h);
            const name=[w,h,size,high,yaw,pitch].join();
            assert.ok(zoom<=3.4&&zoom>=1.3,name);
            assert.ok(Math.abs((Math.min(...ys)+Math.max(...ys))/2-(top+h-bottom)/2)<2,'посередине окна '+name);
            if(zoom<3.4)assert.ok(Math.min(...ys)>=top-2&&Math.max(...ys)<=h-bottom+2,name);
        }
});

test('Дверь с открытой створкой не бросает чёрного пятна на пол, а стул бросает',()=>{
    const ctx=vm.createContext({THREE,console,globalThis:{}});
    vm.runInContext(read('contact-shade.js'),ctx);
    const scene=new THREE.Scene(),root=new THREE.Group();root.name='furniture';scene.add(root);
    const put=(w,h,d)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d).translate(0,h/2,0),new THREE.MeshBasicMaterial());root.add(o);return o;};
    put(.5,.9,.5);put(1,2.1,.9).userData.inWall=true;
    const shade=ctx.createContactShade(THREE,scene,null,{earth:{revision:0,walls:new Map(),landscape:new Map()},sun:null,mobile:true});
    scene.updateMatrixWorld();shade.update(1);
    let blobs;scene.traverse(o=>{if(o.isInstancedMesh)blobs=o;});assert.equal(blobs.count,1);
    assert.match(read('furniture.js'),/function openWall\(item\)\{item\.obj\.userData\.inWall=true;/);
});

test('Комната под пальцем: все её клетки, соседняя за стеной не попадает',()=>{
    const el=()=>({dataset:{},style:{},append(){},querySelectorAll:()=>[],addEventListener(){}});
    const ctx=vm.createContext({console,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),soilHeight:()=>0,performance,addEventListener(){},CustomEvent:class{},
        localStorage:{getItem:()=>null,setItem(){}},document:{head:el(),body:el(),createElement:el,addEventListener(){},dispatchEvent(){}}});
    ctx.window=ctx;for(const f of ['river','earth'])vm.runInContext(read(f+'.js'),ctx);
    const earth=ctx.forestEarth({x:-6,z:-6,width:24,depth:24,plants:[],heights:Array.from({length:576},()=>8)});
    for(let x=0;x<7;x++)for(let z=0;z<4;z++)earth.landscape.set(x+','+z,{x,z,type:'foundation',deck:9});
    for(let z=0;z<4;z++)earth.walls.set('z:4,'+z,{x:4,z,axis:'z',material:'white-brick',deck:9});
    assert.equal(earth.roomAt(1,1).length,16);assert.equal(earth.roomAt(5,2).length,12);assert.equal(earth.roomAt(9,9),null);
});

async function home(items,at){
    const scene=new THREE.Scene(),person=await context.loadForestActor('resident',1.76,'mark'),resident=person.body;
    scene.add(resident);resident.position.copy(at);
    const list=items.map(([id,x,z,size,rot=0])=>{
        const obj=new THREE.Mesh(new THREE.BoxGeometry(...size).translate(0,size[1]/2,0),new THREE.MeshBasicMaterial());
        obj.position.set(x,0,z);obj.rotation.y=rot;scene.add(obj);
        return {id,x,z,y:0,rot,obj,size:v(...size)};
    });
    context.document.createElement=()=>({querySelector:()=>({style:{}}),style:{},append(){}});
    let target;
    const acts=context.createObjectActs(THREE,{scene,person,resident,furniture:{items:list},
        walkTo:p=>target=p,currentTarget:()=>target,message:noop,react:noop});
    const run=(sec,each)=>{for(let i=0;i<sec*20;i++){acts.update(.05);acts.pose(.05);each?.(i);}scene.updateMatrixWorld(true);};
    return {scene,person,resident,acts,items:list,run};
}

test('В ванне ноги лежат внутри, а не выходят сквозь дно и борт',async()=>{
    for(const rot of [0,Math.PI,Math.PI/2]){
        const {person,acts,items,run}=await home([['bath_tub',0,0,[1.67,.7,.79],rot]],v(0,0,1.1));
        const tub=items[0],src=read('object-acts.js');
        const m=/spot:\{x:(item\.x[^,]*),z:(item\.z[^,]*),y:\(item\.y\|\|0\)\+\.12/.exec(src);assert.ok(m);
        const spot={x:Function('item','return '+m[1])(tub),z:Function('item','return '+m[2])(tub),y:.12,yaw:rot+Math.PI/2,pose:'sit'};
        acts.perform('bath',{item:tub,spot,approach:{x:0,z:1.1},seconds:10,mood:'sit'});
        run(4);
        for(const s of ['l','r']){
            const p=tub.obj.worldToLocal(person.joints['foot'+s].getWorldPosition(v()));
            assert.ok(p.y>.12&&p.y<.35,'ступня над дном: '+p.y);
            assert.ok(Math.abs(p.x)<.6&&Math.abs(p.z)<.28,'ступня в ванне: '+p.x+' '+p.z);
            const knee=person.joints['shin'+s].getWorldPosition(v());
            assert.ok(knee.y>person.joints['foot'+s].getWorldPosition(v()).y+.15,'колени вверх');
        }
    }
});

test('Гость за обедом отодвигает стул, садится и ест, потом стул на прежнем месте',async()=>{
    const {scene,acts,items,run}=await home([['round_wooden_table_01',0,0,[1.3,.76,1.3]],
        ['dining_chair_02',0,-.95,[.43,.97,.57]],['dining_chair_02',0,.95,[.43,.97,.57],Math.PI]],v(-.6,0,-.95));
    const guest=await context.loadForestActor('resident',1.35,'lina');scene.add(guest.body);guest.body.position.set(1.4,0,2);
    const [table,hers,his]=items,stood=his.obj.position.clone();
    acts.perform('eat',{item:hers,table,spot:{x:0,z:-.95,y:.47,yaw:Math.PI,pose:'sit'},approach:{x:-.6,z:-.95},dinnerId:'saladCooked',prop:'plate',seconds:8});
    let moved=0,sat=0,step=0;const last=guest.body.position.clone();
    run(16,()=>{
        if(!acts.dine(guest,guest.body,.05))return;
        moved=Math.max(moved,his.obj.position.distanceTo(stood));
        const p=guest.body.position;step=Math.max(step,Math.hypot(p.x-last.x,p.z-last.z));last.copy(p);
        if(Math.hypot(p.x,p.z-.95)<.12)sat++;
    });
    assert.ok(moved>.15,'стул отодвинули: '+moved);
    assert.ok(sat>60,'сидит хотя бы три секунды: '+sat/20);
    assert.ok(step<.2,'без рывков: '+step);
    acts.cancel(true);run(2);
    assert.ok(his.obj.position.distanceTo(stood)<1e-6);
});

test('На край кровати садятся сбоку, а нечего есть — открываются рецепты',()=>{
    const src=read('object-acts.js');
    assert.match(src,/add\('Сесть на край'[^\n]*restSide\(item\)/);
    assert.match(src,/нет готовой еды\.'\);cookHelp\(\)/);
    assert.match(src,/if\(!foodToEat\(\)\)\{[^\n]*cookHelp\(\)/);
});
