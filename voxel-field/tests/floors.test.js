'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');

function setup(style='hip'){
    const element=()=>({style:{},append(){},replaceChildren(){},setAttribute(){},addEventListener(){}});
    const ctx=vm.createContext({
        document:{head:element(),body:element(),createElement:element,addEventListener(){},getElementById(){}},
        localStorage:{getItem:k=>k.endsWith('roofStyle')?JSON.stringify({style}):null},
        loweredWalls:new Set(),wallHeight:2.6,wallWidth:.16,wallKey:(x,z,axis)=>axis+':'+x+','+z,
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/roof.js'),'utf8'),ctx);
    const landscape=new Map(),walls=new Map();
    const earth={landscape,walls,revision:1,foundationAt:(x,z)=>landscape.get(Math.round(x)+','+Math.round(z))};
    function add(x,z,deck){
        const c={type:'foundation',x,z,deck};
        landscape.set(x+','+z,c);
        for(const [i,j,axis] of [[x,z,'x'],[x,z+1,'x'],[x,z,'z'],[x+1,z,'z']]){
            walls.set(ctx.wallKey(i,j,axis),{x:i,z:j,axis,deck});
        }
        earth.revision++;
        return c;
    }
    const down=add(0,0,6),up=add(0,-1,8.6),other=add(6,0,6);
    const levels=ctx.cottageLevels(earth);
    const scene=new THREE.Scene();
    const roofs=ctx.createRoofs({...THREE,TextureLoader:class{load(){return new THREE.Texture();}}},scene,earth);
    return {ctx,earth,levels,add,roofs,group:scene.getObjectByName('roofs'),down,up,other};
}
const player={x:0,z:0,y:6};
test('После выхода из стройки снова виден этаж жителя даже без шага',()=>{
    const {levels,up,other,earth}=setup();
    const first=levels.update(player);
    assert.ok(first.hidden.has(up)&&first.walls.has('x:0,0'));
    assert.ok(!first.hidden.has(other));
    levels.update(player,true);
    const second=levels.choose(1,player);
    assert.equal(levels.update(player,true),second);
    assert.equal(levels.update(player)?.index,0);
    assert.equal(levels.focus,null);
    assert.equal(levels.update({...player,z:-1,y:8.6}),second);
    assert.equal(levels.update({...player,z:-1,y:6}),null);
    assert.equal(levels.update(player,false,true),null);
    assert.equal(levels.update({...player,x:3}),null);
    assert.equal(earth.walls.size,11);
});
test('При выборе дома важна ближайшая плита, в том числе одноэтажной постройки',()=>{
    const {levels,other,down,add}=setup();
    const upper=add(2,-1,11.2); // через пролёт для лестницы
    const first=levels.update(player);
    assert.equal(first.floors.length,3);
    assert.ok(first.home.has(upper)&&first.hidden.has(upper));
    levels.update(player,true);levels.choose(2,player);
    const neighbour=levels.update({...player,x:5},true);
    assert.ok(neighbour.cells.has(other)&&!neighbour.home.has(down));
    assert.equal(neighbour.floors.length,1);
    assert.equal(levels.focus,null);
    assert.equal(levels.update({...player,x:23},true),null);
});
test('Замена плит и стен без изменения их числа обновляет срез на том же этаже',()=>{
    const {earth,levels,up}=setup();
    const before=levels.update(player),replacement={...up};
    earth.landscape.set('0,-1',replacement);
    earth.walls.set('x:0,0',{...earth.walls.get('x:0,0'),deck:6});
    earth.revision++;
    const after=levels.update(player);
    assert.ok(before.walls.has('x:0,0')&&!after.walls.has('x:0,0'));
    assert.ok(after.hidden.has(replacement)&&!after.hidden.has(up));
    assert.equal(after.walls.size,3);
});
test('Поднятая секция с неполной привязкой к сетевой плите не остаётся над игроком',()=>{
    const {levels,earth}=setup();
    earth.walls.get('z:0,0').deck=8.6;
    const first=levels.update(player);
    assert.ok(first.walls.has('z:0,0'));
    assert.ok(!levels.update({...player,z:-1,y:8.6}).walls.has('z:0,0'));
});
for(const style of ['hip','gable','flat'])test('Крыша '+style+' скрывается только над нужным домом даже без ближних стен',()=>{
    const {levels,roofs,group,ctx}=setup(style);
    const first=levels.update(player);
    const visible=()=>group.visible?group.children.filter(c=>c.visible).length:0;
    roofs.update();
    assert.equal(visible(),3);
    roofs.update(first.home);
    assert.equal(visible(),1);
    ctx.loweredWalls.add('x:0,1');
    roofs.update(first.home);
    assert.equal(visible(),1);
    const neighbour=levels.update({...player,x:6});
    roofs.update(neighbour.home);
    assert.equal(visible(),2);
    ctx.loweredWalls.clear();
    roofs.update();
    assert.equal(visible(),3);
    roofs.setShown(false);roofs.update();
    assert.equal(visible(),0);
});

test('При удалении нижней площадки выбранный этаж следует за своей плитой',()=>{
    const {levels,earth,up}=setup();
    levels.update(player,true);levels.choose(1);
    earth.landscape.delete('0,0');earth.revision++;
    const current=levels.update(player,true);
    assert.equal(current.index,0);
    assert.equal(levels.focus,current);
    assert.ok(current.cells.has(up));
});

test('У П-образной постройки камера целится в плиту выбранного этажа',()=>{
    const {levels,earth,add}=setup();
    for(let x=-2;x<=2;x++)add(x,0,6);
    for(let z=1;z<=4;z++){add(-2,z,6);add(2,z,6);}
    const level=levels.update(player,true);
    assert.ok(level.cells.has(earth.foundationAt(level.x,level.z)));
});

test('Камера выбирает дом, но не поднимает этаж вместо жителя',()=>{
    const {levels,up,other}=setup();
    const upstairs={x:0,z:-1,y:8.6},yard={x:0,z:-3,y:6};
    const first=levels.update(player,true);
    assert.equal(levels.update(upstairs,true,false,player),first);
    assert.ok(first.hidden.has(up));
    assert.equal(levels.update(yard,true,false,yard),first);
    assert.equal(levels.update(upstairs,true,false,yard),first);
    const second=levels.update(player,true,false,upstairs);
    assert.equal(second.index,1);
    assert.equal(levels.choose(1),second);
    assert.equal(levels.update(player,true,false,player),second);
    assert.equal(levels.update({...player,x:6},true,false,player).cells.has(other),true);
    assert.equal(levels.update(upstairs,true,false,player),first);
    levels.choose(1);
    assert.equal(levels.update(player),first);
    assert.equal(levels.focus,null);
});

test('В пролёте между этажами верх остаётся скрыт до верхней площадки',()=>{
    const {levels,add}=setup();
    const top=add(2,-1,11.2);
    const middle=levels.update({x:0,z:-1,y:8.6});
    const gap={x:1,z:-1,y:9.7};
    assert.equal(levels.update(gap),middle);
    assert.ok(middle.hidden.has(top));
    assert.equal(levels.update({...gap,y:11.2})?.index,2);
    assert.equal(levels.update({...gap,y:6}),null);
    assert.equal(levels.update({...gap,z:-2}),null);
    assert.equal(levels.update(gap,false,true),null);
});

test('Во дворе открыт первый этаж, а склон рядом с домом не показывает второй',()=>{
    const {levels,down,up,other}=setup();
    const yard={x:0,z:-4,y:8.75};
    const first=levels.play(yard,.03);
    assert.ok(first.cells.has(down)&&first.hidden.has(up));
    assert.equal(first.walls.size,4);
    assert.ok(!first.hidden.has(other));
    assert.equal(levels.play(player,.03),first);
    assert.equal(levels.play({...yard,x:6},.03).cells.has(other),true);
    assert.equal(levels.play({...yard,z:-40},.03),null);
    levels.update(player,true);levels.choose(1);
    assert.equal(levels.play(yard,.03),first);
    assert.equal(levels.focus,null);
});

test('Плавный переход на лестнице обратим и не мигает возле порога',()=>{
    for(const hz of [15,30,60]){
        const {levels}=setup();
        const frame=y=>levels.play({...player,y},1/hz);
        frame(6);
        assert.equal(frame(7.4).index,0);
        assert.equal(frame(7.9).index,1);
        const a=levels.transition.alpha;
        frame(7.55);
        const b=levels.transition.alpha;
        assert.ok(a>0&&a<b&&b<1);
        frame(6.9);assert.ok(levels.transition.alpha<b);
        for(let i=0;i<hz;i++)frame(6);
        assert.equal(levels.transition,null);
        assert.equal(frame(6).index,0);
        for(let i=0;i<hz;i++)frame(8.5);
        assert.equal(levels.transition,null);
        assert.equal(frame(8.5).index,1);
        frame(6);
        levels.update(player,true);
        assert.equal(levels.transition,null);
    }
});

test('Временная прозрачность не изменяет материал других стен и предметов',()=>{
    const {ctx}=setup(),fade=ctx.floorFade();
    const base=new THREE.MeshLambertMaterial({opacity:.8});
    const mixed={material:base},prop={material:[base]};
    fade.add(mixed,true);fade.add(prop);fade.update(.25);
    assert.equal(mixed.material[0],base);
    assert.equal(mixed.material[1],prop.material[0]);
    assert.equal(mixed.material[1].opacity,.2);
    assert.equal(base.opacity,.8);
    fade.clear();
    assert.equal(mixed.material,base);
    assert.equal(prop.material[0],base);
});

test('У площадки в пролёте есть опора на уровне нижнего пола, а во дворе её нет',()=>{
    const {earth,levels,add,up}=setup();
    const high=add(2,-1,11.8);
    add(2,0,6);
    levels.update(player);
    assert.equal(levels.landingAt(1,-1),up);
    assert.equal(levels.landingAt(1,0),undefined);
    assert.equal(earth.foundationAt(1,-1),undefined);
    earth.landscape.delete(high.x+','+high.z);
    levels.update(player);
    assert.equal(levels.landingAt(1,-1),undefined);
});

test('Погреб во дворе не прячет дом: показываем то, что стоит на земле, погреб — по кнопке',()=>{
    const {levels,earth,down,up,add}=setup();
    earth.underground=c=>c.deck<5;
    const pit=add(0,2,4.2),yard={x:0,z:4,y:6};
    const shown=levels.update(yard,true);
    assert.ok(shown.cells.has(down)&&shown.hidden.has(up)&&!shown.hidden.has(pit));
    assert.equal(levels.nearby[0].cellar,true);assert.ok(levels.nearby[0].cells.has(pit));
    assert.ok(levels.choose(0).hidden.has(down));
    assert.ok(levels.play(yard,.1).cells.has(down),'и пешком по двору');
    assert.ok((levels.play({x:0,z:2,y:4.2},1),levels.play({x:0,z:2,y:4.2},1)).cells.has(pit),'в погребе виден погреб');
});
