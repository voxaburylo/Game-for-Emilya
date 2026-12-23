'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const T=require('../walk/three.min.js');
const {load,WALK}=require('../tools/harness');
const {ctx,field,plan,riverLevel}=load();
for(const file of ['forest-models','forest-camp','collision']){
    vm.runInContext(fs.readFileSync(path.join(WALK,file+'.js'),'utf8'),ctx);
}
const {places,secrets,deckAt,clearing,angle,meal}=ctx.ForestCamp;

test('Стежка та сім схованок залишаються за межами міста, садиб і траси',()=>{
    for(const [x,z] of [...Object.values(places),...Array.from({length:7},(_,d)=>secrets(d).den)]){
        assert.ok(!plan.clear(x,z)&&!field.home(x,z)&&!ctx.estatePadAt(x,z,4)&&!ctx.raceTrackClear(x,z,3));
        assert.ok(!field.propAt(Math.round(x),Math.round(z)));
    }
    assert.equal(clearing(-4,36),false);
    assert.equal(clearing(-105,-222),false);
    for(const k of ['tent','fire','seat'])assert.ok(clearing(...places[k]));
});
test('Зміна доби переносить кожну таємницю, місця різні, у межах дня все відтворюється',()=>{
    for(let day=0;day<35;day++){
        const a=secrets(day),b=secrets(day+1);
        assert.deepEqual(a,secrets(day));
        assert.equal(new Set(Object.values(a).map(String)).size,3);
        for(const k in a){
            assert.notDeepEqual(a[k],b[k]);
            assert.ok(field.height(...a[k])>riverLevel+.5);
        }
    }
});
test('Місток над водою без високої сходинки на обох берегах',()=>{
    const [x,z]=places.bridge;
    assert.ok(field.height(x,z)<riverLevel);
    let prev;
    for(let i=-32;i<=32;i++){
        const a=x+i*.1*Math.cos(angle),b=z+i*.1*Math.sin(angle);
        const floor=Math.max(field.height(a,b),deckAt(a,b)??-Infinity);
        assert.ok(floor>riverLevel+.2);
        if(i>-32)assert.ok(Math.abs(prev-floor)<.22,i+' '+prev+' '+floor);
        prev=floor;
    }
    assert.ok(ctx.ForestCamp.underBridge(x,z));
    assert.ok(!ctx.ForestCamp.underBridge(x,z+2));
    assert.equal(deckAt(x,z+2),undefined);
    assert.equal(deckAt(-4,36),undefined);
});
test('Багаття приймає тільки рибу й лисички та пропонує готову порцію',()=>{
    const recipes={jamCooked:{},mushroomCooked:{},perchCooked:{fish:true}};
    const stock={jamCooked:1,perchCooked:1};
    const inv={quantity:id=>stock[id],canCook:id=>id!=='perchCooked'};
    assert.equal(meal(inv,recipes).raw,'mushroomCooked');
    assert.equal(meal(inv,recipes).ready,'perchCooked');
    inv.canCook=()=>false;stock.perchCooked=0;
    assert.equal(meal(inv,recipes).raw,undefined);
    assert.equal(meal(inv,recipes).ready,undefined);
});

function visit(more={}){
    let panel,job,portions=0,woke=0,goal;
    class Element{
        constructor(){this.children=[];}
        setAttribute(k,v){this[k]=v;}
        append(...a){this.children.push(...a);}
        replaceChildren(...a){this.children=a;}
        showModal(){panel=this.children[1].children;}
        close(){panel=null;}
        getContext(){return {createRadialGradient:()=>({addColorStop(){}}),fillRect(){}};}
    }
    ctx.document={createElement:()=>new Element(),body:new Element()};
    ctx.Image=Element;
    ctx.kitchenRecipes={perchCooked:{fish:true}};
    const scene=new T.Scene(),resident=new T.Group(),collision=ctx.createCollision();
    const weather={total:1100,night:true};
    const camp=ctx.createForestCamp(T,{scene,resident,collision,weather,ground:field.height,texture:async()=>null,
        acts:{perform(k,o){job={k,...o};this.busy=true;this.soundKind=k;},wake(){this.busy=false;woke++;}},earth:{canCook:()=>true,quantity:()=>0,cook(){portions++;return true;},...more.earth},forage:more.forage,
        guide(q){goal=q;},blocked:()=>false,hero:()=>'resident',stop(){},message(){},react(){}});
    function step(){camp.update(1/30,1);scene.updateMatrixWorld(true);}
    function walk(x,z){resident.position.set(x,field.height(x,z),z);step();}
    function tap(id,label){
        const obj=scene.getObjectByName('forest-'+id);
        const ray=new T.Raycaster(obj.position.clone().add(new T.Vector3(0,3,0)),new T.Vector3(0,-1,0));
        assert.ok(camp.tap(ray,null,()=>true),id);
        const button=panel.find(b=>b['aria-label']===label);
        assert.ok(button,label);button.onclick();step();
    }
    return {scene,collision,weather,camp,step,walk,tap,get goal(){return goal;},get woke(){return woke;},get job(){return job;},get panel(){return panel;},get portions(){return portions;}};
}

