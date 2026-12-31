'use strict';
const host = document.querySelector('#scene');
const statusBox = document.querySelector('#status');
const pad = document.querySelector('#pad');
const stick = pad.querySelector('i');
const hint = document.querySelector('#hint');
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// Milestones reflect the startup work already reached, not elapsed time. The last
// step (building the picture) is the longest one, so it gets half of the path.
function loadingStep(percent,label){
    if(statusBox.querySelector('button'))return;
    statusBox.style.setProperty('--loaded',percent+'%');
    document.querySelector('#load-stage').textContent=label;
}
function finishLoading(){
    // A nonessential script may have failed while the game still drew its first frame.
    document.getElementById('retry-load')?.remove();
    statusBox.style.setProperty('--run','.35s');
    statusBox.style.setProperty('--loaded','100%');
    if(!statusBox.animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches){
        statusBox.hidden=true;
        return;
    }
    // Щенок успевает добежать до домика, и картинка тает.
    const fade=statusBox.animate([{opacity:1},{opacity:1,offset:.5},{opacity:0}],{duration:700,easing:'ease-out'});
    fade.onfinish=()=>{if(!statusBox.querySelector('button'))statusBox.hidden=true;};
}

async function getAsset(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Не удалось загрузить ' + url);
    return response;
}

function geometry(buffer) {
    const [count, indices] = new Uint32Array(buffer, 0, 2);
    const stride = 8;
    const packed = new THREE.InterleavedBuffer(new Float32Array(buffer, 8, count * stride), stride);
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.InterleavedBufferAttribute(packed, 3, 0));
    mesh.setAttribute('normal', new THREE.InterleavedBufferAttribute(packed, 3, 3));
    mesh.setAttribute('uv', new THREE.InterleavedBufferAttribute(packed, 2, 6));
    mesh.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, 8 + count * stride * 4, indices), 1));
    return mesh;
}

// Input is a direction plus stick pressure; velocity is in metres per second.
function residentMotion(){
    let vx=0,vz=0,travel=0,released=0,boost=0;
    function stop(){vx=vz=travel=released=boost=0;}
    function update(dx,dz,remaining,depth,dt,slopeAt,sprint=false){
        const length=Math.hypot(dx,dz),pressure=Math.min(1,length);
        const swim=clamp((depth-.68)/.57,0,1),waterDrag=1+.72*Math.min(.8,Math.max(0,depth));
        const ride=globalThis.walkRide?.gait?.();
        const walk=ride?ride.walk:1.65,run=ride?ride.run:4.85;
        const effort=remaining===null?clamp((pressure-.55)/.45,0,1):clamp((remaining-1)/4,0,1);
        // Коньки и ролики в парке (season-park.js): скольжение вместо шага.
        if(globalThis.IceSkates?.on&&!ride&&remaining===null){
            const s=globalThis.IceSkates.glide(vx,vz,dx,dz,dt);vx=s.vx;vz=s.vz;return s;
        }
        const ux=dx/(length||1),uz=dz/(length||1);
        function targetSpeed(time){
            const dry=walk+(run-walk+2.15*boost)*effort*clamp((time-.28)/.85,0,1);
            return pressure*(dry/waterDrag*(1-swim)+2.55*swim);
        }
        if(pressure<.04)travel=0;
        if(!ride&&remaining===null){
            // Change the velocity vector directly. Normalising a blend of opposite
            // headings could make a reversal oscillate forever at low speed.
            const moving=pressure>=.04;
            if(!moving&&!vx&&!vz)return {vx:0,vz:0,speed:0};
            // Integrate acceleration in short intervals. The collision solver needs
            // mean velocity for this frame, the next input needs its end velocity.
            const n=Math.max(1,Math.ceil(dt*120-1e-7)),h=dt/n;
            let sumX=0,sumZ=0;
            for(let i=0;i<n;i++){
                // Быстрый бег набирает и сбрасывает ход плавно (sprint.js).
                boost=clamp(boost+(sprint?h/.6:-h/.45),0,1);
                const wanted=moving?targetSpeed(travel+h*.5):0;
                if(moving)travel+=h;
                const speed=Math.hypot(vx,vz),along=vx*ux+vz*uz;
                // A short stop near an edge, a continuous arc through a turn.
                let rate=wanted<speed?24:16;
                if(!moving)rate=60;
                else if(along<0)rate=40;
                else if(along<speed*.94)rate=48;
                const dxv=wanted*ux-vx,dzv=wanted*uz-vz;
                const change=Math.hypot(dxv,dzv),k=change?Math.min(1,rate*h/change):0;
                sumX+=vx+dxv*k*.5;sumZ+=vz+dzv*k*.5;
                vx+=dxv*k;vz+=dzv*k;
            }
            return {vx:sumX/n,vz:sumZ/n,speed:Math.hypot(sumX,sumZ)/n};
        }
        if(pressure>=.04)travel+=dt;
        const wanted=targetSpeed(travel),tx=ux*wanted,tz=uz*wanted;
        if(ride && remaining===null){
            const previous=Math.hypot(vx,vz);
            if(globalThis.walkRide.braking){
                const speed=Math.max(0,previous-9*dt);
                const ratio=previous>0?speed/previous:0;
                vx*=ratio;vz*=ratio;travel=0;
                return {vx,vz,speed};
            }
            const heading=previous>.001?Math.atan2(vx,vz):Math.atan2(dx,dz);
            const turn=Math.atan2(dx,dz)-heading;
            const angle=Math.atan2(Math.sin(turn),Math.cos(turn));
            const reversing=pressure>=.04 && Math.abs(angle)>2.25 && previous>.4;
            const limit=ride.turnRate*dt/(1+previous*.16);
            const yaw=heading+(pressure>=.04?clamp(angle,-limit,limit):0);
            const grade=slopeAt?clamp(slopeAt(Math.sin(yaw),Math.cos(yaw)),-1,1):0;
            const gravity=-7.4*grade/Math.hypot(1,grade);
            const rolling=.34*ride.drag+.042*previous*previous;
            const coast=gravity-rolling;
            let change;
            released=pressure<.04?released+dt:0;
            if(reversing)change=-6.5;
            else if(pressure<.04){
                // Отпустил джойстик: полсекунды накат, дальше ездок сам мягко
                // притормаживает, в том числе под горку. Иначе уносит вниз.
                const hold=clamp((released-.5)/.9,0,1);
                change=(previous>.08?coast:-rolling)*(1-hold)-(2.4+rolling)*hold;
            }
            else{
                const effort=ride.acceleration+Math.min(0,gravity)*.78;
                const demand=(wanted-previous)/Math.max(dt,.001);
                change=Math.max(coast,Math.min(effort,demand));
                // Самая лёгкая передача: в крутую горку едем медленно, но не стоим.
                if(previous<1.5*pressure)change=Math.max(change,1.8);
            }
            const speed=clamp(previous+change*dt,0,Math.max(previous-3*dt,ride.run*1.32));
            vx=Math.sin(yaw)*speed;vz=Math.cos(yaw)*speed;
            return {vx,vz,speed,driving:!reversing&&pressure>=.04&&change>coast+.001};
        }
        const diff=Math.hypot(tx-vx,tz-vz);
        const acceleration=pressure<.04?14:swim>.5?4.4:6.2;
        const factor=diff?Math.min(1,dt*acceleration/diff):1;
        vx+=(tx-vx)*factor;vz+=(tz-vz)*factor;
        return {vx,vz,speed:Math.hypot(vx,vz)};
    }
    function slide(x,z){
        const speed=Math.hypot(vx,vz),distance=Math.hypot(x,z);
        if(distance<1e-6||!speed)return stop();
        const kept=clamp((vx*x+vz*z)/(speed*distance),0,1);
        if(kept<.42)return stop();
        vx=x/distance*speed*kept;vz=z/distance*speed*kept;
    }
    return {update,stop,slide};
}

function typingInControl(e){
    return e.target?.isContentEditable||e.target?.closest?.('input,textarea,select,dialog[open]');
}

function bindWalkKeys(keys,onMove,onInterrupt,blocked=()=>false){
    const directions=new Set(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
    window.addEventListener('keydown',e=>{
        if(e.repeat||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||typingInControl(e)||blocked(e))return;
        const movement=directions.has(e.code);
        if(!movement&&e.code!=='ShiftLeft'&&e.code!=='ShiftRight')return;
        if(globalThis.FishingGame?.open_||document.querySelector('dialog[open]'))return;
        if(movement&&!keys.has(e.code))onMove();
        keys.add(e.code);
    });
    window.addEventListener('keyup',e=>keys.delete(e.code),true);
    window.addEventListener('focusin',e=>{if(typingInControl(e))onInterrupt();});
    onWalkInterrupt(onInterrupt);
}

function bindWalkStick(onStart,onStop){
    const axes={right:0,forward:0,sprint:false,release,cancel:release,get active(){return pointer!==null;}};
    let pointer=null,kind='',centerX=0,centerY=0,radius=1,edge=1;
    function rest(cancel=true){
        const moving=axes.right!==0||axes.forward!==0;
        axes.right=axes.forward=0;axes.sprint=false;stick.style.transform='';
        if(moving)onStop(cancel);
    }
    function move(e){
        if(e.pointerId!==pointer)return;
        if(kind==='mouse'&&e.buttons===0){release();return;}
        const x=(e.clientX-centerX)/radius,y=(centerY-e.clientY)/radius;
        const distance=Math.hypot(x,y);
        const dead=Math.min(.35,4/radius),pressure=clamp((distance-dead)/(1-dead),0,1);
        if(pressure<.04){rest();return;}
        if(!axes.right&&!axes.forward)onStart();
        axes.right=x/distance*pressure;axes.forward=y/distance*pressure;
        // Палец ушёл далеко за край круга: быстрый бег. Обратный порог ближе, чтобы палец не дрожал на границе.
        axes.sprint=distance*radius>edge*(axes.sprint?1.12:1.35);
        const reach=axes.sprint?edge*.92:radius;
        stick.style.transform='translate('+axes.right*reach+'px,'+(-axes.forward*reach)+'px)';
    }
    function release(cancel=true){
        if(pointer===null)return;
        const id=pointer;
        pointer=null;kind='';
        rest(cancel);
        try{if(pad.hasPointerCapture?.(id))pad.releasePointerCapture(id);}
        catch{/* The browser already discarded this pointer. */}
    }
    function finish(e){if(e.pointerId===pointer)release(false);}
    function interrupt(e){if(e.pointerId===pointer)release();}
    pad.onpointerdown=e=>{
        if(pointer!==null||e.button!==0)return;
        const r=pad.getBoundingClientRect();
        centerX=r.left+r.width/2;centerY=r.top+r.height/2;
        radius=Math.max(1,(Math.min(r.width,r.height)-stick.offsetWidth)/2);
        edge=Math.max(radius,Math.min(r.width,r.height)/2);
        // A system gesture can retire the pointer before this callback runs.
        // Only claim it once capture succeeds.
        try{pad.setPointerCapture(e.pointerId);}catch{return;}
        e.preventDefault?.();
        pointer=e.pointerId;kind=e.pointerType;move(e);
    };
    pad.onpointermove=move;
    pad.onpointerup=finish;
    pad.onpointercancel=pad.onlostpointercapture=interrupt;
    // End the owning gesture even when the pad was hidden or the event retargeted.
    window.addEventListener('pointerup',finish,true);
    window.addEventListener('pointercancel',interrupt,true);
    window.addEventListener('pointerdown',e=>{
        if(pointer!==null&&e.pointerType===kind&&(e.isPrimary||e.pointerId===pointer))release();
    },true);
    // Touch.identifier and PointerEvent.pointerId are unrelated. targetTouches
    // still belongs to the surface where the finger started, even after a drag.
    function touchEnd(e){
        if(kind==='touch'&&(!e.touches.length||(e.target===pad&&!e.targetTouches.length)))release(e.type!=='touchend');
    }
    for(const event of ['touchend','touchcancel'])window.addEventListener(event,touchEnd,{capture:true,passive:true});
    onWalkInterrupt(release);
    return axes;
}

function onWalkInterrupt(reset){
    for(const event of ['blur','pagehide','orientationchange'])window.addEventListener(event,reset);
    window.screen?.orientation?.addEventListener?.('change',reset);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});
}

// Some cards hide the stick while another finger is still holding it.
// Check only on manual input and avoid layout reads in the animation loop.
const walkPanelIds=['hero-panel','goals-panel','cell-actions','skills-panel','economy-panel',
    'animal-panel','pet-panel','farm-panel','kid-card'];
function walkPanelOpen(){
    if(document.getElementById('life-menu')?.open||document.getElementById('object-acts'))return true;
    for(const id of walkPanelIds)if(document.getElementById(id)?.hidden===false)return true;
    const dialogs=document.getElementsByTagName('dialog');
    for(let i=0;i<dialogs.length;i++)if(dialogs[i].open)return true;
    return false;
}

// A factor below one moves the lens closer. Both renderers expose the same controls.
function bindZoom(canvas,change){
    canvas.addEventListener('wheel',e=>{
        e.preventDefault();
        const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1);
        change(Math.exp(clamp(pixels*.0015,-.7,.7)),e);
    },{passive:false});
    document.querySelector('#zoom-in').onclick=()=>change(1/1.2);
    document.querySelector('#zoom-out').onclick=()=>change(1.2);
}

// Настройки устройства общие для обоих видов. Сохранение мира не меняем.
function bindCameraSettings(){
    const speed=document.querySelector('#camera-speed'),follow=document.querySelector('#camera-follow');
    const key='riverside.camera.v1',rates={slow:.7,normal:1,fast:1.4};
    try{
        const saved=JSON.parse(localStorage.getItem(key));
        if(typeof rates[saved?.speed]==='number')speed.value=saved.speed;
        follow.checked=saved?.follow!==false;
    }catch{} // Настройки доступны и при запрете хранилища.
    const prefs={speed:rates[speed.value],follow:follow.checked};
    speed.onchange=follow.onchange=()=>{
        prefs.speed=rates[speed.value];
        prefs.follow=follow.checked;
        try{localStorage.setItem(key,JSON.stringify({speed:speed.value,follow:prefs.follow}));}catch{}
    };
    return prefs;
}

function movePlotBadge(e){
    const badge=document.querySelector('#plot-size');
    badge.style.left=clamp(e.clientX+12,8,host.clientWidth-8-(badge.offsetWidth||70))+'px';
    badge.style.top=clamp(e.clientY-50,8,host.clientHeight-8-(badge.offsetHeight||28))+'px';
    // T3 №10: не залезать под кнопки камеры стройки справа — тогда плашка встаёт слева от пальца
    const cam=document.querySelector('#build-camera'),r=cam&&!cam.hidden&&cam.getBoundingClientRect();
    if(r&&r.width){
        const w=badge.offsetWidth||70,h=badge.offsetHeight||28,x=parseFloat(badge.style.left),y=parseFloat(badge.style.top);
        // на телефоне кнопки камеры — ряд во всю ширину под монетами: плашка встаёт под ним, а не прячется за ним
        if(r.width>host.clientWidth*.6){if(y<r.bottom+6)badge.style.top=r.bottom+6+'px';}
        else if(x+w>r.left-6&&x<r.right&&y+h>r.top&&y<r.bottom+6)badge.style.left=Math.max(8,Math.min(e.clientX-12-w,r.left-6-w))+'px';
    }
}

// В обоих видах положительный угол направляет взгляд влево.
// Меняем знак только у смещения по экрану, сохраняя вращение двух пальцев.
function swipeTurn(dx,twist=0){
    return twist-dx*.005;
}

// Keep the steering axes fixed for a continuous walk. Otherwise a sideways
// stick would steer in circles as the camera turned toward the character.
// Дом целиком между верхними кнопками и нижним меню: на сколько отъехать и на сколько поднять картинку.
// Точка, вокруг которой крутится камера, остаётся в середине дома: по ней игра узнаёт, какой дом строят.
function fitBuildView(THREE,camera,{box,focus,yaw,pitch,top,bottom,side,w,h,min=1.3,max=3.4}){
    const shot=new THREE.PerspectiveCamera(camera.fov,w/h,.1,500),p=new THREE.Vector3();
    let zoom=min,lift=0;
    for(;;zoom=Math.min(max,zoom*1.05)){
        const d=9*zoom,flat=d*Math.cos(pitch);
        shot.position.set(focus.x-Math.sin(yaw)*flat,focus.y+1.35+d*Math.sin(pitch),focus.z-Math.cos(yaw)*flat);
        shot.lookAt(focus.x,focus.y+.6,focus.z);shot.updateMatrixWorld();
        let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,behind=false;
        for(let i=0;i<8;i++){
            p.set(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z).project(shot);
            const x=(p.x+1)/2*w,y=(1-p.y)/2*h;behind||=p.z>1;
            x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
        }
        lift=(y0+y1)/2-(top+h-bottom)/2;
        if(zoom>=max||!behind&&y1-y0<=h-top-bottom&&x0>=side&&x1<=w-side)break;
    }
    return {zoom,lift:clamp(lift,-h*.4,h*.4)};
}
function walkingCamera(prefs){
    let basis=null,delay=0;
    function hold(turn=0){if(basis!==null)basis+=turn;delay=1.1;}
    function pause(){basis=null;hold();}
    function update(yaw,stepX,stepZ,dt,touching){
        const distance=Math.hypot(stepX,stepZ);
        if(distance<=dt*.12)basis=null;
        if(touching)hold();
        if(delay>0){delay=Math.max(0,delay-dt);return yaw;}
        if(!prefs.follow||distance<=dt*.12)return yaw;
        basis??=yaw;
        // The sideways component is continuous even directly behind the camera.
        const side=(stepX*Math.cos(basis)-stepZ*Math.sin(basis))/distance;
        const target=basis+.40*side;
        return yaw+(target-yaw)*(-Math.expm1(-dt*1.45));
    }
    return {update,pause,hold,heading:yaw=>basis??yaw};
}

// Гора, холм или край карьера между камерой и жителем (даже когда сама камера
// над землёй): поднимаем её по дуге, сохраняя азимут и расстояние, как «пружинная
// рука» камеры в обычных играх. Вверх сразу, чтобы не смотреть сквозь землю.
function quarryCamera(ground){
    let slope=0;
    return (eye,focus,aimY,dt,active)=>{
        if(!active){slope=0;return;}
        const dx=eye.x-focus.x,dz=eye.z-focus.z,dy=eye.y-aimY;
        const span=Math.hypot(dx,dz);
        if(span<.01)return;
        // Две пробы на ячейку 0,5 м. Вверх сразу, обратно плавно.
        const n=Math.ceil(span/.25);
        slope*=Math.exp(-5*dt);
        for(let i=1;i<=n;i++){
            const t=i/n;
            const y=ground(focus.x+dx*t,focus.z+dz*t);
            slope=Math.max(slope,(y+.55-aimY)/(span*t));
        }
        if(slope*span<=dy)return;
        const reach=Math.hypot(span,dy)/Math.sqrt(1+slope*slope);
        eye.x=focus.x+dx*reach/span;
        eye.z=focus.z+dz*reach/span;
        eye.y=aimY+reach*slope;
    };
}

// Камера как в играх от третьего лица (GTA): пока житель идёт, камера плавно
// заходит ему за спину. Боком (стрейф) и к камере она не крутится, чтобы не
// «гоняться» за жителем. После свайпа ждёт немного и только потом подстраивается.
// Чем быстрее движение (бег, велосипед), тем охотнее поворот.
function chaseCamera(prefs){
    // Freeze the control axes for one uninterrupted stride. Feeding the
    // automatic yaw back into a held diagonal stick steers in a circle.
    let delay=0,lean=0,basis=null;
    // Удержание обзора не меняет курс. Сворачиваем только на угол самого свайпа.
    function hold(turn=0){if(basis!==null)basis+=turn;delay=1.4;lean=0;}
    function pause(){basis=null;hold();}
    function update(yaw,stepX,stepZ,dt,touching){
        const distance=Math.hypot(stepX,stepZ),speed=dt?distance/dt:0;
        if(speed<=.3)basis=null;
        if(touching)hold();
        if(delay>0){delay=Math.max(0,delay-dt);return yaw;}
        if(!prefs.follow)return yaw;
        // Плавно включаемся: стоит — 0, идёт — до 1 за ~0.6 с.
        lean+=((speed>.3?1:0)-lean)*(-Math.expm1(-dt*(speed>.3?1.8:6)));
        if(speed<=.3)return yaw;
        basis??=yaw;
        const forward=stepX*Math.sin(basis)+stepZ*Math.cos(basis);
        const side=stepX*Math.cos(basis)-stepZ*Math.sin(basis);
        const facing=clamp(forward/distance,0,1);
        const target=basis+clamp(Math.atan2(side,forward),-.40,.40);
        const rate=.9*facing*lean*Math.min(1.6,.55+speed/3.2);
        return yaw+(target-yaw)*(-Math.expm1(-dt*rate));
    }
    return {update,pause,hold,heading:yaw=>basis??yaw};
}

// Once two contacts meet, the whole gesture belongs to the camera until
// every finger lifts. Releasing the first finger must never commit a plot.
function bindScenePointers(canvas, single, orbit){
    const contacts=new Map();
    canvas.oncontextmenu=e=>e.preventDefault();
    let cameraGesture=false,pairStart=null;
    function pair(){
        const [a,b]=contacts.values();
        const dx=b.x-a.x,dy=b.y-a.y;
        return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,angle:Math.atan2(dy,dx),span:Math.hypot(dx,dy)};
    }
    // Два pointermove приходят по очереди. Применяем общий жест раз за кадр,
    // иначе промежуточное расстояние между пальцами сдвигает зум у предела.
    function flushPair(){
        if(!pairStart)return;
        const before=pairStart,after=pair(),angle=after.angle-before.angle;
        pairStart=null;
        const separated=Math.min(before.span,after.span)>14;
        const twist=separated?Math.atan2(Math.sin(angle),Math.cos(angle)):0;
        orbit(after.x-before.x,after.y-before.y,twist,separated?after.span/before.span:1);
    }
    canvas.onpointerdown=e=>{
        if(contacts.has(e.pointerId))return;
        flushPair();
        try{canvas.setPointerCapture(e.pointerId);}catch{return;}
        contacts.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if(contacts.size===1&&!cameraGesture)single.down(e);
        else if(!cameraGesture){cameraGesture=true;single.cancel();}
    };
    canvas.onpointermove=e=>{
        const point=contacts.get(e.pointerId);
        if(!point)return;
        if(contacts.size>=2)pairStart??=pair();
        const dx=e.clientX-point.x,dy=e.clientY-point.y;
        point.x=e.clientX;point.y=e.clientY;
        if(!cameraGesture){single.move(e);return;}
        // Оставшийся после щипка палец продолжает обзор без нового касания мира.
        if(contacts.size===1)orbit(dx,dy,0,1);
    };
    function finish(e,cancelled){
        if(!contacts.has(e.pointerId))return;
        if(cancelled)pairStart=null;else flushPair();
        contacts.delete(e.pointerId);
        if(!cameraGesture){
            if(cancelled)single.cancel();else single.up(e);
        }
        if(!contacts.size)cameraGesture=false;
    }
    canvas.onpointerup=e=>finish(e,false);
    canvas.onpointercancel=canvas.onlostpointercapture=e=>finish(e,true);
    function cancelAll(){
        single.cancel();
        contacts.clear();cameraGesture=false;pairStart=null;
    }
    onWalkInterrupt(cancelAll);
    function touching(){flushPair();return contacts.size>0;}
    touching.cancel=cancelAll;
    return touching;
}

// Step through the cells crossed by the ray, and test only the triangles in
// each cell. Border picks use the same displaced geometry that is on screen.
const plotGroundPoint=(()=>{
    let a,b,c,hit;
    return (ray,world,land)=>{
        if(!a){a=new THREE.Vector3();b=new THREE.Vector3();c=new THREE.Vector3();hit=new THREE.Vector3();}
        const {origin:o,direction:d}=ray,w=world.width-1,h=world.depth-1;
        const x0=world.x-.5,z0=world.z-.5;
        let enter=0,exit=175;
        for(const [pos,dir,min,max] of [[o.x,d.x,x0,x0+w],[o.z,d.z,z0,z0+h]]){
            if(Math.abs(dir)<1e-8){if(pos<min||pos>max)return null;continue;}
            const t1=(min-pos)/dir,t2=(max-pos)/dir;
            enter=Math.max(enter,Math.min(t1,t2));exit=Math.min(exit,Math.max(t1,t2));
        }
        if(exit<enter)return null;
        let i=clamp(Math.floor(o.x+d.x*(enter+.000001)-x0),0,w-1);
        let j=clamp(Math.floor(o.z+d.z*(enter+.000001)-z0),0,h-1);
        const sx=Math.sign(d.x),sz=Math.sign(d.z);
        let tx=sx?(x0+i+(sx>0?1:0)-o.x)/d.x:Infinity;
        let tz=sz?(z0+j+(sz>0?1:0)-o.z)/d.z:Infinity;
        const buffer=land.geometry.attributes.position,index=land.geometry.index.array,offsets=land.userData.cellOffsets;
        while(i>=0&&i<w&&j>=0&&j<h&&enter<=exit){
            const k=j*w+i,first=offsets?offsets[k]:6*k,last=offsets?offsets[k+1]:first+6;
            let distance=Infinity,point=null;
            for(let n=first;n<last;n+=3){
                a.fromBufferAttribute(buffer,index[n]);b.fromBufferAttribute(buffer,index[n+1]);c.fromBufferAttribute(buffer,index[n+2]);
                if(ray.intersectTriangle(a,b,c,true,hit)){
                    const dist=hit.distanceToSquared(o);
                    if(dist<distance&&dist<=exit*exit){point={x:hit.x,z:hit.z};distance=dist;}
                }
            }
            if(point)return point;
            if(tx<tz){i+=sx;enter=tx;tx+=1/Math.abs(d.x);}
            else if(sz){j+=sz;enter=tz;tz+=1/Math.abs(d.z);}
            else break;
        }
        return null;
    };
})();

function mapSources(earth,properties=propertySites(earth.family)){
    return {plan:cityPlan,earth,sites:quarrySites,landmarks:[
        {...litterDump,id:'dump',name:'Свалка',h:1.6,color:'#837563'},...properties
    ]};
}

// Browsers that cannot create a WebGL context can still explore the same map.
async function mapWalk(world,earth,poses) {
    const frozen=!!globalThis.WorldWeather?.winter;
    const retry3D=document.createElement('button');
    retry3D.type='button';retry3D.id='retry-3d';retry3D.textContent='Вернуться в 3D';
    retry3D.onclick=()=>location.replace(location.pathname+location.search);
    document.querySelector('.graphics-control').after(retry3D);
    const field=world.frontier,mapTiles=frontierMap(field,()=>atlas);
    const overlay=createPlotSelection(),ground=(x,z)=>surveyHeight(world,x,z);
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
    host.append(canvas);
    const atlas=new Image(); atlas.src='map-ground.jpg';
    const sprites=new Image(); sprites.src='map-sprites.png';
    const logIcon=new Image();logIcon.src='models/wood-log.webp';
    const axeIcon=new Image();axeIcon.src='models/wood-axe.webp';
    const motion=new Image();motion.src='map-motion.webp';
    // Герой и животные используют разные строки общего листа. Отдельный
    // лист Эмилии нужен только в резервном 2D-режиме и только при её выборе.
    const elina=ResidentChoice.selected==='elina';
    const mapIndex=elina||ResidentChoice.selected==='girl'?0:ResidentChoice.index;
    const elinaRows={0:0,1:1,2:2,40:3,41:4,42:5,43:6,56:7,57:8,64:9,68:10};
    const heroMotion=elina?new Image():motion;
    if(elina){
        const look=PersonLook.mine();
        heroMotion.src=look?.base==='elina'&&look.costume==='rumi'?'models/elina-rumi-map.webp?v=2':'models/elina-map.webp';
    }
    loadingStep(38,'Завантажуємо карту…');
    const [tackle]=await Promise.all([getAsset('map-tackle.json').then(r=>r.json()),sprites.decode(),atlas.decode(),motion.decode(),elina&&heroMotion.decode()]);
    const animalRows={husky:4,horse:5,deer:6,stag:7,fox:8,wolf:9};
    const cycles={idle:0,walk:1,run:2,browse:3};
    let stridePhase=0,swimPhase=0,facing=1;
    const wildlife=createWildlife(world),motionState=residentMotion();
    const gradedMap=document.createElement('canvas');
    gradedMap.width=earth.cols;gradedMap.height=earth.rows;
    const gradedContext=gradedMap.getContext('2d');
    let mapTerrainRevision=-1;
    function drawGrading(){
        if(!earth.graded.size)return;
        if(mapTerrainRevision!==earth.terrainRevision){
            gradedContext.clearRect(0,0,earth.cols,earth.rows);
            for(const k of earth.graded){
                const p=earth.coords(k),amount=Math.abs(earth.gradeOffset(p.x,p.z));
                gradedContext.fillStyle='rgba(175,149,98,'+Math.min(.42,amount*1.8)+')';
                gradedContext.fillRect(k%earth.cols,Math.floor(k/earth.cols),1,1);
            }
            mapTerrainRevision=earth.terrainRevision;
        }
        ctx.drawImage(gradedMap,world.x-.75,world.z-.75,earth.cols*.5,earth.rows*.5);
    }
    const overview=Array.from(world.plants).filter(row=>row[2].startsWith('forest_'));
    let x=-4,z=36,target=null;
    const walkTo=p=>{target=p?[p.x,p.z]:null;if(!p)motionState.stop();hint.hidden=true;return target;};
    const fishing=fishingTrip(world,earth,()=>({x,z}),walkTo,undefined,()=>garden.showPage('angling'));
    const garden=gardenWork(world,earth,poses,()=>({x,z}),walkTo,()=>fishing.interrupt(),overlay,null,null,()=>target);
    const life=lifeHud(earth,garden,p=>{fishing.interrupt();walkTo(p);});
    createQuests(earth,{showPage:p=>garden.showPage(p),openBag:life.openBag});
    hint.textContent='Коснись земли, чтобы выбрать действие, или реки, чтобы рыбачить';
    document.querySelector('#center').onclick=()=>{const m=document.getElementById('life-menu');if(m?.open)m.open=false;x=-4;z=36;scale=mapScale=10.5;mapAngle=0;followCamera.pause();target=null;motionState.stop();garden.cancel();fishing.reset();};
    const soilArt=new Image();soilArt.src='models/soil-turn.webp';
    const bankPlants=bankPlantPatch(world,earth,ground);
    const gardenViews=new Image();gardenViews.src='models/garden-crop-stages.webp';
    const caughtIcons={};
    for(const id of ['salmon','perch','catfish']){
        const icon=new Image();icon.src='models/catch-'+id+'.webp';caughtIcons[id]=icon;
    }
    const harvestIcons={};
    for(const crop of Object.keys(gardenCrops)){
        const image=new Image();image.src=harvestImage(crop);harvestIcons[crop]=image;
    }
    let mapScale=10.5,scale=mapScale,fishScale=17,mapAngle=0;
    const cameraPrefs=bindCameraSettings(),followCamera=walkingCamera(cameraPrefs);
    bindFrontierAtlas(world,()=>({x,z}),(px,pz)=>{
        garden.resumeWalk();document.querySelector('#center').onclick();x=px;z=pz;
    },createWorldAtlas({...mapSources(earth),...savedAtlasSources(world)}));
    const currents=[];
    for(let j=1;j<world.depth-1;j+=2)for(let i=1;i<world.width-1;i+=3){
        const wx=world.x+i,wz=world.z+j;
        if(surveyHeight(world,wx,wz)<riverLevel-.5)currents.push([wx,wz]);
    }
    const input=bindWalkStick(()=>{
        target=null;garden.cancel();fishing.interrupt();hint.hidden=true;
    },motionState.stop);
    let tapStart=null;
    function mapPoint(e){
        const rect=canvas.getBoundingClientRect(),c=Math.cos(mapAngle),s=Math.sin(mapAngle);
        const right=(e.clientX-rect.left-rect.width/2)/scale,up=(rect.top+rect.height/2-e.clientY)/scale;
        return {x:x+c*right-s*up,z:z+s*right+c*up};
    }
    const plotPoint=e=>{
        const p=mapPoint(e);
        return p;
    };
    function mapDown(e){
        tapStart={x:e.clientX,y:e.clientY};
        if(garden.enabled){
            const point=plotPoint(e);
            if(!point||garden.begin(point)===false){tapStart=null;return;}
            tapStart.plot=point;tapStart.selection=garden.selection;
            movePlotBadge(e);
        }
    }
    function mapMove(e){
        if(!tapStart?.plot||!garden.selection||garden.selection!==tapStart.selection)return;
        if(!tapStart.dragging&&Math.hypot(e.clientX-tapStart.x,e.clientY-tapStart.y)<7)return;
        tapStart.dragging=true;
        const point=plotPoint(e);
        if(point){garden.drag(point);movePlotBadge(e);}
    }
    function mapCancel(){
        if(tapStart?.selection&&garden.selection===tapStart.selection)garden.abort();
        tapStart=null;
    }
    function mapUp(e){
        const start=tapStart;tapStart=null;
        if(!start)return;
        if(start.plot){
            if(!garden.selection||garden.selection!==start.selection)return;
            const point=garden.enabled&&plotPoint(e);
            if(!point){garden.cancel();return;}
            const tap=!start.dragging&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<7;
            garden.finish(tap?start.plot:point);return;
        }
        if(garden.enabled||garden.building)return;
        if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>8)return;
        const {x:tx,z:tz}=mapPoint(e);
        const now=performance.now()/1000,f=fishing.cast;
        hint.hidden=true;
        const pile=earth.pileAt(tx,tz);
        if(pile){garden.pickup(pile);return;}
        let tree=null,best=Infinity;
        for(const [px,pz] of overview){
            if(!earth.treeAt(px,pz))continue;
            const d=Math.hypot(tx-px,tz-pz);
            if(d<1.45&&d<best){best=d;tree={x:px,z:pz};}
        }
        const cell={x:Math.round(tx),z:Math.round(tz)};
        if(earth.treeAt(cell.x,cell.z))tree=cell;
        if(garden.axeMode){garden.chop(tree);return;}
        if(tree){life.open(tree,e);return;}
        if(f&&Math.hypot(tx-f.x,tz-f.z)*scale<24)fishing.reel(now);
        else if(surveyHeight(world,tx,tz)<riverLevel){garden.cancel();fishing.tap(tx,tz,now);}
        else life.open({x:tx,z:tz},e);
    }
    function zoomMap(factor){
        if(fishing.cast)fishScale=clamp(fishScale/factor,8,34);
        else mapScale=clamp(mapScale/factor,6,28);
    }
    bindZoom(canvas,zoomMap);
    const sceneTouched=bindScenePointers(canvas,{down:mapDown,move:mapMove,up:mapUp,cancel:mapCancel},(dx,dy,twist,zoom)=>{
        const turn=swipeTurn(dx*cameraPrefs.speed,twist);
        followCamera.hold(turn);mapAngle+=turn;zoomMap(1/zoom);
    });
    const stepSoil=soilFootsteps(earth);
    let last=null;
    function frame(now){
        fieldWind.update(now/1000);
        const dt=last===null?0:clamp((now-last)/1000,0,.15);last=now;
        const touching=sceneTouched();
        scale+=((fishing.cast?fishScale:mapScale)-scale)*(-Math.expm1(-dt*8));
        const steering=followCamera.heading(mapAngle),c=Math.cos(steering),s=Math.sin(steering);
        if(input.active&&(garden.building||globalThis.FishingGame?.open_||walkPanelOpen()))input.release();
        const {right,forward}=input;
        let a=garden.building?0:c*right-s*forward,b=garden.building?0:s*right+c*forward,remaining=null;
        if(target){
            remaining=Math.hypot(target[0]-x,target[1]-z);
            if(remaining<.035){target=null;motionState.stop();}
            else {a=(target[0]-x)/remaining;b=(target[1]-z)/remaining;}
        }
        const waterDepth=frozen?0:riverLevel-surveyHeight(world,x,z);
        const movement=motionState.update(a,b,remaining,waterDepth,dt);
        const step=remaining===null?dt:Math.min(dt,remaining/(movement.speed||1));
        const oldX=x,oldZ=z;
        const next=earth.wallMove(x,z,x+movement.vx*step,z+movement.vz*step);
        const moved=field.home(next.x,next.z)?next:field.collide(next.x,next.z,earth.felled,x,z);
        x=clamp(moved.x,-field.limit,field.limit);z=clamp(moved.z,-field.limit,field.limit);
        if(target&&remaining>.035&&Math.hypot(x-oldX,z-oldZ)<.00001&&Math.hypot(movement.vx,movement.vz)*step>.00001&&earth.walls.size){
            target=null;motionState.stop();garden.skipBlocked();
        }
        mapAngle=followCamera.update(mapAngle,oldX-x,z-oldZ,dt,touching);
        const cosine=Math.cos(mapAngle),sine=Math.sin(mapAngle);
        if(dt>0)stepSoil(x,z,(x-oldX)/dt,(z-oldZ)/dt,dt);
        const w=host.clientWidth,h=host.clientHeight;
        if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
        ctx.fillStyle='#728975';ctx.fillRect(0,0,w,h);
        ctx.save();ctx.translate(w/2,h/2);ctx.rotate(mapAngle);ctx.scale(scale,-scale);ctx.translate(-x,-z);
        const viewW=(Math.abs(cosine)*w+Math.abs(sine)*h)/scale;
        const viewH=(Math.abs(sine)*w+Math.abs(cosine)*h)/scale;
        if(frozen)ctx.filter='grayscale(90%) brightness(145%)';
        mapTiles.draw(ctx,x,z,viewW,viewH);
        ctx.drawImage(atlas,(world.valley||world).x-.5,(world.valley||world).z-.5,(world.valley||world).width-1,(world.valley||world).depth-1);
        if(frozen){
            ctx.filter='none';ctx.fillStyle='rgba(213,235,250,.52)';
            ctx.fillRect(x-viewW,z-viewH,viewW*2,viewH*2);
        }
        drawGrading();
        drawCottageGardenMap(ctx,earth,ground,x,z,viewW,viewH,'ground');
        const digging=garden.action?.kind==='dig'?garden.action:null;
        if(digging&&!earth.bedAt(digging.x,digging.z))
            drawSoilFrame(ctx,soilArt,digging.x,digging.z,spadeSoilAngle(digging),digSoilStage(digging));
        for(const bed of earth.beds.values()){
            if(Math.abs(bed.x-x)>viewW/2+1||Math.abs(bed.z-z)>viewH/2+1)continue;
            ctx.fillStyle='#73523a';ctx.fillRect(bed.x-.51,bed.z-.51,1.02,1.02);
            drawTurnedSoil(ctx,bed,soilArt,digging&&bed.x===digging.x&&bed.z===digging.z?digSoilStage(digging):3);
            if(frozen)continue;
            const shoot=gardenShoot(bed,earth.growth(bed));
            const gathering=garden.action;
            if(gathering?.kind==='harvest'&&!gardenCrops[gathering.crop].regrows&&gathering.x===bed.x&&gathering.z===bed.z&&gathering.time>=.44*gathering.duration)continue;
            const icon=harvestIcons[bed.crop];
            const spec=gardenCrops[bed.crop];
            if(shoot?.view!==undefined&&gardenViews.complete&&gardenViews.naturalWidth){
                const size=shoot.height;
                ctx.save();ctx.translate(bed.x,bed.z);ctx.scale(1,-1);
                const col=spec.regrows?((Math.round(mapAngle/(Math.PI/2))%4)+4)%4:3;
                const sx=(4*(shoot.view%2)+col)*128,sy=Math.floor(shoot.view/2)*128;
                if(spec.regrows)ctx.rotate(-mapAngle);
                const wind=fieldWind.at(bed.x,bed.z);
                ctx.transform(1,0,-.09*(spec.regrows?wind.x*cosine+wind.z*sine:wind.x),1,0,0);
                ctx.drawImage(gardenViews,sx,sy,128,128,-size/2,spec.regrows?-size:-size/2,size,size);ctx.restore();
            }else if(shoot?.stage===2&&icon?.complete&&icon.naturalWidth){
                const size=Math.max(.42,shoot.height+.22);
                ctx.save();ctx.translate(bed.x,bed.z);ctx.scale(1,-1);
                const above=bed.crop==='carrot'?.49:1;
                ctx.drawImage(icon,0,0,icon.naturalWidth,icon.naturalHeight*above,-size*.5,-size*above,size,size*above);ctx.restore();
            }else if(shoot){
                ctx.fillStyle=bed.crop==='wheat'&&shoot.stage===2?'#c39b4a':bed.crop==='lettuce'?'#76a34b':'#507636';
                ctx.beginPath();ctx.ellipse(bed.x,bed.z+shoot.height*.35,shoot.radius,shoot.height*.42+.02,.12,0,Math.PI*2);ctx.fill();
            }
        }
        if(earth.hole){
            const h=earth.hole;ctx.fillStyle='#493121';ctx.beginPath();
            ctx.ellipse(h.x,h.z,.18*h.amount,.14*h.amount,0,0,Math.PI*2);ctx.fill();
        }
        ctx.beginPath();ctx.strokeStyle='rgba(201,239,222,.35)';ctx.lineWidth=.065;
        if(!frozen)for(const [wx,wz] of currents){
            if(Math.abs(wx-x)>viewW/2+2 || Math.abs(wz-z)>viewH/2+2)continue;
            const phase=(now/1900+wx*.37+wz*.22)%1;
            const tz=wz+phase*.78,dx=Math.sin(wx+wz)*.35;
            ctx.moveTo(wx+dx-.42,tz);ctx.quadraticCurveTo(wx+dx,tz+.12,wx+dx+.42,tz+.03);
        }
        ctx.stroke();
        if(!frozen)drawBankFoliage(ctx,bankPlants(x,z,Math.ceil(Math.hypot(w,h)/(2*scale))+2),mapAngle);
        if(logIcon.naturalWidth)for(const pile of earth.piles.values()){
            if(!earth.pileAt(pile.x,pile.z)||Math.abs(pile.x-x)>viewW/2+1||Math.abs(pile.z-z)>viewH/2+1)continue;
            ctx.save();ctx.translate(pile.x,pile.z);ctx.rotate(pile.yaw+.42);ctx.scale(1,-1);
            for(let i=0;i<3;i++)ctx.drawImage(logIcon,-.54+i*.03,-.39+i*.24,1.08-i*.06,.34);
            ctx.restore();
        }
        const visible=[];mapTiles.objects(ctx,visible,earth,x,z,viewW,viewH);
        const kinds=['forest_oak','forest_birch','forest_pine','forest_spruce'];
        for(const [tx,tz,type] of overview){
            if(!earth.felled.has(tx+','+tz)&&Math.abs(tx-x)<viewW/2+6&&Math.abs(tz-z)<viewH/2+8)
                visible.push([tx,tz,kinds.indexOf(type),7.4]);
        }
        garden.update(dt);garden.interact();fishing.update(now/1000);
        wildlife.update(dt,{x,z});
        const pace=movement.speed,run=pace>2.35;
        stridePhase=(stridePhase+dt*(pace>.1?pace/(run?2.14:1.38):.25))%1;
        if(Math.abs(a)>.05)facing=a>0?-1:1;
        const cast=fishing.cast,deep=waterDepth>.91;
        let personRow=mapIndex*4+(pace<=.1?0:run?2:1),phase=stridePhase;
        const extra=40+mapIndex*4;
        if(garden.action){
            personRow=garden.action.kind==='dig'?57+2*mapIndex:64+mapIndex;phase=Math.min(.999,garden.action.time/garden.action.duration);
            if(garden.action.kind==='chop'){personRow=mapIndex*4;phase=.25;}
            if(garden.action.kind==='harvest'||garden.action.kind==='pickup')personRow=68+mapIndex;
            facing=Math.sin(garden.action.yaw)>0?1:-1;
        }else if(cast&&now/1000-cast.time<1.2){
            personRow=56+2*mapIndex;phase=clamp((now/1000-cast.time)/1.2,0,.999);
            if(Math.abs(cast.x-x)>.1)facing=cast.x>x?-1:1;
        }else if(cast){
            personRow=extra+(cast.landing?3:2);
            phase=cast.landing?Math.min(.999,Math.max(0,(now/1000-cast.landing.start)/1.2)):((now/1000-cast.time)/2.6)%1;
            if(Math.abs(cast.x-x)>.1)facing=cast.x>x?-1:1;
        }else if(deep){
            personRow=extra+(pace>.18?0:1);
            phase=swimPhase=(swimPhase+dt*(pace>.18?(.72+.2*pace)/1.45:1/2.2))%1;
        }
        ctx.beginPath();ctx.ellipse(x,z,.55,.36,0,0,Math.PI*2);
        ctx.strokeStyle='#b7f8d6';ctx.lineWidth=.10;ctx.stroke();
        visible.push([x,z,mapIndex?10+mapIndex:4,2.7,personRow,phase,facing,elina]);
        for(const animal of wildlife.animals){
            if(animal.sleeping||animalRows[animal.type]===undefined)continue;
            const row=animalRows[animal.type]*4+(cycles[animal.mood]??0);
            visible.push([animal.x,animal.z,animal.spec.sprite,animal.spec.span,row,animal.phase,Math.sin(animal.yaw)>0?-1:1]);
        }
        visible.sort((a,b)=>b[1]-a[1]);
        for(const [tx,tz,kind,span,row,phase,flip=1,ownSheet] of visible){
            ctx.save();ctx.translate(tx,tz);ctx.scale(flip,-1);
            if(row!==undefined){
                const waterRow=row>=40 && row<56 && (row-40)%4<2,rodRow=row>=40 && row<64 && !waterRow;
                const size=rodRow?1.75*span:span;
                const frameRow=ownSheet?elinaRows[row]:row;
                ctx.drawImage(ownSheet?heroMotion:motion,Math.floor(phase*8)*80,frameRow*80,80,80,
                    -span*(rodRow?1.25:.5),-span*(rodRow?1.60:waterRow?.52:.85),size,size);
                if(tx===x&&tz===z&&garden.action?.kind==='chop'&&axeIcon.naturalWidth){
                    const {lift}=axeStroke(garden.action.time);
                    ctx.save();ctx.translate(-.31,-1.03-.25*lift);ctx.rotate(-1.05+1.85*lift);
                    ctx.drawImage(axeIcon,-.12,-.66,.32,.80);ctx.restore();
                }
            }
            else{
                const wind=fieldWind.at(tx,tz);
                ctx.transform(1,0,-wind.x*.03,1,0,0);
                if(frozen&&kind<2){
                    ctx.strokeStyle='#675445';ctx.lineWidth=.18;ctx.lineCap='round';ctx.beginPath();
                    ctx.moveTo(0,0);ctx.lineTo(0,-span*.69);
                    for(let j=0;j<5;j++){
                        const h=-span*(.27+.075*j);
                        ctx.moveTo(0,h);ctx.lineTo((j%2?1:-1)*span*(.26-.028*j),h-.18*span);
                    }
                    ctx.stroke();
                }else{
                    if(frozen)ctx.filter='grayscale(75%) brightness(155%)';
                    ctx.drawImage(sprites,kind*160,0,160,160,-span*.5,-span*.78,span,span);
                }
            }
            ctx.restore();
        }
        if(!frozen&&surveyHeight(world,x,z)<riverLevel && (a||b)){
            ctx.strokeStyle='#b8f1e6';ctx.lineWidth=.08;ctx.beginPath();
            ctx.ellipse(x,z,.6+(now%950)/950,.32+(now%950)/1800,0,0,Math.PI*2);ctx.stroke();
        }
        if(fishing.cast&&now/1000-fishing.cast.time>=1.2){
            const f=fishing.cast;
            const t=f.landing?clamp((now/1000-f.landing.start)/1.2,0,1):0;
            const [gu,gv,tu,tv]=tackle[ResidentChoice.selected==='girl'?'resident':ResidentChoice.selected][f.landing?'reel':'fish'][Math.floor(phase*8)];
            const handX=x+facing*(gu*1.75-1.25)*2.7,handZ=z+(1.60-gv*1.75)*2.7;
            const tipX=x+facing*(tu*1.75-1.25)*2.7,tipZ=z+(1.60-tv*1.75)*2.7;
            const fx=f.x+(handX-f.x)*t,fz=f.z+(handZ-f.z)*t+.6*Math.sin(t*Math.PI);
            ctx.lineWidth=.055;ctx.beginPath();ctx.moveTo(tipX,tipZ);ctx.lineTo(fx,fz);ctx.strokeStyle='#edf9f0';ctx.stroke();
            ctx.fillStyle='#e65a38';ctx.beginPath();ctx.ellipse(fx,fz,.085,fishing.biting?.09:.14,0,0,Math.PI*2);ctx.fill();
            if(f.landing){
                ctx.save();ctx.translate(fx,fz-.22);ctx.rotate(t*5);
                const image=caughtIcons[f.landing.species];
                if(image?.complete&&image.naturalWidth){
                    ctx.scale(1,-1);ctx.drawImage(image,-.34,-.15,.68,.30);
                }else{
                    ctx.fillStyle='#bec590';ctx.beginPath();ctx.ellipse(0,0,.29,.13,0,0,2*Math.PI);ctx.fill();
                    ctx.beginPath();ctx.moveTo(-.19,0);ctx.lineTo(-.43,.17);ctx.lineTo(-.43,-.17);ctx.fill();
                }ctx.restore();
            }
        }
        const action=garden.action;
        let held=null;
        if(action?.kind==='dig'&&action.volume&&!action.thrown){
            const uv=tackle[ResidentChoice.selected==='girl'?'resident':ResidentChoice.selected].dig[Math.min(7,Math.floor(phase*8))];
            if(uv)held={x:x+facing*(uv[2]*1.75-1.25)*2.7,z:z+(1.60-uv[3]*1.75)*2.7,y:ground(x,z)+.04,volume:action.volume};
        }
        drawClodsOnMap(ctx,garden.flying,held,ground);
        if(action?.kind==='harvest'&&phase>=.44&&phase<.96){
            const uv=tackle[ResidentChoice.selected==='girl'?'resident':ResidentChoice.selected].harvest[Math.min(7,Math.floor(phase*8))];
            const img=harvestIcons[action.crop];
            if(img.complete&&img.naturalWidth){
                const hx=x+facing*(uv[0]-.5)*2.7,hz=z+(.85-uv[1])*2.7;
                ctx.save();ctx.translate(hx,hz);ctx.scale(1,-1);ctx.drawImage(img,-.27,-.29,.54,.56);ctx.restore();
            }
        }
        if(action?.kind==='plant'&&phase>.10&&phase<.73){
            const uv=tackle[ResidentChoice.selected==='girl'?'resident':ResidentChoice.selected].plant[Math.min(7,Math.floor(phase*8))];
            const age=action.seed?action.time-action.seed.time:0,u=clamp(age/.15,0,1);
            const handX=x+facing*(uv[0]-.5)*2.7,handZ=z+(.85-uv[1])*2.7;
            ctx.fillStyle='#e8bc68';ctx.beginPath();ctx.ellipse(handX+(action.x-handX)*u,handZ+(action.z-handZ)*u,.043,.064,.4,0,Math.PI*2);ctx.fill();
        }
        drawCottageGardenMap(ctx,earth,ground,x,z,viewW,viewH,'plants');
        overlay.drawMap(ctx);
        fishing.positionReward(w/2,h/2-2.1*scale,now/1000);
        ctx.restore();
        life.update(now,{x,z},(b,height)=>({x:w/2+((b.x-x)*cosine+(b.z-z)*sine)*scale,y:h/2+((b.x-x)*sine-(b.z-z)*cosine)*scale-(height?height*scale:7)}),fishing);
        requestAnimationFrame(frame);
    }
    frame(await new Promise(requestAnimationFrame));
    finishLoading();
}

