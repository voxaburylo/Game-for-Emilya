'use strict';

// Один незавершённый подход на жителя. Пока человек идёт, участок могут
// перестроить, поэтому проверяем место и при выборе, и перед касанием.
function createPickupRoute({collision,ground,walkTo,current,message}){
    let ticket=0;
    return function approach(from,x,z,distance){
        const id=++ticket,angle=Math.atan2(from.x-x,from.z-z);
        // Место выбираем по земле (допуск 0,32 м), а у пришедшего жителя ноги
        // на склоне стоят чуть ниже рельефа, поэтому на месте даём запас 0,2 м:
        // иначе житель подходит к грибу сверху по склону и просто стоит.
        function canReach(p,tol=.32){
            return Math.abs((p.y??ground(p.x,p.z))-ground(x,z))<tol &&
                collision.clearReach(p.x,p.z,x,z);
        }
        let spot;
        for(const side of [0,1,-1,2,-2,3,-3,4]){
            const yaw=angle+side*Math.PI/4;
            const at={x:x+Math.sin(yaw)*distance,z:z+Math.cos(yaw)*distance};
            if(canReach(at)){spot=at;break;}
        }
        if(!spot){message('Сюда не дотянуться');return null;}
        const target=walkTo(spot);
        let arrived=false;
        return (p,busy)=>{
            if(ticket!==id||busy)return 'cancel';
            const goal=current();
            if(goal&&goal!==target)return 'cancel';
            if(!arrived&&Math.hypot(p.x-spot.x,p.z-spot.z)>.06)return goal?'walking':'cancel';
            if(Math.hypot(p.x-x,p.z-z)>distance+.085||!canReach(p,.52)){
                if(goal===target)walkTo(null);
                return 'cancel';
            }
            if(!arrived){arrived=true;walkTo(null);}
            return 'here';
        };
    };
}

