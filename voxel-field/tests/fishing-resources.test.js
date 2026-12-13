const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {WALK}=require('../tools/harness');

function moduleForTest(ctx={}){
    const src=fs.readFileSync(path.join(WALK,'fishing-game.js'),'utf8');
    vm.runInNewContext(src.replace('return {open,offer,','return {sounds,disposeTackle,open,offer,'),ctx);
    return ctx.FishingGame;
}

test('closing a silent session never creates a sound context',()=>{
    let started=0;
    const {sounds}=moduleForTest({window:{AudioContext:class{constructor(){started++;}}}});
    const s=sounds();
    s.dispose();
    s.wake();
    assert.equal(started,0);
});

test('a late reel sound cannot reopen audio after leaving fishing',()=>{
    let contexts=0,closed=0,timer;
    class AudioContext{
        constructor(){contexts++;}
        createOscillator(){return {frequency:{},connect(){return {connect(){}};},start(){},stop(){}};}
        createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}};}
        async close(){closed++;}
    }
    const {sounds}=moduleForTest({window:{AudioContext},setTimeout(fn){timer=fn;}});
    const s=sounds();
    s.drag();
    s.dispose();
    s.dispose();
    timer();
    assert.equal(contexts,1);
    assert.equal(closed,1);
});

test('tackle meshes release shared material, geometry and texture only once',()=>{
    const disposed=[];
    const resource=id=>({dispose(){disposed.push(id);}});
    const map={...resource('map'),isTexture:true},mat={...resource('mat'),map};
    const obj={geometry:resource('geometry'),material:[mat,mat],skeleton:resource('skeleton')};
    moduleForTest().disposeTackle({traverse(visit){visit(obj);visit({...obj,material:mat});}});
    assert.deepEqual(disposed.sort(),['geometry','map','mat','skeleton']);
});
