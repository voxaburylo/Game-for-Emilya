'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../walk');
const context=vm.createContext({console,Math,Map,Set});context.globalThis=context;
vm.runInContext("function wallKey(x,z,axis){return axis+':'+x+','+z;}\n"+fs.readFileSync(path.join(dir,'home-windows.js'),'utf8'),context);
const H=context.HomeWindows;

// Дом 6×3 с перегородкой посередине и отдельный домик 2×2 в стороне.
function town(){
    const cells=new Map(),walls=new Map(),add=(x,z)=>cells.set(x+','+z,{type:'foundation',x,z,deck:1});
    for(let x=0;x<6;x++)for(let z=0;z<3;z++)add(x,z);
    for(let x=20;x<22;x++)for(let z=0;z<2;z++)add(x,z);
    for(let z=0;z<3;z++)walls.set('z:3,'+z,{x:3,z,axis:'z'});
    return {walls,foundationAt:(x,z)=>cells.get(Math.round(x)+','+Math.round(z))||null};
}
test('перегородка делит дом на комнаты, но дом остаётся один; соседний дом — другой',()=>{
    const map=H.plan(town()),a=map.at(1,1),b=map.at(4,1),c=map.at(20,0);
    assert.notEqual(a,b);assert.equal(a,map.at(2.4,0));assert.equal(a.cells,9);assert.equal(b.cells,9);
    assert.equal(a.home,b.home);assert.notEqual(a.home,c.home);
    assert.equal(map.at(10,10),null);
});
test('свет там, где человек; без хозяев ждёт одна лампа, поздно ночью она гаснет',()=>{
    const main={main:true},side={main:false};
    assert.equal(H.wanted(side,1,true,1300),1);
    assert.equal(H.wanted(main,0,true,1300),0);          // дома, но в другой комнате (или спят)
    assert.ok(H.wanted(main,0,false,1300)>0);
    assert.equal(H.wanted(side,0,false,1300),0);
    assert.equal(H.wanted(main,0,false,1430),0);
    assert.equal(H.wanted(main,0,false,120),0);
});
test('каждое окно каталога отмечает своё стекло',()=>{
    const code=fs.readFileSync(path.join(dir,'furniture.js'),'utf8');
    const part=name=>code.slice(code.indexOf('function '+name),code.indexOf('\n    }\n',code.indexOf('function '+name)));
    for(const name of ['windowClassic','pictureWindow'])assert.match(part(name),/pane\(/);
    for(const [,id,maker] of code.matchAll(/(win_\w+):\(\)=>(\w+)\(/g))assert.ok(['windowClassic','pictureWindow'].includes(maker),id);
});
