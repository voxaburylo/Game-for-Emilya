'use strict';
// 31.12.2026: один игрок на двух устройствах (гость или один ник). Телефон без связи не стирает
// правки планшета, а его собственные правки не пропадают. Настоящий net.js, сервер в памяти.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {server,game,cell,built}=require('./fixtures/house-stand.js');
const thing=(id,x)=>({id,x,z:5,rot:0});
const ids=g=>g.items().map(i=>i.id+i.x).sort().join();
const stored=db=>(db.rooms.riverside.m.data.furniture||[]).map(i=>i.id+i.x).sort().join();
async function pair(){
    const db=server(),values=new Map(),phone=await game(db,{values});
    for(const x of [1,2,3])phone.put(cell(x,1));
    phone.setItems([thing('sofa',1),thing('bed',2)]);await phone.run(4000);
    const tablet=await game(db);assert.equal(ids(tablet),'bed2,sofa1');
    return {db,values,phone,tablet};
}
const off=async g=>{g.link.up=false;};
const back=async g=>{g.link.up=true;await g.connect('CHANNEL_ERROR');await g.connect('SUBSCRIBED');await g.run(40000);};

test('Телефон без связи, планшет строит: после возврата связи целы правки обоих',async()=>{
    const {db,phone,tablet}=await pair();
    await off(phone);
    phone.put(cell(10,1));phone.setItems([...phone.items(),thing('lamp',10)]);await phone.run(5000);
    tablet.put(cell(20,1));tablet.drop(cell(3,1));tablet.setItems([thing('bed',2),thing('tv',20)]);await tablet.run(5000);
    await back(phone);await tablet.run(5000);
    assert.deepEqual(built(db),[1,2,10,20]);assert.equal(stored(db),'bed2,lamp10,tv20');
    for(const g of [phone,tablet]){assert.equal(ids(g),'bed2,lamp10,tv20');assert.deepEqual([...g.earth.landscape.values()].map(b=>b.x).sort((a,b)=>a-b),[1,2,10,20]);}
});
test('Интернет вернулся, а канал ещё «живой»: повтор отправки тоже не затирает',async()=>{
    const {db,phone,tablet}=await pair();
    await off(phone);phone.put(cell(10,1));await phone.run(5000);
    tablet.put(cell(20,1));await tablet.run(5000);
    phone.link.up=true;await phone.run(60000);
    assert.deepEqual(built(db),[1,2,3,10,20]);
});
test('Планшет спал и пропустил сообщение: первая же правка не затирает чужие',async()=>{
    const {db,phone,tablet}=await pair();
    await off(tablet);tablet.hide(true);phone.put(cell(20,1));await phone.run(60000);await tablet.run(60000);
    tablet.link.up=true;tablet.hide(false);tablet.put(cell(10,1));await tablet.run(5000);
    assert.deepEqual(built(db),[1,2,3,10,20]);assert.equal(tablet.earth.landscape.size,5);
});
test('Телефон закрыли без связи сразу после правки: на сервер старое не уходит, правка ждёт входа',async()=>{
    const {db,values,phone,tablet}=await pair();
    await off(phone);phone.put(cell(10,1));await phone.run(5000);
    tablet.put(cell(20,1));await tablet.run(5000);
    phone.link.up=true;phone.fire('pagehide');await phone.run(1);
    assert.deepEqual(built(db),[1,2,3,20]);
    db.wire.splice(db.wire.indexOf(phone),1);
    const again=await game(db,{values});await again.run(5000);
    assert.deepEqual(built(db),[1,2,3,10,20]);
});
test('Обычное закрытие сразу после правки: дом уходит одним запросом',async()=>{
    const {db,phone}=await pair();db.saves.length=0;
    phone.put(cell(10,1));phone.fire('pagehide');
    assert.equal(db.saves.length,1);await phone.run(100);assert.deepEqual(built(db),[1,2,3,10]);
});
test('Построил без сети до входа, отправка при входе сорвалась, игру закрыли: ничего не пропало',async()=>{
    const {db,values,phone}=await pair();db.wire.length=0;
    await off(phone);phone.put(cell(10,1));phone.setItems([...phone.items(),thing('lamp',10)]);
    // Вход: дом прочитался, а запись не прошла.
    const real=db.rpc;db.rpc=(...a)=>async(name,b)=>name==='house_save'?{error:{message:'Failed to fetch'}}:real(...a)(name,b);
    await game(db,{values});db.wire.length=0;db.rpc=real;
    const again=await game(db,{values});await again.run(5000);
    assert.equal(ids(again),'bed2,lamp10,sofa1');assert.deepEqual(built(db),[1,2,3,10]);assert.equal(stored(db),'bed2,lamp10,sofa1');
});
test('Отправка при входе сорвалась, игру не закрывали: повторяется сама',async()=>{
    const {db,values,phone}=await pair();db.wire.length=0;
    await off(phone);phone.put(cell(10,1));
    const real=db.rpc;let fail=1;db.rpc=(...a)=>async(name,b)=>name==='house_save'&&fail-->0?{error:{message:'Failed to fetch'}}:real(...a)(name,b);
    const again=await game(db,{values});await again.run(30000);
    assert.deepEqual(built(db),[1,2,3,10]);
});
test('Один диван переставили на двух устройствах: он один, а не два',async()=>{
    const {db,phone,tablet}=await pair();
    await off(phone);phone.setItems([thing('sofa',7),thing('bed',2)]);await phone.run(5000);
    tablet.setItems([thing('sofa',9),thing('bed',2)]);await tablet.run(5000);
    await back(phone);
    assert.equal(stored(db),'bed2,sofa9');assert.equal(ids(phone),'bed2,sofa9');
});
test('Два одинаковых стула, каждый переставили на своём устройстве: оба на месте',async()=>{
    const db=server(),phone=await game(db);
    phone.setItems([thing('chair',1),thing('chair',2)]);await phone.run(4000);
    const tablet=await game(db);
    await off(phone);phone.setItems([thing('chair',7),thing('chair',2)]);await phone.run(5000);
    tablet.setItems([thing('chair',1),thing('chair',9)]);await tablet.run(5000);
    await back(phone);assert.equal(stored(db),'chair7,chair9');
});
test('Ответ сервера потерялся, вещь переставили ещё раз: не раздвоилась',async()=>{
    const {db,phone}=await pair();
    phone.link.loseReply=true;phone.setItems([...phone.items(),thing('lamp',10)]);await phone.run(1300);
    phone.setItems([thing('sofa',1),thing('bed',2),thing('lamp',12)]);await phone.run(20000);
    assert.equal(stored(db),'bed2,lamp12,sofa1');assert.equal(ids(phone),'bed2,lamp12,sofa1');
});
test('Правка и снос во время самой отправки сохраняются',async()=>{
    const {db,phone,tablet}=await pair();
    const real=db.rpc;let once=true;
    db.rpc=(...a)=>async(name,b)=>{const out=await real(...a)(name,b);
        if(name==='house_save'&&once&&a[0]==='a'){once=false;phone.drop(cell(10,1));phone.put(cell(11,1));}return out;};
    tablet.link.up=false;tablet.put(cell(20,1));
    phone.put(cell(10,1));await phone.run(6000);
    assert.deepEqual(built(db),[1,2,3,11]);
    await back(tablet);await phone.run(3000);
    assert.deepEqual(built(db),[1,2,3,11,20]);assert.equal(phone.earth.landscape.size,5);
});
test('База комнаты опустела (сбой): дом с устройства возвращается, а не стирается',async()=>{
    const {db,values}=await pair();db.wire.length=0;db.rooms={};
    const again=await game(db,{values});await again.run(5000);
    assert.deepEqual(built(db),[1,2,3]);assert.equal(ids(again),'bed2,sofa1');
});
test('Без изменений — ни одной лишней записи',async()=>{
    const {db,phone,tablet}=await pair();db.saves.length=0;
    await Promise.all([phone.run(60000),tablet.run(60000)]);await back(phone);
    assert.equal(db.saves.length,0);
});
test('Игру остановили (открыта на другом устройстве) раньше, чем вернулся канал: правки дома уходят',async()=>{
    const {db,phone,tablet}=await pair();
    await off(phone);phone.put(cell(10,1));await phone.connect('CHANNEL_ERROR');await phone.run(5000);
    tablet.put(cell(20,1));await tablet.run(5000);
    phone.link.up=true;assert.equal(await phone.save(),false,'канала ещё нет');
    assert.equal(await phone.save(true),true);assert.deepEqual(built(db),[1,2,3,10,20]);
});
