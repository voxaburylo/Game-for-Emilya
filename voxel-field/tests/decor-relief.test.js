'use strict';
// Рельеф отделки (17.12.2026): у каждой фото-отделки есть карта нормалей для ПК
// (decor/relief/<id>.webp) и облегчённая для телефона (<id>-s.webp). Без файла
// материал получил бы пустую карту и стал бы чёрным. Новые крыши — с тремя картинками.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
test('у каждой отделки есть рельеф для ПК и для планшета',()=>{
    const ctx=vm.createContext({});
    vm.runInContext(fs.readFileSync(path.join(WALK,'decor-data.js'),'utf8')+';this.W=decorWalls;this.F=decorFloors;',ctx);
    const ids=[...Object.entries(ctx.W),...Object.entries(ctx.F)].filter(([,v])=>!v.pattern).map(([k])=>k);
    const base=['slab','sand','stone','brick','white-brick','aged-brick'].map(k=>'foundation-'+k).concat(['laminate-3','laminate-4','laminate-8']);
    const missing=[...ids,...base].flatMap(i=>[i+'.webp',i+'-s.webp']).filter(f=>!fs.existsSync(path.join(WALK,'decor/relief',f)));
    assert.deepEqual(missing,[]);
    for(const id of ids)assert.ok(fs.existsSync(path.join(WALK,'decor','thumb-'+id+'.jpg')),'нет миниатюры '+id);
});
test('у каждой крыши есть цвет, рельеф и шероховатость',()=>{
    const src=fs.readFileSync(path.join(WALK,'roof.js'),'utf8');
    const kinds=src.match(/const kinds=\{([\s\S]*?)\};/)[1];
    const files=[...kinds.matchAll(/:\['([a-z0-9_]+)'/g)].map(m=>m[1]);
    assert.ok(files.length>=10);
    for(const f of files)for(const s of ['diff','nor_gl','rough'])assert.ok(fs.existsSync(path.join(WALK,'roof',f+'_'+s+'.jpg')),f+'_'+s);
});
