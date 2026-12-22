'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const read=file=>fs.readFileSync(require.resolve('../'+file+'.js'),'utf8');
const DRAFT='riverside.city.draft';
const at='2026-03-02T10:00:00Z',old='2026-03-01T10:00:00Z';
const settle=()=>new Promise(resolve=>setImmediate(resolve));

// Exercise the editor handlers and real cityPlan without the renderer or network.
function fixture({base,delay=false,offline=false,saving}={}){
    const store=new Map(),dialogs=[],nodes=new Map(),writes=[];
    const el=()=>({
        classList:{add(){},remove(){},contains(){return false;}},
        append(){},addEventListener(){},setAttribute(){},
        querySelector(key){if(!nodes.has(key))nodes.set(key,el());return nodes.get(key);},
        showModal(){dialogs.push(this);},close(){dialogs.splice(dialogs.indexOf(this),1);}
    });
    let deliver,notify;
    const response=delay?new Promise(resolve=>{deliver=resolve;}):Promise.resolve();
    const context=vm.createContext({
        document:{createElement:el,querySelector:()=>null,head:el(),body:el()},
        localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
        window:el(),location:{search:offline?'?online=0':'?dev=1'},URLSearchParams,
        setTimeout:()=>1,clearTimeout(){},
        Account:{signedIn:true,client:{
            from(table){assert.equal(table,'city_layout');return this;},
            select(){return this;},eq(){return this;},async maybeSingle(){await response;return {data:row};},
            channel(){return this;},on(_,filter,fn){notify=fn;return this;},subscribe(){},
            async rpc(name,args){
                if(name==='city_dev_me')return {data:true};
                assert.equal(name,'save_city_layout');
                writes.push(structuredClone(args.layout));
                await saving;
                return {data:'2026-03-04T00:00:00Z'};
            }
        }}
    });
    for(const file of ['city-models','city','city-editor'])vm.runInContext(read('walk/'+file),context);
    const plan=vm.runInContext('cityPlan',context);
    const original=structuredClone(plan.layout);
    const row={data:structuredClone(original),updated_at:at};
    row.data.items.push({id:'on-server',t:'lamp',x:55,z:51,r:0});
    if(base!==undefined)store.set(DRAFT,JSON.stringify({base,layout:original}));
    const city={surface:()=>0,setLayout:l=>plan.setLayout(l)};
    const editor=context.createCityEditor(THREE,new THREE.Scene(),{city,ground:()=>0});
    function fire(node,dataset){node.onclick({target:{closest:()=>({dataset})}});}
    return {plan,editor,original,store,dialogs,deliver,writes,row,
        server:()=>plan.layout.items.some(o=>o.id==='on-server'),
        notify:stamp=>{row.updated_at=stamp;notify({new:row});},
        top:a=>fire(nodes.get('#cdev-top'),{a}),
        brush:name=>fire(nodes.get('#cdev-list'),{k:'brush:'+name}),
        choose:version=>fire(dialogs[0],{version})};
}

test('Ліхтар, скасування, повтор і збереження не змінюють жодної рослини міста',async()=>{
    const f=fixture();
    await settle();await f.editor.enter();
    const plants=()=>structuredClone(f.plan.layout.plants);
    const before=plants();
    assert.equal(before.length,140);
    assert.ok(before.some(([,x,z])=>f.plan.paved(x,z)));
    const count=f.plan.layout.items.length;
    f.editor.place('lamp',55,52);
    assert.equal(f.plan.layout.items.length,count+1);
    assert.deepEqual(plants(),before);
    f.top('undo');
    assert.equal(f.plan.layout.items.length,count);
    assert.deepEqual(plants(),before);
    f.top('redo');
    assert.equal(f.plan.layout.items.length,count+1);
    assert.deepEqual(plants(),before);
    assert.deepEqual(JSON.parse(f.store.get(DRAFT)).layout.plants,before);
    f.top('save');await settle();
    assert.deepEqual(f.writes[0].plants,before);
    assert.equal(f.store.has(DRAFT),false);
});

test('Гумка видаляє лише обрану ділянку, скасування відновлює всі рослини',async()=>{
    const f=fixture({offline:true});
    await f.editor.enter();
    const before=f.original.plants,[,x,z]=before[0];
    f.brush('erase');
    f.editor.down({},{x,z});f.editor.up({},{x,z},false);
    assert.deepEqual(structuredClone(f.plan.layout.plants),before.filter(([,a,b])=>Math.hypot(a-x,b-z)>2.8));
    f.top('undo');
    assert.deepEqual(structuredClone(f.plan.layout.plants),before);
    f.brush('trail');
    f.editor.down({},{x,z});f.editor.up({},{x:x+6,z},false);
    // Під самою стежкою рослин немає, решта лишається. Скасування повертає всі.
    const left=structuredClone(f.plan.layout.plants).map(String),gone=before.filter(p=>!left.includes(String(p)));
    assert.ok(gone.length<5&&gone.every(([,a,b])=>f.plan.paved(a,b)));
    f.top('undo');
    assert.deepEqual(structuredClone(f.plan.layout.plants),before);
});

