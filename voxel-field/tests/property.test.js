'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
function setup(coins=20000){
    const {ctx,world,plan,field,riverLevel}=load();
    const key='riverside.walk.earth.v1',values=new Map();
    const old=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/breakfast-b804a8f.json')));
    old.family.coins=coins;
    values.set(key,JSON.stringify(old));
    let blocked=false,time=1700000000000;
    ctx.localStorage={getItem:k=>values.get(k)??null,setItem(k,v){
        if(blocked)throw Error('quota');
        values.set(k,v);
    }};
    for(const file of ['turned-soil','earth','property','property-sites','land','collision','world-map'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx);
    const rules=vm.runInContext('PropertyBook',ctx);
    const open=()=>{
        const earth=ctx.forestEarth(world);
        return {...rules.create(earth,()=>time),earth,f:earth.family};
    };
    return {...open(),key,ctx,world,field,plan,riverLevel,values,open,rules,
        block:v=>blocked=v,advance:n=>time+=n};
}

test('Старое сохранение сохраняет баланс и запасы. Покупка переживает перезапуск',()=>{
    const g=setup(30);
    assert.equal(g.f.harvest.egg,3);assert.equal(g.read('garage'),null);
    assert.equal(g.act('garage','buy').ok,false);
    assert.equal(g.act('__proto__','buy').ok,false);assert.equal(g.f.coins,30);
    assert.ok(g.earth.pay(-130));assert.ok(g.act('garage','buy').ok);
    const r=g.open();
    assert.ok(r.read('garage'));assert.equal(r.f.coins,0);
    assert.equal(r.act('garage','buy').ok,false);
    assert.equal(r.f.harvest.egg,3);assert.equal(r.f.coins,0);
});
test('Покупка, оборудование, наём и сбор денег отменяются целиком при сбое сохранения',()=>{
    const g=setup();
    const fail=(key,action,v)=>{
        const prev=JSON.stringify(g.f),raw=g.values.get(g.key);
        g.block(true);assert.equal(g.act(key,action,v).ok,false);g.block(false);
        assert.equal(JSON.stringify(g.f),prev);assert.equal(raw,g.values.get(g.key));
    };
    fail('farm','buy');assert.ok(g.act('farm','buy').ok);
    fail('farm','gear',0);fail('farm','expand',0);fail('farm','hire',3);fail('farm','order',0);
    assert.ok(g.act('farm','order',0).ok);fail('farm','collect');
    const oldTab=g.open(),before=g.f.coins;
    assert.ok(g.act('farm','collect').ok);
    assert.equal(g.act('farm','collect').ok,false);
    assert.equal(oldTab.act('farm','collect').ok,false);
    assert.equal(g.open().f.coins,before+15);
});
test('Квартира, дом и гараж не сдаются сами. Остановка аренды, предел в 12 платежей, повторный вход',()=>{
    const g=setup(),{shift}=g.rules;
    for(const key of ['flat','cottage','garage']){
        const rent=g.rules.catalog[key].rent;
        assert.ok(g.act(key,'buy').ok);g.advance(shift*3);assert.equal(g.read(key).sales,0);
        assert.equal(g.act(key,'hire',6).ok,false);
        assert.ok(g.act(key,'rent',true).ok);
        g.advance(shift-1);assert.equal(g.read(key).sales,0);g.advance(1);
        assert.equal(g.read(key).sales,rent);
        g.advance(shift*2000);assert.equal(g.read(key).sales,rent*12);
        assert.equal(g.act(key,'collect').amount,rent*12);
        assert.equal(g.open().read(key).sales,0);g.advance(shift);assert.equal(g.read(key).sales,rent);
        assert.ok(g.act(key,'rent',false).ok);g.advance(shift*10);
        assert.equal(g.read(key).sales,rent);
    }
});
test('Шесть предприятий выполняют разные заказы, нанимают по три сотрудника и улучшаются дважды',()=>{
    const g=setup(60000);
    for(const key of ['farm','store','cafe','mill','builder','service']){
        const {price,rate}=g.rules.catalog[key],start=g.f.coins;
        const act=(a,v)=>g.act(key,a,v);
        assert.ok(act('buy').ok);
        assert.equal(g.f.coins,start-price);
        assert.equal(act('order',2).ok,false);
        assert.equal(act('collect').ok,false);
        assert.ok(act('order',0).ok);assert.equal(act('order',1).ok,false);
        assert.equal(act('collect').amount,rate+6);
        assert.equal(act('hire',-1).ok,false);
        assert.ok(act('hire',3).ok);assert.equal(act('hire',3).ok,false);
        for(let i=0;i<2;i++){
            assert.ok(act('expand',i).ok);assert.equal(act('expand',i).ok,false);
            assert.ok(act('hire',i?10:6).ok);
            assert.ok(act('gear',i).ok);assert.equal(act('gear',i).ok,false);
        }
        assert.equal(act('hire',3).ok,false);assert.equal(act('gear',2).ok,false);
        assert.equal(act('expand',2).ok,false);
        assert.equal(g.open().read(key).staff.length,3);
        g.advance(g.rules.shift*2);
        const p=g.read(key);
        assert.equal(p.pay,3+3+6+10);
        assert.equal(p.sales,rate+rate*3+14+18);
        assert.equal(act('collect').amount,p.sales-p.pay);
        assert.equal(act('collect').ok,false);
        assert.equal(g.f.harvest.egg,3);
    }
});
test('Смена ставки и увольнение не меняют расчёт начатой смены. Касса не платит дважды',()=>{
    const g=setup(280),{shift}=g.rules;
    const act=(a,v)=>assert.ok(g.act('farm',a,v).ok);
    act('buy');act('hire',3);
    g.advance(shift-1);act('wage',{id:0,wage:10});g.advance(1);
    assert.equal(g.read('farm').pay,3);assert.equal(g.read('farm').sales,9);
    assert.equal(g.f.coins,0);
    act('dismiss',{id:0});g.advance(shift*8);
    const p=g.read('farm');assert.equal(p.current,null);
    assert.equal(p.pay,13);assert.equal(p.sales,28);
    act('collect');assert.equal(g.f.coins,15);
    g.advance(-shift*4);assert.equal(g.open().read('farm').sales,0);
    g.advance(shift*18);assert.equal(g.open().act('farm','collect').ok,false);
});
test('Стройки вне участков семей, дорог и лавок. У каждого входа сухо и есть свободное место',()=>{
    const {ctx,field,world,plan,riverLevel}=setup();
    world.frontier=field;
    const lots=ctx.businessLots(world,field.mapHeight);
    const land=ctx.allHomeLots(world);
    const sites=ctx.propertySites({properties:{mill:{rooms:2},farm:{rooms:2},service:{rooms:2}}});
    assert.equal(sites.length,5);
    for(const s of sites){
        assert.ok(Math.abs(s.x)<=field.limit&&Math.abs(s.z)<=field.limit);
        assert.ok(!land.some(l=>s.x+s.w/2>=l.x0&&s.x-s.w/2<=l.x1&&s.z+4>=l.z0&&s.z-2<=l.z1));
        assert.ok(!lots.some(l=>Math.hypot(s.x-l.x,s.z-l.z)<11));
        assert.ok(plan.nearest(s.x,s.z).d>8);
        assert.ok(field.mapHeight(s.x,s.z+4)>riverLevel+.4);
        for(let gx=Math.floor((s.x-5)/8);gx<=Math.floor((s.x+5)/8);gx++)
            for(let gz=Math.floor((s.z-4)/8);gz<=Math.floor((s.z+5)/8);gz++)
                for(const q of [field.prop(gx,gz),...field.extras(gx,gz)])
                    if(q)assert.ok(Math.abs(q.x-s.x)>s.w/2+1||q.z<s.z-3||q.z>s.z+4,s.name);
    }
});
test('Повреждённое сохранение не выдаёт пустые владения и не запускает недопустимую смену',()=>{
    const g=setup();
    const saved=JSON.parse(g.values.get(g.key));
    saved.family.properties={flat:{},service:{staff:[]},builder:42,notReal:{last:0,staff:[]},
        farm:{rooms:8,gear:-1,staff:[{id:0,wage:100}],last:100,letOut:true,
            sales:10,pay:200,current:{due:1e14,sales:100,pay:1}}};
    g.values.set(g.key,JSON.stringify(saved));
    const r=g.open();
    assert.deepEqual(Object.keys(r.f.properties),['farm']);
    const p=r.read('farm');
    assert.equal(p.letOut,false);assert.equal(p.gear+p.rooms+p.staff.length,0);
    assert.equal(p.current,null);assert.equal(r.act('farm','collect').ok,false);
    assert.equal(r.f.coins,20000);
});
test('Покупка участка отменяется при отказе хранилища. Нельзя повторно занять свою землю',async()=>{
    const g=setup(),{ctx,world}=g;
    Object.assign(ctx,{location:{search:''},URLSearchParams,setInterval:()=>0});
    const h=ctx.createHomestead({world});
    await h.ready;
    const id='home-2-0',next=h.lots.find(l=>h.neighbours(l,h.byId.get(id))).id;
    g.block(true);
    assert.equal((await h.claim(id)).ok,false);assert.equal(h.mine.size,0);
    g.block(false);assert.ok((await h.claim(id)).ok);
    assert.ok((await h.claim(id)).ok);assert.equal(h.mine.size,1);
    g.block(true);
    assert.equal((await h.claim(next)).ok,false);
    assert.deepEqual([...h.mine],[id]);
    assert.deepEqual([...ctx.createHomestead({world}).mine],[id]);
});
test('Фасады и пристройки меняют карту и столкновения, вход остаётся свободным',()=>{
    const {ctx,field,plan,earth,act}=setup(),THREE=require('../walk/three.min.js');
    const scene=new THREE.Scene(),collision=ctx.createCollision();
    let position={x:0,z:0};
    const api=ctx.createPropertySites(THREE,scene,{earth,ground:field.mapHeight,collision,city:{doors:[]},plan,position:()=>position});
    assert.equal(scene.children.length,5);
    for(const site of api.sites){
        const {x,z,id}=site,door=api.entrance(id);
        const model=scene.getObjectByName('property-'+id);
        for(const attribute of Object.values(model.geometry.attributes))assert.ok(attribute.array.every(Number.isFinite));
        assert.equal(collision.free(x,z),false);assert.ok(collision.free(door.x,door.z));
        position=door;assert.ok(api.near(id));
        if(!['farm','mill','service'].includes(id))continue;
        assert.ok(act(id,'buy').ok);
        for(let i=0;i<2;i++){
            const edge=x+site.w/2+.55;
            assert.equal(collision.free(edge,z),true);
            position={x:edge,z};
            assert.equal(api.canExpand(id),false);
            position=door;assert.equal(api.canExpand(id),true);
            assert.ok(act(id,'gear',i).ok);assert.ok(act(id,'expand',i).ok);
            api.rebuild();
            assert.equal(collision.free(edge,z),false);
            assert.ok(collision.free(door.x,door.z));
            assert.equal(scene.children.length,5);
            assert.ok(!scene.children.includes(model));
        }
    }
    const props=ctx.createWorldAtlas({plan,earth,landmarks:api.sites});
    const map=props.read();
    for(const site of api.sites){
        assert.ok(map.places.some(p=>p.id==='landmark:'+site.id&&p.name===site.name));
        assert.ok(map.parts.some(p=>p.kind==='landmark'&&p.x===site.x&&p.z===site.z&&p.w===site.w));
    }
});
test('Подработка без капитала. Единая очередь, неверный ответ, отказ записи и повторный вход',()=>{
    const g=setup(0),{helperPay}=g.rules;
    assert.equal(g.act('flat','help',0).ok,false);
    assert.equal(g.act('farm','help',2).ok,false);
    g.block(true);assert.equal(g.act('farm','help',0).ok,false);g.block(false);
    assert.equal(g.f.propertyWork,undefined);
    assert.equal(g.f.coins,0);
    assert.equal(g.act('farm','help',0).amount,helperPay);
    const r=g.open();
    assert.equal(r.f.coins,helperPay);assert.equal(r.read('farm'),null);
    assert.equal(r.act('cafe','help',1).ok,false);
    g.advance(45000);
    assert.equal(r.act('cafe','help',1).amount,helperPay);
    assert.equal(r.f.harvest.egg,3);
    assert.equal(g.open().f.coins,helperPay*2);
    assert.equal(g.act('mill','help',1).ok,false);
    assert.equal(g.open().f.coins,helperPay*2);
});
test('Все изображения каталога, оборудования и заказов доступны локально',()=>{
    const {rules}=setup();
    const icons=new Set(['mail','map_pin','garden','coins','skills','tools','sleep']);
    for(const spec of Object.values(rules.catalog)){
        icons.add(spec.art);
        for(const [pic] of [...(spec.gear||[]),...(spec.orders||[])])icons.add(pic);
    }
    for(const icon of icons)assert.ok(fs.statSync(path.join(WALK,'../ui/toys',icon+'.webp')).size>0,icon);
});
test('Полная касса не копит пропущенные смены. После двух расширений хватает места на 36 выплат',()=>{
    const g=setup(),{shift}=g.rules;
    const act=(a,v)=>assert.ok(g.act('service',a,v).ok);
    act('buy');act('hire',3);
    for(let rooms=0;rooms<=2;rooms++){
        const limit=12*(rooms+1);
        g.advance(shift*300);
        const p=g.open().read('service');
        assert.equal(p.shifts,limit);assert.equal(p.current,null);
        assert.equal(p.sales-p.pay,14*limit);
        if(rooms===2)break;
        act('expand',rooms);
        assert.equal(g.read('service').shifts,limit);
        g.advance(shift-1);
        assert.equal(g.read('service').shifts,limit);
        g.advance(1);
        assert.equal(g.read('service').shifts,limit+1);
    }
    assert.equal(g.act('service','collect').amount,36*14);
    g.advance(shift-1);assert.equal(g.act('service','collect').ok,false);
    g.advance(1);assert.equal(g.act('service','collect').amount,14);
});
test('После монтажа оборудования дорожают новые заказы. Повторная покупка не списывает монеты',()=>{
    const g=setup(3000);
    assert.ok(g.act('builder','buy').ok);
    assert.ok(g.act('builder','order',0).ok);
    assert.ok(g.act('builder','gear',0).ok);
    const balance=g.f.coins;
    assert.equal(g.act('builder','gear',0).ok,false);
    assert.equal(g.act('builder','buy').ok,false);
    assert.equal(g.act('builder','help',0).ok,false);
    assert.equal(g.f.coins,balance);
    g.advance(44999);
    assert.equal(g.act('builder','order',1).ok,false);
    g.advance(1);
    assert.ok(g.act('builder','order',1).ok);
    assert.equal(g.act('builder','collect').amount,26+30);
    assert.equal(g.open().f.coins,balance+56);
});
