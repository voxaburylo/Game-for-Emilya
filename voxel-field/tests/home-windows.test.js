'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../walk');
const context=vm.createContext({console,Math,Map,Set});context.globalThis=context;
vm.runInContext("function wallKey(x,z,axis){return axis+':'+x+','+z;}\n"+fs.readFileSync(path.join(dir,'home-windows.js'),'utf8'),context);
const H=context.HomeWindows;

// Дом 6×3 с перегородкой посередине и отдельный домик 2×2 в стороне.
function town(){
    const cells=new Map(),walls=new Map(),add=(x,z)=>cells.set(x+','+z,{type:'foundation',x,z,deck:1});
    for(let x=0;x<6;x++)for(let z=0;z<3;z++)add(x,z);
    for(let x=20;x<22;x++)for(let z=0;z<2;z++)add(x,z);
    for(let z=0;z<3;z++)walls.set('z:3,'+z,{x:3,z,axis:'z'});
    return {walls,foundationAt:(x,z)=>cells.get(Math.round(x)+','+Math.round(z))||null};
}
test('перегородка делит дом на комнаты, но дом остаётся один; соседний дом — другой',()=>{
    const map=H.plan(town()),a=map.at(1,1),b=map.at(4,1),c=map.at(20,0);
    assert.notEqual(a,b);assert.equal(a,map.at(2.4,0));assert.equal(a.cells,9);assert.equal(b.cells,9);
    assert.equal(a.home,b.home);assert.notEqual(a.home,c.home);
    assert.equal(map.at(10,10),null);
});
test('свет там, где человек; без хозяев ждёт одна лампа, поздно ночью она гаснет',()=>{
    const main={main:true},side={main:false};
    assert.equal(H.wanted(side,1,true,1300),1);
    assert.equal(H.wanted(main,0,true,1300),0);          // дома, но в другой комнате (или спят)
    assert.ok(H.wanted(main,0,false,1300)>0);
    assert.equal(H.wanted(side,0,false,1300),0);
    assert.equal(H.wanted(main,0,false,1430),0);
    assert.equal(H.wanted(main,0,false,120),0);
});
test('каждое окно каталога отмечает своё стекло',()=>{
    const code=fs.readFileSync(path.join(dir,'furniture.js'),'utf8');
    const part=name=>code.slice(code.indexOf('function '+name),code.indexOf('\n    }\n',code.indexOf('function '+name)));
    for(const name of ['windowClassic','pictureWindow'])assert.match(part(name),/pane\(/);
    for(const [,id,maker] of code.matchAll(/(win_\w+):\(\)=>(\w+)\(/g))assert.ok(['windowClassic','pictureWindow'].includes(maker),id);
});

test('свет доходит до стекла: пришёл — горит, перешёл — переехал, лёг — погас, у стены виден силуэт',()=>{
    const THREE=require('../walk/three.min.js');
    vm.runInContext(fs.readFileSync(path.join(dir,'window-life.js'),'utf8'),Object.assign(context,{Float32Array}));
    const earth={...town(),revision:1},life=context.WindowLife.create(THREE,{items:()=>[],clock:()=>1300}),people=[];
    const win=(x,z,key,turn=0)=>{
        const obj=new THREE.Group(),glass=new THREE.Mesh(new THREE.BoxGeometry(.7,1.2,.01));
        glass.userData.pane=true;glass.position.y=1.5;obj.add(glass);obj.position.set(x,1,z);obj.rotation.y=turn;
        earth.walls.set(key,{x:+key.slice(2).split(',')[0],z:+key.split(',')[1],axis:key[0],deck:1});
        return {id:'win_classic_white',x,z,rot:turn,wall:[key],obj};
    };
    const items=[win(1,-.5,'x:1,0'),win(4,-.5,'x:4,0',Math.PI),win(4,2.5,'x:4,3'),win(2.5,1,'z:3,1',Math.PI/2)];
    let minute=1300;
    const windows=H.create(THREE,{scene:new THREE.Scene(),earth,furniture:{items},life,people:()=>people,clock:()=>minute});
    const step=(n=4)=>{for(let i=0;i<n;i++){life.update({x:0,z:0},1,minute);windows.update(.25);}life.update({x:0,z:0},1,minute);};
    const light=i=>[...life.map.image.data.slice(windows.rooms[i].slot.slot*4,windows.rooms[i].slot.slot*4+4)];
    people.push({x:1,z:1,y:1});step();
    assert.equal(windows.panes.length,3,'внутреннее окно улицу не освещает');
    assert.deepEqual([light(0)[0],light(1)[0]],[1,0]);
    // Лицо стекла смотрит на улицу, как бы ни было повёрнуто окно.
    for(const [i,z] of [[0,-1],[1,-1],[2,1]]){
        const g=windows.panes[i].mesh.geometry,p=g.attributes.position,[a,b,c]=[0,1,2].map(k=>new THREE.Vector3().fromBufferAttribute(p,g.index.getX(k)));
        assert.equal(Math.sign(b.sub(a).cross(c.sub(a)).z),z);
    }
    people[0]={x:4,z:2,y:1};step();                       // у окна на дальней стене
    assert.deepEqual([light(0)[0],light(1)[0]],[0,1]);
    assert.equal(light(1)[2],4);assert.ok(light(1)[3]>.8,'силуэт у второго окна комнаты');
    people[0].asleep=true;step();
    assert.deepEqual([light(0)[0],light(1)[0]],[0,0]);
    people.length=0;step();
    assert.ok(light(0)[0]+light(1)[0]>.7,'ждёт одна лампа');
    minute=1435;step();
    assert.equal(light(0)[0]+light(1)[0],0);
});
