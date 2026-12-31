'use strict';
// Освобождение копий KTX2 после загрузки в видеокарту (walk/texture-release.js):
// после загрузки уровни освобождаются, при повторной загрузке распаковываются
// заново из сохранённого файла и картинка снова такая же.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');

async function until(ok){for(let i=0;i<200&&!ok();i++)await new Promise(r=>setTimeout(r,5));}

function setup(fetch){
    const timers=[],asked=[],files={};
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
    class FileLoader{
        setPath(){} setCrossOrigin(){} setResponseType(){} setWithCredentials(){}
        load(url,ok){
            asked.push('load '+url);
            files[url]??=new Uint8Array([9,8,7,6,5,4,3,2,1,1,2,3,4,5,6,7]).buffer;ok(files[url]);
        }
    }
    const T={...THREE,KTX2Loader,FileLoader};
    T.Texture=THREE.Texture;
    const ctx=vm.createContext({THREE:T,WeakRef,localStorage:{getItem:()=>null},
        setTimeout:(fn)=>{timers.push(fn);return timers.length;},ArrayBuffer,Uint8Array,Promise,Blob,Error,
        fetch:url=>{asked.push('fetch '+url);return fetch(url);}});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/texture-release.js'),'utf8'),ctx);
    return {T,loader:new KTX2Loader(),timers,asked,created:()=>created};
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
    await until(()=>clone.version>version);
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

test('KTX2: отдельный файл не хранится в памяти, а при нужде берётся по адресу ещё раз',async()=>{
    // 22.12: упакованные копии всех картинок занимали ~46 МБ в городе.
    let online=false;
    const bytes=[9,8,7,6,5,4,3,2,1,1,2,3,4,5,6,7];
    const {T,loader,timers,asked}=setup(async()=>{
        if(!online)throw new Error('offline');
        return {ok:true,arrayBuffer:async()=>new Uint8Array(bytes).buffer};
    });
    const texture=await new Promise((ok,no)=>loader.load('decor/oak.ktx2',ok,undefined,no));
    texture.onUpdate(texture);timers.shift()();
    assert.equal(T.TextureRelease.stats().freed,20);
    assert.ok(texture.mipmaps[0].data.every(v=>v===0));
    // Связи нет: пробуем ещё, а не оставляем пустую картинку навсегда.
    await until(()=>timers.length);
    online=true;timers.shift()();
    await until(()=>T.TextureRelease.stats().restored);
    assert.deepEqual([...texture.mipmaps[0].data],bytes);
    assert.deepEqual(asked,['load decor/oak.ktx2','fetch decor/oak.ktx2','fetch decor/oak.ktx2']);
});

test('Формы лица: копия в памяти уходит после отправки в видеокарту',()=>{
    const {T}=setup();
    const shapes=new T.DataArrayTexture(new Float32Array(64),4,2,2);shapes.type=THREE.FloatType;
    shapes.onUpdate(shapes);
    assert.equal(shapes.image.data,null);
    assert.deepEqual([shapes.image.width,shapes.image.height,shapes.image.depth],[4,2,2]);
    assert.equal(T.TextureRelease.stats().shapes,256);
    const bytes=new T.DataArrayTexture(new Uint8Array(4),1,1,1);
    assert.ok(!bytes.onUpdate,'чужие картинки не трогаем');
});

test('KTX2: два одновременных запроса одного файла распаковываются один раз',async()=>{
    // Загрузчик отдаёт обоим один буфер; вторая отправка в worker падала, и он зависал навсегда.
    const {loader,created}=setup();
    const get=()=>new Promise((ok,no)=>loader.load('mh/hat.ktx2',ok,undefined,no));
    const [a,b]=await Promise.all([get(),get()]);
    assert.equal(a,b);assert.equal(created(),1);
});

test('KTX2: пока картинка распаковывается, видеокарта получает размытую копию, а не пустоту',async()=>{
    // 31.12: пустой блок ASTC — ярко-фиолетовый: заборы в городе были фиолетовыми.
    for(const texel of [1,4]){                          // ASTC/BC7: блок 4×4 = 16 байт; RGBA: 4 байта на точку
        const timers=[];
        class KTX2Loader{_createTexture(){
            const mips=[256,128,64,32,16,8,4,2,1].map(n=>{
                const cell=texel===1?4:1,w=Math.ceil(n/cell),size=texel===1?16:4,data=new Uint8Array(w*w*size);
                // Левая половина — 10, правая — 200.
                for(let y=0;y<w;y++)for(let x=0;x<w;x++)data.fill(x<w/2?10:200,(y*w+x)*size,(y*w+x+1)*size);
                return {data,width:n,height:n};
            });
            return Promise.resolve(new THREE.CompressedTexture(mips,256,256));
        }}
        const T={...THREE,KTX2Loader,FileLoader:class{}};
        const ctx=vm.createContext({THREE:T,WeakRef,localStorage:{getItem:()=>null},setTimeout:fn=>timers.push(fn),
            ArrayBuffer,Uint8Array,Promise,Blob,Error});
        vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/texture-release.js'),'utf8'),ctx);
        const t=await new KTX2Loader()._createTexture(new ArrayBuffer(8)),real=t.mipmaps[0].data.slice();
        t.onUpdate(t);timers.shift()();
        assert.deepEqual([...t.mipmaps[0].data],[...real],'цвета на своих местах, размер тот же');
        assert.ok(t.mipmaps[8].data.every(v=>v),'и в самых мелких уровнях');
    }
});

test('KTX2: вернувшуюся картинку не отпускаем, пока экран загрузки не дал её нарисовать',async()=>{
    const {T,loader,timers}=setup(),R=T.TextureRelease;
    loader._createTexture=T.KTX2Loader.prototype._createTexture;
    const mips=()=>[128,64].map(n=>({data:new Uint8Array(n*n).fill(7),width:n,height:n}));
    const t=await loader._createTexture(new ArrayBuffer(8)),g=R.group(t);
    g.mips.forEach((m,i)=>Object.assign(m,mips()[i]));
    t.onUpdate(t);timers.shift()();
    assert.ok(R.shrink(g));await R.grow(g);
    timers.shift()();assert.equal(g.freed,false,'ещё не нарисована — ждём');
    t.onUpdate(t);timers.shift()();assert.equal(g.freed,true,'нарисована — копия не нужна');
});
