'use strict';
// Быстрый бег: сколько хватает дыхания, когда герой выдохся и как он переводит дух.
// Модель без графики (createSprint), поза отдышки (createWindedPose) и кольцо вокруг джойстика.

// want — игрок тянет джойстик за край круга или держит Shift. able — герой свободен и на ногах.
// boost — бежать быстро; hold — множитель хода, пока герой сбавляет; stop — стоит и дышит,
// управление ждёт; bend — насколько согнулся (руки на коленях), heave — как тяжело дышит.
function createSprint(){
    const slowTime=.8,restTime=2.4;
    const s={breath:1,boost:false,hold:1,stop:false,bend:0,heave:0,winded:false,ready:true};
    let mode='ready',time=0,spent=false;
    function free(){mode='ready';time=0;s.hold=1;s.stop=false;}
    s.update=(dt,{want=false,able=true,moving=false,speed=0,energy=100}={})=>{
        const vigour=clamp((Number.isFinite(energy)?energy:100)/100,0,1);
        if(!able&&mode!=='ready')free();
        // После полного выдоха нужно набрать хотя бы 40%, иначе бег дёргался бы по полсекунды.
        if(spent&&s.breath>=.4)spent=false;
        s.boost=able&&want&&moving&&mode==='ready'&&!spent&&s.breath>(s.boost?0:.12);
        if(s.boost&&speed>3){
            s.breath=Math.max(0,s.breath-dt/(5.5+3.5*vigour));
            if(!s.breath){spent=true;mode='slow';time=0;s.boost=false;}
        }else if(mode!=='slow'&&!s.boost)s.breath=Math.min(1,s.breath+dt/(speed>.3?14:7));
        s.ready=able&&mode==='ready'&&!spent;
        if(mode==='slow'){
            time+=dt;s.hold=1-.72*clamp(time/slowTime,0,1);
            if(time>=slowTime||!moving){mode='rest';time=0;}
        }
        if(mode==='rest'){
            s.hold=1;s.stop=true;time+=dt;
            if(time>=restTime)free();
        }
        const standing=able&&(s.stop||!moving&&speed<.3);
        // Не выдохся до конца, а просто остановился: дышит чаще, но не сгибается.
        const bent=standing&&(s.stop||spent||s.bend>.3&&s.breath<.6);
        s.bend+=((bent?1:0)-s.bend)*(1-Math.exp(-dt*(bent?4.5:7)));
        s.heave+=((able?clamp((.92-s.breath)*1.25,0,1)*(standing?1:.35):0)-s.heave)*(1-Math.exp(-dt*4));
        s.winded=bent;
        return s;
    };
    return s;
}

