'use strict';
// Tablets freeze when GPU memory runs out. Pictures inside .glb models must be
// KTX2 (tools/ktx2-compress.sh): they stay compressed on the GPU.
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path');
const walk=path.join(__dirname,'..','walk');
// Residents and their clothes are recoloured and tested pixel by pixel; not yet compressed.
const people=/^models\/(elina|elina-rumi|ilya|lina|mark|resident)(-wardrobe)?\.glb$|^fishing\/rod\.glb$/;
// Мебель Poly Haven (furniture/<id>/<id>.glb): картинки 512 px в jpg. В KTX2 они в 2–5 раз
// тяжелее для скачивания (нормали UASTC), а меню должно показывать предмет быстро.
const furniture=/^furniture\/([^/]+)\/\1\.glb$/;
function glbs(dir,out=[]){
    for(const e of fs.readdirSync(dir,{withFileTypes:true})){
        const p=path.join(dir,e.name);
        if(e.isDirectory())glbs(p,out);else if(e.name.endsWith('.glb'))out.push(path.relative(walk,p).split(path.sep).join('/'));
    }
    return out;
}
function images(file){
    const b=fs.readFileSync(path.join(walk,file)),json=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
    return (json.images||[]).map(i=>i.mimeType||path.extname(i.uri||'').slice(1));
}
test('Картинки моделей сжаты в KTX2 (меньше памяти видеокарты на планшете)',()=>{
    const loose=glbs(walk).filter(f=>!people.test(f)&&!furniture.test(f)).filter(f=>images(f).some(m=>m!=='image/ktx2'));
    assert.deepStrictEqual(loose,[],'Сожми: tools/ktx2-compress.sh '+loose.map(f=>'walk/'+f).join(' '));
});
test('Загрузчик моделей сам подключает KTX2 и не падает без него (тесты в node)',async()=>{
    const vm=require('node:vm'),THREE=require('../walk/three.min.js');
    const context=vm.createContext({THREE,console,URL,Blob,TextDecoder,ArrayBuffer,Uint8Array,DataView,Promise,setTimeout,clearTimeout,Int16Array,Uint16Array,Uint32Array,Float32Array});context.self=context;
    vm.runInContext(fs.readFileSync(path.join(walk,'gltf-loader.js'),'utf8'),context);
    const b=fs.readFileSync(path.join(walk,'market/apple.glb'));
    const {scene}=await new THREE.GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
    let maps=0;scene.traverse(o=>{if(o.material?.map)maps++;});
    assert.ok(maps>0);
});
test('Одна и та же модель, загруженная дважды, хранит картинку в видеокарте один раз',async()=>{
    const vm=require('node:vm'),THREE=require('../walk/three.min.js');
    const context=vm.createContext({THREE,console,URL,Blob,TextDecoder,ArrayBuffer,Uint8Array,DataView,Promise,setTimeout,clearTimeout,Int16Array,Uint16Array,Uint32Array,Float32Array});context.self=context;
    vm.runInContext(fs.readFileSync(path.join(walk,'gltf-loader.js'),'utf8'),context);
    // Без браузера картинка не декодируется: подставляем пустую, важна только общая основа.
    THREE.TextureLoader.prototype.load=function(url,onLoad){const t=new THREE.Texture({width:1,height:1});setTimeout(()=>onLoad&&onLoad(t));return t;};
    const b=fs.readFileSync(path.join(walk,'models/resident.glb'));
    const parse=()=>new THREE.GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
    const maps=g=>{const out=[];g.scene.traverse(o=>{if(o.material?.map)out.push(o.material.map);});return out;};
    const [a,c]=[maps(await parse()),maps(await parse())];
    assert.ok(a.length>0&&a.length===c.length);
    a.forEach((t,i)=>{assert.notStrictEqual(t,c[i]);assert.strictEqual(t.source,c[i].source);});
});
test('У каждой картинки обоев, полов, затенения, земли и леса есть сжатая копия KTX2 размером кратным 4',()=>{
    const dims=f=>{const b=fs.readFileSync(f);return [b.readUInt32LE(20),b.readUInt32LE(24)];};
    const pics=[...fs.readdirSync(path.join(walk,'decor')).filter(f=>f.endsWith('.jpg')).map(f=>'decor/'+f),
        ...fs.readdirSync(path.join(walk,'decor/relief')).filter(f=>f.endsWith('-ao.webp')).map(f=>'decor/relief/'+f),
        ...['ground-grass','ground-soil','ground-dirt','ground-gravel','forest-oak','forest-pine','forest-spruce',
            'forest-birch','wild-plants','river-sand','garden-crop-stages'].map(f=>'models/'+f+'.webp')];
    assert.ok(pics.length>100);
    const bad=pics.filter(f=>{const k=path.join(walk,f.replace(/\.(jpg|webp)$/,'.ktx2'));return !fs.existsSync(k)||dims(k).some(d=>d%4);});
    assert.deepStrictEqual(bad,[],'Сожми: python3 tools/ktx2-textures.py '+bad.join(' '));
});

test('У картинок одежды и тел жителей есть сжатая копия того же размера',()=>{
    // Без неё одежда одного горожанина занимала в видеокарте ~10 МБ, а на телефоне
    // лицо уменьшалось вдвое.
    const dims=f=>{const b=fs.readFileSync(f);return [b.readUInt32LE(20),b.readUInt32LE(24)];};
    const clothes=fs.readdirSync(path.join(walk,'mh')).filter(f=>f.endsWith('.webp')).map(f=>'mh/'+f.replace('.webp','.ktx2'));
    assert.ok(clothes.length>150);
    const bodies=['resident','mark','lina','ilya'].map(f=>'models/'+f+'-atlas.ktx2');
    const bad=[...clothes,...bodies].filter(f=>{const k=path.join(walk,f);return !fs.existsSync(k)||dims(k).some(d=>d%4);});
    assert.deepStrictEqual(bad,[],'Сожми: python3 tools/people-ktx2.py');
    for(const f of bodies)assert.deepStrictEqual(dims(path.join(walk,f)),[2048,2048]);
});
