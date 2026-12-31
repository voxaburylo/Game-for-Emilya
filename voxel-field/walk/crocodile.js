'use strict';
// Крокодил в реке. Иногда (раз в несколько минут) он появляется в глубокой воде
// недалеко от героя и плавает: над водой видны только спина и глаза.
// На берегу и на мостках он не опасен. Если герой зашёл в воду рядом с ним,
// крокодил подкрадывается, выпрыгивает с открытой пастью и кусает:
// герой отлетает к берегу, у него «Укус» (лечит врач или скорая, clinic.js).
// Модель та же, что в рыбалке (fishing/fish-crocodile.glb, CGreature, Sketchfab).
// Скелета у модели нет, поэтому плавание и пасть сделаны в шейдере вершин:
// волна бежит от головы к хвосту, лапы прижимаются, челюсти ходят вокруг шарнира.
// Позу по скорости и состоянию считает crocodileRig.

const crocodileTune={
    length:3.6,        // м, длина крокодила
    firstWait:[50,110],// с, когда появится первый раз
    wait:[100,220],    // с, перерыв между появлениями
    stay:[70,130],     // с, сколько плавает, если его не трогать
    spawnNear:[12,30], // м от героя
    deep:1.05,         // м, глубина, где он плавает
    notice:13,          // м, замечает героя в воде
    give:9,            // с, догоняет не дольше
    reach:2.9,         // м перед мордой, когда начинается подготовка к броску
    bite:.64,          // м от отрезка пасти до оси персонажа при смыкании
    snap:.70,          // с от начала замаха до смыкания
    cooldown:[120,200],// с после укуса крокодил уплывает надолго
    cruise:.7,stalk:3.65,flee:2.6, // м/с
};

// Поза всего тела. Голова модели в +X, длина 1, по центру; +Z — правый бок.
// crocJaw: 0 закрыта, 1 широко открыта. Шарнир челюсти около x=.36, y=0.
// crocPhase, crocAmp — волна плавания: бежит от головы к хвосту и толкает вперёд.
// crocTurn — изгиб дугой в сторону поворота, crocLook/crocNod — голова вбок и вверх.
// crocTuck — лапы прижаты вдоль тела (как у живого при быстром плавании), crocPaddle — гребок.
const crocodilePoseGLSL=`
uniform float crocPhase,crocAmp,crocJaw,crocTurn,crocLook,crocNod,crocSag,crocTuck,crocPaddle;
void crocSpin(inout vec2 p,inout vec2 n,inout vec2 t,vec2 h,float a){
    float c=cos(a),s=sin(a);mat2 m=mat2(c,s,-s,c);
    p=h+m*(p-h);n=m*n;t=m*t;
}
float crocNeck(float x){float s=max(0.,x-.24);return s<.12?s*s/.24:s-.06;}
// Смещение хребта: x — вбок, y — вверх.
vec2 crocSpine(float x){
    float k=.5-x,b=x-.08;
    float side=crocAmp*(.010+.105*k*k)*sin(6.6*x+crocPhase)+crocTurn*.30*b*b+crocLook*crocNeck(x);
    float tail=max(0.,.02-x);
    return vec2(side,crocNod*crocNeck(x)-crocSag*tail*tail);
}
void crocPose(inout vec3 p,inout vec3 n,inout vec3 t){
    // В GLB позиция нормализована в [-1,1], узел имеет масштаб 0.5.
    // Шарниры и волна заданы в долях полной длины, до modelMatrix.
    p*=.5;
    float head=smoothstep(.345,.395,p.x);
    float jawSide=1.-smoothstep(.06,.09,abs(p.z));
    float up=smoothstep(-.012,.012,p.y);
    float a=mix(mix(.24,-.22,crocJaw)*jawSide,mix(-.24,.29,crocJaw),up)*head;
    crocSpin(p.xy,n.xy,t.xy,vec2(.36,0.),a);
    // Лапы: сначала кисть относительно локтя, потом вся лапа от плеча назад.
    float side=p.z<0.?-1.:1.,front=step(.15,p.x),q=abs(p.z)+.8*max(0.,-p.y-.02);
    float zone=mix(smoothstep(-.035,.0,p.x)*(1.-smoothstep(.095,.11,p.x)),smoothstep(.185,.205,p.x)*(1.-smoothstep(.33,.345,p.x)),front);
    float leg=smoothstep(.070,.104,q)*smoothstep(.052,.074,abs(p.z))*zone;
    // Бок над задней ступнёй остаётся на месте, иначе кожа тянется за лапой.
    leg*=1.-(1.-front)*smoothstep(.045,.070,p.x)*smoothstep(-.046,-.026,p.y);
    if(leg>0.){
        float stroke=crocPaddle*sin(crocPhase+side*1.5708+front*3.1416);
        float hand=leg*mix(smoothstep(.030,.062,p.x),smoothstep(.235,.272,p.x),front);
        crocSpin(p.xy,n.xy,t.xy,mix(vec2(.030,-.050),vec2(.235,-.040),front),-hand*(mix(.85,1.15,front)*crocTuck+.35*max(0.,stroke)));
        crocSpin(p.xy,n.xy,t.xy,mix(vec2(.030,-.012),vec2(.215,-.015),front),-leg*(mix(1.05,1.35,front)*crocTuck+.45*stroke));
        p.z-=side*leg*.022*crocTuck;
    }
    // Изгиб хребта: сечение поворачивается вместе с ним, тело не сплющивается.
    vec2 o=crocSpine(p.x),d=(crocSpine(p.x+.004)-crocSpine(p.x-.004))/.008;
    float x0=p.x;
    crocSpin(p.xy,n.xy,t.xy,vec2(x0,0.),atan(d.y));
    crocSpin(p.xz,n.xz,t.xz,vec2(x0,0.),atan(d.x));
    p.zy+=o;
    p*=2.;
}`;

