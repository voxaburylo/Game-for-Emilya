'use strict';
// Настоящее отражение в реке («Ультра» на компьютере): деревья, мостки, дома, берег.
// Расчёт зеркальной камеры — Reflector из three.js r160 (MIT, © three.js authors),
// github.com/mrdoob/three.js/blob/r160/examples/jsm/objects/Reflector.js
// Отличия от Reflector: небо остаётся в шейдере воды (прозрачность 0 = неба не касаемся),
// рисуется только непрозрачное и крупное рядом, раз в три кадра и только когда вода видна.
// Если кадры идут медленнее 50 в секунду, отражение обновляется вдвое реже.
function createRiverMirror(THREE,renderer,scene,camera,{level,reach=100,now=()=>performance.now()}){
    const uniforms={riverMirror:{value:null},riverMirrorMatrix:{value:new THREE.Matrix4()},riverMirrorOn:{value:0}};
    const eye=new THREE.PerspectiveCamera(),size=new THREE.Vector2();
    const turn=new THREE.Matrix4(),normal=new THREE.Vector3(0,1,0),plane=new THREE.Plane();
    const at=new THREE.Vector3(),look=new THREE.Vector3(),clip=new THREE.Vector4(),q=new THREE.Vector4();
    const ball=new THREE.Sphere(),clear=new THREE.Color();
    let target=null,tick=0,last=0,pace=16,age=0,solid=[],lights=[],water=false;
    const flip=v=>{v.y=2*level-v.y;return v;};
    function aim(){
        at.setFromMatrixPosition(camera.matrixWorld);
        turn.extractRotation(camera.matrixWorld);
        look.set(0,0,-1).applyMatrix4(turn).add(at);
        eye.position.copy(flip(at));
        eye.up.set(0,1,0).applyMatrix4(turn).reflect(normal);
        eye.lookAt(flip(look));eye.far=camera.far;eye.updateMatrixWorld();
        eye.projectionMatrix.copy(camera.projectionMatrix);
        uniforms.riverMirrorMatrix.value.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1)
            .multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
        // Всё, что ниже воды, срезает наклонная ближняя плоскость (Lengyel, oblique near plane).
        plane.set(normal,-level).applyMatrix4(eye.matrixWorldInverse);
        clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
        const e=eye.projectionMatrix.elements;
        q.set((Math.sign(clip.x)+e[8])/e[0],(Math.sign(clip.y)+e[9])/e[5],-1,(1+e[10])/e[14]);
        clip.multiplyScalar(2/clip.dot(q));
        e[2]=clip.x;e[6]=clip.y;e[10]=clip.z+1-.003;e[14]=clip.w;
        eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    }
    function wanted(o){
        if(!o.isMesh||o.userData.noMirror||!o.layers.test(camera.layers))return false;
        const m=o.material;
        if(Array.isArray(m)?m.every(x=>x.transparent||!x.depthWrite):!m||m.transparent||!m.depthWrite||!m.depthTest)return false;
        if(o.isInstancedMesh&&!o.boundingSphere)return true;
        const bound=o.boundingSphere||o.geometry?.boundingSphere;
        if(!bound)return true;
        ball.copy(bound).applyMatrix4(o.matrixWorld);
        const far=ball.center.distanceTo(camera.position)-ball.radius;
        // Мелочь меньше ~10 точек отражения в ряби всё равно не видна.
        return ball.center.y+ball.radius>level+.05&&far<reach&&(far<0||ball.radius>far*.013);
    }
    function gather(){
        solid=[];lights=[];
        (function walk(o){
            if(!o.visible)return;
            if(o.isLight)lights.push(o);else if(wanted(o))solid.push(o);
            for(const c of o.children)walk(c);
        })(scene);
    }
    const seen=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;};
    function draw(landscape){
        const r=renderer;r.getDrawingBufferSize(size);
        // Половины экрана хватает: рябь всё равно размывает мелочь.
        const over=Math.max(1,r.getPixelRatio()/(globalThis.devicePixelRatio||1));
        const w=Math.max(2,Math.round(size.x/over/2)),h=Math.max(2,Math.round(size.y/over/2));
        if(!target){target=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,samples:2});uniforms.riverMirror.value=target.texture;}
        else if(target.width!==w||target.height!==h)target.setSize(w,h);
        if(age--<=0){gather();age=20;}
        aim();
        const list=[...solid,...lights].filter(seen),nested=[],saved={children:scene.children,background:scene.background,
            before:scene.onBeforeRender,after:scene.onAfterRender,matrix:scene.matrixWorldAutoUpdate,
            shadow:r.shadowMap.autoUpdate,alpha:r.getClearAlpha(),target:r.getRenderTarget()};
        r.getClearColor(clear);
        for(const o of list){nested.push([o,o.children,o.matrixWorldAutoUpdate]);}
        try{
            for(const o of list)o.children=[];
            scene.children=list;scene.background=null;scene.matrixWorldAutoUpdate=false;
            scene.onBeforeRender=scene.onAfterRender=()=>{};
            r.shadowMap.autoUpdate=false;r.setClearColor(0,0);
            landscape?.begin(eye);
            r.setRenderTarget(target);r.clear(true,true,true);r.render(scene,eye);
        }finally{
            landscape?.end();
            for(const [o,children] of nested)o.children=children;
            scene.children=saved.children;scene.background=saved.background;scene.matrixWorldAutoUpdate=saved.matrix;
            scene.onBeforeRender=saved.before;scene.onAfterRender=saved.after;
            r.shadowMap.autoUpdate=saved.shadow;r.setClearColor(clear,saved.alpha);r.setRenderTarget(saved.target);
        }
        uniforms.riverMirrorOn.value=1;
    }
    return {
        uniforms,
        // Кадр «Ультра» сообщает, есть ли на экране вода: без неё зеркало не рисуется.
        saw(on){water=on;},
        update(on,landscape){
            const t=now(),dt=t-last;last=t;if(dt<200)pace+=(dt-pace)*.03;
            if(!on||camera.position.y<=level+.1){uniforms.riverMirrorOn.value=0;return false;}
            if(!water){age=0;return false;}
            if(uniforms.riverMirrorOn.value&&++tick<(pace>20?6:3))return false;
            tick=0;
            draw(landscape);return true;
        },
        get target(){return target;},get count(){return solid.length;},
    };
}
if(typeof module!=='undefined')module.exports={createRiverMirror};
