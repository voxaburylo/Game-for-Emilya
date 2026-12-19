'use strict';
// Крокодил в реке. Иногда (раз в несколько минут) он появляется в глубокой воде
// недалеко от героя и плавает: над водой видны только спина и глаза.
// На берегу и на мостках он не опасен. Если герой зашёл в воду рядом с ним,
// крокодил подкрадывается, выпрыгивает с открытой пастью и кусает:
// герой отлетает к берегу, у него «Укус» (лечит врач или скорая, clinic.js).
// Модель та же, что в рыбалке (fishing/fish-crocodile.glb, CGreature, Sketchfab).
// Скелета у модели нет, поэтому плавание и пасть сделаны в шейдере вершин:
// хвост машет волной, верхняя и нижняя челюсть поворачиваются вокруг шарнира.

const crocodileTune={
    length:3.6,        // м, длина крокодила
    firstWait:[50,110],// с, когда появится первый раз
    wait:[100,220],    // с, перерыв между появлениями
    stay:[70,130],     // с, сколько плавает, если его не трогать
    spawnNear:[12,30], // м от героя
    deep:1.05,         // м, глубина, где он плавает
    notice:9,          // м, замечает героя в воде
    give:9,            // с, догоняет не дольше
    reach:1.35,        // м от кончика морды до героя — бросок
    bite:2.0,          // м, на этом расстоянии укус достаёт
    cooldown:[120,200],// с после укуса крокодил уплывает надолго
    cruise:.7,stalk:1.55,flee:2.6, // м/с
};

// Поза пасти и хвоста. Голова модели в +X, длина 1, по центру.
// jaw: 0 закрыта, 1 широко открыта. Шарнир челюсти около x=.36, y=0.
const crocodilePoseGLSL=`
uniform float crocTime,crocJaw,crocSwim,crocTurn;
void crocPose(inout vec3 p,inout vec3 n){
    float head=smoothstep(.31,.41,p.x);
    float side=1.-smoothstep(.06,.09,abs(p.z));
    float up=smoothstep(-.012,.012,p.y);
    float a=mix(mix(.12,-.17,crocJaw)*side,mix(-.14,.30,crocJaw),up)*head;
    vec2 h=vec2(.35,0.);vec2 q=p.xy-h;float c=cos(a),s=sin(a);
    p.xy=h+vec2(c*q.x-s*q.y,s*q.x+c*q.y);
    n.xy=vec2(c*n.x-s*n.y,s*n.x+c*n.y);
    float along=clamp(.28-p.x,0.,1.3);
    float wave=sin(p.x*6.5-crocTime*3.2);
    float dz=crocSwim*along*along*.08*wave+crocTurn*along*along*.22;
    p.z+=dz;
}`;

function crocodilePosable(mesh,u){
    mesh.material=mesh.material.clone();
    mesh.material.onBeforeCompile=sh=>{
        Object.assign(sh.uniforms,u);
        sh.vertexShader=crocodilePoseGLSL+'\n'+sh.vertexShader
            .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nvec3 crocP=position;crocPose(crocP,objectNormal);')
            .replace('#include <begin_vertex>','vec3 transformed=crocP;');
    };
    mesh.material.customProgramCacheKey=()=>'crocodile-pose';
    mesh.frustumCulled=false;
}

