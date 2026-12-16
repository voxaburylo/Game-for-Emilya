'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');

function setup({coins=100,cold=true}={}){
    const pets=[{id:4,name:'Сима',sick:true},{id:8,name:'Луна',sick:true}];
    const ctx={window:{Pets:{cure(id){pets.find(p=>p.id===id).sick=false;return true;}}}};
    vm.runInNewContext(fs.readFileSync(require.resolve('../walk/clinic.js'),'utf8'),ctx);
    const health=ctx.Wellbeing,log=[],city={room:{item:{r:0},plan:{
        clinic:{counter:{x:0,z:-1},exam:{x:-4,z:0},doctor:{x:-5,z:0},vet:{x:4,z:0},table:{x:4,z:-1}},
        point:(x,z)=>({x,z}),exit:{x:0,z:6}}}};
    if(cold)health.sick('cold',true);
    const player={model:'mark',id:()=>player.model,busy:()=>false,walking:()=>!!goal,face(){}};
    const services={
        show(title,text,actions){this.menu={title,text,actions};},
        close(){this.menu=null;}
    };
    const earth={coins,pay(amount){
        log.push(amount);
        if(this.fail)return false;
        this.coins-=amount;return true;
    }};
    let pos={x:0,z:0},goal;
    const visits=ctx.clinicVisits({city,earth,services,player,health,message(){},shift(){log.push('shift');},
        free:()=>earth.coins-10<30,pets:()=>pets.filter(p=>p.sick),
        move(q){
            goal=q;
            return {active:()=>goal===q,stop(){if(goal===q)goal=null;}};
        }});
    function tick(n=1){for(let i=0;i<n;i++)visits.update(.1,pos);}
    function arrive(){pos=goal;tick();}
    function enter(station){visits.action(city.room,station);if(goal)arrive();}
    function select(i){return services.menu.actions[i][1];}
    return {city,earth,health,player,services,visits,log,pets,arrive,tick,enter,select,
        divert(){goal={x:100,z:20};},get goal(){return goal;}};
}

test('Приём у врача списывает монеты ровно один раз, только после осмотра',()=>{
    const h=setup();h.enter();
    const again=h.select(0);
    again();again();h.tick(70);
    assert.equal(h.health.state,'cold');
    assert.deepEqual(h.log,[]);
    h.arrive();h.tick(16);
    assert.ok(h.visits.treatment.progress>0&&h.visits.treatment.progress<1);
    assert.deepEqual(h.log,[]);
    h.tick(150);
    assert.equal(h.health.state,'well');
    assert.deepEqual(h.log,[10]);
    assert.equal(h.earth.coins,90);
    again();
    assert.equal(h.services.menu.title,'Ты здоров!');
    assert.equal(h.goal,null);
    h.select(1)();
    assert.equal(h.goal,h.city.room.plan.exit);
    assert.equal(h.visits.active,false);
});

test('Без денег, профилактика и защищённый остаток сохраняют баланс',()=>{
    for(const options of [{coins:0},{coins:39},{coins:40},{coins:100,cold:false}]){
        const h=setup(options);h.enter('exam');
        assert.match(h.services.menu.actions[0][0],options.coins===40?/₵ 10/:/бесплатно/);
        h.select(0)();h.arrive();h.tick(50);
        assert.equal(h.earth.coins,options.coins===40?30:options.coins);
        assert.equal(h.health.state,'well');
        assert.ok(!h.health.sick('cold'));
        h.select(0)();
        assert.ok(!h.visits.active);
    }
});

test('Отмена, уход, смена комнаты или героя, сбой оплаты и другая цель не лечат и не списывают деньги',()=>{
    for(const event of ['cancel','leave','layout','switch','failed','redirect']){
        const h=setup();
        h.enter();
        const stale=h.select(0);stale();
        if(event==='redirect')h.divert();
        else{h.arrive();h.tick(10);}
        if(event==='cancel')h.visits.cancel();
        if(event==='leave')h.city.room=null;
        if(event==='layout')h.city.room={...h.city.room};
        if(event==='switch')h.player.model='elina';
        if(event==='failed')h.earth.fail=true;
        h.tick(70);stale();h.tick(50);
        assert.equal(h.visits.active,false,event);
        assert.equal(h.health.state,'cold',event);
        assert.equal(h.earth.coins,100,event);
        assert.equal(h.services.menu,null,event);
        if(event==='redirect')assert.equal(h.goal.x,100);
    }
});

test('Осмотр выбранного питомца не затрагивает здоровье другого питомца и жителя',()=>{
    const h=setup();
    h.enter('vet');h.select(1)();h.arrive();h.tick(45);
    assert.equal(h.pets[0].sick,true);
    assert.equal(h.pets[1].sick,false);
    assert.equal(h.earth.coins,100);
    assert.equal(h.health.state,'cold');
});

test('Одновременный вызов скорой исключает второй приём, обратный рейс не мешает',()=>{
    const h=setup();
    h.services.trip={kind:'ambulance',phase:'go'};
    h.enter();assert.equal(h.visits.active,false);
    h.services.trip.phase='back';
    h.enter();assert.equal(h.services.menu.title,'Регистратура');
    h.select(3)();assert.deepEqual(h.log,['shift']);
    assert.equal(h.visits.active,false);
});

test('Приезд другой службы не теряет окно завершения вызова и не списывает плату за осмотр',()=>{
    for(const kind of ['police','fire'])for(const examining of [true,false]){
        const h=setup();
        h.enter();
        if(examining){h.select(0)();h.arrive();h.tick(34);}
        h.services.trip={kind,phase:'stay'};
        h.services.panel={};
        h.services.show('Приехали','',['Спасибо']);
        h.tick(50);
        assert.ok(!h.visits.active);
        assert.equal(h.services.menu.title,'Приехали');
        assert.equal(h.earth.coins,100);
        assert.equal(h.health.state,'cold');
    }
});

test('Новая цель в последнем кадре осмотра отменяет лечение до движения героя',()=>{
    const h=setup();
    h.enter();h.select(0)();h.arrive();h.tick(34);
    assert.ok(h.visits.treatment.progress>.95);
    h.divert();h.tick();
    assert.equal(h.health.state,'cold');
    assert.equal(h.earth.coins,100);
    assert.equal(h.goal.x,100);
    assert.ok(!h.visits.active);
});