test('Спорядження не завантажується вдома, не дублюється і не залишає невидимих перешкод',()=>{
    const game=visit(),{walk,tap,camp,scene,collision}=game;
    walk(-4,36);assert.equal(scene.children.length,0);
    walk(-193,-86);
    game.weather.night=false;
    const root=scene.getObjectByName('pine-trail'),size=root.children.length;
    tap('pack','Поставити намет');
    assert.ok(camp.pitched&&camp.lit);
    assert.equal(collision.free(...places.fire),false);
    assert.equal(collision.free(...places.tent),false);
    for(const [k,label] of [['fire','Сісти'],['tent','Спати'],['fire','Підсмажити']]){
        if(k==='fire'&&!camp.lit)tap('fire','Запалити багаття');
        tap(k,label);
        const {approach:a,spot:s,item}=game.job;
        assert.ok(collision.free(a.x,a.z),label);
        assert.ok(collision.clearInteraction(a.x,a.z,s.x,s.z,[item]),label);
    }
    assert.equal(game.portions,0);
    game.job.done();assert.equal(game.portions,1);
    tap('pack','Зібрати табір');
    assert.ok(!camp.pitched&&!camp.lit&&collision.free(...places.tent)&&collision.free(...places.fire));
    const pos=root.getObjectByName('forest-nest').position.clone();
    game.weather.total+=1440;game.weather.night=false;game.step();
    assert.ok(!root.getObjectByName('forest-owl').visible);
    assert.ok(!pos.equals(root.getObjectByName('forest-nest').position));
    for(let i=0;i<3;i++){walk(-4,36);assert.equal(root.visible,false);walk(-193,-86);}
    assert.equal(scene.children.length,1);assert.equal(root.children.length,size);
});

test('Вказівник лишається в лісі, вогонь гасне на ніч, на світанку житель прокидається один раз',()=>{
    const game=visit(),{walk,tap,camp,weather,scene,step}=game;
    walk(-150,-90);camp.entry();
    assert.deepEqual([game.goal.x,game.goal.z],Array.from(places.start));
    walk(-193,-86);tap('pack','Поставити намет');
    assert.ok(scene.getObjectByName('forest-owl').visible);
    tap('tent','Спати');
    assert.equal(game.job.k,'nap');
    assert.equal(game.job.as,'sleep');
    assert.ok(game.job.seconds<=20&&!camp.lit);   // не до 15 хвилин реального часу
    assert.equal(game.woke,0);
    weather.total+=1440;weather.night=false;step();step();
    assert.equal(game.woke,1);
    walk(-4,36);
    assert.equal(game.goal,null);
});

test('Мініатюри походу зберігаються локально, меню створюється тільки після дотику',()=>{
    const src=fs.readFileSync(path.join(WALK,'index.html'),'utf8');
    assert.ok(src.includes('forest-models.js?')&&src.includes('forest-camp.js?'));
    assert.ok(!src.includes('id="pine-menu"'));
    for(const id of ['tent','pack','water','fire','sign','tower','spring','hut','bridge','oak','prints','chest','nest','den','owl','plumage']){
        const data=fs.readFileSync(path.join(WALK,'forest',id+'.webp'));
        assert.equal(data.toString('ascii',8,12),'WEBP');
    }
});

