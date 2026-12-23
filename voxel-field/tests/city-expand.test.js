'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const {ctx,plan,field}=load();
const read=name=>vm.runInContext(name,ctx),lots=read('cityLots'),layout=plan.layout;
vm.runInContext(fs.readFileSync(path.join(WALK,'land.js'),'utf8'),ctx);

test('Участки новых кварталов ровные, сухие и не задевают чужие места',()=>{
    const estates=read('homeEstates'),world=JSON.parse(fs.readFileSync(path.join(WALK,'valley.json'),'utf8'));world.frontier=field;
    const shops=read('businessLots')(world,(x,z)=>field.mapHeight(x,z));
    const all=Object.entries(lots).filter(([,l])=>!l.open);
    for(const [id,l] of all){
        const x0=l.x-l.w/2,x1=l.x+l.w/2,z0=l.z-l.d/2,z1=l.z+l.d/2;
        for(const e of estates)assert.ok(e.x1<x0||e.x0>x1||e.z1<z0||e.z0>z1,id+' на усадьбе '+e.id);
        for(const s of shops)assert.ok(Math.abs(s.x-l.x)>l.w/2+3||Math.abs(s.z-l.z)>l.d/2+3,id+' на участке '+s.id);
        for(const [other,m] of all)if(other!==id)assert.ok(Math.abs(l.x-m.x)>=(l.w+m.w)/2-.6||Math.abs(l.z-m.z)>=(l.d+m.d)/2-.6,id+' и '+other);
        if(l.reserved||l.hill)continue;   // hill — на склоне, стройка стоит на столбах
        for(let x=x0+.5;x<x1;x+=2)for(let z=z0+.5;z<z1;z+=2){
            // gate — только просвет без деревьев перед воротами, там начинается склон.
            if(id!=='gate')assert.ok(Math.abs(field.mapHeight(x,z)-(l.y??plan.level))<(['culture','apt','spare1','spare2','ropeLow'].includes(id)?1.1:.45),id+' неровно '+x+','+z+' '+field.mapHeight(x,z));
            assert.ok(plan.clear(x,z)&&(l.bare||plan.paved(x,z)),id+' заросло');
        }
        for(const o of layout.items)if(o.x!=null&&o.t==='building'&&!/^(apt-|culture)/.test(o.id))
            assert.ok(Math.abs(o.x-l.x)>l.w/2||Math.abs(o.z-l.z)>l.d/2,id+' на доме '+o.id);
    }
    const q=lots.quarry;
    assert.ok(!layout.items.some(o=>o.x!=null&&Math.abs(o.x-q.x)<q.w/2&&Math.abs(o.z-q.z)<q.d/2));
});

test('Фонари, лавочки и урны не стоят на дороге и друг на друге',()=>{
    const small=layout.items.filter(o=>/^east-\d/.test(o.id)&&!['area','road','building'].includes(o.t));
    assert.ok(small.length>40);
    const other=layout.items.filter(o=>o.x!=null&&!['area','road','building','model'].includes(o.t));
    for(const o of small){
        for(const r of plan.live.roads)if(r.kind!=='trail')assert.ok(plan.lineGap(r.samples,o.x,o.z)>r.half+(o.t==='bench'?.1:.05),o.id+' '+o.t+' на '+r.item.id);
        for(const h of plan.live.houses){const {w,d}=plan.dims(h.item);assert.ok(plan.rectGap(h.item,w,d,o.x,o.z)>.3,o.id+' в доме '+h.item.id);}
        for(const s of other)if(s!==o)assert.ok(Math.hypot(s.x-o.x,s.z-o.z)>.75,o.id+' '+o.t+' и '+s.id+' '+s.t);
    }
    for(const [k,x,z] of layout.plants)if(plan.plantKinds[k].solid)for(const r of plan.live.roads)
        assert.ok(plan.lineGap(r.samples,x,z)>r.half+.2,k+' '+x+','+z+' на '+r.item.id);
});

test('Кварталы добавляются один раз, свои постройки на их месте важнее',()=>{
    const count=()=>plan.layout.items.length,n=count(),saved=JSON.parse(JSON.stringify(plan.layout));
    plan.setLayout(saved);assert.equal(count(),n);
    const before={...saved,east:0,items:saved.items.filter(o=>!/^(east-|apt-|culture)/.test(o.id))};
    plan.setLayout(before);assert.equal(count(),n);
    plan.setLayout({...before,items:[...before.items,{id:'my-house',t:'building',s:'house',x:222,z:62,r:0,w:9,d:8,h:7}]});
    assert.ok(!plan.layout.items.some(o=>o.id.startsWith('apt-')));
    plan.setLayout(saved);
});

