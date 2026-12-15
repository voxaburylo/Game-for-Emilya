'use strict';

// Named districts around the home street, close enough to walk between (about half a
// minute on foot). A chip at the top shows where the resident is; tapping it opens a
// 3D model of the whole neighbourhood: real relief, rivers, forests, district colours,
// the players online. Drag to look around, pinch or wheel to zoom, tap to go somewhere.
function createDistrictMap({field,position,travel,people,quarries}){
    const D=[
        {name:'Липовая аллея',x:-4,z:36,home:true,color:'#e0b75a'},
        {name:'Центр',x:64,z:4,color:'#c8586f',city:true},
        {name:'Сосновый бор',x:-150,z:-90,color:'#3f7d4f'},
        {name:'Горный перевал',x:63,z:-120,color:'#9a8d78'},
        {name:'Берег притока',x:-128,z:168,color:'#4a93a8'},
        {name:'Ольховая слобода',x:150,z:90,color:'#b9785a'},
        {name:'Озёрный край',x:20,z:220,color:'#5aa0c8'},
        {name:'Северные холмы',x:-20,z:-230,color:'#8aa35c'},
        {name:'Грибная гора',x:-60,z:-192,color:'#8c6239'},   // площадка у подножия, тропа ведёт на макушку (frontier.js mushroomMount)
        {name:'Дальние луга',x:220,z:-20,color:'#c8b45a'},
        {name:'Западная ферма',x:-220,z:30,color:'#c98f4a'},
    ];
    const wet=(x,z)=>field.mapHeight(x,z)<riverLevel+.2;
    for(const d of D){
        if(d.home||!wet(d.x,d.z))continue;
        found:for(let r=6;r<90;r+=6)for(let a=0;a<12;a++){
            const x=d.x+Math.cos(a/12*Math.PI*2)*r,z=d.z+Math.sin(a/12*Math.PI*2)*r;
            if(field.within(x,z)&&!wet(x,z)){d.x=Math.round(x);d.z=Math.round(z);break found;}
        }
    }
    const WILD=170,EXTENT=330;
    function districtAt(x,z){
        let best=null,bd=Infinity;
        for(const d of D){const v=Math.hypot(x-d.x,z-d.z);if(v<bd){bd=v;best=d;}}
        return bd>WILD?null:best;
    }
    const nameAt=(x,z)=>districtAt(x,z)?.name||'Дикие земли';

    const css=document.createElement('style');css.textContent=`
#district-chip{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 40px);z-index:6;
 border:0;border-radius:999px;padding:6px 13px;min-height:32px;background:#fbfaf3e8;color:#24302a;font:600 13px system-ui;box-shadow:0 2px 8px #0003;white-space:nowrap}
body:has(#landscape-menu:not([hidden])) #district-chip,body:has(#furn-shelf:not([hidden])) #district-chip,body:has(#decor-bar:not([hidden])) #district-chip,body:has(#build-bar:not([hidden])) #district-chip{display:none}
#district-map{box-sizing:border-box;position:fixed;inset:0;margin:auto;border:0;padding:0;width:min(1100px,100vw);height:min(760px,100dvh);max-width:100vw;max-height:100dvh;background:#fbfaf3;color:#24302a;border-radius:16px;overflow:hidden}
#district-map::backdrop{background:#14231bcc}
#district-map[open]{display:grid;grid-template-columns:1fr min(260px,34%);grid-template-rows:auto 1fr}
#district-map header{position:static!important;inset:auto!important;width:auto!important;background:none!important;box-shadow:none!important;grid-column:1/-1;grid-row:1;display:flex;align-items:center;gap:8px;padding:8px 10px 6px 14px}
#district-map header h2{margin:0;font-size:18px;flex:1}
#district-map header button{min-height:36px;padding:4px 12px;border-radius:999px;border:1px solid #cfd6c6;background:#eef1e8;font:600 13px system-ui;color:#24302a}
#district-map header .dm-close{width:40px;font-size:22px;padding:0}
#district-map .dm-view{grid-row:2;position:relative;min-height:0;margin:0 0 10px 10px;border-radius:12px;overflow:hidden;background:#bcd3e0;touch-action:none;cursor:grab}
#district-map .dm-view canvas{width:100%;height:100%;display:block}
#district-map .dm-labels{position:absolute;inset:0;pointer-events:none}
#district-map .dm-labels span{position:absolute;transform:translate(-50%,-100%);white-space:nowrap;font:700 12px system-ui;padding:3px 8px;border-radius:999px;background:#fbfaf3e6;color:#24302a;box-shadow:0 1px 4px #0003;pointer-events:auto;cursor:pointer}
#district-map .dm-labels span.p{background:#d9534f;color:#fff}#district-map .dm-labels span.p.friend{background:#2f8f4e}#district-map .dm-labels span.me{background:#2a6fdb;color:#fff;transform:translate(-50%,30%)}
#district-map .dm-labels span i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px}
#district-map .dm-hint{position:absolute;left:10px;bottom:8px;font:600 11px system-ui;color:#fff;text-shadow:0 1px 3px #000a;pointer-events:none}
#district-map aside{grid-row:2;min-height:0;overflow:auto;padding:0 10px 10px;display:flex;flex-direction:column;gap:6px}
#district-map aside h3{margin:6px 2px 0;font-size:13px;color:#5b6a5f;font-weight:600}
#district-map aside button{flex:0 0 auto;display:flex;align-items:center;gap:8px;text-align:left;min-height:40px;padding:6px 10px;border-radius:10px;border:1px solid #d8ddd0;background:#fff;font:600 13px system-ui;color:#24302a}
#district-map aside button i{width:12px;height:12px;border-radius:50%;flex:0 0 auto}
#district-map aside .dm-list button{padding:5px 10px 5px 5px;gap:10px}
#district-map aside button b.th{flex:0 0 auto;width:64px;height:46px;border-radius:8px;background:var(--c) center/cover no-repeat;box-shadow:inset 0 0 0 2px var(--c),0 1px 3px #0002}
#district-map aside button small{margin-left:auto;color:#6b776d;font-weight:500;white-space:nowrap}
#district-map aside .dm-go{background:#3d7a52;color:#fff;border-color:#3d7a52;justify-content:center}
#district-map aside .dm-go:disabled{opacity:.5}
#district-map .dm-pick{font-size:13px;margin:2px;display:flex;flex-direction:column;gap:6px}
@media (max-width:640px),(max-height:430px){#district-map[open]{grid-template-columns:1fr 200px}#district-map{border-radius:0}}
@media (orientation:portrait) and (max-width:640px){#district-map[open]{grid-template-columns:1fr;grid-template-rows:auto 1fr auto}#district-map aside{grid-row:3;max-height:36dvh}#district-map .dm-view{margin:0 10px}}`;
    document.head.append(css);

    const chip=document.createElement('button');chip.type='button';chip.id='district-chip';document.body.append(chip);
    const dlg=document.createElement('dialog');dlg.id='district-map';dlg.setAttribute('aria-label','Карта районов');
    dlg.innerHTML=`<header><h2>Карта районов</h2><button type="button" class="dm-me">Где я</button><button type="button" class="dm-close" aria-label="Закрыть">×</button></header>
<div class="dm-view"><div class="dm-labels"></div><div class="dm-hint">Веди пальцем по карте. Раздвинь два пальца, чтобы приблизить.</div></div>
<aside><div class="dm-pick"></div><h3 class="dm-ph">Игроки онлайн</h3><div class="dm-people" style="display:contents"></div><h3>Районы</h3><div class="dm-list" style="display:contents"></div></aside>`;
    document.body.append(dlg);
    const view=dlg.querySelector('.dm-view'),labels=dlg.querySelector('.dm-labels');
    const pickBox=dlg.querySelector('.dm-pick'),list=dlg.querySelector('.dm-list'),peopleBox=dlg.querySelector('.dm-people'),peopleHead=dlg.querySelector('.dm-ph');
    const go=(x,z)=>{dlg.close();travel(x,z);};
    dlg.querySelector('.dm-close').onclick=()=>dlg.close();
    for(const d of D){
        const b=document.createElement('button');b.type='button';
        b.innerHTML=`<b class="th" style="--c:${d.color}"></b><span>${d.name}${d.home?' 🏠':''}</span><small></small>`;
        b.onclick=()=>go(d.x,d.z);d.button=b;list.append(b);
    }

    if(quarries){
        const jobs=document.createElement('div');
        jobs.className='dm-jobs';
        jobs.style.cssText='display:grid;gap:5px';
        const title=document.createElement('h3');title.textContent='Работа на карьерах';jobs.append(title);
        for(const s of quarrySites){
            const b=document.createElement('button');b.type='button';
            const where=document.createElement('small');where.textContent=s.place;
            b.append(s.name,where);
            b.onclick=()=>{go(s.x,s.z);quarries.open(s);};
            jobs.append(b);
        }
        list.previousElementSibling.before(jobs);
    }

    // ---------- the 3D model (built once, on first open) ----------
    let model=null;
    function build(){
        const T=THREE,group=new T.Group(),step=4,n=Math.round(EXTENT*2/step)+1;
        const geo=new T.PlaneGeometry(EXTENT*2,EXTENT*2,n-1,n-1);geo.rotateX(-Math.PI/2);
        const pos=geo.attributes.position,colors=new Float32Array(pos.count*3),c=new T.Color(),tint=new T.Color();
        const grassLow=new T.Color('#5f9a45'),grassHigh=new T.Color('#86a85a'),rock=new T.Color('#9a9384'),sand=new T.Color('#cdbb8a'),wild=new T.Color('#6d8f4f');
        for(let i=0;i<pos.count;i++){
            const x=pos.getX(i),z=pos.getZ(i),y=field.within(x,z)?field.mapHeight(x,z):riverLevel+1;
            pos.setY(i,y);
            const h=Math.min(1,Math.max(0,(y-riverLevel)/30));
            c.copy(grassLow).lerp(grassHigh,h);
            if(y<riverLevel+.6)c.lerp(sand,.75);
            const sx=field.mapHeight(x+step,z)-y,sz=field.mapHeight(x,z+step)-y,slope=Math.hypot(sx,sz)/step;
            if(slope>.7)c.lerp(rock,Math.min(1,(slope-.7)*1.5));
            const d=districtAt(x,z);
            if(d){tint.set(d.color);c.lerp(tint,.16);}else c.lerp(wild,.35);
            colors[i*3]=c.r;colors[i*3+1]=c.g;colors[i*3+2]=c.b;
        }
        geo.setAttribute('color',new T.BufferAttribute(colors,3));geo.computeVertexNormals();
        const ground=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.95}));
        ground.receiveShadow=true;group.add(ground);
        // District borders: a light dotted line draped on the ground.
        const pts=[];
        for(let z=-EXTENT;z<EXTENT;z+=3)for(let x=-EXTENT;x<EXTENT;x+=3){
            const a=districtAt(x,z);
            if(a!==districtAt(x+3,z)||a!==districtAt(x,z+3))pts.push(x,field.mapHeight(x,z)+.6,z);
        }
        const bg=new T.BufferGeometry();bg.setAttribute('position',new T.Float32BufferAttribute(pts,3));
        group.add(new T.Points(bg,new T.PointsMaterial({color:0xfbfaf3,size:2.2,sizeAttenuation:true,transparent:true,opacity:.75})));
        // Water.
        const water=new T.Mesh(new T.PlaneGeometry(EXTENT*2,EXTENT*2),new T.MeshStandardMaterial({color:0x3f8fb0,roughness:.15,metalness:.1,transparent:true,opacity:.82}));
        water.rotation.x=-Math.PI/2;water.position.y=riverLevel-.05;group.add(water);
        // Forest: the same trees the world grows, as small 3D crowns.
        const pines=[],leafy=[],rocks=[],dummy=new T.Object3D();
        for(let gz=Math.floor(-EXTENT/8);gz<EXTENT/8;gz++)for(let gx=Math.floor(-EXTENT/8);gx<EXTENT/8;gx++){
            const p=field.prop(gx,gz);if(!p)continue;
            (p.kind===4?rocks:p.kind>=2?pines:leafy).push(p);
        }
        function inst(geom,mat,arr){
            const m=new T.InstancedMesh(geom,mat,Math.max(1,arr.length));m.count=arr.length;m.castShadow=true;
            arr.forEach((p,i)=>{dummy.position.set(p.x,p.y,p.z);dummy.rotation.y=p.turn;const s=p.scale;dummy.scale.set(s,s,s);dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);});
            group.add(m);
        }
        const pineGeo=new T.ConeGeometry(2.2,7,7);pineGeo.translate(0,5,0);
        const leafGeo=new T.IcosahedronGeometry(2.8,0);leafGeo.translate(0,5,0);
        const trunkGeo=new T.CylinderGeometry(.35,.45,3,5);trunkGeo.translate(0,1.5,0);
        inst(pineGeo,new T.MeshStandardMaterial({color:0x2f5e3a,roughness:.9,flatShading:true}),pines);
        inst(leafGeo,new T.MeshStandardMaterial({color:0x4f8a3c,roughness:.9,flatShading:true}),leafy);
        inst(trunkGeo,new T.MeshStandardMaterial({color:0x6b4f36,roughness:1}),[...pines,...leafy]);
        inst(new T.DodecahedronGeometry(1,0),new T.MeshStandardMaterial({color:0x8e8a80,roughness:1,flatShading:true}),rocks);
        // Houses: a few little homes on each district's square.
        const wallM=new T.MeshStandardMaterial({color:0xf1e8d6,roughness:.9}),roofM=new T.MeshStandardMaterial({color:0xa5523f,roughness:.8,flatShading:true});
        for(const d of D){
            const y=field.mapHeight(d.x,d.z);
            for(let k=0;k<(d.home?1:d.city?0:3);k++){
                const a=k*2.1+d.x*.01,r=d.home?0:9,hx=d.x+Math.cos(a)*r,hz=d.z+Math.sin(a)*r,hy=field.mapHeight(hx,hz);
                if(hy<riverLevel+.3)continue;
                const s=d.home?1.6:1;
                const house=new T.Mesh(new T.BoxGeometry(6*s,4*s,5*s),wallM);house.position.set(hx,hy+2*s,hz);house.rotation.y=a;house.castShadow=true;group.add(house);
                const roof=new T.Mesh(new T.ConeGeometry(4.8*s,3*s,4),roofM);roof.position.set(hx,hy+5.5*s,hz);roof.rotation.y=a+Math.PI/4;roof.castShadow=true;group.add(roof);
            }
            const plate=new T.Mesh(new T.CylinderGeometry(.9,.9,1,14),new T.MeshStandardMaterial({color:d.color}));plate.position.set(d.x,y+.5,d.z);group.add(plate);
        }
        // The town: its real buildings and the road with the bridge.
        if(typeof cityPlan!=='undefined'){
            const P=cityPlan,townM=new T.MeshStandardMaterial({color:0xe9e1d3,roughness:.85}),roofT=new T.MeshStandardMaterial({color:0x6b6f73,roughness:.8});
            for(const b of P.buildings){
                const w=b.x1-b.x0,dd=b.z1-b.z0,y=field.mapHeight((b.x0+b.x1)/2,(b.z0+b.z1)/2);
                const m=new T.Mesh(new T.BoxGeometry(w,b.h*1.6,dd),townM);m.position.set((b.x0+b.x1)/2,y+b.h*.8,(b.z0+b.z1)/2);m.castShadow=true;group.add(m);
                const r=new T.Mesh(new T.BoxGeometry(w+.6,.8,dd+.6),roofT);r.position.set(m.position.x,y+b.h*1.6+.4,m.position.z);group.add(r);
            }
            const pts=P.samples.map(s=>new T.Vector3(s.x,(s.bridge?P.deckY:field.mapHeight(s.x,s.z))+.7,s.z));
            const streetM=new T.MeshStandardMaterial({color:0x5c5f63,roughness:.9});
            group.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts),pts.length,1.6,4,false),streetM));
            for(const r of P.live?.roads||[]){
                if(r.kind!=='lane'||r.samples.length<2)continue;
                const line=r.samples.map(s=>new T.Vector3(s.x,field.mapHeight(s.x,s.z)+.7,s.z));
                group.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(line),line.length,1.25,4,false),streetM));
            }
            const dirtM=new T.MeshStandardMaterial({color:0xa98a5e,roughness:1});
            for(const r of P.dirt){
                const dp=r.samples.filter((_,i)=>i%2===0||i===r.samples.length-1).map(s=>new T.Vector3(s.x,(s.bridge?s.y:field.mapHeight(s.x,s.z))+.6,s.z));
                group.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(dp),dp.length,1.1,4,false),dirtM));
            }
            // Площади и тротуары города (их можно менять в режиме разработчика).
            for(const a of P.live?.areas||[]){const o=a.item;
                const sq=new T.Mesh(new T.BoxGeometry(o.w,.6,o.d),new T.MeshStandardMaterial({color:0xcbbfa8}));
                sq.position.set(o.x,field.mapHeight(o.x,o.z)+.3,o.z);sq.rotation.y=o.r;group.add(sq);}
        }
        const pin=color=>{const g=new T.Group();const head=new T.Mesh(new T.SphereGeometry(2.2,16,12),new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.35}));head.position.y=9;
            const stem=new T.Mesh(new T.ConeGeometry(1.2,7,10),new T.MeshStandardMaterial({color}));stem.rotation.x=Math.PI;stem.position.y=4.5;g.add(head,stem);return g;};
        const me=pin(0x2a6fdb);group.add(me);
        const scene=new T.Scene();scene.add(group);
        scene.background=new T.Color(0xbcd8ea);scene.fog=new T.Fog(0xbcd8ea,500,1100);
        scene.add(new T.HemisphereLight(0xdff0ff,0x5a6b3c,.9));
        const sun=new T.DirectionalLight(0xfff1d6,1.7);sun.position.set(-160,260,120);sun.castShadow=true;
        Object.assign(sun.shadow.camera,{left:-EXTENT,right:EXTENT,top:EXTENT,bottom:-EXTENT,near:10,far:800});sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0008;
        scene.add(sun);
        const camera=new T.PerspectiveCamera(40,1,2,2500);
        model={scene,camera,ground,me,pin,group,others:new Map(),renderer:null};
    }

    // Camera: target point, distance, yaw, pitch.
    const cam={tx:-4,tz:36,dist:330,yaw:.6,pitch:.95};
    function placeCamera(){
        const {camera}=model,ty=field.mapHeight(cam.tx,cam.tz);
        camera.position.set(cam.tx+Math.sin(cam.yaw)*Math.cos(cam.pitch)*cam.dist,ty+Math.sin(cam.pitch)*cam.dist,cam.tz+Math.cos(cam.yaw)*Math.cos(cam.pitch)*cam.dist);
        camera.lookAt(cam.tx,ty,cam.tz);
    }
    const labelEls=new Map();
    function label(key,html,cls){
        let e=labelEls.get(key);
        if(!e){e=document.createElement('span');labels.append(e);labelEls.set(key,e);}
        if(e.className!==(cls||''))e.className=cls||'';if(e._h!==html){e.innerHTML=html;e._h=html;e._w=0;}return e;
    }
    const v3=new THREE.Vector3();
    // Keep the labels from covering each other: «Вы» stays where it is, the rest are
    // placed nearest first; a label that would cover another moves up (or down) a step,
    // and if there is no free spot it fades out until the view changes.
    const hint=dlg.querySelector('.dm-hint');
    function spreadLabels(shown,W,H){
        const taken=[];
        if(hint.offsetWidth){const h=hint.offsetHeight;taken.push({x:6,y:H-8-h-2,w:hint.offsetWidth+8,h:h+4});}
        shown.sort((a,b)=>(b.me-a.me)||(a.depth-b.depth));
        const hit=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
        for(const o of shown){
            const w=o.e._w||(o.e._w=o.e.offsetWidth),h=o.e._hh||(o.e._hh=o.e.offsetHeight);
            const dx=Math.max(4-(o.sx-w/2),Math.min(0,W-4-(o.sx+w/2))),x=o.sx-w/2+dx,y=o.me?o.sy+h*.3:o.sy-h;
            let dy=0,ok=o.me;
            if(!ok)for(const step of [0,-1,1,-2,2,-3]){
                const box={x:x-2,y:y+step*(h+3)-2,w:w+4,h:h+4};
                if(box.y<0||box.y+box.h>H)continue;
                if(!taken.some(t=>hit(box,t))){dy=step*(h+3);ok=true;break;}
            }
            o.e.style.marginTop=dy?dy+'px':'';o.e.style.marginLeft=dx?dx+'px':'';
            o.e.style.opacity=ok?'':'0';o.e.style.pointerEvents=ok?'':'none';
            if(ok)taken.push({x:x-2,y:y+dy-2,w:w+4,h:h+4});
        }
    }
    function render(){
        if(!dlg.open||!model?.renderer)return;
        const {renderer,scene,camera,me}=model,r=view.getBoundingClientRect();
        const W=Math.max(50,r.width),H=Math.max(50,r.height),pr=renderer.getPixelRatio();
        if(renderer.domElement.width!==Math.floor(W*pr)||renderer.domElement.height!==Math.floor(H*pr)){renderer.setSize(W,H,false);camera.aspect=W/H;camera.updateProjectionMatrix();}
        const p=position();me.position.set(p.x,field.mapHeight(p.x,p.z),p.z);
        const ps=people(),seen=new Set();
        ps.forEach((o,i)=>{const k='p'+i+(o.friend?'f':'');seen.add(k);let m=model.others.get(k);if(!m){m=model.pin(o.friend?0x2fa35a:0xd9534f);model.group.add(m);model.others.set(k,m);}m.position.set(o.x,field.mapHeight(o.x,o.z),o.z);});
        for(const [k,m] of model.others)if(!seen.has(k)){model.group.remove(m);model.others.delete(k);}
        placeCamera();renderer.render(scene,camera);
        const used=new Set(),shown=[];
        const put=(key,x,y,z,html,cls,onclick)=>{
            v3.set(x,y,z).project(camera);
            const e=label(key,html,cls);used.add(key);
            const vis=v3.z<1&&Math.abs(v3.x)<1.05&&Math.abs(v3.y)<1.05;e.style.display=vis?'':'none';
            if(vis){const sx=(v3.x+1)/2*W,sy=(1-v3.y)/2*H;e.style.left=sx+'px';e.style.top=sy+'px';shown.push({e,sx,sy,me:cls==='me',depth:v3.z});}
            e.onclick=onclick||null;
        };
        for(const d of D)put(d.name,d.x,field.mapHeight(d.x,d.z)+(d.home?12:9),d.z,`<i style="background:${d.color}"></i>${d.name}${d.home?' 🏠':''}`,'',()=>go(d.x,d.z));
        ps.forEach((o,i)=>put('pl'+i+(o.friend?'f':''),o.x,field.mapHeight(o.x,o.z)+13,o.z,(o.friend?'💚 ':'')+o.name,o.friend?'p friend':'p',()=>go(o.x+1.5,o.z+1.5)));
        put('me',p.x,field.mapHeight(p.x,p.z),p.z,'Вы','me');
        for(const [k,e] of labelEls)if(!used.has(k)){e.remove();labelEls.delete(k);}
        spreadLabels(shown,W,H);
        requestAnimationFrame(render);
    }
    function lists(){
        const p=position(),here=districtAt(p.x,p.z);
        for(const d of D){d.button.querySelector('small').textContent=d===here?'вы здесь':Math.round(Math.hypot(d.x-p.x,d.z-p.z))+' м';}
        const ps=people();peopleBox.textContent='';peopleHead.hidden=!ps.length;
        for(const o of ps){
            const b=document.createElement('button');b.type='button';
            const dot=document.createElement('i');dot.style.background=o.friend?'#2fa35a':'#d9534f';
            const where=document.createElement('small');where.textContent=nameAt(o.x,o.z);
            b.append(dot,'В гости: '+o.name,where);
            b.onclick=()=>{go(o.x+1.5,o.z+1.5);globalThis.Skills?.visitGift();};peopleBox.append(b);
        }
    }
    function choose(x,z){
        pickBox.textContent='';
        const t=document.createElement('div');t.textContent='📍 '+nameAt(x,z)+(wet(x,z)?' · здесь вода':'')+' · '+Math.round(Math.hypot(x-position().x,z-position().z))+' м';
        const b=document.createElement('button');b.type='button';b.className='dm-go';b.textContent='Перейти сюда';
        b.disabled=wet(x,z);b.onclick=()=>go(x,z);pickBox.append(t,b);
    }
    // Gestures: one finger drags, two fingers zoom and turn, wheel zooms, a tap picks a place.
    const pointers=new Map();let moved=0,pinch=0,twist=0;
    const pair=()=>{const [a,b]=[...pointers.values()];return {d:Math.hypot(a.x-b.x,a.y-b.y),a:Math.atan2(b.y-a.y,b.x-a.x)};};
    view.addEventListener('pointerdown',e=>{if(e.target.closest('.dm-labels span'))return;view.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});moved=0;
        if(pointers.size===2){const q=pair();pinch=q.d;twist=q.a;}});
    view.addEventListener('pointermove',e=>{
        const prev=pointers.get(e.pointerId);if(!prev)return;
        const dx=e.clientX-prev.x,dy=e.clientY-prev.y;prev.x=e.clientX;prev.y=e.clientY;moved+=Math.abs(dx)+Math.abs(dy);
        if(pointers.size===2){const q=pair();if(pinch)cam.dist=Math.min(700,Math.max(50,cam.dist*pinch/q.d));cam.yaw-=q.a-twist;pinch=q.d;twist=q.a;return;}
        if(e.shiftKey||e.buttons===2){cam.yaw-=dx*.006;cam.pitch=Math.min(1.45,Math.max(.35,cam.pitch+dy*.004));return;}
        const k=cam.dist/view.clientHeight*1.1,c=Math.cos(cam.yaw),s=Math.sin(cam.yaw),sp=Math.sin(cam.pitch);
        cam.tx=Math.max(-EXTENT,Math.min(EXTENT,cam.tx-(dx*c+dy*s/sp)*k));
        cam.tz=Math.max(-EXTENT,Math.min(EXTENT,cam.tz-(-dx*s+dy*c/sp)*k));
    });
    view.addEventListener('pointerup',e=>{
        const was=pointers.size;pointers.delete(e.pointerId);if(pointers.size<2)pinch=0;
        if(was===1&&moved<8&&model){
            const r=view.getBoundingClientRect(),ray=new THREE.Raycaster();
            ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},model.camera);
            const hit=ray.intersectObject(model.ground)[0];if(hit)choose(hit.point.x,hit.point.z);
        }
    });
    view.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);pinch=0;});
    view.addEventListener('contextmenu',e=>e.preventDefault());
    view.addEventListener('wheel',e=>{e.preventDefault();cam.dist=Math.min(700,Math.max(50,cam.dist*Math.exp(e.deltaY*.0012)));},{passive:false});
    dlg.querySelector('.dm-me').onclick=()=>{const p=position();cam.tx=p.x;cam.tz=p.z;cam.dist=150;};

    // Miniatures for the district list: one small 3D shot of each district, taken from
    // the same model the first time the map opens, then kept as pictures.
    let thumbsDone=false;
    function thumbs(){
        if(thumbsDone)return;thumbsDone=true;
        const {renderer,scene,me}=model,w=192,h=138,cam2=new THREE.PerspectiveCamera(40,w/h,2,2500);
        renderer.setSize(w,h,false);me.visible=false;
        for(const d of D){
            const y=field.mapHeight(d.x,d.z),dist=d.home?52:62,yaw=.6,pitch=.7;
            cam2.position.set(d.x+Math.sin(yaw)*Math.cos(pitch)*dist,y+Math.sin(pitch)*dist,d.z+Math.cos(yaw)*Math.cos(pitch)*dist);
            cam2.lookAt(d.x,y+3,d.z);
            try{renderer.render(scene,cam2);const url=renderer.domElement.toDataURL('image/jpeg',.82);
                d.button.querySelector('.th').style.backgroundImage=`url(${url})`;}catch{}
        }
        me.visible=true;renderer.setSize(1,1,false);
    }

    let timer=0;
    function open(){
        document.getElementById('life-menu')?.removeAttribute('open');
        if(!model)build();
        if(!model.renderer){
            const r=new THREE.WebGLRenderer({antialias:true});
            enableLegacySkinning(THREE,r);
            r.setPixelRatio(Math.min(matchMedia('(pointer:coarse)').matches?1.5:2,devicePixelRatio||1));
            r.shadowMap.enabled=true;r.shadowMap.type=THREE.PCFSoftShadowMap;r.outputColorSpace=THREE.SRGBColorSpace;
            r.toneMapping=THREE.ACESFilmicToneMapping;r.toneMappingExposure=1.05;
            view.prepend(r.domElement);model.renderer=r;
        }
        thumbs();
        const p=position();cam.tx=p.x;cam.tz=p.z;cam.dist=470;
        pickBox.textContent='Нажми на карту, чтобы выбрать место, или на название района.';
        dlg.showModal();lists();requestAnimationFrame(render);
        clearInterval(timer);timer=setInterval(()=>{if(!dlg.open)return clearInterval(timer);lists();},1500);
    }
    // Free the second WebGL context when the map closes (phones allow only a few).
    dlg.addEventListener('close',()=>{if(model?.renderer){model.renderer.dispose();model.renderer.forceContextLoss?.();model.renderer.domElement.remove();model.renderer=null;}});
    chip.onclick=open;
    const atlas=document.getElementById('world-atlas');if(atlas){atlas.textContent='Карта районов';atlas.onclick=open;}
    let last='';
    function update(){const p=position(),n='📍 '+nameAt(p.x,p.z);if(n!==last){last=n;chip.textContent=n;}}
    setInterval(update,700);update();
    return {open,nameAt,districts:D};
}
