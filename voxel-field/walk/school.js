'use strict';

// Школа в городе «Центр». Само здание — обычный дом города (city.js, стиль 'school'),
// его можно двигать в режиме разработчика. Здесь:
//  • школьный двор у входа: флагшток с флагом школы и табличка с расписанием;
//  • класс внутри (свой маленький 3D-вид в окне): парты, доска, учитель;
//  • уроки для игрока: 6 предметов, 5 заданий, оценка и опыт навыков (skills.js);
//  • дети семьи (family.js) ходят в школу раз в день, получают оценки и домашку,
//    с которой помогает родитель. Всё, что случилось, уходит событием 'riverside:school'
//    в «мини-мозг» ребёнка.
// Мебель класса — Poly Haven (CC0): SchoolDesk_01, SchoolChair_01, standing_chalkboard_01 и др.
const SchoolLessons=(()=>{
    const subjects=[
        {id:'math',name:'Математика',icon:'🔢',skills:['trade'],text:'Счёт помогает торговать'},
        {id:'reading',name:'Чтение',icon:'📖',skills:['social'],text:'Чтение помогает в общении'},
        {id:'nature',name:'Природа',icon:'🌿',skills:['garden','animals'],text:'Для огорода и зверей'},
        {id:'craft',name:'Труд',icon:'🔨',skills:['build','cooking'],text:'Для стройки и готовки'},
        {id:'sport',name:'Физкультура',icon:'⚽',skills:['wood','fishing'],text:'Сила и ловкость: рубка и рыбалка'},
        {id:'music',name:'Музыка',icon:'🎵',skills:['social'],text:'Песни делают друзей ближе'},
    ];
    const byId=Object.fromEntries(subjects.map(s=>[s.id,s]));
    const rnd=n=>Math.floor(Math.random()*n);
    const pick=a=>a[rnd(a.length)];
    const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
    // Вопрос: {q, options:[...], answer:index}
    const ask=(q,right,wrong)=>{const options=shuffle([right,...shuffle(wrong).slice(0,2)]);return {q,options,answer:options.indexOf(right)};};
    function mathQ(){
        const kind=rnd(4);let a,b,q,r;
        if(kind===0){a=2+rnd(18);b=2+rnd(18);q=`${a} + ${b} = ?`;r=a+b;}
        else if(kind===1){a=10+rnd(20);b=1+rnd(a-1);q=`${a} − ${b} = ?`;r=a-b;}
        else if(kind===2){a=2+rnd(8);b=2+rnd(8);q=`${a} × ${b} = ?`;r=a*b;}
        else{const n=2+rnd(5),c=3+rnd(6);q=`У тебя ${n} корзины, в каждой по ${c} ягод. Сколько всего ягод?`;r=n*c;}
        const near=new Set();while(near.size<2){const d=r+(rnd(2)?1:-1)*(1+rnd(4));if(d!==r&&d>=0)near.add(d);}
        return ask(q,String(r),[...near].map(String));
    }
    const reading=[
        ['Яка літера пропущена: К_Т (домашня тварина)?','І',['А','У','О']],
        ['Яка літера пропущена: Р_БА (живе в річці)?','И',['І','А','О']],
        ['Сколько слогов в слове «МА-ЛИ-НА»?','3',['2','4','1']],
        ['Сколько слогов в слове «КОТ»?','1',['2','3','0']],
        ['Что противоположно слову «большой»?','маленький',['высокий','толстый','тёплый']],
        ['Что противоположно слову «день»?','ночь',['утро','солнце','вечер']],
        ['Какое слово лишнее?','морковь',['кошка','собака','лошадь']],
        ['Какое слово лишнее?','стол',['яблоко','груша','слива']],
        ['С какой буквы начинается слово «ШКОЛА»?','Ш',['С','Щ','Ж']],
        ['Какое слово пишется с большой буквы?','Москва',['река','город','дорога']],
        ['Найди слово-действие:','бежит',['красный','дом','быстро']],
        ['Найди слово-признак:','зелёный',['трава','растёт','лес']],
        ['Чем заканчивается предложение-вопрос?','?',['.','!',',']],
        ['Яка літера є тільки в українській абетці?','Ї',['Ж','Ш','Б']],
        ['Скільки літер у слові «ДІМ»?','3',['4','2','5']],
        ['Что такое «библиотека»?','где берут книги',['где лечат','где пекут хлеб','где ловят рыбу']],
    ];
    const nature=[
        ['Какая ягода растёт в лесу на низких кустиках?','черника',['арбуз','ананас','банан']],
        ['Кто даёт яйца на ферме?','курица',['лошадь','корова','собака']],
        ['У какого дерева белый ствол?','берёза',['сосна','ель','дуб']],
        ['У какого дерева иголки вместо листьев?','ель',['берёза','дуб','липа']],
        ['Что нужно растению, чтобы расти?','вода и свет',['темнота','соль','песок']],
        ['Где живёт рыба?','в воде',['в дупле','в норе','в гнезде']],
        ['Кто из зверей спит зимой в берлоге?','медведь',['лиса','олень','заяц']],
        ['Из чего вырастает морковка?','из семечка',['из камня','из листа','из гриба']],
        ['Что делают с грядкой перед посадкой?','вскапывают',['красят','сушат','моют']],
        ['Чем питается олень?','травой и ветками',['рыбой','мясом','конфетами']],
        ['Какое время года самое холодное?','зима',['лето','весна','осень']],
        ['Что даёт дерево, кроме тени?','кислород',['молоко','шерсть','мёд']],
        ['Как ласково приручить дикого зверя?','кормить и не пугать',['кричать','бегать за ним','бросать камни']],
        ['Какой овощ растёт под землёй?','свёкла',['огурец','помидор','кабачок']],
        ['Кто опыляет цветы?','пчёлы',['рыбы','кроты','медведи']],
    ];
    const craft=[
        ['Чем забивают гвозди?','молотком',['ложкой','кистью','ножницами']],
        ['Из чего пилят доски?','из брёвен',['из камня','из стекла','из песка']],
        ['Чем копают грядку?','лопатой',['вилкой','расчёской','линейкой']],
        ['Что надеть, когда пилишь или рубишь?','перчатки',['тапочки','шарф','бусы']],
        ['Что сначала строят у дома?','фундамент',['крышу','трубу','окна']],
        ['Чем измеряют длину доски?','рулеткой',['весами','часами','градусником']],
        ['Перед едой нужно…','мыть руки',['бегать','спать','рисовать']],
        ['Где варят суп?','в кастрюле',['в ведре','в шкафу','в корзине']],
        ['Что нужно сделать с рыбой перед жаркой?','почистить',['покрасить','заморозить навсегда','закопать']],
        ['Острый нож держат…','лезвием от себя',['лезвием к себе','за лезвие','над головой']],
        ['Чем красят забор?','кистью',['вилкой','мячом','ложкой']],
        ['Из чего делают крышу, чтобы не текла?','черепица',['бумага','ткань','листья']],
    ];
    const music=[
        ['Сколько нот в музыке (до, ре, ми…)?','7',['5','10','3']],
        ['У какого инструмента клавиши?','пианино',['барабан','скрипка','труба']],
        ['На каком инструменте играют смычком?','скрипка',['гитара','барабан','флейта']],
        ['Как называется песня без слов?','мелодия',['стих','сказка','загадка']],
        ['Кто управляет оркестром?','дирижёр',['повар','водитель','садовник']],
        ['Какая нота идёт после «до»?','ре',['ми','фа','си']],
        ['Тихо по-итальянски в музыке —','пиано',['форте','аллегро','соло']],
        ['Во что дуют, чтобы играть?','флейта',['барабан','арфа','гитара']],
    ];
    const lists={reading,nature,craft,music};
    // Музыка: «какой звук выше?» — звучат две ноты.
    function toneQ(){
        const notes=[262,294,330,349,392,440,494,523];
        let a=rnd(notes.length),b=rnd(notes.length);while(b===a)b=rnd(notes.length);
        return {q:'Послушай две ноты. Какая выше?',options:['Первая','Вторая'],answer:notes[a]>notes[b]?0:1,tones:[notes[a],notes[b]]};
    }
    // Физкультура: мини-игра «попади в зелёную зону».
    function sportQ(){return {q:'Нажми «Удар!», когда мяч в зелёной зоне',sport:true,zone:.25+Math.random()*.5,speed:.9+Math.random()*.6};}
    function questions(subject,n=5){
        if(subject==='math')return Array.from({length:n},mathQ);
        if(subject==='sport')return Array.from({length:n},sportQ);
        const list=shuffle(lists[subject]).slice(0,subject==='music'?n-2:n).map(([q,r,w])=>ask(q,r,w));
        if(subject==='music'){list.splice(1,0,toneQ());list.splice(3,0,toneQ());}
        return list;
    }
    const gradeOf=(right,total)=>{const k=right/total;return k>=.95?5:k>=.75?4:k>=.5?3:2;};
    return {subjects,byId,questions,gradeOf,shuffle,pick};
})();

