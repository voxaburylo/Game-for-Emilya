// Ёлка у дома: игра снова открывается после того, как на ёлку повесили шарик.
// Раньше при загрузке treePart передавал в part() значение false, и fresh?.(o) падал:
// «fresh is not a function», игра не открывалась до конца зимы.
// Запуск: node --test voxel-field/tests/winter-fest-tree.test.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../walk/winter-fest.js'),'utf8');

// Заглушка THREE: любой объект, любое свойство и любой вызов дают такую же заглушку.
function stub(){
    const f=function(){};
    return new Proxy(f,{
        get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='count'||k==='length'?0:k===Symbol.iterator?function*(){}:stub(),
        apply:()=>stub(),construct:()=>stub(),set:()=>true,
    });
}

test('шарики на ёлку вешаются и при загрузке (без fresh), и при новом украшении',()=>{
    const ctx=vm.createContext({console,Math,globalThis:{},document:{createElement:()=>stub()}});
    vm.runInContext(src,ctx,{filename:'winter-fest.js'});
    const tree=vm.runInContext('createFestTree',ctx)(stub(),{geometry:stub(),material:stub()});
    for(let step=1;step<=5;step++){
        assert.doesNotThrow(()=>tree.part(step,undefined),'загрузка, шаг '+step);
        assert.doesNotThrow(()=>tree.part(step,false),'старый вызов с false, шаг '+step);
        let seen=0;assert.doesNotThrow(()=>tree.part(step,()=>seen++));
    }
});

test('treePart передаёт в ёлку функцию или ничего, но не false',()=>{
    assert.doesNotMatch(src,/part\(step,fresh&&grow\)/);
    assert.match(src,/tree\?\.part\(step,fresh\?grow:undefined\)/);
});
