'use strict';
// Фотостудия значков (A1): у каждой вещи игры есть свой снимок 256×256, и он лежит на месте.
// Снимки делает python3 voxel-field/tools/icon-studio/shoot.py — этот тест ловит вещь без снимка.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,existsSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const walk=join(__dirname,'..','walk');
const index=JSON.parse(readFileSync(join(walk,'icons','index.json'),'utf8'));

// Размер картинки webp из заголовка (VP8, VP8L или VP8X).
function webpSize(buf){
    assert.equal(buf.toString('ascii',0,4),'RIFF');assert.equal(buf.toString('ascii',8,12),'WEBP');
    const kind=buf.toString('ascii',12,16);
    if(kind==='VP8 ')return [buf.readUInt16LE(26)&0x3fff,buf.readUInt16LE(28)&0x3fff];
    if(kind==='VP8L'){const b=buf.readUInt32LE(21);return [(b&0x3fff)+1,((b>>14)&0x3fff)+1];}
    if(kind==='VP8X')return [buf.readUIntLE(24,3)+1,buf.readUIntLE(27,3)+1];
    throw new Error('непонятный webp '+kind);
}

test('every furniture item has its own icon',()=>{
    const catalog=JSON.parse(readFileSync(join(walk,'furniture','catalog.json'),'utf8'));
    const missing=catalog.map(i=>i.id).filter(id=>!index.furniture?.[id]);
    assert.deepEqual(missing,[]);
});

test('every wall covering, floor and roof has its own icon',()=>{
    const ctx={};vm.createContext(ctx);
    vm.runInContext(readFileSync(join(walk,'decor-data.js'),'utf8')+';this.walls=decorWalls;this.floors=decorFloors;',ctx);
    assert.deepEqual(Object.keys(ctx.walls).filter(id=>!index.wallpaper?.[id]),[]);
    assert.deepEqual(Object.keys(ctx.floors).filter(id=>!index.floors?.['floor-'+id]),[]);
    const roof=readFileSync(join(walk,'roof.js'),'utf8');
    const colors=/const colors=\{([\s\S]*?)\};\n/.exec(roof)[1];
    const ids=[...colors.matchAll(/(\w+):\['/g)].map(m=>m[1]);
    assert.ok(ids.length>=14);
    assert.deepEqual(ids.filter(id=>!index.roofs?.[id]),[]);
    for(const id of ['stone','brick','white-brick','aged-brick']){assert.ok(index.walls?.[id],id);assert.ok(index.foundations?.[id],id);}
    for(const id of ['tractor','jcb','trailer'])assert.ok(index.machines?.[id],id);
});

test('every icon file exists and is a 256×256 webp',()=>{
    let n=0;
    for(const [group,items] of Object.entries(index))for(const [id,it] of Object.entries(items)){
        assert.equal(it.file,`icons/${group}/${id}.webp`);
        const p=join(walk,it.file);assert.ok(existsSync(p),p);
        assert.deepEqual(webpSize(readFileSync(p)),[256,256],p);n++;
    }
    assert.ok(n>200,'снимков '+n);
});
