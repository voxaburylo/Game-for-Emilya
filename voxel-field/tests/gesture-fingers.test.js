'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {context:c,THREE}=require('../tools/actor-harness');
for(const name of ['person-look','object-acts','tractor']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8'),c);
}
const v=(...p)=>new THREE.Vector3(...p);
const digits=['thumb','index','middle','ring','pinky'];
const load=id=>c.loadForestActor('resident',1.76,id==='rumi'?'elina':id,id==='rumi'?{base:'elina',costume:'rumi'}:null);
const models=['resident','lina','mark','ilya','elina','rumi'];

test('Общие жесты, сидение и оба вида плавания двигают пальцы на реальных скелетах',async()=>{
    for(const id of models){
        const a=await load(id);
        for(const name of ['wave','pick','stretch','happy','sad','laugh','lie','eat','cook','computer','phone','wash','drink','hug','hand',
            'sit','swim','tread','sit_wave','sit_computer','sit_eat','sit_phone']){
            const joints=digits.map(d=>a.joints[d+'2r']);
            a.play(name,24,1,0);
            const initial=joints.map(j=>j.quaternion.clone().normalize()),movement=joints.map(()=>0);
            for(let i=1;i<=30;i++){
                a.play(name,24,1/30,i/30);
                joints.forEach((j,n)=>{
                    const q=j.quaternion;
                    assert.ok(Math.abs(q.length()-1)<.001);
                    movement[n]=Math.max(movement[n],initial[n].angleTo(q.clone().normalize()));
                });
            }
            assert.ok(movement.every(x=>x>.007),id+' '+name+' '+movement);
        }
    }
});

test('Пальцы на клавиатуре не нажимают все клавиши одновременно, после выхода кисть расслаблена',async()=>{
    const a=await load('lina');
    for(const hz of [15,30,60]){
        let one=false,other=false,previous;
        for(let i=0;i<2*hz;i++){
            a.play('sit_computer',24,1/hz,.28+i/(hz*a.duration('sit_computer')));
            const q=a.joints.index1r.quaternion.clone();
            if(previous)assert.ok(q.angleTo(previous)<.50);
            previous=q;
            const delta=q.angleTo(new THREE.Quaternion())-a.joints.middle1r.quaternion.angleTo(new THREE.Quaternion());
            one||=delta>.045;other||=delta<-.045;
        }
        assert.ok(one&&other,'Нужны отдельные движения указательного и среднего пальцев');
        a.play('idle',24,1);
        assert.ok(a.joints.middle2r.quaternion.angleTo(new THREE.Quaternion())<.001);
    }
});

// Измеряем поверхность последней фаланги в сетке после скиннинга, отдельно
// от положения контрольной точки ладони. Проверка одной кости пропускала
// погружение указательного пальца в стакан на несколько сантиметров.
function fingertips(a){
    const tips=[];
    a.body.traverse(mesh=>{
        if(!mesh.isSkinnedMesh)return;
        const {skinIndex,skinWeight}=mesh.geometry.attributes;
        for(let i=0;i<skinIndex.count;i++){
            let j=0;
            for(let k=1;k<4;k++)if(skinWeight.getComponent(i,k)>skinWeight.getComponent(i,j))j=k;
            const key=mesh.skeleton.bones[skinIndex.getComponent(i,j)].name;
            if(/^(thumb|index|middle|ring|pinky)3[lr]$/.test(key))tips.push({mesh,i,key});
        }
    });
    return (sides,measure,min,max)=>{
        a.body.updateMatrixWorld(true);
        const distances={};
        for(const {mesh,i,key} of tips){
            if(!sides.includes(key.at(-1)))continue;
            const p=mesh.localToWorld(mesh.getVertexPosition(i,v()));
            distances[key]=Math.min(distances[key]??Infinity,measure(p));
        }
        for(const side of sides)for(const digit of digits){
            const d=distances[digit+'3'+side];
            assert.ok(d>=min&&d<=max,a.model+' '+side+' '+digit+' '+d);
        }
    };
}

test('Обе руки на ободе при повороте, ладонь огибает стакан и страницы книги',async()=>{
    const grip=c.farmDriverGrip(THREE);
    const {x,y,z,r,up}=vm.runInContext('farmRims.tractor',c);
    const chassis=new THREE.Group(),wheel=new THREE.Group(),axis=v(0,-Math.sqrt(1-up*up),up);
    chassis.userData={vehicle:'tractor',rim:wheel};
    chassis.add(wheel);wheel.position.set(x,y,z);
    const seat={x:-.06,y:1.40,z:-.57,roll:0,pitch:0,yaw:0,seatX:-.06,seatY:1.40,seatZ:-.57};
    for(const id of models){
        const a=await load(id),check=fingertips(a);
        for(const turn of [-.30,0,.30]){
            wheel.quaternion.setFromAxisAngle(axis,turn);
            c.poseTractorDriver(a,seat,{pitch:0,roll:0,compression:0},1,()=>grip(a,chassis));
            check('lr',p=>{
                wheel.worldToLocal(p);
                const h=p.dot(axis);
                return Math.hypot(h,p.addScaledVector(axis,-h).length()-r)-.020;
            },-.0045,.006);
        }
        const cup=new THREE.Group(),book=new THREE.Group();
        a.play('drink',24,1,.28);
        c.poseMouthProp(a,{spot:{},k:1,kind:'drink',t:.72,mouthProp:cup});
        check('r',p=>{
            cup.worldToLocal(p);
            return Math.hypot(p.x,p.z)-(.0355+.007*p.y/.121);
        },-.0045,.006);
        a.play('sit',24,1,.1);
        c.poseResidentProp(a,book,'book',1);
        check('lr',p=>Math.abs(book.worldToLocal(p).z)-.0155,-.004,.006);
    }
});

test('Переход на дальний план пропускает мелкие жесты и сохраняет хват',async()=>{
    const layer=vm.runInContext('AnimLayers',c),a=await load('resident');
    try{
        layer.environment('eco',v(0,0,80),null);
        a.play('wave',24,1,.45);
        const finger=a.joints.pinky2r.quaternion,rest=finger.clone();
        a.play('wave',24,1,.92);
        assert.ok(finger.angleTo(rest)<.001);
        a.grip.r.close(1,.012);
        assert.ok(finger.angleTo(rest)>.8);
        layer.environment('eco',v(),null);
        a.play('wave',24,1,.45);
        assert.ok(finger.angleTo(rest)>.01);
    }finally{layer.environment('auto',null,null);}
});
