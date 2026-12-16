'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(__dirname+'/../walk/roof.js','utf8'),ctx);
test('Подъём, задержка, смена направления и остановка у прицепа',()=>{
    const g={x:0,z:0,hold:0,lift:0,width:3};
    const p={x:0,z:9},v={occupiesGarage:()=>false};
    const tick=()=>ctx.garageMotor(g,.1,p,v,true);
    for(let i=0;i<12;i++)assert.equal(tick(),false);
    assert.ok(tick());
    p.z=16;
    for(let i=0;i<18;i++)assert.ok(tick());
    for(let i=0;i<8;i++)tick();
    assert.ok(g.lift>0&&g.lift<1);
    v.occupiesGarage=()=>true;
    for(let i=0;i<40;i++)tick();
    assert.equal(g.lift,1);
    v.occupiesGarage=()=>false;
    for(let i=0;i<42;i++)tick();
    assert.equal(g.lift,0);
    p.z=-3;
    for(let i=0;i<15;i++)ctx.garageMotor(g,.1,p,v,false);
    assert.equal(g.lift,1);
});
test('При парковке учитываются направление и габариты',()=>{
    const g={x:0,z:0,width:3},o={x:0,z:-2.5,yaw:0},spec={len:4.06,width:2.1};
    assert.equal(ctx.garageOccupied(g,o,spec),false);
    o.z=-2;
    assert.ok(ctx.garageOccupied(g,o,spec));
    o.yaw=Math.PI/2;
    assert.equal(ctx.garageOccupied(g,o,spec),false);
});
test('Секции уходят под потолок без скачков и выхода за стену',()=>{
    for(const h of [2.36,2.96,3.36]){
        let y=0,z=0;
        for(let s=0;s<2*h;s+=.01){
            const [a,b]=ctx.garageTrack(s,h);
            assert.ok(a<=h&&b<=0&&Math.hypot(a-y,b-z)<.011);
            y=a;z=b;
        }
        assert.equal(y,h);
    }
});
