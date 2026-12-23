'use strict';
// Зачем возвращаться в игру (22.12.2026): сундук без наказания за пропуск, подарки, зимний праздник, альбом.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const {createGifts,chestGifts}=require('../walk/gifts.js');
const {createAlbum,albumPages}=require('../walk/album.js');
const {WinterFest}=require('../walk/winter-fest.js');
const plain=v=>JSON.parse(JSON.stringify(v));
function quests(winter=false){
    const ctx=vm.createContext({WorldWeather:{winter}});
    vm.runInContext(fs.readFileSync(path.join(WALK,'quests.js'),'utf8')+
        ';Object.assign(globalThis,{questPath,pickDailies,availableDailies,questRandom,questRewards,dailyPool});',ctx);
    return ctx;
}
const memory=(start=null)=>{let v=start;return {load:()=>v&&plain(v),save:s=>{v=plain(s);},get value(){return v;}};};

test('Пропущенные дни не отнимают шаг сундука, старая серия переходит в дорожку',()=>{
    const q=quests();
    assert.deepEqual(plain(q.questPath({path:{step:4,laps:1},streak:{day:'2026-01-01',days:1}})),{step:4,laps:1});
    // Серия 5 дней, сегодняшний сундук ещё закрыт: это пятый шаг дорожки.
    assert.deepEqual(plain(q.questPath({streak:{days:5},daily:{opened:false}})),{step:4,laps:0});
    assert.deepEqual(plain(q.questPath({streak:{days:5},daily:{opened:true}})),{step:5,laps:0});
    assert.equal(q.questPath({streak:{days:40},daily:{opened:false}}).step,6);
    assert.equal(q.questPath({}).step,0);
    assert.equal(q.questPath({path:{step:99}}).step,0);
    const src=fs.readFileSync(path.join(WALK,'quests.js'),'utf8');
    assert.ok(!/streak\.days=/.test(src),'серия дней больше не считается');
    assert.ok(!/Заходи каждый день/.test(src));
});

test('Вчерашние задания не повторяются, пока хватает других',()=>{
    const q=quests(),pool=()=>q.availableDailies({rod:true,axe:true,coop:true});
    let yesterday=[];
    for(let d=0;d<60;d++){
        const tasks=plain(q.pickDailies(pool(),yesterday,q.questRandom('day'+d)));
        assert.equal(tasks.length,3);assert.equal(new Set(tasks.map(t=>t.count)).size,3);
        assert.ok(tasks.every(t=>!yesterday.includes(t.id)),'день '+d);
        yesterday=tasks.map(t=>t.id);
    }
    // Мало заданий — сундук всё равно можно открыть: добираем из вчерашних.
    const few=q.availableDailies({}).slice(0,3),ids=plain(few.map(t=>t.id));
    assert.equal(q.pickDailies(few,ids,()=>0).length,3);
});

test('Зимой есть свои задания, летом их нет; у каждого задания есть картинка',()=>{
    const winter=quests(true),ids=plain(winter.availableDailies({fest:true}).map(t=>t.id));
    for(const id of ['snowman','firTree','iceFish'])assert.ok(ids.includes(id),id);
    assert.ok(!winter.availableDailies({}).some(t=>t.id==='snowman'),'на простой карте праздника нет');
    assert.ok(!quests().availableDailies({rod:true}).some(t=>t.id==='snowman'));
    for(const t of winter.dailyPool){assert.ok(fs.existsSync(path.join(WALK,t.pic)),t.id+' '+t.pic);assert.ok(t.open,t.id);}
});

