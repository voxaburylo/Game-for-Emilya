'use strict';
// Люди из машин служб доходят до цели и не проходят мимо (services-crew.js).
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const c={Math,console};vm.createContext(c);
vm.runInContext(fs.readFileSync(require.resolve('../walk/services-crew.js'),'utf8'),c);

test('Шаг человека из машины не перелетает цель и смотрит по ходу',()=>{
    const crew={x:0,z:0,yaw:0,goal:{x:3,z:4}};
    let n=0;
    while(!c.serviceCrewStep(crew,1/30)&&n<1000)n++;
    assert.ok(Math.abs(crew.x-3)<1e-9&&Math.abs(crew.z-4)<1e-9);
    assert.ok(n>80&&n<95,'5 м за ~3 с: '+n);
    assert.ok(Math.abs(crew.yaw-Math.atan2(3,4))<1e-9);
});

test('У каждой службы есть форма и действие',()=>{
    for(const k of ['ambulance','police','fire']){
        const L=vm.runInContext('serviceCrewLooks',c)[k];
        assert.ok(L.model&&L.height>1.5&&L.shirt.length===3&&L.act,k);
    }
});