// Чистая логика (без three.js), чтобы проверять её тестом.
function crocodileBrain({depth,rand=Math.random,tune=crocodileTune}){
    const R=([a,b])=>a+rand()*(b-a);
    const c={state:'away',timer:R(tune.firstWait),x:0,z:0,dir:0,turn:0,rise:0,lunge:0,jaw:0,chase:0,bitten:false};
    const ahead=(d=1)=>({x:c.x+Math.cos(c.dir)*tune.length*.5*d,z:c.z+Math.sin(c.dir)*tune.length*.5*d});
    function findSpot(p){
        for(let i=0;i<40;i++){
            const a=rand()*Math.PI*2,r=R(tune.spawnNear),x=p.x+Math.cos(a)*r,z=p.z+Math.sin(a)*r;
            if(depth(x,z)<tune.deep)continue;
            // Вокруг тоже глубоко: крокодил целиком под водой.
            let ok=true;for(let k=0;k<6&&ok;k++){const b=k/6*Math.PI*2;ok=depth(x+Math.cos(b)*1.6,z+Math.sin(b)*1.6)>tune.deep*.7;}
            if(ok)return {x,z};
        }
        return null;
    }
    function steer(goal,speed,dt){
        // Поворот к цели, но не на мель: пробуем направления рядом.
        let best=c.dir,score=-1e9;
        for(let k=-4;k<=4;k++){
            const d=c.dir+k*.32,fx=c.x+Math.cos(d)*2.4,fz=c.z+Math.sin(d)*2.4;
            const deep=depth(fx,fz),far=depth(c.x+Math.cos(d)*4.5,c.z+Math.sin(d)*4.5);
            let s=-Math.abs(k)*.08+(deep>tune.deep*.75?0:-6)+(far>tune.deep*.6?0:-2);
            if(goal){const g=Math.atan2(goal.z-c.z,goal.x-c.x);s+=Math.cos(g-d)*1.5;}
            if(s>score){score=s;best=d;}
        }
        let diff=Math.atan2(Math.sin(best-c.dir),Math.cos(best-c.dir));
        const rate=1.1*dt;diff=Math.max(-rate,Math.min(rate,diff));
        c.dir+=diff;c.turn+=(diff/Math.max(dt,1e-3)*.6-c.turn)*Math.min(1,dt*3);
        const nx=c.x+Math.cos(c.dir)*speed*dt,nz=c.z+Math.sin(c.dir)*speed*dt;
        if(depth(nx,nz)>tune.deep*.6){c.x=nx;c.z=nz;}
        else c.dir+=dt*1.5;
    }
    // p — герой {x,z}; heroWet — герой в воде (глубина у него, м). Возвращает событие 'bite', если укусил.
    function update(dt,p,heroWet){
        let event=null;
        c.timer-=dt;
        const ease=k=>1-Math.exp(-dt*k);
        const distHero=Math.hypot(p.x-c.x,p.z-c.z);
        if(c.state==='away'){
            c.rise+=(-1-c.rise)*ease(2);
            if(c.timer<=0){
                const s=findSpot(p);
                if(s){Object.assign(c,s,{state:'cruise',timer:R(tune.stay),dir:rand()*Math.PI*2,rise:-1,jaw:0,chase:0});}
                else c.timer=8;
            }
            return null;
        }
        if(c.state!=='lunge'&&(distHero>70)){c.state='away';c.timer=R(tune.wait);return null;}
        const wet=heroWet>.15;
        if(c.state==='cruise'){
            c.rise+=(.05-c.rise)*ease(.8);c.jaw+=(0-c.jaw)*ease(3);
            if(!c.goal||Math.hypot(c.goal.x-c.x,c.goal.z-c.z)<3||rand()<dt*.05){
                // Часто плывёт посмотреть, кто там у воды; иногда просто куда-нибудь.
                const a=rand()*Math.PI*2,r=rand()<.55?R([3,9]):12,o=r<12?p:c;
                c.goal={x:o.x+Math.cos(a)*r,z:o.z+Math.sin(a)*r};
            }
            steer(c.goal,tune.cruise,dt);
            if(wet&&distHero<tune.notice){c.state='stalk';c.chase=0;}
            if(c.timer<=0){c.state='dive';c.timer=3;}
        }else if(c.state==='stalk'){
            // Подкрадывается: виднеются только глаза, пасть приоткрыта.
            c.chase+=dt;c.rise+=(-.12-c.rise)*ease(2);c.jaw+=(.15-c.jaw)*ease(2);
            steer(p,tune.stalk,dt);
            const h=ahead(.92),reach=Math.hypot(p.x-h.x,p.z-h.z);
            if(wet&&reach<tune.reach){c.state='lunge';c.lunge=0;c.bitten=false;}
            else if(!wet&&distHero>4||c.chase>tune.give||distHero>tune.notice*1.8){c.state='cruise';c.timer=Math.max(c.timer,12);}
        }else if(c.state==='lunge'){
            // Бросок: 0–.35 с пасть открывается и тело выпрыгивает, .42 с — щёлк!
            const t=c.lunge+=dt;
            const g=Math.atan2(p.z-c.z,p.x-c.x),d=Math.atan2(Math.sin(g-c.dir),Math.cos(g-c.dir));
            if(t<.35)c.dir+=Math.max(-dt*3,Math.min(dt*3,d));
            c.jaw=t<.32?Math.min(1,t/.3):t<.44?Math.max(0,1-(t-.32)/.1):0;
            c.rise=t<.4?.2+1.4*t:Math.max(0,.76-(t-.4)*1.1);
            if(t<.45){const sp=3.2*(1-t/.45);const nx=c.x+Math.cos(c.dir)*sp*dt,nz=c.z+Math.sin(c.dir)*sp*dt;if(depth(nx,nz)>.35){c.x=nx;c.z=nz;}}
            if(!c.bitten&&t>=.42){
                c.bitten=true;
                const h=ahead(.92);
                if(Math.hypot(p.x-h.x,p.z-h.z)<tune.bite&&heroWet>.05)event='bite';
                else event='miss';
            }
            if(t>1.1){c.state='flee';c.timer=event==='bite'||c.lastBite?4.5:3;c.lastBite=false;c.goal={x:c.x*2-p.x,z:c.z*2-p.z};}
            if(event==='bite')c.lastBite=true;
        }else if(c.state==='flee'){
            c.rise+=(-.6-c.rise)*ease(1.5);c.jaw+=(0-c.jaw)*ease(3);
            c.goal={x:c.x+(c.x-p.x),z:c.z+(c.z-p.z)};
            steer(c.goal,tune.flee,dt);
            if(c.timer<=0){c.state='dive';c.timer=2.5;}
        }else if(c.state==='dive'){
            c.rise+=(-1.2-c.rise)*ease(1.2);
            steer(c.goal,tune.cruise*.6,dt);
            if(c.timer<=0){c.state='away';c.timer=R(c.lastBite||event?tune.cooldown:tune.wait);}
        }
        return event;
    }
    return {update,state:c,ahead,findSpot};
}

