'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../walk/walk.js'),'utf8');
const logic=source.slice(source.indexOf('function bindWalkStick('),source.indexOf('function bindZoom('));

function setup(){
    const listeners={};
    const target=()=>({addEventListener(name,fn){(listeners[name]??=[]).push(fn);}});
    const document=target(),window=target();
    const send=(event,data={})=>{for(const fn of listeners[event]||[])fn(data);};
    const stick={offsetWidth:36,style:{}};
    const pad={
        getBoundingClientRect:()=>({left:10,top:10,width:100,height:100}),
        setPointerCapture(id){this.held=id;},
        hasPointerCapture(id){return this.held===id;},
        releasePointerCapture(){this.held=null;}
    };
    const counts={start:0,stop:0};
    const bind=vm.runInNewContext(logic+'\nbindWalkStick',{window,document,pad,stick,
        clamp:(x,l,h)=>Math.max(l,Math.min(h,x))});
    const axes=bind(()=>counts.start++,()=>counts.stop++);
    const down=(id,type='touch')=>pad.onpointerdown({pointerId:id,pointerType:type,clientX:96,clientY:60,button:0,buttons:1});
    function idle(){
        assert.equal(axes.right,0);assert.equal(axes.forward,0);assert.ok(!stick.style.transform);
    }
    return {axes,pad,document,counts,send,down,idle};
}

test('Окно получает отпускание за краем джойстика, повторные события не мешают следующему нажатию',()=>{
    for(const end of ['pointerup','pointercancel']){
        const {down,send,pad,idle,axes,counts}=setup();
        down(4);send(end,{pointerId:9});assert.equal(axes.right,1);
        send(end,{pointerId:4});idle();
        down(7);pad.onlostpointercapture({pointerId:4});assert.equal(axes.right,1);
        pad.onpointerup({pointerId:7});pad.onlostpointercapture({pointerId:7});
        idle();assert.deepEqual(counts,{start:2,stop:2});
    }
});

test('Отпускание пальца камеры не останавливает шаг. Конец касания джойстика без pointerup останавливает',()=>{
    for(const kind of ['touchend','touchcancel']){
        const {down,send,pad,idle,axes}=setup();
        const stickFinger={identifier:17,target:pad},cameraFinger={identifier:21,target:{}};
        down(103);send('touchstart',{target:pad,changedTouches:[stickFinger],touches:[stickFinger]});
        send(kind,{target:cameraFinger.target,changedTouches:[cameraFinger],touches:[stickFinger],targetTouches:[]});
        assert.equal(axes.right,1);
        send(kind,{target:pad,changedTouches:[stickFinger],touches:[cameraFinger],targetTouches:[]});
        idle();
        down(104);send(kind,{target:{},touches:[],targetTouches:[]});idle();
    }
});

test('Системное прерывание не сохраняет уклон и не возобновляет движение по старому пальцу',()=>{
    for(const end of ['pagehide','blur','visibilitychange','orientationchange']){
        const {down,send,pad,idle,axes,document}=setup();
        down(2);document.hidden=true;send(end);
        document.hidden=false;
        pad.onpointermove({pointerId:2,buttons:1,clientX:96,clientY:60});idle();
        down(3);assert.equal(axes.right,1);
    }
});

test('Отказ захвата и выход мыши с отпущенной кнопкой не оставляют активного джойстика',()=>{
    const {pad,down,idle,axes}=setup();
    const capture=pad.setPointerCapture;
    pad.setPointerCapture=()=>{throw new Error('No active pointer');};
    down(18);idle();
    pad.setPointerCapture=capture;
    down(19,'mouse');assert.equal(axes.right,1);
    pad.onpointermove({pointerId:19,pointerType:'mouse',buttons:0,clientX:-10,clientY:95});
    idle();
});

test('Новое первое касание очищает потерянное нажатие, второй палец сохраняет управление и длительный бег',()=>{
    const {down,send,pad,idle,axes,counts}=setup();
    down(44);
    send('pointerdown',{pointerId:45,pointerType:'touch',isPrimary:false});
    down(45);
    assert.equal(axes.right,1);
    for(let i=0;i<200;i++)pad.onpointermove({pointerId:44,pointerType:'touch',buttons:1,clientX:96,clientY:60});
    assert.equal(axes.right,1);
    send('pointerdown',{pointerId:46,pointerType:'touch',isPrimary:true});
    idle();down(46);assert.equal(axes.right,1);
    assert.deepEqual(counts,{start:2,stop:1});
});
