'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {THREE:T,context:c}=require('../tools/actor-harness');
vm.runInContext(fs.readFileSync(require.resolve('../walk/venue-crew.js'),'utf8'),c);
// Маршруты покупателей случайные: фиксируем случайность, чтобы тест не «моргал».
function seed(n){vm.runInContext('Math.random=(()=>{let s='+n+';return ()=>(s=(s*16807)%2147483647)/2147483647;})()',c);}

// Магазин «Центра»: 10 × 9 м, прилавок у задней стены, полки по бокам.
const shop={x:46,z:-3.5,w:10,d:9,r:0,s:'shop'};
async function openShop(extra={}){
    seed(12345);
    const inside=new T.Group();inside.position.set(shop.x,0,shop.z);inside.updateMatrixWorld(true);
    let served=0;
    const crew=c.VenueCrew.shop(T,{inside,item:shop,shared:new Set(),mobile:false,serve:()=>served++,...extra});
    for(let i=0;i<1200&&crew.people.length<(extra.mobile?2:3);i++)await new Promise(r=>setTimeout(r,25));
    return {crew,inside,served:()=>served};
}

test('Покупатели ходят к полкам, платят у прилавка и не проходят сквозь мебель',async()=>{
    const {crew,inside}=await openShop();
    assert.equal(crew.people.length,3);
    const X=shop.w/2,Z=shop.d/2,till=-Z+Math.min(2,shop.d*.26);
    const seen={pick:0,pay:0,leave:0},hero={x:0,z:3.6};
    for(let t=0;t<150;t+=1/20){
        // Сначала герой стоит в двери (никто не выходит прямо на него), потом гуляет по залу.
        if(t>8){hero.x=Math.sin(t*.15)*2.2;hero.z=.6+Math.cos(t*.11)*1.6;}
        // Расстояние «до шага» меряем уже от нового места героя.
        for(const p of crew.people)if(p.actor.body.visible)p.gap={d:Math.hypot(p.actor.body.position.x-hero.x,p.actor.body.position.z-hero.z)};
        crew.update(1/20,hero.x,hero.z);
        if(t<8)assert.ok(crew.people.every(p=>p.role==='seller'||!p.actor.body.visible),'вышел на героя в двери');
        for(const p of crew.people){
            if(p.role!=='customer'||!p.actor.body.visible)continue;
            const {x,z}=p.actor.body.position;
            if(p.act==='pick'&&!p.counted){seen.pick++;p.counted=true;}
            if(p.act==='pay'&&!p.paid){seen.pay++;p.paid=true;p.counted=false;}
            if(!p.act)p.paid=false;
            // Не внутри прилавка (ширина 4,4 м, глубина 0,72) и не в боковых полках.
            assert.ok(!(Math.abs(x)<2.2+.15&&Math.abs(z-till)<.36+.15),`в прилавке ${x},${z}`);
            assert.ok(Math.abs(x)<X-1.38-.36,`в полке ${x},${z}`);
            assert.ok(z<Z&&z>till,`вне зала ${x},${z}`);
            // Сам покупатель не шагает на героя (герой может подойти к нему сам).
            const gap=Math.hypot(x-hero.x,z-hero.z),was=p.gap?.d??null;
            if(was!=null&&gap<.55)assert.ok(gap>=was-1e-6,'шагнул на героя');
            p.gap={d:gap};
        }
    }
    assert.ok(seen.pick>=3,'берут товар с полок: '+seen.pick);
    assert.ok(seen.pay>=2,'платят на кассе: '+seen.pay);
    // Продавец стоит за прилавком.
    const seller=crew.people.find(p=>p.role==='seller');
    assert.ok(seller.actor.body.position.z<till);
    assert.equal(inside.children.filter(o=>o.isSprite).length,3);
    crew.dispose();
    assert.equal(inside.children.length,0);
});

test('Нажатие на продавца открывает прилавок, на покупателя — не открывает',async()=>{
    const {crew,inside,served}=await openShop({mobile:true});
    assert.equal(crew.people.length,2);
    for(let t=0;t<3;t+=1/20)crew.update(1/20,0,2);
    const seller=crew.people.find(p=>p.role==='seller').actor;
    const origin=inside.localToWorld(new T.Vector3(0,1.4,2));
    const at=seller.joints.head.getWorldPosition(new T.Vector3());
    const ray=new T.Raycaster(origin,at.clone().sub(origin).normalize());
    const hit=crew.pick(ray);
    assert.ok(hit&&typeof hit.crew==='function');
    hit.crew();
    assert.equal(served(),1);
    // Короче, чем до продавца, — промах.
    assert.equal(crew.pick(ray,hit.distance-.05),undefined);
    inside.visible=false;
    assert.equal(crew.pick(ray),undefined);
    crew.dispose();
});

test('В классе ученики сидят за партами, тянут руку и радуются верному ответу',async()=>{
    const scene=new T.Scene();
    const crew=c.VenueCrew.classroom(T,{scene,mobile:true});
    for(let i=0;i<1200&&crew.kids.length<4;i++)await new Promise(r=>setTimeout(r,25));
    assert.equal(crew.kids.length,4);
    let raised=false;
    for(let t=0;t<12;t+=1/20){crew.update(1/20,true);raised||=crew.kids.some(k=>k.anim==='sit_wave');}
    // Хоть один успел поднять руку, пока был вопрос.
    assert.ok(raised,'кто-то тянет руку');
    crew.cheer(true);
    assert.ok(crew.kids.every(k=>k.anim==='sit_happy'||k.anim==='sit_laugh'));
    for(let t=0;t<8;t+=1/20)crew.update(1/20,false);
    assert.ok(crew.kids.every(k=>k.anim==='sit'),'после радости снова сидят');
    // Сидят на стуле: таз ребёнка на высоте сиденья, а не под полом.
    for(const k of crew.kids){
        const hips=k.actor.joints.hips.getWorldPosition(new T.Vector3());
        assert.ok(hips.y>.38&&hips.y<.75,'таз на высоте '+hips.y.toFixed(2));
    }
    crew.dispose();
    assert.equal(scene.children.length,0);
});
