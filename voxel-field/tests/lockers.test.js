'use strict';
// Почтомат: рядом появляется значок, нажатие выдаёт письма, при начатом обходе второй не берётся.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function setup(){
    const pin={hidden:true},said=[],jobs={active:false,take(){this.active=true;return true;}};
    const THREE=new Proxy({},{get:()=>class{}});
    const ctx=vm.createContext({THREE,WorldPins:{set:(el,o)=>{el.at=o.at;}},document:{createElement:()=>pin,body:{append(){}}}});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/lockers.js'),'utf8')+'\nthis.make=createLockers;',ctx);
    const plan={layout:{items:[{t:'bin',x:0,z:0},{t:'locker',x:20,z:5,r:1}]}};
    return {pin,said,jobs,plan,lockers:ctx.make({plan,jobs,message:t=>said.push(t),height:()=>1})};
}
test('значок виден только рядом с почтоматом и переезжает вместе с ним',()=>{
    const t=setup();
    t.lockers.update({x:0,z:0},1,false);assert.equal(t.pin.hidden,true,'у урны значка нет');
    t.lockers.update({x:21,z:6},1,false);assert.equal(t.pin.hidden,false);assert.equal(t.pin.at.x,20);
    t.plan.layout.items[1].x=60;
    t.lockers.update({x:21,z:6},1,false);assert.equal(t.pin.hidden,true);
});
test('нажал — письма взяты; с письмами в сумке новых не дают',()=>{
    const t=setup();
    t.lockers.update({x:20,z:6},1,false);t.pin.onclick();
    assert.equal(t.jobs.active,true);assert.equal(t.pin.hidden,true);
    t.lockers.update({x:20,z:6},1,false);assert.equal(t.pin.hidden,true);
    t.pin.onclick();assert.equal(t.said.length,1);
});
