'use strict';
// Tablets freeze when GPU memory runs out. Pictures inside .glb models must be
// KTX2 (tools/ktx2-compress.sh): they stay compressed on the GPU.
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path');
const walk=path.join(__dirname,'..','walk');
// Residents and their clothes are recoloured and tested pixel by pixel; not yet compressed.
const people=/^models\/(elina|elina-rumi|ilya|lina|mark|resident)(-wardrobe)?\.glb$|^fishing\/rod\.glb$/;
// Мебель (furniture/<id>/<id>.glb) тоже KTX2: в jpg она занимала в видеокарте телефона
// десятки МБ в городе. Сжата UASTC во всех слотах (без потери качества, без уменьшения).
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
    const loose=glbs(walk).filter(f=>!people.test(f)).filter(f=>images(f).some(m=>m!=='image/ktx2'));
    assert.deepStrictEqual(loose,[],'Сожми: tools/ktx2-compress.sh '+loose.map(f=>'walk/'+f).join(' '));
});
test('Мебель сжата UASTC (качество как в jpg) и геометрия осталась сжатой meshopt',()=>{
    const list=glbs(walk).filter(f=>furniture.test(f));
    assert.ok(list.length>100);
    const bad=list.filter(f=>{
        const b=fs.readFileSync(path.join(walk,f)),json=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
        return !(json.extensionsUsed||[]).includes('EXT_meshopt_compression')||(json.images||[]).some(i=>i.mimeType!=='image/ktx2');
    });
    assert.deepStrictEqual(bad,[],'Сожми: gltf-transform uastc <f> <f> --level 3 --zstd 18 && node tools/meshopt-compress.mjs <f>');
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
        ...['ground-grass','ground-lawn','ground-soil','ground-dirt','ground-gravel','forest-oak','forest-pine-bough','forest-spruce-bough',
            'forest-birch','wild-plants','river-sand','garden-crop-stages'].map(f=>'models/'+f+'.webp')];
    assert.ok(pics.length>100);
    const bad=pics.filter(f=>{const k=path.join(walk,f.replace(/\.(jpg|webp)$/,'.ktx2'));return !fs.existsSync(k)||dims(k).some(d=>d%4);});
    assert.deepStrictEqual(bad,[],'Сожми: python3 tools/ktx2-textures.py '+bad.join(' '));
});
// 22.12: город, крыши, автодром, дерево мебели, цветы, камыш, рельеф отделок, полы двора.
// Только картинки, которые идут через TextureLoader и нигде не рисуются на холсте.
function twinOf(){
    const vm=require('node:vm'),THREE=require('../walk/three.min.js'),context=vm.createContext({THREE});
    vm.runInContext(fs.readFileSync(path.join(walk,'ktx2-textures.js'),'utf8'),context);
    return THREE.KTX2Twin;
}
const ls=(dir,re)=>fs.readdirSync(path.join(walk,dir)).filter(f=>re.test(f)).map(f=>dir+'/'+f);
const folderPics=()=>[...ls('decor/relief',/-s\.webp$/),
    ...['asphalt2.webp','asphalt-street.webp','paving-tile.webp','cobble.jpg','concrete.webp','plaster.webp','silicate.webp','green-metal.webp'].map(f=>'city/'+f),
    ...ls('city/relief',/\.webp$/),...['floor-tile','linoleum','prints','wall-tile'].map(f=>'city/inside/'+f+'.webp'),
    ...ls('roof',/_(diff|nor_gl|rough)\.jpg$/),'roof/box_profile_metal_sheet_grey.webp',
    ...['asphalt','mud','pad'].flatMap(n=>['race/'+n+'.webp','race/'+n+'-nor.webp']),
    ...ls('furniture/tex',/\.jpg$/),...ls('models/flowers',/\.webp$/),...ls('models/reeds',/\.webp$/),
    ...['foundation-aged-brick.jpg','foundation-brick.webp','foundation-sand.webp','foundation-slab.webp','foundation-stone.webp',
        'foundation-white-brick.jpg','laminate-3.jpg','laminate-4.jpg','laminate-8.jpg','marble-1.jpg','marble-2.jpg','marble-4.jpg',
        'marble-6.jpg','yard-materials.webp','path-bricks.webp','path-flagstone.webp','path-planks.webp',
        'water-normals.jpg','fence-rustic.webp'].map(f=>'models/'+f)];
