'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {THREE,noop}=require('../tools/actor-harness');

async function fleet(ground,profile,controls={}){
    const node=()=>({style:{},classList:{add:noop,toggle:noop,remove:noop},
        getContext:()=>({fillRect:noop,strokeRect:noop,fillText:noop,createRadialGradient:()=>({addColorStop:noop})}),
        setAttribute:noop,addEventListener:noop,append:noop,querySelector:node,querySelectorAll:()=>[]});
    const wheel=Object.assign(node(),{setPointerCapture:noop,
        addEventListener(name,fn){controls[name]=fn;},
        getBoundingClientRect:()=>({left:0,top:0,width:100,height:100})});
    const document={...node(),createElement:()=>({...node(),querySelector:name=>name==='.wheel'?wheel:node()}),head:node(),body:node()};
    const ctx=vm.createContext({THREE,fitLimb:vm.runInContext('fitLimb',require('../tools/actor-harness').context),window:{addEventListener:noop},document,addEventListener:noop,
        performance,matchMedia:()=>({matches:false}),localStorage:{getItem:()=>JSON.stringify(profile),setItem:noop}});
    const pending=[];
    // Match Three's typed-array realm so quantized positions can be decoded.
    const context=vm.createContext({THREE:{...THREE},console,URL,Blob,TextDecoder,
        Uint8Array,Uint16Array,Int16Array,Int8Array,Uint32Array,Float32Array,ArrayBuffer,
        Image:class {set src(v){this.height=1;queueMicrotask(()=>this.onload())}}});
    context.self=context;
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/gltf-loader.js'),'utf8'),context);
    class Loader extends context.THREE.GLTFLoader {
        load(url,ready){
            const b=fs.readFileSync(path.join(__dirname,'../walk',url));
            pending.push(this.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'').then(ready));
        }
    }
    for(const file of ['tyre-tracks','tractor'])vm.runInContext(
        fs.readFileSync(path.join(__dirname,'../walk',file+'.js'),'utf8'),ctx,{filename:file});
    const machine=ctx.createTractor({...THREE,GLTFLoader:Loader},new THREE.Scene(),{ground,limit:300,message:noop});
    await Promise.all(pending);
    machine.state.tractor.owned=machine.state.jcb.owned=machine.state.trailer.owned=true;
    machine.update(.1,null,{forward:0,right:0});
    return machine;
}

// Inspect only the triangles actually drawn. Parts of a scan can share
// the same vertex buffers while referring to different index ranges.
function tyreBounds(wheel,ground){
    const pos=new THREE.Vector3(),box=new THREE.Box3();
    let gap=Infinity,count=0;
    wheel.o.updateWorldMatrix(true,true);
    wheel.o.traverseVisible(m=>{
        if(!m.isMesh)return;
        const {index,attributes}=m.geometry;
        count+=index.count/3;
        for(let i=0;i<index.count;i++){
            pos.fromBufferAttribute(attributes.position,index.getX(i)).applyMatrix4(m.matrixWorld);
            gap=Math.min(gap,pos.y-ground(pos.x,pos.z));box.expandByPoint(pos);
        }
    });
    return {box,gap,count};
}
test('Все 12 шин исходных GLB касаются склона, включая прицеп и погрузчик на стоянке',async()=>{
    const ground=(x,z)=>10+z*.05-x*.1,m=await fleet(ground);
    for(const k of ['tractor','trailer','jcb']){
        const {wheels}=m.objects[k].userData;
        assert.equal(wheels.length,4);
        for(const w of wheels){
            const {count,gap}=tyreBounds(w,ground);
            assert.ok(count>1500,k+' '+w.o.name+' без шины');
            assert.ok(gap<.01&&gap>-.035,k+' '+w.o.name+' зазор '+gap);
        }
    }
    assert.ok(m.objects.jcb.getObjectByName('loader'),'Ковш остаётся отдельным');
});

