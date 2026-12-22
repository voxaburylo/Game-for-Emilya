'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {context,THREE,noop}=require('../tools/actor-harness');
context.Assets={need:async file=>file};
context.document.createElement=()=>({getContext:()=>({
    drawImage:noop,getImageData:()=>({data:[160,140,120,255]})
})});
THREE.TextureLoader.prototype.load=function(url,ready){
    const texture=new THREE.Texture({width:2048,height:2048});
    queueMicrotask(()=>ready?.(texture));
    return texture;
};
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/person.js'),'utf8'),context);
const Person=vm.runInContext('Person',context);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/person-look.js'),'utf8'),context);
const Look=vm.runInContext('PersonLook',context);
const ids=['resident','mark','lina','ilya'];
const winter={top:'winter_parka',bottom:'winter_trousers',hat:'winter_cap',shoes:'winter_boots'};
function garments(p){
    const out=[];
    p.scene.traverse(o=>{if(o.name==='worn-mh')out.push(o);});
    return out;
}

test('Every existing garment stays selectable and the four winter variants round-trip',()=>{
    const walk=path.join(__dirname,'../walk');
    const html=fs.readFileSync(path.join(walk,'people.html'),'utf8');
    const catalog=vm.runInNewContext('('+html.split('const WARD=')[1].split('const PIECES')[0].trim().slice(0,-1)+')');
    const names=Object.values(catalog).flat().map(([s])=>s);
    for(const file of fs.readdirSync(path.join(walk,'mh')).filter(f=>f.endsWith('.json')))
        assert.ok(names.includes(file.slice(0,-5)),file);
    for(const [slot,s] of Object.entries(winter))assert.ok(catalog[slot].some(([k,,sex])=>k===s&&!sex));
    for(const base of ids){
        const outfit={...winter,tint:{winter_parka:'#ff5555'}};
        const saved=JSON.parse(JSON.stringify(Look.clean({base,outfit})));
        const spec=Look.outfitSpec(Look.clean(saved).outfit);
        assert.deepEqual([...spec.mh].sort(),Object.values(winter).sort());
        assert.equal(spec.tint.winter_parka,outfit.tint.winter_parka);
    }
});

test('Knee dress stretches continuously across the lap on all four real skeletons',async()=>{
    for(const id of ids){
        const p=await Person.create(id);
        await p.dress({mh:['toigo_halter_dress_knee_length']});
        const [dress]=garments(p),g=dress.geometry,idx=g.index.array,q=g.attributes.position;
        const rest=Array.from({length:q.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(q,i));
        for(const pose of ['Idle','Walking_A','Sit_Chair_Idle']){
            p.mixer.stopAllAction();
            p.mixer.clipAction(p.clips.get(pose)).play();
            p.mixer.update(.3);p.root.updateMatrixWorld(true);
            const live=rest.map((_,i)=>dress.getVertexPosition(i,new THREE.Vector3()));
            let tested=0,worst=0;
            for(let i=0;i<idx.length;i++){
                const a=idx[i],b=idx[i%3===2?i-2:i+1],d=rest[a].distanceTo(rest[b]);
                // Ignore stitching under 5 mm and measure the centre 18 cm of the skirt.
                if(d<.005||rest[a].y>p.natural*.45||Math.abs(rest[a].x)>.09)continue;
                worst=Math.max(worst,live[a].distanceTo(live[b])/d);
                tested++;
            }
            assert.ok(tested>1000&&worst<2.25,id+' '+pose+' stretch '+worst);
        }
        p.dispose();
    }
});

test('Winter boots replace stock shoes, keep a full toe and restore the original pair',async()=>{
    for(const id of ids){
        const p=await Person.create(id);
        const stock=p.meshes.filter(m=>new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position).max.y<.4);
        assert.equal(stock.length,id==='resident'?0:1);
        const original=p.skin.geometry.attributes.position.array.slice();
        await p.dress(Look.outfitSpec(winter));
        assert.ok(stock.every(m=>!m.visible));
        const pieces=Object.fromEntries(garments(p).map(m=>[m.userData.garment,m]));
        assert.deepEqual(Object.keys(pieces).sort(),Object.values(winter).sort());
        const boot=pieces.winter_boots;
        const bounds=new THREE.Box3().setFromBufferAttribute(boot.geometry.attributes.position);
        assert.ok(bounds.max.z-bounds.min.z>.20&&bounds.min.y<.01,id+' foot');
        assert.ok(boot.material.roughness<pieces.winter_cap.material.roughness);
        assert.ok(pieces.winter_cap.material.normalMap);
        assert.deepEqual(p.skin.geometry.attributes.position.array,original);
        await p.dress({});
        assert.ok(stock.every(m=>m.visible));
        assert.equal(garments(p).length,0);
        assert.equal(p.skin.geometry.getAttribute('aHide'),undefined);
        p.dispose();
    }
});

