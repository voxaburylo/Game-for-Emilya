'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const T=require('../walk/three.min.js');

function lake({hdr=true,fail=false,webgl2=true}={}){
    let attempts=0,released=0,under;
    const target={texture:new T.Texture(),dispose(){released++;}};
    const THREE={...T,TextureLoader:class{load(){return new T.Texture({width:1024,height:288});}},
        PMREMGenerator:class{
            fromEquirectangular(){
                attempts++;
                if(fail)throw Error('Environment unavailable');
                return target;
            }
            dispose(){}
        }};
    const pixels=new Uint8ClampedArray(64*18*4);
    const document={createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:pixels})})})};
    const ctx=vm.createContext({THREE,document});
    vm.runInContext(fs.readFileSync(path.join(WALK,'fishing-water.js'),'utf8'),ctx);
    const weather=vm.runInContext('FishingWeather.cloudy',ctx);
    const scene=new T.Scene(),camera=new T.PerspectiveCamera();
    const renderer={capabilities:{isWebGL2:webgl2},extensions:{has:key=>hdr&&key==='EXT_color_buffer_float'},
        getDrawingBufferSize:v=>v.set(390,844),
        setRenderTarget(t){if(t)under=t;},setClearColor(){},clear(){},render(){}};
    const world=ctx.createFishingWorld(THREE,{renderer,scene,camera,weather,shore:1,land:true});
    world.update(0);world.update(1);world.renderUnder();
    const uniforms=world.water.material.uniforms;
    assert.equal(uniforms.skyMap.value,world.sky.material.uniforms.skyMap.value);
    assert.match(world.water.material.fragmentShader,/skyAt\(R\)/);
    assert.equal(camera.layers.mask,1);
    assert.ok(world.land&&world.water.visible&&world.sky.visible);
    return {scene,world,weather,under,attempts,target,released:()=>released};
}

test('Без HDR берег отражается, рыба освещена, подводный буфер не требует float',()=>{
    const {world,weather,under,attempts}=lake({hdr:false});
    assert.equal(under.texture.type,T.UnsignedByteType);
    assert.equal(attempts,0);
    assert.ok(world.hemi.intensity>2*weather.light);
    world.dispose();
});

test('WebGL 1 без текстуры глубины сохраняет отражения и не читает отсутствующую карту',()=>{
    const {world,under}=lake({webgl2:false});
    assert.ok(!under.depthTexture);
    assert.doesNotMatch(world.water.material.fragmentShader,/texture2D\(depthMap/);
    assert.match(world.water.material.fragmentShader,/localDepth/);
    world.dispose();
});

test('Ошибка карты окружения сохраняет свет и не вызывает повторных попыток каждый кадр',()=>{
    const {world,scene,weather,attempts}=lake({fail:true});
    assert.equal(attempts,1);
    assert.equal(scene.environment,null);
    assert.ok(world.hemi.intensity>2*weather.light);
    world.dispose();
});

test('С картой окружения сохраняются прежний свет, глубина и освобождение карты при выходе',()=>{
    const {world,scene,weather,under,attempts,target,released}=lake();
    assert.equal(attempts,1);
    assert.equal(scene.environment,target.texture);
    assert.equal(world.hemi.intensity,.9*weather.light);
    assert.equal(under.texture.type,T.HalfFloatType);
    assert.ok(under.depthTexture);
    assert.deepEqual([under.width,under.height],[195,422]);
    world.dispose();
    assert.equal(scene.environment,null);
    assert.equal(released(),1);
});
