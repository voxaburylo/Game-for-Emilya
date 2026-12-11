'use strict';
const riverLevel = 4.38;

// Add small undulations to the dry meadow before any terrain, props or contacts
// are sampled. Keep the surveyed waterline and submerged riverbed intact.
function shapeMeadow(world){
    for(let j=0;j<world.depth;j++)for(let i=0;i<world.width;i++){
        const k=j*world.width+i,x=world.x+i-.5,z=world.z+j-.5;
        const dry=clamp((.5+.5*world.heights[k]-riverLevel-.16)/.80,0,1);
        const hummock=.105*Math.sin(.82*x+.27*z)*Math.cos(.58*z-.19*x)
            +.045*Math.sin(1.51*z-.90*x);
        world.heights[k]+=2*hummock*dry*dry*(3-2*dry);
    }
}

function surveyHeight(world, x, z) {
    const u = clamp(x - world.x + .5, 0, world.width - 1.001);
    const v = clamp(z - world.z + .5, 0, world.depth - 1.001);
    const i = Math.floor(u), j = Math.floor(v), k = j * world.width + i;
    const a = u - i, b = v - j, h = world.heights, stride = world.width;
    // Use the same diagonal as the visible terrain. Bilinear sampling floats
    // above the downhill triangle of a saddle and sinks into its uphill half.
    const height=a+b<=1?h[k]+a*(h[k+1]-h[k])+b*(h[k+stride]-h[k]):
        h[k+stride+1]+(1-a)*(h[k+stride]-h[k+stride+1])+(1-b)*(h[k+1]-h[k+stride+1]);
    return .5+.5*height+(world.earth?.offset(x,z)||0);
}

// The same wave field drives the mesh, flotation and hit testing. Transient
// disturbances propagate outwards from a splash and decay in time and distance.
function riverSurface() {
    const ripples = Array.from({length: 6}, () => ({x:0,z:0,time:-100,force:0}));
    let next = 0;
    function disturb(x,z,time,force) {
        Object.assign(ripples[next], {x,z,time,force});
        next = (next+1)%ripples.length;
    }
    function height(x,z,t) {
        let y=.066*Math.sin(.83*x+.56*z-1.8*t)+.035*Math.sin(-.52*x+1.42*z-2.1*t);
        for(const r of ripples){
            const age=t-r.time;
            if(age<0 || age>3)continue;
            const d=Math.hypot(x-r.x,z-r.z), front=d-2.35*age;
            y+=r.force*Math.exp(-2.6*front*front-.9*age)*Math.cos(5.8*front);
        }
        return riverLevel+y;
    }
    return {ripples,height,disturb};
}

function fishingTrip(world, earth, position, walkTo, react=()=>{}) {
    const label=document.querySelector('#catch');
    const reward=document.querySelector('#fish-reward');
    let cast=null,bank=null,bite=0,missed=0,biting=false,landed=null;
    function show(text){label.textContent=text;label.hidden=!text;}
    function reset(){
        cast=bank=null;biting=false;show('');
    }
    function positionReward(x,y,now){
        const age=landed?now-landed.at:Infinity;
        reward.hidden=age<0 || age>=1.65;
        if(reward.hidden)return;
        reward.textContent=landed.name+' +1';
        reward.style.left=x+'px';reward.style.top=(y-17*age)+'px';
        reward.style.opacity=String(Math.min(1,age/.15,(1.65-age)/.5));
    }
    // Prefer a bank on the resident's side and keep the float at the tapped point.
    function shore(tx,tz){
        const p=position();
        let best=Infinity,spot=null;
        const minX=Math.max(world.x+3,Math.floor(tx)-13), maxX=Math.min(world.x+world.width-4,Math.ceil(tx)+13);
        const minZ=Math.max(world.z+3,Math.floor(tz)-13), maxZ=Math.min(world.z+world.depth-4,Math.ceil(tz)+13);
        for(let z=minZ;z<=maxZ;z++) for(let x=minX;x<=maxX;x++){
            const h=surveyHeight(world,x,z)-riverLevel;
            if(h<.10||h>1.35)continue;
            const reach=Math.hypot(tx-x,tz-z);
            if(reach<.75||reach>13)continue;
            const score=Math.hypot(x-p.x,z-p.z)+reach*.85+Math.abs(reach-3)*.3;
            if(score<best){best=score;spot={x,z,float:{x:tx,z:tz}};}
        }
        return spot;
    }
    function start(now){
        const p=position(); cast={...bank.float,origin:{x:p.x,z:p.z},time:now};
        bank=null;walkTo(null);bite=now+4.2+Math.random()*3;missed=bite+3.5;
        show('Следи за поплавком');
    }
    function reel(now){
        if(!cast||cast.landing)return;
        if(now<bite||now>missed){
            reset();react('sad');show('Рыба ушла. Коснись воды для нового заброса.');return;
        }
        const roll=Math.random(),species=roll<.44?'perch':roll<.70?'trout':roll<.88?'salmon':'catfish';
        const name=fishStock[species].name;
        if(!earth.recordCatch(species)){
            show('Не удалось сохранить улов. Освободи место и попробуй снова.');return;
        }
        cast.landing={start:now,name,species};react('smile');
        reward.setAttribute('data-art',species==='trout'?'fishing-trout':'catch-'+species);
        landed={name,at:now+1.08};biting=false;show('');
    }
    function tap(x,z,now){
        if(cast){reel(now);return;}
        const next=shore(x,z);
        if(!next){show('Здесь далеко до берега. Выбери место ближе.');return;}
        bank=next;
        const p=position();
        if(Math.hypot(bank.x-p.x,bank.z-p.z)<.8)start(now);
        else {walkTo(bank);show('Идём к берегу');}
    }
    function update(now){
        const p=position();
        if(bank&&Math.hypot(bank.x-p.x,bank.z-p.z)<.42)start(now);
        if(!cast)return;
        if(cast.landing){if(now-cast.landing.start>=1.25)reset();return;}
        if(Math.hypot(p.x-cast.origin.x,p.z-cast.origin.z)>1){reset();return;}
        if(now>missed){reset();react('sad');show('Рыба ушла. Коснись воды для нового заброса.');return;}
        if(now>=bite&&!biting){biting=true;react('open');show('Клюёт! Коснись поплавка или воды');}
    }
    reset();
    return {reset,update,tap,reel,positionReward,interrupt(){if(cast||bank)reset();},get cast(){return cast;},get biting(){return biting;}};
}
