'use strict';
// 31.12.2026: плинтус, карниз и потолок в закрытых комнатах дома (interior-trim.js),
// и тёмные пунктирные щели на стыках секций стены (layWall в cottage-garden.js).
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');
function setup(){
    const ctx=vm.createContext({THREE,wallHeight:2.6,wallWidth:.16,wallKey:(x,z,a)=>a+':'+x+','+z});
    vm.runInContext(read('decor-data.js')+read('interior-trim.js')+';Object.assign(globalThis,{layInteriorTrim,interiorCells,floorGloss,decorFloors,decorWalls,decorLights,interiorTrim});',ctx);
    const landscape=new Map(),walls=new Map(),earth={landscape,walls,foundationAt:(x,z)=>landscape.get(x+','+z)};
    const wall=(x,z,axis,extra)=>walls.set(ctx.wallKey(x,z,axis),{x,z,axis,deck:1,...extra});
    for(let x=0;x<3;x++)for(let z=0;z<3;z++)landscape.set(x+','+z,{type:'foundation',x,z,deck:1});
    for(let i=0;i<3;i++){wall(i,0,'x');wall(i,3,'x');wall(0,i,'z');wall(3,i,'z');}
    const lay=opt=>{
        const p=[],faces=[],g={point:v=>p.push(v)-1,tri:(a,b,c)=>faces.push([p[a],p[b],p[c]]),quad(a,b,c,d){this.tri(a,b,c);this.tri(a,c,d);}};
        ctx.layInteriorTrim(THREE,g,earth,opt);
        return faces.map(f=>({f,n:new THREE.Vector3().subVectors(f[1],f[0]).cross(new THREE.Vector3().subVectors(f[2],f[0])).normalize(),
            c:f[0].clone().add(f[1]).add(f[2]).divideScalar(3)}));
    };
    return {ctx,earth,wall,lay};
}
const low=t=>t.c.y<1.2;
test('В закрытой комнате: потолок смотрит только вниз, плинтус — внутрь комнаты',()=>{
    const {lay}=setup(),all=lay();
    const ceiling=all.filter(t=>t.n.y<-.99&&Math.abs(t.c.y-3.596)<1e-6);
    assert.equal(ceiling.length,18);
    const fronts=all.filter(t=>low(t)&&Math.abs(t.n.y)<.01);
    assert.ok(fronts.length>=24);
    for(const t of fronts)assert.ok(t.n.x*(1-t.c.x)+t.n.z*(1-t.c.z)>0,'лицом в комнату');
    for(const t of all)for(const p of t.f)assert.ok(p.x>=-.4201||t.n.y<-.99,'не вылезает из стены');
});
test('В дверях плинтуса нет, под окном есть; у опущенной стены нет карниза',()=>{
    const {lay}=setup(),near=(t,x,z)=>Math.abs(t.c.x-x)<.45&&Math.abs(t.c.z-z)<.12;
    const door=lay({hole:k=>k==='x:1,0'?{bottom:0,top:2.1}:null});
    assert.equal(door.filter(t=>low(t)&&near(t,1,-.4)).length,0);
    assert.ok(door.some(t=>low(t)&&near(t,0,-.4)));
    assert.ok(lay({hole:k=>k==='x:1,0'?{bottom:.9,top:2.1}:null}).some(t=>low(t)&&near(t,1,-.4)));
    const cut=lay({low:k=>k==='x:1,0'}).filter(t=>t.c.y>3.4&&t.n.y>-.99&&near(t,1,-.4));
    assert.equal(cut.length,0);
});
test('Терраса без стены, балкон и гараж с воротами — без отделки',()=>{
    let s=setup();s.earth.walls.delete('x:1,0');assert.equal(s.lay().length,0);
    s=setup();s.wall(1,0,'x',{gate:true});assert.equal(s.lay().length,0);
    s=setup();s.earth.foundationAt(1,1).balcony=true;assert.equal(s.lay().length,0);
});
test('Ковёр матовый, паркет и мрамор блестят; светлые штукатурки есть в списке обоев',()=>{
    const {ctx}=setup();
    assert.equal(ctx.floorGloss('floor-wool_boucle'),0);assert.ok(ctx.floorGloss('floor-herringbone_parquet')>.3);assert.equal(ctx.floorGloss('marble-2'),1);
    for(const id of Object.keys(ctx.decorFloors))assert.ok(ctx.floorGloss('floor-'+id)>=0,id);
    for(const id of Object.keys(ctx.decorLights))assert.ok(ctx.decorWalls[id],id);
});
test('Стена из секций: на стыках нет торцов, на концах и у окна они остались',()=>{
    const src=read('cottage-garden.js'),to=src.indexOf('    // Under a staircase between storeys');
    const {ctx,earth}=setup();earth.walls.clear();
    for(let x=0;x<4;x++)earth.walls.set('x:'+x+',0',{x,z:0,axis:'x',deck:1,material:'m'});
    Object.assign(ctx,{earth,slice:null,foundationMaterials:{m:{scale:1}},scanStoreys(){},stairGaps:[],hash:()=>.5,V:(x,y,z)=>new THREE.Vector3(x,y,z),wallOpenings:new Map(),
        wallBounds:w=>({x:w.x,z:w.z-.5,width:1,depth:.16})});
    vm.runInContext(src.slice(src.indexOf('    const sideNormal='),to)+';globalThis.layWall=layWall;',ctx);
    const ends=()=>{const out=[],p=[];const g={point:v=>p.push(v)-1,quad(...q){const v=q.map(i=>p[i]);if(v.every(a=>a.x===v[0].x))out.push([v[0].x,Math.min(...v.map(a=>a.y)),Math.max(...v.map(a=>a.y))]);}};
        for(const w of earth.walls.values())ctx.layWall(g,w,null);return out;};
    assert.deepEqual(ends().map(e=>e[0]).sort(),[-.5,3.5]);
    ctx.wallOpenings.set('x:1,0',{bottom:.9,top:2.1});
    const at=ends().filter(e=>e[0]===.5||e[0]===1.5);
    assert.equal(at.length,2);for(const [,a,b] of at)assert.ok(Math.abs(a-1.9)<1e-9&&Math.abs(b-3.1)<1e-9,'торец только в проёме окна');
});
