// Физика тела жителя по высоте: на что он опирается, шаг на ступеньку,
// подъём на высокий край (пол дома), падение с силой тяжести и приземление.
// По горизонтали тело двигает walk.js и collision.js; здесь только «вверх-вниз».
//
// support(x,z)  — высота опоры: земля, пол дома или ступеньки.
// body.reach(fromX,fromZ,toX,toZ) — можно ли шагнуть туда как обычно:
//     'walk' — да; 'climb' — впереди высокий край, надо забираться.
// body.update(p,dt,moving) — двигает p.y; возвращает состояние для анимации.
// body.jump(p,speed) — прыжок вверх (скорость отрыва в м/с), только стоя на опоре.
function createBodyPhysics({floor,steps,terrain}){
    const STEP=.42;          // такую высоту человек перешагивает, не останавливаясь
    const GRAVITY=9.8;
    let vy=0,falling=false,fell=0,recover=0,climb=null,lastX=null,lastZ=null,jumping=false;

    // Одна и та же разбивка марша в модели и под стопой. Старые объекты
    // без параметров ещё могут приходить с четырьмя ступенями и масштабом sy.
    function tread(x,z){
        let best=null;
        for(const o of steps()){
            const dx=x-o.x,dz=z-o.z;
            const count=o.treads||4,run=o.run||o.size.z||1.2,width=o.treadWidth||o.size.x||1.2;
            if(dx*dx+dz*dz>((run+.004)**2+(width+.04)**2)/4)continue;
            const c=Math.cos(o.rot||0),s=Math.sin(o.rot||0);
            const lx=dx*c-dz*s,lz=dx*s+dz*c;
            if(Math.abs(lx)>width/2+.02||Math.abs(lz)>run/2+.002)continue;
            const depth=run/count,rise=(o.rise||o.sy||1)/count;
            const distance=Math.max(0,Math.min(run,lz+run/2)),index=Math.min(count-1,Math.floor(distance/depth));
            const y=o.y+(index+1)*rise;
            if(!best||y>best.y)best={index,count,depth,rise,y,dx:s,dz:c,along:distance-index*depth,item:o,across:lx};
        }
        return best;
    }
    function support(x,z,surface=terrain?.(x,z)??-Infinity){return Math.max(surface,floor(x,z),tread(x,z)?.y??-Infinity);}

    // При почти поперечном движении не замедляем человека вдоль площадки.
    function strideLimit(x,z,dx,dz){
        const step=tread(x,z)||tread(x+dx*.34,z+dz*.34);
        if(!step)return Infinity;
        const along=dx*step.dx+dz*step.dz;
        return Math.abs(along)<.12?Infinity:step.depth*(along<0?3.5:4)/Math.abs(along);
    }
    // Только для короткого торможения без ввода. Намеренный шаг, маршрут
    // и уже начавшееся падение по-прежнему обрабатываются обычной физикой.
    function canCoast(fromX,fromZ,toX,toZ,water){
        const from=support(fromX,fromZ),to=support(toX,toZ);
        return Math.abs(to-from)<=STEP&&!(from>=water&&to<water);
    }
    function reach(fromX,fromZ,toX,toZ,y){
        // сравниваем с тем, на чём стоим сейчас: подъём в гору не считается «краем»
        return support(toX,toZ)>Math.max(y,support(fromX,fromZ))+STEP?'climb':'walk';
    }
    // Забраться на край: тело поднимается, потом переносится чуть вперёд.
    function startClimb(p,toX,toZ){
        const top=support(toX,toZ),rise=top-p.y;
        climb={x0:p.x,z0:p.z,y0:p.y,x1:toX,z1:toZ,y1:top,t:0,dur:.35+.4*Math.min(2,rise)};
        vy=0;falling=false;jumping=false;
    }
    // Прыжок: та же сила тяжести, что и при падении с края.
    function jump(p,speed=3){
        if(climb||falling||recover>0||lastX===null)return false;
        if(p.y>support(p.x,p.z)+.05)return false;
        vy=speed;falling=true;jumping=true;fell=p.y;
        return true;
    }
    function update(p,dt,moving){
        // Телепорт (поездка, «В гости», загрузка) — сразу на опору, без падения.
        if(lastX===null||Math.hypot(p.x-lastX,p.z-lastZ)>3){
            p.y=support(p.x,p.z);vy=0;falling=false;jumping=false;climb=null;recover=0;lastX=p.x;lastZ=p.z;return state();
        }
        if(climb){
            climb.t+=dt;const k=Math.min(1,climb.t/climb.dur);
            const up=1-Math.pow(1-Math.min(1,k/.7),2);               // сначала вверх
            const fwd=k<.55?0:(k-.55)/.45;                            // потом вперёд
            p.y=climb.y0+(climb.y1-climb.y0)*up;
            p.x=climb.x0+(climb.x1-climb.x0)*fwd;p.z=climb.z0+(climb.z1-climb.z0)*fwd;
            if(terrain)p.y=Math.max(p.y,terrain(p.x,p.z));
            if(k>=1){p.x=climb.x1;p.z=climb.z1;p.y=support(p.x,p.z);climb=null;}
            lastX=p.x;lastZ=p.z;return state();
        }
        // A deck can stay at its original height when a loader dumps soil over it.
        const surface=terrain?.(p.x,p.z)??-Infinity;
        const ground=support(p.x,p.z,surface);
        // На бегу вниз по склону земля уходит быстрее, чем за кадр: это не падение.
        const stair=tread(p.x,p.z)||tread(lastX,lastZ);
        if(jumping){
            p.y+=vy*dt-GRAVITY*dt*dt/2;vy-=GRAVITY*dt;fell=Math.max(fell,p.y);
            // Опора выше ног: на спуске это приземление, на подъёме
            // (запрыгнул на крыльцо, бежит в гору) — ноги идут по ней.
            if(p.y<=ground){p.y=ground;if(vy<=0)land();}
            lastX=p.x;lastZ=p.z;return state();
        }
        const follow=Math.max(.15+Math.min(.6,(moving||0)*dt*1.6),stair?Math.min(STEP,stair.rise+.015):0);
        if(p.y<ground){
            // Ниже опоры: пологий подъём — сразу, ступенька — плавно за доли секунды.
            const gap=ground-p.y;
            p.y=gap<follow||gap>1.5?ground:Math.max(surface,ground-gap*Math.exp(-dt*14));
            vy=0;if(falling)land();
        }else if(p.y>ground){
            if(!falling&&p.y-ground<follow){p.y=ground;vy=0;}
            else{
                if(!falling){falling=true;fell=p.y;vy=0;}
                vy-=GRAVITY*dt;p.y+=vy*dt;
                if(p.y<=ground){p.y=ground;land();}
            }
        }
        if(recover>0)recover=Math.max(0,recover-dt);
        lastX=p.x;lastZ=p.z;
        return state();
        function land(){
            const drop=fell-ground;falling=false;jumping=false;vy=0;
            // С высоты больше полуметра — короткая заминка после приземления.
            if(drop>.5)recover=Math.min(.45,.18+.2*drop);
        }
    }
    function state(){return {climbing:!!climb,falling,jumping,recover};}
    return {support,canCoast,tread,strideLimit,get climbPhase(){return climb?Math.min(1,climb.t/climb.dur):0;},reach,startClimb,update,
        jump,get climbing(){return !!climb;},get falling(){return falling;},get jumping(){return jumping;},
        // множитель скорости: после приземления ноги «пружинят»
        get pace(){return climb?0:recover>0?.35:1;},
        reset(){climb=null;vy=0;falling=false;jumping=false;recover=0;lastX=null;}};
}
