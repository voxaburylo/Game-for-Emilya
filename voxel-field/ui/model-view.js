'use strict';
// A single, on-demand preview pass. The game owns the context, meshes and
// textures. The small readback happens only on opening or turning a model.
globalThis.ModelView=(()=>{
    let renderer,person,stopHero;
    // WebGL 1 reads back linear bytes. Convert only RGB, preserving coverage
    // at silhouettes. WebGL 2 already converts in its sRGB framebuffer.
    const srgb=Uint8Array.from({length:256},(_,i)=>{
        const v=i/255;
        return Math.round(255*(v<=.0031308 ? 12.92*v : 1.055*Math.pow(v,1/2.4)-.055));
    });
    function attach(r,p){renderer=r;person=p;}
    // shot — крупный план вместо фигуры целиком: {span, yaw, at(вектор), front()} (портрет ребёнка, family.js).
    function view(canvas,model,actor=false,shot=null){
        if(!renderer||renderer.getContext().isContextLost())return;
        const width=canvas.width,height=canvas.height,ctx=canvas.getContext('2d');
        const linear=renderer.capabilities.isWebGL2===false;
        const target=new THREE.WebGLRenderTarget(width,height,{colorSpace:linear?THREE.NoColorSpace:THREE.SRGBColorSpace});
        const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera();
        const light=new THREE.DirectionalLight(0xfff5e5,2.15);
        scene.add(new THREE.HemisphereLight(0xfffdfa,0xd2cbc0,2),light);
        const centre=new THREE.Vector3(),pixels=new Uint8Array(width*height*4),img=ctx.createImageData(width,height);
        const copies=[];
        let angle=shot?.yaw??(actor ? .12 : .57),span,frame=0,anchor=null,done=false;
        if(actor){
            // Reuse the chosen resident's real clothes, skeleton and face.
            // No reparenting or posing the playable character for the preview.
            model.traverseVisible(src=>{
                if(!src.isMesh||src.isInstancedMesh)return;
                const dst=src.isSkinnedMesh?new THREE.SkinnedMesh(src.geometry,src.material):new THREE.Mesh(src.geometry,src.material);
                dst.matrixAutoUpdate=dst.matrixWorldAutoUpdate=false;dst.frustumCulled=false;
                dst.morphTargetInfluences=src.morphTargetInfluences;
                if(src.isSkinnedMesh){dst.skeleton=src.skeleton;dst.bindMatrix.copy(src.bindMatrix);}
                scene.add(dst);copies.push({src,dst});
            });
            span=shot?.span||person.height*1.13;
        }else{
            // Furniture is a detached instance from the existing model cache.
            scene.add(model);
            const box=new THREE.Box3().setFromObject(model);
            const size=box.getSize(new THREE.Vector3());box.getCenter(centre);
            span=Math.max(.01,Math.hypot(size.x,size.z)*height/width,size.y+.32*Math.hypot(size.x,size.z))*1.13;
        }
        const half=span/2;
        Object.assign(camera,{top:half,bottom:-half,left:-half*width/height,right:half*width/height,near:.001,far:span*9});
        camera.updateProjectionMatrix();
        const oldColor=new THREE.Color();
        function draw(){
            frame=0;
            if(done||renderer.getContext().isContextLost())return;
            if(actor){
                model.updateWorldMatrix(true,true);
                if(shot)shot.at(centre);else{model.getWorldPosition(centre);centre.y+=person.height*.5;}
                for(const {src,dst} of copies){
                    dst.matrixWorld.copy(src.matrixWorld);
                    if(src.isSkinnedMesh)dst.bindMatrixInverse.copy(src.bindMatrixInverse);
                }
            }
            const yaw=angle+(shot?shot.front():actor?model.rotation.y+Math.PI:0);
            camera.position.set(Math.sin(yaw),actor ? .045 : .32,Math.cos(yaw)).multiplyScalar(span*3).add(centre);
            camera.lookAt(centre);
            light.position.set(Math.sin(yaw+.55),1.45,Math.cos(yaw+.55));
            const oldTarget=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();
            renderer.getClearColor(oldColor);
            const shadows=renderer.shadowMap.enabled;
            try{
                renderer.shadowMap.enabled=false;
                renderer.setRenderTarget(target);renderer.setClearColor(0,0);
                renderer.clear();renderer.render(scene,camera);
                renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
            }finally{
                renderer.setRenderTarget(oldTarget);renderer.setClearColor(oldColor,alpha);
                renderer.shadowMap.enabled=shadows;
            }
            if(linear)for(let i=0;i<pixels.length;i+=4){
                pixels[i]=srgb[pixels[i]];
                pixels[i+1]=srgb[pixels[i+1]];
                pixels[i+2]=srgb[pixels[i+2]];
            }
            const row=width*4;
            for(let j=0;j<height;j++)img.data.set(pixels.subarray(j*row,(j+1)*row),(height-1-j)*row);
            ctx.putImageData(img,0,0);
            canvas.hidden=false;
        }
        const queue=()=>{if(!frame)frame=requestAnimationFrame(draw);};
        const down=e=>{
            if(anchor||e.button!==0)return;
            anchor={id:e.pointerId,x:e.clientX,start:angle};canvas.setPointerCapture(e.pointerId);
        };
        const move=e=>{
            if(e.pointerId!==anchor?.id)return;
            angle=anchor.start-(e.clientX-anchor.x)*.026;queue();
        };
        const up=e=>{if(e.pointerId===anchor?.id)anchor=null;};
        const keys=e=>{
            if(!e.key.startsWith('Arrow'))return;
            if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.stopPropagation();return;}
            e.preventDefault();e.stopPropagation();angle+=e.key==='ArrowLeft' ? .38 : -.38;queue();
        };
        const events={pointerdown:down,pointermove:move,pointercancel:up,lostpointercapture:up,keydown:keys};
        function stop(){
            done=true;cancelAnimationFrame(frame);target.dispose();
            for(const [key,fn] of Object.entries(events))canvas.removeEventListener(key,fn);
            if(!actor)model.removeFromParent();
            scene.clear();canvas.hidden=true;
        }
        try{draw();}catch(error){stop();console.warn('3D preview',error);return;}
        for(const [key,fn] of Object.entries(events))canvas.addEventListener(key,fn);
        return stop;
    }
    function leaveHero(){stopHero?.();stopHero=null;}
    function showHero(){
        leaveHero();
        if(person)stopHero=view(document.getElementById('care-model'),person.body,true);
    }
    return {attach,view,showHero,leaveHero};
})();
