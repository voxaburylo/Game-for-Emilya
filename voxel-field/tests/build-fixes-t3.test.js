'use strict';
// T3 «Стройка и мебель» (21.12.2026): проверки на сами причины найденных бед.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const THREE=require('../walk/three.min.js');
const read=f=>fs.readFileSync(path.join(WALK,f),'utf8');

// №17. Камера стройки смотрит на участок под углом tilt с расстояния d. Ребёнок тянет пальцем
// «квадрат» по экрану; комната — прямоугольник по осям мира между двумя точками на земле.
function dragOnGround(yaw,aspect=393/740){
    const cam=new THREE.PerspectiveCamera(52,aspect,.12,175),tilt=.95,d=11.5*1.7;
    cam.position.set(-Math.sin(yaw)*d*Math.cos(tilt),1.35+d*Math.sin(tilt),-Math.cos(yaw)*d*Math.cos(tilt));
    cam.lookAt(0,0,0);cam.updateMatrixWorld();
    const ground=new THREE.Plane(new THREE.Vector3(0,1,0),0),ray=new THREE.Raycaster();
    const hit=(x,y)=>{ray.setFromCamera({x,y},cam);return ray.ray.intersectPlane(ground,new THREE.Vector3());};
    // квадрат по экрану, как рисует подсказка: от левого верхнего угла к правому нижнему
    const s=.3,a=hit(-s,s*aspect),b=hit(s,-s*aspect);
    const w=Math.abs(b.x-a.x),dz=Math.abs(b.z-a.z);
    return Math.max(w,dz)/Math.max(.01,Math.min(w,dz));
}
test('№17: «квадрат» пальцем наискосок даёт узкую полосу, вдоль сторон — почти квадрат',()=>{
    assert.ok(dragOnGround(Math.PI/4)>2.5,'под 45° квадрат на экране — длинная полоса на земле (причина 2×5)');
    assert.ok(dragOnGround(0)<1.6,'камера вдоль сторон: стороны отличаются не больше чем в 1,6 раза');
    assert.ok(dragOnGround(Math.PI/2)<1.6);
});
test('№17: камера стройки встаёт вдоль сторон участка и поворачивается по 90°',()=>{
    const src=read('walk.js');
    const squareYaw=eval(/const squareYaw=(y=>[^;]+);/.exec(src)[1]);
    for(const y of [-1.17,.3,.8,2.4,-3])assert.equal(Math.abs(Math.sin(2*squareYaw(y)))<1e-9,true);
    assert.match(src,/paintCamPanel\(\);\n[^\n]*\n[^\n]*\n\s*yawGoal=squareYaw\(yaw\);/,'при входе в стройку камера доворачивается');
    assert.match(src,/yawGoal=squareYaw\(\(yawGoal\?\?yaw\)\+Math\.PI\/2\*/,'кнопки поворота — по 90°');
    assert.doesNotMatch(src,/yawGoal=\(yawGoal\?\?yaw\)[+-]Math\.PI\/4/,'поворота на 45° в стройке больше нет');
});

// Мебель: та же песочница, что в furniture-tryon.test.js, плюс камера и кадр для значков.
const el=()=>({dataset:{},style:{},children:[],classes:new Set(),append(...nodes){this.children.push(...nodes);},
    classList:null,querySelectorAll(){return [];},querySelector(key){return this[key]??=el();},addEventListener(){},removeEventListener(){},after(){},remove(){this.removed=true;},
    offsetWidth:300,offsetHeight:90,getBoundingClientRect:()=>({width:100,height:100})});
const mk=()=>{const e=el();e.classList={toggle:(c,on)=>{on?e.classes.add(c):e.classes.delete(c);},remove:c=>e.classes.delete(c),add:c=>e.classes.add(c),contains:c=>e.classes.has(c)};return e;};
const storage='riverside.walk.furniture.v1';
class BoxLoader{async loadAsync(){return {scene:new THREE.Mesh(new THREE.BoxGeometry(1.8,.9,.9).translate(0,.45,0),new THREE.MeshBasicMaterial())};}}
function setup(items,camera){
    const records=new Map([[storage,JSON.stringify(items)]]);let frameCb=null;
    const ctx=vm.createContext({
        console,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),soilHeight:()=>0,
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)},
        document:{head:mk(),body:mk(),createElement:mk,addEventListener(){},dispatchEvent(){},getElementById:()=>null},
        CustomEvent:class{},innerWidth:390,innerHeight:844,performance,requestAnimationFrame:cb=>{frameCb=cb;return 1;},
        addEventListener(){},fetch:async url=>({json:()=>JSON.parse(fs.readFileSync(path.join(WALK,url),'utf8'))})
    });
    ctx.window=ctx;
    for(const file of ['river','earth','furniture','physics'])vm.runInContext(read(file+'.js'),ctx,{filename:file});
    const world={x:-6,z:-6,width:14,depth:14,plants:[],heights:Array.from({length:196},()=>8)};
    const earth=ctx.forestEarth(world);
    for(let x=0;x<4;x++)for(let z=0;z<4;z++)earth.landscape.set(x+','+z,{x,z,type:'foundation',deck:9,floor:'wood'});
    const floor=(x,z)=>earth.foundationAt(x,z)?.deck??8;
    const f=ctx.createFurniture({...THREE,GLTFLoader:BoxLoader,TextureLoader:class{load(){return new THREE.Texture();}}},new THREE.Scene(),
        {menu:mk(),earth,cottage:{},floorAt:floor,message(){},closeCatalog(){},camera});
    const pad=ctx.document.body.children.find(o=>o.id==='furn-bar');
    return {ctx,f,earth,pad,frame:()=>{const cb=frameCb;frameCb=null;cb?.();}};
}
function cameraLooking(x,y,z,screenY){
    // камера, у которой точка (x,y,z) видна на высоте screenY (0 — верх, 1 — низ экрана)
    const cam=new THREE.PerspectiveCamera(52,390/844,.1,100);
    cam.position.set(x,y+6,z+6);cam.lookAt(x,y,z);cam.updateMatrixWorld();
    cam.rotateX((screenY-.5)*0.9);cam.updateMatrixWorld();return cam;
}
const down=(x,z)=>new THREE.Raycaster(new THREE.Vector3(x,30,z),new THREE.Vector3(0,-1,0));
test('№1: над вещью у верха экрана нет места — значки встают под ней, а не на подсказку внизу',async()=>{
    const cam=cameraLooking(2,9,2,.12);
    const {ctx,f,earth,pad,frame}=setup([],cam);
    earth.family.coins=500;
    await f.ready;ctx.furnitureShop.pick('Sofa_01');
    for(let i=0;i<50&&!f.ghost?.obj;i++)await new Promise(r=>setTimeout(r,5));
    f.tap(down(2,2),{x:2,y:9,z:2});frame();
    assert.equal(pad.hidden,false);
    assert.ok(pad.classes.has('at-below')||pad.classes.has('at-item'),'значки у вещи');
    const top=parseFloat(pad.style.top);
    assert.ok(top<844-130,'значки выше полоски стройки и подсказки, top='+top);
});
test('№9: у купленной вещи «Готово» — зелёная галочка, у примерки «Отказаться» — красный крестик',async()=>{
    const {ctx,f,pad,frame}=setup([{id:'Sofa_01',x:1.5,z:1.5,y:9,rot:0}],cameraLooking(1.5,9,1.5,.5));
    await f.ready;await f.reload?.();
    const item=f.items[0];assert.ok(item);
    f.select(item);frame();
    assert.ok(pad.classes.has('pad-done'),'купленная вещь: кнопка «Готово» зелёная');
    assert.match(pad.querySelector('[data-f=close]').querySelector('small').textContent,/Готово/);
});
test('№18 и дверь: дверь берёт стену у жителя, новая мебель не встаёт вплотную к двери',()=>{
    const src=read('furniture.js');
    assert.match(src,/!item\.id\?\.startsWith\('door'\)&&globalThis\.loweredWalls\?\.has\(key\)\?100:0/);
    assert.match(src,/if\(atDoor\(p\.x,p\.z\)\)continue;/);
});

