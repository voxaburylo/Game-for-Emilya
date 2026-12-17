'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {ctx,world,field,plan}=load();
world.frontier=field;
ctx.performance=performance;
for(const name of ['turned-soil','earth','tyre-tracks','grass-blades','tractor']){
    vm.runInContext(fs.readFileSync(path.join(WALK,name+'.js'),'utf8'),ctx,{filename:name});
}
function fresh(){
    const store=new Map();
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    field.ruts.restore([],[]);
    return ctx.forestEarth(world);
}

test('Колёса углубляют колею на грунтовке, высота и отпечатки восстанавливаются при загрузке',()=>{
    const earth=fresh(),trail=ctx.wheelTrail(earth,(a,b)=>earth.tyreHistory.put(a,b));
    const y=field.height(108,-12);
    function pass(){
        trail.reset();
        for(let i=-15;i<=15;i++){
            const yaw=2.25;
            trail.wheel(1,108+.1*i*Math.sin(yaw),-12+.1*i*Math.cos(yaw),yaw,.32,1,1,1,2);
        }
        earth.rutCommit();
        return earth.rutAt(108,-12);
    }
    const first=pass(),next=pass();
    assert.ok(first>0&&next>first);
    assert.ok(field.height(108,-12)<y);
    const marks=earth.tyreHistory.stamps.size;
    assert.ok(marks>0&&earth.save());
    const loaded=ctx.forestEarth(world);
    assert.ok(Math.abs(loaded.rutAt(108,-12)-next)<.001);
    assert.equal(loaded.tyreHistory.stamps.size,marks);
});

test('Влажная низина мягче уклона, асфальт, мост и запрет копки остаются в силе',()=>{
    // dry: the road's climb past the lowland (after the roads were smoothed for cars).
    const earth=fresh(),dry=plan.dirt[1].samples[25],wet=plan.dirt[1].samples[17];
    const softness=p=>earth.wheelSoftness(p.x,p.z);
    assert.ok(softness(dry)>0&&softness(dry)<.35&&softness(wet)>.8);
    earth.bindPlots({loaded:true,lots:[{id:1,x0:90,x1:120,z0:-20,z1:0}],mine:new Set([1]),ownerOf:()=>null,onChange(){}});
    assert.equal(earth.bladeFree(wet.x,wet.z),false);
    const {a,b}=plan.bridges[0];
    for(const p of [plan.samples[10],{x:(a.x+b.x)/2,z:(a.z+b.z)/2}]){
        assert.equal(softness(p),0);
        assert.equal(earth.rut(p.x,p.z,.02),0);
    }
});

test('На краю следа трава примята меньше, в яме открывается грунт и за пределами участка',()=>{
    const earth=fresh();
    earth.rut(-18,32,.006,0);
    earth.rutCommit();
    const edge=earth.grassWear(-17.75,32),centre=earth.grassWear(-18,32);
    assert.ok(0<edge&&edge<centre&&centre<1);
    earth.backhoeCut({x:-18,z:32,yaw:0,width:.78,edge:ctx.surveyHeight(world,-18,32)-.09,travel:.08,capacity:.26,carry:0});
    earth.bladeCommit(false);
    assert.ok(earth.grassWear(-18,32)>=1);
    assert.equal(earth.grassWear(-17,32),0);
    field.ruts.grade(125.5,112.5,-.25,0);
    field.ruts.press(127.5,110.5,.01,.07,()=>true);
    field.ruts.commit();
    assert.ok(earth.grassWear(125.5,112.5)>=1);
    assert.ok(earth.grassWear(127.5,110.5)>.1);
    assert.equal(earth.grassWear(126.5,111.5),0);
});

test('Трава пригибается у корня, в глубокой колее нет стеблей и цветов',()=>{
    let damage=false;
    const grass=ctx.createGrassBlades(THREE,{scene:new THREE.Scene(),mobile:true,ground:()=>5,
        allow:()=>1,walker:{value:new THREE.Vector3()},budgetMs:Infinity,
        wear:x=>!damage?0:x>0?1:x< -1?.4:0});
    grass.update(0,0);
    const n=grass.mesh.count;
    damage=true;
    grass.forget({x0:-10,x1:10,z0:-10,z1:10});
    grass.update(0,0);
    const {mesh,flowers}=grass,m=mesh.instanceMatrix.array;
    assert.ok(mesh.count>100&&mesh.count<n);
    for(let i=0;i<mesh.count*16;i+=16){
        assert.ok(m[i+12]<=0);
        assert.equal(m[i+4]>0,m[i+12]<-1);
        if(m[i+4])assert.ok(m[i+5]<.6);
    }
    for(let i=0;i<flowers.count*16;i+=16)assert.ok(flowers.instanceMatrix.array[i+12]>=-1);
});

test('Повторное использование участка буфера отпечатков обновляет геометрию',()=>{
    const earth=fresh(),scene=new THREE.Scene();
    const tr=ctx.createTyreTracks(THREE,scene,()=>6,earth);
    const p={x:-7,z:31,s:0,yaw:0,width:.31,soft:.6,depth:.03};
    const q={...p,z:31.14,s:.14};
    tr.append(p,q);
    const position=scene.children[0].geometry.attributes.position,version=position.version;
    tr.append({...p,depth:.1},{...q,depth:.1});
    assert.ok(position.version>version);
});

test('Илистый берег вязкий, пониженная передача сохраняет тягу при пробуксовке',()=>{
    const earth=fresh();
    assert.ok(ctx.bankMire(-4,55,.44)>.9);
    assert.equal(ctx.bankMire(-4,55,1.2),0);
    assert.ok(earth.wheelSoftness(-3,55)>.95);
    assert.equal(ctx.mireTraction(.1,3,false),1);
    assert.ok(ctx.mireTraction(.9,3,false)<.3);
    assert.equal(ctx.mireTraction(.9,3,true),1);
});
