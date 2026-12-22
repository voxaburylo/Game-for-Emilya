'use strict';
// Парк по сезонам (walk/season-park.js): площадка, скольжение, звёзды, меню тележки.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const WALK=path.join(__dirname,'..','walk');
const read=f=>fs.readFileSync(path.join(WALK,f),'utf8');
const box=vm.createContext({Math,Object});
vm.runInContext(read('season-park.js')+';this.api={seasonRink,seasonRinkInside,seasonRinkOutline,seasonGlide,seasonStars,seasonMenu};',box);
const {seasonRink:R,seasonRinkInside:inside,seasonRinkOutline:outline,seasonGlide:glide,seasonStars:stars,seasonMenu:menu}=box.api;

test('площадка помещается на участке и не заходит на сквозной проход',()=>{
    for(const [u,v] of outline()){
        assert.ok(Math.abs(u)<=13&&Math.abs(v)<=17,'вне участка '+u+','+v);
        assert.ok(v<=.5,'бортик на проходе z=70: '+v);
        assert.ok(Math.abs(inside(u,v))<.02,'бортик не по краю площадки');
    }
});
test('в бортике один вход, шире жителя',()=>{
    const line=outline(),gate=Math.hypot(line[0][0]-line.at(-1)[0],line[0][1]-line.at(-1)[1]);
    assert.ok(gate>2&&gate<3.5);
    for(let i=1;i<line.length;i++)assert.ok(Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1])>0);
});
test('каждая звезда лежит внутри, до неё можно доехать, рисунки разные',()=>{
    const seen=new Set();
    for(let day=0;day<8;day++){
        const list=stars(day);assert.equal(list.length,8);seen.add(JSON.stringify(list));
        for(const [u,v] of list)assert.ok(inside(u,v)>.4,day+': '+u+','+v);
    }
    assert.equal(seen.size,4);
});
const ride=(v,dx,dz,time,dt,ice)=>{let s={vx:v[0],vz:v[1],speed:0};for(let t=0;t<time;t+=dt)s=glide(s.vx,s.vz,dx,dz,dt,ice);return s;};
test('разгон плавный, есть предел скорости, без толчков житель долго катится и останавливается',()=>{
    for(const ice of [true,false]){
        const start=ride([0,0],1,0,.5,1/60,ice),top=ride([0,0],1,0,8,1/60,ice);
        assert.ok(start.speed>1&&start.speed<3);assert.ok(top.speed>4.5&&top.speed<6.6);
        assert.ok(ride([top.vx,0],0,0,1,1/60,ice).speed>top.speed*.35,'сразу встал');
        assert.equal(ride([top.vx,0],0,0,20,1/60,ice).speed,0);
    }
});
test('скольжение одинаковое на 30 и 120 кадрах, большой кадр не даёт рывка',()=>{
    const a=ride([0,0],0,1,2,1/30,true).speed,b=ride([0,0],0,1,2,1/120,true).speed;
    assert.ok(Math.abs(a-b)<.2,a+' '+b);
    assert.ok(glide(5,0,-1,0,.25,true).speed<=5);
});
test('у каждого сезона своё меню, у каждой позиции есть блюдо и картинка',()=>{
    const src=read('earth.js'),meals=src.match(/park:\[(\{name[\s\S]*?\})\]/)[1].match(/name:'[^']+'/g);
    const recipes=src.match(/\n        park:\[(.*)\]\n/)[1].match(/\{[^}]*\}/g);
    assert.equal(meals.length,recipes.length);
    for(const now of ['winter','spring','summer','autumn']){
        assert.equal(menu[now].length,3);
        for(const [id,i] of menu[now]){assert.ok(meals[i],id);assert.ok(fs.existsSync(path.join(WALK,'icons/park',id+'.webp')),id);}
    }
    assert.equal(new Set(['winter','spring','summer','autumn'].map(k=>menu[k][0][0])).size,4,'вывеска меняется каждый сезон');
    for(const id of ['skate','roller'])assert.ok(fs.existsSync(path.join(WALK,'icons/park',id+'.webp')));
});
test('парк не добавляет источников света и подключён раньше walk.js',()=>{
    assert.doesNotMatch(read('season-park.js'),/new THREE\.(Point|Spot|Directional)Light/);
    const html=read('index.html');
    const at=f=>html.indexOf('src="'+f);
    assert.ok(at('city-parts.js')>0&&at('city-parts.js')<at('season-park.js')&&at('season-park.js')<at('walk.js'));
});