function createSchool(THREE,{root,ground,surface,mobile,find}){
    const L=SchoolLessons;
    const KEY='riverside.walk.school.v1';
    const CLASS_MS=3*60e3,LESSON_COOLDOWN=4*60e3;
    let data={kids:{},player:{grades:[],next:{}}};
    try{const s=JSON.parse(localStorage.getItem(KEY)||'null');if(s&&s.kids&&s.player)data=s;}catch{}
    const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(data));}catch{}};
    const today=()=>{const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();};
    const say=t=>{const h=document.getElementById('hint');if(h){h.textContent=t;h.hidden=!t;clearTimeout(say.t);say.t=setTimeout(()=>{if(h.textContent===(globalThis.ukTr||String)(t))h.hidden=true;},6000);}};
    const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const rot=(dx,dz,r)=>[dx*Math.cos(r)+dz*Math.sin(r),-dx*Math.sin(r)+dz*Math.cos(r)];
    const fire=(name,detail)=>{try{window.dispatchEvent(new CustomEvent(name,{detail}));}catch{}};
    const addXp=(subject,amount)=>{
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
            gltfLoader.load('furniture/'+id+'/'+id+'.gltf',g=>{
                const s=g.scene,b=new THREE.Box3().setFromObject(s),c=b.getCenter(new THREE.Vector3());
                s.position.set(-c.x,-b.min.y,-c.z);const w=new THREE.Group();w.add(s);
                w.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});ok(w);
            },undefined,()=>ok(null));
        }));
        return modelCache.get(id);
    }
    let teacherLoad=null;
    function teacher(){
        if(!teacherLoad)teacherLoad=(typeof loadForestActor==='function'?loadForestActor('resident',1.78,'mark'):Promise.reject()).catch(()=>null);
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
    async function openView(canvas){
        const renderer=new THREE.WebGLRenderer({canvas,antialias:!mobile,powerPreference:'low-power'});
        enableLegacySkinning(THREE,renderer);
        renderer.setPixelRatio(Math.min(devicePixelRatio||1,mobile?1.5:2));
        renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
        renderer.shadowMap.enabled=!mobile;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
        const scene=new THREE.Scene();scene.background=new THREE.Color(0xe9e4d8);
        const camera=new THREE.PerspectiveCamera(mobile?62:55,1,.05,40);
        const W=9.4,D=7.6,H=3.3;
        const std=o=>new THREE.MeshStandardMaterial({roughness:.9,metalness:0,...o});
        // Floor, walls, ceiling: the same Poly Haven photo textures as the houses.
        const floor=new THREE.Mesh(new THREE.PlaneGeometry(W,D),std({map:tex('decor/oak_wood_planks.jpg',W/2.2,D/2.2)}));
        floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
        const wallTex=tex('decor/beige_wall_001.jpg',W/2.4,H/2.4),wallMat=std({map:wallTex});
        const panelMat=std({map:tex('decor/blue_painted_planks.jpg',W/2,.5),color:0xc9d9d2});
        const ceil=new THREE.Mesh(new THREE.PlaneGeometry(W,D),std({color:0xf4f1ea}));ceil.rotation.x=Math.PI/2;ceil.position.y=H;scene.add(ceil);
        const walls=[[0,-D/2,0,W],[0,D/2,Math.PI,W],[-W/2,0,Math.PI/2,D],[W/2,0,-Math.PI/2,D]];
        for(const [x,z,ry,len] of walls){
            const m=new THREE.Mesh(new THREE.PlaneGeometry(len,H),wallMat);m.position.set(x,H/2,z);m.rotation.y=ry;m.receiveShadow=true;scene.add(m);
            const p=new THREE.Mesh(new THREE.PlaneGeometry(len,1),panelMat);p.position.set(x,.5,z);p.rotation.y=ry;p.translateZ(.012);scene.add(p);
            const rail=new THREE.Mesh(new THREE.BoxGeometry(len,.06,.04),std({color:0xf2efe6}));rail.position.set(x,1.02,z);rail.rotation.y=ry;rail.translateZ(.02);scene.add(rail);
        }
        // Windows on the right wall: bright daylight behind the frames.
        const glass=new THREE.MeshBasicMaterial({color:0xdcefff}),frame=std({color:0xffffff,roughness:.6});
        for(const z of [-2.2,0,2.2]){
            const win=new THREE.Mesh(new THREE.PlaneGeometry(1.5,1.6),glass);win.position.set(W/2-.01,1.95,z);win.rotation.y=-Math.PI/2;scene.add(win);
            for(const [w,h,dy,dz] of [[1.62,.07,.8,0],[1.62,.07,-.8,0],[.07,1.6,0,.78],[.07,1.6,0,-.78],[.05,1.6,0,0],[1.62,.05,.25,0]]){
                const f=new THREE.Mesh(new THREE.BoxGeometry(.06,h,w),frame);f.position.set(W/2-.03,1.95+dy,z+dz);if(w<.1){f.scale.set(1,1,1);f.geometry=new THREE.BoxGeometry(.06,h,.07);f.position.z=z+dz;}scene.add(f);
            }
            const sill=new THREE.Mesh(new THREE.BoxGeometry(.22,.05,1.7),frame);sill.position.set(W/2-.1,1.12,z);scene.add(sill);
        }
        // The big wall board with the lesson written in chalk.
        writeBoard('Добро пожаловать!',['Выбери урок внизу']);
        boardTex=new THREE.CanvasTexture(boardCanvas);boardTex.colorSpace=THREE.SRGBColorSpace;boardTex.anisotropy=8;
        const bw=4.2,bh=bw*440/1024;
        const board=new THREE.Mesh(new THREE.PlaneGeometry(bw,bh),std({map:boardTex,roughness:.95}));board.position.set(0,1.75,-D/2+.04);scene.add(board);
        const bframe=std({color:0x7a5536,roughness:.7});
        for(const [w,h,x,y] of [[bw+.16,.08,0,1.75+bh/2+.04],[bw+.16,.08,0,1.75-bh/2-.04],[.08,bh,bw/2+.04,1.75],[.08,bh,-bw/2-.04,1.75]]){
            const f=new THREE.Mesh(new THREE.BoxGeometry(w,h,.05),bframe);f.position.set(x,y,-D/2+.04);scene.add(f);
        }
        const tray=new THREE.Mesh(new THREE.BoxGeometry(bw,.04,.1),bframe);tray.position.set(0,1.75-bh/2-.07,-D/2+.08);scene.add(tray);
        // Light: soft daylight from the windows and two ceiling lamps.
        scene.add(new THREE.HemisphereLight(0xfff8ec,0x8a7a64,1.25));
        const sun=new THREE.DirectionalLight(0xfff1dc,2.2);sun.position.set(9,6,1);sun.target.position.set(-1,0,0);scene.add(sun,sun.target);
        sun.castShadow=!mobile;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-6,right:6,top:5,bottom:-5,near:1,far:20});sun.shadow.bias=-.0005;
        for(const z of [-1.6,1.6]){const p=new THREE.PointLight(0xfff3df,6,9,1.6);p.position.set(0,H-.4,z);scene.add(p);}
        view={renderer,scene,camera,actor:null,yaw:0,alive:true,canvas};
        // Furniture (Poly Haven, CC0).
        const put=async(id,x,z,ry=0,s=1)=>{const m=await model(id);if(!m||!view?.alive)return null;const c=m.clone(true);c.position.set(x,0,z);c.rotation.y=ry;c.scale.setScalar(s);scene.add(c);return c;};
        const rows=[-.6,1.05,2.7],cols=[-2.6,0,2.6];
        const jobs=[];
        for(const z of rows)for(const x of cols){jobs.push(put('SchoolDesk_01',x,z,Math.PI),put('SchoolChair_01',x,z+.55,Math.PI));}
        jobs.push(put('WoodenTable_01',-2.7,-2.45,0),put('SchoolChair_01',-2.7,-3.15,0),put('standing_chalkboard_01',3.35,-2.6,-.5),
            put('wooden_bookshelf_worn',-W/2+.35,1.6,Math.PI/2),put('wall_clock',0,-D/2+.06,0).then(c=>{if(c)c.position.y=2.95;}),
            ...[-2.1,2.1].map(x=>put('modern_ceiling_lamp_01',x,-1.2).then(c=>{if(c){const h=new THREE.Box3().setFromObject(c).getSize(new THREE.Vector3()).y;c.position.y=H-h;}})));
        // Одноклассники за партами (venue-crew.js): тянут руку, радуются, машут в ответ.
        if(globalThis.VenueCrew?.classroom)view.crew=VenueCrew.classroom(THREE,{scene,mobile});
        teacher().then(a=>{if(!a||!view?.alive)return;a.body.position.set(-1.3,0,-2.75);a.body.rotation.y=Math.PI+.35;scene.add(a.body);view.actor=a;view.crew?.attachTeacher(a);});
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
    function frame(t){
        if(!view)return;requestAnimationFrame(frame);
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
#school .sc-subj{display:flex;flex-direction:column;align-items:center;gap:2px;padding:10px 6px;min-height:84px;text-align:center}
#school .sc-subj b{font-size:26px;line-height:1}#school .sc-subj small{font-weight:600;font-size:11px;color:var(--ui-muted,#5d6f62)}
#school .sc-subj[disabled]{opacity:.55}
#school .sc-q{font-size:18px;font-weight:800;margin:4px 0 10px;text-align:center}
#school .sc-opts{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}
#school .sc-opts .ui-btn{min-height:52px;font-size:17px}
#school .sc-ok{background:#d9f0de!important;border-color:#2f7a52!important}#school .sc-bad{background:#f8e4dc!important;border-color:#b5523f!important}
#school .sc-bar{position:relative;height:34px;border-radius:17px;background:#e7e2d2;overflow:hidden;margin:6px 0 12px}
#school .sc-zone{position:absolute;top:0;bottom:0;background:#8fd19e}
#school .sc-ball{position:absolute;top:3px;width:28px;height:28px;margin-left:-14px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#fff,#ddd 40%,#333 42%,#fff 46%);box-shadow:0 1px 3px #0005}
#school .sc-prog{display:flex;gap:4px;justify-content:center;margin-bottom:6px}#school .sc-prog i{width:10px;height:10px;border-radius:50%;background:#e2dccb}
#school .sc-prog i.ok{background:#2f7a52}#school .sc-prog i.bad{background:#b5523f}
#school .sc-grade{font-size:54px;font-weight:900;text-align:center;line-height:1;margin:4px 0}
#school .sc-kid{border:1px solid var(--ui-line,#e2dccb);border-radius:14px;padding:10px 12px;margin-bottom:8px;background:#fff}
#school .sc-kid h3{margin:0 0 4px;font-size:16px}#school .sc-kid p{margin:2px 0 8px;font-size:14px;color:var(--ui-muted,#5d6f62)}
#school .sc-marks{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px}
#school .sc-mark{display:inline-flex;gap:3px;align-items:center;padding:2px 8px;border-radius:999px;background:var(--ui-paper-2,#f3efe2);font-size:13px;font-weight:700}
#school .sc-mark.g5{background:#d9f0de}#school .sc-mark.g2{background:#f8e4dc}
#school .sc-row{display:flex;gap:8px;flex-wrap:wrap}
#school p.sc-note{font-size:14px;color:var(--ui-muted,#5d6f62);margin:4px 0 8px}
#school-diary[hidden]{display:none!important}
#school-diary{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 136px);z-index:6}
body:has(#landscape-menu:not([hidden])) #school-diary,body:has(#build-bar:not([hidden])) #school-diary{display:none}`;
    document.head.append(css);
    const dlg=document.createElement('dialog');dlg.id='school';dlg.setAttribute('aria-label','Школа');
    dlg.innerHTML=`<canvas class="sc-view"></canvas><div class="sc-top"><h2>🏫 Школа · учитель Сергей Иванович</h2><button type="button" class="ui-btn" data-exit>🚪 Выйти</button></div><section class="sc-sheet"></section>`;
    document.body.append(dlg);
    const sheet=dlg.querySelector('.sc-sheet'),canvas=dlg.querySelector('canvas');
    let onLeave=null,tab='lesson',quiz=null;
    function close(){
        stopSport();quiz=null;
        if(dlg.open)dlg.close();closeView();
        const f=onLeave;onLeave=null;f?.();
    }
    dlg.querySelector('[data-exit]').onclick=close;
    // Нажатие на ученика или учителя в классе: помашут и покажут картинку.
    canvas.addEventListener('pointerup',e=>{
        if(!view?.crew)return;
        const r=canvas.getBoundingClientRect();
        view.crew.tap({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},view.camera);
    });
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
        const r=kidRec(k.id);if(r.day===today()||!spot)return;
        let sent=true;
        try{sent=family()?.sendKid?.(k.id,{x:spot.x,z:spot.z,label:'school'})!==false;}catch(e){console.warn('sendKid',e);}
        // Only the parent who looks after the children right now can send them (family.js).
        if(!sent){say(`${k.name} сейчас с другим родителем: пусть он отправит в школу.`);return;}
        r.day=today();r.state='going';r.until=Date.now()+90e3;save();
        say(`🎒 ${k.name} идёт в школу.`);render();
    }
    window.addEventListener('riverside:kid-arrived',e=>{
        const d=e.detail||{};if(d.label!=='school')return;
        const r=data.kids[d.childId];if(!r||r.state!=='going')return;
        r.state='class';r.until=Date.now()+CLASS_MS;save();render();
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
        r.hw={subject:worst.s,done:false};r.state='back';r.until=0;save();
        try{family()?.kidHome?.(k.id);}catch(e){console.warn('kidHome',e);}
        say(`🏫 ${k.name} дома после школы: `+marks.map(m=>L.byId[m.s].icon+' '+m.g).join(', ')+'. Есть домашка!');
        if(marks.some(m=>m.g===5))fire('riverside:joy',{kind:'school',text:'Пятёрка в школе!'});
    }
    let tick=0;
    function update(dt,p){
        waveFlag(dt);
        tick+=dt;if(tick<1)return;tick=0;
        const now=Date.now(),list=kids();
        for(const k of list){
            const r=data.kids[k.id];if(!r)continue;
            // Family.js has no word on arrival in time: the child is counted as in class anyway.
            if(r.state==='going'&&now>r.until){r.state='class';r.until=now+CLASS_MS;save();}
            else if(r.state==='class'&&now>r.until)finishDay(k,r);
            else if(r.state==='back'&&!k.busy){r.state='home';save();}
        }
        updateDiaryButton(list);
        if(dlg.open&&tab==='diary'&&!quiz)render();
    }
    // A small button when a child can go to school or has homework.
    const diaryBtn=document.createElement('button');diaryBtn.type='button';diaryBtn.id='school-diary';diaryBtn.className='ui-btn';diaryBtn.hidden=true;document.body.append(diaryBtn);
    diaryBtn.onclick=()=>openDiary();
    function updateDiaryButton(list){
        let label='';
        for(const k of list){if(!schoolAge(k))continue;const r=data.kids[k.id];
            if(r?.hw&&!r.hw.done&&r.state==='home'){label=`✏️ Домашка: ${k.name}`;break;}
            if((!r||r.day!==today())&&!k.busy){label=`🎒 ${k.name}: пора в школу`;}
        }
        if(diaryBtn.textContent!==label)diaryBtn.textContent=label;
        const hide=!label||dlg.open;if(diaryBtn.hidden!==hide)diaryBtn.hidden=hide;
    }

    // ---------- rendering the sheet ----------
    function tabs(){
        return `<div class="sc-tabs"><button type="button" class="ui-chip" data-tab="lesson" aria-pressed="${tab==='lesson'}">📚 Урок</button><button type="button" class="ui-chip" data-tab="diary" aria-pressed="${tab==='diary'}">📒 Дневник</button></div>`;
    }
    const mark=m=>`<span class="sc-mark g${m.g}">${L.byId[m.s]?.icon||''} ${m.g}</span>`;
    function render(){
        if(quiz)return;
        let html=tabs();
        if(tab==='lesson'){
            html+=`<p class="sc-note">Выбери предмет. 5 заданий, потом оценка и опыт навыков.</p><div class="sc-grid">`+L.subjects.map(s=>{
                const wait=Math.max(0,(data.player.next[s.id]||0)-Date.now());
                return `<button type="button" class="ui-btn sc-subj" data-subj="${s.id}" ${wait?'disabled':''}><b>${s.icon}</b>${s.name}<small>${wait?'через '+Math.ceil(wait/60e3)+' мин':esc(s.text)}</small></button>`;
            }).join('')+`</div>`;
            const mine=data.player.grades.slice(-10);
            if(mine.length)html+=`<p class="sc-note" style="margin-top:10px">Мои оценки:</p><div class="sc-marks">${mine.map(mark).join('')}</div>`;
        }else html+=diaryHtml();
        // Rebuilt every second while the diary is open: only touch the page when it changed.
        if(html!==render.last||!sheet.querySelector('.sc-tabs')){render.last=html;sheet.innerHTML=html;}
    }
    function diaryHtml(){
        const list=kids().filter(schoolAge);
        if(!list.length){
            const small=kids().length;
            return `<p class="sc-note">${small?'Малыши пока маленькие для школы. Когда ребёнок подрастёт, он сможет ходить сюда.':'В семье пока нет детей школьного возраста. Когда в семье появится ребёнок и подрастёт, он будет ходить сюда, а здесь будут его оценки и домашка.'}</p>`;
        }
        return list.map(k=>{
            const r=data.kids[k.id]||{grades:[],hw:null,day:'',state:'home'};
            const st={home:'дома',going:'идёт в школу',class:'на уроках (ещё '+Math.max(1,Math.ceil((r.until-Date.now())/60e3))+' мин)',back:'идёт домой'}[r.state]||'дома';
            const subjAvg=L.subjects.map(s=>{const g=r.grades.filter(m=>m.s===s.id);return g.length?`${s.icon} ${(g.reduce((a,m)=>a+m.g,0)/g.length).toFixed(1)}`:'';}).filter(Boolean).join(' · ');
            let btns='';
            if(r.day!==today()&&r.state==='home')btns+=`<button type="button" class="ui-btn ui-btn--primary" data-send="${esc(k.id)}" ${k.busy?'disabled':''}>🎒 Отправить в школу</button>`;
            else if(r.day===today()&&r.state==='home')btns+=`<span class="sc-note">Сегодня уже учился. Завтра снова в школу.</span>`;
            if(r.hw&&!r.hw.done)btns+=`<button type="button" class="ui-btn" data-hw="${esc(k.id)}">✏️ Помочь с домашкой: ${L.byId[r.hw.subject].icon} ${L.byId[r.hw.subject].name}</button>`;
            else if(r.hw?.done)btns+=`<span class="sc-note">✅ Домашка сделана: завтра будет оценка лучше.</span>`;
            return `<div class="sc-kid"><h3>${esc(k.name)}</h3><p>Сейчас: ${st}. Сегодня по расписанию: ${daySubjects().map(s=>L.byId[s].icon+' '+L.byId[s].name).join(', ')}.</p>
<div class="sc-marks">${r.grades.slice(-9).map(mark).join('')||'<span class="sc-note">Оценок пока нет</span>'}</div>${subjAvg?`<p>Средние: ${subjAvg}</p>`:''}<div class="sc-row">${btns}</div></div>`;
        }).join('');
    }
    sheet.addEventListener('click',e=>{
        const b=e.target.closest('button');if(!b||b.disabled)return;
        if(b.dataset.tab){tab=b.dataset.tab;render();return;}
        if(b.dataset.subj){startQuiz(b.dataset.subj,{who:'me'});return;}
        if(b.dataset.send){const k=kids().find(k=>String(k.id)===b.dataset.send);if(k)sendToSchool(k);return;}
        if(b.dataset.hw){const k=kids().find(k=>String(k.id)===b.dataset.hw);const r=k&&data.kids[k.id];if(r?.hw)startQuiz(r.hw.subject,{who:'hw',kid:k});return;}
        if(b.dataset.opt!=null){answer(+b.dataset.opt);return;}
        if(b.dataset.replay!=null){playTones(quiz.qs[quiz.i].tones);return;}
        if(b.dataset.kick!=null){kick();return;}
        if(b.dataset.done!=null){quiz=null;render();if(!view)writeBoardIdle();else writeBoardIdle();return;}
    });
    const writeBoardIdle=()=>writeBoard('Добро пожаловать!',['Выбери урок внизу']);

    // ---------- a lesson: 5 tasks (or 3 for homework) ----------
    function startQuiz(subject,{who,kid}){
        const n=who==='hw'?3:5;
        quiz={subject,who,kid,qs:L.questions(subject,n),i:0,right:0,res:[],locked:false};
        showQ();
    }
    function showQ(){
        const Q=quiz.qs[quiz.i],S=L.byId[quiz.subject];
        const title=quiz.who==='hw'?`${S.icon} Домашка: ${quiz.kid.name}`:`${S.icon} ${S.name}`;
        writeBoard(S.name,[Q.q]);
        let body=`<div class="sc-prog">${quiz.qs.map((_,k)=>`<i class="${quiz.res[k]===true?'ok':quiz.res[k]===false?'bad':''}"></i>`).join('')}</div><div class="sc-note" style="text-align:center;margin:0">${esc(title)} · задание ${quiz.i+1} из ${quiz.qs.length}</div><div class="sc-q">${esc(Q.q)}</div>`;
        if(Q.sport){
            body+=`<div class="sc-bar"><div class="sc-zone" style="left:${(Q.zone-.1)*100}%;width:20%"></div><div class="sc-ball"></div></div><div class="sc-row" style="justify-content:center"><button type="button" class="ui-btn ui-btn--primary" data-kick style="min-width:160px;min-height:56px;font-size:19px">⚽ Удар!</button></div>`;
        }else{
            body+=`<div class="sc-opts">${Q.options.map((o,k)=>`<button type="button" class="ui-btn" data-opt="${k}">${esc(o)}</button>`).join('')}</div>`;
            if(Q.tones)body+=`<div class="sc-row" style="justify-content:center;margin-top:8px"><button type="button" class="ui-btn" data-replay>🔊 Послушать ещё раз</button></div>`;
        }
        sheet.innerHTML=body;
        if(Q.tones)setTimeout(()=>playTones(Q.tones),250);
        if(Q.sport)startSport(Q);
    }
    function answer(k){
        if(!quiz||quiz.locked)return;quiz.locked=true;
        const Q=quiz.qs[quiz.i],ok=k===Q.answer;
        const btns=sheet.querySelectorAll('[data-opt]');
        btns.forEach(b=>{const n=+b.dataset.opt;if(n===Q.answer)b.classList.add('sc-ok');else if(n===k)b.classList.add('sc-bad');});
        next(ok);
    }
    function next(ok){
        quiz.res[quiz.i]=ok;if(ok)quiz.right++;
        if(view?.actor)view.actor.react?.(ok?'happy':'sad');
        view?.crew?.cheer(ok);
        setTimeout(()=>{if(!quiz)return;quiz.i++;quiz.locked=false;if(quiz.i<quiz.qs.length)showQ();else finishQuiz();},ok?650:1300);
    }
    function finishQuiz(){
        const q=quiz,S=L.byId[q.subject],g=L.gradeOf(q.right,q.qs.length);
        let text='';
        if(q.who==='me'){
            const xp=Math.round(15+15*q.right/q.qs.length);
            addXp(q.subject,xp);
            data.player.grades.push({s:q.subject,g,t:Date.now()});data.player.grades=data.player.grades.slice(-40);
            data.player.next[q.subject]=Date.now()+LESSON_COOLDOWN;
            text=`Правильно ${q.right} из ${q.qs.length}. Опыт навыков: +${xp} (${S.text.toLowerCase()}).`;
            if(g>=4)fire('riverside:joy',{kind:'school',text:g===5?'Пятёрка!':'Хорошо поучился!'});
        }else{
            const r=kidRec(q.kid.id);
            if(q.right>=2){r.hw.done=true;text=`${q.kid.name} всё понял! Завтра по предмету «${S.name}» оценка будет лучше.`;
                fire('riverside:school',{childId:q.kid.id,subject:q.subject,grade:null,homeworkDone:true});
                fire('riverside:joy',{kind:'social',text:'Сделали уроки вместе!'});
                try{globalThis.Skills?.addXp?.('social',10);}catch{}
            }else text=`Пока не получилось (правильно ${q.right} из ${q.qs.length}). Попробуйте ещё раз!`;
        }
        save();
        view?.crew?.grade(q.who==='me'?g:(q.right>=2?5:3));
        writeBoard(q.who==='me'?'Оценка: '+g:'Молодцы!',[text]);
        sheet.innerHTML=`<div class="sc-grade" style="color:${g>=4?'#2f7a52':g===3?'#b8862a':'#b5523f'}">${q.who==='me'?g:(q.right>=2?'✅':'🔁')}</div><p class="sc-q" style="font-size:16px">${esc(text)}</p><div class="sc-row" style="justify-content:center"><button type="button" class="ui-btn ui-btn--primary" data-done>Готово</button></div>`;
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
        if(!quiz||quiz.locked)return;const Q=quiz.qs[quiz.i];if(!Q.sport)return;quiz.locked=true;stopSport();
        const ok=Math.abs((Q.pos??0)-Q.zone)<=.1;
        const bar=sheet.querySelector('.sc-bar');if(bar)bar.style.outline=`3px solid ${ok?'#2f7a52':'#b5523f'}`;
        next(ok);
    }
    let audio=null;
    function playTones(tones){
        try{
            audio=audio||new (window.AudioContext||window.webkitAudioContext)();
            tones.forEach((f,k)=>{const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+k*.7;
                o.type='triangle';o.frequency.value=f;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.25,t+.03);g.gain.exponentialRampToValueAtTime(.001,t+.6);
                o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.62);});
        }catch(e){console.warn('tones',e);}
    }

    // ---------- opening ----------
    function show(t){
        tab=t;quiz=null;if(!dlg.open)dlg.showModal();diaryBtn.hidden=true;
        if(!view){openView(canvas).then(()=>{last=performance.now();requestAnimationFrame(frame);});}
        writeBoardIdle();render();
    }
    function enter(leave){onLeave=leave;show('lesson');}
    function openDiary(){onLeave=null;show('diary');}
    // Other parts of the game (family.js) can open the diary: School.openDiary().
    const api={enter,openDiary,relayout,update,get obstacles(){return obstacles;},get spot(){return spot;},
        get data(){return data;},get view(){return view;},sendToSchool,daySubjects,subjects:L.subjects};
    globalThis.School=api;
    return api;
}
