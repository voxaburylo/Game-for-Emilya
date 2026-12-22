// Фотостудия для картинок окна гаража: настоящая машина игры на светлом фоне.
window.studio=(()=>{
    const T=THREE,R=g.renderer,W=320,H=224;
    const scene=new T.Scene();
    scene.environment=g.scene.environment||null;
    const bg=(top,bottom)=>{const cv=document.createElement('canvas');cv.width=4;cv.height=128;const x=cv.getContext('2d');const gr=x.createLinearGradient(0,0,0,128);gr.addColorStop(0,top);gr.addColorStop(1,bottom);x.fillStyle=gr;x.fillRect(0,0,4,128);const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;return t;};
    const backs={light:bg('#f6f7f2','#dfe4da'),dark:bg('#1b2030','#0b0d14'),mud:bg('#cfd8c9','#9aa38f'),ring:bg('#dfe9f2','#b9c6d3'),drift:bg('#e7e3ee','#c2bccd')};
    scene.add(new T.HemisphereLight(0xffffff,0x8a8f84,1.1));
    const sun=new T.DirectionalLight(0xffffff,2.4);sun.position.set(5,9,6);sun.castShadow=true;
    sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-5,right:5,top:5,bottom:-5,near:1,far:30});sun.shadow.bias=-.0005;
    scene.add(sun);
    const fill=new T.DirectionalLight(0xdfe8ff,.8);fill.position.set(-6,4,-3);scene.add(fill);
    const catcher=new T.Mesh(new T.PlaneGeometry(40,40),new T.ShadowMaterial({opacity:.32}));catcher.rotation.x=-Math.PI/2;catcher.receiveShadow=true;scene.add(catcher);
    const loader=new T.TextureLoader();
    const tex=(url,rep)=>{const t=loader.load(url);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(rep,rep);t.colorSpace=T.SRGBColorSpace;return t;};
    // Площадки для наборов: грязь, асфальт с бордюром, асфальт с дымом.
    const disc=(map,color)=>{const m=new T.Mesh(new T.CircleGeometry(7,48),new T.MeshStandardMaterial({map,color,roughness:.95}));m.rotation.x=-Math.PI/2;m.position.y=.002;m.receiveShadow=true;m.visible=false;scene.add(m);return m;};
    const floors={mud:disc(tex('models/bog/bog-mud.webp',3),0xb8a48a),ring:disc(tex('city/asphalt2.webp',3),0xffffff),drift:disc(tex('city/asphalt2.webp',3),0xffffff)};
    // Красно-белый бордюр кольца
    const curb=new T.Group();
    for(let i=0;i<14;i++){const b=new T.Mesh(new T.BoxGeometry(.6,.08,.35),new T.MeshStandardMaterial({color:i%2?0xd8262a:0xf4f4f0,roughness:.6}));b.position.set(-4+i*.6,.04,-2.4);b.receiveShadow=true;curb.add(b);}
    curb.visible=false;scene.add(curb);
    // Дым из-под колёс дрифта
    const smokeTex=(()=>{const cv=document.createElement('canvas');cv.width=cv.height=64;const x=cv.getContext('2d'),gr=x.createRadialGradient(32,32,2,32,32,32);gr.addColorStop(0,'rgba(235,235,235,.95)');gr.addColorStop(1,'rgba(235,235,235,0)');x.fillStyle=gr;x.fillRect(0,0,64,64);return new T.CanvasTexture(cv);})();
    const smoke=new T.Group();
    for(let i=0;i<16;i++){const s=new T.Sprite(new T.SpriteMaterial({map:smokeTex,transparent:true,depthWrite:false,opacity:.75}));const a=i*1.7;s.position.set((i%2?1:-1)*(.7+i*.05)+Math.sin(a)*.25,.3+i*.06,-1.2-i*.22+Math.cos(a)*.2);s.scale.setScalar(.8+i*.13);smoke.add(s);}
    smoke.visible=false;scene.add(smoke);
    // Пламя из выхлопа (мотор), кольца на ведущих колёсах (привод).
    const flameMat=new T.MeshBasicMaterial({color:0xff8a20,transparent:true,opacity:.9,toneMapped:false});
    const flameCore=new T.MeshBasicMaterial({color:0xfff0a0,toneMapped:false});
    const extra=new T.Group();scene.add(extra);
    const ringMat=new T.MeshBasicMaterial({color:0xff9a1f,toneMapped:false});
    const cam=new T.PerspectiveCamera(30,W/H,.05,80);
    const out=document.createElement('canvas');out.width=W;out.height=H;const ctx=out.getContext('2d');
    let held=null;
    function place(c){
        if(!c.farm)c.rig??=carRig(T,c);   // трактор, JCB, самосвал — свои колёса, без рига легковых
        held={c,parent:c.mesh.parent,p:c.mesh.position.clone(),q:c.mesh.quaternion.clone(),vis:c.mesh.visible};
        scene.add(c.mesh);c.mesh.visible=true;
        c.mesh.position.set(0,0,0);
        c.mesh.quaternion.setFromAxisAngle(new T.Vector3(0,1,0),carSpec(c).flip?Math.PI:0);
        for(const w of c.rig?.wheels||[]){w.pivot.position.y=w.hub;w.pivot.rotation.set(0,0,0);}
        // Модель стоит на земле: низ рамки — на полу студии.
        c.mesh.traverse(o=>{if(o.isMesh)o.castShadow=true;});
        if(c.farm){c.mesh.updateMatrixWorld(true);c.mesh.position.y-=new T.Box3().setFromObject(c.mesh).min.y;}
        c.mesh.updateMatrixWorld(true);
    }
    function release(){
        const h=held;if(!h)return;held=null;
        h.parent?.add(h.c.mesh);h.c.mesh.position.copy(h.p);h.c.mesh.quaternion.copy(h.q);h.c.mesh.visible=h.vis;
    }
    function box(c){
        const b=new T.Box3().setFromObject(c.mesh);return b;
    }
    function wheelPos(c,front=true){
        const v=new T.Vector3();let best=null;
        for(const w of c.rig.wheels){if(!!w.front!==front)continue;w.pivot.getWorldPosition(v);if(!best||v.x>best.x)best=v.clone();}
        return best;
    }
    function view(c,kind){
        const b=box(c),L=b.max.z-b.min.z,Hh=b.max.y-b.min.y;let k=Math.max(L/4.2,.85,c.farm?Hh/2.1:0);   // техника выше легковых: вся в кадре вместе с мигалкой
        if(c.farm)k=c.studioK??=k;   // один масштаб на все снимки техники (дуга с мигалкой не уменьшает трактор)
        cam.up.set(0,1,0);cam.fov=30;
        const at=(x,y,z,lx,ly,lz,fov=30)=>{cam.fov=fov;cam.position.set(x,y,z);cam.updateProjectionMatrix();cam.lookAt(lx,ly,lz);};
        if(c.farm&&kind==='wheel')kind='rear34';   // у техники колёса большие: видны и с кормы
        // Workshop close-ups. These cameras are only used by the offline tool.
        const mounts=globalThis.CarStyle?.fit[c.model];
        if(kind==='rim'){
            const w=wheelPos(c),r=c.rig.wheels[0].radius;
            at(w.x+4.24*r,w.y+.46*r,w.z+.75*r,w.x,w.y,w.z,30);
        }else if(kind==='covers'||kind==='mats'){
            const [x,y,z,floor]=mounts.seat;
            if(kind==='covers')at(x+.524,y+.59,z+1.12,x,y+.263,z,36);
            else at(x+.23,floor+.836,z+.811,x,floor,z+.48,39);
        }else if(kind==='tail'){
            const [z,y]=mounts.deck;
            at(1.95,y+.68,-z-2.47,0,y+.07,-z,27);
        }else if(kind==='hood'){
            const [z,y]=mounts.bonnet;
            at(1.22,y+.93,z+1.54,0,y,z,29);
        }else if(kind==='lamp'){
            const [x,y,,,z]=mounts.lamp;at(x+.75,y+.34,z+1.75,x-.12,y,z,27);
        }else if(kind==='exhaust'||kind==='nose'){
            const rear=kind==='exhaust',a=rear?mounts.back:mounts.front,sign=rear?-1:1;
            const [y,z]=[a.y+(rear?.05:.14),a.rows[0][1]];   // lower edge and depth of the bumper in the middle
            const far=Math.max(1,a.rows[0][24]/.82);   // half width of the bumper
            at(1.17*far,y+.52*far,(z+2.85*far)*sign,0,y+(rear?.02:.2),sign*z,29);
        }else if(kind==='flank')at(4.45,mounts.belt+.42,.44,0,mounts.belt-.2,0,25);
        else if(kind==='glass')at(3.4,Hh+.19,2.75,0,Hh*.74,0,27);
        else if(kind==='front34')at(4.3*k,1.55*k,5.0*k,0,Hh*.4,0);
        else if(kind==='rear34')at(4.2*k,1.6*k,-5.0*k,0,Hh*.4,0);
        else if(kind==='side')at(8.4*k,1.1*k,0,0,Hh*.45,0,28);
        else if(kind==='low')at(3.9*k,.5,4.5*k,0,Hh*.33,0);
        else if(kind==='top'){cam.up.set(0,0,1);at(0,10.5*k,.001,0,0,0,30);}
        else if(kind==='wheel'){const w=wheelPos(c);const r=c.rig.wheels[0].radius||.33;at(w.x+3.3*r*3,w.y+r*1.2,w.z+r*3.6,w.x,w.y,w.z,30);}
        else if(kind==='door'){
            const y=Hh*.42;at(b.max.x+2.4*k,y+.25,0.15,0,y,0.15,34);
        }
    }
    function shot(c,kind,{back='light',floor=null,engine=0,drive=-1}={}){
        place(c);
        scene.background=backs[back];
        for(const [k,m] of Object.entries(floors))m.visible=k===floor;
        curb.visible=floor==='ring';smoke.visible=floor==='drift';
        if(floor==='drift'){const bb=box(c);smoke.position.set(0,0,bb.min.z+1.4);}
        catcher.visible=!floor;
        extra.clear();
        const b=box(c);
        if(engine){
            // Пламя из двух выхлопных труб сзади.
            for(const s of [-1,1]){
                const len=.18+engine*.16;
                const f=new T.Mesh(new T.ConeGeometry(.07+engine*.015,len,14),flameMat);f.rotation.x=-Math.PI/2;f.position.set(s*.35,.32,b.min.z-len/2);extra.add(f);
                const core=new T.Mesh(new T.ConeGeometry(.035,len*.6,10),flameCore);core.rotation.x=-Math.PI/2;core.position.set(s*.35,.32,b.min.z-len*.3);extra.add(core);
            }
        }
        if(drive>=0){
            const v=new T.Vector3();
            for(const w of c.rig.wheels){
                const on=w.front||drive>=1;if(!on)continue;
                w.pivot.getWorldPosition(v);
                const r=new T.Mesh(new T.TorusGeometry((w.radius||.33)*1.25,.06,10,32),ringMat);r.rotation.x=Math.PI/2;r.position.set(v.x,.06,v.z);extra.add(r);
            }
            if(drive===2){const lock=new T.Mesh(new T.BoxGeometry(.5,.06,.5),new T.MeshBasicMaterial({color:0xf2c230,toneMapped:false}));lock.position.set(0,.05,0);extra.add(lock);
                const bar=new T.Mesh(new T.BoxGeometry(.08,.05,(b.max.z-b.min.z)*.6),ringMat);bar.position.y=.04;extra.add(bar);}
        }
        view(c,kind);
        const size=new T.Vector2();R.getSize(size);
        const tm=R.toneMapping;
        R.setRenderTarget(null);R.setScissorTest(true);R.setScissor(0,0,W,H);R.setViewport(0,0,W,H);
        R.shadowMap.needsUpdate=true;
        // Cutaway for sealed body shells. Isolate the fitted upholstery
        // in place so the roof, doors and tyres do not obscure the swatch.
        const hidden=[];
        if(kind==='mats'||kind==='covers'){
            for(const o of c.mesh.children)if(o.visible&&o!==c.look.styleCabin){hidden.push(o);o.visible=false;}
        }
        R.render(scene,cam);
        for(const o of hidden)o.visible=true;
        ctx.clearRect(0,0,W,H);
        const dpr=R.getPixelRatio();
        ctx.drawImage(R.domElement,0,R.domElement.height-H*dpr,W*dpr,H*dpr,0,0,W,H);
        R.setScissorTest(false);R.setViewport(0,0,size.x,size.y);
        release();
        return out.toDataURL('image/webp',.86);
    }
    return {shot,W,H};
})();
