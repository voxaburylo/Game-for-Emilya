'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const THREE=require('../walk/three.min.js'),zone=vm.createContext({});
for(const f of ['rain-soil.js','render-quality.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/'+f),'utf8'),zone,{filename:f});
const none=()=>false;
function basin(){
    const earth={stairAt:none,landscapeAt:none,bedAt:none,rutAt:()=>0};
    let floor=(x,z)=>6+(x*x+z*z)*.12;
    const w=zone.soilWeather(earth,(x,z)=>floor(x,z),4,(x,z)=>x>2,()=>true);
    return {earth,w,level:fn=>floor=fn};
}
test('Три ливня, высыхание и выравнивание впадины',()=>{
    const {w,level}=basin();
    for(let i=0;i<3;i++){
        assert.equal(w.puddleAt(0,0),0);
        w.set('rain');w.step(19);
        assert.equal(w.puddleAt(0,0),1);
        w.set('clear');w.step(45);
        assert.ok(w.moistureAt(0,0)>.45&&w.moistureAt(0,0)<.6);
        assert.ok(w.puddleAt(0,0)<1);w.step(51);
        assert.equal(w.wet,0);
    }
    w.set('after');assert.equal(w.wet,1);
    level(()=>6);assert.equal(w.puddleAt(0,0),0);
});
test('Уклон, настил, грядки и дом не затапливаются',()=>{
    const {earth,w,level}=basin();w.set('after');
    for(const key of ['bedAt','stairAt','landscapeAt']){
        earth[key]=()=>true;
        assert.equal(w.puddleAt(0,0),0);
        assert.equal(w.moistureAt(0,0),0);earth[key]=none;
    }
    assert.equal(w.moistureAt(3,0),0);
    earth.rutAt=()=>.06;
    level(x=>6+.45*x);assert.equal(w.puddleAt(0,0),0);
    level(x=>6+Math.abs(x)*.06);assert.ok(w.puddleAt(0,0)>.5);
});
test('Ускорение отрисовки не меняет индексы при выборе земли или ошибке кадра',()=>{
    const geo=new THREE.PlaneGeometry(10,100,10,100);
    geo.rotateX(-Math.PI/2);
    const land=new THREE.Mesh(geo),camera=new THREE.PerspectiveCamera(50,1,.1,18);
    camera.position.set(0,5,0);camera.lookAt(0,0,-4);
    const initial=geo.index,world={x:-5,z:-50,width:11,depth:101};
    let used=Infinity;
    const render=zone.valleyDraw(THREE,land,world,camera,()=>{used=geo.drawRange.count;throw Error('test');});
    assert.throws(render,/test/);
    assert.ok(used>0&&used<initial.count*.5);
    assert.equal(geo.index,initial);assert.equal(geo.drawRange.start,0);assert.equal(geo.drawRange.count,Infinity);
});
test('Три смены погоды используют одну геометрию дождя и ту же карту грядок',()=>{
    const select={value:'auto',closest:()=>({}),addEventListener:(name,fn)=>select.change=fn};
    const scene=new THREE.Scene(),sun={intensity:1},focus=new THREE.Vector3(0,6,0);
    scene.fog=new THREE.Fog(0xbfeffe,1,200);
    const {earth}=basin();
    earth.foundationAt=none;
    const w={x:-14,z:-14,width:29,depth:29};
    const pixels=new Uint8Array(29*29*4),map=new THREE.DataTexture(pixels,29,29);
    const env=vm.createContext({document:{getElementById:()=>select},cityPlan:{paved:none,deck:()=>null}});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/rain-soil.js'),'utf8'),env);
    const rain=env.attachSoilWeather(THREE,scene,earth,{home:()=>true},(x,z)=>6+(x*x+z*z)*.12,4,w,pixels,map,sun);
    let lines;
    for(let i=0;i<3;i++){
        select.value='rain';select.change();rain.update(19,focus,true,false);
        lines??=scene.children[0];
        assert.equal(scene.children.length,1);assert.equal(lines,scene.children[0]);
        assert.ok(lines.visible);assert.equal(lines.geometry.drawRange.count,384);
        assert.equal(pixels[(14*29+14)*4+3],255);assert.equal(map.image.data,pixels);
        assert.ok(Object.values(lines.material.uniforms).every(u=>!u.value?.isTexture));
        rain.update(.1,focus,false,true);assert.ok(!lines.visible);
        select.value='clear';select.change();rain.update(96,focus,true,false);
        assert.ok(!lines.visible);assert.equal(earth.puddleAt(0,0),0);
    }
    assert.equal(map.version,1);assert.equal(sun.intensity,1);
});
