'use strict';
// Машины города: сеть улиц без тупиков, повороты вместо разворотов на месте, остановка перед людьми.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');

const {ctx,plan:P}=load();
vm.runInContext(fs.readFileSync(WALK+'/town-traffic.js','utf8'),ctx);
const net=ctx.townTrafficNet(P);
const turnOf=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const roadGap=(x,z)=>Math.min(...[P.roads[0],...P.live.roads.filter(r=>r.kind!=='path')].map(r=>P.lineGap(r.samples,x,z)-r.half));
const seeded=(n=7)=>()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);

test('Сеть улиц связана, и на каждом перекрёстке есть куда ехать, кроме разворота',()=>{
    assert.ok(net.nodes.length>=12&&net.lanes.length>=30);
    for(const l of net.lanes)assert.ok(l.next.length&&!l.next.includes(l.back),l.to.x+','+l.to.z);
    const seen=new Set([net.lanes[0]]);
    for(const l of seen)for(const q of l.next)seen.add(q);
    assert.equal(seen.size,net.lanes.length);
});
test('Главная улица: на восток по южной полосе, на запад по северной',()=>{
    const main=net.lanes.filter(l=>l.pts.some(p=>p.x>70&&p.x<85&&p.z>4&&p.z<10));
    assert.equal(main.length,2);
    for(const l of main)for(const p of l.pts)if(p.x>70&&p.x<85)assert.equal(p.z>7,l.to.x>l.from.x);
});
test('Машина держится асфальта и нигде не разворачивается на пятачке',()=>{
    for(let k=1;k<=5;k++){
        const path=ctx.townTrafficPath(net.lanes[k*3],1,seeded(k)),visited=new Set();
        for(let s=path.s;s<3000;s+=.5){
            path.s=s;path.extend();visited.add(path.lane);
            const a=path.at(s),b=path.at(s+8);
            // За 8 м пути — поворот на перекрёстке, но не разворот.
            assert.ok(Math.abs(turnOf(a.yaw,b.yaw))<2.45,[a.x,a.z,turnOf(a.yaw,b.yaw)].map(v=>v.toFixed(2)).join(' '));
            assert.ok(roadGap(a.x,a.z)<-.15,'середина машины у края: '+a.x.toFixed(1)+','+a.z.toFixed(1));
        }
        assert.ok(visited.size>net.lanes.length*.6,'ездит по всему городу: '+visited.size);
    }
});

