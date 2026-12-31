'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

const read=name=>readFileSync(path.join(__dirname,'../walk',name),'utf8');
const game=read('walk.js');

test('the first loading scene can paint before game scripts and has a fallback without WebGL',()=>{
    const html=read('index.html'),start=html.indexOf('id="status"');
    assert.ok(start>0&&start<html.indexOf('<script'),'render the splash before blocking scripts');
    assert.ok(html.indexOf('id="load-stage"')<html.indexOf('<script'));
    assert.match(html,/id="load-stage" role="status"/);
    const backgrounds=[...read('loading.css').matchAll(/url\((loading-(?:valley|river)\.webp)\?v=\d+\)/g)];
    assert.equal(backgrounds.length,2);
    for(const [,file] of backgrounds){
        const data=readFileSync(path.join(__dirname,'../walk',file));
        assert.equal(data.toString('ascii',8,12),'WEBP');
    }
});

function fixture(reduced=false){
    let button=false;
    const stage={},fade={},statusBox={
        hidden:false,
        style:{setProperty(key,value){this[key]=value;}},
        querySelector(){return button;},
        animate(){return fade;}
    };
    const context={
        window:{matchMedia:()=>({matches:reduced})},statusBox,
        document:{querySelector:()=>stage,getElementById:()=>null}
    };
    vm.runInNewContext(game.slice(game.indexOf('function loadingStep('),game.indexOf('async function getAsset(')),context);
    return {...context,stage,fade,fail(){button=true;stage.textContent='Retry';}};
}

test('a late load or a finishing transition cannot hide a recovery action',()=>{
    const ui=fixture();
    ui.loadingStep(40,'shore');
    assert.equal(ui.statusBox.style['--loaded'],'40%');
    assert.equal(ui.stage.textContent,'shore');
    ui.finishLoading();
    ui.fail();
    ui.loadingStep(90,'scene');
    ui.fade.onfinish();
    assert.equal(ui.stage.textContent,'Retry');
    assert.equal(ui.statusBox.hidden,false);
});

test('both regular and reduced motion release the controls after the first frame',()=>{
    for(const reduced of [false,true]){
        const ui=fixture(reduced);
        ui.finishLoading();
        assert.equal(ui.statusBox.style['--loaded'],'100%');
        assert.equal(ui.statusBox.hidden,reduced);
        if(!reduced)ui.fade.onfinish();
        assert.equal(ui.statusBox.hidden,true);
    }
});

test('the splash uses the theme colour underneath the image and covers fractional viewport edges',()=>{
    const css=read('loading.css');
    const theme=read('index.html').match(/name="theme-color" content="(#[a-f0-9]+)"/i)[1];
    const fallback=css.match(/#status\.valley-start\s*\{([^}]*)\}/)[1];
    assert.ok(fallback.includes('linear-gradient('+theme+','),'no sky-blue strip before decoding');
    assert.ok(css.includes('body:has(#status.valley-start:not([hidden]))'));
    const art=css.match(/\.valley-start::before\s*\{([^}]*)\}/)[1];
    assert.match(art,/inset:\s*-[1-9]\d*px/);
    assert.match(art,/cover/);
});

function splash({reduced=false,net={},tall=false,nav={},screen={width:1920,height:1080}}={}){
    const calls=[],handlers={};let watcher=null;
    const video={src:'',classList:{add:c=>calls.push('+'+c),remove(){}},addEventListener(n,f){handlers[n]=f;},
        play(){calls.push('play');return Promise.reject(new Error('blocked'));},pause(){calls.push('pause');},
        removeAttribute(){this.src='';},load(){},remove(){calls.push('remove');}};
    const box={hidden:false,querySelector:()=>video};
    const context={document:{getElementById:()=>box},navigator:{connection:net,...nav},screen,
        matchMedia:q=>({matches:/reduced/.test(q)?reduced:tall}),
        MutationObserver:class{constructor(f){watcher=f;}observe(){}disconnect(){}}};
    vm.runInNewContext(read('loading.js'),context);
    return {context,box,video,calls,handlers,change:()=>watcher()};
}

test('the living picture appears only when it plays and frees its memory when the game starts',async()=>{
    const s=splash();
    assert.match(s.video.src,/loading-valley\.mp4/);
    assert.ok(!s.calls.includes('+on'),'the still picture stays until the film really runs');
    s.handlers.playing();assert.ok(s.calls.includes('+on'));
    s.change();assert.ok(!s.calls.includes('remove'));
    s.box.hidden=true;s.change();s.change();
    assert.equal(s.calls.filter(c=>c==='remove').length,1);assert.equal(s.video.src,'');
    assert.match(splash({tall:true}).video.src,/loading-river\.mp4/);
    await new Promise(r=>setImmediate(r)); // a refused play() must not throw
});

test('no film for reduced motion, data saving or a slow connection',()=>{
    for(const o of [{reduced:true},{net:{saveData:true}},{net:{effectiveType:'3g'}}]){
        const s=splash(o);assert.equal(s.video.src,'');assert.ok(!s.calls.includes('play'));assert.ok(s.calls.includes('remove'));
    }
});

test('the 4K film goes only to a computer with a big screen, memory and a fast line',()=>{
    const big={width:3840,height:2160},four=o=>/loading-valley-4k\.mp4/.test(splash(o).video.src);
    assert.ok(four({screen:big}));
    assert.ok(!four({}));
    // zones.js — отдельный файл и видит только глобальное имя.
    assert.equal(splash({screen:big}).context.loadingArt.size,'-4k');
    assert.ok(!four({screen:big,net:{downlink:3}}));
    assert.ok(!four({screen:big,nav:{deviceMemory:4}}));
    assert.ok(!four({screen:big,nav:{userAgent:'Mozilla/5.0 (Linux; Android 14)'}}));
});

test('every picture and film of the loading scene is in place',()=>{
    const fs=require('node:fs');
    for(const f of ['loading-valley.mp4','loading-valley-4k.mp4','loading-river.mp4','loading-logo.webp','loading-dog.webp','../ui/logo-house.webp','../ui/logo-180.png'])
        assert.ok(fs.statSync(path.join(__dirname,'../walk',f)).size>1000,f);
});
