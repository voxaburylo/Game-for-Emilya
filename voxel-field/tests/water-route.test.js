'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {ctx,world}=load();
for(const name of ['turned-soil.js','earth.js','collision.js','object-acts.js']){
    vm.runInContext(fs.readFileSync(path.join(WALK,name),'utf8'),ctx,{filename:name});
}

// Настоящие грядки, сохранение и препятствия. Перемещение к цели и время задаёт тест.
function garden(){
    let now=1760000000000,target=null;
    const data=[-7,-6,-5].map(x=>({x,z:31,crop:'lettuce',planted:now-2000,covered:now-2000}));
    const storage=new Map([['riverside.walk.earth.v1',JSON.stringify({beds:data})]]);
    ctx.Date={now:()=>now};ctx.performance={now:()=>now};
    ctx.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
    ctx.document={addEventListener(){},head:{append(){}},body:{append(){}},createElement:()=>({querySelector:()=>({style:{}})})};
    const earth=ctx.forestEarth(world),collision=ctx.createCollision(),obstacles=[],messages=[];
    collision.add((x0,z0,x1,z1,out)=>out.push(...obstacles));
    const scene=new THREE.Scene(),resident=new THREE.Group();
    scene.add(resident);
    resident.position.set(-7,0,33);
    const actors={...THREE,GLTFLoader:class{loadAsync(){return new Promise(()=>{});}}};
    const acts=ctx.createObjectActs(actors,{scene,resident,earth,collision,currentTarget:()=>target,
        walkTo:p=>target=p,message:msg=>messages.push(msg),react(){}});
    const tick=ms=>{for(let i=0;i<ms;i+=25){now+=25;acts.update(.025);}};
    return {earth,collision,obstacles,acts,messages,resident,tick,beds:data.map(b=>earth.bedAt(b.x,b.z)),
        moveTo:p=>target=p,get target(){return target;},
        arrive(ms=3400){assert.ok(target,'Нет точки подхода');resident.position.set(target.x,0,target.z);tick(ms);}};
}

test('Если мешает дерево, лейка и персонаж остаются у грядки с доступной стороны',()=>{
    const g=garden(),[a]=g.beds;
    g.obstacles.push({x:a.x,z:a.z+.75,r:.25});
    g.acts.water([a]);
    const {x,z}=g.target;
    assert.ok(g.collision.free(x,z),'Место для ног занято');
    assert.ok(Math.abs(Math.hypot(x-a.x,z-a.z)-.75)<1e-6);
    g.arrive();
    assert.ok(a.watered&&!g.acts.busy);
});

test('Нельзя поливать через стену, даже если место для ног свободно',()=>{
    const g=garden(),[a]=g.beds;
    g.obstacles.push({x:a.x,z:a.z+.375,hd:.04,hw:.4});
    assert.ok(g.collision.free(a.x,a.z+.75));
    g.acts.water([a]);
    assert.ok(g.target.z<a.z+.3,'Между лейкой и растением стена');
    assert.ok(g.collision.clearReach(g.target.x,g.target.z,a.x,a.z));
    g.arrive();
    assert.ok(a.watered);
});

test('Полностью занятая грядка пропускается, после удаления препятствия поливается только она',()=>{
    const g=garden(),[a,b]=g.beds;
    g.obstacles.push({x:a.x,z:a.z,r:.6});
    g.acts.water([a,b]);g.arrive();
    assert.ok(!a.watered&&b.watered&&!g.acts.busy);
    assert.match(g.messages.join(' '),/не подойти|недоступ|пропущ/i);
    const saved=b.watered;
    g.obstacles.length=0;
    g.acts.water([a,b]);g.arrive();
    assert.ok(a.watered&&b.watered===saved&&!g.acts.busy);
});

test('Препятствие, появившееся во время полива, не позволяет полить сквозь него',()=>{
    const g=garden(),[a,b]=g.beds;
    g.acts.water([a,b]);g.arrive(500);
    g.obstacles.push({x:a.x,z:a.z+.375,hd:.04,hw:.4});
    g.tick(2900);
    assert.ok(!a.watered);
    g.arrive();
    assert.ok(b.watered&&!g.acts.busy);
});

test('Сигнал застревания пропускает только недостижимую цель и не оживляет старую очередь',()=>{
    const g=garden(),[a,b,c]=g.beds;
    g.acts.water([a,b]);
    const stuck=g.target;
    g.moveTo(null);
    assert.equal(g.acts.skipBlocked(stuck),true);
    assert.ok(g.target&&g.target!==stuck);
    g.arrive();
    assert.ok(!a.watered&&b.watered&&!g.acts.busy);
    g.acts.water([c]);
    const fresh=g.target;
    assert.equal(g.acts.skipBlocked(stuck),false);
    assert.equal(g.target,fresh);
    g.arrive();
    assert.ok(c.watered&&!a.watered&&!g.acts.busy);
});

