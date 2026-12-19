'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Sim=require('../walk/garden-sim.js');
const crops={tomato:{seconds:60},pumpkin:{seconds:110},lettuce:{seconds:25}};
const never=()=>1,always=()=>0;
const T0=1_000_000;

test('грядка: вскопать, посеять, без воды не растёт, с водой созревает', ()=>{
    const s=Sim.create(T0);
    const b=s.beds[2];
    assert.equal(b.soil,'grass');
    assert.deepEqual(Sim.bedNeeds(b),['dig']);
    assert.equal(Sim.act(s,'bed',2,'seed',null,'tomato'),false);
    assert.equal(Sim.act(s,'bed',2,'dig'),true);
    assert.deepEqual(Sim.act(s,'bed',2,'seed','tomato'),{plants:4});
    b.water=0;
    Sim.tick(s,T0+60e3,crops,never);
    assert.equal(b.growth,0,'сухая грядка не растёт');
    assert.ok(Sim.bedNeeds(b).includes('water'));
    const d=Sim.seconds(crops,'tomato');
    let t=T0+60e3;
    while(b.growth<1&&t<T0+3600e3){Sim.act(s,'bed',2,'water');t+=20e3;Sim.tick(s,t,crops,never);}
    assert.equal(b.growth,1);
    assert.ok(t-T0-60e3>=d*1000-20e3,'не быстрее срока');
    assert.deepEqual(Sim.bedNeeds(b),['harvest']);
    const got=Sim.act(s,'bed',2,'harvest');
    assert.equal(got.crop,'tomato');assert.ok(got.n>=2);
    assert.equal(b.soil,'hard','после урожая землю надо снова вскопать');
    assert.deepEqual(Sim.bedNeeds(b),['dig']);
});

test('сорняки и жуки замедляют рост, компост ускоряет', ()=>{
    function grow(setup){
        const s=Sim.create(T0);Sim.act(s,'bed',0,'seed','tomato');setup(s.beds[0]);
        s.beds[0].water=1;Sim.tick(s,T0+30e3,crops,never);return s.beds[0].growth;
    }
    const plain=grow(()=>{}),weedy=grow(b=>{b.weeds=3;}),bugs=grow(b=>{b.bugs=1;}),fed=grow(b=>{b.food=1;});
    assert.ok(weedy<plain);assert.ok(bugs<plain);assert.ok(fed>plain);
});

test('случайные сорняки и жуки появляются и убираются руками', ()=>{
    const s=Sim.create(T0);Sim.act(s,'bed',0,'seed','tomato');s.beds[0].growth=.5;s.beds[0].water=1;
    Sim.tick(s,T0+10e3,crops,always);
    assert.ok(s.beds[0].weeds>0);assert.equal(s.beds[0].bugs,1);
    assert.equal(Sim.bedNeeds(s.beds[0])[0],'bugs');
    assert.equal(Sim.act(s,'bed',0,'bugs'),true);
    while(s.beds[0].weeds)assert.equal(Sim.act(s,'bed',0,'weed'),true);
    assert.equal(Sim.act(s,'bed',0,'weed'),false);
});

test('ухоженная грядка даёт больше урожая', ()=>{
    const b={crop:'tomato',growth:1,health:1,food:1};
    const poor={crop:'tomato',growth:1,health:.2,food:0};
    assert.ok(Sim.yieldOf(b)>Sim.yieldOf(poor));
    assert.equal(Sim.plantsIn('pumpkin'),2);
});

test('дерево: саженец растёт с поливом, потом цветёт и даёт плоды', ()=>{
    const s=Sim.create(T0),t=s.trees[1];
    assert.deepEqual(Sim.treeNeeds(t),['sapling']);
    assert.equal(Sim.act(s,'tree',1,'sapling','apple'),true);
    let now=T0;
    while(t.age<1&&now<T0+3600e3){Sim.act(s,'tree',1,'water');now+=30e3;Sim.tick(s,now,crops,never);}
    assert.equal(t.age,1);
    assert.ok(Sim.treeNeeds(t).includes('prune'));
    assert.equal(Sim.act(s,'tree',1,'prune'),true);
    while(t.phase!=='ripe'&&now<T0+7200e3){Sim.act(s,'tree',1,'water');now+=30e3;Sim.tick(s,now,crops,never);}
    assert.equal(t.phase,'ripe');
    const got=Sim.act(s,'tree',1,'pick');
    assert.equal(got.fruit,'apple');assert.ok(got.n>=Sim.fruitTrees.apple.count);
    assert.equal(t.phase,'rest');
});

test('сад растёт без игрока, но не больше 3 часов за раз', ()=>{
    const s=Sim.create(T0);Sim.act(s,'bed',0,'seed','lettuce');s.beds[0].water=1;
    Sim.tick(s,T0+30*24*3600e3,crops,never);
    assert.ok(s.beds[0].growth>0);
    assert.equal(s.time,T0+30*24*3600e3);
});

test('испорченное сохранение не ломает сад', ()=>{
    const s=Sim.restore({v:1,beds:[{soil:'lava',crop:'unknown',water:9,weeds:99},null],trees:[{kind:'banana'}]},crops,T0);
    assert.equal(s.beds.length,Sim.BEDS);assert.equal(s.beds[0].soil,'dug');
    assert.equal(s.beds[0].crop,null);assert.equal(s.beds[0].water,1);assert.equal(s.beds[0].weeds,3);
    assert.equal(s.trees[0].kind,null);
    assert.equal(Sim.restore('x',crops,T0).beds.length,Sim.BEDS);
    const round=Sim.restore(JSON.parse(JSON.stringify(Sim.create(T0))),crops,T0);
    assert.deepEqual(round,Sim.create(T0));
});