test('Partial saves and a failed download leave a complete outfit on screen, then allow retry',async()=>{
    const p=await Person.create('resident');
    await p.dress({mh:['mindfront_patrol_cap']});
    const old=garments(p);
    assert.equal(old.length,3);
    const saved=p.outfit,mask=p.skin.geometry.attributes.aHide;
    const need=context.Assets.need;
    let interrupted=false;
    context.Assets.need=async file=>{
        if(file==='mh/cortu_cargo_pants.bin'){
            interrupted=true;
            assert.deepEqual(garments(p),old);
            assert.equal(p.outfit,saved);
            throw new Error('offline');
        }
        return file;
    };
    const spec={mh:['toigo_fisherman_sweater','cortu_cargo_pants']};
    try{await assert.rejects(p.dress(spec),/offline/);}
    finally{context.Assets.need=need;}
    assert.ok(interrupted);
    assert.deepEqual(garments(p),old);
    assert.equal(p.skin.geometry.attributes.aHide,mask);
    await p.dress(spec);
    assert.deepEqual(garments(p).map(o=>o.userData.garment),spec.mh);
    p.dispose();
});

test('The flapper dress has no unbound vertices on Mark, including tassels',async()=>{
    const p=await Person.create('mark');
    await p.dress({mh:['aethelraed_flapper_dress']});
    const weights=garments(p)[0].geometry.attributes.skinWeight.array;
    for(let i=0;i<weights.length;i+=4)
        assert.ok(Math.abs(weights[i]+weights[i+1]+weights[i+2]+weights[i+3]-1)<.001,'vertex '+i/4);
    p.dispose();
});

test('A plain jersey replaces the logo before tinting without changing the atlas or Mark’s shirt',async()=>{
    for(const id of ids){
        const p=await Person.create(id);
        const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,
            fragmentShader:THREE.ShaderLib.standard.fragmentShader};
        p.material.onBeforeCompile(shader);
        if(id==='mark')assert.doesNotMatch(shader.fragmentShader,/jerseyPanel/);
        else{
            assert.match(shader.vertexShader,/jerseyPanel=.*uv.x>=.5/);
            const at=shader.fragmentShader.indexOf('diffuse*jerseyColor');
            assert.ok(at>=0&&at<shader.fragmentShader.indexOf('uCloth.w>.5'));
        }
        p.dispose();
    }
    const p=await Person.create('resident');
    await p.dress({mh:['female_casualsuit01'],tint:{female_casualsuit01:'#afccee'}});
    const [tee]=garments(p);
    const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,
        fragmentShader:THREE.ShaderLib.standard.fragmentShader};
    tee.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader,/diffuse\*threadColor/);
    assert.equal(tee.material.color.getHexString(),'afccee');
    // Both turned sleeve openings are bound to a single arm each.
    const {position,skinWeight,skinIndex}=tee.geometry.attributes;
    for(const side of ['l','r']){
        const arm=tee.skeleton.bones.findIndex(b=>b.name==='upperarm'+side);
        let cuff=0;
        for(let i=0;i<position.count;i++){
            if(position.getY(i)<1.1||Math.abs(position.getX(i))<.215)continue;
            if(skinIndex.getX(i)===arm&&skinWeight.getX(i)===1)cuff++;
        }
        assert.ok(cuff>=20,side+' sleeve');
    }
    p.dispose();
});

