'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {world,ctx,field,plan,riverLevel}=load();
world.frontier=field;
ctx.performance=performance;
for(const name of ['grass-blades.js','cottage-garden.js','fishing-piers.js','garden-light.js']){
    vm.runInContext(fs.readFileSync(path.join(WALK,name),'utf8'),ctx,{filename:name});
}

function meadow(mobile,allow,pressed){
    const grass=ctx.createGrassBlades(THREE,{scene:new THREE.Scene(),mobile,ground:()=>5,
        allow,pressed,walker:{value:new THREE.Vector3()},budgetMs:Infinity});
    grass.update(0,0);
    return grass;
}
function heights(mesh){
    const roots=new Map(),m=mesh.instanceMatrix.array;
    for(let i=0;i<mesh.count*16;i+=16)roots.set(m[i+12]+','+m[i+14],m[i+5]);
    return roots;
}
// Ближняя и дальняя сетки травы вместе.
const meadowHeights=grass=>new Map([...heights(grass.mesh),...heights(grass.far)]);

for(const mobile of [true,false]){
    test('Высокие листья гнутся посередине, редкая трава ниже при том же бюджете геометрии '+(mobile?'на телефоне':'на ПК'),()=>{
        const {mesh}=meadow(mobile,()=>1);
        const {uv}=mesh.geometry.attributes;
        assert.equal(mesh.geometry.index.count/3,mobile?16:24);
        assert.ok(uv.array.some((value,i)=>i%2===1&&value>0&&value<1));
        const dense=heights(mesh),edge=heights(meadow(mobile,()=>.12).mesh);
        assert.ok(edge.size>20&&edge.size<dense.size);
        for(const [root,h] of edge)assert.ok(h<dense.get(root)*.6);
    });
    test('Полевые цветы остаются у своих корней и исчезают в колее '+(mobile?'на телефоне':'на ПК'),()=>{
        let pressed=false;
        const grass=meadow(mobile,()=>1,()=>pressed),{flowers,update,forget}=grass;
        assert.ok(flowers.count>0&&flowers.count<=(mobile?160:430));
        const roots=meadowHeights(grass),buds=heights(flowers);
        for(const [root,h] of buds)assert.equal(h,roots.get(root));
        for(const attr of [flowers.instanceColor,flowers.instanceMatrix,flowers.geometry.attributes.grassReach]){
            assert.deepEqual(attr.updateRanges,[{start:0,count:flowers.count*attr.itemSize}]);
        }
        const version=flowers.instanceMatrix.version;
        update(.3,.4);
        assert.equal(flowers.instanceMatrix.version,version);
        pressed=true;forget();update(0,0);
        assert.equal(flowers.count,0);
        assert.equal(flowers.visible,false);
        pressed=false;forget();update(0,0);
        assert.deepEqual(heights(flowers),buds);
    });
}

test('Подлесок растёт у реки, оставляя свободными тропы, площадки под дома и подходы к воде',()=>{
    const plants=JSON.stringify(world.plants);
    const shrubs=ctx.valleyShrubs(world);
    assert.deepEqual(shrubs,ctx.valleyShrubs(world));
    assert.equal(JSON.stringify(world.plants),plants);
    const cells=new Set(),pad=vm.runInContext('homePlotRules.pad',ctx);
    let shore=0;
    for(const [x,z] of shrubs){
        const y=ctx.surveyHeight(world,x,z);
        assert.ok(!cells.has(x+','+z));
        cells.add(x+','+z);
        assert.ok(y>=riverLevel+.6&&!ctx.fishingPierClear(x,z,y));
        assert.ok(!plan.paved(x,z)&&field.trailDistance(x,z)>=2.3);
        assert.ok(Math.abs(world.trail[z-world.z]-x)>=2.3);
        for(const p of Object.values(world.homePads))assert.ok(Math.max(Math.abs(x-p.x),Math.abs(z-p.z))>pad+1);
        if(y<riverLevel+4)shore++;
    }
    assert.ok(shore>0&&shore<shrubs.length);
});

test('Прозрачность реки плавно меняется от мелководья к глубине',()=>{
    const alpha=vm.runInContext('riverAlpha',ctx);
    assert.ok(alpha(0)<=.21&&alpha(1)>=.93&&alpha(1)<=1);
    for(let i=1;i<=100;i++)assert.ok(alpha(i/100)>alpha((i-1)/100));
});

