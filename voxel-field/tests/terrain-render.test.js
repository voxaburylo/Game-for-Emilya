'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({THREE,Math});
for(const file of ['ground-paint.js','river.js','cottage-garden.js','garden-light.js']){
    vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx,{filename:file});
}

test('Земля помещается в 16 текстур с тенями и в 15 без них',()=>{
    for(const [limit,shadows,compact] of [[16,true,false],[15,true,true],[15,false,false],[8,false,true]]){
        const materials=[new THREE.MeshLambertMaterial(),new THREE.MeshLambertMaterial()];
        const seen=[];
        const renderer={capabilities:{maxTextures:limit},properties:new Map(materials.map(m=>[m,{}]))};
        const check=ctx.guardTerrain(renderer,materials,shadows,(material,home)=>seen.push([material,home]));
        check();
        const both=[[materials[0],true],[materials[1],false]];
        assert.deepEqual(seen,compact?both:[]);
        renderer.properties.get(materials[1]).currentProgram={diagnostics:{runnable:true}};
        check();
        assert.deepEqual(seen,compact?both:[]);
        renderer.properties.get(materials[1]).currentProgram={diagnostics:{runnable:false}};
        check();
        check();
        assert.deepEqual(seen,both);
        assert.deepEqual(materials.map(m=>m.version),[1,1]);
    }
});

test('Фотографии грунта используют фильтрацию по расстоянию и однократное преобразование цвета',async()=>{
    const world={x:0,z:0,width:8,depth:8};
    for(const legacy of [true,false])for(const full of [true,false]){
        const photos=ctx.terrainPhotos(THREE,legacy);
        const maps=new Map();
        const paint=ctx.createGroundPaint(THREE,world,{},async name=>{
            const tex=new THREE.Texture();
            tex.colorSpace=THREE.SRGBColorSpace;
            maps.set(name,tex);
            return tex;
        },photos,full);
        await paint.ready;
        assert.equal(maps.size,full?6:2);
        for(const [name,tex] of maps){
            assert.equal(tex.wrapS,THREE.RepeatWrapping);
            assert.equal(tex.wrapT,THREE.RepeatWrapping);
            assert.equal(tex.colorSpace,legacy||name.includes('relief')?THREE.NoColorSpace:THREE.SRGBColorSpace);
            assert.ok(tex.generateMipmaps);
            assert.equal(tex.minFilter,THREE.LinearMipmapLinearFilter);
        }
        assert.equal(photos.shader.includes('return c;'),!legacy);
        assert.ok(maps.has('models/ground-dirt.webp'));
        assert.equal(paint.grassPhoto.value,maps.get('models/ground-grass.webp'));
    }
});

