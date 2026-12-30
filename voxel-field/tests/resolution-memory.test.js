'use strict';
// Каждый шаг авто-резкости пересоздаёт буфер кадра (на iPhone 23.12 после него кадр ждал
// видеокарту 345–588 мс). Резкость, которая продержалась, запоминается, и следующая игра
// начинает с неё, без лесенки шагов в первые секунды (render-quality.js memory).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(WALK,'render-quality.js'),'utf8'),ctx);
const {renderQuality}=ctx;
const capable={maxSide:8192,enhanced:true};
const store=()=>{let v=null,writes=0;return {read:()=>v&&JSON.parse(v),write:x=>{v=JSON.stringify(x);writes++;},get writes(){return writes;},get value(){return v&&JSON.parse(v);}};};
// iPhone 60 Гц: до limit ровно 60 кадров, резче — 30 (vsync).
function play(q,seconds,limit=Infinity){
    let changes=0,last=q.ratio;
    for(let s=0;s<seconds;s++){
        const fps=q.ratio<=limit?60:30;
        for(let i=0;i<fps;i++)q.sample(1/fps);
        if(q.ratio!==last){changes++;last=q.ratio;}
    }
    return changes;
}

test('Вторая игра начинает с запомненной резкости и не меняет буфер в начале',()=>{
    const memory=store();
    const first=renderQuality(3,true,capable,memory);
    first.configure('auto',430,751);
    const start=first.ratio;
    const climb=play(first,60);
    assert.ok(climb>=2,'первая игра взбирается ступеньками: '+climb);
    assert.ok(memory.value&&memory.value.scale===first.ratio,'запомнена продержавшаяся резкость');
    const second=renderQuality(3,true,capable,memory);
    second.configure('auto',430,751);
    assert.equal(second.ratio,first.ratio);
    assert.ok(second.ratio>start);
    assert.equal(play(second,30),0,'ни одного пересоздания буфера в начале второй игры');
});

test('Шаг, после которого кадров вдвое меньше, не запоминается; ниже старта не начинаем',()=>{
    const memory=store();
    const q=renderQuality(3,true,capable,memory);
    q.configure('auto',430,751);
    play(q,120,2.3);
    assert.ok(memory.value.scale<=2.3,'запомнена резкость с 60 кадрами: '+memory.value.scale);
    const next=renderQuality(3,true,capable,memory);next.configure('auto',430,751);
    assert.ok(next.ratio<=2.3);
    assert.ok(play(next,60,2.3)<=2,'почти без проб в следующей игре');
    // Запомнили меньше обычного старта (тяжёлая сцена) — стартуем как обычно.
    const low=store();low.write({scale:1,dpr:3,pixels:430*751,tall:true});
    const fresh=renderQuality(3,true,capable);fresh.configure('auto',430,751);
    const q2=renderQuality(3,true,capable,low);q2.configure('auto',430,751);
    assert.equal(q2.ratio,fresh.ratio);
});

test('Другой экран, плотность, ориентация или режим не берут чужую резкость',()=>{
    const memory=store();memory.write({scale:2.5,dpr:3,pixels:430*751,tall:true});
    const base=(dpr,w,h,mode='auto')=>{const q=renderQuality(dpr,true,capable);q.configure(mode,w,h);return q.ratio;};
    const with_=(dpr,w,h,mode='auto')=>{const q=renderQuality(dpr,true,capable,memory);q.configure(mode,w,h);return q.ratio;};
    assert.equal(with_(2,430,751),base(2,430,751));
    assert.equal(with_(3,751,430),base(3,751,430));
    assert.equal(with_(3,600,1100),base(3,600,1100));
    assert.equal(with_(3,430,751,'high'),base(3,430,751,'high'));
    assert.ok(with_(3,430,740)>base(3,430,740),'панель браузера чуть выше — та же резкость');
    // Испорченная запись не ломает старт.
    const bad=renderQuality(3,true,capable,{read(){throw new Error('x');},write(){throw new Error('x');}});
    bad.configure('auto',430,751);feedSafe(bad);
});
function feedSafe(q){for(let i=0;i<60*20;i++)q.sample(1/60);assert.ok(Number.isFinite(q.ratio));}