test('Подарок ставится один раз, а убранный возвращается',()=>{
    const store=memory(),g=createGifts(store);
    assert.equal(g.take('toy_box'),false);
    g.add('toy_box');g.add('toy_box');
    assert.equal(createGifts(store).count('toy_box'),2,'сохранилось');
    assert.equal(g.take('toy_box'),true);assert.equal(g.take('toy_box'),true);assert.equal(g.take('toy_box'),false);
    assert.deepEqual(g.list(),[]);
    const catalog=JSON.parse(fs.readFileSync(path.join(WALK,'furniture/catalog.json'),'utf8')).map(i=>i.id);
    for(const id of [...chestGifts,...albumPages.map(p=>p.gift)]){
        assert.ok(catalog.includes(id),id);assert.ok(fs.existsSync(path.join(WALK,'icons/furniture',id+'.webp')),id);
    }
    // Подарок не покупается и не продаётся за монеты.
    const src=fs.readFileSync(path.join(WALK,'furniture.js'),'utf8');
    assert.match(src,/const price=ghost\.from\|\|ghost\.gift\?0:priceOf\(ghost\.id\);/);
    assert.match(src,/if\(!ghost\.from&&ghost\.gift\)\{\s*if\(!globalThis\.WalkGifts\?\.take\(ghost\.id\)\)/);
});

test('Зимний праздник: снеговик за четыре касания, ёлка за пять, десять рыб в день',()=>{
    const store=memory(),open=(winter=1,day='a')=>WinterFest.state({store,winter,day});
    let f=open();
    assert.deepEqual([1,2,3,4].map(()=>f.roll()),['part','part','part','done']);
    for(let i=0;i<8;i++)f.roll();
    assert.equal(f.snowDone,true);assert.equal(f.roll(),null);
    assert.deepEqual([1,2,3,4,5,6].map(()=>f.dress()),['part','part','part','part','done',null]);
    for(let i=0;i<10;i++)assert.equal(f.fishOut(),true);
    assert.equal(f.fishOut(),false);
    f=open();assert.equal(f.snow,12);assert.equal(f.tree,5);assert.equal(f.fish,10);
    assert.equal(open(1,'b').fish,0,'на другой день рыба снова клюёт');
    assert.equal(open(1,'b').snow,12);
    const next=open(2,'c');assert.equal(next.snow+next.tree+next.fish,0,'новая зима — всё заново');
    assert.equal(WinterFest.winterId(Date.parse('2026-12-20T00:00Z')),WinterFest.winterId(Date.parse('2026-12-20T21:59Z')));
    assert.notEqual(WinterFest.winterId(Date.parse('2026-12-20T12:00Z')),WinterFest.winterId(Date.parse('2026-12-27T12:00Z')));
    for(let i=0;i<=20;i++)assert.ok(fs.existsSync(path.join(WALK,'models/catch-'+WinterFest.pickFish(i/20)+'.webp')));
});

test('Альбом: старые находки молча, новые с картинкой, за страницу один подарок',()=>{
    const have=new Set(['roach','carrot']),store=memory(),news=[],full=[];
    const make=()=>createAlbum({store,known:(p,id)=>have.has(id),onFind:(p,id)=>news.push(id),onPage:p=>full.push(p.id)});
    let a=make();a.check();
    assert.equal(a.total,2);assert.deepEqual(news,[]);
    have.add('perch');a.check();a.check();assert.deepEqual(news,['perch']);
    // Рыбу продали — картинка остаётся.
    have.delete('roach');a=make();a.check();assert.ok(a.has('fish','roach'));
    for(const id of albumPages[0].items)have.add(id);
    a.check();a.check();make().check();
    assert.deepEqual(full,['fish']);
    assert.equal(a.collect('forest','amanita'),true);assert.equal(a.collect('forest','amanita'),false);assert.equal(a.collect('нет','x'),false);
    assert.ok(a.has('forest','amanita'));
    for(const p of albumPages)for(const id of p.items)assert.ok(fs.existsSync(path.join(WALK,p.art(id))),p.art(id));
});

test('Без лунки или места для ёлки у участка таких заданий нет',()=>{
    const winter=quests(true);
    const ids=plain(winter.availableDailies({fest:true,spots:{snowman:{x:0,z:0},firTree:{x:1,z:1},iceFish:null}}).map(t=>t.id));
    assert.ok(ids.includes('snowman')&&ids.includes('firTree'));
    assert.ok(!ids.includes('iceFish'),'лунки нет — рыбалки в лунке нет');
});
