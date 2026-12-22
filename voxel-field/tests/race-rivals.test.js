'use strict';
// Соперники в гонке едут ровно (22.12.2026): раньше они обновлялись 20 раз в секунду
// и на экране дёргались, а машины живых игроков прыгали при неровной связи.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load,WALK}=require('../tools/harness');
const {field,ctx}=load(),run=s=>vm.runInContext(s,ctx),tracks=run('raceTracks');

test('Соперник движется в каждом кадре, без остановок и прыжков',()=>{
    for(const id of run('Object.keys(raceEvents)'))for(let i=0;i<3;i++)for(const hz of [30,60,144]){
        const bot=ctx.raceOpponent(tracks[id],i),steps=[];let last=null;
        for(let k=0;k<14*hz;k++){
            bot.advance(k/hz);const p=bot.pose();
            if(last&&k>5*hz)steps.push(Math.hypot(p.x-last.x,p.z-last.z)*hz);
            last=p;
        }
        assert.ok(Math.min(...steps)>4,id+' '+hz+' к/с: замер, '+Math.min(...steps));
        assert.ok(Math.max(...steps)<17,id+' '+hz+' к/с: прыжок, '+Math.max(...steps));
        for(let k=1;k<steps.length;k++)assert.ok(Math.abs(steps[k]-steps[k-1])<1.5,id+' рывок '+Math.abs(steps[k]-steps[k-1]));
    }
});

test('Подвеска гасит кочки, но не топит машину в подъём',()=>{
    for(const hz of [30,60]){
        const hill={},rough={};let sag=0,shake=0,bump=0,a=0,b=0;
        for(let k=0;k<6*hz;k++){
            const t=k/hz,y=5+3*t;
            ctx.raceSettle(hill,{y},1/hz);
            if(t>1)sag=Math.max(sag,Math.abs(hill.y.x-y));
            const noise=k%2?.04:-.04;ctx.raceSettle(rough,{y:noise},1/hz);
            if(k>hz){shake+=Math.abs(rough.y.x-a);bump+=Math.abs(noise-b);}
            a=rough.y.x;b=noise;
        }
        assert.ok(sag<.02,'просела на '+sag);
        assert.ok(shake<bump*.8,'не сгладила');
    }
});

test('Кузов держится на дороге на всех трассах',()=>{
    for(const id of ['ring','dirt','ridge','gravel']){
        const bot=ctx.raceOpponent(tracks[id],0),s={};
        for(let k=0;k<40*60;k++){
            bot.advance(k/60);if(bot.ms)break;
            // Высота под четырьмя краями кузова, как в raceFleet.
            const p=bot.pose(),x=Math.sin(p.yaw),z=Math.cos(p.yaw),h=(a,b)=>field.height(p.x+a,p.z+b);
            const y=(h(x*1.22,z*1.22)+h(-x*1.22,-z*1.22)+h(-z*.76,x*.76)+h(z*.76,-x*.76))/4;
            ctx.raceSettle(s,{y},1/60);
            assert.ok(Math.abs(s.y.x-y)<.1,id+' оторвалась на '+(s.y.x-y)+' s='+p.s);
        }
    }
});

test('Машина живого игрока едет ровно при неровной связи',()=>{
    let clock=1e6;
    const c=vm.createContext({console,performance:{now:()=>clock}});c.globalThis=c;
    c.Date=class extends Date{static now(){return clock;}};
    for(const f of ['vendor/snapshot-interpolation.min.js','net-cars.js'])
        vm.runInContext(fs.readFileSync(WALK+'/'+f,'utf8')+(f.startsWith('vendor')?';this.Snap=Snap;':''),c);
    const T=require(WALK+'/three.min.js'),scene=new T.Scene();
    let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
    const cars=c.createNetCars(T,scene,{dress(){},load:()=>({then(ok){ok(new T.Group());return {catch(){}};}})});
    // Едет 14 м/с, пакеты 5 раз в секунду, задержка 30–230 мс, каждый двадцатый потерян.
    const queue=[],begin=clock;
    for(let i=0;i<150;i++)if(i%20!==19)queue.push({t:begin+i*200,at:begin+i*200+30+rnd()*200});
    queue.sort((a,b)=>a.at-b.at);
    const v=[];let last=null;
    for(let k=0;k<28*60;k++){
        clock=begin+k*1000/60;
        while(queue[0]?.at<=clock){
            const {t}=queue.shift();
            cars.receive('p',c.packNetCar({model:'hatchback',x:0,y:0,z:14*(t-begin)/1000,v:14}),undefined,t);
        }
        cars.update(1/60);
        const z=cars.car('p')?.mesh?.position.z;
        if(last!==null&&k>180)v.push((z-last)*60);
        if(z!==undefined)last=z;
    }
    assert.ok(Math.min(...v)>9,'притормозила до '+Math.min(...v));
    assert.ok(Math.max(...v)<19,'прыгнула: '+Math.max(...v));
});