test('На месте поворачиваются только передние колёса. На дуге внешние катятся дальше, задний ход меняет направление',async()=>{
    const ground=()=>10,m=await fleet(ground);
    for(const k of ['tractor','jcb']){
        m.select(k);m.put(0,0,0);m.enter(k);
        const {wheels}=m.objects[k].userData;
        const step=(n,forward,right)=>{for(let i=0;i<n;i++)m.update(.1,null,{forward,right});};
        step(9,0,1);
        for(const w of wheels){
            assert.equal(w.o.rotation.x,0);
            if(w.front)assert.ok(w.o.rotation.y<-.4);
            else assert.equal(w.o.rotation.y,0);
        }
        const [rl,rr,fl,fr]=wheels;
        assert.ok(fl.o.rotation.y<fr.o.rotation.y);
        step(12,1,1);
        assert.ok(m.state[k].yaw<0);
        assert.ok(rr.o.rotation.x>rl.o.rotation.x);
        assert.ok(fr.o.rotation.x>fl.o.rotation.x);
        const driven=wheels.map(w=>w.o.rotation.x);
        assert.ok(driven.every(a=>a>0));
        step(37,-1,0);
        for(const w of wheels){
            assert.ok(Math.abs(w.o.rotation.y)<.001);
            assert.ok(w.o.rotation.x<0);
        }
        m.exit();
    }
});

// Track an indexed tread vertex, independently of the Euler angles or the
// existence of a rotating pivot. A stationary mesh on a moving chassis fails.
test('Протектор модели поворачивается на месте и катится по пройденному пути в обе стороны',async()=>{
    const m=await fleet(()=>10);
    m.put(0,0,0);m.enter();
    const body=m.objects.tractor;
    function step(n,forward,right){
        for(let i=0;i<n;i++)m.update(.05,null,{forward,right});
        body.updateWorldMatrix(true,true);
    }
    step(1,0,0);
    const tracks=body.userData.wheels.map(w=>{
        let pick;
        const point=new THREE.Vector3();
        w.o.traverseVisible(mesh=>{
            if(!mesh.isMesh)return;
            const {attributes,index}=mesh.geometry;
            for(let i=0;i<index.count;i++){
                const vertex=index.getX(i);
                point.fromBufferAttribute(attributes.position,vertex).applyMatrix4(mesh.matrixWorld);
                if(!pick||pick.z<point.z)pick={mesh,vertex,z:point.z};
            }
        });
        const {mesh,vertex}=pick;
        const sample=()=>new THREE.Vector3()
            .fromBufferAttribute(mesh.geometry.attributes.position,vertex)
            .applyMatrix4(mesh.matrixWorld)
            .sub(w.o.getWorldPosition(new THREE.Vector3()))
            .applyQuaternion(body.quaternion.clone().invert());
        const start=sample();
        assert.ok(start.z>.9*w.r);
        return {w,sample,start};
    });
    step(14,0,1);
    for(const {w,sample,start} of tracks){
        const turned=sample();
        if(w.front)assert.ok(turned.x<start.x-.25*w.r);
        else assert.ok(turned.distanceTo(start)<1e-5);
    }
    step(45,0,0);
    for(const [frames,direction] of [[16,1],[40,-1]]){
        step(frames,direction,0);
        const travel=m.state.tractor.z;
        assert.ok(direction*travel>.3);
        for(const {w,sample,start} of tracks){
            const expected=start.clone().applyAxisAngle(new THREE.Vector3(1,0,0),travel/w.r);
            assert.ok(expected.distanceTo(sample())<.001,w.o.name+' проскальзывает на сухой дороге');
        }
    }
});

