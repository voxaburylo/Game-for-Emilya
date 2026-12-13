'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {WALK}=require('../tools/harness');

function setup({x=-1,deck=null,rod=true}={}){
    const events=[],player={x,z:0};
    let go,now=100;
    const ctx=vm.createContext({
        document:{querySelector:()=>({})},performance:{now:()=>now},setTimeout(){},
        addEventListener(name,f){if(name==='pointerdown')f({clientX:10,clientY:10});},
        fishingPiers:{near:()=>({x0:-2,dir:1,z:6,end:{x:4,z:6}}),deckAt:()=>deck},
        FishingGame:{preload(){},offer(x,y,fn){go=fn;},async open(o){events.push([o.place,o.approachMs]);}}
    });
    vm.runInContext(fs.readFileSync(path.join(WALK,'river.js'),'utf8'),ctx);
    const trip=ctx.fishingTrip({frontier:{limit:50,home:()=>false,height:x=>x<0?4.9:4}},{family:{tools:{rod}}},()=>player,
        p=>{if(p)events.push(['walk',p.x,p.z]);},undefined,()=>events.push(['tools']));
    return {events,player,trip,tap(x,z,beforeGo){trip.tap(x,z,now/1000);now+=2000;beforeGo?.();go?.();},tick(ms){now+=ms;trip.update(now/1000);}};
}

test('У воды житель забрасывает с места, не идёт к соседним мосткам',()=>{
    const s=setup();
    s.tap(4,0);
    assert.deepEqual(s.events,[['bank',0]]);
});

test('Касание у края мостков сохраняет маршрут и отдельный замер пути',()=>{
    const s=setup();
    s.tap(4,6);
    assert.deepEqual(s.events,[['walk',-2.8,6]]);
    Object.assign(s.player,{x:-2.8,z:6});s.tick(1500);
    Object.assign(s.player,{x:4,z:6});s.tick(2000);
    assert.deepEqual(s.events,[['walk',-2.8,6],['walk',4,6],['pier',3500]]);
});

test('На настиле заброс доступен без похода к краю',()=>{
    const s=setup({x:1,deck:5});
    s.tap(4,0);
    assert.deepEqual(s.events,[['pier',0]]);
});

test('Вдали от воды сохраняется подход, без удочки открывается магазин',()=>{
    const far=setup({x:-9});far.tap(4,0);
    assert.deepEqual(far.events,[['walk',-2.8,6]]);
    const shop=setup({rod:false});shop.tap(4,0);
    assert.deepEqual(shop.events,[['tools']]);
});

test('Если отойти до подтверждения, игра заново проверит берег',()=>{
    const s=setup();s.tap(4,0,()=>{s.player.x=-8;});
    assert.deepEqual(s.events,[['walk',-2.8,6]]);
});