// Hand IK is layered on top of the ordinary walk. An occupied threshold is
// always kept clear, even if the action is interrupted or a tool is equipped.
function createDoorContact(THREE,actor,collision){
    const v=()=>new THREE.Vector3(),goal=v(),axis=v().set(0,1,0),towards=v(),pole=v();
    const smooth=THREE.MathUtils.smoothstep;
    const contact=.535*actor.height/1.76;
    let enabled=false,chosen=null,best=Infinity,side=1,limit=Infinity,holding=false;
    const arm=['upperarm','lowerarm','hand'].map(name=>({name,start:new THREE.Quaternion(),last:new THREE.Quaternion()}));
    const turn=new THREE.Quaternion(),approach=v();
    let dt=0,itemId,previous,active=null,out=1,elapsed=0,release=0,curl=0,radius=0,tuck=0,strength=0;
    // Если ручка оказалась далеко сбоку, подаём верх тела от таза,
    // оставляя ноги на траектории шага. Шея удерживает голову ровнее.
    const lean=v(),lift=v(),lever=v(),need=v(),local=v(),inverse=new THREE.Quaternion();
    function rotate(bone,motion,k,pivot=false){
        const angle=motion.length();
        if(angle<.0001)return;
        local.copy(motion).multiplyScalar(1/angle).applyQuaternion(bone.parent.getWorldQuaternion(inverse).invert());
        turn.setFromAxisAngle(local,angle*k);
        if(pivot)bone.position.applyQuaternion(turn);
        bone.quaternion.premultiply(turn);
    }
    function bend(k){
        rotate(actor.joints.spine,lean,k,true);
        rotate(actor.joints.neck,lean,-.77*k);
        rotate(arm[0].joint.parent,lift,k);
    }
    // После отпускания пальцы раскрываются раньше, чем рука возвращается
    // к шагу. Локальную позу отпускаем независимо от скорости створки.
    function letGo(){
        if(!active)return;
        release+=dt;
        if(!enabled||!strength||release>=.36){active=null;return;}
        const k=1-smooth(release,0,.36);
        bend(k);
        const hand=out>0?actor.grip.r:actor.grip.l;
        hand.relax(.09,.55*k*strength);
        hand.close(curl*(1-smooth(release,0,.19)),radius);
        for(const b of arm)b.joint.quaternion.slerp(b.last,k);
        // Подбираем локоть, проходя мимо косяка.
        const shoulder=arm[0].joint;
        axis.set(0,1,0).applyQuaternion(shoulder.parent.getWorldQuaternion(turn).invert());
        shoulder.quaternion.premultiply(turn.setFromAxisAngle(axis,tuck*curl*4*k*(1-k)));
    }
    return {
        get limit(){return limit;},get holding(){return holding;},
        begin(free,step=1/60){
            dt=step;
            enabled=free;chosen=null;best=limit=Infinity;holding=false;
        },
        aim(door,item,x,z,half){
            if(!enabled||Math.abs(z)>1.55||Math.abs(x)>half+.06||door.progress>.85)return;
            const {position:p,rotation}=actor.body;
            const from=z<0?-1:1;
            // Не тянемся, проходя вдоль стены, спиной к двери или с другого этажа.
            if(Math.cos(rotation.y-item.rot)*from<.58||Math.abs(p.y-item.y)>.38)return;
            const d=Math.abs(z);
            if(d<best){
                best=d;chosen=door;side=from;itemId=item.id;
                limit=1.05+1.15*smooth(d,contact+.23,1.46);
            }
            return contact;
        },
        finish(){
            if(!chosen||best>contact+.56||chosen.progress>.24)return letGo();
            const {position:p,rotation}=actor.body;
            // До отпускания одной рукой работаем с одной створкой, даже если
            // посередине двойной двери человек немного сместился вбок.
            if(!active)approach.copy(p);
            chosen.handle(goal,approach,side);
            if(!collision.clearInteraction(p.x,p.z,goal.x,goal.z))return letGo();
            holding=(1-smooth(best,contact,contact+.47))*(1-smooth(chosen.progress,.12,.7))>.9;
            if(chosen.progress>.19||active&&(active!==chosen||release>0))return letGo();
            const c=Math.cos(rotation.y),s=Math.sin(rotation.y);
            if(!active){
                active=chosen;previous=best;elapsed=release=0;
                lean.set(0,0,0);lift.set(0,0,0);
                const lateral=(goal.x-p.x)*c-(goal.z-p.z)*s;
                out=lateral>=0?1:-1;
                tuck=out*.34*smooth(Math.abs(lateral),.12,.30);
                for(const b of arm){
                    b.joint=actor.joints[b.name+(out>0?'r':'l')];
                    b.last.copy(b.joint.quaternion);
                }
                // На панельных дверях шар диаметром 6 см, на стекле
                // и раздвижных створках узкая вертикальная скоба.
                radius=/^door_(flush_|glass_modern|french|barn|sliding_glass)/.test(itemId) ? .014 : .03;
            }
            const hand=out>0?actor.grip.r:actor.grip.l;
            elapsed+=dt;
            strength=Math.min(1-smooth(best,contact,contact+.56),smooth(elapsed,0,.27));
            // Пока шаг несёт нас вперёд, поднимаем руку с согнутым локтем.
            // В момент касания смещение от настоящей ручки становится нулевым.
            // При редких кадрах один шаг может миновать всю фазу касания.
            // Выдвигаем кисть чуть раньше, в пределах уже пройденного пути.
            const ahead=dt>1/30?Math.max(0,previous-best)*(1-1/(30*dt)):0;
            previous=best;
            const forward=Math.max(0,best-contact-ahead);
            goal.x+=s*forward;goal.z+=c*forward;
            pole.set(out*c+.45*s,-.88,-out*s+.45*c);
            arm[0].joint.getWorldPosition(towards);
            const wide=smooth(Math.abs((goal.x-p.x)*c-(goal.z-p.z)*s),.32,.43);
            // За вертикальную скобу можно взяться выше или ниже середины.
            if(radius<.03)goal.y+=wide*THREE.MathUtils.clamp(towards.y-goal.y,-.052,.052);
            towards.subVectors(goal,towards).normalize();
            axis.set(0,1,0);
            if(radius===.03)axis.addScaledVector(towards,-towards.y).normalize();
            if(wide||lean.lengthSq()+lift.lengthSq()>1e-8){
                hand.assist(goal,axis,towards,need);
                arm[0].joint.getWorldPosition(lever).sub(actor.joints.spine.parent.getWorldPosition(local));
                // Плечо движется по дуге. Ось наклона и его величину
                // определяют недостающая длина и расстояние до оси.
                lever.cross(towards);
                const amount=Math.min(.37,need.length()/Math.max(.10,lever.length()));
                const k=1-Math.exp(-24*dt);
                lean.lerp(lever.setLength(wide*strength*amount),k);
                arm[0].joint.getWorldPosition(lever).sub(arm[0].joint.parent.getWorldPosition(local));
                lever.cross(towards);
                lift.lerp(lever.setLength(wide*strength*Math.min(.50,need.length()*4)),k);
                bend(1);
            }
            // Сначала находим достижимую позу всей руки, затем примешиваем
            // её к шагу. При малом весе полюс больше не разворачивает локоть.
            for(const b of arm)b.start.copy(b.joint.quaternion);
            hand.reach(goal,axis,towards,pole,1,radius);
            for(const b of arm){
                b.joint.quaternion.slerp(b.start,1-strength);
                b.joint.quaternion.copy(b.last.rotateTowards(b.joint.quaternion,dt*8));
            }
            curl=smooth(strength,.56,1);
            hand.close(curl,radius);
        }
    };
}

