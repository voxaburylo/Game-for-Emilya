'use strict';
// Живая больница: врач по кругу осматривает пациентов, вылеченные уходят и
// приходят новые, игрок у врача не мешает очереди (clinic-life.js).
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const c={Math,console};vm.createContext(c);
for(const id of ['clinic-room','clinic-life'])vm.runInContext(fs.readFileSync(require.resolve('../walk/'+id+'.js'),'utf8'),c);
const plan=c.clinicRoomPlan({w:16,d:10},{solid(){},place(){}});
let seed=7;const rand=()=>(seed=(seed*16807)%2147483647)/2147483647;
function run(r,seconds,opts={},log){
    for(let t=0;t<seconds;t+=1/30){
        const s=r.step(1/30,opts);
        log?.(s);
    }
}

test('Врач осматривает всех пациентов, вылеченные уходят и приходят новые',()=>{
    const r=c.clinicRounds(plan,rand),seen=new Set(),states=new Set();
    let bedVisits=0,prev='';
    run(r,240,{},s=>{
        if(s.doctor.state==='bedExam'&&prev!=='bedExam')bedVisits++;
        prev=s.doctor.state;
        if(s.doctor.state==='exam')seen.add(s.doctor.patient.id);
        for(const p of s.patients)states.add(p.state);
        // Никто не выходит за стены комнаты, кроме двери.
        for(const p of s.patients)assert.ok(Math.abs(p.x)<plan.room.X&&p.z<plan.room.Z+1.2,p.state+' '+p.x+' '+p.z);
    });
    assert.deepEqual([...seen].sort(),[0,1]);
    assert.ok(bedVisits>=2,'обход кушетки: '+bedVisits);
    for(const s of ['sit','lie','toExam','exam','happy','leave','gone','enter'])assert.ok(states.has(s),s);
});

test('Пока игрок у врача, пациенты не идут на осмотр',()=>{
    const r=c.clinicRounds(plan,rand);
    run(r,40,{hold:true},s=>{
        assert.ok(!['exam','bedExam','toBed'].includes(s.doctor.state));
        for(const p of s.patients)assert.ok(!['toExam','exam'].includes(p.state));
    });
});

test('Отсутствующий пациент не осматривается, а помочь можно один раз',()=>{
    const r=c.clinicRounds(plan,rand,{absent:[1]});
    run(r,200,{},s=>{
        assert.equal(s.patients[1].state,'off');
        if(s.doctor.patient)assert.notEqual(s.doctor.patient.id,1);
    });
    const p=r.patients.find(p=>p.state==='sit'||p.state==='lie');
    assert.ok(r.help(p.id));
    assert.equal(p.icon,'❤️');
    assert.equal(r.help(p.id),false);
    assert.equal(r.help(1),false);
});
