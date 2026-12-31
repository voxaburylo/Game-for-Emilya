'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../walk/walk.js'),'utf8');

function scene(start,map=false,scale=1){
    const noop=()=>{};
    const handlers={};
    const zoom=factor=>{scale=Math.max(.38,Math.min(1.85,scale*factor));};
    const ctx=vm.createContext({
        canvas:{setPointerCapture:noop},window:{addEventListener:noop},document:{addEventListener:(k,f)=>(handlers[k]??=[]).push(f)},handlers,
        pad:{setPointerCapture:noop,getBoundingClientRect:()=>({left:0,top:0,width:120,height:120})},
        stick:{offsetWidth:20,style:{}},clamp:(v,min,max)=>Math.max(min,Math.min(max,v)),
        freeCam:false,moveView(){},camPan:false,tractor:{},autos:{active:false},cameraPrefs:{speed:1,follow:true},cityDev:{},city:{homes:{active:null}},wallGrip:()=>null,garden:{},farm:{},fishing:{},hint:{},look:null,
        tapStart:null,zoomMap:zoom,adjustZoom:zoom,
        pitch:.58,yaw:start,mapAngle:start
    });
    function run(from,to){
        const a=source.indexOf(from),b=source.indexOf(to,a);
        assert.ok(a>=0&&b>a,from);
        vm.runInContext(source.slice(a,b),ctx);
    }
    run('function bindWalkStick(', '// Step through the cells');
    ctx.followCamera=map?ctx.walkingCamera(ctx.cameraPrefs):ctx.chaseCamera(ctx.cameraPrefs);
    if(map){
        run('function mapDown(e)','function zoomMap(factor)');
        run('const sceneTouched=bindScenePointers(canvas,{down:mapDown','const stepSoil=');
    }
    else run('function lookDown(e)','function stopInput()');
    ctx.input=ctx.axes=ctx.bindWalkStick(noop,noop);
    ctx.scale=()=>scale;
    ctx.touching=vm.runInContext('sceneTouched',ctx);
    return ctx;
}

function gesture({canvas},points){
    for(const kind of ['down','move','up'])points.forEach(([x,y,dx,dy],i)=>{
        canvas['onpointer'+kind]({pointerId:i+1,pointerType:'touch',button:0,
            clientX:kind==='down'?x:x+dx,clientY:kind==='down'?y:y+dy});
    });
}

for(const [mode,fingers] of [['3D',1],['3D',2],['2D',2]]){
    test(mode+' · взгляд поворачивается в сторону свайпа, пальцев '+fingers,()=>{
        for(const start of [-1.17,0,2.95])for(const dx of [-100,100]){
            const ctx=scene(start,mode==='2D');
            gesture(ctx,[[200,200,dx,0],[200,300,dx,0]].slice(0,fingers));
            const angle=mode==='2D'?ctx.mapAngle:ctx.yaw;
            // Projection of the new forward direction onto the original screen-right axis.
            const right=Math.cos(angle)*Math.sin(start)-Math.sin(angle)*Math.cos(start);
            assert.ok(Math.abs(right-Math.sin(dx*.005))<1e-10,'dx='+dx+', right='+right);
            assert.equal(ctx.followCamera.update(angle,1,1,1/60,false),angle);
            assert.equal(ctx.pitch,.58);
            assert.ok(Math.abs(ctx.scale()-1)<1e-10);
        }
    });
}

test('Свайп при зажатом джойстике, наклон, поворот и масштаб двумя пальцами',()=>{
    const ctx=scene(0);
    ctx.pad.onpointerdown({pointerId:3,button:0,clientX:110,clientY:60});
    gesture(ctx,[[200,200,-60,-40]]);
    assert.equal(ctx.axes.right,1);
    assert.equal(ctx.axes.forward,0);
    assert.ok(Math.abs(ctx.pitch-.46)<1e-10);
    const yaw=ctx.yaw;
    gesture(ctx,[[200,200,100,50],[200,300,-100,-50]]);
    assert.ok(Math.abs(ctx.yaw-yaw-Math.PI/2)<1e-10);
    assert.ok(Math.abs(ctx.scale()-.5)<1e-10);
    ctx.pad.onpointerup({pointerId:3});
    assert.equal(ctx.axes.right,0);
});

function pointer(ctx,kind,pointerId,clientX,clientY){
    ctx.canvas['onpointer'+kind]({pointerId,pointerType:'touch',button:0,clientX,clientY});
}

