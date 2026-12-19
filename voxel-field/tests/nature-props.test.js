'use strict';
// Мшистые камни, пни, брёвна, папоротники и цветы Poly Haven (walk/nature-props.js).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE0=require('../walk/three.min.js');

function load(extra={}){
    const ctx=vm.createContext({console,Math,riverLevel:2,...extra});
    vm.runInContext(fs.readFileSync(path.join(WALK,'nature-props.js'),'utf8')+'\nthis.NATURE_PROPS=NATURE_PROPS;',ctx);
    return ctx;
}

function glbNames(file){
    const buf=fs.readFileSync(file),len=buf.readUInt32LE(12);
    const json=JSON.parse(buf.subarray(20,20+len).toString('utf8'));
    return {json,names:new Set(json.nodes.map(n=>n.name))};
}

test('Все модели природы есть в nature-props.glb, картинки сжаты в KTX2, источник указан',()=>{
    const {NATURE_PROPS}=load();
    const {json,names}=glbNames(path.join(WALK,'models/nature-props.glb'));
    for(const name of Object.keys(NATURE_PROPS))assert.ok(names.has(name),name);
    assert.ok(json.extensionsUsed.includes('KHR_texture_basisu'));
    // Лёгкие модели: ни одна не тяжелее 2000 треугольников.
    for(const m of json.meshes)for(const p of m.primitives){
        const tris=json.accessors[p.indices].count/3;
        assert.ok(tris<=2000,m.name+' '+tris);
    }
    const credits=fs.readFileSync(path.join(WALK,'models/CREDITS.md'),'utf8');
    for(const id of ['rock_moss_set_01','tree_stump_01','dead_tree_trunk','fern_02','celandine_01'])assert.ok(credits.includes(id),id);
});

test('Клетка всегда даёт одно и то же, в лесу пни/брёвна/камни, на лугу цветы',()=>{
    const {natureCell}=load();
    const a=JSON.stringify(natureCell(12,-7,{grove:.6,y:10}));
    assert.equal(JSON.stringify(natureCell(12,-7,{grove:.6,y:10})),a);
    const count=(ctx,re)=>{let n=0;for(let i=0;i<60;i++)for(let j=0;j<60;j++)for(const it of natureCell(i,j,ctx))if(re.test(it.name))n++;return n;};
    assert.ok(count({grove:.6,y:10},/stump|log|moss_rock/)>count({grove:0,y:10},/stump|log|moss_rock/)*2);
    assert.ok(count({grove:0,y:10},/celandine|dandelion|periwinkle/)>count({grove:.6,y:10},/celandine|dandelion|periwinkle/));
    // Высоко в горах — только камни.
    assert.equal(count({grove:0,y:33},/fern|nettle|celandine|dandelion|periwinkle|weed|stump|log/),0);
});

function scene({home=false,allow=()=>1,plants=[],mobile=false}={}){
    const meshes=[];
    const THREE=Object.assign(Object.create(THREE0),{GLTFLoader:class{load(url,ok){
        const root=new THREE0.Group();
        const {NATURE_PROPS}=ctx;
        for(const name of Object.keys(NATURE_PROPS)){
            const m=new THREE0.Mesh(new THREE0.BoxGeometry(1,.5,.4).translate(0,.25,0),new THREE0.MeshStandardMaterial());
            m.name=name;root.add(m);
        }
        ok({scene:root});
    }}});
    const ctx=load();
    const added=[];
    const field={home:()=>home,groveMask:(x,z)=>x<0?.7:0,trailDistance:()=>9,prop:()=>null,extras:()=>[]};
    const earth={revision:0,terrainRevision:0,wildRevision:0,felled:new Set(),scraped:new Set(),foundationAt:()=>false,bedAt:()=>false,landscapeAt:()=>false};
    const props=ctx.createNatureProps(THREE,{scene:{add:m=>added.push(m)},mobile,ground:()=>5,allow,field,earth,world:{plants}});
    return {props,added,earth};
}

test('Вокруг жителя появляются вещи, большие — твёрдые; пусто там, где траве нельзя',()=>{
    const {props}=scene();
    props.update(0,0);
    const c=props.count();
    assert.ok(c.n>40,'вещей '+c.n);
    assert.ok(c.by.stump_a||c.by.stump_b);
    const out=[];props.solids(-40,-40,40,40,out);
    assert.ok(out.length>3&&out.every(s=>s.rock));
    const none=scene({allow:()=>0});none.props.update(0,0);
    assert.equal(none.props.count().n,0);
});

test('У домов в долине вещи только рядом с уже растущими дикими растениями',()=>{
    const empty=scene({home:true});empty.props.update(0,0);
    assert.equal(empty.props.count().n,0);
    const wild=scene({home:true,plants:[[3,4,'wild_fern',0],[-9,6,'forest_oak',0]]});wild.props.update(0,0);
    const n=wild.props.count().n;
    assert.ok(n>0&&n<40,'вещей '+n);
});

test('На телефоне вещей меньше',()=>{
    const pc=scene();pc.props.update(0,0);
    const phone=scene({mobile:true});phone.props.update(0,0);
    assert.ok(phone.props.count().n<pc.props.count().n*.6);
});
