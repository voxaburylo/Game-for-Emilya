'use strict';
// Улица заведений: заказы решаемы, деньги не текут сами, дома добавляются один раз.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'../walk');
function memory(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};}
function world(...files){
    const ctx=vm.createContext({console,localStorage:memory()});
    for(const f of files)vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
    return ctx;
}
const plain=v=>JSON.parse(JSON.stringify(v));
const day=86400000,T=new Date(2026,11,22,12).getTime();

test('Любой заказ можно собрать: нужная картинка есть на каждом шаге, без повторов',()=>{
    const {BizStreet:S}=world('prices.js','biz-street.js');
    for(const style of Object.keys(S.styles))for(let i=0;i<300;i++){
        const o=S.order(style);
        assert.equal(o.choices.length,o.want.length);
        o.want.forEach((w,k)=>{
            assert.ok(o.choices[k].includes(w),style);
            assert.equal(new Set(o.choices[k]).size,o.choices[k].length);
            assert.ok(o.choices[k].length<=6);
        });
    }
});
test('За помощь платят не больше десяти раз за день на все пять заведений',()=>{
    const {BizStreet:S}=world('prices.js','biz-street.js');
    let sum=0;const styles=Object.keys(S.styles);
    for(let i=0;i<40;i++)sum+=S.finish(styles[i%5],true,T+i*1000);
    assert.equal(sum,S.limit*S.pay(true));assert.equal(S.left(T),0);
    assert.equal(S.finish('candy',false,T+day),S.pay(false));
    assert.equal(S.read(T).done.candy,9);
});
test('Купленное заведение не приносит монет без игрока',()=>{
    const ctx=world('prices.js','biz-street.js','property.js');
    const run=c=>vm.runInContext(c,ctx);
    ctx.family={coins:5000};ctx.now=T;
    run('var earth={family,pay(n){if(family.coins<n)return false;family.coins-=n;return true;}};var book=PropertyBook.create(earth,()=>now);');
    for(const s of Object.keys(ctx.BizStreet.styles))assert.equal(run(`book.act('${s}','buy').ok`),true,s);
    assert.equal(ctx.family.coins,5000-3700);
    assert.equal(run("book.act('candy','buy').ok"),false);
    ctx.now+=30*day;
    for(const s of Object.keys(ctx.BizStreet.styles)){const p=plain(run(`book.read('${s}')`));assert.equal(p.sales+p.idle,0);}
    assert.equal(run("book.collectAll().ok"),false);
    // Сохранение переживает перезаход.
    assert.equal(run("Object.keys(PropertyBook.restore(JSON.parse(JSON.stringify(family.properties)))).length"),5);
});
test('Своё заведение: одна вещь в день бесплатно',()=>{
    const {BizStreet:S}=world('biz-street.js');
    assert.equal(S.gift('toys',false,T),false);assert.equal(S.gift('toys',true,T),true);
    assert.equal(S.useGift('toys',T),true);assert.equal(S.useGift('toys',T),false);
    assert.equal(S.gift('toys',true,T),false);assert.equal(S.gift('candy',true,T),true);assert.equal(S.gift('toys',true,T+day),true);
});
test('Игрушки: каждый день другие, за несколько дней встречаются все',()=>{
    const {BizStreet:S}=world('biz-street.js'),seen=new Set();
    for(let d=0;d<11;d++){const s=S.shelf(T+d*day);assert.equal(new Set(s).size,6);s.forEach(t=>seen.add(t));}
    assert.equal(seen.size,S.toys.length);
    S.addToy('dog',T);assert.equal(S.read(T+9*day).toys.dog,1);assert.equal(S.addToy('нет',T),false);
});
test('Испорченное сохранение не ломает счёт',()=>{
    const ctx=world('biz-street.js'),S=ctx.BizStreet;
    for(const bad of ['{','null','[]','{"day":1,"paid":-5,"toys":{"dog":"x","__proto__":3},"done":7}']){
        ctx.localStorage.setItem(S.key,bad);const s=plain(S.read(T));assert.equal(s.paid,0);assert.deepEqual(s.toys,{});
    }
});
test('Дома добавляются один раз и не встают на занятое место',()=>{
    const {BizStreet:S}=world('biz-street.js'),l={items:[],east:1};
    const a=S.extend(l);assert.equal(a.items.length,5);assert.equal(a.biz,1);
    assert.equal(S.extend(a),a);assert.equal(S.extend({items:[]}).items.length,0);
    assert.equal(S.extend(l,()=>true),l);
    // Дом убрали в режиме разработчика — сам он не вернётся.
    assert.equal(S.extend({...a,items:[]}).items.length,0);
});
test('Картинка есть у каждого варианта, вещи и заведения',()=>{
    const {BizStreet:S}=world('biz-street.js'),has=n=>assert.ok(fs.existsSync(path.join(WALK,'icons/biz',n+'.webp')),n);
    for(const s of Object.keys(S.styles))has('shop-'+s);
    for(const [i,p] of ['cake-','cream-','cake-'].entries())for(const id of S.steps.candy[i])has(p+id);
    for(const [i,p] of ['','box-','bow-'].entries())for(const id of S.steps.toys[i])has(p+id);
    for(const id of S.flowers)has(id);for(const id of S.cuts)has('hair-'+id);S.dyes.forEach((_,i)=>has('dye-'+i));
    for(const [a,f] of Object.entries(S.feeds)){has('pet-'+a);has('feed-'+f);}
    for(const [k,id] of Object.entries(S.bouquets)){
        has('bouquet-'+k);
        const c=JSON.parse(fs.readFileSync(path.join(WALK,'furniture/catalog.json'),'utf8')).find(c=>c.id===id);
        assert.ok(c?.shop,id+' есть в каталоге и продаётся только в цветочном');
        assert.ok(fs.existsSync(path.join(WALK,'furniture',id,id+'.glb')),id);
        assert.ok(fs.existsSync(path.join(WALK,'icons/furniture',id+'.webp')),id);
    }
    has('friend-cat');has('friend-dog');
});
test('Букет и причёска: купленное остаётся, за то же самое не платят',()=>{
    const crew=fs.readFileSync(path.join(WALK,'biz-crew.js'),'utf8'),furn=fs.readFileSync(path.join(WALK,'furniture.js'),'utf8'),pets=fs.readFileSync(path.join(WALK,'pets.js'),'utf8');
    assert.match(crew,/WalkGifts\.add\(id\)/);
    assert.match(crew,/wear=\(change,on\)=>on\?\{[^}]*selected:true,fn:\(\)=>\{\}\}/);
    assert.match(crew,/mine\.adopt\(kind\)/);assert.match(pets,/adopt,max:petRules\.max/);
    // Букет в меню мебели виден, только пока он есть в подарках, и берётся оттуда.
    assert.match(furn,/!c\.shop\|\|globalThis\.WalkGifts\?\.has\(c\.id\)/);
    assert.match(furn,/info\.shop&&!from&&globalThis\.WalkGifts\?\.has\(id\)\)gift=true/);
});
test('Комнаты: от двери есть дорога к прилавку и рабочему месту',()=>{
    const {BizStreet:S}=world('biz-street.js');
    for(const s of Object.keys(S.styles)){
        const o={...S.styles[s],s},solids=[];
        const push=(x,z,w,d)=>solids.push({x,z,w,d});
        const p=S.plan(o,{place:(m,x,z,w,h,d)=>push(x,z,w,d),built:(m,x,z,w,h,d)=>push(x,z,w,d),solid:push,pots:[]});
        const free=(x,z)=>Math.abs(x)<o.w/2-.45&&z>-o.d/2+.45&&z<o.d/2+.6&&!solids.some(a=>Math.abs(x-a.x)<a.w/2+.24&&Math.abs(z-a.z)<a.d/2+.24);
        const step=.1,key=(i,j)=>i+','+j,seen=new Set([key(0,39)]),queue=[[0,39]];
        while(queue.length){const [i,j]=queue.pop();for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]){const k=key(i+a,j+b);if(!seen.has(k)&&free((i+a)*step,(j+b)*step)){seen.add(k);queue.push([i+a,j+b]);}}}
        const reach=([x,z])=>[...seen].some(k=>{const [i,j]=k.split(',');return Math.hypot(i*step-x,j*step-z)<.16;});
        assert.ok(reach(p.counter),s+' прилавок');assert.ok(reach(p.work.spot),s+' место работы');
    }
});

test('Лёгкие вещи для телефона: те же имена, а треугольников примерно вдвое меньше',()=>{
    const read=f=>{
        const b=fs.readFileSync(path.join(__dirname,'../walk/city',f)),j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
        const names=j.nodes.map(n=>n.name).filter(Boolean).sort().join();
        return {names,faces:j.meshes.reduce((s,m)=>s+m.primitives.reduce((t,p)=>t+j.accessors[p.indices].count/3,0),0)};
    };
    for(const f of ['inside/biz-goods','ua/aircon','ua/manhole']){
        const full=read(f+'.glb'),lite=read(f+'-lite.glb');
        assert.equal(lite.names,full.names,f);assert.ok(lite.faces<full.faces*.6,f+' '+lite.faces);
    }
});
