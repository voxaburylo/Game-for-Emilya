'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const run=(ctx,name)=>vm.runInContext(fs.readFileSync(path.join(WALK,name),'utf8'),ctx,{filename:name});

function storage(data={}){
    const map=new Map(Object.entries(data));
    return {getItem:key=>map.get(key)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};
}
function element(tag){
    return {tag,children:[],classList:{add(){}},append(...items){this.children.push(...items);},
        replaceChildren(...items){this.children=items;},setAttribute(){},addEventListener(){},showModal(){},close(){},remove(){}};
}
// No browser session or live services. Keep the storage object between simulated reloads.
function page(localStorage,meta,sessionStorage=storage()){
    const menu=element('div'),updates=[];
    const document={currentScript:{src:'https://game.invalid/walk/residents.js'},createElement:element,
        head:element('head'),body:element('body'),getElementById:()=>null,querySelector:s=>s==='#life-menu .life-card'?menu:null};
    const ctx=vm.createContext({document,URL,URLSearchParams,localStorage,sessionStorage,location:{search:'',reload(){}},navigator:{},setTimeout:(fn,ms)=>{if(!(ms>=800))fn();}});
    run(ctx,'person-look.js');
    run(ctx,'residents.js');
    if(meta){
        const user={id:'local',user_metadata:meta};
        ctx.supabase={createClient:()=>({
            auth:{getSession:async()=>({data:{session:{user}}}),updateUser:async({data})=>updates.push(data)},
            from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{nick:'Тест'}})})})})
        })};
        run(ctx,'account.js');
    }
    const choice=vm.runInContext('ResidentChoice',ctx);
    function submit(id){
        const form=document.body.children.find(c=>c.tag==='dialog')?.children[0];
        assert.ok(form,'Появился выбор жителя');
        const cards=form.children.find(c=>c.tag==='fieldset').children;
        const chosen=cards.find(c=>c.children[0].value===id);
        assert.ok(chosen,'Есть карточка '+id);
        form.children.find(c=>c.className==='nick-field').children[0].value='Тест';
        form.elements={resident:{value:chosen.children[0].value}};
        form.onsubmit({preventDefault(){}});
    }
    return {choice,submit,menu,updates,ctx,document};
}

test('Эмилия доступна в выборе и при повторном входе, у прежней карточки сохраняется внешность',async()=>{
    const look={base:'lina',height:1.67};
    const data=storage({'riverside.resident':'lina','riverside.look':JSON.stringify(look),'riverside.look.portrait':'old-photo'});
    const first=page(data),playing=first.choice.choose();
    first.submit('elina');
    assert.equal(await playing,'elina');
    assert.equal(data.getItem('riverside.look'),null);
    const next=page(data);
    assert.ok(next.choice.remembered());
    assert.equal(await next.choice.choose(),'elina');
    assert.equal(next.choice.card.name,'Эмилия');
    assert.match(next.choice.card.portrait,/models\/elina-portrait\.jpg\?v=people6$/);
    next.menu.children.find(c=>c.id==='change-hero').onclick();
    const last=page(data),again=last.choice.choose();
    last.submit('lina');
    assert.equal(await again,'lina');
    assert.deepEqual(JSON.parse(data.getItem('riverside.look')),look);
    assert.equal(last.choice.card.portrait,'old-photo');
});

test('Прежнее имя Элины обновляется у той же карточки без потери внешности и прогресса',async()=>{
    const legacy={base:'elina',name:'Элина',height:1.17,shape:{smile:.38},costume:'rumi',cloth:'#96528e',veil:false};
    const data=storage({'riverside.resident':'elina','riverside.hero.card':'elina','riverside.hero.chosen':'1',
        'riverside.nick':'Элина','riverside.look':JSON.stringify(legacy),'riverside.look.portrait':'custom-photo'});
    for(let i=0;i<2;i++){
        const {choice,ctx}=page(data);
        assert.equal(await choice.choose(),'elina');
        assert.equal(choice.index,4);
        assert.equal(choice.card.name,'Эмилия');
        assert.equal(choice.card.portrait,'custom-photo');
        assert.equal(choice.nick,'Эмилия');
        const look=vm.runInContext('PersonLook',ctx),current=look.mine();
        assert.equal(current.name,'Эмилия');
        assert.equal(choice.names.elina,look.emiliaName);
        assert.equal(look.clean({...legacy,name:' Элина '}).name,'Эмилия');
        assert.equal(current.costume,'rumi');
        assert.equal(current.height,1.17);
        assert.equal(current.shape.smile,.38);
        assert.equal(current.cloth,'#96528e');
        assert.equal(current.veil,false);
        assert.deepEqual(look.clean(current),current);
    }
    assert.equal(data.getItem('riverside.nick'),'Элина','Имя входа в аккаунт остаётся без изменений');
    const online=page(data,{hero:'elina',look:legacy});
    assert.equal(await online.choice.choose(),'elina');
    assert.equal(online.choice.nick,'Тест','Авторизованный игрок сохраняет ник аккаунта');
    assert.equal(online.updates[0].hero,'elina');
    assert.equal(online.updates[0].look.name,'Эмилия');
    assert.equal(online.updates[0].look.costume,'rumi');
});

