// Физика тела жителя по высоте: на что он опирается, шаг на ступеньку,
// подъём на высокий край (пол дома), падение с силой тяжести и приземление.
// По горизонтали тело двигает walk.js и collision.js; здесь только «вверх-вниз».
//
// support(x,z)  — высота опоры: земля, пол дома или ступеньки.
// body.reach(fromX,fromZ,toX,toZ) — можно ли шагнуть туда как обычно:
//     'walk' — да; 'climb' — впереди высокий край, надо забираться.
// body.update(p,dt) — двигает p.y; возвращает состояние для анимации.
function createBodyPhysics({floor,steps}){
    const STEP=.42;          // такую высоту человек перешагивает, не останавливаясь
    const GRAVITY=9.8;
    let vy=0,falling=false,fell=0,recover=0,climb=null,lastX=null,lastZ=null;

    // Ступеньки у дома: ступени вдоль своей длины, растянуты по высоте до пола.
    function stepHeight(x,z){
        let best=-Infinity;
        for(const o of steps()){
            const c=Math.cos(o.rot||0),s=Math.sin(o.rot||0),dx=x-o.x,dz=z-o.z;
            const lx=dx*c-dz*s,lz=dx*s+dz*c,hw=(o.size.x||1.2)/2,run=o.size.z||1.2;
            if(Math.abs(lx)>hw+.05||Math.abs(lz)>run/2+.02)continue;
            const n=o.treads||4,i=Math.min(n-1,Math.max(0,Math.floor((lz+run/2)/(run/n))));
            best=Math.max(best,o.y+(i+1)/n*(o.sy||1));
        }
        return best;
    }
    function support(x,z){return Math.max(floor(x,z),stepHeight(x,z));}

    function reach(fromX,fromZ,toX,toZ,y){
        // сравниваем с тем, на чём стоим сейчас: подъём в гору не считается «краем»
        return support(toX,toZ)>Math.max(y,support(fromX,fromZ))+STEP?'climb':'walk';
    }
    // Забраться на край: тело поднимается, потом переносится чуть вперёд.
    function startClimb(p,toX,toZ){
        const top=support(toX,toZ),rise=top-p.y;
        climb={x0:p.x,z0:p.z,y0:p.y,x1:toX,z1:toZ,y1:top,t:0,dur:.35+.4*Math.min(2,rise)};
        vy=0;falling=false;
    }
    function update(p,dt){
        // Телепорт (поездка, «В гости», загрузка) — сразу на опору, без падения.
        if(lastX===null||Math.hypot(p.x-lastX,p.z-lastZ)>3){
            p.y=support(p.x,p.z);vy=recover=0;falling=false;climb=null;lastX=p.x;lastZ=p.z;return state();
        }
        recover=Math.max(0,recover-dt);
        if(climb){
            climb.t+=dt;const k=Math.min(1,climb.t/climb.dur);
            const up=1-Math.pow(1-Math.min(1,k/.7),2);               // сначала вверх
            const fwd=k<.55?0:(k-.55)/.45;                            // потом вперёд
            p.y=climb.y0+(climb.y1-climb.y0)*up;
            p.x=climb.x0+(climb.x1-climb.x0)*fwd;p.z=climb.z0+(climb.z1-climb.z0)*fwd;
            if(k>=1){
                // Округление интерполяции у края может оставить стопы на нижней стороне.
                p.x=climb.x1;p.z=climb.z1;p.y=support(p.x,p.z);climb=null;
            }
            lastX=p.x;lastZ=p.z;return state();
        }
        const ground=support(p.x,p.z);
        const travel=Math.hypot(p.x-lastX,p.z-lastZ),follow=.15+travel*1.6;
        let slope=p.y-ground<follow;
        // Длинный кадр может вместить целую ступень обрыва. Проверяем
        // промежуточные опоры, только если перепад действительно большой.
        if(!falling&&slope&&p.y-ground>STEP){
            const n=Math.ceil(travel/.15);
            let prev=p.y;
            for(let i=1;i<=n;i++){
                const next=i===n?ground:support(lastX+(p.x-lastX)*i/n,lastZ+(p.z-lastZ)*i/n);
                if(prev-next>STEP){slope=false;break;}
                prev=next;
            }
        }
        if(p.y<=ground){
            // Ниже опоры: пологий подъём — сразу, ступенька — плавно за доли секунды.
            const gap=ground-p.y;
            p.y=falling||gap<follow||gap>1.5?ground:ground-gap*Math.exp(-dt*14);
            vy=0;if(falling)land(0);
        }else if(!falling&&slope){
            p.y=ground;vy=0;
        }else{
            if(!falling){falling=true;fell=p.y;vy=0;}
            const next=p.y+vy*dt-.5*GRAVITY*dt*dt;
            if(next<=ground){
                // Только часть кадра после касания входит в амортизацию ног.
                const impact=(vy+Math.sqrt(vy*vy+2*GRAVITY*(p.y-ground)))/GRAVITY;
                p.y=ground;land(Math.max(0,dt-impact));
            }else{p.y=next;vy-=GRAVITY*dt;}
        }
        lastX=p.x;lastZ=p.z;
        return state();
        function land(after){
            const drop=fell-ground;falling=false;vy=0;
            // С высоты больше полуметра — короткая заминка после приземления.
            if(drop>.5)recover=Math.max(0,Math.min(.45,.18+.2*drop)-after);
        }
    }
    function state(){return {climbing:!!climb,falling,recover};}
    return {support,reach,startClimb,update,
        get climbing(){return !!climb;},get falling(){return falling;},
        // множитель скорости: после приземления ноги «пружинят»
        get pace(){return climb?0:recover>0?.35:1;},
        reset(){climb=null;vy=0;falling=false;recover=0;lastX=null;}};
}
