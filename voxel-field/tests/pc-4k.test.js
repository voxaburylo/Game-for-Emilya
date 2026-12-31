'use strict';
// «Ультра» на компьютере (31.12): кадр до 3840×2160 на обычном экране, ступенями и
// только пока видеокарта держит плавность (render-quality.js superSteps/climb).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(WALK,'render-quality.js'),'utf8'),ctx);
const {renderQuality}=ctx;
const capable={maxSide:16384,enhanced:true};
const store=()=>{let v=null;return {read:()=>v&&JSON.parse(v),write:x=>{v=JSON.stringify(x);},get value(){return v&&JSON.parse(v);}};};
// Монитор 60 Гц: до limit ровно 60 кадров, резче — fps.
function play(q,seconds,limit=Infinity,fps=35){
    const seen=[q.ratio];
    for(let s=0;s<seconds;s++){
        const n=q.ratio<=limit?60:fps;
        for(let i=0;i<n;i++)q.sample(1/n);
        if(q.ratio!==seen[seen.length-1])seen.push(q.ratio);
    }
    return seen;
}

test('экран 1920×1080: сначала точки экрана, при запасе не больше двух шагов до 4K',()=>{
    const q=renderQuality(1,false,capable);
    q.configure('ultra',1920,1080);
    assert.deepEqual(play(q,60),[1,1.5,2]);
});

test('4K тяжело: один шаг назад, и до конца игры без новых проб',()=>{
    const q=renderQuality(1,false,capable);
    q.configure('ultra',1920,1080);
    assert.deepEqual(play(q,1800,1.5),[1,1.5,2,1.5]);
});

test('слабый компьютер и монитор 30 Гц остаются на точках экрана',()=>{
    const weak=renderQuality(1,false,capable);weak.configure('ultra',1920,1080);
    assert.deepEqual(play(weak,600,0,40),[1]);
    const slow=renderQuality(1,false,capable);slow.configure('ultra',1920,1080);
    assert.deepEqual(play(slow,600,0,30),[1]);
});

test('тяжёлое место снижает чёткость, а потом она возвращается',()=>{
    const q=renderQuality(1,false,capable);
    q.configure('ultra',1920,1080);play(q,60);
    assert.equal(q.ratio,2);
    assert.deepEqual(play(q,10,1.5),[2,1.5]);
    assert.deepEqual(play(q,120),[1.5,2]);
});

test('следующая игра начинает с 4K, «Авто» и другой экран эту запись не берут',()=>{
    const memory=store();
    const first=renderQuality(1,false,capable,memory);
    first.configure('ultra',1920,1080);play(first,60);
    assert.equal(memory.value.scale,2);
    const make=(mode,w,h,m)=>{const q=renderQuality(1,false,capable,m);q.configure(mode,w,h);return q.ratio;};
    assert.equal(make('ultra',1920,1080,memory),2);
    assert.equal(make('auto',1920,1080,memory),make('auto',1920,1080));
    assert.equal(make('ultra',1280,720,memory),1);
});

test('другие режимы, планшет, телефон и настоящий 4K-экран не меняются',()=>{
    for(const [mode,mobile,dpr,w,h] of [['auto',false,1,1920,1080],['high',false,1,1920,1080],['eco',false,1,1920,1080],['ultra',true,1,1024,768],['ultra',false,2,1920,1080]]){
        const q=renderQuality(dpr,mobile,capable);
        q.configure(mode,w,h);play(q,120);
        assert.ok(q.ratio<=dpr+1e-9,mode+' '+dpr+': '+q.ratio);
    }
});

test('окно меняет размер: ступень остаётся, предел 3840×2160 соблюдён',()=>{
    const q=renderQuality(1,false,capable);
    q.configure('ultra',1920,911);play(q,60);
    assert.equal(q.ratio,2);
    q.configure('ultra',1920,1080);
    assert.equal(q.ratio,2);
    q.configure('ultra',2560,1440);
    assert.ok(q.ratio>=1&&q.ratio*2560<=3840.01);
    play(q,60);
    assert.equal(q.ratio,1.5);
});
