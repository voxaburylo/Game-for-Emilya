'use strict';
// Бабочки-монархи: порхают над клумбами и лугами вокруг игрока, садятся на цветы
// и раскрывают крылья, вспархивают, если подойти близко. Модель — creature-models.js.
//
// Живут только рядом с игроком (радиус R): улетевшие далеко исчезают, новые появляются
// на краю. Над водой, на мостовой и в домах не летают.
//
// Distances in metres, speeds in m/s, times in seconds.
function createButterflies(THREE,scene,{ground,riverLevel,earth,mobile,models}){
    const COUNT=mobile?4:9,R=mobile?16:24;
    const list=[];
    const rand=(a,b)=>a+Math.random()*(b-a);
    const water=(x,z)=>ground(x,z)<riverLevel-.05;
    const paved=(x,z)=>typeof cityPlan!=='undefined'&&(!!cityPlan.paved?.(x,z)||cityPlan.deck?.(x,z)!=null);
    const open=(x,z)=>!water(x,z)&&!earth?.foundationAt?.(x,z)&&!paved(x,z);
    // Flower beds near the player (cells of the garden), and the time we looked.
    let flowers=[],flowerClock=0;
    function findFlowers(p){
        flowers=[];
        if(!earth?.landscape)return;
        for(const c of earth.landscape.values()){
            if(c.type!=='flowers')continue;
            if(Math.abs(c.x-p.x)<R&&Math.abs(c.z-p.z)<R)flowers.push({x:c.x,z:c.z});
        }
    }
    // A place to sit: a flower (preferred) or a patch of meadow.
    function restSpot(near,p){
        const close=flowers.filter(f=>Math.hypot(f.x-near.x,f.z-near.z)<12&&Math.hypot(f.x-p.x,f.z-p.z)<R-2);
        if(close.length&&Math.random()<.8){
            const f=close[Math.floor(Math.random()*close.length)],x=f.x+rand(-.35,.35),z=f.z+rand(-.35,.35);
            return {x,z,h:rand(.32,.45),rest:true};
        }
        for(let k=0;k<8;k++){
            const a=Math.random()*6.283,r=rand(2,9),x=near.x+Math.cos(a)*r,z=near.z+Math.sin(a)*r;
            if(open(x,z)&&Math.hypot(x-p.x,z-p.z)<R-2)return {x,z,h:rand(.06,.12),rest:Math.random()<.5};
        }
        return null;
    }
    function spawn(p,first){
        for(let k=0;k<12;k++){
            const a=Math.random()*6.283,r=first?rand(3,R-3):rand(R*.6,R-2);
            const x=p.x+Math.cos(a)*r,z=p.z+Math.sin(a)*r;
            if(!open(x,z))continue;
            const b={x,z,y:ground(x,z)+rand(.5,1.4),yaw:Math.random()*6.283,state:'fly',timer:0,goal:null,
                phase:Math.random()*100,speed:rand(.8,1.3),cruise:rand(.5,1.5)};
            b.goal=restSpot(b,p)||{x:x+rand(-5,5),z:z+rand(-5,5),h:.8,rest:false};
            list.push(b);return;
        }
    }
    function leave(b,p){
        // fly up and away from the player, then pick a new place
        const a=Math.atan2(b.z-p.z,b.x-p.x)+rand(-.8,.8),r=rand(4,8);
        b.state='fly';b.timer=0;b.cruise=rand(.9,1.8);
        b.goal=restSpot({x:b.x+Math.cos(a)*r,z:b.z+Math.sin(a)*r},p)||{x:b.x+Math.cos(a)*r,z:b.z+Math.sin(a)*r,h:1,rest:false};
    }
    let started=false;
    function update(dt,t,p){
        if(dt<=0||!models?.ready('butterfly'))return;
        dt=Math.min(dt,.1);
        // Ночью, в дождь, в снег и пока лежит снег бабочек нет (weather.js).
        const W=globalThis.walkWeather;
        if(globalThis.WorldWeather?.winter||W&&(W.night||W.raining||W.snowing||W.state.snow>.15)){list.length=0;started=false;models.sweep('butterfly',dt);return;}
        flowerClock-=dt;if(flowerClock<=0){flowerClock=4;findFlowers(p);}
        if(!started){started=true;for(let i=0;i<COUNT;i++)spawn(p,true);}
        for(let i=list.length-1;i>=0;i--){
            const b=list[i];
            if(Math.hypot(b.x-p.x,b.z-p.z)>R+6){list.splice(i,1);continue;}
            const g=ground(b.x,b.z);
            if(b.state==='rest'){
                b.timer-=dt;
                if(b.timer<=0||Math.hypot(b.x-p.x,b.z-p.z)<1.4)leave(b,p);
            }else{
                const G=b.goal,dx=G.x-b.x,dz=G.z-b.z,d=Math.hypot(dx,dz);
                // flutter: weave left and right, bob up and down
                const want=Math.atan2(dx,dz)+Math.sin(t*2.3+b.phase)*.7;
                let turn=want-b.yaw;turn=Math.atan2(Math.sin(turn),Math.cos(turn));
                b.yaw+=turn*Math.min(1,dt*3);
                const sp=b.speed*(d<1.5&&G.rest?.5:1);
                b.x+=Math.sin(b.yaw)*sp*dt;b.z+=Math.cos(b.yaw)*sp*dt;
                const gy=ground(b.x,b.z);
                const aim=d<1.5&&G.rest?gy+G.h:Math.max(gy,ground(G.x,G.z))+b.cruise;
                b.y+=(aim+Math.sin(t*6+b.phase)*.08-b.y)*Math.min(1,dt*2.2);
                if(water(b.x,b.z)&&!G.rest)b.goal=restSpot(p,p)||G;
                if(d<.25&&G.rest){b.state='rest';b.timer=rand(4,11);b.x=G.x;b.z=G.z;b.y=gy+G.h;b.yaw+=rand(-1,1);}
                else if(d<.6&&!G.rest){b.goal=restSpot(b,p)||{x:b.x+rand(-6,6),z:b.z+rand(-6,6),h:1,rest:false};b.cruise=rand(.5,1.5);}
            }
            if(b.y<g+.05)b.y=g+.05;
            // draw
            const c=models.take('butterfly',b);if(!c)continue;
            c.root.position.set(b.x,b.y,b.z);c.root.rotation.set(0,b.yaw,0);
            if(b.state==='rest')models.play(c,'idle',{fade:.35});
            else models.play(c,'fly',{fade:.2,speed:1+Math.sin(b.phase)*.15});
        }
        for(let k=0;list.length<COUNT&&k<2;k++)spawn(p,false);
        models.sweep('butterfly',dt);
    }
    return {update,get list(){return list;}};
}