test('При ходьбе быстрый свайп поворачивает камеру, отпускание пальцев не выбирает цель',()=>{
    const ctx=scene(0);
    ctx.cameraPrefs.speed=1.4;
    ctx.pad.onpointerdown({pointerId:3,button:0,clientX:110,clientY:60});
    pointer(ctx,'down',1,200,200);
    pointer(ctx,'up',1,100,200);
    assert.ok(Math.abs(ctx.yaw-.7)<1e-10);
    assert.equal(ctx.axes.right,1);
    pointer(ctx,'down',2,200,200);
    ctx.pad.onpointerup({pointerId:3});
    pointer(ctx,'up',2,201,201);
    assert.equal(ctx.look,null);
    assert.equal(ctx.touching(),false);
});

test('Отмена до следующего кадра сбрасывает и отложенный жест двух пальцев',()=>{
    const ctx=scene(0);
    pointer(ctx,'down',1,150,200);
    pointer(ctx,'down',2,250,200);
    pointer(ctx,'move',1,80,270);
    ctx.touching.cancel();
    assert.equal(ctx.touching(),false);
    assert.equal(ctx.scale(),1);
    assert.equal(ctx.yaw,0);
    gesture(ctx,[[200,200,-60,0]]);
    assert.equal(ctx.yaw,.3);
});

test('Дрожание при тапе сохраняет клик без поворота, быстрый свайп без move исключает клик',()=>{
    const ctx=scene(0);
    let taps=0;
    ctx.ray={setFromCamera(){taps++;},intersectObjects:()=>[]};
    ctx.canvas.getBoundingClientRect=()=>({left:0,top:0,width:400,height:600});
    Object.assign(ctx,{camera:{},performance,land:{},wilderness:{lands:[]},decor:{tap:()=>true}});
    pointer(ctx,'down',1,200,200);
    for(const x of [201,199,202,199,201,205])pointer(ctx,'move',1,x,201);
    pointer(ctx,'up',1,205,201);
    assert.equal(taps,1);
    assert.equal(ctx.yaw,0);
    assert.equal(ctx.pitch,.58);
    pointer(ctx,'down',1,200,200);
    pointer(ctx,'up',1,100,200);
    assert.equal(taps,1);
    assert.equal(ctx.yaw,.5);
});

test('После щипка один палец продолжает обзор без тапа при отпускании',()=>{
    for(const kept of [1,2]){
        const ctx=scene(0);
        pointer(ctx,'down',1,100,200);
        pointer(ctx,'down',2,200,200);
        pointer(ctx,'move',1,75,200);
        pointer(ctx,'move',2,225,200);
        const x=kept===1?75:225;
        pointer(ctx,'up',3-kept,300-x,200);
        assert.equal(ctx.yaw,0);
        pointer(ctx,'move',kept,x+80,180);
        pointer(ctx,'up',kept,x+80,180);
        assert.equal(ctx.touching(),false);
        assert.equal(ctx.yaw,-.4);
        assert.ok(Math.abs(ctx.pitch-.52)<1e-10);
        assert.ok(Math.abs(ctx.scale()-2/3)<1e-10);
    }
});

test('На границах зума одновременное смещение не меняет масштаб и наклон',()=>{
    for(const map of [true,false])for(const scale of [.38,1.85]){
        const ctx=scene(0,map,scale);
        ctx.pitch=.95;
        pointer(ctx,'down',1,150,200);
        pointer(ctx,'down',2,150,300);
        pointer(ctx,'move',1,250,200);
        pointer(ctx,'move',2,250,300);
        assert.equal(ctx.touching(),true);
        assert.equal(ctx.scale(),scale);
        assert.equal(map?ctx.mapAngle:ctx.yaw,-.5);
        pointer(ctx,'up',1,250,200);
        pointer(ctx,'up',2,250,300);
        assert.equal(ctx.scale(),scale);
    }
});

test('После сворачивания не остаётся зажатых пальцев',()=>{
    const ctx=scene(0);
    pointer(ctx,'down',1,100,200);
    pointer(ctx,'down',2,200,200);
    ctx.document.hidden=true;
    for(const notify of ctx.handlers.visibilitychange)notify();
    assert.equal(ctx.touching(),false);
    gesture(ctx,[[200,200,-60,0]]);
    assert.equal(ctx.yaw,.3);
});

