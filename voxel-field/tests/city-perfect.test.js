'use strict';
// 31.12.2026: большой обход города «довести до идеала». Каждый тест держит одну найденную ошибку.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const T=require('../walk/three.min.js');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');
const rot=(x,z,r)=>[x*Math.cos(r)+z*Math.sin(r),-x*Math.sin(r)+z*Math.cos(r)];
const draw=new Proxy({},{get:(o,k)=>k in o?o[k]:()=>({addColorStop(){}}),set:(o,k,v)=>(o[k]=v,true)});
const load=(...files)=>{const c=vm.createContext({console,THREE:T,document:{createElement:()=>({getContext:()=>draw})}});
    for(const f of files)vm.runInContext(read(f),c);return c;};

test('Прячутся сразу несколько домов, и кондиционеры уходят вместе со стеной',async()=>{
    const c=load('city-render.js','city-ukraine.js'),root=new T.Group(),scene=new T.Group();
    for(const name of ['clean','rust']){const g=new T.Group();g.name=name;g.add(new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial()));scene.add(g);}
    const gltf={load:(url,done)=>{if(url.includes('aircon'))setImmediate(done,{scene});}};
    const u=c.createCityUkraine(T,{root,gltf,shared:new Set(),mobile:false,ground:()=>0,P:{street:{z:0},rot},tex:()=>new T.Texture()});
    const items=[...Array(8)].map((_,i)=>({t:'building',s:i%2?'house':'office',id:'h'+i,x:i*40,z:-6,r:0,w:12,d:9,h:9}));
    u.apply(items);const units=[];
    // Ждём сами кондиционеры, а не 20 мс: на загруженном компьютере их могло не хватить.
    for(let i=0;i<100&&!units.length;i++){await new Promise(r=>setTimeout(r,20));root.traverse(m=>{if(m.userData.owners)units.push(m);});}
    const shown=id=>{let n=0;for(const m of units)m.userData.owners.forEach((o,i)=>{if(o===id&&m.instanceMatrix.array[i*16+15]&&m.instanceMatrix.array[i*16+5])n++;});return n;};
    const with2=items.map(o=>o.id).filter(shown);assert.ok(with2.length>=2,'на домах есть кондиционеры');
    const [a,b]=with2,was=[shown(a),shown(b)];
    u.conceal([a,b]);assert.deepEqual([shown(a),shown(b)],[0,0]);
    u.conceal(b);assert.deepEqual([shown(a),shown(b)],[was[0],0]);
    u.conceal(null);assert.deepEqual([shown(a),shown(b)],was);
});
test('Столб и почтомат между камерой и комнатой прячутся, лавка и вещи сбоку остаются',()=>{
    const {cityFrontCut}=load('city-render.js'),o={x:0,z:0,r:0,w:10,d:8};
    const thing=(x,z,h)=>new T.Box3(new T.Vector3(x-.2,0,z-.2),new T.Vector3(x+.2,h,z+.2));
    const cut=cityFrontCut({rot},o,0,{x:0,z:12});
    assert.ok(cut(thing(1,7,4)));assert.ok(!cut(thing(1,7,.9)));assert.ok(!cut(thing(12,7,4)));assert.ok(!cut(thing(1,-9,4)));
    assert.equal(cityFrontCut({rot},o,0,{x:0,z:2}),null,'камера внутри: на улице ничего не прячем');
});
test('Пол квартиры выше самой высокой земли под домом',()=>{
    const {apartmentGround}=load('apartment-hall.js'),hill=(x,z)=>z<-4?1.2:.3;
    assert.equal(apartmentGround({x:0,z:0,r:0},{w:12,d:10},hill),1.2);
    assert.equal(apartmentGround({x:0,z:0,r:0},{w:12,d:6},hill),.3);
    assert.equal(apartmentGround({x:0,z:0,r:Math.PI/2},{w:12,d:6},hill),1.2,'дом повёрнут длинной стороной к горе');
});
test('Чужая надпись на витрине закрыта стеклом',()=>{
    const c=load('city-facades.js'),panes=vm.runInContext("cityModelPanes['corner-shop']",c);
    // BOZ на фото: по горизонтали −.9…1.6 м, по высоте 1.6…2.6 м от земли.
    const inside=(x,y)=>panes.some(([px,py,,w,h])=>Math.abs(x-px)<w/2&&Math.abs(y-py)<h/2);
    for(const x of [-.8,-.3,.2,.6,1,1.5])for(const y of [1.65,2.1,2.6])assert.ok(inside(x,y),x+','+y);
});
test('Значок «войти» стоит у двери, а не в ряду наверху, и не ведёт в пустой жилой дом',()=>{
    const hud=read('hud.css'),city=read('city.js');
    const row=hud.match(/#hud-activity #top-chips>\*([^{]*)\{\s*position:static!important/);
    assert.ok(row&&row[1].includes(':not(.world-pin)'));
    const opens=vm.runInNewContext('('+city.match(/const opens=(d=>[^;]+);/)[1]+')');
    assert.ok(!opens({b:{s:'house'}}));assert.ok(opens({b:{s:'school'}}));assert.ok(opens({room:{},b:{s:'house'}}));
});
test('Кнопка показывает ближайшее заведение, а не первое в списке',()=>{
    const src=read('property-menu.js').match(/function closest\(\)\{[\s\S]*?\n    \}/)[0],gaps={a:3.1,b:.4,c:9};
    const closest=vm.runInNewContext('('+src+')',{keys:['a','b','c'],catalog:{a:{},b:{},c:{}},sites:{gap:k=>gaps[k],near:k=>gaps[k]<3.45}});
    assert.equal(closest(),'b');
});
test('Доска объявлений не обещает «скоро» то, что уже работает',()=>{
    const city=read('city.js'),board=city.slice(city.indexOf("dlg.id='city-board'"),city.indexOf('going into a building'));
    assert.doesNotMatch(board,/скоро|следующем обновлении/i);
});
