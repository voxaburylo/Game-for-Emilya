'use strict';
// Мелкие ошибки из проверки игры 21.12 (bug-hunt T2, T5, T6, T7, T9, T10).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ROOT=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');

test('Приключения узнают район и по-украински: «Сосновий бір», «Грибна гора», «Центр»',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(read('ui/uk-dict.js'),ctx);
    vm.runInContext(read('walk/quests.js'),ctx);
    ctx.ukTr=s=>ctx.UK_DICT[s]??s;
    const is=(shown,ru)=>vm.runInContext('questDistrictIs('+JSON.stringify(shown)+','+JSON.stringify(ru)+')',ctx);
    assert.equal(is('Сосновий бір','Сосновый бор'),true);
    assert.equal(is('Грибна гора','Грибная гора'),true);
    assert.equal(is('Сосновый бор','Сосновый бор'),true,'без перевода тоже');
    assert.equal(is('Центр','Центр'),true);
    assert.equal(is('Грибна гора','Сосновый бор'),false);
    assert.equal(is('','Центр'),false);
    // Сами шаги цепочек спрашивают район через это сравнение, а не через русскую строку.
    const src=read('walk/quests.js');
    assert.ok(!/district===['"](Сосновый бор|Грибная гора|Центр)['"]/.test(src));
});

test('Монеты, пришедшие с сервера при входе, не считаются заработком (медаль «Богач»)',async()=>{
    const {createWallet}=require('../walk/wallet.js');
    globalThis.walletServerShift=0;
    const rpc=async name=>name==='wallet_open'?{data:{coins:5300,created:false}}:{data:{coins:5300,cut:0}};
    const values=new Map(),store={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v))};
    const earth={family:{coins:300},touch(){}};
    await createWallet({rpc,store,timers:{setTimeout:f=>f(),setInterval:()=>1,clearInterval(){}}}).attach(earth,'A');
    assert.equal(earth.family.coins,5300);
    assert.equal(globalThis.walletServerShift,5000);
    // quests.js вычитает этот сдвиг из монет в своём снимке.
    assert.match(read('walk/quests.js'),/coins:family\.coins-\(globalThis\.walletServerShift\|\|0\)/);
    delete globalThis.walletServerShift;
});

test('Скрытая кнопка «🛠 Строить город» не показывается в «Налаштування»',()=>{
    const css=read('ui/play.css');
    const rule=css.split('\n').find(l=>l.includes('#life-menu>.kid-grid>:is(button,a)[data-art]')&&l.trim().endsWith(','));
    assert.ok(rule,'правило плиток меню на месте');
    assert.ok(rule.includes(':not([hidden])'),'display:flex!important не перебивает [hidden]');
});

test('На ПК с мышью первая подсказка про джойстик убирается сразу при загрузке',()=>{
    const hint={hidden:false,textContent:'Джойстик зліва рухає героя. Проведи пальцем праворуч, щоб роззирнутися.'};
    const classes=new Set();
    const body={classList:{contains:c=>classes.has(c),toggle:(c,on)=>{on?classes.add(c):classes.delete(c);}}};
    const ctx={
        document:{body,getElementById:id=>id==='hint'?hint:null,querySelector:()=>null},
        MutationObserver:class{observe(){}},
        matchMedia:q=>({matches:!q.includes('coarse'),addEventListener(){}}),
        navigator:{maxTouchPoints:0},addEventListener(){},requestAnimationFrame(){},performance:{now:()=>0},
        getComputedStyle:()=>({visibility:'visible'})
    };
    vm.runInNewContext(read('ui/calm-hud.js'),ctx);
    assert.equal(classes.has('calm-mouse'),true);
    assert.equal(hint.hidden,true);
    // На телефоне подсказка остаётся.
    const phone={...hint,hidden:false};
    vm.runInNewContext(read('ui/calm-hud.js'),{...ctx,
        document:{...ctx.document,getElementById:id=>id==='hint'?phone:null},
        matchMedia:q=>({matches:q.includes('coarse'),addEventListener(){}}),navigator:{maxTouchPoints:5}});
    assert.equal(phone.hidden,false);
});

test('«Додому» в меню ☰ закрывает меню',()=>{
    const src=read('walk/walk.js');
    const lines=src.split('\n').filter(l=>l.includes("querySelector('#center').onclick="));
    assert.equal(lines.length,2);
    for(const line of lines)assert.ok(/getElementById\('life-menu'\)/.test(line)&&/open=false/.test(line),line);
});