test('Shoe socks tuck under slim jeans without narrowing the shoes or bare calves',async()=>{
    const p=await Person.create('resident');
    async function shoes(bottom){
        await p.dress({mh:['toigo_basic_tucked_t-shirt',bottom,'shoes01']});
        return garments(p).find(m=>m.userData.garment==='shoes01').geometry.attributes.position;
    }
    const visible=await shoes('cortu_jeans_shorts'),tucked=await shoes('elvs_jeans_straight_leg');
    await p.dress({mh:['female_casualsuit02','shoes01']}); // The second casual suit has shorts.
    assert.deepEqual(garments(p)[1].geometry.attributes.position.array,visible.array);
    const ring=new THREE.Box3(),narrow=new THREE.Box3();
    for(let i=0;i<visible.count;i++){
        const a=new THREE.Vector3().fromBufferAttribute(visible,i);
        const b=new THREE.Vector3().fromBufferAttribute(tucked,i);
        if(a.y<.10)assert.deepEqual(a,b);
        if(a.y>.18&&a.x>0){ring.expandByPoint(a);narrow.expandByPoint(b);}
    }
    const width=box=>box.max.x-box.min.x;
    assert.ok(width(ring)>.06&&width(narrow)>.03&&width(narrow)<width(ring)*.65);
    p.dispose();
});

vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/outfit-sets.js'),'utf8'),context);
const Sets=vm.runInContext('OutfitSets',context);

test('Десять образів зберігають колір, взуття й окуляри на всіх чотирьох героях',()=>{
    assert.deepEqual(Array.from(Sets.sets,s=>s.id),
        ['school','sport','party','rain','beach','sleep','farm','garage','chef','doctor']);
    for(const set of Sets.sets){
        assert.ok(set.items.shoes&&(set.items.suit||set.items.top&&set.items.bottom));
        assert.ok([3,4].includes(set.colors.length));
        assert.equal(new Set(set.colors).size,set.colors.length);
        for(const base of ids)for(let i=0;i<set.colors.length;i++){
            const o=Sets.outfit(set,i,'punkduck_glasses_modern_form');
            const saved=Look.clean(JSON.parse(JSON.stringify({base,outfit:o})));
            assert.equal(Sets.selected(set,saved.outfit),i);
            assert.equal(saved.outfit.glasses,o.glasses);
            assert.ok(Object.values(o.tint).includes(set.colors[i]));
            const file=path.join(__dirname,'../walk/mh/previews',base+'-'+set.id+'-'+i+'.webp');
            assert.equal(fs.readFileSync(file).toString('ascii',8,12),'WEBP');
        }
    }
});

test('Комплекти використовують об’ємний одяг і змінюють колір без повторної примірки',async()=>{
    const p=await Person.create('resident');
    for(const set of Sets.sets){
        const spec=Look.outfitSpec(Sets.outfit(set,0));
        await p.dress(spec);
        const before=garments(p),mask=p.skin.geometry.attributes.aHide;
        assert.deepEqual(before.map(m=>m.userData.garment).sort(),Array.from(spec.mh).sort());
        for(const m of before)assert.ok(m.isSkinnedMesh&&m.geometry.attributes.position.count>100);
        for(const i of [1,2,0]){
            const next=Look.outfitSpec(Sets.outfit(set,i));
            await p.dress(next);
            assert.equal(mask,p.skin.geometry.attributes.aHide);
            for(const [j,m] of garments(p).entries()){
                assert.equal(m,before[j]);
                const tint=next.tint[m.userData.garment];
                if(tint)assert.equal('#'+m.material.color.getHexString(),tint);
            }
        }
    }
    await p.dress({mh:['toigo_basic_tucked_t-shirt','elvs_jeans_straight_leg','shoes01']});
    assert.equal(garments(p).length,3);
    p.dispose();
});

