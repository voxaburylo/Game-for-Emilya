'use strict';
// 22.12.2026 (R6 №4, №6, №7, №12): прогресс на сервере и у каждого аккаунта свой (walk/progress.js).
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createProgress}=require('../walk/progress.js');
const EARTH='riverside.walk.earth.v1',QUESTS='riverside.walk.quests.v1',SKILLS='riverside.walk.skills.v1',SOFA='riverside.walk.furniture.v1';
const earth=(xp,more={},coins=300)=>JSON.stringify({family:{xp,coins,...more},landscape:[{x:1,z:1}],walls:[],beds:[{x:2,z:2}]});

// Сервер с теми же правилами, что в supabase/progress.sql (сам SQL проверяет supabase/tests/progress.mjs).
function server(){
    const rows=new Map(),srv={rows,down:false,missing:false,saves:0,as:uid=>async(name,a)=>{
        if(srv.missing)return {error:{code:'PGRST202',message:'schema cache'}};
        if(srv.down)return {error:{message:'Failed to fetch'}};
        const r=rows.get(uid)||{data:{},rev:0};rows.set(uid,r);
        if(name==='progress_open'){r.session=a.p_session;return {data:{rev:r.rev,data:r.rev&&r.rev!==a.p_known?{...r.data}:null}};}
        if(r.session!==a.p_session)return {data:{taken:true}};
        for(const k of a.p_del)delete r.data[k];Object.assign(r.data,a.p_set);srv.saves++;
        return {data:{rev:++r.rev}};
    }};
    return srv;
}
function device(items={}){
    const v=new Map(Object.entries(items));
    return {v,getItem:k=>v.get(k)??null,setItem:(k,x)=>{v.set(k,String(x));},removeItem:k=>{v.delete(k);},key:i=>[...v.keys()][i]??null,get length(){return v.size;}};
}
let n=0;
const app=(srv,store,uid)=>createProgress({rpc:uid?srv.as(uid):null,store,session:'s'+(++n)});
const xp=store=>JSON.parse(store.getItem(EARTH)).family.xp;

