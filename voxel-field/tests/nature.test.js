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
        const {flowers,mesh,update,forget}=meadow(mobile,()=>1,()=>pressed);
        assert.ok(flowers.count>0&&flowers.count<=(mobile?160:430));
        const roots=heights(mesh),buds=heights(flowers);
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
