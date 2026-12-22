'use strict';
// Ссадина «подряпав коліно» бывает только в диком лесу и только пешком.
// Раньше новый город (каток, рынок, парк аттракционов) считался лесом,
// а ссадина случалась и когда герой стоял на месте или ехал на велосипеде.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

function clinicAt({town=false,ride=false}={}){
    const ctx={
        window:{},performance:{now:()=>0},
        document:{hidden:false,createElement:()=>({style:{},classList:{toggle(){}},append(){},addEventListener(){}}),body:{append(){}},head:{append(){}},getElementById:()=>null},
        cityPlan:{inBound:()=>town},walkRide:{riding:ride}
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../walk/clinic.js'),'utf8'),ctx);
    vm.runInContext('Math.random=()=>0;',ctx);
    const svc={onCall(){},boardRow(){},progress(){},show(){},close(){}};
    const clinic=ctx.createClinic(svc,{earth:{family:{coins:100},pay:()=>true},city:{},message(){},react(){}});
    ctx.Wellbeing.roll=()=>false;   // без простуды: проверяем только ссадину
    ctx.Wellbeing.tick(3600);       // прошёл час игры: защита после врача кончилась
    return {clinic,health:ctx.Wellbeing};
}
// 60 секунд игры по 0,1 с; move — сколько метров за шаг.
function play({clinic},move,x=400,z=400){for(let i=0;i<600;i++)clinic.update(.1,{x:x+i*move,z});}

test('пешком в диком лесу можно споткнуться',()=>{
    const c=clinicAt();play(c,.15);
    assert.equal(c.health.state,'scrape');
});
test('в новом городе (каток, рынок, парк) не спотыкаются',()=>{
    const c=clinicAt({town:true});play(c,.15);
    assert.equal(c.health.state,'well');
});
test('стоя на месте в лесу не спотыкаются',()=>{
    const c=clinicAt();play(c,0);
    assert.equal(c.health.state,'well');
});
test('на велосипеде не спотыкаются',()=>{
    const c=clinicAt({ride:true});play(c,.5);
    assert.equal(c.health.state,'well');
});