// Подключение к миру. depth(x,z) — глубина воды (м), water(x,z) — высота поверхности.
function createCrocodile({scene,depth,water,onBite,sound}){
    const brain=crocodileBrain({depth});
    const u={crocTime:{value:0},crocJaw:{value:0},crocSwim:{value:1},crocTurn:{value:0}};
    const root=new THREE.Group(),pose=new THREE.Group();
    root.add(pose);root.visible=false;root.rotation.order='YXZ';scene.add(root);
    const L=crocodileTune.length;
    let ready=false,loading=null,time=0,splashT=-9;
    // Пена и круги на воде у морды при броске.
    const foam=new THREE.Mesh(new THREE.RingGeometry(.3,.55,32),new THREE.MeshBasicMaterial({color:0xf4f8f4,transparent:true,opacity:0,depthWrite:false}));
    foam.rotation.x=-Math.PI/2;foam.renderOrder=3;scene.add(foam);
    function load(){
        loading??=new THREE.GLTFLoader().loadAsync('fishing/fish-crocodile.glb').then(({scene:g})=>{
            g.updateMatrixWorld(true);
            g.traverse(o=>{if(o.isMesh){
                const m=new THREE.Mesh(o.geometry,o.material);m.applyMatrix4(o.matrixWorld);crocodilePosable(m,u);pose.add(m);
            }});
            pose.scale.setScalar(L);ready=true;
        }).catch(e=>{console.warn("croc load",e);loading=null;});
    }
    function update(dt,p,heroDepth){
        time+=dt;u.crocTime.value=time;
        const c=brain.state;
        if(c.state==='away'&&c.timer<6)load();// заранее грузим модель
        const ev=brain.update(dt,p,heroDepth);
        const show=ready&&c.state!=='away';
        root.visible=show;
        if(show){
            const y=water(c.x,c.z);
            // rise: 0 — спина у поверхности, <0 — глубже, >0 — над водой (бросок)
            root.position.set(c.x,y-.064*L*.45+c.rise*.42,c.z);
            root.rotation.set(0,Math.atan2(-Math.sin(c.dir),Math.cos(c.dir)),0);
            pose.rotation.z=c.state==='lunge'?Math.max(0,c.rise)*.38:Math.sin(time*.7)*.015;
            pose.rotation.x=c.state==='lunge'?0:Math.sin(time*.5)*.02;
            u.crocJaw.value=c.jaw;
            u.crocSwim.value=c.state==='lunge'?.4:c.state==='stalk'||c.state==='flee'?1.4:1;
            u.crocTurn.value=Math.max(-1,Math.min(1,-c.turn));
        }
        if(ev){
            const h=brain.ahead(.95);
            splashT=time;foam.position.set(h.x,water(h.x,h.z)+.03,h.z);
            sound?.(ev);
            if(ev==='bite')onBite?.({x:h.x,z:h.z,dir:c.dir});
        }
        const k=(time-splashT)/1.4;
        foam.visible=k>=0&&k<1;
        if(foam.visible){foam.scale.setScalar(1+k*3.5);foam.material.opacity=(1-k)*.75;}
    }
    return {update,brain,get visible(){return root.visible;},get state(){return brain.state;},root,
        // Для проверки: позвать крокодила прямо сейчас.
        summon(p){const s=brain.findSpot(p);if(!s)return false;load();Object.assign(brain.state,s,{state:'cruise',timer:120,dir:Math.atan2(p.z-s.z,p.x-s.x),rise:-1});return true;}};
}

