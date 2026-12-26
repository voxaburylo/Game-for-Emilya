'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const THREE=require('../walk/three.min.js'),merge=require('../walk/static-merge.js');
const c=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/city-details.js'),'utf8'),c);
const detail=c.createCityDetails(THREE,{shared:new Set(),sky:null});

test('A distant facade drops only its fine trim, including between two batched neighbours',()=>{
    const scene=new THREE.Scene(),root=new THREE.Group();scene.add(root);
    const mesh=Array.from({length:3},(_,i)=>{
        const b=detail.batch();
        b.box(0xffffff,2+i*2,1,1,1,1,1);
        if(i===1)b.beginClose();
        b.box(0x202020,2+i*2,1,1.5,.1,.1,.1);
        return b.finish(root);
    });
    const m=merge.create(THREE,root,{scene});
    assert.equal(m.rebuild(),1);
    const g=m.group.children[0].geometry,original=Array.from(g.index.array);
    const frame=expected=>{
        scene.updateMatrixWorld();scene.onBeforeRender();
        try{
            assert.equal(g.groups.length,1);
            assert.equal(g.groups[0].count,expected.length);
            assert.deepEqual(Array.from(g.index.array.slice(0,expected.length)),expected);
        }finally{scene.onAfterRender();}
    };
    frame(original);
    mesh[1].geometry.setDrawRange(0,36);
    frame([...original.slice(0,108),...original.slice(144)]);
    m.rebuild();
    assert.equal(m.group.children[0].geometry,g);
    mesh[1].geometry.setDrawRange(0,Infinity);
    frame(original);
});

const {ctx,plan:P,field}=require('../tools/harness').load();
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/city-details.js'),'utf8'),ctx);
const selected=P.layout.items.filter(o=>detail.houseFront(o));

test('Ten different front doors stay attached to their hinges; adjacent shops and edited houses are untouched',()=>{
    assert.equal(selected.length,10);
    const colours=new Set();
    for(const o of selected){
        const front=detail.houseFront(o),hinge=new THREE.Group();
        assert.equal(detail.houseFront({...o,w:6}),undefined);
        assert.equal(detail.houseFront({...o,s:'school'}),undefined);
        const leaf=front.leaf(hinge,1.4,2.4);
        assert.equal(hinge.children.length,1);
        const geo=leaf.geometry;geo.computeBoundingBox();
        const {min,max}=geo.boundingBox;
        assert.ok(min.x>=-1e-6&&max.x<=1.40001&&min.y>=-1.20001&&max.y<=1.20001);
        assert.ok(min.z>-.025&&max.z>.12&&max.z<.19);
        colours.add(geo.attributes.color.array.slice(0,3).join());
        hinge.rotation.y=1.65;hinge.updateMatrixWorld();
        const tip=leaf.localToWorld(new THREE.Vector3(1.4,0,0));
        assert.ok(tip.z< -1.39&&tip.x<0);
    }
    assert.equal(colours.size,10);
});

test('Steps are grounded on the city map, canopy braces stay outside the doorway and pipes reach the gutter',()=>{
    for(const o of selected){
        const world=(x,z)=>{const [a,b]=P.rot(x,z,o.r);return [o.x+a,o.z+b];};
        const height=(x,z)=>field.mapHeight(...world(x,z));
        const base=Math.min(height(0,0),...[-1,1].flatMap(i=>[-1,1].map(j=>height(i*o.w/2,j*o.d/2))))+.05;
        const z=o.d/2,block=o.h>4,limit=block?1.375:.64;
        const floor=(x,d)=>height(x,z+d)+P.lift(...world(x,z+d))-base;
        const box=[],pipes=[];
        detail.houseFront(o).porch({box:(...a)=>box.push(a),can:(...a)=>pipes.push(a),beginClose(){}},floor);
        for(const [,x,y,q,w,h,d,,rx=0] of box){
            const dy=Math.abs(Math.cos(rx))*h/2+Math.abs(Math.sin(rx))*d/2;
            if(y+dy>.12&&y-dy<2.16)assert.ok(Math.abs(x)-w/2>.7,o.id);
            if(y+dy<.12)assert.ok(q+d/2<=z+limit+.001,o.id);
        }
        const [riser,tread]=box;
        for(const x of [-1,0,1].map(i=>i*riser[4]/2)){
            const ground=floor(x,limit);
            assert.ok(riser[2]-riser[5]/2<ground);
            assert.ok(tread[2]+tread[5]/2>ground&&tread[2]+tread[5]/2-ground<.16);
        }
        for(const side of [-1,1]){
            const tubes=pipes.filter(p=>Math.sign(p[1])===side);
            const [,x,y,q,r,length]=tubes[0];
            assert.ok(Math.abs(x)-r>o.w*.31+.82);
            if(block)assert.equal(y+length/2,o.h);
            else{
                const [,,cy,cz,,h,,,pitch]=tubes[1];
                for(const sign of [-1,1]){
                    const a=cy+sign*h*Math.cos(pitch)/2,b=cz+sign*h*Math.sin(pitch)/2;
                    assert.ok(Math.hypot(a-(sign>0?o.h+.05:y+length/2),b-(sign>0?z+.47:q))<.05);
                }
            }
        }
    }
});

test('Sills face outward on rear and both side walls; only fine detail switches beyond the hysteresis band',()=>{
    const o=selected[0],front=detail.houseFront(o),b=detail.batch(),parent=new THREE.Group();
    const positions=[[0,1],[0,-1],[-1,0],[1,0]];
    for(const [x,z] of positions)front.windows.push([1,1.3,x*(o.w/2+.05),1.5,z*(o.d/2+.05),x?Math.PI/2:0]);
    front.porch(b,()=>-.05);
    const mesh=b.finish(parent),leaf=front.leaf(parent,1.4,2.4),g=mesh.geometry;
    const v=new THREE.Vector3(),points=[];
    for(let i=g.userData.farCount;i<g.index.count;i++){
        v.fromBufferAttribute(g.attributes.position,g.index.getX(i));
        if(v.y<.78)points.push(v.clone());
    }
    for(const [x,z] of positions)assert.ok(points.some(p=>p.x*x+p.z*z>(x?o.w:o.d)/2+.2));
    const update=front.lod(mesh,leaf);
    for(const [d,near] of [[0,true],[25,true],[29,false],[24,false],[19,true]]){
        update({x:o.x+d,z:o.z});
        for(const {geometry:a} of [mesh,leaf]){
            assert.ok(a.userData.farCount>0&&a.userData.farCount<a.index.count);
            assert.equal(a.drawRange.count,near?Infinity:a.userData.farCount);
        }
    }
});
