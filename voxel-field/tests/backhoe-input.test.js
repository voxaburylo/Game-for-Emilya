'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
function controls(){
    const handlers={},actions=[];
    function element(){
        const children={};
        return {children,style:{},classList:{toggle(){}},setPointerCapture(){},
            getBoundingClientRect(){return {left:0,top:0,width:100,height:100};},
            addEventListener(k,f){this[k]=f;},
            querySelector(k){return children[k]??=element();},
            querySelectorAll(k){return k==='.dig-stick'?sticks:[];}};
    }
    const sticks=[element(),element()];
    let pad,input,bin=null;
    const rear={active:true,carry:0,capacity:.25,locate:()=>bin,action:k=>actions.push(k),update(dt,v){input=v;}};
    const document={head:{append(){}},body:{append(a,b){pad=b;}},createElement:element,querySelector:()=>null,addEventListener(){}};
    const ctx=vm.createContext({document,addEventListener(k,f){handlers[k]=f;}});
    vm.runInContext(fs.readFileSync(path.join(WALK,'backhoe-controls.js'),'utf8'),ctx);
    const ui=ctx.createBackhoeControls({rear,read:()=>({driving:true,machine:'jcb'})});
    ui.sync();
    return {rear,pad,sticks,handlers,actions,truck(){bin={};ui.sync();},tick(){ui.update(.13);return input;}};
}
test('Два пальца одновременно, возврат каждой оси при отмене касания или потере фокуса',()=>{
    const {sticks:[left,right],tick,handlers}=controls();
    const event=(pointerId,clientX,clientY)=>({pointerId,clientX,clientY,preventDefault(){},stopPropagation(){}});
    left.pointerdown(event(3,75,25));right.pointerdown(event(9,25,75));
    const v=tick();
    assert.ok(v.swing<-.5&&v.extend>.5&&v.lift>.5&&v.curl>.5);
    left.pointercancel(event(3));
    const w=tick();assert.equal(w.swing,0);assert.equal(w.extend,0);assert.equal(w.lift,v.lift);
    right.lostpointercapture(event(9));
    assert.ok(Object.values(tick()).every(x=>x===0));
    left.pointerdown(event(5,52,49));assert.ok(Object.values(tick()).every(x=>x===0));
    left.pointermove(event(5,5,50));assert.equal(tick().swing,1);
    handlers.blur();assert.equal(tick().swing,0);
});
test('Кнопка действия выбирает землю или доступный кузов. Повторного пустого нажатия нет',()=>{
    const {pad,rear,truck,tick,actions}=controls();
    const button=pad.querySelector('#rear-dig'),dump=pad.querySelector('#rear-dump');
    button.click();rear.carry=.2;tick();
    assert.equal(button.querySelector('span').textContent,'Высыпать');assert.ok(dump.hidden);
    button.click();truck();assert.equal(button.querySelector('span').textContent,'В кузов');
    button.click();assert.ok(!dump.hidden);dump.click();
    assert.deepEqual(actions,['dig','dump','dig','dump']);
});
