'use strict';

// Named districts around the home street, close enough to walk between (about half a
// minute on foot). A chip at the top shows where the resident is; tapping it opens a
// 3D model of the whole neighbourhood: real relief, rivers, forests, district colours,
// the players online. Drag to look around, pinch or wheel to zoom, tap to go somewhere.
function createDistrictMap({field,position,travel,people,quarries,atlas,plants}){
    // The offline road builder reads the initial targets here before roads exist.
    // In the game use the actual endpoints, including new destinations.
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
    if(cityPlan.layout?.sin)D.splice(2,0,{name:'Синельникове',x:122.6,z:28.14,color:'#347b80'});
    for(const {name,x,z} of cityPlan.ends){
        const d=D.find(o=>o.name===name);
        if(d)Object.assign(d,{x,z});
        else D.push({name,x,z,color:'#457e63'});
    }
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
    function nameAt(x,z){
        const street=cityPlan.streetAt?.(x,z);
        return street?.startsWith('Алея ')?street:street?'вул. '+street:districtAt(x,z)?.name||'Дикие земли';
    }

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
#district-map .dm-labels .site{display:flex;align-items:center;gap:5px;padding:4px 9px 4px 5px;background:#173e38;color:white;border:2px solid #ffd780;box-shadow:0 2px 5px #12261f61;font-size:13px;z-index:2}
#district-map .site svg,#district-map .dm-jobs svg{width:20px;height:20px;flex:none}
#district-map .dm-labels .site::after{content:"";position:absolute;width:10px;height:10px;background:#ffd780;bottom:-6px;left:var(--pin-x,50%);transform:translateX(-50%) rotate(45deg);border-radius:2px}
#district-map .dm-labels .place{font-size:11px;background:#fff7db;border:1px solid #9e7041;padding:3px 6px;max-width:165px;overflow:hidden;text-overflow:ellipsis}
#district-map .dm-labels .selected{color:white;background:#186455;border-color:white}
#district-map .dm-labels [role=button]:focus-visible{outline:3px solid #fff;outline-offset:2px}
#district-map .dm-jobs,#district-map .dm-places{display:grid;gap:5px;grid-template-columns:minmax(0,1fr)}
#district-map aside{min-width:0}
#district-map .dm-jobs button,#district-map .dm-places button{min-width:0;overflow-wrap:anywhere}
#district-map .dm-jobs strong,#district-map .dm-jobs small{display:block}
#district-map .dm-jobs button small{margin:2px 0 0;font-size:11px;white-space:normal}
#district-map .dm-jobs button svg{box-sizing:content-box;background:#173e38;border-radius:10px;padding:6px}
#district-map .dm-jobs button::after{content:'›';margin-left:auto;font-size:20px;color:#40725e}
#district-map details{flex:none}
#district-map summary{cursor:pointer;padding:10px 3px;font:700 14px system-ui}
#district-map .dm-places button[aria-pressed=true]{outline:2px solid #39816b;outline-offset:-3px}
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
@media(max-width:470px){
#district-map header{gap:4px;padding:6px}
#district-map header h2{font-size:15px;line-height:1.1}
#district-map header button{padding-inline:8px}
#district-map .dm-labels .site{font-size:12px}}
@media (max-width:640px),(max-height:430px){#district-map[open]{grid-template-columns:1fr 200px}#district-map{border-radius:0}}
@media (orientation:portrait) and (max-width:640px){#district-map[open]{grid-template-columns:1fr;grid-template-rows:auto 1fr auto}#district-map aside{grid-row:3;max-height:36dvh}#district-map .dm-view{margin:0 10px}}`;
    document.head.append(css);

    const chip=document.createElement('button');chip.type='button';chip.id='district-chip';document.body.append(chip);
    const dlg=document.createElement('dialog');dlg.id='district-map';dlg.setAttribute('aria-label','Карта районов');
    dlg.innerHTML=`<header><h2>Карта районов</h2><button type="button" class="dm-all">Обзор</button><button type="button" class="dm-me">Где я</button><button type="button" class="dm-close" aria-label="Закрыть">×</button></header>
<div class="dm-view"><div class="dm-labels"></div><div class="dm-hint">Раздвинь пальцы, чтобы приблизить карту<br><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" style="color:white;pointer-events:auto">© OpenStreetMap contributors · ODbL</a></div></div>
<aside><div class="dm-pick"></div><div class="dm-jobs"></div>
<details><summary>Объекты на карте</summary><div class="dm-places"></div></details><h3 class="dm-ph">Игроки онлайн</h3><div class="dm-people" style="display:contents"></div><h3>Районы</h3><div class="dm-list" style="display:contents"></div></aside>`;
    document.body.append(dlg);
    const view=dlg.querySelector('.dm-view'),labels=dlg.querySelector('.dm-labels');
    const pickBox=dlg.querySelector('.dm-pick'),list=dlg.querySelector('.dm-list'),peopleBox=dlg.querySelector('.dm-people'),peopleHead=dlg.querySelector('.dm-ph');
    const go=(x,z)=>{dlg.close();travel(x,z);};
    dlg.querySelector('.dm-close').onclick=()=>dlg.close();
    for(const d of D){
        const b=document.createElement('button');b.type='button';
        b.innerHTML='<b class="th"></b><span></span><small></small>';
        b.firstElementChild.style.setProperty('--c',d.color);
        b.querySelector('span').textContent=d.name+(d.home?' 🏠':'');
        b.onclick=()=>go(d.x,d.z);d.button=b;list.append(b);
    }

    const jobs=dlg.querySelector('.dm-jobs'),objects=dlg.querySelector('.dm-places');
    const mineIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ffce66" d="M1 18l5-9 3 5 5-10 9 14z"/><path fill="#fff4cf" d="M11.5 9L14 4l3 5-3-.9zM2 19h20v2H2z"/></svg>';
    let data,selected=null,overview=true,findCitizen=null,citizen=null;
    const visit=q=>{go(q.x,q.z);quarries.open(q.site);};
    function focus(o){
        overview=false;selected=o.id;cam.tx=o.x;cam.tz=o.z;cam.dist=78;
        cam.pitch=1.04;cam.yaw=.45;
        for(const b of objects.children)b.setAttribute('aria-pressed',String(b.dataset.place===o.id));
        pickBox.textContent=o.name+' · '+distance(o);
        dlg.querySelector('aside').scrollTop=0;
    }
    function distance(o){const p=position();return Math.round(Math.hypot(o.x-p.x,o.z-p.z))+' м';}
    function directory(){
        jobs.replaceChildren();objects.replaceChildren();
        const title=document.createElement('h3');title.textContent='Работа на карьерах';
        if(data.places.some(o=>o.site))jobs.append(title);
        for(const o of data.places){
            const b=document.createElement('button');b.type='button';b.dataset.place=o.id;
            const where=document.createElement('small');
            if(o.site){
                b.innerHTML=mineIcon+'<span><strong></strong></span>';
                b.querySelector('strong').textContent=o.name;
                where.textContent=o.site.place+' · '+distance(o);
                b.lastElementChild.append(where);b.onclick=()=>visit(o);jobs.append(b);
            }else{
                where.textContent=distance(o);
                b.append(o.name,where);b.onclick=()=>focus(o);objects.append(b);
                b.setAttribute('aria-pressed',String(selected===o.id));
            }
        }
        objects.parentElement.hidden=!objects.childElementCount;
    }

    // ---------- Relief and water, shared by all revisions of the town ----------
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
        for(const d of D){
            const plate=new T.Mesh(new T.CylinderGeometry(.9,.9,1,14),new T.MeshStandardMaterial({color:d.color}));
            plate.position.set(d.x,field.mapHeight(d.x,d.z)+.5,d.z);group.add(plate);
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
        model={scene,camera,ground,me,pin,group,others:new Map(),renderer:null,underHouse:new Map()};
    }

    function mapForest(T){
        const group=new T.Group();
        // Forest: the same trees the world grows, as small 3D crowns.
        const pines=[],leafy=[],rocks=[],dummy=new T.Object3D();
        for(let gz=Math.floor(-EXTENT/8);gz<EXTENT/8;gz++)for(let gx=Math.floor(-EXTENT/8);gx<EXTENT/8;gx++){
            const p=field.prop(gx,gz);if(!p||data.felled?.has(p.x+','+p.z))continue;
            (p.kind===4?rocks:p.kind>=2?pines:leafy).push(p);
        }
        // В долине и поместье нет потоковых объектов field.prop.
        for(const [x,z,type,turn] of plants){
            if(data.felled?.has(x+','+z))continue;
            const list=type==='wild_rock'?rocks:type==='forest_pine'||type==='forest_spruce'?pines:leafy;
            list.push({x,z,y:field.mapHeight(x,z),turn:turn*Math.PI/2,scale:1});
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
        return group;
    }
    function dispose(root){
        root.removeFromParent();
        root.traverse(m=>{if(m.isInstancedMesh)m.dispose();m.geometry?.dispose();m.material?.dispose();});
    }
    function refresh(){
        const next=atlas.read();
        if(next===data)return;
        const former=data?.places.find(o=>o.id===selected);
        const terrain=!data||next.terrainRevision!==data.terrainRevision||next.wildRevision!==data.wildRevision;
        const forest=terrain||next.cityRevision!==data.cityRevision||model.felled!==next.felled?.size;
        data=next;
        if(terrain){
            const renderer=model?.renderer;
            if(model)dispose(model.scene);
            build();model.renderer=renderer;
        }else dispose(model.objects);
        if(forest){
            if(model.forest)dispose(model.forest);
            model.forest=mapForest(THREE);model.group.add(model.forest);
            model.felled=data.felled?.size;
        }
        fitMapGround(model.ground.geometry,model.underHouse,data.parts);
        model.objects=mapStructures(THREE,data,field.mapHeight);
        model.group.add(model.objects);
        model.dots=model.objects.getObjectByName('Atlas locations');
        if(selected){
            const current=data.places.find(o=>o.id===selected);
            if(!current)clearSelection();
            else if(current.x!==former.x||current.z!==former.z)focus(current);
            else pickBox.textContent=current.name+' · '+distance(current);
        }
        if(dlg.open)directory();
        if(model.renderer)model.renderer.shadowMap.needsUpdate=true;
        for(const d of D)d.thumb=false;
        needThumbs=true;autoFit=true;lastView='';
    }

    // Camera: target point, distance, yaw, pitch.
    const cam={tx:-4,tz:36,dist:330,yaw:.6,pitch:.95};
    function placeCamera(){
        const {camera}=model,ty=field.mapHeight(cam.tx,cam.tz);
        camera.position.set(cam.tx+Math.sin(cam.yaw)*Math.cos(cam.pitch)*cam.dist,ty+Math.sin(cam.pitch)*cam.dist,cam.tz+Math.cos(cam.yaw)*Math.cos(cam.pitch)*cam.dist);
        camera.lookAt(cam.tx,ty,cam.tz);
    }
    // Fit both entrances and the player inside the usable part of the viewport.
    // Resizing the phone must not reset a manual zoom.
    function fit(W,H){
        const {camera}=model,points=[...data.places.filter(o=>o.site),position()];
        const xs=points.map(p=>p.x),zs=points.map(p=>p.z);
        cam.tx=(Math.min(...xs)+Math.max(...xs))/2;
        cam.tz=(Math.min(...zs)+Math.max(...zs))/2;
        cam.pitch=1.10;cam.yaw=.47;cam.dist=475;
        const top=1-Math.min(.65,84/H),bottom=1-Math.min(.65,(hint.offsetHeight+29)*2/H);
        for(let i=0;i<10;i++){
            placeCamera();camera.updateMatrixWorld();
            if(points.every(({x,z})=>{
                v3.set(x,field.mapHeight(x,z)+2,z).project(camera);
                return Math.abs(v3.x)<.87&&v3.y<top&&v3.y>-bottom;
            }))break;
            cam.dist*=1.105;
        }
    }
    const labelEls=new Map();
    function label(key,name,cls,swatch){
        let e=labelEls.get(key);
        if(!e){
            e=document.createElement('span');labels.append(e);labelEls.set(key,e);
            e.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();e.click();}};
        }
        if(e.className!==cls||e._name!==name){
            e.className=cls;e._name=name;e._w=e._hh=0;e.textContent='';
            if(cls==='site')e.innerHTML=mineIcon;
            if(swatch){const dot=document.createElement('i');dot.style.background=swatch;e.append(dot);}
            e.append(name);
        }
        return e;
    }
    const v3=new THREE.Vector3();
    // Keep the labels from covering each other: «Вы» stays where it is, the rest are
    // placed nearest first; a label that would cover another moves up (or down) a step,
    // and if there is no free spot it fades out until the view changes.
    const hint=dlg.querySelector('.dm-hint');
    function spreadLabels(shown,W,H){
        const taken=[];
        if(hint.offsetWidth){const h=hint.offsetHeight;taken.push({x:6,y:H-8-h-2,w:hint.offsetWidth+8,h:h+4});}
        shown.sort((a,b)=>b.priority-a.priority||a.depth-b.depth);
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
            if(o.e.className==='site')o.e.style.setProperty('--pin-x',Math.max(10,Math.min(w-10,w/2-dx))+'px');
            if(o.e.onclick)o.e.tabIndex=ok?0:-1;
            o.e.setAttribute('aria-hidden',String(!ok));
            o.e.style.marginTop=dy?dy+'px':'';o.e.style.marginLeft=dx?dx+'px':'';
            o.e.style.opacity=ok?'':'0';o.e.style.pointerEvents=ok?'':'none';
            if(ok)taken.push({x:x-2,y:y+dy-2,w:w+4,h:h+4});
        }
    }
    const aside=dlg.querySelector('aside');
    let autoFit=true,needThumbs=true,lastView='',frame;
    aside.addEventListener('scroll',()=>{needThumbs=true;},{passive:true});
    function render(){
        if(!dlg.open||!model?.renderer)return;
        const {renderer,scene,camera,me}=model,r=view.getBoundingClientRect();
        const W=Math.max(50,r.width),H=Math.max(50,r.height),pr=renderer.getPixelRatio();
        frame=requestAnimationFrame(render);
        const resized=camera.aspect!==W/H||renderer.domElement.width!==Math.floor(W*pr)||renderer.domElement.height!==Math.floor(H*pr);
        if(resized){
            camera.aspect=W/H;camera.updateProjectionMatrix();autoFit=needThumbs=true;
            for(const e of labelEls.values())e._w=e._hh=0;
        }
        if(overview&&autoFit){fit(W,H);autoFit=false;}
        const p=position(),ps=people(),seen=new Set();
        const key=[cam.tx,cam.tz,cam.yaw,cam.pitch,cam.dist,p.x,p.z,selected,citizen?.x,citizen?.z,citizen?.name,
            ...ps.map(o=>[o.x,o.z,o.friend,o.name])].join('|');
        // Keep the first frame and gestures responsive. A stationary atlas does
        // not redraw the terrain just because the main game is animating.
        let sampled=false;
        if(!resized&&key===lastView){
            if(!needThumbs||pointers.size||!thumbnail())return;
            sampled=true;
        }
        lastView=key;
        if(resized||sampled)renderer.setSize(W,H,false);
        const pinScale=Math.min(1,cam.dist/370);
        me.scale.setScalar(pinScale);
        me.position.set(p.x,field.mapHeight(p.x,p.z),p.z);
        ps.forEach((o,i)=>{const k='p'+i+(o.friend?'f':'');seen.add(k);let m=model.others.get(k);if(!m){m=model.pin(o.friend?0x2fa35a:0xd9534f);model.group.add(m);model.others.set(k,m);}m.scale.setScalar(pinScale);m.position.set(o.x,field.mapHeight(o.x,o.z),o.z);});
        for(const [k,m] of model.others)if(!seen.has(k)){dispose(m);model.others.delete(k);}
        if(model.dots)model.dots.visible=cam.dist>190;
        placeCamera();renderer.render(scene,camera);
        const used=new Set(),shown=[];
        const put=(key,x,y,z,name,cls,onclick,priority,swatch,id)=>{
            v3.set(x,y,z).project(camera);
            if(v3.z>=1||v3.z<=-1||Math.abs(v3.x)>1.04||Math.abs(v3.y)>1.04)return;
            const e=label(key,name,cls,swatch);used.add(key);
            const sx=(v3.x+1)/2*W,sy=(1-v3.y)/2*H;
            e.style.left=sx+'px';e.style.top=sy+'px';
            shown.push({e,sx,sy,me:cls==='me',depth:v3.z,priority});
            e.onclick=onclick||null;
            if(onclick)e.setAttribute('role','button');
            if(id)e.dataset.place=id;
        };
        for(const d of D){
            if(data.places.some(o=>o.site&&o.x===d.x&&o.z===d.z))continue;
            put(d.name,d.x,field.mapHeight(d.x,d.z)+6,d.z,d.name+(d.home?' 🏠':''),'',()=>go(d.x,d.z),2,d.color);
        }
        for(const o of data.places){
            const current=o.id===selected;
            if(!o.site&&!current&&cam.dist>190&&!['house','shop','coop'].includes(o.kind))continue;
            put(o.id,o.x,field.mapHeight(o.x,o.z)+o.h+2,o.z,o.name,
                o.site?'site':current?'place selected':'place',o.site?()=>visit(o):()=>focus(o),
                o.site?6:current?5:o.kind==='house'?3:1,null,o.id);
        }
        ps.forEach((o,i)=>put('pl'+i+(o.friend?'f':''),o.x,field.mapHeight(o.x,o.z)+13*pinScale,o.z,(o.friend?'💚 ':'')+o.name,o.friend?'p friend':'p',()=>go(o.x+1.5,o.z+1.5),4));
        if(citizen){
            const {x,z,name}=citizen;
            put('citizen',x,field.mapHeight(x,z)+2,z,name,'place selected',()=>choose(x,z),8);
        }
        put('me',p.x,field.mapHeight(p.x,p.z),p.z,'Вы','me',null,7);
        for(const [k,e] of labelEls)if(!used.has(k)){e.remove();labelEls.delete(k);}
        spreadLabels(shown,W,H);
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
        clearSelection();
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
        const dx=e.clientX-prev.x,dy=e.clientY-prev.y;prev.x=e.clientX;prev.y=e.clientY;moved+=Math.abs(dx)+Math.abs(dy);overview=false;
        if(pointers.size===2){const q=pair();if(pinch)cam.dist=Math.min(700,Math.max(50,cam.dist*pinch/q.d));cam.yaw-=q.a-twist;pinch=q.d;twist=q.a;return;}
        if(e.shiftKey||e.buttons===2){cam.yaw-=dx*.006;cam.pitch=Math.min(1.45,Math.max(.35,cam.pitch+dy*.004));return;}
        const k=cam.dist/view.clientHeight*1.1,c=Math.cos(cam.yaw),s=Math.sin(cam.yaw),sp=Math.sin(cam.pitch);
        cam.tx=Math.max(-EXTENT,Math.min(EXTENT,cam.tx-(dx*c+dy*s/sp)*k));
        cam.tz=Math.max(-EXTENT,Math.min(EXTENT,cam.tz-(-dx*s+dy*c/sp)*k));
    });
    view.addEventListener('pointerup',e=>{
        const was=pointers.size;pointers.delete(e.pointerId);if(pointers.size<2)pinch=0;
        if(was===1&&moved<8&&model){
            if(e.target.closest('.dm-labels span'))return;
            const r=view.getBoundingClientRect(),ray=new THREE.Raycaster();
            ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},model.camera);
            const hit=ray.intersectObject(model.ground)[0];if(hit)choose(hit.point.x,hit.point.z);
        }
    });
    view.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);pinch=0;});
    view.addEventListener('contextmenu',e=>e.preventDefault());
    view.addEventListener('wheel',e=>{overview=false;e.preventDefault();cam.dist=Math.min(700,Math.max(50,cam.dist*Math.exp(e.deltaY*.0012)));},{passive:false});
    function clearSelection(){
        findCitizen=citizen=null;selected=null;pickBox.textContent='';
        for(const b of objects.children)b.setAttribute('aria-pressed','false');
    }
    dlg.querySelector('.dm-all').onclick=()=>{clearSelection();overview=autoFit=true;};
    dlg.querySelector('.dm-me').onclick=()=>{clearSelection();overview=false;const p=position();cam.tx=p.x;cam.tz=p.z;cam.dist=150;};

    // One visible miniature per idle frame. Hidden districts wait for scrolling.
    function thumbnail(){
        const box=aside.getBoundingClientRect();
        const d=D.find(d=>{
            if(d.thumb)return false;
            const r=d.button.getBoundingClientRect();
            return r.bottom>box.top&&r.top<box.bottom;
        });
        if(!d){needThumbs=false;return false;}
        const {renderer,scene,me}=model,w=192,h=138,cam2=new THREE.PerspectiveCamera(40,w/h,2,2500);
        const y=field.mapHeight(d.x,d.z),dist=d.home?52:62,yaw=.6,pitch=.7;
        cam2.position.set(d.x+Math.sin(yaw)*Math.cos(pitch)*dist,y+Math.sin(pitch)*dist,d.z+Math.cos(yaw)*Math.cos(pitch)*dist);
        cam2.lookAt(d.x,y+3,d.z);
        if(model.dots)model.dots.visible=false;
        renderer.setSize(w,h,false);me.visible=false;d.thumb=true;
        try{
            renderer.render(scene,cam2);
            const url=renderer.domElement.toDataURL('image/jpeg',.82);
            d.button.querySelector('.th').style.backgroundImage=`url(${url})`;
        }finally{me.visible=true;}
        return true;
    }

    let timer=0;
    function open(){
        document.getElementById('life-menu')?.removeAttribute('open');
        if(dlg.open)return;
        clearSelection();overview=autoFit=true;refresh();
        if(!model.renderer){
            const r=new THREE.WebGLRenderer({antialias:true});
            enableLegacySkinning(THREE,r);
            r.setPixelRatio(Math.min(matchMedia('(pointer:coarse)').matches?1.5:2,devicePixelRatio||1));
            r.shadowMap.autoUpdate=false;r.shadowMap.needsUpdate=true;
            r.shadowMap.enabled=true;r.shadowMap.type=THREE.PCFSoftShadowMap;r.outputColorSpace=THREE.SRGBColorSpace;
            r.toneMapping=THREE.ACESFilmicToneMapping;r.toneMappingExposure=1.05;
            view.prepend(r.domElement);model.renderer=r;
        }
        lastView='';needThumbs=true;
        directory();dlg.showModal();lists();dlg.querySelector('aside').scrollTop=0;
        frame=requestAnimationFrame(render);
        clearInterval(timer);timer=setInterval(()=>{if(dlg.open){refresh();lists();if(findCitizen)citizen=findCitizen();}},1000);
    }
    // Free the second WebGL context when the map closes (phones allow only a few).
    dlg.addEventListener('close',()=>{
        if(dlg.open)return;
        cancelAnimationFrame(frame);clearInterval(timer);pointers.clear();
        if(!model?.renderer)return;
        model.renderer.dispose();model.renderer.forceContextLoss?.();model.renderer.domElement.remove();model.renderer=null;
    });
    chip.onclick=open;
    const button=document.getElementById('world-atlas');if(button){button.textContent='Карта районов';button.onclick=open;}
    let last='';
    function update(){const p=position(),n='📍 '+nameAt(p.x,p.z);if(n!==last){last=n;chip.textContent=n;}}
    setInterval(update,700);update();
    function locate(find){
        open();findCitizen=find;citizen=find();
        overview=false;cam.tx=citizen.x;cam.tz=citizen.z;cam.dist=62;cam.pitch=1.15;cam.yaw=.15;
    }
    return {open,locate,nameAt,districts:D};
}
