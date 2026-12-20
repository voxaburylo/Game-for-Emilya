'use strict';
// Общий мозг расписания (town-brain.js) и уличные работники (town-streets.js).
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const ctx=vm.createContext({Math,console});
for(const file of ['city-models','city','clinic-room','city-venues','town-life','town-brain','town-streets','town-traffic']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+file+'.js'),'utf8'),ctx,{filename:file+'.js'});
}
const {B,plan,routes,loop}=vm.runInContext('({B:TownBrain,plan:cityPlan,routes:townTrafficRoutes,loop:townTrafficLoop})',ctx);
const minutes=Array.from({length:1440/2},(_,i)=>i*2);

test('Место и житель регистрируются, положение считается только от времени',()=>{
    B.place('t-a',{x:0,z:0});B.place('t-b',{x:30,z:0});
    B.role('t-walker',{name:'Тест',agenda:[[0,'t-a','sleep'],[600,'t-b','sweep'],[900,'t-a','rest']]});
    const night=B.sample('t-walker',100);
    assert.equal(night.indoor,true);
    const going=B.sample('t-walker',600+5/1.5/60*60);   // через 5 с пути
    assert.ok(going.walk&&going.x>5&&going.x<8,JSON.stringify(going));
    const there=B.sample('t-walker',700);
    assert.equal(there.walk,false);assert.equal(there.job,'sweep');assert.equal(there.anim,'dig');
    assert.deepEqual(B.sample('t-walker',700+1440*3),there);   // каждый день одинаково
    assert.equal(B.near(30,0,2,700)[0].role.id,'t-walker');
    B.forget('t-walker');
    assert.equal(B.get('t-walker'),undefined);
});

test('Обход по точкам: в каждой точке дело, между ними — шаг, без скачков',()=>{
    B.place('t-loop',{loop:[[0,0],[10,0],[20,0]],stay:4});
    B.place('t-home',{x:0,z:5,indoor:true});
    B.role('t-sweeper',{agenda:[[0,'t-home','sleep'],[60,'t-loop','sweep'],[300,'t-home','rest']]});
    let prev=null,worked=false,walked=false;
    for(let t=60;t<320;t+=.05){
        const s=B.sample('t-sweeper',t);
        if(s.indoor){prev=null;continue;}
        if(s.working)worked=true;else if(s.walk)walked=true;
        // 0,05 минуты = 4,5 с: на шаге 1,35 м/с не дальше 6,1 м
        if(prev)assert.ok(Math.hypot(s.x-prev.x,s.z-prev.z)<6.2,t+' '+JSON.stringify([prev,s]));
        prev=s;
    }
    assert.ok(worked&&walked);
    B.forget('t-sweeper');
});

test('Уличные работники: днём на улице и на работе, ночью дома; все места на месте',()=>{
    const roles=B.roles(r=>r.show);
    assert.ok(roles.length>=7);
    for(const r of roles){
        assert.ok(r.name&&r.lines?.length,r.id);
        assert.equal(B.sample(r,60).indoor,true,r.name+' ночью дома');
        const day=minutes.filter(m=>m>=540&&m<=960).map(m=>B.sample(r,m));
        assert.ok(day.some(s=>!s.indoor&&s.working),r.name+' работает днём');
        for(const m of minutes){
            const s=B.sample(r,m);
            assert.ok(Number.isFinite(s.x)&&Number.isFinite(s.z),r.name+' '+m);
            if(!s.indoor)assert.ok(B.jobs[s.job],r.name+' '+s.job);
        }
    }
});

test('Работники не заходят в дома и не стоят на проезжей части (кроме зебр)',()=>{
    const buildings=plan.layout.items.filter(o=>(o.t==='building'||o.t==='model')&&o.w&&o.d);
    const inside=(x,z)=>buildings.find(o=>{
        const c=Math.cos(o.r||0),s=Math.sin(o.r||0),dx=x-o.x,dz=z-o.z;
        const lx=dx*c-dz*s,lz=dx*s+dz*c;
        return Math.abs(lx)<o.w/2-.3&&Math.abs(lz)<o.d/2-.3;
    });
    const zebra=x=>[46,64,82].some(z=>Math.abs(x-z)<1.6);
    for(const r of B.roles(r=>r.show))for(const m of minutes){
        const s=B.sample(r,m);
        if(s.indoor)continue;
        const hit=inside(s.x,s.z);
        assert.ok(!hit,r.name+' в здании '+(hit?.s||hit?.m)+' '+m+' '+s.x.toFixed(1)+','+s.z.toFixed(1));
        // Главная улица: проезжая часть z 4,4…9,9 при x 24…92.
        if(s.x>24&&s.x<92&&s.z>4.4&&s.z<9.9)assert.ok(zebra(s.x),r.name+' на дороге '+m+' '+s.x.toFixed(1));
    }
});

test('Машины горожан ездят по правой полосе и разворачиваются в конце улицы',()=>{
    for(const r of routes){
        const p=loop(r.pts);
        assert.ok(p.total>2*Math.hypot(r.pts.at(-1)[0]-r.pts[0][0],r.pts.at(-1)[1]-r.pts[0][1]));
        let prev=p.at(0);
        for(let s=.5;s<p.total;s+=.5){
            const q=p.at(s);
            assert.ok(Math.hypot(q.x-prev.x,q.z-prev.z)<.8,r.id+' без скачков '+s);
            prev=q;
        }
    }
    const main=loop(routes[0].pts);
    // На главной улице (ось z=7) туда — по южной полосе, обратно — по северной.
    const east=main.at(10),west=main.at(main.total/2+10);
    assert.ok(Math.sin(east.yaw)>.9&&east.z>8,JSON.stringify(east));
    assert.ok(Math.sin(west.yaw)<-.9&&west.z<6,JSON.stringify(west));
});
