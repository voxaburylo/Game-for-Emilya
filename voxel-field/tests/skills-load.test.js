'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../walk/skills.js'),'utf8');
function load(value,selected='resident'){
    const ctx={
        ResidentChoice:{selected},
        localStorage:{getItem:()=>value,setItem:(_,v)=>{value=v;}},
        document:{readyState:'loading',head:{append(){}},body:{appendChild:el=>el},
            createElement:()=>({append(){},classList:{add(){},toggle(){}}})},
        addEventListener(){},setTimeout:()=>0,clearTimeout(){}
    };
    vm.runInNewContext(source,ctx);
    return {skills:ctx.Skills,saved:()=>JSON.parse(value)};
}

test('после повреждения данных навыков опыт снова сохраняется',()=>{
    for(const bad of ['{','true','[]','{"resident":[]}','{"resident":{"xp":"bad"}}','{"resident":{"xp":[]}}']){
        const {skills,saved}=load(bad);
        assert.deepEqual({...skills.progress('fishing')},{level:1,have:0,need:20});
        skills.addXp('fishing',5);
        assert.equal(saved().resident.xp.fishing,5);
    }
});

test('опыт разных героев хранится отдельно',()=>{
    const original='{"resident":{"xp":{"fishing":35}}}';
    assert.deepEqual({...load(original).skills.progress('fishing')},{level:2,have:15,need:30});
    const {skills,saved}=load(original,'__proto__');
    skills.addXp('fishing',4);
    assert.equal(saved().resident.xp.fishing,35);
    assert.equal(saved()['__proto__'].xp.fishing,4);
});
