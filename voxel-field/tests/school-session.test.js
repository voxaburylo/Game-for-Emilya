'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const code=name=>fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8');
function session(k={id:'k1234',name:'Оля',stage:'child',here:true},store=new Map()){
    const timers=[],events={};
    const Family={kids:()=>[k],sendKid:()=>true,kidHome(){k.inside=false;return true;},
        saveSchool(id,r){k.school=JSON.parse(JSON.stringify(r));}};
    const c=vm.createContext({Family,performance,console,
        window:{addEventListener:(n,f)=>events[n]=f},document:{getElementById:()=>null},
        localStorage:{getItem:key=>store.get(key),setItem:(key,v)=>store.set(key,v)},
        setTimeout:(fn,ms)=>timers.push({fn,ms}),requestAnimationFrame(){},cancelAnimationFrame(){}});
    // Replace only the 3D room and modal shell. Keep the actual quiz, timers and diary.
    const src=code('school');
    vm.runInContext(code('school-lessons')+'\n'+src.slice(0,src.indexOf('    // ---------- the yard'))+`
        let spot={x:2,z:3},view=null,tab='lesson',quiz=null;
        const dlg={open:false},sheet={querySelectorAll:()=>[],querySelector:()=>null,addEventListener(){}};
        const pic=x=>'('+x+')',writeBoard=()=>{},waveFlag=()=>{},relayout=()=>{};
    `+src.slice(src.indexOf('    // ---------- children')).replace('const api={enter,','const api={get quiz(){return quiz},startQuiz,answer,kick,sheet,enter,')+
        ';createSchool(null,{})',c);
    const a=c.School;
    function pass(){
        for(const q of a.quiz.qs){
            if(q.sport){a.kick();assert.equal(a.quiz.locked,false);q.pos=q.zone;a.kick();}
            else a.answer(q.answer);
            assert.equal(timers.at(-1).ms,650);
            timers.at(-1).fn();
        }
    }
    return {a,k,Family,timers,events,pass,store};
}
test('Six lessons, sport before first frame, marks after reload',()=>{
    const {a,pass,store}=session();
    for(const s of a.subjects){a.startQuiz(s.id,{who:'me'});pass();}
    assert.deepEqual(Array.from(session(undefined,store).a.data.player.grades,m=>m.g),[5,5,5,5,5,5]);
});
test('Old feedback cannot skip a new question; notes and quantities are visible',()=>{
    const {a,timers}=session();
    a.startQuiz('music',{who:'me'});
    assert.equal(a.sheet.innerHTML.split('(note)').length-1,a.quiz.qs[0].tones.length);
    a.answer(a.quiz.qs[0].answer);
    const stale=timers.at(-1);
    a.data.player.grades=Array(3).fill({s:'math',g:5});
    a.startQuiz('math',{who:'me'});stale.fn();assert.equal(a.quiz.i,0);
    assert.match(a.sheet.innerHTML,/sc-dots/);
});
test('Rejected trip, arrival, host change, return, homework and second reload',()=>{
    const {a,k,Family,events}=session();
    Family.sendKid=()=>undefined;a.sendToSchool(k);assert.equal(a.todo(k.id),'go');
    Family.sendKid=()=>true;a.sendToSchool(k);
    events['riverside:kid-arrived']({detail:{label:'school',childId:k.id}});
    k.school.until=1;k.inside=true;k.managed=false;
    const next=session(k);next.a.update(1);
    assert.equal(k.school.state,'class');assert.equal(next.a.todo(k.id),null);
    k.managed=true;next.a.update(1);assert.equal(k.school.grades.length,3);
    assert.equal(next.a.todo(k.id),null);
    next.a.update(1);assert.equal(next.a.todo(k.id),'homework');
    next.a.startQuiz(k.school.hw.subject,{who:'hw',kid:k});next.pass();
    const reload=session(k).a;reload.update(1);
    assert.equal(reload.data.kids[k.id].hw.done,true);
    assert.equal(reload.data.kids[k.id].grades.length,3);
});