test('Запасной материал сохраняет тени, лунки и выделение даже при лимите 8 текстур',()=>{
    const world={x:-25,z:-37,width:91,depth:110,plants:[]};
    const tex=new THREE.Texture();
    const paint={grassPhoto:{value:tex},mask:{value:tex},photos:ctx.terrainPhotos(THREE,true)};
    const overlay={applyShader(shader){shader.overlay=true;}};
    const light=ctx.createGardenLight(THREE,new THREE.Scene(),world,()=>0,new THREE.DirectionalLight());
    const keys=new Set(),wet={value:.8},wetFocus={value:new THREE.Vector3(-3,5,2)};
    for(const shadows of [true,false])for(const home of [true,false]){
        const compact=ctx.compactTerrain(THREE,{valley:world,world,paint,dirt:tex,sandAtlas:tex,sandMask:tex,
            bedMap:tex,overlay,wet,wetFocus,trailDistanceShader:'float trail=3.;',groveMaskShader:'float grove=0.;',
            shade:!shadows&&light.shadeTerrain,level:4.38});
        const material=new THREE.MeshLambertMaterial({map:tex});
        compact(material,home);
        keys.add(material.customProgramCacheKey());
        const shader={...THREE.ShaderLib.lambert,uniforms:{}};
        material.onBeforeCompile(shader);
        const sampled=Object.values(shader.uniforms).filter(u=>u.value?.isTexture);
        // Include the built-in map and, if enabled, the hardware shadow map.
        assert.equal(sampled.length+1+Number(shadows),home?8:6);
        assert.equal(!!shader.uniforms.gardenShade,!shadows);
        assert.equal(!!shader.overlay,home);
        assert.equal(shader.uniforms.compactWet,wet);
        assert.equal(shader.uniforms.wetFocus,home?wetFocus:undefined);
        assert.equal(shader.fragmentShader.includes('smoothstep(7.,10.,rainRange)'),home);
        assert.match(shader.fragmentShader,/shoreMix\(soilXZ,h,edgeUV,outside\)/);
        assert.equal(shader.fragmentShader.includes('bed.g>.5'),home);
        assert.match(shader.fragmentShader,/riverSand\(base/);
        assert.match(shader.fragmentShader,/cliffColour\(map/);
        assert.match(shader.vertexShader,/terrainShape=vec4/);
        // GLSL ES 3 reserves "patch" even though GLSL ES 1 accepts it.
        assert.doesNotMatch(shader.vertexShader+shader.fragmentShader,/undefined|\bpatch\b/);
    }
    assert.equal(keys.size,4);
});

test('Тень рогоза закреплена у корня, следует уклону и направлена от солнца',()=>{
    const sun=new THREE.DirectionalLight();
    sun.position.set(-38,92,26);
    const ground=(x,z)=>.35*x-.14*z+5;
    const p={x:3,z:1,y:ground(3,1),size:1.3};
    const pose=ctx.bankShadowPose(THREE,ground,sun);
    const matrix=pose(p,true);
    const root=new THREE.Vector3(0,-.25,0).applyMatrix4(matrix);
    const tip=new THREE.Vector3(0,.45,0).applyMatrix4(matrix);
    assert.ok(root.distanceTo(new THREE.Vector3(p.x,p.y+.023,p.z))<1e-6);
    assert.ok(tip.x>root.x&&tip.z<root.z);
    assert.ok(Math.abs(tip.y-ground(tip.x,tip.z)-.023)<1e-6);
    sun.castShadow=true;
    const centre=new THREE.Vector3().applyMatrix4(pose(p,true));
    assert.equal(centre.x,p.x);
    assert.equal(centre.z,p.z);
});

const walk=fs.readFileSync(path.join(WALK,'walk.js'),'utf8');
vm.runInContext(walk.slice(walk.indexOf('function ridgeCamera('),walk.indexOf('function chaseCamera(')),ctx);

test('Камера видит ноги за гребнем, даже когда под самой камерой земля уходит вниз',()=>{
    const {field}=require('../tools/harness').load();
    const p={x:47,y:field.height(47,103),z:103};
    const clear=ctx.ridgeCamera(field.height);
    const yaw=-2,arm=11.5*.92,manual=.19;
    const tilt=clear(p,yaw,arm,manual,1/30,0,true);
    const hill=field.height(p.x-Math.sin(yaw),p.z-Math.cos(yaw))-p.y;
    const sight=pitch=>(1.35+arm*Math.sin(pitch))/(arm*Math.cos(pitch));
    assert.ok(sight(manual)<hill);
    assert.ok(sight(tilt)>hill);
    for(let r=.125;r<3;r+=.125){
        const rise=field.height(p.x-r*Math.sin(yaw),p.z-r*Math.cos(yaw))-p.y;
        assert.ok(sight(tilt)*r>rise,`Гребень закрывает ноги в ${r} м от игрока`);
    }
    assert.ok(tilt<=1.06);
});

test('Профиль склона обновляется после земляных работ и не меняет отдельные режимы камеры',()=>{
    let calls=0,hill=2;
    const clear=ctx.ridgeCamera((x,z)=>{calls++;return z<=-2&&z>=-4?hill:0;});
    const p={x:0,z:0,y:0};
    const angle=(rev,active=true,arm=11)=>clear(p,0,arm,.2,1/60,rev,active);
    const raised=angle(0),first=calls;
    assert.ok(raised>.2&&first>0&&first<=10);
    for(let i=0;i<20;i++)angle(0);
    assert.equal(calls,first);
    hill=0;
    const falling=angle(1);
    assert.ok(falling>.2&&falling<raised);
    for(let i=0;i<120;i++)angle(1);
    assert.ok(angle(1)-.2<.001);
    hill=2;
    assert.ok(angle(2)>.2);
    assert.equal(angle(2,false),.2);
    assert.equal(angle(2,true,2),.2);
});

test('Старый шейдер скрытого участка не вызывает ложный отказ запасного материала',()=>{
    const bad=()=>({diagnostics:{runnable:false}});
    for(const limit of [8,16]){
        const mats=[{},{}];
        const properties=new Map(mats.map(m=>[m,{}]));
        const check=ctx.guardTerrain({capabilities:{maxTextures:limit},properties},mats,true,()=>{});
        if(limit===16){
            for(const m of mats)properties.get(m).currentProgram=bad();
            assert.equal(check(),true);
            properties.get(mats[0]).currentProgram={};
            assert.equal(check(),true);
        }
        properties.get(mats[1]).currentProgram=bad();
        assert.equal(check(),false);
    }
});

test('После телепорта и выравнивания не вспыхивают старые лужи. Альфа не затрагивает грядки',()=>{
    const env=vm.createContext({document:{getElementById:()=>({closest:()=>({}),value:'after',addEventListener(){}})},
        cityPlan:{paved:()=>false,deck:()=>null}});
    vm.runInContext(fs.readFileSync(path.join(WALK,'rain-soil.js'),'utf8'),env);
    const scene=new THREE.Scene();scene.fog=new THREE.Fog(0xcfeeff,1,35);
    const world={x:-40,z:-40,width:81,depth:81};
    const pixels=new Uint8Array(81*81*4),texture=new THREE.DataTexture(pixels,81,81),k=4*(40*81+40);
    pixels.set([3,17,131],k);
    const earth={landscapeAt:()=>false,bedAt:()=>false,stairAt:()=>false,rutAt:()=>0,revision:1,terrainRevision:0};
    let level=false;
    const rain=env.attachSoilWeather(THREE,scene,earth,{home:()=>true},(x,z)=>level?6:6+(x*x+z*z)*.12,4,world,pixels,texture,{intensity:1});
    const pos=new THREE.Vector3();
    function sample(x,z,eco){
        pos.set(x,6,z);rain.update(.1,pos,eco,false);
        assert.ok(rain.focus.value.equals(pos));
        assert.deepEqual([...pixels.slice(k,k+3)],[3,17,131]);
        return pixels[k+3];
    }
    assert.equal(sample(0,0,true),255);
    assert.equal(sample(3,0,false),255);
    assert.equal(sample(-30,30,true),0);
    level=true;earth.terrainRevision++;
    assert.equal(sample(7,0,true),0);
    assert.equal(sample(0,0,true),0);
});
