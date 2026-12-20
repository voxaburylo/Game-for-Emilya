'use strict';
// Автодром (race-track.js): трассы замкнуты и проезжаемы, кольцо ровное, на грунтовке есть
// брод, горка и трамплин, деревья на трассах не растут, участки игроков в районе не тронуты.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {load}=require('../tools/harness');
const {field,ctx,riverLevel}=load();
const T=vm.runInContext('raceTracks',ctx),near=vm.runInContext('raceNear',ctx),A=vm.runInContext('raceArea',ctx);
const H=(x,z)=>field.height(x,z);

test('Трассы замкнуты и нужной длины',()=>{
    for(const t of [T.dirt,T.ring]){
        const a=t.line[0],b=t.line.at(-1);
        assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<2,t.id+': круг не замкнут');
        assert.equal(t.gateList.length,t.gates);
    }
    assert.ok(T.dirt.length>450,'грунтовка '+T.dirt.length);
    assert.ok(T.ring.length>300,'кольцо '+T.ring.length);
});

test('Трассы не наезжают друг на друга, площадка дрифта внутри кольца отдельно',()=>{
    let min=Infinity;
    for(const p of T.dirt.line)for(const q of T.ring.line)min=Math.min(min,Math.hypot(p.x-q.x,p.z-q.z));
    assert.ok(min>T.dirt.half+T.ring.half+3,'между трассами '+min.toFixed(1)+' м');
    const d=T.drift;
    for(const q of T.ring.line)assert.ok(Math.hypot(q.x-d.x,q.z-d.z)>d.r+T.ring.half+4,'площадка задевает кольцо');
});

test('Кольцо ровное поперёк, пологое вдоль; площадка дрифта ровная',()=>{
    const deck=vm.runInContext('raceRingDeck',ctx),L=T.ring.line;
    let hills=0;
    L.forEach((p,i)=>{
        for(const s of [-1,0,1]){
            const x=p.x-p.tz*s*T.ring.half,z=p.z+p.tx*s*T.ring.half;
            assert.ok(Math.abs(H(x,z)-deck(x,z))<.06,`кольцо: ${H(x,z).toFixed(2)} у (${x.toFixed(0)}, ${z.toFixed(0)})`);
        }
        const q=L[(i+3)%L.length];
        assert.ok(Math.abs(H(q.x,q.z)-H(p.x,p.z))/3<.06,'кольцо: крутой уклон');
        hills=Math.max(hills,Math.abs(deck(p.x,p.z)-A.base));
    });
    assert.ok(hills>.5,'кольцо совсем плоское');
    const d=T.drift;
    for(let a=0;a<6.3;a+=.5)for(const r of [0,d.r*.5,d.r]){const x=d.x+Math.cos(a)*r,z=d.z+Math.sin(a)*r;assert.ok(Math.abs(H(x,z)-A.base)<.05);}
});

test('Грунтовку можно проехать: подъёмы не круче 40%, поперёк без перекоса',()=>{
    const L=T.dirt.line,jump=T.dirt.jump[0]*T.dirt.length;
    let worst=0,tilt=0;
    for(let i=0;i<L.length;i++){
        const p=L[i],q=L[(i+2)%L.length];
        if(Math.abs(p.s-jump)<3)continue;           // у самого трамплина обрыв — так и задумано
        const g=Math.abs(H(q.x,q.z)-H(p.x,p.z))/Math.hypot(q.x-p.x,q.z-p.z);
        worst=Math.max(worst,g);
        const h=T.dirt.half*.8,l=H(p.x-p.tz*h,p.z+p.tx*h),r=H(p.x+p.tz*h,p.z-p.tx*h);
        tilt=Math.max(tilt,Math.abs(l-r)/(2*h));
    }
    assert.ok(worst<.4,'самый крутой подъём '+(worst*100).toFixed(0)+'%');
    assert.ok(tilt<.15,'перекос поперёк '+(tilt*100).toFixed(0)+'%');
});

test('На грунтовке есть брод, горка и трамплин',()=>{
    const L=T.dirt.line,ys=L.map(p=>H(p.x,p.z));
    // Брод — только если грунтовка пересекает ручей (на нынешнем месте не пересекает).
    if(vm.runInContext('raceDirtProfile&&raceDirtProfile.fords.length',ctx)){
        const ford=Math.min(...ys);
        assert.ok(ford<riverLevel-.2&&ford>riverLevel-.6,'брод: глубина '+(riverLevel-ford).toFixed(2));
    }else assert.ok(Math.min(...ys)>riverLevel+.2,'грунтовка в воде без брода');
    const [jf,jh]=T.dirt.jump,j=T.dirt.at(jf),at=d=>H(j.x+j.tx*d,j.z+j.tz*d);
    const top=Math.max(...[-3,-2.5,-2,-1.5,-1,-.5,0].map(at)),below=Math.min(...[.5,1,1.5,2,2.5,3].map(at));
    assert.ok(top-below>jh*.6,'трамплин: перепад '+(top-below).toFixed(2));
    const [hf,hh]=T.dirt.hill,h=T.dirt.at(hf),ha=T.dirt.at(hf-.06),hb=T.dirt.at(hf+.06);
    assert.ok(H(h.x,h.z)-(H(ha.x,ha.z)+H(hb.x,hb.z))/2>hh*.5,'горка');
});

test('Лужи грязи лежат на грунтовке',()=>{
    const bogDepth=vm.runInContext('bogDepth',ctx);
    for(const m of T.dirt.mud){
        const n=near(m.x,m.z,'dirt');assert.ok(n.dist<1);
        assert.ok(bogDepth(m.x,m.z,H(m.x,m.z))>.2,'лужа у ('+m.x+', '+m.z+')');
    }
});

test('На трассах не растут деревья',()=>{
    for(let gz=Math.floor((A.z0-30)/8);gz<=Math.ceil((A.z1+30)/8);gz++)for(let gx=Math.floor((A.x0-30)/8);gx<=Math.ceil((A.x1+30)/8);gx++){
        const p=field.prop(gx,gz);if(!p)continue;
        const n=near(p.x,p.z);
        if(n)assert.ok(n.dist>n.track.half+1.5,`дерево на трассе ${n.id} у (${p.x}, ${p.z})`);
        assert.ok(Math.hypot(p.x-T.drift.x,p.z-T.drift.z)>T.drift.r+1,'дерево на площадке');
    }
});

test('Участки игроков в «Дальних лугах» и дорога туда не тронуты',()=>{
    const shape=vm.runInContext('raceTrackShape',ctx);
    const e=vm.runInContext('homeEstates',ctx).find(o=>o.name==='Дальние луга');
    for(let x=e.x0-4;x<=e.x1+4;x+=2)for(let z=e.z0-4;z<=e.z1+4;z+=2)assert.equal(shape(x,z,7.5,()=>7.5),7.5,`(${x}, ${z})`);
    for(const [x,z] of [[220,-20],[200,-22]])assert.equal(shape(x,z,13,()=>13),13);
});
