'use strict';
// Освобождение копий KTX2 после загрузки в видеокарту (walk/texture-release.js):
// после загрузки уровни освобождаются, при повторной загрузке распаковываются
// заново из сохранённого файла и картинка снова такая же.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');

function setup(){
    const timers=[];
    let created=0;
    class KTX2Loader{
        _createTexture(buffer){
            created++;
            const bytes=new Uint8Array(buffer);
            const texture=new THREE.CompressedTexture([
                {data:new Uint8Array(bytes),width:4,height:4},
                {data:new Uint8Array(bytes.subarray(0,4)),width:2,height:2}],4,4);
            return Promise.resolve(texture);
        }
    }
    const T={...THREE,KTX2Loader};
    T.Texture=THREE.Texture;
    const ctx=vm.createContext({THREE:T,WeakRef,localStorage:{getItem:()=>null},
        setTimeout:(fn)=>{timers.push(fn);return timers.length;},ArrayBuffer,Uint8Array,Promise});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/texture-release.js'),'utf8'),ctx);
    return {T,loader:new KTX2Loader(),timers,created:()=>created};
}

test('KTX2: копия освобождается после загрузки и восстанавливается для повторной',async()=>{
    const {T,loader,timers,created}=setup();
    const packed=new Uint8Array([9,8,7,6,5,4,3,2,1,1,2,3,4,5,6,7]).buffer;
    const texture=await loader._createTexture(packed);
    const clone=texture.clone();
    assert.equal(typeof clone.onUpdate,'function','копия следит за загрузкой');
    clone.onUpdate(clone);
    assert.equal(timers.length,1);
    timers.shift()();
    const stats=T.TextureRelease.stats();
    assert.equal(stats.freed,20,'уровни освобождены');
    // Повторная загрузка: пустые уровни нужного размера, а распаковка снова.
    const blank=clone.mipmaps[0].data;
    assert.equal(blank.byteLength,16);
    assert.ok(blank.every(v=>v===0));
    const version=clone.version;
    await new Promise(r=>setImmediate(r));
    assert.deepEqual([...clone.mipmaps[0].data],[9,8,7,6,5,4,3,2,1,1,2,3,4,5,6,7],'картинка та же');
    assert.deepEqual([...texture.mipmaps[1].data],[9,8,7,6],'и у оригинала');
    assert.ok(clone.version>version,'копия отправится в видеокарту заново');
    assert.equal(T.TextureRelease.stats().restored,1);
    assert.equal(T.TextureRelease.stats().kept,16,'вторую копию файла не держим');
    assert.equal(created(),2);
    // После новой загрузки снова освобождается.
    clone.onUpdate(clone);timers.shift()();
    assert.equal(T.TextureRelease.stats().freed,20);
});

test('KTX2: копия, сделанная после освобождения, не заставляет видеокарту перезаливать картинку пустыми уровнями',async()=>{
    // 21.12: урна в городе на ПК становилась чёрной — вторая модель с той же картинкой
    // появлялась через >5 с, Texture.copy() помечал общую картинку изменённой, и three.js
    // заново отправлял её в видеокарту уже из пустых уровней.
    const {T,loader,timers,created}=setup();
    const packed=new Uint8Array([9,8,7,6,5,4,3,2,1,1,2,3,4,5,6,7]).buffer;
    const texture=await loader._createTexture(packed);
    const first=texture.clone();
    first.onUpdate(first);timers.shift()();
    assert.equal(T.TextureRelease.stats().freed,20);
    const version=texture.source.version;
    const late=texture.clone();
    assert.equal(late.source,texture.source,'та же картинка');
    assert.equal(texture.source.version,version,'картинка не помечена изменённой');
    assert.ok(late.version>0,'новая копия сама привяжется к уже залитой картинке');
    await new Promise(r=>setImmediate(r));
    assert.equal(created(),1,'распаковывать заново не пришлось');
    // До освобождения копия ведёт себя как обычно (three.js сам решает, что заливать).
    const {T:T2,loader:loader2}=setup();
    const fresh=await loader2._createTexture(packed.slice(0));
    const v=fresh.source.version;fresh.clone();
    assert.equal(fresh.source.version,v+1);
    assert.equal(T2.TextureRelease.stats().freed,0);
});
