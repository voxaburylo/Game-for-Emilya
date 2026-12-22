'use strict';
// Подготовка к магазину приложений (22.12.2026):
//  1) модели с лицензией «только некоммерческое использование» убраны — два пикапа и пёстрая курица.
//     Старые сохранения с ними открываются: вместо убранной модели ставится оставшаяся;
//  2) названия настоящих компаний и марок в надписях игры заменены выдуманными.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.join(__dirname,'..'),WALK=path.join(ROOT,'walk');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
const exists=f=>fs.existsSync(path.join(WALK,f));
function context(...files){
    const ctx=vm.createContext({console,Math,JSON});
    for(const f of files)vm.runInContext(read('walk/'+f),ctx,{filename:f});
    return ctx;
}
// Все файлы игры с кодом и разметкой (без тестов, инструментов и чужих библиотек).
function sources(dir=ROOT,acc=[]){
    for(const e of fs.readdirSync(dir,{withFileTypes:true})){
        const p=path.join(dir,e.name);
        if(e.isDirectory()){if(!['tests','tools','node_modules','vendor','api','.well-known'].includes(e.name))sources(p,acc);}
        else if(/\.(js|html|css|json|md|txt)$/.test(e.name)&&!/\.min\.js$|^(three|supabase|gltf-loader)/.test(e.name))acc.push(p);
    }
    return acc;
}

test('Убранных моделей нет ни на диске, ни в коде',()=>{
    for(const f of ['city/cars/raptor.glb','city/cars/canyon.glb','models/hens/hen-speckled.glb','icons/cars/raptor.webp','icons/cars/canyon.webp',
        'garage-thumbs/raptor','garage-thumbs/canyon'])assert.ok(!exists(f),f+' должен быть удалён');
    const left=[];
    for(const f of sources()){
        const hit=/raptor|canyon|hen-speckled/i.exec(fs.readFileSync(f,'utf8'));
        if(hit)left.push(path.relative(ROOT,f)+': '+hit[0]);
    }
    assert.deepEqual(left,[]);
    const thumbs=JSON.parse(read('walk/garage-thumbs/index.json')),icons=JSON.parse(read('walk/icons/index.json'));
    assert.deepEqual(Object.keys(thumbs).sort(),['Hybrid','coupe','farm-jcb','farm-tipper','farm-tractor','hatchback','muscle','niva','supercar','suv','zhiguli']);
    assert.deepEqual(Object.keys(icons.cars).filter(k=>!exists(icons.cars[k].file)),[]);
});

test('Старое сохранение с купленным пикапом: на его месте стоит замена, новые игроки убранных мест не видят',()=>{
    const ctx=context('car-physics.js','street-cars.js','net-cars.js');
    // Четыре легковые CC BY 4.0 (new-cars.test.js) продаются всем и здесь не мешают.
    const lot=cars=>vm.runInContext('(cars=>offroadSpecs().filter(s=>offroadLive(s,cars)&&!/[3-6]$/.test(s.key)).map(s=>s.key+":"+s.model))',ctx)(cars);
    // Новый игрок: убранных мест на площадке нет.
    assert.deepEqual([...lot({})],['offroad-0:niva']);
    assert.deepEqual([...lot(undefined)],['offroad-0:niva']);
    // Старое сохранение: оба пикапа куплены (earth.js хранит только место и тюнинг, без названия модели).
    const saved={'offroad-1':{x:-25,z:-10.5,rot:1.57,paint:0xc0221d,tyre:2},'offroad-2':{x:3,z:4,rot:0}};
    assert.deepEqual([...lot(saved)],['offroad-0:niva','offroad-1:suv','offroad-2:niva']);
    const [specs,names,sizes,physics]=vm.runInContext('[offroadSpecs(),streetSpecs,netCarSize,carSpecs]',ctx);
    const thumbs=JSON.parse(read('walk/garage-thumbs/index.json'));
    for(const s of specs){
        assert.ok(exists('city/cars/'+s.model+'.glb'),'нет модели '+s.model);
        assert.ok(names[s.model]&&physics[s.model]&&thumbs[s.model],'машина '+s.model+' описана не везде');
        assert.deepEqual([s.hw,s.hd],[...sizes[s.model]],'размер кузова '+s.key);
    }
    assert.deepEqual([...specs].filter(s=>!s.retired).map(s=>s.key),['offroad-0','offroad-3','offroad-4','offroad-5','offroad-6']);
    // Сохранение по-прежнему принимает все три места площадки.
    assert.ok(read('walk/earth.js').includes('offroad-[0-6]'));
    // Кнопок покупки убранных мест нет.
    const html=read('walk/index.html');
    assert.ok(html.includes('data-shop="offroad-0"')&&!/data-shop="offroad-[12]"/.test(html));
});

test('Машина друга по сети: старый номер модели пикапа рисуется заменой и не роняет игру',()=>{
    const ctx=context('net-cars.js');
    const [models,sizes]=vm.runInContext('[netCarModels,netCarSize]',ctx);
    // Номер модели в сообщении — место в списке: первые четыре места менять нельзя.
    assert.deepEqual([...models].slice(0,4),['hatchback','Hybrid','suv','niva']);
    assert.deepEqual([...models].slice(6),['zhiguli','muscle','coupe','supercar']);
    const unpack=vm.runInContext('unpackNetCar',ctx),pack=vm.runInContext('packNetCar',ctx);
    for(const [i,want] of [[4,'niva'],[5,'suv']]){
        const car=unpack([i,0,0,0,0,0,0,1000,0,0,0]);
        assert.equal(car.model,want);
        assert.ok(sizes[car.model]&&exists('city/cars/'+car.model+'.glb'));
    }
    // Сами убранные номера больше не отправляем.
    for(const m of new Set(models))assert.ok(pack({model:m,x:0,y:0,z:0})[0]!==4&&pack({model:m,x:0,y:0,z:0})[0]!==5,m);
    assert.equal(pack({model:'raptor',x:0,y:0,z:0}),undefined);
});

