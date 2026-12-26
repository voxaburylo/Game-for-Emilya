'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {context:c,THREE:T,noop}=require('../tools/actor-harness');
const read=name=>fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8');
const key='riverside.walk.pets.v1',day=86400000;
let clock=Date.UTC(2026,11,21,12);
Object.assign(c,{window:c,setTimeout:noop,furnitureBuilds:{},Date:class extends Date{static now(){return clock;}}});
for(const file of ['physics','collision','wildlife','pet-gear','pets'])vm.runInContext(read(file),c,{filename:file});
const solids=read('furniture').match(/function solids\(x0,z0,x1,z1,out\)\{[\s\S]+?\n    \}/)[0];
const pet=(kind='dog',x=0,z=0)=>({kind,x,z,mode:'stay',name:'Кекс',love:37,energy:70,fun:63,food:59});

async function world(data={food:6,pets:[pet()]},env={}){
    const hero=new T.Vector3(0,0,1.4),scene=new T.Scene(),collision=c.createCollision(),items=[];
    let panel,offer,contact=true;
    c.document.createElement=()=>({style:{},dataset:{},setAttribute:noop,querySelector:()=>({}),
        addEventListener(event,fn){if(this.id==='pet-panel'&&event==='click'){panel=this;this.click=fn;}}});
    c.localStorage={getItem:k=>k===key?JSON.stringify(data):null,setItem(k,v){assert.equal(k,key);data=JSON.parse(v);}};
    c.createCompanionInteraction=()=>o=>{
        offer=o;o.wait(()=>false);
        if(contact)o.accept();
        return true;
    };
    const walls=vm.runInNewContext('('+solids+')',{placed:items,kindOf:()=> 'free',parkingIds:[],stairIds:[]});
    collision.add(walls);
    const ps=c.createPets(T,scene,{hero:()=>hero,earth:{revision:1,landscape:new Map(),foundationAt:()=>null},
        floor:()=>0,furniture:{items,steps:()=>env.stairs||[]},collision,message:noop,...env});
    for(let i=0;i<50&&ps.pets.some(p=>!p.anim);i++)await new Promise(setImmediate);
    for(const p of ps.pets)assert.ok(p.anim,'GLB loaded');
    function click(action,p=ps.pets[0]){
        assert.ok(ps.tap({ray:new T.Ray(new T.Vector3(p.x,1,p.z),new T.Vector3(0,-1,0))}));
        assert.match(panel.innerHTML,new RegExp('data-pet="'+action+'"'));
        panel.click({target:{closest:()=>({dataset:{pet:action}})}});
    }
    function run(seconds){
        for(let i=0;i<Math.round(seconds*30);i++){clock+=1000/30;ps.update(1/30,hero);}
    }
    function add(id,x,z,rot=0){
        const mat=()=>new T.MeshStandardMaterial();
        const obj=c.furnitureBuilds[id](T,{wood:mat,paint:mat});
        const size=new T.Box3().setFromObject(obj).getSize(new T.Vector3());
        const item={id,x,z,y:0,rot,obj,size};items.push(item);return item;
    }
    return {ps,p:ps.pets[0],items,add,click,run,hero,collision,get saved(){return data;},
        delay(){contact=false;},accept(){contact=true;offer.accept();},get panel(){return panel;}};
}

test('Old save, contact, interrupted grooming, daily heart cap and a week away',async()=>{
    const w=await world(),{p,click,run}=w;
    assert.equal(p.bond,0);assert.equal(p.love,37);
    for(const act of ['pet','feed','brush','bath','pet','brush']){
        click(act);run(.4);
        if(act==='brush'||act==='bath'){
            const obj=act==='brush'?p.props.brush:p.props.foam;
            assert.ok(obj.visible);run(1.6);assert.ok(!obj.visible);
        }
    }
    assert.equal(p.bond,5);assert.equal(w.saved.food,5);
    const old=w.saved;clock+=day*7;
    const back=await world(old);
    assert.equal(back.p.bond,5);assert.equal(back.p.food,old.pets[0].food);
    assert.equal(back.p.fun,old.pets[0].fun);assert.equal(back.p.name,'Кекс');
    back.click('bath');assert.equal(back.p.bond,6);
    back.delay();back.click('brush');back.click('follow');back.accept();assert.equal(back.p.bond,6);
    for(let i=0;i<5;i++){clock+=day;for(let j=0;j<5;j++)back.click('pet');}
    assert.equal(back.p.bond,25);
});

