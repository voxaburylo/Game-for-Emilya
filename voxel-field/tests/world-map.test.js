'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function setup(){
    const data=new Map([['riverside.walk.earth.v1',JSON.stringify({family:{coins:500}})]]);
    const ctx=vm.createContext({clamp:(v,lo,hi)=>Math.min(hi,Math.max(lo,v)),
        localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}});
    for(const file of ['river','turned-soil','earth','city-roads','city-models','city','quarry-jobs','world-map'])
        vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',file+'.js'),'utf8'),ctx,{filename:file});
    const load=()=>ctx.forestEarth({x:-8,z:-8,width:17,depth:17,plants:[],heights:Array(289).fill(12)});
    return {ctx,load,plan:vm.runInContext('cityPlan',ctx),sites:vm.runInContext('quarrySites',ctx)};
}

test('Оба входа и добавленный карьер используют данные рабочих смен',()=>{
    const {ctx,sites}=setup(),map=ctx.createWorldAtlas({sites});
    const initial=map.read();
    assert.equal(initial.places.length,2);
    for(const site of sites){
        const p=initial.places.find(p=>p.site===site);
        assert.equal(p.name,site.name);assert.equal(p.x,site.x);assert.equal(p.z,site.z);
    }
    assert.equal(map.read(),initial);
    sites.push({id:'rock',name:'Новый карьер',x:50,z:11});
    assert.equal(map.read().places.length,3);
    sites[2].x=57;
    assert.equal(map.read().places[2].x,57);
    sites.pop();
    assert.equal(map.read().places.length,2);
});

test('Игровая стройка и её отмена обновляют ту же карту, сохранение восстанавливает одну постройку',()=>{
    const {ctx,load}=setup(),earth=load(),map=ctx.createWorldAtlas({earth});
    const homes=map=>map.read().places.filter(p=>p.kind==='house');
    assert.equal(homes(map).length,0);
    const a={x:0,z:0},b={x:1,z:1};
    assert.equal(earth.buildRoom(a,b,undefined,'foundation').count,4);
    assert.equal(homes(map)[0].name,'Фундамент');
    assert.ok(earth.buildRoom(a,b).count);
    const house=homes(map)[0];
    assert.equal(homes(map).length,1);assert.equal(house.name,'Дом');
    assert.equal(house.x,.5);assert.equal(house.z,.5);
    assert.equal(map.read().parts.filter(p=>p.kind==='wall').length,8);
    assert.equal(homes(ctx.createWorldAtlas({earth:load()}))[0].name,'Дом');
    earth.replayBuild();
    assert.equal(homes(map)[0].name,'Фундамент');
    earth.replayBuild();
    assert.equal(homes(map).length,0);
    assert.equal(map.read().parts.length,0);
});

test('План города обновляет адрес, название, поворот и удаление даже при равном числе объектов',()=>{
    const {ctx,plan}=setup(),map=ctx.createWorldAtlas({plan});
    const first=map.read();
    assert.ok(first.places.some(p=>p.name==='Школа'));
    assert.equal(map.read(),first);
    const o={t:'building',id:'school2',name:'Студия',s:'house',x:11,z:9,w:5,d:8,h:4,r:.7};
    const line={t:'road',id:'road',k:'lane',pts:[[10,8],[25,14]]};
    plan.setLayout({items:[o,line,{id:'square',t:'area',x:31,z:14,w:6,d:4}]});
    const second=map.read();
    assert.notEqual(second,first);assert.equal(map.read(),second);
    assert.ok(second.places.some(p=>p.name==='Студия'&&p.x===11&&p.z===9));
    assert.ok(second.parts.some(p=>p.r===.7&&p.w===5&&p.d===8));
    assert.ok(second.parts.some(p=>p.kind==='area'&&p.x===31));
    assert.ok(second.roads.some(r=>r.samples===plan.live.roads[0].samples));
    o.x=23;o.name='Новый клуб';line.pts[1][0]=32;
    plan.setLayout({items:[o,line,{id:'square',t:'area',x:35,z:14,w:6,d:4}]});
    assert.ok(map.read().places.some(p=>p.name===o.name&&p.x===23));
    assert.ok(!map.read().places.some(p=>p.name==='Студия'));
    plan.setLayout({items:[]});
    assert.equal(map.read().places.length,0);
    assert.equal(map.read().parts.length,0);
    assert.equal(map.read().roads.length,plan.roads.length);
});

