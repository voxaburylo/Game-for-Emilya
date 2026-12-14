'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const Three=require('../walk/three.min.js');
const THREE={...Three,TextureLoader:class{load(){return new Three.Texture();}}};
const src=fs.readFileSync(path.join(__dirname,'../walk/tipper.js'),'utf8');
const {createTipper,tipperSpec:spec}=vm.runInNewContext(src+'\n;({createTipper,tipperSpec})');
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' ≠ '+b);

test('Самосвал: четыре пятна контакта и общая геометрия колёс для подвески',()=>{
    const body=createTipper(THREE);
    const {ready,vehicle,wheels,turnRim,exhaust}=body.userData;
    assert.ok(ready&&vehicle==='tipper'&&exhaust.y>2.5);
    const box=new THREE.Box3().setFromObject(body,true);
    near(box.max.z-box.min.z,spec.len,.03);
    assert.deepEqual(Array.from(wheels,w=>w.front),[false,false,true,true]);
    const tyres=new Set();
    for(const [i,w] of wheels.entries()){
        const [half,y,z,r]=w.front?spec.axles.front:spec.axles.rear;
        near(w.x,i%2?half:-half);near(w.y,y);near(w.z,z);near(w.r,r);
        near(w.o.position.distanceTo(new THREE.Vector3(w.x,y,z)),0);
        near(new THREE.Box3().setFromObject(w.o,true).min.y,0,.005);
        assert.equal(w.o.rotation.order,'YXZ');
        tyres.add(w.o.getObjectByName('tyre').geometry);
    }
    assert.equal(tyres.size,1);
    const rim=body.getObjectByName('steeringWheel');
    turnRim(.4);near(rim.quaternion.angleTo(new THREE.Quaternion()),.32);
    turnRim(0);near(rim.quaternion.angleTo(new THREE.Quaternion()),0);
    let batches=0;
    body.traverse(o=>{if(o.isMesh)batches++;});
    assert.ok(batches<=12);
});

test('Кузов поднимается на задней оси, шток не отрывается, борт открывается и закрывается',()=>{
    const body=createTipper(THREE);
    const bed=body.getObjectByName('tipperBed'),gate=body.getObjectByName('tailgate');
    const rod=body.getObjectByName('piston');
    const pin=()=>bed.worldToLocal(rod.localToWorld(new THREE.Vector3(0,.5,0)));
    const mount=pin(),closed=rod.scale.y;
    body.position.set(7,1,-4);body.rotation.set(.18,2.7,-.11,'YXZ');
    for(const lift of [.2,.7,1,.3,0]){
        body.userData.setLoad(.5,lift);
        near(bed.position.y,spec.hinge.y);near(bed.position.z,spec.hinge.z);
        near(bed.rotation.x,spec.angle*lift);
        near(pin().distanceTo(mount),0);
        if(lift){
            assert.ok(rod.scale.y>closed);
            assert.ok(gate.rotation.x>=-bed.rotation.x);
        }else{
            near(rod.scale.y,closed);near(gate.rotation.x,0);
        }
    }
});

// Интеграл по проекции треугольников на дно кузова. Это измерение
// реальной сетки, независимо от расчёта остатка при разгрузке.
function measure(geo){
    const p=geo.attributes.position,indices=geo.index.array;
    const a=new THREE.Vector3(),b=a.clone(),c=a.clone();
    let volume=0,moment=0;
    for(let i=0;i<indices.length;i+=3){
        a.fromBufferAttribute(p,indices[i]);b.fromBufferAttribute(p,indices[i+1]);c.fromBufferAttribute(p,indices[i+2]);
        const area=Math.abs((b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z))/2;
        const v=area*(Math.max(0,a.y)+Math.max(0,b.y)+Math.max(0,c.y))/3;
        volume+=v;moment+=v*(a.z+b.z+c.z)/3;
    }
    return {volume,center:moment/volume};
}

test('Грунт сдвигается назад без потери объёма и не выходит сквозь борта',()=>{
    const body=createTipper(THREE),set=body.userData.setLoad;
    const soil=body.getObjectByName('tipperSoil'),p=soil.geometry.attributes.position;
    const {bed,capacity}=spec;
    assert.equal(soil.visible,false);
    for(const fraction of [.02,.25,.5,1]){
        let initial;
        for(const lift of [0,.67,1]){
            set(fraction,lift);assert.ok(soil.visible);
            const {volume,center}=measure(soil.geometry);
            near(volume,capacity*fraction,.004);
            if(!lift)initial=center;
            else assert.ok(center<initial);
            for(let i=0;i<p.count;i++){
                const edge=Math.abs(p.getX(i))>bed.halfWidth-.001||p.getZ(i)>bed.front-bed.rear-.001;
                if(edge)assert.ok(p.getY(i)<=bed.top-bed.floor);
            }
            const version=p.version;
            set(fraction,lift);assert.equal(p.version,version);
        }
    }
    set(0,1);assert.equal(soil.visible,false);
});
