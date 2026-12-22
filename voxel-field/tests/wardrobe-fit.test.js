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
