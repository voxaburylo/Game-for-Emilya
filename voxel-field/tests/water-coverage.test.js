'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('../tools/harness');
const T=require('../walk/three.min.js');
const {ctx,world,riverLevel}=load();

function plane(valley){
    const w=valley.width-1,h=valley.depth-1;
    const geometry=new T.PlaneGeometry(w,h,w,h);
    const bed=new T.BufferAttribute(new Float32Array((w+1)*(h+1)),1);
    const original=geometry.index.array.slice();
    const earth={changed:new Set(),graded:new Set(),coords:k=>k};
    // The unoptimised renderer submits the whole plane, even on dry land.
    const update=ctx.riverCoverage?.(geometry,valley);
    function draw(){
        if(update)update(bed,earth);
        return geometry.index.array.slice(0,geometry.drawRange.count);
    }
    return {original,geometry,bed,earth,draw};
}

test('Сетка реки сохраняет берега, но не отправляет сухую долину на отрисовку',()=>{
    const {original,bed,draw}=plane(world);
    for(let i=0;i<bed.count;i++){
        bed.setX(i,riverLevel-ctx.surveyHeight(world,world.x-.5+i%world.width,world.z-.5+Math.floor(i/world.width)));
    }
    const actual=draw();
    const expected=[];
    for(let i=0;i<original.length;i+=6){
        const cell=original.subarray(i,i+6);
        if(cell.some(k=>bed.getX(k)>=-1.25))expected.push(...cell);
    }
    assert.ok(actual.length<original.length*.35,`Отправлено ${actual.length/3} из ${original.length/3} треугольников`);
    assert.deepEqual(Array.from(actual),expected);
});

test('Вода возвращается после выемки, насыпи и отмены. Сохраняются порядок и направление треугольников',()=>{
    const {original,geometry,bed,draw}=plane({x:0,z:0,width:5,depth:4});
    const index=geometry.index;
    bed.array.fill(-2);
    assert.equal(draw().length,0);
    bed.setX(0,.5);
    assert.deepEqual(draw(),original.slice(0,6));
    bed.setX(0,-2);
    assert.equal(draw().length,0);
    bed.array.fill(-1.25);
    assert.deepEqual(draw(),original);
    bed.array.fill(-3);
    bed.setX(bed.count-1,.1);
    assert.deepEqual(draw(),original.slice(-6));
    assert.equal(geometry.index,index);
    assert.deepEqual(index.updateRanges,[{start:0,count:6}]);
});

test('Сохраняются ямы в середине метровой клетки и на границе, даже если углы сухие',()=>{
    const {original,bed,earth,draw}=plane({x:-6,z:3,width:4,depth:4});
    bed.array.fill(-2);
    earth.graded.add({x:-5,z:4});
    assert.deepEqual(draw(),original.slice(24,30));
    earth.graded.clear();
    earth.changed.add({x:-5.5,z:4});
    earth.changed.add({x:-7,z:3});
    assert.deepEqual(draw(),original.slice(18,30));
    earth.changed.clear();
    assert.equal(draw().length,0);
});
