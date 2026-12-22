// Фотостудия значков (задача A1, 20.12.2026).
// Снимает НАСТОЯЩИЕ 3D-модели и фактуры игры для кнопок меню: мебель, стены, фундаменты,
// полы, обои, крыши, машины, трактор. У всех снимков один свет, один фон, один ракурс
// и один размер (webp 256×256), поэтому кнопки в меню выглядят одной семьёй.
//
// Свет — как в самой игре: небо Poly Haven «kloofendal_48d_partly_cloudy» (skyLightSH из
// sky-light.js, те же множители), солнце той же силы (3), та же тональная кривая
// рендерера игры. За основу взята студия гаража (tools/garage-thumbs-studio.js): снимок
// рисуется в угол настоящего холста игры и сразу копируется, ничего не мелькает.
//
// Подключает tools/icon-studio/shoot.py внутри загруженной игры (window.g).
// API: iconStudio.shot(object3D,{view}) → 'data:image/webp;base64,…'
//      iconStudio.wall/floor/block/roof(material,…) → маленький кусочек стены, пола и т. п.
window.iconStudio=(()=>{
    const T=THREE,R=g.renderer,S=256;
    const scene=new T.Scene();
    // Один фон для всех: светлый, тёплый, сверху чуть светлее (как студия гаража).
    const cv=document.createElement('canvas');cv.width=4;cv.height=128;
    {const x=cv.getContext('2d'),gr=x.createLinearGradient(0,0,0,128);gr.addColorStop(0,'#f6f6f1');gr.addColorStop(1,'#dfe2d9');x.fillStyle=gr;x.fillRect(0,0,4,128);}
    const back=new T.CanvasTexture(cv);back.colorSpace=T.SRGBColorSpace;scene.background=back;
    // Небо Poly Haven, как в sky-light.js.
    const probe=new T.LightProbe();
    probe.sh.coefficients.forEach((c,i)=>c.fromArray(skyLightSH[i]).multiplyScalar(i===0?1:i===1?.9:.7));
    probe.intensity=.75;scene.add(probe);
    scene.add(new T.HemisphereLight(0xffffff,0x8a8f84,.3));
    // Солнце слева сверху спереди — тень ложится назад-вправо и не закрывает вещь.
    const sun=new T.DirectionalLight(0xffffff,3);sun.position.set(-4,9,6);sun.castShadow=true;
    sun.shadow.mapSize.set(1024,1024);sun.shadow.bias=-.0004;sun.shadow.normalBias=.02;sun.shadow.radius=4;
    scene.add(sun,sun.target);
    const catcher=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShadowMaterial({opacity:.28}));
    catcher.rotation.x=-Math.PI/2;catcher.receiveShadow=true;scene.add(catcher);
    const cam=new T.PerspectiveCamera(26,1,.01,200);
    const out=document.createElement('canvas');out.width=out.height=S;const ctx=out.getContext('2d');
    // Ракурсы. Все вещи — «три четверти спереди-сверху», плоские фактуры — почти в лоб.
    const views={
        item:{dir:[.62,.52,1],fill:.86},      // мебель, машины, трактор
        front:{dir:[.18,.16,1],fill:.9},      // кусок стены / обоев почти в лоб
        top:{dir:[.35,1.15,1],fill:.9},       // пол: сверху под углом
        roof:{dir:[.75,.7,1],fill:.9},
        low:{dir:[.75,.32,1],fill:.86},
        beast:{dir:[.75,.3,1],fill:1.06},      // зверь целиком, с хвостом и рогами
        bird:{dir:[.75,.3,1],fill:.52},       // птица со сложенными крыльями (рамка у модели — по раскрытым)
        room:{dir:[.8,.78,1],fill:.8},       // уголок комнаты с мебелью (C1)
        plant:{dir:[.6,.42,1],fill:.66},     // цветы на клумбе: ниже и ближе, чтобы цветки были крупно
    };
    const white=geo=>{const n=geo.attributes.position.count;geo.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(n*3).fill(1),3));return geo;};
    // UV в метрах: одна картинка покрывает 1/scale метров, как в cottage-garden.js.
    function metricBox(w,h,d,scale=1){
        const geo=new T.BoxGeometry(w,h,d),p=geo.attributes.position,n=geo.attributes.normal,uv=geo.attributes.uv;
        for(let i=0;i<p.count;i++){
            const ax=Math.abs(n.getX(i)),ay=Math.abs(n.getY(i));
            const u=ax>.5?p.getZ(i):p.getX(i),v=ay>.5?p.getZ(i):p.getY(i);
            uv.setXY(i,u*scale,v*scale);
        }
        return white(geo);
    }
    const mesh=(geo,m)=>{const o=new T.Mesh(geo,m);o.castShadow=o.receiveShadow=true;return o;};
    // Кусочки для фактур. Размеры подобраны, чтобы было видно рисунок (кирпич, доску, плитку).
    function wall(material,scale=1){const g2=new T.Group();const w=mesh(metricBox(1.6,1.25,.16,scale),material);w.position.y=.625;g2.add(w);g2.userData.view='front';return g2;}
    function floor(material,scale=1){const g2=new T.Group();const f=mesh(metricBox(1.5,.08,1.5,scale),material);f.position.y=.04;g2.add(f);g2.userData.view='top';return g2;}
    function block(material,scale=1){const g2=new T.Group();const b=mesh(metricBox(1.4,.55,1.1,scale),material);b.position.y=.275;g2.add(b);g2.userData.view='item';return g2;}
    function roof(material){
        // Двускатный кусочек крыши: два ската под тем же уклоном, что в roof.js (0,85 м на метр).
        const g2=new T.Group(),len=1.8,run=.9,rise=run*.85,slope=Math.hypot(run,rise),tilt=Math.atan2(rise,run);
        for(const s of [-1,1]){
            const m=mesh(metricBox(len,.06,slope),material);
            m.position.set(0,rise/2+.03,s*run/2);m.rotation.x=s*tilt;g2.add(m);
        }
        g2.userData.view='roof';return g2;
    }
    // Положить вещь в студию: центр по X/Z на нуле, низ на полу.
    function frame(obj,view){
        const box=new T.Box3().setFromObject(obj);
        const c=box.getCenter(new T.Vector3());obj.position.x-=c.x;obj.position.z-=c.z;obj.position.y-=box.min.y;obj.updateMatrixWorld(true);
        box.setFromObject(obj);
        const sphere=box.getBoundingSphere(new T.Sphere()),r=sphere.radius||1;
        const v=views[view]||views.item,dir=new T.Vector3(...v.dir).normalize();
        const dist=r/Math.sin(T.MathUtils.degToRad(cam.fov/2))*v.fill;
        cam.position.copy(sphere.center).addScaledVector(dir,dist);cam.near=dist/50;cam.far=dist*4;
        cam.up.set(0,1,0);cam.lookAt(sphere.center);cam.updateProjectionMatrix();
        // Тень и пол под размер вещи.
        catcher.scale.setScalar(r*8);catcher.position.y=box.min.y+.001;
        sun.position.copy(sphere.center).add(new T.Vector3(-.45,1,.6).multiplyScalar(r*4));sun.target.position.copy(sphere.center);
        Object.assign(sun.shadow.camera,{left:-r*1.6,right:r*1.6,top:r*1.6,bottom:-r*1.6,near:.01,far:r*10});
        sun.shadow.camera.updateProjectionMatrix();
    }
    function render(){
        const size=new T.Vector2();R.getSize(size);
        const dpr=R.getPixelRatio();
        R.setRenderTarget(null);R.setScissorTest(true);R.setScissor(0,0,S,S);R.setViewport(0,0,S,S);
        R.shadowMap.needsUpdate=true;
        R.render(scene,cam);
        ctx.clearRect(0,0,S,S);
        ctx.drawImage(R.domElement,0,R.domElement.height-S*dpr,S*dpr,S*dpr,0,0,S,S);
        R.setScissorTest(false);R.setViewport(0,0,size.x,size.y);
        return out.toDataURL('image/webp',.88);
    }
    // Снимок без фона (userData.clear): прозрачность считаем из двух кадров — на чёрном и на белом.
    function cutout(){
        const frames=['#000','#fff'].map(c=>{scene.background=new T.Color(c);catcher.visible=false;render();return ctx.getImageData(0,0,S,S);});
        scene.background=back;catcher.visible=true;
        const [dark,light]=frames,d=dark.data,l=light.data;
        for(let i=0;i<d.length;i+=4){
            const a=Math.max(0,Math.min(1,1-(l[i]-d[i]+l[i+1]-d[i+1]+l[i+2]-d[i+2])/765));
            for(let k=0;k<3;k++)d[i+k]=a>.01?Math.min(255,d[i+k]/a):0;
            d[i+3]=a*255;
        }
        ctx.putImageData(dark,0,0);
        return out.toDataURL('image/webp',.9);
    }
    // Снять вещь. Вещь из мира (машина) возвращается на своё место.
    function shot(obj,{view,clear=obj.userData.clear}={}){
        const held={parent:obj.parent,p:obj.position.clone(),q:obj.quaternion.clone(),vis:obj.visible};
        scene.add(obj);obj.visible=true;
        obj.traverse(o=>{if(o.isMesh){o.castShadow=true;o.frustumCulled=false;}});
        frame(obj,view||obj.userData.view);
        const url=clear?cutout():render();
        scene.remove(obj);held.parent?.add(obj);obj.position.copy(held.p);obj.quaternion.copy(held.q);obj.visible=held.vis;
        return url;
    }
    // Лист со всеми снимками на одной картинке (для проверки глазами).
    async function sheet(list,cols=12,cell=128){
        const rows=Math.ceil(list.length/cols),c=document.createElement('canvas');c.width=cols*cell;c.height=rows*(cell+16);
        const x=c.getContext('2d');x.fillStyle='#ffffff';x.fillRect(0,0,c.width,c.height);x.font='10px system-ui';x.fillStyle='#333';x.textAlign='center';
        for(let i=0;i<list.length;i++){
            const img=new Image();img.src=list[i].url;await img.decode();
            const cx=(i%cols)*cell,cy=Math.floor(i/cols)*(cell+16);
            x.drawImage(img,cx+2,cy+2,cell-4,cell-4);x.fillText(String(list[i].label).slice(0,22),cx+cell/2,cy+cell+10);
        }
        return c.toDataURL('image/png');
    }
    // Снять кусочек самого мира игры (например, вскопанную грядку: её рисует шейдер земли,
    // отдельной модели у неё нет). Свет и земля — те, что в игре сейчас.
    function sceneShot({x,y,z,r=1.6,dir=[.62,.9,1]}){
        const d=new T.Vector3(...dir).normalize(),dist=r/Math.sin(T.MathUtils.degToRad(cam.fov/2))*.86;
        cam.position.set(x,y,z).addScaledVector(d,dist);cam.near=dist/50;cam.far=dist*4;
        cam.up.set(0,1,0);cam.lookAt(x,y,z);cam.updateProjectionMatrix();
        // Кольца-подсказки над грядкой (garden-care.js) — это не сама вещь, на время снимка прячем.
        const hid=[];g.scene.traverse(o=>{if(o.visible&&o.geometry?.type==='RingGeometry'){const t=o.parent!==g.scene?o.parent:o;t.visible=false;hid.push(t);}});
        const url=(()=>{const size=new T.Vector2();R.getSize(size);const dpr=R.getPixelRatio();
            R.setRenderTarget(null);R.setScissorTest(true);R.setScissor(0,0,S,S);R.setViewport(0,0,S,S);
            R.shadowMap.needsUpdate=true;R.render(g.scene,cam);
            ctx.clearRect(0,0,S,S);ctx.drawImage(R.domElement,0,R.domElement.height-S*dpr,S*dpr,S*dpr,0,0,S,S);
            R.setScissorTest(false);R.setViewport(0,0,size.x,size.y);return out.toDataURL('image/webp',.88);})();
        for(const o of hid)o.visible=true;
        return url;
    }
    return {shot,sceneShot,wall,floor,block,roof,sheet,S,views};
})();
