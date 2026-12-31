'use strict';
// Боковые и задние стены готовых домов: окна стоят внутри стены, не налезают друг на друга и на дверь.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const T=require('../walk/three.min.js'),{load,WALK}=require('../tools/harness');
const {ctx,plan:P}=load();
for(const f of ['city-details','city-facades'])vm.runInContext(fs.readFileSync(path.join(WALK,f+'.js'),'utf8'),ctx);
const walls=vm.runInContext('cityModelWalls',ctx),boards=vm.runInContext('cityModelBoards',ctx);
const city=fs.readFileSync(path.join(WALK,'city.js'),'utf8');

function merger(){
    const parts=[];
    return {parts,add(geo,x,y,z,ry=0){parts.push({geo,x,y,z,ry});return this;},
        box(w,h,d,x,y,z,ry){return this.add(new T.BoxGeometry(w,h,d),x,y,z,ry);},
        mesh(material,parent){const m=new T.Mesh(new T.BufferGeometry(),material);m.userData.parts=parts;parent.add(m);return m;}};
}
function build(id){
    const scene=new T.Group(),details=ctx.createCityDetails(T,{shared:new Set(),sky:null});
    const mat={window:new T.MeshBasicMaterial(),plinth:new T.MeshBasicMaterial()};
    const pane=(w,h)=>new T.PlaneGeometry(w,h);
    const n=ctx.cityModelFacades(T,scene,id,{details,merger,pane,mat,rnd:()=>.4});
    return {scene,n,mat};
}

test('У каждого жилого дома-модели в городе есть окна сбоку или сзади',()=>{
    const used=new Set(P.layout.items.filter(o=>o.t==='model').map(o=>P.models.get(o.m)).filter(m=>m.solid&&m.h>7).map(m=>m.file||m.id));
    // У ратуши и доходного дома настоящие окна со всех сторон.
    for(const id of ['townhall','tenement'])used.delete(id);
    assert.ok(used.size>=9);
    for(const id of used){assert.ok(walls[id],id);assert.ok(build(id).n>=6,id);}
    assert.equal(build('townhall').n,0);
});
test('Окна, цоколь и трубы лежат в пределах стены, окна не пересекаются',()=>{
    for(const [id,list] of Object.entries(walls))for(const w of list){
        const cols=[...w.cols].sort((a,b)=>a-b),rows=[...w.rows].sort((a,b)=>a-b);
        assert.ok(cols[0]-.7>=w.from&&cols.at(-1)+.7<=w.to,id+w.side+' края');
        assert.ok(rows[0]-.95>0&&rows.at(-1)+.9<=w.top,id+w.side+' высота');
        for(let i=1;i<cols.length;i++)assert.ok(cols[i]-cols[i-1]>1.45,id+w.side+' столбцы');
        for(let i=1;i<rows.length;i++)assert.ok(rows[i]-rows[i-1]>2,id+w.side+' ряды');
        if(w.door!=null)assert.ok(w.cols[w.door]!=null&&(rows.length<2||rows[1]-.85>2.65),id+w.side+' дверь');
    }
});
test('Мелочи одного дома — не больше двух сеток на общих материалах, без тяжёлой геометрии',()=>{
    for(const id of Object.keys(walls)){
        const {scene,mat}=build(id);
        assert.ok(scene.children.length<=2,id);
        for(const m of scene.children)assert.ok(m.userData.sharedGeo&&m.userData.mergeStatic,id);
        const trim=scene.children.find(m=>m.geometry.index);
        assert.ok(trim.geometry.index.count/3<4000,id+' '+trim.geometry.index.count/3);
        assert.ok(scene.children.some(m=>m.material===mat.window));
    }
});
test('Реклама пива с фотографий закрыта, кирпич настоящего размера',()=>{
    for(const id of ['twin','corner-shop','brick'])assert.ok(boards[id].length,id);
    // 14 рядов на картинке, ряд с раствором — около 8–9 см.
    const tile=Number(/brick_wall_001:([\d.]+),painted_brick/.exec(city)[1]);
    assert.ok(tile/14>.07&&tile/14<.1);
    assert.match(city,/cityModelFacades/);
    assert.match(fs.readFileSync(path.join(WALK,'index.html'),'utf8'),/city-facades\.js/);
});
test('Бортик крыши строится раньше общей сетки верхних стен, и у Дома культуры тоже',()=>{
    const v=fs.readFileSync(path.join(WALK,'city-venues.js'),'utf8'),made=v.indexOf('upper.mesh(plaster,roof)');
    assert.ok(made>v.indexOf('details.storefront(o,plan')&&made>v.indexOf('CultureHouse.facade(THREE'));
    // Сам бортик: четыре стенки того же материала, что стена под ним.
    const d=ctx.createCityDetails(T,{shared:new Set(),sky:null}),roof=new T.Group(),parts=merger();
    d.roof={kit(){},cover(){}};roof.userData.wall={parts,size:2};
    d.skyline({w:18,d:14,h:6.4,s:'culture',id:'culture'},d.batch(),roof);
    assert.equal(parts.parts.length,4);
});
