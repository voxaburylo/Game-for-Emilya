'use strict';
// 21.12.2026: «после выхода и входа мебель в другом месте или одна на другой».
// Кровать переставили, а до базы это не дошло (вышли сразу, пропала связь). При входе
// старое место бралось из базы, новое — с устройства: две кровати внахлёст.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const ctx=vm.createContext({URLSearchParams,location:{search:''}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/net.js'),'utf8'),ctx);
const key=vm.runInContext('houseEntryKey.furniture',ctx);
const bed=(z)=>({id:'GothicBed_01',x:-14.39,z,rot:Math.PI/2});
const sofa={id:'painted_wooden_sofa',x:-10.25,z:97,rot:Math.PI};

test('Переставили кровать и сразу вышли: после входа одна кровать на новом месте',()=>{
    const server=[bed(29),sofa],seen=new Set(server.map(key));   // база и «что сервер видел» — старое место
    const local=[bed(28.5),sofa];                                // на устройстве уже новое
    const out=ctx.mergeLocalFurniture(server,local,seen);
    const beds=out.furniture.filter(i=>i.id==='GothicBed_01');
    assert.equal(beds.length,1,'одна кровать, а не две внахлёст');
    assert.equal(beds[0].z,28.5,'на новом месте');
    assert.ok(out.added>0,'мир нужно сохранить заново');
    // Как было до правки: старое из базы + новое с устройства = две кровати.
    const old=new Map(server.map(i=>[key(i),i]));for(const i of local)if(!old.has(key(i))&&!seen.has(key(i)))old.set(key(i),i);
    assert.equal([...old.values()].filter(i=>i.id==='GothicBed_01').length,2);
});
test('Кровать переставили с другого устройства — старая копия этого устройства не возвращается',()=>{
    const seen=new Set([key(bed(29)),key(sofa)]);
    const out=ctx.mergeLocalFurniture([bed(28),sofa],[bed(29),sofa],seen);
    const beds=out.furniture.filter(i=>i.id==='GothicBed_01');
    assert.equal(beds.length,1);assert.equal(beds[0].z,28);
});
test('Память устройства пустая — дом из базы не пропадает',()=>{
    const server=[bed(29),sofa];
    const out=ctx.mergeLocalFurniture(server,[],new Set(server.map(key)));
    assert.equal(out.furniture.length,2);
});
test('Две одинаковые кровати, одну переставили — вторая остаётся на месте',()=>{
    const server=[bed(29),bed(31)],seen=new Set(server.map(key));
    const out=ctx.mergeLocalFurniture(server,[bed(28.5),bed(31)],seen);
    assert.equal(JSON.stringify(out.furniture.map(i=>i.z).sort()),'[28.5,31]');
});
test('Новая вещь, купленная без связи, добавляется',()=>{
    const out=ctx.mergeLocalFurniture([sofa],[sofa,bed(29)],new Set([key(sofa)]));
    assert.equal(out.furniture.length,2);
});
test('Перезагрузки мебели идут по очереди (не две сразу)',()=>{
    const src=fs.readFileSync(path.join(__dirname,'../walk/furniture.js'),'utf8');
    assert.match(src,/reloading=reloading\.then\(run,run\)/);
});
