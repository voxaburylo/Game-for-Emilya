'use strict';

// Soft shadows and contact shade.
//
// 1. The sun's shadow map covers only the area around the hero. Its edge used to
//    end in a hard line; now the shadow fades out before the edge, and further
//    away the baked tree shade (garden-light.js) carries on.
// 2. Contact shade in rooms: floors darken softly along walls, walls darken
//    softly near the floor and in inner corners. It is worked out in the shader
//    from a tiny map of where the walls stand, so it costs no extra drawing.
// 3. A soft shade under each piece of furniture, so it stands on the floor.

THREE.ShaderChunk.shadowmap_pars_fragment=THREE.ShaderChunk.shadowmap_pars_fragment.replace(
    'return shadow;',
    `vec2 shadowEdge=abs(shadowCoord.xy-.5)*2.;
        return mix(shadow,1.,smoothstep(.70,.97,max(shadowEdge.x,shadowEdge.y)));`);

function createContactShade(THREE,scene,renderer,{earth,sun,mobile=false}={}){

    // ---- wall map: one texel per metre cell ----
    // r: wall along x on the cell's north edge, g: wall along z on its west edge,
    // b+a: floor height of the cell (16 bit, centimetres, +100 m).
    let width=1,depth=1,pixels=new Uint8Array(4);
    const map=new THREE.DataTexture(pixels,1,1);
    map.magFilter=map.minFilter=THREE.NearestFilter;map.needsUpdate=true;
    const grid=new THREE.Vector4(0,0,1,1);
    let revision=-1,wallCount=-1;
    function rebuild(){
        const cells=[];
        for(const w of earth.walls.values())cells.push([w.x,w.z,w.deck]);
        for(const c of earth.landscape.values())if(c.type==='foundation')cells.push([c.x,c.z,c.deck]);
        if(!cells.length){grid.set(0,0,1,1);return;}
        let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
        for(const [x,z] of cells){x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);}
        x0-=2;z0-=2;x1+=2;z1+=2;
        const w=Math.min(512,x1-x0+1),d=Math.min(512,z1-z0+1);
        if(w!==width||d!==depth){width=w;depth=d;pixels=new Uint8Array(w*d*4);map.image={data:pixels,width:w,height:d};}
        else pixels.fill(0);
        const at=(x,z)=>{const i=x-x0,j=z-z0;return i>=0&&j>=0&&i<w&&j<d?4*(j*w+i):-1;};
        const setDeck=(x,z,deck,force)=>{
            const k=at(x,z);if(k<0||(!force&&(pixels[k+2]||pixels[k+3])))return;
            const v=Math.max(0,Math.min(65535,Math.round((deck+100)*100)));pixels[k+2]=v>>8;pixels[k+3]=v&255;
        };
        for(const c of earth.landscape.values())if(c.type==='foundation')setDeck(c.x,c.z,c.deck,true);
        for(const wl of earth.walls.values()){
            const k=at(wl.x,wl.z);if(k<0)continue;
            pixels[k+(wl.axis==='x'?0:1)]=255;
            // the outer face of a wall stands on the cell outside the house
            setDeck(wl.x,wl.z,wl.deck);
            if(wl.axis==='x')setDeck(wl.x,wl.z-1,wl.deck);else setDeck(wl.x-1,wl.z,wl.deck);
            // and at an outer corner its last 8 cm stand on the cell past the end
            for(const e of [-1,1])for(const s of [-1,0])
                if(wl.axis==='x')setDeck(wl.x+e,wl.z+s,wl.deck);else setDeck(wl.x+s,wl.z+e,wl.deck);
        }
        grid.set(x0,z0,1/w,1/d);map.needsUpdate=true;
    }

    const receivers=new WeakSet();
    function receive(material){
        if(!material||receivers.has(material))return;
        receivers.add(material);
        const previous=material.onBeforeCompile,previousKey=material.customProgramCacheKey();
        material.onBeforeCompile=function(shader,r){
            previous.call(this,shader,r);
            shader.uniforms.contactMap={value:map};
            shader.uniforms.contactGrid={value:grid};
            shader.vertexShader='varying vec3 contactPos; varying vec3 contactNormal;\n'+shader.vertexShader.replace(
                '#include <project_vertex>',`#include <project_vertex>
                contactPos=(modelMatrix*vec4(transformed,1.)).xyz;
                contactNormal=normalize(mat3(modelMatrix)*objectNormal);`);
            shader.fragmentShader=`uniform sampler2D contactMap; uniform vec4 contactGrid;
                varying vec3 contactPos; varying vec3 contactNormal;
                vec4 contactCell(vec2 c){return texture2D(contactMap,(c-contactGrid.xy+.5)*contactGrid.zw);}
                float contactFall(float d){return 1.-smoothstep(.08,.62,d);}
                float contactShade(){
                    vec2 c=floor(contactPos.xz+.5);
                    vec4 here=contactCell(c);
                    if(here.b+here.a<=0.)return 0.;
                    float h=contactPos.y-((here.b*65280.+here.a*255.)/100.-100.);
                    if(h<-.03||h>2.7)return 0.;
                    vec3 n=abs(contactNormal);
                    bool flat_=n.y>.5;
                    if(flat_&&h>.05)return 0.;   // wall tops and shelves: no shade
                    // A wall face is shaded only by walls standing in front of it: an outer corner of
                    // the house has open air there and stays light (31.12.2026).
                    float shade=0.;
                    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
                        vec2 k=c+vec2(i,j);vec4 t=contactCell(k);
                        if(t.r>.5&&(flat_||(k.x-contactPos.x)*contactNormal.x>0.))shade+=(1.-n.z)*contactFall(length(vec2(max(abs(contactPos.x-k.x)-.5,0.),contactPos.z-k.y+.5)));
                        if(t.g>.5&&(flat_||(k.y-contactPos.z)*contactNormal.z>0.))shade+=(1.-n.x)*contactFall(length(vec2(contactPos.x-k.x+.5,max(abs(contactPos.z-k.y)-.5,0.))));
                    }
                    shade*=flat_?1.:mix(1.,.55,smoothstep(0.,1.6,h));
                    if(!flat_)shade+=.9*exp(-max(h,0.)/.22);
                    return clamp(shade,0.,1.)*.62;
                }
            `+shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
                float contact=contactShade();
                reflectedLight.indirectDiffuse*=1.-contact;
                reflectedLight.directDiffuse*=1.-contact*.65;`);
        };
        material.customProgramCacheKey=()=>previousKey+'|contact-shade-v2';
        material.needsUpdate=true;
    }

    // ---- soft shade under furniture ----
    // A soft round patch: dark in the middle, fading to nothing at the rim (alpha per vertex).
    const blobGeometry=(()=>{
        const pos=[],col=[],ring=(r,a)=>[r,a],rings=[ring(0,.6),ring(.3,.56),ring(.42,.24),ring(.5,0)],n=24;
        for(let k=0;k<rings.length-1;k++)for(let i=0;i<n;i++){
            const [r0,a0]=rings[k],[r1,a1]=rings[k+1],t0=i/n*Math.PI*2,t1=(i+1)/n*Math.PI*2;
            const p=(r,t,a)=>{pos.push(Math.cos(t)*r,0,Math.sin(t)*r);col.push(0,0,0,a);};
            p(r0,t0,a0);p(r1,t1,a1);p(r1,t0,a1);
            p(r0,t0,a0);p(r0,t1,a0);p(r1,t1,a1);
        }
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,4));
        return g;
    })();
    let blobMaterial=null;
    const makeBlobMaterial=()=>new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,
        polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
    const blobs=new THREE.Group();blobs.name='furniture-contact';scene.add(blobs);
    // Все пятна — одна пачка (InstancedMesh), одна команда рисования вместо одной на вещь
    // (22.12.2026: дома 14–37 команд за кадр). Пятна чёрные: при наложении друг на друга
    // результат не зависит от порядка, поэтому картинка та же, что у отдельных пятен.
    const box=new THREE.Box3(),size=new THREE.Vector3(),at=new THREE.Matrix4();
    const up=new THREE.Vector3(0,1,0),spot=new THREE.Vector3(),lay=new THREE.Quaternion();
    // Программу пачки собираем заранее (gpu-warm.js), чтобы не собирать её посреди кадра.
    let pack=null,shown=-1,ready=false,preparing=false;
    function packFor(n){
        if(pack&&pack.instanceMatrix.count>=n)return pack;
        const old=pack;
        blobMaterial??=makeBlobMaterial();
        pack=new THREE.InstancedMesh(blobGeometry,blobMaterial,Math.max(16,n*2));
        pack.name='furniture-contact';pack.raycast=()=>{};pack.renderOrder=1;pack.matrixAutoUpdate=false;pack.count=0;
        if(old){pack.instanceMatrix.array.set(old.instanceMatrix.array.subarray(0,old.instanceMatrix.count*16));blobs.remove(old);old.dispose();}
        blobs.add(pack);shown=-1;
        if(typeof globalThis.prepareForScreen!=='function')ready=true;
        if(!ready&&!preparing){preparing=true;Promise.resolve(globalThis.prepareForScreen(pack)).catch(()=>{}).then(()=>{ready=true;shown=-1;});}
        return pack;
    }
    let furniture=null;const castShadows=!!sun?.castShadow;
    function updateBlobs(){
        furniture??=scene.getObjectByName('furniture');
        let used=0,changed=false;
        for(const obj of furniture?.children||[]){
            if(!obj.visible||obj.userData.inWall)continue;   // дверь и окно стоят в стене; открытая створка давала чёрное пятно на полу
            if(castShadows&&!obj.userData.shadowsSet){
                obj.userData.shadowsSet=true;
                obj.traverse(o=>{if(o.isMesh&&!(o.material?.transparent)){o.castShadow=true;o.receiveShadow=true;}});
            }
            box.setFromObject(obj);if(box.isEmpty())continue;
            box.getSize(size);
            const thin=Math.min(size.x,size.z);
            if(thin<.22||size.y<.05||(size.y>1.5&&thin<.4))continue;   // doors and windows sit in walls
            // Во дворе пятно лежит по склону, а не по горизонту (yard-ground.js).
            const slope=obj.userData.yard;
            const p=packFor(used+1),a=p.instanceMatrix.array,j=used*16;
            at.makeScale(size.x*1.3+.1,1,size.z*1.3+.1).setPosition((box.min.x+box.max.x)/2,box.min.y+.004,(box.min.z+box.max.z)/2);
            if(slope){
                lay.setFromUnitVectors(up,slope.ground);
                at.compose(spot.set((box.min.x+box.max.x)/2,slope.mean+.02,(box.min.z+box.max.z)/2),lay,size.set(size.x*1.3+.1,1,size.z*1.3+.1));
            }
            for(let k=0;k<16;k++){const e=Math.fround(at.elements[k]);if(a[j+k]!==e){a[j+k]=e;changed=true;}}
            used++;
        }
        if(!pack)return;
        if(used!==shown)changed=true;
        pack.count=used;pack.visible=ready&&used>0;shown=used;
        if(changed){pack.instanceMatrix.needsUpdate=true;if(used)pack.computeBoundingSphere();}
    }

    let scan=0,blobTime=0;
    function update(dt){
        if((earth.landRevision??earth.revision)!==revision||earth.walls.size!==wallCount){revision=(earth.landRevision??earth.revision);wallCount=earth.walls.size;rebuild();}
        scan-=dt;
        if(scan<=0){
            scan=1;
            // While a storey fades in, a mesh carries [original, translucent copy].
            // The copy shares the original's shader hook: patch the original only.
            for(const o of scene.children)if(o.isMesh&&/^(wall|foundation)-/.test(o.name))receive(Array.isArray(o.material)?o.material[0]:o.material);
        }
        blobTime-=dt;
        if(blobTime<=0){blobTime=mobile?.5:.2;updateBlobs();}
    }
    return {update};
}

// On phones the main sun shadow pass is disabled. Project the animated skeleton
// onto the local slope instead. One small, softly filtered mask replaces the
// resident's usual contact spot. Maximum coverage keeps joints from going black.
function mobilePoseShade(THREE,actor,sun){
    const {body,joints}=actor;
    const size=96,span=3.8,units=size/span;
    const pixels=new Uint8Array(size*size*4);
    const map=new THREE.DataTexture(pixels,size,size);
    map.magFilter=map.minFilter=THREE.LinearFilter;
    const material=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,
        opacity:.43,polygonOffset:true,polygonOffsetFactor:-2});
    const bones=[['hips','chest',.19],['chest','neck',.15],['neck','head',.14]];
    for(const s of ['l','r'])bones.push(['thigh'+s,'shin'+s,.11],['shin'+s,'foot'+s,.078],
        ['upperarm'+s,'lowerarm'+s,.07],['lowerarm'+s,'hand'+s,.058]);
    const points={};
    for(const name of new Set(bones.flatMap(([a,b])=>[a,b])))points[name]=new THREE.Vector3();
    const segments=bones.filter(([a,b])=>joints[a]&&joints[b]);
    const inverse=new THREE.Quaternion(),dir=new THREE.Vector3();
    function stroke(a,b,width){
        const dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy||1;
        const r=width*units+1.3;
        const x0=Math.max(0,Math.floor(Math.min(a.x,b.x)-r)),x1=Math.min(size-1,Math.ceil(Math.max(a.x,b.x)+r));
        const y0=Math.max(0,Math.floor(Math.min(a.y,b.y)-r)),y1=Math.min(size-1,Math.ceil(Math.max(a.y,b.y)+r));
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
            const u=x-a.x,v=y-a.y,t=Math.max(0,Math.min(1,(u*dx+v*dy)/len));
            const d2=(u-dx*t)**2+(v-dy*t)**2;
            if(d2>=r*r)continue;
            const k=(y*size+x)*4;
            pixels[k]=21;pixels[k+1]=32;pixels[k+2]=44;
            pixels[k+3]=Math.max(pixels[k+3],Math.min(255,(r-Math.sqrt(d2))*95));
        }
    }
    let last=-Infinity;
    return function update(shadow,now){
        shadow.material=material;shadow.scale.set(span,span,1);
        if(now-last<40)return;
        last=now;
        inverse.copy(shadow.quaternion).invert();
        dir.copy(sun.position).sub(sun.target.position).normalize().applyQuaternion(inverse);
        body.updateMatrixWorld(true);
        for(const name in points){
            if(!joints[name])continue;
            const p=points[name].setFromMatrixPosition(joints[name].matrixWorld).sub(body.position).applyQuaternion(inverse);
            p.addScaledVector(dir,-p.z/Math.max(.48,dir.z));
            p.x=p.x*units+size/2;p.y=p.y*units+size/2;
        }
        pixels.fill(0);
        for(const [a,b,r] of segments)stroke(points[a],points[b],r);
        map.needsUpdate=true;
    };
}
