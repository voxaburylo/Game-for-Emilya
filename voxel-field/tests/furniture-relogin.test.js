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
// Свой участок. seen — что сервер показывал в прошлый раз: до 22.12 только список мест мебели.
const old=list=>({furniture:Object.fromEntries(list.map(i=>[key(i),true]))});
const join=(server,local,seen,owner=()=>'mine')=>ctx.mergeHouseJoin({furniture:server},local&&{furniture:local},owner,seen).furniture;
const sofa={id:'painted_wooden_sofa',x:-10.25,z:97,rot:Math.PI};

test('Переставили кровать и сразу вышли: после входа одна кровать на новом месте',()=>{
    const server=[bed(29),sofa],seen=old(server);   // база и «что сервер видел» — старое место
    const local=[bed(28.5),sofa];                                // на устройстве уже новое
    const out=join(server,local,seen);
    const beds=out.filter(i=>i.id==='GothicBed_01');
    assert.equal(beds.length,1,'одна кровать, а не две внахлёст');
    assert.equal(beds[0].z,28.5,'на новом месте');
});
test('Кровать переставили с другого устройства — старая копия этого устройства не возвращается',()=>{
    const out=join([bed(28),sofa],[bed(29),sofa],old([bed(29),sofa]));
    const beds=out.filter(i=>i.id==='GothicBed_01');
    assert.equal(beds.length,1);assert.equal(beds[0].z,28);
});
test('Память устройства пустая — дом из базы не пропадает',()=>{
    const server=[bed(29),sofa];
    assert.equal(join(server,null,old(server)).length,2);
    assert.equal(join(server,[],null).length,2,'и без записи о прошлом разе тоже');
});
test('Две одинаковые кровати, одну переставили — вторая остаётся на месте',()=>{
    const server=[bed(29),bed(31)];
    const out=join(server,[bed(28.5),bed(31)],old(server));
    assert.equal(JSON.stringify(out.map(i=>i.z).sort()),'[28.5,31]');
});
test('Новая вещь, купленная без связи, добавляется',()=>{
    assert.equal(join([sofa],[sofa,bed(29)],old([sofa])).length,2);
});
test('22.12.2026: проданный диван не возвращается, даже если это была последняя вещь',()=>{
    assert.equal(join([bed(29),sofa],[bed(29)],old([bed(29),sofa])).length,1);
    assert.equal(join([sofa],[],old([sofa])).length,0);
});
test('Чужая мебель всегда из базы',()=>{
    assert.equal(join([sofa],[],old([sofa]),()=>'other').length,1);
    assert.equal(join([],[sofa],null,()=>'other').length,0);
});
test('Перезагрузки мебели идут по очереди (не две сразу)',()=>{
    const src=fs.readFileSync(path.join(__dirname,'../walk/furniture.js'),'utf8');
    assert.match(src,/reloading=reloading\.then\(run,run\)/);
});
