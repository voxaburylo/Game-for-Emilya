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
