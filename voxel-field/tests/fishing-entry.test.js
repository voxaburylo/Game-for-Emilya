'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {WALK}=require('../tools/harness');

function setup({x=-1,deck=null,rod=true}={}){
    const events=[],player={x,z:0};
    let go,now=100;
    const ctx=vm.createContext({
        document:{querySelector:()=>({})},performance:{now:()=>now},setTimeout(){},
        addEventListener(name,f){if(name==='pointerdown')f({clientX:10,clientY:10});},
        fishingPiers:{near:()=>({x0:-2,dir:1,z:6,end:{x:4,z:6}}),deckAt:()=>deck},
        FishingGame:{preload(){},offer(x,y,fn){go=fn;},async open(o){events.push([o.place,o.approachMs]);}}
    });
    vm.runInContext(fs.readFileSync(path.join(WALK,'river.js'),'utf8'),ctx);
    const trip=ctx.fishingTrip({frontier:{limit:50,home:()=>false,height:x=>x<0?4.9:4}},{family:{tools:{rod}}},()=>player,
        p=>{if(p)events.push(['walk',p.x,p.z]);},undefined,()=>events.push(['tools']));
    return {events,player,trip,tap(x,z,beforeGo){trip.tap(x,z,now/1000);now+=2000;beforeGo?.();go?.();},tick(ms){now+=ms;trip.update(now/1000);}};
}

test('У воды житель забрасывает с места, не идёт к соседним мосткам',()=>{
    const s=setup();
    s.tap(4,0);
    assert.deepEqual(s.events,[['bank',0]]);
});

test('Касание у края мостков сохраняет маршрут и отдельный замер пути',()=>{
    const s=setup();
    s.tap(4,6);
    assert.deepEqual(s.events,[['walk',-2.8,6]]);
    Object.assign(s.player,{x:-2.8,z:6});s.tick(1500);
    Object.assign(s.player,{x:4,z:6});s.tick(2000);
    assert.deepEqual(s.events,[['walk',-2.8,6],['walk',4,6],['pier',3500]]);
});

test('На настиле заброс доступен без похода к краю',()=>{
    const s=setup({x:1,deck:5});
    s.tap(4,0);
    assert.deepEqual(s.events,[['pier',0]]);
});

test('Вдали от воды сохраняется подход, без удочки открывается магазин',()=>{
    const far=setup({x:-9});far.tap(4,0);
    assert.deepEqual(far.events,[['walk',-2.8,6]]);
    const shop=setup({rod:false});shop.tap(4,0);
    assert.deepEqual(shop.events,[['tools']]);
});

test('Если отойти до подтверждения, игра заново проверит берег',()=>{
    const s=setup();s.tap(4,0,()=>{s.player.x=-8;});
    assert.deepEqual(s.events,[['walk',-2.8,6]]);
});

