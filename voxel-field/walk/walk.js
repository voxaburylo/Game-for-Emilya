'use strict';
const host = document.querySelector('#scene');
const statusBox = document.querySelector('#status');
const pad = document.querySelector('#pad');
const stick = pad.querySelector('i');
const hint = document.querySelector('#hint');
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

async function getAsset(url,format='json') {
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),20000);
    try{
        const response=await fetch(url,{signal:controller.signal});
        if(!response.ok)throw new Error('Не удалось загрузить '+url);
        // Keep the timeout active while the body is streaming.
        return await response[format]();
    }catch(error){
        if(controller.signal.aborted)throw new Error('Истекло время ожидания файла '+url+'.');
        throw error;
    }finally{clearTimeout(timer);}
}

function recovery(message){
    statusBox.hidden=false;
    document.querySelector('#load-stage').textContent=message;
    if(statusBox.querySelector('button'))return;
    const retry=document.createElement('button');
    retry.textContent='Повторить';retry.onclick=()=>location.reload();
    statusBox.append(document.createElement('br'),retry);
    if(location.hash!=='#map'){
        const map=document.createElement('button');
        map.textContent='Открыть 2D-карту';map.onclick=()=>location.replace('#map');
        statusBox.append(map);
    }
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
    let vx=0,vz=0,travel=0,brakeSpeed=0,brakeTime=0;
    function stop(){vx=vz=travel=brakeSpeed=brakeTime=0;}
    function ease(t){return t*t*(3-2*t);}
    function advance(dx,dz,remaining,depth,dt,ride){
        const pressure=Math.min(1,Math.hypot(dx,dz));
        const swim=clamp((depth-.68)/.57,0,1);
        if(pressure<.04)travel=0;
        else travel+=dt;
        const walk=ride?ride.walk:1.65,run=ride?ride.run:4.85;
        const near=remaining===null?1:clamp((remaining-1.0)/4,0,1);
        const effort=remaining===null?clamp((pressure-.55)/.45,0,1):near;
        const build=clamp((travel-.28)/.85,0,1);
        const manual=!ride&&remaining===null&&swim===0;
        if(!manual||pressure>=.04)brakeSpeed=brakeTime=0;
        const dry=walk+(run-walk)*effort*(manual?ease(build):build);
        const wade=dry/(1+.72*Math.min(.8,Math.max(0,depth)));
        const wanted=pressure*(wade+(2.55-wade)*swim);
        const length=Math.hypot(dx,dz)||1;
        const tx=dx/length*wanted,tz=dz/length*wanted;
        if(ride && remaining===null){
            const previous=Math.hypot(vx,vz);
            if(globalThis.walkRide.braking){
                const speed=Math.max(0,previous-(ride.brake??9)*dt);
                const ratio=previous>0?speed/previous:0;
                vx*=ratio;vz*=ratio;travel=0;
                return;
            }
            const heading=previous>.001?Math.atan2(vx,vz):Math.atan2(dx,dz);
            const turn=Math.atan2(dx,dz)-heading;
            const angle=Math.atan2(Math.sin(turn),Math.cos(turn));
            const reversing=pressure>=.04 && Math.abs(angle)>2.25 && previous>.4;
            let speed;
            if(pressure<.04){
                // Накат по уклону колёс. Стоящий транспорт сам не трогается.
                const resistance=ride.drag+.14*previous*previous+6.5*clamp(ride.grade||0,-.6,.6);
                speed=previous>0?clamp(previous-resistance*dt,0,Math.max(previous,run)):0;
            }else{
                const rate=reversing?6.5:ride.acceleration;
                speed=previous+clamp((reversing?0:wanted)-previous,-rate*dt,rate*dt);
            }
            const limit=ride.turnRate*dt/(1+previous*.16);
            const yaw=heading+(pressure>=.04?clamp(angle,-limit,limit):0);
            vx=Math.sin(yaw)*speed;vz=Math.cos(yaw)*speed;
            return;
        }
        if(remaining===null){
            // Manual steering changes heading immediately, while stride speed eases up.
            if(pressure<.04){
                // Отпустили кнопку: не замираем мгновенно, а за пару шагов (с бега ~0.3 с).
                const was=Math.hypot(vx,vz);
                if(!was)return;
                // Симметричная кривая сохраняет время и путь линейного торможения.
                let left=Math.max(0,was-18*dt);
                if(manual){
                    if(!brakeSpeed)brakeSpeed=was;
                    brakeTime+=dt;
                    left=brakeSpeed*(1-ease(Math.min(1,brakeTime*18/brakeSpeed)));
                }
                if(left<.05){stop();return;}
                vx*=left/was;vz*=left/was;return;
            }
            // Поворот плавный: на бегу резко назад — сначала тормозим, потом разгон.
            // Небольшие повороты (до ~60°) — почти сразу, чтобы управление не «плыло».
            const previous=Math.hypot(vx,vz);
            const ux=dx/length,uz=dz/length;
            const along=previous>.05?(vx*ux+vz*uz)/previous:1;
            if(along>.5||previous<.3){
                // После торможения остаточная скорость не должна снова развернуть вектор назад.
                const restart=along<=.5;
                const base=restart?0:along>.85?previous:previous*along,speed=Math.max(0,base+clamp(wanted-base,-24*dt,16*dt));
                const keep=restart?0:Math.exp(-dt*(along>.85?40:14));
                const hx=previous>.05?vx/previous:ux,hz=previous>.05?vz/previous:uz;
                let nx=ux+(hx-ux)*keep,nz=uz+(hz-uz)*keep;const nl=Math.hypot(nx,nz)||1;
                vx=nx/nl*speed;vz=nz/nl*speed;
            }else{
                // крутой разворот: гасим скорость (около 0.3 с с бега)
                if(manual)travel=0;
                const brake=Math.max(0,previous-18*dt);vx*=brake/previous;vz*=brake/previous;
            }
            return;
        }
        const diff=Math.hypot(tx-vx,tz-vz);
        const acceleration=pressure<.04?14:swim>.5?4.4:6.2;
        const factor=diff?Math.min(1,dt*acceleration/diff):1;
        vx+=(tx-vx)*factor;vz+=(tz-vz)*factor;
    }
    function update(dx,dz,remaining,depth,dt){
        const ride=globalThis.walkRide?.gait?.();
        // Интегрируем пройденный путь, а не умножаем конечную скорость на весь кадр.
        const n=Math.max(1,Math.ceil(dt*60)),step=dt/n;
        let x=0,z=0;
        for(let i=0;i<n;i++){
            const ax=vx,az=vz;
            advance(dx,dz,remaining,depth,step,ride);
            x+=(ax+vx)*.5;z+=(az+vz)*.5;
        }
        x/=n;z/=n;
        return {vx:x,vz:z,speed:Math.hypot(x,z)};
    }
    return {update,stop};
}

function bindWalkStick(onStart,onStop){
    const axes={right:0,forward:0};
    let pointer=null,centerX=0,centerY=0,radius=1;
    function rest(){
        const moving=axes.right!==0||axes.forward!==0;
        axes.right=axes.forward=0;stick.style.transform='';
        if(moving)onStop();
    }
    function move(e){
        if(e.pointerId!==pointer)return;
        const x=(e.clientX-centerX)/radius,y=(centerY-e.clientY)/radius;
        const distance=Math.hypot(x,y);
        const pressure=clamp((distance-.08)/.92,0,1);
        if(!pressure){rest();return;}
        if(!axes.right&&!axes.forward)onStart();
        axes.right=x/distance*pressure;axes.forward=y/distance*pressure;
        stick.style.transform='translate('+axes.right*radius+'px,'+(-axes.forward*radius)+'px)';
    }
    function release(){pointer=null;rest();}
    function finish(e){if(e.pointerId===pointer)release();}
    pad.onpointerdown=e=>{
        if(pointer!==null||e.button!==0)return;
        const r=pad.getBoundingClientRect();
        centerX=r.left+r.width/2;centerY=r.top+r.height/2;
        radius=Math.max(1,(Math.min(r.width,r.height)-stick.offsetWidth)/2);
        // A delayed pointerdown can arrive after the touch has ended.
        try{pad.setPointerCapture(e.pointerId);}
        catch(error){if(error.name==='NotFoundError')return;throw error;}
        pointer=e.pointerId;move(e);
    };
    pad.onpointermove=move;
    pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=finish;
    window.addEventListener('blur',release);
    window.addEventListener('fishing-start',release);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
    return axes;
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

function movePlotBadge(e){
    const badge=document.querySelector('#plot-size');
    badge.style.left=clamp(e.clientX+12,8,host.clientWidth-78)+'px';
    badge.style.top=clamp(e.clientY-41,8,host.clientHeight-36)+'px';
}

// Keep the steering axes fixed for a continuous walk. Otherwise a sideways
// stick would steer in circles as the camera turned toward the character.
function walkingCamera(){
    let basis=null,delay=0;
    function pause(){basis=null;delay=1.1;}
    function update(yaw,stepX,stepZ,dt,touching){
        if(touching)pause();
        if(delay>0){delay=Math.max(0,delay-dt);return yaw;}
        const distance=Math.hypot(stepX,stepZ);
        if(distance<=dt*.12){basis=null;return yaw;}
        basis??=yaw;
        // The sideways component is continuous even directly behind the camera.
        const side=(stepX*Math.cos(basis)-stepZ*Math.sin(basis))/distance;
        const target=basis+.40*side;
        return yaw+(target-yaw)*(-Math.expm1(-dt*1.45));
    }
    return {update,pause,heading:yaw=>basis??yaw};
}

// The orbit endpoint can clear a hill while the ridge between it and the
// walker still hides the legs. Rotate the arm up, preserving its length and
// the player's manual pitch. Reuse the profile until the view actually moves.
function ridgeCamera(ground){
    let x,z,y,yaw,span,revision,minPitch=0,extra=0;
    return function clear(p,heading,arm,tilt,dt,terrainRevision,active){
        if(!active||arm<=3.8||tilt>1.06){
            extra=0;x=undefined;
            return tilt;
        }
        const reach=arm*Math.cos(tilt);
        const jumped=x===undefined||Math.hypot(p.x-x,p.z-z)>3;
        if(jumped||x!==p.x||z!==p.z||y!==p.y||heading!==yaw||Math.abs(span-reach)>.02||revision!==terrainRevision){
            x=p.x;z=p.z;y=p.y;yaw=heading;span=reach;revision=terrainRevision;
            const dx=-Math.sin(yaw),dz=-Math.cos(yaw);
            // The first half-cell may be steeper than the rest of the crest.
            // Sample it separately, with a small clearance for the shoe sole.
            let slope=Math.max(0,2*(ground(x+dx*.5,z+dz*.5)-y+.04));
            // Fixed spacing near the feet avoids a jump when the sample count changes.
            for(let run=1;run<span&&run<=15;run+=1.5){
                const height=ground(x+dx*run,z+dz*run);
                const grade=(height-y+.06)/run;
                const weight=Math.min(1,(span-run)/1.5);
                slope=Math.max(slope,grade*weight);
            }
            // The orbit centre is already above the feet. Account for this
            // before raising the camera and cap the angle on sheer faces.
            minPitch=Math.min(1.06,Math.atan(slope)-.85/arm);
        }
        const desired=Math.max(0,minPitch-tilt);
        const speed=desired>extra?13:5;
        extra=jumped?desired:extra+(desired-extra)*(-Math.expm1(-speed*dt));
        return Math.min(1.06,tilt+extra*Math.min(1,(arm-3.8)/1.6));
    };
}

// Камера как в играх от третьего лица (GTA): пока житель идёт, камера плавно
// заходит ему за спину. Боком (стрейф) и к камере она не крутится, чтобы не
// «гоняться» за жителем. После свайпа ждёт немного и только потом подстраивается.
// Чем быстрее движение (бег, велосипед), тем охотнее поворот.
function chaseCamera(){
    // Freeze the control axes for one uninterrupted stride. Feeding the
    // automatic yaw back into a held diagonal stick steers in a circle.
    let delay=0,lean=0,basis=null;
    function pause(){delay=1.4;lean=0;basis=null;}
    function update(yaw,stepX,stepZ,dt,touching){
        if(touching)pause();
        if(delay>0){delay=Math.max(0,delay-dt);return yaw;}
        const distance=Math.hypot(stepX,stepZ),speed=dt?distance/dt:0;
        // Плавно включаемся: стоит — 0, идёт — до 1 за ~0.6 с.
        lean+=((speed>.3?1:0)-lean)*(-Math.expm1(-dt*(speed>.3?1.8:6)));
        if(speed<=.3){basis=null;return yaw;}
        basis??=yaw;
        const forward=stepX*Math.sin(basis)+stepZ*Math.cos(basis);
        const side=stepX*Math.cos(basis)-stepZ*Math.sin(basis);
        const facing=clamp(forward/distance,0,1);
        const target=basis+clamp(Math.atan2(side,forward),-.40,.40);
        const rate=.9*facing*lean*Math.min(1.6,.55+speed/3.2);
        return yaw+(target-yaw)*(-Math.expm1(-dt*rate));
    }
    return {update,pause,heading:yaw=>basis??yaw};
}

// Once two contacts meet, the whole gesture belongs to the camera until
// every finger lifts. Releasing the first finger must never commit a plot.
function bindScenePointers(canvas, single, orbit){
    const contacts=new Map();
    canvas.oncontextmenu=e=>e.preventDefault();
    let cameraGesture=false;
    function pair(){
        const [a,b]=contacts.values();
        const dx=b.x-a.x,dy=b.y-a.y;
        return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,dx,dy,span:Math.hypot(dx,dy)};
    }
    canvas.onpointerdown=e=>{
        if(contacts.has(e.pointerId))return;
        try{canvas.setPointerCapture(e.pointerId);}
        catch(error){if(error.name==='NotFoundError')return;throw error;}
        contacts.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if(contacts.size===1&&!cameraGesture)single.down(e);
        else if(!cameraGesture){cameraGesture=true;single.cancel();}
    };
    canvas.onpointermove=e=>{
        if(!contacts.has(e.pointerId))return;
        const before=cameraGesture&&contacts.size>=2?pair():null;
        contacts.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if(!cameraGesture){single.move(e);return;}
        if(!before)return;
        const after=pair();
        // A coalesced event can jump across the other finger without ever
        // reporting a short span. Check the closest point of the whole move.
        const vx=after.dx-before.dx,vy=after.dy-before.dy,len2=vx*vx+vy*vy;
        const t=len2?clamp(-(before.dx*vx+before.dy*vy)/len2,0,1):0;
        const separated=Math.hypot(before.dx+t*vx,before.dy+t*vy)>14;
        const twist=separated?Math.atan2(before.dx*after.dy-before.dy*after.dx,
            before.dx*after.dx+before.dy*after.dy):0;
        orbit(after.x-before.x,after.y-before.y,twist,separated?after.span/before.span:1);
    };
    function finish(e,cancelled){
        if(!contacts.delete(e.pointerId))return;
        if(!cameraGesture){
            if(cancelled)single.cancel();else single.up(e);
        }
        if(!contacts.size)cameraGesture=false;
    }
    canvas.onpointerup=e=>finish(e,false);
    canvas.onpointercancel=canvas.onlostpointercapture=e=>finish(e,true);
    function resetGesture(){
        if(contacts.size&&!cameraGesture)single.cancel();
        contacts.clear();cameraGesture=false;
    }
    window.addEventListener('blur',resetGesture);
    window.addEventListener('fishing-start',resetGesture);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)resetGesture();});
    return ()=>contacts.size>0;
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

