'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
function create(kind='clear',minute=720){
    const ctx=vm.createContext({URLSearchParams,location:{search:'?season=summer&weather='+kind},
        localStorage:{},TownLife:{clock:()=>()=>144000+minute}});
    vm.runInContext(fs.readFileSync(require.resolve('../walk/weather.js'),'utf8'),ctx);
    const W=ctx.WorldWeather,scene=new THREE.Scene(),sun=new THREE.DirectionalLight();
    sun.position.set(-40,70,22);
    scene.add(sun,new THREE.HemisphereLight());
    scene.fog=new THREE.Fog(0xbbccdd,44,63);
    const renderer={toneMappingExposure:1,domElement:{height:844},getPixelRatio:()=>2};
    const weather=W.create(THREE,{scene,sun,renderer,mobile:true,camera:new THREE.PerspectiveCamera()});
    weather.update(.016);
    return {W,weather,sun,scene,advance:t=>minute=t};
}
test('Ранкова імла розсіюється, стрибок годинника не перемикає світло за один кадр',()=>{
    const {weather,sun,scene,advance}=create('clear',380);
    const lights=scene.children.filter(o=>o.isLight);
    assert.ok(weather.state.mist>.9);
    advance(720);
    for(let i=0;i<170;i++)weather.update(.1);
    assert.ok(weather.state.mist<.001);
    const noon=sun.intensity;
    advance(1380);
    for(let i=0;i<48;i++)weather.update(.016);
    assert.ok(sun.intensity<noon&&sun.intensity>noon*.7);
    for(let i=0;i<120;i++)weather.update(.1);
    const sky=scene.getObjectByName('weather-sky');
    assert.ok(sky.material.uniforms.moon.value>.98&&sky.material.uniforms.stars.value>.98);
    assert.deepEqual(scene.children.filter(o=>o.isLight),lights);
    assert.ok(lights.every(o=>o.visible));
});
test('У приміщенні опади зникають, на вулиці відновлюються без заміни геометрії',()=>{
    for(const kind of ['rain','snow']){
        const {weather,scene}=create(kind);
        const field=scene.children.find(o=>kind==='rain'?o.name==='weather-rain':o.isPoints);
        assert.ok(field.visible);
        const g=field.geometry;
        weather.update(.02,{indoors:true});
        assert.equal(field.visible,false);
        weather.update(.02);
        assert.ok(field.visible&&field.geometry===g);
        assert.equal(g.attributes.position.count,kind==='rain'?8000:2600);
        assert.match(field.material.vertexShader,kind==='rain'?/drop\).*wxEnd/:/s\*s/);
    }
    const game=fs.readFileSync(require.resolve('../walk/walk.js'),'utf8');
    assert.match(game,/indoors:!!\(city.venue\|\|city.homes.active\|\|currentLevel\?\.home\?\.size\)/);
});
test('Покрив на даху тане поступово, не змінюючи карту долини',()=>{
    const {W,weather}=create();
    weather.state.snow=.85;
    for(let i=0;i<100;i++)weather.update(.1);
    assert.ok(W.surface.wxCap.value>.8);
    weather.state.snow=0;
    weather.update(.1);
    assert.ok(W.surface.wxCap.value>.7);
    for(let i=0;i<160;i++)weather.update(.1);
    assert.ok(W.surface.wxCap.value<.003);
    assert.equal(W.uniforms.wxSnow.value,0);
});
test('Мокрий лак, сніг на даху і кола в калюжах використовують спільні параметри без нових текстур',()=>{
    const {W,weather}=create('rain');
    const phase=W.surface.wxPhase.value;
    weather.update(.1);
    assert.ok(W.surface.wxFilm.value>.8&&W.surface.wxPhase.value!==phase);
    for(const roof of [true,false]){
        const m=new THREE.MeshStandardMaterial();
        let calls=0;m.onBeforeCompile=()=>calls++;
        W.patchSurface(m,roof);W.patchSurface(m,roof);
        const sh={uniforms:{},fragmentShader:THREE.ShaderLib.standard.fragmentShader};
        m.onBeforeCompile(sh);
        assert.equal(calls,1);
        assert.equal(sh.uniforms.wxFilm,W.surface.wxFilm);
        assert.equal(sh.fragmentShader.includes('wxCoat=smoothstep'),roof);
        assert.ok(sh.fragmentShader.indexOf('float wxShine')<sh.fragmentShader.indexOf('roughnessFactor=mix'));
        const water={uniforms:{},fragmentShader:roof?'// wx-puddle':'#include <opaque_fragment>'};
        W.patchPuddle(water,roof);
        assert.match(water.fragmentShader,/float ring=/);
        assert.equal(water.uniforms.wxPhase,W.surface.wxPhase);
        assert.doesNotMatch(water.fragmentShader,/sampler/);
    }
});

test('Фото хмар, заходу й ночі: шар видно лише тоді, коли він потрібен',()=>{
    const layers=(kind,minute)=>{
        const u=create(kind,minute).scene.getObjectByName('weather-sky').material.uniforms;
        return ['duskA','nightA','cloudA'].map(k=>+(u[k].value>.5)).join('');
    };
    assert.equal(layers('clear',720),'000');
    assert.equal(layers('clear',1195),'100');
    assert.equal(layers('clear',1380),'010');
    assert.equal(layers('rain',720),'001');
    // Телефон у ясний день другий шар неба не малює зовсім.
    assert.equal(create('clear',720).scene.getObjectByName('weather-sky').visible,false);
});
test('Дощ, сніг і туман наближають серпанок, далекі гори в ньому зникають',()=>{
    const ratio=kind=>{
        const {haze,fog}=create(kind,720).weather.state;
        return 44*(1-.68*haze-.16*fog)/(63*(1-.24*haze-.16*fog));
    };
    assert.ok(ratio('clear')>.68);
    for(const kind of ['rain','snow','fog'])assert.ok(ratio(kind)<.6,kind);   // межа far-hills.js
    const game=fs.readFileSync(require.resolve('../walk/walk.js'),'utf8');
    assert.match(game,/fogNear\*\(1-\.68\*haze-\.16\*thick\)/);
});
test('Ранкові тумани бувають не щодня і розходяться до обіду',()=>{
    const {W}=create('');
    let foggy=0;
    for(let d=0;d<300;d++){
        if((W.at(d*1440+400,9).fog||0)>.3)foggy++;
        assert.equal(W.at(d*1440+720,9).fog,0);
    }
    assert.ok(foggy>40&&foggy<160,String(foggy));
});
