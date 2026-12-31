'use strict';
// Большой карьер за городом (22.12.2026): двор, техника, рабочие и пять работ для игрока.
// Форма земли и места — quarry-ground.js, логика без THREE — pit-work.js, дробилка с весами —
// quarryWorks (quarry-works.js, тот же завод, что в мини-игре карьера).
// Модели: самосвал Royal 3D и погрузчик Lassi Kaukonen (CC BY 4.0), мелочи Poly Haven (CC0),
// см. models/CREDITS.md. Всё строится рядом с жителем и освобождается вдали (city-parts.js).

// Контора, столовая и мастерская: обычные комнаты города (city-venues.js), их внутренности
// город сам грузит у двери. Поэтому они живут отдельно от остального двора.
function createQuarryRooms(T,scene,{city}){
    const solids=[];let group=null,minute=720;
    function crew(T,{inside,item,shared}){
        let worker,disposed=false,t=0;
        const workshop=item.s==='post';
        VenueCrewKit.person(T,workshop?3:1,workshop?1.8:1.68).then(actor=>{
            if(disposed){VenueCrewKit.release(T,actor.body,shared);return;}
            worker=actor;inside.add(actor.body);
            actor.body.position.set(0,0,-2.82);actor.body.rotation.y=Math.PI;
        }).catch(e=>console.warn('Кар’єр',e));
        return {
            update(dt,u,v){
                if(!worker)return;
                worker.body.visible=minute>=420&&minute<1140;
                if(!worker.body.visible)return;
                t=(t+dt)%12;
                const near=Math.hypot(u,v+2.82)<3;
                worker.body.rotation.y=VenueCrewKit.turn(worker.body.rotation.y,near?Math.atan2(-u,-2.82-v):Math.PI,dt);
                worker.play(near?'idle':minute>=720&&minute<780?'eat':t<4?(workshop?'pick':'phone'):'idle',24,dt);
            },
            dispose(){disposed=true;if(worker)VenueCrewKit.release(T,worker.body,shared);}
        };
    }
    function build(){
        group=new T.Group();group.name='quarry-rooms';scene.add(group);
        for(const [x,s,name] of [[312,'office','Контора'],[325,'cafe','Їдальня'],[338,'post','Майстерня']]){
            const o={id:'pit-'+s,t:'building',s,name,x,z:107,r:Math.PI,w:11,d:8,h:4};
            if(s!=='cafe')o.crew=crew;
            const plan=cityVenuePlan(o,cityPlan);
            solids.push(...plan.obstacles);
            city.addPitRoom(o,plan,group);
        }
    }
    return {solids,
        update(p,weather){
            minute=weather?.minute??720;
            const near=Math.hypot(p.x-325,p.z-90)<115;
            if(near&&!group)build();
            if(group)group.visible=near;
        }};
}

// Рабочие карьера в общем расписании города (town-brain.js), рисует их town-crowd.js.
if(typeof TownBrain!=='undefined'){
    const face=(x,z,tx,tz)=>({x,z,yaw:Math.atan2(x-tx,z-tz)}),B=TownBrain;
    B.place('pit-home',{x:303,z:78.5});
    B.place('pit-scale',{loop:[[339.5,77.5,0],[339,84.5,Math.PI*.8],[328,81,Math.PI/2]],stay:9});
    B.place('pit-belt',{loop:[[317.4,75.4,.3],[312.4,75.6,-.3]],stay:14});
    B.place('pit-yard',{loop:[[318.5,98,0],[322.5,98.2,.4],[331,98.6,-.4]],stay:8});
    B.place('pit-lunch1',face(319.2,101,320.6,101));B.place('pit-lunch2',face(321.9,101,320.5,101));B.place('pit-lunch3',face(320.5,99.7,320.5,101));
    const day=(place,kind)=>[[0,'pit-home','rest'],[430,place,kind],[720,'pit-lunch'+(place==='pit-scale'?1:place==='pit-belt'?2:3),'eat'],[780,place,kind],[1130,'pit-home','rest']];
    B.role('pit-chief',{name:'Степан',show:true,uniform:'builder',look:{from:4},agenda:day('pit-scale','wait'),
        lines:['Обирай роботу на дошці з картинками!','Самоскид спершу на ваги.','Тримайся подалі від машин.']});
    B.role('pit-fitter',{name:'Остап',show:true,uniform:'builder',look:{from:3},agenda:day('pit-belt','repair'),
        lines:['Стрічка везе камінь угору.','Ролики треба міняти вчасно.']});
    B.role('pit-sweeper',{name:'Марко',show:true,uniform:'builder',look:{from:2},agenda:day('pit-yard','sweep'),
        lines:['Пил щодня новий!','Обід о дванадцятій.']});
}

