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

test('Пол и стены: у стен темнее, сетка не выходит за края и чаще у углов',()=>{
    const lines=ctx.cityRoomLines(-5,5,[[-4.76,1],[4.76,-1]]);
    assert.equal(lines[0],-5);assert.ok(Math.abs(lines.at(-1)-5)<.03);
    for(let i=1;i<lines.length;i++)assert.ok(lines[i]>lines[i-1]&&lines[i]-lines[i-1]<=1.21);
    assert.ok(ctx.cityCornerShade(0,.3,.3)<.75&&ctx.cityCornerShade(2,.3,.3)>.99);
});

test('Деревянные доски получают фото дерева, остальные детали не теряются',()=>{
    const THREE=require('../walk/three.min.js'),details=ctx.createCityDetails(THREE,{shared:new Set(),mobile:true,sky:null});
    const material=new THREE.MeshLambertMaterial(),wood={has:c=>c===0xb98a5c,size:1.5,tone:[2,2,2],material};
    const parent=new THREE.Group(),b=details.batch(wood);
    b.box(0xffffff,0,1,0,1,1,1);b.box(0xb98a5c,3,1,0,2,.1,.4);b.can(0xb98a5c,0,3,0);b.box(0xb98a5c,6,1,0,.1,2,.4);b.box(0xff0000,9,1,0,1,1,1);
    b.finish(parent);
    const [boards,rest]=[...parent.children].sort((a,m)=>(m.name==='room-wood')-(a.name==='room-wood'));
    assert.equal(boards.name,'room-wood');assert.equal(boards.material,material);assert.equal(rest.material,details.paint);
    assert.equal(boards.geometry.index.count,72);
    // Two white/red boxes and the wooden cylinder stay in the painted mesh, none points at a removed board.
    const plain=details.batch();plain.box(0xffffff,0,1,0,1,1,1);plain.can(0xb98a5c,0,3,0);plain.box(0xff0000,9,1,0,1,1,1);
    assert.equal(rest.geometry.index.count,plain.geometry().index.count);
    const x=rest.geometry.attributes.position,used=[...rest.geometry.index.array].map(i=>x.getX(i));
    assert.ok(used.every(v=>v<1.1||v>8.4));
    // Grain follows the longest side: the photo runs 2 m along each board.
    const uv=boards.geometry.attributes.uv,span=from=>{const u=[];for(let i=from;i<from+24;i++)u.push(uv.getX(i));return Math.max(...u)-Math.min(...u);};
    assert.ok(Math.abs(span(0)-2/1.5)<1e-4&&Math.abs(span(24)-2/1.5)<1e-4);
});