// Движение тела: по скорости и состоянию «мозга» плавно считает позу для шейдера.
// Чистая логика без three.js, поэтому проверяется тестом.
function crocodileRig(tune=crocodileTune){
    const r={phase:0,amp:.3,jaw:0,turn:0,look:0,nod:0,sag:.3,tuck:.5,paddle:.3,pitch:0,roll:0,speed:0,shake:0,time:0};
    let x,z,rise,state;
    const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
    const bump=(t,a,b)=>t<=a||t>=b?0:Math.sin((t-a)/(b-a)*Math.PI)**2;
    function update(dt,c,hero,event){
        if(!(dt>0))return r;
        r.time+=dt;
        const ease=(k,v,to)=>v+(to-v)*(1-Math.exp(-dt*k));
        const fresh=x===undefined||(state==='away')!==(c.state==='away')||Math.hypot(c.x-x,c.z-z)>dt*14+.2;
        const ux=Math.cos(c.dir),uz=Math.sin(c.dir);
        const v=fresh?r.speed:((c.x-x)*ux+(c.z-z)*uz)/dt,sink=fresh?0:(c.rise-rise)*.42/dt;
        x=c.x;z=c.z;rise=c.rise;state=c.state;
        r.speed=ease(10,r.speed,v);
        const go=Math.abs(r.speed),f=c.state==='lunge'?c.lunge/tune.snap:-1;
        // Волна привязана к скорости: хвост не молотит на месте и не скользит на бегу.
        r.phase+=clamp(3.05*r.speed+(go<.4?.9:0),-6,15)*dt;
        const coil=bump(f,-.02,.5),push=bump(f,.3,1.15);
        r.amp=ease(f>=0?14:3,r.amp,f>=0?.7+.75*push:clamp(.35+go*.32,.35,1.15));
        r.turn=ease(8,r.turn,clamp(c.turn,-1,1)*.9);
        // Смотрит на героя, если тот не позади.
        let look=0;
        if(hero&&f<0&&(c.state==='cruise'||c.state==='stalk')){
            const a=Math.atan2(hero.z-c.z,hero.x-c.x)-c.dir,d=Math.atan2(Math.sin(a),Math.cos(a));
            const far=Math.hypot(hero.z-c.z,hero.x-c.x);
            if(far<14&&Math.abs(d)<2)look=clamp(d,-.42,.42)*(c.state==='stalk'?1:.7);
        }
        if(event)r.shake=event==='bite'?.26:.08;
        r.shake*=Math.exp(-dt*3.6);
        r.look=ease(f>=0?12:2.6,r.look,look);
        r.swing=r.shake*Math.sin(r.time*19);
        // Замах: голова вниз и тело поджато, затем рывок вверх, пасть вперёд.
        const nod=f>=0?-.16*coil+.36*bump(f,.34,1.4):c.state==='stalk'?.10:c.state==='dive'?-.16:.04+.03*Math.sin(r.time*.6);
        r.nod=ease(f>=0?16:3,r.nod,nod);
        r.sag=ease(3,r.sag,f>=0?0:clamp(.55-go*.4,0,.55));
        const tuck=f>=0?(f<.3?.35:.8):c.state==='dive'?.85:clamp((go-.2)/.6,.08,1);
        r.tuck=ease(f>=0?9:3.5,r.tuck,tuck);
        r.paddle=ease(3,r.paddle,f>=0?0:(1-r.tuck)*.75);
        // Нос идёт туда, куда движется тело: вниз при нырке, вверх при всплытии.
        const pitch=f>=0?Math.max(0,c.rise)*.42-.05*coil:clamp(Math.atan2(sink,Math.max(.9,go))*.8,-.26,.2);
        r.pitch=ease(f>=0?14:4,r.pitch,pitch);
        r.roll=ease(4,r.roll,f>=0?0:-r.turn*.14+Math.sin(r.time*.5)*.02);
        // Пасть повторяет «мозг» точно: по ней видно, когда отскочить.
        r.jaw=c.jaw;
        return r;
    }
    return {update,pose:r};
}

