'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const T=require('../walk/three.min.js');
const src=name=>fs.readFileSync(path.join(__dirname,'../walk',name+'.js'),'utf8');
const noop=()=>{};
function herd(plants=[]){
    const c=vm.createContext({THREE:T,Math,console,Image:class{},setInterval:noop,clamp:(x,a,b)=>Math.min(b,Math.max(a,x))});
    vm.runInContext(src('wildlife'),c);
    const h=c.createWildlife({plants,x:-80,z:-80,width:160,depth:160},()=>9);
    const a=h.animals.find(b=>b.type==='horse');
    h.animals.splice(0,h.animals.length,a);
    Object.assign(a,{x:0,z:0,yaw:0,trust:54,hunger:.95,alert:4,home:{x:0,z:0},mood:'run',wait:5,velocity:4,goal:{x:0,z:6}});
    return {h,a,step:dt=>h.update(dt,{x:8,z:0})};
}
test('Паркан між носом та центром коня не дозволяє просунутися далі',()=>{
    for(const hz of [15,30,60]){
        const {h,a,step}=herd();
        h.setObstacles({blocked:()=>false,cross:(x,z,X,Z)=>z<.58&&Z>=.58});
        step(1/hz);
        assert.equal(a.z,0);
    }
});
test('Велика тварина не перетинає стовбур грудьми',()=>{
    const {a,step}=herd([[0,3,'forest_oak']]);
    for(let i=0;i<30;i++)step(1/30);
    assert.ok(3-a.z>=a.spec.body+.3,'відстань '+(3-a.z));
});
test('Тварина не забирає корм з іншого боку огорожі',()=>{
    const {a,h,step}=herd();let meals=0;
    Object.assign(a,{wait:0,goal:null,alert:0,velocity:0,mood:'idle'});
    h.setFeeders(()=>[{x:0,z:2,r:.85,has:()=>true,take(){meals++;return 'carrot';}}]);
    let fence=true;
    h.setObstacles({blocked:()=>false,cross:(x,z,X,Z)=>fence&&z<1.1&&Z>=1.1});
    step(.03);assert.equal(meals,0);
    fence=false;a.goal=null;a.wait=0;step(.03);assert.equal(meals,1);
});
function feeder(){
    let n=30,stock='{"0,0":{"carrot":11}}';
    const c=vm.createContext({localStorage:{getItem:()=>stock,setItem:(k,v)=>stock=v}});
    vm.runInContext(src('wild-feeder'),c);
    const item={id:'wild_feeder',x:0,z:0,obj:new T.Group()},holder=new T.Group();
    holder.name='feeder-food';item.obj.add(holder);
    let list;
    const api=c.createWildFeeder(T,{furniture:{items:[item]},wildlife:{setFeeders:f=>list=f},
        earth:{quantity:id=>id==='carrot'?n:0,family:{harvest:{carrot:n},fishUsed:{}},touch(){n=this.family.harvest.carrot;}},message:noop});
    api.update(1);
    return {api,item,holder,list,qty:()=>n,label:()=>c.objectActExtras.wild_feeder(item)[1].label,put:()=>c.objectActExtras.wild_feeder(item)[1].fn()};
}
test('Відразу після перенесення годівниці до неї вміщається лише одна додаткова морквина',()=>{
    const {api,item,put,qty}=feeder();
    item.x=3;put();api.update(1);
    assert.equal(api.count(item),12);assert.equal(qty(),29);
});
test('Повторне наповнення годівниці не створює нової геометрії для кожної морквини',()=>{
    const {holder,put,list}=feeder();
    const g=holder.children[0].children[0].geometry;
    list()[0].take(['carrot']);put();
    assert.ok(holder.children.every(o=>o.children[0].geometry===g));
});
function flock(ground,waterHeight){
    const ctx=vm.createContext({THREE:T,Math});
    vm.runInContext(src('bird-shapes')+'\n'+src('birds').replace('return {update,get birds','return {landable,addBird,land,update,get birds'),ctx);
    const f=ctx.createBirds(T,new T.Scene(),{ground,waterHeight,riverLevel:4,mobile:true,treeMeshes:[],call:noop});
    return f;
}
test('Птахи не сідають у воду чи на край обриву з жодного боку',()=>{
    assert.equal(flock(()=>3.94).landable(1,1),false);
    for(const s of [-1,1])for(const side of [true,false]){
        const f=flock((x,z)=>(side?x:z)*s>.5?6:8);
        assert.equal(f.landable(0,0),false);
        assert.equal(f.landable(-3*s,-3*s),true);
    }
});
test('Качку не виштовхує на берег сусідка, нерухомий птах стоїть на зміненій землі',()=>{
    let y=7;
    const f=flock((x,z)=>x<0?3:y),p={x:12,z:0};
    f.update(.03,0,p,0);
    const water={birds:[],kind:'duck'},land={birds:[],kind:'crow'};
    const a=f.addBird('duck',water,-.15,4,0),b=f.addBird('duck',water,-.001,4,0);
    a.state=b.state='swim';a.dab=b.dab=1;
    const c=f.addBird('crow',land,4,y,1);y=6.6;
    f.update(.05,.08,p,0);
    assert.ok(b.x<0);assert.equal(c.y,y);
});
test('Крокодил дає час зреагувати, не вистрибує високо і відпливає після укусу',()=>{
    const {crocodileBrain}=require('../walk/crocodile.js');
    for(const hz of [15,30,60]){
        const b=crocodileBrain({depth:()=>2,rand:()=>.5}),c=b.state;
        Object.assign(c,{state:'cruise',dir:0,timer:90});
        let start,contacts=0;
        for(let frame=0;frame<hz*6;frame++){
            const e=b.update(1/hz,{x:4.3,z:0},2);
            if(c.state==='lunge')start??=frame;
            assert.ok(c.jaw<=.65&&c.rise<=.41);
            if(e==='bite'){
                contacts++;
                assert.ok((frame-start)/hz>=.65);
            }
        }
        assert.equal(contacts,1);
    }
});
test('Сплеск не оголює край сітки на сухому березі, на глибині хвиля повна',()=>{
    const walk=src('walk');
    const expr=walk.match(/float elevation=([^;]+);/)[1];
    const wave=Function('riverBed','rawElevation','smoothstep','return '+expr);
    const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
    for(const bed of [-.12,-.13,-.21])assert.ok(wave(bed,.3,smooth)+bed<0);
    assert.equal(wave(.8,.3,smooth),.3);
    assert.match(walk,/smoothstep\(0\.,\.14,waterColumn\)/);
});
test('Під час гальмування фаза галопу відповідає пройденій відстані',()=>{
    for(const hz of [15,30,60]){
        const {a,step}=herd();
        Object.assign(a,{brakingFor:a.goal,brakeYaw:0,decel:9,phase:0});
        step(1/hz);
        assert.ok(a.z>0&&a.velocity<4);
        assert.ok(Math.abs(a.phase*a.spec.gallop-a.z)<1e-6);
    }
});
test('Стіна будинку та живе дерево перекривають шлях, зрубаний стовбур не блокує',()=>{
    for(const hz of [15,30,60]){
        const {h,a,step}=herd([[0,1.4,'forest_oak']]);
        h.setObstacles({felled:new Set(['0,1.4']),blocked:(x,z,r)=>z+r>=3&&z-r<6,cross:()=>false});
        for(let i=0;i<hz;i++)step(1/hz);
        assert.ok(a.z>1.4&&a.z+a.spec.body<3,[a.z,a.spec.body]);
    }
});
test('Перелік корму показує кількість, яку справді можна покласти',()=>{
    const {label,put}=feeder();
    assert.match(label(),/×1$/);put();assert.match(label(),/×0$/);
});
test('Качка залишається на поверхні хвилі, а не на середньому рівні води',()=>{
    let level=4.23;
    const f=flock(()=>3,()=>level),p={x:-15,z:-3},group={kind:'duck',birds:[]};
    f.update(.03,0,p,0);
    const duck=f.addBird('duck',group,0,4,0);duck.state='swim';
    for(level of [4.23,3.94]){
        f.update(.03,1,p,0);
        assert.ok(Math.abs(duck.y-(level-.035))<.01);
    }
});
test('Справжня перевірка колізій не пропускає коня через повернуту стіну чи вузький паркан',()=>{
    const c=vm.createContext({});
    vm.runInContext(src('collision'),c);
    for(const rot of [0,.4])for(const hd of [.04,1]){
        const {h,a,step}=herd(),collision=c.createCollision();
        collision.add((x,z,X,Z,shapes)=>shapes.push({x:0,z:3.5,hw:3,hd,rot}));
        h.setObstacles({blocked:(x,z,r)=>!collision.free(x,z,r),cross:()=>false});
        for(let i=0;i<60;i++){
            step(1/30);
            assert.ok(collision.free(a.x,a.z,a.spec.body));
            assert.ok(a.z<3.5);
        }
        assert.ok(a.z>0);
    }
});
test('Укус супроводжують тихий сплеск і легке блакитне підсвічування',()=>{
    const sounds=[],el={style:{},setAttribute:noop};
    const c={GameAudio:{burst(...a){sounds.push(a);}},document:{createElement:()=>el,body:{append:noop}}};
    vm.runInNewContext(src('crocodile')+";crocodileSound()('bite');crocodileFlash();",c);
    assert.ok(sounds.length&&sounds.every(a=>a[3]<=.10));
    assert.match(el.style.cssText,/rgba\(175,227,232,\.24\)/);
    assert.match(src('walk'),/navigator\.vibrate\?\.\(45\)/);
});