// Звук: всплеск (шум) и щелчок челюстей, без файлов.
function crocodileSound(){
    let ctx=null;
    return ev=>{
        try{
            ctx??=new (globalThis.AudioContext||globalThis.webkitAudioContext)();
            if(ctx.state==='suspended')ctx.resume();
            const t=ctx.currentTime,n=Math.floor(ctx.sampleRate*.9),buf=ctx.createBuffer(1,n,ctx.sampleRate),d=buf.getChannelData(0);
            for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,2.5);
            const s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();
            s.buffer=buf;f.type='lowpass';f.frequency.value=900;g.gain.value=.35;
            s.connect(f).connect(g).connect(ctx.destination);s.start(t);
            // щёлк
            const o=ctx.createOscillator(),og=ctx.createGain();
            o.type='square';o.frequency.setValueAtTime(180,t+.02);o.frequency.exponentialRampToValueAtTime(60,t+.09);
            og.gain.setValueAtTime(0,t);og.gain.linearRampToValueAtTime(ev==='bite'?.28:.18,t+.025);og.gain.exponentialRampToValueAtTime(.0001,t+.12);
            o.connect(og).connect(ctx.destination);o.start(t);o.stop(t+.15);
        }catch{}
    };
}

// Красная вспышка по краям экрана при укусе.
function crocodileFlash(){
    const el=document.createElement('div');el.id='croc-flash';el.setAttribute('aria-hidden','true');
    el.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;transition:opacity .6s ease-out;'+
        'background:radial-gradient(ellipse at center,transparent 45%,rgba(200,20,10,.55) 100%)';
    document.body.append(el);
    return ()=>{el.style.transition='none';el.style.opacity='1';requestAnimationFrame(()=>requestAnimationFrame(()=>{el.style.transition='opacity 1.2s ease-out';el.style.opacity='0';}));};
}

if(typeof module!=='undefined')module.exports={crocodileBrain,crocodileTune};