test('Контактная тень исчезает при расчистке клетки и возвращается после отмены',()=>{
    const light=ctx.createGardenLight(THREE,new THREE.Scene(),{x:-32,z:-32,plants:[]},()=>5,new THREE.DirectionalLight());
    const mat=new THREE.MeshLambertMaterial();
    light.applyTerrain(mat);
    const shader={uniforms:{},vertexShader:'',fragmentShader:''};
    mat.onBeforeCompile(shader);
    const map=shader.uniforms.gardenShade.value;
    const mesh=new THREE.InstancedMesh(new THREE.BufferGeometry(),mat,1);
    const chunks=new Map();
    function shade(scale){
        mesh.setMatrixAt(0,new THREE.Matrix4().makeScale(scale,scale,scale));
        mesh.instanceMatrix.needsUpdate=true;
        light.syncShrubs(mesh);
        light.focus(0,0,chunks);
        const {width,data}=map.image;
        return data[4*(width+1)*width/2+1];
    }
    const contact=shade(1);
    assert.ok(contact>0);
    const version=map.version;
    light.syncShrubs(mesh);
    light.focus(0,0,chunks);
    assert.equal(map.version,version);
    assert.equal(shade(0),0);
    assert.equal(shade(1),contact);
});

for(const mobile of [true,false]){
    test('Виды полевых цветов и высота стеблей устойчивы при переходе между чанками '+(mobile?'на телефоне':'на ПК'),()=>{
        const {flowers,update}=meadow(mobile,()=>1);
        const {bloomShape}=flowers.geometry.attributes;
        assert.ok(bloomShape,'Нужны разные силуэты соцветий');
        const profile=()=>{
            const plants=new Map(),mat=flowers.instanceMatrix.array;
            for(let i=0;i<flowers.count;++i){
                const key=mat[16*i+12]+','+mat[16*i+14];
                plants.set(key,[...bloomShape.array.slice(i*3,i*3+3),...flowers.instanceColor.array.slice(i*3,i*3+3)]);
            }
            return plants;
        };
        const first=profile();
        assert.ok(new Set([...first.values()].map(p=>p[1])).size>=3);
        assert.deepEqual(bloomShape.updateRanges,[{start:0,count:flowers.count*3}]);
        update(2,0);
        let common=0;
        for(const [key,bud] of profile())if(first.has(key)){
            assert.deepEqual(bud,first.get(key));
            common++;
        }
        assert.ok(common>10);
        update(-70,-120);
        update(0,0);
        assert.deepEqual(profile(),first);
    });
}

test('Подлесок не перекрывает тропу, сухой верх склона отличается от поймы и леса',()=>{
    const {woodlandPlant}=ctx;
    for(const t of field.trails){
        const u=(t.from+t.to)/2,v=t.f(u);
        const x=t.along==='z'?v:u,z=t.along==='z'?u:v;
        assert.equal(woodlandPlant(field,x,z,10,.85,0),null);
    }
    const open={trailDistance:()=>Infinity};
    const types=(y,grove)=>new Set(Array.from({length:400},(_,i)=>
        woodlandPlant(open,i%20,Math.floor(i/20),y,grove,field.hash(i,5,76))));
    assert.deepEqual(types(riverLevel+1,0),new Set(['wild_grass']));
    assert.ok(types(11,.92).has('wild_fern'));
    assert.ok(types(11,0).has('wild_flowers'));
    assert.deepEqual(types(32,0),new Set(['wild_grass','wild_heather',null]));
});

