'use strict';
// Касание мира открывает окно, а click того же касания не должен в нём ничего нажать
// (меню похода закрывалось само, в окне питомца нажималась кнопка). Код: walk/ghost-tap.js.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {guardGhostTap}=require('../walk/ghost-tap.js');

function world(){
    let t=0;const win=new EventTarget(),canvas=new EventTarget(),button=new EventTarget();
    // Цепочка как в браузере: сначала окно (capture), потом сама кнопка.
    for(const [node,parent] of [[canvas,win],[button,win]]){
        const send=node.dispatchEvent.bind(node);
        node.dispatchEvent=e=>{Object.defineProperty(e,'target',{value:node});parent.dispatchEvent(e);return e.cancelBubble?false:send(e);};
    }
    guardGhostTap(canvas,win,{now:()=>t});
    const pointer=(node,type,pointerType='touch')=>{const e=new Event(type);e.pointerType=pointerType;node.dispatchEvent(e);};
    const click=(node,detail=1)=>{let hit=0;button.addEventListener('click',()=>hit++,{once:true});const e=new Event('click',{cancelable:true});e.detail=detail;node.dispatchEvent(e);return hit;};
    return {canvas,button,pointer,click,wait:ms=>{t+=ms;}};
}

test('click того же касания по новому окну не нажимает кнопку',()=>{
    const w=world();w.pointer(w.canvas,'pointerup');
    assert.equal(w.click(w.button),0);
});
test('новое касание окна нажимает кнопку сразу',()=>{
    const w=world();w.pointer(w.canvas,'pointerup');
    w.pointer(w.button,'pointerdown');
    assert.equal(w.click(w.button),1);
});
test('мышь, клавиатура и поздний click работают как раньше',()=>{
    const a=world();a.pointer(a.canvas,'pointerup','mouse');assert.equal(a.click(a.button),1);
    const b=world();b.pointer(b.canvas,'pointerup');assert.equal(b.click(b.button,0),1);
    const c=world();c.pointer(c.canvas,'pointerup');c.wait(700);assert.equal(c.click(c.button),1);
});
