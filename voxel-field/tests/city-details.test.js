'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {ctx,plan}=load();
for(const file of ['city-details','city-venues','collision']){
    vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx);
}
const cafe=plan.layout.items.find(o=>o.s==='cafe');
const details=mobile=>ctx.createCityDetails(THREE,{shared:new Set(),mobile,sky:null});

test('Цветочные ящики не сужают проход в зал и вдоль тротуара',()=>{
    for(const w of [4,6.6,10,40])for(const r of [0,.8,Math.PI/2,Math.PI]){
        const room=ctx.cityVenuePlan({...cafe,w,r},plan),Z=cafe.d/2;
        const collision=ctx.createCollision();
        collision.add((x,z,X,Z,out)=>out.push(...room.obstacles));
        const free=(x,z)=>{
            const p=room.point(x,z);
            return collision.free(p.x,p.z);
        };
        assert.equal(room.boxes.length,w===4?0:2);
        for(const box of room.boxes)assert.equal(free(box.x,Z+.32),false);
        for(let x=-w/2;x<=w/2;x+=.2)assert.ok(free(x,Z+.95));
        for(let z=Z-1;z<=Z+1;z+=.1)assert.ok(free(.55,z)&&free(-.55,z));
    }
});

test('Оконные проёмы и простенки помещаются в стену при изменении размеров',()=>{
    const d=details(true);
    for(const depth of [4,6.39,6.4,8,9,40]){
        const o={...cafe,d:depth,h:3},planRoom=ctx.cityVenuePlan(o,plan);
        const side=planRoom.walls.find(part=>part.nx===1);
        const bricks=[],panes=[];
        d.side(o,side,new THREE.Group(),{box:(...a)=>bricks.push(a)},{box:(...a)=>panes.push(a)},0x00ff00);
        assert.ok(panes.length);
        for(const [w,h,l] of [...bricks,...panes])assert.ok(w>0&&h>0&&l>0);
        const spans=[...bricks.slice(2),...panes].map(([, ,l,,,z])=>[z-l/2,z+l/2]).sort((a,b)=>a[0]-b[0]);
        let edge=-side.d/2;
        for(const [start,end] of spans){
            assert.ok(Math.abs(start-edge)<1e-6);
            edge=end;
        }
        assert.ok(Math.abs(edge-side.d/2)<1e-6);
    }
});

test('У фонтана 16 струй, обе ступени попадают в свои чаши, на телефоне меньше полигонов',()=>{
    function count(mobile){
        const jets=[],water=[],group=new THREE.Group(),d=details(mobile);
        // Capture the curves and pool heights at the boundary of the city mesh batcher.
        d.fountain(group,()=>({
            add(g,x,y){
                if(g.type==='TubeGeometry')jets.push(g);
                else water.push({y,r:g.parameters.radius});
            },
            mesh(m,parent){
                const obj=new THREE.Mesh(undefined,m);parent.add(obj);return obj;
            }
        }));
        assert.equal(group.children.length,4);   // чаши, мозаика вокруг, вода, струи
        assert.equal(water.length,2);
        assert.equal(jets.length,16);
        for(const [i,jet] of jets.entries()){
            const {path}=jet.parameters,pool=water[i%2],end=path.getPoint(1);
            assert.ok(end.y<=pool.y&&end.y>pool.y-.05);
            assert.ok(Math.hypot(end.x,end.z)<pool.r);
            assert.ok(path.getPoint(.1).y>path.getPoint(0).y);
        }
        for(const geom of [d.terrace(),group.children[0].geometry]){
            assert.ok(geom.attributes.position.array.every(Number.isFinite));
            assert.equal(geom.attributes.color.count,geom.attributes.position.count);
        }
        return jets.reduce((n,jet)=>n+jet.index.count,0);
    }
    assert.ok(count(true)<count(false));
});
