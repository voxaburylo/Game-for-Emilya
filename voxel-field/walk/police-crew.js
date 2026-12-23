'use strict';
// Живая полиция: дежурный за стойкой (здоровается, говорит по телефону) и
// полицейский за компьютером (печатает, иногда звонит). Те же жители игры
// (actors.js) в синей форме, как сотрудники больницы (clinic-staff.js).
// Комната — city-venues.js (o.s==='police'), всё в метрах комнаты.

function policeCrewPlan(plan){
    const desk=plan.props.find(a=>a.model==='counter');
    const chair=plan.props.find(a=>a.model==='office_chair');
    const table=chair&&plan.props.find(a=>a.model==='metal_office_desk'&&Math.abs(a.z-chair.z)<.01&&Math.sign(a.x)===Math.sign(chair.x));
    const duty=desk&&{x:desk.x+.35,z:desk.z-.72,yaw:Math.PI};
    // Лицом к столу: стул стоит ближе к середине комнаты.
    const clerk=chair&&table&&{x:chair.x,z:chair.z,yaw:Math.atan2(chair.x-table.x,0)};
    return {duty,clerk};
}

function createPoliceCrew(THREE,{inside,plan,details}){
    const spots=policeCrewPlan(plan),people=[];
    const eye=new THREE.Vector3(),tmp=new THREE.Vector3();
    let disposed=false;
    function release(body){
        body.removeFromParent();
        body.traverse(m=>{
            if(!m.isMesh)return;
            m.geometry.dispose();
            for(const material of [].concat(m.material)){
                for(const v of Object.values(material))if(v?.isTexture)v.dispose();
                material.dispose();
            }
        });
    }
    async function load(model,height,spot,role){
        if(!spot)return;
        let actor;
        try{
            actor=await loadForestActor('resident',height,model,null,{savedFace:false});
            if(disposed){release(actor.body);return;}
            const {body}=actor;
            body.name='police-'+role;
            body.traverse(m=>{if(m.isSkinnedMesh&&!m.material.transparent)m.castShadow=m.receiveShadow=true;});
            if(typeof staffShirt==='function')staffShirt(THREE,body,model==='mark',model==='mark'?[1.1,1.6,3.4]:[.1,.15,.36]);
            // Жетон на груди.
            const badge=details.batch();
            badge.box(0xd8b24a,0,0,0,.05,.06,.01);
            badge.box(0x1f4e8c,0,.004,-.006,.026,.03,.003);
            const mesh=badge.finish(body);
            mesh.matrixAutoUpdate=true;
            mesh.position.set(-.1,height*.76,-.15);mesh.rotation.y=.2;
            actor.joints.chest.attach(mesh);
            // Форма (новый материал) и жетон появились после подготовки жителя в actors.js:
            // готовим их до показа, как в больнице (clinic-staff.js). Иначе программа формы
            // собиралась в кадре, где дежурный впервые виден (стенд 22.12, 45,2).
            if(typeof globalThis.prepareForScreen==='function')await Promise.resolve(globalThis.prepareForScreen(body)).catch(()=>{});
            if(disposed){release(body);return;}
            body.position.set(spot.x,0,spot.z);body.rotation.y=spot.yaw;
            inside.add(body);
            people.push({actor,spot,role,timer:4+Math.random()*6,greeted:false,call:0});
        }catch(error){
            if(actor)release(actor.body);
            if(!disposed)console.warn('Не удалось загрузить полицейского',error);
        }
    }
    if(typeof loadForestActor==='function'){
        load('ilya',1.76,spots.duty,'duty');
        load('mark',1.78,spots.clerk,'clerk');
    }
    function update(dt,x,z,here=true){
        if(!people.length)return;
        inside.localToWorld(eye.set(x,1.5,z));
        for(const w of people){
            const {actor,spot}=w,{body}=actor;
            const d=Math.hypot(body.position.x-x,body.position.z-z);
            w.timer-=dt;w.call=Math.max(0,w.call-dt);
            if(w.role==='duty'){
                const engage=here&&d<4.5;
                const goal=engage?Math.atan2(body.position.x-x,body.position.z-z):spot.yaw;
                const turn=goal-body.rotation.y;
                body.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(-Math.expm1(-dt*6));
                actor.life?.lookAt(engage?eye:null);
                if(engage&&!w.greeted){w.greeted=true;w.call=0;actor.gesture('wave');actor.react?.('smile');}
                if(d>6)w.greeted=false;
                if(w.timer<=0){w.timer=14+Math.random()*10;if(!engage)w.call=5;}
                actor.play(w.call>0?'phone':'idle',24,dt);
            }else{
                // Печатает, иногда берёт телефон.
                if(w.timer<=0){w.timer=12+Math.random()*12;w.call=4.5;}
                actor.life?.lookAt(here&&d<2.5?eye:null);
                actor.play(w.call>0?'sit_phone':'sit_computer',24,dt);
                body.updateMatrixWorld(true);
                const thigh=actor.joints.thighl;
                if(thigh){thigh.getWorldPosition(tmp);inside.worldToLocal(tmp);body.position.y+=.47+.13-tmp.y;}
            }
            globalThis.updateActionPhone?.(actor,w.call>0,dt);
        }
    }
    function dispose(){
        disposed=true;
        for(const {actor} of people)release(actor.body);
        people.length=0;
    }
    return {update,dispose,pick:()=>undefined};
}