test('Both rigs learn three pictured poses, interruption costs no progress',async()=>{
    for(const kind of ['dog','cat']){
        const w=await world({pets:[pet(kind)]});
        const {p,click,run}=w;
        click('paw');run(.4);click('follow');run(.1);assert.equal(p.skills.paw,0);
        for(const act of ['sit','paw','down']){
            for(let i=0;i<4;i++){
                click(act);run(1);
                assert.equal(p.anim.name,kind==='cat'?(act==='down'?'CatRest':'Lick'):{sit:'Sit',paw:'Shake',down:'Sleep'}[act]);
                if(act==='paw'&&kind==='cat')assert.equal(p.anim.current.time,3.5);
                run(2);assert.equal(p.skills[act],Math.min(3,i+1));
            }
        }
        const back=await world(w.saved);assert.deepEqual({...back.p.skills},{sit:3,down:3,paw:3,fetch:0});
        back.click('close');assert.equal(back.panel.hidden,true);
        assert.equal((back.panel.innerHTML.match(/class="filled"/g)||[]).length,9);
    }
});

test('Ball play and fetch differ, only a return to the moving hero completes fetch',async()=>{
    const {p,hero,run,click,collision}=await world();
    click('play');run(5);assert.equal(p.bond,1);assert.equal(p.skills.fetch,0);
    click('fetch');run(.33);assert.equal(p.game.phase,'throw');assert.equal(p.skills.fetch,0);
    click('follow');assert.ok(!p.props.ball.visible);run(4);assert.equal(p.skills.fetch,0);
    for(let i=1;i<=3;i++){
        click('fetch');
        for(let j=0;j<80&&p.game?.phase!=='return';j++)run(.1);
        assert.equal(p.game.phase,'return');assert.equal(p.skills.fetch,i-1);
        hero.x+=.86;run(5);assert.equal(p.skills.fetch,i);assert.equal(p.props.ball.visible,false);
    }
    collision.free=()=>false;
    click('fetch');run(.1);assert.ok(!p.game);assert.equal(p.bond,4);
});

test('Leash follows, is reusable and releases on transport or a blocked path',async()=>{
    const {p,hero,run,click,collision}=await world();
    run(.2);click('leash');run(.5);
    const rope=p.props.leash;assert.ok(rope.visible);
    for(let i=0;i<50;i++){hero.x+=.15;run(.1);}
    assert.ok(Math.hypot(p.x-hero.x,p.z-hero.z)<1.5&&p.leashed);
    click('leash');assert.equal(rope.visible,false);
    click('leash');run(.1);assert.equal(rope,p.props.leash);
    const clear=collision.clearReach;collision.clearReach=()=>false;run(.1);assert.ok(!p.leashed);
    collision.clearReach=clear;click('leash');run(.2);hero.z+=15;run(.1);assert.ok(!rope.visible);
});

test('Rotated kennel has a real entrance, one sleeper per bed, removal wakes them',async()=>{
    const {p,ps,add,items,click,run,collision}=await world({pets:[pet('dog',2),pet('cat',-2)]});
    const cat=ps.pets[1],kennel=add('pet_kennel',0,0,Math.PI/2);
    assert.equal(collision.free(.49,0,.2),true);assert.equal(collision.free(.49,0,.26),false);
    assert.equal(collision.free(-.49,0,.2),false);
    click('kennel');click('kennel',cat);assert.ok(!cat.rest);
    add('pet_bed',-1,1);click('bed',cat);run(7);
    for(const q of ps.pets){
        assert.equal(q.doing,'sleep');assert.ok(Math.abs(q.model.position.y-.1)<.001);
        assert.ok(Math.hypot(q.rest.x-q.x,q.rest.z-q.z)<.05);
    }
    assert.ok(cat.anim.head.getWorldPosition(new T.Vector3()).y<.27);
    assert.equal(p.anim.name,'Sleep');assert.equal(p.rest.item,kennel);
    items.shift();run(.3);assert.ok(!p.rest);assert.notEqual(p.doing,'sleep');
    items[0].z+=1;run(.3);assert.ok(!cat.rest);
});

