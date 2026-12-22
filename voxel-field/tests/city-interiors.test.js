'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const {ctx,plan}=load();
for(const file of ['city-details','venue-goods','city-interiors','city-venues','collision']){
    vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx);
}
const venues=plan.layout.items.filter(o=>ctx.cityVenuePlan(o,plan));

test('Ковёр лежит между кассой и дверью, картины не перекрывают стеллажи',()=>{
    for(const item of venues)for(const w of [4,6,6.6,7.6,10,40])for(const d of [4,6,8,9,40]){
        const o={...item,w,d},room=ctx.cityVenuePlan(o,plan);
        const {runner,paintings,windows,lamps}=ctx.cityInteriorPlan(o,room);
        const till=room.props[0];
        assert.ok(runner.length>0&&runner.width<=2*room.gap);
        assert.ok(runner.z-runner.length/2>till.z+till.d/2);
        assert.ok(runner.z+runner.length/2<d/2-.24);
        assert.equal(paintings.length,w<=6?0:2);
        for(const art of paintings){
            assert.ok(Math.abs(art.x)-art.w/2-.075>till.w/2);
            assert.ok(Math.abs(art.x)+art.w/2+.075<w/2-.24);
        }
        for(const lamp of lamps)for(const win of windows){
            assert.ok(Math.abs(lamp-win.z)>win.width/2+.35);
        }
    }
});

test('Кашпо поворачиваются с залом, проход от дверей к кассе свободен',()=>{
    for(const item of venues)for(const r of [0,.7,Math.PI/2,-Math.PI]){
        const room=ctx.cityVenuePlan({...item,r},plan),collision=ctx.createCollision();
        collision.add((x,z,X,Z,out)=>out.push(...room.obstacles));
        assert.equal(room.pots.length,['bakery','post'].includes(item.s)?0:2);
        for(const pot of room.pots){
            const p=room.point(pot.x,pot.z);
            assert.equal(collision.free(p.x,p.z),false);
            for(const a of room.props){
                assert.ok(Math.abs(pot.x-a.x)>a.w/2+.32||Math.abs(pot.z-a.z)>a.d/2+.32);
            }
        }
        const {exit,counter}=room;
        assert.equal(collision.route(exit.x,exit.z,counter.x,counter.z).length,1);
        const small=ctx.cityVenuePlan({...item,w:4,d:4,r},plan);
        assert.equal(small.pots.length,0);
    }
});

test('Декор закреплён на своих стенах, повторные залы используют общие материалы',()=>{
    const THREE=require('../walk/three.min.js');
    const shared=new Set(),labels=[];
    const details=ctx.createCityDetails(THREE,{shared,mobile:true,sky:null});
    ctx.cityMeals={bakery:[{name:'А',price:1},{name:'Б',price:2},{name:'Пирог',price:17}]};
    const drawing={
        fillRect(){},strokeRect(){},beginPath(){},lineTo(){},moveTo(){},closePath(){},
        ellipse(){},fill(){},stroke(){},createRadialGradient(){return {addColorStop(){}};},
        fillText(text){labels.push(text);}
    };
    ctx.document={createElement:()=>({getContext:()=>drawing})};
    const merger=()=>({
        add(){return this;},box(){return this;},mesh(mat,parent){
            const m=new THREE.Mesh(new THREE.PlaneGeometry(),mat);
            parent.add(m);return m;
        }
    });
    const tex=()=>new THREE.Texture(),goods=ctx.createVenueGoods(THREE,{tex,shared,mobile:true});
    const interiors=ctx.createCityInteriors(THREE,{details,tex,merger,shared,mobile:true,goods});
    for(const o of venues){
        function visit(){
            const inside=new THREE.Group(),room=ctx.cityVenuePlan(o,plan);
            const sides=room.walls.filter(w=>w.nz!==1).map(w=>({...w,side:new THREE.Group()}));
            const groups=interiors.furnish(o,room,inside,sides);
            assert.equal(groups.length,3);
            groups.forEach((g,i)=>{
                assert.equal(g.parent,sides[i].side);
                assert.ok(g.children.some(mesh=>mesh.material===details.paint));
                assert.ok(g.children.some(mesh=>mesh.material.blending===THREE.AdditiveBlending));
            });
            for(const root of [inside,...groups])root.traverse(m=>{
                if(!m.isMesh)return;
                assert.ok(shared.has(m.material));
                assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
            });
        }
        visit();
        const count=shared.size;
        visit();
        assert.equal(shared.size,count);
    }
    assert.equal(labels.filter(t=>t==='Пирог').length,2);
    assert.equal(labels.filter(t=>t.includes('17')).length,2);
});
