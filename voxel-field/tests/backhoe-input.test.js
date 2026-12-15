'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const event=(pointerId,clientX,clientY)=>({pointerId,clientX,clientY,preventDefault(){},stopPropagation(){}});
const key=(code,repeat=false)=>({code,repeat,target:{},preventDefault(){},stopImmediatePropagation(){}});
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
    let pad,input,bin=null,menu=false;
    const rear={active:true,carry:0,capacity:.25,locate:()=>bin,action:k=>actions.push(k),update(dt,v){input=v;}};
    const document={head:{append(){}},body:{append(a,b){pad=b;}},createElement:element,querySelector:()=>menu,addEventListener(){}};
    const ctx=vm.createContext({document,addEventListener(k,f){handlers[k]=f;}});
    vm.runInContext(fs.readFileSync(path.join(WALK,'backhoe-controls.js'),'utf8'),ctx);
    const ui=ctx.createBackhoeControls({rear,toggle(){rear.active=!rear.active;},read:()=>({driving:true,machine:'jcb'})});
    ui.sync();
    return {rear,pad,sticks,handlers,actions,menu(open){menu=open;},truck(){bin={};ui.sync();},tick(){ui.update(.13);return input;}};
}
test('Два пальца одновременно, возврат каждой оси при отмене касания или потере фокуса',()=>{
    const {sticks:[left,right],tick,handlers}=controls();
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
test('Без захвата пальца выход за край останавливает только его джойстик',()=>{
    const {sticks:[left,right],tick}=controls();
    left.setPointerCapture=()=>{throw new Error('Pointer not found');};
    left.pointerdown(event(3,0,50));right.pointerdown(event(9,50,90));
    assert.equal(tick().swing,1);
    left.pointerleave(event(3));
    assert.equal(tick().swing,0);assert.equal(tick().lift,1);
    left.pointerdown(event(7,90,50));
    assert.equal(tick().swing,-1);
});
test('Правая кнопка мыши не двигает ковш',()=>{
    const {sticks:[,right],tick}=controls();
    right.pointerdown({...event(1,95,50),pointerType:'mouse',button:2});
    assert.equal(tick().curl,0);
});
test('При выходе из режима копки джойстик отпускает палец, подсказки и оси сбрасываются',()=>{
    const {sticks:[left,right],handlers,pad,tick}=controls();
    let capture;
    right.setPointerCapture=id=>{capture=id;};
    right.hasPointerCapture=id=>id===capture;
    right.releasePointerCapture=()=>{capture=null;};
    right.pointerdown(event(7,50,100));right.pointerleave(event(7));
    handlers.keydown(key('ArrowLeft'));
    assert.equal(tick().lift,1);assert.equal(tick().swing,1);
    assert.equal(right.querySelector('.dig-y').textContent,'↓ Поднять');
    assert.equal(left.querySelector('.dig-x').textContent,'← Влево');
    handlers.keydown(key('KeyB'));
    assert.ok(pad.hidden);assert.equal(capture,null);
    handlers.keydown(key('KeyB'));
    right.pointermove(event(7,50,100));
    assert.ok(!pad.hidden);assert.ok(Object.values(tick()).every(x=>x===0));
    assert.equal(right.querySelector('.dig-y').textContent,'↕ Стрела');
});
test('После меню автоповтор клавиши и старое касание не возобновляют движение',()=>{
    const {sticks:[left],handlers,tick,menu}=controls();
    handlers.keydown(key('KeyR'));left.pointerdown(event(4,50,10));
    assert.equal(tick().lift,1);assert.equal(tick().extend,1);
    menu(true);tick();menu(false);
    handlers.keydown(key('KeyR',true));left.pointermove(event(4,50,15));
    assert.equal(tick().lift,0);assert.equal(tick().extend,0);
    handlers.keyup(key('KeyR'));handlers.keydown(key('KeyR'));
    assert.equal(tick().lift,1);
});
test('При установке опор кнопка показывает состояние, остановка доступна во время копки',()=>{
    const {rear,pad,tick}=controls(),button=pad.querySelector('#rear-dig');
    rear.phase='opening';tick();
    assert.equal(button.disabled,true);
    assert.equal(button.querySelector('span').textContent,'Ставим опоры');
    rear.phase='lower';tick();
    assert.equal(button.disabled,false);
    assert.equal(button.querySelector('span').textContent,'Стоп');
});
test('G выгружает на месте и до обновления панели, даже если поблизости появился кузов',()=>{
    const {handlers,actions,rear,truck}=controls();
    truck();
    rear.carry=.15;
    handlers.keydown(key('KeyG'));
    handlers.keydown(key('KeyG',true));
    handlers.keydown({...key('KeyG'),defaultPrevented:true});
    rear.phase='dump';handlers.keydown(key('KeyG'));
    assert.deepEqual(actions,['dump']);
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
