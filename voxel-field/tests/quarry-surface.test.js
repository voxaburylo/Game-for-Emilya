'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({THREE,Int16Array});
for(const name of ['clods.js','turned-soil.js','ground-paint.js','earth.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk',name),'utf8'),ctx,{filename:name});

test('Разрез показывает глубину выемки, сохраняет насыпь и не меняет выровненный луг',()=>{
    const world={x:0,z:0,width:2,depth:2};
    const earth={cols:3,changed:new Set(),graded:new Set([0,4]),beds:new Map(),bedAt:(x,z)=>earth.beds.get(x+','+z),
        holeOffset:()=>0,coords:k=>({x:k%3*.5-.5,z:Math.floor(k/3)*.5-.5}),dirtyPatches:new Set(),
        grades:new Float32Array(9),disturb:new Float32Array(9),loose:new Float32Array(9),BARE:{paint:.012}};
    const land=new THREE.Mesh(new THREE.PlaneGeometry(1,1,2,2).rotateX(-Math.PI/2));
    const surface=ctx.soilSurfaceAttribute(THREE,9);
    land.geometry.setAttribute('soilChurn',surface);
    assert.equal(surface.array.byteLength,9*4);
    const visuals=ctx.gardenSoilVisuals(new THREE.Scene(),earth,land,new Uint8Array(16),{},world,
        (x,z)=>earth.grades[(z+.5)*6+(x+.5)*2]??0,new Map());
    earth.grades[0]=-3; // Выравнивание без следа ковша.
    earth.disturb[4]=8;
    for(const [i,[depth,loose]] of [[.45,0],[2.2,0],[5,0],[8,0],[7.9,.1],[0,0]].entries()){
        earth.revision=earth.terrainRevision=i;
        earth.grades[4]=-depth;
        earth.loose[4]=loose;
        visuals.update({});
        assert.ok(Math.abs(surface.getY(4)*8-depth)<.0002);
        assert.ok(Math.abs(surface.getX(4)-loose)<.00002);
        assert.equal(surface.getY(0),0);
    }
    // Вдоль кромки насыпи интерполируются вес и взвешенная крупность.
    // Даже тонкая осыпь на дне не должна менять знак глубины разреза.
    earth.densityOf=()=>2050;
    earth.loose[4]=.05;
    earth.grades[4]=.05;
    earth.revision++;earth.terrainRevision++;
    visuals.update({});
    assert.ok(Math.abs(surface.getX(4)-.5)<.0001);
    assert.ok(Math.abs(surface.getY(4)+.5)<.0001);
    earth.grades[4]=-4;
    earth.revision++;earth.terrainRevision++;
    visuals.update({});
    assert.ok(Math.abs(surface.getY(4)-.5)<.0001);
    assert.ok(Math.abs(surface.getX(4)-.05)<.0001);
    // Пересборка грядки заменяет буфер. Рельеф с отрицательными следами
    // остаётся знаковым, под грядкой не проступает срез прежней выемки.
    const width=vm.runInContext('soilWidth',ctx);
    const bed={x:0,z:0,relief:new Int16Array(width*width),furrowAngle:0};
    const middle=(bed.relief.length-1)/2;
    bed.relief[middle]=-120;
    earth.beds.set('0,0',bed);
    earth.grades[4]=-2;
    earth.revision++;earth.terrainRevision++;
    visuals.update({});
    const rebuilt=land.geometry.attributes.soilChurn;
    assert.ok(Math.abs(rebuilt.getY(4)*8-2)<.0002);
    assert.ok(Math.abs(rebuilt.getX(9+middle)+.12)<.00002);
    assert.equal(rebuilt.getY(9+middle),0);
});
