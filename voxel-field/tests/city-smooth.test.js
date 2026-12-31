'use strict';
// Город без лишних расчётов: значки не читают страницу каждый кадр, стрелки не ищут путь стоя.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

function page(){
    let clock=0,reads=0;
    const make=(at,cls=[])=>{
        const names=new Set(['world-pin',...cls]);
        const el={style:{},hidden:false,isConnected:true,_pinAt:at,at,
            classList:{add:(...c)=>c.forEach(x=>names.add(x)),remove:(...c)=>c.forEach(x=>names.delete(x)),contains:c=>names.has(c),
                toggle(c,on=!names.has(c)){on?names.add(c):names.delete(c);return on;}},
            getAttribute:()=>'',setAttribute(){},closest:()=>null,
            getBoundingClientRect(){reads++;const x=parseFloat(el.style.left),y=parseFloat(el.style.top);return {left:x-29,top:y-29,right:x+29,bottom:y+29,width:58,height:58};}};
        return el;
    };
    const els=[];
    const ctx=vm.createContext({innerWidth:800,innerHeight:600,performance:{now:()=>clock},
        document:{getElementById:()=>({}),querySelectorAll:q=>q.startsWith('.world-pin')?els:[]},
        THREE:{Vector3:class{set(x,y,z){Object.assign(this,{x,y,z});return this;}project(c){this.x-=c.x;return this;}}}});
    vm.runInContext(read('ui/world-pins.js'),ctx);
    const P=vm.runInContext('WorldPins',ctx);
    return {P,add(at,cls){const el=make(at,cls);els.push(el);P.set(el,{at,room:cls?.includes('room')});return el;},
        go(ms,cam=0){clock+=ms;P.update({x:cam},null);},get reads(){return reads;}};
}
test('значки едут каждый кадр, а страницу читаем не чаще раза в 120 мс',()=>{
    const p=page(),el=p.add({x:0,y:0,z:0});
    p.go(16);assert.equal(el.style.left,'400px');
    const before=p.reads;
    p.go(16,-.1);p.go(16,-.2);assert.equal(el.style.left,'480px');assert.equal(p.reads,before);
    p.go(120,-.2);assert.ok(p.reads>before);
});
test('лишний значок прячется сразу, как появился, и возвращается, когда место освободилось',()=>{
    const p=page();p.add({x:0,y:0,z:0});p.go(16);
    const near=p.add({x:.02,y:0,z:0});p.go(16);
    const all=[near.classList.contains('pin-crowd')];
    near._pinAt={x:.5,y:0,z:0};p.go(130);all.push(near.classList.contains('pin-crowd'));
    assert.deepEqual(all,[true,false]);
});
test('значок за краем экрана спрятан и сразу виден, когда вернулся',()=>{
    const p=page(),el=p.add({x:0,y:0,z:0});
    p.go(16,-2);assert.equal(el.classList.contains('pin-crowd'),true);
    p.go(16,0);assert.equal(el.classList.contains('pin-crowd'),false);
});
test('стоя на месте, путь к заданию заново не ищем; пошёл — ищем',()=>{
    class V{set(){return this;}setScalar(){return this;}setFromAxisAngle(){return this;}compose(){return this;}setRGB(){return this;}rotateX(){}rotateY(){}moveTo(){}lineTo(){}closePath(){}}
    class Mesh extends V{constructor(geometry,material){super();Object.assign(this,{geometry,material:material||{},position:new V(),scale:new V(),userData:{},instanceMatrix:{}});}setMatrixAt(){}setColorAt(){}}
    const THREE=new Proxy({InstancedMesh:Mesh,Mesh,Sprite:class extends Mesh{constructor(m){super(null,m);}}},{get:(t,k)=>t[k]||V});
    let searches=0;
    const ctx=vm.createContext({performance:{now:()=>0},Image:class{},document:{createElement:()=>({getContext:()=>new Proxy({},{get:()=>()=>{},set:()=>true})})}});
    vm.runInContext(read('walk/goal-trail.js'),ctx);
    const trail=vm.runInContext('createGoalTrail',ctx)(THREE,{add(){}},()=>0,{collision:{free:()=>true,route:(x,z)=>{searches++;return [{x:x+5,z}];}}});
    trail.show({x:90,z:0});
    for(let t=0;t<4500;t+=30)trail.update({x:0,z:0},t);
    assert.equal(searches,1);
    trail.update({x:2,z:0},4600);assert.equal(searches,2);
    trail.update({x:2,z:0},9700);assert.equal(searches,3,'дверь могла открыться: изредка проверяем и стоя');
    trail.show({x:90,z:0});trail.update({x:2,z:0},9800);assert.equal(searches,3,'ту же цель показали снова');
    trail.show({x:80,z:0});trail.update({x:2,z:0},9900);assert.equal(searches,4,'новая цель — новый путь');
});

test('письма без задания не прячут чужие стрелки: иначе путь ищется каждый кадр',()=>{
    const jobs=read('walk/odd-jobs.js'),line=jobs.split('\n').find(l=>l.includes('if(!job){ring.visible'));
    assert.ok(line&&!line.includes('hide('));
});

const {load,WALK}=require('../tools/harness');
function valley(){
    const T=require('../walk/three.min.js'),{ctx,world}=load();
    for(const f of ['turned-soil.js','earth.js','ground-paint.js'])vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
    const store=new Map();ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    const earth=ctx.forestEarth(world),patch={x:-13,z:25,width:12,depth:12};
    const paint=()=>{
        let mask;const G={...T,DataTexture:class extends T.DataTexture{constructor(...a){super(...a);mask??=this;}}};
        return {...ctx.createGroundPaint(G,patch,earth,async()=>new T.Texture(),true),mask};
    };
    return {earth,paint};
}
test('ягоды и заработок не считаются изменением земли, покупка и рытьё — считаются',()=>{
    const {earth}=valley(),all=earth.revision,land=earth.landRevision;
    assert.ok(earth.gather('bilberry',2));assert.ok(earth.pay(-50));
    assert.equal(earth.landRevision,land);assert.equal(earth.revision,all+2,'числа на экране обновятся');
    assert.ok(earth.pay(5));assert.equal(earth.landRevision,land+1);
    assert.ok(earth.pay(-5,true));assert.equal(earth.landRevision,land+2,'продали мебель из дома');
    earth.rut(-7,31,.03);earth.rutCommit();assert.ok(earth.landRevision>land+2);
});
test('карта тропинок после ягод, колеи и дорожек та же, что нарисованная с нуля',()=>{
    const {earth,paint}=valley(),live=paint();live.update();
    const bytes=p=>Buffer.from(p.mask.image.data);
    const same=step=>{live.update();const f=paint();f.update();assert.ok(bytes(live).equals(bytes(f)),step);};
    const version=()=>live.mask.version;
    earth.landscape.set('-6,30',{x:-6,z:30,type:'path',material:'gravelPath'});same('дорожка');
    const before=version();earth.gather('bilberry',1);live.update();assert.equal(version(),before,'ягода карту не трогает');
    earth.touch();live.update();assert.equal(version(),before,'стена карту не трогает');
    earth.landscape.set('-4,33',{x:-4,z:33,type:'flowers'});same('клумба');
    earth.gather('bilberry',1);live.update();
    earth.landscape.delete('-6,30');same('дорожку убрали');
    earth.rut(-7,31,.05);earth.rutCommit();earth.touch();same('колея');
});