for(const hz of [15,30,60])test('Касание и щипок сохраняют курс на диагонали при '+hz+' Гц',()=>{
    const ctx=scene(0),cam=ctx.followCamera;
    for(let i=0;i<5*hz;i++)ctx.yaw=cam.update(ctx.yaw,-2/hz,2/hz,1/hz,false);
    assert.ok(ctx.yaw<-.3);
    const start=ctx.yaw;
    pointer(ctx,'down',1,200,200);
    ctx.yaw=cam.update(start,-2/hz,2/hz,1/hz,ctx.touching());
    assert.equal(cam.heading(ctx.yaw),0);
    pointer(ctx,'down',2,200,300);
    pointer(ctx,'move',1,200,180);
    pointer(ctx,'move',2,200,320);
    pointer(ctx,'up',1,200,180);
    pointer(ctx,'up',2,200,320);
    assert.equal(cam.heading(ctx.yaw),0);
    gesture(ctx,[[200,200,-60,0]]);
    assert.ok(Math.abs(cam.heading(ctx.yaw)-.3)<1e-10);
    cam.update(ctx.yaw,0,0,1/hz,false);
    assert.equal(cam.heading(ctx.yaw),ctx.yaw);
});

test('При выключенном автоповороте остаётся ручное управление с выбранной скоростью',()=>{
    for(const map of [false,true])for(const speed of [.7,1.4]){
        const ctx=scene(.5,map);
        Object.assign(ctx.cameraPrefs,{speed,follow:false});
        const cam=ctx.followCamera;
        for(let i=0;i<180;i++)assert.equal(cam.update(.5,-.02,.04,1/60,false),.5);
        gesture(ctx,map?[[100,150,-100,0],[100,250,-100,0]]:[[100,150,-100,0]]);
        assert.ok(Math.abs((map?ctx.mapAngle:ctx.yaw)-(.5+.5*speed))<1e-10);
    }
});

test('Настройки восстанавливаются локально и работают при недоступном хранилище',()=>{
    const ctx=scene(0);
    const speed={value:'normal'},follow={checked:true};
    ctx.document.querySelector=id=>({'#camera-speed':speed,'#camera-follow':follow})[id];
    const values=new Map();
    ctx.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
    const prefs=ctx.bindCameraSettings();
    assert.equal(prefs.speed,1);
    assert.equal(prefs.follow,true);
    speed.value='slow';speed.onchange();
    follow.checked=false;follow.onchange();
    assert.equal(prefs.speed,.7);
    assert.equal(prefs.follow,false);
    speed.value='normal';follow.checked=true;
    ctx.bindCameraSettings();
    assert.equal(speed.value,'slow');
    assert.equal(follow.checked,false);
    ctx.localStorage=null;
    const temporary=ctx.bindCameraSettings();
    speed.value='fast';speed.onchange();
    assert.equal(temporary.speed,1.4);
});

test('Щипок не завершает стройку и не поворачивает камеру с заброшенной удочкой',()=>{
    const ctx=scene(0);
    let cancelled=0;
    ctx.freeCam=true;
    ctx.fieldPoint=()=>({});
    ctx.movePlotBadge=()=>{};
    ctx.panBy=()=>{};
    Object.assign(ctx.garden,{enabled:true,begin(){this.selection=true;},cancel(){this.selection=false;cancelled++;},abort(){this.cancel();}});
    pointer(ctx,'down',1,100,200);
    pointer(ctx,'down',2,200,200);
    pointer(ctx,'up',1,100,200);
    pointer(ctx,'move',2,220,200);
    pointer(ctx,'up',2,220,200);
    assert.equal(cancelled,1);
    assert.equal(ctx.yaw,0);
    ctx.freeCam=ctx.garden.enabled=false;
    ctx.fishing.cast={};
    gesture(ctx,[[120,120,60,30],[180,120,120,30]]);
    assert.equal(ctx.yaw,0);
    assert.equal(ctx.pitch,.58);
    assert.equal(ctx.scale(),.5);
});

// The first touch is next to a grid edge. A one-pixel movement changes the
// projected cell, but should not change the purchase or the bed selection.
function plotScene(map){
    const ctx=scene(0,map),log=[];
    const hit=e=>e.clientY<0?null:{x:(e.clientX-100)/10+.49,z:(e.clientY-120)/10};
    Object.assign(ctx,{fieldPoint:hit,plotPoint:hit,freeCam:!map,panBy(){},movePlotBadge(){}});
    Object.assign(ctx.garden,{
        enabled:true,
        begin(p){if(!p||p.x<0)return false;this.selection={};log.push(['down',p.x]);return true;},
        drag(p){log.push(['drag',p?.x]);},
        finish(p){log.push(['up',p?.x]);this.selection=null;},
        cancel(){log.push(['cancel']);this.selection=null;},
        abort(){this.cancel();}
    });
    return {ctx,log};
}