function crocodilePosable(mesh,u){
    mesh.material=mesh.material.clone();
    mesh.material.onBeforeCompile=sh=>{
        Object.assign(sh.uniforms,u);
        sh.vertexShader=crocodilePoseGLSL+'\n'+sh.vertexShader
            .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nvec3 crocP=position,crocT=vec3(1.,0.,0.);\n#ifdef USE_TANGENT\ncrocT=objectTangent;\n#endif\ncrocPose(crocP,objectNormal,crocT);\n#ifdef USE_TANGENT\nobjectTangent=crocT;\n#endif')
            .replace('#include <begin_vertex>','vec3 transformed=crocP;');
    };
    mesh.material.customProgramCacheKey=()=>'crocodile-pose-2';
    mesh.frustumCulled=false;
}

// Чистая логика (без three.js), чтобы проверять её тестом.
function crocodileBrain({depth,rand=Math.random,tune=crocodileTune}){
    const R=([a,b])=>a+rand()*(b-a);
    const c={state:'away',timer:R(tune.firstWait),x:0,z:0,dir:0,turn:0,rise:0,lunge:0,jaw:0,chase:0,bitten:false,rest:0};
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
    function leave(){
        c.state='away';c.timer=R(c.lastBite?tune.cooldown:tune.wait);
        c.lastBite=false;c.goal=null;c.rest=0;lastX=lastZ=undefined;
    }
    const jawStart=tune.length*.35,jawEnd=tune.length*.5;
    const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
    const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
    const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
    // Не пересекаем сушу и настилы. Проверяем только короткий участок у цели.
    function waterPath(x,z){
        const dx=x-c.x,dz=z-c.z,n=Math.ceil(Math.hypot(dx,dz)/.32);
        for(let i=1;i<=n;i++)if(depth(c.x+dx*i/n,c.z+dz*i/n)<=.05)return false;
        return true;
    }
    let lastX,lastZ,vx=0,vz=0;
    function track(p,dt){
        const dx=p.x-lastX,dz=p.z-lastZ;
        if(!(dt>0&&Math.hypot(dx,dz)<dt*5)){vx=vz=0;}
        else{
            const k=1-Math.exp(-dt*10);
            vx+=(dx/dt-vx)*k;vz+=(dz/dt-vz)*k;
        }
        lastX=p.x;lastZ=p.z;
    }
    function pursue(p,dist,dt){
        // Берём упреждение до замаха. После него траектория фиксирована.
        const lead=Math.min(.85,Math.max(tune.snap,(dist-jawEnd)/tune.stalk));
        let dx=p.x-c.x+vx*lead,dz=p.z-c.z+vz*lead;
        if(depth(c.x+dx,c.z+dz)<=.05){dx=p.x-c.x;dz=p.z-c.z;}
        const diff=angle(Math.atan2(dz,dx)-c.dir);
        const rate=dist<4?3.7:2.45,step=clamp(diff,-rate*dt,rate*dt);
        c.dir+=step;
        c.turn+=(step/Math.max(.001,dt)*.45-c.turn)*(1-Math.exp(-dt*6));
        const aim=Math.hypot(dx,dz),ux=Math.cos(c.dir),uz=Math.sin(c.dir);
        // Сбоку сначала разворот, иначе хищник описывает круг вокруг пловца.
        // Если герой почти под головой, сдаём назад, пока он не окажется у пасти.
        const stride=aim-(jawStart+jawEnd)*.5;
        if(dist<=jawEnd+tune.reach&&stride<=tune.reach+.35&&stride>=-.55&&
            Math.abs(diff-step)<.12&&waterPath(p.x,p.z)&&waterPath(c.x+dx,c.z+dz)){
            c.state='lunge';c.lunge=0;c.bitten=false;
            c.stride=Math.max(0,stride);c.startRise=c.rise;
            return;
        }
        const speed=aim<1.01?-1.35:tune.stalk;
        const move=speed*dt*Math.max(0,Math.cos(diff))**3;
        const x=c.x+move*ux,z=c.z+move*uz;
        if(depth(x,z)>.42){c.x=x;c.z=z;}
    }
    function strike(p,wet,dt){
        const prev=c.lunge/tune.snap;
        c.lunge+=dt;
        const f=c.lunge/tune.snap;
        // Интегрируем один и тот же путь на 15, 30 и 60 Гц, без перелёта
        // через точку контакта. Первый момент — видимый замах, потом толчок.
        const push=t=>smooth((t-.19)/.81);
        const ds=c.stride*(push(f)-push(prev));
        const ux=Math.cos(c.dir),uz=Math.sin(c.dir);
        const x=c.x+ux*ds,z=c.z+uz*ds;
        if(ds>0&&depth(x,z)>.35&&waterPath(x,z)){c.x=x;c.z=z;}
        c.turn*=Math.exp(-dt*5);
        c.jaw=(.12+.48*smooth(f/.54))*(1-smooth((f-.71)/.29));
        c.rise=c.startRise+(.34-c.startRise)*smooth(f/.58)-.21*smooth((f-.58)/.42)-.34*smooth(f-1);
        if(c.bitten||f<1)return null;
        c.bitten=true;
        // Контакт со всей пастью от основания до носа, а не кругом вокруг тела.
        const dx=p.x-c.x,dz=p.z-c.z;
        const along=clamp(dx*ux+dz*uz,jawStart,jawEnd);
        c.lastBite=wet&&Math.hypot(dx-ux*along,dz-uz*along)<=tune.bite&&waterPath(p.x,p.z);
        return c.lastBite?'bite':'miss';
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
        if(c.state!=='lunge'&&distHero>70){leave();return null;}
        const wet=heroWet>.15;
        if(c.state==='stalk'||c.state==='cruise')track(p,dt);
        if(c.state==='cruise'){
            c.rise+=(.05-c.rise)*ease(.8);c.jaw+=(0-c.jaw)*ease(3);
            if(!c.goal||Math.hypot(c.goal.x-c.x,c.goal.z-c.z)<3||rand()<dt*.05){
                // Часто плывёт посмотреть, кто там у воды; иногда просто куда-нибудь.
                const a=rand()*Math.PI*2,r=rand()<.55?R([3,9]):12,o=r<12?p:c;
                c.goal={x:o.x+Math.cos(a)*r,z:o.z+Math.sin(a)*r};
            }
            steer(c.goal,tune.cruise,dt);
            if(wet&&distHero<tune.notice&&c.rise>-.35&&c.rest<=0){c.state='stalk';c.chase=0;}
            if(c.rest>0)c.rest-=dt;
            if(c.timer<=0){c.state='dive';c.timer=3;}
        }else if(c.state==='stalk'){
            // Подкрадывается: виднеются только глаза, пасть приоткрыта.
            c.chase+=dt;c.rise+=(-.12-c.rise)*ease(2);c.jaw+=(.15-c.jaw)*ease(2);
            if(!wet||c.chase>tune.give||distHero>tune.notice*1.6){
                c.state='cruise';c.timer=Math.max(c.timer,12);c.rest=wet?4:1;c.goal=null;
            }else pursue(p,distHero,dt);
        }else if(c.state==='lunge'){
            event=strike(p,wet,dt);
            if(c.lunge>1.05){
                c.state='flee';c.timer=c.lastBite?4.5:3;
                c.goal={x:c.x*2-p.x,z:c.z*2-p.z};
            }
        }else if(c.state==='flee'){
            c.rise+=(-.6-c.rise)*ease(1.5);c.jaw+=(0-c.jaw)*ease(3);
            c.goal={x:c.x+(c.x-p.x),z:c.z+(c.z-p.z)};
            steer(c.goal,tune.flee,dt);
            if(c.timer<=0){c.state='dive';c.timer=2.5;}
        }else if(c.state==='dive'){
            c.rise+=(-1.2-c.rise)*ease(1.2);
            steer(c.goal,tune.cruise*.6,dt);
            if(c.timer<=0)leave();
        }
        return event;
    }
    return {update,state:c,ahead,findSpot};
}

