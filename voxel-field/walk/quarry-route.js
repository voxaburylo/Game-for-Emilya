'use strict';

// Дорога задана продольной координатой. Помощник держит полосу на повороте,
// игрок управляет скоростью, смещением, взвешиванием и выгрузкой.
function quarryRoad(route){
    const port=route.id==='port',end=route.length;
    function sample(m){
        const u=clamp((m-28)/(end-45),0,1)*Math.PI;
        const x=(port?-14:9)*Math.sin(u)**2*(port?Math.cos(u*2):1);
        const y=(port?1.55:1.05)*Math.sin(u)**2;
        return {x,y,z:m};
    }
    function pose(m,lane=0){
        const a=sample(m-.5),b=sample(m+.5),p=sample(m);
        p.yaw=Math.atan2(b.x-a.x,1);
        p.pitch=-Math.atan2(b.y-a.y,Math.hypot(b.x-a.x,1));
        p.x-=Math.cos(p.yaw)*lane;p.z+=Math.sin(p.yaw)*lane;
        return p;
    }
    return pose;
}
function quarryDrive(job){
    const trip=job.state.trip,route=job.route(),road=quarryRoad(route);
    let speed=0,gate=trip.weighed?1:0,tilt=0,unloading=false,paid=0,elapsed=0;
    function stop(){return trip.weighed?route.length:18;}
    function action(){
        if(unloading||paid||speed!==0||trip.m!==stop()||Math.abs(trip.lane)>1)return false;
        if(!trip.weighed)return job.weigh();
        unloading=true;elapsed=0;
        return true;
    }
    function advance(dt,gas,reverse,steer){
        if(paid)return;
        if(unloading){
            elapsed+=dt;
            tilt=clamp(Math.min(elapsed/1.8,(4.2-elapsed)/1.35),0,1);
            if(elapsed>=4.2){paid=job.deliver();unloading=false;}
            return;
        }
        if(trip.weighed&&gate<1){gate=Math.min(1,gate+dt*1.05);return;}
        const delta=stop()-trip.m,brake=reverse&&speed>0;
        const target=brake?0:reverse?-3.8:gas?Math.min(11.7-trip.cargo*.5,Math.sqrt(10*delta)):0;
        const accel=brake||speed>target?7:4.1-trip.cargo*.28;
        speed+=clamp(target-speed,-dt*accel,dt*accel);
        const at=road(trip.m);
        const moved=speed*dt*Math.cos(at.pitch)*Math.cos(at.yaw);
        trip.m=clamp(trip.m+moved,0,stop());
        if(trip.m===stop()||trip.m===0)speed=0;
        const align=stop()-trip.m<6||Math.abs(trip.m-18)<5;
        trip.lane=clamp(trip.lane+(align||!steer?-trip.lane*2.7*dt:steer*Math.abs(moved)*.41),-1.6,1.6);
    }
    return {trip,route,road,advance,action,stop,get speed(){return speed;},get gate(){return gate;},
        get tilt(){return tilt;},get elapsed(){return elapsed;},get unloading(){return unloading;},get paid(){return paid;}};
}

