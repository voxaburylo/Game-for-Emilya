'use strict';

function startQuarry(){
    const site=quarrySites.find(s=>s.id===new URLSearchParams(location.search).get('site'));
    if(!site){location.replace('./');return;}
    const stone=site.id==='stone',job=quarryJob(site),T=THREE;
    const world={x:-24,z:-24,width:50,depth:50,plants:[],heights:[]};
    // Пологий въезд с ровной приёмкой. За жёлтой линией начинается забой.
    for(let j=0;j<50;j++)for(let i=0;i<50;i++){
        const x=i-24.5,z=j-24.5;
        const bench=Math.max(0,Math.min(1,(z-1)/9));
        const h=15+bench*((stone?1.8:1.2)+.32*Math.cos(x*.74)+.17*Math.sin(z*1.1));
        world.heights.push((h-.5)*2);
    }
    const earth=forestEarth(world,{job});
    const ground=(x,z)=>surveyHeight(world,x,z);
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(49,1,.13,155);
    const renderer=new T.WebGLRenderer({antialias:true,alpha:false});
    document.body.prepend(renderer.domElement);
    const canvas=renderer.domElement;
    scene.background=new T.Color(stone?0xb0d2e3:0xbce1e9);
    scene.fog=new T.FogExp2(stone?0xc3d9de:0xe6ddd0,.014);
    const sun=new T.DirectionalLight(0xfff0cf,2.25);
    sun.position.set(21,49,16);sun.target.position.set(0,15,0);sun.castShadow=true;
    Object.assign(sun.shadow.camera,{left:-26,right:26,top:26,bottom:-26,near:.5,far:86});
    sun.shadow.camera.updateProjectionMatrix();sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.032;
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
    scene.add(new T.HemisphereLight(0xfffafa,0xc7a886,1.7),sun,sun.target);
    function resize(){
        renderer.setPixelRatio(Math.min(devicePixelRatio||1,2,Math.sqrt(2100000/(innerWidth*innerHeight))));
        renderer.setSize(innerWidth,innerHeight);
        camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
    }
    addEventListener('resize',resize);resize();
    function map(file,repeat){
        const t=new T.TextureLoader().load('models/'+file+'.webp');
        t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(repeat,repeat);t.anisotropy=4;return t;
    }
    const dirt=map(stone?'ground-gravel':'foundation-sand',12);
    const n=earth.cols,grid=new T.PlaneGeometry(49,49,n-1,n-1).rotateX(-Math.PI/2);
    // Такой же веер треугольников, как у earth.offset.
    const ix=[];
    for(let j=0;j<n-1;j++)for(let i=0;i<n-1;i++){
        const a=i+j*n,b=a+1,c=a+n,d=c+1;
        if((i^j)&1)ix.push(a,c,b,c,d,b);else ix.push(a,c,d,a,d,b);
    }
    grid.setIndex(ix);
    const colors=new T.BufferAttribute(new Float32Array(n*n*3),3);grid.setAttribute('color',colors);
    const land=new T.Mesh(grid,new T.MeshStandardMaterial({map:dirt,vertexColors:true,roughness:1}));
    land.receiveShadow=true;scene.add(land);
    let revision=-1;
    const tint=new T.Color();
    function terrain(){
        if(earth.terrainRevision===revision)return;
        revision=earth.terrainRevision;
        const p=grid.attributes.position;
        for(let k=0;k<p.count;k++){
            const x=p.getX(k),z=p.getZ(k),h=ground(x,z);
            p.setY(k,h);
            const depth=Math.max(0,-earth.grades[k]),ripple=Math.sin(.95*x+.51*z)*.11;
            tint.setHex(stone?0xb3bbc4:0xf7c37b);
            if(z<-1||Math.abs(x)>13)tint.setHex(stone?0x999692:0xc2a886);
            tint.multiplyScalar((.97+.05*Math.sin(h*7+ripple*6))*(1-.2*Math.min(1,depth))
                *(earth.loose[k]>.02?1.2:1));
            colors.setXYZ(k,tint.r,tint.g,tint.b);
        }
        grid.computeVertexNormals();grid.computeBoundingSphere();colors.needsUpdate=p.needsUpdate=true;
    }
    terrain();
    const collision=createCollision(),barriers=[];
    collision.add((l,t,r,b,out)=>{for(const s of barriers)out.push(s);});
    function block(x,z,w,d){barriers.push({x,z,hw:w/2,hd:d/2,rot:0});}
    // Одна группа экземпляров на каждый этап стройки.
    const stages=[[],[],[],[]],parts=[];
    function box(x,y,z,w,h,d,color,level=0,angle=0){
        const o=new T.Object3D();o.position.set(x,y+15,z);o.scale.set(w,h,d);o.rotation.z=angle;o.updateMatrix();
        stages[level].push([o.matrix,color]);
    }
    const amber=0xf5a51f,ink=0x273639,light=0xf7eacf,steel=0x667772,roof=stone?0xc1542d:0x25736c;
    // Ступенчатые уступы за пределами рабочей зоны.
    const wallMat=new T.MeshStandardMaterial({map:map(stone?'rock':'ground-dirt',6),color:stone?0x999e9f:0xdba45d,side:T.DoubleSide,flatShading:true});
    for(let j=0;j<4;j++){
        const geo=new T.PlaneGeometry(96,16,46,12),p=geo.attributes.position;
        for(let i=0;i<p.count;i++){
            const x=p.getX(i),a=Math.round((p.getY(i)+8)*.75),b=Math.floor(a/3);
            const y=-1+(b*3.6+(a%3)*1.68)*(1+.17*Math.sin(.2*x+j)+.14*Math.cos(x*.6)+.08*Math.sin(8*x+3*b));
            p.setXYZ(i,x,y,22+b*4+(a%3)*.81+Math.sin(.73*x+j+b)*1.18);
        }
        geo.computeVertexNormals();
        const m=new T.Mesh(geo,wallMat);m.position.y=15;m.rotation.y=j*Math.PI/2;m.receiveShadow=true;scene.add(m);
    }
    // Приёмная решётка и коридор для заднего хода.
    box(0,.02,-9.5,10,.05,7,0x176046);
    for(let i=0;i<35;i++)box(0,.057,-12.9+.2*i,9.8,.034,.105,0x388b65);
    for(const x of [-4.9,4.9]){
        box(x,.085,-9.5,.16,.05,7,0x9effb4);
        for(let z=-13;z<-.5;z+=1.5)box(x,.04,z,.12,.06,.71,light);
    }
    for(let x=-12;x<13;x+=1.25)box(x,.035,-1,.95,.04,.14,amber);
    for(const x of [-14,14])for(let z=-15;z<17;z+=3){
        const h=ground(x,z)-15;
        box(x,h+.46,z,.17,.92,.17,ink);box(x,h+.76,z,.18,.19,.18,amber);
    }
    // Диспетчерская с козырьком.
    block(-11,-8,5,4);box(-11,1.35,-8,4.8,2.7,3.7,light);box(-11,2.78,-8,5.3,.24,4.4,roof);
    box(-11,.36,-8,4.9,.64,3.8,roof);
    for(const z of [-8.9,-7.4])box(-8.59,1.75,z,.05,1.1,1.29,ink);
    for(let i=0;i<13;i++)box(-13.4+i*.4,2.94,-8,.06,.08,4.35,roof);
    for(const x of [-12.4,-11])box(x,1.75,-6.13,1.2,1.15,.05,ink);
    box(-9.4,1.1,-6.12,1,2.2,.05,steel);
    // Грохот, ленточная галерея, отгрузочный бункер.
    block(11,-7,6,9);
    for(let z=-11;z<=-3;z+=2)box(8,.55,z,.35,1.1,.35,amber);
    for(const x of [9,13])for(const z of [-10,-7])box(x,1.4,z,.25,2.8,.25,ink,1);
    box(11,2.5,-8.5,4.8,1.2,3.6,amber,1,.1);box(11,3.14,-8.5,4.5,.15,3.4,ink,1,.1);
    for(let i=0;i<12;i++)box(8.9+.38*i,3.02+.038*i,-8.5,.12,.15,3.5,steel,1);
    for(const z of [-8,-9])box(15.4,3.92,z,8.3,.36,.15,amber,2,.31);
    box(15.4,3.92,-8.5,8.3,.21,.96,ink,2,.31);
    for(const z of [-8,-9])box(16,2,z,.18,4,.18,steel,2);
    if(job.status().level>=3)block(18,-8.5,4,4);
    for(const x of [17,20])for(const z of [-10,-7])box(x,2.4,z,.27,4.8,.27,ink,3);
    box(18.5,4.6,-8.5,4,2.8,4,roof,3);box(18.5,5.8,-8.5,4.1,.46,4.1,light,3);
    // Рёбра на раме, лестница, раскосы, ограждение и опоры конвейера.
    for(const z of [-10.34,-6.66]){
        for(let i=0;i<5;i++)box(9.1+i*.95,2.56+(i-2)*.095,z,.09,1.18,.08,ink,1,.1);
        for(const x of [10,12])box(x,1.11,z,2.62,.14,.12,steel,1,x===10?-.69:.69);
        box(11,3.7,z,4.7,.07,.08,light,1,.1);
        for(const x of [9,11,13])box(x,3.39+(x-11)*.1,z,.07,.71,.07,light,1);
    }
    for(const x of [10.64,11.36])box(x,1.78,-10.51,.085,3.45,.085,light,1);
    for(let i=0;i<9;i++)box(11,.21+.36*i,-10.51,.77,.062,.08,light,1);
    for(let i=0;i<8;i++)box(13.5+i*.57,3.64+i*.18,-9,.085,.62,.085,ink,2);
    box(15.5,4.65,-9,5.3,.07,.07,ink,2,.31);
    for(const z of [-10,-7])box(18.5,2,z,4.6,.24,.24,steel,3,.85);
    // Полосатые указатели по краям прохода и отметки для движения задним ходом.
    for(const x of [-5.5,5.5]){
        for(let j=0;j<6;j++)box(x,.16+j*.28,-1,.26,.28,.26,j%2?light:roof);
        for(let j=0;j<6;j++)box(x,.16+j*.28,-9.5,.26,.28,.26,j%2?light:0x16815b);
    }
    for(const x of [-3.5,3.5])for(const z of [-8,-10,-12]){
        for(const dir of [-1,1]){
            const arrow=new T.Object3D();arrow.position.set(x+dir*.26,15.093,z);
            arrow.scale.set(.66,.045,.14);arrow.rotation.y=-dir*.6;arrow.updateMatrix();
            stages[0].push([arrow.matrix,0x97edb1]);
        }
    }
    const cube=new T.BoxGeometry();
    for(const stage of stages){
        const m=new T.InstancedMesh(cube,new T.MeshStandardMaterial(),stage.length);
        stage.forEach(([mat,col],i)=>{m.setMatrixAt(i,mat);m.setColorAt(i,tint.setHex(col));});
        m.castShadow=m.receiveShadow=true;scene.add(m);parts.push(m);
    }
    // На решётке идёт просеивание, затем та же порция движется вверх по ленте.
    // Это только анимация. На баланс и количество уже принятого груза она не влияет.
    const stones=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
        new T.MeshStandardMaterial({color:stone?0x869095:0xdeb777,flatShading:true}),48);
    const bit=new T.Object3D();
    stones.visible=false;stones.frustumCulled=false;scene.add(stones);
    let processing=0,plant=0;
    function processLoad(dt){
        processing-=dt;
        stones.visible=plant>0&&processing>0;
        if(!stones.visible)return;
        for(let i=0;i<48;i++){
            const t=(i/48+(6-processing)*.29)%1;
            const x=plant===1?9+t*4:9+t*8.8;
            const belt=x>12;
            bit.position.set(x,belt?4.16+.32*(x-15.4):3.38+.1*(x-11)+.12*Math.abs(Math.sin(30*processing+i)),
                -8.5+Math.sin(i*73)*(belt?.3:1.24));
            bit.rotation.set(i,processing+i,3*t);
            bit.scale.setScalar(.06+(i%5)*.024);bit.updateMatrix();stones.setMatrixAt(i,bit.matrix);
        }
        stones.instanceMatrix.needsUpdate=true;
    }
    const find=id=>document.getElementById(id),info=find('info'),cue=find('cue'),order=find('order');
    const keys=new Set();
    let note='',expires=0;
    canvas.addEventListener('webglcontextlost',e=>{
        e.preventDefault();earth.save();cue.textContent='Восстанавливаем графику…';
    });
    canvas.addEventListener('webglcontextrestored',()=>location.reload());
    const message=s=>{note=s;expires=performance.now()+2000;};
    const fleet=createTractor(T,scene,{earth,ground,collision,limit:19,blocked:()=>info.open||!fleet.objects.jcb.userData.ready,message,coins:()=>0,pay:()=>false});
    fleet.objects.sign.visible=false;
    fleet.enter('jcb');
    const car=job.state.fleet.jcb;
    const keyboard=matchMedia('(pointer:fine)').matches;
    const loadingSince=performance.now();
    let orbit=0,pitch=.62,drag=null,hold=0;
    canvas.addEventListener('pointerdown',e=>{
        if(drag)return;
        canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,id:e.pointerId};
    });
    canvas.addEventListener('pointermove',e=>{
        if(e.pointerId!==drag?.id)return;
        orbit+=(e.clientX-drag.x)*.008;pitch=clamp(pitch+(e.clientY-drag.y)*.006,.28,1.21);
        drag.x=e.clientX;drag.y=e.clientY;hold=3;
    });
    canvas.addEventListener('lostpointercapture',()=>drag=null);
    addEventListener('keydown',e=>{if(!info.open&&!e.ctrlKey&&!e.metaKey)keys.add(e.code);});
    addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>keys.clear());
    const key=(k,a)=>Number(keys.has('Key'+k)||keys.has('Arrow'+a));
    let seePlant=0,view=0,lastOrder=-1,prior=job.status().done,back=false;
    function hud(){
        const blade=fleet.blade;
        if(lastOrder!==job.state.delivered){
            const s=job.status();
            plant=s.level;
            if(lastOrder>=0)processing=6;
            order.firstChild.nodeValue=site.product+' · '+Math.floor(s.progress*100)/100+' / '+s.target+' м³ · ₵ '+s.pay;
            order.querySelector('i').style.width=(100*s.progress/s.target)+'%';
            parts.forEach((m,i)=>m.visible=i<=s.level);
            if(s.done===3&&prior<3)block(18,-8.5,4,4);
            if(s.done>prior){
                message('Заказ сдан · '+s.building+' · всего ₵ '+s.earned);
                if(s.done<=3)seePlant=3.5;
            }
            lastOrder=job.state.delivered;prior=s.done;
        }
        let text;
        if(!fleet.objects.jcb.userData.ready){
            text=performance.now()-loadingSince<25000?'Загружаем погрузчик…':'JCB не загрузился. Обнови страницу.';
        }else if(performance.now()<expires)text=note;
        else if(blade.pouring)text='Выгрузка…';
        else if(blade.carry>.001&&blade.level<0){
            const lip=blade.lip;
            if(lip&&job.dock(lip.x,lip.z))text=keyboard?'G · Выгрузить':'Высыпь ковш на решётку';
            else if(!lip||Math.abs(lip.x)>5||lip.z<-13)text='Подведи ковш к зелёной решётке';
            else text=(keyboard?'S · ':'')+'Сдай назад к зелёной решётке';
        }else if(blade.level>=0)text=(keyboard?'W · ':'')+'Езжай вперёд по забою';
        else text=keyboard?'«Набрать» и W · Руль A / D':'Нажми «Набрать» и дай газ';
        if(cue.textContent!==text)cue.textContent=text;
    }
    order.onclick=()=>{
        const s=job.status();keys.clear();
        info.querySelector('h2').textContent=site.name;
        info.querySelector('b').textContent='Заказов сдано '+s.done+' · заработано ₵ '+s.earned;
        info.querySelector('p').textContent=s.building+(s.next?' · За следующий заказ откроется '+s.next.toLowerCase()+'.':' · Максимальная ставка.');
        info.showModal();
    };
    find('resume').onclick=()=>info.close();
    find('reset').onclick=()=>{fleet.blade.stop(car);fleet.put(0,-3,0);orbit=0;pitch=.62;info.close();};
    function store(){return earth.save();}
    find('leave').onclick=()=>{
        if(!store()){message('Смена не сохранена. Проверь свободное место.');return;}
        let q='';
        try{q=sessionStorage.getItem('riverside.quarry.return')||'';}catch{}
        location.replace('./'+(q.startsWith('?')?q:''));
    };
    addEventListener('pagehide',store);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)store();});
    let last=performance.now(),saveTimer=0;
    function frame(now){
        const dt=clamp((now-last)/1000,.001,.1);last=now;
        if(renderer.getContext().isContextLost())return;
        const f=key('W','Up')-key('S','Down');
        fleet.update(dt,null,{forward:f,right:key('D','Right')-key('A','Left')});
        if((saveTimer+=dt)>6){saveTimer=0;if(!store())message('Не удалось сохранить смену');}
        terrain();hud();processLoad(dt);
        const b=fleet.box;
        if(drag||Math.abs(fleet.speed)>.08)seePlant=0;
        view+=(Number(seePlant>0)-view)*(1-Math.exp(-dt*3));
        seePlant-=dt;
        if((hold-=dt)<0&&!drag&&Math.abs(fleet.speed)>.05)orbit*=Math.exp(-dt*2);
        back+=(Number(fleet.speed<-.05||fleet.blade.carry>.98&&fleet.blade.level<0)-back)*(1-Math.exp(-dt*3));
        const yaw=car.yaw+orbit+view*.37,dist=(camera.aspect<.9?12:10.5)+view*7;
        const sightX=plant===3?17:plant===2?14:11;
        const x=b.x-Math.sin(yaw)*dist*Math.cos(pitch)+view*(sightX-b.x),
            z=b.z-Math.cos(yaw)*dist*Math.cos(pitch)+view*(-9-b.z);
        const aimX=b.x+(1.7-back*2)*Math.sin(car.yaw)+view*(sightX-b.x);
        const aimZ=b.z+(1.7-back*2)*Math.cos(car.yaw)+view*(-9-b.z);
        const aimY=b.y+1+view*1.2;
        // Камера приподнимается над кромкой по мере углубления забоя.
        let y=Math.max(ground(x,z)+2,b.y+dist*Math.sin(pitch)+back*2);
        for(let i=2;i<12;i++){
            const t=i/12;
            const bank=ground(aimX+(x-aimX)*t,aimZ+(z-aimZ)*t);
            y=Math.max(y,aimY+(bank+.35-aimY)/t);
        }
        camera.position.set(x,Math.min(y,aimY+dist*1.6),z);
        camera.lookAt(aimX,aimY,aimZ);
        renderer.render(scene,camera);
        requestAnimationFrame(frame);
    }
    frame(performance.now());
}
try{startQuarry();}catch(err){console.error(err);document.getElementById('cue').textContent='Не удалось загрузить карьер';document.getElementById('leave').onclick=()=>history.back();}
