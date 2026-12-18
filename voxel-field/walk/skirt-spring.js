'use strict';
// Подол платья живёт по законам физики: отстаёт при рывке, взлетает,
// когда житель падает вниз после прыжка, и не проходит сквозь ноги.
// Сама физика — готовые «пружинные кости» из открытой библиотеки
// @pixiv/three-vrm-springbone (MIT, vendor/three-vrm-springbone.min.js).
// Здесь только настройка: 8 костей подола (hem00…hem07) у моделей
// с платьем, капсулы бёдер и голеней, ограничение угла.
//
// createSkirtSpring(actor) → null, если у модели нет костей подола.
// spring.update(dt) — после клипа и походки, до отрисовки кадра.
// spring.reset() — после телепорта, посадки в машину и т. п.
function createSkirtSpring(actor,tune={}){
    const V=globalThis.VRMSpringBone,j=actor?.joints;
    if(!V||!j||!j.skirt||!j.hem00||!j.thighl||!j.shinl)return null;
    const vec=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
    // Капсулы ног: от бедра до колена и от колена до стопы.
    // Радиус в метрах мира; модель Элины — ребёнок ростом 1.2 м.
    const size=(actor.height||1.2)/1.2;
    const colliders=[];
    for(const s of ['l','r']){
        const thigh=j['thigh'+s],shin=j['shin'+s],foot=j['foot'+s];
        for(const [bone,next,radius] of [[thigh,shin,.062*size],[shin,foot,.045*size]]){
            const shape=new V.VRMSpringBoneColliderShapeCapsule({offset:vec(),tail:next.position.clone(),radius});
            const collider=new V.VRMSpringBoneCollider(shape);
            bone.add(collider);colliders.push(collider);
        }
    }
    const group=[{colliders,name:'legs'}];
    const joints=[];
    for(let i=0;i<8;i++){
        const bone=j['hem0'+i];if(!bone)continue;
        // Точка на краю подола в осях кости (та же, что в походке).
        const tail=new THREE.Object3D();
        tail.position.set(.28*Math.sin(i*Math.PI/4),-.401,.28*Math.cos(i*Math.PI/4));
        bone.add(tail);
        const joint=new V.VRMSpringBoneJoint(bone,tail,{
            hitRadius:.03*size,stiffness:tune.stiffness??.8,gravityPower:tune.gravity??0,dragForce:.1
        },group);
        // Подол может отклониться не больше чем на ~60° от позы клипа.
        joint.limit=new V.VRMSpringBoneLimitCone({angle:tune.angle??1.05});
        // Миксер и походка двигают кость сами; матрицу пересчитывает three.js.
        bone.matrixAutoUpdate=true;
        joints.push({joint,bone,tail});
    }
    if(!joints.length)return null;
    let ready=false,last=null;
    const here=vec(),shift=vec();
    function reset(){ready=false;}
    function update(dt){
        if(!(dt>0))return;
        const body=actor.body;
        body.updateWorldMatrix(true,false);
        j.skirt.updateWorldMatrix(false,true);
        for(const c of colliders)c.updateWorldMatrix(false,false);
        // Телепорт или долгая пауза: начинаем с позы клипа, без рывка ткани.
        body.getWorldPosition(here);
        if(!ready||!last||here.distanceToSquared(last)>1||dt>.2){
            for(const {joint} of joints){joint.setInitState();joint.reset();}
            ready=true;last=(last||vec()).copy(here);return;
        }
        // По горизонтали ткань в основном несётся вместе с телом (иначе на бегу
        // подол «сдувает» назад), по вертикали — полностью своя инерция: прыжок.
        shift.subVectors(here,last).multiplyScalar(tune.carry??.75);shift.y=0;
        last.copy(here);
        // Затухание в библиотеке задано на кадр; пересчитываем на реальное время,
        // чтобы на 30 и на 120 кадрах в секунду платье вело себя одинаково.
        const keep=Math.pow(1-(tune.drag??.1),dt*60);
        for(const {joint,bone} of joints){
            // Опора пружины — текущая поза из клипа и походки, а не поза модели.
            bone.updateMatrix();
            joint._initialLocalMatrix.copy(bone.matrix);
            joint._initialLocalRotation.copy(bone.quaternion);
            joint.settings.dragForce=1-keep;
            joint._currentTail.add(shift);joint._prevTail.add(shift);
            joint.update(dt);
            bone.updateMatrixWorld(true);
        }
    }
    // Первичная настройка: оси хвостов и длины.
    actor.body.updateMatrixWorld(true);
    for(const {joint} of joints)joint.setInitState();
    return {update,reset,get joints(){return joints;}};
}
if(typeof module!=='undefined')module.exports={createSkirtSpring};