test('Нічний огляд дуба показує сову в центрі кадру, крок повертає керування',()=>{
    const {scene,camp,walk}=visit();
    walk(-199,-86);
    const trunk=scene.getObjectByName('forest-oak');
    const ray=new T.Raycaster(trunk.position.clone().add(new T.Vector3(0,3,0)),new T.Vector3(0,-1,0));
    assert.ok(camp.tap(ray,null,()=>true));
    const camera=new T.PerspectiveCamera(55,390/844,.05,100);
    camp.cameraView(camera,.033);
    camera.updateMatrixWorld();
    const owl=scene.getObjectByName('forest-owl');
    const centre=owl.position.clone().add(new T.Vector3(0,.33,0)).project(camera);
    assert.ok(Math.abs(centre.y)<.1&&Math.abs(centre.x)<.1&&Math.abs(centre.z)<1);
    walk(-197,-86);
    camera.position.set(1,2,3);
    camp.cameraView(camera,.033);
    assert.deepEqual(camera.position.toArray(),[1,2,3]);
});

test('Ніч у наметі минає за секунди, і новий вхід у гру не повертає її назад',()=>{
    vm.runInContext(fs.readFileSync(path.join(WALK,'town-life.js'),'utf8'),ctx);
    const Life=vm.runInContext('TownLife',ctx);
    let real=1e12;const data={},store={getItem:k=>data[k]??null,setItem(k,v){data[k]=v;}};
    ctx.localStorage=store;
    const clock=Life.clock(store,()=>real),other=Life.clock(store,()=>real);
    real+=(23*60-435)*1500;   // 23:00
    const game=visit(),{walk,tap,camp,weather}=game;
    const sync=()=>{weather.total=clock();const m=weather.total%1440;weather.night=m<373||m>1200;};
    sync();walk(-193,-86);tap('pack','Поставити намет');tap('tent','Спати');
    let t=0;
    while(!game.woke&&t<30){real+=1000/30;t+=1/30;sync();camp.update(1/30,t);}
    assert.ok(t<19,'сон '+t+' с');assert.equal(game.woke,1);
    assert.ok(Math.abs(clock()%1440-373)<8,'ранок '+clock()%1440);
    camp.update(1/30,t);
    assert.ok(Math.abs(clock()-other())<1e-6,'годинники міста розійшлися');
    // Час збережено: наступний вхід починає з того самого ранку.
    assert.ok(Math.abs(Life.clock(store,()=>real)()-clock())<.01);
    const later=(real-Number(Object.values(data)[0]))/1500+435;
    assert.ok(Math.abs(later-clock())<.01);
    delete ctx.localStorage;
});

test('Біля багаття без їжі немає плити: риба й лисички ведуть до місця',()=>{
    const went=[],game=visit({earth:{canCook:()=>false},forage:k=>()=>went.push(k)}),{walk,tap}=game;
    game.weather.night=false;walk(-193,-86);tap('pack','Поставити намет');
    tap('fire','Спіймай рибу');tap('fire','Збери дві лисички');
    assert.deepEqual(went,['fish','fungi']);
    const src=fs.readFileSync(path.join(WALK,'forest-camp.js'),'utf8');
    assert.ok(!src.includes('icons/acts/cook.webp'));
    // Узимку грибів немає: плитки, яка нікуди не веде, теж немає.
    const cold=visit({earth:{canCook:()=>false},forage:k=>k==='fish'?()=>{}:null});
    cold.weather.night=false;cold.walk(-193,-86);cold.tap('pack','Поставити намет');
    assert.throws(()=>cold.tap('fire','Збери дві лисички'),/лисички/);
});

test('Скриня із золотом дає монети, але не нескінченно',()=>{
    vm.runInContext(fs.readFileSync(path.join(WALK,'prices.js'),'utf8'),ctx);
    const rule=vm.runInContext('GameBalance',ctx).daily.treasure;
    assert.ok(rule.full<=3&&rule.after<=2);
    const paid=[],game=visit({earth:{earnDaily:(k,n)=>{paid.push([k,n]);return n;}}}),{scene,camp,walk}=game;
    walk(-193,-86);
    const q=scene.getObjectByName('forest-chest').position.clone();walk(q.x+.8,q.z+.8);
    const ray=new T.Raycaster(q.clone().add(new T.Vector3(0,3,0)),new T.Vector3(0,-1,0));
    for(let i=0;i<3;i++){camp.tap(ray,null,()=>true);game.step();}
    assert.deepEqual(paid,[['treasure',10]]);
});
