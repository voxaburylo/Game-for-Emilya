'use strict';
// 21.12 (проверка T1/T8): вход, друзья, звонки и блокировка.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {THREE,noop}=require('../tools/actor-harness');
const ROOT=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');

function uk(){
    const ctx=vm.createContext({console,Number,Date,String,Map,Set,WeakMap,Object,RegExp});
    for(const f of ['ui/uk-dict.js','ui/uk.js'])vm.runInContext(read(f),ctx,{filename:f});
    return ctx;
}

test('Ник игрока не переводится на украинский: «Лиса» остаётся «Лиса», и в фразе тоже',()=>{
    const ctx=uk();
    // Причина ошибки: в словаре есть обычное слово «Лиса».
    assert.equal(ctx.ukTr('Лиса'),'Лисиця');
    ctx.ukKeep('Лиса');ctx.ukKeep('Волк');
    assert.equal(ctx.ukTr('Лиса'),'Лиса');
    assert.equal(ctx.ukTr('Волк хочет дружить'),'Волк хоче дружити');
    assert.equal(ctx.ukTr('👋 Лиса хочет дружить'),'👋 Лиса хоче дружити');
    // Часть другого слова не прячется.
    assert.equal(ctx.ukTr('Лисами'),ctx.ukTr('Лисами'));
    // Ники ставят в список те, кто их показывает.
    for(const f of ['walk/net.js','walk/friends.js','walk/account.js'])assert.match(read(f),/ukKeep\?\.\(/,f);
    // Текст под [translate="no"] uk.js не трогает.
    assert.match(read('ui/uk.js'),/closest\?\.\('\[translate="no"\]'\)/);
});

test('Сообщение «ник занят» с сервера переведено',()=>{
    const tr=uk().ukTr;
    const src=read('../supabase/functions/signup/index.ts');
    for(const m of src.matchAll(/error: "([^"]*[А-Яа-яЁё][^"]*)"/g)){
        assert.doesNotMatch(tr(m[1]),/[ыэёъ]|Такой|Только|Пустой/,m[1]);
    }
});

test('Задание «Позвони другу» считает кнопку по метке, а не по переводимой надписи',()=>{
    const q=read('walk/quests.js'),f=read('walk/friends.js');
    assert.doesNotMatch(q,/getAttribute\('aria-label'\)==='Позвонить'/);
    assert.match(q,/dataset\.act==='call'/);
    assert.match(f,/callBtn\.dataset\.act='call'/);
});

test('Полоска звонка не прячется за меню ☰: её нет в #top-chips, она «поверх всего»',()=>{
    const chips=read('ui/kid-icons.js').match(/const CHIPS=\[([^\]]*)\]/)[1];
    assert.doesNotMatch(chips,/voice-bar/);
    const f=read('walk/friends.js');
    assert.match(f,/bar\.popover='manual'/);
    assert.match(f,/showPopover\(\)/);
    // Звонят из меню — меню закрывается, чтобы был виден разговор.
    assert.match(f,/getElementById\('life-menu'\)\?\.removeAttribute\('open'\)/);
});

test('Заявка в друзья показана один раз: прислал заявку — нет его в «Сейчас в игре»',()=>{
    assert.match(read('walk/friends.js'),/asked\.has\(p\.uid\)\|\|requests\.has\(p\.uid\)/);
});

test('Гость не видит окно входа при каждом запуске',()=>{
    const a=read('walk/account.js');
    assert.match(a,/if\(guestBefore\(\)\)return false;\s*return dialog\(\);/);
    assert.match(a,/localStorage\.setItem\(GUEST,'1'\)/);
    // «Войти» у гостя возвращает окно.
    assert.match(a,/localStorage\.removeItem\(GUEST\)/);
});

