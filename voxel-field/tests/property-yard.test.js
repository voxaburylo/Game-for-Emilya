'use strict';
// Дворы своих предприятий: работники, твёрдые вещи, фото для окон (property-yard.js).
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'../walk'),THREE=require('../walk/three.min.js');
function world(){
    const ctx=vm.createContext({console,globalThis:null});ctx.globalThis=ctx;
    for(const f of ['prices','biz-street','property','property-yard','town-brain'])vm.runInContext(fs.readFileSync(path.join(WALK,f+'.js'),'utf8'),ctx,{filename:f});
    vm.runInContext('globalThis.book=PropertyBook',ctx);return ctx;
}
const site=(ctx,id,rooms)=>({id,x:ctx.book.catalog[id].x,z:ctx.book.catalog[id].z,w:5.2+rooms*1.4,d:4,rooms});
test('Работники двора не ходят сквозь стены, технику и бочки при любых улучшениях',()=>{
    const ctx=world();
    for(const id of ['farm','mill','service'])for(let rooms=0;rooms<3;rooms++)for(let gear=0;gear<4;gear++){
        const s=site(ctx,id,rooms),{solids}=ctx.PropertyYard.build(THREE,s,gear);
        const hard=[{x:0,z:0,hw:s.w/2,hd:2},...solids];
        for(const [job,loop] of ctx.PropertyYard.posts[id](s.w/2))for(let i=0;i<loop.length;i++){
            const a=loop[i],b=loop[(i+1)%loop.length];
            for(let k=0;k<=20;k++){
                const x=a[0]+(b[0]-a[0])*k/20,z=a[1]+(b[1]-a[1])*k/20;
                const hit=hard.find(o=>Math.abs(x-o.x)<o.hw+.12&&Math.abs(z-o.z)<o.hd+.12);
                assert.ok(!hit,[id,rooms,gear,job,x.toFixed(2),z.toFixed(2),JSON.stringify(hit)].join(' '));
            }
        }
    }
});
test('Наняли — человек во дворе с тем же лицом, уволили — ушёл',()=>{
    const ctx=world(),s=site(ctx,'farm',2),{crew}=ctx.PropertyYard,B=ctx.TownBrain;
    crew(B,s,[{id:0},{id:2}]);
    assert.deepEqual(Array.from(B.roles(r=>r.id.startsWith('yard-')),r=>r.name),['Вера','Ася']);
    assert.equal(B.get('yard-farm-2').look.from,ctx.book.catalog.farm.faces[2]);
    const q=B.sample('yard-farm-0',500);
    assert.ok(Math.hypot(q.x-s.x,q.z-s.z)<9&&!q.indoor);
    crew(B,s,[{id:2}]);
    assert.equal(B.get('yard-farm-0'),undefined);assert.ok(B.get('yard-farm-2'));
});
test('У каждого дела и дома за городом есть своя фотография',()=>{
    const {catalog}=world().book;
    for(const [id,s] of Object.entries(catalog)){
        if(!s.team&&s.x===undefined)continue;
        assert.ok(s.photo&&fs.existsSync(path.join(WALK,s.photo)),id);
    }
});
