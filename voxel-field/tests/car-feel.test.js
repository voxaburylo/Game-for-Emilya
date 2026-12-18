'use strict';
// Легковая машина (street-cars.js carStep): не залипает на деревьях и камнях, уверенно сдаёт назад.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const ctx=vm.createContext({Math,Number});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/street-cars.js'),'utf8')+';this.carStep=carStep;this.carPoint=carPoint;',ctx);
const {carStep,carPoint}=ctx;
const car=(x=0,z=0)=>({x,z,rot:0,v:0,steer:0,slip:0,hw:.9,hd:2.2,model:'hatchback'});
// Дерево радиусом 0,4 м; машина — три круга вдоль оси, как в игре.
function freeWith(tree){
    return c=>{let n=0;for(const k of [-1,0,1]){const a=carPoint(c,0,k*(c.hd-c.hw));
        if(Math.hypot(a.x-tree.x,a.z-tree.z)<tree.r+c.hw-.12)n++;}return n;};
}
function drive(c,secs,gas,turn,grade,free){for(let i=0;i<secs*60;i++)carStep(c,1/60,gas,turn,grade,free);}
test('Задевает дерево боком — соскальзывает и едет дальше',()=>{
    const c=car(),free=freeWith({x:1.0,z:8,r:.4});
    drive(c,3,1,0,0,free);
    assert.ok(c.z>12,`машина проехала мимо дерева (z=${c.z.toFixed(2)})`);
});
test('Упёрлась в дерево лбом — назад выезжает сразу',()=>{
    const c=car(),free=freeWith({x:0,z:6,r:.4});
    drive(c,3,1,0,0,free);
    const z=c.z;
    assert.ok(z<4,'дерево остановило машину');
    drive(c,1.5,-1,0,0,free);
    assert.ok(z-c.z>2,`за 1,5 с отъехала назад на ${(z-c.z).toFixed(2)} м`);
});
test('Задний ход: за 2 с больше 15 км/ч',()=>{
    const c=car();
    drive(c,2,-1,0,0,()=>true);
    assert.ok(-c.v>4.2,`скорость ${(-c.v*3.6).toFixed(1)} км/ч`);
});
test('Задним ходом в горку (уклон 50%) едет',()=>{
    const c=car();
    drive(c,3,-1,0,-.5,()=>true);
    assert.ok(c.z<-2,`отъехала на ${(-c.z).toFixed(2)} м`);
});

test('Простая езда: из ручья машина выезжает на берег, с берега в реку не заезжает',()=>{
    const creek=(x,z)=>Math.abs(x)<2?-.4:-.4+(Math.abs(x)-2)*.3;
    const freeOn=g=>c=>{let n=0;for(const z of [-1,0,1]){const a=carPoint(c,0,z*(c.hd-c.hw)),h=g(a.x,a.z);if(h<-.04)n+=1+Math.min(3,-h);}return n;};
    for(const gas of [1,-1]){
        const c={x:0,z:0,rot:0,v:0,steer:0,slip:0,hd:2.2,hw:.9,model:'hatchback'};
        drive(c,10,gas,1,0,freeOn(creek));
        assert.ok(creek(c.x,c.z)>=-.04,'осталась в воде, газ '+gas);
    }
    const c={x:0,z:0,rot:0,v:0,steer:0,slip:0,hd:2.2,hw:.9,model:'hatchback'};
    drive(c,10,1,0,0,freeOn((x,z)=>z<12?0:-1));
    assert.ok(c.z<12);
});
