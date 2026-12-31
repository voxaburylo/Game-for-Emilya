'use strict';

// Школа в городе «Центр». Само здание — обычный дом города (city.js, стиль 'school'),
// его можно двигать в режиме разработчика. Здесь:
//  • школьный двор у входа: флагшток с флагом школы и табличка с расписанием;
//  • класс внутри (свой маленький 3D-вид в окне): парты, доска, учитель;
//  • уроки для игрока: 6 предметов, 5 заданий картинками (school-lessons.js), звёзды и опыт навыков (skills.js);
//  • дети семьи (family.js) ходят в школу раз в день, получают оценки и домашку,
//    с которой помогает родитель. Всё, что случилось, уходит событием 'riverside:school'
//    в «мини-мозг» ребёнка.
// Мебель класса — Poly Haven (CC0): SchoolDesk_01, SchoolChair_01, standing_chalkboard_01 и др.
// Задания уроков — school-lessons.js.
function createSchool(THREE,{root,ground,surface,mobile,find}){
    const L=SchoolLessons;
    const KEY='riverside.walk.school.v1';
    const CLASS_MS=3*60e3,LESSON_COOLDOWN=4*60e3;
    let data={kids:{},player:{grades:[],next:{}}};
    try{const s=JSON.parse(localStorage.getItem(KEY)||'null');if(s&&s.kids&&s.player)data=s;}catch{}
    const save=(id)=>{if(id){
        const r=data.kids[id];r.stamp=Math.max(Date.now(),(r.stamp||0)+1);
        family()?.saveSchool?.(id,r);
    }
    try{localStorage.setItem(KEY,JSON.stringify(data));}catch{}};
    const today=()=>{const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();};
    const say=t=>{const h=document.getElementById('hint');if(h){h.textContent=t;h.hidden=!t;clearTimeout(say.t);say.t=setTimeout(()=>{if(h.textContent===(globalThis.ukTr||String)(t))h.hidden=true;},6000);}};
    const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const rot=(dx,dz,r)=>[dx*Math.cos(r)+dz*Math.sin(r),-dx*Math.sin(r)+dz*Math.cos(r)];
    const fire=(name,detail)=>{try{window.dispatchEvent(new CustomEvent(name,{detail}));}catch{}};
    const addXp=(subject,amount)=>{
        if(!(amount>0))return;
        const S=L.byId[subject],each=Math.max(1,Math.round(amount/S.skills.length));
        for(const id of S.skills)try{globalThis.Skills?.addXp?.(id,each);}catch(e){console.warn('school xp',e);}
    };

    // ---------- the yard: a flagpole with the school flag and a timetable sign ----------
    const yard=new THREE.Group();yard.name='school-yard';root.add(yard);
    const lam=o=>new THREE.MeshLambertMaterial(o);
    const texLoader=new THREE.TextureLoader();
    function canvasTex(w,h,draw){
        const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
    }
    const flagTex=canvasTex(256,160,(g,w,h)=>{
        g.fillStyle='#2f6f4f';g.fillRect(0,0,w,h);g.fillStyle='#f4efe0';g.fillRect(0,h*.78,w,h*.22);
        // An open book: the school's sign.
        g.fillStyle='#fffaf0';g.beginPath();g.moveTo(128,60);g.quadraticCurveTo(96,44,66,52);g.lineTo(66,104);g.quadraticCurveTo(96,96,128,112);
        g.quadraticCurveTo(160,96,190,104);g.lineTo(190,52);g.quadraticCurveTo(160,44,128,60);g.fill();
        g.strokeStyle='#2f6f4f';g.lineWidth=3;g.beginPath();g.moveTo(128,60);g.lineTo(128,112);g.stroke();
        g.fillStyle='#2f6f4f';g.font='700 22px system-ui,sans-serif';g.textAlign='center';g.fillText('ШКОЛА',128,h-10);
    });
    const signTex=canvasTex(512,320,(g,w,h)=>{
        WalkSigns.board(g,'school','Школа',['Уроки каждый день','Детям раз в день','Взрослым тоже можно']);
    });
    const iron=lam({color:0x8e9396}),wood=lam({color:0x6b4a30});
    let flag=null,flagGeo=null,obstacles=[],spot=null,item=null;
    function relayout(){
        for(const c of [...yard.children]){yard.remove(c);c.traverse?.(o=>{if(o.isMesh&&o.geometry!==flagGeo)o.geometry.dispose();});}
        obstacles=[];spot=null;flag=null;
        const f=find?.();item=f?.item||null;
        if(!item)return;
        const fz=item.d/2,place=(lx,lz)=>{const [dx,dz]=rot(lx,lz,item.r);return [item.x+dx,item.z+dz];};
        // The flagpole stands at the front corner, the sign beside the door.
        {
            const [x,z]=place(-item.w/2+1.2,fz+1.6),y=surface(x,z);
            const g=new THREE.Group();g.position.set(x,y,z);g.rotation.y=item.r;yard.add(g);
            const pole=new THREE.Mesh(new THREE.CylinderGeometry(.05,.07,7.5,8),iron);pole.position.y=3.75;
            const knob=new THREE.Mesh(new THREE.SphereGeometry(.1,10,8),lam({color:0xd4b04a}));knob.position.y=7.55;
            const base=new THREE.Mesh(new THREE.CylinderGeometry(.35,.4,.25,14),lam({color:0x9a9890}));base.position.y=.12;
            flagGeo=flagGeo||new THREE.PlaneGeometry(1.6,1,16,4);
            flag=new THREE.Mesh(flagGeo.clone(),new THREE.MeshLambertMaterial({map:flagTex,side:THREE.DoubleSide}));
            flag.geometry.translate(.8,0,0);flag.position.set(.06,6.8,0);flag.userData.rest=flag.geometry.attributes.position.array.slice();
            [pole,knob,base,flag].forEach(m=>{m.castShadow=true;g.add(m);});
            obstacles.push({x,z,r:.4});
        }
        {
            const [x,z]=place(3.2,fz+1.2),y=surface(x,z);
            const g=new THREE.Group();g.position.set(x,y,z);g.rotation.y=item.r;yard.add(g);
            for(const s of [-1,1]){const leg=new THREE.Mesh(new THREE.BoxGeometry(.08,1.6,.08),wood);leg.position.set(s*.62,.8,0);g.add(leg);}
            const face=lam({map:signTex});
            const board=new THREE.Mesh(new THREE.BoxGeometry(1.4,.88,.05),[wood,wood,wood,wood,face,wood]);board.position.y=1.35;board.castShadow=true;g.add(board);
            obstacles.push({x,z,hw:.75,hd:.15,rot:item.r});
        }
        // Where children stand when they arrive (just outside the door).
        const [sx,sz]=place(0,fz+1.4);spot={x:sx,z:sz};
    }
    let time=0;
    function waveFlag(dt){
        if(!flag)return;time+=dt;
        const pos=flag.geometry.attributes.position,a=pos.array,rest=flag.userData.rest;
        for(let i=0;i<a.length;i+=3){const u=rest[i];a[i+2]=Math.sin(u*3.2-time*4.2)*.12*u+Math.sin(u*7-time*6.1)*.025*u;}
        pos.needsUpdate=true;
    }

    // ---------- the classroom: its own small 3D view in the school window ----------
    const gltfLoader=THREE.GLTFLoader?new THREE.GLTFLoader():null;
    const modelCache=new Map();
    function model(id){
        if(!modelCache.has(id))modelCache.set(id,new Promise(ok=>{
            if(!gltfLoader)return ok(null);
            gltfLoader.load('furniture/'+id+'/'+id+'.glb',g=>{
                const s=g.scene,b=new THREE.Box3().setFromObject(s),c=b.getCenter(new THREE.Vector3());
                s.position.set(-c.x,-b.min.y,-c.z);const w=new THREE.Group();w.add(s);
                w.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});ok(w);
            },undefined,()=>ok(null));
        }));
        return modelCache.get(id);
    }
    let teacherLoad=null;
    function teacher(){
        if(!teacherLoad)teacherLoad=(typeof loadForestActor==='function'?loadForestActor('resident',1.78,'mark',null,{savedFace:false,portraitKey:'school-teacher'}):Promise.reject()).catch(()=>null);
        return teacherLoad;
    }
    const tex=(url,rx,ry)=>{const t=texLoader.load(url);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx,ry);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;};
    let boardCanvas=null,boardTex=null;
    function writeBoard(title,lines=[]){
        if(!boardCanvas){boardCanvas=document.createElement('canvas');boardCanvas.width=1024;boardCanvas.height=440;}
        const g=boardCanvas.getContext('2d'),w=1024,h=440;
        g.fillStyle='#2c4a3c';g.fillRect(0,0,w,h);
        for(let i=0;i<500;i++){g.fillStyle=`rgba(255,255,255,${Math.random()*.035})`;g.fillRect(Math.random()*w,Math.random()*h,40+Math.random()*90,2+Math.random()*6);}
        g.fillStyle='#f4f1e6';g.textAlign='center';g.textBaseline='middle';
        g.font='700 64px "Comic Sans MS","Segoe Print",cursive';g.fillText(title,w/2,80);
        g.font='600 44px "Comic Sans MS","Segoe Print",cursive';
        const wrap=(t,max)=>{const out=[];let line='';for(const word of String(t).split(' ')){const tryL=line?line+' '+word:word;if(g.measureText(tryL).width>max&&line){out.push(line);line=word;}else line=tryL;}if(line)out.push(line);return out;};
        let y=190;for(const t of lines)for(const l of wrap(t,w-120)){if(y>h-30)break;g.fillText(l,w/2,y);y+=60;}
        if(boardTex)boardTex.needsUpdate=true;
    }
    let view=null;   // {renderer,scene,camera,mixerActor,...}
    function openView(){
        // Холст каждый раз новый: у старого после закрытия потерян 3D-контекст,
        // и второй вход в класс показывал белый экран.
        const canvas=freshCanvas();
        const renderer=new THREE.WebGLRenderer({canvas,antialias:!mobile,powerPreference:'low-power'});
        enableLegacySkinning(THREE,renderer);
        renderer.setPixelRatio(Math.min(devicePixelRatio||1,mobile?1.5:2));
        renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
        renderer.shadowMap.enabled=!mobile;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
        const scene=new THREE.Scene();scene.background=new THREE.Color(0xe9e4d8);
        const camera=new THREE.PerspectiveCamera(mobile?62:55,1,.05,40);
        const W=9.4,D=7.6,H=3.3;
        const std=o=>new THREE.MeshStandardMaterial({roughness:.9,metalness:0,...o});
        // Мягкая тень в углах, запечённая в цвет вершин: k — сила у левого-правого, нижнего и верхнего края.
        const shaded=(w,h,{side=.26,low=0,high=0,reach=.34}={})=>{
            const g=new THREE.PlaneGeometry(w,h,Math.ceil(w*2.5),Math.ceil(h*3.4)),p=g.attributes.position,c=[];
            const edge=(d,k)=>1-k*Math.exp(-d/reach);
            for(let i=0;i<p.count;i++){const v=edge(w/2-Math.abs(p.getX(i)),side)*edge(p.getY(i)+h/2,low)*edge(h/2-p.getY(i),high);c.push(v,v,v);}
            g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));return g;
        };
        // Floor, walls, ceiling: the same Poly Haven photo textures as the houses.
        const floor=new THREE.Mesh(shaded(W,D,{side:.4,low:.3,high:.4}),std({map:tex('decor/oak_wood_planks.jpg',W/2.2,D/2.2),vertexColors:true,roughness:.62}));
        floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
        const wallTex=tex('decor/beige_wall_001.jpg',W/2.4,H/2.4),wallMat=std({map:wallTex,vertexColors:true,color:new THREE.Color(1.22,1.2,1.16)});
        const panelMat=std({map:tex('decor/blue_painted_planks.jpg',W/2,.5),color:new THREE.Color(1.5,1.62,1.55),vertexColors:true});
        const ceil=new THREE.Mesh(shaded(W,D,{side:.2,low:.2,high:.2,reach:.5}),std({color:0xfffdf8,vertexColors:true}));ceil.rotation.x=Math.PI/2;ceil.position.y=H;scene.add(ceil);
        const walls=[[0,-D/2,0,W],[0,D/2,Math.PI,W],[-W/2,0,Math.PI/2,D],[W/2,0,-Math.PI/2,D]];
        for(const [x,z,ry,len] of walls){
            const m=new THREE.Mesh(shaded(len,H,{high:.16}),wallMat);m.position.set(x,H/2,z);m.rotation.y=ry;m.receiveShadow=true;scene.add(m);
            const p=new THREE.Mesh(shaded(len,1,{low:.4,reach:.25}),panelMat);p.position.set(x,.5,z);p.rotation.y=ry;p.translateZ(.012);scene.add(p);
            const rail=new THREE.Mesh(new THREE.BoxGeometry(len,.06,.04),std({color:0xf2efe6}));rail.position.set(x,1.02,z);rail.rotation.y=ry;rail.translateZ(.02);scene.add(rail);
        }
        // Windows on the right wall: bright daylight behind the frames.
        const glass=new THREE.MeshBasicMaterial({map:canvasTex(128,136,(g,w,h)=>{
            // За окном небо, облака и зелень не в фокусе.
            const sky=g.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#a9cdeb');sky.addColorStop(.6,'#eaf4fa');g.fillStyle=sky;g.fillRect(0,0,w,h);
            const blob=(x,y,r,c)=>{const f=g.createRadialGradient(x,y,0,x,y,r);f.addColorStop(0,`rgba(${c},.9)`);f.addColorStop(1,`rgba(${c},0)`);g.fillStyle=f;g.fillRect(0,0,w,h);};
            for(const [x,y,r] of [[30,34,26],[52,30,20],[98,48,24]])blob(x,y,r,'255,255,255');
            for(const [x,y,r,c] of [[10,112,38,'120,160,98'],[52,120,34,'142,176,110'],[92,108,40,'108,150,92'],[124,118,34,'150,182,118'],[70,136,46,'126,164,96']])blob(x,y,r,c);
        })}),frame=std({color:0xffffff,roughness:.6});
        for(const z of [-2.2,0,2.2]){
            const win=new THREE.Mesh(new THREE.PlaneGeometry(1.5,1.6),glass);win.position.set(W/2-.01,1.95,z);win.rotation.y=-Math.PI/2;scene.add(win);
            for(const [w,h,dy,dz] of [[1.62,.07,.8,0],[1.62,.07,-.8,0],[.07,1.6,0,.78],[.07,1.6,0,-.78],[.05,1.6,0,0],[1.62,.05,.25,0]]){
                const f=new THREE.Mesh(new THREE.BoxGeometry(.06,h,w),frame);f.position.set(W/2-.03,1.95+dy,z+dz);if(w<.1){f.scale.set(1,1,1);f.geometry=new THREE.BoxGeometry(.06,h,.07);f.position.z=z+dz;}scene.add(f);
            }
            const sill=new THREE.Mesh(new THREE.BoxGeometry(.22,.05,1.7),frame);sill.position.set(W/2-.1,1.12,z);scene.add(sill);
        }
        // The big wall board with the lesson written in chalk.
        writeBoard('Вітаємо!',['Вибери урок унизу']);
        boardTex=new THREE.CanvasTexture(boardCanvas);boardTex.colorSpace=THREE.SRGBColorSpace;boardTex.anisotropy=8;
        const bw=4.2,bh=bw*440/1024;
        const board=new THREE.Mesh(new THREE.PlaneGeometry(bw,bh),std({map:boardTex,roughness:.95}));board.position.set(0,1.75,-D/2+.046);scene.add(board);   // впереди рейки панели: на одной глубине они мерцали
        const bframe=std({color:0x7a5536,roughness:.7});
        for(const [w,h,x,y] of [[bw+.16,.08,0,1.75+bh/2+.04],[bw+.16,.08,0,1.75-bh/2-.04],[.08,bh,bw/2+.04,1.75],[.08,bh,-bw/2-.04,1.75]]){
            const f=new THREE.Mesh(new THREE.BoxGeometry(w,h,.05),bframe);f.position.set(x,y,-D/2+.04);scene.add(f);
        }
        const tray=new THREE.Mesh(new THREE.BoxGeometry(bw,.04,.1),bframe);tray.position.set(0,1.75-bh/2-.07,-D/2+.08);scene.add(tray);
        // Light: soft daylight from the windows and two ceiling lamps.
        scene.add(new THREE.HemisphereLight(0xfff8ec,0xcdbb9e,1.75));
        const sun=new THREE.DirectionalLight(0xfff1dc,2.2);sun.position.set(9,6,1);sun.target.position.set(-1,0,0);scene.add(sun,sun.target);
        sun.castShadow=!mobile;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-6,right:6,top:5,bottom:-5,near:1,far:20});sun.shadow.bias=-.0005;
        // The lamps' light starts below their shades: right under the ceiling it burned a white spot there.
        for(const x of [-2.1,2.1]){const p=new THREE.PointLight(0xffeed2,6,9,1.6);p.position.set(x,H-1.25,-1.1);scene.add(p);}
        const mine=view={renderer,scene,camera,actor:null,yaw:0,alive:true,canvas};
        // Furniture (Poly Haven, CC0).
        const put=async(id,x,z,ry=0,s=1)=>{const m=await model(id);if(!m||!mine.alive)return null;const c=m.clone(true);c.position.set(x,0,z);c.rotation.y=ry;c.scale.setScalar(s);scene.add(c);return c;};
        // Матовое стекло включённой лампы светится само; тёмный металл на фото остаётся тёмным.
        const lit=c=>c.traverse(o=>{if(o.isMesh&&o.material?.map){o.castShadow=false;o.material=o.material.clone();o.material.emissive=new THREE.Color(0xffe2b0);o.material.emissiveMap=o.material.map;o.material.emissiveIntensity=.8;}});
        const rows=[-.6,1.05,2.7],cols=[-2.6,0,2.6];
        const jobs=[];
        for(const z of rows)for(const x of cols){jobs.push(put('SchoolDesk_01',x,z,Math.PI),put('SchoolChair_01',x,z+.55,Math.PI));}
        jobs.push(put('WoodenTable_01',-2.7,-2.45,0),put('SchoolChair_01',-2.7,-3.15,0),put('standing_chalkboard_01',3.35,-2.6,-.5),
            put('wooden_bookshelf_worn',-W/2+.35,1.6,Math.PI/2),put('wall_clock',0,-D/2+.06,0).then(c=>{if(c)c.position.y=2.95;}),
            ...[-2.1,2.1].map(x=>put('modern_ceiling_lamp_01',x,-1.2).then(c=>{if(c){const h=new THREE.Box3().setFromObject(c).getSize(new THREE.Vector3()).y;c.position.y=H-h;lit(c);}})));
        // Плакаты, книги, тетради, цветы (school-decor.js).
        globalThis.dressClassroom?.(THREE,scene,{W,D,H,rows,cols,mobile,tex});
        // Одноклассники за партами (venue-crew.js): тянут руку, радуются, машут в ответ.
        if(globalThis.VenueCrew?.classroom)view.crew=VenueCrew.classroom(THREE,{scene,mobile});
        teacher().then(a=>{if(!a||!mine.alive)return;a.body.position.set(-1.3,0,-2.75);a.body.rotation.y=Math.PI+.35;scene.add(a.body);mine.actor=a;mine.crew?.attachTeacher(a);});
        Promise.all(jobs).catch(()=>{});
        return view;
    }
    function closeView(){
        if(!view)return;view.alive=false;
        if(view.actor)view.scene.remove(view.actor.body);
        view.crew?.dispose();
        view.scene.traverse(o=>{if(o.isMesh&&!o.isSkinnedMesh&&o.geometry&&!o.userData.keep){/* models are shared clones: geometry kept in cache */}});
        view.renderer.dispose();view.renderer.forceContextLoss?.();view=null;
    }
    let last=0;
    function frame(mine,t){
        if(view!==mine)return;requestAnimationFrame(t=>frame(mine,t));
        const dt=Math.min(.05,(t-last)/1000||0);last=t;
        const c=view.canvas,w=c.clientWidth|0,h=c.clientHeight|0;
        if(w&&h&&(c.width!==Math.floor(w*view.renderer.getPixelRatio())||c.height!==Math.floor(h*view.renderer.getPixelRatio()))){view.renderer.setSize(w,h,false);view.camera.aspect=w/h;view.camera.updateProjectionMatrix();}
        const sway=Math.sin(t/4000)*.05+view.yaw;
        const portrait=h>w;
        const fov=portrait?74:mobile?62:55;if(view.camera.fov!==fov){view.camera.fov=fov;view.camera.updateProjectionMatrix();}
        view.camera.position.set(Math.sin(sway)*1.2,portrait?1.6:1.6,portrait?3.5:3.3);
        view.camera.lookAt(Math.sin(sway)*.4-0.2,portrait?1.05:1.35,-3.6);
        if(view.crew)view.crew.update(dt,!!quiz&&!quiz.locked);
        else if(view.actor)view.actor.play('idle',24,dt);
        view.renderer.render(view.scene,view.camera);
    }

    // ---------- the school window ----------
    const pic=(id,cls='')=>`<img class="sc-pic ${cls}" src="icons/pics/${id}.webp" alt="">`;
    const css=document.createElement('style');css.textContent=`
#school{border:0;padding:0;margin:0;width:100vw;height:100dvh;max-width:none;max-height:none;background:#1c2a22;color:var(--ui-ink,#22362b);overflow:hidden}
#school::backdrop{background:#120d08}
#school .sc-view{position:absolute;inset:0;width:100%;height:100%;display:block}
#school .sc-top{position:absolute;top:max(10px,env(safe-area-inset-top));left:12px;right:12px;display:flex;gap:8px;align-items:center}
#school .sc-top h2{margin:0;flex:1;font-size:18px;color:#fff;text-shadow:0 1px 4px #000a}
#school .sc-sheet{position:absolute;left:50%;transform:translateX(-50%);bottom:max(10px,env(safe-area-inset-bottom));width:min(560px,96vw);max-height:56dvh;overflow:auto;
 background:var(--ui-paper,#fffbf2);border-radius:18px;box-shadow:0 6px 24px #0006;padding:12px 14px 14px}
#school .sc-tabs{display:flex;gap:6px;margin-bottom:10px}
#school .sc-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
#school .sc-top [data-exit]{padding:4px 10px;min-height:48px}
#school .sc-pic{display:block;width:40px;height:40px;object-fit:contain}
#school .sc-subj{display:flex;flex-direction:column;align-items:center;gap:2px;padding:10px 6px;min-height:84px;text-align:center}
#school .sc-subj b{font-size:26px;line-height:1}#school .sc-subj small{font-weight:700;font-size:13px;color:var(--ui-muted,#5d6f62)}
#school .sc-subj[disabled]{opacity:.55}
#school .sc-q{font-size:16px;font-weight:700;margin:2px 0 8px;text-align:center;color:var(--ui-muted,#5d6f62)}
#school .sc-show{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;align-items:center;min-height:84px;margin:4px 0 12px}
#school .sc-heap{display:flex;flex-wrap:wrap;justify-content:center;gap:4px;max-width:190px}
#school .sc-heap.box{background:#f1e4c8;border:2px solid #c69b62;border-radius:14px;padding:6px;max-width:110px}
#school .sc-heap .sc-pic{width:42px;height:42px}#school .sc-heap.one .sc-pic{width:84px;height:84px}
#school .sc-heap span{position:relative}#school .sc-heap .gone{opacity:.38}
#school .sc-heap .gone::after{content:'';position:absolute;inset:0;background:linear-gradient(to top right,transparent 45%,#c2452d 45% 55%,transparent 55%)}
#school .sc-sign{font-size:38px;font-weight:900;line-height:1;color:var(--ui-primary,#2f7a52)}
#school .sc-letter{font-size:64px;font-weight:900;line-height:1;letter-spacing:.02em}
#school .sc-opts{display:grid;grid-template-columns:repeat(var(--n,3),1fr);gap:8px}
#school .sc-opts .ui-btn{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:92px;padding:6px 4px;font-size:17px}
#school .sc-opts .sc-pic{width:60px;height:60px}#school .sc-opts .num{font-size:34px;font-weight:900;line-height:1}
#school .sc-opts u{text-decoration:none;color:#c2452d}
#school .sc-dots{display:flex;flex-wrap:wrap;gap:3px;justify-content:center;max-width:62px}#school .sc-dots i{width:8px;height:8px;border-radius:50%;background:var(--ui-gold,#e8a92e)}
#school .sc-notes{display:flex;align-items:flex-end;justify-content:space-evenly;gap:6px;background:repeating-linear-gradient(transparent 0 11px,#a4b8a75c 11px 12px);margin-bottom:8px}
#school .sc-notes b{display:flex;align-items:center;background:#fff9e8;border-radius:15px;padding:2px 9px;font-size:18px}
#school .sc-notes img{width:30px;height:30px}
#school .sc-amount{display:grid;justify-items:center;gap:5px}
#school .sc-lit{outline:4px solid var(--ui-gold,#e8a92e);transform:scale(1.05)}
#school .sc-ok{background:#d9f0de!important;border-color:#2f7a52!important}#school .sc-bad{opacity:.45}
#school .sc-bar{position:relative;height:34px;border-radius:17px;background:#e7e2d2;overflow:hidden;margin:6px 0 12px}
#school .sc-zone{position:absolute;top:0;bottom:0;background:#8fd19e}
#school .sc-ball{position:absolute;top:3px;width:28px;height:28px;margin-left:-14px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#fff,#ddd 40%,#333 42%,#fff 46%);box-shadow:0 1px 3px #0005}
#school .sc-prog{display:flex;gap:4px;justify-content:center;margin-bottom:6px}#school .sc-prog i{width:10px;height:10px;border-radius:50%;background:#e2dccb}
#school .sc-prog i.ok{background:#2f7a52}#school .sc-prog i.bad{background:#d8b98a}
#school .sc-stars{display:flex;justify-content:center;gap:6px;margin:4px 0 8px}#school .sc-stars .sc-pic{width:46px;height:46px}
#school .sc-stars .off{filter:grayscale(1);opacity:.28}
#school .sc-face{width:88px;height:88px;margin:0 auto}
#school .sc-gain{display:flex;gap:8px;justify-content:center;align-items:center;font-weight:800;margin:0 0 10px}#school .sc-gain img{width:38px;height:38px;object-fit:contain}
#school .sc-kid{border:1px solid var(--ui-line,#e2dccb);border-radius:14px;padding:10px 12px;margin-bottom:8px;background:#fff}
#school .sc-kid h3{margin:0 0 4px;font-size:16px}#school .sc-kid p{margin:2px 0 8px;font-size:14px;color:var(--ui-muted,#5d6f62)}
#school .sc-marks{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px}
#school .sc-mark{display:inline-flex;gap:3px;align-items:center;padding:2px 8px;border-radius:999px;background:var(--ui-paper-2,#f3efe2);font-size:13px;font-weight:700}
#school .sc-mark.g5{background:#d9f0de}
#school .sc-kid h3{display:flex;align-items:center;gap:8px}#school .sc-kid h3 .sc-pic{width:46px;height:46px}
#school .sc-plan{display:flex;gap:10px;font-size:30px;margin:4px 0 8px;align-items:center}
#school .sc-row .sc-pic{width:44px;height:44px}#school .sc-row .ui-btn{display:flex;align-items:center;gap:8px;font-size:17px;padding:6px 14px}
#school .sc-heroes{display:flex;gap:10px;justify-content:center;margin:6px 0}#school .sc-heroes img{width:64px;height:64px;border-radius:50%;object-fit:cover}
#school .sc-row{display:flex;gap:8px;flex-wrap:wrap}
#school p.sc-note{font-size:14px;color:var(--ui-muted,#5d6f62);margin:4px 0 8px}`;
    document.head.append(css);
    const dlg=document.createElement('dialog');dlg.id='school';dlg.setAttribute('aria-label','Школа');
    dlg.innerHTML=`<canvas class="sc-view"></canvas><div class="sc-top"><h2>🏫 Школа</h2><button type="button" class="ui-btn" data-exit aria-label="Выйти">${pic('door')}</button></div><section class="sc-sheet"></section>`;
    document.body.append(dlg);
    const sheet=dlg.querySelector('.sc-sheet');
    let onLeave=null,tab='lesson',quiz=null;
    function close(){
        stopSport();quiz=null;
        if(dlg.open)dlg.close();closeView();
        const f=onLeave;onLeave=null;f?.();
    }
    dlg.querySelector('[data-exit]').onclick=close;
    // Нажатие на ученика или учителя в классе: помашут и покажут картинку.
    function freshCanvas(){
        const old=dlg.querySelector('.sc-view'),canvas=document.createElement('canvas');
        canvas.className='sc-view';
        canvas.addEventListener('pointerup',e=>{
            if(!view?.crew)return;
            const r=canvas.getBoundingClientRect();
            view.crew.tap({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},view.camera);
        });
        old.replaceWith(canvas);
        return canvas;
    }
    dlg.addEventListener('cancel',e=>{e.preventDefault();close();});

    // ---------- children (family.js) ----------
    const family=()=>typeof Family!=='undefined'?Family:null;
    function kids(){
        try{return (family()?.kids?.()||[]).filter(k=>k&&k.id!=null);}catch(e){console.warn('school kids',e);return [];}
    }
    const schoolAge=k=>k.stage==='child'||k.stage==='teen';
    const kidRec=id=>data.kids[id]||(data.kids[id]={grades:[],hw:null,day:'',state:'home',until:0});
    const likes=(k,subject)=>{const l=k.likes;if(!l)return 0;if(Array.isArray(l))return l.some(x=>String(x?.id??x).includes(subject))?1:0;return (+l[subject]||0)>0?1:0;};
    // Today's three subjects (they change every day).
    function daySubjects(){
        const n=Math.floor(Date.now()/864e5),ids=L.subjects.map(s=>s.id);
        return [ids[n%6],ids[(n+2)%6],ids[(n+4)%6]];
    }
    function sendToSchool(k){
        const r=kidRec(k.id);if(!schoolAge(k)||k.busy||r.state!=='home'||r.day===today()||!spot)return;
        let sent=false;
        try{sent=family()?.sendKid?.(k.id,{x:spot.x,z:spot.z,label:'school'})===true;}catch(e){console.warn('sendKid',e);}
        // Only the parent who looks after the children right now can send them (family.js).
        if(!sent){say(`${k.name} зараз з іншим з батьків. Попросіть відвести дитину до школи.`);return;}
        r.day=today();r.state='going';r.until=Date.now()+90e3;save(k.id);
        say(`🎒 ${k.name} йде до школи.`);if(dlg.open)render();
    }
    window.addEventListener('riverside:kid-arrived',e=>{
        const d=e.detail||{};if(d.label!=='school')return;
        const r=data.kids[d.childId];if(!r||r.state!=='going')return;
        r.state='class';r.until=Date.now()+CLASS_MS;save(d.childId);if(dlg.open)render();
    });
    function finishDay(k,r){
        const marks=[];
        for(const s of daySubjects()){
            const hw=r.hw&&r.hw.subject===s&&r.hw.done;
            let g=3+(Math.random()<.45?1:0)+(Math.random()<.15?-1:0)+likes(k,s)*(Math.random()<.6?1:0)+(hw?1:0);
            g=Math.max(2,Math.min(5,g));
            marks.push({s,g});r.grades.push({s,g,t:Date.now()});
            fire('riverside:school',{childId:k.id,subject:s,grade:g,homeworkDone:!!hw});
        }
        r.grades=r.grades.slice(-60);
        // Homework: the subject with the lowest mark today.
        const worst=marks.slice().sort((a,b)=>a.g-b.g)[0];
        r.hw={subject:worst.s,done:false};r.state='back';r.until=0;save(k.id);
        try{family()?.kidHome?.(k.id);}catch(e){console.warn('kidHome',e);}
        say(`🏫 ${k.name} йде додому: `+marks.map(m=>L.byId[m.s].icon+stars(m.g)).join(' '));
        if(marks.some(m=>m.g===5))fire('riverside:joy',{kind:'school',text:'П’ятірка в школі!'});
    }
    let tick=0;
    function update(dt,p){
        waveFlag(dt);
        tick+=dt;if(tick<1)return;tick=0;
        const now=Date.now(),list=kids();
        for(const k of list){
            const shared=k.school;
            if(shared&&(!data.kids[k.id]||shared.stamp>(data.kids[k.id].stamp||0))){
                data.kids[k.id]=JSON.parse(JSON.stringify(shared));save();
            }
            const r=data.kids[k.id];if(!r||k.managed===false||!spot)continue;
            // k.here — ребёнок сейчас живёт на экране, и до школы он идёт сам (family.js).
            // Оценки только после того, как дошёл. Время решает, лишь когда смотреть некому.
            if(r.state==='going'&&k.here){if(!k.away)family()?.sendKid?.(k.id,{x:spot.x,z:spot.z,label:'school'});}
            else if(r.state==='going'&&now>r.until){r.state='class';r.until=now+CLASS_MS;save(k.id);}
            else if(r.state==='class'&&k.here&&!k.inside&&now<=r.until)family()?.kidInside?.(k.id,{x:spot.x,z:spot.z});
            else if(r.state==='class'&&now>r.until)finishDay(k,r);
            else if(r.state==='back'&&k.here&&k.inside)family()?.kidHome?.(k.id);
            else if(r.state==='back'&&!k.busy){r.state='home';save(k.id);}
        }
        if(dlg.open&&tab==='diary'&&!quiz)render();
    }
    // Что ребёнку сейчас нужно для школы: 'go' — пора идти, 'homework' — помочь с домашкой.
    // Кнопки на главном экране нет: family.js рисует значок над ребёнком и плитку в разговоре.
    function todo(id){
        const k=kids().find(k=>k.id===id);if(!k||k.managed===false||!schoolAge(k)||k.away||k.inside)return null;
        const r=data.kids[id];
        if(r?.hw&&!r.hw.done&&r.state==='home')return 'homework';
        return (!r||r.day!==today()&&r.state==='home')&&!k.busy?'go':null;
    }
    function help(id){
        const what=todo(id),k=kids().find(k=>k.id===id);
        if(what==='go')sendToSchool(k);
        else if(what==='homework'){openDiary();startQuiz(data.kids[id].hw.subject,{who:'hw',kid:k});}
    }

    // ---------- rendering the sheet ----------
    function tabs(){
        return `<div class="sc-tabs"><button type="button" class="ui-chip" data-tab="lesson" aria-pressed="${tab==='lesson'}">📚 Урок</button><button type="button" class="ui-chip" data-tab="diary" aria-pressed="${tab==='diary'}">📒 Щоденник</button></div>`;
    }
    // Оценка — звёздочки, без красных двоек: 5 — три звезды, 4 — две, 3 и ниже — одна.
    const stars=g=>'⭐'.repeat(Math.max(1,g-2));
    const mark=m=>`<span class="sc-mark g${m.g}">${L.byId[m.s]?.icon||''} ${stars(m.g)}</span>`;
    function render(){
        if(quiz)return;
        let html=tabs();
        if(tab==='lesson'){
            html+=`<div class="sc-grid">`+L.subjects.map(s=>{
                const wait=Math.max(0,(data.player.next[s.id]||0)-Date.now());
                return `<button type="button" class="ui-btn sc-subj" data-subj="${s.id}" ${wait?'disabled':''}><b>${s.icon}</b>${s.name}${wait?`<small>⏳ ${Math.ceil(wait/60e3)}</small>`:''}</button>`;
            }).join('')+`</div>`;
            const mine=data.player.grades.slice(-10);
            if(mine.length)html+=`<div class="sc-marks" style="margin-top:10px">${mine.map(mark).join('')}</div>`;
        }else html+=diaryHtml();
        // Rebuilt every second while the diary is open: only touch the page when it changed.
        if(html!==render.last||!sheet.querySelector('.sc-tabs')){render.last=html;sheet.innerHTML=html;}
    }
    function diaryHtml(){
        const all=kids(),list=all.filter(schoolAge);
        if(!list.length){
            // У Эмилии и Аделины семьи нет: родителями бывают взрослые жители.
            if(!family())return `<div class="sc-heroes">${['resident','lina','mark','ilya'].map(id=>`<img src="models/${id}-portrait.jpg?v=people6" alt="">`).join('')}</div><p class="sc-note" style="text-align:center">Діти є в дорослих мешканців. А ти поки ходиш на уроки!</p>`;
            return `<div class="sc-heroes">${pic(all.length?'baby':'family')}${pic('backpack')}</div><p class="sc-note" style="text-align:center">${all.length?'Малюк підросте й піде до школи.':'Коли в родині з’явиться дитина, вона ходитиме сюди.'}</p>`;
        }
        return list.map(k=>{
            const r=data.kids[k.id]||{grades:[],hw:null,day:'',state:'home'};
            const place={home:'house',going:'backpack',class:'school',back:'house'}[r.state]||'house';
            const st={home:'вдома',going:'йде до школи',class:'на уроках · ⏳ '+Math.max(1,Math.ceil((r.until-Date.now())/60e3)),back:'йде додому'}[r.state]||'вдома';
            let btns='';
            if(k.managed!==false&&r.day!==today()&&r.state==='home')btns+=`<button type="button" class="ui-btn ui-btn--primary" data-send="${esc(k.id)}" ${k.busy?'disabled':''}>${pic('backpack')}До школи</button>`;
            if(k.managed!==false&&r.state==='home'&&r.hw&&!r.hw.done)btns+=`<button type="button" class="ui-btn" data-hw="${esc(k.id)}">${pic('homework')}Домашка ${L.byId[r.hw.subject].icon}</button>`;
            else if(r.hw?.done&&r.state==='home')btns+=`<span class="sc-note">✅ Домашку зроблено</span>`;
            return `<div class="sc-kid"><h3>${pic(place)}<span>${esc(k.name)} · ${st}</span></h3>
<div class="sc-plan" title="Уроки сьогодні" aria-label="Уроки сьогодні: ${daySubjects().map(s=>L.byId[s].name).join(', ')}">${daySubjects().map(s=>`<span>${L.byId[s].icon}</span>`).join('')}</div>
<div class="sc-marks">${r.grades.slice(-9).map(mark).join('')}</div><div class="sc-row">${btns}</div></div>`;
        }).join('');
    }
    sheet.addEventListener('click',e=>{
        const b=e.target.closest('button');if(!b||b.disabled)return;
        if(b.dataset.tab){tab=b.dataset.tab;render();return;}
        if(b.dataset.subj){startQuiz(b.dataset.subj,{who:'me'});return;}
        if(b.dataset.send){const k=kids().find(k=>String(k.id)===b.dataset.send);if(k)sendToSchool(k);return;}
        if(b.dataset.hw){const k=kids().find(k=>String(k.id)===b.dataset.hw);const r=k&&data.kids[k.id];if(r?.hw&&todo(k.id)==='homework')startQuiz(r.hw.subject,{who:'hw',kid:k});return;}
        if(b.dataset.opt!=null){answer(+b.dataset.opt);return;}
        if(b.dataset.replay!=null){playTones(quiz.qs[quiz.i].tones);return;}
        if(b.dataset.kick!=null){kick();return;}
        if(b.dataset.done!=null){quiz=null;render();writeBoardIdle();return;}
        if(b.dataset.again!=null){startQuiz(quiz.subject,quiz);return;}
    });
    const writeBoardIdle=()=>writeBoard('Вітаємо!',['Вибери урок унизу']);

    // ---------- a lesson: 5 tasks (or 3 for homework) ----------
    function startQuiz(subject,{who,kid}){
        const n=who==='hw'?3:5;
        // Три пятёрки подряд — задания чуть труднее.
        const past=data.player.grades.filter(m=>m.s===subject).slice(-3);
        const level=who==='me'&&past.length===3&&past.every(m=>m.g===5)?1:0;
        quiz={subject,who,kid,day:kid&&kidRec(kid.id).day,qs:L.questions(subject,n,level),i:0,right:0,res:[],locked:false};
        showQ();
    }
    function showQ(){
        const Q=quiz.qs[quiz.i],S=L.byId[quiz.subject];
        writeBoard(S.name,[Q.q]);
        let body=`<div class="sc-prog">${quiz.qs.map((_,k)=>`<i class="${quiz.res[k]===true?'ok':quiz.res[k]===false?'bad':''}"></i>`).join('')}</div><div class="sc-q">${quiz.kid?esc(quiz.kid.name)+' · ':''}${S.icon} ${esc(Q.q)}</div>`;
        if(Q.show)body+=`<div class="sc-show">${Q.show.map(showPart).join('')}</div>`;
        if(Q.tones){
            // One visible note per beat. Its vertical position follows the pitch.
            const low=Math.min(...Q.tones),span=Math.max(...Q.tones)-low;
            body+='<div class="sc-notes">'+Q.tones.map((tone,i)=>
                '<b style="margin-bottom:'+Math.round(26*(tone-low)/(span||1))+'px">'+pic('note')+(Q.lit?i+1:'')+'</b>'
            ).join('')+'</div>';
        }
        if(Q.sport){
            body+=`<div class="sc-bar"><div class="sc-zone" style="left:${(Q.zone-.1)*100}%;width:20%"></div><div class="sc-ball"></div></div><div class="sc-row" style="justify-content:center"><button type="button" class="ui-btn ui-btn--primary" data-kick aria-label="Удар" style="min-width:150px;justify-content:center">${pic('ball')}Удар!</button></div>`;
        }else{
            body+=`<div class="sc-opts" style="--n:${Q.options.length}">${Q.options.map((o,k)=>`<button type="button" class="ui-btn" data-opt="${k}">${option(o)}</button>`).join('')}</div>`;
            if(Q.tones)body+=`<div class="sc-row" style="justify-content:center;margin-top:8px"><button type="button" class="ui-btn" data-replay aria-label="Послушать ещё раз">${pic('ear')}${pic('retry')}</button></div>`;
        }
        sheet.innerHTML=body;
        if(Q.tones)setTimeout(()=>{if(quiz?.qs[quiz.i]===Q&&!quiz.locked)playTones(Q.tones);},250);
        if(Q.sport)startSport(Q);
    }
    function showPart(x){
        if(x.s)return `<span class="sc-sign">${esc(x.s)}</span>`;
        if(typeof x.big==='number')return '<span class="sc-amount">'+option({n:x.big})+'</span>';
        if(x.big!=null)return `<span class="sc-letter" translate="no">${esc(x.big)}</span>`;
        const n=x.n||1;
        return `<span class="sc-heap ${n===1?'one':''} ${x.box?'box':''}">${Array.from({length:n},(_,i)=>`<span class="${i>=n-(x.x||0)?'gone':''}">${pic(x.p)}</span>`).join('')}</span>`;
    }
    function option(o){
        if(o.n!=null)return `<span class="num">${o.n}</span><span class="sc-dots">${'<i></i>'.repeat(o.n)}</span>`;
        const word=o.w?`<span translate="no"><u>${esc(o.w[0])}</u>${esc(o.w.slice(1))}</span>`:o.t?`<span class="num" translate="no">${esc(o.t)}</span>`:'';
        return (o.p?pic(o.p):'')+word;
    }
    function answer(k){
        if(!quiz||quiz.locked||!quiz.qs[quiz.i]?.options?.[k])return;quiz.locked=true;
        const Q=quiz.qs[quiz.i],ok=k===Q.answer;
        const btns=sheet.querySelectorAll('[data-opt]');
        btns.forEach(b=>{const n=+b.dataset.opt;if(n===Q.answer)b.classList.add('sc-ok');else if(n===k)b.classList.add('sc-bad');});
        next(ok);
    }
    function next(ok){
        globalThis.GameAudio?.cue?.(ok?'success':'error');
        quiz.res[quiz.i]=ok;if(ok)quiz.right++;
        if(view?.actor)view.actor.react?.(ok?'happy':'sad');
        view?.crew?.cheer(ok);
        const owner=quiz;
        setTimeout(()=>{if(quiz!==owner)return;quiz.i++;quiz.locked=false;if(quiz.i<quiz.qs.length)showQ();else finishQuiz();},ok?650:1300);
    }
    function finishQuiz(){
        const q=quiz,S=L.byId[q.subject],n=q.qs.length,g=L.gradeOf(q.right,n),won=q.who==='me'?q.right>0:q.right>=2;
        let gain='';
        if(q.who==='me'){
            // Опыт только за верные ответы. Ничего не вышло — можно сразу попробовать снова.
            if(won){
                const xp=6*q.right;
                addXp(q.subject,xp);
                data.player.grades.push({s:q.subject,g,t:Date.now()});data.player.grades=data.player.grades.slice(-40);
                data.player.next[q.subject]=Date.now()+LESSON_COOLDOWN;
                // У «Торговли» значок — монеты, а «монеты +30» ребёнок понял бы как деньги.
                gain=`<div class="sc-gain">${S.skills.map(id=>`<img src="${id!=='trade'&&globalThis.Skills?.art?.(id)||'../ui/toys/skills.webp'}" alt="">`).join('')}<span>+${xp}</span></div>`;
                globalThis.Mood?.happen?.('lesson');
            }
            if(g>=4)fire('riverside:joy',{kind:'school',text:g===5?'Усе правильно!':'Гарна робота!'});
        }else if(won){
            const r=kidRec(q.kid.id);
            if(!r.hw||r.hw.subject!==q.subject||r.day!==q.day||todo(q.kid.id)!=='homework'){quiz=null;render();return;}
            r.hw.done=true;
            fire('riverside:school',{childId:q.kid.id,subject:q.subject,grade:null,homeworkDone:true});
            fire('riverside:joy',{kind:'social',text:'Зробили уроки разом!'});
            try{globalThis.Skills?.addXp?.('social',10);}catch{}
        }
        save(q.who==='hw'&&won?q.kid.id:null);
        view?.crew?.grade(q.who==='me'?g:won?5:3);
        writeBoard(won?'Молодці!':'Спробуймо ще раз!',['★'.repeat(q.right)]);
        sheet.innerHTML=`${pic(won?'happy':'hug','sc-face')}<div class="sc-stars" role="img" aria-label="Правильно ${q.right} з ${n}">${Array.from({length:n},(_,i)=>pic('star',i<q.right?'':'off')).join('')}</div>${gain}<div class="sc-row" style="justify-content:center">${won?'':`<button type="button" class="ui-btn ui-btn--primary" data-again aria-label="Ще раз">${pic('retry')}</button>`}<button type="button" class="ui-btn ${won?'ui-btn--primary':''}" data-done aria-label="Готово"><span style="font-size:30px;line-height:1">✓</span></button></div>`;
    }
    // Sport: the ball runs across the bar, press when it is in the green zone.
    let sportRaf=0;
    function startSport(Q){
        stopSport();const ball=sheet.querySelector('.sc-ball');let t0=performance.now();
        const step=t=>{if(!quiz||!ball.isConnected)return;const k=((t-t0)/1000*Q.speed)%2,x=k<1?k:2-k;Q.pos=x;ball.style.left=(x*100)+'%';sportRaf=requestAnimationFrame(step);};
        sportRaf=requestAnimationFrame(step);
    }
    function stopSport(){cancelAnimationFrame(sportRaf);sportRaf=0;}
    function kick(){
        if(!quiz||quiz.locked)return;const Q=quiz.qs[quiz.i];if(!Q.sport||Q.pos==null)return;quiz.locked=true;stopSport();
        const ok=Math.abs((Q.pos??0)-Q.zone)<=.1;
        const bar=sheet.querySelector('.sc-bar');if(bar)bar.style.outline=`3px solid ${ok?'#2f7a52':'#b5523f'}`;
        next(ok);
    }
    function playTones(tones){
        const bus=globalThis.GameAudio;
        if(!bus?.wake?.())return;
        const Q=quiz?.qs[quiz.i];
        tones.forEach((f,k)=>{
            // Кнопка светится, пока звучит её нота: понятно без слов, где «1», а где «2».
            if(Q?.lit)for(const on of [true,false])setTimeout(()=>{if(quiz?.qs[quiz.i]===Q)sheet.querySelector(`[data-opt="${k}"]`)?.classList.toggle('sc-lit',on);},k*700+(on?0:600));
            bus.burst(f,f,.62,.122,{delay:k*.7,attack:.018});
            bus.burst(2*f,2*f,.36,.024,{delay:k*.7,attack:.012});
        });
    }

    // ---------- opening ----------
    function show(t){
        tab=t;quiz=null;if(!dlg.open)dlg.showModal();
        if(!view){const mine=openView();last=performance.now();requestAnimationFrame(t=>frame(mine,t));}
        writeBoardIdle();render();
    }
    function enter(leave){onLeave=leave;show('lesson');}
    function openDiary(){onLeave=null;show('diary');}
    // Other parts of the game (family.js) can open the diary: School.openDiary().
    const api={enter,openDiary,relayout,update,get obstacles(){return obstacles;},get spot(){return spot;},
        get data(){return data;},get view(){return view;},sendToSchool,todo,help,daySubjects,subjects:L.subjects};
    globalThis.School=api;
    return api;
}
