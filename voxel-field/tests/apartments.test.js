'use strict';
// Многоэтажки: квартиры, съём, соседи и правила «куда можно поставить вещь».
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const DAY=864e5;
function setup(coins=30000){
    const {ctx,world,plan}=load(),values=new Map(),key='riverside.walk.earth.v1';
    const old=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/breakfast-b804a8f.json')));
    old.family.coins=coins;values.set(key,JSON.stringify(old));
    let blocked=false,time=Date.UTC(2026,11,22,9);
    ctx.localStorage={getItem:k=>values.get(k)??null,setItem(k,v){if(blocked)throw Error('quota');values.set(k,v);}};
    for(const f of ['prices','turned-soil','apartments','earth','property','apartment-hall'])vm.runInContext(fs.readFileSync(path.join(WALK,f+'.js'),'utf8'),ctx);
    const get=n=>vm.runInContext(n,ctx),A=get('Apartments');
    const open=()=>{const earth=ctx.forestEarth(world),clock=()=>time;return {earth,f:earth.family,life:A.create(earth,clock),prop:get('PropertyBook').create(earth,clock)};};
    return {...open(),open,A,plan,get,block:v=>blocked=v,advance:n=>time+=n};
}
const keyOf=(g,kind)=>Object.values(g.A.flats).find(f=>f.kind===kind).key;

