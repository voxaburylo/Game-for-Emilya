'use strict';
// E3: один вид значков над вещами, не больше трёх рядом.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const ROOT=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
const ctx=vm.createContext({});
vm.runInContext(read('ui/world-pins.js'),ctx);
const P=vm.runInContext('WorldPins',ctx);

test('рядом не больше трёх значков, ближние к жителю остаются',()=>{
    const hero={x:200,y:300};
    const items=[{x:200,y:200},{x:400,y:300},{x:600,y:300},{x:260,y:300},{x:800,y:600}];
    const keep=P.choose(items,hero);
    assert.equal(keep.size,3);
    assert.deepEqual([...keep].sort(),[0,1,3],'три ближних');
});
test('значок, который налез бы на соседний, прячется',()=>{
    const keep=P.choose([{x:100,y:100},{x:130,y:110},{x:300,y:100}],{x:100,y:100});
    assert.deepEqual([...keep].sort(),[0,2]);
});
test('главное действие (руль у трактора) остаётся первым, даже если дальше',()=>{
    const keep=P.choose([{x:10,y:10},{x:20,y:200},{x:30,y:400},{x:900,y:900,main:true}],{x:0,y:0});
    assert.ok(keep.has(3));assert.equal(keep.size,3);
});
test('дверь, доска и машина ставят круглый значок у самой вещи, а не кнопку со словами',()=>{
    assert.match(read('walk/city.js'),/WorldPins\.set\(act,/);
    assert.match(read('walk/street-cars.js'),/WorldPins\.set\(offer,/);
    const css=read('ui/world-pins.js');
    assert.match(css,/\.world-pin\{[^}]*width:58px/,'тот же размер, что у .tractor-pin');
    assert.match(read('walk/tractor.js'),/\.tractor-pin\{[^}]*width:58px/);
    assert.match(css,/\.harvest-pin\{[^}]*width:58px/,'плод над грядкой — тот же круг');
    const html=read('walk/index.html');
    assert.ok(html.indexOf('world-pins.js')<html.indexOf('city.js?'),'world-pins.js грузится раньше города');
    assert.ok(P.icons.wheel.includes('<svg')&&P.icons.door.includes('<svg'));
});
test('значок вещи не ложится на кнопки экрана',()=>{
    const goals={left:10,right:155,top:660,bottom:730};
    assert.deepEqual([...P.clearOf([{x:80,y:690},{x:200,y:300},{x:170,y:650}],[goals])],[1],'на кнопке и вплотную к ней — прячем');
});