test('Новые лавки, курятники, заборы и перенесённые предметы не требуют перезапуска',()=>{
    const {ctx}=setup();
    const business=[{id:'b1',x:12,z:15,yaw:1}],farm={coops:[],fences:new Map()},furniture={items:[]};
    const map=ctx.createWorldAtlas({estate:{lots:()=>({business})},shops:{veg:{name:'Овощная лавка'}},farm,furniture});
    assert.equal(map.read().places.length,0);
    business[0].shop={kind:'veg'};
    farm.coops.push({x:2,z:1,yaw:1});farm.fences.set('x:5,3',{x:5,z:3,axis:'x'});
    furniture.items.push({id:'chair',x:31,z:19,size:{x:1,z:1,y:1}});
    const before=map.read();
    assert.ok(before.places.some(p=>p.name==='Овощная лавка'&&p.x===12));
    assert.ok(before.places.some(p=>p.name==='Курятник'&&p.x===2.5));
    assert.ok(before.parts.some(p=>p.kind==='fence'&&p.z===2.5));
    assert.equal(map.read(),before);
    furniture.items[0].z=21;
    assert.ok(map.read().parts.some(p=>p.x===31&&p.z===21));
    business[0].shop=null;farm.coops.pop();farm.fences.clear();furniture.items.pop();
    assert.equal(map.read().places.length,0);assert.equal(map.read().parts.length,0);
});

test('Экземпляры 3D-карты следуют за каталогом моделей, точками интереса и изменённой дорогой',()=>{
    const {ctx,plan}=setup(),T=require('../walk/three.min.js');
    const model=plan.models.values().next().value;
    const landmarks=[],atlas=ctx.createWorldAtlas({plan,landmarks});
    const house={id:'model',t:'model',m:model.id,x:45,z:-32,r:Math.PI/2};
    plan.setLayout({items:[house]});
    assert.ok(atlas.read().roads[0].samples.every(p=>p.x<=plan.street.x0+.01));
    const view=()=>{
        const group=ctx.mapStructures(T,atlas.read(),()=>9);
        assert.ok(group.children.length<=4);
        const boxes=group.children.find(m=>m.isInstancedMesh);
        const poses=[],matrix=new T.Matrix4();
        for(let i=0;i<boxes.count;i++){
            boxes.getMatrixAt(i,matrix);
            assert.ok(matrix.elements.every(Number.isFinite));
            poses.push(matrix.clone());
        }
        return {poses,dots:group.getObjectByName('Atlas locations')?.geometry.attributes.position.count||0};
    };
    const first=view();
    assert.equal(first.dots,1);
    const pose=first.poses.find(m=>m.elements[12]===45&&m.elements[14]===-32);
    assert.ok(pose&&Math.abs(pose.elements[2]+model.w)<1e-5);
    landmarks.push({id:'new',x:19,z:22,w:2,d:3,h:5,name:'Маяк',color:'#275a83'});
    assert.equal(view().dots,2);
    house.x=60;house.z=-24;
    plan.setLayout({items:[house]});
    const moved=view().poses;
    assert.ok(moved.some(m=>m.elements[12]===60&&m.elements[14]===-24));
    assert.ok(!moved.some(m=>m.elements[12]===45&&m.elements[14]===-32));
    plan.setLayout({items:[]});landmarks.pop();
    assert.equal(view().dots,0);
});

test('На границе склонов земля атласа не закрывает фундамент и восстанавливается после сноса',()=>{
    const {ctx}=setup(),T=require('../walk/three.min.js');
    const plane=new T.PlaneGeometry(24,24,6,6).rotateX(-Math.PI/2);
    const pos=plane.attributes.position,restore=new Map();
    for(let i=0;i<pos.count;i++)pos.setY(i,10);
    const original=pos.array.slice();
    ctx.fitMapGround(plane,restore,[{kind:'foundation',x:4,z:-4,y:8,h:.5}]);
    assert.equal(restore.size,9);
    assert.ok(pos.getY(2*7+4)<8.5);
    assert.equal(pos.getY(4*7+2),10);
    ctx.fitMapGround(plane,restore,[]);
    assert.deepEqual(pos.array,original);
    assert.equal(restore.size,0);
});

test('Карта читает все переулки и дома Старого города, сборщик дорог сохраняет исходные районы',()=>{
    const {ctx,plan}=setup(),map=ctx.createWorldAtlas({plan}).read();
    const north=o=>o.item.id.startsWith('north-');
    const homes=plan.buildings.filter(north),lanes=plan.live.roads.filter(north);
    assert.equal(homes.length,12);assert.equal(lanes.length,4);
    for(const b of homes)assert.ok(map.places.some(p=>p.id==='city:'+b.id&&p.x===b.item.x&&p.z===b.item.z));
    for(const r of lanes)assert.ok(map.roads.some(o=>o.samples===r.samples));
    const {D}=require('../tools/harness').load({roads:false});
    assert.equal(D.filter(d=>!d.home&&!d.city).length,10);
});