function quarryRouteScene(T,job,run){
    const {road,trip,route}=run,L=route.length,port=route.id==='port';
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(53,1,.15,245);
    const sun=new T.DirectionalLight(0xffefd3,2.18);
    scene.background=new T.Color(0xaed9ed);scene.fog=new T.FogExp2(0xc1dde2,.0107);
    scene.add(sun,sun.target,new T.HemisphereLight(0xe6f4ff,0xd4b389,1.95));
    sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
    Object.assign(sun.shadow.camera,{left:-20,right:20,bottom:-20,top:20,near:.1,far:90});
    sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.035;
    const dark=0x22343e,ivory=0xfff1cf,yellow=0xffb624,rust=0xc5522e,blue=0x27697a,
        iron=0x627884,grey=0xa7b1ac,green=0x187452,soil=job.site.id==='stone'?0x909198:0xeaca8c;
    let seed=42;
    const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
    const box=new T.BoxGeometry(),can=new T.CylinderGeometry(1,1,1,14),
        cone=new T.ConeGeometry(1,1,8),rock=new T.DodecahedronGeometry(1);
    const batches=new Map(),o=new T.Object3D(),mat=new T.MeshStandardMaterial({roughness:.86});
    function shape(g,x,y,z,w,h,d,col,yaw=0,pitch=0,roll=0){
        if(!batches.has(g))batches.set(g,[]);
        o.position.set(x,y,z);o.rotation.set(pitch,yaw,roll,'YXZ');o.scale.set(w,h,d);o.updateMatrix();
        batches.get(g).push([o.matrix.clone(),col]);
    }
    const b=(...a)=>shape(box,...a);
    function label(text,x,y,z,w,h,color='#155045'){
        const c=document.createElement('canvas');c.width=512;c.height=128;
        const ctx=c.getContext('2d');
        ctx.fillStyle=color;ctx.fillRect(0,0,512,128);
        ctx.lineWidth=5;ctx.strokeStyle='#fff8e0';ctx.strokeRect(8,8,496,112);
        ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='800 64px system-ui';
        ctx.fillStyle='#fff8e0';ctx.fillText(text,256,65,470);
        const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;
        const sign=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:t}));
        sign.rotation.y=Math.PI;sign.position.set(x,y,z);scene.add(sign);return sign;
    }
    function texture(name,x,y){
        const tex=new T.TextureLoader().load('models/'+name+'.webp');
        tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(x,y);tex.anisotropy=4;
        return tex;
    }
    function flat(w,d,x,y,z,color,map){
        const m=new T.Mesh(new T.PlaneGeometry(w,d).rotateX(-Math.PI/2),new T.MeshStandardMaterial({color,map}));
        m.position.set(x,y,z);m.receiveShadow=true;scene.add(m);
    }
    const grass=texture('ground-grass',12,12);
    if(port){
        flat(180,182,0,-.24,-9,0x8aaa79,grass);
        flat(180,102,0,-.24,179,0x97ab70,grass);
        flat(235,280,0,-1.6,105,0x348c9f,null);
        flat(72,79,0,-.16,184,0x8c9b9a,texture('ground-gravel',10,10));
    }else flat(210,236,0,-.24,76,0x99ad69,grass);
    if(port){
        for(const z of [82,128]){
            b(0,-1.15,z,180,1.81,.38,iron);
            for(let i=-13;i<=13;i++){
                if(Math.abs(i*3-road(z).x)<5)continue;
                shape(rock,i*3,-1.62,z,1.8+rnd(),1.33+rnd(),2+rnd(),i%2?0x756b60:0x8a837c,rnd());
            }
        }
    }
    // Непрерывная лента с обочинами. Через реку полотно идёт по эстакаде.
    const points=[],uv=[],faces=[];
    for(let i=-12;i<=L+20;i++){
        for(const s of [-1,1]){
            const p=road(i,s*3.85);
            points.push(p.x,p.y,p.z);uv.push((s+1)/2,i/7);
            if(i%4===0)b(p.x,p.y+.03,p.z,.13,.035,3.6,ivory,p.yaw,p.pitch);
        }
        const k=points.length/3-2;
        if(k)faces.push(k-2,k-1,k,k,k-1,k+1);
        const p=road(i);
        if(i>0&&i<L-1&&i%6===0&&Math.abs(i-18)>4){
            const q=road(i,-2.78);
            b(q.x,q.y+.035,q.z,.13,.045,2.6,yellow,p.yaw,p.pitch);
        }
        const bridge=port&&i>=80&&i<=130;
        if(i%2===0){
            b(p.x,p.y-.56,p.z,8.65,1.05,3.2,bridge?iron:0x958474,p.yaw,p.pitch);
            if(!bridge)shape(rock,p.x,p.y-2.78,p.z,9.4,2.73,5.4,0x918064,p.yaw);
            for(const s of [-1,1]){
                const r=road(i,4.05*s);
                if(bridge){
                    b(r.x,r.y+.5,r.z,.17,1.12,.17,dark,p.yaw);
                    for(const h of [.35,.98])b(r.x,r.y+h,r.z,.135,.15,3.15,h>.5?yellow:grey,p.yaw,p.pitch);
                }else if(i%8===0&&i>27&&i<L-12){
                    b(r.x,r.y+.44,r.z,.18,.92,.18,ivory,p.yaw);
                    b(r.x,r.y+.68,r.z,.19,.2,.19,dark,p.yaw);
                }
            }
        }
    }
    const strip=new T.BufferGeometry();
    strip.setAttribute('position',new T.Float32BufferAttribute(points,3));strip.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    strip.setIndex(faces);strip.computeVertexNormals();
    const asphalt=new T.Mesh(strip,new T.MeshStandardMaterial({color:0x67696e,map:texture('ground-gravel',1,1)}));
    scene.add(asphalt);asphalt.receiveShadow=true;
    // Лес, отвалы, стенки выемки и дальние сопки.
    for(const s of [-1,1]){
        for(let i=0;i<38;i++){
            const z=-25+i*7;
            shape(rock,s*(52+rnd()*34),-6,z,18+rnd()*16,13+rnd()*33,14+rnd()*9,i%3?0x728678:0x809490,rnd()*3);
        }
        for(let i=0;i<98;i++){
            const z=rnd()*(L+34)-10,x=road(z).x+s*(9+rnd()*31),h=2+rnd()*7;
            if(port&&(z>78&&z<133||z>L-40)||z>L-19&&Math.abs(x)<20)continue;
            if(i%3===0||z<15)shape(rock,x,-.36,z,1.4+rnd()*4,h*.61,1.6+rnd()*3,i%2?0x8c8475:0x898c86,rnd());
            else{
                b(x,h*.27,z,.25,h*.74,.25,0x584335);
                const shade=[0x306751,0x487a55,0x52805a,0x376451][i%4];
                for(let j=0;j<3;j++)shape(cone,x,h*(.39+j*.21),z,h*(.27-.045*j),h*.48,h*(.27-.045*j),shade,j);
            }
        }
    }
    // Весы, шлагбаум, будка оператора.
    function cabin(x,z,name){
        b(x,1.34,z,4.6,2.9,3.68,ivory);b(x,.44,z,4.68,.95,3.76,blue);
        for(let i=0;i<3;i++){
            b(x-1.4+i*1.36,1.68,z-1.86,1.27,1.31,.1,dark);
            b(x-1.4+i*1.36,1.75,z-1.93,1.14,1,.05,0x477180);
        }
        b(x,2.91,z,5.35,.28,4.6,blue);
        for(let j=0;j<17;j++)b(x-2.4+j*.3,3.07,z,.056,.1,4.6,iron);
        for(const side of [-1,1]){
            b(x+side*2.3,1.44,z,.15,2.88,3.64,iron);
            b(x+side*2.4,1.62,z,.08,1.2,3.13,dark);
            for(let i=-1;i<=1;i++)b(x+side*2.47,1.62,z+i,.06,1.04,.93,0x507780);
        }
        b(x,-.04,z,5,.36,4.16,grey);
        label(name,x,3.04,z-2.36,3.86,.94);
    }
    cabin(6.72,18,'ВЕСОВАЯ');
    for(const x of [-3.34,3.34])b(x,2.5,23,.19,5.1,.19,dark);
    const gantry=label('КОНТРОЛЬ ВЕСА',0,4.86,22.82,6.78,1.04,'#245372');
    for(let j=-3;j<=3;j++)b(j*.81,.035,12.7,.58,.065,.29,ivory);
    for(const s of [-1,1]){
        b(s*2.92,.08,18,.35,.16,8,yellow);
        for(let j=0;j<8;j++)b(s*2.92,.177,14.25+j,.37,.056,.5,dark);
        b(s*2.82,.61,22,.35,1.3,.38,yellow);
    }
    b(0,.028,18,5.51,.04,8,iron);
    for(let i=0;i<13;i++)b(0,.065,14.3+i*.612,5.48,.04,.069,grey);
    const arm=new T.Group();scene.add(arm);arm.position.set(2.82,1.08,22);
    for(let i=0;i<10;i++){
        const m=new T.Mesh(box,new T.MeshStandardMaterial({color:i%2?ivory:rust}));
        m.position.x=-.27-.54*i;m.scale.set(.55,.185,.14);arm.add(m);
    }
    const signal=new T.Mesh(new T.SphereGeometry(.22,10,7),new T.MeshBasicMaterial({color:0xff4025}));
    scene.add(signal);signal.position.set(2.82,1.54,22);
    for(const z of [5,26,L-12,L+5]){
        b(-4.46,3,z,.155,6.5,.155,dark);b(-3.77,6.1,z,1.58,.12,.16,iron);
        b(-3.12,6.04,z,.92,.22,.46,ivory);
    }
    // Разметка приёмного лотка и въездные ворота.
    for(const s of [-1,1]){
        b(s*3.45,2.73,L+4,.29,5.64,.29,blue);
        b(s*2.7,.07,L,.2,.09,9,green);
        for(let i=0;i<8;i++)b(s*2.7,.13,L-3.5+i,.21,.052,.4,ivory);
    }
    b(0,5.43,L+4,7.4,.38,.33,dark);
    label(route.name.toUpperCase(),0,5.29,L+3.79,6.8,1.28);
    b(0,.06,L-3,4.76,.08,1.82,dark);
    for(let i=-10;i<=10;i++)b(.22*i,.11,L-3,.12,.07,1.78,green);
    if(port){
        // Баржа, козловой кран, склад контейнеров и причальные тумбы.
        for(let i=0;i<6;i++){
            const x=(i%3-1)*16+(i<3?0:-17),z=i<3?222:110;
            b(x,-.34,z,13.5,2.32,4.8,blue);b(x,.78,z,13.6,.24,4.84,rust);
            for(let j=-1;j<=1;j++)b(x+3.55*j,2.1,z,3.42,2.36,4.1,[yellow,blue,rust][(j+i+1)%3]);
        }
        for(const x of [-12,-4]){
            b(x,6.6,L+10,.67,13.3,.7,yellow);
            b(x,1.22,L+10,1.38,2.5,1.6,dark);
            b(x,7,L+10,.45,13,.47,yellow,0,0,x===-12?-.48:.48);
        }
        b(-8,13,L+10,25,1.03,1.61,yellow);
        for(let i=-19;i<4;i++)b(i,13,L+9.15,.11,1.28,.16,rust,0,0,i%2?.69:-.69);
        for(const x of [-1,1])b(x,10,L+10,.061,6,.061,dark);
        b(0,7.32,L+10,3.1,.56,1.5,rust);
        for(let i=0;i<9;i++){
            const x=6+i%3*3.25,z=L+4+Math.floor(i/3)*6;
            const col=[rust,blue,green,yellow][i%4];
            b(x,1.25,z,3.08,2.6,5.79,col);
            for(const s of [-1,1]){
                b(x+s*1.42,1.25,z-2.94,.11,2.6,.12,iron);
                b(x+s*.62,1.24,z-2.946,.073,2.41,.09,grey);
                for(let j=-6;j<=6;j++)b(x+s*1.54,1.25,z+j*.416,.114,2.47,.125,col);
            }
        }
    }else{
        // Бетонный узел с накопительными силосами и крытой подачей.
        for(const x of [-11,-5.7,9.6]){
            const z=L+10;
            shape(can,x,9.7,z,2.38,10,2.38,ivory);
            shape(cone,x,3.85,z,2.35,3,2.35,blue,0,Math.PI);
            shape(cone,x,15.17,z,2.51,1.14,2.51,blue);
            for(const y of [5.4,12.5,14.7])shape(can,x,y,z,2.43,.44,2.43,blue);
            for(const s of [-1,1])for(const d of [-1,1])b(x+s*1.61,2.44,z+d*1.33,.29,5.1,.27,iron);
            for(let i=0;i<25;i++)b(x,5.4+i*.394,z-2.49,.75,.063,.14,iron);
            for(const s of [-1,1])b(x+s*.39,10,z-2.49,.08,10,.07,dark);
        }
        b(1.65,8.23,L+12,10,5,6,rust);
        for(let j=0;j<8;j++)b(-2.55+j*1.22,8.4,L+8.97,1.04,1.54,.18,dark);
        b(2,10.9,L+12,11,.35,6.7,iron);
        b(-11,5.9,L+4,2,1,17,blue,.5,-.54);
        for(const x of [-2.8,5.86])for(const z of [L+10,L+14])b(x,2.89,z,.52,6,.52,dark);
    }
    for(let i=0;i<19;i++){
        const x=(i-9)*6.9;
        shape(rock,x,-2,L+49+rnd()*8,14,7+18*rnd(),15,0x688378,2*rnd());
        if(port||Math.abs(x)>18)continue;
        b(x,1.7,L+23,6.95,4,1.8,iron);
        for(let j=0;j<5;j++)b(x-3+j*1.46,1.7,L+22.06,.06,4,.12,grey);
    }
    if(port){
        for(let i=0;i<210;i++){
            const x=rnd()*118-59,z=82+rnd()*45;
            if(Math.abs(x-road(z).x)>6)b(x,-1.56,z,.7+rnd()*2,.016,.14,0x79c4c6);
        }
        for(const x of [-34,32]){
            b(x,-.53,110,4,2.12,3.9,blue);
            b(x,1.19,110,3.4,1.76,3.26,ivory);
            b(x,1.58,108.33,2.92,.65,.09,dark);
            b(x,2.16,110,3.7,.24,3.69,rust);
        }
    }
    cabin(7,L-2,'ПРИЁМКА');
    for(const [geometry,items] of batches){
        const m=new T.InstancedMesh(geometry,mat,items.length);
        items.forEach(([matrix,col],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,new T.Color(col));});
        m.castShadow=m.receiveShadow=true;scene.add(m);
    }
    const truck=createTipper(T);scene.add(truck);
    const bulk=truck.getObjectByName('tipperSoil').material;
    bulk.map.dispose();
    bulk.map=texture(job.site.id==='stone'?'ground-gravel':'foundation-sand',1.5,2.5);
    bulk.color.setHex(job.site.id==='stone'?0xbec5cb:0xffd699);
    const flow=new T.InstancedMesh(rock,new T.MeshStandardMaterial({color:soil}),54);
    flow.frustumCulled=false;scene.add(flow);
    let wheel=0;
    function draw(renderer,dt){
        const p=road(trip.m,trip.lane);
        const lift=run.tilt,t=run.elapsed;
        gantry.visible=trip.m<25;
        arm.rotation.z=-run.gate*1.52;
        signal.material.color.setHex(trip.weighed?0x35ff88:0xff4025);
        truck.position.set(p.x,p.y+.068,p.z);
        truck.rotation.set(p.pitch,p.yaw,0,'YXZ');
        wheel+=run.speed*dt/.4;
        const turn=(road(trip.m+2).yaw-p.yaw)*1.36;
        for(const w of truck.userData.wheels){
            w.o.rotation.x=wheel;
            if(w.front)w.o.rotation.y=turn;
        }
        truck.userData.setLoad(trip.cargo/job.capacity()*(1-clamp((t-1.13)/1.66,0,1)),lift);
        flow.visible=t>1.16&&t<3;
        if(flow.visible){
            for(let i=0;i<flow.count;i++){
                const v=(t*1.9+i*.618)%1;
                o.position.set(p.x+Math.sin(91*i)*.86,1.18-1.15*v*v,p.z-2.59-v*.78);
                o.rotation.set(i,t*5,2*v);o.scale.setScalar(.065+i%4*.024);o.updateMatrix();
                flow.setMatrixAt(i,o.matrix);
            }
            flow.instanceMatrix.needsUpdate=true;
        }
        sun.position.set(p.x+22,p.y+36,p.z-14);sun.target.position.copy(truck.position);
        const aspect=innerWidth/innerHeight;
        if(camera.aspect!==aspect){camera.aspect=aspect;camera.updateProjectionMatrix();}
        const angle=Math.min(.94,t*.78);
        const yaw=p.yaw+angle,dist=aspect<.85?11.95+angle*Math.max(0,6.7/aspect-10.5):8.73;
        camera.position.set(p.x-Math.sin(yaw)*dist,p.y+5.04+1.48*angle,p.z-Math.cos(yaw)*dist);
        camera.lookAt(p.x+Math.sin(p.yaw)*3,p.y+1.28+angle*.1,p.z+Math.cos(p.yaw)*3-angle*3.4);
        globalThis.walkDiagnostics?.part(6);
        renderer.render(scene,camera);
    }
    function dispose(){
        const resources=new Set();
        scene.traverse(m=>{
            if(m.geometry)resources.add(m.geometry);
            if(m.material)resources.add(m.material);
            if(m.material?.map)resources.add(m.material.map);
            if(m.isInstancedMesh)resources.add(m);
        });
        resources.forEach(r=>r.dispose());sun.shadow.dispose();
    }
    return {draw,dispose};
}

