'use strict';
// Меню мебели: 3D-предмет в окне покупки должен качаться одним файлом .glb
// (кэш на день), а не пятью (.gltf, потом .bin и 3 картинки без кэша).
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'..','walk','furniture');
test('Каждая модель мебели — один файл furniture/<id>/<id>.glb',()=>{
    const dirs=fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory()&&!['extra','tex','thumbs'].includes(e.name)).map(e=>e.name);
    assert.ok(dirs.length>70);
    const bad=dirs.filter(d=>!fs.existsSync(path.join(dir,d,d+'.glb'))||fs.existsSync(path.join(dir,d,d+'.gltf')));
    assert.deepStrictEqual(bad,[],'Собери: node tools/furniture-glb.mjs walk/furniture/<id>/<id>.gltf');
    const vercel=JSON.parse(fs.readFileSync(path.join(__dirname,'..','vercel.json'),'utf8'));
    assert.ok(vercel.headers.some(h=>/glb/.test(h.source)&&h.headers.some(x=>/max-age=[1-9]/.test(x.value))),'.glb кэшируется');
});
test('Меню заранее качает модели и начинает готовить предмет по касанию',()=>{
    const menu=fs.readFileSync(path.join(__dirname,'..','walk','build-menu.js'),'utf8');
    const furn=fs.readFileSync(path.join(__dirname,'..','walk','furniture.js'),'utf8');
    assert.match(menu,/furnitureShop\?\.prefetch\?\./);assert.match(menu,/furnitureShop\?\.warm\?\./);
    assert.match(furn,/prefetch,warm\(id\)/);assert.match(furn,/loadAsync\(modelUrl\(id\)\)/);
});