test('Подсказка «попереду вода» не получает картинку еды, транспорт — свою картинку',()=>{
    const src=read('ui/kid-hints.js');
    const PICS=vm.runInNewContext(src.slice(src.indexOf('const PICS=[')+'const PICS='.length,src.indexOf('];',src.indexOf('const PICS=['))+1));
    const art=t=>{for(const [re,a] of PICS)if(re.test(t))return a;return '';};
    // fix-transport: у воды — картинка воды, погрузчик — снимок JCB, «зупиніться» — педаль тормоза.
    assert.equal(art('Довелося злізти: попереду вода.'),'kid-water');
    assert.notEqual(art('Вперед вода'),'kitchen-meal');
    assert.equal(art('Поїж: їжа в холодильнику'),'kitchen-meal');
    assert.equal(art('Хочу есть, дай еду'),'kitchen-meal');
    assert.equal(art('Еда готова'),'kitchen-meal');
    assert.equal(art('Навантажувач твій!'),'kid-jcb');
    assert.equal(art('Спочатку зупиніться'),'kid-brake');
    assert.equal(art('Самокат твій!'),'kid-scooter');
    assert.equal(art('Трактор твій!'),'kid-tractor');
    const css=read('ui/kid-icons.css');
    for(const a of ['kid-loader','kid-car','kid-bike','kid-scooter']){
        const m=css.match(new RegExp('\\[data-art="'+a+'"\\]\\{--sheet:url\\(([^)]+)\\)'));
        assert.ok(m,a);
        assert.ok(fs.existsSync(path.join(ROOT,'ui',m[1])),a+' '+m[1]);
    }
});

test('Гудок фермера идёт через общий звук и молчит, когда «Звук» выключен',()=>{
    const src=read('walk/country-life.js');
    assert.ok(!/new \(globalThis\.AudioContext/.test(src),'свой AudioContext убран');
    assert.match(src,/GameAudio[\s\S]{0,80}enabled\(\)/);
});

test('Чёрный ящик: «задел куст» не больше 20 раз в куске, ошибки всегда помещаются',()=>{
    let now=0;
    const ctx={console,Math,JSON,Number,Array,Map,String,Object,Error,Uint8Array,Uint32Array,Float64Array,
        performance:{now:()=>now},navigator:{maxTouchPoints:5,hardwareConcurrency:8,userAgent:'x'},
        screen:{width:1,height:1},innerWidth:1,innerHeight:1,devicePixelRatio:1,
        crypto:{getRandomValues:a=>a.fill(7)},URLSearchParams,setInterval:()=>0,setTimeout:()=>0,
        location:{protocol:'https:',search:''},addEventListener(){},PerformanceObserver:class{observe(){}},
        document:{hidden:false,getElementById:()=>({replaceChildren(){},append(){},addEventListener(){}}),createElement:()=>({}),addEventListener(){}},
        localStorage:{getItem:()=>null,setItem(){}}};
    ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
    vm.runInContext(read('walk/diagnostics.js'),ctx);
    vm.runInContext(read('walk/blackbox.js'),ctx);
    const bb=ctx.walkBlackbox;bb._chunk();
    for(let i=0;i<500;i++){now+=2100;bb.event('tree-walk',1);}
    bb.event('error',1,0,'boom');
    const d=bb._chunk();
    assert.equal(d.events.filter(e=>e[1]==='tree-walk').length,20);
    assert.ok(d.events.some(e=>e[1]==='error'));
    now+=2100;bb.event('tree-walk',1);
    assert.equal(bb._chunk().events.filter(e=>e[1]==='tree-walk').length,1,'новый кусок — новый счёт');
});

test('Перевод в копилку через сервер не считается ни заработком, ни сдвигом монет',async()=>{
    const {createWallet}=require('../walk/wallet.js');
    globalThis.walletServerShift=0;
    let coins=500,pig=0;
    const rpc=async(name,a)=>{
        if(name==='wallet_open')return {data:{coins,created:false}};
        if(name==='wallet_sync')return {data:{coins,cut:0}};
        if(name==='wallet_piggy'){coins-=a.p_move;pig+=a.p_move;return {data:{coins,piggy:pig,grew:0}};}
    };
    const values=new Map(),store={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v))};
    const earth={family:{coins:500},touch(){}};
    const w=createWallet({rpc,store,timers:{setTimeout:f=>f(),setInterval:()=>1,clearInterval(){}},piggy:{local:()=>0,set(){}}});
    await w.attach(earth,'A');
    globalThis.walletServerShift=0;
    await w.movePiggy(200);
    assert.equal(earth.family.coins,300);
    assert.equal(globalThis.walletServerShift,0,'монеты+копилка не изменились — нет ложного заработка');
    delete globalThis.walletServerShift;
});
