'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../walk/walk.js'),'utf8');
function setup(){
    const events={};
    function listen(type,handler){(events[type]??=[]).push(handler);}
    const document={addEventListener:listen,hidden:false,querySelector:()=>null};
    const pad={getBoundingClientRect:()=>({left:0,top:0,width:92,height:92}),setPointerCapture(){}};
    const ctx={pad,stick:{style:{},offsetWidth:38},window:{addEventListener:listen},document,
        clamp:(v,a,b)=>Math.max(a,Math.min(b,v))};
    vm.runInNewContext(source.slice(source.indexOf('function residentMotion('),source.indexOf('const plotGroundPoint=')),ctx);
    return Object.assign(ctx,{send:(type,e)=>events[type]?.forEach(f=>f(e))});
}
const point=(pointerId,clientX,clientY)=>({pointerId,clientX,clientY,button:0,pointerType:'touch'});
const rates=[15,30,60,90,120];
function run(hz){
    const motion=setup().residentMotion();
    const tick=(x,z)=>motion.update(x,z,null,0,1/hz);
    let z=0;
    for(let i=0;i<hz*2;i++)z+=tick(0,1).vz/hz;
    return {tick,z};
}
test('Разворот с бега меняет направление даже при точном вводе назад',()=>{
    for(const hz of rates){
        const {tick}=run(hz);
        let vz;
        for(let i=0;i<hz;i++)vz=tick(0,-1).vz;
        assert.ok(vz< -4.8,'hz='+hz+' vz='+vz);
    }
});
test('Поворот на 90° начинается сразу, при остановке разброс пути меньше 1 см',()=>{
    const stops=[],distances=[];
    for(const hz of rates){
        const {tick,z}=run(hz);
        const turn=run(hz).tick(1,0);
        assert.ok(turn.vx>0,'hz='+hz);
        let coast=0;
        for(let i=0;i<hz;i++)coast+=tick(0,0).vz/hz;
        assert.ok(coast>0&&coast<.31,'hz='+hz+' coast='+coast);
        assert.equal(tick(0,0).speed,0);
        stops.push(coast);distances.push(z);
    }
    for(const path of [stops,distances])assert.ok(Math.max(...path)-Math.min(...path)<.01);
});
test('Медленный шаг, диагональ, движение к точке и езда сохраняют свои ограничения',()=>{
    const ctx=setup(),m=ctx.residentMotion();
    function hold(x,z,remaining=null,depth=0){
        let v;
        for(let i=0;i<120;i++)v=m.update(x,z,remaining,depth,1/60);
        return v.speed;
    }
    assert.ok(Math.abs(hold(.25,0)-.4125)<.001);
    assert.ok(Math.abs(hold(1,1)-4.85)<.001);
    assert.ok(Math.abs(hold(1,0,null,2)-2.55)<.001);
    assert.equal(hold(0,1,.5),1.65);
    ctx.walkRide={gait:()=>({walk:3,run:7,acceleration:6,drag:1,turnRate:2})};
    assert.ok(hold(0,1)>6.9);
    ctx.walkRide.braking=true;
    assert.equal(hold(0,1),0);
});
test('Дрожание в центре не отменяет маршрут, джойстиком владеет первый палец',()=>{
    const {bindWalkStick,pad}=setup();
    let starts=0;
    const axes=bindWalkStick(()=>starts++,()=>{});
    pad.onpointerdown(point(1,49.5,46));
    assert.equal(starts,0);
    pad.onpointermove(point(1,46,6));
    pad.onpointerdown(point(2,85,46));
    pad.onpointerup(point(2,85,46));
    assert.equal(axes.forward,1);
    assert.equal(starts,1);
    pad.onlostpointercapture(point(1,46,6));
    assert.equal(axes.forward,0);
});
function scene(){
    const ctx=setup(),canvas={setPointerCapture(){}},calls=[];
    const active=ctx.bindScenePointers(canvas,{
        down:()=>calls.push('down'),move:()=>calls.push('move'),up:()=>calls.push('up'),cancel:()=>calls.push('cancel')
    },(...args)=>calls.push(args));
    return {canvas,calls,active,...ctx};
}
test('После сворачивания старое касание не заканчивает выделение',()=>{
    const {canvas,calls,active,document,send}=scene();
    canvas.onpointerdown(point(1,5,6));
    document.hidden=true;send('visibilitychange');
    assert.equal(active(),false);
    canvas.onpointerup(point(1,5,6));
    canvas.onpointerdown(point(2,7,6));canvas.onpointerup(point(2,7,6));
    assert.deepEqual(calls,['down','cancel','down','up']);
});
test('После масштаба оставшийся палец двигает камеру без команды строить',()=>{
    for(const first of [1,2]){
        const {canvas,calls,active}=scene();
        canvas.onpointerdown(point(1,10,50));canvas.onpointerdown(point(2,110,50));
        canvas.onpointermove(point(2,170,90));
        assert.equal(active(),true); // В начале кадра камера применяет общий жест.
        assert.ok(calls[2][2]>0&&calls[2][3]>1);
        canvas.onpointerup(point(first,0,0));
        canvas.onpointermove(point(3-first,60,70));
        canvas.onpointerup(point(3-first,60,70));
        assert.equal(active(),false);
        assert.deepEqual(calls.filter(c=>typeof c==='string'),['down','cancel']);
        assert.equal(calls.length,4);
        assert.deepEqual(calls[3].slice(2),[0,1]);
    }
});