test('An obstructed bed never awards sleep at a partial route endpoint',async()=>{
    const {p,add,click,run,collision}=await world();
    add('pet_bed',3,0);collision.route=()=>[{x:.45,z:0}];
    click('bed');run(2);assert.ok(!p.rest);assert.notEqual(p.doing,'sleep');
});

test('A real hand must arrive for grooming, clipping on and throwing the ball',async()=>{
    // Fresh VM for the complete approach/contact implementation.
    for(const name of ['person-look','elina-look','tools','interaction-motion','object-acts','animal-care']){
        vm.runInContext(read(name),c,{filename:name});
    }
    Object.assign(c,{performance,CustomEvent:class{},dispatchEvent:noop,
        Image:class{set src(_){this.height=1;queueMicrotask(()=>this.onload());}}});
    const person=await c.loadForestActor('resident',1.7,'mark',null);
    const scene=new T.Scene(),resident=person.body,collision=c.createCollision();
    scene.add(resident);
    let target,click;
    c.document.createElement=()=>({style:{},dataset:{},setAttribute:noop,querySelector:()=>({style:{}}),
        addEventListener(event,fn){if(this.id==='pet-panel'&&event==='click')click=fn;}});
    c.localStorage={getItem:()=>JSON.stringify({pets:[pet('dog',0,-1.5)]}),setItem:noop};
    const env={scene,person,resident,walkTo:p=>target=p,currentTarget:()=>target,collision,
        hero:()=>resident.position,floor:()=>0,earth:{revision:1,landscape:new Map(),foundationAt:()=>1},
        furniture:{items:[]},message:noop,react:noop};
    const acts=c.createObjectActs(T,env),ps=c.createPets(T,scene,{...env,acts}),p=ps.pets[0];
    for(let i=0;i<50&&!p.anim;i++)await new Promise(setImmediate);
    assert.ok(p.anim);
    function tick(n){
        for(let j=0;j<n;j++){
            clock+=1000/30;ps.update(1/30,resident.position);
            acts.update(1/30);if(!acts.pose(1/30))person.play('idle',24,1/30);
        }
    }
    function order(action){
        ps.tap({ray:new T.Ray(new T.Vector3(p.x,1,p.z),new T.Vector3(0,-1,0))});
        click({target:{closest:()=>({dataset:{pet:action}})}});
        resident.position.set(target.x,0,target.z);
    }
    order('brush');tick(20);acts.cancel();tick(20);assert.equal(p.bond,0);
    order('bath');tick(38);assert.ok(p.props.foam.visible);assert.equal(p.bond,1);tick(55);
    order('leash');tick(80);assert.ok(p.leashed&&p.props.leash.visible);
    order('fetch');tick(36);assert.equal(p.skills.fetch,0);assert.equal(p.leashed,false);
    tick(200);assert.equal(p.skills.fetch,1);
});

test('Follow exits through a diagonal kennel door even with the hero behind it',async()=>{
    const {p,hero,click,run,add}=await world({pets:[pet('dog',1.8,1.8)]});
    add('pet_kennel',0,0,Math.PI/4);click('kennel');run(7);
    assert.equal(p.doing,'sleep');
    hero.set(-2,0,-2);click('follow');run(10);
    assert.ok(Math.hypot(p.x-hero.x,p.z-hero.z)<1.65);
});

test('Sick pet: a doctor picture instead of grey tricks, tapping it calls the ambulance',async()=>{
    const w=await world({pets:[{...pet(),sick:true}]});let calls=0;
    c.cityServices={clinic:{callAmbulance(){calls++;}}};
    w.click('doctor');
    assert.equal(calls,1);assert.ok(w.panel.hidden);
    assert.doesNotMatch(w.panel.innerHTML,/data-pet="paw"|Лежанка та будка/);
    c.Pets.cure(w.p.id);w.click('sit');assert.doesNotMatch(w.panel.innerHTML,/data-pet="doctor"/);
    delete c.cityServices;
});

