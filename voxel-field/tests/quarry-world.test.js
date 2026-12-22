'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const {world,field,ctx,riverLevel}=load();
for(const name of ['turned-soil','earth','quarry-business','quarry-jobs','quarry-world'])
    vm.runInContext(fs.readFileSync(path.join(WALK,name+'.js'),'utf8'),ctx);
test('The pit, access road and spiral share the streamed ground',()=>{
    assert.ok(field.height(366,84)<riverLevel);
    assert.equal(field.height(360,80),5);
    for(const e of vm.runInContext('homeEstates',ctx)){
        for(let x=e.x0;x<=e.x1;x++)for(let z=e.z0;z<=e.z1;z++)
            assert.equal(ctx.pitElevation(x,z,9),9);
    }
    const points=[];
    for(let i=-20;i<=80;i++)points.push([220,i]);
    for(let i=221;i<=308;i++)points.push([i,80]);
    for(let i=1;i<=300;i++){
        const a=Math.PI+i*Math.PI/150,r=52-34*i/300;
        points.push([360+r*Math.cos(a),80+r*Math.sin(a)]);
    }
    let last;
    for(const [x,z] of points){
        const h=field.height(x,z);
        assert.ok(h>riverLevel+.4);
        if(last)assert.ok(Math.abs(last-h)<.35,[x,z,h,last].join(','));
        last=h;
    }
});
test('Remote bucket changes the floor only in the working area',()=>{
    ctx.localStorage={getItem:()=>null,setItem(){}};
    world.frontier=field;
    const earth=ctx.forestEarth(world,{district:true});
    earth.bindPlots({onChange(){},loaded:true,mine:new Set(),lots:[]});
    assert.equal(earth.bladeFree(278,80),false);
    assert.equal(earth.bladeFree(354,80),true);
    const before=field.height(354,80);
    const result=earth.backhoeCut({x:354,z:80,yaw:0,width:.64,edge:4.7,travel:.15,capacity:.25});
    assert.ok(result.cut>0);
    assert.ok(field.height(354,80)<before);
});
test('Each order requires digging, loading, weighing and one stopped handover',()=>{
    for(const [i,[,n,x,z]] of vm.runInContext('pitOrders',ctx).entries()){
        let coins=0;
        const shift=ctx.pitShift({pay(v){coins-=v;return true;}});
        const t={x,z},rig={state:{jcb:{x:355,z:80},tipper:t},rear:{carry:0},haul:{volume:0,
            handOver(q,pay){assert.equal(q,n);return pay();}},driving:true,machine:'jcb',speed:0};
        assert.ok(shift.start(i,rig));
        rig.rear.carry=n;shift.update(rig);
        rig.rear.carry=0;rig.haul.volume=n;shift.update(rig);
        rig.machine='tipper';shift.update(rig);assert.equal(coins,0);
        t.x=278;t.z=80;shift.update(rig);
        t.x=x;t.z=z;rig.speed=1;shift.update(rig);assert.equal(coins,0);
        rig.speed=0;shift.update(rig);shift.update(rig);
        assert.equal(coins,Math.max(1,Math.floor(n*10)));
    }
});