// Капли воды при броске: летят дугой и гаснут на поверхности.
function crocodileDrops(scene){
    const N=64,mesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),
        new THREE.MeshStandardMaterial({color:0xe6f3f5,roughness:.12,transparent:true,opacity:.72,depthWrite:false}),N);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=3;scene.add(mesh);
    const list=Array.from({length:N},()=>({on:false})),o=new THREE.Object3D(),dir=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
    let next=0;
    return {
        burst(x,y,z,yaw,n,push=0){
            for(let i=0;i<n;i++){
                const side=i%2?1:-1,a=yaw+side*(.5+Math.random()*1.3),v=.5+Math.random()*1.5;
                Object.assign(list[next++%N],{on:true,x:x+Math.cos(a)*.18,y:y+.02,z:z+Math.sin(a)*.18,
                    vx:Math.cos(a)*v+Math.cos(yaw)*push,vz:Math.sin(a)*v+Math.sin(yaw)*push,vy:1.3+Math.random()*2,size:.005+Math.random()**2*.011});
            }
            mesh.visible=true;
        },
        update(dt,water){
            if(!mesh.visible)return;
            let n=0;
            for(const d of list){
                if(!d.on)continue;
                d.x+=d.vx*dt;d.z+=d.vz*dt;d.y+=d.vy*dt-4.9*dt*dt;d.vy-=9.8*dt;
                if(d.vy<0&&d.y<water(d.x,d.z)){d.on=false;continue;}
                o.position.set(d.x,d.y,d.z);
                const v=dir.set(d.vx,d.vy,d.vz).length();
                o.quaternion.setFromUnitVectors(up,dir.divideScalar(v||1));
                o.scale.set(d.size,d.size*(1+v*.35),d.size);o.updateMatrix();
                mesh.setMatrixAt(n++,o.matrix);
            }
            mesh.count=n;mesh.visible=n>0;mesh.instanceMatrix.needsUpdate=true;
        }
    };
}

