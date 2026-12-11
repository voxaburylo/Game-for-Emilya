'use strict';
const host = document.querySelector('#scene');
const statusBox = document.querySelector('#status');
const pad = document.querySelector('#pad');
const stick = pad.querySelector('i');
const hint = document.querySelector('#hint');
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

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
    let vx=0,vz=0,travel=0;
    function stop(){vx=vz=travel=0;}
    function update(dx,dz,remaining,depth,dt){
        const pressure=Math.min(1,Math.hypot(dx,dz));
        const swim=clamp((depth-.68)/.57,0,1);
        if(pressure<.04)travel=0;
        else travel+=dt;
        const walk=1.65,run=4.85;
        const near=remaining===null?1:clamp((remaining-1.0)/4,0,1);
        const effort=remaining===null?clamp((pressure-.55)/.45,0,1):near;
        const build=clamp((travel-.28)/.85,0,1);
        const dry=walk+(run-walk)*effort*build;
        const wade=dry/(1+.72*Math.min(.8,Math.max(0,depth)));
        const wanted=pressure*(wade+(2.55-wade)*swim);
        const length=Math.hypot(dx,dz)||1;
        const tx=dx/length*wanted,tz=dz/length*wanted;
        const diff=Math.hypot(tx-vx,tz-vz);
        const acceleration=pressure<.04?14:swim>.5?4.4:6.2;
        const factor=diff?Math.min(1,dt*acceleration/diff):1;
        vx+=(tx-vx)*factor;vz+=(tz-vz)*factor;
        return {vx,vz,speed:Math.hypot(vx,vz)};
    }
    return {update,stop};
}