test('Care and wait have different pictures, a waiting pet can be sent home, moods fit cats too',async()=>{
    const w=await world({pets:[pet('cat')]});w.click('home');
    w.p.mode='stay';w.click('home');assert.equal(w.p.mode,'home');
    w.p.mode='follow';w.ps.tap({ray:new T.Ray(new T.Vector3(w.p.x,1,w.p.z),new T.Vector3(0,-1,0))});
    const pic=k=>w.panel.innerHTML.match(new RegExp('data-pet="'+k+'"[\\s\\S]*?src="([^"]+)"'))[1];
    assert.notEqual(pic('pet'),pic('stay'));
    assert.doesNotMatch(w.panel.innerHTML,/Доволен|Счастлив|ленивый|игривый|любопытный/);
});

test('Buying a pet can be cancelled with a cross and the price is on the button',()=>{
    const src=read('pets');
    assert.match(src,/class="no"/);assert.match(src,/querySelector\('\.no'\)\.onclick=\(\)=>nameDlg\.close\(\)/);
    assert.match(src,/\},K\.price\);/);
});

const house={revision:1,landscape:new Map([['0,1',{type:'foundation'}]]),foundationAt:(x,z)=>z>.05?{deck:0}:null};
const homePet=(kind,x=0,z=0)=>({...pet(kind,x,z),mode:'home',character:'playful',food:90,energy:95,fun:90});
function bowl(w,x=0,z=1){
    const obj=new T.Group();w.items.push({obj,id:'pet_bowl',x:x+.06,z,rot:0});return obj;
}

test('У порожньої миски просить їжу, після наповнення нахиляється і зберігає залишок',async()=>{
    for(const kind of ['cat','dog']){
        const w=await world({food:5,pets:[{...homePet(kind),food:12}]});
        const {p,click,run,ps}=w;bowl(w);
        p.think=0;run(2);
        assert.equal(p.doing,'beg');assert.equal(p.badgeText,'🍖');
        assert.ok(Math.abs(p.z-.62)<.03);
        click('feed');run(3);
        assert.equal(p.doing,'eat');assert.equal(p.anim.name,'Idle');
        const mouth=p.anim.mouth.getWorldPosition(new T.Vector3());
        assert.ok(Math.abs(mouth.z-1)<.07&&mouth.y<.115&&mouth.y>.025,JSON.stringify(mouth));
        ps.save();assert.equal(w.saved.food,4);assert.equal(w.saved.bowlFood,2);
        const restored=await world(w.saved);
        assert.equal(restored.p.name,'Кекс');assert.equal(restored.p.kind,kind);
        restored.ps.save();assert.equal(restored.saved.bowlFood,2);
    }
});

test('Кіт кладе голову на лапи, собака стежить за людиною і виляє хвостом сидячи',async()=>{
    const w=await world({pets:[pet('dog'),pet('cat',1)]});
    const {p,hero,run}=w,cat=w.ps.pets[1];cat.energy=5;
    run(2);
    assert.equal(cat.doing,'sleep');
    assert.ok(cat.anim.mouth.getWorldPosition(new T.Vector3()).y<.08);
    const tail=p.model.getObjectByName('tail_1_jnt7'),base=tail.quaternion.clone();
    const head=p.anim.head.getWorldQuaternion(new T.Quaternion());
    hero.x=1.5;run(.2);
    assert.ok(base.angleTo(tail.quaternion)>.05);
    assert.ok(head.angleTo(p.anim.head.getWorldQuaternion(new T.Quaternion()))>.2);
});

test('Господар повернувся — зустріч збоку від дверей, без стрибка кута',async()=>{
    const w=await world({pets:[homePet('dog',0,3)]},{earth:house});
    w.items.push({id:'door_oak_panel',obj:new T.Group(),x:0,z:0});
    w.p.until=Infinity;w.hero.z=-.1;w.run(.1);w.hero.z=.2;
    for(let i=0;i<100;i++){
        const angle=w.p.model.rotation.y;
        w.run(1/30);
        assert.ok(Math.abs(w.p.model.rotation.y-angle)<.201);
    }
    assert.equal(w.p.doing,'greet');assert.equal(w.p.badgeText,'❤️');
    assert.ok(Math.abs(w.p.x)>.44&&w.p.z>.55);
});

