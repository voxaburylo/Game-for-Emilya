'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {ctx,world}=load();
for(const f of ['turned-soil.js','earth.js','tyre-tracks.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
function fresh(){
    const store=new Map();
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    return ctx.forestEarth(world);
}
test('Трактор: повторный проезд, предел 7 см и загрузка без повторного вычитания',()=>{
    const earth=fresh();
    assert.equal(earth.rut(-7,31,.02),.02);
    assert.ok(earth.rut(-7,31,.02)>.02);
    assert.ok(earth.rutCommit());
    assert.ok(!earth.rutCommit());
    earth.rut(-7,31,.06);
    assert.ok(earth.save());
    const loaded=ctx.forestEarth(world);
    const before=loaded.gradeOffset(-7,31);
    assert.ok(Math.abs(before+.07)<1e-6);
    assert.equal(loaded.rutDepth.size,1);
    loaded.rut(-7,31,.03);
    assert.equal(loaded.gradeOffset(-7,31),before);
    assert.equal(loaded.rutCommit(),false);
});
test('Грядка, настил, дорожка и граница мира защищены от колеи',()=>{
    const earth=fresh();
    earth.landscape.set('-7,31',{x:-7,z:31,type:'path'});
    earth.beds.set('-7,34',{x:-7,z:34});
    for(const [x,z] of [[-7,31],[-7,34],[9000,100]])assert.equal(earth.rut(x,z,.02),0);
    ctx.fishingPiers={deckAt:()=>6};
    assert.equal(earth.wheelSoftness(-7,36),0);
    assert.equal(earth.rut(-7,36,.04),0);
    delete ctx.fishingPiers;
    assert.equal(earth.rutDepth.size,0);
});
test('Одинаковый след на 15, 30 и 60 Гц без линий через телепорт и препятствия',()=>{
    function run(hz){
        const points=[],segments=[];
        const t=ctx.wheelTrail({wheelSoftness:(x,z)=>z>=2&&z<3?0:.6,
            rut:(x,z,d)=>{points.push([z.toFixed(4),d]);return d;}},(a,b)=>segments.push([a.z,b.z]));
        for(let i=0;i<=hz;i++)t.wheel(1,0,i*6/hz,0,.31,1,1);
        t.wheel(1,0,100,0,.31,1,1);
        assert.ok(segments.length>25);
        assert.ok(segments.every(([a,b])=>b-a<.141&&(b<=2||a>=3)));
        return points;
    }
    assert.deepEqual(run(15),run(60));
    assert.deepEqual(run(30),run(60));
});
test('Длинная поездка использует один буфер, новая постройка скрывает отпечатки',()=>{
    const scene=new THREE.Scene(),earth=fresh();
    const track=ctx.createTyreTracks(THREE,scene,()=>7,earth);
    const p={x:-7,z:31,s:0,yaw:0,width:.31,soft:.6,depth:.03};
    for(let i=0;i<1200;i++)track.append(p,{...p,z:31.14,s:.14});
    const mesh=scene.children[0];
    assert.equal(scene.children.length,1);
    assert.equal(mesh.geometry.drawRange.count,mesh.geometry.index.count);
    const a=mesh.geometry.attributes.position;
    assert.ok(a.getY(1)>a.getY(3));
    earth.rut(-7,31,.03);earth.rutCommit();
    earth.landscape.set('-7,31',{x:-7,z:31,type:'foundation'});
    track.refresh();assert.ok(a.array.every(v=>v===0));
});
test('Выравнивание снимает колею, отмена возвращает её глубину',()=>{
    const earth=fresh();
    earth.rut(-7,31,.02);earth.rutCommit();
    const y=ctx.surveyHeight(world,-7,31);
    assert.equal(earth.levelStroke([{x:-7,z:31}],.5,y+.06),'level');
    assert.equal(earth.rutAt(-7,31),0);
    assert.equal(earth.replayBuild().tool,'level-land');
    assert.equal(earth.rutAt(-7,31),.02);
    assert.equal(earth.replayBuild(true).tool,'level-land');
    assert.equal(earth.rutAt(-7,31),0);
});