// Накладывается после шага (createResidentGait): стопы остаются на своих местах,
// таз садится, ладони упираются над коленями, плечи и спина ходят от дыхания.
function createWindedPose(actor){
    const j=actor.joints,vec=()=>new THREE.Vector3();
    const forward=vec(),side=vec(),p=vec(),axis=vec(),pole=vec();
    const q=new THREE.Quaternion(),spin=new THREE.Quaternion();
    const feet=['l','r'].map(key=>({key,at:vec(),turn:new THREE.Quaternion()}));
    let clock=0,puff=false;
    function turn(bone,angle){
        if(!bone)return;
        axis.copy(side).applyQuaternion(bone.parent.getWorldQuaternion(q).invert());
        bone.quaternion.premultiply(spin.setFromAxisAngle(axis,angle));
    }
    return {update(dt,bend,heave){
        if(bend<.004&&heave<.01){clock=0;return;}
        const {body,height}=actor;
        clock+=dt*(.72+.6*heave);
        // Вдох короче выдоха.
        const u=clock%1,air=u<.4?.5-.5*Math.cos(Math.PI*u/.4):.5+.5*Math.cos(Math.PI*(u-.4)/.6);
        if(heave>.35&&u>.4!==puff){puff=u>.4;if(puff)actor.expression?.react?.('exhale');}
        forward.set(0,0,-1).applyQuaternion(body.quaternion);forward.y=0;forward.normalize();
        side.set(-forward.z,0,forward.x);
        body.updateMatrixWorld(true);
        const w=THREE.MathUtils.smoothstep(bend,0,1),deep=air*heave;
        if(w>.001){
            for(const f of feet){j['foot'+f.key].getWorldPosition(f.at);j['foot'+f.key].getWorldQuaternion(f.turn);}
            j.hips.getWorldPosition(p);
            p.y-=height*(.052-.010*deep)*w;p.addScaledVector(forward,-height*.075*w);
            j.hips.position.copy(j.hips.parent.worldToLocal(p));
            turn(j.hips,-.30*w);
        }
        turn(j.spine,-.38*w+.05*deep);
        turn(j.chest,-.30*w+(.085+.05*w)*deep);
        turn(j.neck,.30*w-.05*deep);turn(j.head,.16*w-.03*deep);
        for(const key of ['l','r']){
            // Плечи поднимаются на вдохе.
            const clavicle=j['shoulder'+key];
            if(!clavicle)continue;
            axis.copy(forward).applyQuaternion(clavicle.parent.getWorldQuaternion(q).invert());
            clavicle.quaternion.premultiply(spin.setFromAxisAngle(axis,(key==='l'?1:-1)*.085*deep));
        }
        if(w<=.001)return;
        for(const f of feet){
            const thigh=j['thigh'+f.key],shin=j['shin'+f.key],foot=j['foot'+f.key];
            fitLimb(thigh,shin,foot,f.at.sub(foot.getWorldPosition(p)),forward);
            foot.quaternion.copy(foot.parent.getWorldQuaternion(q).invert()).multiply(f.turn);
            foot.updateWorldMatrix(false,true);
        }
        for(const f of feet){
            const hand=j['hand'+f.key],knee=j['shin'+f.key].getWorldPosition(vec()),hip=j['thigh'+f.key].getWorldPosition(p);
            const out=f.key==='r'?1:-1;
            knee.lerp(hip,.17).addScaledVector(forward,height*.028);knee.y+=height*.028;
            const grip=actor.grip?.[f.key];
            grip?.relax?.(.3,w);
            if(grip?.point)grip.point(p);else hand.getWorldPosition(p);
            pole.copy(side).multiplyScalar(out*.75).addScaledVector(forward,-.45);pole.y=-.1;
            fitLimb(j['upperarm'+f.key],j['lowerarm'+f.key],hand,knee.sub(p).multiplyScalar(w),pole);
        }
    }};
}

// Кольцо дыхания вокруг джойстика и две стрелки-подсказки «потяни дальше».
// Стрелки пропадают, когда игрок уже несколько раз пробежался: главный экран остаётся чистым.
function createSprintRing(pad){
    const key='riverside.sprint.v1',learned=4;
    let runs=0,shown='',was=false;
    try{runs=Number(localStorage.getItem(key))||0;}catch{} // хранилище может быть запрещено
    const arrow=document.createElement('b');
    arrow.className='dash';arrow.setAttribute('aria-hidden','true');
    arrow.innerHTML='<svg viewBox="0 0 24 26"><path d="M4 13l8-8 8 8M4 22l8-8 8 8"/></svg>';
    pad.append(arrow);
    return (state,input)=>{
        if(state.boost&&!was&&runs<learned){runs++;try{localStorage.setItem(key,String(runs));}catch{}}
        was=state.boost;
        const full=input.active&&Math.hypot(input.right,input.forward)>.97&&!state.stop;
        const angle=runs<learned&&full&&state.ready&&!state.boost?Math.round(Math.atan2(input.right,input.forward)*180/Math.PI):'';
        const breath=state.breath>.995?'':Math.round(state.breath*100);
        const next=breath+'|'+angle+'|'+state.boost+state.stop;
        if(next===shown)return;
        shown=next;
        pad.classList.toggle('sprinting',state.boost);
        pad.classList.toggle('breathing',breath!=='');
        pad.classList.toggle('spent',state.stop||breath!==''&&breath<25);
        pad.classList.toggle('pull',angle!=='');
        pad.style.setProperty('--breath',(breath===''?100:breath)+'%');
        if(angle!=='')pad.style.setProperty('--dash',angle+'deg');
    };
}