test('Новое имя модели не заменяет личные имена и ники',()=>{
    const legacy={base:'elina',name:'Элина'};
    const data=storage({'riverside.resident':'elina','riverside.nick':'Ромашка','riverside.look':JSON.stringify(legacy)});
    const {choice,ctx}=page(data),look=vm.runInContext('PersonLook',ctx);
    assert.equal(choice.nick,'Ромашка');
    data.setItem('riverside.nick','Элина');
    data.setItem('riverside.account','signed-in');
    assert.equal(page(data).choice.nick,'Элина','Ник аккаунта сохраняется, даже если совпадал с именем шаблона');
    data.removeItem('riverside.account');
    assert.equal(look.clean({...legacy,base:'lina'}).name,'Элина');
    assert.equal(look.clean({...legacy,name:'Лея'}).name,'Лея');
    look.save({...legacy,customName:true});
    assert.equal(look.mine().name,'Элина');
    assert.equal(look.clean({...look.mine(),costume:'rumi'}).name,'Элина');
    assert.equal(page(data).choice.nick,'Элина');
});

test('Карточки готовых жителей открывают те же портреты и сохраняют личную фотографию',async()=>{
    const data=storage({});
    const {choice,ctx,document,submit}=page(data),playing=choice.choose();
    const presets=vm.runInContext('PersonLook.presets',ctx);
    const form=document.body.children.find(c=>c.tag==='dialog').children[0];
    const cards=form.children.find(c=>c.tag==='fieldset').children;
    for(const [i,preset] of presets.entries()){
        const [radio,image,label]=cards.find(c=>c.children[0].value==='look-'+i).children;
        assert.equal(label.textContent,preset.name);
        const url=new URL(image.src);
        assert.equal(url.pathname,'/walk/models/'+radio.value+'.jpg');
        assert.ok(fs.existsSync(path.join(WALK,'models',radio.value+'.jpg')));
    }
    submit('look-0');
    assert.equal(await playing,'resident');
    assert.equal(choice.card.name,'Катя');
    data.setItem('riverside.look.portrait','data:image/jpeg,personal');
    assert.equal(page(data).choice.card.portrait,'data:image/jpeg,personal');
});

test('Аккаунт восстанавливает карточку Эмилии и позволяет сменить жителя после перезагрузки',async()=>{
    const data=storage({'riverside.hero.card':'look-0','riverside.resident':'resident'});
    const profile={hero:'elina',look:{base:'elina',height:1.2,trim:'#ecb1bd',veil:false}};
    const first=page(data,profile),playing=first.choice.choose();
    await new Promise(setImmediate);
    assert.equal(first.document.body.children.length,0,'Повторный выбор не нужен');
    assert.equal(await playing,'elina');
    assert.equal(first.choice.card.name,'Эмилия');
    const restored=JSON.parse(data.getItem('riverside.look'));
    assert.equal(restored.trim,profile.look.trim);
    assert.equal(restored.veil,false);
    assert.equal(data.getItem('riverside.hero.card'),'elina');
    first.menu.children.find(c=>c.id==='change-hero').onclick();
    const next=page(data,profile),again=next.choice.choose();
    await new Promise(setImmediate);
    next.submit('mark');
    assert.equal(await again,'mark');
    assert.equal(next.updates[0].hero,'mark');
    assert.equal(next.updates[0].look,null);
});

test('Свежая правка в редакторе не откатывается на старый облик из профиля',async()=>{
    const session=storage({'riverside.hero.edited':'elina'});
    const data=storage({'riverside.resident':'elina','riverside.hero.chosen':'1','riverside.hero.card':'elina',
        'riverside.look':JSON.stringify({base:'elina',hairColor:'#ab7634'})});
    const {choice,updates}=page(data,{hero:'lina'},session);
    assert.equal(await choice.choose(),'elina');
    assert.equal(updates[0].hero,'elina');
    assert.equal(updates[0].look.hairColor,'#ab7634');
    assert.equal(session.getItem('riverside.hero.edited'),null);
});

test('В старом сохранении сытость Эмилии отдельная, еда и повторная загрузка работают',()=>{
    const {ctx,world}=load();
    ctx.localStorage=storage({'riverside.walk.earth.v1':JSON.stringify({family:{satiety:{lina:78},harvest:{apple:1}}})});
    run(ctx,'turned-soil.js');run(ctx,'earth.js');
    const earth=ctx.forestEarth(world);
    assert.equal(earth.satiety('elina'),45);
    assert.equal(earth.useFood('apple','eat','elina'),true);
    const restored=ctx.forestEarth(world);
    assert.equal(restored.satiety('elina'),53);
    assert.equal(restored.satiety('lina'),78);
    assert.equal(restored.quantity('apple'),0);
});

test('У Эмилии реплики в женском роде',()=>{
    const {ctx}=page(storage());
    Object.assign(ctx,{MutationObserver:class{observe(){}},addEventListener(){},setInterval(){},fishStock:{}});
    run(ctx,'mood.js');
    const earth={family:{harvest:{},mealTime:{},cooked:{},fishUsed:{},tools:{}},satiety:()=>10};
    ctx.Mood.start(earth,{hero:'elina'});
    assert.equal(ctx.Mood.mood.label,'Проголодалась');
    ctx.Mood.start(earth,{hero:'mark'});
    assert.equal(ctx.Mood.mood.label,'Проголодался');
});

test('Эмилия не получает роль родителя и не открывает семейную сессию',()=>{
    const ctx=vm.createContext({window:{},setInterval(){},URLSearchParams,location:{search:''},addEventListener(){},
        document:{createElement:element,head:element('head'),body:element('body')},ResidentChoice:{selected:'elina'}});
    run(ctx,'family.js');
    assert.equal(ctx.createFamily(require('../walk/three.min.js'),null,{}),null);
    assert.equal(ctx.window.Family,undefined);
    ctx.ResidentChoice.selected='mark';
    assert.ok(ctx.createFamily(require('../walk/three.min.js'),null,{}));
});