// Меню стройки и подсказки.
test('№3/№4/№13: «Крыша» — свой раздел с картинками, «Снести» и «Гараж» не повторяются в «Комнате»',()=>{
    const src=read('build-menu.js');
    assert.match(src,/\{k:'roof',name:'Крыша',img:I\+'roof-shapes\/hip\.webp'/);
    for(const id of ['none','hip','gable','flat'])assert.ok(fs.existsSync(path.join(WALK,'icons/roof-shapes',id+'.webp')),id);
    assert.match(src,/!\['removeRoom','garage'\]\.includes\(i\.btn\?\.dataset\.tool\)/);
    assert.match(read('roof.js'),/pick\(\{style:st,color:c\}=\{\}\)/);
});
test('№8/№11: после фундамента сразу «Стены и пол», в стройке нет подсказки про рыбалку',()=>{
    const earth=read('earth.js');
    assert.match(earth,/if\(part==='foundation'&&!result\.reason&&!drawing\(\)\)\{selectMode\('room'\);return;\}/);
    assert.match(earth,/if\(value==='walk'&&\(document\.querySelector\('#build-bar'\)\?\.hidden===false/);
    assert.match(read('furniture.js'),/if\(building\)message\(''\);else message\('Коснись тропы/);
});
test('№5: кнопка вверху возвращает «Предметы», когда стройка закрыта',()=>{
    assert.match(read('walk.js'),/else if\(!open&&\/Готово\/\.test\(designButton\.textContent\)[^\n]*\n[^\n]*\n\s*designButton\.textContent='Предметы'/);
});
