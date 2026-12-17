'use strict';
// Грунтовки удобны для машины: шире машины с запасом, без поворотов круче разворота
// машины, без кочек, ответвления начинаются вровень с дорогой.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('../tools/harness');
const {field,plan}=load();
const CAR_TURN=4.8;   // радиус разворота машины из street-cars.js (колёсная база ~2,9 м, руль 0,52)

function along(r,step){
    const s=r.samples,pts=[];
    for(let i=0;i<s.length-1;i++){
        const a=s[i],b=s[i+1],l=Math.hypot(b.x-a.x,b.z-a.z);
        for(let t=0;t<l;t+=step)pts.push({x:a.x+(b.x-a.x)*t/l,z:a.z+(b.z-a.z)*t/l});
    }
    return pts;
}

test('Грунтовка и деревянный мост шире машины с запасом',()=>{
    for(const r of plan.dirt)assert.ok(r.half*2>=4.5,r.to+': ширина '+r.half*2);
    for(const b of plan.bridges.filter(b=>!b.stone))assert.ok(b.rail*2>=4.2,'мост '+b.rail*2);
});

test('Нет поворотов круче, чем может повернуть машина',()=>{
    for(const r of plan.dirt){
        const p=along(r,.25),K=12;
        for(let i=K;i<p.length-K;i++){
            const h1=Math.atan2(p[i].z-p[i-K].z,p[i].x-p[i-K].x),h2=Math.atan2(p[i+K].z-p[i].z,p[i+K].x-p[i].x);
            let d=Math.abs(h2-h1);if(d>Math.PI)d=2*Math.PI-d;
            assert.ok(d<1e-4||6/d>=CAR_TURN,`${r.to}: поворот радиусом ${(6/d).toFixed(1)} м у (${p[i].x.toFixed(0)}, ${p[i].z.toFixed(0)})`);
        }
    }
});

test('Нет кочек: уклон меняется плавно',()=>{
    for(const r of plan.dirt){
        const H=along(r,.25).map(p=>plan.deck(p.x,p.z)??field.height(p.x,p.z));
        for(let i=10;i<H.length-10;i+=2){
            const bump=Math.abs((H[i+10]-H[i])/2.5-(H[i]-H[i-10])/2.5);
            assert.ok(bump<.25,`${r.to}: перелом уклона ${bump.toFixed(2)} у точки ${i}`);
        }
    }
});

test('Ответвление начинается вровень с дорогой, от которой отходит',()=>{
    for(const r of plan.dirt){
        const parent=plan.dirt.find(q=>q.to===r.from);if(!parent)continue;
        for(const p of r.samples.slice(0,4)){
            let best=Infinity,y=0;for(const q of parent.samples){const d=Math.hypot(q.x-p.x,q.z-p.z);if(d<best){best=d;y=q.y;}}
            assert.ok(Math.abs(p.y-y)<.12,`${r.to}: перепад ${(p.y-y).toFixed(2)} м у развилки`);
        }
    }
});

test('Машина на 30 км/ч проезжает каждую грунтовку, не съезжая колёсами с неё',()=>{
    const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
    const c0={Math};vm.createContext(c0);
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/street-cars.js'),'utf8')+';this.carStep=carStep;this.carPoint=carPoint;',c0);
    const {carStep,carPoint}=c0,ground=(x,z)=>plan.deck(x,z)??field.height(x,z);
    const free=n=>[-1,0,1].every(k=>{const a=carPoint(n,0,k*(n.hd-n.hw));return Math.abs(ground(a.x,a.z)-ground(n.x,n.z))<=.65;});
    for(const r of plan.dirt){
        const s=r.samples,c={x:s[0].x,z:s[0].z,rot:Math.atan2(s[2].x-s[0].x,s[2].z-s[0].z),v:0,steer:0,slip:0,hd:2.2,hw:.9,model:'hatchback'};
        let i=0,t=0,off=0;
        while(i<s.length-3&&t<400){
            t+=1/60;
            while(i<s.length-1&&Math.hypot(s[i].x-c.x,s[i].z-c.z)<6)i++;
            let d=Math.atan2(s[i].x-c.x,s[i].z-c.z)-c.rot;d=Math.atan2(Math.sin(d),Math.cos(d));
            const h=(x,z)=>{const a=carPoint(c,x,z);return ground(a.x,a.z);};
            carStep(c,1/60,c.v<8.3?1:0,Math.max(-1,Math.min(1,-d*3)),(h(0,1.3)-h(0,-1.3))/2.6,free);
            off=Math.max(off,plan.lineGap(s,c.x,c.z));
        }
        assert.ok(i>=s.length-3,r.to+': машина не доехала');
        assert.ok(off<=r.half-c.hw,`${r.to}: машина съезжает на ${off.toFixed(2)} м от середины`);
    }
});
