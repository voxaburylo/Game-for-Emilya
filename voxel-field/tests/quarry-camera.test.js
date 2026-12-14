'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../walk/walk.js'),'utf8');
const ctx={};
vm.runInNewContext(source.slice(source.indexOf('function quarryCamera('),source.indexOf('function chaseCamera(')),ctx);

// Eight metres below the surface. A clear camera endpoint alone misses the rim in between.
const bank=(x,z)=>Math.min(8,Math.max(0,(Math.hypot(x,z)-1.6)*1.4));
function clearance(eye,focus,aim){
    let gap=Infinity;
    for(let i=1;i<=200;i++){
        const t=i/200;
        const y=aim+(eye.y-aim)*t;
        gap=Math.min(gap,y-bank(focus.x+(eye.x-focus.x)*t,focus.z+(eye.z-focus.z)*t));
    }
    return gap;
}
for(const hz of [15,30,60])test('Камера видит водителя через край карьера при повороте и движении, '+hz+' Гц',()=>{
    const correct=ctx.quarryCamera(bank),aim=2.7;
    for(let i=0;i<2*hz;i++){
        const yaw=i*Math.PI/hz,focus={x:Math.sin(yaw),z:0};
        const dx=12*Math.sin(yaw),dz=12*Math.cos(yaw);
        const eye={x:focus.x+dx,y:9,z:dz};
        assert.ok(clearance(eye,focus,aim)<0);
        correct(eye,focus,aim,1/hz,true);
        assert.ok(clearance(eye,focus,aim)>.2);
        assert.ok(Math.abs((eye.x-focus.x)*dz-eye.z*dx)<1e-9);
        assert.ok(Math.abs(Math.hypot(eye.x-focus.x,eye.z,eye.y-aim)-Math.hypot(12,9-aim))<1e-9);
    }
});
test('На открытом выезде камера плавно возвращается, за пределами карьера поправки нет',()=>{
    let open=false,samples=0;
    const correct=ctx.quarryCamera((x,z)=>{samples++;return open?0:bank(x,z);});
    const eye=()=>({x:0,y:9,z:12}),focus={x:0,z:0};
    function frame(active){
        const pos=eye();correct(pos,focus,2.7,1/30,active);return pos;
    }
    assert.deepEqual(frame(false),eye());assert.equal(samples,0);
    const raised=frame(true);
    open=true;
    const returning=frame(true);
    assert.ok(raised.y>returning.y&&returning.y>9);
    for(let i=0;i<60;i++)frame(true);
    assert.deepEqual(frame(true),eye());
    open=false;frame(true);
    assert.deepEqual(frame(false),eye());
});
