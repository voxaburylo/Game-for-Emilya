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

test('Вода ниже обода ведра, при всплеске дно остаётся на месте',()=>{
    const src=fs.readFileSync(path.join(WALK,'fishing-game.js'),'utf8');
    const create=vm.runInNewContext(src+'\nfishingPail',{});
    const {root,water,splash,update}=create(T);
    root.position.set(12,4,-7);
    const lip=new T.Raycaster(new T.Vector3(12+.148*Math.cos(.25),5,-7+.148*Math.sin(.25)),new T.Vector3(0,-1,0));
    root.updateMatrixWorld(true);
    const top=lip.intersectObject(root,true)[0].point.y;
    const surface=water.getWorldPosition(new T.Vector3()).y;
    assert.ok(top>surface+.03&&surface>4.17);
    assert.ok(Math.abs(new T.Box3().setFromObject(root).min.y-4)<.001);
    const ring=root.children[0].children.find(o=>o.geometry.type==='RingGeometry');
    splash();update(.15);
    assert.ok(ring.visible);
    const radius=ring.scale.x;
    update(.2);
    assert.ok(ring.scale.x>radius);
    assert.deepEqual(root.position.toArray(),[12,4,-7]);
    update(.4);
    assert.equal(ring.visible,false);
    assert.equal(root.children[0].rotation.z,0);
});

test('Каміння на березі використовує один пакет і звільняє буфер',()=>{
    const {world}=lake();
    const stones=world.land.children.find(o=>o.isInstancedMesh);
    assert.ok(stones&&stones.count>=20);
    const matrix=new T.Matrix4(),pos=new T.Vector3();
    for(let i=0;i<stones.count;i++){
        stones.getMatrixAt(i,matrix);pos.setFromMatrixPosition(matrix);
        assert.ok(Math.abs(pos.y-world.landHeight(pos.x,pos.z))<.06);
        assert.ok(Math.abs(pos.x)>.5);
    }
    let count=0;stones.addEventListener('dispose',()=>count++);
    world.dispose();assert.equal(count,1);
});
