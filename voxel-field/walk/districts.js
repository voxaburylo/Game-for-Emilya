'use strict';

// The model faces local +Z. Prefer the doorway, then try the same facade on either side.
function districtLanding(place,available){
    const {x,z,footprint}=place;
    if(!footprint)return available(x,z)?place:null;
    const {w,d,r}=footprint,s=Math.sin(r),c=Math.cos(r);
    for(const ahead of [d/2+1.35,d/2+2.4]){
        for(const side of [0,-w*.25,w*.25,-w*.45,w*.45]){
            const px=x+s*ahead+c*side,pz=z+c*ahead-s*side;
            if(available(px,pz))return {x:px,z:pz};
        }
    }
    return null;
}

// Named districts around the home street, close enough to walk between (about half a
// minute on foot). A chip at the top shows where the resident is; tapping it opens a
// 3D model of the whole neighbourhood: real relief, rivers, forests, district colours,
// the players online. Drag to look around, pinch or wheel to zoom, tap to go somewhere.
function createDistrictMap({field,position,travel,people,quarries,atlas,plants,free=()=>true,vehicles=()=>[],friendIds=()=>null,guide=null,routeLine=()=>null,exit=()=>null}){
    // The offline road builder reads the initial targets here before roads exist.
    // In the game use the actual endpoints, including new destinations.
    const D=[
        {name:'Липовая аллея',x:-4,z:36,home:true,color:'#e0b75a',icon:'🏡'},
        {name:'Центр',x:64,z:4,color:'#c8586f',city:true,icon:'🏙️'},
        {name:'Сосновый бор',x:-150,z:-90,color:'#3f7d4f',icon:'🌲'},
        {name:'Горный перевал',x:63,z:-120,color:'#9a8d78',icon:'🏔️'},
        {name:'Берег притока',x:-128,z:168,color:'#4a93a8',icon:'🎣'},
        {name:'Ольховая слобода',x:150,z:90,color:'#b9785a',icon:'🏘️'},
        {name:'Озёрный край',x:20,z:220,color:'#5aa0c8',icon:'🛶'},
        {name:'Северные холмы',x:-20,z:-230,color:'#8aa35c',icon:'🌄'},
        {name:'Грибная гора',x:-60,z:-192,color:'#8c6239',icon:'🍄'},   // площадка у подножия, тропа ведёт на макушку (frontier.js mushroomMount)
        {name:'Дальние луга',x:220,z:-20,color:'#c8b45a',icon:'🌼'},
        {name:'Западная ферма',x:-220,z:30,color:'#c98f4a',icon:'🚜'},
        {name:'Карьер',x:333,z:62,color:'#a39a8a',icon:'⛏️'},   // quarry-world.js
    ];
    // Места-значки (не районы, своей дороги не ждут): автодром (race-track.js) — клетчатый флаг.
    // Отметка стоит у арки въезда: кто пришёл по карте, сразу видит значок гонок.
    const at=typeof raceGate==='object'?raceGate.arrive:{x:166,z:-117};
    const MARKS=[{x:at.x,z:at.z,name:'Автодром',icon:'🏁'}];
    if(cityPlan.layout?.sin)D.splice(2,0,{name:'Синельникове',x:122.6,z:28.14,color:'#347b80',icon:'🏢'});
    for(const {name,x,z} of cityPlan.ends){
        const d=D.find(o=>o.name===name);
        if(d)Object.assign(d,{x,z});
        else D.push({name,x,z,color:'#457e63',icon:'📍'});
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

    const chip=document.createElement('button');chip.type='button';chip.id='district-chip';document.body.append(chip);
    const dlg=document.createElement('dialog');dlg.id='district-map';dlg.setAttribute('aria-label','Карта районів');
    const icon=path=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
    const cross=icon('M6 6l12 12M6 18L18 6');
    const control=(cls,title,art)=>`<button type="button" class="dm-${cls}" title="${title}" aria-label="${title}">${art}</button>`;
    dlg.innerHTML=`<div class="dm-view"><div class="dm-labels"></div><div class="dm-pin" hidden></div></div>
<div class="dm-tools">
${control('find','Пошук на карті',icon('M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6'))}
${control('all','Огляд карти',icon('M3 8V4h5M16 4h5v4M3 16v4h5M16 20h5v-4M8 12h8'))}
${control('me','Де я',icon('M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v4M12 19v4M1 12h4M19 12h4M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0'))}
</div>
${control('dismiss','Закрити карту',cross)}
${control('exit','Вийти з двору','🌳<i></i>')}
<div class="dm-zoom">${control('plus','Наблизити','+')}${control('minus','Віддалити','−')}</div>
<a class="dm-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap · ODbL</a>
<div class="dm-pick" hidden><div class="dm-caption" aria-live="polite"><b></b><small></small></div>${guide?control('guide','Показати дорогу','<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="none" d="M21 3 14 21l-3-8-8-3z"/></svg>'):''}<button type="button" class="dm-travel"></button>${control('clear','Зняти вибір',cross)}</div>
<div class="dm-search" id="dm-search" hidden><input type="search" autocomplete="off" placeholder="Місце або гравець" aria-label="Пошук на карті"><div class="dm-kinds"></div><div class="dm-results"></div></div>`;
    document.body.append(dlg);
    const el=cls=>dlg.querySelector('.dm-'+cls),view=el('view'),labels=el('labels');
    const pickBox=el('pick'),pin=el('pin'),search=el('search'),query=search.querySelector('input'),results=el('results');
    const mineIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ffce66" d="M1 18l5-9 3 5 5-10 9 14z"/><path fill="#fff4cf" d="M11.5 9L14 4l3 5-3-.9zM2 19h20v2H2z"/></svg>';
    let data,selected=null,overview=true,findCitizen=null,citizen=null;
    function distance(o){const p=position();return Math.round(Math.hypot(o.x-p.x,o.z-p.z));}
    const translated=s=>globalThis.ukTr?.(s)||s;
    const player=o=>({name:o.name,x:o.x,z:o.z,guest:o});
    function clearSelection(){
        selected=citizen=findCitizen=null;
        pickBox.hidden=pin.hidden=true;lastView='';
    }
    const categories={all:'Усі',trade:'🛒 Торгівля',business:'💼 Бізнес',help:'🚑 Допомога',homes:'🏠 Житло',culture:'🎭 Дозвілля'};
    let category='all';
    for(const [id,label] of Object.entries(categories)){
        const tab=document.createElement('button');
        tab.type='button';tab.dataset.category=id;tab.textContent=label;
        tab.onclick=()=>{category=id;query.value='';suggest();};
        el('kinds').append(tab);
    }
    function setSearch(open){
        search.hidden=!open;el('find').setAttribute('aria-expanded',String(open));
        if(open){clearSelection();category='all';query.value='';suggest();query.focus();}
    }
    function suggest(){
        const q=query.value.trim().toLocaleLowerCase();
        const choices=[...vehicles(),...people().map(player),...data.places.filter(o=>o.site),...D,...MARKS,...data.places.filter(o=>!o.site)];
        for(const b of el('kinds').children)b.setAttribute('aria-pressed',String(b.dataset.category===category));
        results.replaceChildren();
        for(const o of choices){
            const name=translated(o.name);
            if(category!=='all'&&o.address?.kind!==category)continue;
            if(q&&![o.name,name,o.site?.place,o.address?.keywords].some(s=>s?.toLocaleLowerCase().includes(q)))continue;
            const b=document.createElement('button'),m=document.createElement('small');
            m.textContent=distance(o)+' м';b.type='button';b.append(o.address?o.address.icon+' '+name:name,m);
            b.onclick=()=>select(o,true);results.append(b);
        }
        if(!results.childElementCount)results.textContent='Місць не знайдено';
        results.scrollTop=0;
    }
    query.oninput=suggest;
    query.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();results.firstElementChild?.click();}};
    el('find').setAttribute('aria-controls',search.id);
    el('find').onclick=()=>setSearch(search.hidden);
    // Со своего двора — в открытый мир (zones.js).
    el('exit').onclick=()=>{const go=exit();dlg.close();go?.();};
    el('dismiss').onclick=()=>dlg.close();
    el('clear').onclick=clearSelection;
    dlg.addEventListener('cancel',e=>{
        if(!search.hidden){e.preventDefault();setSearch(false);el('find').focus();}
        else if(selected){e.preventDefault();clearSelection();}
    });
    function landing(o){
        if(o.home)return o;
        const target=o.guest?{x:o.guest.x+1.5,z:o.guest.z+1.5}:o.vehicle?{x:o.x+2.6,z:o.z+2.6}:o;   // рядом с машиной, не в ней
        return districtLanding(target,(x,z)=>field.within(x,z)&&!wet(x,z)&&free(x,z));
    }
    // Картинка места для кружка «веди меня» и значка над целью.
    function iconOf(o){
        if(o.guest)return '🙂';
        if(o.vehicle)return o.name;
        if(o.home)return '🏠';
        if(o.site)return '⛏️';
        return o.icon||o.address?.icon||(o.kind&&placeIcon(o))||'📍';
    }
    function select(o,center=false){
        setSearch(false);clearSelection();selected=o;
        if(center){
            overview=false;cam.tx=o.x;cam.tz=o.z;cam.pitch=.87;
            if(o.footprint)cam.yaw=o.footprint.r+.48;
            cam.dist=o.footprint?Math.max(76,3*Math.max(o.footprint.w,o.footprint.d)):115;
        }
        const at=landing(o);
        pickBox.querySelector('b').textContent=translated(o.name);
        pickBox.querySelector('small').textContent=distance(o)+' м'+(at?'':wet(o.x,o.z)?' · Вода':' · Зайнято');
        const go=el('travel');
        go.hidden=!at;
        go.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18c1-8 6-12 14-11"/><path d="M12 3l6 4-5 5"/><circle cx="4" cy="20" r="1.5"/></svg>';
        go.append(o.site?'До кар’єру':o.guest?'У гості':'Перейти');
        if(guide){
            const lead=el('guide');lead.hidden=!at;
            lead.onclick=()=>{
                const dest=landing(o);
                if(!dest){select(o);return;}
                dlg.close();
                guide({x:dest.x,z:dest.z,home:!!o.home,icon:iconOf(o),
                    at:o.guest?()=>people().find(q=>o.guest.uid?q.uid===o.guest.uid:q.name===o.name)||null:null});
            };
        }
        go.onclick=()=>{
            const dest=landing(o);
            if(!dest){select(o);return;}
            dlg.close();
            if(o.home&&globalThis.Homestead?.visiting){globalThis.HomeHood.goHome();return;}
            travel(dest.x,dest.z);
            if(o.site)quarries.open(o.site);
            if(o.guest)globalThis.Skills?.visitGift();
        };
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
            c.multiplyScalar(1+.06*Math.sin(x*.27)*Math.sin(z*.24)+.04*Math.cos((x+z)*.41));
            if(y<riverLevel+1)c.lerp(sand,.76);
            const sx=field.mapHeight(x+step,z)-y,sz=field.mapHeight(x,z+step)-y,slope=Math.hypot(sx,sz)/step;
            if(slope>.7)c.lerp(rock,Math.min(1,(slope-.7)*1.5));
            const d=districtAt(x,z);
            if(d){tint.set(d.color);c.lerp(tint,.16);}else c.lerp(wild,.35);
            // Автодром (race-track.js): грунтовка коричневая, кольцо и площадка дрифта серые.
            const race=typeof raceTrackAt==='function'?raceTrackAt(x,z):null;
            if(race)c.set(race.id==='dirt'?'#8a6a45':'#6f7176');
            else if(typeof raceSpurNear==='function'&&(raceSpurNear(x,z)?.dist??9)<=raceSpur.half)c.set('#8a6a45');
            colors[i*3]=c.r;colors[i*3+1]=c.g;colors[i*3+2]=c.b;
        }
        geo.setAttribute('color',new T.BufferAttribute(colors,3));geo.computeVertexNormals();
        const ground=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.95}));
        ground.receiveShadow=true;group.add(ground);
        // Coarser outer rings continue the actual hills past the corners of a wide screen.
        // Reuse the exact edge vertices so the two resolutions meet without gaps.
        const edge=[],indices=[],outerColors=[];
        for(let side=0;side<4;side++){
            const start=edge.length/3;
            for(let row=0;row<=12;row++){
                const radius=EXTENT+row*row*4;
                for(let i=0;i<n;i++){
                    const u=(i*2/(n-1)-1)*radius;
                    const x=side===0?u:side===1?radius:side===2?-u:-radius;
                    const z=side===0?-radius:side===1?u:side===2?radius:-u;
                    const j=start+row*n+i;
                    if(!row){
                        const k=Math.round((z+EXTENT)/step)*n+Math.round((x+EXTENT)/step);
                        edge.push(x,pos.getY(k),z);
                        outerColors.push(colors[3*k],colors[3*k+1],colors[3*k+2]);
                    }else{
                        const y=field.within(x,z)?field.mapHeight(x,z):riverLevel;
                        edge.push(x,y,z);
                        c.copy(y<riverLevel+1?sand:wild).lerp(tint.set(0xbcd8ea),row/15);
                        outerColors.push(c.r,c.g,c.b);
                        if(i)indices.push(j-n-1,j-n,j,j-n-1,j,j-1);
                    }
                }
            }
        }
        const outer=new T.BufferGeometry();
        outer.setAttribute('position',new T.Float32BufferAttribute(edge,3));
        outer.setAttribute('color',new T.Float32BufferAttribute(outerColors,3));
        outer.setIndex(indices);outer.computeVertexNormals();
        const hills=new T.Mesh(outer,new T.MeshStandardMaterial({vertexColors:true,roughness:1}));
        group.add(hills);
        // District borders: a light dotted line draped on the ground.
        const pts=[];
        for(let z=-EXTENT;z<EXTENT;z+=3)for(let x=-EXTENT;x<EXTENT;x+=3){
            const a=districtAt(x,z);
            if(a!==districtAt(x+3,z)||a!==districtAt(x,z+3))pts.push(x,field.mapHeight(x,z)+.6,z);
        }
        const bg=new T.BufferGeometry();bg.setAttribute('position',new T.Float32BufferAttribute(pts,3));
        group.add(new T.Points(bg,new T.PointsMaterial({color:0xfbfaf3,size:1.1,sizeAttenuation:true,transparent:true,opacity:.38})));
        // Water.
        const water=new T.Mesh(new T.PlaneGeometry(2*(EXTENT+576),2*(EXTENT+576)),new T.MeshStandardMaterial({color:0x269cb1,roughness:.6,metalness:0,transparent:true,opacity:.9}));
        water.rotation.x=-Math.PI/2;water.position.y=riverLevel-.05;group.add(water);
        for(const d of D){
            const plate=new T.Mesh(new T.CylinderGeometry(.9,.9,1,14),new T.MeshStandardMaterial({color:d.color}));
            plate.position.set(d.x,field.mapHeight(d.x,d.z)+.5,d.z);group.add(plate);
        }
        const pin=color=>{const g=new T.Group();const head=new T.Mesh(new T.SphereGeometry(2.2,16,12),new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.35}));head.position.y=9;
            const stem=new T.Mesh(new T.ConeGeometry(1.2,7,10),new T.MeshStandardMaterial({color}));stem.rotation.x=Math.PI;stem.position.y=4.5;g.add(head,stem);return g;};
        const me=pin(0x2a6fdb);group.add(me);
        const scene=new T.Scene();scene.add(group);
        scene.background=new T.Color(0xbcd8ea);scene.fog=new T.Fog(0xbcd8ea,800,1900);
        scene.add(new T.HemisphereLight(0xfffaff,0xa5b18c,1.38));
        const sun=new T.DirectionalLight(0xffefd4,1.52);sun.position.set(-160,260,120);sun.castShadow=true;
        Object.assign(sun.shadow.camera,{left:-EXTENT,right:EXTENT,top:EXTENT,bottom:-EXTENT,near:10,far:800});sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0008;
        scene.add(sun);
        const camera=new T.PerspectiveCamera(40,1,2,2500);
        model={scene,camera,ground,hills,me,pin,group,others:new Map(),renderer:null,underHouse:new Map(),maxDpr:matchMedia('(pointer:coarse)').matches?1.5:2};
    }

    function mapForest(T){
        const group=new T.Group();
        // Forest: the same trees the world grows, as small 3D crowns.
        const pines=[],leafy=[],rocks=[],dummy=new T.Object3D();
        for(let gz=Math.floor(-EXTENT/8);gz<EXTENT/8;gz++)for(let gx=Math.floor(-EXTENT/8);gx<EXTENT/8;gx++){
            const p=field.prop(gx,gz);if(!p||Math.max(Math.abs(p.x),Math.abs(p.z))>EXTENT||data.felled?.has(p.x+','+p.z))continue;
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
            arr.forEach((p,i)=>{dummy.position.set(p.x,p.y,p.z);dummy.rotation.y=p.turn;const s=p.scale;dummy.scale.set(s,s,s);dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);
                const tone=.84+.22*Math.sin(p.x*23+p.z*7);
                m.setColorAt(i,new T.Color(tone*1.05,tone,tone*.92));});
            group.add(m);
        }
        const pineGeo=new T.LatheGeometry([[0,1.3],[2.5,1.4],[1.3,4],[1.95,3.8],[.95,6],[1.34,5.8],[0,9]].map(([x,y])=>new T.Vector2(x,y)),7);
        const leafGeo=new T.DodecahedronGeometry(2.65,0);leafGeo.translate(0,5,0);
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
        const former=selected;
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
        if(former?.id){
            const updated=data.places.find(o=>o.id===former.id);
            if(updated)select(updated);else clearSelection();
        }
        if(!search.hidden)suggest();
        if(model.renderer)model.renderer.shadowMap.needsUpdate=true;
        autoFit=true;lastView='';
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
        cam.pitch=1.01;cam.yaw=W<H?-.23:.50;cam.dist=420;
        const top=1-Math.min(.65,150/H),bottom=1-Math.min(.65,60/H);
        for(let i=0;i<13;i++){
            placeCamera();camera.updateMatrixWorld();
            if(points.every(({x,z})=>{
                v3.set(x,field.mapHeight(x,z)+2,z).project(camera);
                return Math.abs(v3.x)<.87&&v3.y<top&&v3.y>-bottom;
            }))break;
            cam.dist*=1.105;
        }
    }
    const labelEls=new Map();
    // icon: a big picture of the district (children who cannot read), the name stays small under it.
    function label(key,name,cls,swatch,icon){
        let e=labelEls.get(key);
        if(!e){
            e=document.createElement('span');labels.append(e);labelEls.set(key,e);
            e.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();e.click();}};
        }
        if(e.className!==cls||e._name!==name||e._icon!==icon){
            e.className=cls;e._name=name;e._icon=icon;e._w=e._hh=0;e.textContent='';
            if(cls==='site')e.innerHTML=mineIcon;
            if(cls==='me'){
                // «Я» на карте — лицо своего героя, читать не нужно.
                const face=document.createElement('img');face.src=icon||'';face.alt='';
                face.onerror=()=>{face.remove();e.append(name);};
                e.append(face);e.setAttribute('aria-label',name);return e;
            }
            if(icon){
                const pic=document.createElement('b');pic.className='dm-pic';pic.textContent=icon;pic.setAttribute('aria-hidden','true');
                if(swatch)pic.style.borderColor=swatch;
                const small=document.createElement('small');small.textContent=name;
                e.append(pic,small);e.classList.add('district');e.setAttribute('aria-label',name);
                return e;
            }
            if(swatch){const dot=document.createElement('i');dot.style.background=swatch;e.append(dot);}
            e.append(name);
        }
        return e;
    }
    const v3=new THREE.Vector3();
    // Prioritise player and quarry pins. Hide overlapping names until the next camera move.
    function spreadLabels(shown,W,H){
        const taken=[];
        for(const ctrl of [el('tools'),el('dismiss'),el('zoom'),el('credit')]){
            if(!ctrl.offsetWidth)continue;
            const b=ctrl.getBoundingClientRect();
            taken.push({x:b.x-6,y:b.y-6,w:b.width+12,h:b.height+12});
        }
        const card=placePick(W,H);
        if(card){
            taken.push(card);
            const dot=pin.getBoundingClientRect();
            taken.push({x:dot.left-3,y:dot.top-3,w:dot.width+6,h:dot.height+6});
        }
        shown.sort((a,b)=>b.priority-a.priority||a.depth-b.depth);
        const hit=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
        for(const o of shown){
            const w=o.e._w||(o.e._w=o.e.offsetWidth),h=o.e._hh||(o.e._hh=o.e.offsetHeight);
            const dx=Math.max(4-(o.sx-w/2),Math.min(0,W-4-(o.sx+w/2))),x=o.sx-w/2+dx,y=o.sy-h;
            let dy=0,ok=false;
            for(const step of [0,-1,1,-2,2,-3]){
                const box={x:x-2,y:y+step*(h+3)-2,w:w+4,h:h+4};
                if(box.y<0||box.y+box.h>H)continue;
                if(!taken.some(t=>hit(box,t))){dy=step*(h+3);ok=true;break;}
            }
            if(o.e.onclick)o.e.tabIndex=ok?0:-1;
            o.e.setAttribute('aria-hidden',String(!ok));
            o.e.style.marginTop=dy?dy+'px':'';o.e.style.marginLeft=dx?dx+'px':'';
            o.e.style.opacity=ok?'':'0';o.e.style.pointerEvents=ok?'':'none';
            if(ok)taken.push({x:x-2,y:y+dy-2,w:w+4,h:h+4});
        }
    }
    // Картинка вместо надписи. '' — оставить надпись, null — не показывать (обычные жилые дома города).
    const ICONS=[[/школ/i,'🏫'],[/больниц|лікарн|клиник|амбулатор/i,'🏥'],[/полиц|поліц/i,'👮'],[/пожар/i,'🚒'],
        [/пекарн/i,'🥖'],[/кафе|ресторан|кав'ярн|кофе/i,'☕'],[/магазин|маркет|супер|продукт|лавк|киоск|кіоск/i,'🛒'],
        [/пошт|почт/i,'📦'],[/готел|гостиниц|отель/i,'🏨'],[/офис|офіс/i,'🏢'],[/банк/i,'🏦'],[/фонтан/i,'⛲'],
        [/рыбалк|риболов/i,'🎣'],[/курятник/i,'🐔'],[/доска объявлений|дошка/i,'📋'],[/остановк|зупинк/i,'🚌'],
        [/гараж|сто\b|автосервис/i,'🔧'],[/церк|храм/i,'⛪'],[/парк/i,'🌳'],[/библиотек|бібліотек/i,'📚'],
        [/вокзал|станци/i,'🚉'],[/аптек/i,'💊'],[/сельхоз/i,'🚜']];
    function placeIcon(o){
        if(o.address?.home||o.address?.vet)return o.address.icon;
        const name=String(o.name||'');
        if(o.kind==='shop'){const k=/рыб/i.test(name)?'🐟':/рестор/i.test(name)?'🍽️':/овощ/i.test(name)?'🥕':'🛒';return k;}
        for(const [re,icon] of ICONS)if(re.test(name))return icon;
        if(o.kind==='building'&&/дом|будин|будиноч|жил/i.test(name))return null;
        return '';
    }
    // Свои участки — золотая рамка по земле карты (видно поверх деревьев).
    let plotsKey='';
    function paintPlots(HS){
        const ids=HS?[...HS.mine].sort():[],key=ids.join(',');
        if(key===plotsKey)return;
        plotsKey=key;
        if(model.plots){model.group.remove(model.plots);model.plots.traverse(m=>{m.geometry?.dispose();m.material?.dispose();});model.plots=null;}
        if(!ids.length)return;
        const T=THREE,pos=[],idx=[],band=2.2;
        const strip=(ax,az,bx,bz)=>{
            const len=Math.hypot(bx-ax,bz-az),n=Math.max(1,Math.ceil(len/2)),nx=-(bz-az)/len*band/2,nz=(bx-ax)/len*band/2;
            const base=pos.length/3;
            for(let k=0;k<=n;k++){
                const x=ax+(bx-ax)*k/n,z=az+(bz-az)*k/n,y=field.mapHeight(x,z)+.6;
                pos.push(x-nx,y,z-nz,x+nx,y,z+nz);
                if(k)idx.push(base+2*k-2,base+2*k-1,base+2*k,base+2*k-1,base+2*k+1,base+2*k);
            }
        };
        for(const id of ids){
            const l=HS.byId.get(id);if(!l)continue;
            const x0=l.x0-.5,x1=l.x1+.5,z0=l.z0-.5,z1=l.z1+.5;
            strip(x0,z0,x1,z0);strip(x1,z0,x1,z1);strip(x1,z1,x0,z1);strip(x0,z1,x0,z0);
        }
        const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
        const m=new T.Mesh(g,new T.MeshBasicMaterial({color:0xffc83a,side:T.DoubleSide,depthTest:false,transparent:true,opacity:.95}));
        m.renderOrder=5;model.plots=m;model.group.add(m);
    }
    // Путь «веди меня» — голубая лента по карте.
    function paintRoute(){
        const line=routeLine(),key=line?line.length+':'+line[0].x.toFixed(0)+','+line[0].z.toFixed(0)+':'+line.at(-1).x+','+line.at(-1).z:'';
        if(key===(model.routeKey||''))return;
        model.routeKey=key;lastView='';
        if(model.route){dispose(model.route);model.route=null;}
        if(!line)return;
        const T=THREE,pos=[],idx=[],band=1.6;
        for(let i=1;i<line.length;i++){
            const a=line[i-1],b=line[i],len=Math.hypot(b.x-a.x,b.z-a.z);if(len<.01)continue;
            const n=Math.ceil(len/3),nx=-(b.z-a.z)/len*band,nz=(b.x-a.x)/len*band,base=pos.length/3;
            for(let k=0;k<=n;k++){
                const x=a.x+(b.x-a.x)*k/n,z=a.z+(b.z-a.z)*k/n,y=Math.max(field.mapHeight(x,z),riverLevel)+.8;
                pos.push(x-nx,y,z-nz,x+nx,y,z+nz);
                if(k){const j=base+2*k;idx.push(j-2,j-1,j,j-1,j+1,j);}
            }
        }
        const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
        model.route=new T.Mesh(g,new T.MeshBasicMaterial({color:0x2f8cff,side:T.DoubleSide,depthTest:false,transparent:true,opacity:.9}));
        model.route.renderOrder=6;model.group.add(model.route);
    }
    let autoFit=true,lastView='',frame;
    function render(){
        if(!dlg.open||!model?.renderer)return;
        const {renderer,scene,camera,me}=model,r=view.getBoundingClientRect();
        const W=Math.max(50,r.width),H=Math.max(50,r.height),pr=Math.min(model.maxDpr,devicePixelRatio||1);
        frame=requestAnimationFrame(render);
        // A DPR-only change also clears WebGL. Decide to redraw before resizing the buffer.
        const resized=renderer.getPixelRatio()!==pr||camera.aspect!==W/H||
            renderer.domElement.width!==Math.floor(W*pr)||renderer.domElement.height!==Math.floor(H*pr);
        if(resized){
            camera.aspect=W/H;camera.updateProjectionMatrix();autoFit=true;
            for(const e of labelEls.values())e._w=e._hh=0;
        }
        if(overview&&autoFit){fit(W,H);autoFit=false;}
        paintRoute();
        const p=position(),ps=people(),vs=vehicles(),seen=new Set();
        const key=[cam.tx,cam.tz,cam.yaw,cam.pitch,cam.dist,p.x,p.z,selected,citizen?.x,citizen?.z,citizen?.name,
            ...vs.map(o=>[o.x,o.z,o.name]),
            ...ps.map(o=>[o.x,o.z,o.friend,o.name])].join('|');
        // Keep the first frame and gestures responsive. A stationary atlas does
        // not redraw the terrain just because the main game is animating.
        if(!resized&&key===lastView)return;
        lastView=key;
        if(resized)renderer.setDrawingBufferSize(W,H,pr);
        const pinScale=cam.dist/450;
        me.scale.setScalar(pinScale);
        me.position.set(p.x,field.mapHeight(p.x,p.z),p.z);
        ps.forEach((o,i)=>{const k='p'+i+(o.friend?'f':'');seen.add(k);let m=model.others.get(k);if(!m){m=model.pin(o.friend?0x2fa35a:0xd9534f);model.group.add(m);model.others.set(k,m);}m.scale.setScalar(pinScale);m.position.set(o.x,field.mapHeight(o.x,o.z),o.z);});
        for(const [k,m] of model.others)if(!seen.has(k)){dispose(m);model.others.delete(k);}
        if(model.dots)model.dots.visible=cam.dist>190;
        placeCamera();renderer.render(scene,camera);
        const used=new Set(),shown=[];
        const put=(key,x,y,z,name,cls,onclick,priority,swatch,id,icon)=>{
            v3.set(x,y,z).project(camera);
            if(v3.z>=1||v3.z<=-1||Math.abs(v3.x)>1.04||Math.abs(v3.y)>1.04)return;
            const e=label(key,translated(name),cls,swatch,icon);used.add(key);
            const sx=(v3.x+1)/2*W,sy=(1-v3.y)/2*H;
            e.style.left=sx+'px';e.style.top=sy+'px';
            shown.push({e,sx,sy,depth:v3.z,priority});
            e.onclick=onclick||null;
            if(onclick)e.setAttribute('role','button');
            if(id)e.dataset.place=id;
        };
        for(const d of MARKS)if(d!==selected)put(d.name,d.x,field.mapHeight(d.x,d.z)+6,d.z,d.icon,'place icon',()=>select(d),2);
        for(const d of D){
            if(d===selected||data.places.some(o=>o.site&&o.x===d.x&&o.z===d.z))continue;
            put(d.name,d.x,field.mapHeight(d.x,d.z)+6,d.z,d.name,'',()=>select(d),2,d.color,null,d.icon);
        }
        // Свой дом — один большой 🏠 над своим домом (или над площадкой своего участка,
        // пока дом не построен). Чужие дома — маленький серый домик с ником, дома друзей — зелёные.
        // Играют дети, которые не умеют читать: у мест вместо надписей — картинки.
        const HS=globalThis.Homestead,friends=friendIds()||new Set();
        const lotOf=(x,z)=>HS?.lots.find(l=>x>=l.x0-.5&&x<=l.x1+.5&&z>=l.z0-.5&&z<=l.z1+.5)||null;
        let home=HS?.visiting?HS.pin():HS?.spawn?.();   // в гостях 🏠 стоит над своим участком и ведёт домой
        const myHouse=data.places.find(o=>o.kind==='house'&&HS?.mine.has(lotOf(o.x,o.z)?.id));
        if(myHouse)home={x:myHouse.x,z:myHouse.z,h:myHouse.h};
        paintPlots(HS);
        for(const o of data.places){
            if(o===selected||(!o.site&&cam.dist>195&&o.kind!=='house'&&o.kind!=='shop'))continue;
            let name=o.name,cls=o.site?'site':'place';
            if(o.kind==='house'){
                const l=lotOf(o.x,o.z),who=l&&HS.ownerOf(l.id);
                if(l&&HS.mine.has(l.id))continue;
                const friend=who&&friends.has(who.uid);
                name=(friend?'💚🏠 ':'🏠 ')+(who?.nick||'');cls='place other-home'+(friend?' friend-home':'');
            }else if(!o.site){
                const icon=placeIcon(o);
                if(icon===null)continue;
                if(icon){name=icon;cls='place icon';}
            }
            put(o.id,o.x,field.mapHeight(o.x,o.z)+o.h+2,o.z,name,
                cls,()=>select(o),o.site?6:o.kind==='house'?3:1,null,o.id);
        }
        if(home&&selected?.id!=='my-home')put('my-home',home.x,field.mapHeight(home.x,home.z)+(home.h||0)+3,home.z,'🏠','my-home',
            ()=>select({id:'my-home',x:home.x,z:home.z,name:'🏠',home:true}),10);
        ps.forEach((o,i)=>put('pl'+i+(o.friend?'f':''),o.x,field.mapHeight(o.x,o.z)+13*pinScale,o.z,
            (o.friend?'💚 ':'')+o.name,o.friend?'p friend':'p',()=>select(player(o)),4));
        // Свои машина и трактор: значок там, где их оставили. Нажал — «Перейти» к ним.
        vs.forEach((o,i)=>put('veh'+i,o.x,field.mapHeight(o.x,o.z)+11*pinScale,o.z,o.name,'veh',()=>select(o,true),9));
        if(citizen){
            const {x,z,name}=citizen;
            put('citizen',x,field.mapHeight(x,z)+2,z,name,'place selected',()=>select({x,z,name}),8);
        }
        put('me',p.x,field.mapHeight(p.x,p.z)+11*pinScale,p.z,'Ви','me',null,7,null,null,document.getElementById('hero-face')?.src);
        for(const [k,e] of labelEls)if(!used.has(k)){e.remove();labelEls.delete(k);}
        spreadLabels(shown,W,H);
    }
    // The pin stays at the projected point. Only the action bubble can slide near an edge.
    function placePick(W,H){
        if(!selected)return null;
        const {x,z,h=0}=selected;
        v3.set(x,field.mapHeight(x,z)+h+.5,z).project(model.camera);
        const sx=(v3.x+1)*W/2,sy=(1-v3.y)*H/2;
        pickBox.hidden=pin.hidden=Math.abs(v3.z)>1||sx<0||sx>W||sy<0||sy>H;
        if(pin.hidden)return null;
        pin.style.left=sx+'px';pin.style.top=sy+'px';
        const w=pickBox.offsetWidth,height=pickBox.offsetHeight;
        const left=Math.max(8,Math.min(W-w-8,sx-w/2)),top=el('tools').offsetTop+54;
        let y=sy-height-16;
        if(y<top)y=sy+16;
        y=Math.max(top,Math.min(H-height-28,y));
        pickBox.style.left=left+'px';pickBox.style.top=y+'px';
        return {x:left-4,y:y-4,w:w+8,h:height+8};
    }
    function pointAt(e){
        const r=view.getBoundingClientRect(),ray=new THREE.Raycaster();
        ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},model.camera);
        const ground=ray.intersectObjects([model.ground,model.hills],false)[0];
        if(model.objects){
            // Raycast on tap only, never in the render loop.
            const hit=ray.intersectObjects(model.objects.children.filter(m=>m.userData.placeIds),false)[0];
            if(hit&&(!ground||hit.distance<ground.distance)){
                const id=hit.object.userData.placeIds[hit.instanceId],o=id&&data.places.find(p=>p.id===id);
                if(o){select(o);return;}
            }
        }
        if(!ground){clearSelection();return;}
        const {x,z}=ground.point;
        select({x,z,name:nameAt(x,z)});
    }
    const pointers=new Map();
    let tap=null;
    const pair=()=>{
        const [a,b]=pointers.values();
        return {d:Math.hypot(a.x-b.x,a.y-b.y),a:Math.atan2(b.y-a.y,b.x-a.x),x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    };
    function pan(dx,dy,scale=cam.dist){
        const k=scale*2*Math.tan(model.camera.fov*Math.PI/360)/view.clientHeight;
        const c=Math.cos(cam.yaw),s=Math.sin(cam.yaw),v=dy/Math.sin(cam.pitch);
        cam.tx=Math.max(-EXTENT,Math.min(EXTENT,cam.tx-(dx*c+v*s)*k));
        cam.tz=Math.max(-EXTENT,Math.min(EXTENT,cam.tz-(-dx*s+v*c)*k));
    }
    function zoom(factor,x,y){
        overview=false;
        const prev=cam.dist;
        cam.dist=Math.max(34,Math.min(1350,cam.dist*factor));
        if(x!=null){
            const r=view.getBoundingClientRect();
            pan(x-r.left-r.width/2,y-r.top-r.height/2,cam.dist-prev);
        }
    }
    view.addEventListener('pointerdown',e=>{
        if(pointers.size>=2)return;
        const first=!pointers.size;
        tap=first&&search.hidden&&e.button===0&&!e.shiftKey?{x:e.clientX,y:e.clientY,label:e.target.closest('.dm-labels span')}:null;
        if(!search.hidden)setSearch(false);
        view.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    });
    view.addEventListener('pointermove',e=>{
        const prev=pointers.get(e.pointerId);if(!prev)return;
        if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<7)return;
        tap=null;overview=false;
        const before=pointers.size===2?pair():null;
        const dx=e.clientX-prev.x,dy=e.clientY-prev.y;prev.x=e.clientX;prev.y=e.clientY;
        if(before){
            const q=pair();
            if(before.d>5&&q.d>5){zoom(before.d/q.d,q.x,q.y);cam.yaw-=q.a-before.a;}
            pan(q.x-before.x,0);
            cam.pitch=Math.max(.44,Math.min(1.5,cam.pitch+(q.y-before.y)*.005));
        }else if(e.shiftKey||e.buttons===2){
            cam.yaw-=dx*.006;cam.pitch=Math.max(.44,Math.min(1.5,cam.pitch+dy*.005));
        }else pan(dx,dy);
    });
    view.addEventListener('pointerup',e=>{
        if(!pointers.delete(e.pointerId))return;
        const t=tap;tap=null;
        if(!t||Math.hypot(t.x-e.clientX,t.y-e.clientY)>=7)return;
        if(t.label)t.label.onclick?.();
        else pointAt(e);
    });
    for(const type of ['pointercancel','lostpointercapture'])view.addEventListener(type,e=>{
        if(pointers.delete(e.pointerId))tap=null;
    });
    view.addEventListener('contextmenu',e=>e.preventDefault());
    view.addEventListener('wheel',e=>{
        e.preventDefault();zoom(Math.exp(e.deltaY*(e.deltaMode===1 ? .025 : .0014)),e.clientX,e.clientY);
    },{passive:false});
    el('plus').onclick=()=>zoom(.7);
    el('minus').onclick=()=>zoom(1/.7);
    el('all').onclick=()=>{clearSelection();setSearch(false);overview=autoFit=true;};
    el('me').onclick=()=>{
        clearSelection();setSearch(false);overview=false;
        const p=position();cam.tx=p.x;cam.tz=p.z;cam.dist=115;cam.pitch=.94;
    };
    dlg.addEventListener('keydown',e=>{
        if(e.target===query||e.altKey||e.ctrlKey||e.metaKey)return;
        const delta={ArrowLeft:[60,0],ArrowRight:[-60,0],ArrowUp:[0,60],ArrowDown:[0,-60]}[e.key];
        if(delta){overview=false;pan(...delta);}
        else if(e.key==='+'||e.key==='=')zoom(.8);
        else if(e.key==='-')zoom(1.25);
        else return;
        e.preventDefault();
    });

    let timer=0;
    function open(){
        document.getElementById('life-menu')?.removeAttribute('open');
        if(dlg.open)return;
        clearSelection();overview=autoFit=true;refresh();
        if(!model.renderer){
            const r=new THREE.WebGLRenderer({antialias:true});
            enableLegacySkinning(THREE,r);
            r.shadowMap.autoUpdate=false;r.shadowMap.needsUpdate=true;
            r.shadowMap.enabled=true;r.shadowMap.type=THREE.PCFSoftShadowMap;r.outputColorSpace=THREE.SRGBColorSpace;
            r.toneMapping=THREE.ACESFilmicToneMapping;r.toneMappingExposure=1.05;
            view.prepend(r.domElement);model.renderer=r;
        }
        el('exit').hidden=!exit();
        lastView='';setSearch(false);dlg.showModal();
        frame=requestAnimationFrame(render);
        clearInterval(timer);timer=setInterval(()=>{if(dlg.open){refresh();if(findCitizen)citizen=findCitizen();}},1000);
    }
    // Free the second WebGL context when the map closes (phones allow only a few).
    dlg.addEventListener('close',()=>{
        if(dlg.open)return;
        cancelAnimationFrame(frame);clearInterval(timer);pointers.clear();tap=null;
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