// Одна панель и один набор обработчиков на все рейсы. Сцена живёт до выезда в карьер.
function quarryDispatch({T,job,renderer,keys,info,work,store,message}){
    const find=id=>document.getElementById(id),routes=find('routes'),hud=find('haul-view');
    const pedals={gas:false,reverse:false,brake:false,steer:0};
    let run=null,view=null,clock=0,stored=true;
    // Рисунки вместо слов: завод с силосами, баржа, весы, поднятый кузов, дорога назад.
    const draw=(cls,s)=>'<svg class="'+cls+'" viewBox="0 0 52 42" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+s+'</svg>';
    const pictures={
        mill:'<path d="M6 13h10v17l-5 6-5-6zM21 13h10v17l-5 6-5-6zM36 22h12v16H36zM5 13l6-7 6 7M20 13l6-7 6 7" fill="currentColor" fill-opacity=".35"/>',
        port:'<path d="M4 25h44l-6 10H10zM11 24V13h11v11M23 24v-8h11v8" fill="currentColor" fill-opacity=".35"/><path d="M4 39q5-4 10 0t10 0 10 0 10 0"/>',
        scale:'<path d="M26 7v28M15 36h22M9 12h34M9 12 3 25h12zM43 12l-6 13h12z"/>',
        tip:'<path d="M8 23 28 7l9 12-15 10z" fill="currentColor"/><path d="M9 35h34M35 26h8v6"/><path d="M8 29v2M13 31v1"/><circle cx="17" cy="36" r="3" fill="currentColor"/><circle cx="37" cy="36" r="3" fill="currentColor"/>',
        back:'<path d="M19 8 7 20l12 12M8 20h23q13 0 13 14" stroke-width="5"/>'
    };
    const pad=find('car-drive');
    let release=()=>{},shownAction='',shownTarget='';
    // Педали берём у погрузчика: ребёнок уже знает их вид и место.
    function pedalPad(){
        if(pad.firstChild)return;
        pad.innerHTML=find('tractor-drive').innerHTML;
        for(const b of pad.querySelectorAll('button'))b.classList.remove('on','cue');
        release=bindDrivePad(pad,pedals,()=>!run||!!run.paid||run.unloading);
        find('to-yard').innerHTML=draw('glyph',pictures.back);
    }
    function reset(){release();keys.clear();}
    addEventListener('blur',reset);
    function menu(){
        if(!job.waiting())return;
        reset();info.close();work.close();
        const trip=job.state.trip,cargo=trip?.cargo||Math.min(job.capacity(),job.waiting());
        find('cargo').textContent=job.site.product+' · '+cargo+' м³ · '+(cargo*job.site.density/1000).toFixed(2).replace('.',',')+' т';
        for(const r of quarryRoutes){
            const button=find('to-'+r.id);
            button.hidden=!!trip&&trip.id!==r.id;
            const left=Math.ceil(r.length-(trip?.m||0));
            const pay=job.tripPay(r.id,cargo),name=document.createElement('span'),far=document.createElement('small'),sum=document.createElement('b');
            button.innerHTML=draw('glyph',pictures[r.id]);
            far.textContent=left+' м';name.append((trip?'Продолжить · ':'')+r.name,far);sum.textContent='₵ '+pay;
            const coin=new Image();coin.alt='';coin.src='../ui/toys/coins.webp';
            button.append(name,coin,sum);
        }
        routes.showModal();
    }
    find('dispatch').onclick=find('trips').onclick=menu;
    find('cancel-route').onclick=()=>routes.close();
    for(const r of quarryRoutes)find('to-'+r.id).onclick=()=>{
        if(job.state.trip?job.state.trip.id!==r.id:!job.depart(r.id))return;
        if(!store()){find('cargo').textContent='Не удалось сохранить рейс. Проверь свободное место.';return;}
        pedalPad();reset();clock=0;stored=true;
        run=quarryDrive(job);view=quarryRouteScene(T,job,run);
        routes.close();document.body.classList.add('hauling');hud.hidden=false;
    };
    function back(){
        if(!run||run.unloading)return;
        if(!store()){find('haul-info').textContent='Не удалось сохранить рейс';return;}
        reset();
        if(run.paid)message('Доставка выполнена · +₵ '+run.paid);
        else message('Рейс сохранён · продолжи из заказов');
        view.dispose();view=run=null;hud.hidden=true;document.body.classList.remove('hauling');
    }
    find('to-yard').onclick=back;
    const act=find('haul-action');
    act.onclick=()=>{
        if(!run)return;
        if(run.paid){back();return;}
        if(run.action()){reset();stored=store();}
    };
    addEventListener('keydown',e=>{
        if(!run||e.repeat)return;
        if(e.key==='Escape')back();
        if((e.code==='Space'||e.code==='Enter')&&!act.hidden&&e.target!==find('to-yard')){e.preventDefault();act.click();}
    });
    function frame(dt){
        if(!run)return;
        const key=(a,b)=>Number(keys.has('Key'+a)||keys.has('Arrow'+b));
        const wasPaid=run.paid;
        const brake=pedals.brake&&run.speed>0;
        run.advance(dt,!pedals.brake&&(pedals.gas||key('W','Up')),pedals.reverse||key('S','Down')||brake,pedals.steer||key('D','Right')-key('A','Left'));
        if((clock+=dt)>3||!wasPaid&&run.paid){stored=store();clock=0;}
        const t=run.trip,dist=Math.ceil(run.stop()-t.m);
        const ready=!dist&&!run.speed&&Math.abs(t.lane)<=1;
        const set=(id,text)=>{const el=find(id);if(el.textContent!==text)el.textContent=text;};
        const goal=run.paid?'coins':t.weighed?run.route.id:'scale',name=run.paid?'Рейс завершён':t.weighed?run.route.name:'Весовая';
        if(shownTarget!==goal){
            shownTarget=goal;const at=find('haul-target');
            at.innerHTML=(run.paid?'<img alt="" src="../ui/toys/coins.webp">':draw('glyph',pictures[goal]))+'<b></b>';at.title=name;at.setAttribute('aria-label',name);
        }
        const far=find('haul-target').querySelector('b'),metres=run.paid?'+₵ '+run.paid:dist+' м';
        if(far.textContent!==metres)far.textContent=metres;
        pad.querySelector('.gas').classList.toggle('cue',!run.speed&&!ready);
        const steer=pedals.steer||key('D','Right')-key('A','Left');
        pad.querySelector('.rim').style.transform='rotate('+Math.round(steer*70)+'deg)';
        set('haul-info',!stored?'Проверь свободное место':run.paid?'Доставлено '+t.cargo+' м³ · +₵ '+run.paid:
            run.unloading?'Выгрузка…':run.gate<1&&t.weighed?'Шлагбаум открывается':
            ready?job.site.product+' · '+t.cargo+' м³ · '+(t.cargo*job.site.density/1000).toFixed(2).replace('.',',')+' т':
            !run.speed?'Держи газ · помощь в поворотах':Math.round(Math.abs(run.speed)*3.6)+' км/ч · '+t.cargo+' м³');
        act.hidden=!run.paid&&(!ready||run.unloading);
        const deed=run.paid?'back':t.weighed?'tip':'scale';
        if(shownAction!==deed){
            shownAction=deed;
            act.innerHTML=draw('glyph',pictures[deed])+'<span></span>';
            act.lastChild.textContent=run.paid?'В карьер':t.weighed?'Разгрузить':'Взвесить';
        }
        find('to-yard').hidden=!!run.paid||run.unloading;
        pad.hidden=!!run.paid||run.unloading||ready;
        globalThis.walkDiagnostics?.part(1);
        view.draw(renderer,dt);
    }
    return {frame,get active(){return !!run;},get choosing(){return routes.open;}};
}