test('Під дощем біжить під дах, чекає завершення дощу та звільняє будку',async()=>{
    let wet=true;
    const env={earth:house,raining:()=>wet,covered:(x,z)=>z>.5};
    const w=await world({pets:[homePet('dog',0,-2)]},env);
    w.run(3);assert.equal(w.p.doing,'shelter');assert.ok(w.p.z>.5);assert.equal(w.p.badgeText,'🏠');
    const q=await world({pets:[homePet('cat',0,2)]},{raining:()=>wet});
    q.add('pet_kennel',0,0);q.run(6);assert.equal(q.p.doing,'shelter');assert.ok(q.p.rest.rain);
    wet=false;q.run(.1);assert.ok(!q.p.rest);assert.notEqual(q.p.badgeText,'🏠');
});

test('Запрошення до гри змінюється на трюк, без втручання у ручну гру',async()=>{
    const w=await world({pets:[{...homePet('cat'),fun:2}]});
    w.p.think=0;w.run(1);assert.equal(w.p.doing,'invite');assert.equal(w.p.badgeText,'🎾');
    w.run(2);assert.equal(w.p.doing,'trick');assert.ok(w.p.fun>10);
});

test('Прохід повз меблі крізь вузькі двері, опора на сходах і недосяжна миска',async()=>{
    const stairs=[{x:0,y:0,z:0,treads:4,run:1.2,treadWidth:.9,rise:.64}];
    const w=await world({bowlFood:2,pets:[{...homePet('dog',1,-2),food:10}]},{stairs,floor:(x,z)=>z>.6?.64:0});
    bowl(w,0,2);w.p.think=0;
    w.items.push({id:'sofa',size:{x:.65,y:.6,z:.7},x:.9,z:-1.2});
    w.collision.add((a,b,c,d,out)=>{for(const s of [-1,1])out.push({x:1.32*s,z:0,hw:1,hd:.1,wall:true});});
    const touched=new Set();
    for(let i=0;i<240;i++){
        w.run(1/30);const {x,y,z}=w.p;
        assert.ok(w.collision.free(x,z,.199),[x,z].join(','));
        if(Math.abs(x)<.44&&Math.abs(z)<.59){
            const index=1+Math.floor((z+.6)/.3);touched.add(index);
            assert.ok(Math.abs(y-index*.16)<.001);
        }
    }
    assert.equal(touched.size,4);assert.equal(w.p.doing,'eat');
    const q=await world({bowlFood:1,pets:[{...homePet('cat'),food:10}]});
    q.collision.add((a,b,c,d,out)=>out.push({x:0,z:.5,hw:20,hd:.05,wall:true}));
    bowl(q);q.run(5);q.ps.save();assert.equal(q.saved.bowlFood,1);assert.ok(q.p.z<.5);
});

test('Крок та біг на підлозі — опорна лапа тримає місце, модель не тоне',async()=>{
    for(const kind of ['cat','dog'])for(const fast of [false,true]){
        const w=await world({pets:[{...homePet(kind),food:12}],bowlFood:1},{earth:house});
        bowl(w,0,fast?8:3);w.p.think=0;
        const foot=w.p.model.getObjectByName(kind==='cat'?'handL_29':'L_hand_jnt108');
        let prev,planted=0;
        for(let i=0;i<48;i++){
            w.run(1/30);if(i<10)continue;
            const pos=foot.getWorldPosition(new T.Vector3());
            if(prev&&pos.y<.041&&Math.abs(pos.z-prev.z)<.001)planted++;
            prev=pos;
            if(i%8===0){
                w.p.model.updateMatrixWorld(true);
                const min=new T.Box3().setFromObject(w.p.anim.turn,true).min.y;
                assert.ok(min>-.007,kind+' '+min);
            }
        }
        assert.equal(w.p.anim.name,fast?'Trot':'Walk');
        assert.ok(planted>=2,kind+' '+w.p.anim.name+' '+planted);
    }
});

test('Сидячи спираються на підлогу і пальцями, і задніми лапами',async()=>{
    const w=await world({pets:[pet('cat'),pet('dog',1)]});w.run(2);
    for(const q of w.ps.pets){
        q.model.updateMatrixWorld(true);
        const low=new T.Box3().setFromObject(q.anim.turn,true).min.y;
        assert.ok(low>=-.00001&&low<.001,q.kind+' '+low);
    }
});