// Browsers that cannot create a WebGL context can still explore the same map.
async function mapWalk(world,earth,poses) {
    const field=world.frontier,area=world.valley||world;
    // Keep the generated river under the edge of the detailed valley map.
    // The 3D stream and its exclusion zones stay untouched.
    const inset=6;
    const mapTiles=frontierMap({...field,coversChunk:(x,z)=>
        x>=area.x-.5+inset&&z>=area.z-.5+inset&&
        x+field.size<=area.x+area.width-1.5-inset&&z+field.size<=area.z+area.depth-1.5-inset},()=>atlas);
    const overlay=createPlotSelection(),ground=(x,z)=>surveyHeight(world,x,z);
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
    host.append(canvas);
    const atlas=new Image(); atlas.src='map-ground.jpg';
    const sprites=new Image(); sprites.src='map-sprites.png';
    const logIcon=new Image();logIcon.src='models/wood-log.webp';
    const axeIcon=new Image();axeIcon.src='models/wood-axe.webp';
    const motion=new Image();motion.src='map-motion.webp';
    const [tackle]=await Promise.all([getAsset('map-tackle.json'),sprites.decode(),atlas.decode(),motion.decode()]);
    const back=document.createElement('button');
    back.type='button';back.id='return-3d';back.textContent='Карта 2D  →  В 3D';
    back.onclick=()=>{
        const url=new URL(location.href);url.hash='';
        location.replace(url.href);
    };
    document.body.append(back);
    // Feather the aerial photo once, instead of blending on every map frame.
    const valley=document.createElement('canvas');
    valley.width=atlas.naturalWidth;valley.height=atlas.naturalHeight;
    const brush=valley.getContext('2d');
    brush.drawImage(atlas,0,0);
    brush.globalCompositeOperation='destination-in';
    for(const horizontal of [true,false]){
        const gradient=brush.createLinearGradient(0,0,horizontal?valley.width:0,horizontal?0:valley.height);
        const band=inset/((horizontal?area.width:area.depth)-1);
        gradient.addColorStop(0,'transparent');gradient.addColorStop(band,'black');
        gradient.addColorStop(1-band,'black');gradient.addColorStop(1,'transparent');
        brush.fillStyle=gradient;brush.fillRect(0,0,valley.width,valley.height);
    }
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
                const pit=earth.scraped.has(p.x+','+p.z)&&earth.pitDepth(p.x,p.z)>.06;
                gradedContext.fillStyle=pit?'rgba(52,28,12,.8)':'rgba(175,149,98,'+Math.min(.42,amount*1.8)+')';
                gradedContext.fillRect(k%earth.cols,Math.floor(k/earth.cols),1,1);
            }
            mapTerrainRevision=earth.terrainRevision;
        }
        ctx.drawImage(gradedMap,world.x-.75,world.z-.75,earth.cols*.5,earth.rows*.5);
    }
    const overview=Array.from(world.plants).filter(row=>row[2].startsWith('forest_'));
    let x=-4,z=36,target=null;
    const walkTo=p=>{target=p?[p.x,p.z]:null;if(!p)motionState.stop();hint.hidden=true;};
    const fishing=fishingTrip(world,earth,()=>({x,z}),walkTo,undefined,()=>garden.showPage('tools'));
    const garden=gardenWork(world,earth,poses,()=>({x,z}),walkTo,()=>fishing.interrupt(),overlay);
    const life=lifeHud(earth,garden,p=>{fishing.interrupt();walkTo(p);});
    createQuests(earth,{showPage:p=>garden.showPage(p)});
    hint.textContent='Коснись земли, чтобы выбрать действие, или реки, чтобы рыбачить';
    document.querySelector('#center').onclick=()=>{x=-4;z=36;scale=mapScale=10.5;mapAngle=0;followCamera.pause();target=null;motionState.stop();garden.cancel();fishing.reset();};
    const soilArt=new Image();soilArt.src='models/soil-turn.webp';
    const bankPlants=bankPlantPatch(world,earth,ground);
    const gardenViews=new Image();gardenViews.src='models/garden-crop-stages.webp';
    const caughtIcons={};
    for(const id of ['salmon','perch','catfish']){
        const icon=new Image();icon.src='models/catch-'+id+'.webp';caughtIcons[id]=icon;
    }
    const harvestIcons={};
    for(const crop of Object.keys(gardenCrops)){
        const image=new Image();image.src='models/harvest-'+crop+'.png';harvestIcons[crop]=image;
    }
    let mapScale=10.5,scale=mapScale,fishScale=17,mapAngle=0;
    const followCamera=walkingCamera();
    bindFrontierAtlas(world,()=>({x,z}),(px,pz)=>{
        garden.resumeWalk();document.querySelector('#center').onclick();x=px;z=pz;
    });
    const currents=[];
    for(let j=1;j<world.depth-1;j+=2)for(let i=1;i<world.width-1;i+=3){
        const wx=world.x+i,wz=world.z+j;
        if(surveyHeight(world,wx,wz)<riverLevel-.5)currents.push([wx,wz]);
    }
    const input=bindWalkStick(()=>{
        target=null;
        if(garden.digging)garden.resumeWalk();else garden.cancel();
        fishing.interrupt();hint.hidden=true;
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
        if(garden.enabled){garden.begin(plotPoint(e));movePlotBadge(e);}
        tapStart={x:e.clientX,y:e.clientY};
    }
    function mapMove(e){
        if(tapStart&&garden.selection){garden.drag(plotPoint(e));movePlotBadge(e);}
    }
    function mapCancel(){tapStart=null;if(garden.selection)garden.cancel();}
    function mapUp(e){
        const start=tapStart;tapStart=null;
        if(!start||garden.building&&!garden.enabled)return;
        if(garden.enabled){garden.finish(plotPoint(e));return;}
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
        followCamera.pause();mapAngle+=twist+dx*.005;zoomMap(1/zoom);
    });
    const stepSoil=soilFootsteps(earth);
    let last=null;
    function frame(now){
        fieldWind.update(now/1000);
        const dt=last===null?0:clamp((now-last)/1000,0,.15);last=now;
        scale+=((fishing.cast?fishScale:mapScale)-scale)*(-Math.expm1(-dt*8));
        const steering=followCamera.heading(mapAngle),c=Math.cos(steering),s=Math.sin(steering);
        const {right,forward}=input;
        let a=garden.building?0:c*right-s*forward,b=garden.building?0:s*right+c*forward,remaining=null;
        if(target){
            remaining=Math.hypot(target[0]-x,target[1]-z);
            if(remaining<.035){target=null;motionState.stop();}
            else {a=(target[0]-x)/remaining;b=(target[1]-z)/remaining;}
        }
        const waterDepth=riverLevel-surveyHeight(world,x,z);
        const movement=motionState.update(a,b,remaining,waterDepth,dt);
        const step=remaining===null?dt:Math.min(dt,remaining/(movement.speed||1));
        const oldX=x,oldZ=z;
        const next=earth.wallMove(x,z,x+movement.vx*step,z+movement.vz*step);
        const moved=field.home(next.x,next.z)?next:field.collide(next.x,next.z,earth.felled,x,z);
        x=clamp(moved.x,-field.limit,field.limit);z=clamp(moved.z,-field.limit,field.limit);
        if(target&&remaining>.035&&Math.hypot(x-oldX,z-oldZ)<.00001&&Math.hypot(movement.vx,movement.vz)*step>.00001&&earth.walls.size){
            target=null;motionState.stop();garden.cancel();
        }
        mapAngle=followCamera.update(mapAngle,oldX-x,z-oldZ,dt,sceneTouched());
        const cosine=Math.cos(mapAngle),sine=Math.sin(mapAngle);
        stepSoil(x,z,movement.vx,movement.vz,step);
        const w=host.clientWidth,h=host.clientHeight;
        if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
        ctx.fillStyle='#728975';ctx.fillRect(0,0,w,h);
        ctx.save();ctx.translate(w/2,h/2);ctx.rotate(mapAngle);ctx.scale(scale,-scale);ctx.translate(-x,-z);
        const viewW=(Math.abs(cosine)*w+Math.abs(sine)*h)/scale;
        const viewH=(Math.abs(sine)*w+Math.abs(cosine)*h)/scale;
        mapTiles.draw(ctx,x,z,viewW,viewH);
        ctx.drawImage(valley,area.x-.5,area.z-.5,area.width-1,area.depth-1);
        drawGrading();
        drawCottageGardenMap(ctx,earth,ground,x,z,viewW,viewH,'ground');
        const digging=garden.action?.kind==='dig'?garden.action:null;
        if(digging&&!digging.pit&&!earth.bedAt(digging.x,digging.z))
            drawSoilFrame(ctx,soilArt,digging.x,digging.z,spadeSoilAngle(digging),digSoilStage(digging));
        for(const bed of earth.beds.values()){
            if(Math.abs(bed.x-x)>viewW/2+1||Math.abs(bed.z-z)>viewH/2+1)continue;
            ctx.fillStyle='#73523a';ctx.fillRect(bed.x-.51,bed.z-.51,1.02,1.02);
            drawTurnedSoil(ctx,bed,soilArt,digging&&bed.x===digging.x&&bed.z===digging.z?digSoilStage(digging):3);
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
        for(const [wx,wz] of currents){
            if(Math.abs(wx-x)>viewW/2+2 || Math.abs(wz-z)>viewH/2+2)continue;
            const phase=(now/1900+wx*.37+wz*.22)%1;
            const tz=wz+phase*.78,dx=Math.sin(wx+wz)*.35;
            ctx.moveTo(wx+dx-.42,tz);ctx.quadraticCurveTo(wx+dx,tz+.12,wx+dx+.42,tz+.03);
        }
        ctx.stroke();
        drawBankFoliage(ctx,bankPlants(x,z,Math.ceil(Math.hypot(w,h)/(2*scale))+2),mapAngle);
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
        let personRow=ResidentChoice.index*4+(pace<=.1?0:run?2:1),phase=stridePhase;
        const extra=40+ResidentChoice.index*4;
        if(garden.action){
            personRow=garden.action.kind==='dig'?57+2*ResidentChoice.index:64+ResidentChoice.index;phase=Math.min(.999,garden.action.time/garden.action.duration);
            if(garden.action.kind==='chop'){personRow=ResidentChoice.index*4;phase=.25;}
            if(garden.action.kind==='harvest'||garden.action.kind==='pickup')personRow=68+ResidentChoice.index;
            facing=Math.sin(garden.action.yaw)>0?1:-1;
        }else if(cast&&now/1000-cast.time<1.2){
            personRow=56+2*ResidentChoice.index;phase=clamp((now/1000-cast.time)/1.2,0,.999);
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
        visible.push([x,z,ResidentChoice.index?10+ResidentChoice.index:4,2.7,personRow,phase,facing]);
        for(const animal of wildlife.animals){
            if(animal.sleeping||animalRows[animal.type]===undefined)continue;
            const row=animalRows[animal.type]*4+(cycles[animal.mood]??0);
            visible.push([animal.x,animal.z,animal.spec.sprite,animal.spec.span,row,animal.phase,Math.sin(animal.yaw)>0?-1:1]);
        }
        visible.sort((a,b)=>b[1]-a[1]);
        for(const [tx,tz,kind,span,row,phase,flip=1] of visible){
            ctx.save();ctx.translate(tx,tz);ctx.scale(flip,-1);
            if(row!==undefined){
                const waterRow=row>=40 && row<56 && (row-40)%4<2,rodRow=row>=40 && row<64 && !waterRow;
                const size=rodRow?1.75*span:span;
                ctx.drawImage(motion,Math.floor(phase*8)*80,row*80,80,80,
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
                ctx.drawImage(sprites,kind*160,0,160,160,-span*.5,-span*.78,span,span);
            }
            ctx.restore();
        }
        if(surveyHeight(world,x,z)<riverLevel && (a||b)){
            ctx.strokeStyle='#b8f1e6';ctx.lineWidth=.08;ctx.beginPath();
            ctx.ellipse(x,z,.6+(now%950)/950,.32+(now%950)/1800,0,0,Math.PI*2);ctx.stroke();
        }
        if(fishing.cast&&now/1000-fishing.cast.time>=1.2){
            const f=fishing.cast;
            const t=f.landing?clamp((now/1000-f.landing.start)/1.2,0,1):0;
            const [gu,gv,tu,tv]=tackle[ResidentChoice.selected][f.landing?'reel':'fish'][Math.floor(phase*8)];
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
            const uv=tackle[ResidentChoice.selected].dig[Math.min(7,Math.floor(phase*8))];
            if(uv)held={x:x+facing*(uv[2]*1.75-1.25)*2.7,z:z+(1.60-uv[3]*1.75)*2.7,y:ground(x,z)+.04,volume:action.volume};
        }
        drawClodsOnMap(ctx,garden.flying,held,ground);
        if(action?.kind==='harvest'&&phase>=.44&&phase<.96){
            const uv=tackle[ResidentChoice.selected].harvest[Math.min(7,Math.floor(phase*8))];
            const img=harvestIcons[action.crop];
            if(img.complete&&img.naturalWidth){
                const hx=x+facing*(uv[0]-.5)*2.7,hz=z+(.85-uv[1])*2.7;
                ctx.save();ctx.translate(hx,hz);ctx.scale(1,-1);ctx.drawImage(img,-.27,-.29,.54,.56);ctx.restore();
            }
        }
        if(action?.kind==='plant'&&phase>.10&&phase<.73){
            const uv=tackle[ResidentChoice.selected].plant[Math.min(7,Math.floor(phase*8))];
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
    statusBox.hidden=true;requestAnimationFrame(frame);
}

// Картинки земли и леса, нужные для первого кадра.
// Only prefetch terrain layers used on every GPU before the context exists.
const richTerrainTextures=['soil-detail.jpg','models/soil-turn.webp','models/ground-forest.webp',
    'models/ground-soil.webp','models/ground-gravel.webp','models/ground-grass-relief.webp','models/ground-soil-relief.webp'];
const startTextures=['models/river-sand.webp','ground.jpg','models/ground-dirt.webp','models/ground-grass.webp',
    'models/forest-oak.webp','models/forest-pine.webp','models/forest-spruce.webp','models/forest-birch.webp',
    'models/wild-plants.webp','map-sprites.png'];
// Пока игрок вводит ник и выбирает жителя, уже скачиваем картинки земли и леса:
// после «Начать игру» они берутся из памяти браузера, и ждать почти не надо.
function warmStart(){
    try{
        for(const url of startTextures){const img=new Image();img.crossOrigin='anonymous';img.src=url;}
        // Модель жителя качаем заранее только если игрок уже выбирал его раньше (обычно выберет снова).
        let saved=null;try{saved=localStorage.getItem('riverside.resident');}catch{}
        if(saved&&saved===ResidentChoice.selected)new THREE.FileLoader().setResponseType('arraybuffer').load('models/'+saved+'.glb',()=>{},undefined,()=>{});
    }catch{}
}
async function play() {
    warmStart();
    const chosen=await ResidentChoice.choose();
    // Кем играем — для мини-игр (рыбалка берёт ту же модель и внешность).
    globalThis.walkHero={model:chosen,look:()=>{const l=typeof PersonLook!=='undefined'&&PersonLook.mine();return l&&l.base===chosen?l:null;}};
    const stage=document.querySelector('#load-stage');
    // Third-party texture and actor loaders can stall independently of fetch.
    const slowStart=setTimeout(()=>{
        if(!statusBox.hidden&&!statusBox.querySelector('button'))
            recovery('Загрузка затянулась. Можно подождать или повторить попытку.');
    },45000);
    stage.textContent='Загружаем участок…';
    const world = await getAsset('valley.json');
    shapeMeadow(world);
    // Пологие берега реки (river.js) — до площадок, чтобы они считались по новым берегам.
    softenBanks(world);
    // Площадки под дома на участках игроков (homestead.js): плавно, но не идеально ровно.
    if(typeof shapeHomePlots==='function')shapeHomePlots(world);
    // Дороги у края долины лежат на ровном, а не на склоне (city.js).
    if(typeof cityPlan!=='undefined')cityPlan.levelHomeRoads(world);
    // Кто живёт в районе, тому к долине добавляется его усадьба: там тоже можно строить (homestead.js).
    if(typeof expandHomeWorld==='function'){expandHomeWorld(world,savedHomeEstate());shapeEstatePads(world);}
    world.frontier=createFrontier(world);
    const earth=forestEarth(world);globalThis.walkEarth=earth;
    const poses=(await getAsset('models/tool-poses.json'))[chosen];
    if(window.location.hash==='#map'){
        clearTimeout(slowStart);
        return mapWalk(world,earth,poses);
    }
    const mobile=mobileViewport()||(limitedGraphicsDevice()&&graphicsMode()!=='high');
    const renderer=await startWorldRenderer(THREE,{
        antialias:!mobile||(!limitedGraphicsDevice()&&['high','ultra'].includes(graphicsMode())),
        alpha:false,powerPreference:graphicsMode()==='ultra'?'high-performance':'low-power'
    },async()=>{
        stage.textContent='Повторно запускаем 3D…';
        await new Promise(resolve=>setTimeout(resolve,600));
    });
    if(!renderer){
        clearTimeout(slowStart);
        recovery('Браузер не смог включить 3D. Закрой другие вкладки с играми и нажми «Повторить». На 2D-карте дом виден только сверху.');
        return;
    }
    enableLegacySkinning(THREE,renderer);
    let lost=false,gpuWarm;
    function stopGraphics(message){
        lost=true;
        clearTimeout(slowStart);
        gpuWarm?.stop();
        recovery(message);
    }
    renderer.domElement.addEventListener('webglcontextlost',event=>{
        event.preventDefault();
        stopGraphics('Прервана работа 3D. Перезапустите игру или откройте карту.');
    },{once:true});
    const graphics=attachRenderQuality(renderer,host,mobile);
    globalThis.walkEconomy=()=>graphics.economy;
    // Real sun shadows: a soft shadow map that travels with the resident.
    renderer.shadowMap.enabled=!mobile;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    host.append(renderer.domElement);
    // Use the same tone curve on every device, without an extra CSS colour pass.
    const vignette=document.createElement('div');
    vignette.style.cssText='position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 45%,transparent 55%,rgba(20,30,20,.15) 100%)';
    host.append(vignette);
    const scene = new THREE.Scene();
    const sky = new THREE.CubeTextureLoader().setPath('../district/textures/').load(
        ['east','west','up','down','south','north'].map(face=>'district_terrain_sky_'+face+'.jpg'));
    sky.colorSpace=THREE.SRGBColorSpace;
    scene.add(createHorizon(THREE,sky));
    scene.fog = new THREE.Fog(0xc8dfe6,mobile?24:40,mobile?61:95);
    const normalFog={near:scene.fog.near,far:scene.fog.far};
    const camera = new THREE.PerspectiveCamera(52, 1, .12, 175);
    function walkingDetail(light){
        // Skip scenery already completely hidden by fog. Keep the full view in the editor.
        const far=light?40:normalFog.far;
        if(scene.fog.far===far)return;
        scene.fog.near=light?24:normalFog.near;scene.fog.far=far;
        camera.far=light?far+2:175;camera.updateProjectionMatrix();
    }
    function resize() {
        graphics.resize();
        camera.aspect = host.clientWidth / Math.max(1,host.clientHeight);
        camera.updateProjectionMatrix();
    }
    resize(); window.addEventListener('resize',resize);
    scene.add(new THREE.HemisphereLight(0xd8eeff,0x9d956c,1.22));
    const sun = new THREE.DirectionalLight(0xffe5af,1.85);
    sun.position.set(-40,70,22); scene.add(sun); scene.add(sun.target);
    sun.castShadow=renderer.shadowMap.enabled;
    sun.shadow.mapSize.set(2048,2048);
    const drawWorld=createWorldRenderer(THREE,renderer,scene,camera,sun);
    const shadowReach=28;
    Object.assign(sun.shadow.camera,{left:-shadowReach,right:shadowReach,top:shadowReach,bottom:-shadowReach,near:1,far:170});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias=-.0006; sun.shadow.normalBias=.04; sun.shadow.radius=5;sun.shadow.blurSamples=12;
    let shadowsReady=false;const sunDir=new THREE.Vector3();
    function castShadows(){
        scene.traverse(o=>{
            if(!o.isMesh||o===land||o.userData.skipSunCast)return;
            const m=Array.isArray(o.material)?o.material[0]:o.material;
            if(!m||m.transparent||o.renderOrder>0)return;
            o.castShadow=true;o.receiveShadow=true;
        });
        land.receiveShadow=true;shadowsReady=true;
    }
    const shadowRight=new THREE.Vector3(),shadowUp=new THREE.Vector3();
    function followSun(p){
        if(!sun.castShadow)return;
        if(!shadowsReady)castShadows();
        const step=2*shadowReach/sun.shadow.mapSize.x;
        sunDir.copy(sun.userData.dir||(sun.userData.dir=sun.position.clone().normalize()));
        // Align in shadow-camera space. Snapping world XZ still shifts the texels
        // sideways when the resident climbs a slope or the sun is oblique.
        shadowRight.crossVectors(sun.shadow.camera.up,sunDir).normalize();
        shadowUp.crossVectors(sunDir,shadowRight);
        const u=shadowRight.dot(p),v=shadowUp.dot(p);
        sun.target.position.copy(p)
            .addScaledVector(shadowRight,Math.round(u/step)*step-u)
            .addScaledVector(shadowUp,Math.round(v/step)*step-v);
        sun.position.copy(sun.target.position).addScaledVector(sunDir,90);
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
    const fullTerrain=fitsFullTerrain(renderer,sun.castShadow);
    for(const url of startTextures)texture(url).catch(()=>{});
    if(fullTerrain)for(const url of richTerrainTextures)texture(url).catch(()=>{});
    // Модель жителя — самый большой файл старта: начинаем качать её параллельно с землёй.
    new THREE.FileLoader().setResponseType('arraybuffer').load('models/'+chosen+'.glb',()=>{},undefined,()=>{});
    const {width,depth,frontier:field} = world;
    const templates=new Map();
    const x0=world.x-.5, z0=world.z-.5;
    // Долина у реки: её картинка земли, вода и песок. Если мир расширен усадьбой в районе,
    // world больше долины, а рисуются только «живые» клетки (world.live).
    const valley=world.valley||world,vx0=valley.x-.5,vz0=valley.z-.5;
    const liveCell=(i,j)=>!world.live||world.live[j*width+i]===1;
    const ground=(x,z)=>surveyHeight(world,x,z);
    // Пол под ногами: пол дома, настил мостков для рыбалки (fishing-piers.js) или земля.
    const floor=(x,z)=>earth.foundationAt(x,z)?.deck??globalThis.fishingPiers?.deckAt(x,z)??ground(x,z);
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
    terrain.setAttribute('soilChurn',new THREE.BufferAttribute(new Float32Array(vertices.length/3),1));
    terrain.setIndex(triangles); terrain.computeVertexNormals();
    const mask=riverSandMask(world,valley),sandMask=new THREE.DataTexture(mask.bytes,mask.cols,mask.rows);
    sandMask.minFilter=sandMask.magFilter=THREE.LinearFilter;sandMask.needsUpdate=true;
    const [grain,sandAtlas]=await Promise.all([fullTerrain?texture('soil-detail.jpg'):null,texture('models/river-sand.webp')]);
    if(grain){grain.colorSpace=THREE.NoColorSpace;grain.wrapS=grain.wrapT=THREE.RepeatWrapping;}
    const land = new THREE.Mesh(terrain,new THREE.MeshLambertMaterial({map:await texture('ground.jpg')}));
    const overlay=createPlotSelection(),light=createGardenLight(THREE,scene,world,ground,sun,{exclude:(x,z,type)=>type.startsWith('forest_')&&earth.felled.has(x+','+z)});
    const skyLight=createSkyLight(THREE,scene,renderer,{sky,sun,earth,mobile});
    const contactShade=createContactShade(THREE,scene,renderer,{earth,sun,mobile});
    const bedPixels=new Uint8Array(width*depth*4);
    const bedMap=new THREE.DataTexture(bedPixels,width,depth);bedMap.needsUpdate=true;
    const rainSoil=attachSoilWeather(THREE,scene,earth,field,ground,riverLevel,world,bedPixels,bedMap,sun);
    const soilArt=fullTerrain?await texture('models/soil-turn.webp'):null;
    const soilStroke=new THREE.Vector4(0,0,-2,0);
    const photos=terrainPhotos(THREE,!renderer.capabilities.isWebGL2);
    const paint=createGroundPaint(THREE,world,earth,texture,photos,fullTerrain);await paint.ready;paint.update();
    const groundDetailShader=`            float grit=texture2D(soilDetail,soilXZ*.47).r+texture2D(soilDetail,vec2(soilXZ.y,-soilXZ.x)*.23).r-1.;
            diffuseColor.rgb*=1.+grit*.62;
            // Large soft patches of lush and sun-dried grass so the ground never looks tiled.
            float macro=texture2D(soilDetail,soilXZ*.019).r*.6+texture2D(soilDetail,soilXZ*.0071+.31).r*.4;
            diffuseColor.rgb*=mix(vec3(.86,.95,.80),vec3(1.10,1.04,.86),smoothstep(.32,.68,macro));
`;
    // Земля усадьбы в районе красится так же, как лес вокруг (код ниже, у outsideMaterial).
    // Forest trails and garden dirt both use ground-dirt.webp. Share
    // paint_dirt so the shadowed plot fits a 16-sampler fragment stage.
    const wildFloor={value:null};
    const terrainRock=`
            float weathering=texture2D(soilDetail,soilXZ*.073).r-.5;
            float stone=smoothstep(.29,.53,incline+max(terrainPoint.y-35.,0.)*.015+weathering*.14);
            vec3 groundColor=meadowMean;
            if(stone>.001)groundColor=mix(groundColor,cliffColour(map,terrainPoint,cliffSide),stone);
            float snow=smoothstep(43.,54.,terrainPoint.y+weathering*4.)*(1.-incline);
            groundColor=mix(groundColor,vec3(.81,.84,.83),snow);
`;
    // Expanded home plots and streamed chunks share the same five-metre
    // transition. Mirror the colour map so its last texel never stretches.
    const wildGroundShader=()=>`
            vec2 span=vec2(${valley.width-1}.0,${valley.depth-1}.0);
            vec2 edge=clamp(valleyUV,0.,1.);
            float blend=smoothstep(0.,5.,length((valleyUV-edge)*span));
${terrainRock}
${groveShader}
            groundColor=mix(texture2D(map,sandMirror(vec2(valleyUV.x,1.-valleyUV.y))).rgb,groundColor,blend);
            vec2 shore=shoreMix(soilXZ,terrainPoint.y-${riverLevel.toFixed(2)},edge,blend);
            diffuseColor.rgb=riverSand(groundColor,soilXZ,shore);
            turfMask=smoothstep(.38,.82,shore.r)*mix(1.,(1.-stone)*(1.-snow),blend);
            reliefWeight=mix(1.,(1.-.84*grove)*smoothstep(.9,1.5,trail),blend);`;
    land.material.onBeforeCompile=shader=>{
        shader.uniforms.sandAtlas={value:sandAtlas};shader.uniforms.sandMask={value:sandMask};
        shader.uniforms.soilArt={value:soilArt};shader.uniforms.soilStroke={value:soilStroke};
        shader.uniforms.soilDetail={value:grain};shader.uniforms.bedMap={value:bedMap};
        paint.apply(shader);
        shader.uniforms.forestFloor=wildFloor;
        shader.vertexShader='attribute float soilChurn;varying float disturbedDepth;varying vec2 soilXZ;varying float landY,landIncline,landCliff;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nsoilXZ=position.xz;disturbedDepth=soilChurn;landY=position.y;landIncline=1.-normal.y;landCliff=smoothstep(-.24,.24,abs(normal.x)-abs(normal.z));');
        shader.fragmentShader=trailSurfaceShader+riverSandShader+cliffShader+pitShading+'uniform sampler2D soilArt;uniform vec4 soilStroke;varying float disturbedDepth;uniform sampler2D bedMap;varying vec2 soilXZ;varying float landY,landIncline,landCliff;uniform sampler2D forestFloor;const vec3 meadowMean=vec3(.157,.261,.072);\n'+shader.fragmentShader.replace('#include <map_fragment>',`
            #include <map_fragment>
            float turfMask,reliefWeight=1.;
            vec2 valleyUV=(soilXZ-vec2(${vx0.toFixed(1)},${vz0.toFixed(1)}))/vec2(${(valley.width-1).toFixed(1)},${(valley.depth-1).toFixed(1)});
            if(any(notEqual(valleyUV,clamp(valleyUV,0.,1.)))){
                // Усадьба в районе: та же земля, что и в лесу вокруг (как outsideMaterial).
                vec3 terrainPoint=vec3(soilXZ.x,landY,soilXZ.y);float incline=landIncline,cliffSide=landCliff;
${wildGroundShader()}
            }else{
                vec2 shore=texture2D(sandMask,vec2(vMapUv.x,1.-vMapUv.y)).rg;
                diffuseColor.rgb=riverSand(diffuseColor.rgb,soilXZ,shore);
                turfMask=smoothstep(.38,.82,shore.r);
            }
${paint.shader}
            lawnBump*=reliefWeight;
${groundDetailShader.replace('grit*.62','grit*.30')}
            vec2 cell=soilXZ-vec2(${x0.toFixed(1)},${z0.toFixed(1)});
            vec2 maskUV=(floor(cell)+.5)/vec2(${width}.0,${depth}.0);
            vec4 bedData=texture2D(bedMap,maskUV);
            vec2 local=fract(cell)-.5;
            if(bedData.g>.5 && dot(local,local)<.19*.19)discard;
            float micro=texture2D(soilDetail,soilXZ*3.3).r-.5;
            vec2 plot=floor(soilXZ+.5);
            bool working=soilStroke.z>=-1. && all(equal(plot,soilStroke.xy));
            if(!working)diffuseColor.rgb=cutSoil(diffuseColor.rgb,bedData,local,micro);
            if(bedData.r>.5 && !working){
                float bedAngle=(bedData.b-.5)*6.2831853;
                float furrow=sin(dot(soilXZ,vec2(cos(bedAngle),sin(bedAngle)))*20.94);
                diffuseColor.rgb*=1.+gardenCover*(.10*furrow-.04+micro*.10+clamp(disturbedDepth*1.2,-.15,.12));
            }else if(working){
                vec2 texel=1./vec2(${width}.0,${depth}.0);
                vec2 neighbor=vec2(texture2D(bedMap,maskUV+vec2(sign(local.x)*texel.x,0.)).r,
                                   texture2D(bedMap,maskUV+vec2(0.,sign(local.y)*texel.y)).r);
                vec2 rim=.5-abs(local)+neighbor;
                float edge=min(rim.x,rim.y)-.032*micro-.026*grit;
                float cover=smoothstep(.015,.128,edge);
                float stage=working?soilStroke.z:3.;
                float angle=working?soilStroke.w:(bedData.b-.5)*6.2831853;
                vec2 axis=vec2(cos(angle),sin(angle));
                vec2 within=vec2(dot(local,axis),dot(local,vec2(-axis.y,axis.x)))/(abs(axis.x)+abs(axis.y))+.5;
                vec2 inset=mix(vec2(.007),vec2(.993),within);
                float frame=max(0.,min(stage,1.)*3.+max(stage-1.,0.)),first=floor(frame);
                vec2 uv=(vec2(first,1.-mod(plot.x+plot.y,2.))+vec2(inset.x,1.-inset.y))/vec2(6.,2.);
                vec3 soil=texture2D(soilArt,uv).rgb;
                if(fract(frame)>.001)soil=mix(soil,texture2D(soilArt,uv+vec2(1./6.,0.)).rgb,fract(frame));
${paint.bedShader}
                soil=mix(soil,dugSoil,smoothstep(2.,3.,stage));
                soil*=1.+micro*.17+grit*.20+clamp(disturbedDepth*1.2,-.15,.12);
                diffuseColor.rgb=mix(diffuseColor.rgb,soil,cover*clamp(stage+1.,0.,1.));
            }
        `);
        rainSoil.apply(shader,true);
    };
    light.applyTerrain(land.material);
    const shade=land.material.onBeforeCompile;
    land.material.onBeforeCompile=function(shader,...args){shade.call(this,shader,...args);overlay.applyShader(shader);
        shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+paint.normalShader);};
    scene.add(land);
    const drawValley=valleyDraw(THREE,land,world,camera,drawWorld);
    const waterNormals={value:null};
    textureLoader.loadAsync('models/water-normals.jpg').then(t=>{
        t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
        waterNormals.value=t;
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(valley.width-1,valley.depth-1,valley.width-1,valley.depth-1),new THREE.MeshPhongMaterial({transparent:true,depthWrite:false,vertexColors:true,color:0xffffff,shininess:90,specular:0x1a1d1c,envMap:sky,reflectivity:0}));
    water.rotation.x=-Math.PI/2; water.position.set(vx0+(valley.width-1)/2,riverLevel,vz0+(valley.depth-1)/2); scene.add(water);
    if(typeof createFishingPiers==='function')globalThis.fishingPiers=createFishingPiers(THREE,scene,world);
    const waterVerts=water.geometry.getAttribute('position');
    // Keep the original topology for later terrain edits, but submit only wet
    // faces. Leave a margin for waves and the rings made by a landing bobber.
    const riverFaces=water.geometry.index.array.slice();
    let shoreRevision=null;
    function updateShore(){
        if(shoreRevision===earth.terrainRevision)return;
        shoreRevision=earth.terrainRevision;
        const bed=water.geometry.attributes.riverBed,color=water.geometry.attributes.color;
        const tint=new THREE.Color(),shallow=new THREE.Color(riverShallow),deep=new THREE.Color(riverDeep);
        for(let i=0;i<waterVerts.count;i++){
            const gap=riverLevel-ground(water.position.x+waterVerts.getX(i),water.position.z-waterVerts.getY(i));
            const depthHere=clamp(gap/2.3,0,1);
            tint.copy(shallow).lerp(deep,Math.sqrt(depthHere));
            color.setXYZW(i,tint.r,tint.g,tint.b,riverAlpha(depthHere));
            bed.setX(i,gap);
        }
        const index=water.geometry.index;
        let n=0;
        for(let i=0;i<riverFaces.length;i+=3){
            const a=riverFaces[i],b=riverFaces[i+1],c=riverFaces[i+2];
            if(Math.max(bed.getX(a),bed.getX(b),bed.getX(c))<-.4)continue;
            index.array[n++]=a;index.array[n++]=b;index.array[n++]=c;
        }
        water.geometry.setDrawRange(0,n);
        index.needsUpdate=bed.needsUpdate=color.needsUpdate=true;
    }
    water.geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(waterVerts.count*4),4));
    water.geometry.setAttribute('riverBed',new THREE.BufferAttribute(new Float32Array(waterVerts.count),1));
    updateShore();
    // У мостков для рыбалки деревья и камни не растут — к настилу свободный проход (fishing-piers.js).
    if(typeof fishingPierClear==='function')world.plants=world.plants.filter(([x,z])=>!fishingPierClear(x,z,surveyHeight(world,x,z)));
    const groups = new Map(),undergrowth=new Map(),treeMeshes=[],treeSlots=new Map();
    for(const [x,z,type,rotation] of world.plants) {
        if (!groups.has(type)) groups.set(type,[]);
        groups.get(type).push([x,z,rotation]);
    }
    // Leafy bushes (cards from the oak crown atlas) grow only out in the wild forest.
    if(!groups.has('wild_bush'))groups.set('wild_bush',[]);
    // Leaf and blade edges are cut out of textures that carry leaf colour under the
    // cut, so the smaller mip levels stay green and distant crowns stay steady.
    // Only use coverage on a genuinely multisampled WebGL2 drawing buffer.
    const leafCoverage=renderer.capabilities.isWebGL2&&renderer.getContext().getContextAttributes()?.antialias;
    const cutout=(map,side=THREE.DoubleSide)=>new THREE.MeshLambertMaterial({map,side,alphaTest:.4});
    const breeze={value:0},sunView={value:new THREE.Vector3(0,1,0)};
    // Physical contact with the forest: trunks and rocks are solid, bushes bend away
    // from the resident and slow them down, a bumped tree shakes its crown.
    const walker={value:new THREE.Vector3(0,-99,0)},treeBump={value:new THREE.Vector4(0,0,-100,0)};
    const sightTarget={value:new THREE.Vector3()};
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
            for(const [x,z,r,tree] of list){if(tree&&!earth.treeAt(x,z))continue;out.push({x,z,r:r+.02,tag:tree?[x,z]:undefined});}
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
    const disturbances=waves.ripples.map(()=>new THREE.Vector4(0,0,-100,0));
    const waterPlane=new THREE.Plane(new THREE.Vector3(0,1,0),-riverLevel),waterHit=new THREE.Vector3();
    water.material.onBeforeCompile=shader=>{
        shader.uniforms.forestTime=breeze;
        shader.uniforms.disturbances={value:disturbances};
        // Evaluate ripples per vertex. Their slopes bend the surface normals even
        // when the only moving object in frame is a single bobber.
        const riverShader=riverSwellShader+`
            attribute float riverBed;
            varying float waterColumn;
            uniform float forestTime;
            uniform vec4 disturbances[6];
            varying vec2 riverXZ;
            float riverWave(vec2 p){
                float t=forestTime;
                float h=riverSwell(p,t);
                for(int i=0;i<6;i++){
                    vec4 r=disturbances[i];float age=t-r.z;
                    if(age>=0. && age<3.){
                        float front=length(p-r.xy)-2.35*age;
                        h+=r.w*exp(-2.6*front*front-.9*age)*cos(5.8*front);
                    }
                }
                return h;
            }
        `;
        shader.vertexShader=riverShader+shader.vertexShader.replace('#include <beginnormal_vertex>',`
            #include <beginnormal_vertex>
            riverXZ=(modelMatrix*vec4(position,1.)).xz;
            surfaceWind=length(airAt(riverXZ));
            float elevation=riverWave(riverXZ);
            waterColumn=riverBed+elevation;
            float slopeX=(riverWave(riverXZ+vec2(.13,0.))-elevation)/.13;
            float slopeZ=(riverWave(riverXZ+vec2(0.,.13))-elevation)/.13;
            objectNormal=normalize(vec3(-slopeX,slopeZ,1.));
        `).replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.z+=elevation;');
        shader.uniforms.sunView=sunView;
        fieldWind.shaderAir(shader);shader.vertexShader='varying float surfaceWind;\n'+shader.vertexShader;
        shader.uniforms.waterNormals=waterNormals;
        shader.fragmentShader='varying float waterColumn,surfaceWind;uniform vec3 sunView;uniform float forestTime;uniform sampler2D waterNormals;varying vec2 riverXZ;\n'+riverRippleShader+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
            #include <normal_fragment_maps>
            // Мелкая рябь: три слоя карты нормалей плывут в разные стороны, поэтому нет полос.
            float gust=clamp(surfaceWind,0.,1.);
            vec3 ripple=riverRipples(riverXZ,forestTime);
            // As the ripples get smaller than a pixel, keep the large swell.
            float detail=1.-smoothstep(10.,48.,vViewPosition.z);
            ripple.xy*=mix(.24,1.,detail);
            normal=normalize(normal+mat3(viewMatrix)*vec3(ripple.x,0.,ripple.y)*(.34+.34*gust));
        `).replace('#include <opaque_fragment>',`
            // Вода как в жизни: под прямым взглядом видно дно и толщу,
            // у горизонта — отражение неба (закон Френеля для воды).
            vec3 toEye=normalize(vViewPosition);
            float facing=clamp(dot(normal,toEye),0.,1.);
            float fresnel=.02+.98*pow(1.-facing,5.);
            vec3 mirror=inverseTransformDirection(reflect(-toEye,normal),viewMatrix);
            mirror.y=abs(mirror.y);
            #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE)
            vec3 skyColor=textureCube(envMap,vec3(flipEnvMap*mirror.x,mirror.yz)).rgb;
            outgoingLight=mix(outgoingLight,skyColor*.82,clamp(fresnel*.9,0.,.9));
            #endif
            vec3 halfDir=(sunView+toEye)/max(length(sunView+toEye),.001);
            // Солнечные блики: мелкие искры и мягкая дорожка к солнцу.
            float sunCos=clamp(dot(normal,halfDir),0.,1.);
            float exponent=1000.;
            #if __VERSION__ >= 300
            exponent=2600./(1.+2600.*fwidth(sunCos));
            #endif
            float sunGlint=pow(sunCos,exponent)*(exponent/2600.);
            outgoingLight+=vec3(1.,.93,.8)*(sunGlint*.9+pow(sunCos,70.)*.07);
            // Signed water depth interpolates across the dry part of a shore triangle.
            // A narrow, broken line follows the swell instead of tinting a full grid cell.
            float waterDepth=max(0.,waterColumn);
            float shallow=1.-smoothstep(.03,.75,waterDepth);
            float lace=abs(waterDepth-.045+.065*ripple.x);
            float foam=(1.-smoothstep(.009,.047,lace))*smoothstep(.06,.31,abs(ripple.y)+.09*gust);
            // Reuse the two flowing wave fields for light refracted onto the bed.
            // Let the sand show through at the waterline, including dry vertices.
            float band=abs(ripple.x+.65*ripple.y+.38*(ripple.z-.5));
            float caustic=(1.-smoothstep(.012,.10,band))*detail*facing*shallow;
            outgoingLight+=vec3(.03,.10,.08)*shallow+vec3(.19,.20,.105)*caustic;
            outgoingLight=mix(outgoingLight,vec3(.82,.89,.83),foam*.54);
            float coverage=smoothstep(.0,.17,waterDepth);
            diffuseColor.a=clamp((max(diffuseColor.a,fresnel*.85)+sunGlint)*coverage+
                foam*.49*smoothstep(.0,.028,waterDepth),0.,1.);
            #include <opaque_fragment>
        `);
    };
    await Promise.all([...groups.keys()].map(async type=>{
        const skin=type.startsWith('wild_')?'wild_plants':type;
        const [file,map]=await Promise.all([getAsset(type+'.mesh','arrayBuffer'),texture(type==='wild_bush'?'models/forest-oak.webp':type.startsWith('forest_')?'models/forest-'+type.slice(7)+'.webp':type!=='wild_rock'?'models/wild-plants.webp':'models/rock.webp')]);
        // Tree crowns already carry a back for every leaf card. Drawing both sides of
        // both copies made lit and shaded leaves fight for the same pixels and flicker.
        const model=geometry(file);
        let side=type.startsWith('forest_')?THREE.FrontSide:THREE.DoubleSide;
        if(type.startsWith('wild_')&&type!=='wild_rock'){
            // Small plants are single cards: light both faces like the ground beneath.
            const count=model.getAttribute('position').count,normals=new Float32Array(count*3);
            for(let i=1;i<normals.length;i+=3)normals[i]=1;
            model.setAttribute('normal',new THREE.BufferAttribute(normals,3));
        }
        const entries=groups.get(type), mesh=new THREE.InstancedMesh(model,cutout(map,side),entries.length);
        if(type!=='wild_berry')mesh.userData.viewMargin=.55;
        // Rocks: a real scanned-looking boulder (Sketchfab «Low poly Rock pack») with its relief map.
        if(type==='wild_rock')texture('models/rock-normal.webp').then(n=>{n.colorSpace=THREE.NoColorSpace;n.needsUpdate=true;mesh.material.normalMap=n;mesh.material.alphaTest=0;mesh.material.color.setScalar(1.45);mesh.material.needsUpdate=true;});
        templates.set(type,mesh);
        const isTree=type.startsWith('forest_');
        model.computeBoundingBox();
        const positions=model.getAttribute('position'),bottom=model.boundingBox.min.y;
        if(type!=='wild_rock'){
            const flex=isTree?'.27*smoothstep(2.,9.,position.y)':'.16*pow(max(0.,position.y-('+bottom.toFixed(5)+')),2.)';
            mesh.material.alphaToCoverage=leafCoverage;
            mesh.material.customProgramCacheKey=()=>'contact-wind:'+type+flex+leafCoverage;
            mesh.material.onBeforeCompile=shader=>{
                fieldWind.bend(shader,flex,false);
                shader.uniforms.windTime=breeze;shader.uniforms.walker=walker;shader.uniforms.treeBump=treeBump;
                const touch=isTree
                    ?'{vec2 off=instanceMatrix[3].xz-treeBump.xy;float age=windTime-treeBump.z;if(dot(off,off)<.04&&age>0.&&age<2.5){float k=treeBump.w*exp(-2.2*age)*sin(age*13.);transformed.x+=crown*k*.5;transformed.z+=crown*k*.3;}}'
                    :'{vec2 away=instanceMatrix[3].xz-walker.xz;float d=length(away);float near=1.-smoothstep(.15,1.05,d);if(near>0.){vec2 dir=away/max(d,.05);transformed.xz+=dir*crown*near*.38;transformed.y-=crown*near*.12;}}';
                const sway=isTree?'float crown=smoothstep(2.,9.,position.y);':'float crown=smoothstep(0.,.9,position.y);';
                shader.vertexShader='uniform float windTime;uniform vec3 walker;uniform vec4 treeBump;varying float leafHeight;varying vec3 leafTint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
                    '#include <begin_vertex>\n'+sway+touch+'\nleafHeight=crown;float seed=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);leafTint=mix(vec3(.83,1.,1.14),vec3(1.06,1.02,.92),seed);');
                shader.fragmentShader='varying float leafHeight;varying vec3 leafTint;\n'+shader.fragmentShader
                    .replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb*=leafTint*mix(.62,1.08,leafHeight);')
                    .replace('#include <opaque_fragment>','outgoingLight+=diffuseColor.rgb*vec3(.16,.21,.18)*leafHeight;\n#include <opaque_fragment>');
                if(!isTree){
                    // Two-sided plants keep the upward light on their backs without
                    // duplicating every face or changing the wind deformation.
                    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
                        '#include <normal_fragment_begin>\nnormal*=faceDirection;');
                }else{
                    // Light through thin leaves warms the shaded side of the crown.
                    shader.uniforms.sunView=sunView;
                    shader.fragmentShader='uniform vec3 sunView;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
                        float backLight=max(0.,-dot(normal,sunView));
                        float through=smoothstep(-.4,.85,-dot(normalize(vViewPosition),sunView));
                        outgoingLight+=diffuseColor.rgb*vec3(.47,.36,.13)*leafHeight*backLight*(.42+through);
                        #include <opaque_fragment>
                    `);
                    // Project the foreground onto a plane through the resident. Fixed
                    // screen-space dithering leaves depth testing and sun shadows intact.
                    shader.uniforms.sightTarget=sightTarget;
                    shader.fragmentShader='uniform vec3 sightTarget;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
                        #include <alphatest_fragment>
                        float ahead=sightTarget.z-vViewPosition.z;
                        if(ahead>.08){
                            float ratio=sightTarget.z/max(.1,vViewPosition.z);
                            vec2 delta=vViewPosition.xy*ratio-sightTarget.xy;
                            delta.y*=.72;
                            float width=1.+.18*smoothstep(1.,4.,ratio);
                            float clearView=(1.-smoothstep(.97,1.54,length(delta)/width))*smoothstep(.08,.65,ahead);
                            float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
                            if(noise<clearView)discard;
                        }
                    `);
                }
                if(leafCoverage){
                    // Keep cutouts in the opaque pass. Three r160 resets the
                    // output alpha to one there, so restore it after the chunk.
                    shader.fragmentShader=shader.fragmentShader
                        .replace('#include <alphatest_fragment>',`
                            float penumbra=clamp(.55*fwidth(diffuseColor.a),.035,.36);
                            float leafMask=smoothstep(alphaTest-penumbra,alphaTest+penumbra,diffuseColor.a);
                            if(leafMask<=0.)discard;`)
                        .replace('#include <opaque_fragment>','#include <opaque_fragment>\ngl_FragColor.a=leafMask;');
                }
                // A picked bilberry bush shows the next row of the plant atlas: the same bush without berries.
                if(type==='wild_berry')shader.vertexShader='attribute float picked;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv.y-=picked*'+(1/6).toFixed(6)+';');
            };
        }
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
        if(isTree){mesh.userData.trunks=entries;treeMeshes.push(mesh);}
        scene.add(mesh);
    }));
    
    const outsideMaterial=new THREE.MeshLambertMaterial({map:land.material.map});
    const [forestFloor,forestPath]=await Promise.all([fullTerrain?texture('models/ground-forest.webp'):null,texture('models/ground-dirt.webp')]);
    if(forestFloor)photos.prepare(forestFloor);
    wildFloor.value=forestFloor;
    // The dense forest (frontier.js grove and trails): leaf litter under the trees and
    // earth footpaths, computed from the same curves that keep trees off the paths.
    const g=field.grove;
    const trailDistanceShader=`
            float pz=soilXZ.y,px=soilXZ.x,trail=1e3;
${field.trails.map(t=>{const u=t.along==='z'?'pz':'px',v=t.along==='z'?'px':'pz',n=x=>x.toFixed(3);
    return `            if(${u}>${n(t.from)}&&${u}<${n(t.to)})trail=min(trail,abs(${v}-(${n(t.c)}+${n(t.a1)}*sin(${u}*${n(t.f1)}+${n(t.p1)})+${n(t.a2)}*sin(${u}*${n(t.f2)}+${n(t.p2)})))/length(vec2(1.,${n(t.a1*t.f1)}*cos(${u}*${n(t.f1)}+${n(t.p1)})+${n(t.a2*t.f2)}*cos(${u}*${n(t.f2)}+${n(t.p2)}))));`;}).join('\n')}
`;
    const groveMaskShader=`
            float gd=length((soilXZ-vec2(${g.cx}.,${g.cz}.))/vec2(${g.rx}.,${g.rz}.))+.10*sin(soilXZ.x*.21+soilXZ.y*.13)+.07*sin(soilXZ.y*.31-soilXZ.x*.17);
            float grove=1.-smoothstep(.82,1.,gd);
            // «Грибная гора» (frontier.js mushroomMount): лесная подстилка на склонах до границы леса.
            float mountD=length(soilXZ-vec2(${field.mushroomMount.x}.,${field.mushroomMount.z}.))/${field.mushroomMount.r}.+.06*sin(soilXZ.x*.23+soilXZ.y*.17);
            grove=max(grove,.8*(1.-smoothstep(.74,.96,mountD))*(1.-smoothstep(35.,39.,terrainPoint.y)));
`;
    const groveShader=`
${groveMaskShader}

${trailDistanceShader}
            // The widest possible path edge is 1.30 metres. Skip both
            // path photographs and the verge noise over the rest of the forest.
            if(grove>.001||trail<1.31){
                float litterMix=smoothstep(.3,.7,texture2D(soilDetail,soilXZ*.05+.7).r);
                if(grove>.001){
                    vec3 litter=mix(terrainPhoto(forestFloor,soilXZ*.33),terrainPhoto(forestFloor,vec2(-soilXZ.y,soilXZ.x)*.23+.4),litterMix);
                    litter*=mix(.82,1.1,smoothstep(.3,.7,texture2D(soilDetail,soilXZ*.11+.2).r));
                    groundColor=mix(groundColor,litter*vec3(.70,.84,.58),grove*mix(.45,.8,litterMix)*(1.-stone));
                }
                if(trail<1.31){
                    float edge=.74+.48*texture2D(soilDetail,soilXZ*.21).r+.16*(texture2D(soilDetail,soilXZ*1.6).r-.5);
                    float path=1.-smoothstep(edge*.75,edge,trail);
                    vec3 pathDirt=mix(terrainPhoto(paint_dirt,soilXZ*.4),terrainPhoto(paint_dirt,vec2(soilXZ.y,-soilXZ.x)*.27+.3),litterMix);
                    pathDirt=trailSurface(pathDirt,soilXZ,path,litterMix,1.-path);
                    groundColor=mix(groundColor,pathDirt*1.08,path*.9*(1.-stone));
                }
            }`;
    outsideMaterial.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,{soilDetail:{value:grain},
            sandAtlas:{value:sandAtlas},sandMask:{value:sandMask},forestFloor:{value:forestFloor},paint_dirt:{value:forestPath}});
        paint.applyLawn(shader);
        shader.vertexShader='varying vec3 terrainPoint;varying float incline,cliffSide;\n'+shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\nterrainPoint=position;incline=1.-normal.y;cliffSide=smoothstep(-.24,.24,abs(normal.x)-abs(normal.z));');
        shader.fragmentShader=trailSurfaceShader+riverSandShader+cliffShader+'uniform sampler2D forestFloor,paint_dirt;const vec3 meadowMean=vec3(.157,.261,.072);varying vec3 terrainPoint;varying float incline,cliffSide;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
            vec2 soilXZ=terrainPoint.xz;
            vec2 valleyUV=(soilXZ-vec2(${vx0},${vz0}))/vec2(${valley.width-1}.0,${valley.depth-1}.0);
            float turfMask,reliefWeight;
${wildGroundShader()}
${paint.lawnShader}
            float turf=green*reliefWeight;
${groundDetailShader.replace('grit*.62','grit*.30')}
        `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
            vec2 meadowSlope=(lawnRelief.rg*2.-1.)*turf*.85;
            normal=normalize(normal+(viewMatrix*vec4(meadowSlope.x,0.,meadowSlope.y,0.)).xyz);
        `);
        rainSoil.apply(shader,false);
    };
    light.applyTerrain(outsideMaterial);
    const checkTerrain=guardTerrain(renderer,[land.material,outsideMaterial],sun.castShadow,
        compactTerrain(THREE,{valley,world,paint,dirt:forestPath,sandAtlas,sandMask,bedMap,overlay,
            wet:earth.soilWet,wetFocus:rainSoil.focus,trailDistanceShader,groveMaskShader,shade:!sun.castShadow&&light.shadeTerrain,level:riverLevel}));
    const wilderness=frontierScene(field,scene,mobile,templates,null,outsideMaterial,earth,treeMeshes,treeSlots,water.material);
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
    function lawnDensity(x,z){
        let lawn=1;
        if(field.home(x,z)){
            if(earth.foundationAt(x,z)||earth.stairAt(x,z))return 0;
            lawn=homeLawn(x,z)*Math.max(0,1-paint.cover(x,z)*3);
            if(lawn<=0)return 0;
        }else if(typeof cityPlan!=='undefined'&&cityPlan.paved(x,z))return 0;
        if(typeof litterDumpClear==='function'&&litterDumpClear(x,z))return 0;
        const y=ground(x,z);
        if(y<riverLevel+.3||y>36)return 0;
        // Thin the meadow into sparse fringe tufts before it reaches bare sand.
        const grassEdge=clamp((sandMargin(x,z,y)-.15)/.8,0,1);
        lawn*=grassEdge*grassEdge*(3-2*grassEdge);
        if(!lawn)return 0;
        const slope=Math.hypot(ground(x+1,z)-ground(x-1,z),ground(x,z+1)-ground(x,z-1))/2;
        if(slope>.9)return 0;
        const trail=field.trailDistance(x,z);
        if(trail<1)return 0;
        return lawn*(trail<1.8?.35:.9)*(1-.3*field.groveMask(x,z))*(1-Math.min(1,Math.max(0,(slope-.55)/.35)));
    }
    const grassModes=new Map();
    function grassFor(economy){
        if(!grassModes.has(economy)){
            const blades=createGrassBlades(THREE,{scene,mobile,ground,walker,light:economy,allow:lawnDensity,pressed:earth.pressedGrass});
            blades.mesh.userData.skipSunCast=true;
            light.applyTerrain(blades.mesh.material);
            grassModes.set(economy,blades);
        }
        return grassModes.get(economy);
    }
    let grassBlades=grassFor(graphics.economy),grassRevision='';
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
    const scatter=createGroundScatter(THREE,scene,ground,scatterSurface(earth,field,homeLawn,riverLevel,
        (x,z)=>globalThis.fishingPiers?.deckAt(x,z)!=null||cityPlan.paved(x,z)||cityPlan.deck?.(x,z)!=null||
            (typeof litterDumpClear==='function'&&litterDumpClear(x,z))),grain,shadowMap);
    light.applyTerrain(scatter.mesh.material);
    const shadePlane=new THREE.PlaneGeometry(1,1);
    const actorShadows=[];
    const shadeAxis=new THREE.Vector3(0,0,1);
    const heights={resident:1.76,horse:1.85,wolf:.86,husky:.66,stag:2.2,deer:1.43,fox:.57,bear:1.25};
    // Реалистичные модели со Sketchfab (авторы в models/CREDITS.md); остальные звери пока Quaternius.
    const animalModels={stag:'elk',bear:'bear',horse:'horse-real'};
    async function spawn(type){
        const actor=await loadForestActor(type,heights[type],type==='resident'?chosen:animalModels[type]||type,type==='resident'&&typeof PersonLook!=='undefined'?PersonLook.mine():null);
        const shadow=new THREE.Mesh(shadePlane,shadeMaterial);
        const size=type==='fox'?.85:['deer','horse','stag','bear'].includes(type)?1.8:1;
        shadow.scale.set(size,size*1.2,1);
        actorShadows.push({body:actor.body,shadow});scene.add(actor.body,shadow);
        return actor;
    }

    const wildlife=createWildlife(world),animals=wildlife.animals;
    stage.textContent='Загружаем персонажа…';
    // Only the resident is needed to start playing; animals arrive in the background.
    const person=await spawn('resident');
    const resident=person.body;
    const poseShade=mobile?mobilePoseShade(THREE,person,sun):null;
    // remember what the resident is doing so other players can see the same motion
    let selfAnim='idle',selfRate=24;
    {const play=person.play.bind(person);person.play=(mood,...args)=>{selfAnim=mood;selfRate=args[0];return play(mood,...args);};}
    resident.rotation.order='YXZ';
    // Живой слой героя: эмоции зовут через AnimLayers.emote(...), взгляд ищем ниже в кадре.
    if(typeof AnimLayers!=='undefined')AnimLayers.hero=person.life;
    // Объятия и «за руку» из семей: повернуться к партнёру и сыграть движение.
    addEventListener('riverside:hug',e=>{
        const d=e.detail||{};
        if(Number.isFinite(d.x)&&Number.isFinite(d.z))resident.rotation.y=Math.atan2(d.x-resident.position.x,d.z-resident.position.z)+Math.PI;
        person.gesture?.(d.kind==='hand'?'hand':'hug');
    });
    const lookPoint=new THREE.Vector3();let lookTimer=0,lookFound=false;
    // Каждые 0.3 с ищем, на кого посмотреть: другой игрок ближе 7 м или зверь ближе 6 м.
    function findLook(p){
        let best=Infinity;lookFound=false;
        for(const o of (window.riversidePeople?.()||[])){
            const d=Math.hypot(o.x-p.x,o.z-p.z);
            if(d<7&&d<best){best=d;lookPoint.set(o.x,floor(o.x,o.z)+1.55,o.z);lookFound=true;}
        }
        for(const a of animals){
            if(!a.actor||a.sleeping)continue;
            const d=Math.hypot(a.x-p.x,a.z-p.z);
            if(d<6&&d+1.5<best){best=d+1.5;lookPoint.set(a.x,floor(a.x,a.z)+.7,a.z);lookFound=true;}
        }
    }
    const joints=person.joints;
    const [swimLine,restLine]={resident:[1.02,1.41],mark:[1.10,1.42],lina:[1.12,1.43],ilya:[1.12,1.45]}[chosen];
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
    const followCamera=chaseCamera(),clearRidge=ridgeCamera(ground);
    const keys=new Set(), ray=new THREE.Raycaster();
    const motionState=residentMotion();
    const fishing=fishingTrip(world,earth,()=>resident.position,p=>{
        target=p?new THREE.Vector3(p.x,ground(p.x,p.z),p.z):null;if(!p)motionState.stop();hint.hidden=true;
    },person.react,()=>garden.showPage('tools'));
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
    },()=>fishing.interrupt(),overlay,barkRadius);
    const life=lifeHud(earth,garden,p=>{
        fishing.interrupt();target=new THREE.Vector3(p.x,ground(p.x,p.z),p.z);
    },person.react);
    createQuests(earth,{showPage:p=>garden.showPage(p)});
    globalThis.Mood?.start(earth,{hero:ResidentChoice.selected,react:person.react});
    const berries=templates.has('wild_berry')?createWildBerries(THREE,{mesh:templates.get('wild_berry'),entries:groups.get('wild_berry'),earth,
        walkTo:p=>{fishing.interrupt();target=p?new THREE.Vector3(p.x,ground(p.x,p.z),p.z):null;if(!p)motionState.stop();},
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
    let headHeight=0;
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
    const roofs=createRoofs(THREE,scene,earth);
    const furniture=createFurniture(THREE,scene,{earth,cottage,floorAt:(x,z)=>earth.foundationAt(x,z)?.deck??floor(x,z),
        menu:document.querySelector('#landscape-menu'),closeCatalog:()=>garden.closeCatalog(),openBuild:()=>garden.showPage('building'),
        message:t=>{hint.textContent=t;hint.hidden=!t;}});
    // Меню действий у мебели: сесть, поспать, смотреть ТВ… (object-acts.js)
    const acts=createObjectActs(THREE,{scene,furniture,earth,collision,person,resident,camera,hero:()=>ResidentChoice.selected,
        floorAt:floor,
        walkTo:p=>{fishing.interrupt();garden.cancel();berries.cancel();target=p?new THREE.Vector3(p.x,ground(p.x,p.z),p.z):null;if(!p)motionState.stop();return target;},
        currentTarget:()=>target,message:t=>{hint.textContent=t;hint.hidden=!t;},react:person.react});
    globalThis.objectActs=acts;   // полив из меню грядки (life-hud.js)
    // Велосипед и самокат (ride.js): купить в «Транспорте».
    const softPrints=createSoftPrints(THREE,scene,{earth,ground,field,water:riverLevel,sandMargin,homeLawn});
    const ride=createRide(THREE,{resident,person,earth,field,stop:motionState.stop,message:t=>{hint.textContent=t;hint.hidden=!t;},closeCatalog:()=>garden.closeCatalog()});
    globalThis.walkRide=ride;
    const flowers=templates.has('wild_flowers')?createFlowerPicking(THREE,{mesh:templates.get('wild_flowers'),entries:groups.get('wild_flowers'),earth,acts,
        message:t=>{hint.textContent=t;hint.hidden=!t;},react:person.react}):{tap:()=>false,update(){}};
    // Фруктовые деревья: посадить саженец, поливать, трясти (plant-life.js).
    const orchard=createOrchard(THREE,{scene,template:templates.get('forest_oak'),ground,earth,acts,collision,
        bump:(x,z)=>treeBump.value.set(x,z,elapsed,.35),message:t=>{hint.textContent=t;hint.hidden=!t;},react:person.react,openMenu:acts.menuAt});
    globalThis.orchard=orchard;
    const visit=createAnimalVisit({
        position:()=>resident.position,current:()=>target,
        prepare(){garden.resumeWalk();fishing.interrupt();acts.cancel();berries.cancel();litter.cancel();mushrooms.cancel();},
        walk(x,z){return target=new THREE.Vector3(x,ground(x,z),z);},
        stop(){target=null;motionState.stop();},
        free:(x,z)=>collision.free(x,z)&&floor(x,z)>riverLevel-.12,
        message:t=>{hint.textContent=t;hint.hidden=false;}
    });
    const farm=createFarm(THREE,scene,{earth,ground,visit,closeCatalog:()=>garden.closeCatalog(),
        message:t=>{hint.textContent=t;hint.hidden=!t;}});
    // Домашние питомцы: кошка и собака живут в доме (pets.js).
    const pets=typeof createPets==='function'?createPets(THREE,scene,{earth,floor,furniture,visit,
        get collision(){return collision;},message:t=>{hint.textContent=t;hint.hidden=!t;},hero:()=>resident.position}):null;
    // The «Предметы» button doubles as «Готово» while furniture or paint panels are open.
    const designButton=document.querySelector('#design'),panelOpen=()=>furnitureOpen()||decor.active;
    const furnitureOpen=()=>furniture.active||!document.querySelector('#furn-shelf')?.hidden;
    let panelWasOpen=false;
    function syncPanelButton(){
        const open=panelOpen();
        if(open)designButton.textContent='Готово';
        else if(panelWasOpen&&document.querySelector('#landscape-menu').hidden&&document.querySelector('#build-bar')?.hidden!==false)designButton.textContent='Предметы';
        panelWasOpen=open;
    }
    designButton.addEventListener('click',e=>{
        if(!panelOpen())return;
        e.stopImmediatePropagation();furniture.exit();decor.stop();syncPanelButton();
    },true);
    document.addEventListener('keydown',e=>{
        if(e.key==='Escape'&&panelOpen()){e.preventDefault();e.stopImmediatePropagation();furniture.exit();decor.stop();syncPanelButton();}
    },true);
    // The construction preview is manual. Walking opens just the occupied house.
    globalThis.loweredWalls=new Set();
    let closedView=false,wallSignature='';
    const wallButton=document.createElement('button');
    wallButton.id='wall-view';wallButton.type='button';wallButton.hidden=true;
    document.body.append(wallButton);
    function previewRoom(closed){
        closedView=closed;
        wallButton.textContent=closed?'Закрытая комната':'Открытая комната';
        wallButton.title=closed?'Показать интерьер':'Показать фасад и установленную крышу';
        wallButton.setAttribute('aria-pressed',String(closed));
    }
    previewRoom(false);
    wallButton.onclick=()=>previewRoom(!closedView);
    document.addEventListener('room-preview',e=>previewRoom(e.detail));
    // Камера стройки (12.12.2026, «чтобы было удобно»):
    //  кнопки справа — ⟲ ⟳ повернуть на 45°, угол (сбоку → под углом → сверху), ⌂ к дому, ✋ двигать пальцем;
    //  компьютер — правая кнопка мыши крутит и наклоняет, средняя (или пробел + левая) двигает,
    //  колесо приближает к курсору, WASD/стрелки двигают камеру, Q/E поворачивают, R — угол, H — к дому;
    //  телефон/планшет — двумя пальцами двигать, щипок — приблизить, поворот пальцев — повернуть.
    //  Всё плавное: камера доезжает до цели, а не прыгает. Низ экрана, закрытый меню, не считается —
    //  дом виден над меню (сдвиг кадра, setViewOffset).
    let yawGoal=null,camPan=false,pitchGoal=null,focusGoal=null,spaceHeld=false;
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
    const foldCamera=document.createElement('button');
    foldCamera.type='button';foldCamera.id='fold-camera';
    function expandCamera(open){
        foldCamera.setAttribute('aria-expanded',String(open));
        foldCamera.textContent=open?'Камера ▴':'Камера ▾';
    }
    foldCamera.onclick=()=>{
        const open=foldCamera.getAttribute('aria-expanded')!=='true';
        if(!open&&camPan)camPanel.querySelector('[data-cam=pan]').click();
        expandCamera(open);
    };
    expandCamera(false);
    camPanel.prepend(foldCamera);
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
      @media (max-height:460px){#build-camera button{min-height:36px}#build-camera .bc-wide{min-height:40px}#build-camera .bc-wide span{display:none}}`;
    document.head.append(camCss);
    function paintCamPanel(){
        const [k,,label]=camAngles[camAngle];
        camPanel.querySelector('[data-cam=top]').innerHTML=`<span style="display:flex;align-items:center;gap:5px">${camIcon[k]}<span>${label}</span></span><span class="bc-dots">${camAngles.map((_,i)=>`<i class="${i===camAngle?'on':''}"></i>`).join('')}</span>`;
        camPanel.querySelector('[data-cam=pan]').setAttribute('aria-pressed',String(camPan));
    }
    function setCamAngle(i){camAngle=(i+camAngles.length)%camAngles.length;pitchGoal=camAngles[camAngle][1];paintCamPanel();}
    function camHome(){const site=buildSite(resident.position);focusGoal=site.center;buildZoom=site.zoom;}
    camPanel.onclick=e=>{
        const k=e.target.closest('button')?.dataset.cam;if(!k)return;
        if(k==='left'||k==='right'){const step=Math.PI/4*(k==='left'?-1:1);yawGoal=(yawGoal??yaw)+step;}
        if(k==='top')setCamAngle(camAngle+1);
        if(k==='home')camHome();
        if(k==='pan'){camPan=!camPan;hint.textContent=camPan?'Двигай камеру одним пальцем. Нажми ✋ ещё раз, чтобы снова строить.':'Можно строить.';hint.hidden=false;}
        paintCamPanel();
    };
    const typing=e=>e.target.closest?.('input,textarea,select,[contenteditable=true]');
    window.addEventListener('keydown',e=>{
        if(e.code==='Space'&&!typing(e)&&!camPanel.hidden){spaceHeld=true;if(e.target===document.body)e.preventDefault();}
        if(camPanel.hidden||typing(e)||e.ctrlKey||e.metaKey||e.altKey)return;
        if(e.code==='KeyQ')yawGoal=(yawGoal??yaw)-Math.PI/4;
        if(e.code==='KeyE')yawGoal=(yawGoal??yaw)+Math.PI/4;
        if(e.code==='KeyR')setCamAngle(camAngle+1);
        if(e.code==='KeyH')camHome();
    });
    window.addEventListener('keyup',e=>{if(e.code==='Space')spaceHeld=false;});
    window.addEventListener('blur',()=>{spaceHeld=false;});
    // Сколько пикселей снизу закрыто панелями стройки — на столько поднимаем картинку (наполовину).
    let viewShift=0,keptCover=0;
    function bottomCover(){
        let top=innerHeight;
        for(const id of ['bm','build-bar','furn-bar','decor-bar']){
            const el=document.getElementById(id);if(!el||el.hidden||el.classList.contains('bm-leaving'))continue;
            const r=el.getBoundingClientRect();if(r.height&&r.width>innerWidth*.3&&r.top>innerHeight*.35)top=Math.min(top,r.top);
        }
        return Math.max(0,innerHeight-top);
    }
    function updateBuildCamera(dt){
        if(!freeCam&&!camPanel.hidden)expandCamera(false);
        camPanel.hidden=!freeCam;
        // сдвиг запоминаем по раскрытому меню и держим всю стройку — дом не прыгает, когда меню сворачивается
        const cover=bottomCover();if(cover>keptCover||!document.getElementById('bm')?.hidden)keptCover=cover;
        if(!freeCam)keptCover=0;
        const want=freeCam?Math.min(keptCover*.5,innerHeight*.22):0;
        viewShift+=(want-viewShift)*(-Math.expm1(-dt*7));if(Math.abs(want-viewShift)<.5)viewShift=want;
        const w=host.clientWidth,h=Math.max(1,host.clientHeight);
        if(viewShift>.5)camera.setViewOffset(w,h,0,Math.round(viewShift),w,h);
        else if(camera.view?.enabled)camera.clearViewOffset();
        if(!freeCam){if(camPan||camAngle!==1){camPan=false;camAngle=1;paintCamPanel();}yawGoal=null;pitchGoal=null;focusGoal=null;return;}
        if(yawGoal!==null){const k=-Math.expm1(-dt*8);yaw+=(yawGoal-yaw)*k;if(Math.abs(yawGoal-yaw)<.002){yaw=yawGoal;yawGoal=null;}}
        if(pitchGoal!==null){const k=-Math.expm1(-dt*7);pitch+=(pitchGoal-pitch)*k;if(Math.abs(pitchGoal-pitch)<.002){pitch=pitchGoal;pitchGoal=null;}}
        if(focusGoal){const k=-Math.expm1(-dt*6);camFocus.x+=(focusGoal.x-camFocus.x)*k;camFocus.z+=(focusGoal.z-camFocus.z)*k;camFocus.y=floor(camFocus.x,camFocus.z);
            if(Math.hypot(focusGoal.x-camFocus.x,focusGoal.z-camFocus.z)<.02)focusGoal=null;}
        // WASD и стрелки двигают камеру (житель в стройке стоит)
        if(!document.activeElement?.closest?.('input,textarea,select')){
            const fw=Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
            const rt=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
            if(fw||rt){
                focusGoal=null;const v=dt*(5+4*buildZoom)*(keys.has('ShiftLeft')||keys.has('ShiftRight')?2:1),sy=Math.sin(yaw),cy=Math.cos(yaw);
                camFocus.x=clamp(camFocus.x+(sy*fw-cy*rt)*v,-field.limit,field.limit);
                camFocus.z=clamp(camFocus.z+(cy*fw+sy*rt)*v,-field.limit,field.limit);
                camFocus.y=floor(camFocus.x,camFocus.z);
            }
        }
    }
    paintCamPanel();
    const levels=cottageLevels(earth),levelBar=document.createElement('div');
    levelBar.id='house-levels';levelBar.hidden=true;
    levelBar.setAttribute('role','group');levelBar.setAttribute('aria-label','Этажи дома');
    document.body.append(levelBar);
    let level=null,shownCount=0,shownIndex=-1;
    const roomFocus=new THREE.Vector3();
    let returningToPlayer=false;
    levelBar.onclick=event=>{
        const button=event.target.closest('button');
        if(!button)return;
        previewRoom(false);
        const index=Number(button.dataset.index);
        const focus=levels.choose(levels.focus?.index===index?-1:index,resident.position);
        if(focus&&freeCam)focusGoal=new THREE.Vector3(focus.x,focus.y,focus.z);
    };
    function floorView(p,disabled){
        const next=levels.update(freeCam?camFocus:p,freeCam,disabled||closedView);
        const count=levels.nearby?.length||0;
        if(shownCount!==count){
            levelBar.replaceChildren();shownCount=count;shownIndex=-2;
            for(let i=0;i<count;i++){
                const button=document.createElement('button');
                button.type='button';button.dataset.index=i;
                button.textContent=(i+1)+' этаж';
                levelBar.append(button);
            }
            levelBar.hidden=!count;
        }
        const index=next?.index??-1;
        if(shownIndex!==index){
            for(const button of levelBar.children)
                button.setAttribute('aria-pressed',String(Number(button.dataset.index)===index));
            shownIndex=index;
        }
        if(levelBar.classList.contains('editing')!==freeCam)levelBar.classList.toggle('editing',freeCam);
        level=next;
    }
    function updateWallView(){
        const building=document.getElementById('build-bar')?.hidden===false;
        const unavailable=!building||!earth.walls.size;
        if(wallButton.hidden!==unavailable)wallButton.hidden=unavailable;
        if(unavailable&&closedView)previewRoom(false);
        const preview=building||furniture.active||decor.active;
        const inside=roofs.update(!preview||closedView||!!level,preview?null:resident.position,level);
        const low=globalThis.loweredWalls;low.clear();
        if(inside||(preview&&!closedView))for(const [key,w] of earth.walls){
            // lower a wall when the camera is on its outer side and a floor lies behind it
            const alongX=w.axis==='x',plane=alongX?w.z-.5:w.x-.5,cam=alongX?camera.position.z:camera.position.x;
            const side=cam>plane?-1:0;   // cell index on the far side
            const far=alongX?earth.foundationAt(w.x,w.z+side):earth.foundationAt(w.x+side,w.z);
            if(far&&(!inside||inside.has(far))&&Math.abs(far.deck-w.deck)<.01)low.add(key);
        }
        const signature=closedView+':'+[...low].join('|');
        const changed=cottage.setLevel(level);
        if(!changed&&signature!==wallSignature)cottage.refreshWalls();
        wallSignature=signature;
    }
    const net=createNet(THREE,scene,{earth,cottage,furniture,floor,
        loadResident:async(model,look)=>{const actor=await loadForestActor('resident',heights.resident,model,look);scene.add(actor.body);return actor;},
        look:()=>{const l=typeof PersonLook!=='undefined'&&PersonLook.mine();return l&&l.base===chosen?l:null;},
        names:{resident:'Алёна',mark:'Марк',lina:'Лина',ilya:'Илья'},
        self:()=>({x:resident.position.x,y:resident.position.y,z:resident.position.z,yaw:resident.rotation.y,anim:selfAnim,rate:selfRate,model:chosen})});
    // Семьи и дети (family.js): дети живут у кроватки, ходят по дому и сами выбирают, чем заняться.
    const family=typeof createFamily==='function'?createFamily(THREE,scene,{earth,floor,collision,heights,
        player:()=>({x:resident.position.x,z:resident.position.z,yaw:resident.rotation.y})}):null;
    const decor=createDecor(THREE,{earth,cottage,menu:document.querySelector('#landscape-menu'),closeCatalog:()=>garden.closeCatalog(),
        message:t=>{hint.textContent=t;hint.hidden=!t;}});let landscapeRevision=-1;
    const updateBuiltGrid=overlay.builtGrid(scene,earth,ground);
    const updateBank=createBankFoliage(THREE,scene,bankPlantPatch(world,earth,ground,wilderness.chunks),shadeMaterial,ground,sun);
    const updateClumps=createTurnedSoil(THREE,scene,earth,ground);
    const plants=createGardenPlants(THREE,scene,world,ground,earth);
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

    let buoySpeed=0,floatSpeed=0,lastCast=null,lastStroke=-1,lastBite=false;
    // Свой участок (homestead.js): игрок появляется на площадке своего участка.
    const homestead=createHomestead({world});globalThis.Homestead=homestead;
    function reset() {
        levels.choose(-1,resident.position);
        acts.resetRest();
        buoySpeed=floatSpeed=0;garden.cancel();motionState.stop();fishing.reset();
        const home=homestead.spawn()||{x:-4,z:36};
        resident.position.set(home.x,ground(home.x,home.z),home.z); resident.rotation.y=Math.PI-1.17;
        yaw=-1.17;pitch=.58;zoomScale=1;viewBlend=0;followDistance=11.5;focusHeight=null;followCamera.pause();target=null;
    }
    reset(); document.querySelector('#center').onclick=reset;
    // Переодевание в шкафу: игра открывает редактор, а после «Готово» житель возвращается на то же место.
    globalThis.openWardrobe=()=>{
        try{sessionStorage.setItem('riverside.return',JSON.stringify({x:resident.position.x,y:resident.position.y,z:resident.position.z,r:resident.rotation.y}));}catch{}
        location.href='people.html'+location.search;
    };
    try{
        const back=JSON.parse(sessionStorage.getItem('riverside.return')||'null');sessionStorage.removeItem('riverside.return');
        if(back&&[back.x,back.y,back.z,back.r].every(Number.isFinite)){resident.position.set(back.x,back.y,back.z);resident.rotation.y=back.r;}
    }catch{}
    bindFrontierAtlas(world,()=>resident.position,(x,z)=>{
        garden.resumeWalk();reset();resident.position.set(x,ground(x,z),z);wilderness.update(x,z);
        if(x===63&&z===-55){yaw=1.66;pitch=.44;followCamera.pause();}
    });
    createDistrictMap({field:world.frontier,position:()=>resident.position,people:()=>net.people||[],
        travel:(x,z)=>{
            // «Липовая аллея» на карте — это долина с участками: идём к своему.
            if(x===-4&&z===36){const h=homestead.spawn();if(h){x=h.x;z=h.z;}}
            garden.resumeWalk();reset();resident.position.set(x,ground(x,z),z);wilderness.update(x,z);}});
    const homePicker=createHomePicker(THREE,scene,{homestead,world,ground,friendIds:()=>net.friendIds,
        message:t=>{hint.textContent=t;hint.hidden=!t;},
        go:(x,z)=>{garden.resumeWalk();reset();resident.position.set(x,ground(x,z),z);wilderness.update(x,z);}});
    const city=createCity(THREE,scene,{ground,mobile,plants:templates,light});
    // Покупка земли у дома и участки под бизнес (land.js).
    const estate=createLand(THREE,scene,{earth,ground,world,message:t=>{hint.textContent=t;hint.hidden=!t;}});
    globalThis.walkEstate=estate;   // для проверки
    const oddJobs=createOddJobs(city,earth,{message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a)});
    // Городские службы: больница и скорая, полиция, пожарные (services.js, clinic.js).
    const services=createServices(THREE,scene,{city,earth,ground,message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a)});
    const clinic=createClinic(services,{city,earth,message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a)});
    const police=createPolice(services,{city,earth,message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a)});
    const appliances=createAppliances(services,{scene,furniture,earth,message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a)});
    globalThis.cityServices={services,clinic,police,appliances};   // для проверки и для других частей игры
    // Мусор у дорог и в лесу, урны города и свалка за городом (litter.js).
    const litter=createLitter(THREE,scene,{earth,ground,field,city,collision,
        walkTo:p=>{fishing.interrupt();target=p?new THREE.Vector3(p.x,ground(p.x,p.z),p.z):null;if(!p)motionState.stop();},
        message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a)});
    // Грибы на «Грибной горе» (mushrooms.js).
    const mushrooms=createMushrooms(THREE,scene,{field,earth,
        walkTo:p=>{fishing.interrupt();target=p?new THREE.Vector3(p.x,ground(p.x,p.z),p.z):null;if(!p)motionState.stop();},
        message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a)});
    globalThis.walkMushrooms=mushrooms;   // для проверки
    // Трактор и прицеп: покупка у «Сельхозтехника», езда, вывоз мусора на свалку (tractor.js).
    const tractor=createTractor(THREE,scene,{ground,collision,litter,shadeMaterial,limit:field.limit,
        message:t=>{hint.textContent=t;hint.hidden=!t;},react:(...a)=>person.react(...a),
        coins:()=>earth.family.coins,pay:n=>earth.pay(n),earth,
        smash:(x,z,r,dx,dz)=>farm.smash(x,z,r,dx,dz)+(estate?.knock?.(x,z,r,dx,dz)?0:0)});
    tractor.walkTo=(x,z)=>{fishing.interrupt();return target=new THREE.Vector3(x,ground(x,z),z);};
    tractor.canBoard=()=>!ride.riding&&!acts.busy&&!garden.building&&!furniture.active&&!garden.action&&!globalThis.FishingGame?.open_;
    tractor.currentTarget=()=>target;
    document.getElementById('find-tractor').onclick=()=>{
        garden.closeCatalog();
        if(ride.riding||acts.busy){hint.textContent='Сначала закончи текущее дело';hint.hidden=false;return;}
        tractor.offer('tractor');
    };
    tractor.onExit=spot=>{
        if(!spot)return;
        const p=resident.position;p.set(spot.x,floor(spot.x,spot.z),spot.z);
        resident.rotation.set(0,resident.rotation.y,0);body.reset();motionState.stop();target=null;
    };
    globalThis.walkTractor=tractor;globalThis.walkLitter=litter;   // для проверки
    let driveCamHold=0;
    createEconomy(earth,{message:t=>{hint.textContent=t;hint.hidden=!t;}});
    // Звери не заходят в дома (даже в двери: держатся в стороне от фундамента) и
    // обходят всё твёрдое из общих столкновений (collision.js): мебель, курятник, забор,
    // дома и фонари города. Плюс стены и лавки участков-бизнесов.
    const moved=(p,x,z)=>Math.abs(p.x-x)>1e-4||Math.abs(p.z-z)>1e-4;
    wildlife.setObstacles({
        blocked(x,z,r){
            for(let k=-1;k<8;k++){
                const px=k<0?x:x+Math.cos(k*Math.PI/4)*r,pz=k<0?z:z+Math.sin(k*Math.PI/4)*r;
                if(earth.foundationAt(px,pz))return true;
            }
            return !collision.free(x,z,r*.8);
        },
        cross(x0,z0,x1,z1){
            return moved(earth.wallMove(x0,z0,x1,z1),x1,z1)||moved(farm.blockMove(x0,z0,x1,z1),x1,z1)||moved(estate.blockMove(x0,z0,x1,z1),x1,z1);
        }
    });
    const care=createAnimalCare({wildlife,earth,visit,message:t=>{hint.textContent=t;hint.hidden=!t;},
        point(a){
            const h=heights[a.type];
            return {x:a.x+Math.sin(a.yaw)*h*.15,y:floor(a.x,a.z)+h*.55,z:a.z+Math.cos(a.yaw)*h*.15,r:Math.max(.55,a.spec.body+.35)};
        }});
    // Кормушка для лесных зверей (wild-feeder.js) и рюкзак: звери, которые доверяют, приходят за угощением.
    const wildFeeder=typeof createWildFeeder==='function'?createWildFeeder(THREE,{furniture,wildlife,earth,message:t=>{hint.textContent=t;hint.hidden=!t;}}):null;
    wildlife.setPantry(id=>earth.quantity(id));
    const input=bindWalkStick(()=>{
        visit.cancel();target=null;
        if(garden.digging)garden.resumeWalk();else garden.cancel();
        fishing.interrupt();hint.hidden=true;
    },()=>{if(!ride.riding)motionState.stop();});
    const canvas=renderer.domElement;
    furniture.setFocus(()=>{
        const p=resident.position,c=freeCam?camFocus:buildSite(p).center;
        // Outside the house keep the first preview clear of the resident.
        if(!earth.foundationAt(c.x,c.z)&&Math.hypot(c.x-p.x,c.z-p.z)<1)
            return {x:c.x-2.2*Math.sin(yaw),z:c.z-2.2*Math.cos(yaw)};
        return c;
    });
    document.addEventListener('ui-mode',e=>{
        if(e.detail==='furniture'&&camPan){camPan=false;paintCamPanel();}
    });
    function fieldPoint(e,placing=false){
        const r=canvas.getBoundingClientRect();
        ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},camera);
        const terrainPoint=plotGroundPoint(ray.ray,world,land);
        const distance=terrainPoint?Math.hypot(terrainPoint.x-ray.ray.origin.x,
            ground(terrainPoint.x,terrainPoint.z)-ray.ray.origin.y,terrainPoint.z-ray.ray.origin.z):Infinity;
        const base=cottage.pickFoundation(ray,distance);
        if(placing&&furniture.targetsWall){
            const wall=cottage.pickWallRecord(ray,base?ray.ray.origin.distanceTo(base)+.01:distance);
            if(wall)return wall.point;
        }
        if(!placing&&garden.wallMode){
            const wall=cottage.pickWall(ray,base?ray.ray.origin.distanceTo(base)+.001:distance);
            if(wall)return wall;
        }
        if(!base&&terrainPoint&&level?.hidden.has(earth.foundationAt(terrainPoint.x,terrainPoint.z)))return null;
        if(base||terrainPoint)return base||terrainPoint;
        return ray.intersectObjects(wilderness.lands,false)[0]?.point||null;
    }
    const camFocus=new THREE.Vector3();
    let freeCam=false,buildZoom=1.7,walkPitch=pitch;
    // Режим разработчика: владелец строит город (city-editor.js).
    const cityDev=createCityEditor(THREE,scene,{city,camera,canvas,ground,renderer,message:t=>{hint.textContent=t;hint.hidden=!t;},
        rayAt:e=>{const r=canvas.getBoundingClientRect();ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},camera);return ray;}});
    // Centre of the foundations near the resident, with a zoom that fits them on screen.
    function buildSite(p){
        let n=0,sx=0,sz=0,minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
        for(const cell of earth.landscape.values()){
            if(cell.type!=='foundation'||Math.hypot(cell.x-p.x,cell.z-p.z)>45)continue;
            n++;sx+=cell.x;sz+=cell.z;minX=Math.min(minX,cell.x);maxX=Math.max(maxX,cell.x);minZ=Math.min(minZ,cell.z);maxZ=Math.max(maxZ,cell.z);
        }
        if(!n)return {center:new THREE.Vector3(p.x,p.y,p.z),zoom:1.7};
        const x=sx/n,z=sz/n,span=Math.max(maxX-minX,maxZ-minZ)+4;
        return {center:new THREE.Vector3(x,floor(x,z),z),zoom:clamp(span/7,1.3,3.4)};
    }
    function panBy(dx,dy){
        const k=18*buildZoom*Math.tan(camera.fov*Math.PI/360)/Math.max(1,canvas.clientHeight);
        const c=Math.cos(yaw),s=Math.sin(yaw);
        camFocus.x=clamp(camFocus.x+(dx*c+dy*s/Math.max(.3,Math.sin(pitch)))*k,-field.limit,field.limit);
        camFocus.z=clamp(camFocus.z+(-dx*s+dy*c/Math.max(.3,Math.sin(pitch)))*k,-field.limit,field.limit);
        camFocus.y=floor(camFocus.x,camFocus.z);
    }
    function adjustZoom(factor,e){
        if(freeCam){
            const was=buildZoom;buildZoom=clamp(buildZoom*factor,.45,cityDev.active?9:3.4);
            // колесо мыши: приближаем к тому месту, на которое смотрит курсор
            const k=buildZoom/was,pt=e&&e.clientX!==undefined&&k!==1?fieldPoint(e):null;
            if(pt&&Math.hypot(pt.x-camFocus.x,pt.z-camFocus.z)<40){focusGoal=null;
                camFocus.x=clamp(pt.x+(camFocus.x-pt.x)*k,-field.limit,field.limit);camFocus.z=clamp(pt.z+(camFocus.z-pt.z)*k,-field.limit,field.limit);camFocus.y=floor(camFocus.x,camFocus.z);}
        }
        else if(fishing.cast)fishZoom=clamp(fishZoom*factor,.64,1.5);
        else zoomScale=clamp(zoomScale*factor,.105,1.85);
    }
    bindZoom(canvas,adjustZoom);
    function lookDown(e){
        visit.cancel();
        // мышь в стройке: правая кнопка — крутить и наклонять, средняя или пробел + левая — двигать
        if(freeCam&&!cityDev.active&&e.pointerType==='mouse'&&(e.button===2||e.button===1||(e.button===0&&spaceHeld))){
            look={x:e.clientX,y:e.clientY,moved:99,cam:e.button===2?'orbit':'pan'};focusGoal=null;return;
        }
        if(furniture.placing&&!camPan){
            look={placement:furniture.placing,x:e.clientX,y:e.clientY};
            return;
        }
        if(cityDev.active&&!camPan){look={x:e.clientX,y:e.clientY,moved:0,dev:cityDev.down(e,fieldPoint(e))};return;}
        if(farm.active){farm.down(fieldPoint(e));look={x:e.clientX,y:e.clientY,moved:0,farm:true};return;}
        if(garden.enabled&&!camPan){garden.begin(fieldPoint(e));movePlotBadge(e);}
        look={x:e.clientX,y:e.clientY,moved:0};
    }
    function lookMove(e){
        if(!look)return;
        if(look.placement){
            // A second contact cancels the single gesture in bindScenePointers.
            if(look.placement===furniture.placing&&Math.hypot(e.clientX-look.x,e.clientY-look.y)>5){
                furniture.aim(fieldPoint(e,true));
            }
            return;
        }
        if(look.cam){
            const dx=e.clientX-look.x,dy=e.clientY-look.y;look.x=e.clientX;look.y=e.clientY;
            if(look.cam==='orbit'){yawGoal=null;pitchGoal=null;yaw+=dx*.006;pitch=clamp(pitch+dy*.004,.3,1.45);}
            else panBy(dx,dy);
            return;
        }
        if(look.farm){farm.move(fieldPoint(e));return;}
        if(look.dev){look.moved+=Math.hypot(e.clientX-look.x,e.clientY-look.y);look.x=e.clientX;look.y=e.clientY;cityDev.move(e,fieldPoint(e));return;}
        if(garden.enabled&&!camPan){if(garden.selection){garden.drag(fieldPoint(e));movePlotBadge(e);}return;}
        const dx=e.clientX-look.x,dy=e.clientY-look.y;
        look.moved+=Math.hypot(dx,dy);
        if(freeCam)panBy(dx,dy);
        else if(!fishing.cast){followCamera.pause();yaw+=dx*.005;pitch=clamp(pitch+dy*.003,.16,.95);}
        look.x=e.clientX;look.y=e.clientY;
    }
    function lookUp(e){
        if(!look)return;
        if(look.placement){
            if(look.placement===furniture.placing)furniture.aim(fieldPoint(e,true));
            look=null;return;
        }
        if(look.cam){look=null;return;}
        if(look.farm){farm.up(fieldPoint(e));look=null;return;}
        if(cityDev.active){if(look.dev||!camPan)cityDev.up(e,fieldPoint(e),look.moved<7);look=null;return;}
        if(garden.enabled&&!camPan){garden.finish(fieldPoint(e));look=null;return;}
        if(camPan&&freeCam){look=null;return;}
        if(garden.building&&!furniture.active&&!decor.active){look=null;return;}
        if(look.moved<7&&acts.resting){acts.cancel();look=null;return;}
        if(look.moved<7&&tractor.driving){look=null;return;}   // за рулём касания не ведут жителя
        if(look.moved<7) {
            const r=canvas.getBoundingClientRect();
            ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},camera);
            const now=performance.now()/1000,hit=ray.intersectObjects([land,...wilderness.lands],false)[0];
            if(decor.tap(ray)){look=null;return;}
            if(!furniture.active&&!furnitureOpen()&&acts.tap(ray,hit?.point,e)){look=null;return;}
            acts.closeMenu();
            if(furniture.tap(ray,hit?.point)){look=null;return;}
            if(care.tap(ray,resident.position)){look=null;return;}
            if(pets?.tap(ray)){look=null;return;}
            if(farm.tap(ray,resident.position)){look=null;return;}
            if(!garden.building&&tractor.tap(ray)){look=null;return;}
            if(garden.building){look=null;return;}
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
            const treeHit=ray.intersectObjects(treeMeshes,false).find(v=>{
                if(hit&&v.distance>hit.distance+.1)return false;
                const [x,z]=v.object.userData.trunks[v.instanceId];return !!earth.treeAt(x,z);
            });
            let tree=treeHit?treeHit.object.userData.trunks[treeHit.instanceId]:null;
            let nearest=treeHit?.distance??hit?.distance??Infinity;
            for(const cell of earth.landscape.values()){
                if(cell.type!=='willow')continue;
                const base=new THREE.Vector3(cell.x,ground(cell.x,cell.z),cell.z);
                const top=base.clone();top.y+=2.8;
                const onRay=new THREE.Vector3();
                const gap=ray.ray.distanceSqToSegment(base,top,onRay);
                const distance=ray.ray.origin.distanceTo(onRay);
                if(gap<.3*.3&&distance<nearest){nearest=distance;tree=[cell.x,cell.z];}
            }
            if(!tree&&hit&&earth.treeAt(Math.round(hit.point.x),Math.round(hit.point.z)))tree=[Math.round(hit.point.x),Math.round(hit.point.z)];
            const pile=logs.pick(ray,nearest)||(hit&&earth.pileAt(hit.point.x,hit.point.z));
            if(pile){garden.pickup(pile);look=null;return;}
            if(garden.axeMode){garden.chop(tree?{x:tree[0],z:tree[1]}:null);look=null;return;}
            if(!tree&&!nearFloat&&litter.tap(ray,hit,resident.position)){look=null;return;}
            if(!tree&&!nearFloat&&berries.tap(ray,hit,resident.position)){look=null;return;}
            if(!tree&&!nearFloat&&mushrooms.tap(ray,hit,resident.position)){look=null;return;}
            if(!tree&&!nearFloat&&flowers.tap(ray,hit,resident.position)){look=null;return;}
            if(tree){life.open({x:tree[0],z:tree[1]},e);}
            else if(nearFloat)fishing.reel(now);
            else if(surface && field.within(surface.x,surface.z)
                && ground(surface.x,surface.z)<surface.y && (!hit || ray.ray.origin.distanceTo(surface)<hit.distance+.035)){
                garden.cancel();fishing.tap(surface.x,surface.z,now);waves.disturb(surface.x,surface.z,elapsed,.09);
            }else if(hit){life.open(hit.point,e);}
        }
        hint.hidden=true;look=null;
    }
    function lookCancel(){if(garden.selection)garden.cancel();look=null;}
    const sceneTouched=bindScenePointers(canvas,{down:lookDown,move:lookMove,up:lookUp,cancel:lookCancel},(dx,dy,twist,zoom)=>{
        if(freeCam){
            focusGoal=null;yawGoal=null;
            panBy(dx,dy);yaw+=twist;adjustZoom(1/zoom);
            hint.hidden=true;return;
        }
        if(!fishing.cast){followCamera.pause();yaw+=dx*.005+twist;pitch=clamp(pitch+dy*.003,.16,.95);}
        adjustZoom(1/zoom);hint.hidden=true;
    });
    const movementKeys=new Set(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
    window.addEventListener('keydown',e=>{
        if(typing(e)||e.ctrlKey||e.metaKey||e.altKey)return;
        const movement=movementKeys.has(e.code);
        if(!movement&&e.code!=='ShiftLeft'&&e.code!=='ShiftRight')return;
        if(!keys.has(e.code)&&!garden.building&&movement){
            if(garden.digging)garden.resumeWalk();
            target=null;garden.cancel();fishing.interrupt();
        }
        keys.add(e.code);
    });
    window.addEventListener('keyup',e=>keys.delete(e.code));
    function stopInput(){
        visit.cancel();
        keys.clear();look=null;spaceHeld=false;motionState.stop();
    }
    window.addEventListener('blur',stopInput);
    window.addEventListener('fishing-start',stopInput);
    document.addEventListener('focusin',e=>{if(typing(e))stopInput();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stopInput();});
    const stepSoil=soilFootsteps(earth);
    const ambience=createAmbience(THREE,scene,world,ground,riverLevel,earth);
    globalThis.walkAmbience=ambience;   // для проверки звуков
    // Дикие птицы (birds.js): воробьи, голуби, вороны, утки, стаи скворцов.
    // Ближних птиц и бабочек рисуют настоящие 3D-модели (creature-models.js); файлы
    // грузятся чуть позже, чтобы не задерживать старт игры.
    const creatureModels=createCreatureModels(THREE,scene,{mobile});
    setTimeout(()=>['sparrow','pigeon','crow','butterfly'].forEach(k=>creatureModels.load(k)),2500);
    const birds=createBirds(THREE,scene,{ground,riverLevel,earth,mobile,treeMeshes,models:creatureModels,
        call:(kind,bird,p,loud)=>ambience.birdCall(kind,bird,camera,loud)});
    globalThis.walkBirds=birds;   // для проверки
    const butterflies=createButterflies(THREE,scene,{ground,riverLevel,earth,mobile,models:creatureModels});
    globalThis.walkButterflies=butterflies;
    let last=0, elapsed=0, stuck=0,strideSpeed=0;
    const route={for:null,gx:0,gz:0,points:[],retried:false};
    // Остальные препятствия: стены (кроме проёмов с дверью), ферма, мебель, деревья
    // и камни вне участка, дома и вещи города.
    collision.add(cottageWalls(earth,furniture));
    collision.add((x0,z0,x1,z1,out)=>{for(const b of farm.solids(x0,z0,x1,z1))out.push({x:b.x,z:b.z,hw:b.w/2,hd:b.d/2,rot:0});});
    collision.add((x0,z0,x1,z1,out)=>furniture.solids(x0,z0,x1,z1,out));
    collision.add(frontierObstacles(field,wilderness.chunks,earth.felled));
    collision.add((x0,z0,x1,z1,out)=>{
        if(typeof cityPlan==='undefined')return;
        // Дома, фонтаны, доски, фонари, лавочки… — всё из списка города (его меняет режим разработчика).
        const inside=s=>{const m=Math.max(s.r||0,s.hw||0,s.hd||0)+3;return s.x+m>x0&&s.x-m<x1&&s.z+m>z0&&s.z-m<z1;};
        for(const o of city.obstacles||[])if(inside(o))out.push(o);
    });
    globalThis.walkCollision=collision;   // для проверки и для других частей игры
    // Вверх-вниз: ступеньки, пол дома, падение с края (physics.js).
    function climbClearance(x,z,top){
        if(!collision.free(x,z))return false;
        const head=top+heights.resident;
        const cell=earth.foundationAt(x,z);
        if(cell?.roof&&head>cell.deck+wallHeight)return false;
        for(const w of earth.walls.values()){
            const hole=globalThis.wallOpenings?.get(wallKey(w.x,w.z,w.axis));
            if(!hole||head<=w.deck+hole.top)continue;
            const b=wallBounds(w);
            if(Math.abs(x-b.x)<b.width/2+.26&&Math.abs(z-b.z)<b.depth/2+.26)return false;
        }
        return true;
    }
    const body=createBodyPhysics({floor,steps:()=>furniture.steps?.()||[],clearance:climbClearance});
    globalThis.walkBody=body;
    function frame(now) {
        // A context can become invalid one frame before the DOM loss event.
        if(lost||renderer.getContext().isContextLost())return;
        // Keep network, timers and NPCs moving at 10 Hz behind the fishing scene.
        // Leave last untouched so the next simulation step covers skipped frames.
        if(globalThis.FishingGame?.open_&&last&&now-last<100){
            graphics.pace(0,true);
            requestAnimationFrame(frame);
            return;
        }
        const diag=graphics.diagnostics;
        diag?.begin();
        const dt=last?clamp((now-last)/1000,0,.15):0;last=now;elapsed+=dt;fieldWind.update(elapsed);
        if(globalThis.FishingGame?.open_){
            // The map is covered. Keep simulation and networking alive, skip the
            // hidden camera, animation, streaming, picking and lighting passes.
            net.update(dt);family?.update(dt);farm.update(dt,resident.position);pets?.update(dt,resident.position);
            wildlife.update(dt,resident.position,visit.waiting);
            graphics.pace(0,true);requestAnimationFrame(frame);return;
        }
        syncPanelButton();updateBuildCamera(dt);net.update(dt);family?.update(dt);farm.update(dt,resident.position);pets?.update(dt,resident.position);
        const editing=garden.building||garden.enabled||furniture.active||decor.active||farm.active||cityDev.active;
        walkingDetail(graphics.economy&&!editing&&!homePicker.focus()&&!city.busy);
        const f=garden.building||city.busy||freeCam?0:input.forward+Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
        const h=garden.building||city.busy||freeCam?0:input.right+Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
        const steering=followCamera.heading(yaw);
        let dx=f*Math.sin(steering)-h*Math.cos(steering),dz=f*Math.cos(steering)+h*Math.sin(steering);
        const p=resident.position;
        if(f||h){
            target=null;berries.cancel();litter.cancel();mushrooms.cancel();
            if(acts.resting)acts.wake();else acts.cancel();
        }
        if(city.busy)target=city.goal;
        // За рулём трактора джойстик — газ и руль, житель сам не ходит.
        const driving=tractor.driving;
        if(driving){target=null;dx=dz=0;motionState.stop();if(ride.riding)ride.dismount();}
        if(ride.braking)target=null;
        if(ride.riding&&editing){target=null;dx=dz=0;motionState.stop();}
        const feeding=visit.update(dt,!!(f||h||editing||driving||ride.riding||city.busy||fishing.cast||globalThis.FishingGame?.open_));
        let remaining=null,leg=null;
        if(acts.resting){
            dx=dz=0;motionState.stop();route.for=null;
        }else if(target){
            // Идём по нажатию: путь в обход мебели, стен и деревьев (collision.route).
            if(route.for!==target||route.gx!==target.x||route.gz!==target.z){
                route.for=target;route.gx=target.x;route.gz=target.z;route.retried=false;
                route.points=collision.route(p.x,p.z,target.x,target.z);
            }
            const pts=route.points;
            while(pts.length>1&&Math.hypot(pts[0].x-p.x,pts[0].z-p.z)<.15)pts.shift();
            const way=pts[0];
            dx=way.x-p.x;dz=way.z-p.z;const toWay=Math.hypot(dx,dz);
            leg=toWay;remaining=toWay;for(let i=1;i<pts.length;i++)remaining+=Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z);
            if(pts.length===1&&toWay<.035){dx=dz=0;target=null;motionState.stop();}
            else if(toWay>1e-6){dx/=toWay;dz/=toWay;}
        }else route.for=null;
        const movement=motionState.update(dx,dz,remaining,riverLevel-floor(p.x,p.z),dt);
        const oldX=p.x,oldZ=p.z,speed=movement.speed;
        if(speed>.01&&!body.climbing){
            const step=leg===null?dt:Math.min(dt,leg/speed);
            // Stay on the planned segment through narrow doors. The previous
            // leg's lateral inertia can otherwise carry us past the jamb.
            // Speed and body rotation still ease, manual input is unchanged.
            const guided=leg!==null&&!ride.riding;
            const ux=guided?dx:movement.vx/speed,uz=guided?dz:movement.vz/speed;
            const grade=(ground(p.x+ux*.6,p.z+uz*.6)-ground(p.x,p.z))/.6;
            const traction=(1-.30*thicket(p.x,p.z))/(1+.70*Math.max(grade,0));
            const length=speed*step*clamp(traction,.36,1)*body.pace;
            const steps=Math.max(1,Math.ceil(length/.16));
            let bumped=null;
            for(let i=0;i<steps;i++){
                const x=p.x,z=p.z;
                p.x=clamp(x+ux*length/steps,-field.limit,field.limit);
                p.z=clamp(z+uz*length/steps,-field.limit,field.limit);
                // Все препятствия сразу: стены, мебель, деревья, ферма, город.
                const next=collision.move(x,z,p.x,p.z);p.x=next.x;p.z=next.z;
                if(Array.isArray(next.hit))bumped=next.hit;
                // перила моста (у них своя логика в city.js)
                if(!city.busy&&!field.home(p.x,p.z)){const rail=city.collide(p.x,p.z,x,z);if(rail){p.x=rail.x;p.z=rail.z;}}
                // лавки и рестораны на участках (land.js)
                {const shop=estate.blockMove(x,z,p.x,p.z);p.x=shop.x;p.z=shop.z;}
                // Впереди высокий край (пол дома без ступенек): не «телепорт» наверх, а забраться.
                if(body.reach(x,z,p.x,p.z,p.y)==='climb'){
                    const edgeX=p.x,edgeZ=p.z;
                    p.x=x;p.z=z;
                    const tx=edgeX+ux*.3,tz=edgeZ+uz*.3;
                    const level=body.support(edgeX,edgeZ);
                    if(!collision.clearWalls({x,z},{x:tx,z:tz},collision.body-.001)||Math.abs(body.support(tx,tz)-level)>.1||!body.startClimb(p,tx,tz)){
                        if(!collision.clearWalls({x,z},{x:edgeX,z:edgeZ},collision.body-.001)||!body.startClimb(p,edgeX,edgeZ))motionState.stop();
                    }
                    if(body.climbing)resident.rotation.y=Math.atan2(ux,uz)+Math.PI;
                    break;
                }
            }
            const displacement=Math.hypot(p.x-oldX,p.z-oldZ);
            // Discard wheel momentum against a wall, so turning away works immediately.
            if(ride.riding&&displacement<length*.12)motionState.stop();
            stuck=target&&displacement<length*.10?stuck+dt:0;
            // Упёрся: один раз ищем путь заново (вдруг поставили мебель), потом сдаёмся.
            if(stuck>.9&&target&&!route.retried){route.retried=true;route.points=collision.route(p.x,p.z,target.x,target.z);stuck=0;}
            if(stuck>.9){target=null;motionState.stop();garden.cancel();stuck=0;}
            if(bumped&&(treeBump.value.x!==bumped[0]||treeBump.value.y!==bumped[1]||elapsed-treeBump.value.z>1.2))
                treeBump.value.set(bumped[0],bumped[1],elapsed,Math.min(.35,speed*.09));
            if(displacement>.001){
                // При развороте начинаем смотреть в новую сторону ещё на торможении.
                const reversing=!ride.riding&&remaining===null&&!body.falling&&!body.climbing
                    &&movement.vx*dx+movement.vz*dz<-.01&&riverLevel-floor(oldX,oldZ)<.68;
                const desired=(reversing?Math.atan2(dx,dz):Math.atan2(p.x-oldX,p.z-oldZ))+Math.PI;
                const turn=desired-resident.rotation.y;
                resident.rotation.y+=clamp(Math.atan2(Math.sin(turn),Math.cos(turn)),-dt*9,dt*9);
            }
        }
        tractor.update(dt,resident,{forward:driving?f:0,right:driving?h:0});
        if(tractor.driving){const s=tractor.seat(person.height);p.x=s.x;p.z=s.z;resident.rotation.y=s.yaw+Math.PI;}
        diag?.mark('motion');
        city.update(dt,p,resident);
        estate.update(dt,p,camera);
        oddJobs.update(p);
        services.update(dt);clinic.update(dt,p);police.update(dt,p);appliances.update(dt,p);
        const measured=dt?Math.hypot(p.x-oldX,p.z-oldZ)/dt:0;
        strideSpeed+=(measured-strideSpeed)*(-Math.expm1(-dt*12));
        const pace=strideSpeed;
        if(tractor.driving){
            // Камера едет за трактором (после свайпа ждёт 2 секунды, потом снова встаёт сзади).
            if(sceneTouched())driveCamHold=2;
            else if((driveCamHold-=dt)<=0){const turn=tractor.seat().yaw-yaw;yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*(-Math.expm1(-dt*2.2));}
            followCamera.pause();
        }else yaw=followCamera.update(yaw,p.x-oldX,p.z-oldZ,dt,sceneTouched());
        if(!driving&&!ride.riding)stepSoil(p.x,p.z,movement.vx,movement.vz,dt);
        const floorY=floor(p.x,p.z),depthHere=riverLevel-floorY;
        const swimming=clamp((depthHere-.68)/.57,0,1);
        if(swimming>0){
            const stroke=clamp((pace-.05)/.9,0,1);
            const equilibrium=waves.height(p.x,p.z,elapsed)-(restLine+(swimLine-restLine)*stroke);
            const height=Math.max(floorY,equilibrium);
            // Exact critically damped spring remains stable on slow mobile frames.
            const offset=p.y-height,impulse=buoySpeed+7*offset,decay=Math.exp(-7*dt);
            p.y=Math.max(floorY,height+(offset+impulse*dt)*decay);
            buoySpeed=(buoySpeed-7*impulse*dt)*decay;
            p.z=clamp(p.z+swimming*.09*dt,-field.limit,field.limit);
        }else if(!tractor.driving&&!acts.resting){body.update(p,dt);buoySpeed=0;}
        if(swimming>0||acts.acting||tractor.driving)body.reset();
        garden.update(dt);fishing.update(now/1000);acts.update(dt);flowers.update();orchard.update(dt);
        const cast=fishing.cast;
        const landing=cast&&cast.landing;
        const haul=landing?clamp((now/1000-landing.start)/1.2,0,1):0;
        const work=garden.action,dig=work?.kind==='dig',phase=work?work.time/work.duration:0;
        const canRest=!editing&&!driving&&!ride.riding&&!city.busy&&!cast&&!feeding&&!work&&!acts.busy&&!acts.menuOpen
            &&!target&&measured<.08&&!body.falling&&!body.climbing&&depthHere<-.03&&!f&&!h&&!litter.picking&&!berries.picking&&!mushrooms.picking;
        globalThis.Mood?.advance(dt,canRest,work||measured>2.3?1:measured>.15?.4:0);
        berries.update(resident.position,dt,!!work||!!cast);
        litter.update(resident.position,dt,!!work||!!cast);
        mushrooms.update(resident.position,dt,!!work||!!cast);
        const equip=cast?clamp((now/1000-cast.time)/1.2,0,1):1;
        const stance=work?THREE.MathUtils.smoothstep(phase,0,.19)*(1-THREE.MathUtils.smoothstep(phase,.83,1)):0;
        resident.rotation.x=work?work.pitch*stance:0;
        resident.rotation.z=work?work.roll*stance:0;
        if(work){
            work.entryYaw??=resident.rotation.y;
            const turn=work.yaw-work.entryYaw;
            resident.rotation.y=work.entryYaw+Math.atan2(Math.sin(turn),Math.cos(turn))*THREE.MathUtils.smoothstep(phase,0,.19);
            resident.position.y=work.floor;person.play(work.kind==='pickup'?'harvest':work.kind,24,dt,phase);
            if(work.kind==='chop')poseWoodAxe(person,axe,work.time);
            else fitGardenContacts(person,work,phase,ground);
        }
        else if(tractor.driving)tractor.poseDriver(person,dt);
        else if(feeding){
            const delta=feeding.yaw-resident.rotation.y;
            resident.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*Math.min(1,dt*14);
            person.play('harvest',24,dt,feeding.phase);
        }
        else if(acts.pose(dt)){}
        else if(litter.picking){resident.rotation.y=litter.picking.yaw;person.play('harvest',24,dt,litter.picking.phase);}
        else if(mushrooms.picking){resident.rotation.y=mushrooms.picking.yaw;person.play('harvest',24,dt,mushrooms.picking.phase);}
        else if(berries.picking){resident.rotation.y=berries.picking.yaw;person.play('harvest',24,dt,berries.picking.phase);}
        else if(landing)person.play('reel',24,dt);
        else if(cast&&equip<1)person.play('equip',24,dt,equip);
        else if(cast)person.play('fish',24,dt);
        else if(ride.riding&&swimming<.4&&!body.climbing)person.play(ride.pose(),24,dt,undefined,true);
        else if(swimming>.4)person.play(pace>.18?'swim':'tread',pace>.18?24*(.72+.2*pace):24,dt);
        else if(body.climbing){
            person.play('idle',24,dt,undefined,true);
            fitClimbContacts(person,body.climb);
        }
        else person.locomote(dt,body.support,body.falling,body.compression);
        ride.update(dt,{
            pace,support:body.support,falling:body.falling,pedaling:!ride.braking&&!!(f||h||target),
            busy:swimming>.3?'Пришлось слезть: впереди вода.':!!(work||cast||acts.acting||body.climbing||litter.picking||berries.picking)
        });
        if(person.life){
            if((lookTimer-=dt)<=0){lookTimer=.3;findLook(p);}
            person.life.lookAt(lookFound&&!work&&!cast?lookPoint:null);
            // Настроение в осанке (если есть модуль характера): усталый сутулится, радостный бодрее.
            const M=globalThis.Mood;
            if(M&&Number.isFinite(M.energy))person.life.mood=M.energy<15||M.mood.icon==='😠'?-1:M.joy>75?.6:M.joy<25?-.6:0;
        }
        const fishView=landing&&fishViews[landing.species];
        prize.visible=!!landing&&!fishView;hookFish.visible=!!fishView;
        axe.visible=work?.kind==='chop';
        chips(work,axe,dt);
        spade.visible=!!dig;
        if(dig){
            if(phase<.20||phase>=.92)restTool(spade,resident,phase<.20?poses.digPickup:poses.digDrop);
            poseGardenSpade(person,spade,phase,work);
        }

        diag?.mark('actors');
        if(landscapeRevision!==earth.revision){light.syncLandscape(earth.landscape);landscapeRevision=earth.revision;}
        cottage.update(p.x,p.z);updateBank(p.x,p.z);paint.update();updateShore();
        soilVisual.update(garden,spade,joints);updateTimber(work,dt);logs.update();
        if(dig&&!work.pit)soilStroke.set(work.x,work.z,digSoilStage(work),spadeSoilAngle(work));
        else soilStroke.z=-2;
        plants.update(p.x,p.z,elapsed,work);plants.carry(work,joints.seedr);updateClumps(p.x,p.z);
        rod.visible=!!cast;thread.visible=float.visible=!!cast && equip>=1;
        if(cast){
            resident.rotation.y=Math.atan2(cast.x-p.x,cast.z-p.z)+Math.PI;
            if(equip<.30)restTool(rod,resident,poses.equipPickup);
            else {placeGardenSpade(rod,joints);person.grip?.r.close(THREE.MathUtils.smoothstep(equip,.3,.37));}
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
            const points=thread.geometry.attributes.position;
            for(let i=0;i<points.count;i++){
                const t=i/(points.count-1);
                points.setXYZ(i,tip.x+(float.position.x-tip.x)*t,tip.y+(float.position.y-tip.y)*t-.58*t*(1-t),tip.z+(float.position.z-tip.z)*t);
            }
            points.needsUpdate=true;thread.frustumCulled=false;
        }
        lastCast=cast;lastBite=fishing.biting;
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
        wildlife.update(dt,p,visit.waiting);care.update(dt,p);wildFeeder?.update(dt);
        for(const a of animals){
            if(!a.actor)continue;
            // Зверь дальше тумана всё равно не виден: не рисуем и не двигаем ему лапы (экономит силы телефона).
            const far=(a.x-camera.position.x)**2+(a.z-camera.position.z)**2>((scene.fog?.far??170)+6)**2;
            a.actor.body.visible=!a.sleeping&&!far;
            if(a.sleeping||far)continue;
            a.actor.body.position.set(a.x,floor(a.x,a.z),a.z);
            a.actor.body.rotation.y=a.yaw+Math.PI;
            const distant=graphics.economy&&(p.x-a.x)**2+(p.z-a.z)**2>16*16;
            a.poseTime=(a.poseTime||0)+dt;
            if(!distant||a.poseTime>=1/12){
                a.actor.play(a.mood,a.rate,a.poseTime);a.poseTime=0;
            }
            // седло и уздечка видны только у ручной лошади
            if(a.actor.tack===undefined){a.actor.tack=[];a.actor.body.traverse(n=>{if(n.name.startsWith('tack_'))a.actor.tack.push(n);});}
            for(const t of a.actor.tack)t.visible=a.tamed;
        }
        softPrints.update(dt,person,animals,ride.riding,driving||editing||city.busy||body.falling||body.climbing||swimming>.1||acts.acting,graphics.economy);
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
            const lift=body===resident?Math.max(.075,cityPlan.lift(x,z)+.035):.045;
            shadow.position.set(x,y+lift,z);
            shadow.quaternion.setFromUnitVectors(shadeAxis,normal);
            if(body===resident&&ride.riding)shadow.rotateZ(resident.rotation.y);
            else if(body===resident&&shadow.visible&&poseShade&&!acts.acting&&!editing)poseShade(shadow,now);
        }
        waves.ripples.forEach((r,i)=>disturbances[i].set(r.x,r.z,r.time,r.force));
        breeze.value=elapsed;
        if(editing!==freeCam){
            freeCam=editing;
            if(freeCam){
                // Entering construction: fly to the building site and look down on it.
                walkPitch=pitch;const site=cityDev.active?{center:new THREE.Vector3(cityDev.focus().x,floor(cityDev.focus().x,cityDev.focus().z),cityDev.focus().z),zoom:4.2}:farm.active?{center:new THREE.Vector3(farm.focus(p).x,floor(farm.focus(p).x,farm.focus(p).z),farm.focus(p).z),zoom:1.5}:buildSite(p);camFocus.copy(site.center);buildZoom=site.zoom;pitch=cityDev.active?1.12:.95;camAngle=1;pitchGoal=null;focusGoal=null;paintCamPanel();
            }else pitch=walkPitch;
        }
        if(freeCam&&(f||h)){
            camFocus.x=clamp(camFocus.x+p.x-oldX,-field.limit,field.limit);
            camFocus.z=clamp(camFocus.z+p.z-oldZ,-field.limit,field.limit);
            camFocus.y=floor(camFocus.x,camFocus.z);
        }
        // Пока выбираем участок в районе, лес и земля подгружаются вокруг того места.
        floorView(p,!!(tractor.driving||ride.riding||cast||homePicker.open||cityDev.active||farm.active||globalThis.FishingGame?.open_));
        const fc=freeCam?camFocus:p,pf=homePicker.focus()||fc;
        diag?.mark('environment');
        wilderness.update(pf.x,pf.z);
        diag?.mark('stream');
        light.focus(pf.x,pf.z,wilderness.chunks);
        diag?.mark('canopy');
        if(grassBlades!==grassModes.get(graphics.economy)){
            grassBlades.mesh.visible=false;
            grassBlades=grassFor(graphics.economy);
            grassBlades.mesh.visible=true;grassRevision='';
        }
        if(grassRevision!==earth.revision+':'+earth.terrainRevision){grassRevision=earth.revision+':'+earth.terrainRevision;grassBlades.forget();}
        grassBlades.update(fc.x,fc.z,driving);
        if(driving&&earth.rutDepth.size)grassBlades.flatten(p.x,p.z);
        scatter.update(fc.x,fc.z,graphics.economy,grassRevision,driving,furniture.items);
        rainSoil.update(dt,fc,graphics.economy,city.busy);
        diag?.mark('grass');
        if(cast){
            fishHeading=Math.atan2(cast.x-p.x,cast.z-p.z);
            fishReach=Math.min(3.6,Math.hypot(cast.x-p.x,cast.z-p.z)*.44);
        }
        const ease=-Math.expm1(-dt*5.5);
        viewBlend+=((cast&&!freeCam?1:0)-viewBlend)*ease;
        const aim=fishHeading-yaw;
        const heading=yaw+viewBlend*Math.atan2(Math.sin(aim),Math.cos(aim));
        const zoom=tractor.driving||ride.riding?Math.max(.38,zoomScale):zoomScale;
        // See the front wheels over the rear axle when manoeuvring.
        // Pull back smoothly at road speed or with a trailer in tow.
        let walkDistance=freeCam?9*buildZoom:11.5*zoom;
        if(tractor.driving&&!freeCam){
            const speed=Math.abs(tractor.speed);
            walkDistance*=tractor.hitched||tractor.machine!=='tractor'
                ?1.2+.2*Math.min(1,speed/6)
                :1+.4*THREE.MathUtils.smoothstep(speed,1,6);
        }
        const desiredDistance=walkDistance+(4.6*fishZoom-walkDistance)*viewBlend;
        followDistance+=(desiredDistance-followDistance)*(-Math.expm1(-dt*10));
        // Ease to eye level only at portrait zoom. Keep the default, fishing and build views.
        const close=freeCam||tractor.driving?0:(1-viewBlend)*(1-THREE.MathUtils.smoothstep(followDistance,1.2,4.37));
        const orbitPitch=pitch+viewBlend*(.30-pitch)-close*Math.min(.38,pitch-.03);
        const inspect=levels.focus;
        if(freeCam||cast||tractor.driving||ride.riding) returningToPlayer=false;
        else if(inspect) returningToPlayer=true;
        else if(returningToPlayer&&(roomFocus.distanceToSquared(fc)<.01||roomFocus.distanceToSquared(fc)>400)) returningToPlayer=false;
        if(returningToPlayer){
            const dest=inspect||fc,k=-Math.expm1(-dt*(inspect?7:12));
            roomFocus.x+=(dest.x-roomFocus.x)*k;
            roomFocus.z+=(dest.z-roomFocus.z)*k;
            roomFocus.y+=(dest.y-roomFocus.y)*k;
        }else roomFocus.copy(fc);
        const eye=returningToPlayer?roomFocus:fc;
        const tilt=clearRidge(eye,heading,followDistance,orbitPitch,dt,earth.terrainRevision,
            !freeCam&&!cast&&viewBlend<.01&&!homePicker.open);
        const portraitLift=close*((headHeight||1.76)-1.56);
        const distance=followDistance*Math.cos(tilt),side=.54*viewBlend;
        const cx=eye.x-Math.sin(heading)*distance+Math.cos(heading)*side;
        const cz=eye.z-Math.cos(heading)*distance-Math.sin(heading)*side;
        if(focusHeight===null||Math.abs(eye.y-focusHeight)>2)focusHeight=eye.y;
        else focusHeight+=(eye.y-focusHeight)*(-Math.expm1(-dt*10));
        camera.position.set(cx,Math.max(focusHeight+1.35+portraitLift+followDistance*Math.sin(tilt),floor(cx,cz)+.65),cz);
        // Удар трактора о препятствие: камера коротко вздрагивает.
        if(tractor.driving&&tractor.shake>.05){const k=tractor.shake*.12;camera.position.x+=Math.sin(elapsed*53)*k;camera.position.y+=Math.sin(elapsed*61)*k;}
        const ahead=fishReach*viewBlend;
        camera.lookAt(eye.x+Math.sin(fishHeading)*ahead,focusHeight+portraitLift+(freeCam?.6:1.4)-viewBlend*.48,eye.z+Math.cos(fishHeading)*ahead);
        camera.updateMatrixWorld();
        updateWallView();furniture.update(dt,resident.position,level);
        // Lambert's vViewPosition points back towards the eye.
        sightTarget.value.set(fc.x,fc.y+1.02,fc.z).applyMatrix4(camera.matrixWorldInverse).negate();
        homePicker.view(camera,dt,host);
        if(!headHeight&&resident){const box=new THREE.Box3().setFromObject(resident);if(box.max.y-box.min.y>.5)headHeight=box.max.y-box.min.y;}
        crystal.position.set(p.x,resident.position.y+(headHeight||1.7)+.2+Math.sin(elapsed*2.2)*.05,p.z);
        crystal.rotation.y=elapsed*1.4;
        crystal.visible=close<.92;
        if(crystal.visible)crystal.scale.setScalar(1-THREE.MathUtils.smoothstep(close,0,.92));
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
            return {x:(1+pinPoint.x)*host.clientWidth/2,y:(1-pinPoint.y)*host.clientHeight/2};
        },fishing);
        rewardPoint.copy(p);rewardPoint.y+=2.05;rewardPoint.project(camera);
        fishing.positionReward((1+rewardPoint.x)*host.clientWidth/2,(1-rewardPoint.y)*host.clientHeight/2,now/1000);
        if(rewardPoint.z<1)globalThis.Mood?.place((1+rewardPoint.x)*host.clientWidth/2,(1-rewardPoint.y)*host.clientHeight/2);else globalThis.Mood?.place(NaN,NaN);
        updateBuiltGrid();
        walker.value.copy(p);ambience.update(dt,elapsed,p,driving||ride.riding?0:measured,depthHere>.05);birds.update(dt,elapsed,p,strideSpeed);butterflies.update(dt,elapsed,p);followSun(freeCam?camFocus:p);skyLight.update(dt,freeCam?camFocus:p);contactShade.update(dt);sunView.value.copy(sun.position).sub(sun.target.position).transformDirection(camera.matrixWorldInverse);
        // Карта и рыбалка рисуют собственную сцену. Их кадры не влияют на качество основного мира.
        const worldPaused=!!document.querySelector('#district-map[open]')||!!globalThis.FishingGame?.open_;
        graphics.pace(dt,worldPaused);
        if(!worldPaused){
            diag?.mark('camera');
            if(graphics.economy&&!renderer.shadowMap.enabled)drawValley();else drawWorld();
            if(!checkTerrain()){
                stopGraphics('Не удалось отобразить землю в 3D. Повторите запуск или откройте карту.');
                return;
            }
            diag?.frame();
        }
        requestAnimationFrame(frame);
    }
    if(lost)return;
    // Build the video card's programs and copy the pictures now, behind the loading
    // screen, instead of freezing the first seconds of play (gpu-warm.js).
    gpuWarm=createGpuWarm(THREE,renderer,scene,camera);
    stage.textContent='Готовим картинку…';
    camera.updateMatrixWorld();await gpuWarm.now();
    clearTimeout(slowStart);
    if(lost)return;
    gpuWarm.start();
    frame(performance.now());
    if(lost)return;
    statusBox.hidden=true;
    // Новичок сначала выбирает участок. У кого участок уже есть, тот сразу у своего дома.
    // Если сервер участков пока не ответил (нет интернета), не предлагаем «новый» участок:
    // ждём ответа и тогда ставим к дому или открываем выбор.
    const settleHome=()=>{
        const home=homestead.spawn(),p=resident.position;
        if(!home){setTimeout(()=>homePicker.show(),900);return;}
        if(Math.hypot(p.x+4,p.z-36)<3){resident.position.set(home.x,ground(home.x,home.z),home.z);wilderness.update(home.x,home.z);}
    };
    // Дом в районе, а мир построен без его усадьбы: перезапускаем игру (один раз),
    // и тогда на своём участке можно копать, сажать и строить.
    const reloadHome=()=>{
        if(!homestead.loaded||!homestead.needsReload())return;
        if(!homestead.rememberHome()){
            hint.textContent='Не удалось сохранить адрес дома. Проверь свободное место и версию игры.';
            hint.hidden=false;return;
        }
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
        const off=homestead.onChange(()=>{if(!homestead.loaded)return;off();if(hint.textContent.startsWith('Нет связи с сервером'))hint.hidden=true;settleHome();});
    });
    // Звери грузятся после того, как игра уже показалась: на медленном интернете
    // их 8 МБ моделей не задерживают первый кадр.
    setTimeout(()=>animals.forEach(a=>{spawn(a.type).then(actor=>{a.actor=actor;}).catch(()=>{});}),600);
}
play().catch(err=>recovery('Не удалось открыть тропу. '+(err?.message||'Проверьте соединение.')));

// Keep Safari's pinch zoom available and anchor controls to the visible area.
if(window.visualViewport){
    const view=window.visualViewport,root=document.documentElement;
    function fitHud(){
        const x=Math.max(0,view.offsetLeft),y=Math.max(0,view.offsetTop);
        const offsets={vl:x,vt:y,vr:innerWidth-view.width-x,vb:innerHeight-view.height-y};
        for(const [name,value] of Object.entries(offsets))root.style.setProperty('--'+name,Math.max(0,value)+'px');
        root.classList.toggle('zoom-hud',Object.values(offsets).some(v=>v>1));
        root.classList.toggle('narrow-hud',view.width<370);
    }
    view.addEventListener('resize',fitHud);
    view.addEventListener('scroll',fitHud);
    window.addEventListener('resize',fitHud);
    fitHud();
}