// Картинки земли и леса, нужные для первого кадра.
const startTextures=['soil-detail-snow.webp','models/river-sand.webp','ground.jpg','models/soil-turn.webp',
    'models/ground-forest.webp','models/ground-dirt.webp',lawnPictures(mobileGraphics()).grass,'models/ground-soil.webp',
    'models/ground-gravel.webp',lawnPictures(mobileGraphics()).relief,'models/ground-soil-relief.webp',
    'models/forest-oak.webp','models/forest-pine-bough.webp','models/forest-spruce-bough.webp','models/forest-birch.webp',
    'models/wild-plants.webp','map-sprites.png'];
// Пока игрок вводит ник и выбирает жителя, уже скачиваем картинки земли и леса:
// после «Начать игру» они берутся из памяти браузера, и ждать почти не надо.
function warmStart(){
    try{
        for(const url of startTextures){const img=new Image();img.crossOrigin='anonymous';img.src=url;}
        // Модель жителя качаем заранее только если игрок уже выбирал его раньше (обычно выберет снова).
        let saved=null;try{saved=localStorage.getItem('riverside.resident');}catch{}
        if(saved&&saved===ResidentChoice.selected)new THREE.FileLoader().setResponseType('arraybuffer').load(PersonLook.modelPath(saved,PersonLook.mine()),()=>{},undefined,()=>{});
    }catch{}
}
async function play() {
    warmStart();
    const chosen=await ResidentChoice.choose();
    // Свой район домов (hood.js) нужен до мира: в гостях строится усадьба друга, а не своя.
    await globalThis.HomeHood?.start(typeof Account!=='undefined'?Account:null);
    // Кем играем — для мини-игр (рыбалка берёт ту же модель и внешность).
    globalThis.walkHero={model:chosen,look:()=>{const l=typeof PersonLook!=='undefined'&&PersonLook.mine();return l&&l.base===chosen?l:null;}};
    loadingStep(14,'Загружаем участок…');window.walkDiagnostics?.mark?.(0);
    const world = await (await getAsset('valley.json')).json();
    shapeMeadow(world);
    // Пологие берега реки (river.js) — до площадок, чтобы они считались по новым берегам.
    softenBanks(world);
    // Площадки под дома на участках игроков (homestead.js): плавно, но не идеально ровно.
    if(typeof shapeHomePlots==='function')shapeHomePlots(world);
    // Дороги у края долины лежат на ровном, а не на склоне (city.js).
    // Там же заезды к участкам (plot-drives.js): земля под ними одна и та же у старых и новых игроков.
    if(typeof cityPlan!=='undefined')cityPlan.levelHomeRoads(world);
    // Кто живёт в районе, тому к долине добавляется его усадьба: там тоже можно строить (homestead.js).
    if(typeof expandHomeWorld==='function'){expandHomeWorld(world,savedHomeEstate());shapeEstatePads(world);}
    world.frontier=createFrontier(world);
    const earth=forestEarth(world,{district:true});globalThis.walkEarth=earth;
    const wages=collectQuarryPay(earth);
    // Монеты аккаунта хранятся на сервере (wallet.js, supabase/wallet.sql).
    globalThis.Wallet?.attach(earth);
    globalThis.CityBuild?.attach(earth);   // общая стройка города (town-build.js)
    const poses=gardenToolPoses((await (await getAsset('models/tool-poses.json')).json())[chosen==='girl'?'elina':chosen],chosen,typeof PersonLook!=='undefined'?PersonLook.mine():null);
    if(window.location.hash==='#map')return mapWalk(world,earth,poses);
    const mobile=mobileGraphics();
    const android=/Android/.test(navigator.userAgent)||navigator.userAgentData?.platform==='Android';
    let renderer;
    try{
        renderer=new THREE.WebGLRenderer({...globalThis.ProgramBank?.context(),antialias:!mobile,alpha:false,
            powerPreference:mobile&&(!android||savedGraphicsMode()==='eco')?'low-power':'default'});
    }catch{
        // A transient GPU allocation failure must not silently switch to the 2D map.
        await new Promise(resolve=>setTimeout(resolve,500));
        try{renderer=new THREE.WebGLRenderer({antialias:false,alpha:false});}
        catch{graphicsFailure();return;}
    }
    const gl=renderer.getContext();
    let lost=false;
    // Планшет: видеокарта с открытия страницы собирает программы прошлого запуска (program-bank.js).
    const banked=mobile&&renderer.capabilities.isWebGL2&&!!globalThis.ProgramBank?.attach(gl);
    renderer.domElement.addEventListener('webglcontextlost',event=>{
        event.preventDefault();
        lost=true;
        globalThis.walkDiagnostics?.loss();
        graphicsFailure();
    },{once:true});
    if(!renderer.capabilities.isWebGL2){
        if(!renderer.capabilities.floatVertexTextures){
            renderer.dispose();
            graphicsFailure();
            return;
        }
        legacyBoneTextures(THREE);
    }
    const graphics=attachRenderQuality(renderer,host,mobile);
    // Real sun shadows: a soft shadow map that travels with the resident.
    // Phones and tablets: a map drawn once and reused until the hero walks on
    // (phone-shadows.js). Decided here, before any program is built; never changed later.
    const phonePlan=mobile&&typeof phoneShadowPlan==='function'?phoneShadowPlan({mobile,mode:graphics.mode,
        webgl2:renderer.capabilities.isWebGL2,appleWebKit:typeof isAppleWebKit==='function'&&isAppleWebKit(),...graphicsLimits(renderer)}):{enabled:false};
    renderer.shadowMap.enabled=!mobile||phonePlan.enabled;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    host.append(renderer.domElement);
    // Final grade for the whole picture: a touch more colour and depth, plus a soft vignette.
    if(!mobile)renderer.domElement.style.filter='contrast(1.05)';
    const vignette=document.createElement('div');
    vignette.style.cssText='position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 45%,transparent 55%,rgba(20,30,20,.28) 100%)';
    host.append(vignette);
    const scene = new THREE.Scene();
    // Настоящее небо: фото Poly Haven «Kloofendal 48d Partly Cloudy (Pure Sky)», CC0 —
    // та же съёмка, из которой взят свет неба (sky-light.js). Солнце на фото повёрнуто
    // туда, где стоит солнце игры. ПК — 1024 px на грань, телефон и планшет — 512.
    const sky = new THREE.CubeTextureLoader().setPath('sky/'+(mobile?512:1024)+'/').load(
        ['px','nx','py','ny','pz','nz'].map(face=>face+'.jpg?v=1'));
    sky.colorSpace=THREE.SRGBColorSpace;
    scene.background = sky;
    // Keep the far edge inside the loaded 2 or 3 rings of 32-metre chunks.
    const fogNear=mobile?44:68,fogFar=mobile?63:95;
    let raceFog=0,raceFar=false;
    scene.fog = new THREE.Fog(0xb3b8c9,fogNear,fogFar);   // цвет дымки у горизонта на фото неба
    const camera = new THREE.PerspectiveCamera(52, 1, .12, 175);
    // Reading clientWidth in the middle of a frame makes the browser lay out the whole
    // page again, every frame (a few ms on a tablet). Keep the size here instead.
    const hostSize={w:host.clientWidth,h:host.clientHeight};
    const readHost=()=>{hostSize.w=host.clientWidth;hostSize.h=host.clientHeight;};
    if(typeof ResizeObserver==='function')new ResizeObserver(readHost).observe(host);
    function resize() {
        if(lost||gl.isContextLost())return;
        readHost();
        graphics.resize();
        if(!hostSize.w||!hostSize.h)return;
        camera.aspect = hostSize.w/hostSize.h;
        camera.updateProjectionMatrix();
    }
    resize(); window.addEventListener('resize',mobile?tabletResize(host,resize):resize);
    scene.add(new THREE.HemisphereLight(0xd8eeff,0x9d956c,1.22));
    const sun = new THREE.DirectionalLight(0xffe5af,1.85);
    sun.position.set(-40,70,22); scene.add(sun); scene.add(sun.target);
    sun.castShadow=renderer.shadowMap.enabled;
    sun.shadow.mapSize.set(2048,2048);
    // «Ультра» на ПК: мягкие тени в углах и под мебелью (hd-render.js, библиотека N8AO).
    if(typeof emptyInstances!=='undefined')emptyInstances?.watch(scene);
    const hd=createHdRender(THREE,renderer,scene,camera,{mobile,sun});
    // Новые вещи готовятся и для кадра с мягкими тенями («Ультра»), см. gpu-warm.js.
    if(typeof prepareObject==='function')prepareObject.targets=()=>hd.active&&hd.target?[hd.target]:[];
    const shadowReach=28;
    Object.assign(sun.shadow.camera,{left:-shadowReach,right:shadowReach,top:shadowReach,bottom:-shadowReach,near:1,far:170});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias=-.0006; sun.shadow.normalBias=.04; sun.shadow.radius=5;sun.shadow.blurSamples=12;
    let phoneShadowStamp=()=>0;   // смена территории (zones.js) тоже перерисовывает тень
    const phoneShadow=phonePlan.enabled?createPhoneSunShadow(THREE,{renderer,scene,sun,plan:phonePlan,
        revision:()=>earth.revision+(earth.felled?.size||0)*1e6+phoneShadowStamp()*1e9}):null;
    globalThis.phoneSunShadow=phoneShadow;   // для проверки: phoneSunShadow.stats
    let shadowsReady=false;const sunDir=new THREE.Vector3(),sunAhead=new THREE.Vector3();
    function castShadows(){
        scene.traverse(o=>{
            if(!o.isMesh||o===land||o.userData.skipSunCast)return;
            const m=Array.isArray(o.material)?o.material[0]:o.material;
            if(!m||m.transparent||o.renderOrder>0)return;
            o.castShadow=true;o.receiveShadow=true;
        });
        land.receiveShadow=true;shadowsReady=true;
    }
    function followSun(p){
        if(!sun.castShadow)return;
        if(!shadowsReady)castShadows();
        if(phoneShadow){phoneShadow.setMode(graphics.mode);phoneShadow.update(p,camera.getWorldDirection(sunAhead));return;}
        const step=2*shadowReach/sun.shadow.mapSize.x*4;
        const x=Math.round(p.x/step)*step,z=Math.round(p.z/step)*step,y=p.y;
        sunDir.copy(sun.userData.dir||(sun.userData.dir=sun.position.clone().normalize()));
        sun.target.position.set(x,y,z);
        sun.position.set(x+sunDir.x*90,y+sunDir.y*90,z+sunDir.z*90);
    }
    const textureLoader = new THREE.TextureLoader();
    const textures = new Map();
    function texture(url) {
        if (!textures.has(url)) textures.set(url,textureLoader.loadAsync(url).then(t=>{
            t.colorSpace=THREE.SRGBColorSpace;
            t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
            return t;
        }));
        return textures.get(url);
    }
    // Быстрый старт: всё, что нужно для первого кадра, просим у сервера сразу и одновременно,
    // а не по одному файлу в очереди. Ниже код берёт уже начатые загрузки (тот же адрес — та же загрузка).
    for(const url of startTextures)texture(url).catch(()=>{});
    // Модель жителя — самый большой файл старта: начинаем качать её параллельно с землёй.
    new THREE.FileLoader().setResponseType('arraybuffer').load(PersonLook.modelPath(chosen,PersonLook.mine()),()=>{},undefined,()=>{});
    const {width,depth,frontier:field} = world;
    const templates=new Map();
    const x0=world.x-.5, z0=world.z-.5;
    // Долина у реки: её картинка земли, вода и песок. Если мир расширен усадьбой в районе,
    // world больше долины, а рисуются только «живые» клетки (world.live).
    const valley=world.valley||world,vx0=valley.x-.5,vz0=valley.z-.5;
    const liveCell=(i,j)=>!world.live||world.live[j*width+i]===1;
    const ground=(x,z)=>surveyHeight(world,x,z);
    // Пол под ногами: пол дома, настил мостков для рыбалки (fishing-piers.js) или земля.
    let city;
    const levels=cottageLevels(earth);
    const pine=globalThis.ForestCamp;
    const deckAt=(x,z)=>pine?.deckAt(x,z)??earth.foundationAt(x,z)?.deck??levels.landingAt(x,z)?.deck??globalThis.fishingPiers?.deckAt(x,z)??city?.floorAt(x,z)??globalThis.IceSkates?.deckAt(x,z)??-Infinity;
    const frozen=!!globalThis.WorldWeather?.winter;
    // Keep the riverbed for shoreline geometry and earthworks. All motion uses the ice surface.
    const terrainSurface=frozen?(x,z)=>Math.max(ground(x,z),riverLevel):ground;
    const floor=(x,z)=>Math.max(terrainSurface(x,z),deckAt(x,z));
    const vertices=[], uvs=[], triangles=[];
    const {cols,rows}=earth;
    // Вершина нужна, если касается хотя бы одной «живой» клетки (иначе высоту не считаем: это долго).
    const usedVertex=(i,j)=>{
        if(!world.live)return true;
        const ci=i>>1,cj=j>>1;
        for(let b=cj-1;b<=cj;b++)for(let a=ci-1;a<=ci;a++)if(a>=0&&b>=0&&a<width-1&&b<depth-1&&world.live[b*width+a])return true;
        return false;
    };
    for(let j=0;j<rows;j++) for(let i=0;i<cols;i++) {
        const x=x0+i*.5,z=z0+j*.5;
        vertices.push(x,usedVertex(i,j)?ground(x,z):0,z);uvs.push((x-vx0)/(valley.width-1),1-(z-vz0)/(valley.depth-1));
        const k=j*cols+i;
        if(i%2===0&&j%2===0&&i+2<cols&&j+2<rows&&liveCell(i/2,j/2))triangles.push(k,k+2*cols,k+2,k+2,k+2*cols,k+2*cols+2);
    }
    const terrain = new THREE.BufferGeometry();
    terrain.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    terrain.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    terrain.setAttribute('soilChurn',soilSurfaceAttribute(THREE,vertices.length/3));
    terrain.setIndex(triangles); terrain.computeVertexNormals();
    const mask=riverSandMask(world,valley),sandMask=new THREE.DataTexture(mask.bytes,mask.cols,mask.rows);
    sandMask.minFilter=sandMask.magFilter=THREE.LinearFilter;sandMask.needsUpdate=true;
    loadingStep(23,'Готуємо берег і стежки…');
    const [grain,sandAtlas]=await Promise.all([texture('soil-detail-snow.webp'),texture('models/river-sand.webp')]);
    grain.colorSpace=THREE.NoColorSpace; grain.wrapS=grain.wrapT=THREE.RepeatWrapping;
    const land = new THREE.Mesh(terrain,new THREE.MeshLambertMaterial({map:await texture('ground.jpg')}));
    const overlay=createPlotSelection(),light=createGardenLight(THREE,scene,world,ground,sun,{exclude:(x,z,type)=>type.startsWith('forest_')&&earth.felled.has(x+','+z)});
    const skyLight=createSkyLight(THREE,scene,renderer,{sky,sun,earth,mobile});
    const contactShade=createContactShade(THREE,scene,renderer,{earth,sun,mobile});
    // Число ламп входит в каждую программу видеокарты. Телевизор и огонь добавят ещё две лампы позже, поэтому
    // до них держим две пустые: иначе всё, что готовится сейчас (героиня), собиралось бы второй раз.
    const lampReserve=[0,1].map(()=>new THREE.PointLight(0,0));scene.add(...lampReserve);
    // Первый запуск после обновления: отдаём видеокарте уже построенное, пока процессор строит остальное.
    // Со второго запуска всё это уже отдал program-bank.js.
    const warmAhead=()=>{if(banked&&!ProgramBank.stats().offered)try{camera.updateMatrixWorld();compileFor(renderer,scene,camera,scene);gl.flush();}catch(e){console.warn('ahead',e);}};
    // Уличные фонари: из плана города (заново только после его правки) и из парков рядом (city-parts.js).
    let lampPlan=[],lampRevision=null;
    function streetLamps(){
        if(typeof cityPlan!=='undefined'&&cityPlan.layout&&lampRevision!==cityPlan.revision){
            lampRevision=cityPlan.revision;
            lampPlan=cityPlan.layout.items.filter(o=>o.t==='lamp').map(o=>{const {head,pole}=cityLampPose(cityPlan,o);return {x:o.x,z:o.z,head,pole};});
        }
        const parks=[];
        for(const part of city?.parts?.live.values()||[])part.root.traverse(o=>{if(o.userData.nightLamps)parks.push(...o.userData.nightLamps);});
        const own=globalThis.yardLamps?.()||[];   // фонарики во дворе игрока (yard-ground.js)
        return parks.length||own.length?[...lampPlan,...parks,...own]:lampPlan;
    }
    // День, ночь, дождь и снег (weather.js). Свет берёт за основу то, что настроили выше.
    const weather=typeof WorldWeather!=='undefined'?WorldWeather.create(THREE,{scene,renderer,camera,sun,probe:skyLight.probe,mobile,ground,grain,
        lamps:streetLamps}):null;
    globalThis.walkWeather=weather;   // для проверки
    const bedPixels=new Uint8Array(width*depth*4);
    const bedMap=new THREE.DataTexture(bedPixels,width,depth);bedMap.needsUpdate=true;
    const soilArt=await texture('models/soil-turn.webp');
    const soilStroke=new THREE.Vector4(0,0,-2,0);
    const paint=createGroundPaint(THREE,world,earth,texture,mobile);await paint.ready;paint.update();
    const groundDetailShader=(surfaceHeight,turf)=>`            float grit=texture2D(soilDetail,soilXZ*.47).r+texture2D(soilDetail,vec2(soilXZ.y,-soilXZ.x)*.23).r-1.;
            diffuseColor.rgb*=1.+grit*.30;
            // Large soft patches of lush and sun-dried grass so the ground never looks tiled.
            float dry=clamp(.43+.31*sin(dot(soilXZ,vec2(.35,.19)))+.23*sin(dot(soilXZ,vec2(-.13,.51)))+(${surfaceHeight}-9.)*.014,0.,1.);
            diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.76,.90,.70),vec3(1.15,1.02,.77),dry),${turf});
`;
    // Земля усадьбы в районе красится так же, как лес вокруг (код ниже, у outsideMaterial).
    // Forest trails and painted dirt use the same texture. Sharing paint_dirt
    // leaves the 16th fragment sampler available for desktop sun shadows.
    const wildFloor={value:null};
    // One surface for streamed tiles and district estates. With the old slope
    // cutoff (.29) even the steep sides of the 49 m summit (.24) were lawn.
    const wildGroundShader=(quarry=false)=>`
            float weathering=texture2D(soilDetail,soilXZ*.073).r-.5;
            // Sample the grain at metre and ridge scales. All masks stay in world
            // space when a chunk changes detail or the resident crosses a seam.
            // The two broad masks change over kilometres and metres, so the vertex
            // shader samples them once per corner (1 m apart) instead of per pixel.
            float region=soilBroad.x,pocket=soilBroad.y;
            float relief=region*2.05+pocket*1.21+weathering*.32;
            float upland=smoothstep(19.,44.,terrainPoint.y+region*19.);
            float cliff=smoothstep(.105,.27,incline);
            // Break talus into fans on steep faces, fading to grass at the toe.
            float talus=smoothstep(.13,.41,incline+pocket*.19)*smoothstep(10.,26.,terrainPoint.y);
            // Turf cannot hold on a real cliff: ribs and steep faces are bare rock.
            float steep=smoothstep(.19,.40,incline);
            float exposure=cliff*.27+upland*.57+relief+talus*(.33-.24*upland)+steep*(.30+.38*smoothstep(12.,30.,terrainPoint.y+pocket*24.));
            float stone=smoothstep(.40,.80,exposure);
            ${quarry?'stone=max(stone,smoothstep(1.,1.12,digMask));':''}
            float heath=smoothstep(.14,.58,exposure);
            vec3 lowland=meadowMean*mix(vec3(.70,.86,.66),vec3(1.08,1.03,.76),smoothstep(-.21,.18,region+.46*pocket));
            lowland=mix(lowland,vec3(.169,.218,.094),upland*.72);
            vec3 groundColor=mix(lowland,vec3(.193,.197,.082),heath);
            float fissure=0.;
            if(stone>.004){
                // Two sloping projections preserve grain across the crest and
                // both diagonal faces. Tilt and break up the bedding planes.
                float rise=terrainPoint.y+dot(soilXZ,vec2(.13,-.08))+region*2.08+pocket*.64;
                vec2 ledge=vec2(dot(soilXZ,vec2(.17,-.11)),dot(soilXZ,vec2(.11,.17))+rise*.05);
                vec2 byX=vec2(terrainPoint.z+rise*.36,rise+terrainPoint.x*.26)*vec2(.15,.21);
                vec2 byZ=vec2(terrainPoint.x-rise*.41,rise+terrainPoint.z*.26)*vec2(.15,.21)+.35;
                // Read only the projections that show: most faces need one or two, not three.
                float flatness=clamp(.70-1.05*incline+pocket,.2,1.);
                flatness=smoothstep(.25,.62,flatness);
                vec3 stoneColor=vec3(0.);
                if(flatness>.02)stoneColor+=flatness*groundTile(1.,ledge);
                if(flatness<.98&&cliffSide>.02)stoneColor+=(1.-flatness)*cliffSide*groundTile(1.,byX);
                if(flatness<.98&&cliffSide<.98)stoneColor+=(1.-flatness)*(1.-cliffSide)*groundTile(1.,byZ);
                float seam=texture2D(soilDetail,vec2(soilXZ.x-soilXZ.y,rise)*vec2(.00051,.0048)).r-.5;
                fissure=clamp((.118-dot(stoneColor,vec3(.30,.55,.15)))*3.-seam*.84,-.38,.42);
                stoneColor*=clamp(1.+1.46*seam,.62,1.32);
                stoneColor*=mix(vec3(1.02,1.15,1.25),vec3(1.71,1.63,1.48),smoothstep(-.16,.19,pocket+region));
                stoneColor*=mix(vec3(1.),vec3(.91,1.05,1.18),upland);
                groundColor=mix(groundColor,stoneColor,stone);
            }
            // Snow collects on shelves and in the lee of the ridge. Leave
            // steep ribs exposed even on the highest summits.
            float ledgeSnow=1.-smoothstep(.18,.48,incline+region*.28+pocket*.15);
            float drift=terrainPoint.y-region*22.-pocket*8.-fissure*3.6+ledgeSnow*3.;
            float snow=smoothstep(44.,49.,drift)*smoothstep(.13,.72,ledgeSnow-fissure*.57);
            vec3 firn=mix(vec3(.38,.51,.63),vec3(.70,.79,.85),ledgeSnow);
            groundColor=mix(groundColor,firn*(1.-fissure*.19),snow);
${groveShader}
`;
    const wildShoreShader=`
            float height=terrainPoint.y-${riverLevel.toFixed(2)};
            float margin=height-1.65-.70*sin(soilXZ.y*.122+soilXZ.x*.16)-.45*sin(soilXZ.y*.29-soilXZ.x*.27)-.17*sin(soilXZ.y*.91+soilXZ.x*.47);
            diffuseColor.rgb=riverSand(groundColor,soilXZ,clamp(vec2((margin+1.5)/3.,(height+.45)/1.45),0.,1.));
            float dampBank=(1.-smoothstep(.02,.62,height+pocket*.27))*smoothstep(-.6,-.08,height);
            diffuseColor.rgb*=mix(vec3(1.),vec3(.71,.68,.63),dampBank);`;
    // At a grazing angle the near ledge can hide several metres of riverbed.
    // Diffuse light under water softens that silhouette without changing the
    // terrain mesh used by the resident, earthworks or fishing.
    const bedLight=y=>`
            float immersion=1.-smoothstep(${(riverLevel-.07).toFixed(2)},${(riverLevel+.14).toFixed(2)},${y});
            normal=normalize(mix(normal,viewMatrix[1].xyz,.96*immersion));
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.185,.138,.076)*(1.+grit*.34),immersion*.79);
    `;
    land.material.onBeforeCompile=shader=>{
        shader.uniforms.sandAtlas={value:sandAtlas};shader.uniforms.sandMask={value:sandMask};
        shader.uniforms.soilArt={value:soilArt};shader.uniforms.soilStroke={value:soilStroke};
        shader.uniforms.soilDetail={value:grain};shader.uniforms.bedMap={value:bedMap};
        paint.apply(shader);
        shader.uniforms.forestFloor=wildFloor;
        const terrainVaryings='varying vec2 soilState,soilXZ,soilBroad;varying float landY,landIncline,landCliff;\n';
        shader.vertexShader=terrainVaryings+'attribute vec2 soilChurn;uniform sampler2D soilDetail;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nsoilBroad=vec2(texture2D(soilDetail,position.xz*.00029+.37).r,texture2D(soilDetail,position.xz*.00127+.16).r)-.5;soilXZ=position.xz;soilState=soilChurn;landY=position.y;landIncline=1.-normal.y;landCliff=smoothstep(-.24,.24,abs(normal.x)-abs(normal.z));');
        shader.fragmentShader=terrainVaryings+riverSandShader+wildSurfaceGLSL+'uniform sampler2D soilArt;uniform vec4 soilStroke;uniform sampler2D bedMap;const vec3 meadowMean=vec3(.157,.261,.072);\n'+shader.fragmentShader.replace('#include <map_fragment>',`
            #include <map_fragment>
            vec2 valleyUV=(soilXZ-vec2(${vx0.toFixed(1)},${vz0.toFixed(1)}))/vec2(${(valley.width-1).toFixed(1)},${(valley.depth-1).toFixed(1)});
            float trailMask=0.;
            if(any(notEqual(valleyUV,clamp(valleyUV,0.,1.)))){
                // Усадьба в районе: та же земля, что и в лесу вокруг (как outsideMaterial).
                vec3 terrainPoint=vec3(soilXZ.x,landY,soilXZ.y);float incline=landIncline,cliffSide=landCliff;
${wildGroundShader()}${wildShoreShader}
            }else{
                vec3 deposit=texture2D(sandMask,vec2(vMapUv.x,1.-vMapUv.y)).rgb;
                diffuseColor.rgb=riverSand(diffuseColor.rgb,soilXZ,deposit.rg);
                trailMask=deposit.b;
            }
${paint.shader}
${groundDetailShader('landY','lawnBump')}
            vec2 cell=soilXZ-vec2(${x0.toFixed(1)},${z0.toFixed(1)});
            vec2 maskUV=(floor(cell)+.5)/vec2(${width}.0,${depth}.0);
            vec4 bedData=texture2D(bedMap,maskUV);
            vec2 local=fract(cell)-.5;
            if(bedData.g>.5 && dot(local,local)<.19*.19)discard;
            vec2 plot=floor(soilXZ+.5);
            bool working=soilStroke.z>=-1. && all(equal(plot,soilStroke.xy));
            // The fine soil grain is used only by a spade stroke and on garden soil
            // (wet stains, furrows: gardenCover>0). Lawn pixels skip this read.
            float micro=0.;
#if __VERSION__ >= 300
            vec2 microUV=soilXZ*3.3,microDx=dFdx(microUV),microDy=dFdy(microUV);
            if(working||gardenCover>0.)micro=textureGrad(soilDetail,microUV,microDx,microDy).r-.5;
#else
            if(working||gardenCover>0.)micro=texture2D(soilDetail,soilXZ*3.3).r-.5;
#endif
            if(working){
                vec2 texel=1./vec2(${width}.0,${depth}.0);
                vec2 neighbor=vec2(texture2D(bedMap,maskUV+vec2(sign(local.x)*texel.x,0.)).r,
                                   texture2D(bedMap,maskUV+vec2(0.,sign(local.y)*texel.y)).r);
                vec2 rim=.5-abs(local)+neighbor;
                float edge=min(rim.x,rim.y)-.032*micro-.026*grit;
                float cover=smoothstep(.015,.128,edge);
                float stage=soilStroke.z;
                float angle=soilStroke.w;
                vec2 axis=vec2(cos(angle),sin(angle));
                vec2 within=vec2(dot(local,axis),dot(local,vec2(-axis.y,axis.x)))/(abs(axis.x)+abs(axis.y))+.5;
                vec2 inset=mix(vec2(.007),vec2(.993),within);
                float frame=max(0.,min(stage,1.)*3.+max(stage-1.,0.)),first=floor(frame);
                vec2 uv=(vec2(first,1.-mod(plot.x+plot.y,2.))+vec2(inset.x,1.-inset.y))/vec2(6.,2.);
                vec3 soil=texture2D(soilArt,uv).rgb;
                if(fract(frame)>.001)soil=mix(soil,texture2D(soilArt,uv+vec2(1./6.,0.)).rgb,fract(frame));
${paint.bedShader}
                soil=mix(soil,dugSoil,smoothstep(2.,3.,stage));
                soil*=1.+micro*.17+grit*.20+clamp(soilState.x*1.2,-.15,.12);
                diffuseColor.rgb=mix(diffuseColor.rgb,soil,cover*clamp(stage+1.,0.,1.));
            }
        `);
    };
    light.applyTerrain(land.material);
    const shade=land.material.onBeforeCompile;
    land.material.onBeforeCompile=function(shader,...args){shade.call(this,shader,...args);overlay.applyShader(shader);globalThis.WorldWeather?.patchGround(shader);
        shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+paint.normalShader+bedLight('landY'));};
    scene.add(land);
    const waterNormals={value:null};
    textureLoader.loadAsync('models/water-normals.jpg').then(t=>{
        t.wrapS=t.wrapT=THREE.RepeatWrapping;// Fine ripples use mip filtering on mobile, with no extra anisotropic taps.
        t.anisotropy=mobile?1:Math.min(4,renderer.capabilities.getMaxAnisotropy());
        waterNormals.value=t;
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(valley.width-1,valley.depth-1,valley.width-1,valley.depth-1),new THREE.MeshPhongMaterial({transparent:true,depthWrite:false,vertexColors:true,color:0xffffff,shininess:90,specular:0x1a1d1c,envMap:sky,reflectivity:0}));
    water.rotation.x=-Math.PI/2; water.position.set(vx0+(valley.width-1)/2,riverLevel,vz0+(valley.depth-1)/2); scene.add(water);
    if(typeof createFishingPiers==='function')globalThis.fishingPiers=createFishingPiers(THREE,scene,world);
    // «Ультра» на ПК: деревья, мостки и дома отражаются в реке (river-mirror.js).
    const riverMirror=!mobile&&!frozen&&typeof createRiverMirror==='function'?createRiverMirror(THREE,renderer,scene,camera,{level:riverLevel}):null;
    const waterVerts=water.geometry.getAttribute('position');
    if(!frozen)riverFlowMap(THREE,water.geometry,water.position.x,water.position.z);
    const updateWaterCells=riverCoverage(water.geometry,valley);
    let shoreRevision=null;
    function updateShore(){
        if(shoreRevision===earth.terrainRevision)return;
        const local=shoreRevision===null?null:earth.machineBoundsSince(shoreRevision);
        shoreRevision=earth.terrainRevision;
        const bed=water.geometry.attributes.riverBed,color=water.geometry.attributes.color;
        const tint=new THREE.Color(),shallow=new THREE.Color(riverShallow),deep=new THREE.Color(riverDeep);
        // Строки PlaneGeometry после поворота идут от vz0 к дальнему берегу.
        const x0=local?Math.max(0,Math.floor(local.x0-vx0)):0,x1=local?Math.min(valley.width-1,Math.ceil(local.x1-vx0)):valley.width-1;
        const z0=local?Math.max(0,Math.floor(local.z0-vz0)):0,z1=local?Math.min(valley.depth-1,Math.ceil(local.z1-vz0)):valley.depth-1;
        if(x0>x1||z0>z1)return;
        for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
            const i=z*valley.width+x;
            const gap=riverLevel-ground(water.position.x+waterVerts.getX(i),water.position.z-waterVerts.getY(i));
            const depthHere=clamp(gap/2.3,0,1);
            tint.copy(shallow).lerp(deep,Math.sqrt(depthHere));
            color.setXYZW(i,tint.r,tint.g,tint.b,riverAlpha(depthHere));
            bed.setX(i,gap);
        }
        updateWaterCells(bed,earth);
        bed.needsUpdate=color.needsUpdate=true;
    }
    water.geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(waterVerts.count*4),4));
    water.geometry.setAttribute('riverBed',new THREE.BufferAttribute(new Float32Array(waterVerts.count),1));
    updateShore();
    const landscape=landscapeView(THREE,renderer.shadowMap.enabled);
    trimLandscapeRows(THREE,land,.02);
    trimLandscapeRows(THREE,water,1.25); // crest and all six simultaneous ripples
    // У мостков для рыбалки деревья и камни не растут — к настилу свободный проход (fishing-piers.js).
    if(typeof fishingPierClear==='function')world.plants=world.plants.filter(([x,z])=>!fishingPierClear(x,z,surveyHeight(world,x,z)));
    // На поле и во дворе хутора (country-life.js) деревьев нет.
    if(typeof countryFarmClear==='function')world.plants=world.plants.filter(([x,z])=>!countryFarmClear(x,z,2));
    if(typeof propertyYardClear==='function')world.plants=world.plants.filter(([x,z])=>!propertyYardClear(x,z,2));
    const groups = new Map(),undergrowth=new Map(),treeMeshes=[],treeSlots=new Map();
    for(const [x,z,type,rotation] of world.plants) {
        if (!groups.has(type)) groups.set(type,[]);
        groups.get(type).push([x,z,rotation]);
    }
    groups.set('wild_bush',[...(groups.get('wild_bush')||[]),...valleyShrubs(world)]);
    // Leaf and blade edges are cut out of textures that carry leaf colour under the
    // cut, so the smaller mip levels stay green and distant crowns stay steady.
    // Only a multisampled framebuffer can represent partial leaf coverage.
    const smoothLeaves=renderer.capabilities.isWebGL2&&gl.getParameter(gl.SAMPLES)>1;
    const cutout=(map,side=THREE.DoubleSide)=>new THREE.MeshLambertMaterial({map,side,alphaTest:.4});
    const breeze={value:0},sunView={value:new THREE.Vector3(0,1,0)};
    // Physical contact with the forest: trunks and rocks are solid, bushes bend away
    // from the resident and slow them down, a bumped tree shakes its crown.
    const walker={value:new THREE.Vector3(0,-99,0)},treeBump={value:new THREE.Vector4(0,0,-100,0)};
    const sightTarget={value:new THREE.Vector3()},sightRoom={value:0};   // sightRoom: житель в комнате дома
    fieldWind.walker.value=walker.value;   // грядки и цветы у дома тоже пригибаются
    const solids=new Map(),brush=new Map(),cellOf=(x,z)=>Math.floor(x/4)+','+Math.floor(z/4);
    const trunkRadius={forest_oak:.42,forest_birch:.24,forest_pine:.32,forest_spruce:.36,wild_rock:.5};
    const brushRadius={wild_bush:.8,wild_berry:.55,wild_fern:.5,wild_heather:.42,wild_flowers:.3,wild_grass:.3};
    for(const [x,z,type] of world.plants){
        const r=trunkRadius[type],b=brushRadius[type],key=cellOf(x,z);
        if(r){if(!solids.has(key))solids.set(key,[]);solids.get(key).push([x,z,r,type!=='wild_rock']);}
        if(b){if(!brush.has(key))brush.set(key,[]);brush.get(key).push([x,z,b,Math.round(x)+','+Math.round(z)]);}
    }
    function nearby(map,x,z,fn){
        const cx=Math.floor(x/4),cz=Math.floor(z/4);
        for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){const list=map.get((cx+i)+','+(cz+j));if(list)for(const e of list)fn(e);}
    }
    // Стволы и камни своего участка — в общие столкновения (collision.js).
    const collision=createCollision();
    collision.add((x0,z0,x1,z1,out)=>{
        for(let cx=Math.floor(x0/4);cx<=Math.floor(x1/4);cx++)for(let cz=Math.floor(z0/4);cz<=Math.floor(z1/4);cz++){
            const list=solids.get(cx+','+cz);if(!list)continue;
            for(const [x,z,r,tree] of list){if(tree&&!earth.treeAt(x,z))continue;out.push({x,z,r:r+.02,tag:tree?[x,z]:undefined,rock:!tree||undefined});}
        }
    });
    function thicket(x,z){
        let drag=0;
        nearby(brush,x,z,([bx,bz,r,key])=>{
            const d=Math.hypot(x-bx,z-bz);
            if(d>=r+.25||earth.beds.has(key)||earth.landscape.has(key)||earth.scraped.has(key)||Math.abs(earth.gradeOffset(Math.round(bx),Math.round(bz)))>.025)return;
            drag=Math.max(drag,1-d/(r+.25));
        });
        return drag;
    }
    const waves=riverSurface();
    // Крокодил в реке (crocodile.js): иногда плавает, кусает, если зайти к нему в воду.
    const crocKnock={x:0,z:0,t:0};
    const crocodile=!frozen&&typeof createCrocodile==='function'?(()=>{
        const flash=crocodileFlash();
        return createCrocodile({scene,
            depth:(x,z)=>riverLevel-floor(x,z),
            water:(x,z)=>waves.height(x,z,elapsed),
            sound:crocodileSound(),
            onSurge:({x,z})=>waves.disturb(x,z,elapsed,.17),
            onBite:({x,z,dir})=>{
                // Импульс по ходу броска, даже если нос прошёл чуть дальше героя.
                crocKnock.x=Math.cos(dir)*2.4;crocKnock.z=Math.sin(dir)*2.4;crocKnock.t=.28;
                waves.disturb(x,z,elapsed,.3);
                flash();
                globalThis.Wellbeing?.sick('bite',true);
                person.react?.('open');globalThis.AnimLayers?.emote('sad');
                try{navigator.vibrate?.(45);}catch{}
            }});
    })():null;
    globalThis.walkCrocodile=crocodile;
    const disturbances=waves.ripples.map(()=>new THREE.Vector4(0,0,-100,0));
    const waterPlane=new THREE.Plane(new THREE.Vector3(0,1,0),-riverLevel),waterHit=new THREE.Vector3();
    const riverRain={value:0};
    water.material.defines={...water.material.defines,RIVER_TIER:riverQuality(graphics,mobile)};
    if(riverMirror){water.material.defines.RIVER_MIRROR=1;hd.onTransparent=list=>riverMirror.saw(list.some(i=>i.material===water.material));}
    water.material.onBeforeCompile=shader=>{
        shader.uniforms.riverRain=riverRain;
        if(riverMirror)Object.assign(shader.uniforms,riverMirror.uniforms);
        shader.uniforms.riverSky={value:scene.fog.color};
        shader.uniforms.riverSun={value:sun.color};
        shader.uniforms.forestTime=breeze;
        shader.uniforms.wxDay=globalThis.WorldWeather?.uniforms.wxDay||{value:1};   // ночью нет солнечных бликов
        shader.uniforms.disturbances={value:disturbances};
        // Evaluate ripples per vertex. Their slopes bend the surface normals even
        // when the only moving object in frame is a single bobber.
        const riverShader=riverGradientShader+`
            attribute float riverBed;
            attribute vec3 riverFlow;
            varying vec3 current;
            varying float waterColumn;
            uniform float forestTime;
            uniform vec4 disturbances[6];
            varying vec2 riverXZ;
            vec3 riverWave(vec2 p){
                float t=forestTime;
                vec3 h=riverGradient(p,t);
                for(int i=0;i<6;i++){
                    vec4 r=disturbances[i];float age=t-r.z;
                    if(age>=0. && age<3.){
                        vec2 delta=p-r.xy;
                        float radius=length(delta),front=radius-2.35*age;
                        if(abs(front)>2.)continue;
                        float amp=r.w*exp(-2.6*front*front-.9*age);
                        float c=cos(5.8*front);
                        h.x+=amp*c;
                        h.yz-=amp*(5.2*front*c+5.8*sin(5.8*front))*delta/max(radius,.001);
                    }
                }
                return h;
            }
        `;
        shader.vertexShader=riverShader+shader.vertexShader.replace('#include <beginnormal_vertex>',`
            #include <beginnormal_vertex>
            riverXZ=(modelMatrix*vec4(position,1.)).xz;
            current=riverFlow;
            surfaceWind=length(airAt(riverXZ));
            // На сухій кромці сітки frontier хвиля має згаснути за 12 см.
            vec3 wave=riverWave(riverXZ);
            float rawElevation=wave.x;
            float elevation=rawElevation*(1.-smoothstep(0.,.12,-riverBed));
            waterColumn=riverBed+elevation;
            objectNormal=normalize(vec3(-wave.y,wave.z,1.));
        `).replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.z+=elevation;');
        shader.uniforms.sunView=sunView;
        fieldWind.shaderAir(shader);shader.vertexShader='varying float surfaceWind;\n'+shader.vertexShader;
        shader.uniforms.waterNormals=waterNormals;
        shader.fragmentShader='#ifdef RIVER_MIRROR\nuniform sampler2D riverMirror;uniform mat4 riverMirrorMatrix;uniform float riverMirrorOn;\nconst float riverPlane='+riverLevel.toFixed(4)+';\n#endif\nuniform vec3 riverSky,riverSun;uniform float wxDay;uniform vec4 gardenBounds;varying float waterColumn,surfaceWind;uniform vec3 sunView;uniform float forestTime;uniform sampler2D waterNormals;varying vec2 riverXZ;\n'+riverRippleShader+shader.fragmentShader
        .replace('#include <envmap_fragment>','') // reflectivity is zero, use the single custom sky lookup
        .replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\n'+riverMobileShader)
        .replace('#include <normal_fragment_maps>',`
            #include <normal_fragment_maps>
            // Мелкая рябь: три слоя карты нормалей плывут в разные стороны, поэтому нет полос.
            float gust=clamp(surfaceWind,0.,1.);
            vec3 ripple=riverRipples(riverXZ,forestTime);
            float rippleScale=(.29+.19*gust+.22*current.z)*mix(1.,.23,smoothstep(8.,40.,length(vViewPosition)));
            normal=normalize(normal+mat3(viewMatrix)*vec3(ripple.x,0.,ripple.y)*rippleScale);
        `).replace('#include <opaque_fragment>',`
            // Вода как в жизни: под прямым взглядом видно дно и толщу,
            // у горизонта — отражение неба (закон Френеля для воды).
            vec3 toEye=normalize(vViewPosition);
            float facing=clamp(dot(normal,toEye),0.,1.);
            float fresnel=.02+.98*pow(1.-facing,5.);
            vec3 mirror=inverseTransformDirection(reflect(-toEye,normal),viewMatrix);
            mirror.y=abs(mirror.y);
            vec3 sunWorld=inverseTransformDirection(sunView,viewMatrix);
            #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE)
            vec3 skyColor=textureCube(envMap,vec3(flipEnvMap*mirror.x,mirror.yz)).rgb;
            // Approximate the reflected treeline with the existing canopy map.
            // Undo the sun projection at typical crown height, fading off the map.
            vec2 treeXZ=riverXZ+5.*(mirror.xz/max(mirror.y,.22)-sunWorld.xz/max(sunWorld.y,.22));
            vec2 treeUV=(treeXZ-gardenBounds.xy)*gardenBounds.zw;
            vec2 edge=abs(treeUV-.5);
            float shelter=texture2D(gardenShade,treeUV).r*(1.-smoothstep(.38,.49,max(edge.x,edge.y)));
            vec3 skyTint=mix(skyColor*riverSun*(.11+.74*wxDay),riverSky,.16+.51*riverRain);
            vec3 reflection=mix(skyTint,vec3(.025,.089,.047)*wxDay,shelter);
            float mirrorGain=0.;
            #ifdef RIVER_MIRROR
            if(riverMirrorOn>.5){
                // Planar mirror: ripples bend the lookup, empty texels keep the sky.
                vec2 bent=(normal-mat3(viewMatrix)*vec3(0.,1.,0.)).xy;
                vec4 spot=riverMirrorMatrix*vec4(riverXZ.x,riverPlane,riverXZ.y,1.);
                vec2 mirrorUV=spot.xy/spot.w+bent*vec2(.16,.22);
                vec4 seen=texture2D(riverMirror,clamp(mirrorUV,.002,.998));
                reflection=skyTint*(1.-seen.a)+seen.rgb;
                mirrorGain=.11*seen.a;
            }
            #endif
            outgoingLight=mix(outgoingLight,reflection,clamp(.055+mirrorGain+fresnel*.85,0.,.9));
            #endif
            vec3 halfDir=(sunView+toEye)/max(length(sunView+toEye),.001);
            // Солнечные блики: мелкие искры и мягкая дорожка к солнцу.
            float sunCos=max(dot(normal,halfDir),0.);
            float exponent=1000.;
            #if __VERSION__ >= 300
            exponent=2600./(1.+2600.*fwidth(sunCos));
            #endif
            float sunGlint=pow(sunCos,exponent)*(exponent/2600.);
            outgoingLight+=riverSun*(sunGlint*.69+pow(sunCos,130.)*.072)*(.29+.71*wxDay)*(1.-.88*riverRain);
            // Signed water depth interpolates across the dry part of a shore triangle.
            // A narrow, broken line follows the swell instead of tinting a full grid cell.
            float waterDepth=max(0.,waterColumn);
            float shallow=1.-smoothstep(.18,1.55,waterDepth);
            float sunlit=clamp(sunWorld.y*2.,0.,1.)*(1.-canopy.r);
            // Cross two advected slopes to focus broken ribbons of light on
            // shallow sand. Fade the fine detail before it can shimmer far away.
            float closeWater=1.-smoothstep(9.,28.,length(vViewPosition));
            float lens=min(abs(ripple.z+.37*ripple.x),abs(ripple.y-.43*ripple.x+.06));
            float caustic=(1.-smoothstep(.004,.052,lens))*smoothstep(.05,.29,abs(ripple.z)+abs(ripple.y));
            float waveDepth=waterColumn+(.068*ripple.x+.032*ripple.z)*smoothstep(0.,.14,waterColumn);
            float lace=1.-smoothstep(.006,.036,abs(waveDepth-.073));
            float foam=lace*smoothstep(.08,.32,abs(ripple.y)+.12*gust)*closeWater;
            float rapids=current.z*smoothstep(.19,.85,abs(ripple.z)+.24*ripple.x)*closeWater;
            foam=max(foam,rapids);
            outgoingLight+=vec3(.018,.075,.064)*shallow*sunlit;
            outgoingLight+=vec3(.34,.35,.204)*caustic*shallow*sunlit*closeWater;
            outgoingLight=mix(outgoingLight,vec3(.72,.87,.80)*(.38+.62*sunlit),foam*.49);
            float coverage=smoothstep(0.,.16,waveDepth)*smoothstep(0.,.06,waterColumn);
            diffuseColor.a+=.035*shallow;
            diffuseColor.a=clamp((max(diffuseColor.a,fresnel*.85)+sunGlint)*coverage+
                foam*.46*smoothstep(0.,.064,waterColumn),0.,1.);
            #include <opaque_fragment>
        `);
    };
    if(frozen){
        Object.assign(water.material,{transparent:false,depthWrite:true,vertexColors:false,shininess:42,
            onBeforeCompile:WorldWeather.patchIce,customProgramCacheKey:()=>'river-ice'});
    }
    light.applyTerrain(water.material);
    loadingStep(31,'Завантажуємо ліс…');
    await Promise.all([...groups.keys()].map(async type=>{
        const isTree=type.startsWith('forest_'),conifer=type==='forest_pine'||type==='forest_spruce';
        const modelUrl=type+'.mesh'+(isTree?'?v=boughs32':type==='wild_rock'?'?v=surface12':type==='wild_bush'?'?v=sprays2':'');
        const [file,map]=await Promise.all([getAsset(modelUrl).then(r=>r.arrayBuffer()),texture(type==='wild_bush'?'models/forest-oak.webp':isTree?'models/forest-'+type.slice(7)+(conifer?'-bough':'')+'.webp':type!=='wild_rock'?'models/wild-plants.webp':'models/rock.webp')]);
        // Tree crowns already carry a back for every leaf card. Drawing both sides of
        // both copies made lit and shaded leaves fight for the same pixels and flicker.
        const model=geometry(file);
        const deciduous=type==='forest_oak'||type==='forest_birch';
        if(frozen&&deciduous)WorldWeather.winterTree(model);
        const side=isTree?THREE.FrontSide:THREE.DoubleSide;
        const leafCards=type.startsWith('wild_')&&type!=='wild_rock';
        if(leafCards){
            const count=model.getAttribute('position').count;
            model.setAttribute('normal',new THREE.Float32BufferAttribute(new Array(count).fill([0,1,0]).flat(),3));
            if(type==='wild_bush'){
                // Smooth a single rounded crown across the individual leaf cards.
                const {position,normal}=model.attributes,v=new THREE.Vector3();
                for(let i=0;i<count;i++){
                    v.fromBufferAttribute(position,i);
                    v.set(v.x,.58+.3*v.y,v.z).normalize();
                    normal.setXYZ(i,v.x,v.y,v.z);
                }
            }
        }
        const entries=groups.get(type), mesh=new THREE.InstancedMesh(model,cutout(map,side),entries.length);
        if(frozen&&leafCards)mesh.material.visible=false;
        if(globalThis.WorldWeather?.autumn&&leafCards)mesh.material.color.setHex(0xffbb78);
        // Rocks: a real scanned-looking boulder (Sketchfab «Low poly Rock pack») with its relief map.
        if(type==='wild_rock'){
            const mat=mesh.material;
            mat.alphaTest=0;mat.color.setScalar(1.31);
            // Retain the original UV seams and hit shape. Use the boulder's
            // world-space base to distinguish wet stones from upland ones.
            mat.customProgramCacheKey=()=>'weathered-rock31';
            mat.onBeforeCompile=shader=>{
                const data='varying vec3 rockState;\n';
                shader.vertexShader=data+shader.vertexShader.replace('#include <begin_vertex>',`
                    #include <begin_vertex>
                    vec4 rockBase=vec4(0.,0.,0.,1.);
                    #ifdef USE_INSTANCING
                        rockBase=instanceMatrix*rockBase;
                    #endif
                    vec3 anchor=(modelMatrix*rockBase).xyz;
                    rockState=vec3(position.y,anchor.y,fract(dot(anchor.xz,vec2(.317,.483))));`);
                shader.fragmentShader=data+shader.fragmentShader.replace('#include <map_fragment>',`
                    #include <map_fragment>
                    float mineral=dot(diffuseColor.rgb,vec3(.27,.62,.11));
                    float crust=smoothstep(.12,.31,rockState.x+.23*(mineral-.2));
                    float wet=1.-smoothstep(${(riverLevel-.04).toFixed(2)},${(riverLevel+.20).toFixed(2)},rockState.y+rockState.x);
                    float lichen=crust*smoothstep(.12,.29,mineral)*smoothstep(.24,.88,rockState.z);
                    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.76,.97,.52),lichen*.66);
                    diffuseColor.rgb*=mix(vec3(.93,.99,1.08),vec3(1.08,.96,.83),rockState.z);
                    diffuseColor.rgb*=mix(.53,1.,smoothstep(-.10,.14,rockState.x))*(1.-.29*wet);`);
            };
            texture('models/rock-normal.webp').then(n=>{
                n.colorSpace=THREE.NoColorSpace;n.needsUpdate=true;
                mat.normalMap=n;mat.normalScale.setScalar(.69);mat.needsUpdate=true;
            });
            globalThis.WorldWeather?.patchSnow?.(mat);   // зимой — шапка снега
        }
        templates.set(type,mesh);
        mesh.material.alphaToCoverage=isTree&&smoothLeaves;
        // The coverage of a leaf edge travels in the alpha channel. Keep it out of the picture's
        // own alpha: the white page showed through and every distant crown had a white rim.
        if(mesh.material.alphaToCoverage)Object.assign(mesh.material,{blending:THREE.CustomBlending,
            blendSrc:THREE.OneFactor,blendDst:THREE.ZeroFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor});
        model.computeBoundingBox();
        const positions=model.getAttribute('position'),bottom=model.boundingBox.min.y;
        if(type!=='wild_rock'){
            const flex=isTree?'.27*smoothstep(2.,9.,position.y)':'.16*pow(max(0.,position.y-('+bottom.toFixed(5)+')),2.)';
            mesh.material.customProgramCacheKey=()=>'contact-wind:'+type+flex+':'+mesh.material.alphaToCoverage;
            mesh.material.onBeforeCompile=shader=>{
                fieldWind.bend(shader,flex,false);
                shader.uniforms.windTime=breeze;shader.uniforms.walker=walker;shader.uniforms.treeBump=treeBump;
                const touch=isTree
                    ?'{vec2 off=instanceMatrix[3].xz-treeBump.xy;float age=windTime-treeBump.z;if(dot(off,off)<.04&&age>0.&&age<2.5){float k=treeBump.w*exp(-2.2*age)*sin(age*13.);transformed.x+=crown*k*.5;transformed.z+=crown*k*.3;}}'
                    :`{
                        vec2 away=instanceMatrix[3].xz-walker.xz;
                        float d=length(away);
                        float near=(1.-smoothstep(.15,1.05,d))*step(abs(walker.y-instanceMatrix[3].y),1.2);
                        if(near>0.){
                            vec2 dir=away/max(d,.05);
                            vec2 localDir=vec2(dot(dir,normalize(instanceMatrix[0].xz)),dot(dir,normalize(instanceMatrix[2].xz)));
                            transformed.xz+=localDir*crown*near*.38;
                            transformed.y-=crown*near*.12;
                        }
                    }`;
                const sway=isTree?'float crown=smoothstep(2.,9.,position.y);':'float crown=smoothstep(0.,.9,position.y);';
                // Match the bark tile used by tools/forest-normals.js. Bark
                // receives neutral light, while leaves transmit a little sun.
                const lighting=isTree?`
                    bool bark=uv.x<1./7.${conifer?'':'&&uv.y>6./7.'};
                    float top=smoothstep(1.9,${model.boundingBox.max.y.toFixed(4)},position.y);
                    // Deep inside a spruce little light is left; the ends of the boughs are bright.
                    top*=${conifer?'mix(.30,1.,smoothstep(.15,1.35,length(position.xz)+.3*top))':'1.'};
                    vec3 wood=vec3(1.04,1.,.96)*mix(.81,1.15,smoothstep(0.,1.6,position.y));
                    leafTint=bark?wood:leafTint*mix(.78,1.46,top);
                    leafLight=bark?0.:mix(.28,.84,top);
                `:type==='wild_bush'?`
                    leafTint*=mix(vec3(.46,.56,.48),vec3(1.32,1.26,1.04),crown);
                    leafLight=crown*.85;
                `:'leafTint*=mix(.62,1.08,crown);leafLight=crown;';
                const varyings='varying float leafLight;varying vec3 leafTint;\n';
                shader.vertexShader=varyings+'uniform float windTime;uniform vec3 walker;uniform vec4 treeBump;\n'+
                    shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
                        ${sway}${touch}
                        float seed=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);
                        leafTint=${conifer?
                            'mix(vec3(.80,.90,.96),vec3(1.10,1.04,.86),seed)':type==='forest_birch'?
                            'mix(vec3(.74,.84,.92),vec3(1.06,.92,.80),seed)':
                            'mix(vec3(.80,.92,.90),vec3(1.20,1.06,.74),seed)'};
                        ${lighting}`);
                // Свечение листвы на просвет есть только днём (weather.js: wxDay ночью мал).
                shader.uniforms.wxDay=globalThis.WorldWeather?.uniforms.wxDay||{value:1};
                shader.uniforms.wxSnow=globalThis.WorldWeather?.surface?.wxCap||{value:0};   // иней/снег на верху кроны
                shader.fragmentShader=varyings+'uniform float wxDay,wxSnow;\n'+shader.fragmentShader
                    .replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb*=leafTint;'+
                        (deciduous&&globalThis.WorldWeather?.season==='spring'?
                            'if(leafLight>0.)diffuseColor.rgb*=vec3(1.25,1.2,.8);':'')+
                        (deciduous&&globalThis.WorldWeather?.autumn?`
                        if(leafLight>0.){
                            float lum=dot(diffuseColor.rgb,vec3(.27,.64,.09));
                            diffuseColor.rgb=lum*mix(vec3(1.85,.38,.085),vec3(2.18,1.12,.14),
                                smoothstep(.2,.98,leafLight+leafTint.r*.32-.24));
                        }`:''))
                    .replace('#include <emissivemap_fragment>',`
                        float cap=min(1.,wxSnow*1.12)*smoothstep(.09,.63,dot(normal,viewMatrix[1].xyz)+.18*(wxSnow-.5));
                        ${conifer?`if(cap>0.&&leafLight>0.){
                            // Snow lies on top of a bough: the underside gets a touch of frost, the gaps between the needles stay dark.
                            vec3 sheet=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
                            cap*=mix(.26,1.,smoothstep(-.12,.5,dot(sheet,viewMatrix[1].xyz)))*
                                mix(.12,1.,smoothstep(.035,.15,dot(diffuseColor.rgb,vec3(.3,.6,.1))));
                        }`:''}
                        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.85,.9),cap);
                        #include <emissivemap_fragment>`)
                    .replace('#include <opaque_fragment>','outgoingLight+=diffuseColor.rgb*vec3(.20,.24,.08)*leafLight*wxDay;\n#include <opaque_fragment>');
                // Light both sides of each leaf alike without duplicating every triangle.
                if(leafCards)shader.fragmentShader=shader.fragmentShader.replace(
                    '#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal*=faceDirection;');
                let cut='#include <alphatest_fragment>';
                if(isTree){
                    cut=mesh.material.alphaToCoverage?`
                        float edge=clamp(.5*fwidth(diffuseColor.a),.04,.28);
                        float coverage=smoothstep(alphaTest-edge,alphaTest+edge,diffuseColor.a);
                        if(coverage<=0.)discard;
                    `:'#include <alphatest_fragment>';
                    // Three r160 forces opaque alpha to 1. Restore the coverage
                    // for MSAA without enabling blending or sorting the trees.
                    if(mesh.material.alphaToCoverage)shader.fragmentShader=shader.fragmentShader.replace(
                        '#include <opaque_fragment>','#include <opaque_fragment>\ngl_FragColor.a=coverage;');
                }
                if(isTree||type==='wild_bush'){
                    // Как в обычных играх: дерево или куст между камерой и жителем
                    // целиком становится полупрозрачным (растр), а не с дыркой
                    // в кроне. Решение по стволу-отрезку, один раз на вершину.
                    const box=model.boundingBox,crown=.38*Math.max(box.max.x-box.min.x,box.max.z-box.min.z);
                    shader.uniforms.sightTarget=sightTarget;shader.uniforms.sightRoom=sightRoom;
                    shader.vertexShader='uniform vec3 sightTarget;varying float treeFade;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
                        {
                            vec3 low=(modelViewMatrix*instanceMatrix*vec4(0.,${(box.min.y+(isTree?.6:.1)).toFixed(3)},0.,1.)).xyz;
                            vec3 high=(modelViewMatrix*instanceMatrix*vec4(0.,${(box.max.y-(isTree?.4:.05)).toFixed(3)},0.,1.)).xyz;
                            float depth=-.5*(low.z+high.z),behind=sightTarget.z-depth;
                            vec2 a=low.xy/max(.3,-low.z),b=high.xy/max(.3,-high.z),s=-sightTarget.xy/max(.3,sightTarget.z);
                            vec2 ab=b-a;
                            float t=clamp(dot(s-a,ab)/max(1e-5,dot(ab,ab)),0.,1.);
                            float miss=length(s-a-ab*t)*max(.3,depth);
                            float reach=${crown.toFixed(3)}*length(instanceMatrix[0].xyz)+${isTree?'.45':'.3'};
                            treeFade=(1.-smoothstep(.7*reach,1.25*reach,miss))*smoothstep(.4,1.6,behind);
                            treeFade=max(treeFade,1.-smoothstep(1.2,3.,depth));
                        }`);
                    shader.fragmentShader='uniform float sightRoom;varying float treeFade;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
                        ${cut}
                        if(treeFade>.01){
                            float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
                            if(noise<treeFade*(.74+9.*sightRoom))discard;
                        }
                    `);
                }
                // A picked bilberry bush shows the next row of the plant atlas: the same bush without berries.
                if(type==='wild_berry')shader.vertexShader='attribute float picked;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv.y-=picked*'+(1/6).toFixed(6)+';');
            };
        }
        if(type==='wild_bush')light.applyTerrain(mesh.material);
        const roots=[];
        for(let i=0;i<positions.count;i++)if(positions.getY(i)<bottom+.035){
            roots.push([positions.getX(i),positions.getY(i),positions.getZ(i)]);
        }
        const pose=new THREE.Object3D();
        entries.forEach(([x,z,turn],i)=>{
            pose.position.set(x,ground(x,z),z);
            pose.rotation.y=turn*Math.PI/2;
            if(isTree) pose.scale.setScalar(.94+.11*(.5+.5*Math.sin(x*13+z*7)));
            // Meadow grass clumps knee-high at most, not waist-high: the 3D blades give the thickness.
            else if(type==='wild_bush'){
                const size=.54+.56*cottageShapes.hash(x,z,88);
                pose.scale.set(size*1.18,size*(.66+.28*cottageShapes.hash(x,z,89)),size);
            }
            else if(type==='wild_grass') pose.scale.setScalar(.42+.12*(.5+.5*Math.sin(x*11+z*5)));
            else pose.scale.setScalar(1);
            pose.updateMatrix();
            const m=pose.matrix.elements;
            // Wild plants grow upright: lean them only a little with the slope and seat
            // them by the average ground under their stems, so wide cards never lie flat.
            const upright=!isTree&&type!=='wild_rock';
            if(upright){tiltGardenBase(m,ground,x,z,.34);m[1]*=.3;m[9]*=.3;}
            let seat=Infinity,sum=0;
            for(const [rx,ry,rz] of roots){
                const wx=x+m[0]*rx+m[8]*rz,wz=z+m[2]*rx+m[10]*rz,y=ground(wx,wz)-(m[1]*rx+m[5]*ry+m[9]*rz);
                seat=Math.min(seat,y);sum+=y;
            }
            if(upright&&roots.length)seat=Math.min(sum/roots.length,ground(x,z)-(m[5]*bottom));
            m[13]=seat-(isTree?.045:.018);
            if(isTree){
                treeSlots.set(x+','+z,{mesh,i,base:pose.matrix.clone()});
                if(earth.felled.has(x+','+z))pose.matrix.makeScale(0,0,0);
            }
            mesh.setMatrixAt(i,pose.matrix);
            if(!isTree && type!=='wild_rock'){
                const key=Math.round(x)+','+Math.round(z);
                if(!undergrowth.has(key))undergrowth.set(key,[]);
                undergrowth.get(key).push([mesh,i]);
            }
        });
        landscape.track(mesh,type);
        if(isTree){mesh.userData.trunks=entries;treeMeshes.push(mesh);}
        scene.add(mesh);
    }));
    
    const outsideMaterial=new THREE.MeshLambertMaterial({map:land.material.map});
    // Тропы и колея используют один paint_dirt. Второй sampler той же картинки
    // занимал 17-й слот на видеокартах с лимитом 16 при включённых тенях.
    const forestFloor=wildSurfaceAtlas(THREE,await texture('models/ground-forest.webp'),await texture('models/rock.webp'),renderer.capabilities.isWebGL2);
    wildFloor.value=forestFloor;
    // The dense forest (frontier.js grove and trails): leaf litter under the trees and
    // earth footpaths, computed from the same curves that keep trees off the paths.
    const g=field.grove;
    const groveShader=`
            float gd=length((soilXZ-vec2(${g.cx}.,${g.cz}.))/vec2(${g.rx}.,${g.rz}.))+.10*sin(soilXZ.x*.21+soilXZ.y*.13)+.07*sin(soilXZ.y*.31-soilXZ.x*.17);
            float grove=1.-smoothstep(.82,1.,gd);
            // «Грибная гора» (frontier.js mushroomMount): лесная подстилка на склонах до границы леса.
            float mountD=length(soilXZ-vec2(${field.mushroomMount.x}.,${field.mushroomMount.z}.))/${field.mushroomMount.r}.+.06*sin(soilXZ.x*.23+soilXZ.y*.17);
            grove=max(grove,.8*(1.-smoothstep(.74,.96,mountD))*(1.-smoothstep(35.,39.,terrainPoint.y)));
            float pz=soilXZ.y,px=soilXZ.x,trail=1e3;
${field.trails.map(t=>{const u=t.along==='z'?'pz':'px',v=t.along==='z'?'px':'pz',n=x=>x.toFixed(3);
    return `            if(${u}>${n(t.from)}&&${u}<${n(t.to)})trail=min(trail,abs(${v}-(${n(t.c)}+${n(t.a1)}*sin(${u}*${n(t.f1)}+${n(t.p1)})+${n(t.a2)}*sin(${u}*${n(t.f2)}+${n(t.p2)})))/length(vec2(1.,${n(t.a1*t.f1)}*cos(${u}*${n(t.f1)}+${n(t.p1)})+${n(t.a2*t.f2)}*cos(${u}*${n(t.f2)}+${n(t.p2)}))));`;}).join('\n')}
            if(grove>.001||trail<3.){
                float litterMix=smoothstep(-.16,.17,pocket+.45*region);
                vec3 litter=mix(groundTile(0.,soilXZ*.33),groundTile(0.,vec2(-soilXZ.y,soilXZ.x)*.23+.4),litterMix);
                float moss=smoothstep(-.21,.14,-region-pocket*.75-weathering*.34);
                litter*=mix(vec3(.94,.92,.71),vec3(.45,.86,.54),moss);
                groundColor=mix(groundColor,litter,grove*(.61+.31*litterMix)*(1.-stone));
                float edge=1.04+.60*pocket+.68*weathering;
                float path=1.-smoothstep(.32,max(.48,edge+.38),trail);
                float centre=1.-smoothstep(.04,.67,trail+.23*weathering);
                vec3 pathDirt=mix(texture2D(paint_dirt,soilXZ*.4).rgb,texture2D(paint_dirt,vec2(soilXZ.y,-soilXZ.x)*.27+.3).rgb,litterMix);
                vec3 compact=mix(pathDirt*1.22,vec3(.215,.134,.067)*(.84+.72*weathering),.49*centre);
                vec3 verge=mix(litter,compact,.26+.74*path);
                groundColor=mix(groundColor,verge,path*(1.-stone));
            }`;
    // Existing Poly Haven gravel map. Sand is resident only near the quarry.
    const pitStone=await texture('models/ground-gravel.webp'),pitSand={value:pitStone};
    outsideMaterial.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,{pitStone:{value:pitStone},pitSand});
        shader.fragmentShader='uniform sampler2D pitStone,pitSand;\n'+shader.fragmentShader;
        Object.assign(shader.uniforms,{soilDetail:{value:grain},
            sandAtlas:{value:sandAtlas},sandMask:{value:sandMask},forestFloor:{value:forestFloor}});
        paint.applyLawn(shader);
        shader.vertexShader='attribute float dug;uniform sampler2D soilDetail;varying vec3 terrainPoint;varying vec2 soilBroad;varying float incline,cliffSide,digMask;\n'+shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\nsoilBroad=vec2(texture2D(soilDetail,position.xz*.00029+.37).r,texture2D(soilDetail,position.xz*.00127+.16).r)-.5;digMask=dug;terrainPoint=position;incline=1.-normal.y;cliffSide=smoothstep(-.24,.24,abs(normal.x)-abs(normal.z));');
        shader.fragmentShader=riverSandShader+wildSurfaceGLSL+'const vec3 meadowMean=vec3(.157,.261,.072);varying vec3 terrainPoint;varying vec2 soilBroad;varying float incline,cliffSide,digMask;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
            vec2 soilXZ=terrainPoint.xz,meadowSlope=vec2(0.);
            float bedGrit;
            // The pit has its own exposed cross-section. Skip the distant
            // mountain, riverbank and forest samples under the working floor.
            if(digMask>2.5){
                float wear=texture2D(soilDetail,soilXZ*.073).r-.5;
                float bank=smoothstep(.07,.38,incline);
                float depth=15.-terrainPoint.y+.11*sin(soilXZ.x*.4)+.33*wear;
                float road=smoothstep(3.,4.,digMask)*(1.-smoothstep(.035,.16,incline));
                // Unroll the bank outwards. A fixed projection direction
                // compresses the rock grain to lines on the opposite wall.
                vec2 radial=soilXZ-vec2(${quarryPlan.pit.x.toFixed(1)},${quarryPlan.pit.z.toFixed(1)});
                vec2 uv=soilXZ+radial*(terrainPoint.y-5.)*.74/max(30.,length(radial));
                vec3 earth=texture2D(paint_dirt,uv*.32).rgb;
                vec3 gravel=texture2D(pitStone,uv*.21).rgb;
                vec3 section=earth*vec3(1.16,.93,.77);
                if(depth<.58){
                    vec3 grass=texture2D(paint_grass,soilXZ*.38).rgb;
                    section=mix(grass*vec3(1.35,1.65,1.33),section,max(bank,smoothstep(.12,.58,depth)));
                }
                section=mix(section,earth*vec3(1.6,.87,.62),smoothstep(1.5,2.,depth));
                if(depth>3.45&&depth<6.94){
                    vec3 sand=texture2D(pitSand,uv*.28).rgb;
                    section=mix(section,sand*vec3(1.04,.99,.87),smoothstep(3.45,4.2,depth));
                }
                // The same broken rock face as on the hills around: the stone layer itself,
                // and only its cracks in the softer layers above.
                vec3 crag=groundTile(1.,uv*.13);
                float ribs=clamp(dot(crag,vec3(.30,.55,.15))/.118,.5,1.55);
                section*=mix(1.,ribs,bank*.55);
                section=mix(section,mix(gravel*vec3(.62,.63,.63),crag*vec3(1.5,1.47,1.4),bank),smoothstep(6.19,6.94,depth));
                float lamina=.5+.5*sin(depth*13.+wear*2.);
                section*=1.+wear*.55-bank*(.05+.08*pow(lamina,6.));
                section=mix(section,mix(earth,gravel,.38),road);
                bedGrit=texture2D(soilDetail,soilXZ*.47).r-.5;
                diffuseColor.rgb=section*(1.+bedGrit*.32);
            }else{
            vec2 span=vec2(${valley.width-1}.0,${valley.depth-1}.0);
            vec2 homeUV=(soilXZ-vec2(${vx0},${vz0}))/span;
            vec2 edge=clamp(homeUV,0.,1.);
            float blend=smoothstep(0.,5.,length((homeUV-edge)*span));
${wildGroundShader(true)}
            // The valley map and sand mask only matter near the valley (blend<1). Farther
            // away (most of the world: driving, the town) they add nothing: skip both reads.
            // Derivatives are taken before the branch, the same a plain texture2D would use.
            vec2 homeMapUV=sandMirror(vec2(homeUV.x,1.-homeUV.y));
            vec3 homeColor=groundColor;vec2 homeShore=vec2(0.);
#if __VERSION__ >= 300
            vec2 homeDx=dFdx(homeMapUV),homeDy=dFdy(homeMapUV),edgeDx=dFdx(edge),edgeDy=dFdy(edge);
            if(blend<1.){homeColor=textureGrad(map,homeMapUV,homeDx,homeDy).rgb;homeShore=textureGrad(sandMask,edge,edgeDx,edgeDy).rg;}
#else
            if(blend<1.){homeColor=texture2D(map,homeMapUV).rgb;homeShore=texture2D(sandMask,edge).rg;}
#endif
            groundColor=mix(homeColor,groundColor,blend);
            float height=terrainPoint.y-${riverLevel.toFixed(2)};
            float margin=height-1.65-.70*sin(soilXZ.y*.122+soilXZ.x*.16)-.45*sin(soilXZ.y*.29-soilXZ.x*.27)-.17*sin(soilXZ.y*.91+soilXZ.x*.47);
            vec2 shore=mix(homeShore,clamp(vec2((margin+1.5)/3.,(height+.45)/1.45),0.,1.),blend);
            // Карьер (quarry-ground.js): внизу не речной песок, а щебень и каменная пыль.
            float pit=step(300.,soilXZ.x)*step(12.,soilXZ.y)*step(soilXZ.x,480.)*step(soilXZ.y,160.);
            diffuseColor.rgb=mix(riverSand(groundColor,soilXZ,shore),groundColor,pit*smoothstep(.4,.9,digMask));
${paint.lawnShader}
            float bare=smoothstep(.02,.46,digMask*(1.+weathering*.6))*(1.-smoothstep(1.,2.,digMask));
            vec3 bareColor=vec3(.198,.102,.047)*(1.+weathering*.55);
            if(pit>.5&&bare>.01){
                float chips=texture2D(soilDetail,soilXZ*.61).r-.5,dust=texture2D(soilDetail,soilXZ*.017+.2).r-.5;
                bareColor=mix(vec3(.205,.182,.148),vec3(.292,.270,.232),smoothstep(-.2,.2,dust+weathering*.5))*(1.+chips*.42+weathering*.3);
            }
            diffuseColor.rgb=mix(diffuseColor.rgb,bareColor,bare);
            float turf=green*(1.-bare)*(1.-stone)*(1.-snow)*(1.-.84*grove)*smoothstep(.9,1.5,trail);
${groundDetailShader('terrainPoint.y','turf')}
                meadowSlope=(lawnRelief.rg*2.-1.)*turf*.85;
                bedGrit=grit;
            }
        `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
            float grit=bedGrit;
            normal=normalize(normal+(viewMatrix*vec4(meadowSlope.x,0.,meadowSlope.y,0.)).xyz);
${bedLight('terrainPoint.y')}
        `);
    };
    light.applyTerrain(outsideMaterial);
    {const own=outsideMaterial.onBeforeCompile;outsideMaterial.onBeforeCompile=function(shader,...args){own.call(this,shader,...args);globalThis.WorldWeather?.patchGround(shader);};}
    const wilderness=frontierScene(field,scene,mobile,templates,await texture('map-sprites.png'),outsideMaterial,earth,treeMeshes,treeSlots,water.material,landscape);
    // Горы за краем загруженной земли (far-hills.js): те же высоты, но грубой сеткой.
    const farHills=FarHills.create(THREE,scene,{height:field.mapHeight,water:riverLevel,snow:WorldWeather.uniforms.wxSnow,
        town:(x,z)=>typeof cityPlan!=='undefined'&&cityPlan.town(x,z),
        wood:(x,z)=>.5+.26*Math.sin(x*.047+z*.023)+.24*Math.cos(z*.053-x*.011)+field.groveMask(x,z)});
    // Рельеф из режима разработчика пришёл с сервера (или отменён): перестроить землю вокруг.
    if(typeof cityPlan!=='undefined')cityPlan.onRelief(()=>wilderness.reshape(null,true));
    // Real grass blades around the resident, out in the wild (not on paths, roads, water or rock).
    // On the home plot the blades grow on the painted lawn only: not on beds, paths,
    // flower beds, foundations or the sand by the river.
    const lawnPixels=(()=>{const img=land.material.map.image,c=document.createElement('canvas');c.width=img.width;c.height=img.height;
        const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0);return {w:c.width,h:c.height,data:g.getImageData(0,0,c.width,c.height).data};})();
    const homeLawn=(x,z)=>{
        const u=(x-vx0)/(valley.width-1),v=(z-vz0)/(valley.depth-1);
        if(u<0||v<0||u>1||v>1)return 1;   // усадьба в районе: обычная трава
        const i=Math.min(lawnPixels.w-1,Math.max(0,Math.floor(u*lawnPixels.w))),j=Math.min(lawnPixels.h-1,Math.max(0,Math.floor(v*lawnPixels.h)));
        const k=4*(j*lawnPixels.w+i),r=lawnPixels.data[k],g=lawnPixels.data[k+1],b=lawnPixels.data[k+2];
        return Math.max(0,Math.min(1,(g-Math.max(r*.97,b)-6)/18));
    };
    // The short meadow and the taller garden tufts must agree on the
    // actual painted edge, not just the nearest metre of the turf map.
    function rootCover(x,z){
        if(earth.foundationAt(x,z))return 0;
        const yard=globalThis.YardGround?.cover(x,z)??1;   // под столом и скамьёй трава не растёт
        if(!yard||!field.home(x,z))return yard;
        const lawn=homeLawn(x,z)*yard;
        if(!lawn||(earth.beds.size&&earth.bedAt(x,z)))return 0;
        if(!earth.beds.size&&!earth.landscape.size)return lawn;
        return lawn*Math.max(0,1-paint.cover(x,z,true)*3);
    }
    const wildAllow=(x,z)=>{
        if(pine?.clearing(x,z))return 0;
        let lawn=1;
        if(typeof cityPlan!=='undefined'&&cityPlan.paved(x,z))return 0;
        if(earth.foundationAt(x,z))return 0;   // пол дома/гаража — и за пределами двора
        if(field.home(x,z)){
            lawn=homeLawn(x,z)*Math.max(0,1-paint.cover(x,z,true)*3);
            if(lawn<=0)return 0;
        }
        if(typeof pitClear==='function'&&pitClear(x,z))return 0;
        if(typeof litterDumpClear==='function'&&litterDumpClear(x,z))return 0;
        if(typeof raceTrackClear==='function'&&raceTrackClear(x,z))return 0;
        if(typeof townBuildClear==='function'&&townBuildClear(x,z))return 0;
        if(typeof countryFarmClear==='function'&&countryFarmClear(x,z))return 0;
        if(typeof propertyYardClear==='function'&&propertyYardClear(x,z))return 0;
        const y=ground(x,z);
        if(y<riverLevel+.3||y>36)return 0;
        // Thin the meadow into sparse fringe tufts before it reaches bare sand.
        lawn*=clamp((sandMargin(x,z,y)+.32)*1.13,0,1);
        // В трясине трава не растёт, только редкие кочки по краю (bog.js).
        if(typeof bogAmount==='function')lawn*=1-clamp(bogAmount(x,z,y)*1.6,0,1);
        if(!lawn)return 0;
        const slope=Math.hypot(ground(x+1,z)-ground(x-1,z),ground(x,z+1)-ground(x,z-1))/2;
        if(slope>.9)return 0;
        const trail=field.trailDistance(x,z);
        if(trail<1)return 0;
        return lawn*(trail<1.8?.35:.9)*(1-.3*field.groveMask(x,z))*(1-Math.min(1,Math.max(0,(slope-.55)/.35)));
    };
    const grassBlades=createGrassBlades(THREE,{scene,mobile,ground,walker,wear:earth.grassWear,rootCover,allow:wildAllow});
    const trailBits=trailScatter(THREE,scene,mobile,world,field,ground,earth);
    // Мшистые камни, пни, брёвна, папоротники и цветы Poly Haven вокруг жителя (nature-props.js).
    const natureProps=typeof createNatureProps==='function'?createNatureProps(THREE,{scene,mobile,ground,field,earth,world,
        allow:wildAllow,applyLight:m=>light.applyTerrain(m)}):null;
    if(natureProps){collision.add((x0,z0,x1,z1,out)=>natureProps.solids(x0,z0,x1,z1,out));window.natureProps=natureProps;}
    grassBlades.mesh.userData.skipSunCast=true;
    light.applyTerrain(grassBlades.mesh.material);
    light.applyTerrain(grassBlades.flowers.material);
    let grassLand=-1,grassRevision=-1,grassTerrain=-1,grassWild=-1;
    // Small contact shadows follow the feet without a second scene render.
    const pixels=new Uint8Array(32*32*4);
    for(let y=0;y<32;y++) for(let x=0;x<32;x++){
        const radius=((x-15.5)**2+(y-15.5)**2)/240;
        const offset=(y*32+x)*4;
        pixels.set([38,38,26,Math.round(92*Math.max(0,1-radius)**2)],offset);
    }
    const shadowMap=new THREE.DataTexture(pixels,32,32);
    shadowMap.magFilter=THREE.LinearFilter;shadowMap.needsUpdate=true;
    const shadeMaterial=new THREE.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
    const shadePlane=new THREE.PlaneGeometry(1,1);
    const actorShadows=[];
    const shadeAxis=new THREE.Vector3(0,0,1);
    const heights={resident:1.76,horse:1.85,wolf:1,husky:.66,stag:2.2,deer:1.43,fox:.57,bear:1.25};
    // Какие звери попадают в кадр (см. цикл зверей в кадре игры).
    const animalView=new THREE.Frustum(),animalViewMatrix=new THREE.Matrix4(),animalSphere=new THREE.Sphere();let animalFrame=0;
    // Реалистичные модели со Sketchfab (авторы в models/CREDITS.md). Косуля и хаски сделаны
    // из оленя и волка (tools/animal-coats.mjs).
    const animalModels={stag:'elk',bear:'bear',horse:'horse-real',wolf:'wolf-real',deer:'deer-real',husky:'husky-real'};
    async function spawn(type){
        const actor=await loadForestActor(type,heights[type],type==='resident'?chosen:animalModels[type]||type,type==='resident'&&typeof PersonLook!=='undefined'?PersonLook.mine():null,
            {shapes:['muscle']});   // мышцы героя растут от спорта (ride.js)
        const shadow=new THREE.Mesh(shadePlane,shadeMaterial);
        const size=type==='fox'?.85:['deer','horse','stag','bear'].includes(type)?1.8:1;
        shadow.scale.set(size,size*1.2,1);
        // Зверь появляется, когда видеокарта уже собрала его программы (gpu-warm.js).
        if(typeof prepareObject==='function')await prepareObject(renderer,scene,camera,actor.body);
        actorShadows.push({body:actor.body,shadow});scene.add(actor.body,shadow);
        return actor;
    }

    const wildlife=createWildlife(world,floor),animals=wildlife.animals;
    if(lost)return;
    loadingStep(42,'Загружаем персонажа…');window.walkDiagnostics?.mark?.(1);
    // Only the resident is needed to start playing; animals arrive in the background.
    const person=await spawn('resident');
    globalThis.ModelView?.attach(renderer,person);
    globalThis.BizCrew?.meet(person);
    const resident=person.body;
    let snowUp=0;
    const poseShade=mobile?mobilePoseShade(THREE,person,sun):null;
    // remember what the resident is doing so other players can see the same motion
    let selfAnim='idle',selfRate=24;
    {const play=person.play.bind(person);person.play=(mood,...args)=>{selfAnim=mood;selfRate=args[0];return play(mood,...args);};}
    resident.rotation.order='YXZ';
    // Живой слой героя: эмоции зовут через AnimLayers.emote(...), взгляд ищем ниже в кадре.
    if(typeof AnimLayers!=='undefined')AnimLayers.hero=person.life;
    // Объятия и «за руку» из семей: повернуться к партнёру и сыграть движение.
    const pairPose=createPairPose(),salePhone=document.getElementById('sale-phone');
    let embracing=null,previousPartner=null;
    addEventListener('riverside:hug',e=>{
        const d=e.detail||{};
        if(Number.isFinite(d.x)&&Number.isFinite(d.z))resident.rotation.y=Math.atan2(d.x-resident.position.x,d.z-resident.position.z)+Math.PI;
        if(d.withUid)embracing={uid:d.withUid,kind:d.kind==='hand'?'hand':'hug',left:2.7};
        person.gesture?.(d.kind==='hand'?'hand':'hug');
    });
    const lookPoint=new THREE.Vector3(),workPoint=new THREE.Vector3();
    let lookTimer=0,lookFound=false,lookResident=null;
    // Отдаём предпочтение собеседнику в поле зрения. Точку берём у
    // головы модели, чтобы взрослый не смотрел поверх головы ребёнка.
    function findLook(p){
        lookResident=social.focus(lookResident);
        lookFound=!!lookResident;
        let best=lookResident?lookResident.body.position.distanceTo(p):Infinity;
        const fx=-Math.sin(resident.rotation.y),fz=-Math.cos(resident.rotation.y);
        const inView=(x,z,d)=>d>.12&&(x-p.x)*fx+(z-p.z)*fz>-.2*d;
        for(const a of animals){
            if(!a.actor||a.sleeping)continue;
            const d=Math.hypot(a.x-p.x,a.z-p.z);
            if(d<6&&d+1.5<best&&inView(a.x,a.z,d)&&collision.clearInteraction(p.x,p.z,a.x,a.z)){best=d+1.5;lookResident=null;lookPoint.set(a.x,(a.y??floor(a.x,a.z))+.7,a.z);lookFound=true;}
        }
    }
    const joints=person.joints;
    const [swimLine,restLine]={resident:[1.02,1.41],mark:[1.10,1.42],lina:[1.12,1.43],ilya:[1.12,1.45],
        elina:[.59*person.height,.79*person.height],girl:[.59*person.height,.79*person.height]}[chosen];
    const prize=makeCatchFish(),rewardPoint=new THREE.Vector3();
    prize.visible=false;scene.add(prize);
    const hookFish=new THREE.Sprite(new THREE.SpriteMaterial({transparent:true,depthWrite:false}));
    const fishViews={};
    for(const id of ['salmon','perch','catfish']){
        const tex=new THREE.TextureLoader().load('models/landing-'+id+'.webp');
        tex.colorSpace=THREE.SRGBColorSpace;tex.repeat.x=.25;fishViews[id]=tex;
    }
    hookFish.visible=false;scene.add(hookFish);
    let yaw=0,pitch=.58,zoomScale=1,fishZoom=1,look=null,target=null;
    let viewBlend=0,fishHeading=0,fishReach=0,followDistance=11.5,focusHeight=null;
    const cameraPrefs=bindCameraSettings(),followCamera=chaseCamera(cameraPrefs),clearBank=quarryCamera((x,z)=>{
        // Житель внизу у воды, а камера за мостом: мост закрывает его так же, как гора.
        const over=cityPlan.deck(x,z,.55);
        return over!=null&&resident.position.y<over-1?over+1.1:ground(x,z);
    });
    const keys=new Set(), ray=new THREE.Raycaster();
    const motionState=residentMotion();
    const fishing=fishingTrip(world,earth,()=>resident.position,p=>{
        target=p?new THREE.Vector3(p.x,ground(p.x,p.z),p.z):null;if(!p)motionState.stop();hint.hidden=true;
    },person.react,()=>garden.showPage('angling'));
    function barkRadius(p,angle){
        const slot=treeSlots.get(p.x+','+p.z);
        if(!slot)return;
        const trunk=new THREE.Mesh(slot.mesh.geometry,slot.mesh.material);
        trunk.matrixWorld.copy(slot.base);
        const dir=new THREE.Vector3(Math.sin(angle),0,Math.cos(angle));
        const origin=new THREE.Vector3(p.x,ground(p.x,p.z)+1.08,p.z).addScaledVector(dir,-1.8);
        const hit=new THREE.Raycaster(origin,dir,0,2.8).intersectObject(trunk)[0];
        if(hit)return Math.max(.04,1.8-hit.distance);
    }
    const garden=gardenWork(world,earth,poses,()=>resident.position,p=>{
        target=p?new THREE.Vector3(p.x,ground(p.x,p.z),p.z):null;if(!p)motionState.stop();
        return target;
    },()=>fishing.interrupt(),overlay,barkRadius,collision,()=>target);
    const life=lifeHud(earth,garden,p=>{
        if(!globalThis.objectActs?.paused&&!globalThis.walkRide?.riding)globalThis.objectActs?.clearQueue?.();fishing.interrupt();target=new THREE.Vector3(p.x,ground(p.x,p.z),p.z);
    },person.react);
    const quests=createQuests(earth,{showPage:p=>garden.showPage(p),openBag:life.openBag});
    globalThis.Mood?.start(earth,{hero:ResidentChoice.selected,react:person.react});
    globalThis.Hygiene?.attach(scene);
    const pickupRoute=createPickupRoute({collision,ground,current:()=>target,
        walkTo:p=>{
            if(p){fishing.interrupt();garden.cancel();acts.cancel();}
            target=p?new THREE.Vector3(p.x,ground(p.x,p.z),p.z):null;
            if(!p)motionState.stop();
            return target;
        },message:t=>{hint.textContent=t;hint.hidden=!t;}});
    const berries=templates.has('wild_berry')?createWildBerries(THREE,{mesh:templates.get('wild_berry'),entries:groups.get('wild_berry'),earth,
        pickupRoute,
        message:t=>{hint.textContent=t;hint.hidden=!t;},react:person.react}):{tap:()=>false,update(){},cancel(){},picking:null};
    const focusRing=new THREE.Mesh(new THREE.RingGeometry(.45,.50,40),
        new THREE.MeshBasicMaterial({color:0xbaf5cf,side:THREE.DoubleSide,transparent:true,opacity:.88,depthWrite:false}));
    focusRing.geometry.rotateX(-Math.PI/2);
    const ringVertices=focusRing.geometry.attributes.position,pinPoint=new THREE.Vector3();
    ringVertices.setUsage(THREE.DynamicDrawUsage);
    focusRing.frustumCulled=false;
    let ringRevision=-1,ringImprint=-1;
    scene.add(focusRing);focusRing.visible=false;
    // The chosen resident is marked by a green crystal that floats and turns above the head.
    const crystal=new THREE.Group();
    {
        const gem=new THREE.OctahedronGeometry(.12,0);gem.scale(1,1.85,1);
        const body=new THREE.Mesh(gem,new THREE.MeshPhongMaterial({color:0x3fd25e,emissive:0x1d7a32,emissiveIntensity:.55,specular:0xd8ffe0,shininess:90,flatShading:true,transparent:true,opacity:.93}));
        const glow=new THREE.Mesh(new THREE.OctahedronGeometry(.16,0).scale(1,1.85,1),new THREE.MeshBasicMaterial({color:0x8dffa6,transparent:true,opacity:.18,depthWrite:false}));
        crystal.add(body,glow);crystal.renderOrder=5;scene.add(crystal);
    }
    const axe=makeWoodAxe();axe.visible=false;scene.add(axe);
    const logs=groundTimber(scene,earth,ground);
    let falling=null,felledCount=earth.felled.size;
    function updateTimber(work,dt){
        if(work?.felled&&work.tree!=='willow'&&!work.fallStarted){
            work.fallStarted=true;
            const slot=treeSlots.get(work.x+','+work.z);
            if(slot)falling={...slot,yaw:work.yaw,t:0};
        }
        if(falling){
            const f=falling;f.t=Math.min(1,f.t+dt/.76);
            const turn=new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(-Math.cos(f.yaw),0,Math.sin(f.yaw)),1.47*f.t*f.t);
            const pose=turn.multiply(f.base).copyPosition(f.base);
            if(f.t===1){pose.makeScale(0,0,0);falling=null;}
            f.mesh.setMatrixAt(f.i,pose);f.mesh.instanceMatrix.needsUpdate=true;
        }
        if(earth.felled.size!==felledCount){felledCount=earth.felled.size;light.refreshForest();}
    }
    const chips=woodChips(scene);
    const spade=await loadGardenSpade();spade.visible=false;scene.add(spade);
    const cottage=createCottageGarden(THREE,scene,world,ground,earth,light);
    warmAhead();
    const garageDoors=createGarageDoors(THREE,scene,earth);
    const roofs=createRoofs(THREE,scene,earth,{ground,wallFace:cottage.wallFace});globalThis.walkRoofs=roofs;
    const furniture=createFurniture(THREE,scene,{camera,earth,cottage,floorAt:(x,z)=>earth.foundationAt(x,z)?.deck??floor(x,z),
        menu:document.querySelector('#landscape-menu'),closeCatalog:()=>garden.closeCatalog(),openBuild:()=>garden.showPage('building'),
        message:t=>{hint.textContent=t;hint.hidden=!t;},reveal:p=>showItem(p),
        // Ближайшее свободное место на том же полу и не за стеной. Сидящего и спящего поднимает object-acts.js.
        stepAside(){
            if(acts.acting||tractor.driving||ride.riding||city.busy)return;
            const p=resident.position;
            for(let r=.3;r<=4;r+=.3)for(let i=0,n=Math.ceil(r*12);i<n;i++){
                const x=p.x+Math.sin(i/n*Math.PI*2)*r,z=p.z+Math.cos(i/n*Math.PI*2)*r;
                if(Math.abs(floor(x,z)-p.y)>.4||!collision.free(x,z)||!collision.noWall(p.x,p.z,x,z))continue;
                stopInput();target=null;motionState.stop();p.set(x,floor(x,z),z);return;
            }
        }});
    // Новая вещь появляется возле жителя, а не в точке (0,0) на дне реки (20.12.2026).
    globalThis.yardLamps=()=>furniture.yardLamps(ground);
    furniture.setFocus(()=>({x:resident.position.x,z:resident.position.z}));
    // Меню действий у мебели: сесть, поспать, смотреть ТВ… (object-acts.js)
    const acts=createObjectActs(THREE,{scene,garden,apartmentItems:()=>city?.homes.active?.items,inTransit:()=>tractor.driving||tractor.approaching||ride.riding||ride.boarding.state,blocked:()=>garden.building||city.busy||social.open||fishing.cast||body.falling||body.climbing,furniture,collision,earth,person,resident,camera,occupant:item=>social.occupant(item),hero:()=>ResidentChoice.selected,
        walkTo:p=>{fishing.interrupt();garden.cancel();berries.cancel();target=p?new THREE.Vector3(p.x,ground(p.x,p.z),p.z):null;if(!p)motionState.stop();return target;},
        currentTarget:()=>target,message:t=>{hint.textContent=t;hint.hidden=!t;},react:person.react});
    // Житель сам подходит к месту по значку над ним (season-park.js).
    globalThis.walkHeroTo=p=>{fishing.interrupt();target=new THREE.Vector3(p.x,floor(p.x,p.z),p.z);};
    globalThis.objectActs=acts;   // полив из меню грядки (life-hud.js)
    // Велосипед и самокат (ride.js): купить в «Инструментах».
    const ride=createRide(THREE,{resident,person,earth,field,
        canStand:(x,z)=>(frozen||ground(x,z)>riverLevel)&&collision.free(x,z,.22)&&
            collision.clearInteraction(resident.position.x,resident.position.z,x,z)&&
            Math.abs(floor(x,z)-resident.position.y)<.34,
        floor,water:(x,z)=>riverLevel-floor(x,z),
        walkTo:(x,z)=>{fishing.interrupt();const spot=target=new THREE.Vector3(x,floor(x,z),z);return ()=>target===spot;},
        stop:motionState.stop,message:t=>{hint.textContent=t;hint.hidden=!t;},closeCatalog:()=>garden.closeCatalog()});
    globalThis.walkRide=ride;
    const flowers=templates.has('wild_flowers')?createFlowerPicking(THREE,{mesh:templates.get('wild_flowers'),entries:groups.get('wild_flowers'),earth,acts,
        message:t=>{hint.textContent=t;hint.hidden=!t;},react:person.react}):{tap:()=>false,update(){}};
    // Фруктовые деревья: посадить саженец, поливать, трясти (plant-life.js).
    const orchard=createOrchard(THREE,{scene,template:templates.get('forest_oak'),ground,earth,acts,collision,
        bump:(x,z)=>treeBump.value.set(x,z,elapsed,.35),message:t=>{hint.textContent=t;hint.hidden=!t;},react:person.react,openMenu:acts.menuAt,sightTarget,sightRoom});
    globalThis.orchard=orchard;
    // Уход за огородом в мире: засуха, сорняки, жуки, компост; объёмные значки над грядками (garden-care.js).
    const gardenCare=typeof createGardenCare==='function'?createGardenCare(THREE,{scene,earth,garden,acts,ground,camera,mobile,
        openCell:(p,e)=>life.open(p,e),message:t=>{hint.textContent=t;hint.hidden=!t;},react:person.react}):null;
    globalThis.gardenCare=gardenCare;globalThis.walkResident=resident;   // для проверки
    const farm=createFarm(THREE,scene,{earth,ground,closeCatalog:()=>garden.closeCatalog(),
        message:t=>{hint.textContent=t;hint.hidden=!t;}});
    // Домашние питомцы: кошка и собака живут в доме (pets.js).
    const pets=typeof createPets==='function'?createPets(THREE,scene,{earth,floor,ground,furniture,acts,person,
        raining:()=>weather?.raining,covered:roofs.coveredAt,
        get collision(){return collision;},message:t=>{hint.textContent=t;hint.hidden=!t;},hero:()=>resident.position}):null;
    // The «Предметы» button doubles as «Готово» while furniture or paint panels are open.
    const designButton=document.querySelector('#design'),panelOpen=()=>furnitureOpen()||decor.active;
    const furnitureOpen=()=>furniture.active||!document.querySelector('#furn-shelf')?.hidden;
    let panelWasOpen=false;
    function syncPanelButton(){
        const open=panelOpen();
        if(open){designButton.textContent='Готово';designButton.setAttribute('aria-pressed','true');}
        else if(panelWasOpen&&document.querySelector('#landscape-menu').hidden&&document.querySelector('#build-bar')?.hidden!==false)designButton.textContent='Предметы';
        // T3 №5: стройка закрылась, а на кнопке осталось «Готово» — возвращаем «Предметы» с сундуком.
        else if(!open&&/Готово/.test(designButton.textContent)&&!garden.building&&!garden.enabled&&!farm.active&&!cityDev.active&&
            document.querySelector('#landscape-menu')?.hidden&&document.querySelector('#build-bar')?.hidden!==false&&document.querySelector('#bm')?.hidden!==false){
            designButton.textContent='Предметы';designButton.setAttribute('aria-pressed','false');
        }
        panelWasOpen=open;
    }
    designButton.addEventListener('click',e=>{
        if(!panelOpen())return;
        e.stopImmediatePropagation();furniture.exit();decor.stop();syncPanelButton();
    },true);
    document.addEventListener('keydown',e=>{
        if(e.key==='Escape'&&panelOpen()&&!document.querySelector('dialog[open]')){e.preventDefault();e.stopImmediatePropagation();furniture.exit();decor.stop();syncPanelButton();}
    },true);
    // Wall view, as in a house builder: walls up, cutaway (the walls between the camera
    // and a room are lowered) or all walls down.
    globalThis.loweredWalls=new Set();
    let wallSignature='';
    // Камера стройки (12.12.2026, «чтобы было удобно»):
    //  кнопки справа — ⟲ ⟳ повернуть на 45°, угол (сбоку → под углом → сверху), ⌂ к дому, ✋ двигать пальцем;
    //  компьютер — правая кнопка мыши крутит и наклоняет, средняя (или пробел + левая) двигает,
    //  колесо приближает к курсору, WASD/стрелки двигают камеру, Q/E поворачивают, R — угол, H — к дому;
    //  телефон/планшет — двумя пальцами двигать, щипок — приблизить, поворот пальцев — повернуть.
    //  Всё плавное: камера доезжает до цели, а не прыгает. Низ экрана, закрытый меню, не считается —
    //  дом виден над меню (сдвиг кадра, setViewOffset).
    let yawGoal=null,camPan=false,pitchGoal=null,focusGoal=null,spaceHeld=false;
    // Зашёл в магазин, пекарню, кафе, больницу или полицию: камера плавно встаёт у двери
    // и смотрит вглубь комнаты, на прилавок и работника (а не на улицу через стекло).
    // Дверь заведения — на локальной +Z стороне (city-venues.js), камера = фокус − (sin yaw, cos yaw)·d.
    let roomSeen=null,roomGoal=null;
    function roomTurn(dt,touching){
        const room=city.room||null;
        if(room!==roomSeen){
            roomSeen=room;
            roomGoal=room&&!freeCam?(room.item.r||0)+Math.PI:null;
            if(roomGoal!==null){pitch=Math.max(pitch,.5);}
        }
        if(aimAt&&!room&&!freeCam){
            const p=resident.position;roomGoal=Math.atan2(aimAt.x-p.x,aimAt.z-p.z);aimAt=null;
        }
        if(roomGoal===null)return false;
        if(touching){roomGoal=null;return false;}
        const turn=Math.atan2(Math.sin(roomGoal-yaw),Math.cos(roomGoal-yaw));
        if(Math.abs(turn)<.01){yaw+=turn;roomGoal=null;return false;}
        yaw+=turn*(-Math.expm1(-dt*4));
        return true;
    }
    const camAngles=[['side',.62,'Сбоку'],['tilt',.95,'Под углом'],['top',1.38,'Сверху']];
    let camAngle=1;
    const camIcon={
        left:'<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/></svg>',
        right:'<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4.5h-4.5"/></svg>',
        side:'<svg viewBox="0 0 24 24"><path d="M3 18h18"/><path d="M6 18v-6l5-4 5 4v6"/><circle cx="20" cy="11" r="1.6"/></svg>',
        tilt:'<svg viewBox="0 0 24 24"><path d="M3 19h18"/><path d="M6 19v-6l5-4 5 4v6"/><circle cx="19.5" cy="5" r="1.6"/><path d="m18 6.5-3 3" stroke-dasharray="1.5 1.5"/></svg>',
        top:'<svg viewBox="0 0 24 24"><rect x="5" y="9" width="14" height="11" rx="1"/><path d="M9 9v11M5 14.5h4"/><circle cx="12" cy="3.5" r="1.6"/></svg>',
        home:'<svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 9.8V20h13V9.8"/><circle cx="12" cy="14.5" r="2.2"/></svg>',
        pan:'<svg viewBox="0 0 24 24"><path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12V4.5a1.5 1.5 0 0 1 3 0V12V6a1.5 1.5 0 0 1 3 0v7"/><path d="M17 10.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-2.7L4.3 14a1.5 1.5 0 0 1 2.4-1.8L8 14"/></svg>',
    };
    const camPanel=document.createElement('div');camPanel.id='build-camera';camPanel.hidden=true;
    camPanel.innerHTML=`<button type="button" data-cam="left" title="Повернуть влево (Q)" aria-label="Повернуть камеру влево">${camIcon.left}</button><button type="button" data-cam="right" title="Повернуть вправо (E)" aria-label="Повернуть камеру вправо">${camIcon.right}</button>`+
        `<button type="button" data-cam="top" class="bc-wide" title="Угол камеры (R)" aria-label="Угол камеры"></button>`+
        `<button type="button" data-cam="home" title="К дому (H)" aria-label="Камера к дому">${camIcon.home}</button><button type="button" data-cam="pan" aria-pressed="false" title="Двигать камеру пальцем" aria-label="Двигать камеру пальцем">${camIcon.pan}</button>`;
    document.body.append(camPanel);
    const camCss=document.createElement('style');camCss.textContent=`#build-camera{position:fixed;right:max(10px,env(safe-area-inset-right));top:calc(max(10px,env(safe-area-inset-top)) + 106px);z-index:6;
      display:grid;grid-template-columns:1fr 1fr;gap:5px;width:116px}#build-camera[hidden]{display:none}
      #build-camera:not([hidden]){animation:bc-in .25s ease-out}@keyframes bc-in{from{opacity:0;transform:translateX(14px)}}
      #build-camera button{min-height:42px;border-radius:12px;border:1px solid #cfd6c6;background:#fbfaf5f2;color:#24302a;font:700 12px var(--ui-font,system-ui);box-shadow:0 2px 8px #0002;padding:4px;
        display:flex;align-items:center;justify-content:center;gap:5px;transition:background .15s,transform .12s,color .15s}
      #build-camera button:active{transform:scale(.93)}
      #build-camera svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:0 0 auto}
      #build-camera .bc-wide{grid-column:span 2;flex-direction:column;gap:1px;min-height:50px}
      #build-camera .bc-dots{display:flex;gap:3px}#build-camera .bc-dots i{width:5px;height:5px;border-radius:50%;background:#c9d0c0;transition:background .2s}#build-camera .bc-dots i.on{background:#3d7a52}
      #build-camera button[aria-pressed=true]{background:#276b70;color:#fff;border-color:#276b70}
      /* Телефон: кнопки камеры одним рядом под верхней строкой, а не столбиком поверх дома (22.12.2026) */
      @media (max-width:480px){#build-camera{grid-template-columns:repeat(5,1fr)}
        #build-camera button{min-height:44px}#build-camera .bc-wide{grid-column:auto;min-height:44px;gap:2px}#build-camera .bc-wide>span:first-child>span{display:none}}
      @media (max-height:460px){#build-camera button{min-height:36px}#build-camera .bc-wide{min-height:40px}#build-camera .bc-wide span{display:none}}`;
    document.head.append(camCss);
    function paintCamPanel(){
        const [k,,label]=camAngles[camAngle];
        camPanel.querySelector('[data-cam=top]').innerHTML=`<span style="display:flex;align-items:center;gap:5px">${camIcon[k]}<span>${label}</span></span><span class="bc-dots">${camAngles.map((_,i)=>`<i class="${i===camAngle?'on':''}"></i>`).join('')}</span>`;
        camPanel.querySelector('[data-cam=pan]').setAttribute('aria-pressed',String(camPan));
    }
    // поворот камеры стройки — шагами по 90°, всегда вдоль сторон участка (T3 №17)
    const squareYaw=y=>Math.round(y/(Math.PI/2))*(Math.PI/2);
    function setCamAngle(i){camAngle=(i+camAngles.length)%camAngles.length;pitchGoal=camAngles[camAngle][1];paintCamPanel();}
    function camHome(){const site=buildSite(resident.position);focusGoal=site.center;buildZoom=site.zoom;frameHouse(site);}
    // Кадр по дому: стены (или крыша) не прячутся под верхними кнопками. Пользователь подвинул
    // или приблизил сам — кадр больше не поправляем.
    let framed=null,frameLift=0,ownView=false;
    function moveView(){framed=null;ownView=true;}
    function frameHouse(site){ownView=false;framed=site?.box?{box:site.box,focus:site.center.clone(),min:1.3,key:'',level:site.level,revision:earth.revision}:null;if(!framed)frameLift=0;}
    function keepFrame(){
        if(!framed)return;
        // Дом вырос (сдвинули стену, пристроили комнату) — кадр растёт вместе с ним.
        // (этажи пересчитываются в этом же кадре позже, поэтому смотрим на следующем).
        if(framed.revision!==earth.revision){framed.revision=earth.revision;framed.stale=framed.level;}
        else if(framed.stale){
            framed.stale=false;
            const level=levels.focus||levels.nearby?.[0],site=level&&houseBox(level,buildPick==='roof');
            if(site&&!site.box.equals(framed.box)){focusGoal=site.center;frameHouse(site);}
        }
        const cover=keptCover,turn=yawGoal??yaw,tilt=pitchGoal??pitch,w=hostSize.w,h=Math.max(1,hostSize.h);
        const key=[Math.round(cover/8),turn.toFixed(2),tilt.toFixed(2),w,h].join();
        if(key===framed.key)return;framed.key=key;
        const r=camPanel.getBoundingClientRect(),row=r.width>innerWidth*.6;
        const fit=fitBuildView(THREE,camera,{box:framed.box,focus:framed.focus,yaw:turn,pitch:tilt,w,h,
            top:row?r.bottom+4:Math.min(74,h*.14),bottom:cover+8,side:row||h<460?8:Math.min(132,w*.13),min:framed.min});
        buildZoom=fit.zoom;frameLift=fit.lift-coverShift();
    }
    const coverShift=()=>Math.min(keptCover*.5,innerHeight*.22);
    camPanel.onclick=e=>{
        const k=e.target.closest('button')?.dataset.cam;if(!k)return;
        if(k==='left'||k==='right')yawGoal=squareYaw((yawGoal??yaw)+Math.PI/2*(k==='left'?-1:1));
        if(k==='top')setCamAngle(camAngle+1);
        if(k==='home')camHome();
        if(k==='pan'){camPan=!camPan;hint.textContent=camPan?'Двигай камеру одним пальцем. Нажми ✋ ещё раз, чтобы снова строить.':'Можно строить.';hint.hidden=false;}
        paintCamPanel();
    };
    const typing=typingInControl;
    window.addEventListener('keydown',e=>{
        if(e.code==='Space'&&!typing(e)&&!camPanel.hidden){spaceHeld=true;if(e.target===document.body)e.preventDefault();}
        if(camPanel.hidden||typing(e)||e.ctrlKey||e.metaKey||e.altKey)return;
        if(e.code==='KeyQ')yawGoal=squareYaw((yawGoal??yaw)-Math.PI/2);
        if(e.code==='KeyE')yawGoal=squareYaw((yawGoal??yaw)+Math.PI/2);
        if(e.code==='KeyR')setCamAngle(camAngle+1);
        if(e.code==='KeyH')camHome();
    });
    window.addEventListener('keyup',e=>{if(e.code==='Space')spaceHeld=false;});
    window.addEventListener('blur',()=>{spaceHeld=false;});
    // Сколько пикселей снизу закрыто панелями стройки — на столько поднимаем картинку (наполовину).
    let viewShift=0,keptCover=0,menuOpenFor=0;
    function bottomCover(){
        let top=innerHeight;
        // Значки мебели (#furn-bar) не считаем: они у самой вещи, и из-за них кадр прыгал под пальцем.
        for(const id of ['bm','build-bar','decor-bar']){
            const el=document.getElementById(id);if(!el||el.hidden||el.classList.contains('bm-leaving'))continue;
            const r=el.getBoundingClientRect();if(r.height&&r.width>innerWidth*.3&&r.top>innerHeight*.35)top=Math.min(top,r.top);
        }
        return Math.max(0,innerHeight-top);
    }
    function updateBuildCamera(dt){
        camPanel.hidden=!freeCam;
        // камера сдвинулась под пальцем в прошлом кадре — вещь остаётся под ним
        if(look?.edge){look.edge=false;const {ray:r,hit}=pointerRay({clientX:look.x,clientY:look.y});furniture.dragTo(r,hit?.point);}
        followHeldItem(dt);
        // Measuring the panels makes the browser lay out the page: only in building mode.
        // 22.12.2026: раньше сдвиг держался не всегда — после покупки меню мелькало на два кадра,
        // и дом прыгал вверх из-под пальца. Теперь кадр сдвинут, только пока меню правда открыто.
        // Пока палец тянет рамку или вещь, картинка не двигается.
        if(freeCam&&!look){
            const bm=document.getElementById('bm'),open=bm&&!bm.hidden&&!bm.classList.contains('bm-leaving');
            const opened=open&&menuOpenFor<=.15&&menuOpenFor+dt>.15;
            menuOpenFor=open?menuOpenFor+dt:0;
            if(!open||menuOpenFor>.15)keptCover=bottomCover();
            // Меню открылось и закрыло половину экрана: дом встаёт в оставшееся окно, если камеру не двигали.
            const level=opened&&!ownView&&(levels.focus||levels.nearby?.[0]);
            if(level){const site=houseBox(level,buildPick==='roof');focusGoal=site.center;frameHouse(site);}
            keepFrame();
        }else if(!freeCam){keptCover=menuOpenFor=frameLift=0;framed=null;ownView=false;}
        const want=freeCam?coverShift()+frameLift:0;
        viewShift+=(want-viewShift)*(-Math.expm1(-dt*7));if(Math.abs(want-viewShift)<.5)viewShift=want;
        const w=hostSize.w,h=Math.max(1,hostSize.h);
        if(Math.abs(viewShift)>.5)camera.setViewOffset(w,h,0,Math.round(viewShift),w,h);
        else if(camera.view?.enabled)camera.clearViewOffset();
        if(!freeCam){if(camPan||camAngle!==1){camPan=false;camAngle=1;paintCamPanel();}yawGoal=null;pitchGoal=null;focusGoal=null;return;}
        if(yawGoal!==null){const k=-Math.expm1(-dt*8);yaw+=(yawGoal-yaw)*k;if(Math.abs(yawGoal-yaw)<.002){yaw=yawGoal;yawGoal=null;}}
        if(pitchGoal!==null){const k=-Math.expm1(-dt*7);pitch+=(pitchGoal-pitch)*k;if(Math.abs(pitchGoal-pitch)<.002){pitch=pitchGoal;pitchGoal=null;}}
        if(focusGoal){
            camFocus.lerp(focusGoal,-Math.expm1(-dt*6));
            if(camFocus.distanceTo(focusGoal)<.02){camFocus.copy(focusGoal);focusGoal=null;}
        }
        // WASD и стрелки двигают камеру (житель в стройке стоит)
        if(!document.activeElement?.closest?.('input,textarea,select')){
            const fw=Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
            const rt=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
            if(fw||rt){
                moveView();focusGoal=null;const v=dt*(5+4*buildZoom)*(keys.has('ShiftLeft')||keys.has('ShiftRight')?2:1),sy=Math.sin(yaw),cy=Math.cos(yaw);
                camFocus.x=clamp(camFocus.x+(sy*fw-cy*rt)*v,-field.limit,field.limit);
                camFocus.z=clamp(camFocus.z+(cy*fw+sy*rt)*v,-field.limit,field.limit);
                camFocus.y=buildFocusHeight();
            }
        }
    }
    paintCamPanel();
    // Вид дома (просьба 14.12.2026).
    // Игра: ближайший дом во дворе и внутри — крыши нет, стены со стороны камеры опущены (полуоткрытая комната)
    //   на всех видимых этажах. В стройке разрез ограничен выбранным этажом.
    // Стройка: в окне стройки кнопки «1 этаж», «2 этаж»…, «Крыша». Других кнопок на экране нет.
    let buildPick=0;
    const levelBox=document.createElement('div');levelBox.id='bm-levels';levelBox.setAttribute('role','group');levelBox.setAttribute('aria-label','Этажи и крыша');
    const levelCss=document.createElement('style');levelCss.textContent=`#bm-levels{display:flex;max-width:100%;min-width:0;overflow-x:auto;box-sizing:border-box;gap:3px;padding:3px;border-radius:14px;background:#eef1e8;border:1px solid #dfe3d6}
      #bm-levels[hidden]{display:none}
      #bm-levels button{flex:none;min-width:44px;min-height:44px;padding:0 10px;border:0;border-radius:11px;background:transparent;color:#24302a;font:800 14px var(--ui-font,system-ui);white-space:nowrap}
      #bm-levels button[aria-pressed=true]{background:#2f7a52;color:#fff}
      @media(max-width:630px),(max-height:560px) and (max-width:790px){
        #bm-levels{grid-column:1/-1;justify-self:start}
      }
      #bm-levels svg{width:24px;height:24px;vertical-align:middle}
      #wall-view,#roof-view{display:none!important}`;
    document.head.append(levelCss);
    let levelKey='';
    function paintLevels(floors,roof){
        const count=floors.length,cellar=count>1&&floors[0].cellar?1:0;
        const key=cellar+'/'+count+'/'+roof+'/'+buildPick;if(key===levelKey)return;levelKey=key;
        const roofIcon='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3 1.5 12h3L12 6l7.5 6h3z"/><path d="M6 12.5h12V21H6z" opacity=".35"/></svg>';
        const cellarIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 5h5M17 5h5M12 3v11M7.5 10l4.5 4.5 4.5-4.5M4 20h16"/></svg>';
        const items=[];for(let i=0;i<count;i++)items.push(i<cellar?['0','Погреб',cellarIcon]:[String(i),(i+1-cellar)+' этаж',(i+1-cellar)+' этаж']);
        if(roof)items.push(['roof','Крыша (нажми ещё раз — тип и цвет)',roofIcon]);
        levelBox.innerHTML=items.map(([v,title,label])=>`<button type="button" data-v="${v}" title="${title}" aria-label="${title}" aria-pressed="${String(buildPick)===v}">${label}</button>`).join('');
    }
    levelBox.onclick=e=>{
        const b=e.target.closest('button');if(!b)return;e.stopPropagation();
        const v=b.dataset.v;
        if(v!==String(buildPick))garden.cancelPreview();
        if(v==='roof'){
            // T3 №3/№4: крыша выбирается в самом окне стройки (раздел «Крыша»), отдельное окно не закрывает дом
            if(globalThis.buildMenu?.open){buildMenu.setTab('build');buildMenu.setCat('roof');return;}
            if(buildPick==='roof'){roofs.openPanel(b);return;}
            levels.choose(buildPick);
            buildPick='roof';
        }
        else{
            buildPick=Number(v);
            const f=levels.choose(buildPick);
            if(f&&freeCam){const site=houseBox(f);focusGoal=site.center;frameHouse(site);}
        }
        levelKey='';
    };
    // Раздел «Крыша» в окне стройки: показать дом целиком с крышей (как вторая кнопка этажей «Крыша»).
    globalThis.buildRoofView=on=>{
        const level=levels.focus||levels.nearby?.[0];
        if(on&&buildPick!=='roof'){
            levels.choose(buildPick);buildPick='roof';levelKey='';
            if(level&&roofs.hasFor(level.home)){const site=houseBox(level,true);focusGoal=site.center;frameHouse(site);}
        }
        else if(!on&&buildPick==='roof'){
            buildPick=Math.max(0,levels.nearby?.findIndex(f=>!f.cellar)??0);levels.choose(buildPick);levelKey='';
            if(level&&framed){const site=houseBox(level);focusGoal=site.center;frameHouse(site);}
        }
    };
    // Второй этаж построен: сразу показываем его, а не нижнюю комнату со срезанным верхом.
    globalThis.showStorey=({x0,x1,z0,z1,stair})=>{
        // житель стоял там, где встала лестница: он отходит к первой ступеньке
        const s=stair?.item;
        if(s){
            const q=resident.position,sin=Math.sin(s.rot),cos=Math.cos(s.rot),along=(q.x-s.x)*sin+(q.z-s.z)*cos,side=(q.x-s.x)*cos-(q.z-s.z)*sin;
            if(Math.abs(side)<.8&&Math.abs(along)<s.run/2+.3&&Math.abs(q.y-s.y)<1){
                stopInput();target=null;motionState.stop();
                const x=s.x-sin*(s.run/2+.42),z=s.z-cos*(s.run/2+.42);q.set(x,floor(x,z),z);body.reset();
            }
        }
        const x=(x0+x1)/2,z=(z0+z1)/2,p={x,y:-1e4,z};
        levels.update(p,true,false,p);
        const f=levels.nearby?.findIndex(l=>l.cells.has(earth.foundationAt(x,z)));
        if(f>0){buildPick=f;levels.choose(f);levelKey='';}
    };
    function updateWallView(dt){
        const building=globalThis.roofAway||!document.querySelector('#landscape-menu').hidden||document.querySelector('#build-bar')?.hidden===false||panelOpen();
        const p=building&&freeCam?camFocus:resident.position;
        const disabled=!!(tractor.driving||ride.riding||globalThis.FishingGame?.open_);
        let level=building?levels.update(p,true,disabled,resident.position):levels.play(p,dt,disabled);
        const home=level?.home;
        const hasRoof=!!(building&&home&&roofs.hasFor(home));
        const roofMode=buildPick==='roof'&&levels.focus&&hasRoof;
        if(roofMode)level=null;
        else{buildPick=level?.index??0;roofs.closePanel();}
        // кнопки этажей живут в шапке окна стройки (#bm)
        const head=document.querySelector('#bm .bm-head');
        if(head&&levelBox.parentElement!==head)head.insertBefore(levelBox,head.querySelector('[data-act=fold]')||null);
        levelBox.hidden=!building||!home;
        if(!levelBox.hidden)paintLevels(levels.nearby,hasRoof);
        else roofs.closePanel();
        const low=globalThis.loweredWalls;low.clear();
        if(level)for(const [key,w] of earth.walls){
            // стену опускаем, если камера снаружи, а за стеной пол этого дома (и этого этажа)
            const alongX=w.axis==='x',plane=alongX?w.z-.5:w.x-.5,cam=alongX?camera.position.z:camera.position.x;
            const side=cam>plane?-1:0;
            const far=alongX?earth.foundationAt(w.x,w.z+side):earth.foundationAt(w.x+side,w.z);
            // В стройке на верхнем этаже срезаны и стены этажей под ним, иначе они
            // закрывают лестницу и пол выбранного этажа (17.12.2026).
            const cut=building?!!far&&level.floors.some(f=>f.index<=level.index&&f.cells.has(far)):level.home.has(far)&&!level.hidden.has(far);
            if(!cut||Math.abs(far.deck-w.deck)>.01)continue;
            low.add(key);
        }
        // A rebuilt house can have exactly the same floor number and camera-facing
        // edges. Always hand off the new sets of hidden walls and foundation cells.
        const signature=[...low].join('|');
        if(!cottage.setLevel(level,levels.transition)&&signature!==wallSignature)cottage.refreshWalls();
        wallSignature=signature;
        currentLevel=level;
    }
    let currentLevel=null;
    const net=createNet(THREE,scene,{earth,cottage,furniture,floor,ride,
        loadResident:async(model,look,built)=>{const actor=await loadForestActor('resident',heights.resident,model,look,{built});scene.add(actor.body);return actor;},
        look:()=>{const l=typeof PersonLook!=='undefined'&&PersonLook.mine();return l&&l.base===chosen?l:null;},
        shade:o=>peopleShadow(o),   // круглая тень лёгкого жителя в толпе (net-crowd.js)
        names:ResidentChoice.names,uniform:()=>careers.uniform,
        self:()=>({x:resident.position.x,y:resident.position.y,z:resident.position.z,yaw:resident.rotation.y,anim:sprint.winded&&selfAnim==='idle'?'winded':selfAnim,rate:selfRate,model:chosen})});
    globalThis.walkFriendIds=()=>net.friendIds;   // object-acts.js: в доме друга можно всё, кроме перестановки
    // Семьи и дети (family.js): дети живут у кроватки, ходят по дому и сами выбирают, чем заняться.
    const family=typeof createFamily==='function'?createFamily(THREE,scene,{dine:acts.dine,earth,floor,collision,heights,
        approachPartner(x,z){
            if(acts.busy||garden.action||garden.building||ride.riding||tractor.driving||autos.active||
                fishing.cast||city.busy||!collision.free(x,z)||Math.abs(resident.position.y-floor(x,z))>.4)return;
            const goal=target=new THREE.Vector3(x,floor(x,z),z);
            return ()=>target===goal?'moving':!target&&Math.hypot(resident.position.x-x,resident.position.z-z)<.08?'arrived':'cancelled';
        },
        player:()=>({x:resident.position.x,z:resident.position.z,yaw:resident.rotation.y})}):null;
    const decor=createDecor(THREE,{earth,cottage,menu:document.querySelector('#landscape-menu'),closeCatalog:()=>garden.closeCatalog(),
        message:t=>{hint.textContent=t;hint.hidden=!t;}});let landscapeRevision=-1;
    const updateBuiltGrid=overlay.builtGrid(scene,earth,ground);
    const updateBank=frozen?()=>{}:createBankFoliage(THREE,scene,bankPlantPatch(world,earth,ground,wilderness.chunks),shadeMaterial,ground,earth,breeze);
    const updateClumps=createTurnedSoil(THREE,scene,earth,ground,await texture('models/ground-soil.webp'));
    const plants=createGardenPlants(THREE,scene,world,ground,earth,renderer.capabilities.maxAttributes>=10,rootCover);
    const soilVisual=gardenSoilVisuals(scene,earth,land,bedPixels,bedMap,world,ground,undergrowth);
    const float=new THREE.Group();
    const bulb=new THREE.Mesh(new THREE.SphereGeometry(1,12,8),new THREE.MeshPhongMaterial({color:0xf3e4b2}));
    bulb.scale.set(.023,.039,.023);
    const antenna=new THREE.Mesh(new THREE.CylinderGeometry(.008,.010,.077,8),new THREE.MeshBasicMaterial({color:0xff5034}));
    antenna.position.y=.067;float.add(bulb,antenna);
    const rod=fishingRod();
    const thread=new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({length:13},()=>new THREE.Vector3())),new THREE.LineBasicMaterial({color:0xe3eee6}));
    const ripple=new THREE.Mesh(new THREE.RingGeometry(.90,1,40),new THREE.MeshBasicMaterial({color:0xcaf7ee,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
    ripple.rotation.x=-Math.PI/2; scene.add(float,rod,thread,ripple);ripple.renderOrder=2;thread.renderOrder=3;
    const up=new THREE.Vector3(0,1,0),hand=new THREE.Vector3(),tip=new THREE.Vector3(),along=new THREE.Vector3();

    let lastWake=-1,duckIndex=0,aboveSurface=false;
    let buoySpeed=0,floatSpeed=0,lastCast=null,lastStroke=-1,lastBite=false;
    // Свой участок (homestead.js): игрок появляется на площадке своего участка.
    const homestead=createHomestead({world});globalThis.Homestead=homestead;earth.bindPlots(homestead);
    // «Домой» из чужого района: сохранить всё и открыть свой.
    const goHome=()=>globalThis.HomeHood.goHome();
    // Сбоку от людей, на том же уровне и не в стене.
    const friendSide=(x,z,who)=>besidePeople(x,z,who,(a,b)=>collision.free(a,b)&&Math.abs(floor(a,b)-floor(x,z))<.8);
    function reset() {
        acts.clearQueue();acts.cancel();
        buoySpeed=floatSpeed=0;garden.cancel();motionState.stop();fishing.reset();
        let home=homestead.spawn()||{x:-4,z:36};
        // В чужом районе хозяин стоит как раз на этой площадке: гость появляется сбоку от неё.
        if(homestead.visiting)home=friendSide(home.x,home.z,[{...home,yaw:Math.PI-1.17}])||home;
        resident.position.set(home.x,ground(home.x,home.z),home.z); resident.rotation.y=Math.PI-1.17;
        yaw=-1.17;pitch=.58;zoomScale=1;viewBlend=0;followDistance=11.5;focusHeight=null;followCamera.pause();target=null;
    }
    // «Додому» из меню ☰: меню закрывается, чтобы ребёнок увидел, что герой уже дома.
    reset(); document.querySelector('#center').onclick=()=>{const m=document.getElementById('life-menu');if(m?.open)m.open=false;if(homestead.visiting){goHome();return;}reset();};
    // Игрушки с настоящей физикой у дома: мяч, ящики, ведро, шина (toys.js, cannon-es).
    const toys=typeof createToys==='function'?createToys(THREE,scene,{ground,collision,home:()=>homestead.spawn()}):null;
    globalThis.walkToys=toys;
    const rutHeal={clock:17,count:0};
    // Трясина у реки: видимая мокрая грязь (bog.js).
    const mud=globalThis.walkMud={sink:0,slow:1};   // насколько ноги ушли в трясину и во сколько медленнее шаг
    const bog=!frozen&&typeof createBog==='function'?createBog(THREE,scene,{ground,texture,earth,skip:(x,z)=>!!earth.dirtRoad?.(x,z)||!!earth.foundationAt?.(x,z)}):null;
    // Переодевание в шкафу: игра открывает редактор, а после «Готово» житель возвращается на то же место.
    globalThis.openWardrobe=()=>{
        try{sessionStorage.setItem('riverside.return',JSON.stringify({x:resident.position.x,y:resident.position.y,z:resident.position.z,r:resident.rotation.y}));}catch{}
        location.href='people.html'+location.search;
    };
    try{
        const back=JSON.parse(sessionStorage.getItem('riverside.return')||'null');sessionStorage.removeItem('riverside.return');
        if(back&&[back.x,back.y,back.z,back.r].every(Number.isFinite)){resident.position.set(back.x,back.y,back.z);resident.rotation.y=back.r;}
    }catch{}
    // Подъезд и квартиры многоэтажки — комнаты над улицей: после обновления страницы житель
    // встал бы на траву внутри дома. Поэтому запоминаем место у подъезда, где он стоял до входа.
    let outdoors=null,oldSaveChecked=false;
    const noteOutdoors=p=>{if(!city?.homes?.active)outdoors={x:p.x,z:p.z};};
    bindFrontierAtlas(world,()=>city?.homes?.active&&outdoors?outdoors:resident.position,(x,z)=>{
        garden.resumeWalk();reset();resident.position.set(x,ground(x,z),z);wilderness.update(x,z);
        if(x===63&&z===-55){yaw=1.66;pitch=.44;followCamera.pause();}
    });
    const gate=quarryGate({earth,scene,ground,wages});
    const homePicker=createHomePicker(THREE,scene,{homestead,world,ground,friendIds:()=>net.friendIds,
        message:t=>{hint.textContent=t;hint.hidden=!t;},
        go:(x,z)=>{garden.resumeWalk();reset();resident.position.set(x,ground(x,z),z);wilderness.update(x,z);}});
    city=createCity(THREE,scene,{ground,mobile,plants:templates,light,earth,sky,camera,furniture:globalThis.furnitureShop,
        hero:()=>ResidentChoice.selected,walkTo:p=>{
            fishing.interrupt();garden.cancel();berries.cancel();
            target=new THREE.Vector3(p.x,floor(p.x,p.z),p.z);
        }});
    // Покупка земли у дома и участки под бизнес (land.js).
    const estate=createLand(THREE,scene,{earth,ground,world,guide:(...a)=>guideNow(...a),message:t=>{hint.textContent=t;hint.hidden=!t;}});
    globalThis.walkEstate=estate;   // для проверки
    const properties=createPropertySites(THREE,scene,{earth,ground,collision,city,plan:cityPlan,position:()=>resident.position});
    const atlas=createWorldAtlas({...mapSources(earth,properties.sites),estate,shops:landRules.shops,
        farm,orchard,furniture,piers:globalThis.fishingPiers?.piers});
    let leaveHome=()=>false;
    const districtMap=createDistrictMap({atlas,
        exit:()=>globalThis.walkZones?.current==='home'&&!tractor.driving&&!autos.active&&!ride.riding?()=>leaveHome():null,
        quarries:gate,field:world.frontier,free:(x,z)=>collision.free(x,z),
        plants:world.plants.filter(([, ,type])=>type.startsWith('forest_')||type==='wild_rock'),position:()=>resident.position,people:()=>net.people||[],friendIds:()=>net.friendIds,
        // Где стоят своя машина и трактор (кто бросил машину и забыл где — видно на карте).
        guide:o=>{
            // «Липовая аллея» и 🏠 — к своему участку, как и при переходе.
            if(o.home&&homestead.visiting){goHome();return;}
            // Стрелка ведёт со двора наружу: сначала выйти в открытый мир.
            if(globalThis.walkZones?.current==='home'&&!o.home&&!tractor.driving&&!autos.active&&!ride.riding)leaveHome();
            const h=o.home&&homestead.spawn();
            wayGuide.go(h?{...o,x:h.x,z:h.z}:o);
            if(!tractor.driving&&!autos.active)wayTurn=true;
        },
        routeLine:()=>wayGuide.line(resident.position),
        vehicles:()=>{
            const out=Object.values(earth.family.cars||{}).filter(c=>Number.isFinite(c.x)).map(c=>({name:'🚗',x:c.x,z:c.z,vehicle:true}));
            const t=globalThis.walkTractor;
            if(t?.state?.tractor?.owned&&!t.driving){const b=t.box;out.push({name:'🚜',x:b.x,z:b.z,vehicle:true});}
            return out;
        },
        travel:globalThis.walkTravel=(x,z)=>{
            // «Липовая аллея» на карте — это долина с участками: идём к своему.
            if(x===-4&&z===36){if(homestead.visiting){goHome();return;}const h=homestead.spawn();if(h){x=h.x;z=h.z;}}
            stopInput();garden.resumeWalk();reset();body.reset();
            const side=friendSide(x,z,net.people||[]);if(side){x=side.x;z=side.z;}
            resident.position.set(x,ground(x,z),z);wilderness.update(x,z);
            // Друг перед глазами: гость смотрит на него, камера чуть сбоку, чтобы спина его не закрывала.
            if(side){resident.rotation.y=side.look+Math.PI;yaw=side.look+.35;pitch=.36;followCamera.pause();}
            if(camp&&Math.hypot(x+150,z+90)<3){
                const [sx,sz]=pine.places.start;
                yaw=Math.atan2(sx-x,sz-z);pitch=.32;camp.entry();
            }
            // Автодром: арка въезда и значок гонок сразу перед глазами.
            if(typeof raceGate==='object'&&Math.hypot(x-raceGate.arrive.x,z-raceGate.arrive.z)<6){
                yaw=raceGate.yaw;resident.rotation.y=yaw+Math.PI;pitch=.32;followCamera.pause();
            }}});
    // E2: стрелки на земле к цели задания и круглый значок над целью (goal-trail.js).
    // В городе стрелки лежат поверх асфальта, плитки и «зебры» (они выше земли на 5–13 см).
    const trailY=(x,z)=>typeof cityPlan!=='undefined'&&cityPlan.paved(x,z)?Math.max(ground(x,z),cityPlan.level)+.16:ground(x,z)+(earth.bedAt(Math.round(x),Math.round(z))?.2:.05); // грядка поднята над землёй
    const goalTrail=typeof createGoalTrail==='function'?createGoalTrail(THREE,scene,trailY,{collision}):null;
    // Дорога к месту, выбранному на карте (way-guide.js): по дорогам и мостам, пешком и за рулём.
    let wayTurn=false;
    const wayView=new THREE.Vector3();
    const wayGuide=createWayGuide({trail:goalTrail,view:()=>camera.getWorldDirection(wayView),
        roads:createRoadWay({wet:(x,z)=>floor(x,z)<riverLevel+.04,lines:()=>[...(cityPlan.roads||[]).filter(r=>!r.access),...(cityPlan.live?.roads||[])].map(r=>r.samples)
            .concat([typeof raceSpur==='object'?raceSpur.line:null]).filter(Array.isArray)}),
        wheels:()=>tractor.driving||autos.active,
        hidden:()=>!!city.room||city.busy||garden.building||freeCam||!!globalThis.FishingGame?.open_||!!globalThis.RaceTrack?.active,
        ended:()=>{questTarget=null;}});
    globalThis.walkWay=wayGuide;   // для проверки
    // Ребёнок сам нажал «показать дорогу» к другому месту: прежняя дорога с карты уступает.
    const guideNow=(...a)=>{wayGuide.stop();guide(...a);};
    // A chosen destination temporarily replaces the automatic town hint.
    let guided=null;
    // Камера один раз плавно повернётся к цели: стрелки должны быть впереди, а не за спиной.
    let aimAt=null;
    function guide(spot,picture,radius){
        if(!goalTrail)return;
        // Без места — снять свой указатель (мешок уже сдан в другую урну).
        if(!spot){if(guided&&(!picture||guided.picture===picture)){guided=null;if(!wayGuide.active)goalTrail.hide();}return;}
        guided={spot,picture,radius};
        questTarget=null;
        if(!wayGuide.active)goalTrail.show(spot,{picture});
    }
    function updateGuide(p){
        const {spot,picture,radius}=guided;
        if(Math.hypot(spot.x-p.x,spot.z-p.z)<=radius){
            guided=null;goalTrail.hide();return;
        }
        if(goalTrail.target?.x!==spot.x||goalTrail.target?.z!==spot.z)goalTrail.show(spot,{picture});
        goalTrail.update(p);
    }
    // Где выполняется шаг задания (счётчик из quests.js): место и картинка над ним, или null.
    const toyPic=name=>name.includes('/')?name:'../ui/toys/'+name+'.webp';
    function nearestTo(list){
        const p=resident.position;let best=null,far=Infinity;
        for(const o of list||[]){const d=Math.hypot(o.x-p.x,o.z-p.z);if(d<far){far=d;best=o;}}
        return best&&{x:best.x,z:best.z};
    }
    function questSpot(count){
        const at=(spot,pic)=>spot&&Number.isFinite(spot.x)&&Number.isFinite(spot.z)?{x:spot.x,z:spot.z,picture:toyPic(pic)}:null;
        const winter=!!globalThis.WorldWeather?.winter;
        const place=name=>districtMap.districts.find(d=>d.name===name);
        const step=d=>d&&{x:d.x+d.ox*1.6,z:d.z+d.oz*1.6};
        const door=kind=>step(city.doors.find(d=>d.b.s===kind&&d.b.name===cityPlan.styles[kind]?.name)||city.doors.find(d=>d.b.s===kind));
        const signs=type=>nearestTo(globalThis.riversideLand?.signSpots?.().filter(s=>s.type===type));
        const beds=test=>nearestTo([...earth.beds.values()].filter(b=>!b.remote&&(!test||test(b))));
        const coop=()=>{try{const c=JSON.parse(localStorage.getItem('riverside.walk.farm.v1'))?.coops;return nearestTo((c||[]).map(o=>({x:o.x,z:o.z+2})));}catch{return null;}};
        const beasts=horse=>nearestTo(animals.filter(a=>!a.tamed&&(!horse||a.type==='horse')));
        switch(count){
        case 'dug':case 'jobs':return winter?null:at(homestead.spawn(),'spade');
        case 'carrotSown':case 'sown':return winter?null:at(beds(b=>!b.crop)||homestead.spawn(),'seeds');
        case 'picked':case 'got:carrot':return at(beds(b=>b.crop)||homestead.spawn(),'garden');
        case 'caught':return winter?null:at(nearestTo(globalThis.fishingPiers?.piers.map(o=>({x:o.x0-o.dir,z:o.z}))),'rod_shop');
        case 'got:bilberry':return winter?null:at(nearestTo(berries?.ripeSpots()),'models/harvest-bilberry.png');
        case 'mushrooms':case 'got:porcini':case 'amanitaSeen':{
            const kind={'got:porcini':s=>s.kind==='porcini',amanitaSeen:s=>s.kind==='amanita'}[count]||(s=>s.kind!=='amanita');
            return winter?null:at(nearestTo(mushrooms.spots.filter(s=>s.on&&kind(s)))||place('Грибная гора'),count==='amanitaSeen'?'icons/wild/amanita.webp':'icons/wild/porcini.webp');
        }
        case 'onMountain':return at(place('Грибная гора'),'map_pin');
        case 'inPineForest':return at(place('Сосновый бор'),'map_pin');
        case 'inCity':return at(door('shop'),'map_pin');
        case 'atHome':return at(homestead.spawn(),'house');
        case 'cooked':return at(acts.cookPlace(),'icons/furniture/electric_stove.webp');
        case 'crafted':return at(woodShop?.spot,'icons/furniture/wooden_stool_01.webp');
        // Ближайшее дерево, которое ещё стоит. Без топора вести некуда: сначала его купить.
        case 'felled':return earth.family.tools.axe?at(nearestTo(earth.valleyTrees().filter(t=>t[2].startsWith('forest_')&&!earth.felled.has(t[0]+','+t[1])&&(!globalThis.landOwns||landOwns(t[0],t[1]))).map(t=>({x:t[0],z:t[1]})))||place('Сосновый бор'),'axe'):null;
        case 'logsGot':return at(nearestTo([...earth.piles.values()]),'logs');
        case 'horseTrust':case 'horseTamed':return at(beasts(true),'paw');
        case 'tamed':return at(beasts(false),'paw');
        case 'feeds':case 'got:egg':return at(coop(),'egg');
        case 'inside:🛒':return at(door('shop'),'bag');
        case 'inside:☕':return at(door('cafe'),'dish');
        case 'insides':case 'insideVisits':{
            const seen=quests?.state?.insides||[],kinds=Object.keys(questPlaces);
            return at(nearestTo(kinds.filter(k=>!seen.includes(questPlaces[k])).map(door).filter(Boolean)),'market');
        }
        case 'inside:🎒':case 'lessons':case 'lessonFive':case 'subjects':return at(door('school'),'school');
        // К старту с прокатными машинами; дрифт — к своей площадке.
        case 'raceRuns':case 'raceVs':case 'racePodium':case 'raceWins':return typeof raceTracks==='undefined'?null:at(raceTracks.ring.line[0],'flag');
        case 'raceKind:drift':return typeof raceTracks==='undefined'?null:at(raceTracks.drift,'flag');
        case 'petLove':case 'petDays':{const list=JSON.parse(localStorage.getItem('riverside.walk.pets.v1')||'null')?.pets;return at(nearestTo(list),'paw');}
        case 'letters':return at(nearestTo(city.boards),'mail');
        case 'homeLots':return at(signs('home'),'garden');
        case 'bizLots':return at(signs('biz'),'market');
        }
        return null;
    }
    // Нажали в «Задачах» на «показать дорогу» (quests.js) или закончились монеты (economy.js).
    addEventListener('quest-guide',e=>{
        const spot=questSpot(e.detail?.count);
        if(spot)guideNow({x:spot.x,z:spot.z},spot.picture,3);
    });
    globalThis.questSpot=questSpot;
    // Стрелки сами появляются у новичка («Новый житель») и в городе («Зайди в магазин / в кафе»).
    let buildLed=false,questTarget=null,questSeen=-1e9,questAuto=null;
    function questTrail(p){
        const now=performance.now();
        // Цель пересчитываем раз в секунду: грядка поспела, лошадь отошла.
        if(now-questSeen>1000){
            questSeen=now;
            const story=quests?.current?.(),chain=questChains.find(c=>c.id==='city');
            const step=chain?.steps[quests?.state?.chains?.city?.step|0];
            const own=story&&!tractor.driving&&!garden.building?questSpot(story):null;
            const near=s=>s&&Math.hypot(p.x-s.x,p.z-s.z)<=140;
            const town=step&&step.count.startsWith('inside:')?questSpot(step.count):null;
            questAuto=near(own)?own:near(town)?town:null;
        }
        const spot=questAuto;
        if(!spot||city.room||Math.hypot(p.x-spot.x,p.z-spot.z)<1.6){
            if(questTarget){goalTrail.hide();questTarget=null;}
            return;
        }
        if(!questTarget||Math.hypot(questTarget.x-spot.x,questTarget.z-spot.z)>.5||!goalTrail.target){questTarget=spot;goalTrail.show(spot,{picture:spot.picture});}
        goalTrail.update(p);
    }
    const oddJobs=createOddJobs(city,earth,{message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a),trail:goalTrail,aim:t=>aimAt=t});
    globalThis.walkOddJobs=oddJobs;   // почта (city-venues.js) выдаёт те же письма
    const lockers=createLockers({plan:cityPlan,jobs:oddJobs,height:ground,message:t=>{hint.textContent=t;hint.hidden=!t;}});
    // Городские службы: больница и скорая, полиция, пожарные (services.js, clinic.js).
    const services=createServices(THREE,scene,{night:()=>!!weather?.night,city,earth,ground,floor,collision,wet:(x,z)=>!frozen&&floor(x,z)<riverLevel+.04,
        message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a)});
    const clinic=createClinic(services,{city,earth,lead(){
            const d=city.doors.find(d=>d.b.s==='hospital');
            if(d)guide({x:d.x+d.ox*1.6,z:d.z+d.oz*1.6},toyPic('ambulance'),2.5);
        },message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a),
        player:{id:()=>ResidentChoice.selected,height:()=>person.height,walking:()=>!!target,gesture:n=>person.gesture?.(n),
            busy:()=>garden.enabled||garden.building||tractor.driving||ride.riding||acts.acting||fishing.cast||social.open,
            face(q,dt){
                const p=resident.position,turn=Math.atan2(p.x-q.x,p.z-q.z)-resident.rotation.y;
                resident.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(-Math.expm1(-dt*10));
            }},
        move(q){
            fishing.interrupt();garden.cancel();berries.cancel();
            const goal=target=new THREE.Vector3(q.x,floor(q.x,q.z),q.z);
            return {active:()=>target===goal,stop(){if(target===goal){target=null;motionState.stop();}}};
        }});
    city.setClinic(clinic);
    const police=createPolice(services,{city,earth,message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a)});
    const appliances=createAppliances(services,{scene,furniture,earth,message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a)});
    scene.remove(...lampReserve);warmAhead();
    globalThis.cityServices={services,clinic,police,appliances};   // для проверки и для других частей игры
    // Мусор у дорог и в лесу, урны города и свалка за городом (litter.js).
    const litter=createLitter(THREE,scene,{earth,ground,field,city,collision,guide,
        pickupRoute,
        message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a)});
    // Грибы на «Грибной горе» (mushrooms.js).
    const mushrooms=createMushrooms(THREE,scene,{field,earth,
        pickupRoute,
        message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a)});
    globalThis.walkMushrooms=mushrooms;   // для проверки
    // Зимний праздник у дома: снеговик, ёлка, лунка на реке (winter-fest.js).
    const winterFest=frozen&&typeof createWinterFest==='function'?createWinterFest(THREE,scene,{ground:terrainSurface,riverbed:ground,riverLevel,limit:field.limit,
        clear:(x,z)=>!earth.dirtRoad?.(x,z)&&!earth.foundationAt?.(x,z)&&!earth.bedAt?.(Math.round(x),Math.round(z)),
        own:(x,z)=>globalThis.landFurnitureOk?.(Math.round(x),Math.round(z))??true,
        collision,home:()=>homestead.spawn(),spruce:templates.get('forest_spruce'),earth,acts,guide,camera,react:(...a)=>person.react(...a),hero:()=>resident.position}):null;
    // Мастерская у пенька: мебель из срубленных деревьев (wood-shop.js).
    const woodShop=typeof createWoodShop==='function'?createWoodShop(THREE,scene,{earth,ground:terrainSurface,wet:(x,z)=>ground(x,z)<riverLevel+.15,
        clear:(x,z)=>!earth.dirtRoad?.(x,z)&&!earth.foundationAt?.(x,z)&&!earth.bedAt?.(Math.round(x),Math.round(z))&&!earth.landscapeAt?.(Math.round(x),Math.round(z)),
        own:(x,z)=>globalThis.landFurnitureOk?.(Math.round(x),Math.round(z))??true,
        avoid:Object.values(winterFest?.spots||{}).filter(Boolean),collision,home:()=>homestead.spawn(),garden,guide,
        react:(...a)=>person.react(...a),message:t=>{hint.textContent=t;hint.hidden=!t;},hero:()=>resident.position,
        blocked:()=>tractor.driving||ride.riding||garden.enabled}):null;
    globalThis.woodShop=woodShop;
    globalThis.walkSpruce=templates.get('forest_spruce');   // ёлка для фотостудии значков
    globalThis.winterFest=winterFest;
    // Вечером в окнах домов игроков горит свет там, где кто-то есть (home-windows.js).
    let heroAsleep=false;
    addEventListener('walk:act',e=>{if(['sleep','nap'].includes(e.detail?.act))heroAsleep=e.detail.phase==='start';});
    const homeWindows=typeof HomeWindows==='undefined'?null:HomeWindows.create(THREE,{scene,earth,furniture,life:city.windowLife,clock:()=>TownBrain.now(),
        people:()=>[{x:resident.position.x,y:resident.position.y,z:resident.position.z,asleep:heroAsleep},
            ...(globalThis.riversidePeople?.()||[]),
            ...(family?.kids()||[]).filter(k=>Number.isFinite(k.x)&&!k.inside&&!k.away).map(k=>({x:k.x,z:k.z,asleep:k.asleep,small:true}))]});
    const cityTree=typeof createCityTree==='function'?createCityTree(THREE,scene,{spot:{x:69.6,z:-2.9},height:floor,camera,
        spruce:templates.get('forest_spruce'),collision,hero:()=>resident.position,react:(...a)=>person.react(...a)}):null;
    const camp=pine&&weather?createForestCamp(THREE,{scene,ground,texture,oak:templates.get('forest_oak'),
        collision,acts,earth,resident,weather,mobile,hero:()=>ResidentChoice.selected,
        guide:(q,pic,r)=>{aimAt=q;guide(q,pic,r);},stop(){target=null;stopInput();},
        blocked:()=>!!(acts.busy||acts.queued||garden.enabled||garden.building||garden.action||freeCam||
            ride.riding||ride.boarding.state||tractor.driving||autos.active||fishing.cast||social.open||body.falling||body.climbing),
        // Рыба или лисички для костра: дорога к мосткам (зимой к лунке) или к Грибной горе.
        forage(kind){
            const winter=!!globalThis.WorldWeather?.winter,near=list=>nearestTo(list);
            const spot=kind==='fish'?(winter?winterFest?.spots?.iceFish:questSpot('caught')):
                winter?null:near(mushrooms.spots.filter(s=>s.on&&s.kind==='chanterelle'))||questSpot('mushrooms');
            return spot&&(()=>{wayGuide.go({x:spot.x,z:spot.z,icon:kind==='fish'?'🐟':'🍄'});wayTurn=true;});
        },
        message:t=>{hint.textContent=t;hint.hidden=!t;},react:person.react}):null;
    const input=bindWalkStick(()=>{
        if(look)look.cameraOnly=true;
        target=null;garden.cancel();fishing.interrupt();hint.hidden=true;
    },cancel=>{if(cancel&&!ride.riding)motionState.stop();});
    // Трактор и прицеп: покупка у «Сельхозтехника», езда, вывоз мусора на свалку (tractor.js).
    const drivingBlocked=()=>!camPanel.hidden||!!document.querySelector('dialog[open],#hero-panel:not([hidden]),#goals-panel:not([hidden]),#life-menu[open]');
    const tractor=createTractor(THREE,scene,{night:()=>!!weather?.night,boarding:ride.boarding,resetInput:stopInput,blocked:drivingBlocked,ground:terrainSurface,roadSplash:city.roadSplash,collision,litter,shadeMaterial,limit:field.limit,animals,hens:()=>farm.hens,
        message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a),
        coins:()=>earth.family.coins,pay:n=>earth.pay(n),earth,
        hitWall:(contacts,height,mass,dx,dz,speed)=>{
            const sections=earth.breachWalls(contacts,height,mass,
                furniture.onWallKey);
            if(sections.length)farm.debris?.masonry(sections,dx,dz,speed,earth,cottage.wallMaterial);
            return sections.length;
        },
        smash:(x,z,r,dx,dz,v,contact)=>{
            const damage={work:0};
            damage.fences=farm.smash(x,z,r,dx,dz,v,contact,damage);
            if(damage.fences)globalThis.walkBlackbox?.event('tractor-smash',v,damage.fences);
            damage.stakes=estate?.knock?.(x,z,r,dx,dz,contact);
            return damage;
        }});
    // Большой карьер: комнаты двора — здесь, остальное — часть города 'quarry' (quarry-world.js).
    const quarryRooms=createQuarryRooms(THREE,scene,{city});
    collision.add((x0,z0,x1,z1,out)=>{
        if(x1<296||x0>470||z1<20||z0>150)return;
        for(const s of quarryRooms.solids)if(x0<s.x+s.hw&&x1>s.x-s.hw&&z0<s.z+s.hd&&z1>s.z-s.hd)out.push(s);
        for(const m of CityParts.quarryMovers||[])if(m.on&&x0<m.x+4&&x1>m.x-4&&z0<m.z+4&&z1>m.z-4)out.push(m);
    });
    tractor.camera=camera;   // значки «сесть/выйти» висят у самой машины
    tractor.walkTo=(x,z)=>{fishing.interrupt();const spot=target=new THREE.Vector3(x,ground(x,z),z);return ()=>target===spot;};
    tractor.onExit=spot=>{
        if(!spot)return;
        const p=resident.position;p.set(spot.x,floor(spot.x,spot.z),spot.z);
        resident.rotation.set(0,resident.rotation.y,0);body.reset();motionState.stop();target=null;
    };
    // Мебель дома рисуется пачками (furniture-batch.js): та же картинка, в разы меньше команд рисования.
    // ?batch=0 — рисовать по-старому (для сравнения).
    const furnitureBatch=typeof createFurnitureBatch==='function'&&new URLSearchParams(location.search).get('batch')!=='0'?
        createFurnitureBatch(THREE,scene,scene.getObjectByName('furniture'),{
            prepare:o=>typeof prepareObject==='function'?prepareObject(renderer,scene,camera,o):null,
            programs:()=>renderer.info.programs?.length??0}):null;
    globalThis.furnitureBatch=furnitureBatch;
    globalThis.walkTractor=tractor;globalThis.walkLitter=litter;globalThis.walkWildlife=wildlife;   // для проверки
    let driveCamHold=0,armView=0,armSide=0,trailerView=0;const armFocus=new THREE.Vector3();
    // Оставляем выбранный боковой ракурс на стоянке и при работе стрелой.
    // Кнопка появляется только после поворота вручную.
    let cameraMode='';
    const centerDrive=document.createElement('button');
    centerDrive.id='vehicle-center';centerDrive.type='button';centerDrive.hidden=true;
    centerDrive.title='Выровнять камеру (C)';
    centerDrive.setAttribute('aria-label',centerDrive.title);
    centerDrive.setAttribute('aria-keyshortcuts','C');
    centerDrive.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M19 6a9 9 0 1 0 2 9M19 2v5h-5"/><circle cx="12" cy="12" r="3"/></svg>';
    centerDrive.onclick=()=>{driveCamHold=0;centerDrive.hidden=true;};
    // Сразу после свайпа браузер может подавить синтетический click.
    // При касании ждём отпускания того же пальца.
    let centerPointer=null;
    centerDrive.onpointerdown=e=>{if(e.pointerType==='touch')centerPointer=e.pointerId;};
    centerDrive.onpointercancel=()=>{centerPointer=null;};
    centerDrive.onpointerup=e=>{
        if(e.pointerId===centerPointer){centerPointer=null;centerDrive.click();}
    };
    document.body.append(centerDrive);
    const careers=createProfessionPanel({earth,city,tractor,services,person,guide:guideNow,stop:()=>{stopInput();target=null;},
        message:t=>{hint.textContent=t;hint.hidden=!t;}});
    const propertyMenu=createPropertyMenu({earth,estate,homestead,sites:properties,quarries:gate,
        pickHome:()=>homePicker.show(),rest:()=>globalThis.Mood?.sleep(),
        blocked:()=>leaving()||city.busy||acts.busy||social.open||homePicker.open||body.falling||body.climbing,
        travel({x,z,yaw:heading}){
            if(leaving()||city.busy||acts.busy||social.open||body.falling||body.climbing||homePicker.open)
                return 'Заверши текущее действие и выйди из транспорта.';
            if(!collision.free(x,z)||ground(x,z)<riverLevel+.15)return 'У входа сейчас нет свободного места.';
            stopInput();garden.resumeWalk();reset();body.reset();
            resident.position.set(x,city.floorAt(x,z)??ground(x,z),z);resident.rotation.y=heading+Math.PI;
            wilderness.update(x,z);yaw=heading;pitch=city.homes.active?.68:.34;followCamera.pause();
        }});
    createEconomy(earth,{wages,openProperty:()=>propertyMenu.open(null,true),message:t=>{hint.textContent=t;hint.hidden=!t;}});
    // Звери не заходят в дома (даже в двери: держатся в стороне от фундамента) и
    // обходят всё твёрдое из общих столкновений (collision.js): мебель, курятник, забор,
    // дома и фонари города. Плюс стены и лавки участков-бизнесов.
    const moved=(p,x,z)=>Math.abs(p.x-x)>1e-4||Math.abs(p.z-z)>1e-4;
    wildlife.setObstacles({
        traffic:tractor.animalHazard,
        felled:earth.felled,
        // Где люди живут: 2 — город (улицы, площади, дома), 1 — двор (занятый участок или
        // рядом с фундаментом), 0 — дикая природа. Дикие звери туда не ходят (wildlife.js).
        settled(x,z){
            if(typeof cityPlan!=='undefined'&&cityPlan.town?.(x,z))return 2;
            if(typeof pitClear==='function'&&pitClear(x,z,8))return 2;   // карьер: там ездят самосвалы
            // T5: автодром — тоже место людей. Медведь и волки не гуляют у трасс и проката (дети пугались,
            // а на гонке в зверя можно было въехать).
            if(typeof raceWildFree==='function'&&raceWildFree(x,z))return 2;
            for(const l of homestead.lots)if(x>=l.x0-1&&x<=l.x1+1&&z>=l.z0-1&&z<=l.z1+1&&homestead.taken(l.id))return 1;
            for(let k=-1;k<8;k++){
                const px=k<0?x:x+Math.cos(k*Math.PI/4)*6,pz=k<0?z:z+Math.sin(k*Math.PI/4)*6;
                if(earth.foundationAt(px,pz))return 1;
            }
            return 0;
        },
        blocked(x,z,r){
            for(let k=-1;k<8;k++){
                const px=k<0?x:x+Math.cos(k*Math.PI/4)*r,pz=k<0?z:z+Math.sin(k*Math.PI/4)*r;
                if(earth.foundationAt(px,pz))return true;
            }
            return !collision.free(x,z,r);
        },
        cross(x0,z0,x1,z1){
            return moved(earth.wallMove(x0,z0,x1,z1),x1,z1)||moved(farm.blockMove(x0,z0,x1,z1),x1,z1)||moved(estate.blockMove(x0,z0,x1,z1),x1,z1);
        }
    });
    const care=createAnimalCare({wildlife,earth,acts,collision,person,message:t=>{hint.textContent=t;hint.hidden=!t;},
        point(a){
            const h=heights[a.type];
            return {x:a.x+Math.sin(a.yaw)*h*.15,y:(a.y??floor(a.x,a.z))+h*.55,z:a.z+Math.cos(a.yaw)*h*.15,r:Math.max(.55,a.spec.body+.35)};
        }});
    // Кормушка для лесных зверей (wild-feeder.js) и рюкзак: звери, которые доверяют, приходят за угощением.
    const wildFeeder=typeof createWildFeeder==='function'?createWildFeeder(THREE,{furniture,wildlife,earth,collision,message:t=>{hint.textContent=t;hint.hidden=!t;}}):null;
    wildlife.setPantry(id=>earth.quantity(id));
    // Косули приходят к грядкам без забора (wildlife.js): только с подросшим урожаем.
    wildlife.setGarden(farmGarden(earth,farm));
    const canvas=renderer.domElement;
    function fieldPoint(e){
        const r=canvas.getBoundingClientRect();
        ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},camera);
        const terrainPoint=plotGroundPoint(ray.ray,world,land);
        const distance=terrainPoint?Math.hypot(terrainPoint.x-ray.ray.origin.x,
            ground(terrainPoint.x,terrainPoint.z)-ray.ray.origin.y,terrainPoint.z-ray.ray.origin.z):Infinity;
        const base=cottage.pickFoundation(ray,distance);
        if(garden.wallMode){
            const wall=cottage.pickWall(ray,base?ray.ray.origin.distanceTo(base)+.001:distance);
            if(wall)return wall;
        }
        if(!base&&terrainPoint&&currentLevel?.hidden.has(earth.foundationAt(terrainPoint.x,terrainPoint.z)))return null;
        if(base||terrainPoint)return base||terrainPoint;
        return ray.intersectObjects(wilderness.lands,false)[0]?.point||null;
    }
    // Стену ведём в плоскости той высоты, за которую её взяли (стрелка или место на стене).
    // Точка на земле за стеной убегала вперёд пальца, и стена прыгала (22.12.2026).
    const gripPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0),gripHit=new THREE.Vector3();
    function gripPoint(e,y){
        const r=canvas.getBoundingClientRect();
        ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},camera);
        gripPlane.constant=-y;
        return ray.ray.intersectPlane(gripPlane,gripHit)?{x:gripHit.x,z:gripHit.z}:null;
    }
    // Что взяли пальцем: стрелку сдвига (с запасом вокруг неё) или саму стену.
    function wallGrip(e,point){
        const r=canvas.getBoundingClientRect(),at=new THREE.Vector3(),o=ray.ray.origin,d=ray.ray.direction;
        let best=null,near=e.pointerType==='mouse'?20:32;
        for(const h of garden.handles||[]){
            const y=h.deck+(globalThis.loweredWalls?.has(h.key)?.6:1.35);
            at.set(h.x,y,h.z).project(camera);if(at.z>=1)continue;
            const far=Math.hypot(r.left+(at.x+1)/2*r.width-e.clientX,r.top+(1-at.y)/2*r.height-e.clientY);
            if(far<near){near=far;best={point:{x:h.x,z:h.z,y:h.deck,handle:h.key,width:1},y};}
        }
        if(!best&&point?.width!==undefined){
            const along=point.width>point.depth,k=along?'z':'x',t=(point[k]-o[k])/d[k],y=o.y+t*d.y;
            if(Number.isFinite(y)&&t>0)best={point,y};
        }
        if(best)best.point.grip=gripPoint(e,best.y);
        return best;
    }
    const camFocus=new THREE.Vector3();
    let freeCam=false,buildZoom=1.7,walkPitch=pitch;
    // Режим разработчика: владелец строит город (city-editor.js).
    const cityDev=createCityEditor(THREE,scene,{city,camera,canvas,ground,renderer,
        terrain:{reshape:(box,full)=>wilderness.reshape(box,full),home:(x,z)=>field.home(x,z),height:(x,z)=>field.mapHeight(x,z)},message:t=>{hint.textContent=t;hint.hidden=!t;},
        rayAt:e=>{const r=canvas.getBoundingClientRect();ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},camera);return ray;}});
    // Aim at the resident's floor. Averaging nearby houses can put the
    // camera in an empty yard, outside the reach of both floor selectors.
    function buildSite(p){
        const level=levels.update(p,true);
        if(!level)return {center:new THREE.Vector3(p.x,p.y,p.z),zoom:1.7};
        let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
        for(const c of level.home){
            minX=Math.min(minX,c.x);maxX=Math.max(maxX,c.x);
            minZ=Math.min(minZ,c.z);maxZ=Math.max(maxZ,c.z);
        }
        const size=Math.max(maxX-minX,maxZ-minZ);
        // На телефоне экран узкий: отъезжаем так, чтобы дом с краями поместился и по ширине (22.12.2026).
        const wide=(size+3)/(18*Math.tan(camera.fov*Math.PI/360)*Math.max(.3,camera.aspect));
        return {...houseBox(level),zoom:clamp(Math.max((size+4)/7,wide),1.3,3.4)};
    }
    // Дом от пола до верха стен, для раздела «Крыша» — вместе с крышей.
    function houseBox(level,roof=false){
        const box=new THREE.Box3(),at=new THREE.Vector3();
        const walled=f=>{for(const w of earth.walls.values())if(Math.abs(w.deck-f.y)<.6&&f.cells.has(earth.foundationAt(w.x,w.z)))return true;return false;};
        for(const f of level.floors)if(roof||f.y<=level.y+.01){const high=walled(f);for(const c of f.cells){
            box.expandByPoint(at.set(c.x-.5,c.deck,c.z-.5));
            box.expandByPoint(at.set(c.x+.5,c.deck+(high?c.ceiling??3:.2),c.z+.5));   // пока стен нет, места над фундаментом не оставляем
        }}
        if(roof)box.union(roofs.boundsFor(level.home));
        // Середина дома, если там есть пол (у дома буквой «Г» её может не быть)
        const mid=box.getCenter(at),inside=level.home.has(earth.foundationAt(mid.x,mid.z)),x=inside?mid.x:level.x,z=inside?mid.z:level.z;
        return {center:new THREE.Vector3(x,level.y,z),box,level:true};
    }
    // Выделение на огороде (посев, полив, сбор): камера над огородом, а не над домом.
    function gardenSite(p){
        const v=garden.gardenView?.(p);
        if(!v)return null;
        return {center:new THREE.Vector3(v.x,floor(v.x,v.z),v.z),zoom:clamp((v.span+2)/7,1.1,3.4)};
    }
    function buildFocusHeight(){
        const {x,z}=camFocus,cell=earth.foundationAt(x,z);
        // Keep the pan/zoom plane on the chosen storey over another slab.
        if(currentLevel?.home.has(cell)&&!currentLevel.cells.has(cell))return currentLevel.y;
        return cell?.deck??floor(x,z);
    }
    function panBy(dx,dy){
        const k=18*buildZoom*Math.tan(camera.fov*Math.PI/360)/Math.max(1,canvas.clientHeight);
        const c=Math.cos(yaw),s=Math.sin(yaw);
        camFocus.x=clamp(camFocus.x+(dx*c+dy*s/Math.max(.3,Math.sin(pitch)))*k,-field.limit,field.limit);
        camFocus.z=clamp(camFocus.z+(-dx*s+dy*c/Math.max(.3,Math.sin(pitch)))*k,-field.limit,field.limit);
        camFocus.y=buildFocusHeight();
    }
    function adjustZoom(factor,e){
        if(freeCam){
            moveView();
            const was=buildZoom;buildZoom=clamp(buildZoom*factor,.45,cityDev.active?9:3.4);
            // колесо мыши: приближаем к тому месту, на которое смотрит курсор
            const k=buildZoom/was,pt=e&&e.clientX!==undefined&&k!==1?fieldPoint(e):null;
            if(pt&&Math.hypot(pt.x-camFocus.x,pt.z-camFocus.z)<40){focusGoal=null;
                camFocus.x=clamp(pt.x+(camFocus.x-pt.x)*k,-field.limit,field.limit);camFocus.z=clamp(pt.z+(camFocus.z-pt.z)*k,-field.limit,field.limit);camFocus.y=buildFocusHeight();}
        }
        else if(fishing.cast)fishZoom=clamp(fishZoom*factor,.64,1.5);
        else zoomScale=clamp(zoomScale*factor,.38,1.85);
    }
    bindZoom(canvas,adjustZoom);
    function pointerRay(e){
        const r=canvas.getBoundingClientRect();
        ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},camera);
        return {ray,hit:ray.intersectObjects([land,...wilderness.lands],false)[0]};
    }
    // Та же проекция ствола, что у treeFade в шейдере леса. Проверяем
    // только при прямом попадании в мусор, без чтения пикселей с GPU.
    function fadedTree({object,instanceId}){
        const box=object.geometry.boundingBox;
        const matrix=new THREE.Matrix4();
        object.getMatrixAt(instanceId,matrix);
        const crown=.38*Math.max(box.max.x-box.min.x,box.max.z-box.min.z);
        const reach=crown*new THREE.Vector3().setFromMatrixColumn(matrix,0).length()+.45;
        matrix.premultiply(object.matrixWorld).premultiply(camera.matrixWorldInverse);
        const low=new THREE.Vector3(0,box.min.y+.6,0).applyMatrix4(matrix);
        const high=new THREE.Vector3(0,box.max.y-.4,0).applyMatrix4(matrix);
        const depth=-(low.z+high.z)*.5,s=sightTarget.value;
        const a=new THREE.Vector2(low.x,low.y).divideScalar(Math.max(.3,-low.z));
        const ab=new THREE.Vector2(high.x,high.y).divideScalar(Math.max(.3,-high.z)).sub(a);
        const delta=new THREE.Vector2(-s.x,-s.y).divideScalar(Math.max(.3,s.z)).sub(a);
        const t=clamp(delta.dot(ab)/Math.max(1e-5,ab.lengthSq()),0,1);
        const miss=delta.addScaledVector(ab,-t).length()*Math.max(.3,depth);
        const smooth=THREE.MathUtils.smoothstep;
        return Math.max((1-smooth(miss,.7*reach,1.25*reach))*smooth(s.z-depth,.4,1.6),
            1-smooth(depth,1.2,3))>.01;
    }
    function lookDown(e){
        // мышь в стройке: правая кнопка — крутить и наклонять, средняя или пробел + левая — двигать
        if(freeCam&&!cityDev.active&&e.pointerType==='mouse'&&(e.button===2||e.button===1||(e.button===0&&spaceHeld))){
            look={x:e.clientX,y:e.clientY,moved:99,cam:e.button===2?'orbit':'pan'};focusGoal=null;return;
        }
        // Мебель тянут пальцем: нажал на предмет (новый или выбранный) и ведёшь (17.12.2026).
        // 22.12.2026: в стройке без выбранного инструмента — любую свою вещь сразу, без отдельного касания.
        if(typeof furnitureOpen==='function'&&(furnitureOpen()||garden.building&&!garden.enabled&&!decor.active&&!cityDev.active)&&!camPan&&(e.pointerType!=='mouse'||e.button===0)){
            const {ray:r,hit}=pointerRay(e);
            if(furniture.grab(r,hit?.point)){look={x:e.clientX,y:e.clientY,moved:0,furn:true};return;}
        }
        // Обстановка городской квартиры (flat-decor.js): вещь едет за пальцем.
        if(city.homes.active?.edit?.editing&&(e.pointerType!=='mouse'||e.button===0)&&city.homes.active.edit.grab(pointerRay(e).ray)){
            look={x:e.clientX,y:e.clientY,moved:0,flat:city.homes.active.edit};return;
        }
        if(cityDev.active&&!camPan){look={x:e.clientX,y:e.clientY,moved:0,dev:cityDev.down(e,fieldPoint(e))};return;}
        if(farm.active){farm.down(fieldPoint(e));look={x:e.clientX,y:e.clientY,moved:0,farm:true};return;}
        // Правая и средняя кнопки мыши только крутят камеру, меню у вещей не открывают.
        look={x:e.clientX,y:e.clientY,moved:0,cameraOnly:!!(input.forward||input.right)||e.pointerType==='mouse'&&e.button>0};
        if(garden.enabled&&!camPan){
            // «Снести комнату» просит убрать мебель: касание самой вещи выбирает её (продать, переставить).
            const thing=garden.wrecking&&furniture.pick(pointerRay(e).ray);
            if(thing){look.thing=thing;return;}
            let point=fieldPoint(e);
            const grip=wallGrip(e,point);if(grip){point=grip.point;if(point.grip)look.gripY=grip.y;}
            if(!point||garden.begin(point)===false){look=null;movePlotBadge(e);return;}
            look.plot=point;look.selection=garden.selection;
            movePlotBadge(e);
        }
    }
    // Новая вещь оказалась под кнопками или за краем экрана — камера сама подвигается к ней.
    function showItem(p){
        if(!freeCam)return;
        camera.updateMatrixWorld();const itemSpot=new THREE.Vector3(p.x,p.y+(p.size?.y||0)/2,p.z).project(camera);
        const x=(itemSpot.x+1)/2*innerWidth,y=(1-itemSpot.y)/2*innerHeight,r=camPanel.getBoundingClientRect();
        const under=!camPanel.hidden&&x>r.left-50&&x<r.right+50&&y>r.top-30&&y<r.bottom+50;
        if(itemSpot.z<1&&!under&&x>60&&x<innerWidth-60&&y>150&&y<innerHeight-130)return;
        moveView();focusGoal=new THREE.Vector3(p.x,camFocus.y,p.z);
    }
    // Тянем вещь к краю экрана — камера едет туда же (на телефоне комната не влезает целиком).
    function followHeldItem(dt){
        if(!look?.furn||look.moved<7||!freeCam)return;
        const push=(v,a,b)=>v<a?a-v:v>b?b-v:0;
        const dx=push(look.x,44,innerWidth-44),dy=push(look.y,96,innerHeight-90);
        if(!dx&&!dy)return;
        const v=Math.min(dt,.05)*6;
        moveView();focusGoal=null;panBy(clamp(dx,-44,44)*v,clamp(dy,-44,44)*v);
        look.edge=true;
    }
    function turnView(dx,dy,twist=0){
        if(fishing.cast)return;
        const turn=swipeTurn(dx*cameraPrefs.speed,twist);
        followCamera.hold(turn);
        if(tractor.driving&&turn)driveCamHold=2;
        yaw+=turn;
        pitch=clamp(pitch+dy*.003*cameraPrefs.speed,.16,.95);
    }
    function lookMove(e){
        if(!look)return;
        if(look.cam){
            const dx=e.clientX-look.x,dy=e.clientY-look.y;look.x=e.clientX;look.y=e.clientY;
            moveView();
            if(look.cam==='orbit'){yawGoal=null;pitchGoal=null;yaw+=dx*.006;pitch=clamp(pitch+dy*.004,.3,1.45);}
            else panBy(dx,dy);
            return;
        }
        if(look.flat){
            look.moved+=Math.hypot(e.clientX-look.x,e.clientY-look.y);look.x=e.clientX;look.y=e.clientY;
            if(look.moved>=7)look.flat.dragTo(pointerRay(e).ray);
            return;
        }
        if(look.farm){farm.move(fieldPoint(e));return;}
        if(look.furn){
            look.moved+=Math.hypot(e.clientX-look.x,e.clientY-look.y);look.x=e.clientX;look.y=e.clientY;
            if(look.moved>=7){const {ray:r,hit}=pointerRay(e);furniture.dragTo(r,hit?.point);}
            return;
        }
        if(look.dev){look.moved+=Math.hypot(e.clientX-look.x,e.clientY-look.y);look.x=e.clientX;look.y=e.clientY;cityDev.move(e,fieldPoint(e));return;}
        if(look.thing)return;
        const dx=e.clientX-look.x,dy=e.clientY-look.y;
        if(look.plot){
            if(!garden.selection||garden.selection!==look.selection)return;
            if(!look.dragging&&Math.hypot(dx,dy)<7)return;
            look.dragging=true;
            const point=look.gripY===undefined?fieldPoint(e):gripPoint(e,look.gripY);
            if(point){garden.drag(point);movePlotBadge(e);}
            return;
        }
        if(garden.enabled&&!camPan)return;
        // У тапа есть радиус допуска. При начале свайпа учитываем путь от места нажатия.
        if(!freeCam&&!look.moved&&Math.hypot(dx,dy)<7)return;
        look.moved+=Math.hypot(dx,dy);
        if(freeCam){moveView();panBy(dx,dy);}
        else turnView(dx,dy);
        look.x=e.clientX;look.y=e.clientY;
    }
    function lookUp(e){
        if(!look)return;
        if(look.cam){look=null;return;}
        if(look.thing){const {thing,x,y}=look;look=null;if(Math.hypot(e.clientX-x,e.clientY-y)<9){garden.cancel();furniture.select(thing);}return;}
        if(look.flat){look.flat.release();look=null;return;}
        if(look.farm){farm.up(fieldPoint(e));look=null;return;}
        if(look.furn){
            const moved=look.moved;look=null;furniture.drop();
            // A short press on the item without pulling is still a tap (select or place it here).
            if(moved<7){const {ray:r,hit}=pointerRay(e);furniture.tap(r,hit?.point);}
            return;
        }
        if(cityDev.active){if(look.dev||!camPan)cityDev.up(e,fieldPoint(e),look.moved<7);look=null;return;}
        if(look.plot){
            const start=look;look=null;
            if(!garden.selection||garden.selection!==start.selection)return;
            // T3 №2: короткое касание купленной мебели в стройке выбирает её (повернуть, переставить, продать),
            // даже если сейчас выбран инструмент стен или фундамента.
            if(typeof furniture!=='undefined'&&!camPan&&!start.dragging&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<7&&!cityDev.active){
                const item=furniture.pick(pointerRay(e).ray);
                if(item){garden.cancel();furniture.select(item);return;}
            }
            // Даже при тапе проверяем попадание по земле, но до порога свайпа
            // сохраняем точку нажатия, чтобы не захватить соседнюю клетку.
            const point=garden.enabled&&!camPan&&(start.gripY===undefined?fieldPoint(e):gripPoint(e,start.gripY));
            if(!point){garden.cancel();return;}
            const tap=!start.dragging&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<7;
            garden.finish(tap?start.plot:point);return;
        }
        if(garden.enabled&&!camPan){look=null;return;}
        if(camPan&&freeCam){look=null;return;}
        if(garden.building&&!furniture.active&&!decor.active){look=null;return;}
        // На быстром свайпе последнее смещение может попасть только в pointerup.
        if(!freeCam&&(look.x!==e.clientX||look.y!==e.clientY))lookMove(e);
        if(autos.active||look.cameraOnly||look.moved<7&&tractor.driving){look=null;return;}   // за рулём касания не ведут жителя
        if(look.moved<7) {
            const r=canvas.getBoundingClientRect();
            ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},camera);
            const now=performance.now()/1000,hit=ray.intersectObjects([land,...wilderness.lands],false)[0];
            if(city.homes.active?.edit?.tap(ray)){look=null;return;}
            if(decor.tap(ray)){look=null;return;}
            const arranging=furnitureOpen();
            let wallBetween=false;
            if(!arranging&&!garden.building&&!garden.enabled&&!fishing.cast&&!ride.riding&&!freeCam&&!city.busy){
                // Query surfaces first. A hidden chair must neither open a card nor start editing.
                const limit=hit?.distance??Infinity;
                const apartment=city.homes.hit(ray,limit+.05);
                if(apartment?.item.act){apartment.item.act();look=null;return;}
                if(apartment&&!apartment.item.present()){
                    propertyMenu.open(city.homes.active.key);return;
                }
                const home=apartment||furniture.hitTest(ray,limit+.05);
                const place=city.parts?.pick(ray,Math.min(home?.distance??Infinity,limit));
                if(place&&!cottage.pickWallRecord(ray,place.distance)){
                    acts.cancel();target=null;motionState.stop();place.tap?.();look=null;return;
                }
                const venue=city.pickVenue(ray,home?.distance??limit);
                const surface=venue||home;
                const wall=cottage.pickWallRecord(ray,surface?.distance??limit);
                if(social.tap(ray,wall?.distance??surface?.distance??limit)){look=null;return;}
                wallBetween=!!wall;
                if(surface&&!wall){
                    // A second touch on the serving or the same place cannot restart the order.
                    if(acts.atTable(surface.item)){look=null;return;}
                    if(home&&!venue&&(acts.busy||garden.working||acts.queued))acts.tap(ray,hit?.point,e,home.item);
                    else if(acts.acting)acts.wake();
                    else{
                        acts.cancel();target=null;motionState.stop();
                        if(venue?.station==='patient')clinic.aid(venue);
                        else if(venue?.crew)venue.crew();
                        else if(venue?.clinic)clinic.action(venue.clinic,venue.station);
                        else if(venue)acts.venueMenu(venue,e);
                        else acts.tap(ray,hit?.point,e,home.item);
                    }
                    look=null;return;
                }
            }
            acts.closeMenu();
            if(arranging&&furniture.tap(ray,hit?.point)){look=null;return;}
            if(care.tap(ray,resident.position)){look=null;return;}
            if(pets?.tap(ray)){look=null;return;}
            if(!garden.building&&gardenCare?.tap(ray,e)){look=null;return;}
            if(farm.tap(ray,resident.position)){look=null;return;}
            if(!garden.building&&tractor.tap(ray)){look=null;return;}
            // A wall also covers the ground behind it. Do not offer to walk through it.
            if(garden.building||wallBetween){look=null;return;}
            if(lockers.tap(ray,resident.position,hit?.distance)){look=null;return;}
            const foundation=cottage.pickFoundation(ray,hit?.distance??Infinity);
            if(foundation&&!garden.axeMode){life.open(foundation,e);look=null;return;}
            const marker=float.position.clone().project(camera);
            const nearFloat=fishing.cast && Math.hypot((marker.x+1)*r.width/2+r.left-e.clientX,(1-marker.y)*r.height/2+r.top-e.clientY)<26;
            const surface=ray.ray.intersectPlane(waterPlane,waterHit);
            if(surface){
                waterPlane.constant=-waves.height(surface.x,surface.z,elapsed);
                ray.ray.intersectPlane(waterPlane,waterHit);
                waterPlane.constant=-riverLevel;
            }
            if(!garden.axeMode&&orchard.tap(ray,hit,resident.position,e)){look=null;return;}
            const treeHits=ray.intersectObjects(treeMeshes,false);
            const standing=v=>{
                if(hit&&v.distance>hit.distance+.1)return false;
                const [x,z]=v.object.userData.trunks[v.instanceId];return !!earth.treeAt(x,z);
            };
            const treeHit=treeHits.find(standing);
            let tree=treeHit?treeHit.object.userData.trunks[treeHit.instanceId]:null;
            let nearest=treeHit?.distance??hit?.distance??Infinity,willow=Infinity;
            for(const cell of earth.landscape.values()){
                if(cell.type!=='willow')continue;
                const base=new THREE.Vector3(cell.x,ground(cell.x,cell.z),cell.z);
                const top=base.clone();top.y+=2.8;
                const onRay=new THREE.Vector3();
                const gap=ray.ray.distanceSqToSegment(base,top,onRay);
                const distance=ray.ray.origin.distanceTo(onRay);
                if(gap<.3*.3){
                    willow=Math.min(willow,distance);
                    if(distance<nearest){nearest=distance;tree=[cell.x,cell.z];}
                }
            }
            if(!tree&&hit&&earth.treeAt(Math.round(hit.point.x),Math.round(hit.point.z)))tree=[Math.round(hit.point.x),Math.round(hit.point.z)];
            const pile=logs.pick(ray,nearest)||(hit&&earth.pileAt(hit.point.x,hit.point.z));
            if(pile){garden.pickup(pile);look=null;return;}
            if(garden.axeMode){garden.chop(tree?{x:tree[0],z:tree[1]}:null);look=null;return;}
            const visible=distance=>distance<willow&&!treeHits.some(v=>v.distance<distance&&standing(v)&&!fadedTree(v));
            if(!nearFloat&&litter.tap(ray,hit,resident.position,tree?visible:null)){look=null;return;}
            if(!nearFloat&&typeof camp!=='undefined'&&camp?.tap(ray,hit,visible)){look=null;return;}
            if(!tree&&!frozen&&!nearFloat&&berries.tap(ray,hit,resident.position)){look=null;return;}
            if(!tree&&!frozen&&!nearFloat&&mushrooms.tap(ray,hit,resident.position)){look=null;return;}
            if(!tree&&!frozen&&!nearFloat&&flowers.tap(ray,hit,resident.position)){look=null;return;}
            if(tree){life.open({x:tree[0],z:tree[1]},e);}
            else if(nearFloat)fishing.reel(now);
            else if(surface && field.within(surface.x,surface.z)
                && ground(surface.x,surface.z)<surface.y && (!hit || ray.ray.origin.distanceTo(surface)<hit.distance+.035)){
                garden.cancel();fishing.tap(surface.x,surface.z,now);if(!frozen)waves.disturb(surface.x,surface.z,elapsed,.09);
            }else if(hit){life.open(hit.point,e);}
        }
        hint.hidden=true;look=null;
    }
    function lookCancel(){
        if(look?.furn)furniture.drop?.();
        look?.flat?.release();
        if(look?.selection&&garden.selection===look.selection)garden.abort();
        look=null;
    }
    let pinchTwist=0;
    const sceneTouched=bindScenePointers(canvas,{down:lookDown,move:lookMove,up:lookUp,cancel:lookCancel},(dx,dy,twist,zoom)=>{
        if(freeCam){
            moveView();focusGoal=null;yawGoal=null;
            // Щипок почти всегда чуть крутит пальцы. Поворачиваем только при явном повороте, а потом
            // встаём вдоль участка: под углом «квадрат» пальцем выходит узкой полосой (T3 №17).
            pinchTwist+=twist;const turning=Math.abs(pinchTwist)>.2;
            panBy(dx,dy);if(turning)yaw+=twist;adjustZoom(1/zoom);
            hint.hidden=true;return;
        }
        turnView(dx,dy,twist);
        adjustZoom(1/zoom);hint.hidden=true;
    });
    function stopInput(){
        input.release();keys.clear();spaceHeld=false;
        sceneTouched.cancel();motionState.stop();
    }
    if(typeof guardGhostTap==='function')guardGhostTap(canvas);   // ghost-tap.js: click того же касания не жмёт в новом окне
    for(const type of ['pointerup','pointercancel'])canvas.addEventListener(type,()=>{
        if(freeCam&&!cityDev.active&&Math.abs(pinchTwist)>.2)yawGoal=squareYaw(yaw);
        pinchTwist=0;
    });
    // Точка мира → точка экрана: подсказка-рука (kid-guide.js) встаёт прямо над фундаментом.
    // Второй этаж предлагаем за домом: тогда он не заслоняет комнату и видно лестницу.
    globalThis.buildAhead=()=>({x:camFocus.x+Math.sin(yaw)*8,z:camFocus.z+Math.cos(yaw)*8});
    globalThis.buildFrame=(x0,x1,z0,z1,high=6)=>{
        if(!freeCam)return;
        const x=(x0+x1)/2,z=(z0+z1)/2,y=floor(x,z);
        focusGoal=new THREE.Vector3(x,y,z);
        frameHouse({center:focusGoal,box:new THREE.Box3(new THREE.Vector3(x0-.5,y,z0-.5),new THREE.Vector3(x1+.5,y+high,z1+.5))});
    };
    globalThis.buildScreen=(x,y,z)=>{
        const v=new THREE.Vector3(x,y,z).project(camera),r=canvas.getBoundingClientRect();
        return freeCam&&v.z<1?{x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height}:null;
    };
    bindWalkKeys(keys,()=>{
        if(!garden.building&&!freeCam){
            target=null;garden.cancel();fishing.interrupt();
        }
    },stopInput,e=>{
        if(social.open||walkPanelOpen()||tractor.driving&&(drivingBlocked()||tractor.haul?.busy))return true;
        if(e.code==='KeyC'&&tractor.driving){
            centerDrive.click();e.preventDefault();return true;
        }
        return false;
    });
    let inputMode='walk';
    const stepSoil=soilFootsteps(earth);
    const ambience=createAmbience(THREE,scene,world,ground,riverLevel,earth,p=>{
        const wind=fieldWind.at(p.x,p.z);
        let trees=0;
        nearby(solids,p.x,p.z,([x,z,r,tree])=>{
            if(tree&&earth.treeAt(x,z))trees+=Math.max(0,1-Math.hypot(x-p.x,z-p.z)/8);
        });
        const u=Math.floor(p.x/8),v=Math.floor(p.z/8);
        for(let i=u-1;i<=u+1;i++)for(let j=v-1;j<=v+1;j++){
            const q=field.prop(i,j);
            if(q&&q.kind!==4&&!earth.felled.has(q.x+','+q.z))trees+=Math.max(0,1-Math.hypot(q.x-p.x,q.z-p.z)/10);
        }
        return {camera,trees:Math.min(1,trees*.62),wind:Math.hypot(wind.x,wind.z),
            rain:weather?weather.state.w.rain:town.rainVisible,snow:weather?.state.snow,snowing:weather?.snowing,
            hens:farm.hens,yard:country?.hens,pets:pets?.pets,
            activity:acts.soundKind,minute:town.minute,treating:!!clinic.treatment&&city.venue?.s==='hospital',
            room:city.homes.active?'apartment':city.venue?.s||(currentLevel?.home?.size?'home':null),
            car:autos.sound};
    },()=>autos.sound);
    globalThis.walkAmbience=ambience;   // для проверки звуков
    // Дикие птицы (birds.js): воробьи, голуби, вороны, утки, стаи скворцов.
    // Ближних птиц и бабочек рисуют настоящие 3D-модели (creature-models.js); файлы
    // грузятся чуть позже, чтобы не задерживать старт игры.
    const creatureModels=createCreatureModels(THREE,scene,{mobile,camera,prepare:o=>typeof prepareObject==='function'?prepareObject(renderer,scene,camera,o):null});
    setTimeout(()=>['sparrow','pigeon','crow','butterfly'].forEach(k=>creatureModels.load(k)),2500);
    const birds=createBirds(THREE,scene,{ground,riverLevel,waterHeight:waves.height,earth,mobile,treeMeshes,models:creatureModels,
        call:(kind,bird,p,loud)=>ambience.birdCall(kind,bird,camera,loud)});
    globalThis.walkBirds=birds;   // для проверки
    // Альбом находок (album.js): зверь или птица рядом с жителем — картинка стала цветной.
    globalThis.findAlbum=typeof startAlbum==='function'?startAlbum({earth,quests,near(){
        const p=resident.position,seen=[],at=(o,x,z,r)=>{if(Math.hypot(x-p.x,z-p.z)<r)seen.push(o);};
        for(const a of wildlife.animals)at(a.type,a.x,a.z,9);
        for(const b of birds?.birds||[])at(b.kind,b.x,b.z,9);
        return seen;
    }}):null;
    const butterflies=createButterflies(THREE,scene,{ground,riverLevel,earth,mobile,models:creatureModels});
    globalThis.walkButterflies=butterflies;
    const wetSteps=roadFootfalls(cityPlan,city.roadSplash);
    let last=0, elapsed=0, stuck=0,strideSpeed=0;
    const route={for:null,gx:0,gz:0,points:[],retried:false};
    // Остальные препятствия: стены (кроме проёмов с дверью), ферма, мебель, деревья
    // и камни вне участка, дома и вещи города.
    collision.add((x0,z0,x1,z1,out)=>{
        for(const w of earth.walls.values()){
            const b=wallBounds(w);
            if(b.x+.6<x0||b.x-.6>x1||b.z+.6<z0||b.z-.6>z1)continue;
            const hole=globalThis.wallOpenings?.get(wallKey(w.x,w.z,w.axis));
            if(w.gate?garageDoors.open(w):hole&&hole.bottom<.3)continue;          // дверь: проход открыт
            out.push({x:b.x,z:b.z,hw:b.width/2,hd:b.depth/2,rot:0,wall:wallKey(w.x,w.z,w.axis)});
        }
    });
    collision.add((x0,z0,x1,z1,out)=>{for(const b of farm.solids(x0,z0,x1,z1))out.push({x:b.x,z:b.z,hw:b.w/2,hd:b.d/2,rot:0,breakable:b.breakable});});
    collision.add((x0,z0,x1,z1,out)=>furniture.solids(x0,z0,x1,z1,out));
    collision.add((x0,z0,x1,z1,out)=>{
        for(let gx=Math.floor(x0/8);gx<=Math.floor(x1/8);gx++)for(let gz=Math.floor(z0/8);gz<=Math.floor(z1/8);gz++){
            const q=field.prop(gx,gz);if(!q||earth.felled.has(q.x+','+q.z))continue;
            out.push({x:q.x,z:q.z,r:(q.kind===4?.62:.34)*q.scale+.02,tag:q.kind===4?undefined:[q.x,q.z],rock:q.kind===4||undefined});
        }
    });
    collision.add((x0,z0,x1,z1,out)=>{
        if(city.busy||typeof cityPlan==='undefined')return;
        // Дома, фонтаны, доски, фонари, лавочки… — всё из списка города (его меняет режим разработчика).
        const inside=s=>{const m=Math.max(s.r||0,s.hw||0,s.hd||0)+3;return s.x+m>x0&&s.x-m<x1&&s.z+m>z0&&s.z-m<z1;};
        for(const o of city.obstacles||[])if(!o.driven&&inside(o))out.push(o);
    });
    globalThis.walkCollision=collision;   // для проверки и для других частей игры
    // Вверх-вниз: ступеньки, пол дома, падение с края (physics.js).
    const body=createBodyPhysics({floor:deckAt,terrain:terrainSurface,steps:()=>furniture.steps?.()||[]});
    const autos=createStreetCars(THREE,{night:()=>!!weather?.night,tyres:tractor.tyres,bumpTree:(x,z,a)=>{treeBump.value.set(x,z,elapsed,a);globalThis.walkBlackbox?.event('tree-bump',a);},smash:(x,z,r,dx,dz,v)=>{const damage={work:0};return (farm.smash(x,z,r,dx,dz,v,null,damage)||0)+(estate?.knock?.(x,z,r,dx,dz,null)||0);},city,earth,resident,collision,ground:terrainSurface,floor,riverLevel,keys,camera,limit:field.limit,
        blocked:(inputOnly=false)=>walkPanelOpen()||drivingBlocked()||tractor.driving||ride.riding||ride.boarding.state||fishing.cast||city.busy||freeCam||social.open||garden.enabled||garden.building||cityDev.active||furniture.active||farm.active||decor.active||acts.acting||acts.resting||(!inputOnly&&!!globalThis.RaceTrack?.hold),
        reset(){target=null;stopInput();body.reset();acts.clearQueue();garden.cancel();}});
    // Автодром на «Дальних лугах»: трассы, ворота, светофор, заезд на время и призрак (race-track.js).
    const raceTrack=typeof createRaceTrack==='function'?createRaceTrack(THREE,scene,{tyres:tractor.tyres,ground,texture,collision,autos,earth,riverLevel,
        onFoot(){if(ride.riding&&!ride.boarding.state)ride.dismount('',true);else if(tractor.driving)tractor.onExit?.(tractor.exit());}}):null;
    globalThis.RaceTrack=raceTrack;
    globalThis.walkAutos=autos;   // для проверки
    globalThis.carGarage=createCarGarage(THREE,{scene,earth,furniture,collision,ground});
    // Жизнь на автодроме: гонщики на тренировке, механик в боксе, зрители (race-life.js).
    const raceLife=typeof createRaceLife==='function'?createRaceLife(THREE,scene,{ground,autos,raceTrack,camera,mobile,collision,
        shadow:o=>peopleShadow(o),prepare:o=>typeof prepareObject==='function'?prepareObject(renderer,scene,camera,o):null}):null;
    globalThis.RaceLife=raceLife;
    net.useCar?.(()=>autos.net,tractor.tyres);   // своя машина видна другим игрокам (net-cars.js)
    const leaving=()=>autos.active||garden.building||tractor.driving||ride.riding||fishing.cast||freeCam;
    function peopleShadow(body){
        const shadow=new THREE.Mesh(shadePlane,shadeMaterial),record={body,shadow};
        shadow.scale.set(1,1.2,1);
        actorShadows.push(record);scene.add(shadow);
        return ()=>{scene.remove(shadow);actorShadows.splice(actorShadows.indexOf(record),1);};
    }
    const town=createTownLife(THREE,{scene,city,collision,player:resident,playerHeight:person.height,mobile,shadow:peopleShadow,map:districtMap,makeProp:acts.makeProp,
        prepare:o=>typeof prepareObject==='function'?prepareObject(renderer,scene,camera,o):null});
    // Парки, рынок и новые улицы (city-parts.js) строятся, когда житель подходит: им нужны люди, часы и погода.
    let pitMoving=false;
    city.parts?.provide({scene,camera,sight:{target:sightTarget,room:sightRoom},guide:guideNow,tractor,player:resident,playerHeight:person.height,collision,shadow:peopleShadow,
        pitSand,pitIntent:()=>pitMoving,pitReturn:q=>{
            stopInput();reset();body.reset();motionState.stop();
            resident.position.set(q.x,ground(q.x,q.z),q.z);wilderness.update(q.x,q.z);
        },
        prepare:o=>typeof prepareObject==='function'?prepareObject(renderer,scene,camera,o):null,
        pay:n=>earth.pay(-n),notice:(title,text)=>typeof walkNotice==='function'&&walkNotice(title,text,2500),
        rush:()=>zones.busy,allow:l=>zones.current==='city'||zones.current!=='home'&&!cityPlan.town(l.x,l.z,0),
        time:()=>({minute:town.minute,night:weather?1-weather.state.light:0,winter:typeof WorldWeather!=='undefined'&&WorldWeather.winter===true})});
    // Уличные работники общего мозга TownBrain (town-brain.js, town-streets.js): дворник, садовница, почтальон…
    const crowd=typeof createTownCrowd==='function'?createTownCrowd(THREE,{scene,player:resident,collision,mobile,shadow:peopleShadow,city,
        surface:(x,z)=>globalThis.fishingPiers?.deckAt(x,z)??city.floorAt(x,z)??city.surface(x,z),
        pay:n=>earth.pay(-n),notice:(title,text)=>typeof walkNotice==='function'&&walkNotice(title,text,2500),
        onHelp:t=>social.help(t),
        prepare:o=>typeof prepareObject==='function'?prepareObject(renderer,scene,camera,o):null}):null;
    globalThis.walkCrowd=crowd;   // для проверки
    // Машины горожан на асфальтовых улицах «Центра» (town-traffic.js): тормозят перед людьми.
    const traffic=typeof createTownTraffic==='function'?createTownTraffic(THREE,{night:()=>!!weather?.night,scene,camera,player:resident,collision,mobile,
        surface:(x,z)=>city.surface(x,z),
        obstacles:()=>[...town.targets(),...(crowd?.targets()||[])].map(t=>t.body.position).concat(autos.active&&autos.car?townTrafficHull(autos.car):[],
            services.trip?townTrafficHull(services.trip.v.group):[]),
        vehicles:()=>city.cars.filter(c=>c.mesh&&c!==autos.car&&Number.isFinite(c.x)).flatMap(townTrafficHull)}):null;
    globalThis.walkTraffic=traffic;
    // Хутор у дороги на «Сосновый бор»: фермеры, трактор в поле, куры, рыбаки на мостках (country-life.js).
    const country=typeof createCountryLife==='function'?createCountryLife(THREE,{scene,camera,collision,player:resident,mobile,
        shadow:peopleShadow,ground:terrainSurface,farm,earth,
        prepare:o=>typeof prepareObject==='function'?prepareObject(renderer,scene,camera,o):null}):null;
    // Помощь жителю хутора: герой поворачивается к нему и делает то же движение.
    globalThis.walkCountryHelp=(anim,time,at)=>{
        if(!anim)return;
        stopInput();target=null;
        if(at)resident.rotation.y=Math.atan2(at.x-resident.position.x,at.z-resident.position.z);
        person.gesture(anim==='dig'?'harvest':anim)||person.gesture('happy');
        person.react?.('smile');
    };
    const social=createSocial(THREE,{dine:acts.dine,scene,camera,person,chosen,family,net,collision,floor,riverLevel,limit:field.limit,
        load:model=>loadForestActor('resident',heights.resident,model),
        shadow:peopleShadow,citizens:()=>[...town.targets(),...(crowd?.targets()||[]),...(country?.targets()||[])],
        leaving,blocked:()=>leaving()||garden.enabled||garden.action||city.busy||cityDev.active||farm.active||
            decor.active||furniture.active||furnitureOpen()||acts.acting||body.climbing||body.falling||
            berries.picking||litter.picking||mushrooms.picking||resident.position.y<riverLevel-.5,
        stop(){stopInput();target=null;acts.closeMenu();acts.cancel();}
    });
    const gait=createResidentGait(person,body);
    // Подол платья на пружинных костях (skirt-spring.js); у моделей без подола — null.
    const skirt=typeof createSkirtSpring==='function'?createSkirtSpring(person):null;
    // Прыжок: значок рядом с джойстиком или пробел. Сам прыжок — в кадре, где ясно,
    // стоит ли житель на ногах (не плывёт, не едет, не занят делом).
    let jumpWanted=0;   // сколько секунд ещё помним нажатие: чуть рано, до приземления, тоже считается
    const jumpButton=document.querySelector('#jump');
    const wantJump=()=>{jumpWanted=.3;};
    if(jumpButton)jumpButton.onpointerdown=e=>{e.preventDefault();e.stopPropagation();wantJump();};
    // Значок виден там же, где джойстик: стили прячут #pad в окнах, стройке и т. п.
    let jumpLook=0;
    function syncJumpButton(dt,canJump){
        if(!jumpButton||(jumpLook-=dt)>0)return;
        jumpLook=.25;
        const style=getComputedStyle(pad);
        const hide=!canJump||style.display==='none'||style.visibility==='hidden';
        if(jumpButton.hidden!==hide)jumpButton.hidden=hide;
    }
    window.addEventListener('keydown',e=>{
        if(e.code!=='Space'||e.repeat||!camPanel.hidden||typing(e)||e.ctrlKey||e.metaKey||e.altKey)return;
        if(e.target!==document.body&&!e.target?.closest?.('#scene'))return;
        if(globalThis.FishingGame?.open_||document.querySelector('dialog[open]')||walkPanelOpen()||tractor.driving||ride.riding||autos.active)return;
        e.preventDefault();wantJump();
    });
    const fatigue=createFatigueRest(person);
    const sprint=createSprint(),winded=createWindedPose(person),sprintRing=createSprintRing(pad);
    const stepStyle={tired:0,softness:0};
    const doorContact=createDoorContact(THREE,person,collision);
    globalThis.walkBody=body;
    let perf=null;             // чёрный ящик включается с первым настоящим кадром
    let rehearsal=false,drawn=0;
    // Территории (zones.js): дом, открытый мир, город, автодром, карьер. Работает одна, переход — экран загрузки.
    let gpuWarm=null,zoneStamp=0,skyline=null,skylineRevision;
    phoneShadowStamp=()=>zoneStamp;
    const zonePlots=()=>{
        if(homestead.visiting)return [];
        let ids=[...homestead.mine];
        // Сервер ещё не ответил: дом помним с прошлого раза, чтобы не загружать мир дважды.
        if(!ids.length&&!homestead.loaded)try{ids=[JSON.parse(localStorage.getItem('riverside.walk.homeplot.v1')||'{}').home];}catch{}
        return ids.map(id=>homestead.byId.get(id)).filter(Boolean);
    };
    const boxZone=boxes=>(x,z,m)=>boxes.some(b=>WorldZones.rectGap(b,x,z)<m);
    const pitLot=typeof cityLots==='undefined'?null:cityLots.quarry;
    const zoneRules=WorldZones.rules({lots:zonePlots,
        city:(x,z,m)=>cityPlan.town(x,z,m),
        race:boxZone(typeof raceTracks==='undefined'?[]:[raceArea,...Object.values(raceTracks).map(t=>t.line).filter(Boolean).map(line=>({
            x0:Math.min(...line.map(p=>p.x)),x1:Math.max(...line.map(p=>p.x)),z0:Math.min(...line.map(p=>p.z)),z1:Math.max(...line.map(p=>p.z))}))]),
        quarry:boxZone(pitLot?[{x0:pitLot.x-pitLot.w/2,x1:pitLot.x+pitLot.w/2,z0:pitLot.z-pitLot.d/2,z1:pitLot.z+pitLot.d/2}]:[])});
    // Город издали: простые дома с теми же стенами (skyline.js) — несколько вызовов вместо сотен.
    function drawSkyline(show){
        if(show&&(!skyline||skylineRevision!==cityPlan.revision)){
            if(skyline){scene.remove(skyline);skyline.userData.dispose();}
            skylineRevision=cityPlan.revision;
            skyline=CitySkyline.create(THREE,cityPlan.buildings.map(b=>{
                const o=b.item;return {...cityPlan.dims(o),x:o.x,z:o.z,r:o.r||0,h:b.h,y:ground(o.x,o.z),item:o};
            }),b=>city.wallLook(b.item),city.skylineRoofs());
            scene.add(skyline);
        }
        if(skyline)skyline.visible=show;
    }
    const warmed=new Set();
    const zones=globalThis.walkZones=createWorldZones({rules:zoneRules,
        begin(){stopInput();motionState.stop();acts.closeMenu?.();},
        done(){stopInput();},
        apply(id){
            const inCity=id==='city';
            city.setAway(!inCity);raceTrack?.setAway(id!=='race');traffic?.setAway(!inCity);
            const tree=scene.getObjectByName('city-tree');if(tree){tree.visible=inCity;tree.userData.zoneAway=!inCity;}
            drawSkyline(!inCity);
            zoneStamp++;
            globalThis.farMemory?.arrive();
        },
        // Вокруг героя построены земля, части города и вернулись картинки.
        calm:()=>wilderness.ready&&city.ready&&(raceTrack?.ready??true)&&(city.parts?.ready??true)&&(globalThis.farMemory?.settled??true),
        async prepare(id,step){
            await gpuWarm?.now();
            // Программы нового места видеокарта собирает здесь, а не в первых кадрах игры.
            if(!warmed.has(id)){warmed.add(id);await gpuWarm?.drawInSteps(step,8000);}
        },
        async reveal(){
            const from=drawn,end=performance.now()+4000;
            while(drawn<from+2&&performance.now()<end&&!document.hidden)await new Promise(r=>setTimeout(r,16));
        }});
    const mapPin=document.createElement('button');mapPin.type='button';mapPin.id='zone-map';mapPin.hidden=true;
    mapPin.onclick=()=>districtMap.open();document.body.append(mapPin);
    function updateMapPin(p){
        const show=zones.current==='home'&&zones.atEdge&&!tractor.driving&&!autos.active&&!ride.riding;
        if(show)globalThis.WorldPins?.set(mapPin,{img:'../ui/toys/map_pin.webp',label:'Карта',at:{x:p.x,y:p.y+person.height+.75,z:p.z}});
        if(mapPin.hidden===show)mapPin.hidden=!show;
    }
    // Со двора пешком — через карту: герой оказывается сразу за своим участком.
    leaveHome=()=>{
        const p=resident.position;
        const spot=WorldZones.exit({lots:zonePlots(),at:zoneRules.at,from:p,trail:(x,z)=>field.trailDistance(x,z),
            free:(x,z)=>field.within(x,z)&&ground(x,z)>riverLevel+.2&&collision.free(x,z)});
        if(!spot)return false;
        const home=homestead.spawn()||p;
        stopInput();garden.resumeWalk();reset();body.reset();
        resident.position.set(spot.x,ground(spot.x,spot.z),spot.z);
        yaw=Math.atan2(spot.x-home.x,spot.z-home.z);resident.rotation.y=yaw+Math.PI;pitch=.4;followCamera.pause();
        return true;
    };
    function frame(now) {
        // The browser flags loss before it dispatches webglcontextlost.
        if(lost||gl.isContextLost())return;
        // Экран загрузки: видеокарта занята новым местом, кадры игры ждут.
        if(zones.frozen){last=now;requestAnimationFrame(frame);return;}
        perf?.begin(now);
        // Physics caps its integration step. Measure rendering with the real interval.
        const frameTime=last?(now-last)/1000:0;
        zones.update(resident.position,{hold:!!raceTrack?.active||city.busy||cityDev.active||!!homePicker.focus()||!!globalThis.FishingGame?.open_});
        if(cityDev.active&&zones.current!=='city')zones.go('city');
        // За экраном загрузки время героя стоит, мир вокруг достраивается.
        const dt=zones.busy?0:clamp(frameTime,0,.15);last=now;elapsed+=dt;fieldWind.update(elapsed);
        autos.update(dt);
        raceTrack?.update(dt,resident.position);
        raceLife?.update(dt,resident.position);
        garageDoors.update(dt,resident.position,tractor,tractor.driving||autos.active);
        if(typeof AnimLayers!=='undefined')AnimLayers.environment(graphics.mode,resident.position,fieldWind);
        const inFish=!!globalThis.FishingGame?.open_;
        const nextMode=inFish?'fishing':garden.building||freeCam?'build':tractor.driving?'tractor':ride.riding||'walk';
        if(nextMode!==inputMode){
            if(input.active||keys.size||look)stopInput();
            inputMode=nextMode;
        }
        if((input.active||keys.size)&&(inFish||walkPanelOpen()))stopInput();
        if(input.active&&(garden.building||freeCam||city.busy||tractor.driving))input.release();
        syncPanelButton();updateBuildCamera(dt);net.update(dt);family?.update(dt);farm.update(dt,resident.position,tractor.animalHazard);pets?.update(dt,resident.position,clinic.treatment);
        const editing=garden.building||garden.enabled||furniture.active||decor.active||farm.active||cityDev.active;
        const gasKey=keys.has('KeyW')||keys.has('ArrowUp'),brakeKey=keys.has('KeyS')||keys.has('ArrowDown');
        const f=garden.building||city.busy||freeCam||social.open?0:(tractor.driving?0:input.forward)+Number(gasKey)-Number(brakeKey);
        const h=garden.building||city.busy||freeCam||social.open?0:(tractor.driving?0:input.right)+Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
        const touching=sceneTouched();
        const steering=ride.riding&&!editing?ride.view.heading(yaw,h,f):followCamera.heading(yaw);
        let dx=f*Math.sin(steering)-h*Math.cos(steering),dz=f*Math.cos(steering)+h*Math.sin(steering);
        const p=resident.position;
        if(f||h){if(!acts.paused&&!ride.riding&&!tractor.driving&&!ride.boarding.state)acts.clearQueue();clinic.cancel();target=null;berries.cancel();litter.cancel();mushrooms.cancel();if(acts.resting)acts.wake();else acts.cancel();}
        if(city.busy)target=city.goal;
        // Быстрый бег и отдышка (sprint.js). Пока герой переводит дух, направление ждёт, цель не теряется.
        sprint.update(dt,{want:input.sprint||keys.has('ShiftLeft')||keys.has('ShiftRight'),moving:!!(f||h),speed:strideSpeed,energy:globalThis.Mood?.energy,
            able:!editing&&!city.busy&&!acts.resting&&!acts.acting&&!acts.busy&&!ride.riding&&!ride.boarding.state&&!tractor.driving&&!autos.active&&
                !fishing.cast&&!garden.action&&!body.climbing&&!globalThis.IceSkates?.on&&riverLevel-floor(p.x,p.z)<.45});
        sprintRing(sprint,input);
        // За рулём ввод идёт от кнопок машины и клавиатуры. Скрытый джойстик ходьбы не участвует.
        const driving=tractor.driving;
        if(driving||autos.active){target=null;dx=dz=0;motionState.stop();if(ride.riding)ride.dismount();}
        if(ride.braking)target=null;
        if(ride.riding&&editing){target=null;dx=dz=0;motionState.stop();}
        let remaining=null;
        if(acts.resting){dx=dz=0;motionState.stop();route.for=null;}
        else if(target){
            // Идём по нажатию: путь в обход мебели, стен и деревьев (collision.route).
            if(route.for!==target||route.gx!==target.x||route.gz!==target.z){
                route.for=target;route.gx=target.x;route.gz=target.z;route.retried=false;stuck=0;
                route.points=collision.route(p.x,p.z,target.x,target.z);
            }
            const pts=route.points;
            while(pts.length>1&&Math.hypot(pts[0].x-p.x,pts[0].z-p.z)<.15)pts.shift();
            const way=pts[0];
            dx=way.x-p.x;dz=way.z-p.z;const toWay=Math.hypot(dx,dz);
            remaining=toWay;for(let i=1;i<pts.length;i++)remaining+=Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z);
            if(pts.length===1&&toWay<.035){dx=dz=0;target=null;motionState.stop();}
            else if(toWay>1e-6){dx/=toWay;dz/=toWay;}
        }else route.for=null;
        if(sprint.stop){dx=dz=0;remaining=null;}
        else if(sprint.hold<1&&remaining===null){dx*=sprint.hold;dz*=sprint.hold;}
        const manualRide=ride.riding&&remaining===null;
        const movement=motionState.update(dx,dz,remaining,riverLevel-floor(p.x,p.z),dt,manualRide&&!body.falling?
            (x,z)=>floor(p.x+.5*x,p.z+.5*z)-floor(p.x-.5*x,p.z-.5*z):null,sprint.boost);
        const oldX=p.x,oldZ=p.z,speed=movement.speed;
        if(!ride.riding&&!tractor.driving&&(speed>.01||stepStyle.softness)){
            const surface=ground(p.x,p.z);
            sampleWalkingSurface(stepStyle,earth,p,surface,surface>riverLevel?sandMargin(p.x,p.z,surface):1,globalThis.Mood?.energy);
        }else if(!speed)stepStyle.tired=clamp((28-(globalThis.Mood?.energy??100))/22,0,1);
        if(speed>.01&&!body.climbing){
            const step=remaining===null?dt:Math.min(dt,remaining/speed);
            const ux=movement.vx/speed,uz=movement.vz/speed;
            const grade=manualRide?0:(ground(p.x+ux*.6,p.z+uz*.6)-ground(p.x,p.z))/.6;
            const traction=(1-.30*thicket(p.x,p.z))/(1+.70*Math.max(grade,0));
            const feet=!ride.riding&&!tractor.driving&&!body.falling;
            const limit=feet?Math.min(doorContact.limit,body.strideLimit(p.x,p.z,ux,uz)):Infinity;
            // В трясине и мокром песке ноги вязнут (bog.js mireFeet: чем глубже засосало, тем медленнее).
            const resistance=feet?(1-stepStyle.softness*.24-stepStyle.tired*.11)*mud.slow:1;
            const length=dt>0?Math.min(speed*step*clamp(traction,.36,1)*resistance,limit*dt)*body.pace:0;
            const coasting=feet&&remaining===null&&(!f&&!h||sprint.stop);
            const steps=Math.max(1,Math.ceil(length/(coasting?.04:.16)));
            let bumped=null;
            for(let i=0;i<steps;i++){
                const x=p.x,z=p.z;
                p.x=clamp(x+ux*length/steps,-field.limit,field.limit);
                p.z=clamp(z+uz*length/steps,-field.limit,field.limit);
                // Все препятствия сразу: стены, мебель, деревья, ферма, город.
                const next=collision.move(x,z,p.x,p.z);p.x=next.x;p.z=next.z;
                // Джойстик упёр в косяк, а дверь рядом: чуть вбок и в проход.
                if(feet&&remaining===null&&!coasting&&Math.hypot(p.x-x,p.z-z)<length/steps*.3){
                    const aside=collision.slip(x,z,ux,uz,length/steps);if(aside){p.x=aside.x;p.z=aside.z;}
                }
                if(Array.isArray(next.hit))bumped=next.hit;
                // перила моста (у них своя логика в city.js); мост в город стоит и на нашей долине
                if(!city.busy){const rail=city.collide(p.x,p.z,x,z);if(rail){p.x=rail.x;p.z=rail.z;}}
                // лавки и рестораны на участках (land.js)
                {const shop=estate.blockMove(x,z,p.x,p.z);p.x=shop.x;p.z=shop.z;}
                // Край своего двора (zones.js): пешком дальше — через карту. Дело, которое ведёт героя само, проходит.
                if(remaining===null&&!ride.riding){const edge=zones.fence(x,z,p.x,p.z);if(edge){p.x=edge.x;p.z=edge.z;}}
                // На колёсах в глубину не заезжаем: останавливаемся у кромки.
                if(ride.riding&&ride.shore(x,z,p.x,p.z)){p.x=x;p.z=z;motionState.stop();break;}
                // Впереди высокий край (пол дома без ступенек): не «телепорт» наверх, а забраться.
                if(coasting&&!body.canCoast(x,z,p.x,p.z,riverLevel)){
                    p.x=x;p.z=z;motionState.stop();break;
                }
                if(!coasting&&body.reach(x,z,p.x,p.z,p.y)==='climb'){
                    let tx=p.x+ux*.3,tz=p.z+uz*.3;
                    if(!collision.free(tx,tz))tx=p.x,tz=p.z;
                    p.x=x;p.z=z;body.startClimb(p,tx,tz);break;
                }
            }
            const displacement=Math.hypot(p.x-oldX,p.z-oldZ);
            // Discard wheel momentum against a wall, so turning away works immediately.
            if((ride.riding||remaining===null)&&displacement<length*.15){if(ride.riding)ride.bump(speed);motionState.stop();}
            else if((manualRide||globalThis.IceSkates?.on)&&displacement<length*.96)motionState.slide(p.x-oldX,p.z-oldZ);
            stuck=target&&displacement<length*.10?stuck+dt:0;
            // Упёрся: один раз ищем путь заново (вдруг поставили мебель), потом сдаёмся.
            if(stuck>.9&&target&&!route.retried){route.retried=true;route.points=collision.route(p.x,p.z,target.x,target.z);stuck=0;}
            if(stuck>.9){
                const blockedTarget=target;target=null;motionState.stop();stuck=0;
                if(!acts.skipBlocked(blockedTarget))garden.skipBlocked();
            }
            if(bumped&&(treeBump.value.x!==bumped[0]||treeBump.value.y!==bumped[1]||elapsed-treeBump.value.z>1.2))
                treeBump.value.set(bumped[0],bumped[1],elapsed,Math.min(.35,speed*.09));globalThis.walkBlackbox?.event('tree-walk',speed);
            if(displacement>.001){
                const desired=Math.atan2(p.x-oldX,p.z-oldZ)+Math.PI;
                const turn=desired-resident.rotation.y;
                resident.rotation.y+=clamp(Math.atan2(Math.sin(turn),Math.cos(turn)),-dt*9,dt*9);
            }
        }
        perf?.part(0);
        tractor.update(dt,resident,{forward:driving?f:0,right:driving?h:0,brakeOnly:driving&&gasKey&&brakeKey});
        globalThis.carGarage?.farm(tractor,dt);   // цвет и обвес трактора, окно гаража за рулём
        if(tractor.driving||autos.active)farm.debris?.preload();
        const pusher=autos.active?autos.box:tractor.box;   // кто толкает обломки и игрушки: машина или трактор
        farm.debris?.update(dt,pusher);   // обломки забора: физика и толчки трактором
        toys?.update(dt,resident.position,pusher,tractor.driving||autos.active);
        bog?.update(tractor.driving?tractor.box:resident.position,dt,tractor.driving?0:strideSpeed);
        // Следы колёс затягиваются по игровым часам (earth.healRuts): колея — за одни игровые сутки,
        // ямы и кучи от техники — за трое. Раз в 20 с, и сразу после входа (время шло и без игрока).
        rutHeal.clock+=dt;
        if(rutHeal.clock>=20){rutHeal.clock=0;if(earth.healRuts?.(weather?weather.total:NaN)&&++rutHeal.count%3===0)earth.save();}
        armView+=((tractor.rear.active?1:0)-armView)*(-Math.expm1(-dt*6));
        if(tractor.driving){const s=tractor.seat(person.height);p.x=s.x;p.z=s.z;resident.rotation.y=s.yaw+Math.PI*(tractor.machine==='jcb'?1-armView:1);}
        perf?.part(1);
        pitMoving=!!earth.pit&&quarryNear(p.x,p.z)&&!editing&&!ride.riding&&!autos.active&&!acts.acting&&
            !garden.action&&!walkPanelOpen()&&(driving?!tractor.rear.active&&!tractor.haul?.busy&&
                (!!f||!!document.querySelector('#tractor-drive .on:is([data-k=gas],[data-k=reverse])')):!!(f||h));
        city.update(dt,p,resident);
        estate.update(dt,p,camera);propertyMenu.update(dt);
        oddJobs.update(p,!!guided||wayGuide.active);
        lockers.update(p,dt,tractor.driving||ride.riding||!!city.room||garden.building);
        goalTrail?.setIndoors?.(!!city.room||!!city.homes?.active);
        if(wayGuide.active){
            wayGuide.update(p);
            // Камера один раз повернётся вдоль дороги: стрелки должны быть впереди.
            if(wayTurn){wayTurn=false;const line=wayGuide.line(p);if(line)aimAt=WayGuide.ahead(p,line.slice(1),9);}
        }else if(guided)updateGuide(p);
        else if(!oddJobs.active&&goalTrail){
            // Прячем стрелки только один раз, когда стройка перестала вести. Раньше их прятали и показывали
            // заново каждый кадр, и путь к заданию искался тоже каждый кадр (до 6 мс на планшете).
            if(globalThis.CityBuild?.lead(goalTrail,p))buildLed=true;
            else{if(buildLed){buildLed=false;goalTrail.hide();}questTrail(p);}
        }
        careers.update(dt);
        gate.update(p,tractor.driving,dt);
        quarryRooms.update(p,weather);
        noteOutdoors(p);
        // Первый кадр: житель из старого сохранения стоит внутри многоэтажки — к подъезду.
        if(!oldSaveChecked&&!city?.homes?.active){oldSaveChecked=true;const q=propertyMenu.outside?.(p);if(q){reset();resident.position.set(q.x,ground(q.x,q.z),q.z);wilderness.update(q.x,q.z);}}
        services.update(dt);clinic.update(dt,p);police.update(dt,p);appliances.update(dt,p);
        perf?.part(2);
        const measured=dt?Math.hypot(p.x-oldX,p.z-oldZ)/dt:0;
        strideSpeed+=(measured-strideSpeed)*(-Math.expm1(-dt*12));
        const pace=strideSpeed;
        const mode=tractor.driving?(tractor.rear.active?'arm':tractor.machine):'';
        if(mode!==cameraMode){cameraMode=mode;driveCamHold=0;}
        if(centerDrive.hidden!==(driveCamHold<=0))centerDrive.hidden=driveCamHold<=0;
        if(tractor.driving){
            if(!touching&&Math.abs(tractor.speed)>.05)driveCamHold=Math.max(0,driveCamHold-dt);
            if(!touching&&driveCamHold<=0){
                const turn=tractor.seat().yaw-(tractor.rear.active?.54:0)-yaw;
                yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*(-Math.expm1(-dt*2.2));
            }
            followCamera.pause();
        }else if(roomTurn(dt,touching))followCamera.pause();
        else if(ride.riding&&!editing){
            followCamera.pause();
            yaw=ride.view.update(yaw,h,f,resident.rotation.y+Math.PI,strideSpeed,dt,touching,cameraPrefs.follow);
        }
        else{
            yaw=followCamera.update(yaw,p.x-oldX,p.z-oldZ,dt,touching);
            yaw=globalThis.CityBuild?.turn(yaw,p,dt,touching)??yaw;   // показать, что выросло на стройке
        }
        if(!driving&&!ride.riding&&dt>0)stepSoil(p.x,p.z,(p.x-oldX)/dt,(p.z-oldZ)/dt,dt);
        const floorY=floor(p.x,p.z),depthHere=riverLevel-floorY;
        const swimming=clamp((depthHere-.68)/.57,0,1);
        if(jumpWanted>0){
            jumpWanted-=dt;
            const busy=swimming>0||depthHere>.45||tractor.driving||ride.riding||ride.boarding.state||autos.active||
                acts.acting||acts.resting||acts.busy||garden.action||fishing.cast||editing||social.open||city.busy||
                litter.picking||berries.picking||mushrooms.picking;
            if(busy||body.jump(p,person.height<1.4?2.8:3.1))jumpWanted=0;
        }
        if(swimming>0){
            const stroke=clamp((pace-.05)/.9,0,1);
            const equilibrium=waves.height(p.x,p.z,elapsed)-(restLine+(swimLine-restLine)*stroke);
            const height=Math.max(floorY,equilibrium);
            // Exact critically damped spring remains stable on slow mobile frames.
            const offset=p.y-height,impulse=buoySpeed+7*offset,decay=Math.exp(-7*dt);
            p.y=Math.max(floorY,height+(offset+impulse*dt)*decay);
            buoySpeed=(buoySpeed-7*impulse*dt)*decay;
            p.z=clamp(p.z+swimming*.09*dt,-field.limit,field.limit);
        }else if(!tractor.driving&&!acts.resting){
            // Трясина: ноги уходят в грязь (bog.js mireFeet). Физика жителя считает от поверхности,
            // поэтому глубину возвращаем перед шагом и снова опускаем после.
            p.y+=mud.sink;
            const st=body.update(p,dt,pace);buoySpeed=0;
            if(!frozen&&typeof mireFeet==='function'&&!st.falling&&!st.climbing&&!ride.riding){
                mud.slow=mireFeet(mud,p.x,p.z,ground(p.x,p.z),dt,pace>.05,st.jumping);
                p.y-=mud.sink;
            }else{mud.sink=0;mud.slow=1;}
        }
        if(swimming>0||acts.acting||tractor.driving){body.reset();mud.sink=0;mud.slow=1;}
        garden.update(dt,currentLevel);fishing.update(now/1000);acts.update(dt);if(!frozen)flowers.update();orchard.update(dt);gardenCare?.update(dt,resident.position,garden.building||!!garden.wallMode);
        const cast=fishing.cast;
        const landing=cast&&cast.landing;
        const haul=landing?clamp((now/1000-landing.start)/1.2,0,1):0;
        const work=garden.action,dig=work?.kind==='dig',phase=work?work.time/work.duration:0;
        const handsBusy=!!work||!!cast||ride.riding||tractor.driving||acts.acting||body.falling||body.climbing;
        if(!frozen)berries.update(resident.position,dt,handsBusy);
        litter.update(resident.position,dt,handsBusy);
        if(!frozen)mushrooms.update(resident.position,dt,handsBusy);
        const equip=cast?clamp((now/1000-cast.time)/1.2,0,1):1;
        const stance=work?THREE.MathUtils.smoothstep(phase,0,.19)*(1-THREE.MathUtils.smoothstep(phase,.83,1)):0;
        resident.rotation.x=work?work.pitch*stance:0;
        resident.rotation.z=work?work.roll*stance:0;
        let onFoot=false,skating=false;
        const pushing=!!ride.riding&&!ride.braking&&!body.falling&&
            (manualRide?movement.driving:!!target)&&measured>.015;
        person.life?.ride?.(ride.riding,resident.rotation.y,pace,pushing,ride.braking);
        const resting=fatigue.update(dt,globalThis.Mood?.energy,
            !handsBusy&&!acts.busy&&!swimming&&sprint.bend<.02&&!f&&!h&&!target&&!editing&&!social.open&&!ride.boarding.state&&
            measured<.05&&!litter.picking&&!berries.picking&&!mushrooms.picking);
        if(work){
            work.entryYaw??=resident.rotation.y;
            const turn=work.yaw-work.entryYaw;
            resident.rotation.y=work.entryYaw+Math.atan2(Math.sin(turn),Math.cos(turn))*THREE.MathUtils.smoothstep(phase,0,.19);
            resident.position.y=work.floor;person.play(work.kind==='pickup'?'harvest':work.kind,24,dt,gardenWorkPhase(work,phase));
            if(work.kind==='chop')poseWoodAxe(person,axe,work.time);
            else{
                fitGardenContacts(person,work,phase,ground);
                if(work.kind==='harvest')poseHarvestGrip(person,work,phase);
            }
        }
        else if(tractor.driving)tractor.poseDriver(person,dt,armView);
        else if(autos.active&&autos.poseDriver(person,dt)){}
        else if(acts.pose(dt)){}
        else if(litter.picking)poseFieldPickup(person,litter.picking,dt,ground);
        else if(mushrooms.picking)poseFieldPickup(person,mushrooms.picking,dt,ground);
        else if(berries.picking)poseFieldPickup(person,berries.picking,dt,ground);
        else if(landing)person.play('reel',24,dt,undefined,true);
        else if(cast&&equip<1)person.play('equip',24,dt,equip,true);
        else if(cast)person.play('fish',24,dt,undefined,true);
        else if(ride.riding&&swimming<.4&&!body.climbing)person.play(ride.pose(),24,dt,undefined,true);
        else if(swimming>.4)person.play(pace>.18?'swim':'tread',pace>.18?24*(.72+.2*pace):24,dt);
        else if(body.climbing)poseLedgeStep(person,dt,body.climbPhase);
        else if(globalThis.IceSkates?.on){skating=true;globalThis.IceSkates.pose(person,dt,measured,body.falling);}
        else if(!resting){
            onFoot=true;
            const transfer=ride.boarding.state;
            stepStyle.supportSide=transfer?.leaving?transfer.side:0;
            gait.update(dt,measured,stepStyle);
            if(!body.falling)winded.update(dt,sprint.bend,sprint.heave);
        }
        if(!onFoot)gait.reset();
        wetSteps(p,onFoot&&!editing&&!body.falling&&!ride.riding&&!autos.active&&!driving);
        acts.carryPose();
        skirt?.update(dt);
        syncJumpButton(dt,!swimming&&!tractor.driving&&!ride.riding&&!autos.active&&!editing&&!acts.acting&&!fishing.cast);
        ride.update(dt,{
            pace,support:body.support,falling:body.falling,pedaling:pushing,
            busy:swimming>.3?'Пришлось слезть: впереди вода.':!!(work||cast||acts.acting||body.climbing||litter.picking||berries.picking||mushrooms.picking)
        });
        if(person.life){
            if((lookTimer-=dt)<=0){lookTimer=.3;findLook(p);}
            // Переводим взгляд за движением собеседника каждый кадр.
            // Проверка дальности и препятствий остаётся редкой.
            const partner=social.talking||lookResident;
            if(partner)SocialTalk.eyePoint(partner,lookPoint);
            person.life.lookAt((partner||lookFound)&&!work&&!cast&&!acts.acting&&!resting?lookPoint:null);
            if(work&&Number.isFinite(work.x)&&Number.isFinite(work.z)){
                person.life.focus?.(workPoint.set(work.x,ground(work.x,work.z),work.z));
            }
            // Настроение в осанке (если есть модуль характера): усталый сутулится, радостный бодрее.
            const M=globalThis.Mood;
            if(M&&Number.isFinite(M.energy))person.life.mood=M.energy<15?-1:M.joy>75?.6:M.joy<25?-.6:0;
        }
        const fishView=landing&&fishViews[landing.species];
        prize.visible=!!landing&&!fishView;hookFish.visible=!!fishView;
        axe.visible=work?.kind==='chop';
        chips(work,axe,dt);
        spade.visible=!!dig;
        if(dig){
            if(phase<.20||phase>=.92)restTool(spade,resident,phase<.20?poses.digPickup:poses.digDrop);
            poseGardenSpade(person,spade,phase);
        }

        if(landscapeRevision!==earth.landRevision){light.syncLandscape(earth.landscape);landscapeRevision=earth.landRevision;}
        cottage.update(p.x,p.z);updateBank(p.x,p.z);paint.update();updateShore();
        soilVisual.update(garden,spade,joints);updateTimber(work,dt);logs.update();
        light.syncShrubs(templates.get('wild_bush'));
        if(dig)soilStroke.set(work.x,work.z,digSoilStage(work),spadeSoilAngle(work));
        else soilStroke.z=-2;
        plants.update(p.x,p.z,elapsed,work);plants.carry(work,joints.seedr);updateClumps(p.x,p.z);
        rod.visible=!!cast;thread.visible=float.visible=!!cast && equip>=1;
        if(cast){
            resident.rotation.y=Math.atan2(cast.x-p.x,cast.z-p.z)+Math.PI;
            if(equip<.30)restTool(rod,resident,poses.equipPickup);
            else poseFishingRod(person,rod,equip);
            hand.copy(rod.position);along.copy(up).applyQuaternion(rod.quaternion);
            tip.copy(hand).addScaledVector(along,1.72);
            const arrival=Math.min(1,Math.max(0,performance.now()/1000-cast.time-1.2)/.38);
            if(lastCast!==cast){floatSpeed=0;float.position.copy(tip);waves.disturb(cast.x,cast.z,elapsed,.13);}
            if(arrival<1){
                float.position.copy(tip).lerp(waterHit.set(cast.x,riverLevel,cast.z),arrival);
                float.position.y+=Math.sin(arrival*Math.PI)*.65;
            }else{
                if(fishing.biting&&!lastBite)waves.disturb(cast.x,cast.z,elapsed,.16);
                const surface=waves.height(cast.x,cast.z,elapsed)+(fishing.biting?-.047+.037*Math.sin(elapsed*13):0);
                const offset=float.position.y-surface,impulse=floatSpeed+10*offset,decay=Math.exp(-10*dt);
                float.position.set(cast.x,surface+(offset+impulse*dt)*decay,cast.z);
                floatSpeed=(floatSpeed-10*impulse*dt)*decay;
            }
            if(landing){
                const t=haul*haul*(3-2*haul);
                const end=waterHit.copy(hand).addScaledVector(along,.48);
                float.position.set(cast.x+(end.x-cast.x)*t,
                    riverLevel+.10+(end.y-riverLevel-.10)*t+.52*Math.sin(Math.PI*t),
                    cast.z+(end.z-cast.z)*t);
                prize.position.copy(float.position);prize.position.y-=.19;
                prize.rotation.set(Math.sin(haul*29)*.28,resident.rotation.y+.65,1.17+.22*Math.sin(haul*35));
                prize.userData.coat.color.set(0xc4a4a2);
                if(fishView){
                    hookFish.position.copy(prize.position);
                    const dx=camera.position.x-prize.position.x,dz=camera.position.z-prize.position.z;
                    const heading=Math.atan2(dx,dz)-resident.rotation.y-.7*Math.sin(haul*13);
                    const elevation=(camera.position.y-prize.position.y)/Math.max(.01,Math.hypot(dx,dz));
                    const side=Math.abs(Math.sin(heading));
                    const view=elevation>1.55?3:side>.83?1:side>.28?2:0;
                    fishView.offset.x=view*.25;hookFish.material.map=fishView;
                    hookFish.material.rotation=(view===3?0:-1.12)+.22*Math.sin(haul*30);
                    hookFish.scale.setScalar(landing.species==='catfish'?.74:.60);
                }
            }
            aimWorkHead(person,float.position,THREE.MathUtils.smoothstep(equip,.65,1));
            if(float.visible)person.life?.focus?.(float.position);
            const points=thread.geometry.attributes.position;
            for(let i=0;i<points.count;i++){
                const t=i/(points.count-1);
                points.setXYZ(i,tip.x+(float.position.x-tip.x)*t,tip.y+(float.position.y-tip.y)*t-.58*t*(1-t),tip.z+(float.position.z-tip.z)*t);
            }
            points.needsUpdate=true;thread.frustumCulled=false;
        }
        lastCast=cast;lastBite=fishing.biting;
        if(!frozen){
            if(aboveSurface&&(onFoot||swimming>0)&&depthHere>.18&&p.y<=riverLevel+.02){
                waves.disturb(p.x,p.z,elapsed,.24);
                lastStroke=elapsed;
            }
            aboveSurface=(onFoot||swimming>0)&&body.falling&&p.y>riverLevel+.02;
            if(water.material.defines.RIVER_TIER>0&&elapsed-lastWake>.58){
                lastWake=elapsed;
                if(crocodile?.visible)waves.disturb(crocodile.state.x,crocodile.state.z,elapsed,.055);
                const flock=birds.birds;
                for(let i=0;i<flock.length;i++){
                    duckIndex=(duckIndex+1)%flock.length;
                    const b=flock[duckIndex];
                    if(b.state!=='swim'||b.dab>0||Math.abs(b.x-p.x)+Math.abs(b.z-p.z)>27)continue;
                    waves.disturb(b.x-.25*Math.sin(b.yaw),b.z-.25*Math.cos(b.yaw),elapsed,.032);
                    break;
                }
            }
        }
        if(depthHere>.12 && pace>.16 && elapsed-lastStroke>.46){
            waves.disturb(p.x,p.z,elapsed,.11);lastStroke=elapsed;
        }
        ripple.visible=!!cast||(depthHere>.05 && pace>.08);
        if(ripple.visible){
            const wave=(elapsed*(fishing.biting?1.8:.85))%1;
            const rx=cast?cast.x:p.x,rz=cast?cast.z:p.z;
            ripple.position.set(rx,waves.height(rx,rz,elapsed)+.025,rz);
            ripple.scale.setScalar(.14+wave*(cast?.56:1.0));ripple.material.opacity=(1-wave)*.50;
        }
        wildlife.update(dt,p);care.update(dt,p);wildFeeder?.update(dt);
        const freeHands=!garden.building&&!garden.enabled&&!tractor.driving&&!autos.active&&!ride.riding&&!acts.acting;
        winterFest?.update(dt,freeHands);woodShop?.update(dt,freeHands&&!garden.action&&!furniture.active);if(zones.current==='city')cityTree?.update(dt,freeHands);
        animalView.setFromProjectionMatrix(animalViewMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        animalFrame++;
        // На технике и над водой герой недоступен, даже если дно под ним глубокое.
        crocodile?.update(dt,p,tractor.driving||autos.active||ride.riding||p.y>riverLevel?0:depthHere);
        if(crocKnock.t>0){
            const k=Math.min(dt,crocKnock.t);crocKnock.t-=k;
            const nx=p.x+crocKnock.x*k,nz=p.z+crocKnock.z*k;
            if(floor(nx,nz)<p.y+.4){p.x=nx;p.z=nz;}
        }
        for(const a of animals){
            if(!a.actor)continue;
            // Зверь дальше тумана всё равно не виден: не рисуем и не двигаем ему лапы (экономит силы телефона).
            const camSq=(a.x-camera.position.x)**2+(a.z-camera.position.z)**2;
            const far=camSq>((scene.fog?.far??170)+6)**2;
            // Зверь за краем экрана (с запасом 2 м): тоже не рисуем и не считаем ему движения.
            animalSphere.center.set(a.x,a.y,a.z);animalSphere.radius=(heights[a.type]||1.5)*1.3+2;
            const hidden=!animalView.intersectsSphere(animalSphere);
            a.actor.body.visible=!a.sleeping&&!far&&!hidden;
            if(a.sleeping||far||hidden){a.skipDt=(a.skipDt||0)+dt;continue;}
            a.actor.body.position.set(a.x,a.y,a.z);
            a.actor.body.rotation.set(a.pitch,a.yaw+Math.PI,a.roll+(a.bank||0),'YXZ');
            // Дальние звери (дальше 40 м) меняют позу через кадр, дальше 80 м — раз в 3 кадра:
            // издалека разницы не видно, а телефону легче. Время копится, движение не замедляется.
            a.skipDt=(a.skipDt||0)+dt;
            // Пряди шерсти волка и хаски (отдельный кусочек) дальше 30 м не различить: рисуем одно тело.
            if(a.actor.fur===undefined){a.actor.fur=null;a.actor.body.traverse(n=>{if(n.isMesh&&/^(Wolf|Husky)Fur$/.test(n.material.name))a.actor.fur=n;});}
            if(a.actor.fur)a.actor.fur.visible=camSq<30**2;
            const every=camSq>80**2?3:camSq>40**2?2:1;
            if(every>1&&(animalFrame+a.index)%every)continue;
            a.actor.play(a.anim||a.mood,a.rate,Math.min(a.skipDt,.25));a.skipDt=0;
            const rangeSq=(p.x-a.x)**2+(p.z-a.z)**2;
            if(rangeSq<36**2)a.actor.plantFeet(floor,a,rangeSq<16**2);
            // седло и уздечка видны только у ручной лошади
            if(a.actor.tack===undefined){a.actor.tack=[];a.actor.body.traverse(n=>{if(n.name.startsWith('tack_'))a.actor.tack.push(n);});}
            for(const t of a.actor.tack)t.visible=a.tamed;
        }
        for(const {body,shadow} of actorShadows){
            if(!body.visible){shadow.visible=false;continue;}
            const {x,y,z}=body.position;
            const normal=earth.foundationAt(x,z)?shadow.up.set(0,1,0):shadow.up.set(ground(x-.3,z)-ground(x+.3,z),.6,ground(x,z-.3)-ground(x,z+.3)).normalize();
            shadow.visible=ground(x,z)>=riverLevel&&!(body===resident&&tractor.driving);
            if(body===resident){
                shadow.material=shadeMaterial;
                shadow.scale.y=ride.riding?1.65:1.2;
                shadow.scale.x=ride.riding?.82:1;
            }
            const lift=body===resident?Math.max(.075,ground(x,z)+cityPlan.lift(x,z)-y+.035):.045;
            shadow.position.set(x,(body===resident?y:floor(x,z))+lift,z);
            shadow.quaternion.setFromUnitVectors(shadeAxis,normal);
            if(body===resident&&ride.riding)shadow.rotateZ(resident.rotation.y);
            else if(body===resident&&shadow.visible&&poseShade&&!acts.acting&&!editing)poseShade(shadow,now);
        }
        waves.ripples.forEach((r,i)=>disturbances[i].set(r.x,r.z,r.time,r.force));
        const tier=riverQuality(graphics,mobile);
        if(!frozen&&water.material.defines.RIVER_TIER!==tier){
            water.material.defines.RIVER_TIER=tier;
            water.material.needsUpdate=true;
        }
        riverRain.value=weather?.state.w.rain||0;
        breeze.value=elapsed;
        if(editing!==freeCam){
            freeCam=editing;
            if(freeCam){
                // Entering construction: fly to the building site and look down on it.
                walkPitch=pitch;const site=cityDev.active?{center:new THREE.Vector3(cityDev.focus().x,floor(cityDev.focus().x,cityDev.focus().z),cityDev.focus().z),zoom:4.2}:farm.active?{center:new THREE.Vector3(farm.focus(p).x,floor(farm.focus(p).x,farm.focus(p).z),farm.focus(p).z),zoom:1.5}:gardenSite(p)||buildSite(p);camFocus.copy(site.center);buildZoom=site.zoom;frameHouse(site);pitch=cityDev.active?1.12:.95;camAngle=1;pitchGoal=null;focusGoal=null;paintCamPanel();
                // T3 №17: стройку смотрим вдоль сторон участка, а не наискосок — тогда «квадрат» пальцем по экрану
                // и на земле выходит почти квадратом (под 45° он превращался в узкую полосу 2×5 м).
                yawGoal=squareYaw(yaw);
            }else pitch=walkPitch;
        }
        if(freeCam&&(f||h)){
            camFocus.x=clamp(camFocus.x+p.x-oldX,-field.limit,field.limit);
            camFocus.z=clamp(camFocus.z+p.z-oldZ,-field.limit,field.limit);
            camFocus.y=buildFocusHeight();
        }
        // Пока выбираем участок в районе, лес и земля подгружаются вокруг того места.
        const fc=freeCam?camFocus:p,pf=homePicker.focus()||fc;
        perf?.part(3);
        wilderness.update(pf.x,pf.z);
        perf?.part(4);
        light.focus(pf.x,pf.z,wilderness.chunks);
        if(grassLand===earth.landRevision)grassRevision=earth.revision;   // только монеты или еда
        if(grassRevision!==earth.revision||grassTerrain!==earth.terrainRevision||grassWild!==earth.wildRevision){
            const local=grassWild===earth.wildRevision?earth.machineBoundsSince(grassTerrain,grassRevision):null;
            const justWild=grassRevision===earth.revision&&grassTerrain===earth.terrainRevision&&grassWild+1===earth.wildRevision;
            grassBlades.forget(justWild?earth.wildBounds:local);
            grassLand=earth.landRevision;grassRevision=earth.revision;grassTerrain=earth.terrainRevision;grassWild=earth.wildRevision;
        }
        const yardEdit=furniture.takeYardChange();
        if(yardEdit){grassBlades.forget(yardEdit);plants.refresh();}
        grassBlades.update(fc.x,fc.z);
        trailBits(fc.x,fc.z);
        natureProps?.update(fc.x,fc.z);
        perf?.part(5);
        if(cast){
            fishHeading=Math.atan2(cast.x-p.x,cast.z-p.z);
            fishReach=Math.min(3.6,Math.hypot(cast.x-p.x,cast.z-p.z)*.44);
        }
        const ease=-Math.expm1(-dt*5.5);
        viewBlend+=((cast&&!freeCam?1:0)-viewBlend)*ease;
        const aim=fishHeading-yaw;
        const cafe=!freeCam&&!cast&&!tractor.driving&&!ride.riding&&city.venue?.s==='cafe';
        const visitView=!freeCam&&!cast&&!ride.riding&&!tractor.driving&&clinic.view(yaw,pitch);
        const closeView=cafe?acts.diningView(yaw,pitch):visitView||(!freeCam&&!cast&&!ride.riding&&!tractor.driving?acts.cookView(yaw,pitch):null);
        const heading=yaw+viewBlend*Math.atan2(Math.sin(aim),Math.cos(aim))+(closeView?closeView.yaw*closeView.k:0);
        // С места оператора кадрируем стрелу и точку реза. В широком
        // окне приближаем камеру. Свайп, наклон и масштаб остаются доступны.
        const rearView=tractor.driving&&tractor.machine==='jcb'&&!cast&&!freeCam?armView:0;
        const tilt=pitch+viewBlend*(.30-pitch)+rearView*.12-ride.view.lower(pitch)+(closeView?closeView.pitch*closeView.k:0);
        // At the threshold leave room for both tables on a portrait screen.
        let walkDistance=freeCam?9*buildZoom:11.5*zoomScale*(tractor.driving?1.2+.2*Math.min(1,Math.abs(tractor.speed)/6):1+.16*ride.view.fast);
        // Большой карьерный самосвал закрывал собой дорогу: за ним камера отходит дальше.
        if(tractor.driving&&!freeCam)walkDistance*=1+clamp((tractor.box.len-5.6)*.22,0,.36);
        if(city.homes.active&&!freeCam)walkDistance=clamp(5.5/camera.aspect,5.9,8.8)*zoomScale;
        if(cafe)walkDistance*=clamp(.59/camera.aspect,1,1.35);
        if(closeView){
            const close=visitView?clamp(1.68/camera.aspect,2.85,4.4):3.6;
            walkDistance+=(close*clamp(zoomScale,visitView?.84:.68,1.65)-walkDistance)*closeView.k;
        }
        const armDistance=clamp(7.5/camera.aspect,8.6,17)*zoomScale;
        const desiredDistance=walkDistance+(4.6*fishZoom-walkDistance)*viewBlend+(armDistance-walkDistance)*rearView;
        followDistance+=(desiredDistance-followDistance)*(-Math.expm1(-dt*10));
        const distance=followDistance*Math.cos(tilt),side=.54*viewBlend;
        armFocus.copy(fc);
        if(closeView){
            armFocus.x+=closeView.x*closeView.k;
            armFocus.z+=closeView.z*closeView.k;
            armFocus.y-=(.43+(1.76-person.height)*.28)*closeView.k;
        }
        // Держим сцепку выше педалей, сохраняя выбранный игроком угол обзора.
        const trailerTarget=!cast&&!freeCam?tractor.trailerView:0;
        trailerView+=(trailerTarget-trailerView)*ease;
        if(trailerView>.001){
            const heading=tractor.state.tractor.yaw;
            armFocus.x-=Math.sin(heading)*2.2*trailerView;
            armFocus.z-=Math.cos(heading)*2.2*trailerView;
        }
        if(rearView>.001){
            const cab=tractor.box,lip=tractor.rear.tip;
            armFocus.x+=rearView*(cab.x-Math.sin(cab.yaw)*1.65+.27*(lip.x-cab.x)-fc.x);
            armFocus.z+=rearView*(cab.z-Math.cos(cab.yaw)*1.65+.27*(lip.z-cab.z)-fc.z);
            armFocus.y+=rearView*(cab.y-.42+clamp(lip.y-cab.y,-2,2)*.22-fc.y);
            // На узком экране плавно оставляем место под кузов рядом с JCB.
            const truck=tractor.state.tipper,cs=Math.cos(heading),sn=Math.sin(heading);
            let shift=0;
            if(camera.aspect<.9&&truck.owned&&Math.hypot(truck.x-cab.x,truck.z-cab.z)<5.4){
                const offset=(truck.x-armFocus.x)*cs-(truck.z-armFocus.z)*sn;
                shift=clamp(offset*.24,-.58,.58)*clamp((.9-camera.aspect)*3,0,1);
            }
            armSide+=(shift-armSide)*ease;
            armFocus.x+=rearView*armSide*cs;armFocus.z-=rearView*armSide*sn;
        }else armSide=0;
        const cx=armFocus.x-Math.sin(heading)*distance+Math.cos(heading)*side;
        const cz=armFocus.z-Math.cos(heading)*distance-Math.sin(heading)*side;
        if(focusHeight===null||Math.abs(armFocus.y-focusHeight)>2)focusHeight=armFocus.y;
        else focusHeight+=(armFocus.y-focusHeight)*(-Math.expm1(-dt*10));
        camera.position.set(cx,Math.max(focusHeight+1.35+followDistance*Math.sin(tilt),floor(cx,cz)+.65),cz);
        // Удар трактора о препятствие: камера коротко вздрагивает.
        if(tractor.driving&&tractor.shake>.05){const k=tractor.shake*.12;camera.position.x+=Math.sin(elapsed*53)*k;camera.position.y+=Math.sin(elapsed*61)*k;}
        if(ride.shake>.02){const k=ride.shake*.09;camera.position.x+=Math.sin(elapsed*53)*k;camera.position.y+=Math.sin(elapsed*61)*k;}
        const ahead=fishReach*viewBlend;
        // Гора или карьер между камерой и жителем: камера поднимается по дуге так,
        // чтобы был виден весь житель (до пояса и ниже), а не только макушка.
        clearBank(camera.position,armFocus,focusHeight+.6,dt,!freeCam&&!cast&&viewBlend<.001&&!closeView);
        camera.lookAt(armFocus.x+Math.sin(fishHeading)*ahead,focusHeight+(freeCam?.6:1.4)-viewBlend*.48,armFocus.z+Math.cos(fishHeading)*ahead);
        autos.view();
        globalThis.carGarage?.farmView(camera);
        camp?.cameraView(camera,dt);
        globalThis.townLook?.(camera);   // бинокль на горе (town-rope.js)
        camera.updateMatrixWorld();
        // Resolve visibility once, using this frame's resident and camera.
        updateWallView(dt);
        doorContact.begin(onFoot&&!editing&&!body.falling&&!ride.riding,dt);
        furniture.update(dt,resident.position,currentLevel,levels.transition,doorContact,pets?.pets);
        homeWindows?.update(dt);
        doorContact.finish();
        roofs.update(currentLevel?.home);
        // Lambert's vViewPosition points back towards the eye.
        sightRoom.value=city.homes.active?1:0;   // в комнате дерево перед камерой не видно совсем
        sightTarget.value.set(fc.x,fc.y+1.02,fc.z).applyMatrix4(camera.matrixWorldInverse).negate();
        if(!homePicker.focus()){
            // When zoomed out in the city editor, keep the focus point clear.
            const lift=cityDev.active?Math.max(0,followDistance+4-fogNear):0;
            // «Режим гонки» на телефоне/планшете: пока идёт заезд, дымка чуть ближе,
            // а всё, что за ней, не рисуется вовсе (камера видит до края дымки).
            raceFog+=((mobile&&globalThis.RaceTrack?.active?1:0)-raceFog)*Math.min(1,dt*1.5);
            // haze: утренняя дымка, дождь и снегопад; fog: туманное утро, видно ещё ближе (weather.js).
            const haze=weather?.state.haze||0,thick=weather?.state.fog||0;
            scene.fog.near=Math.max(1,fogNear*(1-.68*haze-.16*thick)+lift-12*raceFog);
            scene.fog.far=fogFar*(1-.24*haze-.16*thick)+lift-8*raceFog;
            if(raceFog>.01||raceFar){
                raceFar=raceFog>.01;
                const viewFar=raceFar?175+(scene.fog.far+6-175)*raceFog:175;
                if(Math.abs(camera.far-viewFar)>.5){camera.far=viewFar;camera.updateProjectionMatrix();}
            }
        }
        homePicker.view(camera,dt,host);
        farHills.update(p.x,p.z,{near:scene.fog.near,far:scene.fog.far,plan:typeof cityPlan==='undefined'?0:cityPlan.revision,
            hidden:!!homePicker.focus()||!!city.venue||city.homes.active});
        followSun(freeCam?camFocus:p);
        city.updateView(p,sun);
        crystal.position.set(p.x,p.y+person.height+.37+Math.sin(elapsed*2.2)*.045,p.z);
        const markerScale=residentMarkerScale(crystal.position,camera,person.height);
        crystal.visible=!autos.active&&markerScale>.01;
        crystal.scale.setScalar(markerScale);
        crystal.rotation.y=elapsed*1.4;
        focusRing.visible=false;
        if(false&&(focusRing.position.x!==p.x||focusRing.position.z!==p.z||earth.hole||
            ringRevision!==earth.revision||ringImprint!==earth.imprintRevision)){
            ringRevision=earth.revision;ringImprint=earth.imprintRevision;
            focusRing.position.set(p.x,floor(p.x,p.z),p.z);
            for(let i=0;i<ringVertices.count;i++){
                const height=floor(p.x+ringVertices.getX(i),p.z+ringVertices.getZ(i));
                ringVertices.setY(i,height-focusRing.position.y+.026);
            }
            ringVertices.needsUpdate=true;
        }
        life.update(now,p,(b,height)=>{
            pinPoint.set(b.x,ground(b.x,b.z)+(height??((gardenCrops[b.crop]?.size??(b.crop==='wheat'?.86:.32))+.16)),b.z).project(camera);
            if(pinPoint.z < -1||pinPoint.z>1||Math.abs(pinPoint.x)>1||Math.abs(pinPoint.y)>1)return null;
            return {x:(1+pinPoint.x)*hostSize.w/2,y:(1-pinPoint.y)*hostSize.h/2};
        },fishing);
        updateMapPin(p);globalThis.WorldPins?.update(camera,p,hostSize);
        rewardPoint.copy(p);rewardPoint.y+=2.05;rewardPoint.project(camera);
        fishing.positionReward((1+rewardPoint.x)*hostSize.w/2,(1-rewardPoint.y)*hostSize.h/2,now/1000);
        if(rewardPoint.z<1)globalThis.Mood?.place((1+rewardPoint.x)*hostSize.w/2,(1-rewardPoint.y)*hostSize.h/2);else globalThis.Mood?.place(NaN,NaN);
        globalThis.Hygiene?.update(dt,elapsed,p);
        updateBuiltGrid();
        walker.value.copy(p);ambience.update(dt,elapsed,p,driving||autos.active||inFish||skating?0:Math.min(9,measured),
            !frozen&&depthHere>.05,work,onFoot&&body.falling,ride.riding);
        birds.update(dt,elapsed,p,strideSpeed);butterflies.update(dt,elapsed,p);skyLight.update(dt,freeCam?camFocus:p,weather?.night?city.homes.light||city.venueLight:city.homes.active?null:city.venueDaylight);weather?.update(dt,{indoors:!!(city.venue||city.homes.active||currentLevel?.home?.size),time:elapsed,player:resident,onFoot:!driving&&!autos.active&&!ride.riding&&!body.falling});contactShade.update(dt);sunView.value.copy(sun.position).sub(sun.target.position).transformDirection(camera.matrixWorldInverse);
        camp?.update(dt,elapsed);
        // Пока рыбалка загружается, мир остаётся в кадре с прежней чёткостью.
        const coverState=worldOverlay();
        const worldPaused=coverState==='covered';
        graphics.pace(frameTime,!!coverState);
        perf?.part(6);
        town.update(dt,social.talking);
        crowd?.update(dt,social.talking);
        traffic?.update(dt);
        country?.update(dt,social.talking);
        social.update(dt);
        const freeArms=onFoot&&!handsBusy&&!editing&&!autos.active&&!litter.picking&&!berries.picking&&!mushrooms.picking;
        const calling=freeArms&&salePhone?.open;
        updateActionPhone(person,calling,dt,!freeArms);
        if(embracing&&(embracing.left-=dt)<=0)embracing=null;
        const familyPair=embracing?{actor:net.companionActor?.(embracing.uid),kind:embracing.kind}:family?.companion?.();
        const companion=familyPair?.actor;
        if(freeArms&&!calling&&companion){
            const other=companion.body.getWorldPosition(workPoint);
            if(collision.clearInteraction(p.x,p.z,other.x,other.z)){
                pairPose(person,companion,familyPair.kind,dt);
                previousPartner=companion;
            }else previousPartner=null;
        }else if(previousPartner){
            if(!freeArms||calling||!previousPartner.body.visible||!pairPose(person,previousPartner,null,dt)){
                pairPose(null,null,null,0);previousPartner=null;
            }
        }
        perf?.part(7);
        if(rehearsal||zones.covered){
            // Под экраном загрузки кадр не рисуем: его никто не увидит, а место строится в разы быстрее.
            // Положения вещей считает обычно само рисование, поэтому здесь — отдельно.
            // Отбор деревьев (landscape.begin) здесь не звать: он готовит список к рисованию в этом же кадре,
            // а прогрев отправил бы видеокарте прежний порядок, и близкие деревья пропали бы.
            hd.set(graphics.mode);
            scene.updateMatrixWorld();camera.updateMatrixWorld();
        }else if(!worldPaused){
            try{
                // Земля под снегом поднята в шейдере, поэтому на время кадра поднимаем и жителя,
                // иначе ступни тонут в снегу. Ноги чуть проваливаются (×.75), как в рыхлом снегу.
                snowUp=0;
                if(weather&&!driving&&!autos.active&&!ride.riding&&!city.venue&&!currentLevel?.home?.size&&
                    Math.abs(resident.position.y-ground(resident.position.x,resident.position.z))<.08)
                    snowUp=.75*weather.snowLift(resident.position.x,resident.position.z);
                resident.position.y+=snowUp;
                hd.set(graphics.mode);
                riverMirror?.update(hd.active,landscape);
                landscape.begin(camera);
                if(hd.active)hd.render();else renderer.render(scene,camera);
                drawn++;
            }finally{landscape.end();resident.position.y-=snowUp;snowUp=0;}
        }
        if(rehearsal)return;
        perf?.part(8);
        globalThis.walkBlackbox?.where(camera.position.x,camera.position.z,(weather?.raining?1:0)|(weather?.snowing?2:0)|(weather?.night?4:0)|(hd.active?8:0)|(city.venue?16:0));
        globalThis.farMemory?.update(resident.position);
        perf?.end(renderer,graphics.mode,garden.building?1:tractor.driving?2:cast?3:city.venue?4:0,worldPaused);
        requestAnimationFrame(frame);
    }
    // Build the video card's programs and copy the pictures now, behind the loading
    // screen, instead of freezing the first seconds of play (gpu-warm.js).
    if(lost)return;
    zones.start(resident.position);
    gpuWarm=createGpuWarm(THREE,renderer,scene,camera,worldOverlay);
    // Первый кадр сам достраивал землю под грядками, свалку и двор домика: на iPhone 310 мс
    // в «Персонаж и действия» (чёрный ящик 23.12), и их программы и картинки ещё не были
    // готовы. Делаем это здесь, до прогрева видеокарты: кадр игры потом только рисует.
    try{
        const p=resident.position;
        soilVisual.update(garden,spade,joints);cottage.update(p.x,p.z);litter.update(p,0,true);
    }catch(e){console.warn('prime',e);}
    // Репетиция: один кадр без рисования. Берег, цветы и куски земли, которые раньше достраивал
    // первый кадр игры, появляются до прогрева, и их программы не собираются уже во время игры.
    rehearsal=true;
    try{frame(performance.now());}catch(e){console.warn('rehearsal',e);}finally{rehearsal=false;last=0;}
    // Модели, которые скачались во время прогрева, ждут входа и готовятся уже после него, вне кадра:
    // иначе каждая опоздавшая машина удлиняла бы экран загрузки.
    let entered;const inGame=new Promise(r=>{entered=r;});
    globalThis.prepareForScreen=async o=>{await inGame;await globalThis.farMemory?.restore(o);return prepareObject(renderer,scene,camera,o);};
    loadingStep(52,'Готовим картинку…');window.walkDiagnostics?.mark?.(2);
    // Phone shadows: casters marked and the first map drawn behind the loading screen
    // (gpuWarm.draw below), so their depth programs are built here, not in play.
    if(phoneShadow){castShadows();phoneShadow.bake(resident.position);}
    camera.updateMatrixWorld();await hd.warm(graphics.mode);window.walkDiagnostics?.mark?.(3);await gpuWarm.now(p=>loadingStep(52+Math.round(p*10),'Готовим картинку…'));window.walkDiagnostics?.mark?.(4);
    // Один настоящий кадр за экраном загрузки: планшет доделывает программы и
    // картинки здесь, а не в первом кадре игры (было замирание 6–9 с).
    await gpuWarm.drawInSteps(p=>loadingStep(62+Math.round(p*36),'Готовим картинку…'));
    if(lost)return;
    warmed.add(zones.current);
    const lastDraw=performance.now();gpuWarm.draw();gpuWarm.report(performance.now()-lastDraw);
    window.walkDiagnostics?.mark?.(5);
    let farOff=false;try{farOff=localStorage.getItem('far-memory')==='off';}catch{}
    let travelVeil=null;
    const farMemory=globalThis.farMemory=farOff||typeof createFarMemory!=='function'?null:createFarMemory(THREE,renderer,scene,camera,{veil:on=>{
        // Дымка после мгновенного переноса: под кнопками, касаний не ловит.
        if(!on&&!travelVeil)return;
        if(!travelVeil){
            travelVeil=document.createElement('div');travelVeil.id='travel-veil';travelVeil.setAttribute('aria-hidden','true');
            canvas.after(travelVeil);
        }
        travelVeil.classList.toggle('on',on);
    }});
    entered();
    if(lost)return;
    if(banked){const b=ProgramBank.finish();globalThis.walkBlackbox?.event?.('bank',b.hits,b.total,b.offered+' offered');}
    gpuWarm.start();
    perf=globalThis.walkDiagnostics;
    frame(performance.now());
    if(!lost)finishLoading();
    // Новичок сначала выбирает участок. У кого участок уже есть, тот сразу у своего дома.
    // Если сервер участков пока не ответил (нет интернета), не предлагаем «новый» участок:
    // ждём ответа и тогда ставим к дому или открываем выбор.
    const settleHome=()=>{
        const home=homestead.spawn(),p=resident.position;
        if(!home){setTimeout(()=>homePicker.show(),900);return;}
        if(Math.hypot(p.x+4,p.z-36)<3){resident.position.set(home.x,ground(home.x,home.z),home.z);wilderness.update(home.x,home.z);zones.settle(resident.position);}
    };
    // Дом в районе, а мир построен без его усадьбы: перезапускаем игру (один раз),
    // и тогда на своём участке можно копать, сажать и строить.
    const reloadHome=()=>{
        if(!homestead.loaded||!homestead.needsReload())return;
        homestead.rememberHome();
        let tries=0;try{tries=+sessionStorage.getItem('riverside.homeReload')||0;}catch{}
        if(tries>=2)return;
        try{sessionStorage.setItem('riverside.homeReload',String(tries+1));}catch{}
        hint.textContent='Готовим твой участок…';hint.hidden=false;
        setTimeout(()=>location.reload(),700);
    };
    homestead.onChange(reloadHome);
    if(!homestead.needsReload())try{sessionStorage.removeItem('riverside.homeReload');}catch{}
    homestead.ready.then(()=>{
        reloadHome();
        homePicker.chipState();
        if(homestead.loaded)return settleHome();
        hint.textContent='Нет связи с сервером: твой участок появится, когда вернётся интернет.';hint.hidden=false;
        // 21.12 (T1): без связи — значок сверху «нет сети, 🏡» с кнопкой «ещё раз», а не только строчка текста.
        const netChip=document.createElement('button');netChip.type='button';netChip.id='home-net-chip';netChip.className='ui-chip';
        netChip.textContent='📡✖ 🏡 ⟳';netChip.title='Нет связи с сервером. Нажми, чтобы попробовать ещё раз';netChip.setAttribute('aria-label',netChip.title);
        netChip.onclick=()=>{netChip.disabled=true;netChip.textContent='📡 ⏳';homestead.load().catch(()=>{}).finally(()=>{netChip.disabled=false;netChip.textContent='📡✖ 🏡 ⟳';});};
        document.body.append(netChip);
        const off=homestead.onChange(()=>{if(!homestead.loaded)return;off();netChip.remove();if(/^(Нет связи с сервером|Немає зв'язку із сервером)/.test(hint.textContent))hint.hidden=true;settleHome();});
    });
    // Звери грузятся после того, как игра уже показалась: на медленном интернете
    // их 8 МБ моделей не задерживают первый кадр.
    setTimeout(()=>animals.forEach(a=>{spawn(a.type).then(actor=>{a.actor=actor;}).catch(()=>{});}),600);
}
function graphicsFailure(){
    statusBox.hidden=false;
    document.querySelector('#load-stage').textContent='Браузер прервал 3D. Можно повторить запуск или перейти на 2D-карту.';
    const retry=document.createElement('button'),map=document.createElement('button');
    retry.textContent='Повторить';retry.onclick=()=>location.reload();
    map.textContent='Карта 2D';map.onclick=()=>location.replace('#map');
    statusBox.querySelector('.valley-load').append(retry,map);
}
play().catch(err=>{
    if(statusBox.querySelector('button'))return;
    statusBox.hidden=false;
    document.querySelector('#load-stage').textContent='Не удалось открыть тропу. '+err.message;
    const reload=document.createElement('button');reload.textContent='Повторить';reload.onclick=()=>location.reload();statusBox.querySelector('.valley-load').append(reload);
});
