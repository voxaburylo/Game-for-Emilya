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

function createServiceCrew(THREE,scene,{heightAt}){
    const cache={};
    let crew=null;
    const tmp=new THREE.Vector3();
    function load(kind){
        if(cache[kind])return cache[kind];
        const L=serviceCrewLooks[kind];
        if(typeof loadForestActor!=='function')return cache[kind]=Promise.resolve(null);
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
        }).catch(error=>{console.warn('Не удалось загрузить службу',error);return null;});
        return cache[kind];
    }
    // Машина приехала: человек выходит у её борта и идёт к цели.
    async function arrive(kind,car,target){
        const actor=await load(kind);
        if(!actor||!car.parent)return null;
        if(crew&&crew.actor!==actor)crew.actor.body.visible=false;
        const size=car.userData.size||{len:5,width:2};
        // Левый борт: в сторону цели.
        const yaw=car.rotation.y,side=Math.sign(Math.sin(yaw)*(target.z-car.position.z)-Math.cos(yaw)*(target.x-car.position.x))||1;
        const nx=Math.cos(yaw)*side,nz=-Math.sin(yaw)*side;
        const door={x:car.position.x+nx*(size.width/2+.45)+Math.sin(yaw)*.6,z:car.position.z+nz*(size.width/2+.45)+Math.cos(yaw)*.6};
        const dx=target.x-door.x,dz=target.z-door.z,d=Math.hypot(dx,dz)||1,stop=kind==='fire'?2.2:1.15;
        crew={kind,actor,car,door,x:door.x,z:door.z,yaw:0,goal:{x:target.x-dx/d*stop,z:target.z-dz/d*stop},
            target,state:'go',t:0,ready:false};
        actor.body.position.set(door.x,heightAt({x:door.x,z:door.z,y:null}),door.z);
        actor.body.visible=true;
        return crew;
    }
    function leave(){if(crew&&crew.state!=='back'){crew.state='back';crew.goal=crew.door;}}
    function update(dt,hero){
        const c=crew;
        if(!c)return;
        const {actor}=c,{body}=actor,L=serviceCrewLooks[c.kind];
        c.t+=dt;
        let walking=false;
        if(c.state==='go'){
            // Не идти дольше 14 с: если путь закрыт, всё равно помочь.
            if(serviceCrewStep(c,dt)||c.t>14){c.state='help';c.t=0;c.ready=true;if(L.act!=='idle')actor.gesture(L.act);actor.react?.('smile');}
            else walking=true;
        }else if(c.state==='back'){
            if(serviceCrewStep(c,dt)||c.t>12){body.visible=false;crew=null;return;}
            walking=true;
        }
        const look=c.state==='help'?c.target:null;
        const yaw=look?Math.atan2(look.x-c.x,look.z-c.z):c.yaw;
        // Модель смотрит в -z: поворот на π.
        const turn=yaw+Math.PI-body.rotation.y;
        body.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(-Math.expm1(-dt*8));
        // Рядом с героем — на его высоте (дом, крыльцо), дальше — по земле.
        let y=heightAt({x:c.x,z:c.z,y:null});
        if(hero&&Math.hypot(hero.x-c.x,hero.z-c.z)<3.5&&Math.abs(hero.y-y)<3)y=hero.y;
        body.position.set(c.x,y,c.z);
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
    return {load,arrive,leave,update,hand,get crew(){return crew;},get ready(){return !!crew?.ready;},get away(){return !crew;}};
}