test('Поділ спідниці не утворює виступу на кроці й огортає коліна лише сидячи',async()=>{
    for(const id of ids){
        const p=await Person.create(id),sk=p.skin.skeleton;
        const joint=name=>new THREE.Vector3().setFromMatrixPosition(
            sk.boneInverses[sk.bones.indexOf(p.bones[name])].clone().invert()).applyMatrix4(p.skin.bindMatrix.clone().invert());
        const hip=joint('thighl'),knee=joint('shinl'),length=hip.y-knee.y;
        for(const slug of ['elvs_pencil_skirt','toigo_tiered_mini_skirt']){
            await p.dress({mh:['toigo_basic_tucked_t-shirt',slug]});
            const skirt=garments(p)[1],q=skirt.geometry.attributes.position;
            let tip=-Infinity,hem=Infinity;
            for(let i=0;i<q.count;i++){
                if(Math.abs(q.getY(i)-knee.y)<.066&&Math.abs(q.getX(i))<.085)
                    tip=Math.max(tip,(q.getZ(i)-knee.z)/length);
                hem=Math.min(hem,(q.getY(i)-knee.y)/length);
            }
            // Side pressure from the wrist must not expose skin beneath the skirt.
            const {position,aHide}=p.scene.getObjectByName('worn-skinLegs').geometry.attributes;
            let covered=0;
            for(let i=0;i<position.count;i++){
                const y=position.getY(i)-hip.y;
                if(Math.abs(position.getX(i))>.22||y<-.07||y>(slug==='toigo_tiered_mini_skirt'?.10:-.03))continue;
                assert.equal(aHide.getX(i),1,id+' '+slug+' hip');
                covered++;
            }
            assert.ok(covered>0);
            if(slug==='elvs_pencil_skirt')assert.ok(tip>.12&&tip<.32,id+' '+tip);
            else assert.ok(hem>0&&hem<.18,id+' '+hem);
            const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,
                fragmentShader:THREE.ShaderLib.standard.fragmentShader};
            skirt.material.onBeforeCompile(shader);
            for(const pose of ['Idle','Walking_A','Sit_Chair_Idle']){
                p.mixer.stopAllAction();
                p.mixer.clipAction(p.clips.get(pose)).play();
                p.mixer.update(.19);p.root.updateMatrixWorld(true);
                skirt.onBeforeRender();
                assert.equal(shader.uniforms.lap.value.w,pose==='Sit_Chair_Idle'?1:0,id+' '+pose);
            }
        }
        await p.dress(Look.outfitSpec(winter));
        const q=garments(p).find(m=>m.userData.garment==='winter_parka').geometry.attributes.position;
        const neck=joint('neck'),shoulder=joint('upperarml');
        let width=0;
        for(let i=0;i<q.count;i++)if(q.getY(i)>neck.y-.025)width=Math.max(width,Math.abs(q.getX(i)));
        assert.ok(width/shoulder.x<1.12&&width/shoulder.x>.72,id+' '+width);
        p.dispose();
    }
});

test('Після оптимізації пам’яті візерунок та оздоблення залишаються на місці',async()=>{
    const p=await Person.create('lina');
    const set=Sets.sets.find(s=>s.id==='garage');
    await p.dress(Look.outfitSpec(Sets.outfit(set,0)));
    p.set('weight',.75);
    const shirt=garments(p).find(m=>m.userData.garment==='garage_shirt');
    const original=shirt.geometry.attributes.cutAt.array.slice();
    p.freeze();
    const {cutAt,position}=shirt.geometry.attributes;
    assert.deepEqual(cutAt.array,original);
    assert.notDeepEqual(position.array,original);
    const sh={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,
        fragmentShader:THREE.ShaderLib.standard.fragmentShader};
    shirt.material.onBeforeCompile(sh);
    assert.match(sh.vertexShader,/cutPosition=cutAt/);
    await p.dress(Look.outfitSpec(Sets.outfit(set,1)));
    assert.equal(garments(p).find(m=>m.userData.garment==='garage_shirt'),shirt);
    p.dispose();
});
