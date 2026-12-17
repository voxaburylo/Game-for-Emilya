'use strict';
// Трактор уверенно сдаёт назад: скорость заднего хода и разгон.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({THREE,console});ctx.self=ctx;
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/tractor.js'),'utf8')+';this.__v=vehicleSpeed;this.__r=tractorRules;',ctx);
const flat={grade:0,pull:2.4,load:0,softness:0,drag:0,lowGear:false,brake:false,driveContact:true};

test('задний ход на ровном не медленнее 3,4 м/с',()=>{
    const want=-ctx.__r.reverseSpeed;
    let v=0;for(let i=0;i<90;i++)v=ctx.__v(v,1/30,{...flat,throttle:-1,want});
    assert.ok(v<-3.4,'скорость назад '+v.toFixed(2));
});
test('задний ход разгоняется за секунду',()=>{
    const want=-ctx.__r.reverseSpeed;
    let v=0;for(let i=0;i<30;i++)v=ctx.__v(v,1/30,{...flat,throttle:-1,want});
    assert.ok(v<-2,'через 1 с '+v.toFixed(2));
});
