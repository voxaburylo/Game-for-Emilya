'use strict';
// Тёплый свет уличных фонарей ночью (night-lamps.js), 22.12.2026.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'../walk');
const read=f=>fs.readFileSync(path.join(WALK,f),'utf8');
function fresh(){
    const box={console};box.globalThis=box;box.self=box;vm.createContext(box);
    vm.runInContext(read('three.min.js'),box);vm.runInContext(read('night-lamps.js'),box);
    return box;
}
const scene3=(box,{mobile=false}={})=>{
    const T=box.THREE,scene=new T.Scene(),camera=new T.PerspectiveCamera();
    camera.position.set(0,5,0);camera.lookAt(0,5,10);camera.updateMatrixWorld();
    return {T,scene,camera,lamps:box.NightLamps.create(T,{scene,camera,mobile})};
};
const row=n=>Array.from({length:n},(_,i)=>({x:3,y:7,z:i*8,pole:true}));

test('Все освещаемые материалы получают свет фонарей, векторы у них общие',()=>{
    const {THREE:T}=fresh();
    for(const n of ['lambert','phong','toon','standard','physical']){
        const a=T.UniformsUtils.clone(T.ShaderLib[n].uniforms);
        assert.equal(a.nightLampAt.value[0],T.ShaderLib.lambert.uniforms.nightLampAt.value[0],n);
    }
    assert.match(T.ShaderChunk.lights_fragment_end,/nightLampAt/);
    assert.match(T.ShaderChunk.lights_pars_begin,/uniform vec4 nightLampAt/);
});
test('Днём фонари не светят, ночью светят; на телефоне ближних меньше',()=>{
    for(const [mobile,max] of [[false,8],[true,5]]){
        const {lamps}=scene3(fresh(),{mobile});
        lamps.set(row(20));
        lamps.update(0);assert.equal(lamps.strength[0],0);assert.equal(lamps.pools.visible,false);
        lamps.update(1);
        const lit=[...lamps.strength].filter(w=>w>0).length;
        assert.ok(lit>=3&&lit<=max,mobile+': '+lit);assert.equal(lamps.pools.visible,true);
    }
});
test('В чужих сценах (снимки, гараж) фонари погашены',()=>{
    const box=fresh(),{T,scene,lamps}=scene3(box),at=T.ShaderLib.lambert.uniforms.nightLampAt.value;
    lamps.set(row(6));lamps.update(1);
    assert.equal(at[0].w,0);
    scene.onBeforeRender();assert.ok(at[0].w>1);
    scene.onAfterRender();assert.equal(at[0].w,0);
});
test('Фонарь входит в число ближних плавно, без мигания',()=>{
    const {choose,share}=fresh().NightLamps,list=row(30);
    let last=null;
    for(let z=20;z<120;z+=.05){
        const {near,cut}=choose(list,0,z,8),now=new Map(near.map(({l,d})=>[l,share(d,cut)]));
        if(last)for(const l of new Set([...last.keys(),...now.keys()]))
            assert.ok(Math.abs((last.get(l)||0)-(now.get(l)||0))<.06,'скачок у '+l.z+' при '+z);
        last=now;
    }
});
test('Фары машины светят перед ней и без уличных фонарей, выключенные не светят',()=>{
    const {lamps}=scene3(fresh()),head={x:1,y:3,z:9};
    lamps.set([]);
    lamps.update(1,{head});assert.ok(lamps.strength[0]>50);assert.equal(lamps.strength[1],0);
    lamps.update(1);assert.equal(lamps.strength[0],0);
    lamps.set(row(20));lamps.update(1,{head});
    assert.ok([...lamps.strength].filter(w=>w>0).length<=8);
});
test('Файл подключён после three и до света и города',()=>{
    const html=read('index.html'),i=f=>html.indexOf('<script src="'+f);
    assert.ok(i('three.min.js')>0&&i('night-lamps.js')>i('three.min.js'));
    assert.ok(i('night-lamps.js')<i('sky-light.js')&&i('night-lamps.js')<i('weather.js'));
});
