'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const {WALK}=require('../tools/harness');
function load(env={}){
    const ctx=vm.createContext(env);
    vm.runInContext(fs.readFileSync(path.join(WALK,'render-quality.js'),'utf8'),ctx);
    return ctx;
}
const {renderQuality}=load();
function feed(q,hz,seconds){
    for(let i=0;i<hz*seconds;i++)q.sample(1/hz);
}
const buffer=(q,w,h)=>[Math.floor(w*q.ratio),Math.floor(h*q.ratio)];

test('Авто сохраняет пониженную чёткость при повороте и изменении высоты браузера',()=>{
    const q=renderQuality(3,true);
    q.configure('auto',390,844);
    feed(q,20,12);
    const ratio=q.ratio;
    assert.equal(q.economy,true);
    for(const [w,h] of [[390,843],[390,770],[844,390],[390,844]]){
        q.configure('auto',w,h);
        assert.equal(q.economy,true);
        assert.equal(q.ratio,ratio);
    }
    feed(q,60,7);
    assert.equal(q.economy,false);
    assert.equal(q.ratio,ratio,'детализация и разрешение не повышаются одновременно');
    feed(q,60,8);assert.ok(q.ratio>ratio);
});

test('Авто и Eco адаптируются даже при исходном ограничении бюджета пикселей на 4K',()=>{
    for(const mode of ['eco','auto']){
        const q=renderQuality(1,false);
        q.configure(mode,3840,2160);
        const start=q.ratio;
        feed(q,15,30);
        assert.ok(q.ratio<start);
        assert.ok(q.ratio>=start*.75);
        feed(q,60,40);
        assert.equal(q.ratio,start);
    }
});

test('Ultra повышает разрешение только при запасе, соблюдает DPR и обе границы 4K',()=>{
    for(const [w,h,dpr,mobile] of [[1920,1080,2,false],[1080,1920,2,false],[3840,2160,1,false],
        [390,844,2,true],[2048,1536,3,true],[5120,1440,1,false],[1920,1080,1,false]]){
        const q=renderQuality(dpr,mobile);
        assert.equal(q.configure('ultra',w,h),'ultra');
        const start=q.ratio;
        feed(q,35,10);assert.equal(q.ratio,start);
        feed(q,60,60);
        const max=Math.min(dpr,3840/Math.max(w,h),2160/Math.min(w,h));
        assert.equal(q.ratio,max);
        const dims=buffer(q,w,h);
        assert.ok(Math.max(...dims)<=3840&&Math.min(...dims)<=2160);
        if(w===1920&&dpr===2){assert.ok(start<2);assert.deepEqual(dims,[3840,2160]);}
        q.sample(.48);feed(q,60,2);assert.equal(q.ratio,max);
        feed(q,20,40);assert.equal(q.ratio,start);
    }
    assert.equal(renderQuality(3,true,true).configure('ultra',390,844),'high');
});

test('Обновление экрана учитывает новый DPR и не выделяет повторный буфер',()=>{
    let mode='auto',changed;
    const select={get value(){return mode;},set value(v){mode=v;},querySelector:()=>({}),
        closest:()=>({hidden:false}),addEventListener:(_,fn)=>changed=fn};
    const env={navigator:{hardwareConcurrency:8},window:{devicePixelRatio:2},
        document:{getElementById:id=>id==='graphics-mode'?select:null,addEventListener(){}},performance};
    const renderer={capabilities:{isWebGL2:true,maxTextureSize:8192},domElement:{style:{}},ratio:1,
        getPixelRatio(){return this.ratio;},sizes:[],setDrawingBufferSize(w,h,dpr){
            this.ratio=dpr;this.sizes.push([w,h,dpr]);
        }};
    const host={clientWidth:390,clientHeight:844};
    const q=load(env).attachRenderQuality(renderer,host,true);
    q.resize();q.resize();
    assert.deepEqual(renderer.sizes,[[390,844,1.25]]);
    mode='high';changed();
    assert.deepEqual(renderer.sizes.at(-1),[390,844,2]);
    env.window.devicePixelRatio=1;host.clientWidth=844;host.clientHeight=390;q.resize();
    assert.deepEqual(renderer.sizes.at(-1),[844,390,1]);
    assert.equal(renderer.sizes.length,3);
});

test('Счётчик показывает фактический буфер GPU при ограничении размера браузером',()=>{
    const panel={},toggle={checked:true,addEventListener(){}};
    const canvas={width:3840,height:2160},gl={drawingBufferWidth:3200,drawingBufferHeight:1800};
    const meter=load().createFrameStats(canvas,toggle,panel,gl);
    meter.sample(0);meter.sample(1000);
    assert.equal(panel.textContent,'1.0 FPS · 3200×1800');
    gl.drawingBufferWidth=3840;gl.drawingBufferHeight=2160;
    meter.sample(2000);
    assert.equal(panel.textContent,'1.0 FPS · 3840×2160');
});

test('На узком устройстве High не превышает лимит WebGL по длинной стороне буфера',()=>{
    const q=renderQuality(2,false,true,2048);
    assert.equal(q.configure('ultra',2560,720),'high');
    assert.deepEqual(buffer(q,2560,720),[2048,576]);
    q.configure('high',720,2560);
    assert.deepEqual(buffer(q,720,2560),[576,2048]);
});

test('Ultra повторно проверяет запас FPS после выхода в полный экран',()=>{
    const q=renderQuality(2,false);
    q.configure('ultra',800,450);
    feed(q,60,10);
    assert.deepEqual(buffer(q,800,450),[1600,900]);
    q.configure('ultra',1920,1080);
    assert.ok(q.ratio**2*1920*1080<=4400001);
    feed(q,60,30);
    assert.deepEqual(buffer(q,1920,1080),[3840,2160]);
});

test('Плотный мобильный экран держит чёткую картинку в Авто даже при четырёх ядрах',()=>{
    for(const limited of [true,false]){
        const q=renderQuality(3,true,limited,8192,true);
        q.configure('auto',393,740);
        const start=q.ratio;
        assert.equal(start,limited?1.375:1.625);
        feed(q,18,20);
        const min=limited?1.125:1.25;
        assert.equal(q.ratio,min);
        q.configure('auto',740,393);
        assert.equal(q.ratio,min);
        feed(q,60,22);
        assert.ok(q.ratio>=start);
        assert.ok(q.ratio**2*393*740<=(limited?800000:1150000));
        q.configure('eco',393,740);
        feed(q,18,20);
        assert.equal(q.ratio,.7);
    }
});