function movePlotBadge(e){
    const badge=document.querySelector('#plot-size');
    badge.style.left=clamp(e.clientX+12,8,host.clientWidth-78)+'px';
    badge.style.top=clamp(e.clientY-41,8,host.clientHeight-36)+'px';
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
    const overlay=createPlotSelection(),ground=(x,z)=>surveyHeight(world,x,z);
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
    host.append(canvas);
    const atlas=new Image(); atlas.src='map-ground.jpg';
    const sprites=new Image(); sprites.src='map-sprites.png';
    const motion=new Image();motion.src='map-motion.webp';
    const [tackle]=await Promise.all([getAsset('map-tackle.json').then(r=>r.json()),sprites.decode(),atlas.decode(),motion.decode()]);
    const animalRows={husky:4,horse:5,deer:6,stag:7,fox:8,wolf:9};
    const cycles={idle:0,walk:1,run:2,browse:3};
    let stridePhase=0,swimPhase=0,facing=1;
    const wildlife=createWildlife(world),motionState=residentMotion();
    const overview=Array.from(world.plants).filter(row=>row[2].startsWith('forest_'));
    let x=-4,z=36,dx=0,dz=0,target=null,active=null;
    const walkTo=p=>{target=p?[p.x,p.z]:null;if(!p)motionState.stop();hint.hidden=true;};
    const fishing=fishingTrip(world,earth,()=>({x,z}),walkTo);
    const garden=gardenWork(world,earth,poses,()=>({x,z}),walkTo,()=>fishing.interrupt(),overlay);
    const life=lifeHud(earth,garden,p=>{fishing.interrupt();walkTo(p);});
    hint.textContent='Коснись земли, чтобы выбрать действие, или реки, чтобы рыбачить';
    document.querySelector('#center').onclick=()=>{x=-4;z=36;target=null;motionState.stop();garden.cancel();fishing.reset();};
    const harvestIcons={};
    for(const crop of Object.keys(gardenCrops)){
        const image=new Image();image.src='models/harvest-'+crop+'.png';harvestIcons[crop]=image;
    }
    const scale=12;
    const currents=[];
    for(let j=1;j<world.depth-1;j+=2)for(let i=1;i<world.width-1;i+=3){
        const wx=world.x+i,wz=world.z+j;
        if(surveyHeight(world,wx,wz)<riverLevel-.5)currents.push([wx,wz]);
    }
    function steer(e){
        garden.cancel();fishing.interrupt();
        const r=pad.getBoundingClientRect(), a=(e.clientX-r.left-r.width/2)/35,b=(e.clientY-r.top-r.height/2)/35;
        const d=Math.max(1,Math.hypot(a,b));dx=a/d;dz=-b/d;target=null;
        stick.style.transform='translate('+dx*24+'px,'+(-dz*24)+'px)';
    }
    pad.onpointerdown=e=>{active=e.pointerId;pad.setPointerCapture(active);steer(e);};
    pad.onpointermove=e=>{if(e.pointerId===active)steer(e);};
    pad.onlostpointercapture=()=>{active=null;dx=dz=0;stick.style.transform='';};
    let tapStart=null;
    const mapPoint=e=>({x:clamp(x+(e.clientX-host.clientWidth/2)/scale,world.x+2,world.x+world.width-3),
        z:clamp(z-(e.clientY-host.clientHeight/2)/scale,world.z+2,world.z+world.depth-3)});
    canvas.onpointermove=e=>{if(tapStart?.id===e.pointerId&&garden.selection){garden.drag(mapPoint(e));movePlotBadge(e);}};
    canvas.onpointercancel=()=>{tapStart=null;garden.cancel();};
    canvas.onpointerdown=e=>{if(garden.enabled){garden.begin(mapPoint(e));movePlotBadge(e);canvas.setPointerCapture(e.pointerId);}tapStart={x:e.clientX,y:e.clientY,id:e.pointerId};};
    canvas.onpointerup=e=>{
        if(tapStart?.id===e.pointerId&&garden.building&&!garden.enabled){tapStart=null;return;}
        if(tapStart?.id===e.pointerId&&garden.selection){garden.finish(mapPoint(e));tapStart=null;return;}
        if(!tapStart || e.pointerId!==tapStart.id || Math.hypot(e.clientX-tapStart.x,e.clientY-tapStart.y)>8)return;
        tapStart=null;
        const tx=x+(e.clientX-host.clientWidth/2)/scale,tz=z-(e.clientY-host.clientHeight/2)/scale;
        const now=performance.now()/1000,f=fishing.cast;
        hint.hidden=true;
        if(f&&Math.hypot(tx-f.x,tz-f.z)*scale<24)fishing.reel(now);
        else if(surveyHeight(world,tx,tz)<riverLevel)fishing.tap(tx,tz,now);
        else life.open({x:tx,z:tz},e);
    };
    const stepSoil=soilFootsteps(earth);
    let last=performance.now();
    function frame(now){
        const dt=Math.min(.15,(now-last)/1000);last=now;
        let a=garden.building?0:dx,b=garden.building?0:dz,remaining=null;
        if(target){
            remaining=Math.hypot(target[0]-x,target[1]-z);
            if(remaining<.035){target=null;motionState.stop();}
            else {a=(target[0]-x)/remaining;b=(target[1]-z)/remaining;}
        }
        const waterDepth=riverLevel-surveyHeight(world,x,z);
        const movement=motionState.update(a,b,remaining,waterDepth,dt);
        const step=remaining===null?dt:Math.min(dt,remaining/(movement.speed||1));
        x=clamp(x+movement.vx*step,world.x+1,world.x+world.width-2);
        z=clamp(z+movement.vz*step,world.z+1,world.z+world.depth-2);
        stepSoil(x,z,movement.vx,movement.vz,step);
        const w=host.clientWidth,h=host.clientHeight;
        if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
        ctx.fillStyle='#728975';ctx.fillRect(0,0,w,h);
        ctx.save();ctx.translate(w/2,h/2);ctx.scale(scale,-scale);ctx.translate(-x,-z);
        ctx.drawImage(atlas,world.x-.5,world.z-.5,world.width-1,world.depth-1);
        drawCottageGardenMap(ctx,earth,ground,x,z,w/scale,h/scale,'ground');
        for(const bed of earth.beds.values()){
            if(Math.abs(bed.x-x)>w/(2*scale)+1||Math.abs(bed.z-z)>h/(2*scale)+1)continue;
            ctx.fillStyle='#73523a';ctx.fillRect(bed.x-.51,bed.z-.51,1.02,1.02);
            drawTurnedSoil(ctx,bed);
            const shoot=gardenShoot(bed,earth.growth(bed));
            const gathering=garden.action;
            if(gathering?.kind==='harvest'&&gathering.x===bed.x&&gathering.z===bed.z&&gathering.time>=.44*gathering.duration)continue;
            const icon=harvestIcons[bed.crop];
            if(shoot?.stage===2&&icon?.complete&&icon.naturalWidth){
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
        overlay.drawMap(ctx);
        ctx.beginPath();ctx.strokeStyle='rgba(201,239,222,.35)';ctx.lineWidth=.065;
        for(const [wx,wz] of currents){
            if(Math.abs(wx-x)>w/scale/2+2 || Math.abs(wz-z)>h/scale/2+2)continue;
            const phase=(now/1900+wx*.37+wz*.22)%1;
            const tz=wz+phase*.78,dx=Math.sin(wx+wz)*.35;
            ctx.moveTo(wx+dx-.42,tz);ctx.quadraticCurveTo(wx+dx,tz+.12,wx+dx+.42,tz+.03);
        }
        ctx.stroke();
        const visible=[];
        const kinds=['forest_oak','forest_birch','forest_pine','forest_spruce'];
        for(const [tx,tz,type] of overview){
            if(Math.abs(tx-x)*scale<w/2+65&&Math.abs(tz-z)*scale<h/2+90)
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
            if(garden.action.kind==='harvest')personRow=68+ResidentChoice.index;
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
            const row=animalRows[animal.type]*4+cycles[animal.mood];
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
            }
            else ctx.drawImage(sprites,kind*160,0,160,160,-span*.5,-span*.78,span,span);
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
                ctx.fillStyle='#bec590';ctx.beginPath();ctx.ellipse(0,0,.29,.13,0,0,2*Math.PI);ctx.fill();
                ctx.beginPath();ctx.moveTo(-.19,0);ctx.lineTo(-.43,.17);ctx.lineTo(-.43,-.17);ctx.fill();ctx.restore();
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
        drawCottageGardenMap(ctx,earth,ground,x,z,w/scale,h/scale,'plants');
        fishing.positionReward(w/2,h/2-2.1*scale,now/1000);
        ctx.restore();
        life.update(now,{x,z},(b,height)=>({x:w/2+(b.x-x)*scale,y:h/2-(b.z-z)*scale-(height?height*scale:7)}),fishing);
        requestAnimationFrame(frame);
    }
    statusBox.hidden=true;requestAnimationFrame(frame);
}

async function play() {
    const chosen=await ResidentChoice.choose();
    const world = await (await getAsset('valley.json')).json();
    const earth=forestEarth(world),poses=(await (await getAsset('models/tool-poses.json')).json())[chosen];
    let renderer;
    try { renderer = new THREE.WebGLRenderer({antialias:true, alpha:false, powerPreference:'low-power'}); }
    catch { return mapWalk(world,earth,poses); }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    // Real sun shadows: a soft shadow map that travels with the resident.
    const phone=Math.min(screen.width,screen.height)<760;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.12;
    host.append(renderer.domElement);
    // Final grade for the whole picture: a touch more colour and depth, plus a soft vignette.
    renderer.domElement.style.filter='saturate(1.1) contrast(1.05)';
    const vignette=document.createElement('div');
    vignette.style.cssText='position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 45%,transparent 55%,rgba(20,30,20,.28) 100%)';
    host.append(vignette);
    const scene = new THREE.Scene();
    const sky = new THREE.CubeTextureLoader().setPath('../district/textures/').load(
        ['east','west','up','down','south','north'].map(face=>'district_terrain_sky_'+face+'.jpg'));
    sky.colorSpace=THREE.SRGBColorSpace;
    scene.background = sky;
    scene.fog = new THREE.FogExp2(0xbdd9e3, .008);
    const camera = new THREE.PerspectiveCamera(52, 1, .12, 175);
    function resize() {
        renderer.setSize(host.clientWidth, host.clientHeight);
        camera.aspect = host.clientWidth / Math.max(1,host.clientHeight);
        camera.updateProjectionMatrix();
    }
    resize(); window.addEventListener('resize',resize);
    scene.add(new THREE.HemisphereLight(0xd8eeff,0x9d956c,1.22));
    const sun = new THREE.DirectionalLight(0xffe5af,1.85);
    sun.position.set(-40,70,22); scene.add(sun); scene.add(sun.target);
    sun.castShadow=true;
    sun.shadow.mapSize.set(phone?1024:2048,phone?1024:2048);
    const shadowReach=phone?20:28;
    Object.assign(sun.shadow.camera,{left:-shadowReach,right:shadowReach,top:shadowReach,bottom:-shadowReach,near:1,far:170});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias=-.0006; sun.shadow.normalBias=.04; sun.shadow.radius=5;sun.shadow.blurSamples=12;
    let shadowsReady=false;const sunDir=new THREE.Vector3();
    function castShadows(){
        scene.traverse(o=>{
            if(!o.isMesh||o===land)return;
            const m=Array.isArray(o.material)?o.material[0]:o.material;
            if(!m||m.transparent||o.renderOrder>0)return;
            o.castShadow=true;o.receiveShadow=true;
        });
        land.receiveShadow=true;shadowsReady=true;
    }
    function followSun(p){
        if(!shadowsReady)castShadows();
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
    const {width,depth} = world;
    const x0=world.x-.5, z0=world.z-.5;
    const ground=(x,z)=>surveyHeight(world,x,z);
    const vertices=[], uvs=[], triangles=[];
    const {cols,rows}=earth;
    for(let j=0;j<rows;j++) for(let i=0;i<cols;i++) {
        const x=x0+i*.5,z=z0+j*.5;
        vertices.push(x,ground(x,z),z);uvs.push(i/(cols-1),1-j/(rows-1));
        const k=j*cols+i;
        if(i%2===0&&j%2===0&&i+2<cols&&j+2<rows)triangles.push(k,k+2*cols,k+2,k+2,k+2*cols,k+2*cols+2);
    }
    const terrain = new THREE.BufferGeometry();
    terrain.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    terrain.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    terrain.setAttribute('soilChurn',new THREE.BufferAttribute(new Float32Array(vertices.length/3),1));
    terrain.setIndex(triangles); terrain.computeVertexNormals();
    const grain=await texture('soil-detail.jpg');
    grain.colorSpace=THREE.NoColorSpace; grain.wrapS=grain.wrapT=THREE.RepeatWrapping;
    const land = new THREE.Mesh(terrain,new THREE.MeshLambertMaterial({map:await texture('ground.jpg')}));
    const overlay=createPlotSelection(),light=createGardenLight(THREE,scene,world,ground,sun);
    const bedPixels=new Uint8Array(width*depth*4);
    const bedMap=new THREE.DataTexture(bedPixels,width,depth);bedMap.needsUpdate=true;
    land.material.onBeforeCompile=shader=>{
        shader.uniforms.soilDetail={value:grain};shader.uniforms.bedMap={value:bedMap};
        shader.vertexShader='attribute float soilChurn;varying float disturbedDepth;varying vec2 soilXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nsoilXZ=position.xz;disturbedDepth=soilChurn;');
        shader.fragmentShader='varying float disturbedDepth;uniform sampler2D soilDetail;uniform sampler2D bedMap;varying vec2 soilXZ;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
            #include <map_fragment>
            float grit=texture2D(soilDetail,soilXZ*.47).r+texture2D(soilDetail,vec2(soilXZ.y,-soilXZ.x)*.23).r-1.;
            diffuseColor.rgb*=1.+grit*.62;
            // Large soft patches of lush and sun-dried grass so the ground never looks tiled.
            float macro=texture2D(soilDetail,soilXZ*.019).r*.6+texture2D(soilDetail,soilXZ*.0071+.31).r*.4;
            diffuseColor.rgb*=mix(vec3(.86,.95,.80),vec3(1.10,1.04,.86),smoothstep(.32,.68,macro));
            vec2 cell=soilXZ-vec2(${x0.toFixed(1)},${z0.toFixed(1)});
            vec2 maskUV=(floor(cell)+.5)/vec2(${width}.0,${depth}.0);
            vec4 bedData=texture2D(bedMap,maskUV);
            vec2 local=fract(cell)-.5;
            if(bedData.g>.5 && dot(local,local)<.19*.19)discard;
            float micro=texture2D(soilDetail,soilXZ*3.3).r-.5;
            float rowLight=.92+micro*.27;
            diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.085,.045,.027),vec3(.235,.134,.070),smoothstep(-.083,.060,disturbedDepth))*rowLight*(1.+grit*.85),bedData.r);
        `);
    };
    light.applyTerrain(land.material);
    const shade=land.material.onBeforeCompile;
    land.material.onBeforeCompile=function(shader,...args){shade.call(this,shader,...args);overlay.applyShader(shader);};
    scene.add(land);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(width-1,depth-1,width-1,depth-1),new THREE.MeshPhongMaterial({transparent:true,depthWrite:false,vertexColors:true,color:0xffffff,shininess:140,specular:0x2c4a48,envMap:sky,reflectivity:.11}));
    water.rotation.x=-Math.PI/2; water.position.set(x0+(width-1)/2,riverLevel,z0+(depth-1)/2); scene.add(water);
    const waterVerts=water.geometry.getAttribute('position'),waterColors=[];
    for(let i=0;i<waterVerts.count;i++){
        const depthHere=clamp((riverLevel-ground(water.position.x+waterVerts.getX(i),water.position.z-waterVerts.getY(i)))/2.3,0,1);
        const color=new THREE.Color(0x5e9f8c).lerp(new THREE.Color(0x1f6c78),Math.sqrt(depthHere));
        waterColors.push(color.r,color.g,color.b,.34+.52*depthHere);
    }
    water.geometry.setAttribute('color',new THREE.Float32BufferAttribute(waterColors,4));
    const groups = new Map(),undergrowth=new Map();
    for(const [x,z,type,rotation] of world.plants) {
        if (!groups.has(type)) groups.set(type,[]);
        groups.get(type).push([x,z,rotation]);
    }
    // Leaf and blade edges are cut out of textures that carry leaf colour under the
    // cut, so the smaller mip levels stay green and distant crowns stay steady.
    const cutout=(map,side=THREE.DoubleSide)=>new THREE.MeshLambertMaterial({map,side,alphaTest:.4});
    const breeze={value:0},sunView={value:new THREE.Vector3(0,1,0)};
    // Physical contact with the forest: trunks and rocks are solid, bushes bend away
    // from the resident and slow them down, a bumped tree shakes its crown.
    const walker={value:new THREE.Vector3(0,-99,0)},treeBump={value:new THREE.Vector4(0,0,-100,0)};
    const solids=new Map(),brush=new Map(),cellOf=(x,z)=>Math.floor(x/4)+','+Math.floor(z/4);
    const trunkRadius={forest_oak:.42,forest_birch:.24,forest_pine:.32,forest_spruce:.36,wild_rock:.5};
    const brushRadius={wild_berry:.55,wild_fern:.5,wild_heather:.42,wild_flowers:.3,wild_grass:.3};
    for(const [x,z,type] of world.plants){
        const r=trunkRadius[type],b=brushRadius[type],key=cellOf(x,z);
        if(r){if(!solids.has(key))solids.set(key,[]);solids.get(key).push([x,z,r,type!=='wild_rock']);}
        if(b){if(!brush.has(key))brush.set(key,[]);brush.get(key).push([x,z,b]);}
    }
    function nearby(map,x,z,fn){
        const cx=Math.floor(x/4),cz=Math.floor(z/4);
        for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){const list=map.get((cx+i)+','+(cz+j));if(list)for(const e of list)fn(e);}
    }
    // Push the body out of trunks and rocks so it slides around them, not through.
    function collide(p,body){
        let bumped=null;
        for(let pass=0;pass<2;pass++)nearby(solids,p.x,p.z,([x,z,r,tree])=>{
            const dx=p.x-x,dz=p.z-z,d=Math.hypot(dx,dz),min=r+body;
            if(d<min&&d>1e-4){p.x=x+dx/d*min;p.z=z+dz/d*min;if(tree)bumped=[x,z];}
        });
        return bumped;
    }
    function thicket(x,z){
        let drag=0;
        nearby(brush,x,z,([bx,bz,r])=>{const d=Math.hypot(x-bx,z-bz);if(d<r+.25)drag=Math.max(drag,1-d/(r+.25));});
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
        const riverShader=`
            uniform float forestTime;
            uniform vec4 disturbances[6];
            varying vec2 riverXZ;
            float riverWave(vec2 p){
                float t=forestTime;
                float h=.066*sin(dot(p,vec2(.83,.56))-1.8*t)+.035*sin(dot(p,vec2(-.52,1.42))-2.1*t);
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
            float elevation=riverWave(riverXZ);
            float slopeX=(riverWave(riverXZ+vec2(.13,0.))-elevation)/.13;
            float slopeZ=(riverWave(riverXZ+vec2(0.,.13))-elevation)/.13;
            objectNormal=normalize(vec3(-slopeX,slopeZ,1.));
        `).replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.z+=elevation;');
        shader.uniforms.sunView=sunView;
        shader.fragmentShader='uniform float forestTime; uniform vec3 sunView; varying vec2 riverXZ;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
            #include <normal_fragment_maps>
            vec2 grain=vec2(.035*cos(riverXZ.x*3.8+riverXZ.y+forestTime),.028*sin(riverXZ.y*4.2-forestTime));
            normal=normalize(normal+mat3(viewMatrix)*vec3(grain.x,0.,grain.y));
        `).replace('#include <opaque_fragment>',`
            float fresnel=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
            float wind=dot(riverXZ,vec2(.71,2.7))-2.05*forestTime;
            float bend=.72*sin(riverXZ.x*1.37+riverXZ.y*.19-.63*forestTime);
            float glint=pow(max(0.,cos(wind+bend)),12.);
            float gustMask=.5+.5*sin(riverXZ.x*2.2-riverXZ.y*.22+.47*forestTime);
            float fine=pow(max(0.,cos(wind*2.25+bend*1.6)),9.);
            outgoingLight=mix(outgoingLight,vec3(.42,.66,.76),.03+.24*fresnel);
            vec3 halfDir=normalize(sunView+normalize(vViewPosition));
            float sunGlint=pow(max(dot(normal,halfDir),0.),220.);
            outgoingLight+=vec3(1.,.9,.7)*sunGlint*(1.6+2.4*fine);
            float shallow=1.-clamp((vColor.a-.34)/.035,0.,1.);
            float foamNoise=.5+.5*sin(riverXZ.x*7.1+riverXZ.y*5.3+forestTime*1.3)*sin(riverXZ.y*6.2-riverXZ.x*2.9-forestTime);
            float foam=smoothstep(.45,.95,shallow*(.55+.6*foamNoise));
            outgoingLight=mix(outgoingLight,vec3(.93,.96,.95),foam*.35);
            diffuseColor.a=max(diffuseColor.a,foam*.45);
            outgoingLight+=vec3(.07,.12,.13)*(glint*gustMask+.22*fine*gustMask*gustMask);
            #include <opaque_fragment>
        `);
    };
    await Promise.all([...groups.keys()].map(async type=>{
        const skin=type.startsWith('wild_')?'wild_plants':type;
        const [file,map]=await Promise.all([getAsset(type+'.mesh').then(r=>r.arrayBuffer()),texture('../district/textures/district_'+skin+'.png')]);
        // Tree crowns already carry a back for every leaf card. Drawing both sides of
        // both copies made lit and shaded leaves fight for the same pixels and flicker.
        const model=geometry(file);
        let side=type.startsWith('forest_')?THREE.FrontSide:THREE.DoubleSide;
        if(type.startsWith('wild_')&&type!=='wild_rock'){
            // Small plants are single cards: light both faces like the ground beneath.
            const count=model.getAttribute('position').count, order=Array.from(model.index.array);
            model.setAttribute('normal',new THREE.Float32BufferAttribute(new Array(count).fill([0,1,0]).flat(),3));
            for(let i=0,n=order.length;i<n;i+=3) order.push(order[i],order[i+2],order[i+1]);
            model.setIndex(order); side=THREE.FrontSide;
        }
        const entries=groups.get(type), mesh=new THREE.InstancedMesh(model,cutout(map,side),entries.length);
        const isTree=type.startsWith('forest_');
        const isGrass=type.startsWith('wild_')&&type!=='wild_rock';
        if(isTree||isGrass) mesh.material.onBeforeCompile=shader=>{
            shader.uniforms.windTime=breeze;shader.uniforms.walker=walker;shader.uniforms.treeBump=treeBump;
            const touch=isTree
                ?'{vec2 off=instanceMatrix[3].xz-treeBump.xy;float age=windTime-treeBump.z;if(dot(off,off)<.04&&age>0.&&age<2.5){float k=treeBump.w*exp(-2.2*age)*sin(age*13.);transformed.x+=crown*k*.5;transformed.z+=crown*k*.3;}}'
                :'{vec2 away=instanceMatrix[3].xz-walker.xz;float d=length(away);float near=1.-smoothstep(.15,1.05,d);if(near>0.){vec2 dir=away/max(d,.05);transformed.xz+=dir*crown*near*.38;transformed.y-=crown*near*.12;}}';
            const sway=isTree
                ?'float crown=smoothstep(2.,9.,position.y); transformed.x+=crown*(.065*sin(windTime+instanceMatrix[3].x*.6)+.032*sin(2.2*windTime+position.z));'
                :'float crown=smoothstep(0.,.9,position.y); transformed.x+=crown*.045*sin(1.7*windTime+instanceMatrix[3].x*.9+instanceMatrix[3].z*.4); transformed.z+=crown*.03*sin(2.3*windTime+instanceMatrix[3].z);';
            shader.vertexShader='uniform float windTime;uniform vec3 walker;uniform vec4 treeBump;varying float leafHeight;varying vec3 leafTint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\n'+sway+touch+'\nleafHeight=crown;float seed=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);leafTint=mix(vec3(.90,1.,.86),vec3(1.08,1.02,.82),seed);');
            shader.fragmentShader='varying float leafHeight;varying vec3 leafTint;\n'+shader.fragmentShader
                .replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb*=leafTint*mix(.62,1.08,leafHeight);')
                .replace('#include <opaque_fragment>','outgoingLight+=diffuseColor.rgb*vec3(.20,.24,.08)*leafHeight;\n#include <opaque_fragment>');
        };
        model.computeBoundingBox();
        const positions=model.getAttribute('position'),bottom=model.boundingBox.min.y;
        const roots=[];
        for(let i=0;i<positions.count;i++)if(positions.getY(i)<bottom+.035){
            roots.push([positions.getX(i),positions.getY(i),positions.getZ(i)]);
        }
        const pose=new THREE.Object3D();
        entries.forEach(([x,z,turn],i)=>{
            pose.position.set(x,ground(x,z),z);
            pose.rotation.y=turn*Math.PI/2;
            if(isTree) pose.scale.setScalar(.94+.11*(.5+.5*Math.sin(x*13+z*7)));
            pose.updateMatrix();
            const m=pose.matrix.elements;
            if(!isTree&&type!=='wild_rock')tiltGardenBase(m,ground,x,z,.34);
            let seat=Infinity;
            for(const [rx,ry,rz] of roots){
                const wx=x+m[0]*rx+m[8]*rz,wz=z+m[2]*rx+m[10]*rz;
                seat=Math.min(seat,ground(wx,wz)-(m[1]*rx+m[5]*ry+m[9]*rz));
            }
            m[13]=seat-(isTree?.045:.018);
            mesh.setMatrixAt(i,pose.matrix);
            if(!isTree && type!=='wild_rock'){
                const key=Math.round(x)+','+Math.round(z);
                if(!undergrowth.has(key))undergrowth.set(key,[]);
                undergrowth.get(key).push([mesh,i]);
            }
        });
        scene.add(mesh);
    }));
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
    const heights={resident:1.76,horse:1.75,wolf:.86,husky:.66,stag:1.9,deer:1.43,fox:.57};
    async function spawn(type){
        const actor=await loadForestActor(type,heights[type],type==='resident'?chosen:type);
        const shadow=new THREE.Mesh(shadePlane,shadeMaterial);
        const size=type==='fox'?.85:['deer','horse','stag'].includes(type)?1.8:1;
        shadow.scale.set(size,size*1.2,1);
        actorShadows.push({body:actor.body,shadow});scene.add(actor.body,shadow);
        return actor;
    }

    const wildlife=createWildlife(world),animals=wildlife.animals;
    const [person]=await Promise.all([spawn('resident'),...animals.map(async a=>{a.actor=await spawn(a.type);})]);
    const resident=person.body;
    resident.rotation.order='YXZ';
    const joints=person.joints;
    const [swimLine,restLine]={resident:[1.02,1.41],mark:[1.10,1.42],lina:[1.12,1.43],ilya:[1.12,1.45]}[chosen];
    const prize=makeCatchFish(),rewardPoint=new THREE.Vector3();
    prize.visible=false;scene.add(prize);
    let yaw=0, pitch=.39, side=0, forward=0, look=null, joystick=null, target=null;
    const keys=new Set(), ray=new THREE.Raycaster();
    const motionState=residentMotion();
    const fishing=fishingTrip(world,earth,()=>resident.position,p=>{
        target=p?new THREE.Vector3(p.x,ground(p.x,p.z),p.z):null;if(!p)motionState.stop();hint.hidden=true;
    },person.react);
    const garden=gardenWork(world,earth,poses,()=>resident.position,p=>{
        target=p?new THREE.Vector3(p.x,ground(p.x,p.z),p.z):null;if(!p)motionState.stop();
    },()=>fishing.interrupt(),overlay);
    const life=lifeHud(earth,garden,p=>{
        fishing.interrupt();target=new THREE.Vector3(p.x,ground(p.x,p.z),p.z);
    },person.react);
    const focusRing=new THREE.Mesh(new THREE.RingGeometry(.45,.50,40),
        new THREE.MeshBasicMaterial({color:0xbaf5cf,side:THREE.DoubleSide,transparent:true,opacity:.88,depthWrite:false}));
    const ringNormal=new THREE.Vector3(),ringAxis=new THREE.Vector3(0,0,1),pinPoint=new THREE.Vector3();
    scene.add(focusRing);
    const spade=await loadGardenSpade();spade.visible=false;scene.add(spade);
    const cottage=createCottageGarden(THREE,scene,world,ground,earth,light);let landscapeRevision=-1;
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
    function reset() {
        buoySpeed=floatSpeed=0;garden.cancel();motionState.stop();fishing.reset();
        resident.position.set(-4,ground(-4,36),36); resident.rotation.y=Math.PI-1.17;
        yaw=-1.17; pitch=.65; target=null;
    }
    reset(); document.querySelector('#center').onclick=reset;
    function setStick(e) {
        garden.cancel();fishing.interrupt();
        const r=pad.getBoundingClientRect();
        let x=(e.clientX-r.left-r.width/2)/35, y=(r.top+r.height/2-e.clientY)/35;
        const mag=Math.max(1,Math.hypot(x,y)); side=x/mag;forward=y/mag;
        stick.style.transform='translate('+side*24+'px,'+(-forward*24)+'px)'; target=null;
    }
    pad.onpointerdown=e=>{if(joystick!==null)return;joystick=e.pointerId;pad.setPointerCapture(joystick);setStick(e);hint.hidden=true;};
    pad.onpointermove=e=>{if(e.pointerId===joystick)setStick(e);};
    function release() {joystick=null;side=forward=0;stick.style.transform='';}
    pad.onlostpointercapture=release;
    const canvas=renderer.domElement;
    function fieldPoint(e){
        const r=canvas.getBoundingClientRect();
        ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},camera);
        return plotGroundPoint(ray.ray,world,land);
    }
    // Free build camera: in «Стройка» and while marking out ground the view leaves the
    // resident. One finger pans (when no tool is drawing), two fingers pan and pinch.
    const camFocus=new THREE.Vector3(),touches=new Map();let zoom=1,freeCam=false,pinch=null;
    const panBy=(dx,dy)=>{
        const k=.018*follow0()*zoom,c=Math.cos(yaw),s=Math.sin(yaw);
        camFocus.x+=(dx*c+dy*s)*k;camFocus.z+=(-dx*s+dy*c)*k;
        camFocus.x=clamp(camFocus.x,x0+3,x0+width-4);camFocus.z=clamp(camFocus.z,z0+3,z0+depth-4);
        camFocus.y=ground(camFocus.x,camFocus.z);
    };
    function follow0(){return 9;}
    canvas.addEventListener('wheel',e=>{if(!freeCam)return;e.preventDefault();zoom=clamp(zoom*Math.exp(e.deltaY*.0012),.45,3.4);},{passive:false});
    canvas.addEventListener('pointerdown',e=>{touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if(freeCam&&touches.size===2){if(garden.selection)garden.cancel();look=null;
            const [a,b]=[...touches.values()];pinch={d:Math.hypot(a.x-b.x,a.y-b.y),mx:(a.x+b.x)/2,my:(a.y+b.y)/2};}},true);
    canvas.addEventListener('pointermove',e=>{if(!touches.has(e.pointerId))return;touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if(pinch&&touches.size===2){const [a,b]=[...touches.values()],d=Math.hypot(a.x-b.x,a.y-b.y),mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
            zoom=clamp(zoom*pinch.d/Math.max(20,d),.45,3.4);panBy(-(mx-pinch.mx),-(my-pinch.my));pinch={d,mx,my};e.stopImmediatePropagation();}},true);
    const lift=e=>{touches.delete(e.pointerId);if(touches.size<2)pinch=null;};
    canvas.addEventListener('pointerup',lift,true);canvas.addEventListener('pointercancel',lift,true);
    canvas.onpointerdown=e=>{if(look||pinch)return;if(garden.enabled){garden.begin(fieldPoint(e));movePlotBadge(e);}look={id:e.pointerId,x:e.clientX,y:e.clientY,moved:0};canvas.setPointerCapture(e.pointerId);};
    canvas.onpointermove=e=>{
        if(!look||e.pointerId!==look.id)return;
        if(garden.selection){look.fieldEvent=e;return;}
        const dx=e.clientX-look.x,dy=e.clientY-look.y;
        look.moved+=Math.hypot(dx,dy);
        if(freeCam&&!garden.enabled)panBy(-dx,-dy);
        else {yaw+=dx*.005;pitch=clamp(pitch+dy*.003,.16,.95);}
        look.x=e.clientX;look.y=e.clientY;
    };
    canvas.onpointerup=e=>{
        if(!look||e.pointerId!==look.id)return;
        if(garden.enabled){garden.finish(fieldPoint(e));look=null;return;}
        if(garden.building){look=null;return;}
        if(look.moved<7) {
            const r=canvas.getBoundingClientRect();
            ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},camera);
            const now=performance.now()/1000,hit=ray.intersectObject(land)[0];
            const marker=float.position.clone().project(camera);
            const nearFloat=fishing.cast && Math.hypot((marker.x+1)*r.width/2+r.left-e.clientX,(1-marker.y)*r.height/2+r.top-e.clientY)<26;
            const surface=ray.ray.intersectPlane(waterPlane,waterHit);
            if(surface){
                waterPlane.constant=-waves.height(surface.x,surface.z,elapsed);
                ray.ray.intersectPlane(waterPlane,waterHit);
                waterPlane.constant=-riverLevel;
            }
            if(nearFloat)fishing.reel(now);
            else if(surface && surface.x>=x0 && surface.x<x0+width-1 && surface.z>=z0 && surface.z<z0+depth-1
                && ground(surface.x,surface.z)<surface.y && (!hit || ray.ray.origin.distanceTo(surface)<hit.distance+.035)){
                fishing.tap(surface.x,surface.z,now);waves.disturb(surface.x,surface.z,elapsed,.09);
            }else if(hit){life.open(hit.point,e);}
        }
        hint.hidden=true;look=null;
    };
    canvas.onlostpointercapture=()=>{if(look&&garden.selection)garden.cancel();look=null;};
    window.addEventListener('keydown',e=>{keys.add(e.code);});
    window.addEventListener('keyup',e=>keys.delete(e.code));
    window.addEventListener('blur',()=>{keys.clear();release();look=null;});
    const stepSoil=soilFootsteps(earth);
    const ambience=createAmbience(THREE,scene,world,ground,riverLevel);
    let last=0, elapsed=0, stuck=0;
    function frame(now) {
        const dt=last?Math.min(.15,(now-last)/1000):0;last=now;elapsed+=dt;
        if(look?.fieldEvent&&garden.selection){
            const e=look.fieldEvent;look.fieldEvent=null;garden.drag(fieldPoint(e));movePlotBadge(e);
        }
        const f=garden.building?0:forward+Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
        const h=garden.building?0:side+Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
        let dx=f*Math.sin(yaw)-h*Math.cos(yaw),dz=f*Math.cos(yaw)+h*Math.sin(yaw);
        const p=resident.position;
        if(f||h){target=null;garden.cancel();fishing.interrupt();}
        let remaining=null;
        if(target){
            dx=target.x-p.x;dz=target.z-p.z;remaining=Math.hypot(dx,dz);
            if(remaining<.035){dx=dz=0;target=null;motionState.stop();}
            else {dx/=remaining;dz/=remaining;}
        }
        const movement=motionState.update(dx,dz,remaining,riverLevel-ground(p.x,p.z),dt);
        const pace=movement.speed;
        if(pace>.01){
            const step=remaining===null?dt:Math.min(dt,remaining/pace);
            // Ground physics: uphill is slower, downhill a little faster, a cliff
            // steeper than about 40 degrees cannot be climbed; bushes hold the legs back.
            const ahead=.45/pace,nx=p.x+movement.vx*ahead,nz=p.z+movement.vz*ahead;
            const grade=(ground(nx,nz)-ground(p.x,p.z))/.45;
            let terrain=grade>0?1/(1+grade*1.6):1+Math.min(.25,-grade*.5);
            if(grade>.85)terrain=0;
            terrain*=1-.42*thicket(p.x,p.z);
            p.x=clamp(p.x+movement.vx*step*terrain,x0+3,x0+width-4);
            p.z=clamp(p.z+movement.vz*step*terrain,z0+3,z0+depth-4);
            const bx=p.x,bz=p.z,bumped=collide(p,.28);
            // A tapped spot behind a trunk or up a cliff: give up instead of pushing forever.
            if(target){stuck=(Math.hypot(p.x-bx+movement.vx*step*terrain,p.z-bz+movement.vz*step*terrain)<pace*step*.25)?stuck+dt:0;if(stuck>.9){target=null;motionState.stop();stuck=0;}}
            if(bumped&&(treeBump.value.x!==bumped[0]||elapsed-treeBump.value.z>1.2))treeBump.value.set(bumped[0],bumped[1],elapsed,Math.min(.35,pace*.09));
            const desired=Math.atan2(movement.vx,movement.vz)+Math.PI;
            const turn=Math.atan2(Math.sin(desired-resident.rotation.y),Math.cos(desired-resident.rotation.y));
            resident.rotation.y+=clamp(turn,-dt*9,dt*9);
        }
        stepSoil(p.x,p.z,movement.vx,movement.vz,dt);
        const floorY=ground(p.x,p.z),depthHere=riverLevel-floorY;
        const swimming=clamp((depthHere-.68)/.57,0,1);
        if(swimming>0){
            const stroke=clamp((pace-.05)/.9,0,1);
            const equilibrium=waves.height(p.x,p.z,elapsed)-(restLine+(swimLine-restLine)*stroke);
            const height=Math.max(floorY,equilibrium);
            // Exact critically damped spring remains stable on slow mobile frames.
            const offset=p.y-height,impulse=buoySpeed+7*offset,decay=Math.exp(-7*dt);
            p.y=Math.max(floorY,height+(offset+impulse*dt)*decay);
            buoySpeed=(buoySpeed-7*impulse*dt)*decay;
            p.z=clamp(p.z+swimming*.09*dt,z0+3,z0+depth-4);
        }else {p.y=floorY;buoySpeed=0;}
        garden.update(dt);fishing.update(now/1000);
        const cast=fishing.cast;
        const landing=cast&&cast.landing;
        const haul=landing?clamp((now/1000-landing.start)/1.2,0,1):0;
        const work=garden.action,dig=work?.kind==='dig',phase=work?work.time/work.duration:0;
        const equip=cast?clamp((now/1000-cast.time)/1.2,0,1):1;
        resident.rotation.x=work?work.pitch:0;
        if(work){resident.rotation.y=work.yaw;resident.position.y=work.floor;person.play(work.kind,24,dt,phase);
            if(work.kind==='harvest')fitHarvestContacts(joints,work,phase,ground);}
        else if(landing)person.play('reel',24,dt);
        else if(cast&&equip<1)person.play('equip',24,dt,equip);
        else if(cast)person.play('fish',24,dt);
        else if(swimming>.4)person.play(pace>.18?'swim':'tread',pace>.18?24*(.72+.2*pace):24,dt);
        else if(pace<.2)person.play('idle',24,dt);
        else if(pace<2.2)person.play('walk',24*1.05*pace/1.38,dt);
        else person.play('run',24*.72*pace/2.14,dt);
        prize.visible=!!landing;
        spade.visible=!!dig;
        if(dig){
            if(phase<.20||phase>=.92)restTool(spade,resident,phase<.20?poses.digPickup:poses.digDrop);
            else placeGardenSpade(spade,joints);
        }

        if(landscapeRevision!==earth.revision){light.syncLandscape(earth.landscape);landscapeRevision=earth.revision;}
        cottage.update(p.x,p.z,elapsed);
        soilVisual.update(garden,spade,joints);
        plants.update(p.x,p.z,elapsed,work);plants.carry(work,joints.seedr);updateClumps(p.x,p.z);
        rod.visible=!!cast;thread.visible=float.visible=!!cast && equip>=1;
        if(cast){
            resident.rotation.y=Math.atan2(cast.x-p.x,cast.z-p.z)+Math.PI;
            if(equip<.30)restTool(rod,resident,poses.equipPickup);
            else placeGardenSpade(rod,joints);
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
                prize.userData.coat.color.set(landing.perch?0xa6ad70:0xc4a4a2);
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
        wildlife.update(dt,p);
        for(const a of animals){
            a.actor.body.position.set(a.x,ground(a.x,a.z),a.z);
            a.actor.body.rotation.y=a.yaw+Math.PI;
            a.actor.play(a.mood,a.rate,dt);
        }
        for(const {body,shadow} of actorShadows){
            const {x,y,z}=body.position;
            const normal=shadow.up.set(ground(x-.3,z)-ground(x+.3,z),.6,ground(x,z-.3)-ground(x,z+.3)).normalize();
            shadow.visible=ground(x,z)>=riverLevel;
            shadow.position.set(x,y+.045,z);
            shadow.quaternion.setFromUnitVectors(shadeAxis,normal);
        }
        waves.ripples.forEach((r,i)=>disturbances[i].set(r.x,r.z,r.time,r.force));
        breeze.value=elapsed;
        const reach=cast?Math.hypot(cast.x-p.x,cast.z-p.z):0;
        if(garden.building!==freeCam){freeCam=garden.building;
            if(freeCam){camFocus.copy(p);zoom=1.7;}else {zoom=1;pinch=null;}}
        if(!freeCam&&zoom!==1)zoom=1;
        const fc=freeCam?camFocus:p;
        const follow=(9+(freeCam?0:Math.max(0,reach-4)*.48))*zoom;
        const distance=follow*Math.cos(pitch);
        const cx=fc.x-Math.sin(yaw)*distance,cz=fc.z-Math.cos(yaw)*distance;
        camera.position.set(cx,Math.max(fc.y+1.35+follow*Math.sin(pitch),ground(cx,cz)+1.4),cz);
        if(freeCam)camera.lookAt(fc.x,fc.y+.6,fc.z);
        else camera.lookAt(p.x+(cast?(cast.x-p.x)*.23:0),p.y+1.4,p.z+(cast?(cast.z-p.z)*.23:0));
        camera.updateMatrixWorld();
        focusRing.visible=ground(p.x,p.z)>=riverLevel-.05;
        focusRing.position.set(p.x,ground(p.x,p.z)+.065,p.z);
        ringNormal.set(ground(p.x-.3,p.z)-ground(p.x+.3,p.z),.6,ground(p.x,p.z-.3)-ground(p.x,p.z+.3)).normalize();
        focusRing.quaternion.setFromUnitVectors(ringAxis,ringNormal);
        life.update(now,p,(b,height)=>{
            pinPoint.set(b.x,ground(b.x,b.z)+(height??(b.crop==='wheat'?1.02:.48)),b.z).project(camera);
            if(pinPoint.z < -1||pinPoint.z>1||Math.abs(pinPoint.x)>1||Math.abs(pinPoint.y)>1)return null;
            return {x:(1+pinPoint.x)*host.clientWidth/2,y:(1-pinPoint.y)*host.clientHeight/2};
        },fishing);
        rewardPoint.copy(p);rewardPoint.y+=2.05;rewardPoint.project(camera);
        fishing.positionReward((1+rewardPoint.x)*host.clientWidth/2,(1-rewardPoint.y)*host.clientHeight/2,now/1000);
        walker.value.copy(p);ambience.update(dt,elapsed,p,pace,depthHere>.05);followSun(freeCam?camFocus:p);sunView.value.copy(sun.position).sub(sun.target.position).transformDirection(camera.matrixWorldInverse);renderer.render(scene,camera);requestAnimationFrame(frame);
    }
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();statusBox.hidden=false;statusBox.textContent='Система приостановила 3D. Обнови страницу для продолжения.';});
    frame(performance.now());statusBox.hidden=true;
}
play().catch(err=>{
    statusBox.hidden=false;
    statusBox.textContent='Не удалось открыть тропу. '+err.message;
    const reload=document.createElement('button');reload.textContent='Повторить';reload.onclick=()=>location.reload();statusBox.append(document.createElement('br'),reload);
});