test('Осыпь следует склону, не меняет физику и вместе с подлеском исчезает над срезом',()=>{
    const {ctx,field}=load();
    ctx.THREE=THREE;
    const scene=new THREE.Scene(),templates=new Map();
    const mat=new THREE.MeshLambertMaterial();
    for(const type of [...field.types,'wild_fern','wild_bush','wild_grass','wild_flowers','wild_heather']){
        const g=new THREE.BoxGeometry(1,1,1);g.computeBoundingBox();
        templates.set(type,{geometry:g,material:mat});
    }
    const chunk=field.chunk(2,-2),before=JSON.stringify(chunk.props),heights=chunk.heights.slice();
    const stones=ctx.slopeStones(field,chunk);
    assert.ok(stones.length>0&&stones.length<=64);
    assert.deepEqual(stones,ctx.slopeStones(field,chunk));
    assert.deepEqual(chunk.heights,heights);
    assert.equal(JSON.stringify(chunk.props),before);
    for(const p of stones){
        assert.ok(p.x>chunk.x&&p.z>chunk.z&&p.x<chunk.x+32&&p.z<chunk.z+32);
        assert.equal(p.y,field.height(p.x,p.z));
        assert.ok(p.width*.24<.15&&field.trailDistance(p.x,p.z)>=1.8);
    }
    vm.runInContext(fs.readFileSync(path.join(WALK,'landscape-view.js'),'utf8'),ctx);
    const forest=ctx.frontierScene(field,scene,true,templates,null,mat,{felled:new Set()},[],new Map(),mat,ctx.landscapeView(THREE));
    const update=()=>forest.update(71,-53);
    update();
    const tile=forest.chunks.get('2,-2');
    const cover=tile.models.filter(m=>m.userData.plants);
    const rock=cover.find(m=>m.userData.type==='scree');
    const leaf=cover.find(m=>m.userData.type!=='scree');
    const m=new THREE.Matrix4();
    for(const mesh of [rock,leaf]){
        const {x,z}=mesh.userData.plants[0];
        mesh.getMatrixAt(0,m);
        const original=m.clone();
        assert.ok(m.determinant()>0);
        field.ruts.grade(Math.floor(x+.5)-.5,Math.floor(z+.5)-.5,-1,0);
        field.ruts.commit();update();
        mesh.getMatrixAt(0,m);
        assert.equal(m.determinant(),0);
        field.ruts.restore([],[]);update();
        mesh.getMatrixAt(0,m);
        assert.deepEqual(m,original);
    }
    forest.update(-170,-98);
    assert.ok(cover.every(mesh=>!scene.children.includes(mesh)));
    update();
    const returned=forest.chunks.get('2,-2').models.find(m=>m.userData.type==='scree');
    assert.deepEqual(returned.instanceMatrix.array,rock.instanceMatrix.array);
});

test('Рогоз меняет силуэт и оттенок без смещения корней или изменения посадок игрока',()=>{
    const bank=vm.createContext({
        riverLevel,fieldWind:{material:mat=>mat},matchMedia:()=>({matches:true}),
        fetch:()=>Promise.reject(new Error('Офлайн'))
    });
    vm.runInContext(fs.readFileSync(path.join(WALK,'cottage-garden.js'),'utf8'),bank);
    const scene=new THREE.Scene(),ground=()=>riverLevel+.1;
    const plants=[.1,.8,.4].map((seed,i)=>({x:4+i,y:ground(),z:18,seed,
        kind:'cattail',size:1.2,planted:i===2}));
    const update=bank.createBankFoliage(THREE,scene,()=>plants,new THREE.MeshBasicMaterial(),ground);
    update(4,18);
    const mesh=scene.children.find(m=>m.count===plants.length&&m.geometry.getAttribute('color'));
    const m=new THREE.Matrix4(),scales=[],colors=[];
    for(let i=0;i<plants.length;i++){
        mesh.getMatrixAt(i,m);
        assert.ok(new THREE.Vector3().setFromMatrixPosition(m).distanceTo(plants[i])<1e-5);
        scales.push(new THREE.Vector3().setFromMatrixScale(m));
        colors.push(new THREE.Color());mesh.getColorAt(i,colors[i]);
    }
    assert.notEqual(scales[0].x,scales[1].x);
    assert.notEqual(colors[0].r,colors[1].r);
    assert.ok(scales[2].distanceTo(new THREE.Vector3(1.2,1.2,1.2))<1e-5);
    assert.equal(colors[2].getHex(),0xffffff);
});

test('Перевал разделяет две вершины, соседние чанки дальнего хребта стыкуются с опорой ног',()=>{
    const saddle=field.height(84,-54);
    assert.ok(field.height(84,-57)>saddle+.3&&field.height(84,-51)>saddle+.2);
    const west=field.chunk(17,13),east=field.chunk(18,13),n=field.size;
    for(let j=0;j<=n;j++){
        assert.equal(west.heights[j*(n+1)+n],east.heights[j*(n+1)]);
        assert.equal(east.heights[j*(n+1)],Math.fround(field.height(east.x,east.z+j)));
    }
    // The rendered triangles and the physics sampler must agree between nodes too.
    for(let i=0;i<n;i++){
        const k=30*(n+1)+i,h=east.heights;
        const y=.5*h[k]+.25*(h[k+1]+h[k+n+1]);
        assert.ok(Math.abs(field.height(east.x+i+.25,east.z+30.25)-y)<1e-5);
    }
    field.chunk(-4,-7);
    assert.deepEqual(field.chunk(18,13).heights,east.heights);
});

