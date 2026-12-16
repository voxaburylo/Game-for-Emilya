'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const {ctx,plan}=load();
for(const file of ['city-details','city-render','clinic-room','city-venues','collision']){
    vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx,{filename:file});
}
const hospital=plan.layout.items.find(o=>o.s==='hospital');

test('Дверь больницы, стойка, оба кабинета и выход связаны проходами при повороте участка',()=>{
    for(const [w,d,h] of [[14,9,3.6],[hospital.w,hospital.d,hospital.h],[40,40,9]])for(const r of [0,.71,Math.PI/2,Math.PI]){
        const o={...hospital,w,d,h,r},saved=JSON.stringify(o);
        const room=ctx.cityVenuePlan(o,plan),collision=ctx.createCollision();
        assert.ok(room?.clinic,'hospital must have a walkable floor');
        assert.equal(JSON.stringify(o),saved);
        const c=room.clinic,world=({x,z})=>room.point(x,z);
        collision.add((x,z,x1,z1,out)=>out.push(...room.obstacles));
        const free=({x,z})=>collision.free(x,z);
        assert.deepEqual(room.counter,world(c.counter));
        assert.ok(free(room.threshold)&&free(room.counter)&&free(room.exit));
        assert.ok(Math.abs(Math.hypot(c.exam.x-c.doctor.x,c.exam.z-c.doctor.z)-.95)<.05);
        assert.equal(c.table.top,.895);
        for(const a of [c.doctor,c.receptionist,c.desk,c.couch,c.table,...c.dividers,...c.plants,...c.tables,...c.cabinets,...room.props]){
            assert.ok(!free(world(a)));
            assert.ok(Math.abs(a.x)+a.w/2<=w/2-.24&&Math.abs(a.z)+a.d/2<=d/2-.24);
        }
        assert.equal(collision.route(room.exit.x,room.exit.z,room.counter.x,room.counter.z).length,1);
        for(const goal of [c.exam,c.vet].map(world)){
            for(const [start,end] of [[room.counter,goal],[goal,room.exit],[goal,room.counter]]){
                // A blocked search can still return [end]. Walk the route with
                // the actual body radius, including sliding against the jamb.
                let a=start;
                for(const b of collision.route(a.x,a.z,end.x,end.z)){
                    for(let i=0;i<500;i++){
                        const dx=b.x-a.x,dz=b.z-a.z,dist=Math.hypot(dx,dz);
                        if(dist<.035)break;
                        const f=Math.min(1,.11/dist);
                        a=collision.move(a.x,a.z,a.x+f*dx,a.z+f*dz);
                    }
                    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.035);
                }
                assert.ok(Math.hypot(a.x-end.x,a.z-end.z)<.035);
            }
        }
    }
});

test('Для тесной больницы и готовых GLB остаётся прежняя схема без проходного зала',()=>{
    for(const changes of [{w:13.9},{d:8.9},{h:3.5},{t:'model',m:'brick',use:'hospital'}]){
        const o={...hospital,...changes};
        assert.equal(ctx.cityVenuePlan(o,plan),null);
    }
});

test('Оборудование и вывески сгруппированы, общие материалы сохраняются после перестройки',()=>{
    const THREE=require('../walk/three.min.js');
    const shared=new Set(),labels=[],details=ctx.createCityDetails(THREE,{shared,mobile:true,sky:null});
    const drawing={fillRect(){},fillText(text){labels.push(text);}};
    ctx.document={createElement:()=>({getContext:()=>drawing})};
    function merger(){
        const parts=[];
        return {
            add(g,x,y,z){parts.push(g.clone().translate(x,y,z));},
            mesh(material,parent){
                const m=new THREE.Mesh(ctx.cityGeometry(THREE,parts),material);
                parent.add(m);return m;
            }
        };
    }
    function visit(o){
        const room=ctx.cityVenuePlan(o,plan),inside=new THREE.Group();
        const sides=room.walls.filter(w=>w.nz!==1).map(w=>({...w,side:new THREE.Group()}));
        const [rear]=ctx.furnishClinicRoom(THREE,{o,plan:room,inside,sides,details,merger,shared});
        assert.equal(rear.parent,sides.find(part=>part.nz===-1).side);
        assert.equal(inside.children.length,2);
        assert.equal(rear.children.length,2);
        assert.equal(inside.children[1].material.depthWrite,false);
        assert.equal(inside.children[1].geometry.attributes.color.itemSize,4);
        assert.equal(inside.children[1].userData.skipSunCast,true);
        for(const mesh of [...inside.children,...rear.children]){
            const g=mesh.geometry;
            assert.ok(shared.has(mesh.material));
            assert.ok(g.attributes.position.array.every(Number.isFinite));
            if(g.attributes.normal)assert.ok(g.attributes.normal.array.every(Number.isFinite));
            g.computeBoundingBox();
            assert.ok(g.boundingBox.min.y>-.001&&g.boundingBox.max.y<o.h);
        }
        assert.ok(room.props.some(prop=>prop.model==='painted_wooden_sofa'));
        for(const {model} of room.props)assert.ok(fs.existsSync(path.join(WALK,'furniture',model,model+'.gltf')));
    }
    visit(hospital);
    const count=shared.size;
    visit({...hospital,w:14,d:9,h:3.6});
    assert.equal(shared.size,count);
    assert.deepEqual(labels.slice(0,3),['Регистратура','Кабинет врача','Ветеринар']);
    assert.equal(labels.length,9);
});
