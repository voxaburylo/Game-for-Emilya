'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../walk');
const source=fs.readFileSync(path.join(dir,'person-look.js'),'utf8');
const store=new Map();
const {look,SL}=vm.runInNewContext(source+';({look:PersonLook,SL})',{
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}
});
const bases=['resident','mark','elina','lina','ilya'];
const parts=['face','hair','body','cloth'];
function random(i){
    let seed=Math.imul(113+i,0x343fd);
    return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
const scalarKeys=new Set(SL.body.map(d=>d[0]));
function partOf(s,part){
    const body=part==='body';
    if(part==='hair')return [s.hairStyle,s.hairColor];
    if(part==='cloth')return [s.outfit,s.costume,s.cloth,s.trim,s.veil];
    const shape=Object.fromEntries(Object.entries(s.shape).filter(([k])=>scalarKeys.has(k)===body));
    return body?[shape,s.height]:[shape,s.skin,s.eyeColor,s.makeup];
}
test('200 образів з п’яти моделей мають природні пропорції, повний одяг і доступні файли',()=>{
    const unique=new Set(),garments=new Set();
    for(let i=0;i<200;i++){
        const base=bases[i%5],input=look.clean({base});
        const s=look.roll(input,'all',{},random(i));
        assert.equal(s.base,base);
        assert.ok(look.eyes.includes(s.eyeColor));
        assert.ok(s.skin&&s.hairColor&&s.cloth);
        const restored=look.clean(s);
        assert.equal(restored.eyeColor,s.eyeColor);
        assert.deepEqual(restored.outfit,s.outfit);
        unique.add(JSON.stringify(s));
        if(base==='elina'){
            assert.deepEqual(Object.keys(s.shape).sort(),['browLift','smile']);
            assert.ok(s.height>=1.1&&s.height<=1.3&&s.trim&&!s.makeup&&!s.outfit);
            assert.equal(restored.costume,s.costume);
            const model=look.modelPath(base,s).split('?')[0];
            assert.ok(fs.existsSync(path.join(dir,model)));
        }else{
            assert.ok(s.height>=1.56&&s.height<=1.87);
            assert.ok(s.hairStyle>=-1&&s.hairStyle<36);
            for(const [k,n] of Object.entries(s.shape)){
                assert.ok(Math.abs(n)<=.42,k);
                assert.equal(restored.shape[k]||0,n||0,k);
            }
            const o=s.outfit;
            assert.ok(o.shoes);
            assert.equal(Number(!!o.suit)+Number(!!o.dress)+Number(!!(o.top&&o.bottom)),1);
            const female=base==='resident'||base==='lina';
            if(o.suit)assert.equal(o.suit.startsWith('female_'),female);
            if(o.dress)assert.ok(female);
            for(const id of look.outfitSpec(o).mh)garments.add(id);
        }
    }
    assert.equal(unique.size,200);
    for(const id of garments){
        const info=JSON.parse(fs.readFileSync(path.join(dir,'mh',id+'.json')));
        for(const name of [id+'.bin',info.tex,info.nrm].filter(Boolean))
            assert.ok(fs.statSync(path.join(dir,'mh',name)).size>0,name);
    }
});
test('Кубик змінює тільки вибрану частину. Замки діють окремо й разом, чернетка не перезаписує збереження',()=>{
    for(const base of bases){
        look.save({name:'Мій герой',base,costume:'rumi',shape:{nose_depth:.5,muscle:.23},glasses:2});
        const before=store.get('riverside.look'),s=look.mine();
        for(const part of parts){
            const next=look.roll(s,part,{},random(9));
            assert.equal(next.name,s.name);
            assert.equal(next.glasses,s.glasses);
            for(const key of parts){
                const check=key===part?assert.notDeepEqual:assert.deepEqual;
                check(partOf(s,key),partOf(next,key),base+' '+part+' '+key);
            }
            assert.deepEqual(look.roll(s,part,{[part]:true}),s);
        }
        for(let mask=0;mask<16;mask++){
            const locks=Object.fromEntries(parts.map((p,j)=>[p,!!(mask&1<<j)]));
            const next=look.roll(s,'all',locks,random(mask));
            for(const k of parts)if(locks[k])assert.deepEqual(partOf(next,k),partOf(s,k));
        }
        assert.deepEqual(s,look.mine());
        assert.equal(store.get('riverside.look'),before);
    }
});
test('Обличчя мешканця стале після повторної появи, професійне вбрання та картки гравців збережені',()=>{
    const old=JSON.stringify(look.presets),base=look.presets[1];
    const keys=Array.from({length:100},(_,i)=>'street-'+i);
    const people=keys.map(key=>look.citizen(base,key));
    assert.equal(new Set(people.map(p=>JSON.stringify(p.shape))).size,100);
    for(const key of keys.reverse()){
        const p=look.citizen(base,key);
        assert.deepEqual(p,people[+key.split('-')[1]]);
        assert.deepEqual(p.outfit,base.outfit);
        assert.equal(p.height,base.height);
    }
    const kid=look.citizen(base,'school-1',true);
    assert.equal(kid.shape.muscle,0);
    assert.ok(!kid.makeup.lip);
    assert.equal(JSON.stringify(look.presets),old);
    assert.ok(!('eyeColor' in look.clean({base:'mark',eyeColor:'bad'})));
});
test('Різні працівники на спільній моделі мають власні риси і незалежний колір очей',async()=>{
    const {THREE,context}=require('../tools/actor-harness');
    vm.runInContext(source,context);
    async function portrait(key){
        const actor=await context.loadForestActor('resident',1.78,'mark',null,{savedFace:false,portraitKey:key});
        let head;
        actor.body.traverse(m=>{if(m.geometry?.userData.portrait==='mark')head=m;});
        const positions=head.geometry.attributes.position.array;
        const shader={uniforms:{},fragmentShader:THREE.ShaderLib.standard.fragmentShader};
        head.material.onBeforeCompile(shader);
        const iris=shader.uniforms.irisColor.value;
        assert.equal('#'+iris.getHexString(),look.citizen({base:'mark'},key).eyeColor);
        return {positions,iris};
    }
    const doctor=await portrait('clinic-exam'),teacher=await portrait('school-teacher');
    const again=await portrait('clinic-exam');
    assert.deepEqual(again.positions,doctor.positions);
    assert.ok(Math.abs(doctor.positions.length-teacher.positions.length)<doctor.positions.length*.01);
    assert.ok(doctor.positions.some((v,i)=>v!==teacher.positions[i]));
    assert.notEqual(again.iris,doctor.iris);
});

test('На прозорому полотні редактора волосся не стає білим ореолом',async()=>{
    const {THREE,context}=require('../tools/actor-harness');
    const actor=await context.loadForestActor('resident',1.78,'mark',null,{savedFace:false});
    let head;
    actor.body.traverse(m=>{if(m.geometry?.userData.portrait==='mark')head=m;});
    for(const [alpha,smooth] of [[0,false],[1,true]]){
        const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
        head.material.onBeforeCompile(shader,{getContextAttributes:()=>({antialias:true}),getClearAlpha:()=>alpha});
        assert.equal(head.material.alphaToCoverage,smooth);
    }
});
