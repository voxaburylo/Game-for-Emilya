'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
test('Фоновая загрузка рыбалки запрашивает только существующие модели, по одному разу',async()=>{
    const root=path.join(__dirname,'../walk'),urls=[];
    const ctx=vm.createContext({
        FishingWeather:{pick:()=>0,0:{sky:'lakeside'}},
        fetch:async url=>{urls.push(url);return {arrayBuffer(){}};}
    });
    for(const f of ['fishing-fish.js','fishing-game.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),ctx);
    ctx.FishingGame.warm();ctx.FishingGame.warm();
    await new Promise(resolve=>setImmediate(resolve));
    const models=urls.filter(u=>u.startsWith('fishing/fish-'));
    assert.ok(models.includes('fishing/fish-zander.glb'));
    assert.deepEqual(urls.filter(u=>!fs.existsSync(path.join(root,u))),[]);
    assert.equal(new Set(urls).size,urls.length);
});

test('Підхід до берега готує лише один комплект і не розбирає зграю',async()=>{
    const calls=[],jobs=[];
    const ctx=vm.createContext({
        FishingWeather:{pick:()=>0,0:{sky:'lakeside'}},
        Image:class{decode(){return Promise.resolve();}},
        setTimeout:fn=>jobs.push(fn),clearTimeout(){},THREE:{},
        FishingTackle:{current:()=>({rod:{},reel:{}}),prefetch:async()=>calls.push('prefetch'),
            models:Object.fromEntries(['rod','float','lure'].map(id=>[id,async()=>calls.push(id)]))},
        FishModels:{get:()=>calls.push('fish')}
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/fishing-game.js'),'utf8'),ctx);
    ctx.FishingGame.prepare('bank');ctx.FishingGame.prepare('bank');
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(calls,['prefetch','rod','float','lure']);
    jobs[0]();ctx.FishingGame.prepare('bank');jobs[1]();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(calls,['prefetch','rod','float','lure','prefetch']);
});

test('Містки: підготовка лише після натискання, риболовля на краю і повернення на місце',()=>{
    let go,pointer,options;
    const route=[],calls=[],pos={x:-5,z:0};
    const ctx=vm.createContext({
        performance:{now:()=>0},setTimeout(){},document:{querySelector:()=>({})},
        addEventListener:(name,fn)=>{if(name==='pointerdown')pointer=fn;},
        FishingGame:{warm(){calls.push('warm');},offer(x,y,fn){go=fn;},
            prepare:place=>calls.push(place),async open(opts){options=opts;}},
        fishingPiers:{near:()=>({end:{x:5,z:0},x0:0,z:0,dir:1}),deckAt:()=>null}
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/river.js'),'utf8'),ctx);
    const trip=ctx.fishingTrip({},{family:{tools:{rod:true}}},()=>pos,target=>route.push(target));
    pointer({clientX:150,clientY:410});trip.tap(6,1,0);
    assert.deepEqual(calls,['warm']);assert.equal(route.length,0);
    go();assert.deepEqual(calls,['warm','pier']);assert.equal(options,undefined);
    Object.assign(pos,route[0]);trip.update(1);assert.equal(route[1].x,5);
    pos.x=5;trip.update(2);
    assert.deepEqual([...options.bank],[5,0]);
    assert.equal(options.at.x,150);assert.equal(options.place,'pier');
    options.onClose();assert.deepEqual(pos,{x:5,z:0});assert.equal(route.at(-1),null);
});
