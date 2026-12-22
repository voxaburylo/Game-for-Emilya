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
    const business=quarryBusiness(job,earth);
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
    const resize=fixedSceneResize(renderer,camera,document.documentElement,2100000);
    addEventListener('resize',resize);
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
    // Ступенчатые уступы за пределами рабочей зоны.
    const wallMat=new T.MeshStandardMaterial({map:map(stone?'rock':'ground-dirt',6),color:stone?0x999e9f:0xdba45d,side:T.DoubleSide,flatShading:true});
    wallMat.map.repeat.set(15,3);
    for(let j=0;j<4;j++){
        const geo=new T.PlaneGeometry(96,16,46,12),p=geo.attributes.position;
        for(let i=0;i<p.count;i++){
            const x=p.getX(i),a=Math.round((p.getY(i)+8)*.75),b=Math.floor(a/3);
            const y=-1+(b*3.6+(a%3)*1.68)*(1+.11*Math.sin(.2*x+j)+.047*Math.cos(x*.6)+.036*Math.sin(8*x+3*b));
            p.setXYZ(i,x,y,22+b*4+(a%3)*.81+Math.sin(.73*x+j+b)*1.18);
        }
        if(j===2){
            // Remove the central columns of the south wall, including the upper terraces.
            const src=geo.index.array,keep=[];
            for(let k=0;k<src.length;k+=3){
                const center=(p.getX(src[k])+p.getX(src[k+1])+p.getX(src[k+2]))/3;
                if(Math.abs(center)>5.6)keep.push(src[k],src[k+1],src[k+2]);
            }
            geo.setIndex(keep);
        }
        geo.computeVertexNormals();
        const m=new T.Mesh(geo,wallMat);m.position.y=15;m.rotation.y=j*Math.PI/2;m.receiveShadow=true;scene.add(m);
    }
    const sign=quarryExit(T,scene,block);
    const hands=quarryHands(T,scene,ground,job,business);
    const works=quarryWorks(T,scene,job,block);
    const guide=quarryReturnGuide(T,scene,ground,job);
    const marks=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),84);
    let count=0;
    function mark(x,y,z,w,h,d,color){
        const mat=new T.Matrix4().makeScale(w,h,d);mat.setPosition(x,y,z);
        marks.setMatrixAt(count,mat);marks.setColorAt(count++,tint.setHex(color));
    }
    for(const x of [-4.9,4.9])for(let z=-5;z<-.5;z+=1.5)mark(x,15.04,z,.12,.06,.71,0xf7eacf);
    for(let x=-12;x<13;x+=1.25)mark(x,15.035,-1,.95,.04,.14,0xf5a51f);
    for(const x of [-14,14])for(let z=-15;z<17;z+=3){
        const h=ground(x,z);
        mark(x,h+.46,z,.17,.92,.17,0x273639);mark(x,h+.76,z,.18,.19,.18,0xf5a51f);
    }
    marks.count=count;scene.add(marks);
    const find=id=>document.getElementById(id),info=find('info'),cue=find('cue');
    const keys=new Set(),work=find('work');
    let note='',expires=0,pressed='';
    canvas.addEventListener('webglcontextlost',e=>{
        e.preventDefault();earth.save();globalThis.walkDiagnostics?.loss();cue.textContent='Восстанавливаем графику…';
    });
    canvas.addEventListener('webglcontextrestored',()=>location.reload());
    const message=s=>{note=s;expires=performance.now()+2000;};
    const dispatch=quarryDispatch({T,job,renderer,keys,info,work,store,message});
    const car=job.state.fleet.jcb;
    const keyboard=matchMedia('(pointer:fine)').matches;
    let loadingSince=0,fleet,hand=false,atGate=false;
    let orbit=0,pitch=.62,drag=null,hold=0,back=0;
    const paused=()=>info.open||work.open||dispatch.choosing||dispatch.active||find('checkout').open;
    function setHand(on){
        hand=on;keys.clear();hands.stop();
        document.body.classList.toggle('manual',on);
        if(!on&&!fleet){
            loadingSince=performance.now();
            fleet=createTractor(T,scene,{earth,ground,collision,limit:24,
                blocked:()=>hand||paused()||!fleet?.objects.jcb.userData.ready,
                message,coins:()=>0,pay:()=>false});
            fleet.objects.sign.visible=false;
            fleet.enter('jcb');
        }
        if(on&&fleet){
            fleet.blade.stop(car);
            fleet.update(0,null,{forward:0,right:0});
            guide(car,{carry:0});
        }
        // Keep a parked loader from covering the close-up shovel camera.
        if(fleet)fleet.objects.jcb.visible=!on;
    }
    function park(exit){
        setHand(false);
        fleet.blade.stop(car);fleet.put(0,exit?-14:-3,exit?Math.PI:0);
        atGate=false;orbit=0;pitch=exit?.38:.62;hold=0;back=0;
    }
    const shift=quarryShift({job,business,hands,store,keys,message,inspect,setHand,isHand:()=>hand,park,works});
    setHand(!business.b.stage);
    if(!hand&&job.outlet(car.x,car.z))park(false);
    canvas.addEventListener('pointerdown',e=>{
        if(drag||paused())return;
        canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,id:e.pointerId,moved:0};
    });
    canvas.addEventListener('pointermove',e=>{
        if(e.pointerId!==drag?.id)return;
        drag.moved+=Math.hypot(e.clientX-drag.x,e.clientY-drag.y);
        if(hand)return;
        orbit+=(e.clientX-drag.x)*.008;pitch=clamp(pitch+(e.clientY-drag.y)*.006,.28,1.21);
        drag.x=e.clientX;drag.y=e.clientY;hold=3;
    });
    canvas.addEventListener('pointerup',e=>{
        if(!drag||drag.id!==e.pointerId||drag.moved>7||paused()||e.button!==0)return;
        if(hand){hands.select(e,camera,land);return;}
        if(Math.abs(fleet.speed)>.08)return;
        const id=works.hit(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight,camera,[land,fleet.objects.jcb]);
        if(id!==undefined)inspect(id);
    });
    canvas.addEventListener('lostpointercapture',()=>drag=null);
    addEventListener('keydown',e=>{if(!info.open&&!work.open&&!dispatch.choosing&&!shift.exiting&&!e.ctrlKey&&!e.metaKey){
        if(hand&&!dispatch.active&&e.code==='Space'&&e.target===document.body){e.preventDefault();hands.held=true;}
        keys.add(e.code);
    }});
    addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='Space')hands.held=false;});addEventListener('blur',()=>keys.clear());
    const key=(k,a)=>Number(keys.has('Key'+k)||keys.has('Arrow'+a));
    function hud(){
        let text,pic='',press='';
        const blade=fleet?.blade,lip=blade?.lip,item=business.next();
        if(performance.now()<expires){text=note;pic='flag';}
        else if(hand){text=shift.cue();pic=text[0]==='↑'?'wallet':text.includes('бонус')?'coins':'spade';}
        else if(!fleet.objects.jcb.userData.ready){
            text=performance.now()-loadingSince<25000?'Завантажуємо екскаватор…':'Екскаватор не завантажився. Онови сторінку або візьми лопату.';
        }else if(car.z<-13&&Math.abs(car.x)<5){text='Виїзд під зеленою аркою ↑';pic='house';}
        else if(blade.pouring){text='Розвантаження…';pic='loader';}
        else if(blade.carry>.001&&blade.level<0){
            pic='loader';if(lip&&job.dock(lip.x,lip.z))press='dump';
            if(lip&&job.dock(lip.x,lip.z))text=keyboard?'G · Розвантажити':'Висип вантаж на решітку';
            else if(business.b.stage>=2)text=stone?'Синя решітка — дробарка, зелена — склад':'Синя решітка — мийка, зелена — склад';
            else text='Здай назад до зеленої решітки';
        }else if(blade.level>=0){text=(keyboard?'W · ':'')+'Рухайся вперед до схилу';pic='loader';}
        else if(item&&business.b.cash>=item.cost){text='↑ '+item.name+' · відкрий касу';pic=item.pic;press='order';}
        else if(job.available(1)){text=stone?'Відкрий касу для сортування':'Відкрий касу для промивання';pic='wallet';press='order';}
        else if(business.rawML()>=100000||business.stock().some(n=>n)){text='↑ Відкрий касу для продажу';pic='coins';press='order';}
        else{text=keyboard?'«Набрати» і W · Кермо A / D':'Натисни «Набрати» й дай газ';pic='loader';press='collect';}
        // Рисунок слева и пульс на кнопке, которую надо нажать, понятны без чтения.
        if(cue.textContent!==text||cue.dataset.pic!==pic){
            cue.dataset.pic=pic;cue.textContent=text;
            if(pic){const img=new Image();img.alt='';img.src='../ui/toys/'+pic+'.webp';cue.prepend(img);}
        }
        if(pressed!==press){
            pressed=press;
            for(const [name,sel] of [['dump','#blade-lever .dump'],['collect','#front-collect'],['order','#order']])
                document.querySelector(sel)?.classList.toggle('cue',press===name);
        }
    }
    // Объект выбирается коротким касанием на стоянке или из карточки заказа.
    const stations=[
        // Название, цель камеры, ширина кадра, азимут, угол сверху.
        ['Диспетчерская',-11,1.98,-7.7,8.7,.54,.33],
        ['Приёмка',0,.65,-9.5,13.2,.28,.86],
        [stone?'Дробарка':'Мийка піску',11,2.03,-8.4,7.5,-.54,.46],
        ['Фасування',15.24,3.85,-8.5,8.9,-.31,.25],
        ['Бункер',18.5,3.5,-8.5,7.5,-.35,.23]
    ];
    let selected=-1,report='';
    const operate=find('operate'),stock=find('stock');
    function frameStation(){
        const [,x,h,z,width,a,el]=stations[selected+1];
        const side=innerHeight<=520&&innerWidth>innerHeight;
        const hud=work.getBoundingClientRect();
        const w=side?hud.left:innerWidth,height=side?innerHeight:hud.top;
        const span=[8,13,8.6,9.2,10.4][selected+1];
        const fit=Math.max(width*innerHeight/w,span*innerHeight/height);
        const r=fit/(2*Math.tan(camera.fov*Math.PI/360));
        camera.position.set(x+r*Math.sin(a)*Math.cos(el),15+h+r*Math.sin(el),z+r*Math.cos(a)*Math.cos(el));
        camera.lookAt(x,15+h,z);
        camera.setViewOffset(innerWidth,innerHeight,(innerWidth-w)/2,(innerHeight-height)/2,innerWidth,innerHeight);
    }
    function panel(){
        const n=selected,blade=fleet?.blade;
        let action,text,enabled=true;
        if(n===-1){
            text='Каса · ₵ '+business.b.cash;
            action=job.state.lights?'Вимкнути світло':'Увімкнути світло';
        }else if(n===0){
            const lip=blade?.lip;
            enabled=!hand&&blade?.carry>1e-6&&!blade.pouring&&lip&&job.dock(lip.x,lip.z);
            text=enabled?'У ковші '+Math.round(blade.carry*1000)+' л':'На складі '+Math.floor(business.rawML()/1000)+' л';
            action='Розвантажити';
        }else{
            const amount=job.available(n);
            enabled=amount>0;
            const price=[0,business.price.clean,business.price.packed,business.price.load+3][n];
            text=amount?'Є '+amount+' м³ · '+(n===3?'рейс від ':'після обробки ')+'₵ '+price+'/м³':
                ['',stone?'Збери 1 м³ щебеню':'Збери 1 м³ піску',stone?'Спочатку відсортуй щебінь':'Спочатку промий пісок','Спочатку розфасуй матеріал'][n];
            action=['',stone?'Відсортувати':'Промити','Розфасувати','Завантажити'][n];
        }
        if(works.busy){enabled=false;text='Оборудование работает…';}
        else if(report)text=report;
        const dispatchButton=find('dispatch');
        dispatchButton.hidden=works.busy||n!==3||!job.waiting();
        if(!dispatchButton.hidden){
            const title=job.state.trip?'Продолжить рейс':'Доставка самосвалом · '+job.waiting()+' м³';
            if(dispatchButton.textContent!==title)dispatchButton.textContent=title;
        }
        if(stock.textContent!==text)stock.textContent=text;
        if(operate.textContent!==action)operate.textContent=action;
        const disabled=!enabled;
        if(operate.disabled!==disabled)operate.disabled=disabled;
    }
    function inspect(id){
        if(info.open)info.close();
        selected=id;report='';keys.clear();drag=null;hands.held=false;
        find('work-name').textContent=stations[id+1][0];
        if(!work.open)work.showModal();
        panel();
    }
    function cycle(dir){
        const count=job.status().level+2;
        inspect((selected+1+dir+count)%count-1);
    }
    find('inspect').onclick=()=>inspect(-1);
    find('prev').onclick=()=>cycle(-1);
    find('next').onclick=()=>cycle(1);
    find('close-work').onclick=()=>work.close();
    work.onclose=()=>{if(!work.open)camera.clearViewOffset();keys.clear();};
    work.onkeydown=e=>{
        if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();cycle(e.key==='ArrowRight'?1:-1);}
    };
    operate.onclick=()=>{
        if(works.busy||operate.disabled)return;
        if(selected===0){
            work.close();fleet.blade.dump(car);return;
        }
        if(selected===-1){
            job.state.lights=!job.state.lights;
            report='';
        }else{
            const count=business.process(selected);
            if(count){
                works.run(selected);
                report=['',stone?'Відсортовано':'Промито','Розфасовано','Завантажено'][selected]+' · '+count+' м³';
            }else report='Не вдалося зберегти';
        }
        if(selected===-1&&!store())report='Не вдалося зберегти';
        panel();
    };
    function store(){return earth.save();}
    job.onWash=()=>{works.run(1);message(stone?'Дробарка працює':'Вода промиває пісок');};
    addEventListener('pagehide',store);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)store();});
    let last=performance.now(),saveTimer=0;
    const perf=globalThis.walkDiagnostics;
    function frame(now){
        const dt=clamp((now-last)/1000,.001,.1);last=now;
        if(renderer.getContext().isContextLost())return;
        perf?.begin(now);
        perf?.part(0);
        if(dispatch.active){
            dispatch.frame(dt);
            perf?.part(8);
            perf?.end(renderer,'fixed',7,false);
            requestAnimationFrame(frame);return;
        }
        if(!hand){
            const f=key('W','Up')-key('S','Down');
            fleet.update(dt,null,{forward:f,right:key('D','Right')-key('A','Left')});
            const crossed=job.outlet(car.x,car.z);
            if(crossed&&!atGate&&!paused())shift.exit();
            atGate=crossed;
        }
        perf?.part(1);
        if((saveTimer+=dt)>6){saveTimer=0;if(!store())message('Не вдалося зберегти');}
        hands.group.visible=hand&&!work.open;
        if(hand&&!work.open){
            if(!paused()&&earth.soilStep(dt))earth.bladeCommit(false);
            hands.update(camera,paused()?0:dt,amount=>{
                if(!amount)message('Обери інше місце на схилі');
                else if(!store())message('Не вдалося зберегти');
            });
        }
        perf?.part(3);
        terrain();perf?.part(4);
        shift.update();hud();works.update(dt);
        if(!hand)guide(car,fleet.blade);
        if(work.open){panel();frameStation();}
        else if(camera.view?.enabled)camera.clearViewOffset();
        if(!hand&&!work.open)follow(dt);
        sign.visible=work.open||hand||camera.position.z>-19;
        perf?.part(6);
        renderer.render(scene,camera);
        perf?.part(8);
        perf?.end(renderer,'fixed',hand?5:6,false);
        requestAnimationFrame(frame);
    }
    function follow(dt){
        const b=fleet.box;
        if((hold-=dt)<0&&!drag&&Math.abs(fleet.speed)>.05)orbit*=Math.exp(-dt*2);
        back+=(Number(fleet.speed<-.05||fleet.blade.carry>.98&&fleet.blade.level<0)-back)*(1-Math.exp(-dt*3));
        const yaw=car.yaw+orbit,dist=camera.aspect<.9?12:10.5;
        const x=b.x-Math.sin(yaw)*dist*Math.cos(pitch),
            z=b.z-Math.cos(yaw)*dist*Math.cos(pitch);
        const aimX=b.x+(1.7-back*2)*Math.sin(car.yaw);
        const aimZ=b.z+(1.7-back*2)*Math.cos(car.yaw);
        const aimY=b.y+1;
        // Камера приподнимается над кромкой по мере углубления забоя.
        let y=Math.max(ground(x,z)+2,b.y+dist*Math.sin(pitch)+back*2);
        for(let i=2;i<12;i++){
            const t=i/12;
            const bank=ground(aimX+(x-aimX)*t,aimZ+(z-aimZ)*t);
            y=Math.max(y,aimY+(bank+.35-aimY)/t);
        }
        camera.position.set(x,Math.min(y,aimY+dist*1.6),z);
        camera.lookAt(aimX,aimY,aimZ);
    }
    frame(performance.now());
}
try{startQuarry();}catch(err){console.error(err);document.getElementById('cue').textContent='Не удалось загрузить карьер';document.getElementById('leave').onclick=()=>history.back();}