for(const map of [false,true]){
    const mode=map?'2D':'3D';
    test(mode+' · дрожание при выделении оставляет исходную клетку и не рисует мазок',()=>{
        const {ctx,log}=plotScene(map);
        pointer(ctx,'down',1,100,120);
        for(const x of [101,99,103,102,106,104])pointer(ctx,'move',1,x,122);
        pointer(ctx,'up',1,106,122);
        assert.deepEqual(log,[['down',.49],['up',.49]]);
    });

    test(mode+' · протяжка от семи пикселей учитывает и быстрое отпускание без move',()=>{
        const {ctx,log}=plotScene(map);
        pointer(ctx,'down',1,100,120);
        pointer(ctx,'move',1,107,120);
        pointer(ctx,'move',1,102,120);
        pointer(ctx,'up',1,103,120);
        pointer(ctx,'down',2,100,120);
        pointer(ctx,'up',2,115,120);
        assert.deepEqual(log,[['down',.49],['drag',1.19],['drag',.69],['up',.79],['down',.49],['up',1.99]]);
    });

    test(mode+' · отпускание вне земли и прерванное касание снимают только начатое выделение',()=>{
        for(const end of ['up','cancel','lost','hidden','pinch']){
            const {ctx,log}=plotScene(map);
            pointer(ctx,'down',1,100,120);
            pointer(ctx,'move',1,120,120);
            if(end==='lost')ctx.canvas.onlostpointercapture({pointerId:1});
            else if(end==='hidden'){
                ctx.document.hidden=true;
                for(const f of ctx.handlers.visibilitychange)f();
            }else if(end==='pinch'){
                pointer(ctx,'down',2,200,120);pointer(ctx,'up',2,200,120);
            }else pointer(ctx,end,1,125,-1);
            pointer(ctx,'up',1,130,120);
            assert.deepEqual(log,[['down',.49],['drag',2.49],['cancel']],end);
            assert.equal(ctx.touching(),false);
        }
    });

    test(mode+' · отказ в начале жеста сохраняет прежний выбор, даже если палец вернули на участок',()=>{
        const {ctx,log}=plotScene(map),prior={awaitingCorner:true};
        ctx.garden.selection=prior;
        for(const end of ['up','cancel']){
            pointer(ctx,'down',1,85,120);
            pointer(ctx,'move',1,120,120);
            pointer(ctx,end,1,120,120);
            assert.equal(ctx.garden.selection,prior);
            assert.deepEqual(log,[]);
        }
        pointer(ctx,'down',1,100,120);
        pointer(ctx,'up',1,100,120);
        assert.deepEqual(log,[['down',.49],['up',.49]]);
    });
}

test('Потерянный палец не изменяет выделение, начатое позже',()=>{
    for(const map of [true,false])for(const end of ['up','cancel']){
        const {ctx,log}=plotScene(map),next={};
        pointer(ctx,'down',1,100,120);
        ctx.garden.selection=next;
        pointer(ctx,'move',1,120,120);
        pointer(ctx,end,1,120,120);
        assert.equal(ctx.garden.selection,next);
        assert.deepEqual(log,[['down',.49]]);
    }
});

test('Панорамирование в стройке и обычный тап на карте не становятся выделением',()=>{
    const camera=plotScene(false),moves=[];
    camera.ctx.camPan=true;
    camera.ctx.panBy=(dx,dy)=>moves.push([dx,dy]);
    gesture(camera.ctx,[[100,120,5,2]]);
    assert.deepEqual(camera.log,[]);assert.deepEqual(moves,[[5,2]]);
    const {ctx,log}=plotScene(true),taps=[];
    ctx.garden.enabled=false;
    Object.assign(ctx,{performance,overview:[],earth:{pileAt:()=>null,treeAt:()=>null},
        mapPoint:ctx.plotPoint,world:{},surveyHeight:()=>8,riverLevel:1,life:{open:p=>taps.push(p.x)}});
    gesture(ctx,[[100,120,8,0]]);
    gesture(ctx,[[100,120,9,0]]);
    assert.deepEqual(log,[]);assert.deepEqual(taps,[1.29]);
});