// Подключение к миру. depth(x,z) — глубина воды (м), water(x,z) — высота поверхности.
function createCrocodile({scene,depth,water,onBite,onSurge,sound}){
    const brain=crocodileBrain({depth});
    const rig=crocodileRig(),u={};
    for(const k of ['Phase','Amp','Jaw','Turn','Look','Nod','Sag','Tuck','Paddle'])u['croc'+k]={value:0};
    const root=new THREE.Group(),pose=new THREE.Group();
    root.add(pose);root.visible=false;root.rotation.order='YXZ';scene.add(root);
    const L=crocodileTune.length;
    let ready=false,loading=null,time=0,splashT=-9,lastF=-1;
    // Пена и круги на воде у морды при броске.
    const foam=new THREE.Mesh(new THREE.PlaneGeometry(1.3,1.3),new THREE.ShaderMaterial({
        transparent:true,depthWrite:false,uniforms:{fade:{value:0}},
        vertexShader:'varying vec2 at;void main(){at=position.xy/.65;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        // Рваное кольцо пены: мягкие края, разрывы растут, пока пена тает.
        fragmentShader:`varying vec2 at;uniform float fade;
            float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
            float n(vec2 p){vec2 i=floor(p),f=fract(p);f*=f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y);}
            void main(){
                float r=length(at)+(n(at*5.)-.5)*.22,k=n(at*9.)*.6+n(at*21.)*.4;
                float ring=smoothstep(.36,.62,r)*(1.-smoothstep(.70,.96,r))+.35*(1.-smoothstep(.0,.6,r));
                float a=ring*smoothstep(1.-fade*.85,1.25-fade*.85,k+.25)*fade*.85;
                gl_FragColor=vec4(.92,.96,.95,a);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`}));
    foam.rotation.x=-Math.PI/2;foam.renderOrder=3;scene.add(foam);
    const drops=crocodileDrops(scene);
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
        time+=dt;
        const c=brain.state;
        if(c.state==='away'&&c.timer<6)load();// заранее грузим модель
        // При медленной загрузке модель не может укусить невидимой.
        const before=c.state;
        const ev=brain.update(dt,p,ready?heroDepth:0);
        if(before==='stalk'&&c.state==='lunge')onSurge?.(brain.ahead(.76));
        const show=ready&&c.state!=='away';
        root.visible=show;
        if(show){
            const y=water(c.x,c.z);
            // rise: 0 — спина у поверхности, <0 — глубже, >0 — над водой (бросок)
            root.position.set(c.x,y-.064*L*.45+c.rise*.42,c.z);
            root.rotation.set(0,Math.atan2(-Math.sin(c.dir),Math.cos(c.dir)),0);
            const r=rig.update(dt,c,p,ev);
            pose.rotation.z=r.pitch;pose.rotation.x=r.roll;
            u.crocPhase.value=r.phase;u.crocAmp.value=r.amp;u.crocJaw.value=r.jaw;u.crocTurn.value=r.turn;
            u.crocLook.value=r.look+r.swing;u.crocNod.value=r.nod;u.crocSag.value=r.sag;
            u.crocTuck.value=r.tuck;u.crocPaddle.value=r.paddle;
            // Брызги: морда вырывается из воды, потом падает обратно.
            const f=c.state==='lunge'?c.lunge/crocodileTune.snap:-1;
            if(f>=.42&&lastF<.42){const h=brain.ahead(.8);drops.burst(h.x,water(h.x,h.z),h.z,c.dir,24,2.2);}
            if(f>=1&&lastF<1){const h=brain.ahead(.95);drops.burst(h.x,water(h.x,h.z),h.z,c.dir,34);}
            lastF=f;
        }
        if(ev){
            const h=brain.ahead(.95);
            splashT=time;foam.position.set(h.x,water(h.x,h.z)+.03,h.z);
            sound?.(ev);
            if(ev==='bite')onBite?.({x:h.x,z:h.z,dir:c.dir});
        }
        drops.update(dt,water);
        const k=(time-splashT)/1.4;
        foam.visible=k>=0&&k<1;
        if(foam.visible){foam.scale.setScalar(1+k*3.5);foam.material.uniforms.fade.value=1-k;}
    }
    return {update,brain,get visible(){return root.visible;},get state(){return brain.state;},root,
        // Для проверки: позвать крокодила прямо сейчас.
        summon(p){const s=brain.findSpot(p);if(!s)return false;load();Object.assign(brain.state,s,{state:'cruise',timer:120,dir:Math.atan2(p.z-s.z,p.x-s.x),rise:-1,goal:null,rest:0,lastBite:false});return true;}};
}

// Звук: всплеск (шум) и щелчок челюстей, без файлов.
function crocodileSound(){
    return ev=>{
        const bus=globalThis.GameAudio;
        bus?.burst(1440,320,.62,.10,{type:'noise',attack:.055});
        bus?.burst(194,54,.15,ev==='bite'?.09:.05,{type:'triangle',delay:.025});
        bus?.burst(2640,840,.1,.025,{type:'noise',delay:.053});
    };
}

// М’який відблиск води по краях екрана під час укусу.
function crocodileFlash(){
    const el=document.createElement('div');el.id='croc-flash';el.setAttribute('aria-hidden','true');
    el.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;transition:opacity .6s ease-out;'+
        'background:radial-gradient(ellipse at center,transparent 45%,rgba(175,227,232,.24) 100%)';
    document.body.append(el);
    return ()=>{el.style.transition='none';el.style.opacity='1';requestAnimationFrame(()=>requestAnimationFrame(()=>{el.style.transition='opacity 1.2s ease-out';el.style.opacity='0';}));};
}

if(typeof module!=='undefined')module.exports={crocodileBrain,crocodileRig,crocodilePoseGLSL,crocodileTune};