test('Все квартиры в каталоге недвижимости, у каждого соседа есть дверь',()=>{
    const g=setup(),flats=Object.values(g.A.flats),P=g.get('PropertyBook');
    assert.ok(flats.length>=15);
    for(const f of flats){assert.ok(P.catalog[f.key],f.key);assert.equal(P.catalog[f.key].price,f.price);}
    for(const n of g.A.neighbours)assert.ok(n.block&&n.floor&&n.side,n.name);
    assert.equal(new Set(g.A.neighbours.map(n=>n.block+n.floor+n.side)).size,g.A.neighbours.length);
});
test('Дома стоят в раскладке города, и план каждой квартиры помещается в дом',()=>{
    const g=setup(),items=g.plan.layout.items;
    for(const b of g.A.blocks)assert.ok(items.some(o=>o.id===b.id&&o.t==='building'),b.id);
    for(const f of Object.values(g.A.flats)){
        const o=items.find(o=>o.id===f.block),d=g.plan.dims(o);
        assert.ok(f.w<=d.w&&f.d<=d.d,f.key);assert.ok(f.floor*3.36<o.h+1,f.key);
    }
});
test('Съём: день и неделя, деньги один раз, мебель остаётся после конца съёма',()=>{
    const g=setup(1000),k=keyOf(g,'studio');
    assert.equal(g.life.access(k),'');assert.equal(g.life.furnish(k,[],0).ok,false);
    const before=g.f.coins;assert.ok(g.life.lease(k,1).ok);assert.equal(g.f.coins,before-g.life.leaseCost(k,1));
    assert.equal(g.life.access(k),'lease');
    assert.ok(g.life.furnish(k,[['Sofa_01',1,1,0,50]],50).ok);
    const again=g.open();assert.equal(again.life.access(k),'lease');assert.deepEqual([...again.life.look(k).items[0]],['Sofa_01',1,1,0,50]);
    g.advance(DAY+1);assert.equal(g.life.access(k),'ended');
    assert.equal(g.life.furnish(k,[],-25).ok,false,'чужую квартиру не распродать');
    assert.ok(g.life.lease(k,7).ok);assert.equal(g.life.look(k).items.length,1);
    assert.ok(g.life.left(k)>6*DAY);
});
test('Сбой сохранения отменяет съём, мебель и подарок целиком',()=>{
    const g=setup(),k=keyOf(g,'two'),same=fn=>{g.life.look(k);const s=JSON.stringify(g.f);g.block(true);assert.equal(fn().ok,false);g.block(false);assert.equal(JSON.stringify(g.f),s);};
    same(()=>g.life.lease(k,7));assert.ok(g.life.lease(k,7).ok);
    same(()=>g.life.furnish(k,[['Sofa_01',0,0,0,9]],9));same(()=>g.life.finish(k,'paper','wp-stars',60));
});
test('Покупка идёт через недвижимость; сданная квартира закрыта для хозяина',()=>{
    const g=setup(),k=keyOf(g,'studio');
    assert.ok(g.prop.act(k,'buy').ok);assert.equal(g.life.access(k),'own');
    assert.equal(g.life.lease(k,1).ok,false);
    assert.ok(g.prop.act(k,'rent',true).ok);assert.equal(g.life.access(k),'let');assert.equal(g.life.lives(k),false);
});
test('Просьбы: по три на дом в день, награда один раз, назавтра новые',()=>{
    const g=setup(),wants=()=>g.A.neighbours.filter(n=>g.life.ask(n.id));
    assert.equal(wants().length,9);
    const mail=wants().find(n=>g.life.ask(n.id).kind==='mail');
    assert.equal(g.life.give(mail.id).ok,false);assert.equal(g.life.found('mail').ok,false);
    assert.ok(g.life.accept(mail.id).ok);assert.equal(g.life.give(mail.id).ok,false);
    assert.ok(g.life.found('mail').ok);
    const c=g.f.coins;assert.ok(g.life.give(mail.id).ok);assert.equal(g.f.coins,c+8);
    assert.equal(g.life.give(mail.id).ok,false);assert.equal(g.life.hearts(mail.id),1);
    const food=wants().find(n=>g.life.ask(n.id).kind==='goods'),q=g.life.ask(food.id);
    g.f.harvest[q.item]=q.n-1;assert.equal(g.life.give(food.id).ok,false);
    g.f.harvest[q.item]=q.n;assert.ok(g.life.give(food.id).ok);assert.equal(g.f.harvest[q.item],0);
    assert.equal(wants().length,7);g.advance(DAY);assert.equal(wants().length,9);
});
test('Подарок за третье сердечко ставится бесплатно и возвращается в коробку',()=>{
    const g=setup(),k=keyOf(g,'studio');g.life.lease(k,7);
    let gift=null,who;
    for(let d=0;d<200&&!gift;d++){
        for(const n of g.A.neighbours){const q=g.life.ask(n.id);if(q?.kind==='goods'){g.f.harvest[q.item]=9;const r=g.life.give(n.id);if(r.gift){gift=r.gift;who=n.id;break;}}}
        if(!gift)g.advance(DAY);
    }
    assert.ok(gift);assert.equal(g.life.hearts(who),3);assert.deepEqual([...g.life.gifts],[gift]);
    const live=g.life.lives(k)||g.life.lease(k,1).ok;assert.ok(live);
    assert.ok(g.life.furnish(k,[[gift,0,0,0,0]],0,gift).ok);assert.equal(g.life.gifts.length,0);
    assert.equal(g.life.furnish(k,[],0,gift).ok,false);
    assert.ok(g.life.putBack(k,[],gift).ok);assert.deepEqual([...g.life.gifts],[gift]);
});
test('Начальная мебель, вход и ванная не пересекаются; вещь не встаёт в стену и в проход',()=>{
    const g=setup(),flatPlan=g.get('flatPlan'),F=g.get('FlatPlace');
    const size={GothicBed_01:{x:1.78,z:2.23},old_bed_frame:{x:1.2,z:2.1},round_wooden_table_01:{x:1.23,z:1.23},dining_chair_02:{x:.55,z:.6},Sofa_01:{x:2.46,z:1.03},coffee_table_round_01:{x:.95,z:.95}};
    for(const kind of Object.keys(g.A.kinds)){
        const f=Object.values(g.A.flats).find(f=>f.kind===kind),p=flatPlan(g.plan,g.plan.layout.items.find(o=>o.id===f.block),kind);
        const boxes=p.start.map(([id,x,z,r])=>F.box(size[id],x,z,r));
        boxes.forEach((b,i)=>assert.ok(F.free(p,boxes.filter((_,j)=>j!==i),b),kind+' '+p.start[i][0]));
        assert.equal(F.free(p,[],F.box(size.GothicBed_01,p.X,0,0)),false);
        assert.equal(F.free(p,[],F.box(size.dining_chair_02,0,p.Z-.6,0)),false);
        assert.ok(F.find(p,boxes,{x:1.4,z:.5},{x:0,z:0},true),kind+' шкаф');
    }
});
test('Комнаты проходимы: от входа до ванной и до каждого угла',()=>{
    const g=setup(),flatPlan=g.get('flatPlan'),F=g.get('FlatPlace');
    for(const kind of Object.keys(g.A.kinds)){
        const f=Object.values(g.A.flats).find(f=>f.kind===kind),p=flatPlan(g.plan,g.plan.layout.items.find(o=>o.id===f.block),kind);
        const step=.2,seen=new Set(),q=[[0,p.Z-1]],free=(x,z)=>F.inside(p,{x,z,hw:.22,hd:.22,r:0})&&!p.obstacles.some(o=>F.hit({x,z,hw:.22,hd:.22,r:0},o.local,0));
        while(q.length){const [x,z]=q.pop(),k=Math.round(x/step)+','+Math.round(z/step);if(seen.has(k)||!free(x,z))continue;seen.add(k);q.push([x+step,z],[x-step,z],[x,z+step],[x,z-step]);}
        const near=(x,z)=>[...seen].some(k=>{const [a,b]=k.split(',').map(v=>v*step);return Math.hypot(a-x,b-z)<.8;});
        assert.ok(near(p.bx+.6,p.Z-1.4),kind+' ванная');
        for(const [x,z] of [[-p.X+.7,-p.Z+.7],[-p.X+.7,p.Z-.7],[p.X-2,-p.Z+1.4]])assert.ok(near(x,z),kind+' угол '+x+' '+z);
    }
});
test('Испорченное сохранение не ломает квартиры',()=>{
    const {A}=setup();
    for(const d of [null,5,'x',{homes:{apt0f2l:{items:[['a b',1,1,1],['Sofa_01',NaN,0,0],7],until:-4,paper:'<b>'}},hearts:{0:-1},gifts:[1,'?'],task:{who:999}}]){
        const s=A.restore(d);assert.equal(s.v,1);assert.ok(Array.isArray(s.gifts));
        for(const h of Object.values(s.homes)){assert.equal(h.until,0);assert.equal(h.items.length,0);assert.equal(h.paper,null);}
        assert.equal(s.task,null);
    }
});
