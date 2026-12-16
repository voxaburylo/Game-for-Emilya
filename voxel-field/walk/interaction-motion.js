'use strict';

// Один незавершённый подход на жителя. Пока человек идёт, участок могут
// перестроить, поэтому проверяем место и при выборе, и перед касанием.
function createPickupRoute({collision,ground,walkTo,current,message}){
    let ticket=0;
    return function approach(from,x,z,distance){
        const id=++ticket,angle=Math.atan2(from.x-x,from.z-z);
        function canReach(p){
            return Math.abs((p.y??ground(p.x,p.z))-ground(x,z))<.32 &&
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
            if(Math.hypot(p.x-x,p.z-z)>distance+.085||!canReach(p)){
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
    return {
        get limit(){return limit;},get holding(){return holding;},
        begin(free){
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
                best=d;chosen=door;side=from;
                limit=1.05+1.15*smooth(d,contact+.23,1.46);
            }
            return contact;
        },
        finish(){
            if(!chosen||best>contact+.47||chosen.progress>=.7)return;
            const {position:p,rotation}=actor.body;
            chosen.handle(goal,p,side);
            if(!collision.clearInteraction(p.x,p.z,goal.x,goal.z))return;
            const k=(1-smooth(best,contact,contact+.47))*(1-smooth(chosen.progress,.12,.7));
            const c=Math.cos(rotation.y),s=Math.sin(rotation.y);
            const right=(goal.x-p.x)*c-(goal.z-p.z)*s>=0;
            const hand=right?actor.grip.r:actor.grip.l;
            const out=right?1:-1;
            pole.set(out*c+.45*s,-.88,-out*s+.45*c);
            towards.set(-s,0,-c);
            hand.reach(goal,axis,towards,pole,k);
            hand.close(k*smooth(k,.35,.92),true);
            holding=k>.9;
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
    actor.play('walk',24,dt,.86+.14*phase,true);
    const weight=smooth(phase,0,.22)*(1-smooth(phase,.68,1));
    const push=smooth(phase,.28,.59)*(1-smooth(phase,.69,1));
    const j=actor.joints;
    j.thighl.rotateX(-.67*weight);
    j.shinl.rotateX(.91*weight);
    j.footl.rotateX(-.24*weight);
    j.thighr.rotateX(-.3*push);
    j.shinr.rotateX(.57*push);
    j.spine.rotateX(.19*weight);
    j.neck.rotateX(-.1*weight);
    j.upperarmr.rotateX(-.20*weight);
    j.upperarml.rotateX(.17*weight);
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
