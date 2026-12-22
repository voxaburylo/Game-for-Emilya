'use strict';
// Грунтовые гонки (22.12.2026). Жалоба: соперники едут по грязи как по сухому, а игрок вязнет и не может обогнать.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load,WALK}=require('../tools/harness');
const {createCarPhysics,raceMud}=require(WALK+'/car-physics.js');
const {field,ctx}=load(),run=s=>vm.runInContext(s,ctx),tracks=run('raceTracks');
const ground=(x,z)=>field.height(x,z),hz=60;

// Прокатная Нива на трассе id: стоит у отметки s под углом turn к дороге, дальше едет по команде drive.
async function ride(id,s,turn,seconds,drive,options={}){
    const C=await import(WALK+'/vendor/cannon-es.min.js'),t=tracks[id],p=ctx.racePoint(t,s,0),log=[];
    const car={model:'niva',x:p.x,z:p.z,rot:p.yaw+turn,hw:.86,hd:1.86,v:0,steer:0,slip:0,tune:{tyre:2,lift:1,drive:1}};
    const physics=createCarPhysics(C,{ground,collision:{gather:()=>[]},rally:ctx.raceMudAt,verge:ctx.raceVerge,...options});
    physics.attach(car,[[.7,1.1,true],[-.7,1.1,true],[.7,-1.1,false],[-.7,-1.1,false]]
        .map(([x,z,front])=>({pivot:{position:{x,y:.37,z}},hub:.37,radius:.37,front})));
    for(let k=0;k<seconds*hz;k++){
        const near=ctx.raceNear(car.x,car.z,id);
        physics.step(1/hz,1,drive?drive(car,near,t):0,false);
        log.push({s:near?.s,dist:near?.dist??99,v:car.v,mire:car.mire,slip:car.slip,air:physics.pose().wheels.every(w=>!w.contact)});
    }
    return log;
}
const follow=(car,near,t)=>{
    const p=t.line[(near.i+Math.floor(5+Math.abs(car.v)*.35))%t.line.length],a=Math.atan2(p.x-car.x,p.z-car.z)-car.rot;
    return Math.max(-1,Math.min(1,-Math.atan2(Math.sin(a),Math.cos(a))*2.4));
};

test('Глубокая грязь: машина буксует, теряет ход, но выезжает сама даже с места',async()=>{
    for(const id of ['dirt','gravel']){
        const m=tracks[id].mud[0],s=ctx.raceNear(m.x,m.z,id).s;
        const log=await ride(id,s,0,6,follow);
        assert.ok(log.some(r=>r.mire>.5),id+': под колёсами нет грязи');
        assert.ok(log.some(r=>r.mire>.5&&r.slip>.3),id+': колёса не буксуют');
        assert.ok(Math.abs(log.at(-1).s-s)>12,id+': застряла, проехала '+Math.abs(log.at(-1).s-s).toFixed(1)+' м');
    }
});

test('Соперник в той же яме тоже теряет скорость',()=>{
    // Один и тот же соперник: 40 с по трассе с ямами и по той же трассе, если бы ям не было.
    const zones=run('bogZones'),keep=[...zones];
    for(const id of ['dirt','gravel']){
        const far=()=>{const bot=ctx.raceOpponent(tracks[id],0);let deep=0,slip=0;
            for(let k=0;k<40*hz;k++){bot.advance(k/hz);deep=Math.max(deep,bot.mud);slip=Math.max(slip,bot.slip);}
            return {s:bot.s,deep,slip};};
        const wet=far();zones.length=0;const dry=far();zones.push(...keep);
        assert.ok(wet.deep>.5&&wet.slip>.3,id+': соперник не буксует в грязи');
        assert.ok(dry.s-wet.s>1.5,id+': грязь отняла только '+(dry.s-wet.s).toFixed(1)+' м');
    }
    assert.ok(raceMud(1,10)>raceMud(.3,10)&&raceMud(1,10)>raceMud(1,3));
});

test('На скорости машина отрывается от земли на буграх и садится на дорогу',async()=>{
    const log=await ride('gravel',140,0,9,follow);
    let best=0,now=0;for(const r of log){now=r.air?now+1:0;best=Math.max(best,now);}
    assert.ok(best/hz>.12&&best/hz<1.5,'в воздухе '+(best/hz).toFixed(2)+' с');
    assert.ok(log.filter((r,i)=>i&&!r.air&&log[i-1].air).every(r=>r.dist<tracks.gravel.half+1),'приземлилась мимо дороги');
});

test('Край грунтовки доворачивает машину вдоль дороги, если ребёнок просто жмёт газ',async()=>{
    const far=log=>Math.max(...log.map(r=>r.dist));
    const helped=far(await ride('dirt',10,.45,2.5)),alone=far(await ride('dirt',10,.45,2.5,null,{verge:null}));
    assert.ok(helped<alone-1,'с помощью '+helped.toFixed(1)+' м от середины, без неё '+alone.toFixed(1));
    for(const id of ['ring','ridge']){const p=tracks[id].line[20];assert.equal(ctx.raceVerge(p.x,p.z),null,id+': асфальт без помощи');}
});

test('Удар в гонке не отнимает у машины тягу',()=>{
    const garage=fs.readFileSync(WALK+'/garage.js','utf8');
    const line=garage.match(/if\(globalThis\.RaceTrack\?\.active\)dmg=([^;]+);/)?.[1];
    assert.ok(line);
    for(const hp of [100,60,41,40,20]){
        const left=hp-new Function('dmg','r','return '+line)(20,{hp});
        assert.ok(left>=Math.min(hp,40),hp+' → '+left);
    }
});

test('Новые файлы трассы и след над дорогой: ямы есть на обеих грунтовках',()=>{
    for(const id of ['dirt','gravel'])for(const m of tracks[id].mud)
        assert.ok(ctx.raceMudAt(m.x,m.z)>.5,id+': яма вне дороги');
    const p=tracks.ring.line[20];assert.equal(ctx.raceMudAt(p.x,p.z),null);
});

test('На трамплин можно заехать и с обратной стороны, даже с места',()=>{
    const t=tracks.dirt,J=t.jump[0]*t.length,h=d=>{const p=ctx.racePoint(t,J+d,0);return ground(p.x,p.z);};
    for(let d=-9;d<8;d+=.5)assert.ok(Math.abs(h(d+.5)-h(d))/.5<.75,'уклон у '+d+' м: '+((h(d+.5)-h(d))/.5).toFixed(2));
});
