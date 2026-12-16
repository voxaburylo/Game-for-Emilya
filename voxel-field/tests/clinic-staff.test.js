'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {THREE:T,context:c}=require('../tools/actor-harness');
const vec=(...v)=>new T.Vector3(...v);
for(const id of ['city-details','clinic-room','clinic-staff']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+id+'.js'),'utf8'),c);
}

function openRoom(){
    const inside=new T.Group(),shared=new Set();
    inside.position.set(76,11,-29);inside.rotation.y=2.86;
    const details=c.createCityDetails(T,{shared,sky:null});
    const clinic=c.clinicRoomPlan({w:16,d:10},{solid(){},place(){}});
    const actors={},pending=[],load=c.loadForestActor;
    c.loadForestActor=(...args)=>{
        const request=load(...args).then(a=>actors[a.model]=a);
        pending.push(request);return request;
    };
    try{
        const staff=c.createClinicStaff(T,{inside,plan:{clinic},shared,details});
        return {staff,inside,clinic,actors,details,ready:Promise.all(pending)};
    }finally{c.loadForestActor=load;}
}

test('Нажатие на сотрудника в повёрнутой больнице учитывает расстояние и видимость',async()=>{
    // A saved avatar may wear an outfit which hides the stock shirt.
    // The two staff uniforms must not depend on that user's wardrobe.
    const reads=[];
    c.ResidentFace={keys:[],read(id){reads.push(id);return {};}};
    const {staff,inside,clinic,actors,ready}=openRoom();
    try{await ready;}finally{delete c.ResidentFace;}
    assert.deepEqual(reads,[]);
    assert.equal(inside.children.length,2);
    const {mark,ilya}=actors;
    for(const [who,station] of [[mark,'exam'],[ilya,'counter']]){
        const point=clinic[station];
        for(let i=0;i<30;i++)staff.update(1/30,point.x,point.z,null);
        const origin=inside.localToWorld(vec(point.x,1.4,point.z));
        const ray=new T.Raycaster(origin,who.joints.head.getWorldPosition(vec()).sub(origin).normalize());
        const hit=staff.pick(ray);
        assert.equal(hit.station,station);
        assert.equal(staff.pick(ray,hit.distance-.01),undefined);
        inside.visible=false;
        assert.equal(staff.pick(ray),undefined);
        inside.visible=true;
        const shirt=who.body.getObjectByName('Resident');
        assert.ok(shirt.material.vertexColors&&shirt.frustumCulled);
    }
    staff.dispose();
});

test('Врач держит фонендоскоп и сгибает ноги по росту пациента без сдвига стоп',async()=>{
    const {staff,actors,clinic,ready,inside}=openRoom();
    await ready;
    const {exam}=clinic,{body,joints:j,grip}=actors.mark;
    const bell=body.getObjectByName('clinic-chestpiece');
    const local=o=>body.worldToLocal(o.getWorldPosition(vec()));
    for(const height of [1.76,1.2,1.08,1.95]){
        function advance(t,kind='cold'){staff.update(1/30,exam.x,exam.z,t,kind,height);}
        for(let i=0;i<36;i++)advance(null);
        const feet=[local(j.footl),local(j.footr)];
        let prev=grip.r.point(vec());
        for(let i=0;i<=45;i++){
            advance(i/90);
            const palm=grip.r.point(vec());
            assert.ok(prev.distanceTo(palm)<.085,'скачок руки');
            prev=palm;
            if(i>20)assert.ok(palm.distanceTo(bell.getWorldPosition(vec()))<.003,'потерян хват');
            assert.ok(local(j.footl).distanceTo(feet[0])<.012);
            assert.ok(local(j.footr).distanceTo(feet[1])<.012);
        }
        const pad=inside.worldToLocal(bell.localToWorld(vec(0,0,-.065)));
        assert.ok(Math.abs(pad.y-height*.731)<.012);
        const gap=Math.hypot(pad.x-exam.x,pad.z-exam.z);
        assert.ok(gap>height*.075&&gap<height*.104,'расстояние до пациента '+gap);
        // Cancellation partway through a visit returns the instrument to
        // the coat. A pet appointment cannot restart a human examination.
        for(let i=0;i<22;i++)advance(null);
        advance(.5,'pet');
        assert.ok(local(j.head).y>1.55&&local(bell).z>-.22);
    }
    staff.dispose();
});

test('Перестройка освобождает скелеты и текстуры, поздняя загрузка не возвращает людей',async()=>{
    const early=openRoom();
    early.staff.dispose();
    await early.ready;
    assert.equal(early.inside.children.length,0);
    const {staff,inside,actors,details,ready}=openRoom();
    await ready;
    let paint=0,atlas=0,bones=0;
    const shirt=actors.mark.body.getObjectByName('Resident');
    details.paint.addEventListener('dispose',()=>paint++);
    shirt.material.map.addEventListener('dispose',()=>atlas++);
    shirt.skeleton.boneTexture=new T.Texture();
    shirt.skeleton.boneTexture.addEventListener('dispose',()=>bones++);
    staff.dispose();staff.dispose();
    assert.deepEqual({paint,atlas,bones},{paint:0,atlas:1,bones:1});
    assert.equal(inside.children.length,0);
});
