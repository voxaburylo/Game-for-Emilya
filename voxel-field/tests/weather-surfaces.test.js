'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const T=require('../walk/three.min.js');
const W=require('../walk/weather.js');

test('morning mist rises gradually and leaves the midday view intact',()=>{
    assert.equal(W.mist(280,0),0);
    assert.equal(W.mist(380,0),1);
    assert.ok(W.mist(380,.9)<W.mist(380,0));
    for(let t=0;t<1440;t++)assert.ok(Math.abs(W.mist(t,0)-W.mist(t+1,0))<.018);
    assert.equal(W.mist(720,0),0);
});
test('both roof materials preserve texture hooks and use independent snow and wet film',()=>{
    for(const [Material,id] of [[T.MeshStandardMaterial,'standard'],[T.MeshLambertMaterial,'lambert']]){
        const mat=new Material();
        mat.onBeforeCompile=sh=>{sh.uniforms.original={value:1};};
        W.roofFinish(mat);
        const shader={...T.ShaderLib[id],uniforms:{}};
        mat.onBeforeCompile(shader);
        assert.equal(shader.uniforms.original.value,1);
        assert.equal(shader.uniforms.wxSnow,W.uniforms.wxCover);
        assert.notEqual(shader.uniforms.wxSnow,W.uniforms.wxSnow);
        assert.equal(shader.uniforms.wxFilm,W.uniforms.wxFilm);
        assert.match(shader.fragmentShader,/float film=/);
        assert.match(shader.fragmentShader,/float wxCap=/);
    }
});
test('shelter uploads only local rectangles, indoor particles off, no light changes',()=>{
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(),sun=new T.DirectionalLight();
    scene.add(sun);scene.fog=new T.Fog(0xffffff,40,60);
    const renderer={getPixelRatio:()=>1,domElement:{height:740},toneMappingExposure:1};
    const wx=W.create(T,{scene,renderer,camera,sun,mobile:true});
    globalThis.walkRoofs={shelters:[{x0:100,x1:105,z0:0,z1:2,top:4},{x0:-1,x1:2,z0:0,z1:3,top:5}]};
    try{
        wx.update(.01);
        wx.state.w={rain:1,snow:0,cloud:1};
        wx.state.snow=.8;
        const old=W.uniforms.wxCover.value;
        wx.update(.1);
        assert.ok(Math.abs(old-W.uniforms.wxCover.value)<.1);
        const rain=scene.children.find(o=>o.isLineSegments);
        assert.ok(rain.visible);
        const u=rain.material.uniforms;
        assert.equal(u.coverCount.value,1);
        assert.equal(u.ceilings.value[0],5);
        assert.deepEqual(u.bounds.value[0].toArray(),[-1.6,-.6,2.6,3.6]);
        wx.update(.01,{indoors:true});
        assert.equal(rain.visible,false);
        assert.deepEqual(scene.children.filter(o=>o.isLight),[sun]);
    }finally{delete globalThis.walkRoofs;}
});
