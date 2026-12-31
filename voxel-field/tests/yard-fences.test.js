'use strict';
// Двор (31.12): заборы, калитка и мощёные дорожки у дома.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const {context:c,THREE:T,noop}=require('../tools/actor-harness');
const source=name=>fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8');
Object.assign(c,{performance,atob,setInterval:noop,setTimeout:noop,wallKey:(x,z,axis)=>axis+':'+x+','+z,Image:class{},window:c});
const pen=new Proxy({},{get:()=>noop,set:()=>true});
c.document.querySelector=()=>null;
c.document.createElement=()=>({style:{},dataset:{},getContext:()=>pen,setAttribute:noop,addEventListener:noop});
for(const file of ['fence-rustic','debris','farm'])vm.runInContext(source(file),c,{filename:file});
const shapes=vm.runInContext(source('cottage-garden').match(/const cottageShapes = [\s\S]*?\n\}\)\(\);/)[0]+'cottageShapes',vm.createContext({Math,Map,Set}));

async function yard(fences,ground=()=>0){
    c.localStorage={getItem:()=>JSON.stringify({coops:[],fences,hens:[]}),setItem:noop};
    const earth={terrainRevision:1,revision:1,walls:new Map(),family:{harvest:{},coins:99},touch:()=>true},scene=new T.Scene();
    const farm=c.createFarm(T,scene,{earth,ground,message:noop});await farm.ready;
    const spans=()=>{const list=[];scene.traverse(o=>{if(o.isInstancedMesh&&o.count)list.push(o);});return list;};
    return {farm,scene,spans};
}
const gate={x:0,z:0,axis:'x',gate:true},plank={x:1,z:0,axis:'x'};

test('posts of every fence go into the ground, so nothing hangs on a slope',async()=>{
    const {farm}=await yard([]);
    for(const id of ['wood','rustic','gate']){
        const g=farm.props.fence(id).geometry;g.computeBoundingBox();
        assert.ok(g.boundingBox.min.y<=-.3,id+' '+g.boundingBox.min.y);
        assert.ok(g.attributes.position.count/3<320,id+' stays light: '+g.attributes.position.count/3);
    }
});

test('a fence built during the game casts a shadow like the ones from the save',async()=>{
    const {farm,spans}=await yard([gate,plank]);
    assert.equal(spans().length,3);           // пролёт, столбы калитки, створка
    for(const m of spans())assert.ok(m.castShadow&&m.receiveShadow);
    assert.ok(farm.fences.size===2);
});

test('old broken pieces keep their numbers: posts and boards first, iron never becomes a piece',async()=>{
    const {farm}=await yard([]);
    const parts=id=>c.splitParts(T,farm.props.fence(id).geometry);
    assert.equal(parts('wood').length,5);assert.equal(parts('gate').length,10);
    const wood=parts('wood');
    assert.ok(wood[0].half[1]>.5&&wood[1].half[1]>.5);
    assert.deepEqual(Array.from(wood.slice(2),p=>Math.round(p.center.y*100)),[30,62,94]);
    // Материал берёт цвет вершин: без него половинки доски были бы чёрными.
    for(const p of c.fenceFracture(T,wood).parts)assert.ok(p.geometry.attributes.color,'color');
});

test('the gate opens away from the resident, closes behind them and stays shut for animals',async()=>{
    const {farm,spans}=await yard([gate,{...gate,x:6}]);
    const leaf=spans().at(-1),m=new T.Matrix4(),tip=i=>{leaf.getMatrixAt(i,m);return new T.Vector3(.43,.5,0).applyMatrix4(m);};
    const shut=tip(0),far=tip(1);
    const walk=(z,n=40)=>{for(let i=0;i<n;i++)farm.update(.05,{x:0,y:0,z});};
    walk(5);assert.ok(tip(0).distanceTo(shut)<1e-6,'nobody near');
    walk(.4);assert.ok(tip(0).z<-1.1,'pushed away from +Z: '+tip(0).z);
    walk(-1.4);assert.ok(tip(0).z<-1.1,'does not hit the one who passed');
    assert.ok(tip(1).distanceTo(far)<1e-6,'the other gate is still');
    walk(-6,80);assert.ok(tip(0).distanceTo(shut)<.01,'closed');
    walk(-1.4);assert.ok(tip(0).z>.1,'from the other side it opens the other way');
    assert.ok(farm.fences.get('x:0,0').gate);
});

test('removing one gate by a machine takes its leaf away too',async()=>{
    const {farm,spans}=await yard([gate,{...gate,x:6}]);
    farm.debris.burst=()=>Promise.resolve(true);
    const live=spans().filter(m=>m.count===2);assert.equal(live.length,2);
    assert.equal(farm.smash(0,-.5,1,0,1,3),1);
    for(const m of live)assert.equal(m.count,1);
});

const land=cells=>new Map(cells.map(([x,z,material='path'])=>[x+','+z,{x,z,type:'path',material}]));
test('boards of one deck all run the same way, a narrow walk keeps its own turns',()=>{
    const deck=[];for(let x=0;x<4;x++)for(let z=0;z<3;z++)deck.push([x,z,'boardPath']);
    const runs=shapes.deckRuns(land([...deck,[1,3,'boardPath'],[1,4,'boardPath']]));
    assert.deepEqual([...new Set(deck.map(([x,z])=>runs.get(x+','+z)))],[false]);
    assert.equal(runs.get('1,4'),true);
});

test('the uneven stone edge leaves no gaps: shared corners move together, inner ones stay',()=>{
    const map=land([[0,0],[1,0],[0,1],[1,1],[2,0]]);
    assert.deepEqual([...shapes.raggedEdge(.5,.5,map)],[0,0]);
    assert.deepEqual([...shapes.raggedEdge(.5,0,map)],[0,0]);
    const [dx,dz]=shapes.raggedEdge(-.5,-.5,map);assert.ok(dx>0&&dz>0&&dx<.25);
    const side=shapes.raggedEdge(-.5,.25,map);assert.ok(side[0]>0&&side[1]===0);
});