// Use the same surface data as the terrain, without touching the render scale.
// Water drag is already part of residentMotion, so never apply sand drag there.
function sampleWalkingSurface(out,earth,p,terrain,beach,energy){
    out.tired=Number.isFinite(energy)?Math.max(0,Math.min(1,(28-energy)/22)):0;
    out.softness=0;
    if(earth.foundationAt(p.x,p.z)||earth.landscapeAt(p.x,p.z)?.type==='path'||Math.abs(p.y-terrain)>.16)return;
    const key=Math.round(p.x)+','+Math.round(p.z);
    if(earth.beds.has(key))out.softness=.76;
    else if(earth.scraped.has(key))out.softness=.56;
    else if(beach<0)out.softness=Math.min(.6,-beach*.9);
    const rut=earth.rutAt(p.x,p.z);
    if(rut>0)out.softness=Math.min(1,Math.max(out.softness,rut*7));
}

// A short ledge uses a knee lift and a push off the trailing foot. The
// collision body still owns the actual translation and final landing.
function poseLedgeStep(actor,dt,phase){
    const smooth=THREE.MathUtils.smoothstep;
    actor.play('walk',24,dt,.86+.14*smooth(phase,0,1),true);
    const weight=smooth(phase,0,.22)*(1-smooth(phase,.68,1));
    // Lift first, then press off the trailing leg as the body moves over the edge.
    const push=smooth(phase,.37,.65)*(1-smooth(phase,.72,1));
    const reach=smooth(phase,0,.21)*(1-smooth(phase,.43,.84));
    const settle=smooth(phase,.56,.76)*(1-smooth(phase,.76,1));
    const j=actor.joints;
    j.thighl.rotateX(-.67*weight);
    j.shinl.rotateX(.91*weight);
    j.footl.rotateX(-.24*weight);
    j.thighr.rotateX(-.3*push);
    j.shinr.rotateX(.57*push);
    j.spine.rotateX(.15*weight+.09*reach+.05*settle);
    j.neck.rotateX(-.1*weight);
    j.upperarmr.rotateX(-.38*reach+.10*settle);
    j.upperarml.rotateX(.17*weight-.24*push);
}

// Короткая передышка на корточках после остановки. Движение и любое
// другое действие сразу получают управление. Энергией ведает mood.js.
function createFatigueRest(actor){
    const smooth=THREE.MathUtils.smoothstep;
    const knee=new THREE.Vector3(),hand=new THREE.Vector3(),pole=new THREE.Vector3();
    let time=0;
    function update(dt,energy,free){
        if(!free||!Number.isFinite(energy)||energy>3){time=0;return false;}
        time+=dt;
        if(time<=1.5)return false;
        const weight=smooth(time,1.5,3.25);
        actor.life?.rest(smooth(time,2.75,3.85));
        actor.play('harvest',24,dt,.34*weight,true);
        const j=actor.joints,brace=smooth(time,1.95,3.15);
        for(const side of ['l','r']){
            // Обе стопы остаются в позиции клипа. Ладони ложатся на колени.
            const grip=actor.grip[side];
            grip.relax(.24,brace);
            j['shin'+side].getWorldPosition(knee);
            knee.y+=actor.height*.038;
            grip.point(hand);
            pole.set(side==='r'?.6:-.6,-.75,.42).applyQuaternion(actor.body.quaternion);
            fitLimb(j['upperarm'+side],j['lowerarm'+side],j['hand'+side],knee.sub(hand).multiplyScalar(brace),pole);
        }
        return true;
    }
    return {update};
}

// Limit the selection crystal to 6.8% of the view. Once the resident
// fills the frame, let close-ups show only the face and hairstyle.
function residentMarkerScale(position,camera,height){
    const m=camera.matrixWorldInverse.elements;
    const depth=-(m[2]*position.x+m[6]*position.y+m[10]*position.z+m[14]);
    if(depth<=.12)return 0;
    const fraction=camera.projectionMatrix.elements[5]/(2*depth);
    const fade=1-THREE.MathUtils.smoothstep(height*fraction,.58,.98);
    return fade*Math.min(1,.068/(.444*fraction));
}
