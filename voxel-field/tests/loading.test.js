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
    const backgrounds=[...read('loading.css').matchAll(/url\((loading-[\w-]+\.webp)\)/g)];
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