test('Город, крыши, автодром, мебель, цветы и рельеф отделок: у каждой картинки есть KTX2 (UASTC, тот же размер) и загрузчик её берёт',()=>{
    const twin=twinOf(),keep=new Set(['models/flowers/anemone-petal.webp','models/flowers/ranunculus-petal.webp',
        'decor/relief/medieval_blocks_03-s.webp','roof/reed_roof_04_nor_gl.jpg','furniture/tex/bark_brown_02_nor_gl.jpg']);
    for(const f of keep){assert.strictEqual(twin(f),null,f);assert.ok(!fs.existsSync(path.join(walk,f.replace(/\.(jpg|webp)$/,'.ktx2'))),f);}
    const pics=folderPics().filter(f=>!keep.has(f));
    assert.ok(pics.length>190,'картинок '+pics.length);
    const head=f=>{const b=fs.readFileSync(f);return {w:b.readUInt32LE(20),h:b.readUInt32LE(24),levels:b.readUInt32LE(40),scheme:b.readUInt32LE(44)};};
    const bad=[];
    for(const f of pics){
        const k=f.replace(/\.(jpg|webp)$/,'.ktx2'),file=path.join(walk,k);
        if(twin(f)!==k||twin(f+'?v=2')!==k){bad.push(f+': не в списке ktx2-textures.js');continue;}
        if(!fs.existsSync(file)){bad.push(f+': нет '+k);continue;}
        const h=head(file);
        if(h.w%4||h.h%4)bad.push(k+': размер не кратен 4');
        if(h.levels<2)bad.push(k+': нет мип-уровней');
        if(h.scheme!==2)bad.push(k+': не zstd (UASTC)');   // supercompression 2 = zstd, как у UASTC; ETC1S — BasisLZ (1)
    }
    assert.deepStrictEqual(bad,[],'Сожми: python3 tools/ktx2-textures.py folders');
});
test('Картинки, которые рисуются на холсте или читаются по пикселям, и люди остаются обычными',()=>{
    const twin=twinOf();
    for(const f of ['ground.jpg','models/rock.webp','models/ground-forest.webp','models/soil-turn.webp','roof/thumb-roof_09.jpg',
        'race/cards/cup.webp','city/town-park.webp','models/mh/skin.webp','models/rock-normal.webp','decor/relief/brick_wall_001.webp','models/look-1.jpg','models/harvest-apple.png','wardrobe/a.webp'])
        assert.strictEqual(twin(f),null,f);
});
test('Копия текстуры (clone) до и после прихода KTX2 тоже становится сжатой, мип-уровни не пересчитываются',async()=>{
    const vm=require('node:vm'),THREE=require('../walk/three.min.js');
    let arrive;
    THREE.GLTFLoader={sharedKTX2:()=>({load:(url,ok)=>{arrive=()=>ok({image:{width:4,height:4},mipmaps:[{data:new Uint8Array(16),width:4,height:4},{data:new Uint8Array(16),width:2,height:2}],format:THREE.RGBA_ASTC_4x4_Format,type:THREE.UnsignedByteType});}})};
    const context=vm.createContext({THREE});
    vm.runInContext(fs.readFileSync(path.join(walk,'ktx2-textures.js'),'utf8'),context);
    const t=new THREE.TextureLoader().load('race/pad.webp');t.colorSpace=THREE.SRGBColorSpace;
    const early=t.clone();
    arrive();
    const late=t.clone();late.generateMipmaps=true;
    for(const x of [t,early,late]){
        assert.ok(x.isCompressedTexture);assert.strictEqual(x.mipmaps.length,2);assert.strictEqual(x.generateMipmaps,false);
        assert.strictEqual(x.format,THREE.RGBA_ASTC_4x4_Format);assert.strictEqual(x.colorSpace,THREE.SRGBColorSpace);
    }
    delete THREE.GLTFLoader;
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