test('После прохождения гребня с поворотом шины остаются на поверхности при 10 Гц',async()=>{
    const ground=(x,z)=>12+.22*z+.09*x+.12*Math.sin(z*1.5);
    const m=await fleet(ground);
    for(const k of ['tractor','jcb']){
        m.select(k);m.put(0,0,0);m.enter(k);
        let min=Infinity,max=-Infinity;
        for(let i=0;i<36;i++){
            m.update(.1,null,{forward:1,right:i>=10?.75:0});
            if(i%3!==2)continue;
            for(const [index,wheel] of m.objects[k].userData.wheels.entries()){
                if(k==='tractor'){
                    const matrix=new THREE.Matrix4();
                    m.objects[k].getObjectByName('axleLinks').getMatrixAt(index,matrix);
                    const end=new THREE.Vector3(0,.5,0).applyMatrix4(matrix);
                    assert.ok(end.distanceTo(wheel.o.position)<1e-5,'Полуось должна доходить до ступицы');
                }
                const {gap}=tyreBounds(wheel,ground);
                min=Math.min(min,gap);max=Math.max(max,gap);
            }
        }
        assert.ok(max<.015&&min>-.05,k+' зазоры '+min+'…'+max);
        m.exit();
    }
});

test('В загруженном прицепе колёса катятся только вместе с трактором',async()=>{
    const tractor={x:0,z:0,yaw:0,owned:true};
    const trailer={...tractor,z:-4,hitched:true};
    const m=await fleet(()=>10,{tractor,trailer});
    assert.ok(m.hitched);
    m.enter();
    const wheels=m.objects.trailer.userData.wheels;
    const drive=(n,forward,right)=>{for(let i=0;i<n;i++)m.update(.1,null,{forward,right});};
    drive(10,1,0);
    for(const w of wheels)assert.ok(Math.abs(w.r*w.o.rotation.x-m.state.tractor.z)<1e-6);
    drive(8,1,1);
    assert.ok(wheels[1].o.rotation.x>wheels[0].o.rotation.x);
    const before=wheels.map(w=>w.o.rotation.x);
    m.exit();m.enter('jcb');drive(10,1,.5);
    assert.deepEqual(wheels.map(w=>w.o.rotation.x),before);
});

test('Ладони водителей разного роста держат обод на повороте и склоне',async()=>{
    const {context}=require('../tools/actor-harness');
    const m=await fleet((x,z)=>12+.12*z-.08*x);
    const v=()=>new THREE.Vector3();
    for(const model of ['resident','mark','lina','ilya'])for(const height of [1.50,1.75,1.95]){
        const actor=await context.loadForestActor('resident',height,model);
        for(const kind of ['tractor','jcb']){
            const loader=kind==='jcb',body=m.objects[kind];
            m.select(kind);m.put(0,0,.8);m.enter(kind);
            for(const right of [-1,0,1]){
                for(let i=0;i<8;i++)m.update(.1,null,{forward:0,right});
                const s=m.seat(height),b=actor.body;
                b.rotation.set(-s.pitch,s.yaw+Math.PI,-s.roll,'YXZ');
                b.position.set(s.x,s.y,s.z);
                actor.play('sit',24,.1);
                b.position.y+=.13+s.y-actor.joints.thighl.getWorldPosition(v()).y;
                m.poseDriver(actor,.1);
                for(const side of ['l','r']){
                    const hand=body.worldToLocal(actor.grip[side].point(v()));
                    const centre=loader?v().set(0,1.59,-.123):v().set(-.065,1.69,-.28);
                    assert.ok(Math.abs(hand.distanceTo(centre)-(loader?.16:.225))<.005,kind+' '+model+' '+height);
                    assert.equal(hand.x>centre.x,side==='l');
                }
            }
            m.exit();
        }
    }
});

