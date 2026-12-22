'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context:c,THREE:T}=require('../tools/actor-harness');
for(const script of ['collision','object-acts'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/'+script+'.js'),'utf8'),c);
const vec=(...p)=>new T.Vector3(...p);
const noop=()=>{};

async function room(id,model='mark',rotation=0,occupant){
    const events=[],messages=[],button={};
    let target,meal=1,menu;
    c.performance=performance;c.placeWalkPopup=noop;c.CustomEvent=class{constructor(t,{detail}){this.detail=detail;}};
    c.window={dispatchEvent:e=>events.push(e.detail)};
    c.document.body.append=node=>{menu=node;};
    c.document.createElement=()=>({style:{},dataset:{},children:[],append(...items){this.children.push(...items);},
        querySelector:s=>s==='button'?button:{style:{}},remove:noop});
    const actor=await c.loadForestActor('resident',1.76,model),scene=new T.Scene(),resident=actor.body;
    const size=id==='GothicBed_01'?vec(1.48,.44,2):vec(.52,.45,.52);
    const obj=new T.Mesh(new T.BoxGeometry(...size.toArray()),new T.MeshBasicMaterial());
    const item={id,x:4,z:-6,y:2,rot:rotation,obj,size},items=[item];
    obj.rotation.y=rotation;obj.position.set(item.x,item.y+size.y/2,item.z);scene.add(obj,resident);
    resident.position.copy(obj.localToWorld(vec(0,-size.y/2,3)));
    const collision=c.createCollision();
    collision.add((x,z,X,Z,out)=>out.push({x:item.x,z:item.z,rot:rotation,hw:size.x*.45,hd:size.z*.45,tag:'furniture'}));
    const earth={snack:()=>meal?'bilberry':null,family:{cooked:{},fishUsed:{}},quantity:id=>id==='bilberry'?meal:0,satiety:()=>75,useFood:()=>!!meal--};
    const acts=c.createObjectActs(T,{scene,resident,person:actor,collision,occupant,furniture:{items,pick:()=>item},earth,hero:()=>model,
        walkTo:p=>target=p,currentTarget:()=>target,message:m=>messages.push(m),react:noop});
    function start(label,approach=true){
        acts.tap(null,null,{clientX:10,clientY:10});
        const b=menu.children.find(o=>o.children.includes(label));
        assert.ok(b,'menu must offer '+label);
        b.onclick({stopPropagation:noop});
        if(approach&&target)resident.position.set(target.x,item.y,target.z);
    }
    function tick(n=1,hz=60){
        while(n--){
            acts.update(1/hz);
            if(!acts.pose(1/hz))actor.play('idle',24,1/hz);
        }
    }
    return {scene,resident,actor,collision,item,items,earth,events,acts,tick,start,messages,button,meals:()=>meal,get target(){return target;},
        joint:k=>actor.joints[k].getWorldPosition(vec())};
}

test('A chair can receive its owner, a wall behind the approach blocks that same chair',async()=>{
    const r=await room('dining_chair_02');
    r.start('Сесть');
    r.collision.add((x,z,X,Z,out)=>out.push({x:r.item.x,z:r.item.z+.34,rot:0,hw:1,hd:.04,wall:'w'}));
    r.tick(90);
    assert.equal(r.acts.busy,false);
    assert.equal(r.events.length,0);
});

test('Getting up halfway through sitting returns via the same arc, without snapping',async()=>{
    const r=await room('dining_chair_02','lina',1.1);
    r.start('Сесть');
    const base=r.resident.position.clone();
    r.tick(31);
    const h=r.joint('head'),p=r.resident.position.clone();
    r.button.onclick();r.tick();
    assert.ok(h.distanceTo(r.joint('head'))<.075,'head displacement on interrupt');
    assert.ok(p.distanceTo(r.resident.position)<.045,'body displacement on interrupt');
    r.tick(75);
    assert.equal(r.acts.busy,false);
    assert.ok(r.resident.position.distanceTo(base)<.003);
    assert.deepEqual(r.events.map(e=>e.phase),['start','end']);
});

test('The quilt rolls up only after the legs are on the mattress and leaves with the sleeper',async()=>{
    const r=await room('GothicBed_01','elina',.7);
    r.start('Поспать');r.tick(66);
    const cover=()=>r.scene.getObjectByName('bed-quilt');
    const lids=[];
    r.actor.body.traverse(mesh=>{
        for(const key of ['Blink.L','Blink.R']){
            const i=mesh.morphTargetDictionary?.[key];
            if(i!=null)lids.push(()=>mesh.morphTargetInfluences[i]);
        }
    });
    assert.ok(lids.length>=2);
    assert.ok(!cover()?.visible);
    r.tick(100);
    assert.ok(cover()?.visible);
    assert.ok(lids.every(weight=>weight()>.99),'sleeping with open eyes');
    const box=new T.Box3().setFromObject(cover());
    assert.ok(box.max.y>r.joint('hips').y);
    assert.ok(box.max.y<r.joint('hips').y+.36);
    r.acts.wake();r.tick(140);
    for(let i=0;i<20&&lids.some(weight=>weight()>.05);i++)r.tick();
    assert.ok(lids.every(weight=>weight()<.05),'eyes still closed after wake');
    assert.ok(!cover());
});

for(const [kind,model,prop,caption] of [
    ['kitchen_sink','elina','sip','Попить воды'],['fridge_retro','mark','bite','Перекусить']
]){
    test(model+' brings '+prop+' to the mouth, holding it with the right hand',async()=>{
        const r=await room(kind,model,.63);
        r.start(caption);
        let close=Infinity,far=0,held=0,wrist;
        // Opening the fridge and retrieving the plate adds about five seconds at 60 Hz.
        const frames=190+(prop==="bite"?5*60:0);
        for(let i=0;i<frames;i++){
            r.tick();
            const hand=r.joint('handr');
            if(wrist)assert.ok(wrist.distanceTo(hand)<.07,model+' hand jumped at '+i);
            wrist=hand;
            if(prop==='bite'&&i>60){
                const direction=f=>r.joint(f+'3l').sub(r.joint(f+'1l'));
                const spread=direction('index').angleTo(direction('pinky'));
                assert.ok(spread<.4,'unused hand fingers spread at '+i);
            }
            const o=r.scene.getObjectByName(prop);
            if(!o?.visible)continue;
            const delta=o.position.distanceTo(r.joint('head'));
            close=Math.min(close,delta);far=Math.max(far,delta);
            const grip=r.actor.grip.r.point(vec());
            assert.ok(grip.distanceTo(o.position)<.004,'palm and object separated');
            held++;
        }
        assert.ok(held>50&&far-close>.09&&close<.225,'hand-to-mouth cycle '+[held,far,close]);
        r.tick(250);
        assert.equal(r.meals(),prop==='bite'?0:1);
        assert.ok(!r.scene.getObjectByName(prop));
        assert.equal(r.acts.busy,false);
    });
}

test('Replacing furniture or interrupting a meal never consumes food',async()=>{
    const r=await room('fridge_retro');
    r.start('Перекусить');r.tick(95);
    r.item.x+=5;
    r.tick(290);
    assert.equal(r.meals(),1);
    assert.ok(!r.scene.getObjectByName('bite'));
    assert.ok(!r.acts.busy);
});

test('Sitting down and getting up at 60 Hz keeps every adult and child above ground without jumps',async()=>{
    for(const model of ['resident','mark','lina','ilya','elina']){
        const r=await room('dining_chair_02',model,.3);
        r.start('Сесть');
        let previous;
        for(let i=0;i<210;i++){
            if(i===130)r.button.onclick();
            r.tick();
            const head=r.joint('head'),ankle=r.joint('footr').y-r.item.y;
            if(previous&&i>3)assert.ok(head.distanceTo(previous)<.055,model+' head jumped at '+i);
            assert.ok(ankle>.035,model+' foot sank at '+i);
            if(i===90){
                assert.ok(ankle<(model==='elina'?.25:.12),model+' foot above seat support');
                assert.ok(head.y-r.item.y<(model==='elina'?1:1.35),model+' did not sit');
            }
            previous=head;
        }
        assert.equal(r.acts.busy,false);
    }
});

test('An appliance menu cannot be used across walls, on another floor or after the item moved',async()=>{
    const r=await room('fridge_retro');
    const snapshot={id:r.item.id,x:r.item.x,y:r.item.y,z:r.item.z};
    r.resident.position.set(snapshot.x,snapshot.y,snapshot.z+1);
    assert.equal(r.acts.canReach(snapshot),true);
    assert.equal(r.acts.canReach({...snapshot,y:snapshot.y+3}),false);
    r.item.z-=.33;
    assert.equal(r.acts.canReach(snapshot),false);
    r.item.z=snapshot.z;
    r.collision.add((x,z,X,Z,out)=>out.push({x:r.item.x,z:r.item.z+.34,rot:0,hw:1,hd:.04,wall:'w'}));
    assert.equal(r.acts.canReach(snapshot),false);
});

test('Cancelling a household approach clears its own destination, even before sitting',async()=>{
    const r=await room('bath_toilet');
    const care=r.acts.care('toilet');
    assert.ok(care);
    care();
    assert.ok(r.target&&r.acts.busy&&!r.acts.acting);
    r.acts.cancel();
    assert.equal(r.target,null);
    assert.ok(!r.acts.busy);
    r.tick(60);assert.equal(r.events.length,0);
});

test('Care actions report completion only after the full animation and return to the same floor',async()=>{
    for(const [id,kind,label] of [['bath_tub','bath','Принять ванну'],['bath_toilet','toilet','Сходить в туалет'],
        ['kitchen_sink','wash','Помыть руки']]){
        const r=await room(id,'mark',.36);
        r.start(label);
        const base=r.resident.position.clone();
        r.tick(84);
        assert.equal(r.events[0].act,kind);
        assert.equal(r.events[0].phase,'start');
        const head=r.joint('head');
        r.button.onclick();r.tick();
        assert.ok(head.distanceTo(r.joint('head'))<.075,kind+' snaps on cancel');
        r.tick(70);
        assert.equal(r.events.at(-1).completed,false);
        assert.ok(!r.acts.busy&&r.resident.position.distanceTo(base)<.001);
        r.start(label);r.tick(675);
        assert.equal(r.events.at(-1).completed,true);
        assert.equal(r.events.filter(e=>e.phase==='end').length,2);
        assert.ok(!r.acts.busy&&r.resident.position.distanceTo(base)<.001);
    }
});

test('Деревянный стул. Пять жителей садятся в четырёх направлениях и встают при 15, 30 и 60 Гц',async()=>{
    for(const model of ['resident','mark','lina','ilya','elina']){
        for(const angle of [0,Math.PI/2,Math.PI,-Math.PI/2]){
            const r=await room('WoodenChair_01',model,angle);
            const poses=[];
            for(const hz of [15,30,60]){
                r.start('Сесть');r.tick(2*hz,hz);
                assert.ok(r.acts.acting,model);
                const seat=r.resident.position;
                assert.ok(Math.hypot(seat.x-r.item.x,seat.z-r.item.z)<.04);
                const hip=r.joint('thighr'),ankle=r.joint('footr');
                assert.ok(hip.y-r.item.y>.49&&hip.y-r.item.y<.61,model+' seat height');
                assert.ok(ankle.y>r.item.y+.03,model+' ankle under floor');
                if(poses.length)assert.ok(hip.distanceTo(poses[0])<.035,model+' hip drift');
                poses.push(hip);
                r.button.onclick();r.tick(hz+2,hz);
                assert.equal(r.acts.busy,false);
                assert.ok(r.collision.free(seat.x,seat.z));
            }
        }
    }
});

test('Чужое место и изменившийся стул не удерживают команду посадки',async()=>{
    let who='Марк';
    const r=await room('WoodenChair_01','mark',0,()=>who);
    r.start('Сесть',false);
    assert.equal(r.acts.busy,false);
    assert.match(r.messages.at(-1),/Марк/);
    who='';
    r.start('Сесть',false);
    assert.ok(r.target);
    r.item.x+=.3; // movement by another player
    r.tick();
    assert.equal(r.target,null);assert.equal(r.acts.busy,false);
    assert.equal(r.events.length,0);
    r.item.x-=.3;
    r.start('Сесть',false);who='Лина';r.tick();
    assert.equal(r.target,null);assert.equal(r.acts.busy,false);
    assert.equal(r.events.length,0);
});

test('Один обход, полная блокировка, отмена и свободный выход с другой стороны',async()=>{
    const r=await room('WoodenChair_01');
    const blocks=[];
    r.collision.add((x,z,X,Z,out)=>out.push(...blocks));
    r.start('Сесть',false);
    const first=r.target;
    blocks.push({...first,r:.1});r.tick();
    assert.ok(r.target&&r.target!==first);
    r.acts.cancel();r.tick();
    assert.equal(r.target,null);assert.equal(r.acts.busy,false);
    const circle=(x,z)=>({x:r.item.x+x,z:r.item.z+z,r:.1});
    blocks.push(circle(-.58,0),circle(.58,0));
    r.start('Сесть',false);
    assert.equal(r.acts.busy,false);
    assert.match(r.messages.at(-1),/тесно/);
    blocks.length=0;
    r.start('Сесть');r.tick(96);
    blocks.push({...first,r:.1});
    r.acts.wake();r.tick(74);
    const p=r.resident.position;
    assert.equal(r.acts.busy,false);
    assert.ok(r.collision.free(p.x,p.z));
});

test('Душ и ванна временно меняют одежду, выход восстанавливает исходный вид',async()=>{
    for(const model of ['mark','resident','ilya','lina','elina']){
        const r=await room('shower_cabin',model,.4),original=new Map();
        r.resident.traverse(o=>{if(o.isMesh)original.set(o,o.visible);});
        const restored=()=>{
            for(const [mesh,visible] of original)assert.equal(mesh.visible,visible,model+' '+mesh.name);
            assert.equal(r.resident.getObjectByName('swim-kit').visible,false);
            assert.ok(!r.scene.getObjectByName('shower-stream'));
        };
        r.start('Принять душ');r.tick(60,30);
        const suit=r.resident.getObjectByName('swim-kit');
        assert.ok(suit?.visible&&suit.isSkinnedMesh,model);
        assert.ok([...original].some(([mesh,visible])=>visible&&!mesh.visible));
        assert.ok(Math.abs(r.resident.position.y-r.item.y-.12)<.001);
        assert.ok(r.scene.getObjectByName('shower-stream').visible);
        assert.ok(r.joint('handr').distanceTo(r.joint('head'))<.26,model);
        r.acts.cancel();restored();
        assert.equal(r.events.at(-1).completed,false);
        r.start('Принять душ');r.tick(30,15);
        assert.equal(r.resident.getObjectByName('swim-kit'),suit);
        r.tick(150,15);restored();
        assert.equal(r.events.at(-1).completed,true);
    }
    const bath=await room('bath_tub');
    bath.start('Принять ванну');bath.tick(90);
    assert.ok(bath.resident.getObjectByName('swim-kit')?.visible);
    assert.ok(!bath.scene.getObjectByName('shower-stream'));
    bath.button.onclick();bath.tick(72);
    assert.equal(bath.resident.getObjectByName('swim-kit').visible,false);
    const sink=await room('kitchen_sink');
    sink.start('Помыть руки');sink.tick(90);
    assert.ok(!sink.resident.getObjectByName('swim-kit'));
});

test('У стола стул отодвигают и придвигают, при любом прерывании он возвращается',async()=>{
    const r=await room('dining_chair_02','lina',1.1);
    r.item.size.y=.95;
    const home=r.item.obj.position.clone(),far=()=>r.item.obj.position.distanceTo(home);
    const table={id:'round_wooden_table_01',x:r.item.x+Math.sin(1.1),z:r.item.z+Math.cos(1.1),y:2,rot:0,obj:new T.Group(),size:vec(1.3,.8,1.3)};
    r.items.push(table);
    r.collision.add((x,z,X,Z,out)=>out.push({x:table.x,z:table.z,rot:0,hw:.6,hd:.6,tag:'furniture'}));
    for(const stop of [20,70,400]){
        r.start('Сесть',false);r.resident.position.set(r.target.x,2,r.target.z);
        let most=0,last=r.resident.position.clone();
        for(let i=0;i<stop;i++){
            r.tick();most=Math.max(most,far());
            assert.ok(last.distanceTo(r.resident.position)<.06,'скачок тела');last=r.resident.position.clone();
        }
        assert.ok(most>0,'стул не сдвинулся');
        if(stop===400){assert.ok(most>.29);assert.ok(far()<1e-6,'придвинут вместе с сидящим');}
        r.button.onclick();r.tick(260);
        assert.equal(r.acts.busy,false);assert.ok(far()<1e-6,'стул остался отодвинутым после '+stop);
    }
    r.start('Сесть',false);r.resident.position.set(r.target.x,2,r.target.z);r.tick(60);
    assert.ok(far()>.1);r.acts.cancel();assert.ok(far()<1e-6,'отмена посреди движения');
});

test('Заказ у прилавка: герой садится за свободный столик, платит с первого кусочка, занятый стул пропускает',async()=>{
    const r=await room('dining_chair_02','lina');
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/city-venues.js'),'utf8'),c);
    const table={id:'round_wooden_table_01',x:4,z:-5,y:2,rot:0,obj:new T.Mesh(new T.BoxGeometry(1.3,.8,1.3),new T.MeshBasicMaterial()),size:vec(1.3,.8,1.3)};
    table.obj.position.set(4,2.4,-5);r.scene.add(table.obj);r.items.push(table);
    let paid=0;
    Object.assign(r.earth,{family:{coins:50,cooked:{},fishUsed:{}},mealOffer:()=>({name:'Омлет',price:12,gain:25}),orderMeal:()=>{paid++;return true;}});
    const groups=[{table,seats:[r.item]}];
    r.item.guest='гость';assert.equal(r.acts.eatAtTable(groups,0),false,'на госте не сидят');r.item.guest='';
    assert.equal(r.acts.eatAtTable(groups,0),true);
    r.resident.position.set(r.target.x,2,r.target.z);r.tick(100);
    assert.equal(paid,0);r.acts.cancel();assert.equal(paid,0,'ушёл до еды — деньги целы');
    assert.equal(r.acts.eatAtTable(groups,0),true);
    r.resident.position.set(r.target.x,2,r.target.z);r.tick(240);
    assert.equal(paid,1);
    assert.ok(r.joint('thighl').y-2<.65&&r.joint('thighr').y-2>.5,'ест сидя');
});
