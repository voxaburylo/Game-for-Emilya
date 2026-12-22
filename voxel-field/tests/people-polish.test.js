'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'../walk',file),'utf8');

test('Reading without furniture keeps both feet on the floor',()=>{
    const src=read('object-acts.js');
    const fallback=vm.runInNewContext(src.match(/const objectActFallback=[^;]+;/)[0]+'objectActFallback');
    assert.equal(fallback.read,'idle');
    assert.equal(fallback.sit,'sit');
});

const person=read('person.js');
function helper(name){
    const start=person.indexOf('function '+name+'(');
    assert.ok(start>=0);
    return vm.runInNewContext('('+person.slice(start,person.indexOf('\n    }',start)+6)+')',
        {THREE:require('../walk/three.min.js'),smooth:require('../walk/three.min.js').MathUtils.smoothstep});
}
test('The parka keeps its lining at the neckline',()=>{
    const lining=person.slice(person.indexOf('vec3 rim=cutPosition'),person.indexOf('float course=cutPosition',person.indexOf('vec3 rim=cutPosition')));
    assert.ok(lining.length>0);
    assert.doesNotMatch(lining,/discard/);
});
test('The winter shoulder tapers separately from the raincoat without shortening cuffs',()=>{
    const fit=helper('fitHood');
    function width(winter){
        const P=[.21,1.46,0,.56,1.18,0];
        fit({J:{n:2},tris:[]},P,[],new Float32Array(8),{bones:[{name:'chest'}]},
            {uSh:{y:1.44},uNeck:{y:1.56,z:0}},winter);
        assert.equal(P[3],.56);
        return P[0];
    }
    assert.ok(width(true)<width(false)-.008);
});

test('The centre of a knee-length skirt stays inside the rounded knee profile',()=>{
    const drape=helper('drape');
    const P=[0,.50,.06,.09,.50,.06,0,.60,.06];
    const bones=['thighl','thighr','hips','shinl','shinr'].map(name=>({name}));
    drape(P,[],[],{bones},{x:.09,y:.92,z:0},{x:.09,y:.5,z:0},true);
    assert.ok(P[2]<P[5]-.003);
    assert.ok(P[8]-P[2]<.014);
});
test('Sitting cloth keeps the hem continuous across the leg transition',()=>{
    const src=person.slice(person.indexOf('function lapFold'),person.indexOf('function fitHood'));
    assert.match(src,/clamp\(down\/max/);
    assert.match(src,/mix\(transformed\.x,/);
    // Evaluate the two scalar offsets in thigh lengths. At the hem,
    // the fabric needs to reach beyond the kneecap even near a side fold.
    const [,height,depth]=src.match(/cover=lap\.yz\+L\*vec2\(([^,]+),([^)]*)\)/);
    const hem=vm.runInNewContext('['+height+','+depth+']',{edge:1,turn:1,side:.5});
    assert.ok(hem[0]<0 && hem[1]>.22);
    const upper=vm.runInNewContext('['+height+','+depth+']',{edge:.75,turn:.04,side:.5});
    assert.ok(upper[0]>.19 && upper[1]<hem[1]);
});

test('Every accessory button retains its saved index and displays its own atlas cell',()=>{
    const src=read('people.html');
    const chips=vm.runInNewContext(src.slice(src.indexOf('const chips='),src.indexOf('function lookbook'))+'chips');
    for(const [id,count,start] of [['hairStyle',36,0],['glasses',14,0],['hat',22,0],['earrings',5,10]]){
        const html=chips(id,Array(count).fill('·'),start+1,'×',start);
        assert.equal(new Set(html.match(/background-position:[^";]+/g)).size,count);
        assert.match(html,new RegExp('data-v="'+(start+1)+'" aria-pressed="true"'));
    }
});

test('Hair wraps the back seam on every base and invalid styles restore the original hair',async()=>{
    const {context,THREE,noop}=require('../tools/actor-harness');
    context.Assets={need:async file=>file};
    const load=THREE.TextureLoader.prototype.load;
    THREE.TextureLoader.prototype.load=function(url,ready){
        const texture=load.call(this,url,ready);texture.image={width:2048,height:2048};return texture;
    };
    test.after(()=>{THREE.TextureLoader.prototype.load=load;});
    context.Image=class{async decode(){}};
    context.document.createElement=()=>({getContext:()=>({drawImage:noop,getImageData:()=>({data:[160,140,120,255]})})});
    for(const name of ['clothing','wardrobe','person'])vm.runInContext(read(name+'.js'),context);
    const Person=vm.runInContext('Person',context);
    for(const id of ['resident','mark','lina','ilya']){
        const p=await Person.create(id,null,{only:[]});
        for(const hair of [4,21,0,2]){
            await p.wardrobe({hair});
            const wig=p.root.getObjectByName('fitted-hair');
            assert.ok(wig.visible);
            const a=wig.geometry.attributes.position,cols=hair===2?120:72;
            for(let k=0;k<a.count;k+=cols+1){
                assert.equal(a.getX(k),a.getX(k+cols));
                assert.equal(a.getY(k),a.getY(k+cols));
                assert.equal(a.getZ(k),a.getZ(k+cols));
            }
        }
        await p.wardrobe({hair:99});
        assert.equal(p.look.hair,-1);
        assert.ok(!p.root.getObjectByName('fitted-hair'));
        // A cached reset may resolve while the next portrait is loading.
        await Promise.all([p.wardrobe({hair:-1}),p.wardrobe({hair:4})]);
        assert.ok(p.root.getObjectByName("fitted-hair")?.material.map?.image);
        p.dispose();
    }
});

test('Wide flounces respond to palms without changing the jacket contact range',()=>{
    const THREE=require('../walk/three.min.js');
    const handContact=helper('handContact');
    const bones=Object.fromEntries(['handl','handr','middle2l','middle2r'].map(name=>[name,new THREE.Bone()]));
    const keys=new Set();
    for(const skirt of [true,false]){
        const material=new THREE.MeshStandardMaterial();
        const mesh=new THREE.SkinnedMesh(new THREE.BufferGeometry(),material);
        handContact(mesh,bones,.9,skirt);
        mesh.onBeforeRender();
        keys.add(material.customProgramCacheKey());
        const shader={vertexShader:THREE.ShaderLib.standard.vertexShader,uniforms:{}};
        material.onBeforeCompile(shader);
        assert.equal(shader.uniforms.palms.value.length,4);
        const radius=Number(shader.vertexShader.match(/abs\(cutAt.x\)<([.\d]+)/)[1]);
        assert.equal(radius>.30,skirt);
        material.dispose();
        mesh.geometry.dispose();
    }
    assert.equal(keys.size,2);
});

test('Each existing appearance tab and the save button have a visual cue',()=>{
    const src=read('people.html');
    const tabs=vm.runInNewContext(src.match(/const TABS=[^;]+;/)[0]+'TABS');
    for(const [id] of tabs)assert.ok(src.includes('#t-'+id+'::before{content:'));
    assert.ok(src.includes('#done::before{content:"✓'));
});
