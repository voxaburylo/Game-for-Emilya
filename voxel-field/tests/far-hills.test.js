'use strict';
// Дальние горы (walk/far-hills.js), рёбра склонов (frontier.js) и порядок скриптов.
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const WALK=path.join(__dirname,'..','walk'),read=f=>fs.readFileSync(path.join(WALK,f),'utf8');
const Far=require('../walk/far-hills.js');

class Attr{constructor(array,size){this.array=array;this.itemSize=size;}}
class Geometry{constructor(){this.attributes={};}setAttribute(n,a){this.attributes[n]=a;}setIndex(i){this.index=i;}}
const T={BufferAttribute:Attr,BufferGeometry:Geometry,MeshLambertMaterial:class{},
    Mesh:class{constructor(g,m){this.geometry=g;this.material=m;this.userData={};}}};
const hills=(over={})=>Far.create(T,{add(){}},{height:(x,z)=>20+10*Math.sin(x*.03),water:5,...over});
const settle=(h,x,z,o={})=>{for(let i=0;i<4000&&(i<2||!h.ready);i++)h.update(x,z,{budget:50,...o});};

test('дымка: у края остаётся часть цвета, дальше гаснет; в туман и в гонке не остаётся ничего',()=>{
    assert.ok(Far.keep(68,95,95)>.3&&Far.keep(44,63,63)>.3);
    assert.ok(Far.keep(68,95,400)<.08);
    assert.equal(Far.keep(68*.32,95*.76,95),0);        // густой туман (walk.js mist)
    assert.equal(Far.keep(44-12,63-8,63),0);           // гонка на телефоне (raceFog)
});
test('туман sky-light.js дополняется ровно один раз, а если его переписали, видно сразу',()=>{
    const src=read('sky-light.js');
    assert.equal(src.split('float fogRise = clamp(').length,2);
    assert.match(Far.patchFog('float fogRise = clamp( 1. );'),/fogFactor \*= 1\./);
    assert.throws(()=>Far.patchFog('void main(){}'));
    const html=read('index.html'),at=f=>html.indexOf('"'+f+'.js?v=');
    assert.ok(at('sky-light')>0&&at('sky-light')<at('far-hills')&&at('far-hills')<at('walk'));
});
test('сетка дальних гор берёт высоты игры, стоит в мировых клетках и прячется в туман',()=>{
    const h=hills();settle(h,3,5);
    assert.ok(h.mesh.visible);
    const {position,normal,color}=h.mesh.geometry.attributes;
    for(let k=0;k<position.array.length;k+=3){
        const [x,y,z]=position.array.subarray(k,k+3);
        assert.equal(x%Far.STEP,0);assert.equal(z%Far.STEP,0);
        assert.ok(Math.abs(y-(20+10*Math.sin(x*.03)))<1e-4);
        assert.ok(Math.abs(Math.hypot(...normal.array.subarray(k,k+3))-1)<1e-5);
        assert.ok(color.array[k]>=0&&color.array[k]<=1);
    }
    h.update(3,5,{near:68*.32,far:95*.76});assert.equal(h.mesh.visible,false);
    h.update(3,5,{hidden:true});assert.equal(h.mesh.visible,false);
    h.update(3,5,{near:200,far:380});assert.equal(h.mesh.visible,false);   // вид сверху при выборе участка
    h.update(3,5);assert.ok(h.mesh.visible);
});
test('высоты считаются понемногу и не заново на каждом шаге',()=>{
    let calls=0;const h=hills({height:()=>{calls++;return 20;}});
    h.update(0,0,{budget:0});assert.ok(calls<=16,'за один кадр '+calls);
    settle(h,0,0);const all=calls;
    for(let i=0;i<50;i++)h.update(i,0);
    assert.equal(calls,all);                        // меньше порога: ничего не считаем
    settle(h,Far.STEP*7,0);h.update(Far.STEP*7,0,{budget:500});
    assert.ok(calls-all<all*.15);                   // сдвиг: только новая полоса
    h.update(Far.STEP*7,0,{plan:1,budget:500});assert.ok(calls>all*1.9);   // рельеф поменяли кистью
});
test('рёбра склона поворачивают только свет крутых мест и не трогают ровную землю',()=>{
    const src=read('frontier.js'),a=src.indexOf('function ribNormal('),b=src.indexOf('\n}\n',a)+2;
    const rib=vm.runInNewContext('('+src.slice(a,b)+')');
    const V=()=>({set(x,y,z){Object.assign(this,{x,y,z});return this;},normalize(){const l=Math.hypot(this.x,this.y,this.z);this.x/=l;this.y/=l;this.z/=l;return this;}});
    const flat=rib(V(),50,60,30,.2,.1),l=Math.hypot(.2,1,.1);
    assert.ok(Math.abs(flat.x+.2/l)<1e-9&&Math.abs(flat.z+.1/l)<1e-9);
    const low=rib(V(),50,60,9,.8,.3),m=Math.hypot(.8,1,.3);
    assert.ok(Math.abs(low.x+.8/m)<1e-9);
    let turned=0;
    for(let x=0;x<60;x++){const n=rib(V(),x,40,30,.85,0);assert.ok(n.y>.3,'не отвесно и не вверх ногами');if(Math.abs(n.z)>.1)turned++;}
    assert.ok(turned>10,'рёбер нет: '+turned);
});
