'use strict';
// 31.12: вход и переходы. Под экраном загрузки мир не рисуется, программы прошлого запуска
// собираются заранее (program-bank.js), первые кадры места — ещё под экраном.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createWorldZones}=require('../walk/zones.js');
const bank=require('../walk/program-bank.js');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');

test('экран загрузки снимается только после первых кадров нового места',async()=>{
    const log=[];let zones;
    zones=createWorldZones({rules:{at:()=>'home',homeGap:()=>0},
        cover:{show:()=>log.push('show'),step(){},hide:()=>log.push('hide')},
        apply:()=>log.push('apply:'+zones.covered),
        prepare:async()=>log.push('prepare:'+zones.covered+zones.frozen),
        reveal:async()=>log.push('reveal:'+zones.covered+zones.frozen+zones.busy),
        wait:async()=>{},least:0});
    await zones.go('home');
    assert.deepEqual(log,['show','apply:true','prepare:truetrue','reveal:falsefalsetrue','hide']);
    assert.equal(zones.covered,false);assert.equal(zones.busy,false);
});
test('ошибка подготовки не оставляет мир без рисования',async()=>{
    const old=console.error;console.error=()=>{};
    try{
        const zones=createWorldZones({rules:{at:()=>'home',homeGap:()=>0},cover:{show(){},step(){},hide(){}},
            apply(){},prepare:async()=>{throw Error('gpu');},wait:async()=>{},least:0});
        await zones.go('home');assert.equal(zones.covered,false);assert.equal(zones.frozen,false);
    }finally{console.error=old;}
});
test('тексты программ после упаковки те же до буквы',()=>{
    const list=[{vs:'#version 300 es\na\n\nb',fs:'x\na\n',first:''},{vs:'a',fs:'',first:'position'}];
    const packed=bank.pack(list);
    assert.deepEqual(bank.unpack(packed),list);
    assert.equal(new Set(packed.lines).size,packed.lines.length);
});
test('без банка three.js собирает программы сам',()=>{
    assert.equal(bank.take({},'v','f',''),null);
    const three=read('three.min.js');
    assert.equal(three.split('ProgramBank?.take(').length,2);
    assert.match(three,/BK\?BK\.program:o\.createProgram\(\)/);
});
test('невидимый кадр не трогает отбор деревьев и не рисует',()=>{
    const s=read('walk.js'),a=s.indexOf('if(rehearsal||zones.covered){'),b=s.indexOf('}else if(!worldPaused){',a);
    assert.ok(a>0&&b>a);
    const code=s.slice(a,b).replace(/\/\/.*/g,'');
    assert.doesNotMatch(code,/landscape|\.render\(/);assert.match(code,/updateMatrixWorld/);
});
test('запасных ламп ровно столько, сколько добавят телевизор и огонь',()=>{
    const s=read('walk.js');
    assert.match(s,/lampReserve=\[0,1\]/);assert.match(s,/scene\.remove\(\.\.\.lampReserve\)/);
    for(const f of ['object-acts.js','appliances.js','sky-light.js'])assert.equal(read(f).split('new THREE.PointLight(').length,2,f);
});
