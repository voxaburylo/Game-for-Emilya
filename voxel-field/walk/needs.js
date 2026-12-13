'use strict';
// All meters read in the same direction: 100 is comfortable. Only active play
// advances these timers. A hero joining an old save keeps their current energy.
function residentNeeds(saved={},legacyEnergy=80){
    const clamp=v=>Math.max(0,Math.min(100,v));
    const read=(k,fallback)=>Number.isFinite(saved?.[k])?clamp(saved[k]):fallback;
    const data={
        energy:read('energy',clamp(legacyEnergy)),water:read('water',85),
        relief:read('relief',85),hygiene:read('hygiene',90),
        exhausted:saved?.exhausted===true,wet:saved?.wet===true
    };
    let noticeDelay=0,sleepWait=0,toiletWait=0;
    const warned=new Set();
    function advance(seconds,safe,effort=0){
        const dt=Math.max(0,seconds),work=Math.min(1,Math.max(0,effort));
        data.energy=clamp(data.energy-dt*(1+work*.35)/30);
        data.water=clamp(data.water-dt*(1+work*.55)/21);
        data.relief=clamp(data.relief-dt/24);
        data.hygiene=clamp(data.hygiene-dt*(1+work)/42);
        if(data.energy>0)sleepWait=0;
        if(data.relief>0)toiletWait=0;
        if(!safe)return;
        noticeDelay-=dt;
        if(!data.energy)sleepWait+=dt;
        if(!data.relief)toiletWait+=dt;
        for(const key of ['relief','energy','water','hygiene']){
            if(data[key]>22)warned.delete(key);
            if(noticeDelay<=0&&data[key]<=15&&!warned.has(key)){noticeDelay=4;warned.add(key);return key;}
        }
        if(toiletWait>=30){
            data.relief=85;data.hygiene=0;data.wet=true;toiletWait=0;
            warned.add('hygiene');
            return 'accident';
        }
        if(sleepWait>=20){
            sleepWait=0;data.exhausted=true;
            return 'doze';
        }
    }
    function finish(kind,completed=true){
        if(kind==='doze'){
            data.energy=completed?14:6;data.exhausted=true;
            sleepWait=0;warned.add('energy');return;
        }
        if(!completed)return;
        switch(kind){
        case 'sleep':data.energy=100;data.exhausted=false;sleepWait=0;break;
        case 'nap':data.energy=Math.min(data.exhausted?30:100,data.energy+35);sleepWait=0;break;
        case 'drink':data.relief=clamp(data.relief-Math.min(12,(100-data.water)*.2));data.water=100;break;
        case 'toilet':data.relief=100;toiletWait=0;break;
        case 'wash':data.hygiene=clamp(data.hygiene+25);break;
        case 'shower':case 'bath':data.hygiene=100;data.wet=false;break;
        }
    }
    return {data,advance,finish};
}
