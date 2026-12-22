'use strict';
// Мерцание: две стенки разного цвета в одной плоскости. Видеокарта не знает, какая ближе.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {ctx,plan}=load();
for(const file of ['city-details','venue-goods','city-interiors','city-venues'])vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx);

// Пары треугольников разного цвета в одной плоскости, которые смотрят в одну сторону.
function clashes(g){
    const p=g.attributes.position,c=g.attributes.color,index=g.index.array,planes=new Map(),out=[];
    const v=[0,1,2].map(()=>new THREE.Vector3()),n=new THREE.Vector3(),e=new THREE.Vector3();
    for(let i=0;i<index.length;i+=3){
        v.forEach((q,k)=>q.fromBufferAttribute(p,index[i+k]));
        n.crossVectors(e.subVectors(v[1],v[0]).clone(),v[2].clone().sub(v[0])).normalize();
        const d=n.dot(v[0]),color=[0,1,2].map(k=>c.array[index[i]*3+k].toFixed(3)).join();
        const box=new THREE.Box3().setFromPoints(v);
        const key=n.toArray().map(q=>Math.round(q*100)).join();
        const list=planes.get(key)||[];planes.set(key,list);
        for(const o of list){
            if(o.color===color||Math.abs(o.d-d)>.0005)continue;
            const size=box.clone().intersect(o.box);
            const s=[size.max.x-size.min.x,size.max.y-size.min.y,size.max.z-size.min.z].sort((a,b)=>b-a);
            if(s[1]>.01)out.push([o.color,color,box.min.toArray()]);
        }
        list.push({d,color,box});
    }
    return out;
}
const kit=()=>ctx.createCityDetails(THREE,{shared:new Set(),mobile:true,sky:null});

test('Стенки холодильника: белый верх и зелёный бок не лежат в одной плоскости',()=>{
    for(const turn of [0,Math.PI/2,.7]){
        const b=kit().batch(),c=Math.cos(turn),s=Math.sin(turn);
        for(const side of [-1,1])b.box(0x2f8a45,side*.67*c,1.08,-side*.67*s,.06,1.95,.7,turn);
        b.box(0xf3f3ef,0,1.92,0,1.4,.26,.7,turn);
        assert.deepEqual(clashes(b.geometry()),[]);
    }
});

test('Одинаковый цвет и касание рёбрами размеров не меняют',()=>{
    const b=kit().batch();
    b.box(0xff0000,0,.5,0,1,1,1);b.box(0xff0000,0,.75,0,1,.5,1);b.box(0x00ff00,1,.5,0,1,1,1.5);
    const box=new THREE.Box3().setFromBufferAttribute(b.geometry().attributes.position);
    assert.ok(Math.abs(box.max.x-1.5)<1e-6&&Math.abs(box.min.x+.5)<1e-6&&Math.abs(box.max.y-1)<.002);
});

test('Мозаика фонтана выше любой плитки, пол под ней поднят так же',()=>{
    const ring=vm.runInContext('FOUNTAIN_RING',ctx),{pavers}=plan.areaKinds;
    assert.ok(ring.lift>pavers.lift&&ring.lift>plan.roadKinds.path.lift+5*.003);
    for(const f of plan.layout.items.filter(o=>o.t==='fountain'))for(let a=0;a<6.28;a+=.3){
        assert.equal(plan.lift(f.x+3.4*Math.cos(a),f.z+3.4*Math.sin(a)),ring.lift);
    }
});

test('У фонтана между чашей и урной можно пройти, в сохранённом городе урна тоже переставлена',()=>{
    const near=l=>l.items.filter(o=>o.t==='bin'&&l.items.some(f=>f.t==='fountain'&&Math.hypot(f.x-o.x,f.z-o.z)<3.14+.3+1));
    assert.equal(near(plan.layout).length,0);
    const old=JSON.parse(JSON.stringify(plan.layout)),bin=old.items.find(o=>o.t==='bin'&&o.x===159.6&&o.z===58.3);
    assert.ok(bin);Object.assign(bin,{x:158.61,z:60.49});
    assert.equal(near(old).length,1);
    assert.equal(near(plan.setLayout(old)).length,0);
});
