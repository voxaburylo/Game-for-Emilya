'use strict';
// «Довести до идеала»: природа. Утки похожи на уток, зимой двор в снегу, окно зверя понятно
// без чтения, а мультяшных косули и хаски и плоских бабочек больше нет.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');
function load(files,out,extra={}){
    const c=vm.createContext({THREE,console,Math,...extra});c.globalThis=c;
    vm.runInContext(files.map(read).join('\n').replaceAll("'use strict';",'')+`;this.out={${out}};`,c);return c.out;
}
const birds=load(['bird-shapes.js'],'makeBirdGeometry,makeBirdMaterial,birdKinds');

test('Утка: одно гладкое тело, шея поднята, сидит в воде, а не стоит на лапах',()=>{
    for(const kind of ['duck','drake'])for(const low of [false,true]){
        const g=birds.makeBirdGeometry(kind,low),P=g.attributes.position,rig=g.attributes.rig,N=g.attributes.normal;
        let bottom=Infinity,top=-Infinity,back=-Infinity,outward=0,body=0;
        for(let i=0;i<P.count;i++){
            if(rig.getX(i)||rig.getW(i))continue;
            const y=P.getY(i),z=P.getZ(i);
            assert.ok(Number.isFinite(y)&&Number.isFinite(N.getY(i)));
            bottom=Math.min(bottom,y);top=Math.max(top,y);
            if(Math.abs(z)<.08){back=Math.max(back,y);body++;if(P.getX(i)*N.getX(i)>=-1e-4)outward++;}
        }
        // Игра ставит птицу на 3,5 см ниже поверхности воды.
        assert.ok(bottom<.02,kind+' висит над водой: '+bottom);
        assert.ok(top-back>.08,kind+' без шеи: '+(top-back));
        assert.ok(outward/body>.95,'стенки смотрят наружу');
    }
});
test('Шея утки гнётся плавно от груди к голове, клюв плоский и смотрит вперёд',()=>{
    const g=birds.makeBirdGeometry('drake',false),rig=g.attributes.rig,P=g.attributes.position,weights=new Set();
    let front=-1,at=0;
    for(let i=0;i<P.count;i++){weights.add(+rig.getZ(i).toFixed(2));if(P.getZ(i)>front){front=P.getZ(i);at=i;}}
    assert.ok([...weights].filter(w=>w>0&&w<1).length>=3);
    assert.equal(rig.getZ(at),1);
});
test('Сложенное крыло: прочие птицы как прежде, утке крыло ложится на спину',()=>{
    const shape=kind=>{const g=birds.makeBirdGeometry(kind,true),s={uniforms:{},vertexShader:'',fragmentShader:''};
        birds.makeBirdMaterial(kind,g).onBeforeCompile(s);return s.uniforms.foldShape.value.toArray();};
    assert.deepEqual(shape('crow'),[.05,.5,0]);
    assert.ok(shape('duck')[2]>0);
});
test('Снег ложится на забор, курятник, мостки и овощи; на овощах его меньше',()=>{
    const W=require('../walk/weather.js');
    const shader=m=>{const s={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <emissivemap_fragment>'};m.onBeforeCompile(s);return s.fragmentShader;};
    const full=W.patchSnow(new THREE.MeshLambertMaterial()),light=W.patchSnow(new THREE.MeshLambertMaterial(),.6);
    assert.match(shader(full),/wxSnow\*1\.3\)\*1\.00;/);assert.match(shader(light),/wxSnow\*1\.3\)\*0\.60;/);
    assert.notEqual(full.customProgramCacheKey(),light.customProgramCacheKey(),'разные программы видеокарты');
    const {wetPosts}=load(['fishing-piers.js'],'wetPosts',{riverLevel:4,WorldWeather:W});
    const deck=new THREE.MeshLambertMaterial();wetPosts(deck);assert.ok(deck.userData.snowCap);
    assert.match(read('farm.js'),/Object\.values\(looks\),\.\.\.Object\.values\(coopLooks\)\]\)globalThis\.WorldWeather\?\.patchSnow/);
    assert.match(read('farm.js'),/patchSnow\?\.\(part\.material\)/);
    assert.match(read('garden-plants.js'),/if\(!grass\)globalThis\.WorldWeather\?\.patchSnow\?\.\(material,\.6\)/);
});
test('Летают только настоящие бабочки, без плоских квадратов',()=>{
    assert.doesNotMatch(read('ambience.js'),/PlaneGeometry|updateButterflies/);
});
test('Окно зверя: еда и команды картинками, одна короткая строка слов, Escape закрывает',()=>{
    let panel,keys=[];
    const node=()=>({style:{},dataset:{},hidden:false,innerHTML:'',setAttribute(){},addEventListener(){},querySelector:()=>null});
    const document={head:{append(){}},body:{append(e){panel=e;}},createElement:node};
    const deer={type:'deer',x:0,z:-2,y:0,name:'',actor:{},trust:60,hunger:.9,tired:0,skills:{},spec:{body:.8},kind:{name:'Косуля',she:true,tame:true,food:{cabbage:22,apple:20}}};
    const horse={...deer,type:'horse',trust:100,tamed:true,name:'Зорька',skills:{come:.6,stay:.3,trick:0},kind:{name:'Дикая лошадь',tameName:'Лошадь',she:true,tame:true,food:{carrot:25,apple:20,corn:18}}};
    let bag={};
    const wildlife={animals:[deer],title:a=>a.name||a.kind.name,feeling:()=>'Почти ручная',trickName:()=>'Взбрыкни',commands:['come','stay','trick']};
    const {createAnimalCare}=load(['animal-care.js'],'createAnimalCare',{document,addEventListener:(k,f)=>keys.push(f)});
    const care=createAnimalCare({wildlife,earth:{quantity:id=>bag[id]||0},message(){},point:a=>({x:a.x,y:0,z:a.z,r:1})});
    const show=a=>{wildlife.animals=[a];assert.ok(care.tap({ray:new THREE.Ray(new THREE.Vector3(),new THREE.Vector3(0,0,-1))},{x:0,z:0}));return panel.innerHTML;};
    const words=html=>html.replace(/<[^>]*>/g,' ').split(/\s+/).filter(w=>/[а-яё]{3}/i.test(w)).length;
    let html=show(deer);
    assert.ok(words(html)<=5,html);
    assert.match(html,/food\.webp/,'голод картинкой');assert.match(html,/wild_feeder\.webp/,'кормушка картинкой');
    bag={carrot:3,apple:2,corn:2};html=show(horse);
    assert.equal(html.match(/data-care="feed"/g).length,2,'восемь кнопок, два ряда');
    assert.equal(html.match(/class="learned"/g).length,3);assert.match(html,/width:60%/);
    assert.equal(panel.hidden,false);keys.forEach(f=>f({key:'Escape'}));assert.equal(panel.hidden,true);
});
test('Косуля и хаски — из реалистичных оленя и волка, старых моделей нет',()=>{
    for(const id of ['deer','husky']){
        assert.ok(!fs.existsSync(path.join(__dirname,'../walk/models/'+id+'.glb')));
        assert.match(read('walk.js'),new RegExp(id+":'"+id+"-real'"));
    }
    assert.match(read('town-actors.js'),/loadForestActor\('husky',\.62,'husky-real'\)/);
});
