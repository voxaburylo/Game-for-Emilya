'use strict';
// Один вход в гонки (22.12.2026): арка на подъезде, один значок, выбор карточками, прокат рядом.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load}=require('../tools/harness');
const {field,ctx}=load(),run=s=>vm.runInContext(s,ctx);
const WALK=path.join(__dirname,'../walk/'),read=f=>fs.readFileSync(WALK+f,'utf8');
const gate=run('raceGate'),spur=run('raceSpur'),near=run('raceNear'),H=(x,z)=>field.height(x,z);

test('Арка, место приезда и возврата — на подъезде, не на трассе',()=>{
    for(const p of [gate,gate.back,gate.arrive]){
        assert.ok(run('raceSpurNear')(p.x,p.z).dist<.5);
        assert.equal(run('raceTrackAt')(p.x,p.z),null);
    }
    assert.ok(Math.hypot(gate.x-gate.back.x,gate.z-gate.back.z)<gate.near,'после заезда значок виден');
    const dx=gate.x-gate.back.x,dz=gate.z-gate.back.z;
    assert.ok(dx*Math.sin(gate.back.yaw)+dz*Math.cos(gate.back.yaw)>0,'машина стоит носом к арке');
});
test('Прокатные машины у арки: ровно, не на дороге, не на трассе, деревья рядом не растут',()=>{
    const lot=run('raceRentals()');
    assert.deepEqual(Array.from(lot,c=>c.model).sort(),['hatchback','niva']);
    for(const c of lot){
        assert.ok(Math.hypot(c.x-gate.x,c.z-gate.z)<gate.near);
        assert.ok(run('raceSpurNear')(c.x,c.z).dist-c.hw>3.2,'проезд свободен');
        assert.ok(near(c.x,c.z,'dirt').dist>run('raceTracks.dirt.half')+c.hd,'на трассе');
        assert.equal(run('raceTrackClear')(c.x,c.z),true);
        const k=Math.cos(c.rot),n=Math.sin(c.rot),ys=[[-1,-2],[1,-2],[-1,2],[1,2]].map(([a,b])=>H(c.x+a*k+b*n,c.z-a*n+b*k));
        assert.ok(Math.max(...ys)-Math.min(...ys)<1,'склон '+ys);
    }
    assert.ok(Math.hypot(lot[0].x-lot[1].x,lot[0].z-lot[1].z)>lot[0].hd+lot[1].hd);
});
test('У каждой гонки есть карточка, трасса и машина для неё',()=>{
    for(const id of run('Object.keys(raceEvents)')){
        const f=WALK+'race/cards/'+id+'.webp';
        assert.ok(fs.existsSync(f),'нет снимка '+id);
        assert.ok(fs.statSync(f).size<60000);
        assert.equal(run('raceRentalFor')(run('raceTracks')[id]),run('raceTracks')[id].kind==='dirt'?'niva':'hatchback');
    }
});
test('На трассах больше нет других значков гонок',()=>{
    for(const f of ['race-track.js','race-events.js','race-life.js','race-track.css'])
        assert.doesNotMatch(read(f),/cup-key|race-life-dare|new T\.Sprite\(/,f);
    assert.equal(read('race-track.js').match(/WorldPins\?\.set\(/g).length,1);
});