test('Редактор чекає на сервер. Вибір міста й скасування не знищують чернетку',async()=>{
    const f=fixture({base:old,delay:true});
    const raw=f.store.get(DRAFT),entered=f.editor.enter();
    assert.equal(f.editor.active,false);
    f.deliver();await entered;
    assert.ok(f.server());
    assert.equal(f.dialogs.length,1);
    f.choose('cancel');
    assert.equal(f.editor.active,false);
    await f.editor.enter();f.choose('server');
    assert.ok(f.server()&&f.editor.active);
    assert.equal(f.store.get(DRAFT),raw);
    assert.equal(f.writes.length,0);
    f.editor.close();await f.editor.enter();f.choose('draft');
    assert.equal(f.server(),false);
    f.editor.place('lamp',54,52);
    assert.equal(JSON.parse(f.store.get(DRAFT)).base,at);
    assert.equal(f.writes.length,0);
});

test('Чернетка без версії потребує вибору, актуальна й автономна відкриваються одразу',async()=>{
    for(const [base,offline,ask] of [[null,false,true],[at,false,false],['2026-03-02T12:00:00+02:00',false,false],[old,true,false]]){
        const f=fixture({base,offline});
        await f.editor.enter();
        assert.equal(f.dialogs.length,Number(ask));
        if(ask)f.choose('draft');
        assert.ok(f.editor.active&&!f.server());
    }
});

test('Оновлення під час редагування не змінює основу й не дозволяє тихе перезаписування',async()=>{
    const f=fixture({base:at});
    await f.editor.enter();
    f.notify('2026-03-03T10:00:00Z');
    f.editor.place('lamp',54,52);
    assert.equal(JSON.parse(f.store.get(DRAFT)).base,at);
    f.top('save');await settle();
    assert.equal(f.writes.length,0);
    f.choose('server');
    assert.ok(f.server());
    assert.equal(f.writes.length,0);
});

test('ukKeep захищає приватний вузол без запису пароля до глобального словника',()=>{
    const c=vm.createContext({});
    for(const f of ['ui/uk-dict','ui/uk'])vm.runInContext(read(f),c);
    const attrs={},dialog={nodeType:1,setAttribute:(key,v)=>{attrs[key]=v;}};
    c.ukKeep(dialog);
    assert.equal(attrs.translate,'no');
    assert.equal(c.ukTr('Лиса12345'),'Лисиця12345');
    c.ukKeep('Лиса123');
    assert.equal(c.ukTr('Лиса123'),'Лиса123');
});

test('Під час запису нові правки залишаються в чернетці, сервер отримує лише початковий знімок',async()=>{
    let done;
    const saving=new Promise(resolve=>{done=resolve;});
    const f=fixture({base:at,saving});
    await f.editor.enter();
    f.editor.place('lamp',54,52);
    f.top('save');await settle();
    f.editor.place('lamp',60,52);
    done();await settle();
    const local=JSON.parse(f.store.get(DRAFT));
    assert.equal(f.writes.length,1);
    assert.equal(local.layout.items.length,f.writes[0].items.length+1);
    assert.equal(local.base,'2026-03-04T00:00:00Z');
    assert.deepEqual(local.layout.plants,f.original.plants);
});

test('Вікно акаунта захищене від перекладу до появи приватних даних',()=>{
    let protectedNode,shown;
    const element=()=>({append(){},dataset:{},setAttribute(){},replaceChildren(){},focus(){},
        showModal(){shown=this;assert.equal(shown,protectedNode);}});
    const ctx=vm.createContext({clearTimeout,ukKeep:n=>{protectedNode=n;},
        document:{getElementById:()=>null,createElement:element,body:element()}});
    vm.runInContext(read('walk/account-access'),ctx);
    ctx.createAccountAccess({},()=>{},{managed:false}).recover('Лиса123',()=>{});
    assert.equal(shown.id,'account-access');
});

test('Після збереження й виходу гравець бачить нове місто, а не попереднє',async()=>{
    const f=fixture();
    await settle();await f.editor.enter();
    f.editor.place('lamp',55,52);
    const items=structuredClone(f.plan.layout.items);
    f.top('save');await settle();
    f.editor.close();
    assert.deepEqual(structuredClone(f.plan.layout.items),items);
    assert.deepEqual(JSON.parse(f.store.get('riverside.city.v1')).layout.items,items);
    await f.editor.enter();
    assert.equal(f.dialogs.length,0);
    assert.deepEqual(structuredClone(f.plan.layout.items),items);
});

test('Дерево не стирчить крізь новий будинок, решта рослин лишається, скасування все повертає',async()=>{
    const f=fixture({offline:true});
    await f.editor.enter();
    const plants=()=>structuredClone(f.plan.layout.plants);
    const before=plants();
    let spot;
    for(let x=60;x<300&&!spot;x+=4)for(let z=-60;z<120&&!spot;z+=4)
        if([[0,0],[9,9],[-9,-9],[9,-9],[-9,9]].every(([a,b])=>!f.plan.paved(x+a,z+b))&&
            !before.some(p=>Math.hypot(p[1]-x,p[2]-z)<16))spot=[x,z];
    f.plan.layout.plants.push(['oak',...spot]);
    f.editor.place('building:shop',...spot);
    const house=f.plan.layout.items.at(-1);
    assert.ok(f.plan.paved(house.x,house.z));
    assert.deepEqual(plants(),before);
    f.top('undo');
    assert.deepEqual(plants(),[...before,['oak',...spot]]);
});