test('Старое сохранение с пёстрой курицей: она становится рыжей, остальные породы не меняются',()=>{
    const src=read('walk/farm.js');
    const from=src.indexOf('const henBrown='),to=src.indexOf('const henHeight');
    assert.ok(from>0&&to>from,'список пород в farm.js не найден');
    const breeds=vm.runInNewContext(src.slice(from,to)+';henBreeds',{Math});
    // Порода в сохранении — номер места (tint % 4), поэтому мест по-прежнему четыре.
    assert.equal(breeds.length,4);
    const url=tint=>breeds[tint%breeds.length].url;
    assert.equal(url(0),'models/hens/hen-white.glb');
    assert.equal(url(1),'models/hens/hen-brown.glb');
    assert.equal(url(2),'models/hens/hen-brown.glb');   // было место пёстрой
    assert.equal(url(3),'models/hens/hen-round.glb');
    assert.equal(url(6),url(2));
    for(const b of breeds){assert.ok(exists(b.url),b.url);assert.ok(b.walk);}
    assert.deepEqual(fs.readdirSync(path.join(WALK,'models/hens')).sort(),['hen-brown.glb','hen-round.glb','hen-white.glb']);
});

test('В городе нет вывесок настоящих компаний; город, сохранённый редактором раньше, переименовывается',()=>{
    const {load}=require('../tools/harness');
    const {plan:P}=load();
    const names=P.buildings.map(b=>b.name);
    for(const n of names)assert.ok(!/АТБ|Аврор|Нова пошта/i.test(n),n);
    for(const n of ['Пошта','Маркет «Кошик»','Усе для дому'])assert.ok(names.includes(n),'нет вывески '+n);
    // Ключи зданий прежние: на них держатся интерьеры (city-interiors.js) и сохранённые правки.
    for(const id of ['sin-atb','sin-avr'])assert.ok(P.layout.items.some(o=>o.id===id),id);
    const old=P.sanitize({items:[
        {id:'a',t:'building',s:'post',name:'Нова пошта',x:0,z:0},
        {id:'b',t:'building',s:'shop',name:'АТБ-Маркет',x:20,z:0},
        {id:'c',t:'building',s:'shop',name:'Аврора',x:40,z:0},
        {id:'d',t:'building',s:'cafe',name:'Аврора',x:60,z:0},     // своё кафе игрока не трогаем
        {id:'e',t:'building',s:'shop',name:'Фортуна',x:80,z:0}]});
    assert.deepEqual(Array.from(old.items,o=>o.name),['Пошта','Маркет «Кошик»','Усе для дому','Аврора','Фортуна']);
    assert.equal(P.styles.post.name,'Пошта');
    assert.notEqual(P.styles.post.sign,0xc8202a);   // не красная полоса настоящей компании
});

test('В надписях игры нет названий марок и компаний',()=>{
    // Комментарии не видны игроку. diagnostics.js — служебный экран разработчика.
    const strip=s=>s.replace(/\/\*[\s\S]*?\*\//g,'').replace(/(^|[^:'"`\\])\/\/.*$/gm,'$1');
    const left=[];
    for(const f of sources()){
        const name=path.basename(f);
        if(!/\.(js|html)$/.test(name)||name==='diagnostics.js'||name==='sources.html')continue;
        for(const line of strip(fs.readFileSync(f,'utf8')).split('\n')){
            if(line.includes('const oldNames='))continue;   // таблица замены старых названий (city.js)
            const hit=/JCB|Prius|GMC|Ford\b|Toyota|Lada\b|Нива|Ніва|АТБ|Аврор|Нов[ао][яї]? по[шч]т/.exec(line);
            if(hit)left.push(path.relative(ROOT,f)+': '+hit[0]+' · '+line.trim().slice(0,80));
        }
    }
    assert.deepEqual(left,[]);
    const ctx=vm.createContext({console});
    for(const f of ['ui/uk-dict.js','ui/uk.js'])vm.runInContext(read(f),ctx,{filename:f});
    for(const [ru,uk] of [['Гибрид','Гібрид'],['Вездеход','Всюдихід'],['Внедорожник','Позашляховик'],['Экскаватор','Екскаватор'],
        ['Экскаватор-погрузчик с ковшом','Екскаватор-навантажувач із ковшем'],['Экскаватор · ₵ 650','Екскаватор · ₵ 650'],['В экскаватор','В екскаватор'],
        ['Кузов пуст. Загрузи его ковшом экскаватора.','Кузов порожній. Завантаж його ковшем екскаватора.'],
        ['Останови экскаватор и заверши выгрузку.','Зупини екскаватор і заверши вивантаження.'],['ПОШТОМАТ','ПОШТОМАТ'],['МАРКЕТ «КОШИК»','МАРКЕТ «КОШИК»']])
        assert.equal(ctx.ukTr(ru),uk,ru);
    const names=vm.runInContext('streetSpecs',context('street-cars.js'));
    assert.deepEqual(Object.values(names).map(v=>v[0]),['Хэтчбек','Гибрид','Внедорожник','Вездеход','Семёрка','Маслкар','Спорткупе','Суперкар']);
});