test('Прерывание по дороге снимает только свою цель и позволяет заново начать полив',()=>{
    const g=garden(),[a,b]=g.beds;
    g.acts.water([a,b]);g.acts.cancel();
    assert.equal(g.target,null);
    g.acts.water([a,b]);
    const destination={x:-1,z:30};
    g.moveTo(destination);g.acts.cancel();
    assert.equal(g.target,destination);
    g.acts.water([b]);g.arrive();
    assert.ok(b.watered&&!a.watered&&!g.acts.busy);
});

test('Сброс цели в 20 см от места полива не означает, что подход выполнен',()=>{
    const g=garden(),[a]=g.beds;
    g.acts.water([a]);g.resident.position.set(g.target.x,0,g.target.z+.2);
    g.moveTo(null);g.tick(3400);
    assert.ok(!a.watered&&!g.acts.busy);
});

test('Обычное прибытие на расстояние 2 см со сбросом цели запускает полив',()=>{
    const g=garden(),[a]=g.beds;
    g.acts.water([a]);g.resident.position.set(g.target.x,0,g.target.z+.02);
    g.moveTo(null);g.tick(3400);
    assert.ok(a.watered&&!g.acts.busy);
});

test('Стена, появившаяся по дороге, останавливает полив до начала анимации',()=>{
    const g=garden(),[a,b]=g.beds;
    g.acts.water([a,b]);
    g.obstacles.push({x:a.x,z:a.z+.375,hd:.04,hw:.4});
    g.arrive(25);
    assert.ok(!g.acts.acting&&g.target);
    g.arrive();
    assert.ok(!a.watered&&b.watered&&!g.acts.busy);
});

test('Новый запрос без подходящих грядок отменяет старый полив',()=>{
    const g=garden(),[a,b]=g.beds;
    g.acts.water([a,b]);g.arrive(500);
    assert.ok(g.earth.water(b.x,b.z));
    g.acts.water([b]);g.tick(3400);
    assert.ok(!a.watered&&b.watered&&!g.acts.busy&&!g.target);
});

test('Новая посадка той же культуры не наследует полив старой очереди',()=>{
    const g=garden(),[a,b]=g.beds;
    b.planted-=57000;
    g.acts.water([a,b]);g.arrive(1500);
    assert.ok(g.earth.harvest(b.x,b.z));
    assert.ok(g.earth.tend(b.x,b.z,'loosen'));
    assert.ok(g.earth.openHole(b.x,b.z));
    assert.ok(g.earth.sowSeed(b.x,b.z,'lettuce'));g.earth.closeHole();
    g.tick(1900);
    assert.ok(a.watered&&!b.watered&&!g.target&&!g.acts.busy);
    g.acts.water([b]);g.arrive();
    assert.ok(b.watered);
});

test('Ошибка записи на второй грядке сохраняет первую, оставшиеся можно полить повторной командой',()=>{
    const g=garden(),[a,b,c]=g.beds,save=ctx.localStorage.setItem;
    const initial=b.planted;
    g.acts.water(g.beds);g.arrive();
    const first=a.watered;
    ctx.localStorage.setItem=()=>{throw new Error('Storage full');};
    g.arrive();ctx.localStorage.setItem=save;
    assert.ok(first&&!b.watered&&!c.watered&&!g.target&&!g.acts.busy);
    assert.equal(b.planted,initial);
    assert.match(g.messages.at(-1),/не удалось/i);
    const old=ctx.forestEarth(world);
    assert.equal(old.bedAt(a.x,a.z).watered,first);
    assert.ok(!old.bedAt(b.x,b.z).watered&&!old.bedAt(c.x,c.z).watered);
    g.acts.water(g.beds);g.arrive();g.arrive();
    assert.ok(a.watered===first&&b.watered&&c.watered&&!g.acts.busy);
    assert.match(g.messages.at(-1),/2/);
});

test('Перенос на другой участок во время полива не возвращает человека на старую грядку',()=>{
    const g=garden(),[a,b]=g.beds;
    g.acts.water([a,b]);g.arrive(500);
    g.resident.position.set(33,0,-24);g.tick(3000);
    assert.ok(!a.watered&&!b.watered&&!g.acts.busy&&!g.target);
    assert.equal(g.resident.position.x,33);
    assert.equal(g.resident.position.z,-24);
});
