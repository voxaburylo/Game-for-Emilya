'use strict';
// «Веди меня»: место выбрали на карте (districts.js) — игра показывает туда дорогу, пешком и за рулём.
//  - маленький кружок с картинкой места вверху экрана; стрелка на его краю поворачивается туда, куда идти.
//    Нажал на кружок — дорога убрана;
//  - светлые стрелки на земле (goal-trail.js) по дорогам и мостам: сам путь считает road-way.js.
// Дошёл — кружок зеленеет, показывает галочку и пропадает сам.
const WayGuide=(()=>{
    const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    // Точка пути в ahead метрах впереди: на неё смотрит стрелка кружка (а не на цель сквозь реку).
    function ahead(p,path,ahead){
        let a=p,left=ahead;
        for(const b of path){
            const d=gap(a,b);
            if(d>=left)return {x:a.x+(b.x-a.x)*left/d,z:a.z+(b.z-a.z)*left/d};
            left-=d;a=b;
        }
        return {x:a.x,z:a.z};
    }
    // Угол стрелки на экране по часовой: 0 — прямо, четверть круга — направо. (vx,vz) — куда смотрит камера.
    function turn(p,to,vx,vz){
        const dx=to.x-p.x,dz=to.z-p.z;
        return Math.atan2(dz*vx-dx*vz,dx*vx+dz*vz);
    }
    const length=(p,path)=>path.reduce((s,b,i)=>s+gap(i?path[i-1]:p,b),0);
    return {ahead,turn,length,gap};
})();

function createWayGuide({trail,roads,view,wheels=()=>false,hidden=()=>false,ended=null}){
    const {gap}=WayGuide;
    const badge=document.createElement('button');badge.type='button';badge.id='way-badge';badge.hidden=true;
    badge.title='Прибрати стрілку';badge.setAttribute('aria-label','Прибрати стрілку');
    badge.innerHTML='<i class="way-arrow"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 21 19 12 15 3 19z"/></svg></i><b class="way-pic"></b><span class="way-x" aria-hidden="true">✕</span>';
    document.body.append(badge);
    const arrow=badge.querySelector('.way-arrow'),pic=badge.querySelector('.way-pic');
    let goal=null,path=null,start=null,planned=-1e9,checked=-1e9,shown=NaN,done=0;
    badge.onclick=()=>stop();
    function picture(icon){   // та же картинка — над самим местом
        const c=document.createElement('canvas');c.width=c.height=128;
        const g=c.getContext('2d');g.font='96px system-ui';g.textAlign='center';g.textBaseline='middle';g.fillText(icon,64,70);
        return c.toDataURL();
    }
    // to: {x,z,icon}; at() — где цель сейчас (друг ходит), null — пропала.
    function go({x,z,icon='📍',at=null}){
        clearTimeout(done);done=0;
        goal={x,z,at,picture:picture(icon)};path=null;planned=checked=-1e9;
        pic.textContent=icon;badge.classList.remove('way-done');badge.hidden=false;shown=NaN;
        document.body.classList.add('way-on');
    }
    function clear(){
        const had=!!goal;goal=path=null;
        if(had){trail?.hide();ended?.();}
    }
    function stop(){clear();clearTimeout(done);done=0;badge.hidden=true;document.body.classList.remove('way-on');}
    function arrive(){
        clear();pic.textContent='✓';badge.classList.add('way-done');
        done=setTimeout(stop,1600);
    }
    function plan(p,now){
        planned=now;start={x:p.x,z:p.z};
        path=roads?.way(start,goal)||[{x:goal.x,z:goal.z}];
        // way() начинает с точки старта — самому жителю она не нужна.
        if(path.length>1&&gap(path[0],start)<.01)path=path.slice(1);
    }
    function update(p,now=performance.now()){
        if(!goal)return;
        const off=hidden();
        if(badge.hidden!==off)badge.hidden=off;
        if(off){if(trail?.target)trail.hide();return;}
        const drive=wheels();
        if(goal.at&&now-checked>1000){
            checked=now;const q=goal.at();
            if(!q)return stop();
            if(gap(q,goal)>5){goal.x=q.x;goal.z=q.z;path=null;}
        }
        if(gap(p,goal)<=(drive?9:3))return arrive();
        // Сошёл с дороги — новый путь, но не чаще раза в 1,5 с.
        let cut=path&&GoalTrail.rest(p,start,path);
        if(!path||cut.off>(drive?14:9)&&now-planned>1500){plan(p,now);cut=GoalTrail.rest(p,start,path);}
        const rest=cut.path,view_=view();
        const a=WayGuide.turn(p,WayGuide.ahead(p,rest,drive?22:9),view_.x,view_.z);
        if(!(Math.abs(a-shown)<.02)){shown=a;arrow.style.transform='rotate('+a.toFixed(3)+'rad)';}
        if(!trail)return;
        if(trail.target?.x!==goal.x||trail.target?.z!==goal.z)trail.show({x:goal.x,z:goal.z},{picture:goal.picture});
        trail.update(p,now,{path:rest,drive});
    }
    return {go,stop,update,get active(){return !!goal;},get goal(){return goal;},
        // Оставшийся путь — для линии на карте.
        line(p){return goal&&path?[{x:p.x,z:p.z},...GoalTrail.rest(p,start,path).path]:null;}};
}
