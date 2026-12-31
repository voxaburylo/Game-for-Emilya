'use strict';
// Небо-фото (walk/sky/) и дымка под цвет неба (sky-light.js).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {WALK}=require('../tools/harness');

test('у неба есть все 6 граней для компьютера (1024) и телефона (512)',()=>{
    for(const size of [1024,512])for(const face of ['px','nx','py','ny','pz','nz']){
        const file=path.join(WALK,'sky',String(size),face+'.jpg');
        const bytes=fs.readFileSync(file);
        assert.equal(bytes[0],0xff,file);assert.equal(bytes[1],0xd8,file);   // JPEG
    }
    const walk=fs.readFileSync(path.join(WALK,'walk.js'),'utf8');
    assert.match(walk,/setPath\('sky\/'\+\(mobile\?512:1024\)\+'\/'\)/);
});

test('закат, ночь и тучи: все грани есть, лишнего веса нет',()=>{
    for(const [size,limit] of [[1024,1200],[512,420]]){
        let bytes=0;
        for(const name of ['dusk','night','cloud'])for(const face of ['px','nx','py','ny','pz','nz']){
            const b=fs.readFileSync(path.join(WALK,'sky',String(size),name,face+'.jpg'));
            assert.equal(b[0],0xff);bytes+=b.length;
        }
        assert.ok(bytes<limit*1024,size+': '+bytes);
    }
    assert.ok(fs.existsSync(path.join(WALK,'sky','moon.jpg')));
});

test('дымка: туман смешивается с цветом неба по высоте луча, работает и в WebGL 1',()=>{
    const src=fs.readFileSync(path.join(WALK,'sky-light.js'),'utf8');
    assert.match(src,/varying vec2 vFogRay;/);
    assert.match(src,/mix\( fogSky, fogColor, fogLow \)/);
    assert.doesNotMatch(src,/transpose\(/,'transpose нет в GLSL ES 1.0');
});
