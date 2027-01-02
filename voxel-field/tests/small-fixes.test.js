'use strict';
// Мелочи 02.01.2027: детская фигура, заезд к участку мимо катка, чужая реклама на гостинице.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {THREE,context}=require('../tools/actor-harness');
const {load}=require('../tools/harness');
const read=f=>fs.readFileSync(path.join(__dirname,'..','walk',f),'utf8');

const kids=vm.createContext({});
vm.runInContext(read('family-kids.js')+';globalThis.K={KID_BODY,kidFigure,kidSeat,kidShape};',kids);
const world=(a,n)=>a.joints[n].getWorldPosition(new THREE.Vector3());
const figure=a=>{
    a.body.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(a.body,true),tall=box.max.y-box.min.y,d=(p,q)=>world(a,p).distanceTo(world(a,q));
    return {low:box.min.y,tall,leg:(d('thighl','shinl')+d('shinl','footl'))/tall,head:(box.max.y-world(a,'neck').y)/tall};
};

test('У детей детская фигура: ноги короче, голова крупнее, рост прежний, стопы на полу',async()=>{
    for(const base of ['lina','mark']){
        const adult=await context.loadForestActor('resident',1.72,base);for(let i=0;i<4;i++)adult.play('idle',24,.033);
        let last=figure(adult);
        for(const [stage,height] of [['teen',1.58],['child',1.25],['toddler',.9]]){
            const a=await context.loadForestActor('resident',height,base);
            a.body.position.y=3;
            kids.K.kidFigure(THREE,a,height,stage);
            assert.equal(a.body.position.y,3,'место жителя не меняется');a.body.position.y=0;
            const f=figure(a);
            assert.ok(Math.abs(f.tall-height)<.02,stage+' рост '+f.tall);
            assert.ok(Math.abs(f.low)<.02,stage+' стопы '+f.low);
            assert.ok(f.leg<last.leg-.002,stage+' ноги '+f.leg+' '+last.leg);
            assert.ok(f.head>last.head+.002,stage+' голова');
            last=f;
            // Шаг и новые клипы не возвращают взрослые пропорции.
            const leg=f.leg;for(let i=0;i<20;i++)a.play('walk',24,.05);
            a.body.updateMatrixWorld(true);
            const now=(world(a,'thighl').distanceTo(world(a,'shinl'))+world(a,'shinl').distanceTo(world(a,'footl')))/height;
            assert.ok(Math.abs(now-leg)<.01,stage+' после ходьбы');
        }
    }
});

test('Ребёнок сидит на стуле на той же высоте, что и раньше',async()=>{
    const sit=a=>{for(let i=0;i<30;i++)a.play('sit',24,.1);a.body.updateMatrixWorld(true);return world(a,'hips').y;};
    const before=await context.loadForestActor('resident',1.25,'mark'),after=await context.loadForestActor('resident',1.25,'mark');
    kids.K.kidFigure(THREE,after,1.25,'child');
    after.body.position.y=kids.K.kidSeat(after);
    assert.ok(Math.abs(sit(before)-sit(after))<.02);
});

test('Заезды к участкам не идут через каток, магазины, дворы и детский парк',()=>{
    const g=load(),lots=vm.runInContext('cityLotList',g.ctx);
    for(const r of g.plan.drives)for(const [id,l] of lots)for(const p of r.samples){
        const gap=Math.hypot(Math.max(0,Math.abs(p.x-l.x)-l.w/2),Math.max(0,Math.abs(p.z-l.z)-l.d/2));
        assert.ok(gap>1.5,r.to+' — '+id+' '+p.x+','+p.z);
    }
});

test('На гостинице нет чужой рекламы',()=>{
    const src=read('city-facades.js');
    assert.match(src,/cityModelAds=\{hotel:\['Object_415'\]\}/);
    const glb=fs.readFileSync(path.join(__dirname,'../walk/city/houses/hotel.glb')),json=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
    assert.ok(json.nodes.some(n=>n.name==='Object_415'),'щит с рекламой в модели называется так же');
});
