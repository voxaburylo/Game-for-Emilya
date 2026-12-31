'use strict';
// Форма крыши (31.12.2026): крылья дома сходятся ровной ендовой, лишние куски не торчат,
// вся крыша без дыр. Раньше двускатные крыши пристроек врезались друг в друга.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/roof.js'),'utf8'),ctx);
const house=(w,d,inside=()=>true)=>{const out=[];for(let x=0;x<w;x++)for(let z=0;z<d;z++)if(inside(x,z))out.push({x,z});return out;};
const shapes={
    box:house(5,4),strip:house(1,6),square:house(4,4),
    L:house(9,9,(x,z)=>x<4||z<4),T:house(9,8,(x,z)=>z<4||x>2&&x<6),U:house(9,7,(x,z)=>z<3||x<3||x>5),
    plus:house(9,9,(x,z)=>x>2&&x<6||z>2&&z<6),steps:house(8,8,(x,z)=>x+z<8),
    porch:house(11,9,(x,z)=>x<4||x<9&&z<4||x>=9&&z<3),ring:house(7,7,(x,z)=>x<2||x>4||z<2||z>4),narrow:house(7,5,(x,z)=>x<3||x>3||z===2),
};
const inPoly=(pts,x,z)=>{let s=0;for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length],c=(b[0]-a[0])*(z-a[2])-(b[2]-a[2])*(x-a[0]);if(Math.abs(c)<1e-9)continue;if(s&&Math.sign(c)!==s)return false;s=Math.sign(c);}return true;};
const yOn=(s,x,z)=>.85*(s.D-s.dx*x-s.dz*z);
for(const gable of [false,true])for(const [name,cells] of Object.entries(shapes))test(`${gable?'двускатная':'общая'}: ${name}`,()=>{
    const r=ctx.roofShape(cells,{gable});
    // каждая точка над домом накрыта ровно одним куском, и это верхний кусок
    for(const c of cells)for(const [dx,dz] of [[.137,.211],[-.31,.17],[.23,-.41],[-.07,-.29]]){
        const x=c.x+dx,z=c.z+dz,over=r.slopes.filter(p=>inPoly(p.points,x,z));
        assert.equal(over.length,1,`${over.length} кусков над ${x},${z}`);
        assert.ok(Math.abs(yOn(over[0].slope,x,z)-r.height(x,z))<1e-6);
        assert.ok(r.height(x,z)>.85*.5-1e-6,'ниже стен');
    }
    for(const p of r.slopes)for(const q of p.points)assert.ok(q[1]<=r.height(q[0],q[2])+1e-4&&q[1]>=-1e-6);
    for(const f of r.folds)for(const t of [.1,.5,.9]){
        const q=f.a.map((v,i)=>v+(f.b[i]-v)*t);assert.ok(Math.abs(q[1]-r.height(q[0],q[2]))<1e-4,'конёк не на крыше');
    }
    // над каждой наружной стеной до самой черепицы нет дыры (31.12.2026: у двух фронтонов в одной стене была)
    const own=new Set(cells.map(c=>c.x+','+c.z));
    for(const c of cells)for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        if(own.has((c.x+dx)+','+(c.z+dz)))continue;
        const x=c.x+dx*.5+(dz?.137:0),z=c.z+dz*.5+(dx?.137:0),low=.85*.5,top=r.height(x,z);
        for(const t of [.2,.5,.8]){
            const y=low+(top-low)*t;if(top-low<.02)continue;
            const n=r.gables.filter(g=>g.dx===dx&&g.dz===dz&&Math.abs(g.at-(dx?x:z))<1e-6&&inPoly(g.points.map(p=>[dx?p[2]:p[0],0,p[1]]),dx?z:x,y)).length;
            if(gable)assert.equal(n,1,`${n} стен над ${x},${z} на высоте ${y}`);
        }
    }
    // свес идёт вокруг всего дома: у общей крыши каждый конец встречает соседний
    // (кроме щели в одну клетку: там карнизы двух крыльев смыкаются)
    if(!gable&&name!=='narrow')for(const e of r.eaves)assert.ok(e.turnA&&e.turnB,'разрыв карниза');
});
test('у простого дома один конёк, у дома буквой Г — ендова, а на дальней стене нет лишнего фронтона',()=>{
    const count=(r,k)=>r.folds.filter(f=>f.kind===k).length;
    const box=ctx.roofShape(shapes.box,{gable:true});
    assert.deepEqual([count(box,'ridge'),count(box,'valley'),box.gables.length,box.eaves.length],[1,0,2,2]);
    const hip=ctx.roofShape(shapes.box);
    assert.deepEqual([count(hip,'ridge'),count(hip,'valley'),hip.eaves.length],[5,0,4]);
    const L=ctx.roofShape(shapes.L);
    assert.equal(count(L,'valley'),1);
    const T=ctx.roofShape(shapes.T,{gable:true});
    assert.equal(count(T,'valley'),2);
    assert.equal(T.gables.length,3);
});
// Готовая крыша на доме: сетки, материалы, повторное использование.
function build(cells,style,kind='red'){
    const THREE=require('../walk/three.min.js'),el=()=>({style:{},append(){},replaceChildren(){},setAttribute(){},addEventListener(){}});
    const c=vm.createContext({document:{head:el(),body:el(),createElement:el,addEventListener(){}},wallHeight:2.6,wallWidth:.16,wallKey:(x,z,a)=>a+':'+x+','+z,
        localStorage:{getItem:k=>k.endsWith('roofStyle')?JSON.stringify({style,color:kind}):null,setItem(){}}});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/roof.js'),'utf8'),c);
    const landscape=new Map(),walls=new Map(),brick=new THREE.MeshLambertMaterial();
    const earth={landscape,walls,revision:1,foundationAt:(x,z)=>landscape.get(Math.round(x)+','+Math.round(z))};
    const own=new Set(cells.map(q=>q.x+','+q.z)),wall=(x,z,axis)=>walls.set(axis+':'+x+','+z,{x,z,axis,deck:0,material:'brick'});
    for(const {x,z} of cells){
        landscape.set(x+','+z,{type:'foundation',x,z,deck:0});
        if(!own.has(x+','+(z-1)))wall(x,z,'x');if(!own.has(x+','+(z+1)))wall(x,z+1,'x');
        if(!own.has((x-1)+','+z))wall(x,z,'z');if(!own.has((x+1)+','+z))wall(x+1,z,'z');
    }
    const scene=new THREE.Scene(),roofs=c.createRoofs({...THREE,TextureLoader:class{load(){return new THREE.Texture();}}},scene,earth,{wallFace:()=>({material:brick,scale:1,tint:0xffffff})});
    roofs.update();
    return {THREE,earth,roofs,group:scene.getObjectByName('roofs'),brick};
}
for(const [style,kind] of [['hip','red'],['hip','slates'],['gable','sheet'],['gable','reed'],['gable','red'],['flat','red']])test(`сетка крыши: ${style}, ${kind}`,()=>{
    const {THREE,group,brick}=build(shapes.porch,style,kind),e1=new THREE.Vector3(),e2=new THREE.Vector3(),p=new THREE.Vector3(),n=new THREE.Vector3();
    assert.equal(group.children.length,1);
    const meshes=group.children[0].children;
    assert.ok(meshes.length<=3,'одна крыша — не больше трёх вызовов отрисовки');
    assert.equal(meshes.some(m=>m.material===brick),style!=='hip','фронтон и парапет продолжают стену дома');
    let tris=0;
    for(const m of meshes){
        const pos=m.geometry.attributes.position,nor=m.geometry.attributes.normal;
        for(const a of Object.values(m.geometry.attributes))for(const v of a.array)assert.ok(Number.isFinite(v));
        for(let i=0;i<pos.count;i+=3){
            tris++;p.fromBufferAttribute(pos,i);e1.fromBufferAttribute(pos,i+1).sub(p);e2.fromBufferAttribute(pos,i+2).sub(p);
            e1.cross(e2);if(e1.lengthSq()<1e-10)continue;
            assert.ok(e1.dot(n.fromBufferAttribute(nor,i))>0,'грань вывернута: будет тёмной и без снега');
        }
    }
    assert.ok(tris<2600,`${tris} треугольников`);
});
test('крыша не строится заново, когда рядом копают, и меняется вместе со стенами дома',()=>{
    const {earth,roofs,group}=build(shapes.L,'gable'),was=group.children[0];
    earth.landscape.set('30,30',{type:'bed',x:30,z:30});earth.revision++;roofs.update();
    assert.equal(group.children[0],was);
    [...earth.walls.values()][0].material='stone';earth.revision++;roofs.update();
    assert.notEqual(group.children[0],was);assert.equal(group.children.length,1);
    earth.walls.delete([...earth.walls.keys()][0]);earth.revision++;roofs.update();
    assert.equal(group.children.length,0,'открытая комната без крыши');
});
