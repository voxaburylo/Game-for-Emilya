'use strict';
// «Довести гонки до идеала» (31.12.2026): машина не застревает у отбойника, соперники объезжают стоящего игрока,
// педаль под пальцем переживает возврат на дорогу, камера в боксе не смотрит в крышу и стену.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path'),{pathToFileURL}=require('node:url');
const T=require('../walk/three.min.js');
const {load}=require('../tools/harness');
const {ctx}=load(),run=s=>vm.runInContext(s,ctx);
const {createCarPhysics}=require('../walk/car-physics.js');
const cannon=import(pathToFileURL(path.join(__dirname,'../walk/vendor/cannon-es.min.js')).href);

test('Упёрлась носом в отбойник и давит газ: в заезде сама поворачивает вдоль дороги',async()=>{
    const go=async rail=>{
        const wall={x:0,z:12,hw:60,hd:.15,rot:0};
        const p=createCarPhysics(await cannon,{ground:()=>0,collision:{gather:()=>[wall]},rail});
        const car={model:'hatchback',x:0,z:0,rot:0,hw:.85,hd:2.05,v:0,steer:0,slip:0};
        p.attach(car,[[.75,1.3],[-.75,1.3],[.75,-1.25],[-.75,-1.25]].map(([x,z])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front:z>0})));
        for(let i=0;i<30*7;i++)p.step(1/30,1,0);
        return Math.abs(car.x);
    };
    // Дорога идёт вдоль стены (по x), середина дороги — в сторону −z.
    const helped=await go((x,z)=>z>6?{tx:1,tz:0,ix:0,iz:-1}:null),plain=await go(null);
    assert.ok(helped>12,'с помощью проехала вдоль '+helped.toFixed(1));
    assert.ok(plain<3,'без помощи (город) всё как было: '+plain.toFixed(1));
});

test('Край дороги знает, где середина, на всех трассах',()=>{
    for(const id of ['ring','dirt','ridge','gravel']){
        const t=run('raceTracks')[id];let seen=0;
        for(let i=0;i<t.line.length;i+=7)for(const side of [-1,1]){
            const p=t.line[i],x=p.x-p.tz*side*t.half,z=p.z+p.tx*side*t.half,r=ctx.raceRail(x,z,id);
            if(!r)continue;seen++;
            const n=ctx.raceNear(x+r.ix,z+r.iz,t.route||t.id);
            assert.ok(n.dist<ctx.raceNear(x,z,t.route||t.id).dist,id+' толкает наружу у точки '+i);
        }
        assert.ok(seen>10,id);
        assert.equal(ctx.raceRail(t.line[5].x,t.line[5].z,id),null,id+': по середине дороги не вмешивается');
    }
});

test('Дрифт: соперники объезжают машину, которая встала у них на пути',()=>{
    const t=run('raceTracks.drift');
    for(const i of [0,1,2]){
        const bot=ctx.raceOpponent(t,i);bot.advance(0);
        for(let k=1;k<150;k++)bot.advance(k/30);
        // Игрок стоит на пути соперника, на четверть круга впереди.
        const q=bot.pose(),a=Math.atan2(q.z-t.z,q.x-t.x);let ahead=null;
        for(const s of [1,-1]){const b=a+s*Math.PI/2,r=Math.hypot(q.x-t.x,q.z-t.z),p={x:t.x+r*Math.cos(b),z:t.z+r*Math.sin(b)},l=bot.locate(p.x,p.z,true);if(l?.ds>0&&(!ahead||l.ds<ahead.ds))ahead={...p,ds:l.ds};}
        let slow=0,most=0;
        for(let k=150;k<30*30;k++){
            const l=bot.locate(ahead.x,ahead.z,true);bot.around=l?[{...l,v:0,at:bot.s}]:[];
            bot.advance(k/30);slow=bot.v<.5?slow+1/30:0;most=Math.max(most,slow);
        }
        assert.ok(most<3,'соперник '+i+' стоял '+most.toFixed(1)+' с');
    }
});

test('Возврат на дорогу посреди заезда не отпускает педаль, постановка на старт отпускает',()=>{
    let now=0;const canvas=new Proxy({},{get:(o,k)=>o[k]||(()=>{})});
    const hud={children:[{},{},{},{}],style:{},querySelector(){return this;},getContext:()=>canvas};
    const c=vm.createContext({console,Math,THREE:T,performance:{now:()=>now},document:{body:{append(){}},createElement:()=>hud},addEventListener(){}});
    for(const f of ['race-events','race-track'])vm.runInContext(require('node:fs').readFileSync(path.join(__dirname,'../walk/'+f+'.js'),'utf8'),c);
    const car={x:0,z:0,v:0},holds=[],autos={car,place(x,z,rot,hold){Object.assign(car,{x,z,rot});holds.push(!!hold);}};
    const rt=c.createRaceTrack(T,new T.Scene(),{ground:()=>13,texture:async()=>new T.Texture(),autos,earth:{}});
    rt.begin('ring','solo');
    const tick=n=>{for(let i=0;i<n;i++){now+=1000/30;rt.update(1/30);}};
    tick(100);assert.deepEqual([...new Set(holds)],[false]);
    const p=vm.runInContext('raceTracks.ring.line[40]',c);holds.length=0;
    Object.assign(car,{x:p.x-p.tz*30,z:p.z+p.tx*30});tick(300);
    assert.ok(holds.length&&holds.every(Boolean),'возврат: '+holds);
});

test('Камера у машины в боксе автодрома остаётся под навесом и внутри стен',()=>{
    const {raceLifeEye,raceLifePit:P,raceLifePitPoint,raceLifeBays}=require('../walk/race-life.js'),floor=13;
    const bay=raceLifeBays[1];
    for(let a=0;a<6.3;a+=.4)for(const r of [3,6,9]){
        const eye={x:bay.x+Math.cos(a)*r,y:floor+5,z:bay.z+Math.sin(a)*r};
        assert.equal(raceLifeEye(bay,eye,floor),true);
        assert.ok(eye.y<floor+P.h-.5);
        const dx=eye.x-P.x,dz=eye.z-P.z,u=dx*Math.cos(P.yaw)-dz*Math.sin(P.yaw),v=P.d/2-dx*Math.sin(P.yaw)-dz*Math.cos(P.yaw);
        assert.ok(Math.abs(u)<P.w/2-.3&&v<P.d-.3,'за стеной');
    }
    const out=raceLifePitPoint(0,-8),eye={x:out.x,y:floor+5,z:out.z};
    assert.equal(raceLifeEye(out,eye,floor),false);assert.equal(eye.y,floor+5);
});
