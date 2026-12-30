'use strict';
// 22.12.2026: управление героем. Мосты держат, дверь подсказывает проход,
// прыжок не теряется, значки мира не ложатся под палец на джойстик.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const {plan}=require('../tools/harness').load();

// Идём от точки в сторону (ux,uz) маленькими шагами, как в игре.
function walk(x,z,ux,uz,n=200,step=.05,drift=0){
    for(let i=0;i<n;i++){
        let nx=x+ux*step,nz=z+uz*step;
        const held=plan.collide(nx,nz,x,z);if(held){nx=held.x;nz=held.z;}
        x=nx;z=nz+drift;
    }
    return {x,z};
}

test('С каждого моста нельзя сойти сквозь перила, как бы долго ни давил джойстик',()=>{
    assert.ok(plan.bridges.length>=3);
    for(const b of plan.bridges)for(const side of [-1,1])for(const lean of [0,.1,-.1]){
        const mx=(b.a[0]+b.b[0])/2,mz=(b.a[1]+b.b[1])/2,d=b.dir;
        const end=walk(mx,mz,-d.z*side+d.x*lean,d.x*side+d.z*lean);
        assert.notEqual(plan.deck(end.x,end.z),null,'сошёл с моста '+b.a+' сторона '+side);
    }
});
test('Пловца у кирпичного моста не поднимает на дорогу, даже если сносит течением',()=>{
    const V=plan.viaduct;
    for(const side of [-1,1])for(const drift of [0,.003]){
        const end=walk(V.x-plan.bdir.z*side*7,V.z+plan.bdir.x*side*7,plan.bdir.z*side,-plan.bdir.x*side,200,.03,drift);
        assert.equal(plan.deck(end.x,end.z),null,'сторона '+side+', течение '+drift);
    }
});
test('Перила проверяются и на домашней земле: мост в город стоит на ней',()=>{
    const src=read('walk/walk.js');
    assert.match(src,/if\(!city\.busy\)\{const rail=city\.collide\(/);
});

const ctx=vm.createContext({console});
vm.runInContext(read('walk/collision.js'),ctx);
function room(...shapes){const c=ctx.createCollision();c.add((a,b,d,e,out)=>out.push(...shapes.map(s=>({...s}))));return c;}
// стена с дверным проёмом 1 м по центру
const doorway=[{x:-2.5,z:0,hw:2,hd:.08},{x:2.5,z:0,hw:2,hd:.08}];
function push(c,x,z,uz,n=60){
    for(let i=0;i<n;i++){
        const m=c.move(x,z,x,z+uz*.1);
        if(Math.hypot(m.x-x,m.z-z)<.03){const s=c.slip(x,z,0,uz,.1);if(s){x=s.x;z=s.z;}continue;}
        x=m.x;z=m.z;
    }
    return {x,z};
}
test('Упёрся в косяк рядом с дверью: проходит внутрь с обеих сторон',()=>{
    const c=room(...doorway);
    for(const off of [.3,.45,.6])for(const s of [-1,1])for(const dir of [-1,1]){
        const end=push(c,off*s,-1*dir,dir);
        assert.ok(end.z*dir>1,'мимо двери на '+off*s+' → '+end.z);
        assert.ok(c.free(end.x,end.z));
    }
});
test('Сплошная стена не сдвигает вбок, узкая щель не засасывает',()=>{
    assert.equal(room({x:0,z:0,hw:3,hd:.08}).slip(0,-.35,0,1,.1),null);
    const gap=room({x:-2.2,z:0,hw:2,hd:.08},{x:2.2,z:0,hw:2,hd:.08});   // щель 40 см, уже плеч
    assert.equal(gap.slip(.3,-.35,0,1,.1),null);
});

test('Прыжок, нажатый чуть раньше приземления, срабатывает сразу после него',()=>{
    const src=read('walk/walk.js');
    vm.runInContext(read('walk/physics.js'),ctx);
    const body=ctx.createBodyPhysics({floor:()=>0,steps:()=>[]}),p={x:0,y:0,z:0},dt=1/60;
    // тот же кусок кадра, что и в игре
    const piece=src.slice(src.indexOf('if(jumpWanted>0){'),src.indexOf('if(swimming>0){',src.indexOf('if(jumpWanted>0){')));
    const free={swimming:0,depthHere:0,tractor:{},ride:{boarding:{}},autos:{},acts:{},garden:{},fishing:{},editing:false,social:{},city:{},litter:{},berries:{},mushrooms:{},person:{height:1.7}};
    const box=vm.createContext({...free,body,p,dt,jumpWanted:0});
    body.update(p,dt,0);
    let jumps=0,was=false,sinceStart=0;
    for(let i=0;i<150;i++){
        if(i===5)box.jumpWanted=.3;
        if(i===5+30)box.jumpWanted=.3;          // ещё в воздухе (полёт ~0,63 с)
        vm.runInContext(piece,box);
        body.update(p,dt,0);
        if(body.jumping&&!was)jumps++;
        if(body.jumping&&was&&p.y<.06&&++sinceStart>40)assert.fail('завис');
        was=body.jumping;
    }
    assert.equal(jumps,2);assert.equal(p.y,0);assert.ok(box.jumpWanted<=0,'нажатие не копится');
});

test('Значок мира прячется, если лёг бы на джойстик или кнопку',()=>{
    const pins=vm.createContext({});vm.runInContext(read('ui/world-pins.js'),pins);
    const P=vm.runInContext('WorldPins',pins),pad=[{left:10,top:566,right:102,bottom:658}];
    assert.equal(P.covers(pad,56,612),true);
    assert.equal(P.covers(pad,115,612),true,'край значка задевает джойстик');
    assert.equal(P.covers(pad,200,612),false);
    assert.equal(P.covers([],56,612),false);
});

test('Под джойстиком пусто: ни кнопки «Задачи», ни значков мира',()=>{
    const pins=vm.createContext({});
    vm.runInContext(fs.readFileSync(require.resolve('../ui/world-pins.js'),'utf8')+'\nglobalThis.P=WorldPins;',pins);
    const zone=pins.P.padZone({left:10,top:566,right:102,bottom:658},740);
    assert.equal(pins.P.covers([zone],65,708),true,'значок под джойстиком прячется');
    assert.equal(pins.P.covers([zone],200,708),false);
    const css=fs.readFileSync(require.resolve('../ui/calm-hud.css'),'utf8');
    assert.match(css,/body:not\(\.calm-mouse\) #life-hud #goals-toggle\[data-art\]\{\s*left:auto!important;right:/);
});
