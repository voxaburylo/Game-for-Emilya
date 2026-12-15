'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const Three=require('../walk/three.min.js');
const {ctx,world}=load();
for(const f of ['turned-soil.js','earth.js','blade.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});

// Настоящая логика ковша и рельефа. Вместо сети, WebGL и мобильного браузера
// достаточно пустых текстур, шарнира со стандартным ковшом и событий кнопок.
function machine(surface,options){
    const nodes={},keys={},store=new Map();
    const node=()=>({style:{},setAttribute(k,v){this[k]=v;},addEventListener(type,fn){this[type]=fn;},
        querySelector(s){return nodes[s]??=node();}});
    ctx.document={createElement:node,head:{append(){}},body:{append(b){nodes['#'+b.id]=b;}},querySelector:()=>null};
    ctx.addEventListener=(event,fn)=>{keys[event]=fn;};
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    ctx.performance=performance;
    const THREE={...Three,TextureLoader:class{load(){return new Three.Texture();}}};
    const earth=ctx.forestEarth(world,options),ground=surface??((x,z)=>ctx.surveyHeight(world,x,z));
    const body=new Three.Group(),arm=new Three.Group(),cup=new Three.Mesh(new Three.BoxGeometry(.8,.2,.3));
    body.add(arm);arm.position.set(0,1.65,.38);arm.add(cup);cup.position.set(0,-1.45,2.55);
    // Свободная полоса на лугу, исходная кромка в (-11,61).
    const o={x:-11,z:61-2.55,yaw:0};
    let loader=true;
    const rig=()=>loader?{kind:'loader',node:arm,front:2.55,width:1.95}:{kind:'blade',front:2.55};
    const b=ctx.createTractorBlade(THREE,{earth,ground,message(){},rig});
    b.ui.show(true,o);
    function tick(dt,dz=0,speed=dz/dt){
        o.z+=dz;
        body.position.set(o.x,ground(o.x,o.z),o.z);
        b.update(dt,o,body,speed,true);
    }
    tick(.01);
    return {earth,o,b,tick,nodes,keys,store,arm,tractor(owned=true){loader=false;if(owned)b.buy();b.ui.show(true,o);}};
}

test('У ковша пять рабочих ступеней и отдельное положение для перевозки',()=>{
    const {b,nodes,keys,o,tractor}=machine();
    assert.equal(b.quarry,false);
    keys.keydown({code:'KeyK',preventDefault(){}});
    assert.equal(nodes['#quarry-toggle']['aria-pressed'],'true');
    const gauge=nodes['.gauge i'],marks=new Set([gauge.style.bottom]);
    for(let i=1;i<=5;i++){
        b.lower(o);marks.add(gauge.style.bottom);
        assert.match(nodes['.level'].textContent,new RegExp(i+'/5 · слой '+i*10+' см'));
    }
    assert.equal(marks.size,6);
    for(const v of marks)assert.ok(Number.isFinite(parseFloat(v)));
    assert.ok(nodes['.down'].disabled);
    b.stop(o);assert.equal(b.level,-1);assert.equal(b.quarry,false);
    tractor();assert.ok(nodes['#quarry-panel'].hidden);
    keys.keydown({code:'KeyK',preventDefault(){}});
    assert.equal(b.quarry,false);
});

test('Все пять положений опускают зубья до расчётной высоты',()=>{
    const {b,nodes,o,tick,earth,arm}=machine();
    nodes['#quarry-toggle'].click();
    // Гидравлику проверяем отдельно от осыпания породы.
    let edge;
    earth.bladePass=p=>{edge=p.edge;return {cut:0,carry:0};};
    for(let i=1;i<=5;i++){
        b.lower(o);
        // Дать кромке пройти съезд и плавный переход на следующую глубину.
        for(let j=0;j<(i===1?32:5);j++)tick(.05,.1);
        for(let j=0;j<45;j++)tick(.05);
        const lip=arm.getObjectByName('bucket').localToWorld(new Three.Vector3(0,-.12,.82));
        assert.ok(Math.abs(ctx.surveyHeight(world,o.x,o.z+2.55)-edge-i*.1)<.001);
        assert.ok(Math.abs(lip.y-edge)<.005);
    }
});

test('Съезд одинаков при 15, 30 и 60 Гц, нет подкопа при пробуксовке, заднем ходе или телепорте',()=>{
    function run(hz){
        const {b,nodes,o,tick,earth}=machine(),cuts=[];
        earth.bladePass=p=>{
            assert.ok(p.quarry&&!p.fill);
            cuts.push([p.z.toFixed(5),p.edge.toFixed(5),p.travel]);
            return {cut:0,carry:0};
        };
        nodes['#quarry-toggle'].click();
        for(let i=0;i<5;i++)b.lower(o);
        for(let i=0;i<2*hz;i++)tick(1/hz,2/hz);
        assert.equal(cuts.length,40);
        for(const [z,edge,d] of cuts){
            assert.equal(d,.1);
            const depth=ctx.surveyHeight(world,-11,+z)-Number(edge);
            assert.ok(Math.abs(depth-Math.min(.5,(z-61)*.18))<.015);
        }
        tick(1/hz,0,3);tick(1/hz,-.4);tick(1/hz,5);
        assert.equal(cuts.length,40);
        earth.bladeFree=()=>false;tick(1/hz,.3);
        assert.equal(cuts.length,40);
        return cuts;
    }
    const reference=run(60);
    assert.deepEqual(run(15),reference);assert.deepEqual(run(30),reference);
});

test('С осыпанием вала объём среза на одной траектории отличается менее чем на 1%',()=>{
    function run(hz){
        const {b,nodes,o,tick,earth}=machine();
        nodes['#quarry-toggle'].click();
        for(let i=0;i<5;i++)b.lower(o);
        const pass=earth.bladePass;
        let volume=0;
        earth.bladePass=options=>{const r=pass(options);volume+=r.cut;return r;};
        for(let i=0;i<4*hz;i++)tick(1/hz,2/hz);
        return volume;
    }
    const reference=run(60);
    assert.ok(reference>1);
    for(const hz of [15,30])assert.ok(Math.abs(run(hz)-reference)<reference*.01);
});

test('Повторные проходы углубляют карьер, гружёный ковш сохраняется отдельно от отвала',()=>{
    const {b,nodes,o,tick,earth,tractor,store}=machine();
    nodes['#quarry-toggle'].click();
    for(let i=0;i<5;i++)b.lower(o);
    const depths=[];
    for(let pass=0;pass<4;pass++){
        for(let i=0;i<80;i++)tick(.05,.1);
        for(let i=0;i<80;i++)tick(.05,-.1);
        depths.push(earth.quarryAt(-11,65).depth);
    }
    assert.ok(depths[0]>.2&&depths.at(-1)>.75,depths.join(', '));
    assert.equal(b.carry,1);
    b.stop(o);
    tractor();b.lower(o);b.stop(o);
    assert.equal(JSON.parse(store.get('riverside.walk.blade.v1')).carry,1);
});

test('Выгрузка останавливается у запретной зоны и сохраняет остаток',()=>{
    const {b,nodes,o,tick,earth,store}=machine();
    nodes['#quarry-toggle'].click();b.lower(o);
    for(let i=0;i<24;i++)tick(.05,.1);
    const amount=b.carry;
    assert.ok(amount>.05);
    let placed=0;
    earth.dumpBlade=(x,z,volume)=>{placed+=volume;return volume;};
    b.dump(o);
    assert.equal(b.level,-1);
    for(let i=0;i<60&&!placed;i++)tick(.05);
    assert.ok(placed>0&&placed<amount);
    earth.bladeFree=()=>false;tick(.05);
    assert.equal(b.debug.pour,false);
    assert.ok(Math.abs(b.carry+placed-amount)<1e-6);
    assert.equal(JSON.parse(store.get('riverside.walk.blade.v1')).carry,b.carry);
    earth.bladeFree=()=>true;b.dump(o);
    for(let i=0;i<60;i++)tick(.05);
    assert.ok(Math.abs(placed-amount)<1e-6);assert.equal(b.carry,0);
});

test('После выгрузки на ходу ковш остаётся поднят до следующей команды',()=>{
    for(const hz of [15,30,60])for(const full of [false,true]){
        const {b,o,arm,tick,earth,store}=machine();
        arm.parent.scale.setScalar(.85); // Масштаб модели JCB.
        // Ручное заглубление, без кнопки «Набрать» и без режима карьера.
        b.lower(o);b.lower(o);
        if(full)b.lower(o);
        for(let i=0;i<2*hz;i++)tick(1/hz,1/hz);
        const load=b.carry;
        if(full)assert.ok(Math.abs(load-b.rules.capacity)<1e-6);
        else assert.ok(load>.5&&load<b.rules.capacity);
        const dump=earth.dumpBlade,pass=earth.bladePass;
        let poured=0,cuts=0,clearance=Infinity;
        earth.dumpBlade=(...args)=>{const amount=dump(...args);poured+=amount;return amount;};
        earth.bladePass=p=>{cuts++;return pass(p);};
        b.dump(o);
        function advance(){
            tick(1/hz,.4/hz);
            // После осыпания, перед отрисовкой кадра.
            if(!poured)return;
            const lip=arm.getObjectByName('bucket').localToWorld(new Three.Vector3(0,-.12,.82));
            clearance=Math.min(clearance,lip.y-ctx.surveyHeight(world,lip.x,lip.z));
        }
        for(let i=0;i<3*hz&&b.debug.pour;i++)advance();
        assert.ok(!b.debug.pour&&Math.abs(poured-load)<1e-6);
        for(let i=0;i<hz;i++)advance();
        assert.equal(cuts,0,'Ковш повторно режет грунт на пути разгрузки');
        assert.equal(b.level,-1);assert.equal(b.carry,0);
        assert.equal(JSON.parse(store.get('riverside.walk.blade.v1')).carry,0);
        assert.ok(clearance>0,hz+' Гц, '+load+' м³, кромка вошла в насыпь на '+(-clearance)+' м');
        b.lower(o);b.lower(o);
        for(let i=0;i<hz;i++)tick(1/hz,.4/hz);
        assert.ok(cuts>0&&b.carry>0);
    }
});

test('После пересадки в трактор без отвала насыпь продолжает оседать',()=>{
    const {b,nodes,o,tick,earth,tractor}=machine();
    nodes['#quarry-toggle'].click();
    b.lower(o);tick(.25,.5,2);
    assert.match(nodes['.level'].textContent,/7 км.ч/);
    b.stop(o);tractor(false);
    earth.dumpBlade(-11,65,2,1);
    const before=earth.gradeOffset(-11,65);
    for(let i=0;i<60;i++)tick(1/60);
    assert.ok(earth.gradeOffset(-11,65)<before-.1);
});

test('Обычный ковш режет по пути вперёд, после подъёма срез сохраняет плоскость',()=>{
    const volumes=[];
    for(const hz of [15,30,60]){
        const {b,tick,o,earth}=machine();
        b.lower(o);b.lower(o);
        for(let i=0;i<hz;i++)tick(1/hz,0,2);
        assert.equal(b.carry,0);
        for(let i=0;i<hz*2;i++)tick(1/hz,1/hz);
        volumes.push(b.carry);
        assert.ok(b.carry>.75&&b.carry<.9);
        b.raise(o);b.raise(o);
        const heights=earth.grades.slice();
        const h=z=>ctx.surveyHeight(world,-11,z);
        for(let i=1;i<4;i++)assert.ok(Math.abs(h(61+.5*i)-(h(61)+(h(63)-h(61))*i/4))<.005);
        for(let i=0;i<2*hz;i++)tick(1/hz);
        assert.deepEqual(earth.grades,heights);
        b.lower(o);b.lower(o);
        for(let i=0;i<hz;i++)tick(1/hz,-1/hz);
        assert.deepEqual(earth.grades,heights);
        assert.equal(b.carry,volumes.at(-1));
    }
    assert.ok(Math.max(...volumes)-Math.min(...volumes)<1e-5);
});

test('Полный ковш при дальнейшем движении не роет траншею и не оставляет вал',()=>{
    const {b,tick,o,earth}=machine();
    for(let i=0;i<3;i++)b.lower(o);
    for(let i=0;i<60;i++)tick(1/30,.05);
    assert.ok(Math.abs(b.carry-b.rules.capacity)<1e-6);
    const full=earth.grades.slice();
    for(let i=0;i<60;i++)tick(1/30,.05);
    assert.deepEqual(earth.grades,full);
});

test('Колесо сминает край среза в сторону выемки, след и грунт сохраняются',()=>{
    const {earth:e}=machine();
    const edge=ctx.surveyHeight(world,-11,63)-.32;
    let carry=0;
    for(let i=0;i<3;i++)({carry}=e.bladePass({x:-11,z:63,yaw:0,width:1.95,reach:.55,edge,
        hold:10,capacity:10,carry,fill:false,travel:.1,grade:0,bucket:true}));
    e.bladeCommit(true);
    const z=62.5,x=-11,base=e.gradeOffset(x,63);
    for(let i=0;i<120;i++)e.soilStep(1/60);
    assert.equal(e.gradeOffset(x,63),base);
    assert.equal(e.gradeOffset(x,z),0);
    e.rut(x,z,.02,e.wheelSoftness(x,z));e.rutCommit();
    const displaced=-e.gradeOffset(x,z)-e.rutAt(x,z);
    assert.ok(displaced>.01&&displaced<.06);
    assert.ok(Math.abs(e.gradeOffset(x,63)-base-1.25*displaced)<1e-5);
    assert.equal(e.gradeOffset(x,62),0);
    const after=e.grades.slice();
    for(let i=0;i<120;i++)e.soilStep(1/60);
    assert.deepEqual(e.grades,after);
    e.save();
    const loaded=ctx.forestEarth(world);
    assert.equal(loaded.rutAt(x,z),.02);
    assert.deepEqual(loaded.grades,after);
});

test('Повторный проезд по сухому лугу уплотняет грунт без искусственного намокания',()=>{
    const {earth:e}=machine();
    const x=-11,z=63,dry=e.wheelSoftness(x,z);
    const press=()=>{
        const before=e.rutAt(x,z);
        e.rut(x,z,.012,e.wheelSoftness(x,z));
        e.rutCommit();
        return e.rutAt(x,z)-before;
    };
    const first=press();
    for(let i=0;i<4;i++)press();
    assert.ok(press()<first);
    assert.ok(e.rutAt(x,z)>0&&e.rutAt(x,z)<=.07);
    assert.ok(e.wheelSoftness(x,z)<=dry+.001);
});

test('Набрать — одно нажатие, остановка на месте, автоматический подъём в конце прохода',()=>{
    const {b,nodes,tick}=machine();
    const collect=nodes['#front-collect'],dump=nodes['.dump'];
    const event={stopPropagation(){}};
    assert.ok(!collect.hidden);
    collect.click();assert.ok(b.level>0);
    tick(.05);assert.equal(b.carry,0);
    assert.equal(collect.hidden,true);
    nodes['.up'].click(event);assert.equal(b.level,-1);
    assert.ok(!collect.hidden);
    collect.click();
    for(let i=0;i<90&&b.level>=0;i++)tick(.05,.1);
    assert.ok(b.carry>=.999);assert.equal(b.level,-1);
    assert.equal(collect.hidden,true);
    assert.equal(dump.hidden,false);
    dump.click(event);assert.equal(b.debug.pour,true);
    assert.equal(collect.hidden,true);
    for(let i=0;i<60;i++)tick(.05);
    assert.equal(dump.hidden,true);assert.ok(!collect.hidden);
});

test('Одно удержание стрелки плавно проходит весь ход. Отпускание и отмена фиксируют глубину',()=>{
    for(const hz of [15,30,60])for(const tool of ['loader','blade','quarry']){
        const {b,tick,tractor,nodes,earth}=machine();
        if(tool==='blade')tractor();
        if(tool==='quarry')nodes['#quarry-toggle'].click();
        const run=n=>{for(let i=0;i<n;i++)tick(1/hz);};
        const before=earth.grades.slice();
        b.press(1,7);run(hz*.6);b.release(7);
        const first=b.level;
        assert.ok(Math.abs(first-1.38)<1e-6);
        run(hz);
        assert.equal(b.level,first);
        assert.match(nodes['.gauge span'].textContent,/^\d+ см$/);
        b.press(1,8);run(hz*2);b.release(8);
        assert.equal(b.level,4);
        b.press(-1,9);run(hz*.6);b.release(9,true);
        run(hz);
        assert.ok(Math.abs(b.level-2.62)<1e-6);
        b.press(-1,10);run(hz*2);b.release(10);
        assert.equal(b.level,-1);
        assert.deepEqual(earth.grades,before);
    }
});

test('Короткое нажатие вверх полностью поднимает ковш, отменённое касание ничего не делает',()=>{
    const {b,nodes,tick}=machine();
    const up=nodes['.up'],down=nodes['.down'],event={pointerId:2,button:0,detail:1,stopPropagation(){}};
    up.setPointerCapture=down.setPointerCapture=()=>{};
    down.pointerdown(event);down.pointercancel(event);down.click(event);
    assert.equal(b.level,-1);
    down.pointerdown(event);
    for(let i=0;i<22;i++)tick(1/30);
    const held=b.level;
    down.pointerup(event);down.lostpointercapture(event);down.click(event);
    assert.ok(held>1);assert.equal(b.level,held);
    up.pointerdown(event);up.pointerup(event);up.lostpointercapture(event);up.click(event);
    assert.equal(b.level,-1);
});

test('На мелком срезе передний ковш сохраняет груз над впадиной, отвал по-прежнему засыпает её',()=>{
    for(const blade of [false,true]){
        const {b,tractor,earth,tick,o}=machine();
        if(blade)tractor();
        const pass=earth.bladePass;
        let fills=0,cuts=0;
        earth.bladePass=p=>{
            assert.equal(p.fill,blade);
            const r=pass(p);fills+=r.fill;cuts+=r.cut;
            return r;
        };
        earth.dumpBlade(-11,61.5,.12,1.2);
        earth.backhoeCut({x:-11,z:63,yaw:0,width:1,edge:0,travel:.15,capacity:1});
        earth.bladeCommit(false);
        b.lower(o);
        for(let i=0;i<90;i++)tick(1/30,.03);
        assert.ok(cuts>0);
        if(blade)assert.ok(fills>0);
        else {assert.equal(fills,0);assert.ok(Math.abs(b.carry-cuts)<1e-6);}
    }
});

test('В карьере короткая кочка не оставляет резкую ступеньку на дне траншеи',()=>{
    const {b,nodes,o,earth,tick}=machine((x,z)=>6+.23*Math.exp(-(((z-64.5)/.15)**2)));
    const edges=[];
    earth.bladePass=p=>{edges.push(p.edge);return {carry:0,cut:0};};
    nodes['#quarry-toggle'].click();
    for(let i=0;i<3;i++)b.lower(o);
    for(let i=0;i<50;i++)tick(.05,.1);
    assert.equal(edges.length,50);
    for(let i=1;i<edges.length;i++)assert.ok(Math.abs(edges[i]-edges[i-1])<=.035001);
    assert.ok(Math.abs(edges.at(-1)-5.7)<.001);
});

test('В районе нет переключателя глубокой копки. Набор в передний ковш остаётся доступным',()=>{
    const {b,nodes,keys}=machine(undefined,{district:true});
    assert.equal(nodes['#quarry-toggle'].hidden,true);
    keys.keydown({code:'KeyK',preventDefault(){}});
    assert.equal(b.quarry,false);
    assert.equal(nodes['#front-collect'].hidden,false);
    nodes['#front-collect'].click();
    assert.ok(b.level>=0);
});
