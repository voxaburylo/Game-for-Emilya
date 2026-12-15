'use strict';
// У Элины ткань, кожа и радужка хранятся в отдельных материалах GLB.
// Управление одинаково в редакторе, игре и у сетевых копий героя.
const ElinaLook=(()=>{
    const clamp=v=>Math.max(0,Math.min(1,v));
    // Высота исходной модели с бантом в первой позе Idle, в метрах.
    // Смена одежды не меняет длину рук и ног, уровень глаз и точки хвата.
    const referenceHeight=1.19546;
    const fields={
        'Complexion':['skin','base*elinaColor.rgb/vec3(.936,.558,.35)'],
        'Rumi legs':['skin','base*elinaColor.rgb/vec3(.956,.558,.347)'],
        'Porcelain':['skin','base*elinaColor.rgb/vec3(.956,.558,.347)'],
        'Honey silk':['hairColor','elinaColor.rgb*lum*3.1'],
        'Fine hair':['hairColor','elinaColor.rgb*lum*3.1'],
        'Blue hazel':['eyeColor','elinaColor.rgb*lum*7.8'],
        'Embroidered satin':['cloth','elinaColor.rgb*lum*1.55'],
        'Smocked satin':['cloth','elinaColor.rgb*lum*1.55'],
        'Sugar glass':['trim','elinaColor.rgb*lum*4.0']
    };
    function tint(mesh,field,expression){
        const m=mesh.material=mesh.material.clone();
        const color=new THREE.Vector4(1,1,1,0);
        const arm=m.name==='Porcelain';
        // У материала Porcelain есть ещё ресницы и чулки. Окрашиваем только руки.
        if(arm&&mesh.morphTargetDictionary)return null;
        const iris=m.name==='Blue hazel';
        const mask=iris?'(1.-smoothstep(.165,.193,length(vMapUv-.5)))*smoothstep(.065,.097,length(vMapUv-.5))':
            arm?'step(.13,abs(elinaX))':field==='cloth'?'(1.-.76*smoothstep(.64,.92,lum))':'1.';
        m.customProgramCacheKey=()=>'elina-v2-'+m.name;
        m.onBeforeCompile=sh=>{
            sh.uniforms.elinaColor={value:color};
            // One soft catchlight in each cornea, anchored to the eye normal.
            // Leave the underlying atlas and custom eye colour untouched.
            if(iris)sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',`
                float pixel=length(fwidth(vMapUv));
                float irisMask=1.-smoothstep(.17,.215,length(vMapUv-.5));
                float room=dot(outgoingLight,vec3(.29,.60,.11))/max(.015,dot(diffuseColor.rgb,vec3(.29,.60,.11)));
                float light=smoothstep(.06,.61,room)*irisMask;
                vec3 viewDir=normalize(vViewPosition);
                float glint=clamp(dot(normal,normalize(viewDir+vec3(-.31,.23,.94))),0.,1.);
                outgoingLight+=light*vec3(.92,.97,1.)*(1.15*pow(glint,635.)*(1.-smoothstep(.06,.26,pixel))+.043*pow(glint,40.));
                #include <opaque_fragment>
            `);
            if(arm){
                sh.vertexShader='varying float elinaX;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nelinaX=position.x;');
                sh.fragmentShader='varying float elinaX;\n'+sh.fragmentShader;
            }
            sh.fragmentShader='uniform vec4 elinaColor;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
            if(elinaColor.a>0.){
                vec3 base=diffuseColor.rgb;
                float lum=dot(base,vec3(.299,.587,.114));
                diffuseColor.rgb=mix(base,${expression},${mask});
            }`);
        };
        return s=>{
            const hex=s[field];
            if(!hex){color.w=0;return;}
            const c=new THREE.Color(hex);
            color.set(c.r,c.g,c.b,1);
        };
    }
    // На одном материале Pearl satin находятся бант, кант фаты и отделка
    // платья. Выделяем связанные с костью фаты островки, включая их крепления.
    function withoutVeil(mesh){
        const i=mesh.skeleton.bones.findIndex(b=>b.name==='veil');
        const {index,attributes:{skinIndex,skinWeight}}=mesh.geometry;
        if(i<0||!index||!skinIndex)return;
        const parent=Uint32Array.from({length:skinIndex.count},(_,k)=>k);
        function root(k){
            while(k!==parent[k]){parent[k]=parent[parent[k]];k=parent[k];}
            return k;
        }
        const v=index.array;
        for(let k=0;k<v.length;k+=3){
            parent[root(v[k+1])]=root(v[k]);parent[root(v[k+2])]=root(v[k]);
        }
        const cut=new Set();
        for(let k=0;k<parent.length;k++)for(let j=0;j<4;j++){
            if(skinIndex.getComponent(k,j)===i&&skinWeight.getComponent(k,j)>0)cut.add(root(k));
        }
        const g=mesh.geometry.clone();
        g.setIndex(new THREE.BufferAttribute(v.filter(k=>!cut.has(root(k))),1));
        return g;
    }
    // Both hairstyles cut through the rims of the ears. Lift the nearby locks
    // in bind space once, before skinning. Keep the flyaways on the same curve.
    const fittedHair=new WeakSet();
    function fitHair(g){
        const {position:p,normal:n}=g.attributes;
        if(fittedHair.has(p))return;
        const v=new THREE.Vector3();
        for(let i=0;i<p.count;i++){
            const x=p.getX(i),y=(p.getY(i)-1.029)/.082,z=(p.getZ(i)+.017)/.074;
            const falloff=1-y*y-z*z;
            if(falloff<=0||Math.abs(x)<.048)continue;
            const k=Math.sign(x)*.009*falloff;
            p.setX(i,x+k*falloff);
            // Inverse transpose of the lateral offset, preserving authored normals.
            v.fromBufferAttribute(n,i);
            v.y+=v.x*4*k*y/.082;
            v.z+=v.x*4*k*z/.074;
            v.normalize();
            n.setXYZ(i,v.x,v.y,v.z);
        }
        p.needsUpdate=n.needsUpdate=true;
        if(g.boundingBox)g.computeBoundingBox();
        if(g.boundingSphere)g.computeBoundingSphere();
        fittedHair.add(p);
    }
    function attach(scene){
        const colors=[],faces=[],edging=[],veil=[];
        scene.traverse(o=>{
            if(!o.isSkinnedMesh)return;
            const name=o.material.name,style=fields[name];
            if(style){const apply=tint(o,...style);if(apply)colors.push(apply);}
            if(style?.[0]==='hairColor')fitHair(o.geometry);
            if(style?.[0]==='cloth'){
                o.material.metalness=0;
                o.material.roughness=.56;
            }
            if(name==='Rose gold'){
                o.material=o.material.clone();
                o.material.roughness=.51;
            }
            if(name==='Chiffon')veil.push(o);
            if(name==='Pearl satin')edging.push({mesh:o,full:o.geometry});
            const d=o.morphTargetDictionary;
            if(!d)return;
            for(const key of ['Smile','BrowLift','Blink.L','Blink.R']){
                const index=d[key];
                if(index!=null)faces.push({weights:o.morphTargetInfluences,index,key,lid:key.startsWith('Blink'),base:0,last:null});
            }
        });
        // В костюме Руми материал Pearl satin используется на кроссовках.
        // Не разрезаем и не дублируем его, если у модели вообще нет фаты.
        if(!veil.length)edging.length=0;
        // Soften the reflected sun on the collar and bow. Rumi's shoes share
        // the name of the trim material but keep their original finish.
        for(const {mesh} of edging){
            mesh.material=mesh.material.clone();
            mesh.material.metalness=0;
            mesh.material.roughness=.54;
        }
        let smile=0,lift=0,reaction='',time=0,quiet=0;
        function update(dt){
            time+=dt;
            const strength=reaction?Math.sin(Math.PI/2*clamp(time/.22))*(1-clamp((time-1.15)/.56)):0;
            const happy=reaction==='smile' ? .83 : reaction==='sad' ? -.55 : 0;
            const brow=reaction==='open' ? .92 : reaction==='sad' ? .55 : .29;
            let blinking=false;
            for(const f of faces){
                // Миксер обновляет не каждый вес на каждом кадре. Не добавляем
                // выражение повторно, если клип оставил значение без изменений.
                if(f.weights[f.index]!==f.last)f.base=f.weights[f.index];
                if(f.lid&&f.base>.005)blinking=true;
            }
            // В некоторых действиях нет анимации век. Дополним длинные паузы
            // коротким морганием, не меняя движения век из самого клипа.
            quiet=blinking?0:quiet+dt;
            const blink=Math.min(clamp((quiet-4)/.08),clamp((4.21-quiet)/.13));
            if(quiet>=4.21)quiet=0;
            for(const f of faces){
                const v=f.key==='Smile'?smile+happy*strength:lift+brow*strength;
                f.last=f.weights[f.index]=f.lid?Math.max(f.base,blink):clamp(f.base+v);
            }
        }
        function set(name,v){
            if(name==='smile')smile=clamp(v);
            if(name==='browLift')lift=clamp(v);
            // Применяем только после шага миксера. Иначе при первом play()
            // он запомнит улыбку игрока как часть исходной позы.
        }
        function apply(s){
            colors.forEach(fn=>fn(s));
            for(const m of veil)m.visible=s.veil!==false;
            for(const e of edging){
                if(s.veil===false)e.short??=withoutVeil(e.mesh);
                e.mesh.geometry=s.veil===false&&e.short?e.short:e.full;
            }
            set('smile',s.shape?.smile||0);
            set('browLift',s.shape?.browLift||0);
        }
        function react(kind){if(['smile','sad','open'].includes(kind)){reaction=kind;time=0;}}
        function dispose(){
            // При снятии фаты создаётся дополнительная геометрия.
            for(const e of edging){
                if(e.short&&e.mesh.geometry!==e.short)e.short.dispose();
                if(e.mesh.geometry!==e.full)e.full.dispose();
            }
        }
        return {apply,set,react,update,dispose};
    }
    return {attach,referenceHeight};
})();