const THREE=require('../walk/three.min.js');
function fishingHarness(failure){
    const listeners=new Set(),frames=[],calls=[];
    const exit={},canvas={removeEventListener(){}};
    const root={clientWidth:390,clientHeight:844,querySelector:s=>s==='canvas'?canvas:exit,remove:()=>calls.push('removed')};
    const ctx=vm.createContext({
        THREE:{...THREE,WebGLRenderer:class{
            constructor(){this.capabilities={isWebGL2:true};this.shadowMap={};calls.push('renderer');}
            setDrawingBufferSize(){calls.push('resize');}
            dispose(){calls.push('dispose');}
            forceContextLoss(){calls.push('loss');}
        }},
        performance,URLSearchParams,innerWidth:390,innerHeight:844,location:{search:''},clearTimeout,cancelAnimationFrame(){},
        document:{createElement:()=>root,body:{appendChild(){}},removeEventListener(){}},
        window:{dispatchEvent(){},devicePixelRatio:2},Event,
        addEventListener:(name,fn)=>listeners.add(fn),removeEventListener:(name,fn)=>listeners.delete(fn),
        requestAnimationFrame:fn=>frames.push(fn),graphicsMode:()=>'eco',limitedGraphicsDevice:()=>true,
        mobileViewport:()=>true,renderQuality:()=>({configure(){},ratio:1}),
        enableLegacySkinning(){if(failure==='context')throw Error('context');},
        FishingWeather:{sunny:{}},createFishingWorld(){return {
            resize(){},dispose(){calls.push('world');throw Error('lost WebGL');},
            landHeight(){throw Error('land');}
        };},
        ResizeObserver:class{
            constructor(fn){this.fn=fn;}
            observe(){this.fn();}
            disconnect(){calls.push('disconnect');}
        }
    });
    vm.runInContext(fs.readFileSync(path.join(WALK,'fishing-game.js'),'utf8'),ctx);
    const game=ctx.FishingGame;
    const open=()=>game.open({weather:'sunny',onClose:()=>calls.push('closed')});
    return {open,game,exit,frames,listeners,calls,tick(){frames.shift()();frames.shift()();}};
}
test('Рыбалка: при немедленном выходе поздний кадр не заменяет следующую сессию',async()=>{
    const s=fishingHarness('context');
    const first=s.open();
    s.exit.onclick();s.exit.onclick();s.tick();
    const second=s.open();
    await first;
    assert.equal(s.game.open_,true);
    assert.deepEqual(s.calls,['removed','closed']);
    s.exit.onclick();s.tick();await second;
    assert.equal(s.game.open_,false);
    assert.equal(s.listeners.size,0);
});
for(const failure of ['context','land'])test('Рыбалка: выход и повторный вход при сбое '+failure,async()=>{
    const s=fishingHarness(failure);
    for(let i=1;i<=2;i++){
        const pending=s.open();
        s.tick();
        await assert.rejects(pending,new RegExp(failure));
        assert.equal(s.game.open_,false);
        assert.equal(s.listeners.size,0);
        for(const event of ['renderer','removed','closed','dispose','loss'])
            assert.equal(s.calls.filter(c=>c===event).length,i,event);
        if(failure==='land')for(const event of ['resize','world','disconnect'])
            assert.equal(s.calls.filter(c=>c===event).length,i,event);
    }
});
test('Снасти Eco: меньше мешей, сохранены изгиб, точка лески и вращение катушки',()=>{
    const ctx=vm.createContext({});
    const tackle=vm.runInContext(fs.readFileSync(path.join(WALK,'fishing-tackle.js'),'utf8')+';FishingTackle',ctx);
    function meshes(root){
        const list=[];root.traverse(o=>{if(o.isMesh)list.push(o);});return list;
    }
    for(const spec of Object.values(tackle.rods)){
        const rod=tackle.makeRod(THREE,spec,true),full=tackle.makeRod(THREE,spec);
        assert.ok(meshes(rod).length<=meshes(full).length/2);
        assert.ok(meshes(rod).every(o=>o.material.isMeshLambertMaterial));
        const direction=new THREE.Vector3(.7,0,1);
        for(const k of [0,.2,.75,1.1]){
            rod.userData.bend(k,direction);full.userData.bend(k,direction);
            assert.ok(rod.userData.tip.distanceTo(full.userData.tip)<1e-6);
        }
        const blank=meshes(rod).find(o=>!o.frustumCulled);
        const version=blank.geometry.attributes.position.version;
        rod.userData.bend(1.1,direction);
        assert.equal(blank.geometry.attributes.position.version,version);
    }
    for(const spec of Object.values(tackle.reels)){
        const reel=tackle.makeReel(THREE,spec,true),full=tackle.makeReel(THREE,spec);
        const knob=r=>r.userData.knob.getWorldPosition(new THREE.Vector3());
        const rest=knob(reel);
        reel.userData.spin(.25);full.userData.spin(.25);
        assert.ok(rest.distanceTo(knob(reel))>.01);
        assert.ok(knob(reel).distanceTo(knob(full))<1e-6);
    }
});

test('Мостки Eco и запасные мостки — два пакета, в воде видны только опоры',()=>{
    const ctx=vm.createContext({});
    const build=vm.runInContext(fs.readFileSync(path.join(WALK,'fishing-game.js'),'utf8')+';simpleFishingPier',ctx);
    for(const eco of [true,false]){
        const scene=new THREE.Scene(),release=build(THREE,scene,.62,1,eco);
        const [boards,posts]=scene.children;
        assert.deepEqual([boards.count,posts.count],[26,6]);
        assert.equal(boards.layers.isEnabled(1),false);
        assert.equal(posts.layers.isEnabled(1),true);
        assert.equal(boards.castShadow,!eco);
        const matrix=new THREE.Matrix4();
        boards.getMatrixAt(0,matrix);
        assert.ok(Math.abs(matrix.elements[13]+.025-.62)<1e-6);
        let freed=0;
        for(const obj of [boards,posts,posts.material])obj.addEventListener('dispose',()=>freed++);
        release();assert.equal(freed,3);
    }
});
test('Повторный вход берёт только свободную модель с совпадающей внешностью',()=>{
    let time=0;
    const ctx=vm.createContext({performance:{now:()=>time}});
    const slot=vm.runInContext(fs.readFileSync(path.join(WALK,'fishing-game.js'),'utf8')+';fishingAnglerSlot()',ctx);
    const a={body:new THREE.Group()};
    slot.put('red',a);assert.equal(slot.take('blue'),null);
    slot.put('red',a);assert.equal(slot.take('red'),a);assert.equal(slot.take('red'),null);
    slot.put('red',a);new THREE.Scene().add(a.body);assert.equal(slot.take('red'),null);
    a.body.removeFromParent();slot.put('red',a);time+=30001;assert.equal(slot.take('red'),null);
    ctx.WeakRef=undefined;slot.put('red',a);assert.equal(slot.take('red'),null);
});