test('Пеший переход через седловину и вдоль горной тропы при 15, 30 и 60 Гц',()=>{
    vm.runInContext(fs.readFileSync(path.join(WALK,'physics.js'),'utf8'),ctx);
    for(const hz of [15,30,60]){
        for(const point of [d=>[84,-58+d],d=>[-114+d,field.trails[3].f(-114+d)]]){
            const body=ctx.createBodyPhysics({floor:field.height,steps:()=>[]});
            const [x,z]=point(0),p={x,z,y:0};
            body.update(p,0,0);
            for(let i=1;i<=hz*5;i++){
                const [tx,tz]=point(i*2/hz);
                assert.equal(body.reach(p.x,p.z,tx,tz,p.y),'walk');
                p.x=tx;p.z=tz;
                assert.equal(body.update(p,1/hz,2).falling,false);
                assert.ok(Math.abs(p.y-field.height(tx,tz))<1e-5);
            }
        }
    }
});

test('На высоких участках и тропе сохраняются прежние отметки, срез на перевале переживает загрузку',()=>{
    const {field:f}=load();
    for(const [x,z,y] of [[71.5,-57.5,36.4616824],[-84.5,-90.5,45.2247780],
        [-112,f.trails[3].f(-112),48.6522053],[-108,f.trails[3].f(-108),44.8338154]]){
        assert.ok(Math.abs(f.height(x,z)-y)<1e-6);
    }
    const x=84.5,z=-56.5,y=f.height(x,z);
    f.ruts.grade(x,z,-.6,.03);f.ruts.commit();
    const cut=f.height(x,z),digs=f.ruts.packDigs();
    assert.ok(cut<y-.5);
    f.ruts.restore([],[]);
    assert.equal(f.height(x,z),y);
    f.ruts.restore([],digs);
    assert.ok(Math.abs(f.height(x,z)-cut)<.001);
});

for(const mobile of [true,false]){
    const device=mobile?'телефон':'ПК';
    test('Речная галька возвращается на место и не появляется на посадках и грядках, '+device,()=>{
        const scene=new THREE.Scene(),y=riverLevel+.08;
        let bed=false,built=false;
        const earth={bedAt:()=>bed,landscapeAt:()=>built,scraped:new Set()};
        const update=ctx.bankPebbles(THREE,scene,mobile,()=>y,earth);
        const stones=scene.children[0],plant={kind:'cattail',x:50,z:450,y,seed:.42};
        update([plant],50,450);
        assert.ok(stones.count>2&&stones.visible);
        const original=stones.instanceMatrix.array.slice(0,16*stones.count);
        const tones=new Set();
        for(let i=0;i<stones.count;i++){
            assert.ok(original[i*16+13]<y&&original[i*16+13]>y-.02);
            tones.add(stones.instanceColor.getX(i));
        }
        assert.ok(tones.size>1);
        update([plant],-100,-100);
        assert.equal(stones.visible,false);
        update([{...plant,planted:true}],50,450);
        assert.equal(stones.count,0);
        bed=true;update([plant],50,450);
        assert.equal(stones.count,0);
        bed=false;built=true;update([plant],50,450);
        assert.equal(stones.count,0);
        built=false;update([plant],50,450);
        assert.deepEqual(stones.instanceMatrix.array.slice(0,16*stones.count),original);
        update(Array.from({length:50},(_,i)=>({...plant,x:50+i*.12})),50,450);
        assert.equal(stones.count,mobile?108:216);
    });
    test('Колосья используют те же стебли и число треугольников, что и полевые цветы, '+device,()=>{
        const {flowers}=meadow(mobile,()=>1),g=flowers.geometry;
        const {position,earPosition,uv,bloomShape}=g.attributes;
        assert.equal(g.index.count/3,31);
        assert.ok(earPosition&&earPosition.count===position.count);
        const stalk=new THREE.Vector3(),ear=new THREE.Vector3();
        let taller=false;
        for(let i=0;i<position.count;i++){
            stalk.fromBufferAttribute(position,i);ear.fromBufferAttribute(earPosition,i);
            if(uv.getX(i)===0)assert.deepEqual(ear,stalk);
            else if(ear.y>stalk.y+.08)taller=true;
        }
        assert.ok(taller);
        const ears=Array.from({length:flowers.count},(_,i)=>bloomShape.getY(i)).filter(y=>y<0);
        assert.ok(ears.length>0&&ears.length<flowers.count);
    });
}