if(typeof CityParts!=='undefined')CityParts.add('quarry',kit=>{
    const {THREE:T,root,mobile,shared,ground,earth,camera}=kit,Q=quarryPlan;
    const dir='city/quarry/',site=quarrySites[1],undo=[],boxes=[],movers=[];
    let alive=true,clock=0,working=true;
    const floor=(x,z)=>ground(x,z);
    const supports=[],tracks=[],rescue=pitRescue();
    const moved=(b,x,z)=>x>=b.x0-1&&x<=b.x1+1&&z>=b.z0-1&&z<=b.z1+1;
    function anchor(mesh,offset=0){
        supports.push({mesh,offset});
        return mesh;
    }
    const texture=(url,sx=1,sy=sx)=>{
        const t=new T.TextureLoader().load(url);t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.repeat.set(sx,sy);t.anisotropy=4;return t;
    };
    const boom=(...a)=>globalThis.GameAudio?.burst?.(...a);

    // ---------- дробилка, весы, бункер ----------
    const plant=new T.Group();plant.position.set(Q.works.x,0,Q.works.z);plant.rotation.y=Math.PI;root.add(plant);
    const line={site:{...site,real:true},state:{line:[0,1,0],lights:false},status:()=>({level:3})};
    const works=quarryWorks(T,plant,line,(x,z,w,d)=>boxes.push({x:Q.works.x-x,z:Q.works.z-z,hw:w/2,hd:d/2,rot:0}));
    // Весы на карте проезжие: их платформа не препятствие, а столбики по краям остаются.
    let station=1,step=0;
    // Ночью под прожекторами светлые круги на земле: картинка вместо ламп, материалы города не пересобираются.
    const pools=new T.Group();{
        const c=document.createElement('canvas');c.width=c.height=128;
        const g=c.getContext('2d'),r=g.createRadialGradient(64,64,4,64,64,64);
        r.addColorStop(0,'rgba(255,226,168,.62)');r.addColorStop(.45,'rgba(255,214,150,.26)');r.addColorStop(1,'rgba(255,200,130,0)');g.fillStyle=r;g.fillRect(0,0,128,128);
        const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
        const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4});
        for(const x of [326.6,339.4]){const m=new T.Mesh(new T.PlaneGeometry(17,17).rotateX(-Math.PI/2),mat);m.position.set(x,floor(x,70)+.09,70);m.renderOrder=3;pools.add(m);}
        pools.visible=false;root.add(pools);
    }

    // ---------- кучи камня и щебня ----------
    // Одна картинка щебня на все кучи: три её варианта с разным repeat чернели на миг,
    // если вариант впервые попадал на экран, когда texture-release.js уже выгрузил исходник.
    const gravel=texture('models/ground-gravel.webp');
    if(kit.pitSand){
        const fallback=kit.pitSand.value;
        const sand=new T.TextureLoader().load('city/fun/sand.webp',t=>{
            if(!alive)return;
            t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
            kit.pitSand.value=t;
        });
        undo.push(()=>{kit.pitSand.value=fallback;sand.dispose();});
    }
    // Оглядовий майданчик стоїть на незмінній бровці. Прохід з тилу,
    // спереду та з боків справжні перешкоди для жителя і техніки.
    {
        const {x,z}=Q.lookout,y=floor(x,z);
        const deck=new T.Mesh(new T.BoxGeometry(7,.16,4.8),new T.MeshStandardMaterial({
            map:texture('city/fun/wood.webp',3,2),color:0xb2a492,roughness:.87}));
        deck.position.set(x,y-.06,z);deck.receiveShadow=true;root.add(deck);
        const bars=[];
        for(let i=-3;i<=3;i++)bars.push([i*1.12,.6,2.31,.075,1.2,.075]);
        for(const sign of [-1,1])for(const d of [-2.3,0])bars.push([sign*3.36,.6,d,.075,1.2,.075]);
        for(const h of [.14,.65,1.18]){
            bars.push([0,h,2.31,6.8,.075,.075]);
            for(const sign of [-1,1])bars.push([sign*3.36,h,0,.075,.075,4.68]);
        }
        const rail=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.53,metalness:.3}),bars.length);
        bars.forEach(([u,v,w,a,b,c],i)=>{
            rail.setMatrixAt(i,new T.Matrix4().makeScale(a,b,c).setPosition(x+u,y+v,z+w));
            rail.setColorAt(i,new T.Color(v>1?0xe9a72c:0x4b5254));
        });
        root.add(rail);
        boxes.push({x,z:z+2.31,hw:3.4,hd:.08,rot:0});
        for(const sign of [-1,1])boxes.push({x:x+sign*3.36,z,hw:.08,hd:2.32,rot:0});
    }
    function heap(x,z,r,h,fine,color,seed=0){
        const rings=7,seg=mobile?22:34,p=[],uv=[],idx=[];
        for(let i=0;i<=rings;i++)for(let j=0;j<=seg;j++){
            const a=j/seg*Math.PI*2,k=i/rings,wob=1+.08*Math.sin(a*3+seed)+.05*Math.sin(a*7+seed*2),R=r*k*wob;
            const y=h*(1-Math.pow(k,1.25))+(i&&i<rings?.09*Math.sin(a*11+i*2.3+seed)*r/3:0);
            p.push(Math.cos(a)*R,Math.max(-.12,y-(i===rings?.12:0)),Math.sin(a)*R);uv.push((Math.cos(a)*k*.5+.5)*fine,(Math.sin(a)*k*.5+.5)*fine);
            if(i<rings&&j<seg){const q=i*(seg+1)+j;idx.push(q,q+1,q+seg+2,q,q+seg+2,q+seg+1);}
        }
        const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
        const m=new T.Mesh(geo,new T.MeshStandardMaterial({map:gravel,color,roughness:1}));
        m.position.set(x,floor(x,z),z);m.castShadow=m.receiveShadow=true;root.add(m);return m;
    }
    const raw=heap(Q.raw.x,Q.raw.z,Q.raw.r,2.7,1.3,0xa39b8f,1);let rawFill=.7;
    for(const [i,[x,z,r]] of Q.ready.entries()){heap(x,z,r,r*.62,3,i?0xd9cbb0:0xc9c9c6,i*2);boxes.push({x,z,hw:r*.62,hd:r*.62,rot:0});}
    const [px,pz]=Q.loader.pile;
    const stock=anchor(heap(px,pz,4.4,2.5,1.3,0x9d958a,3));
    let stockFill=.65;
    boxes.push({x:px,z:pz,hw:2.6,hd:2.6,rot:0});
    const out=heap(Q.works.x-18.5,Q.works.z+8.5,1.7,1.23,1.4,0xbdb6aa,4);
    let processed=.2,feed=1;
    // Пандус к приёмному бункеру: погрузчик заезжает и сыплет сверху.
    const wedge={x:322,z0:84.5,z1:75.6,h:1.35,w:5.4};
    {
        const {x,z0,z1,h,w}=wedge,g=new T.BufferGeometry(),y=floor(x,80),a=w/2+.5,b=w/2;
        const v=[[x-b,y+h,z1],[x+b,y+h,z1],[x+b,y+h,z1+1.6],[x-b,y+h,z1+1.6],[x+b,y-.1,z0],[x-b,y-.1,z0],[x-a,y-.1,z1-.3],[x+a,y-.1,z1-.3],[x+a,y-.1,z0],[x-a,y-.1,z0]];
        const f=[[0,3,2],[0,2,1],[3,5,4],[3,4,2],[0,6,9],[0,9,3],[3,9,5],[1,8,7],[1,2,8],[2,4,8],[0,1,7],[0,7,6]],p=[],uv=[];
        for(const t of f)for(const i of t){p.push(...v[i]);uv.push(v[i][0]*.35+v[i][1]*.2,v[i][2]*.35+v[i][1]*.2);}
        g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();
        const m=new T.Mesh(g,new T.MeshStandardMaterial({map:gravel,color:0xb9afa0,roughness:1,side:T.DoubleSide}));
        m.receiveShadow=true;root.add(m);boxes.push({x,z:(z0+z1)/2-.6,hw:w/2+.3,hd:(z0-z1)/2-1,rot:0});
    }
    const rampLift=z=>wedge.h*Math.max(0,Math.min(1,(wedge.z0-z)/(wedge.z0-wedge.z1-1.6)));

    // ---------- вещи Poly Haven: камни у подошвы стен, блоки, бочки, забор ----------
    const loader=T.GLTFLoader?new T.GLTFLoader():null;
    const load=url=>new Promise((ok,no)=>loader?loader.load(url,ok,undefined,no):no(new Error('no loader')));
    const dummy=new T.Object3D(),rand=(s=>()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296))(77);
    function scatter(node,list,{shadow=true,tall=1}={}){
        node.updateMatrixWorld(true);
        node.traverse(m=>{
            if(!m.isMesh||!list.length)return;
            const mesh=new T.InstancedMesh(m.geometry,m.material,list.length),own=new T.Matrix4();
            list.forEach(([x,y,z,ry=0,s=1,rx=0],i)=>{
                dummy.position.set(x,y,z);dummy.rotation.set(rx,ry,0,'YXZ');dummy.scale.set(s,s*tall,s);dummy.updateMatrix();
                mesh.setMatrixAt(i,own.multiplyMatrices(dummy.matrix,m.matrixWorld));
            });
            // Keep the original GLTF pivot and settle only the affected instances.
            if(list.some(([x,,z])=>quarryPolar(x,z).r<56)){
                const bases=list.map(([x,,z])=>floor(x,z));
                supports.push({mesh,list,bases});
            }
            mesh.castShadow=shadow;mesh.receiveShadow=true;mesh.computeBoundingSphere();root.add(mesh);
        });
    }
    let rubble=null,rubbleAt=[];
    const at=(x,z,ry,s,dy=0,rx=0)=>[x,floor(x,z)+dy,z,ry,s,rx];
    load(dir+'props.glb').then(({scene})=>{
        if(!alive)return;
        // Камень в тон стенам ямы: у модели он рыжее.
        scene.getObjectByName('boulder').traverse(o=>{if(o.isMesh)o.material.color.setHex(0xb4bcc6);});
        scene.getObjectByName('block').traverse(o=>{if(o.isMesh)o.material.color.setHex(0xc4cad2);});
        const get=n=>scene.getObjectByName(n),far=mobile?.55:1;
        // Осыпи: крупные камни у подошвы каждого уступа, мимо дороги.
        const stones=[];
        for(const [r,n,big] of [[36.6,64,1],[43.4,34,.7],[50.2,34,.7]])for(let i=0;i<n*far;i++){
            const a=rand()*Math.PI*2,R=r+(rand()-.5)*2.6,road=quarryRampNear(a,R);
            if(road&&road.d<Q.ramp.half+1.4)continue;
            const q=quarryPoint(a,R);
            if(Math.hypot(q.x-px,q.z-pz)<6)continue;
            stones.push(at(q.x,q.z,rand()*6.3,(.5+rand()*rand()*1.9)*big,-.08));
        }
        for(const [x,z,r,n] of [[px,pz,4.6,14],[Q.raw.x,Q.raw.z,4.4,14]])for(let i=0;i<n;i++){
            const a=rand()*Math.PI*2,k=.86+rand()*.3;stones.push([x+Math.cos(a)*r*k,floor(x,z)-.05,z+Math.sin(a)*r*k,rand()*6,.3+rand()*.55]);
        }
        scatter(get('boulder'),stones,{tall:1.5});
        // Бетонные блоки: вдоль обрыва у двора и бортики пандуса.
        const blocks=[];
        for(let a=Math.PI*.80;a<Math.PI*.985;a+=1.75/58){const q=quarryPoint(a,57.6);blocks.push(at(q.x,q.z,-a+Math.PI/2,1));boxes.push({x:q.x,z:q.z,hw:.35,hd:.8,rot:0});}
        for(let a=Math.PI*1.1;a<Math.PI*1.24;a+=1.75/62){const q=quarryPoint(a,61.4);blocks.push(at(q.x,q.z,-a+Math.PI/2,1));}
        for(const s of [-1,1])for(let i=0;i<4;i++){const z=83-i*1.75;blocks.push([wedge.x+s*(wedge.w/2+.05),floor(wedge.x,z)+rampLift(z)-.45,z,Math.PI/2,1]);}
        const [bx,bz]=Q.blast.box;for(let i=-2;i<=2;i++)blocks.push(at(bx+3.2+i*1.62,bz+4.4,0,1));
        boxes.push({x:bx+3.2,z:bz+4.4,hw:4,hd:.35,rot:0});
        scatter(get('block'),blocks);
        const put=(name,list)=>scatter(get(name),list.map(([x,z,ry=0,s=1,dy=0,rx=0])=>at(x,z,ry,s,dy,rx)));
        put('barrel',[[343.5,103.6],[344.2,104.2,1],[329.2,74.6,2]]);put('barrel2',[[343.4,104.6,.5],[328.6,75,.8]]);
        // Шины карьерной техники: лежат стопкой у мастерской.
        put('tyre',[[345.6,106.4,0,3.1,.24,Math.PI/2],[345.7,106.3,1,3.1,.74,Math.PI/2],[345.6,109,2,3.1,.24,Math.PI/2]]);
        boxes.push({x:345.6,z:106.4,hw:.95,hd:.95,rot:0},{x:345.6,z:109,hw:.95,hd:.95,rot:0},{x:343.8,z:104.1,hw:.7,hd:.7,rot:0});
        put('generator',[[348,74.5,.3,1.7]]);boxes.push({x:348,z:74.5,hw:.7,hd:.5,rot:0});
        put('cement',[[331.6,101.4,.1],[331.6,101.4,.2,1,.17],[332.3,101.5,1.5]]);
        put('crate',[[320.5,101,0,1.5]]);boxes.push({x:320.5,z:101,hw:.4,hd:.85,rot:0});
        // Сетка вокруг двора: калитка для пешеходов на западе, ворота для машин на севере.
        const wire=[],posts=[],run=(x0,z0,x1,z1)=>{
            const n=Math.round(Math.hypot(x1-x0,z1-z0)/2),ry=Math.atan2(-(z1-z0),x1-x0);
            for(let i=0;i<=n;i++){const x=x0+(x1-x0)*i/n,z=z0+(z1-z0)*i/n;posts.push(at(x,z,ry,.76));if(i<n)wire.push([x+(x1-x0)/n/2,floor(x,z),z+(z1-z0)/n/2,ry,1]);}
            boxes.push({x:(x0+x1)/2,z:(z0+z1)/2,hw:Math.abs(x1-x0)/2+.08,hd:Math.abs(z1-z0)/2+.08,rot:0});
        };
        run(304.5,58,304.5,76);run(304.5,82,304.5,112);run(304.5,112,346.5,112);run(304.5,58,326.5,58);run(339.5,58,345.5,58);
        // Сетка-рабица: ромбы на прозрачной картинке, одна плоскость на секцию.
        const net=document.createElement('canvas');net.width=net.height=128;const ng=net.getContext('2d');
        if(ng){
            for(const [c,w,o] of [['#5d6262',7,1.5],['#b4b9b8',4,0]]){
                ng.strokeStyle=c;ng.lineWidth=w;ng.beginPath();
                for(const [x0,y0,x1,y1] of [[-32,32,32,-32],[-32,96,96,-32],[0,128,128,0],[32,160,160,32],[96,160,160,96],[-32,96,32,160],[-32,32,96,160],[0,0,128,128],[32,-32,160,96],[96,-32,160,32]]){ng.moveTo(x0+o,y0+o);ng.lineTo(x1+o,y1+o);}
                ng.stroke();
            }
        }
        const netMap=new T.CanvasTexture(net);netMap.colorSpace=T.SRGBColorSpace;netMap.wrapS=netMap.wrapT=T.RepeatWrapping;netMap.repeat.set(10,9);netMap.anisotropy=8;
        const panel=new T.Group(),sheet=new T.Mesh(new T.PlaneGeometry(2,1.75),new T.MeshStandardMaterial({map:netMap,transparent:true,alphaTest:.12,side:T.DoubleSide,roughness:.6,metalness:.3}));
        sheet.position.y=.95;panel.add(sheet);
        const pipe=new T.Mesh(new T.CylinderGeometry(.022,.022,2,6),new T.MeshStandardMaterial({color:0x8e9493,roughness:.5,metalness:.4}));pipe.rotation.z=Math.PI/2;pipe.position.y=1.84;panel.add(pipe);
        scatter(panel,wire,{shadow:false});
        scatter(get('post'),posts,{shadow:!mobile});
        // Обломки взрыва: лежат внизу стены, пока их не увезли.
        const m=get('boulder').getObjectByProperty('isMesh',true);
        rubble=new T.InstancedMesh(m.geometry,m.material,26);rubble.castShadow=true;rubble.frustumCulled=false;rubble.visible=false;root.add(rubble);
        kit.changed?.();
    }).catch(e=>console.warn('Кар’єр',e));

    // ---------- пыль ----------
    const puffs=[];{
        const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
        if(g){const q=g.createRadialGradient(32,32,2,32,32,31);q.addColorStop(0,'rgba(255,255,255,.75)');q.addColorStop(.5,'rgba(255,255,255,.3)');q.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=q;g.fillRect(0,0,64,64);}
        const map=new T.CanvasTexture(c);
        for(let i=0;i<(mobile?22:40);i++){
            const s=new T.Sprite(new T.SpriteMaterial({map,color:0xb8aa94,transparent:true,depthWrite:false,opacity:0}));
            s.visible=false;s.raycast=()=>{};root.add(s);puffs.push({s,t:9,life:1,v:new T.Vector3(),size:1,a:.5});
        }
    }
    let nextPuff=0;
    function dust(x,y,z,n=3,size=1.4,spread=1,up=.5,a=.45){
        for(let i=0;i<n;i++){
            const p=puffs[nextPuff=(nextPuff+1)%puffs.length];
            p.t=0;p.life=1.6+Math.random()*1.6;p.size=size*(.7+Math.random()*.7);p.a=a;
            p.s.position.set(x+(Math.random()-.5)*spread,y+Math.random()*spread*.3,z+(Math.random()-.5)*spread);
            p.v.set((Math.random()-.5)*spread*.8,up*(.4+Math.random()),(Math.random()-.5)*spread*.8);p.s.visible=true;
        }
    }
    // One reusable draw for chips falling out of the bucket.
    const chips=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({color:0x938373,roughness:.95}),mobile?9:16);
    chips.visible=chips.frustumCulled=false;root.add(chips);
    let stream;
    function spill(x,y,z,tx,tz,h){
        stream={x,y,z,tx,tz,h,t:0};chips.visible=true;
    }
    function driftDust(dt){
        if(chips.visible){
            const f=stream;f.t+=dt;
            const end=floor(f.tx,f.tz)+f.h;
            for(let i=0;i<chips.count;i++){
                const t=Math.min(1,Math.max(0,(f.t-i*.42/chips.count)/.58));
                dummy.position.set(f.x+(f.tx-f.x)*t+Math.cos(i*9)*.34,f.y+(end-f.y)*t*t,f.z+(f.tz-f.z)*t+Math.sin(i*13)*.32);
                dummy.rotation.set(t*8,i*3,t*5);dummy.scale.setScalar(t>0&&t<1?.065+i%4*.035:0);
                dummy.updateMatrix();chips.setMatrixAt(i,dummy.matrix);
            }
            chips.instanceMatrix.needsUpdate=true;
            if(f.t>=1)chips.visible=false;
        }
        for(const p of puffs)if(p.s.visible){
            p.t+=dt;const k=p.t/p.life;
            if(k>=1){p.s.visible=false;continue;}
            p.s.position.addScaledVector(p.v,dt);p.v.multiplyScalar(Math.exp(-dt*.9));
            p.s.scale.setScalar(p.size*(.5+1.6*Math.sqrt(k)));p.s.material.opacity=p.a*(1-k)*Math.min(1,k*8);
        }
    }

    // ---------- самосвал и погрузчики ----------
    const rubbleMaterial=new T.MeshStandardMaterial({map:gravel,color:0xa39b8f,roughness:1});
    const dumperScale=.85,loaderScale=.8;
    function dumper(gltf){
        const g=new T.Group(),m=gltf.scene.clone(true),s=dumperScale;m.scale.setScalar(s);g.add(m);g.name='dumper';globalThis.VehicleFinish?.apply(m,'dumper');
        m.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true;});
        const bed=m.getObjectByName('bed'),wheels=VehicleFinish.axle(T,m);
        bed.rotation.order='XYZ';
        // Груз: горка в кузове, растёт от дна.
        const geo=new T.PlaneGeometry(3.1,4.6,10,14).rotateX(-Math.PI/2),p=geo.attributes.position;
        for(let i=0;i<p.count;i++){
            const x=p.getX(i)/1.55,z=p.getZ(i)/2.3,e=Math.max(0,1-x*x)*Math.max(0,1-z*z);
            p.setY(i,1.25*Math.sqrt(e)+.12*Math.sin(i*7.3)*Math.min(1,e*4));
        }
        geo.computeVertexNormals();
        const load=new T.Mesh(geo,rubbleMaterial);load.castShadow=load.receiveShadow=true;load.position.set(.05,0,2.75);bed.add(load);
        Object.assign(g.userData,{len:8.5*s,width:3.8*s,wheels,radius:1.074*s,setLoad(fill,lift=0){
            bed.rotation.x=-.82*lift;load.visible=fill>.01;load.scale.set(1,.35+.65*fill,1);load.position.y=-.45+.85*fill;load.position.z=2.75-.9*lift;
        }});
        g.userData.setLoad(0);return g;
    }
    function digger(gltf){
        const g=new T.Group(),m=gltf.scene.clone(true);m.scale.setScalar(loaderScale);g.add(m);g.name='loader';globalThis.VehicleFinish?.apply(m,'loader');
        m.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true;});
        const arm=m.getObjectByName('arm'),bucket=m.getObjectByName('bucket'),wheels=VehicleFinish.axle(T,m);
        const load=new T.Mesh(new T.SphereGeometry(1,14,8),rubbleMaterial);load.scale.set(1.35,.55,.75);load.position.set(0,.05,.85);load.castShadow=true;bucket.add(load);load.visible=false;
        return {g,arm,bucket,wheels,load,t:0,last:0,moved:0};
    }
    // Машина стоит на земле четырьмя колёсами: наклон по высотам спереди, сзади и с боков.
    const X=new T.Vector3(),Y=new T.Vector3(),Z=new T.Vector3(),M=new T.Matrix4();
    function stand(g,x,z,yaw,half,side,lift=0){
        const s=Math.sin(yaw),c=Math.cos(yaw),h=(u,v)=>floor(x+s*v+c*u,z+c*v-s*u);
        const f=h(0,half),b=h(0,-half),l=h(side,0),r=h(-side,0);
        Z.set(s*2*half,f-b,c*2*half).normalize();X.set(c*2*side,l-r,-s*2*side).normalize();Y.crossVectors(Z,X).normalize();X.crossVectors(Y,Z);
        M.makeBasis(X,Y,Z);g.quaternion.setFromRotationMatrix(M);g.position.set(x,(f+b)/2+lift,z);
    }
    const truck={g:null,leg:0,s:0,v:0,wait:0,load:0,lift:0,scoops:0,state:'load',spin:0},diggers=[];
    const route=pitRoute(true),mover=(hw,hd)=>{const m={x:0,z:0,hw,hd,rot:0,on:false};movers.push(m);return m;};
    truck.box=mover(1.6,3.6);
    let dumperModel=null;
    load(dir+'dumper.glb').then(async g=>{await kit.prepare?.(g.scene);if(!alive)return;dumperModel=g;truck.g=dumper(g);root.add(truck.g);}).catch(e=>console.warn('Кар’єр',e));
    load(dir+'loader.glb').then(async g=>{
        await kit.prepare?.(g.scene);if(!alive)return;
        // Первый грузит самосвалы в яме, второй кормит дробилку во дворе.
        const pit=digger(g),yard=digger(g),L=Q.loader;
        Object.assign(pit,{x:L.x,z:L.z,yaw:[Math.atan2(px-L.x,pz-L.z),Math.PI/2],reach:[2.2,1.9],rate:1,box:mover(1.35,3.6)});
        Object.assign(yard,{x:324,z:88,yaw:[Math.atan2(Q.raw.x-324,Q.raw.z-88),Math.atan2(322-324,71-88)],reach:[2.2,10.2],rate:.55,box:mover(1.35,3.6),yard:true});
        for(const d of [pit,yard]){diggers.push(d);root.add(d.g);poseDigger(d,0);}
    }).catch(e=>console.warn('Кар’єр',e));
    // Экскаватор: скан настоящей машины, разрезан по суставам. Гидроцилиндры тянутся за рычагами.
    const hoe={g:null,t:0,box:mover(1.6,2.1)};
    load(dir+'excavator.glb').then(async g=>{
        await kit.prepare?.(g.scene);if(!alive)return;
        const E=Q.excavator,m=g.scene,n=k=>m.getObjectByName(k);
        hoe.g=new T.Group();hoe.g.name='excavator';hoe.g.add(m);m.scale.setScalar(pitExcavator.scale);globalThis.VehicleFinish?.apply(m,'excavator');
        m.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true;});
        for(const k of ['tracks','house','boom','stick','bucket','ram','ram2'])hoe[k]=n(k);
        // Концы цилиндров: верх рукояти и тяга ковша, в осях той части, за которую держатся.
        hoe.links=[[hoe.ram,hoe.stick,new T.Vector3(0,.93,-.13)],[hoe.ram2,hoe.bucket,new T.Vector3(0,.09,.6)]]
            .map(([ram,to,end])=>{const a=to.localToWorld(end.clone()),d=ram.parent.worldToLocal(a).sub(ram.position);return {ram,to,end,angle:Math.atan2(d.y,d.z),length:Math.hypot(d.y,d.z)};});
        const load=new T.Mesh(new T.SphereGeometry(1,12,7),rubbleMaterial);load.scale.set(.62,.42,.5);load.position.set(0,-1.35,-.35);hoe.bucket.add(load);hoe.load=load;load.castShadow=true;
        hoe.g.position.set(E.x,floor(E.x,E.z)-.03,E.z);
        hoe.yaw=[Math.PI,Math.atan2(px-E.x,pz-E.z)];hoe.tracks.rotation.y=E.yaw;
        Object.assign(hoe.box,{x:E.x,z:E.z,rot:E.yaw});
        root.add(anchor(hoe.g,-.03));poseHoe();
    }).catch(e=>console.warn('Кар’єр',e));
    function poseHoe(){
        const k=pitExcavatorPose(hoe.t);
        let turn=hoe.yaw[1]-hoe.yaw[0];turn=Math.atan2(Math.sin(turn),Math.cos(turn));
        hoe.house.rotation.y=hoe.yaw[0]+turn*k.side;
        // Lower the teeth through the working surface; clear the truck's
        // side rail on the swing. The hopper is higher than the stockpile.
        const bite=quarrySmooth((hoe.t-1.7)/1.1)*quarrySmooth((4.5-hoe.t)/1.1);
        const lift=hoe.toBed?.19*quarrySmooth((hoe.t-5.2)/1.5)*quarrySmooth((14.6-hoe.t)/1.6):0;
        hoe.boom.rotation.x=k.boom+.048*bite-lift;hoe.stick.rotation.x=k.stick;hoe.bucket.rotation.x=k.bucket;hoe.load.visible=k.full;
        hoe.g.updateMatrixWorld(true);
        for(const l of hoe.links){
            const d=l.ram.parent.worldToLocal(l.to.localToWorld(X.copy(l.end))).sub(l.ram.position);
            l.ram.rotation.x=l.angle-Math.atan2(d.y,d.z);
        }
    }
    function digWall(dt,p){
        if(!hoe.g)return;
        const here=Math.hypot(p.x-Q.excavator.x,p.z-Q.excavator.z);
        hoe.g.visible=hoe.box.on=here<(mobile?80:130);
        if(hoe.g.visible)globalThis.VehicleFinish?.detail(hoe.g,here*here);
        // Человек пешком рядом со стрелой: машинист ждёт.
        if(!hoe.g.visible||!working&&hoe.t===0||here<8.5&&!kit.tractor?.driving)return;
        if(!hoe.t&&stockFill>=1&&(job?.id==='truck'||truck.state!=='load'))return;
        const before=hoe.t;hoe.t+=dt;if(hoe.t>=pitExcavator.time)hoe.t=0;
        const E=Q.excavator;
        if(!before){
            // Fan the cutting edge across the face instead of hitting one hole.
            hoe.yaw[0]=Math.PI+((earth.pit?.stage||0)%7-3)*.14;
        }
        if(before<5&&hoe.t>=5){
            hoe.toBed=job?.id!=='truck'&&truck.g&&truck.state==='load'&&truck.scoops<3;
            hoe.yaw[1]=hoe.toBed?Math.atan2(Q.bay.x-.9-E.x,Q.bay.z-E.z):Math.atan2(px-E.x,pz-E.z);
        }
        poseHoe();
        if(before<3&&hoe.t>=3){
            const k=pitExcavatorPose(3),reach=pitBucketAt(k.boom,k.stick,k.bucket)[0]*pitExcavator.scale;
            const x=E.x+Math.sin(hoe.yaw[0])*reach,z=E.z+Math.cos(hoe.yaw[0])*reach;
            if(earth.pit?.cut([{x,z}]))earth.save();
            dust(x,floor(x,z)+.3,z,3,1.4,1.7,.4);
            if(here<45)boom(90,40,.6,.09,{type:'noise'});
        }
        if(before<10.6&&hoe.t>=10.6){
            hoe.bucket.getWorldPosition(X);
            spill(X.x,X.y-1,X.z,hoe.toBed?Q.bay.x-.9:px,hoe.toBed?Q.bay.z:pz,hoe.toBed?2.3:stock.scale.y*2.3);
            if(hoe.toBed&&job?.id!=='truck'&&truck.state==='load'){
                truck.scoops++;truck.load=truck.scoops/3;
            }else stockFill=Math.min(1,stockFill+.12);
        }
        if(before<10.2&&hoe.t>=10.2){hoe.bucket.getWorldPosition(X);dust(X.x,X.y-1.6,X.z,4,1.5,1.7,.2);if(here<45)boom(150,60,.6,.12,{type:'noise'});}
    }
    function poseDigger(d,dt){
        const k=pitLoaderPose(d.t);
        let turn=d.yaw[1]-d.yaw[0];turn=Math.atan2(Math.sin(turn),Math.cos(turn));
        const yaw=d.yaw[0]+turn*k.side,drive=k.drive*d.reach[k.side>.5?1:0],x=d.x+Math.sin(yaw)*drive,z=d.z+Math.cos(yaw)*drive;
        stand(d.g,x,z,yaw,1.45,1,d.yard&&Math.abs(x-wedge.x)<4?rampLift(z+1):0);
        if(d.yard&&z<wedge.z0+2&&k.side>.5){const tilt=Math.max(0,Math.min(1,(wedge.z0+2-z)/3))*Math.max(0,Math.min(1,(z-wedge.z1-1.2)/3));d.g.rotateX(-.14*tilt);}
        d.arm.rotation.x=.02-1.1*k.arm;d.bucket.rotation.x=.62*k.arm+k.bucket;
        d.load.visible=k.full;
        const roll=(drive-d.last)/(.83*loaderScale);d.last=drive;
        if(Math.abs(roll)<2)d.moved+=roll;
        const delta=yaw-(d.heading??yaw);d.heading=yaw;
        d.wheels(d.moved,T.MathUtils.clamp(delta/Math.max(.05,dt)*.42,-.43,.43));
        d.brake=Math.abs(roll)<.001;
        Object.assign(d.box,{x,z,rot:yaw,c:undefined,on:d.g.visible});
        return k;
    }
    const player=()=>kit.player?.position;
    // Куда грузить: свой самосвал карьера или машина игрока на смене.
    function customer(){
        if(job?.id==='truck'){
            const rig=rigNow();
            return rig.filling?{x:rig.x,z:rig.z,add(){fillPlayer();}}:null;
        }
        return null;
    }
    function dig(d,dt,p){
        const here=Math.hypot(p.x-d.x,p.z-d.z),visible=here<(mobile?72:120);
        d.g.visible=visible;
        if(visible){
            globalThis.VehicleFinish?.distance(d.g,p);
            globalThis.VehicleFinish?.lights(d.g,'loader',line.state.lights,!!d.brake&&working);
        }
        const target=d.yard?{add(){if(rawFill>.18){rawFill-=.08;feed++;}}}:customer();
        // Для игрока погрузчик работает и вечером, и в обед: иначе рейс нельзя закончить.
        if((!(working||!d.yard&&job?.id==='truck')||!target||d.yard&&(broken||rawFill<=.18))&&d.t===0||d.hold){d.box.on=visible;return;}   // начатый ковш доводит до конца
        if(d.t===0&&!d.yard)d.yaw[1]=Math.atan2(target.x-d.x,target.z-d.z);
        // Рядом человек пешком: погрузчик ждёт, пока он отойдёт.
        const g=d.g.position,near=Math.hypot(p.x-g.x,p.z-g.z)<4.6&&!kit.tractor?.driving;
        if(near)return;
        // Под погрузкой у игрока погрузчик торопится: полминуты вместо минуты.
        const before=d.t;d.t+=dt*d.rate*(!d.yard&&job?.id==='truck'?1.8:1);
        const k=poseDigger(d,dt);
        if(before<3&&d.t>=3){d.bucket.getWorldPosition(X);dust(X.x,X.y,X.z,3,1.5,1.6,.4);if(here<45)boom(95,42,.5,.09,{type:'noise'});}
        if(before<10.1&&d.t>=10.1){
            d.bucket.getWorldPosition(X);dust(X.x,X.y-.4,X.z,4,1.6,1.7,.2);
            if(here<45)boom(150,60,.6,.13,{type:'noise'});
            if(!d.yard)stockFill=Math.max(.28,stockFill-.12);
            (d.yard?target:customer())?.add();
        }
        if(d.t>=pitScoop){d.t=0;poseDigger(d,0);}
    }
    function blocked(x,z,yaw,p){
        const dx=p.x-x,dz=p.z-z,f=dx*Math.sin(yaw)+dz*Math.cos(yaw),s=Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw));
        return f>-1&&f<8.5&&s<2.9;
    }
    function drive(dt,p){
        const g=truck.g;if(!g)return;
        g.visible=job?.id!=='truck';
        truck.box.on=g.visible;
        if(!g.visible){if(truck.state!=='load'||truck.leg||truck.s){truck.leg=0;truck.s=0;truck.state='load';truck.load=truck.scoops=0;}return;}
        const leg=route[truck.leg],end=leg.line.length;
        if(truck.state==='load'){
            // Без рабочего дня самосвал ждёт под погрузкой.
            if(truck.scoops>=3&&hoe.t>12.4){truck.state='go';truck.leg=0;truck.s=0;}
        }else if(truck.state==='go'){
            const q=pitLineAt(leg.line,truck.s),yaw=q.yaw+(leg.dir<0?Math.PI:0);
            const stop=blocked(q.x,q.z,q.yaw,p)?0:1;
            const ahead=pitLineAt(leg.line,Math.min(end,truck.s+3)),bend=Math.abs(Math.atan2(Math.sin(ahead.yaw-q.yaw),Math.cos(ahead.yaw-q.yaw)));
            const top=(leg.dir<0?1.6:truck.load?4.6:6)*(1-Math.min(.55,bend*.8));
            const want=stop*Math.min(top,Math.sqrt(2*1.2*Math.max(.01,end-truck.s)));
            truck.braking=want<truck.v-.05;
            truck.v+=Math.max(-5*dt,Math.min(1.4*dt,want-truck.v));
            truck.s+=truck.v*dt;truck.spin+=leg.dir*truck.v*dt/g.userData.radius;
            if(truck.v>1.5&&(truck.puff=(truck.puff||0)-dt)<0){truck.puff=mobile?.5:.28;const a=pitLineAt(leg.line,truck.s-3);dust(a.x,floor(a.x,a.z)+.3,a.z,1,1.8,1.6,.35,.3);}
            if(!stop&&!truck.honk&&Math.hypot(p.x-q.x,p.z-q.z)<9){truck.honk=6;boom(310,300,.35,.05,{type:'triangle'});}
            truck.honk=Math.max(0,(truck.honk||0)-dt);
            if(truck.leg===1&&(truck.beep=(truck.beep||0)-dt)<0){truck.beep=1;if(Math.hypot(p.x-q.x,p.z-q.z)<40)boom(1050,1050,.28,.022);}
            if(end-truck.s<.06){
                truck.v=0;
                if(truck.leg===0){truck.state='weigh';truck.wait=3;}
                else if(truck.leg===1){truck.state='tip';truck.wait=0;}
                else{truck.state='load';truck.leg=0;truck.s=0;truck.scoops=truck.load=0;}
            }
        }else if(truck.state==='weigh'){
            if((truck.wait-=dt)<0){truck.state='go';truck.leg=1;truck.s=0;}
        }else if(truck.state==='tip'){
            truck.wait+=dt;const w=truck.wait;
            truck.lift=Math.min(1,w/2.6)*(w>5?Math.max(0,1-(w-5)/2.2):1);
            if(w>1.6&&w<4.6){truck.load=Math.max(0,1-(w-1.6)/2.6);rawFill=Math.min(1.15,rawFill+dt*.09);if((truck.puff=(truck.puff||0)-dt)<0){truck.puff=.16;dust(Q.raw.x+(Math.random()-.5)*2,floor(Q.raw.x,Q.raw.z)+1.4,Q.raw.z-3,2,2.2,2,.6,.5);if(Math.hypot(p.x-Q.raw.x,p.z-Q.raw.z)<45)boom(170,45,.4,.09,{type:'noise'});}}
            if(w>7.4){truck.lift=0;truck.load=0;truck.state='go';truck.leg=2;truck.s=0;}
        }
        const far=Math.hypot(p.x-g.position.x,p.z-g.position.z);
        globalThis.VehicleFinish?.detail(g,far*far);
        const q=pitLineAt(route[truck.leg].line,truck.s),yaw=q.yaw+(route[truck.leg].dir<0?Math.PI:0);
        if(truck.state==='load')Object.assign(q,Q.bay);
        let turn=(truck.state==='load'?Math.PI/2:yaw)-(truck.yaw??yaw);turn=Math.atan2(Math.sin(turn),Math.cos(turn));
        truck.yaw=(truck.yaw??yaw)+turn*(1-Math.exp(-dt*3.2));
        g.visible=far<(mobile?75:130);
        stand(g,q.x,q.z,truck.yaw,1.3,1.3);
        g.userData.setLoad(truck.load,truck.lift);
        g.userData.wheels(truck.spin,T.MathUtils.clamp(turn*route[truck.leg].dir,-.48,.48));
        globalThis.VehicleFinish?.lights(g,'dumper',line.state.lights,working&&(truck.state!=='go'||truck.braking));
        Object.assign(truck.box,{x:q.x,z:q.z,rot:truck.yaw,c:undefined,on:true});
    }

    // Накатанная колея самосвала: две тёмные полосы вдоль его дороги.
    {
        const c=document.createElement('canvas');c.width=128;c.height=64;const g=c.getContext('2d');
        if(g){
            g.filter='blur(3px)';
            for(const x of [30,98])for(let i=0;i<46;i++){g.fillStyle='rgba(74,62,48,'+(.03+.05*rand())+')';g.fillRect(x-17+rand()*8,rand()*64-8,22+rand()*6,6+rand()*12);}
        }
        const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.wrapT=T.RepeatWrapping;map.anisotropy=8;
        const track=new T.MeshStandardMaterial({map,transparent:true,depthWrite:false,roughness:1,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6});
        for(const r of [route[0],route[2]]){
            const p=[],uv=[],idx=[],n=Math.round(r.line.length/1.2);
            for(let i=0;i<=n;i++){
                const q=pitLineAt(r.line,i/n*r.line.length),s=Math.sin(q.yaw),k=Math.cos(q.yaw);
                for(let j=0;j<=6;j++){const u=(j/6-.5)*4.3,x=q.x+k*u,z=q.z-s*u;p.push(x,floor(x,z)+.07,z);uv.push(j/6,i/n*r.line.length/3);if(i<n&&j<6){const a=i*7+j;idx.push(a,a+7,a+1,a+1,a+7,a+8);}}
            }
            const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
            tracks.push(geo);const m=new T.Mesh(geo,track);m.receiveShadow=true;m.renderOrder=1;m.userData.skipSunCast=true;root.add(m);
        }
    }

    // ---------- доска с работами ----------
    const own=()=>earth.family['pit_'+site.id]===1||quarryEstablished(quarryRecord(quarryJob(site).key));
    {
        const b=new T.Group(),wood=new T.MeshStandardMaterial({map:texture('city/fun/wood.webp',1,1),color:0x9a8268,roughness:.9});
        const add=(w,h,d,x,y,z,m=wood)=>{const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;b.add(o);};
        for(const x of [-1.5,1.5])add(.13,2.6,.13,x,1.3,0);
        add(3.3,1.7,.07,0,1.65,0);add(3.6,.09,.5,0,2.64,0);
        const c=document.createElement('canvas');c.width=768;c.height=384;const g=c.getContext('2d'),map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
        if(g){
            g.fillStyle='#efe9da';g.fillRect(0,0,768,384);
            pitJobs.forEach((j,i)=>{
                const x=i<3?30+i*245:152+(i-3)*245,y=i<3?14:200,im=new Image();
                g.fillStyle='#fff';g.fillRect(x,y,220,170);g.strokeStyle='#8c7c63';g.lineWidth=3;g.strokeRect(x,y,220,170);
                im.onload=()=>{if(alive){g.drawImage(im,x+32,y+7,156,156);map.needsUpdate=true;}};im.src=j.img;
            });
        }
        const face=new T.Mesh(new T.PlaneGeometry(3.1,1.55),new T.MeshStandardMaterial({map,roughness:.95}));face.position.set(0,1.65,.04);b.add(face);
        b.position.set(Q.board.x,floor(Q.board.x,Q.board.z),Q.board.z);b.rotation.y=Math.PI;root.add(b);
        boxes.push({x:Q.board.x,z:Q.board.z,hw:1.7,hd:.2,rot:0});
    }

    // ---------- окна и значки ----------
    if(!document.getElementById('pit-css')){
        const css=document.createElement('style');css.id='pit-css';css.textContent=`
.pit-window{border:0;border-radius:24px;background:#fbfaf3;padding:16px;max-width:min(94vw,470px);box-sizing:border-box;color:#24302a}
.pit-window::backdrop{background:#172d2399}
.pit-tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.pit-tiles button{position:relative;border:3px solid #d9dfd0;border-radius:18px;background:#fff;padding:6px 6px 4px;min-height:96px;font:800 17px/1.2 var(--ui-font,system-ui);color:#24302a;cursor:pointer}
.pit-tiles button:disabled{filter:grayscale(1);opacity:.5}
.pit-tiles button.on{border-color:#2f7a52}
.pit-tiles img{display:block;width:72px;height:72px;object-fit:contain;margin:0 auto}
.pit-tiles .coin,.pit-chip .coin{display:inline-block;width:18px;height:18px;margin:0 2px 0 0;vertical-align:-3px}
.pit-x{position:absolute;right:8px;top:8px;width:44px;height:44px;border:0;border-radius:50%;background:#e7ece2;font:700 24px/1 system-ui;color:#24302a}
.pit-head{height:40px}
.pit-chip{position:fixed;z-index:6;left:50%;top:calc(env(safe-area-inset-top,0px) + 74px);transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:5px 6px 5px 10px;border-radius:30px;background:#fbfaf3f2;box-shadow:0 3px 12px #0003;font:800 18px var(--ui-font,system-ui);color:#24302a}
.pit-chip[hidden]{display:none}.pit-chip img{width:36px;height:36px;object-fit:contain}
.pit-chip button{width:44px;height:44px;border:0;border-radius:50%;background:#e7ece2;font:700 22px/1 system-ui;color:#24302a}
.pit-dots{display:flex;gap:5px}.pit-dots i{width:15px;height:15px;border-radius:50%;background:#d5dacb}.pit-dots i.on{background:#2f7a52}
.pit-sort{display:grid;justify-items:center;gap:10px}
.pit-stone{height:150px;display:grid;place-items:center}.pit-stone img{transition:transform .18s}
.pit-bins{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;width:100%;align-items:end}
.pit-bins button{border:4px solid #8c7c63;border-top-width:0;border-radius:6px 6px 20px 20px;background:#d9cbb0;height:112px;display:grid;place-items:center;cursor:pointer}
.pit-bins button.yes{background:#9fd3a6}.pit-bins button.no{background:#e9a79a;animation:pitNo .3s}
@keyframes pitNo{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
.pit-need{display:grid;place-items:center;height:130px}.pit-need svg{width:120px;height:120px;color:#c65b3c}
.pit-parts button svg{width:78px;height:78px;color:#5d6668}
body:has(dialog[open]) .pit-chip{display:none}`;
        document.head.append(css);
    }
    const coin='<img class="coin" alt="" src="../ui/toys/coins.webp">';
    const win=document.createElement('dialog');win.className='pit-window';document.body.append(win);
    win.addEventListener('pointerdown',e=>e.stopPropagation());
    function openWindow(html){win.innerHTML='<button class="pit-x" aria-label="Закрити">✕</button><div class="pit-head"></div>'+html;win.querySelector('.pit-x').onclick=()=>win.close();if(!win.open)win.showModal();}
    const pins=[0,1].map(()=>{const b=document.createElement('button');b.type='button';b.hidden=true;document.body.append(b);return b;});
    const chip=document.createElement('div');chip.className='pit-chip';chip.hidden=true;document.body.append(chip);
    undo.push(()=>{if(win.open)win.close();win.remove();chip.remove();for(const b of pins)b.remove();});
    function pin(i,o,run){const b=pins[i];if(!o){b.hidden=true;return;}globalThis.WorldPins?.set(b,o);b.onclick=run;b.hidden=false;}
    let chipKey='';
    function showChip(img,dots,total){
        const key=img+dots+'/'+total;
        if(key===chipKey&&!chip.hidden)return;chipKey=key;chip.hidden=false;
        chip.innerHTML='<img alt="" src="'+img+'">'+(total?'<span class="pit-dots">'+Array.from({length:total},(_,i)=>'<i class="'+(i<dots?'on':'')+'"></i>').join('')+'</span>':'')+'<button aria-label="Закінчити роботу">✕</button>';
        chip.querySelector('button').onclick=()=>finish(false);
    }
    function reward(id){
        const paid=earth.earnDaily?.('pit_'+id,pitPay(id,own()))||0;
        if(paid>0){
            kit.notice?.('🪙 +'+paid,'Робота зроблена!');globalThis.BizLadder?.addSold?.(1);
            for(const [hz,t] of [[660,0],[880,.12],[1100,.24]])boom(hz,hz*1.01,.25,.05,{type:'triangle',delay:t});
        }
        return paid;
    }

    // ---------- работы ----------
    let job=null,broken=false,mend=0,beltPart=0;
    const stonesPic=pitJobs[4].img;
    function finish(ok){
        if(!job)return;
        const was=job;
        if(ok)reward(was.id);
        if(was.tubes&&!was.keep)for(const t of was.tubes)t.visible=false;
        job=null;chip.hidden=true;kit.guide?.(null);
        if(was.lent)back=1;
    }
    // Технику возвращаем, когда игрок вышел из неё.
    let back=0;
    function giveBack(dt){
        if(!back||!kit.tractor)return;
        if(kit.tractor.driving){back=1;return;}
        if((back-=dt)<=0)back=kit.tractor.returnEquipment()?0:1;
    }
    function begin(id){
        const tr=kit.tractor;
        if(id==='truck'||id==='dig'){
            if(back&&!tr.returnEquipment())return;
            back=0;
            const spots=id==='truck'?{tipper:{...Q.parking}}:{jcb:{...Q.jcb},tipper:{...Q.bucket}};
            if(id==='truck'&&!dumperModel||!tr?.pitEquipment(spots,id==='truck'?dumper(dumperModel):null)){kit.notice?.('🚜','Спершу спорожни свій ківш і кузов.');return;}
        }
        job={id,lent:id==='truck'||id==='dig',step:0,t:0};
        if(id==='truck'){job.logic=pitDriver({capacity:tipperSpec.capacity});if(diggers[0])diggers[0].t=0;}
        if(id==='dig')job.logic=pitDigger();
        if(id==='blast'){job.holes=pitHoles();job.tubes=charges();for(const t of job.tubes)t.visible=false;if(rubble)rubble.visible=false;}
        if(id==='sort')sorting();
    }
    function board(){
        const P=quarryPrices(site),mine=own(),coins=earth.family.coins||0;
        openWindow('<div class="pit-tiles">'+pitJobs.map(j=>'<button data-job="'+j.id+'" aria-label="'+j.label+'" title="'+j.label+'"'+(j.id==='fix'&&!broken?' disabled':'')+'><img alt="" src="'+j.img+'">+'+(earth.dailyPay?.('pit_'+j.id,pitPay(j.id,mine))??pitPay(j.id,mine))+' '+coin+'</button>').join('')+
            '<button data-own class="'+(mine?'on':'')+'" aria-label="'+(mine?'Кар’єр твій':'Купити частку кар’єру')+'"'+(mine||coins<P.land?' disabled':'')+'><img alt="" src="../ui/toys/medal.webp">'+(mine?'✓':'−'+P.land+' '+coin)+'</button></div>');
        if(mine)win.querySelector('[data-own]').style.cssText='filter:none;opacity:1';
        for(const b of win.querySelectorAll('[data-job]'))b.onclick=()=>{win.close();if(job)finish(false);begin(b.dataset.job);};
        win.querySelector('[data-own]').onclick=()=>{if(quarryDeed(earth,site)){boom(700,1400,.4,.06,{type:'triangle'});board();}};
    }
    // Рейс на самосвале.
    const rig={};
    function rigNow(){
        const s=kit.tractor.state.tipper;
        rig.x=s.x;rig.z=s.z;rig.yaw=s.yaw;rig.speed=kit.tractor.speed;rig.volume=kit.tractor.haul?.volume||0;
        rig.driving=kit.tractor.driving&&kit.tractor.machine==='tipper';
        rig.filling=rig.driving&&job.logic.stage==='load'&&rig.volume<tipperSpec.capacity*.98&&Math.hypot(s.x-Q.load.x,s.z-Q.load.z)<pitReach&&Math.abs(rig.speed)<.35;
        return rig;
    }
    function fillPlayer(){
        const s=rigNow(),k=-.92;
        if(!s.filling)return;
        kit.tractor.haul.load({x:s.x+Math.sin(s.yaw)*k,z:s.z+Math.cos(s.yaw)*k,y:1e4},tipperSpec.capacity/3+.01,1700);
        boom(130,55,.45,.15,{type:'noise'});
    }
    const truckPic=pitJobs[0].img;
    function truckJob(dt){
        const r=rigNow(),goal=job.logic.update(r,dt);
        showChip(truckPic,Math.round(r.volume/tipperSpec.capacity*3),3);
        if(goal.event==='tip'&&!kit.tractor.haul.busy&&r.volume>0){
            const mine=job;
            if(kit.tractor.haul.unload(r.speed,()=>{if(job===mine){job.logic.done();reward('truck');rawFill=Math.min(1.15,rawFill+.2);}}))job.tipping=2.8;
        }
        if(job.tipping>0){job.tipping-=dt;if(job.tipping<1.9&&(job.puff=(job.puff||0)-dt)<0){job.puff=.15;dust(r.x-Math.sin(r.yaw)*4.4,floor(r.x,r.z)+.7,r.z-Math.cos(r.yaw)*4.4,2,2,1.8,.6,.5);boom(170,45,.4,.09,{type:'noise'});}}
        if(goal.event==='weighed')boom(880,1320,.3,.05,{type:'triangle'});
        // Стрелки ведут по дороге, а не напрямик через обрыв: ближняя точка пути впереди машины.
        let x=goal.x,z=goal.z;
        if(goal.road){
            const line=pitRoute().find(l=>l.id===goal.road).line,n=pitLineNear(line,r.x,r.z),end=pitLineNear(line,goal.x,goal.z).s;
            if(n.off<16&&end-n.s>15){const a=pitLineAt(line,n.s+13);x=a.x;z=a.z;}
        }
        kit.guide?.({x,z},goal.event==='sit'?truckPic:goal.road==='down'?stonesPic:goal.road?'../ui/toys/map_pin.webp':stonesPic,.5);
    }
    function digJob(){
        const tr=kit.tractor,s=job.logic.update({carry:tr.driving?(tr.rear?.carry||0)+(tr.blade?.carry||0):null,bed:tr.haul?.volume||0});
        showChip(pitJobs[1].img,s.done?6:Math.min(5,Math.floor((s.dug+s.loaded)*3+.01)),6);
        if(!tr.driving){const j=tr.state.jcb;kit.guide?.({x:j.x,z:j.z},pitJobs[1].img,2.5);}
        else kit.guide?.(null);
        if(s.done)finish(true);
    }
    // Взрыв: красные палочки в лунках, пульт за бетонными блоками.
    let tubes=null;
    const box=new T.Group();{
        const paint=(c,r=.5)=>new T.MeshStandardMaterial({color:c,roughness:r}),[x,z]=Q.blast.box;
        const a=new T.Mesh(new T.BoxGeometry(.62,.34,.46),paint(0xc98a1c,.6)),b=new T.Mesh(new T.CylinderGeometry(.15,.15,.06,24),paint(0x1c1c1c)),c=new T.Mesh(new T.SphereGeometry(.12,24,12,0,Math.PI*2,0,Math.PI/2),paint(0xc31a10,.3));
        const t=new T.Mesh(new T.BoxGeometry(.9,.6,.6),new T.MeshStandardMaterial({map:texture('city/fun/wood.webp'),color:0x9a8268,roughness:.9}));
        t.position.y=.3;a.position.y=.77;b.position.y=.96;c.position.y=.98;
        for(const o of [t,a,b,c]){o.castShadow=o.receiveShadow=true;box.add(o);}
        box.position.set(x,floor(x,z),z);root.add(anchor(box));boxes.push({x,z,hw:.5,hd:.35,rot:0});
    }
    function charges(){
        if(tubes)return tubes;
        const red=new T.MeshStandardMaterial({color:0xa81a12,roughness:.6}),wire=new T.MeshStandardMaterial({color:0xd9a520,roughness:.6});
        return tubes=pitHoles().map(h=>{
            const g=new T.Group();
            for(const [x,z] of [[-.07,0],[.07,0],[0,.12]]){const c=new T.Mesh(new T.CylinderGeometry(.06,.06,.6,12),red);c.position.set(x,.32,z);c.castShadow=true;g.add(c);}
            const w=new T.Mesh(new T.TorusGeometry(.14,.018,8,20),wire);w.rotation.x=Math.PI/2;w.position.set(0,.36,.04);g.add(w);
            g.position.set(h.x,floor(h.x,h.z),h.z);root.add(anchor(g));return g;
        });
    }
    const [bx,bz]=Q.blast.box,flying=[];
    function explode(){
        const b=Q.blast;
        if(earth.pit?.cut(job.holes,true))earth.save();
        for(const t of job.tubes)t.visible=false;
        for(const h of job.holes)dust(h.x,floor(h.x,h.z)+1,h.z,mobile?5:9,6,4,2.2,.75);
        boom(75,24,2.4,.5,{type:'noise'});boom(58,26,1.6,.4,{type:'triangle'});boom(320,60,.5,.2,{type:'noise'});
        if(!rubble)return;
        rubble.visible=true;flying.length=0;
        for(let i=0;i<rubble.count;i++){
            const a=b.from+(b.to-b.from)*Math.random(),q=quarryPoint(a,36.5),e=quarryPoint(a,35.5-Math.random()*9);
            flying.push({x:q.x,z:q.z,y:floor(q.x,q.z)+1+Math.random()*4,ex:e.x,ez:e.z,t:0,time:.9+Math.random()*.9,h:1+Math.random()*4,s:.5+Math.random()*1.5,r:Math.random()*6});
        }
    }
    function fly(dt,settling=false){
        if(!rubble?.visible||!settling&&!flying.some(f=>f.t<1))return;
        flying.forEach((f,i)=>{
            f.t=Math.min(1,f.t+dt/f.time);const k=f.t,x=f.x+(f.ex-f.x)*k,z=f.z+(f.ez-f.z)*k;
            const y1=floor(f.ex,f.ez)-.05,y=f.y+(y1-f.y)*k*k+f.h*4*k*(1-k)*.6;
            dummy.position.set(x,y,z);dummy.rotation.set(f.r+k*7,f.r*2,k*5+f.r);dummy.scale.setScalar(f.s);dummy.updateMatrix();rubble.setMatrixAt(i,dummy.matrix);
        });
        rubble.instanceMatrix.needsUpdate=true;
    }
    function blastJob(dt,p){
        const total=job.holes.length;job.t+=dt;
        if(job.step<=total)showChip(pitJobs[2].img,Math.max(0,job.step-1),total);
        if(job.step===0){
            kit.guide?.({x:bx-1.1,z:bz},pitJobs[2].img,1.2);
            if(Math.hypot(p.x-bx,p.z-bz)<2.2){job.step=1;globalThis.walkCountryHelp?.('pick',1,{x:bx,z:bz});}
        }else if(job.step<=total){
            const h=job.holes[job.step-1];
            kit.guide?.({x:h.x,z:h.z},pitJobs[2].img,.6);
            if(Math.hypot(p.x-h.x,p.z-h.z)<1.9){job.tubes[job.step-1].visible=true;job.step++;globalThis.walkCountryHelp?.('pick',1,h);boom(500,760,.16,.05,{type:'triangle'});}
        }else if(job.step===total+1){
            kit.guide?.({x:bx-1.1,z:bz},pitJobs[2].img,1.2);
            const ready=Math.hypot(p.x-bx,p.z-bz)<3.2;
            showChip(pitJobs[2].img,total,total);
            pin(1,ready?{img:pitJobs[2].img,label:'Натиснути кнопку',at:{x:bx,y:box.position.y+1.9,z:bz}}:null,()=>{pin(1,null);job.step++;job.t=0;job.beeps=0;kit.guide?.(null);globalThis.walkCountryHelp?.('pick',1,job.holes[1]);});
        }else{
            // Сирена: три гудка — и взрыв.
            if(job.beeps<3&&job.t>job.beeps*.8){job.beeps++;boom(520,880,.55,.09,{type:'triangle'});}
            if(job.t>2.7&&!job.done){job.done=true;explode();}
            if(job.t>5.2){job.keep=false;finish(true);}
        }
    }
    // Стрелка: сломалась одна деталь, найти такую же.
    const parts=[
        '<svg viewBox="0 0 64 64" fill="currentColor"><path d="M27 4h10l1.6 7 6 2.5 6.2-3.8 7 7-3.8 6.2 2.5 6L63 30.600v6.800l-6.500 1.700-2.500 6 3.800 6.200-7 7-6.200-3.800-6 2.500L37 64H27l-1.600-7-6-2.500-6.200 3.800-7-7L10 45.100l-2.500-6L1 37.400v-6.800l6.500-1.700 2.500-6-3.800-6.200 7-7 6.200 3.800 6-2.500zM32 23a11 11 0 1 0 0 22 11 11 0 0 0 0-22z" fill-rule="evenodd"/></svg>',
        '<svg viewBox="0 0 64 64" fill="currentColor"><rect x="2" y="29" width="60" height="6" rx="3"/><rect x="10" y="17" width="44" height="30" rx="6"/><path d="M18 17v30M46 17v30" stroke="#fff" stroke-opacity=".45" stroke-width="3"/></svg>',
        '<svg viewBox="0 0 64 64" fill="currentColor"><path d="M20 2h24l10 12-10 12H20L10 14z"/><path d="M24 28h16v30l-8 5-8-5z"/><path d="M24 35l16 5M24 43l16 5M24 51l16 5" stroke="#fff" stroke-opacity=".5" stroke-width="3"/></svg>'
    ];
    function repair(){
        beltPart=Math.floor(Math.random()*3);
        const order=[0,1,2].sort(()=>Math.random()-.5);
        openWindow('<div class="pit-need" aria-label="Зламана деталь">'+parts[beltPart]+'</div><div class="pit-tiles pit-parts">'+order.map(i=>'<button data-part="'+i+'" aria-label="Деталь '+(i+1)+'">'+parts[i]+'</button>').join('')+'</div>');
        for(const b of win.querySelectorAll('[data-part]'))b.onclick=()=>{
            if(+b.dataset.part!==beltPart){boom(200,120,.3,.06,{type:'triangle'});b.disabled=true;return;}
            win.close();job??={id:'fix',step:1,t:0};job.id='fix';job.step=2;job.t=0;
            globalThis.walkCountryHelp?.('pick',2,{x:317,z:71});
        };
    }
    const beltSpot={x:317.6,z:76};
    function fixJob(dt,p){
        job.t+=dt;showChip(pitJobs[3].img,0,0);
        if(job.step<2){
            kit.guide?.(beltSpot,pitJobs[3].img,1.4);
            if(!job.asked&&Math.hypot(p.x-beltSpot.x,p.z-beltSpot.z)<2.4){job.asked=true;repair();}
            if(job.asked&&!win.open)job.asked=Math.hypot(p.x-beltSpot.x,p.z-beltSpot.z)<4;
        }else{
            if((job.clink=(job.clink||0)-dt)<0){job.clink=.55;boom(1500,1100,.09,.05,{type:'triangle'});}
            if(job.t>2.4){broken=false;mend=0;finish(true);}
        }
    }
    function sorting(){
        const list=pitStones(),size=[46,86,140],hole=[26,52,86];let n=0,good=0;
        const pic='icons/quarry/stone.webp';
        function show(){
            if(n>=list.length){win.close();if(job?.id==='sort')finish(good>=6);return;}
            openWindow('<div class="pit-sort"><span class="pit-dots">'+list.map((_,i)=>'<i class="'+(i<n?'on':'')+'"></i>').join('')+'</span><div class="pit-stone"><img alt="" src="'+pic+'" style="width:'+size[list[n]]+'px"></div><div class="pit-bins">'+
                hole.map((h,i)=>'<button data-bin="'+i+'" aria-label="Кошик '+(i+1)+'"><img alt="" src="'+pic+'" style="width:'+h+'px"></button>').join('')+'</div></div>');
            for(const b of win.querySelectorAll('[data-bin]'))b.onclick=()=>{
                const ok=+b.dataset.bin===list[n];
                b.classList.add(ok?'yes':'no');
                if(!ok){good-=.5;boom(200,120,.25,.05,{type:'triangle'});setTimeout(()=>b.classList.remove('no'),320);return;}
                good++;n++;boom(500+n*60,520+n*60,.14,.05,{type:'triangle'});
                for(const q of win.querySelectorAll('[data-bin]'))q.onclick=null;
                win.querySelector('.pit-stone img').style.transform='translateY(90px) scale(.5)';
                setTimeout(()=>{if(win.open&&job?.id==='sort')show();},230);
            };
        }
        show();win.onclose=()=>{
            // Браузер сообщает о закрытии с опозданием: это ещё про доску работ, а не про камешки.
            if(win.open)return;
            win.onclose=null;if(job?.id==='sort'&&n<list.length)finish(false);};
    }

    function settle(b){
        for(const {mesh,list,bases,offset} of supports){
            if(!list){
                const v=mesh.position;
                if(moved(b,v.x,v.z))v.y=floor(v.x,v.z)+offset;
                continue;
            }
            let dirty=false;
            list.forEach(([x,,z],i)=>{
                if(!moved(b,x,z))return;
                const y=floor(x,z);
                if(y===bases[i])return;
                mesh.instanceMatrix.array[i*16+13]+=y-bases[i];bases[i]=y;dirty=true;
            });
            if(dirty){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}
        }
        for(const geo of tracks){
            const pos=geo.attributes.position;
            let dirty=false;
            for(let i=0;i<pos.count;i++){
                const x=pos.getX(i),z=pos.getZ(i);
                if(moved(b,x,z)){pos.setY(i,floor(x,z)+.07);dirty=true;}
            }
            if(dirty){pos.needsUpdate=true;geo.computeVertexNormals();geo.computeBoundingSphere();}
        }
        for(const d of diggers)if(!d.yard)poseDigger(d,0);
        if(rubble?.visible)fly(0,true);
    }
    if(earth.pit)undo.push(earth.pit.onChange(settle));
    function recover(dt,p){
        const tr=kit.tractor,vehicle=tr?.driving;
        const q=rescue(dt,vehicle?tr.box:p,kit.pitIntent?.(),vehicle,point=>
            !movers.some(m=>m.on&&Math.hypot(point.x-m.x,point.z-m.z)<9)&&
            (vehicle?tr.fits(point.x,point.z,point.yaw):kit.collision?.free(point.x,point.z)));
        if(!q)return;
        if(vehicle)tr.put(q.x,q.z,q.yaw);
        else kit.pitReturn?.(q);
    }
    // ---------- кадр ----------
    CityParts.quarryMovers=movers;
    function update(dt,p,{minute=720,night=0}={}){
        if(!alive)return;
        clock+=dt;
        working=minute>=420&&minute<1140&&!(minute>=720&&minute<780);
        const yardGap=Math.hypot(p.x-Q.raw.x,p.z-Q.raw.z);
        plant.visible=yardGap<(mobile?85:140);
        // Дробилка, лента и бункер по очереди; сломанная лента стоит и дымит.
        line.state.lights=pools.visible=night>.35;
        if(!broken&&(mend+=dt)>210)broken=true;
        if(working&&!broken&&(step+=dt)>3.2&&feed>0){
            step=0;works.run(station);
            if(station===3)feed--;
            station=station%3+1;
        }
        if(works.busy&&station===1&&!broken&&step>.45)processed=Math.min(1,processed+dt*.052);
        out.scale.set(.6+processed*.4,processed,.6+processed*.4);
        stock.scale.y+=(stockFill-stock.scale.y)*Math.min(1,dt*2);
        recover(dt,p);
        works.update(dt);
        if(broken&&yardGap<45&&(broken===true||broken<clock)){broken=clock+.5;dust(315.6,floor(315,71)+5.2,71,1,.9,.4,1.1,.4);}
        if(working&&!broken&&yardGap<40&&Math.random()<dt*1.6)dust(322,floor(322,71)+3.6,71,1,1.3,1.5,.5,.28);
        raw.scale.y+=(rawFill-raw.scale.y)*Math.min(1,dt*2);
        for(const d of diggers)dig(d,dt,p);
        digWall(dt,p);
        drive(dt,p);driftDust(dt);fly(dt);giveBack(dt);
        if(job){
            ({truck:truckJob,dig:digJob,blast:blastJob,fix:fixJob,sort(){}})[job.id](dt,p);
            // Ушёл далеко — работа отменяется, техника возвращается.
            if(job&&!kit.tractor?.driving&&Math.min(yardGap,Math.hypot(p.x-Q.pit.x,p.z-Q.pit.z)-30)>70)finish(false);
        }
        const foot=!kit.tractor?.driving,busy=job&&job.id!=='sort';
        const near=foot&&!busy&&Math.hypot(p.x-Q.board.x,p.z-Q.board.z)<24&&night<.7;
        pin(0,near?{img:pitJobs[0].img,label:'Робота в кар’єрі',at:{x:Q.board.x,y:floor(Q.board.x,Q.board.z)+3.3,z:Q.board.z}}:null,board);
        if(!(job?.id==='blast')){
            const b=foot&&!busy&&broken&&Math.hypot(p.x-beltSpot.x,p.z-beltSpot.z)<9;
            pin(1,b?{img:pitJobs[3].img,label:'Полагодити стрічку',at:{x:315.6,y:floor(315,71)+3.4,z:72}}:null,()=>{begin('fix');});
        }
    }
    return {update,obstacles:boxes,
        dispose(){
            alive=false;if(job)finish(false);
            kit.tractor?.returnEquipment?.();CityParts.quarryMovers=null;
            for(const f of undo)f();
        },
        // для проверки
        test:{truck,diggers,hoe,out,stock,poseHoe,begin,board,finish,explode,get job(){return job;},set broken(v){broken=v;},get broken(){return broken;}}};
});
