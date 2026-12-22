'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {context:c,THREE:T,noop}=require('../tools/actor-harness');
const read=name=>fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8');

for(const id of ['resident','mark','lina','ilya']){
    test(id+' — слоги смыкают и раскрывают губы, сохраняя улыбку и взгляд',async()=>{
        const a=await c.loadForestActor('resident',1.7,id);
        let face,eye;
        a.body.traverse(m=>{
            if(m.geometry?.userData.refined)face=m;
            if(m.geometry?.userData.irisTile)eye=m;
        });
        const e=a.expression,w=face.morphTargetInfluences,d=face.morphTargetDictionary;
        const count=w.length;
        e.set('smile',.62);e.update(0);
        w[d.Blink]=.6;eye.morphTargetInfluences[eye.morphTargetDictionary.GazeX]=.07;
        const before=w.slice(),gaze=eye.morphTargetInfluences.slice();
        e.speak('мам',.6);
        e.update(.15);
        assert.equal(w[d.lipPart],0);
        e.update(.15);
        assert.ok(w[d.open]>.3&&w[d.lipPart]>.3);
        assert.ok(a.body.getObjectByName('Dental arch').visible);
        assert.equal(w[d.smile],before[d.smile]);
        assert.equal(w[d.Blink],.6);
        assert.deepEqual(eye.morphTargetInfluences,gaze);
        e.update(.15);
        assert.ok(w[d.open]+w[d.lipPart]<.001);
        e.update(.16);
        assert.deepEqual(w,before);
        e.speak('Ёі',.6);
        e.update(.2);
        assert.ok(w[d.open]>w[d.lipPart]);
        e.update(.2);
        assert.ok(w[d.lipPart]>w[d.open]);
        e.speak('');
        e.update(0);
        assert.deepEqual(w,before);
        assert.equal(w.length,count);
        e.speak('Привет');e.preview('sad',true);e.update(.2);
        assert.equal(w[d.sad],1);
        assert.equal(w[d.open],0);
    });
}

test('Уменьшение ширины рта берётся из MakeHuman, без изменения ползунка',async()=>{
    const {scene}=await new T.GLTFLoader().loadAsync('models/mark.glb');
    c.refineResident(scene,'mark');
    let skin;
    scene.traverse(m=>{if(m.geometry?.userData.refined)skin=m;});
    const g=skin.geometry,attr=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    attr.name='mouth_width-';
    const uv=g.attributes.uv;
    let corner=0,best=Infinity;
    for(let i=0;i<uv.count;i++){
        const d=Math.hypot(2048*uv.getX(i)-930,2048*uv.getY(i)-506);
        if(d<best){corner=i;best=d;}
    }
    attr.setX(corner,-.004);
    g.morphAttributes.position=[attr];g.morphTargetsRelative=true;skin.updateMorphTargets();
    skin.morphTargetInfluences[0]=.38;
    const e=c.residentExpressions(scene,skin);
    const open=g.morphAttributes.position[skin.morphTargetDictionary.open];
    assert.ok(Math.abs(open.getX(corner)+.004*.56)<1e-7);
    e.speak('ооо');e.update(.18);
    assert.equal(skin.morphTargetInfluences[0],.38);
});

test('Сглаживание волос не меняет прозрачность тела и не требует второй отрисовки',async()=>{
    for(const antialias of [false,true]){
        const {scene}=await new T.GLTFLoader().loadAsync('models/lina.glb');
        c.refineResident(scene,'lina');c.finishResidentCards(scene);c.lightResidentFace(scene);
        let skin,hair;
        scene.traverse(m=>{
            if(m.geometry?.userData.refined)skin=m;
            const uv=m.geometry?.attributes.uv;
            if(uv&&uv.getX(0)<.5&&uv.getY(0)>.5)hair=m;
        });
        const mat=skin.material,renderer={getContextAttributes:()=>({antialias})};
        const shader={uniforms:{},fragmentShader:T.ShaderLib.standard.fragmentShader};
        mat.onBeforeCompile(shader,renderer);
        assert.equal(mat.alphaToCoverage,antialias);
        assert.equal(mat,hair.material);
        assert.equal(mat.transparent,false);
        assert.equal(mat.depthWrite,true);
        mat.onBeforeRender(renderer,scene,null,hair.geometry,hair);
        assert.equal(mat.blending,antialias?T.CustomBlending:T.NormalBlending);
        mat.onBeforeRender(renderer,scene,null,skin.geometry,skin);
        assert.equal(mat.blending,T.NormalBlending);
        assert.ok(shader.fragmentShader.includes('directionalLights[0].direction'));
    }
});

test('Разговор — сначала говорит герой, затем житель. Закрытие отменяет ответ',()=>{
    const nodes=[];
    function node(){
        const el={dataset:{},classList:{toggle:noop},firstElementChild:{},querySelector:node,
            setAttribute:noop,append:noop,prepend:noop,replaceChildren:noop,
            showModal(){this.open=true;},close(){this.open=false;}};
        nodes.push(el);return el;
    }
    let timer,who;
    const panel=vm.runInNewContext(read('social')+'\nsocialPanel',{
        document:{createElement:node,getElementById:node,body:node()},WalkPanels:{picture:noop},
        setTimeout:fn=>timer=fn,clearTimeout:id=>{if(id===timer)timer=null;},performance:{now:()=>1000}
    });
    const actor=name=>({gesture:noop,react:noop,expression:{speak:text=>who=text?name:null}});
    const t={name:'Света',citizen:true,model:'lina',greeting:()=>'Привет',reply:()=>'Хорошо',
        actor:actor('Света'),joy:()=>22,act:()=>0};
    const ui=panel({person:actor('Марк'),current:()=>t,link:{cancel:noop},end:noop});
    ui.start(t);
    assert.equal(who,'Света');
    const talk=nodes.find(n=>n.dataset.social==='talk');
    talk.onclick();
    assert.equal(who,'Марк');
    timer();
    assert.equal(who,'Света');
    ui.close();
    assert.equal(who,null);
    ui.start(t);talk.onclick();ui.close();
    assert.equal(timer,null);
    assert.equal(who,null);
});