test('Поле ввода, системные сочетания и рыбалка не двигают жителя',()=>{
    const ctx=setup(),keys=new Set();
    let moves=0;
    ctx.bindWalkKeys(keys,()=>moves++,()=>keys.clear());
    const press=extra=>ctx.send('keydown',{code:'KeyW',...extra});
    const text={target:{closest:()=>true}};
    for(const e of [text,{target:{isContentEditable:true}},{ctrlKey:true},{metaKey:true},{isComposing:true},{defaultPrevented:true}])press(e);
    ctx.FishingGame={open_:true};press();ctx.FishingGame.open_=false;
    assert.equal(keys.size,0);
    assert.equal(moves,0);
    press();assert.equal(moves,1);
    ctx.send('focusin',text);press({repeat:true});
    assert.equal(keys.size,0);
    ctx.send('keyup',{code:'KeyW'});press();
    assert.equal(moves,2);
    ctx.send('pagehide');assert.equal(keys.size,0);
});

test('Отмена удержания при смене режима требует нового касания',()=>{
    const {pad,bindWalkStick}=setup();
    const axes=bindWalkStick(()=>{},()=>{});
    pad.onpointerdown(point(4,46,6));
    axes.cancel();
    pad.onpointermove(point(4,46,6));
    assert.equal(axes.forward,0);
    pad.onpointerdown(point(5,46,6));
    pad.onpointerup(point(4,46,6));
    assert.equal(axes.forward,1);
    pad.onpointerup(point(5,46,6));
    assert.equal(axes.forward,0);
});

test('Касание без сдвига не меняет курс при диагональном беге',()=>{
    const camera=setup().chaseCamera({follow:true});
    let yaw=0;
    for(let i=0;i<120;i++)yaw=camera.update(yaw,.05,.05,1/60,false);
    assert.ok(yaw>.1);
    const held=camera.heading(yaw);
    camera.update(yaw,.05,.05,1/60,true);
    assert.equal(camera.heading(yaw),held);
    camera.pause();
    assert.equal(camera.heading(yaw+.2),yaw+.2);
});

test('Джойстик и клавиша тормозят одинаково, отмена касания останавливает сразу',()=>{
    const ctx=setup(),m=ctx.residentMotion();
    const axes=ctx.bindWalkStick(()=>{},cancel=>{if(cancel)m.stop();});
    const step=()=>m.update(axes.right,axes.forward,null,0,1/60);
    const key=run(60);
    ctx.pad.onpointerdown(point(7,46,3));
    for(let i=0;i<120;i++)step();
    ctx.pad.onpointerup(point(7,46,3));
    ctx.pad.onlostpointercapture(point(7,46,3));
    for(let i=0;i<30;i++)assert.equal(step().vz,key.tick(0,0).vz);
    ctx.pad.onpointerdown(point(8,46,3));
    assert.ok(step().vz>0);
    ctx.pad.onpointercancel(point(8,46,3));
    assert.equal(step().speed,0);
});

test('При отклонённом захвате пальца следующий контакт работает как новый',()=>{
    const {canvas,calls,active}=scene();
    canvas.setPointerCapture=()=>{throw Error('Pointer is no longer active');};
    canvas.onpointerdown(point(1,23,41));
    assert.equal(active(),false);
    canvas.setPointerCapture=()=>{};
    canvas.onpointerdown(point(2,32,40));
    canvas.onpointerup(point(2,32,40));
    assert.deepEqual(calls,['down','up']);
});