test('Новое устройство получает уровень, инструменты, рыбу и задания; дом туда не едет',async()=>{
    const srv=server(),phone=device({[EARTH]:earth(900,{tools:{spade:true}}),[QUESTS]:'[3]',[SOFA]:'[1]','riverside.walk.inventory.a1':'{"item":"fish"}','riverside.graphics.v1':'ultra'});
    const p=app(srv,phone,'fox');await p.open('fox');assert.equal(await p.save(),true);
    const tablet=device(),t=app(srv,tablet,'fox');
    assert.equal(await t.open('fox'),true,'нужна перезагрузка с новыми записями');
    assert.equal(xp(tablet),900);assert.equal(JSON.parse(tablet.getItem(EARTH)).family.tools.spade,true);
    assert.equal(tablet.getItem(QUESTS),'[3]');assert.ok(tablet.getItem('riverside.walk.inventory.a1'));
    assert.equal(tablet.getItem(SOFA),null);assert.equal(tablet.getItem('riverside.graphics.v1'),null);
    assert.equal(JSON.parse(tablet.getItem(EARTH)).landscape,undefined,'стены ведёт net.js');
    assert.equal(await app(srv,tablet,'fox').open('fox'),false,'второй раз перезагружать нечего');
});
test('Питомцы, рыболовные снасти и приручённые звери переезжают на другое устройство и не достаются второму игроку',async()=>{
    const keys=[['pets.js','riverside.walk.pets.v1'],['fishing-tackle.js','riverside.walk.tackle.v1'],['wildlife.js','riverside.walk.animals.v1']];
    for(const [file,key] of keys)assert.ok(fs.readFileSync(path.join(__dirname,'../walk',file),'utf8').includes(`'${key}'`),`${file}: ключ сменился`);
    const srv=server(),phone=device({[EARTH]:earth(5),...Object.fromEntries(keys.map(([f,k])=>[k,JSON.stringify({f})]))});
    const p=app(srv,phone,'fox');await p.open('fox');assert.equal(await p.save(),true);
    const tablet=device();await app(srv,tablet,'fox').open('fox');
    for(const [f,k] of keys)assert.equal(tablet.getItem(k),JSON.stringify({f}));
    await app(srv,tablet,'owl').open('owl');
    for(const [,k] of keys)assert.equal(tablet.getItem(k),null);
});
test('Отправляется только то, что поменялось, и без изменений запросов нет',async()=>{
    const srv=server(),s=device({[EARTH]:earth(1),[QUESTS]:'a'}),p=app(srv,s,'fox');
    await p.open('fox');await p.save();await p.save();assert.equal(srv.saves,1);
    s.setItem(QUESTS,'b');s.setItem(EARTH,JSON.stringify({...JSON.parse(earth(1)),walls:[{x:5}]}));   // стена — не прогресс
    await p.save();assert.equal(srv.saves,2);assert.equal(srv.rows.get('fox').data[QUESTS],'b');
});
test('Играл на телефоне, потом на планшете, вернулся на телефон: прогресс планшета, а свои неотправленные записи целы',async()=>{
    const srv=server(),phone=device({[EARTH]:earth(100),[QUESTS]:'1',[SKILLS]:'1'});
    let p=app(srv,phone,'fox');await p.open('fox');await p.save();
    const tablet=device();let t=app(srv,tablet,'fox');await t.open('fox');
    tablet.setItem(EARTH,earth(150));tablet.setItem(QUESTS,'2');await t.save();
    phone.setItem(SKILLS,'9');   // не успело уйти
    p=app(srv,phone,'fox');await p.open('fox');
    assert.equal(xp(phone),150);assert.equal(phone.getItem(QUESTS),'2');assert.equal(phone.getItem(SKILLS),'9');
    assert.equal(JSON.parse(phone.getItem(EARTH)).landscape.length,1,'пол и стены телефона остались');
    await p.save();assert.equal(srv.rows.get('fox').data[SKILLS],'9');
});
test('Обе стороны ушли вперёд: побеждает та, где больше опыта, проигравшая копия хранится',async()=>{
    const srv=server(),a=device({[EARTH]:earth(100)});await (async()=>{const p=app(srv,a,'fox');await p.open('fox');await p.save();})();
    const b=device({[EARTH]:earth(500)}),p=app(srv,b,'fox');   // второе устройство со старых времён
    await p.open('fox');assert.equal(xp(b),500);await p.save();
    a.setItem(EARTH,earth(120));await app(srv,a,'fox').open('fox');
    assert.equal(xp(a),500);assert.match(a.getItem('riverside.progress.lost'),/120/);
});
test('Второй игрок на том же планшете начинает со своим, а вещи первого его ждут',async()=>{
    const srv=server(),s=device({[EARTH]:earth(900),[QUESTS]:'лиса',[SOFA]:'[1]','riverside.wallet.v1':'{"uid":"fox","base":70}'});
    let p=app(srv,s,'fox');await p.open('fox',{born:1});await p.save();
    p=app(srv,s,'hare');assert.equal(await p.open('hare',{born:Date.now()+1e6}),true);
    assert.equal(s.getItem(EARTH),null);assert.equal(s.getItem(QUESTS),null);assert.equal(s.getItem('riverside.wallet.v1'),null);
    s.setItem(EARTH,earth(5));await p.save();
    assert.equal(JSON.parse(srv.rows.get('fox').data[EARTH]).family.xp,900,'у Лисы на сервере своё');
    p=app(srv,s,'fox');await p.open('fox');
    assert.equal(xp(s),900);assert.equal(s.getItem(QUESTS),'лиса');assert.equal(s.getItem(SOFA),'[1]');
});
test('Старый второй аккаунт, игравший на этом устройстве до обновления, ничего не теряет',async()=>{
    const srv=server(),s=device({[EARTH]:earth(900)});
    await app(srv,s,'fox').open('fox',{born:1});
    await app(srv,s,'old').open('old',{born:2});
    assert.equal(xp(s),900);
});
test('Гость создал аккаунт — всё переходит к нему; вошёл в готовый аккаунт — вещи гостя ждут',async()=>{
    const srv=server(),s=device();let g=app(srv,s);g.guest();s.setItem(EARTH,earth(60));
    let p=app(srv,s,'new');assert.equal(await p.open('new'),false);assert.equal(xp(s),60);await p.save();
    assert.ok(srv.rows.get('new').data[EARTH]);
    const other=device();g=app(srv,other);g.guest();other.setItem(EARTH,earth(7));
    p=app(srv,other,'new');assert.equal(await p.open('new'),true);assert.equal(xp(other),60);
    app(srv,other).guest();assert.equal(xp(other),7);
});
test('Нет связи при входе: играем со своими записями; связь вернулась — отправляем',async()=>{
    const srv=server(),s=device({[EARTH]:earth(10)});let p=app(srv,s,'fox');await p.open('fox');await p.save();
    srv.down=true;p=app(srv,s,'fox');assert.equal(await p.open('fox'),false);s.setItem(EARTH,earth(30));
    assert.equal(await p.save(),false);srv.down=false;assert.equal(await p.save(),true);
    assert.equal(JSON.parse(srv.rows.get('fox').data[EARTH]).family.xp,30);
});
test('Аккаунт открыли на другом устройстве: прежнее засыпает и чужой прогресс не затирает',async()=>{
    const srv=server(),a=device({[EARTH]:earth(10)}),p=app(srv,a,'fox');let why=null;p.onPark=w=>{why=w;};
    await p.open('fox');await p.save();
    const b=device(),t=app(srv,b,'fox');await t.open('fox');b.setItem(EARTH,earth(50));await t.save();
    a.setItem(EARTH,earth(11));assert.equal(await p.save(),false);
    assert.equal(why,'device');assert.equal(JSON.parse(srv.rows.get('fox').data[EARTH]).family.xp,50);
});
test('Две вкладки: засыпает та, что открыта раньше, и только она',()=>{
    const s=device(),a=app(null,s),b=app(null,s);
    a.claimTab();assert.equal(a.lostTab(),false);
    b.claimTab();assert.equal(a.lostTab(),true);assert.equal(b.lostTab(),false);assert.equal(b.parked,false);
});
test('Таблицы на сервере ещё нет — игра работает как раньше',async()=>{
    const srv=server();srv.missing=true;const s=device({[EARTH]:earth(10)}),p=app(srv,s,'fox');
    assert.equal(await p.open('fox'),false);assert.equal(xp(s),10);assert.equal(await p.save(),false);assert.equal(p.cloudOff,true);
});
test('На планшете нет места для запаса: чужие вещи не стираются и на сервер не уходят',async()=>{
    const srv=server(),s=device({[EARTH]:earth(900)});await app(srv,s,'fox').open('fox');
    const set=s.setItem;s.setItem=(k,v)=>{if(k.includes('stash'))throw new Error('quota');set(k,v);};
    const p=app(srv,s,'hare');await p.open('hare');
    assert.equal(xp(s),900);assert.equal(await p.save(),false);assert.equal(srv.rows.get('hare').rev,0);
});
test('progress.js загружается до входа в аккаунт, вкладки больше не перезагружают друг друга',()=>{
    const html=fs.readFileSync(path.join(__dirname,'../walk/index.html'),'utf8');
    assert.ok(html.indexOf('src="progress.js')>0&&html.indexOf('src="progress.js')<html.indexOf('src="account.js'));
    assert.match(fs.readFileSync(path.join(__dirname,'../walk/earth.js'),'utf8'),/if\(globalThis\.Progress\?\.lostTab\(\)\)return false;\s*globalThis\.location\?\.reload\(\)/);
});
test('Гость создал аккаунт: участок с его домом закрепляется за аккаунтом, занятый другим — нет',async()=>{
    const vm=require('node:vm'),{load}=require('../tools/harness'),{ctx}=load();
    const run=async taken=>{
        const store=device({'riverside.walk.homeplot.v1':JSON.stringify({mine:['home-1-2','home-1-1'],home:'home-1-1'})}),rows=new Map(taken);
        const rpc=async(name,a)=>{
            if(name==='home_plot_list')return {data:[...rows].map(([plot,owner])=>({plot,owner,nick:owner}))};
            if(rows.has(a.p_plot))return {data:rows.get(a.p_plot)==='me'};
            rows.set(a.p_plot,'me');return {data:true};
        };
        Object.assign(ctx,{Account:{client:{rpc},signedIn:true,id:'me'},localStorage:store,setInterval(){},document:{hidden:false},location:{search:''},URLSearchParams,setTimeout});
        const world=JSON.parse(fs.readFileSync(path.join(__dirname,'../walk/valley.json'),'utf8'));
        const h=vm.runInContext('createHomestead',ctx)({world});let early=null;h.onChange(()=>{if(h.loaded)early??=[...h.mine].length;});
        await h.ready;return {h,rows,store,early};
    };
    const a=await run([]);
    assert.deepEqual([...a.rows.keys()].sort(),['home-1-1','home-1-2']);assert.equal(a.h.loaded,true);
    assert.equal(a.early,2,'игра узнаёт об участках, когда переезд закончен');
    assert.deepEqual(JSON.parse(a.store.getItem('riverside.walk.homeplot.v1')),{mine:[],home:'home-1-1'});
    const b=await run([['home-1-1','other'],['home-1-2','other']]);
    assert.equal(b.h.mine.size,0);assert.equal(b.h.loaded,true);
});
