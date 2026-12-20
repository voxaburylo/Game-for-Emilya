'use strict';
// Жизнь на автодроме (race-life.js): гонщики на тренировке, бокс с механиком.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const WALK=__dirname+'/../walk/';
function load(){
    const ctx={console,globalThis:{},Math,structuredClone};ctx.globalThis=ctx;vm.createContext(ctx);
    for(const f of ['race-track.js','race-events.js','race-life.js'])vm.runInContext(fs.readFileSync(WALK+f,'utf8'),ctx,{filename:f});
    return ctx;
}
const ctx=load(),run=s=>vm.runInContext(s,ctx);
const tracks=run('raceTracks'),pit=run('raceLifePit'),point=run('raceLifePitPoint');

test('бокс не стоит на трассах, площадке дрифта, прокатных машинах и подъезде',()=>{
    const corners=[];
    for(const u of [-pit.w/2,0,pit.w/2])for(const v of [-1,0,pit.d/2,pit.d])corners.push(point(u,v));
    for(const c of corners){
        for(const t of [tracks.dirt,tracks.ring])for(const p of t.line)
            assert.ok(Math.hypot(p.x-c.x,p.z-c.z)>t.half+3,'бокс задевает трассу '+t.id);
        assert.ok(Math.hypot(c.x-tracks.drift.x,c.z-tracks.drift.z)>tracks.drift.r+5);
        // Прокат (тред автодрома): Нива у грунтовки, хэтчбек у дрифта; подъезд с запада.
        for(const [x,z] of [[187,-180],[236,-204],[187,-113],[172,-116]])assert.ok(Math.hypot(c.x-x,c.z-z)>8);
    }
});

test('на месте бокса не растут деревья, а рядом с ним — растут',()=>{
    assert.equal(run('raceTrackClear(226,-166)'),true);
    assert.equal(run('raceLifeClear(226,-166)'),true);
    assert.equal(run('raceLifeClear(226,-190)'),false);
});

test('гонщик катается кругами по осевой и не съезжает с трассы',()=>{
    for(const id of ['ring','dirt']){
        const t=tracks[id],d=run('raceLifeDriver')(t,{lane:1,pace:1,start:10});
        const near=run('raceNear');
        for(let i=0;i<30*120;i++){
            d.step(1/30);
            if(i%15===0){const p=d.pose(),n=near(p.x,p.z,id);assert.ok(n&&n.dist<t.half,id+' съехал: '+n?.dist);}
        }
        assert.ok(d.laps>=2,id+' кругов '+d.laps);
        assert.ok(d.v>3);
    }
});

test('гонщик дрифтит по кругу на площадке',()=>{
    const t=tracks.drift,d=run('raceLifeDriver')(t,{pad:true});
    for(let i=0;i<300;i++)d.step(1/30);
    const p=d.pose(),r=Math.hypot(p.x-t.x,p.z-t.z);
    assert.ok(r<t.r-2&&r>4,'радиус '+r);
    assert.ok(d.angle>.3,'нет заноса');
});

test('перед человеком на дороге гонщик останавливается, не наезжая',()=>{
    const t=tracks.ring,d=run('raceLifeDriver')(t,{start:0});
    for(let i=0;i<150;i++)d.step(1/30);
    const p=run('racePoint')(t,d.s+30);
    const person={x:p.x,z:p.z};
    let closest=Infinity;
    for(let i=0;i<30*20;i++){
        d.step(1/30,[person]);
        const q=d.pose();closest=Math.min(closest,Math.hypot(q.x-person.x,q.z-person.z));
    }
    assert.ok(closest>3,'подъехал на '+closest);
    assert.ok(d.v<.5,'не остановился: '+d.v);
    // Человек ушёл — снова поехал.
    for(let i=0;i<90;i++)d.step(1/30,[]);
    assert.ok(d.v>2);
});

test('гараж видит общий бокс (подъёмник и инструменты вне дома)',()=>{
    const src=fs.readFileSync(WALK+'garage.js','utf8');
    assert.match(src,/publicGarageItems/);
    assert.match(src,/function liftUnder\(c\)\{\s*for\(const o of garageItems\(\)\)/);
    // Инструменты бокса берутся из тех же файлов, что мебель гаража (с 20.12 — один .glb).
    assert.ok(fs.readFileSync(WALK+'race-life.js','utf8').includes("'furniture/'+id+'/'+id+'.glb'"));
    const life=fs.readFileSync(WALK+'race-life.js','utf8');
    for(const [,id] of life.matchAll(/\['([a-z_0-9]+)',-?[\d.]+,[\d.]+,[\d.]+\]/g))
        assert.ok(fs.existsSync(WALK+'furniture/'+id+'/'+id+'.glb'),'нет модели '+id);
    assert.match(fs.readFileSync(WALK+'index.html','utf8'),/race-track\.js[^"]*"><\/script><script src="race-life\.js/);
});
