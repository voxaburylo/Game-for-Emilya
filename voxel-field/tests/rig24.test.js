'use strict';
// Проверка по треугольникам GLB. Точки захвата и вращение проверяются без IK персонажа.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {THREE:T}=require('../tools/actor-harness');
const v=(...args)=>new T.Vector3(...args);
const position=node=>node.getWorldPosition(v());
const direction=(node,x,y,z)=>v(x,y,z).transformDirection(node.matrixWorld);

// Луч изнутри подходит и для трубок, разомкнутых на концах.
function hit(mesh,origin,dir){
    const hits=new T.Raycaster(origin,dir).intersectObject(mesh,true);
    assert.ok(hits.length,mesh.name+' — луч не встретил поверхность');
    return hits[0].distance;
}

for(const id of ['bike','scooter'])test(id+' — поворачиваются реальные рукоятки и вилка, площадки сохраняют контакт',async()=>{
    const bike=id==='bike';
    const {scene}=await new T.GLTFLoader().loadAsync('models/ride/'+id+'.glb');
    scene.rotation.y=Math.PI;
    scene.scale.setScalar(bike?.72:.86);
    scene.position.z=bike?-.4:-.12;
    scene.traverse(o=>{
        if(!o.isMesh)return;
        o.material.side=T.DoubleSide;
        // Three.js compares typed array constructors. Share the VM buffer with this realm.
        const data=o.geometry.attributes.position.data,a=data.array;
        data.array=new Int16Array(a.buffer,a.byteOffset,a.length);
    });
    const get=name=>{
        const part=scene.getObjectByName(name);
        assert.ok(part,'Нет детали '+name);
        return part;
    };
    const head=get('steering'),fork=get('forkAndBars'),frame=get('frame');
    const front=get('frontWheel'),rear=get('rearWheel');
    const axis=v().fromArray(head.userData.axis);
    assert.ok(Math.abs(axis.length()-1)<1e-6&&axis.y>.9&&axis.z<0);
    assert.equal(front.parent,head);
    const rest=position(rear),left=position(get('gripL'));
    for(const angle of [0,-.45,.45]){
        head.quaternion.setFromAxisAngle(axis,angle);
        front.rotation.x+=1.27;
        scene.updateMatrixWorld(true);
        const axle=position(front);
        assert.ok(rest.distanceTo(position(rear))<1e-7);
        assert.ok(Math.abs(axle.y-(bike?.334:.121))<.005);
        // Локальная ось колеса разворачивается вместе с вилкой, независимо от прокручивания.
        assert.ok(direction(front,1,0,0).dot(direction(fork,1,0,0))>.99999);
        if(angle)assert.ok(Math.abs(direction(front,1,0,0).z)>.38);
        if(angle)assert.ok(position(get('gripL')).distanceTo(left)>.06);
        for(const side of ['L','R']){
            const sign=side==='L'?-1:1;
            const point=get('grip'+side);
            assert.ok(direction(point,1,0,0).dot(direction(fork,sign,0,0))>.98);
            // От центра ладони до настоящей поверхности ручки с четырёх сторон.
            for(const y of [-1,1])for(const vec of [[0,y,0],[0,0,y]]){
                const d=hit(fork,position(point),direction(point,...vec));
                assert.ok(d>.012&&d<.022,side+' — радиус рукоятки '+d);
            }
            const hub=hit(fork,axle.clone().addScaledVector(direction(fork,0,1,0),.012),direction(fork,sign,0,0));
            assert.ok(hub<.06,side+' — вилка не соединена с осью колеса');
        }
    }
    const support=get(bike?'saddle':'deck');
    const surface=(mesh,point)=>hit(mesh,position(point).add(v(0,.025,0)),v(0,-1,0));
    assert.ok(Math.abs(surface(frame,support)-.025)<.001);
    if(!bike)return;
    for(let n=0;n<36;n++){
        const angle=n*Math.PI/18;
        get('crank').rotation.x=angle;
        for(const side of ['L','R']){
            const pedal=get('pedal'+side),shoe=get('shoe'+side);
            pedal.rotation.x=-angle;
            scene.updateMatrixWorld(true);
            assert.ok(Math.abs(surface(pedal,shoe)-.025)<.001);
            assert.ok(direction(shoe,0,1,0).y>.99999);
        }
    }
});
