'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

function reception(){
    const buttons=[], events=[];
    const pet={id:7,name:'Кекс',sick:true};
    const ctx={
        window:{Pets:{list:()=>[pet],cure:id=>{if(id===pet.id)pet.sick=false;}}},
        document:{createElement:()=>({style:{}}),body:{append(){}},head:{append(){}},getElementById:()=>null}
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../walk/clinic.js'),'utf8'),ctx);
    const svc={
        onCall(){},boardRow(){},
        progress(title,msg,duration,done){events.push('exam');this.done=done;},
        show(title,msg,actions){this.actions=actions;},
        close(){events.push('closed');}
    };
    const earth={family:{coins:100},pay(n){this.family.coins-=n;return true;}};
    ctx.createClinic(svc,{earth,city:{},message(){}});
    const box={close(){events.push('reception closed');},querySelector:()=>({append:b=>buttons.push(b)})};
    function start(index){
        ctx.cityInside.hospital(box,()=>events.push('left'));
        buttons[index].onclick();
    }
    return {events,start,svc,earth,pet,health:ctx.Wellbeing};
}

for(const kind of ['cold','well','pet'])test('Осмотр завершается до выхода из больницы • '+kind,()=>{
    const {events,start,svc,earth,pet,health}=reception();
    if(kind==='cold')health.sick('cold',true);
    start(kind==='pet'?2:0);
    assert.deepEqual(events,['reception closed','exam']);
    assert.equal(earth.family.coins,kind==='cold'?90:100);
    svc.done();
    assert.equal(health.state,'well');
    assert.equal(pet.sick,kind!=='pet');
    assert.ok(!events.includes('left'));
    svc.actions[0][1]();
    assert.deepEqual(events,['reception closed','exam','closed','left']);
});

test('Смена помощника врача заканчивается на экране результата',()=>{
    const {start,events,svc,earth}=reception();
    start(1);
    for(let i=0;i<3;i++){
        svc.actions[0][1]();
        svc.actions[0][1]();
    }
    assert.equal(earth.family.coins,136);
    assert.deepEqual(events,['reception closed']);
    svc.actions[0][1]();
    assert.deepEqual(events,['reception closed','closed','left']);
});
