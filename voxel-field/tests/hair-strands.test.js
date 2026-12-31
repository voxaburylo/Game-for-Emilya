const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'../walk'),THREE=require('../walk/three.min.js');
const ids=['resident','lina','mark','ilya'];
function setup(fetcher){
    const context=vm.createContext({THREE,Assets:{need:async f=>f},Image:class{async decode(){}},
        fetch:fetcher||(async f=>{const b=fs.readFileSync(path.join(root,f));return {ok:true,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.length)};})});
    vm.runInContext(fs.readFileSync(path.join(root,'hair-strands.js'),'utf8'),context);
    return vm.runInContext('HairStrands',context);
}

test('Each of the 36 saved haircut numbers has a real fitted style on every adult head',async()=>{
    const hair=setup();
    assert.equal(hair.styles.length,36);
    assert.equal(new Set(hair.styles).size,36-hair.same.size,'repeats are marked for the picker');
    for(const style of new Set(hair.styles)){
        assert.ok(fs.existsSync(path.join(root,'hair',style+'.webp')),style);
        for(const id of ids){
            const s=await hair.load(hair.styles.indexOf(style),id),g=s.geometry,p=g.attributes.position;
            assert.ok(g.index.array.every(i=>i<p.count),style);
            assert.ok(g.index.count/3<16000,style+' stays light enough for a tablet');
            g.computeBoundingBox();const b=g.boundingBox;
            // Волосы сидят на голове: макушка внутри, ширина похожа на человеческую.
            assert.ok(b.max.y>1.45&&b.max.y<1.95&&b.min.x<-.05&&b.max.x>.05&&b.max.x-b.min.x<.6,style+' '+id);
            s.release();
        }
    }
});

test('People with the same haircut share it, and the last one frees the memory',async()=>{
    const hair=setup(),a=await hair.load(0,'lina'),b=await hair.load(25,'lina');
    assert.equal(a.geometry,b.geometry);
    let freed=0;a.geometry.addEventListener('dispose',()=>freed++);
    a.release();a.release();await null;assert.equal(freed,0);
    b.release();await new Promise(setImmediate);assert.equal(freed,1);
});

test('A haircut that failed to download leaves the simple one and can be retried',async()=>{
    let calls=0;const hair=setup(async()=>{calls++;return {ok:false};});
    assert.equal(await hair.load(3,'mark'),null);
    const before=calls;assert.equal(await hair.load(3,'mark'),null);assert.ok(calls>before);
    assert.equal(await hair.load(-1,'mark'),null);
    assert.equal(await hair.load(3,'elina'),null);
});

test('The picker shows a repeated haircut once and keeps an old choice marked',()=>{
    const src=fs.readFileSync(path.join(root,'people.html'),'utf8');
    const chips=vm.runInNewContext(src.slice(src.indexOf('const chips='),src.indexOf('function lookbook'))+'chips',{HairStrands:setup()});
    const html=chips('hairStyle',Array(36).fill('·'),25,'×');
    assert.equal((html.match(/<i /g)||[]).length,28);
    assert.match(html,/data-v="0" aria-pressed="true"/);
});