// Маршрут обратного хода внутри двора. Обходим оборудование по поперечному
// проезду. Последняя пара меток остаётся по бокам решётки, видимая из-за JCB.
function quarryReturnGuide(T,scene,ground,job){
    const arrows=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({color:0xaaffcc}),40);
    arrows.frustumCulled=false;arrows.visible=false;scene.add(arrows);
    const mark=new T.Object3D();
    let lastX=Infinity,lastZ=Infinity,toMachine=false;
    return (car,blade)=>{
        const p=blade.carry>.001&&!blade.pouring&&blade.level<0&&blade.lip;
        const active=p&&!job.dock(p.x,p.z)
            &&Math.abs(car.x)<13.4&&car.z>-4;
        if(!active){arrows.visible=false;return;}
        const blue=job.state.business?.stage>=2&&car.x>6.5&&p.z<car.z;
        if(blue!==toMachine){
            toMachine=blue;arrows.visible=false;
            arrows.material.color.setHex(blue?0x72daff:0xaaffcc);
        }
        if(arrows.visible&&Math.hypot(lastX-car.x,lastZ-car.z)<.18)return;
        lastX=car.x;lastZ=car.z;
        let count=0;
        function segment(x,z,tx,tz){
            const yaw=Math.atan2(tx-x,tz-z),d=Math.hypot(tx-x,tz-z);
            for(let i=1.2;i<d&&count+4<=40;i+=2.35){
                for(const side of [-1,1])for(const dir of [-1,1]){
                    const u=1.85*side+.17*dir;
                    const a=x+i*Math.sin(yaw)+u*Math.cos(yaw),b=z+i*Math.cos(yaw)-u*Math.sin(yaw);
                    mark.position.set(a,ground(a,b)+.19,b);
                    mark.rotation.set(0,yaw+dir*.65,0);
                    mark.scale.set(.49,.035,.118);mark.updateMatrix();
                    arrows.setMatrixAt(count++,mark.matrix);
                }
            }
        }
        const lane=clamp(car.x,-2.4,2.4);
        if(blue)segment(car.x,car.z,11,-3);
        else{segment(car.x,car.z,lane,-2.6);segment(lane,-2.6,lane,-9.6);}
        arrows.count=count;arrows.visible=true;arrows.instanceMatrix.needsUpdate=true;
    };
}
