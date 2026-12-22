'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const {context,THREE:T}=require('../tools/actor-harness');

// The game loader returns separate Texture objects backed by one decoded Source.
// Supply pixels only for the canvas calls, keeping the real rig, materials and UVs.
const picture={width:2048,height:2048};
context.Assets={need:async path=>path};
context.document.createElement=()=>({getContext:()=>({
    drawImage(){},getImageData:()=>({data:[142,100,85,255]})
})});
const fresh=()=>vm.runInContext('(()=>{'+fs.readFileSync(require.resolve('../walk/person.js'),'utf8')+'\nreturn Person;})()',context);

for(const mobile of [true,false]){
    test((mobile?'Телефон':'ПК')+' — новый житель не меняет картинку уже загруженного героя',async()=>{
        const Person=fresh();
        context.mobileGraphics=()=>mobile;
        const source=new T.Source(picture),load=T.GLTFLoader.prototype.loadAsync;
        const maps=new Set();
        let originalReleases=0;
        T.GLTFLoader.prototype.loadAsync=async function(path){
            const g=await load.call(this,path);
            g.scene.traverse(m=>{
                if(m.isSkinnedMesh){
                    const map=m.material.map;
                    map.source=source;map.anisotropy=4;map.offset.set(.1,.2);
                    if(!maps.has(map))map.addEventListener('dispose',()=>originalReleases++);
                    maps.add(map);
                }
            });
            return g;
        };
        try{
            const hero=await new T.GLTFLoader().loadAsync('models/resident.glb');
            const original=[...maps][0],version=source.version;
            const person=await Person.create('resident'),map=person.material.map;
            assert.equal(original.image,picture);
            assert.equal(source.version,version);
            assert.equal(map.image.width,mobile?1024:2048);
            assert.equal(map.source===source,!mobile);
            for(const key of ['flipY','colorSpace','wrapS','wrapT','magFilter','minFilter','anisotropy'])
                assert.equal(map[key],original[key],key);
            assert.ok(map.offset.equals(original.offset));
            for(const mesh of person.meshes)assert.equal(mesh.material.map,map);
            let releases=0;
            map.addEventListener('dispose',()=>releases++);
            person.dispose();
            assert.equal(releases,mobile?1:0);
            assert.equal(originalReleases,0);
            hero.scene.traverse(m=>{if(m.isSkinnedMesh)assert.equal(m.material.map.image,picture);});
        }finally{T.GLTFLoader.prototype.loadAsync=load;}
    });
}
