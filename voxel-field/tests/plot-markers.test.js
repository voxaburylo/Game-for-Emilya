'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),path=require('node:path'),fs=require('node:fs');
const THREE=require('../walk/three.min.js');
const source=fs.readFileSync(path.join(__dirname,'../walk/plot-selection.js'),'utf8');

function setup(){
    const icons=[];
    function canvas(){
        const path=[];
        const ctx={beginPath(){path.length=0;},arc(){},fill(){},stroke(){},
            moveTo(x,y){path.push([x,y]);},lineTo(x,y){path.push([x,y]);}};
        const image={getContext:()=>ctx,path};
        icons.push(image);return image;
    }
    const ctx=vm.createContext({THREE,document:{createElement:canvas}});
    vm.runInContext(source,ctx);
    const overlay=ctx.createPlotSelection(),scene=new THREE.Scene();
    const earth={revision:0,terrainRevision:0,landscape:new Map()};
    const draw=overlay.builtGrid(scene,earth,(x,z)=>x*.2+z*.1);
    const visible=()=>scene.children.filter(o=>o.isPoints&&o.visible);
    overlay.begin({x:-2,z:1});overlay.drag({x:1,z:2});overlay.update(.25);draw();
    return {overlay,visible,draw,icons,earth};
}
const items=[{x:-2,z:2},{x:1,z:1}];

test('При подтверждении только подходящие клетки получают метки на склоне',()=>{
    const {overlay,visible,draw,icons,earth}=setup();
    assert.equal(visible().length,0);
    overlay.previewCells?.(items,false);draw();
    assert.equal(visible().length,1,'Нет отдельного предпросмотра выбранных грядок');
    const [marks]=visible(),positions=marks.geometry.attributes.position;
    assert.equal(marks.geometry.drawRange.count,2);
    assert.equal(marks.material.map.image.path.length,3);
    for(const [i,{x,z}] of items.entries()){
        const a=positions.getX(i),b=positions.getZ(i);
        assert.ok(Math.abs(a-x)<.5&&Math.abs(b-z)<.5);
        assert.ok(Math.abs(positions.getY(i)-(a*.2+b*.1))<.15);
    }
    const version=positions.version;
    for(let i=0;i<60;i++)draw();
    assert.equal(positions.version,version);
    earth.terrainRevision++;draw();
    assert.equal(positions.version,version+1);
    overlay.previewCells(items.slice(0,1),true);draw();
    assert.equal(visible().length,1);
    assert.equal(visible()[0],marks);
    assert.equal(marks.geometry.attributes.position,positions);
    assert.equal(marks.geometry.drawRange.count,1);
    assert.equal(marks.material.map.image.path.length,2);
    assert.ok(icons.length<=2);
    overlay.previewCells([],true);draw();
    assert.equal(visible().length,0);
});

test('Метки не переносятся на стройку, следующую рамку и отменённые участки',()=>{
    const {overlay,visible,draw}=setup();
    for(const end of ['cancel','finish','begin']){
        overlay.begin(items[0]);overlay.previewCells(items,false);draw();
        assert.equal(visible().length,1);
        overlay[end](items[1]);draw();
        assert.equal(visible().length,0);
    }
    overlay.previewCells(new Array(1000000),false);draw();
    assert.equal(visible().length,0);
    overlay.previewFoundation(2,false);draw();
    assert.equal(visible().length,0);
});

test('Поворот карты сохраняет центры значков над своими клетками и форму галочки',()=>{
    const {overlay}=setup(),stamps=[];
    const map={canvas:{width:100,height:100},save(){},restore(){},beginPath(){},clip(){},rect(){},fillRect(){},strokeRect(){},stroke(){},moveTo(){},lineTo(){},
        getTransform:()=>({a:0,b:20,c:20,d:0,e:50,f:50}),resetTransform(){},globalAlpha:1,
        drawImage(icon,x,y,w,h){stamps.push([icon,Math.round((y+h/2-50)/20),Math.round((x+w/2-50)/20)]);}};
    overlay.previewCells([...items,{x:4,z:4}],false);overlay.drawMap(map);
    assert.deepEqual(stamps.map(([,x,z])=>({x,z})),items);
    assert.equal(stamps[0][0].path.length,3);
    overlay.previewCells(items.slice(0,1),true);overlay.drawMap(map);
    assert.equal(stamps.length,3);assert.equal(stamps[2][0].path.length,2);
    overlay.cancel();overlay.drawMap(map);assert.equal(stamps.length,3);
});