test('Свободное падение с 1,4 м, упругое приземление и покой на 10/15/30/60 Гц',async()=>{
    let height=12;
    const m=await fleet(()=>height);
    for(const k of ['tractor','jcb'])for(const hz of [10,15,30,60]){
        const body=m.objects[k],idle={forward:0,right:0};
        height=12;m.select(k);m.put(0,0,0);m.enter(k);
        height=10.6;
        for(let i=1;i<=hz*.4;i++){
            m.update(1/hz,null,idle);
            assert.equal(m.contactMask,0);
            const y=12-4.9*(i/hz)**2;
            assert.ok(Math.abs(body.position.y-y)<.003,k+' '+hz+' Гц, высота '+body.position.y);
            assert.ok(body.userData.wheels.every(w=>!w.grounded&&w.y-w.o.position.y<=.16501));
        }
        assert.equal(m.exit(),undefined);
        let low=Infinity;
        for(let i=0;i<2*hz;i++){
            m.update(1/hz,null,idle);
            low=Math.min(low,body.position.y);
        }
        assert.ok(low<height-.05&&low>height-.23);
        assert.equal(m.contactMask,15);
        assert.ok(Math.abs(body.position.y-height)<.004);
        assert.ok(m.exit());
    }
});

test('Съезд с трамплина, полёт без тяги и поворота, возврат контакта обеих осей',async()=>{
    const ground=(x,z)=>z<14?10+Math.max(0,z-11)*.22:8.6;
    const m=await fleet(ground);
    for(const kind of ['tractor','jcb'])for(const hz of [10,15,30,60]){
        m.select(kind);m.put(0,0,0);m.enter(kind);
        let left=false,frames=0,landed=false,peak=0;
        const body=m.objects[kind];
        for(let i=0;i<7*hz;i++){
            const air=!m.contactMask,prev=m.speed,yaw=m.state[kind].yaw;
            m.update(1/hz,null,air?{forward:-1,right:1}:{forward:1,right:0});
            peak=Math.max(peak,body.position.y);
            if(m.contactMask===3)left=true;
            if(!m.contactMask){
                assert.ok(left&&body.position.y>8.6);
                if(air){
                    assert.equal(m.speed,prev);
                    assert.equal(m.state[kind].yaw,yaw);
                }
                frames++;
            }else if(frames&&m.contactMask===15)landed=true;
        }
        assert.ok(peak>10.4&&frames>=2&&landed,kind+' '+hz+' Гц');
        assert.ok(Math.abs(body.position.y-8.6)<.01);
        m.exit();
    }
});


test('Поворот пальцем ведёт 3D-обод, ступицы и протектор обеих моделей',async()=>{
    const touch={},m=await fleet(()=>10,undefined,touch);
    const point=(x,y)=>({clientX:x,clientY:y,pointerId:1,button:0,stopPropagation:noop,preventDefault:noop});
    const step=forward=>{for(let i=0;i<10;i++)m.update(.1,null,{forward,right:0});};
    for(const k of ['tractor','jcb']){
        m.select(k);m.put(0,0,0);m.enter(k);
        const chassis=m.objects[k],rim=chassis.getObjectByName('steeringWheel');
        const {wheels}=chassis.userData;
        const paint=chassis.getObjectByName('tyrePaint');
        assert.ok(rim.children.some(c=>c.name!=='centreMark'&&c.geometry.index.count>100));
        const centre=rim.position.clone();
        touch.pointerdown(point(50,5));
        touch.pointermove(point(95,50));
        step(0);
        assert.ok(rim.quaternion.y<-.15);
        assert.deepEqual(rim.position,centre);
        for(const w of wheels){
            assert.ok(w.front?w.o.rotation.y<-.35:w.o.rotation.y===0);
            if(k==='jcb')assert.ok(tyreBounds(w,()=>10).count>5000,'Протектор из body-mesh остался на кузове');
        }
        const mark=i=>{
            const matrix=new THREE.Matrix4();
            paint.getMatrixAt(2*i,matrix);
            return new THREE.Vector3().setFromMatrixPosition(matrix).sub(wheels[i].o.position);
        };
        const start=wheels.map((_,i)=>mark(i));
        step(1);
        for(const [i,w] of wheels.entries()){
            const offset=mark(i);
            assert.ok(offset.distanceTo(start[i])>.25);
            assert.ok(Math.abs(offset.length()-start[i].length())<1e-5);
        }
        touch.pointercancel(point(95,50));
        step(0);
        assert.ok(Math.abs(rim.quaternion.y)<.001);
        m.exit();
    }
});
