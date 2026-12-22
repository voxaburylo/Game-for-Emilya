'use strict';
// 22.12: игрок в кафе, передняя стена спрятана — табличка «вул. Центральна 9» и газовая труба висели в воздухе.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const T=require('../walk/three.min.js');
const draw=new Proxy({},{get:(o,k)=>k in o?o[k]:()=>({addColorStop(){}}),set:(o,k,v)=>(o[k]=v,true)});
const c=vm.createContext({console,document:{createElement:()=>({getContext:()=>draw})}});
for(const f of ['city-render.js','city-ukraine.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',f),'utf8'),c);

test('Внутри дома детали его наружных стен спрятаны, у соседей и после выхода — на месте',()=>{
    const root=new T.Group(),P={street:{z:0},rot:(x,z,r)=>[x*Math.cos(r)+z*Math.sin(r),-x*Math.sin(r)+z*Math.cos(r)]};
    const u=c.createCityUkraine(T,{root,gltf:{load(){}},shared:new Set(),mobile:false,ground:()=>0,P,tex:()=>new T.Texture()});
    const item=(id,x)=>({t:'building',s:'cafe',id,x,z:-3,r:0,w:10,d:8,h:4.6}),items=[item('a',0),item('b',40)];
    u.apply(items);
    // Сколько видимых треугольников у дома с центром x.
    const near=x=>{let n=0;root.traverse(m=>{const g=m.geometry;if(!g?.index)return;
        const i=g.index.array,p=g.attributes.position;
        for(let k=0;k<i.length;k+=3)if(!(i[k]===i[k+1]&&i[k]===i[k+2])&&Math.abs(p.getX(i[k])-x)<12)n++;});return n;};
    const a=near(0),b=near(40);assert.ok(a>2&&b>2);
    u.conceal('a');assert.equal(near(0),0);assert.equal(near(40),b);
    u.apply([...items,item('c',80)]);assert.equal(near(0),0,'перестройка города не вернула детали');
    u.conceal('b');assert.equal(near(0),a);assert.equal(near(40),0);
    u.conceal();assert.equal(near(0),a);assert.equal(near(40),b);
});
