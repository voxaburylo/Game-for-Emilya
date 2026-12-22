'use strict';
// Test the actual GLB skeletons and animation clips without a GPU.
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const read=file=>fs.readFileSync(path.join(__dirname,'../walk',file));
const noop=()=>{};
const context=vm.createContext({
    THREE,console,URL,Blob,TextDecoder,Uint8Array,Uint16Array,Int8Array,Int16Array,Int32Array,Uint32Array,Float32Array,ArrayBuffer,
    fetch:async file=>new Response(read(file.split('?')[0])),
    addEventListener:noop,clamp:(v,min,max)=>Math.max(min,Math.min(max,v)),
    document:{
        head:{append:noop},body:{append:noop},addEventListener:noop,querySelectorAll:()=>[],
        createElement:()=>({querySelector:()=>({classList:{remove:noop}})})
    }
});
context.self=context;
for(const file of ['gltf-loader.js','resident-surface.js','emotions.js','resident-expression.js','actors.js','anim-layers.js','ride.js']){
    vm.runInContext(read(file).toString(),context,{filename:file});
}
// В Node нет декодера изображений браузера. Для проверки скелета достаточно пустой текстуры.
THREE.TextureLoader.prototype.load=function(url,ready){
    const texture=new THREE.Texture();
    queueMicrotask(()=>ready?.(texture));
    return texture;
};
let lastLoad;
THREE.GLTFLoader.prototype.loadAsync=function(file){
    const b=read(file.split('?')[0]);
    return lastLoad=this.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
};

module.exports={context,THREE,noop,loaded:()=>lastLoad};
