'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const THREE=require('../walk/three.min.js');
const {WALK}=require('../tools/harness');
const S=require('../walk/phone-shadows.js');

test('Тени на телефоне: включены в «Авто»/«Высокое» на сильных, выключены в «Эко», на слабых и на ПК',()=>{
    const strong={mobile:true,enhanced:true,webgl2:true,maxSide:8192};
    assert.equal(S.phoneShadowPlan({...strong,mode:'auto'}).enabled,true);
    assert.equal(S.phoneShadowPlan({...strong,mode:'auto'}).size,1536);
    assert.equal(S.phoneShadowPlan({...strong,mode:'high'}).size,2048);
    assert.equal(S.phoneShadowPlan({...strong,mode:'auto',appleWebKit:true}).enabled,false,'iPhone/iPad: WebKit строит программы в кадре');
    assert.equal(S.isAppleWebKit({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 CriOS/131.0 Mobile/15E148 Safari/604.1'}),true);
    assert.equal(S.isAppleWebKit({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',maxTouchPoints:5}),true,'iPad как Mac');
    assert.equal(S.isAppleWebKit({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',maxTouchPoints:0}),false,'Mac');
    assert.equal(S.isAppleWebKit({userAgent:'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'}),false,'Android');
    assert.equal(S.phoneShadowPlan({...strong,mode:'eco'}).enabled,false);
    assert.equal(S.phoneShadowPlan({...strong,enhanced:false,mode:'auto'}).enabled,false,'≤4 ГБ / 2 ядра');
    assert.equal(S.phoneShadowPlan({...strong,webgl2:false}).enabled,false);
    assert.equal(S.phoneShadowPlan({...strong,maxSide:2048}).enabled,false);
    assert.equal(S.phoneShadowPlan({...strong,mobile:false}).enabled,false,'у ПК своя тень каждый кадр');
    const p=S.phoneShadowPlan({...strong,mode:'auto'});
    // Карта шире дымки телефона (63 м) не нужна, но должна закрывать 25 м вокруг героя.
    assert.ok(p.reach*2>=60&&p.reach*2<=80);
    assert.ok(p.reach*.7-p.move>=15,'тень не обрывается рядом с героем до перерисовки');
});

test('Центр карты стоит на сетке текселей в осях солнца: при переезде края не дрожат',()=>{
    const dir={x:-38,y:92,z:26},texel=72/1536;
    const {right,up}=S.shadowBasis(dir);
    // Оси такие же, как у камеры тени three.js (lookAt, верх +Y).
    const cam=new THREE.OrthographicCamera();cam.position.set(dir.x,dir.y,dir.z);cam.lookAt(0,0,0);cam.updateMatrixWorld();
    const ex=new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld,0),ey=new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld,1);
    assert.ok(Math.abs(ex.x-right.x)+Math.abs(ex.y-right.y)+Math.abs(ex.z-right.z)<1e-9);
    assert.ok(Math.abs(ey.x-up.x)+Math.abs(ey.y-up.y)+Math.abs(ey.z-up.z)<1e-9);
    for(const p of [{x:3.217,y:4.6,z:36.9},{x:-150.3,y:22.1,z:-90.77},{x:64.01,y:9.3,z:4.49}]){
        const q=S.snapToTexels(p,dir,texel);
        const u=right.x*q.x+right.y*q.y+right.z*q.z,v=up.x*q.x+up.y*q.y+up.z*q.z;
        assert.ok(Math.abs(u/texel-Math.round(u/texel))<1e-6&&Math.abs(v/texel-Math.round(v/texel))<1e-6);
        assert.ok(Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z)<=texel,'сдвиг меньше текселя');
    }
});

test('Карта перерисовывается, только когда герой ушёл на 10 м или поднялся на 3 м',()=>{
    const b={x:0,y:5,z:0};
    assert.equal(S.shadowStale(null,b),true);
    assert.equal(S.shadowStale(b,{x:6,y:5,z:6}),false);
    assert.equal(S.shadowStale(b,{x:8,y:5,z:7}),true);
    assert.equal(S.shadowStale(b,{x:0,y:8.5,z:0}),true);
});

test('Телефонный PCF читает 4 текселя вместо 17 и не трогает остальной шейдер',()=>{
    const src=THREE.ShaderChunk.shadowmap_pars_fragment,out=S.phonePcfChunk(src);
    const pcf=s=>s.slice(s.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'),s.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'));
    assert.equal((pcf(src).match(/texture2DCompare/g)||[]).length,17);
    assert.equal((pcf(out).match(/texture2DCompare/g)||[]).length,4);
    assert.equal(out.slice(out.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )')),src.slice(src.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )')));
    assert.equal(S.phonePcfChunk(out),S.phonePcfChunk(S.phonePcfChunk(out)),'повторная правка ничего не ломает');
});

function fakeRenderer(){
    const map={enabled:false,autoUpdate:true,needsUpdate:false,type:0,passes:0,drawn:[]};
    const scene=new THREE.Scene();
    map.render=(lights,s)=>{if(!map.enabled||(!map.autoUpdate&&!map.needsUpdate))return;map.passes++;
        map.drawn=[];s.traverseVisible(o=>{if(o.isMesh&&o.castShadow)map.drawn.push(o);});map.needsUpdate=false;};
    return {renderer:{shadowMap:map},scene,map};
}
function frame(r,scene,sun){
    scene.updateMatrixWorld(true);
    // Как в three.js: матрицы камеры тени считаются при рисовании карты.
    sun.shadow.updateMatrices(sun);
    r.shadowMap.render([sun],scene,null);
}

test('Карта рисуется один раз, движущееся в неё не попадает, мир меняется — перерисовка',()=>{
    let t=0;const {renderer,scene,map}=fakeRenderer();
    const sun=new THREE.DirectionalLight();sun.position.set(-38,92,26);scene.add(sun,sun.target);
    const plan=S.phoneShadowPlan({mobile:true,enhanced:true,mode:'auto'});
    let rev=0;
    const ps=S.createPhoneSunShadow(THREE,{renderer,scene,sun,plan,revision:()=>rev,now:()=>t});
    assert.equal(map.enabled,true);assert.equal(map.autoUpdate,false);assert.equal(map.type,THREE.PCFShadowMap);
    assert.equal(sun.castShadow,true);assert.equal(sun.userData.phoneShadow,true);
    const box=(x,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshLambertMaterial());m.position.set(x,1,z);m.castShadow=true;scene.add(m);return m;};
    const house=box(3,3),car=box(-4,2),far=box(400,400);
    const person=new THREE.SkinnedMesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial());person.castShadow=true;scene.add(person);
    const hero={x:0,y:0,z:0};
    assert.equal(sun.userData.shadowIdle,true);
    ps.bake(hero);
    assert.equal(sun.userData.shadowIdle,false,'кадр с картой: городу нужны дома за камерой');
    frame(renderer,scene,sun);
    assert.equal(map.passes,1);assert.equal(sun.userData.shadowIdle,true);
    assert.ok(map.drawn.includes(house)&&map.drawn.includes(car));
    assert.ok(!map.drawn.includes(person),'жители и звери — без карты (у них свои пятна)');
    assert.equal(person.castShadow,true,'флаг возвращается после прохода');
    assert.equal(ps.drawn,2,'далёкий дом за картой не отслеживается');
    // Стоим: 100 кадров без прохода тени.
    for(let i=0;i<100;i++){t+=16;ps.update(hero,{x:0,y:0,z:1});frame(renderer,scene,sun);}
    // Направление камеры чуть сдвигает центр (на 10 м вперёд), но в пределах порога.
    assert.ok(map.passes<=2,'стоя карта не перерисовывается каждый кадр');
    const passes=map.passes;
    // Машина уехала: перерисовка без неё, и больше не попадает в карту.
    car.position.x+=3;
    for(let i=0;i<60;i++){t+=16;ps.update(hero,{x:0,y:0,z:1});frame(renderer,scene,sun);}
    assert.equal(map.passes,passes+1);
    assert.ok(!map.drawn.includes(car)&&map.drawn.includes(house));
    // Стройка/копание: revision.
    rev++;
    for(let i=0;i<60;i++){t+=16;ps.update(hero,{x:0,y:0,z:1});frame(renderer,scene,sun);}
    assert.equal(map.passes,passes+2);
    // Идём: не чаще раза в 0,7 с и только когда ушли.
    let walked=0;
    for(let i=0;i<300;i++){t+=16;hero.x+=.08;ps.update(hero,{x:1,y:0,z:0});frame(renderer,scene,sun);walked+=.08;}
    // Поворот камеры (вперёд → вбок) сдвигает центр сразу, дальше — раз в 10 м.
    const redraws=map.passes-passes-2;
    assert.ok(redraws>=2&&redraws<=Math.ceil(walked/10)+1,'перерисовок на '+walked.toFixed(0)+' м: '+redraws);
    // Другая сцена (снимок, превью) не забирает перерисовку мира.
    rev++;for(let i=0;i<60;i++){t+=16;ps.update(hero,{x:1,y:0,z:0});}
    const other=new THREE.Scene();const before=map.passes;
    renderer.shadowMap.render([sun],other,null);
    assert.equal(map.passes,before);assert.equal(map.needsUpdate,true);
});

test('Центр карты стоит на сетке текселей и после перерисовки',()=>{
    const {renderer,scene}=fakeRenderer();
    const sun=new THREE.DirectionalLight();sun.position.set(-38,92,26);scene.add(sun,sun.target);
    const ps=S.createPhoneSunShadow(THREE,{renderer,scene,sun,plan:S.phoneShadowPlan({mobile:true,enhanced:true,mode:'auto'}),now:()=>0});
    ps.bake({x:12.345,y:3.2,z:-7.81});
    const {right,up}=S.shadowBasis(sun.position.clone().sub(sun.target.position));
    const texel=72/ps.size,p=sun.target.position;
    const u=right.x*p.x+right.y*p.y+right.z*p.z,v=up.x*p.x+up.y*p.y+up.z*p.z;
    assert.ok(Math.abs(u/texel-Math.round(u/texel))<1e-6&&Math.abs(v/texel-Math.round(v/texel))<1e-6);
    ps.setMode('high');assert.equal(sun.shadow.mapSize.x,2048);
    ps.setMode('auto');assert.equal(sun.shadow.mapSize.x,1536);
});

test('walk.js: решение о тенях телефона — один раз при старте, до сборки программ; первая карта — за экраном загрузки',()=>{
    const src=fs.readFileSync(path.join(WALK,'walk.js'),'utf8');
    const plan=src.indexOf('phoneShadowPlan('),enabled=src.indexOf('renderer.shadowMap.enabled=!mobile||phonePlan.enabled');
    assert.ok(plan>0&&enabled>plan);
    assert.equal((src.match(/shadowMap\.enabled\s*=/g)||[]).length,1,'включатель тени не меняется в игре');
    const bake=src.indexOf('phoneShadow.bake(resident.position)'),warm=src.indexOf('await gpuWarm.now()'),draw=src.indexOf('gpuWarm.draw()');
    assert.ok(bake>0&&bake<warm&&warm<draw,'первая карта рисуется в gpuWarm.draw()');
    const html=fs.readFileSync(path.join(WALK,'index.html'),'utf8');
    assert.ok(html.indexOf('phone-shadows.js')>0&&html.indexOf('phone-shadows.js')<html.indexOf('walk.js?v='));
    // Город держит дома за камерой видимыми только в кадр, где рисуется карта.
    assert.match(fs.readFileSync(path.join(WALK,'city.js'),'utf8'),/sun\?\.castShadow&&!sun\.userData\.shadowIdle/);
    // «Ультра» на планшете не меняет размер телефонной карты.
    assert.match(fs.readFileSync(path.join(WALK,'hd-render.js'),'utf8'),/!sun\.userData\?\.phoneShadow/);
});
