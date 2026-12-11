'use strict';
// Distances in metres, speeds in m/s. Stride is the distance travelled in one clip cycle.
const forestSpecies={
    husky:{walk:1.05,run:3.2,stride:.94,gallop:1.55,fear:0,range:7,leg:1,rest:3,turn:3.8,space:1.5,browse:.22,frames:[25.6,13.6],sprite:7,span:1.9},
    horse:{walk:1.32,run:4.7,stride:1.90,gallop:3.05,fear:2.7,range:9,leg:1.15,rest:8,turn:1.8,space:2.8,browse:.86,frames:[28,14.4],sprite:8,span:3.5},
    deer:{walk:1.02,run:3.65,stride:1.28,gallop:2.4,fear:6,range:8,leg:1,rest:6,turn:2.9,space:2.25,browse:.70,frames:[28,12.8],sprite:5,span:3.15},
    stag:{walk:1.10,run:4.15,stride:1.58,gallop:2.65,fear:7,range:10,leg:1.25,rest:6,turn:2.4,space:2.6,browse:.67,frames:[28,12.8],sprite:9,span:3.25},
    fox:{walk:.86,run:2.95,stride:.75,gallop:1.42,fear:5,range:9,leg:1.1,rest:2.4,turn:3.9,space:1.5,browse:.45,frames:[25.6,13.6],sprite:6,span:1.9},
    wolf:{walk:1.27,run:3.9,stride:1.2,gallop:2.05,fear:8,range:12,leg:1.8,rest:2.8,turn:2.7,space:2.5,browse:.15,frames:[25.6,13.6],sprite:10,span:2.3},
};
const forestHabitats=[
    ['husky',-10,38],['horse',-26,31],['deer',-33,60],['deer',-39,63],
    ['stag',-17,93],['wolf',-60,95],['fox',17,66],['fox',-65,39],
];
function createWildlife(world){
    const ground=(x,z)=>surveyHeight(world,x,z);
    const trunks=new Map(),noFelled=new Set();
    const key=(x,z)=>Math.floor(x/4)+','+Math.floor(z/4);
    for(const [x,z,type] of world.plants){
        if(!type.startsWith('forest_'))continue;
        const k=key(x,z);if(!trunks.has(k))trunks.set(k,[]);trunks.get(k).push([x,z]);
    }
    function clear(x,z){
        if(ground(x,z)<4.9)return false;
        if(world.frontier&&!world.frontier.home(x,z)){
            if(!world.frontier.within(x,z))return false;
            const moved=world.frontier.collide(x,z,noFelled);
            return moved.x===x&&moved.z===z;
        }
        if(!world.frontier&&(x<=world.x+1||x>=world.x+world.width-2||z<=world.z+1||z>=world.z+world.depth-2))return false;
        for(const dx of [-1,0,1])for(const dz of [-1,0,1]){
            const near=trunks.get(key(x+dx*4,z+dz*4));
            if(near&&near.some(([tx,tz])=>(x-tx)**2+(z-tz)**2<.85**2))return false;
        }
        return true;
    }
    const animals=forestHabitats.map(([type,x,z],i)=>({
        type,x,z,home:{x,z},spec:forestSpecies[type],seed:937+i*1831,yaw:(i*2.3)%6.28,
        velocity:0,wait:1.2+(i*3.07)%7,alert:0,goal:null,mood:'idle',phase:i*.12,rate:24
    }));
    function random(a){a.seed=a.seed*16807%2147483647;return a.seed/2147483647;}
    function rest(a,blocked=false){
        a.goal=null;a.velocity=0;
        a.wait=blocked?1+random(a):a.spec.rest*(.65+1.1*random(a));
        a.mood=!blocked&&random(a)<a.spec.browse?'browse':'idle';
    }
    function free(a,x,z,goals){
        return animals.every(b=>{
            if(a===b)return true;
            const r=(a.spec.space+b.spec.space)*.5;
            return Math.hypot(x-b.x,z-b.z)>r &&
                (!goals||!b.goal||Math.hypot(x-b.goal.x,z-b.goal.z)>r+.6);
        });
    }
    function route(a,x,z){
        if(!free(a,x,z,true))return false;
        const distance=Math.hypot(x-a.x,z-a.z),steps=Math.ceil(distance/.8);
        let last=ground(a.x,a.z);
        for(let i=1;i<=steps;i++){
            const u=i/steps,px=a.x+(x-a.x)*u,pz=a.z+(z-a.z)*u;
            const y=ground(px,pz);
            if(!clear(px,pz)||Math.abs(y-last)>distance/steps*1.12+.035||!free(a,px,pz,false))return false;
            last=y;
        }
        return true;
    }
    function plan(a,person,threat){
        const s=a.spec,homeDistance=Math.hypot(a.x-a.home.x,a.z-a.home.z);
        const dogVisit=a.type==='husky'&&Math.hypot(person.x-a.home.x,person.z-a.home.z)<10&&Math.hypot(a.x-person.x,a.z-person.z)>4;
        for(let i=0;i<10;i++){
            let angle,distance;
            if(threat){
                angle=Math.atan2(a.z-threat.z,a.x-threat.x)+(random(a)-.5)*1.8;
                distance=4.5+random(a)*3.5;
            }else if(homeDistance>s.range*.80){
                angle=Math.atan2(a.home.z-a.z,a.home.x-a.x)+(random(a)-.5)*1.5;distance=2+random(a)*3;
            }else if(dogVisit&&i<3){
                angle=Math.atan2(person.z-a.z,person.x-a.x)+(random(a)-.5)*.45;
                distance=Math.min(4,Math.hypot(a.x-person.x,a.z-person.z)-2.8);
            }else{
                angle=random(a)*Math.PI*2;distance=(1.8+random(a)*3.8)*s.leg;
            }
            const x=a.x+Math.cos(angle)*distance,z=a.z+Math.sin(angle)*distance;
            if(!threat&&homeDistance<=s.range && Math.hypot(x-a.home.x,z-a.home.z)>s.range)continue;
            if(route(a,x,z)){
                a.goal={x,z};a.mood=threat?'run':'walk';return;
            }
        }
        rest(a,true);
    }
    // Reuse the existing animal rigs. Only relocate an off-screen animal;
    // habitat selection uses coordinates and species slot, never frame order.
    let region='';
    function refreshHabitats(person){
        const field=world.frontier;if(!field)return;
        const gx=Math.floor(person.x/32),gz=Math.floor(person.z/32),key=gx+','+gz;
        if(key===region)return;region=key;
        animals.forEach((a,i)=>{
            if(i<2||Math.hypot(a.x-person.x,a.z-person.z)<58)return;
            const [,homeX,homeZ]=forestHabitats[i];
            let bx=homeX,bz=homeZ,best=Math.hypot(bx-person.x,bz-person.z),id='home:'+i;
            const cx=Math.floor(person.x/96),cz=Math.floor(person.z/96);
            for(let j=cz-1;j<=cz+1;j++)for(let k=cx-1;k<=cx+1;k++){
                const x=k*96+9+field.hash(k,j,70+i)%78,z=j*96+9+field.hash(k,j,97+i)%78;
                const d=Math.hypot(x-person.x,z-person.z);
                if(d>=best||d<13||field.home(x,z)||!clear(x,z))continue;
                bx=x;bz=z;best=d;id=k+','+j+':'+i;
            }
            if(a.habitat===id||(!a.habitat&&id==='home:'+i))return;
            a.habitat=id;a.home={x:bx,z:bz};a.x=bx;a.z=bz;
            a.seed=1+field.hash(bx,bz,90+i);rest(a);a.velocity=0;a.alert=0;
        });
    }
    function update(dt,person){
        refreshHabitats(person);
        for(const a of animals){
            a.sleeping=Math.abs(a.x-person.x)>60||Math.abs(a.z-person.z)>60;
            if(a.sleeping)continue;
            a.alert=Math.max(0,a.alert-dt);
            let threat=null;const s=a.spec;
            if(a.alert===0){
                if(s.fear&&Math.hypot(person.x-a.x,person.z-a.z)<s.fear)threat=person;
                if(a.type==='deer'||a.type==='stag'){
                    const wolf=animals.find(b=>b.type==='wolf'&&Math.hypot(b.x-a.x,b.z-a.z)<9);
                    if(wolf)threat=wolf;
                }
            }
            if(threat){a.alert=6+random(a)*4;plan(a,person,threat);}
            else if(!a.goal&&(a.wait-=dt)<=0)plan(a,person,null);
            if(a.goal){
                const dx=a.goal.x-a.x,dz=a.goal.z-a.z,d=Math.hypot(dx,dz);
                if(d<.14)rest(a);
                else{
                    const delta=Math.atan2(Math.sin(Math.atan2(dx,dz)-a.yaw),Math.cos(Math.atan2(dx,dz)-a.yaw));
                    a.yaw+=clamp(delta,-s.turn*dt,s.turn*dt);
                    const speed=a.mood==='run'?s.run:s.walk;
                    const desired=Math.min(speed,Math.sqrt(4*d))*Math.max(0,Math.cos(delta));
                    a.velocity+=(desired-a.velocity)*(1-Math.exp(-dt*4.5));
                    const step=Math.min(d,a.velocity*dt),x=a.x+Math.sin(a.yaw)*step,z=a.z+Math.cos(a.yaw)*step;
                    if(clear(x,z)&&free(a,x,z,false)){a.x=x;a.z=z;}
                    else rest(a,true);
                }
            }
            const run=a.mood==='run',travel=run||a.mood==='walk';
            const frequency=travel?a.velocity/(run?s.gallop:s.stride):a.mood==='browse'?.32:.24;
            a.phase=(a.phase+dt*frequency)%1;
            a.rate=travel?s.frames[Number(run)]*frequency:24;
        }
    }
    return {animals,update};
}