function rig(player,obstacles=()=>[],cars=3){
    class V{constructor(){this.x=this.y=this.z=0;}set(x,y,z){this.x=x;this.y=y;this.z=z;return this;}}
    const mesh=()=>({visible:false,position:new V(),rotation:new V(),rotateX(){},clone:mesh,traverse(){}});
    const THREE={Vector3:V,GLTFLoader:class{loadAsync(){return {then:f=>{const v=f({scene:mesh()});return {catch:()=>({then:g=>g(v)})};}};}},
        Box3:class{setFromObject(){this.min={x:-1,z:-2.1};this.max={x:1,z:2.1};return this;}},
        MathUtils:{clamp:(v,a,b)=>Math.max(a,Math.min(b,v))}};
    ctx.carRig=()=>({wheels:[],lamps:[]});
    return ctx.createTownTraffic(THREE,{scene:{add(){}},player:{position:player},mobile:cars===2,surface:()=>0,obstacles,random:seeded(3),
        vehicles:()=>P.layout.items.flatMap(P.parking).filter(o=>o.occupied).flatMap(ctx.townTrafficHull)});
}
test('Десять минут езды: не застревают, не врезаются, не крутятся на месте',()=>{
    for(const spot of [{x:64,z:-3},{x:128,z:20},{x:36,z:-35}]){
        const t=rig(spot),dt=1/20,log=t.cars.map(()=>[]);let stopped=0,total=0,closest=9;
        for(let i=0;i<600/dt;i++){
            t.update(dt);
            t.cars.forEach((c,k)=>{
                if(!c.path||c.x===undefined||c.yaw==null)return;
                total++;if(c.v<.3)stopped++;
                const row=log[k],p=row.at(-1);
                if(p&&Math.hypot(c.x-p.x,c.z-p.z)>3)row.length=0;   // переехала на другую улицу
                else if(p){
                    const rate=Math.abs(turnOf(p.yaw,c.yaw))/dt;
                    assert.ok(rate<1.6,'слишком резкий поворот '+rate.toFixed(2)+' у '+c.x.toFixed(0)+','+c.z.toFixed(0));
                }
                row.push({x:c.x,z:c.z,yaw:c.yaw});if(row.length>3)row.shift();
                for(const o of t.cars)if(o!==c&&o.path&&o.yaw!=null)closest=Math.min(closest,Math.hypot(o.x-c.x,o.z-c.z));
            });
        }
        assert.ok(total>600/dt*1.5,'машины есть почти всё время: '+total);
        assert.ok(stopped/total<.2,'стоят слишком много: '+(stopped/total).toFixed(2));
        assert.ok(closest>1.95,'кузова задевают друг друга: '+closest.toFixed(2));
    }
});
test('Человек на полосе: машина останавливается перед ним и едет дальше, когда он ушёл',()=>{
    const people=[],t=rig({x:64,z:-3},()=>people),dt=1/20,c=t.cars[0];
    for(let i=0;i<40/dt;i++)t.update(dt);
    assert.ok(c.path&&c.v>.5);
    const q=c.path.at(c.s+c.hd+9);people.push({x:q.x,z:q.z});
    for(let i=0;i<12/dt;i++)t.update(dt);
    assert.ok(c.v<.05);const gap=Math.hypot(c.x-q.x,c.z-q.z);
    assert.ok(gap>c.hd+.3&&gap<c.hd+6,gap.toFixed(2));
    people.length=0;
    for(let i=0;i<5/dt;i++)t.update(dt);
    assert.ok(c.v>1);
});
test('Кто-то долго стоит на дороге: машины ждут в очереди и не проезжают друг сквозь друга',()=>{
    const people=[],t=rig({x:64,z:-3},()=>people),dt=1/20;
    for(let i=0;i<30/dt;i++)t.update(dt);
    const main=net.lanes.filter(l=>l.pts.some(p=>p.x>70&&p.x<85&&p.z>4&&p.z<10));
    for(const l of main)people.push(l.pts.find(p=>p.x>72&&p.x<90));
    let closest=99,waited=0;
    for(let i=0;i<240/dt;i++){
        t.update(dt);
        for(const c of t.cars)if(c.path){
            waited=Math.max(waited,c.wait);
            for(const o of t.cars)if(o!==c&&o.path)closest=Math.min(closest,Math.hypot(o.x-c.x,o.z-c.z));
        }
    }
    assert.ok(waited>30);assert.ok(closest>1.95,closest.toFixed(2));
});
test('Скорая и пожарная на дороге видны по всей длине: машина ждёт за ними',()=>{
    const people=[],t=rig({x:64,z:-3},()=>people),dt=1/20,c=t.cars[0];
    for(let i=0;i<40/dt;i++)t.update(dt);
    const q=c.path.at(c.s+c.hd+13),len=8.7;
    people.push(...ctx.townTrafficHull({position:{x:q.x,z:q.z},rotation:{y:q.yaw},userData:{size:{len}}}));
    for(const k of [-1,1])assert.ok(people.some(o=>Math.hypot(o.x-q.x-Math.sin(q.yaw)*k*len/2,o.z-q.z-Math.cos(q.yaw)*k*len/2)<=.81));
    for(let i=0;i<15/dt;i++)t.update(dt);
    assert.ok(c.v<.05);
    for(const o of people)assert.ok(Math.hypot(o.x-c.x,o.z-c.z)>c.hd+.5);
});
