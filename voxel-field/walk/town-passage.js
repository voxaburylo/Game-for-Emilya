'use strict';

// Локальный обход на прямом участке. Время, касса и остановки остаются
// в расписании. Если на повороте или в дверях тесно, ждём свободного пути.
const TownPassage=(()=>{
    const radius=.63;
    function offset(pass,m){
        const phase=(m-pass.start)/(pass.end-pass.start);
        if(phase<=0||phase>=1)return 0;
        return pass.side*Math.sin(Math.PI*phase)**2;
    }
    function apply(pass,p,m){
        const shift=offset(pass,m);
        p.x+=pass.nx*shift;p.z+=pass.nz*shift;
        const slope=(offset(pass,m+.03)-offset(pass,m-.03))/.06;
        p.yaw-=Math.atan(slope);
    }
    function plan(s,player,free){
        const dx=player.x-s.x,dz=player.z-s.z;
        const x=-Math.sin(s.yaw),z=-Math.cos(s.yaw);
        const ahead=dx*x+dz*z,lateral=dz*x-dx*z;
        if(s.at.where==='pier'||s.at.where==='bridge'||ahead<1.3||ahead>2.15||Math.abs(lateral)>=radius)return null;
        const start=s.meters,end=start+2*ahead;
        if(end>s.at.length)return null;
        // Прямая может состоять из нескольких отрезков тротуара.
        const to=TownLife.point(s.at.route,end);
        if(Math.hypot(to.x-s.x-2*ahead*x,to.z-s.z-2*ahead*z)>.005)return null;
        for(const side of (lateral>0?[-.82,.82]:[.82,-.82])){
            const pass={at:s.at,start,end,nx:-z,nz:x,side};
            let clear=true;
            for(let j=1;j<=24;j++){
                const h=2*ahead*j/24,shift=offset(pass,start+h);
                const px=s.x+x*h-z*shift,pz=s.z+z*h+x*shift;
                if(Math.hypot(px-player.x,pz-player.z)<radius||!free(px,pz)){clear=false;break;}
            }
            if(clear)return pass;
        }
        return null;
    }
    function step(slot,s,previous,player,free){
        if(slot.pass&&(slot.pass.at!==s.at||s.meters>slot.pass.end+1.05))slot.pass=null;
        if(!s.walk||!previous||previous.at!==s.at)return s;
        if(!player){
            if(slot.pass)apply(slot.pass,s,s.meters);
            return s;
        }
        const d=Math.hypot(s.x-player.x,s.z-player.z);
        if(!slot.pass&&d<2.15&&(!slot.tried||Math.hypot(slot.tried.x-player.x,slot.tried.z-player.z)>.35||
            slot.tried.at!==s.at||Math.abs(slot.tried.m-s.meters)>1)){
            slot.pass=plan(s,player,free);
            slot.tried={x:player.x,z:player.z,m:s.meters,at:s.at};
        }
        if(slot.pass)apply(slot.pass,s,s.meters);
        const gap=Math.hypot(s.x-player.x,s.z-player.z);
        if(gap<radius&&gap<Math.hypot(previous.x-player.x,previous.z-player.z)){
            return previous.waiting?previous:{...previous,waiting:true,action:'Пропускает тебя'};
        }
        return s;
    }
    return {step,apply};
})();