// net.js целиком, канал в памяти: заблокированный игрок исчезает из мира.
function room({blocked=null}={}){
    const events={},sent=[],scene=new THREE.Scene();
    let clock=1e6;
    const player={x:0,y:0,z:0,yaw:0,anim:'idle',rate:24,model:'mark'};
    const channel={track:noop,subscribe:cb=>cb('SUBSCRIBED'),on:(kind,{event},cb)=>{events[event]=cb;},send:m=>sent.push(m)};
    const client={channel:()=>channel,from:()=>({select:()=>({eq:()=>({maybeSingle:()=>new Promise(()=>{})})})})};
    const pen={measureText:()=>({width:80}),beginPath:noop,roundRect:noop,fill:noop,fillText:noop,stroke:noop};
    const body=new THREE.Group();
    const ctx=vm.createContext({URLSearchParams,location:{search:''},performance:{now:()=>clock},Date,
        document:{createElement:()=>({getContext:()=>pen}),head:{append:noop},body:{append:noop}},
        window:{},setInterval:noop,addEventListener:noop,Account:{client,id:'me-uid'},supabase:{},console,
        createFriends:()=>({isBlocked:uid=>uid===blocked,isFriend:()=>false,friendIds:new Set()})});
    for(const f of ['walk/net-crowd.js','walk/net.js'])vm.runInContext(read(f),ctx);
    const net=ctx.createNet(THREE,scene,{earth:{},furniture:{},floor:()=>0,self:()=>player,names:{mark:'Марк'},
        loadResident:async()=>({body,play:noop,height:1.7})});
    return {net,events,sent,body,scene,step(dt=.13){clock+=dt*1000;net.update(dt);}};
}
const BAD='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const pos=(r,uid,id='other')=>r.events.pos({payload:{x:1,y:0,z:1,yaw:0,anim:'idle',model:'mark',name:'Роса',uid,id}});

test('Заблокированный 🚫 игрок не виден в мире, не подходит и не в списке «Сейчас в игре»',async()=>{
    const r=room({blocked:BAD});
    pos(r,BAD);await new Promise(res=>setTimeout(res,5));r.step();pos(r,BAD);r.step();
    assert.ok(!r.body.parent||!r.body.visible,'обидчик виден');
    assert.equal(r.net.people.length,0,'обидчик в списке');
    assert.equal(r.net.socialTargets().length,0,'обидчик может подойти');
    // Ему уходит «не показывай меня», чтобы и он меня не видел.
    for(let i=0;i<20;i++)r.step(.13);
    assert.ok(r.sent.some(m=>m.event==='shun'&&m.payload.to==='other'),'нет сообщения shun');
});

test('Тот, кого заблокировали, тоже больше не видит заблокировавшего',async()=>{
    const r=room();
    pos(r,'cccccccc-cccc-cccc-cccc-cccccccccccc');await new Promise(res=>setTimeout(res,5));r.step();
    assert.equal(r.net.people.length,1);
    r.events.shun({payload:{to:r.sent.find(m=>m.event==='pos')?.payload.id,from:'other'}});
    pos(r,'cccccccc-cccc-cccc-cccc-cccccccccccc');r.step();
    assert.equal(r.net.people.length,0);
    assert.ok(!r.body.parent||!r.body.visible);
});

test('Без связи окно друзей не висит на «Загружаем…»: есть значок и кнопка «ещё раз»',()=>{
    const f=read('walk/friends.js');
    assert.match(f,/failed=true/);
    assert.match(f,/failed&&!loaded\?\[offline\]/);
});

test('У «Горожан» и «Друзей» разные картинки',()=>{
    const html=read('walk/index.html');
    assert.match(html,/id="town-open" data-art="kid-town"/);
    const css=read('ui/kid-icons.css');
    const sheet=art=>css.match(new RegExp('\\[data-art="'+art+'"\\]\\{--sheet:url\\(([^)]*)\\)'))[1];
    assert.notEqual(sheet('kid-town'),sheet('kid-friends'));
    assert.ok(fs.existsSync(path.join(ROOT,'ui',sheet('kid-town'))));
});