for(const mobile of [true,false]){
    const device=mobile?'телефон':'ПК';
    test('У края дорожки трава редеет только с разрешённой стороны, '+device,()=>{
        const dense=meadowHeights(meadow(mobile,()=>1));
        let path=true;
        const grass=meadow(mobile,x=>path&&x<0?0:1);
        const fringe=meadowHeights(grass);
        const strip=roots=>[...roots.keys()].filter(k=>Number(k.split(',')[0])<.24);
        assert.ok(strip(fringe).length>0);
        for(const key of fringe.keys())assert.ok(Number(key.split(',')[0])>=0);
        const allowed=new Map([...dense].filter(([key])=>Number(key.split(',')[0])>=0));
        assert.ok(strip(fringe).length<strip(allowed).length*.83,'край должен быть реже середины');
        for(const [key,h] of allowed)if(Number(key.split(',')[0])>=.5)assert.equal(fringe.get(key),h);
        path=false;
        grass.forget({x0:-12,x1:0,z0:-12,z1:12});
        grass.update(0,0);
        assert.deepEqual(meadowHeights(grass),dense);
    });
    test('Под кувшинками видна галька только на мелководье, '+device,()=>{
        const scene=new THREE.Scene(),earth={bedAt:()=>false,landscapeAt:()=>false,scraped:new Set()};
        let depth=.32;
        const update=ctx.bankPebbles(THREE,scene,mobile,()=>riverLevel-depth,earth);
        const plant={kind:'lily',x:50,z:450,y:riverLevel+.025,seed:.42};
        update([plant],50,450);
        const stones=scene.children[0];
        assert.ok(stones.count>=3);
        for(let i=0;i<stones.count;i++)assert.ok(stones.instanceMatrix.array[16*i+13]<riverLevel-depth);
        for(depth of [1.7,-.2]){
            update([plant],50,450);
            assert.equal(stones.count,0);
        }
    });
}

test('Узкую тропу внутри метровой клетки проверяем в точке корня',()=>{
    const grass=ctx.createGrassBlades(THREE,{scene:new THREE.Scene(),mobile:true,ground:()=>5,
        allow:()=>1,rootCover:(x,z)=>Math.abs(x-.2*z)<.14?0:1,
        walker:{value:new THREE.Vector3()},budgetMs:Infinity});
    grass.update(0,0);
    for(const mesh of [grass.mesh,grass.far,grass.flowers]){
        assert.ok(mesh.count>0);
        for(const key of heights(mesh).keys()){
            const [x,z]=key.split(',').map(Number);
            assert.ok(Math.abs(x-.2*z)>=.14);
        }
    }
});

test('Высокие пучки из слоя огорода учитывают ту же кромку тропы, что и луг',()=>{
    const garden=vm.createContext({navigator:{deviceMemory:4},riverLevel,clamp:THREE.MathUtils.clamp,sandMargin:()=>3});
    for(const file of ['earth.js','turned-soil.js','garden-plants.js'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),garden);
    const scene=new THREE.Scene(),local={...THREE,TextureLoader:class{load(){return new THREE.Texture();}}};
    const earth={beds:new Map(),revision:0,bedAt:()=>null,landscapeAt:()=>null,offset:()=>0,gradeOffset:()=>0};
    const world={width:9,depth:9,x:-4,z:-4,turf:'1'.repeat(81)};
    let hasPath=true;
    const plants=garden.createGardenPlants(local,scene,world,()=>8,earth,true,x=>hasPath&&x<0?0:1);
    plants.update(0,0,1,null);
    const grass=scene.children.find(m=>m.material?.customProgramCacheKey()==='meadow-blades');
    const left=()=>[...heights(grass).keys()].filter(k=>Number(k.split(',')[0])<0);
    assert.ok(grass.count>0);
    assert.equal(left().length,0);
    hasPath=false;earth.revision++;plants.update(0,0,2,null);
    assert.ok(left().length>0);
});