test('Часть города строится рядом с героем, освобождается вдали, ошибка её не рушит игру',()=>{
    const THREE=require('../walk/three.min.js'),box={THREE,Math,console:{error(){}},cityLots:{a:{x:0,z:0,w:10,d:10},b:{x:20,z:0,w:10,d:10}}};
    vm.createContext(box);vm.runInContext(fs.readFileSync(path.join(WALK,'city-parts.js'),'utf8')+';globalThis.make=createCityParts;globalThis.Parts=CityParts;',box);
    let closed=0,freed=0,tapped=0;
    box.Parts.add('a',kit=>{
        const g=new THREE.BoxGeometry(),m=new THREE.MeshLambertMaterial({map:new THREE.Texture()});
        g.addEventListener('dispose',()=>freed++);m.addEventListener('dispose',()=>freed++);m.map.addEventListener('dispose',()=>freed++);
        kit.root.add(new THREE.Mesh(g,m));
        return {obstacles:[{x:0,z:0,r:1}],pick:()=>({distance:2,tap(){tapped++;}}),dispose(){closed++;}};
    });
    box.Parts.add('b',()=>{throw Error('сломано');});
    const scene=new THREE.Scene(),parts=box.make(THREE,{scene,mobile:true,shared:new Set()});
    for(let i=0;i<5;i++)parts.update(1,{x:0,z:0});
    assert.equal(parts.live.size,1);assert.equal(parts.obstacles.length,1);assert.equal(scene.children.length,1);
    assert.equal(parts.pick({},1),null);parts.pick({},9).tap();assert.equal(tapped,1);
    parts.update(1,{x:100,z:0});assert.equal(parts.live.size,1);
    parts.update(1,{x:300,z:0});
    assert.equal(parts.live.size,0);assert.equal(scene.children.length,0);assert.equal(closed,1);assert.equal(freed,3);
});

test('Указатели и площадка: стрелки ведут к местам, столбы не на дороге и не в стене',()=>{
    const names=['city-parts.js','city-ways.js','city-yard.js'];
    vm.runInContext(names.map(n=>fs.readFileSync(path.join(WALK,n),'utf8')).join(';'),ctx);
    const {places,posts}=read('cityWays'),pictures=read('cityWayPictures');
    for(const [id,p] of Object.entries(places)){assert.ok(pictures[id],id);assert.ok(Math.abs(field.mapHeight(p.x,p.z)-plan.level)<1.6,id+' не на ровном месте');}
    for(const [x,z,to] of posts){
        assert.ok(to.length>1&&to.every(id=>places[id]),to.join());
        for(const r of plan.live.roads)if(r.kind!=='trail')assert.ok(plan.lineGap(r.samples,x,z)>r.half+.05,x+','+z+' на '+r.item.id);
        for(const o of layout.items)if(o.x!=null&&!['area','road'].includes(o.t)){
            const {w=.6,d=.6}=o.t==='building'||o.t==='model'?plan.dims(o):{};
            assert.ok(plan.rectGap(o,w,d,x,z)>.5,x+','+z+' у '+o.id+' '+o.t);
        }
    }
    const yard=lots.yard,inside=layout.items.filter(o=>o.x!=null&&!['area','building'].includes(o.t)&&Math.abs(o.x-191)<1.2&&Math.abs(o.z-29.2)<2.2);
    assert.equal(inside.length,0);assert.ok(yard.open);
});

test('Недостроенные места не показываются: ни дорожек, ни указателей; потом добавляются сами',()=>{
    const saved=JSON.parse(JSON.stringify(plan.layout)),old={...saved,east:0,items:saved.items.filter(o=>!/^(east-|apt-|culture)/.test(o.id))};
    const opt=(...ready)=>({dims:plan.dims,smoothLine:plan.smoothLine,styles:{},has:id=>ready.includes(id)}),extend=read('extendCityEast'),show=read('cityWayPosts');
    const first=extend(old,opt('fun')),ids=l=>new Set(l.items.map(o=>o.id));
    assert.equal(first.east,1);assert.ok(ids(first).has('east-through')&&ids(first).has('apt-0'));
    assert.ok(![...ids(first)].some(id=>/market|culture|^east-[mc]\d/.test(id)));
    const arrows=l=>show(id=>l.includes(id),first).flatMap(p=>p[2]);
    assert.ok(arrows(['fun']).includes('fun')&&!arrows(['fun']).some(id=>['season','biz','market','culture'].includes(id)));
    assert.equal(extend(first,opt('fun')),first);
    const later=extend(first,opt('fun','market','season'));
    assert.equal(later.east,3);assert.ok(ids(later).has('east-market')&&!ids(later).has('east-through'));
    assert.equal(ids(later).size,later.items.length);
    assert.equal(extend(later,opt('fun','market','season')),later);
});
