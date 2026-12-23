'use strict';
// Люди из машин городских служб (services.js): врач скорой, полицейский,
// пожарный выходят из машины, идут к герою (пожарный — к огню), помогают
// и возвращаются. Модели и движения — жители игры (actors.js), форма —
// staffShirt из clinic-staff.js, как у врача и полицейских в зданиях.

const serviceCrewLooks={
    ambulance:{model:'mark',height:1.78,mark:true,shirt:[9,7,4.5],hat:null,act:'pick'},
    police:{model:'ilya',height:1.76,mark:false,shirt:[.1,.15,.36],hat:0x1d2c4a,act:'wave'},
    fire:{model:'mark',height:1.8,mark:true,shirt:[.75,.38,.2],hat:0xf2c230,act:'idle'},
};

// Чистая часть: куда идти и когда дошёл (тест tests/services-crew.test.js).
function serviceCrewStep(c,dt,speed=1.7){
    const dx=c.goal.x-c.x,dz=c.goal.z-c.z,d=Math.hypot(dx,dz);
    if(d<1e-3)return true;
    c.yaw=Math.atan2(dx,dz);
    const k=Math.min(1,speed*dt/d);
    c.x+=dx*k;c.z+=dz*k;
    return k>=1;
}

function createServiceCrew(THREE,scene,{heightAt,collision,wet=()=>false}){
    const cache={};
    let crew=null;
    const tmp=new THREE.Vector3();
    function load(kind){
        if(cache[kind])return cache[kind];
        const L=serviceCrewLooks[kind];
        if(typeof loadForestActor!=='function')return Promise.resolve(null);
        cache[kind]=loadForestActor('resident',L.height,L.model,null,{savedFace:false}).then(actor=>{
            const {body}=actor;
            body.name='service-crew-'+kind;
            body.traverse(m=>{if(m.isSkinnedMesh&&!m.material.transparent)m.castShadow=true;});
            if(typeof staffShirt==='function')staffShirt(THREE,body,L.mark,L.shirt);
            if(L.hat){
                // Каска пожарного или фуражка полицейского на голове.
                const fire=kind==='fire';
                const hat=new THREE.Mesh(fire?new THREE.SphereGeometry(.135,16,8,0,Math.PI*2,0,Math.PI/2):
                    new THREE.CylinderGeometry(.115,.11,.07,16),new THREE.MeshStandardMaterial({color:L.hat,roughness:fire?.35:.7}));
                const head=actor.joints.head;
                body.updateMatrixWorld(true);
                head.getWorldPosition(tmp);
                hat.position.copy(body.worldToLocal(tmp.clone()));hat.position.y+=fire?.06:.11;
                body.add(hat);head.attach(hat);
                if(!fire){
                    const brim=new THREE.Mesh(new THREE.CylinderGeometry(.13,.13,.012,16),hat.material);
                    brim.position.y=-.03;brim.position.z=-.03;hat.add(brim);
                }
            }
            body.visible=false;scene.add(body);
            return actor;
        }).catch(error=>{delete cache[kind];console.warn('Не вдалося завантажити працівника',error);return null;});
        return cache[kind];
    }
    const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    const radius=.23;
    // Своя перешкода для припаркованої машини не впливає на рух гравця.
    function navigation(car,size){
        const nav=createCollision();
        nav.add((x,z,X,Z,out)=>{
            if(collision)for(const shape of collision.gather(x,z,X,Z))out.push(shape);
            out.push({x:car.position.x,z:car.position.z,rot:car.rotation.y,hw:size.width/2,hd:size.len/2});
        });
        return nav;
    }
    function approach(c){
        const {target,nav}=c;
        c.dest={x:target.x,z:target.z};
        const angle=Math.atan2(c.z-target.z,c.x-target.x);
        const reach=c.kind==='fire'?2.2:1.15;
        // Не зупинятися за перегородкою. Для плити останню точку займає сам прилад.
        let end=c.dest;
        for(const shift of [0,1,-1,2,-2,3,-3,4]){
            const a=angle+shift*Math.PI/4;
            const x=target.x+Math.cos(a)*reach,z=target.z+Math.sin(a)*reach;
            if(!wet(x,z)&&nav.free(x,z,radius)&&nav.clearInteraction(x,z,target.x,target.z,[target])){
                end={x,z};break;
            }
        }
        const way=typeof createRoadWay==='function'&&typeof cityPlan!=='undefined'?
            createRoadWay({lines:()=>[...cityPlan.roads.filter(r=>!r.access),...(cityPlan.live?.roads||[])].map(r=>r.samples),wet}):null;
        c.legs=way?.way(c,end)||[end];
        c.steps=[];c.recheck=.8;
    }
    function next(c){
        // Шукаємо обхід лише на поточній ділянці, решту шляху обчислимо пізніше.
        if(!c.steps.length&&c.legs.length){
            const end=c.legs.shift(),d=gap(c,end);
            const part=d>24?{x:c.x+(end.x-c.x)*24/d,z:c.z+(end.z-c.z)*24/d}:end;
            if(part!==end)c.legs.unshift(end);
            c.steps=c.nav.route(c.x,c.z,part.x,part.z,radius);
        }
        c.goal=c.steps.shift();
        // Якщо пошук не знайшов виходу, collision.route повертає пряму до цілі.
        // Гравця зупиняє фізика. Для працівника перевіряємо відрізок до першого кроку.
        if(c.goal&&!c.nav.clearInteraction(c.x,c.z,c.goal.x,c.goal.z)){
            c.blocked=true;leave();
            return false;
        }
        return !!c.goal;
    }
    async function arrive(kind,car,target,current=()=>true){
        const actor=await load(kind);
        if(!actor||!car.parent||!current())return null;
        const size=car.userData.size||{len:5,width:2},nav=navigation(car,size);
        const u=Math.cos(car.rotation.y),v=Math.sin(car.rotation.y);
        const side=Math.sign(u*(target.x-car.position.x)-v*(target.z-car.position.z))||1;
        let door;
        for(const offset of [.6,-.6,1.4,-1.4])for(const sign of [side,-side]){
            const dist=(size.width/2+.45)*sign;
            const x=car.position.x+u*dist+v*offset,z=car.position.z-v*dist+u*offset;
            if(!door&&!wet(x,z)&&nav.free(x,z,radius))door={x,z};
        }
        if(!door)return null;
        crew={kind,actor,car,nav,door,...door,yaw:0,target,state:'go',t:0,ready:false,trail:[door]};
        approach(crew);next(crew);
        actor.body.position.set(door.x,heightAt(door),door.z);
        actor.body.visible=true;
        return crew;
    }
    function leave(){
        if(!crew||crew.state==='back')return;
        crew.state='back';crew.ready=false;crew.t=0;crew.goal=crew.trail.pop()||crew.door;
    }
    function update(dt,hero){
        const c=crew;
        if(!c)return;
        const {actor}=c,{body}=actor,L=serviceCrewLooks[c.kind];
        c.t+=dt;
        let walking=false;
        if(c.state==='go'){
            c.recheck-=dt;
            if(c.recheck<=0){
                c.recheck=.8;
                if(gap(c.dest,c.target)>.7&&c.t<60){
                    c.trail.push({x:c.x,z:c.z});approach(c);next(c);
                }
            }
            if(c.state==='go'&&c.goal&&serviceCrewStep(c,dt)){
                c.trail.push(c.goal);
                if(!next(c)&&!c.blocked){
                    if(gap(c,c.target)>(c.kind==='fire'?2.65:1.7)){
                        c.blocked=true;leave();
                    }else{
                        c.state='help';c.t=0;c.ready=true;
                        if(L.act!=='idle')actor.gesture(L.act);
                        actor.react?.('smile');
                    }
                }
            }
            walking=c.state==='go';
        }else if(c.state==='back'){
            if(serviceCrewStep(c,dt)){
                if(!c.trail.length){body.visible=false;crew=null;return;}
                c.goal=c.trail.pop();
            }
            walking=true;
        }
        const look=c.state==='help'?c.target:null;
        const yaw=look?Math.atan2(look.x-c.x,look.z-c.z):c.yaw;
        // Модель смотрит в -z: поворот на π.
        const turn=yaw+Math.PI-body.rotation.y;
        body.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(-Math.expm1(-dt*8));
        body.position.set(c.x,heightAt(c),c.z);
        if(walking)actor.play('walk',24*1.7/1.4,dt);
        else actor.play(c.kind==='police'&&c.state==='help'&&c.t>3?'phone':'idle',24,dt);
        globalThis.updateActionPhone?.(actor,!walking&&c.kind==='police'&&c.state==='help'&&c.t>3,dt);
        if(hero&&actor.life){tmp.set(hero.x,hero.y+1.5,hero.z);actor.life.lookAt(c.state==='help'?tmp:null);}
    }
    // Откуда пожарный льёт пену: из рук.
    function hand(){
        if(!crew||crew.kind!=='fire'||!crew.ready)return null;
        const j=crew.actor.joints.handr||crew.actor.joints.head;
        j.getWorldPosition(tmp);
        return {x:tmp.x,y:tmp.y,z:tmp.z};
    }
    return {load,arrive,leave,update,hand,get crew(){return crew;},get blocked(){return !!crew?.blocked;},get ready(){return !!crew?.ready;},get away(){return !crew;}};
}
