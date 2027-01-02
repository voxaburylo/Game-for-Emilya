'use strict';
// Дом культуры (22.12.2026): сцена с представлением дня, кинозал, кружок с выставкой рисунков, игровая.
// Стены, дверь, крыша и камера — общие с магазинами (city-venues.js), здесь только своё:
//   layout — что где стоит и что твёрдое, facade — портик, fit — вещи в зале, VenueCrew.culture — люди.
// Занятия и память — culture-games.js. Вещи: culture/props.glb и city/inside/goods.glb (Poly Haven, CC0),
// бархат — velour_velvet (Poly Haven, CC0). Координаты: u — вдоль фасада, v — к двери (+Z), пол = 0.
const CultureHouse=(()=>{
    const RISE=.5,STAGE={x:4.5,back:-6.7,front:-3.6},STEP=.3,STAIR=.75;
    const rows=[-1.9,-.8,.3],seats=[.95,1.6,2.25],SEAT=.46;
    const pit={x:7,z:-4.7,w:3,d:3.3},table={x:-6.95,z:-1.3,w:1.9,d:.9},gameTable={x:7,z:.35,w:1.15,d:.7};
    const show={x:-6,z:3.5,w:3.4},shelf={x:6,z:3.5,w:2.6},host={x:1.75,z:4.9},poster={x:-1.75,z:5.6};
    const columns=[-5.6,-2.85,2.85,5.6],PORCH=2.1;
    // Места занятий героя: где встать, куда смотреть (0 — к сцене), сидя или стоя.
    const spots={
        cinema:{x:.95,z:-.8,yaw:0,pose:'sit',y:SEAT,from:{x:.3,z:-.8}},
        stage:{x:-1.1,z:-4.35,yaw:Math.PI,pose:'stand',y:RISE},
        club:{x:table.x+.45,z:table.z+.85,yaw:0,pose:'sit',y:SEAT,from:{x:table.x+.45,z:table.z+1.45}},
        play:{x:gameTable.x,z:gameTable.z+.85,yaw:0,pose:'stand',y:0}
    };
    const fits=o=>o.s==='culture'&&o.w>=18&&o.d>=14&&o.h>=5;
    // Высота пола над залом: ступеньки у середины сцены и сама сцена.
    function lift(u,v){
        if(Math.abs(u)<STAGE.x&&v<STAGE.front)return RISE;
        if(Math.abs(u)<STAIR&&v<STAGE.front+STEP*2)return v<STAGE.front+STEP?RISE*2/3:RISE/3;
        return 0;
    }
    function layout(o,{solid,place,pots,point}){
        const Z=o.d/2;
        // Край сцены: подняться можно только по ступенькам.
        for(const k of [-1,1]){
            solid(k*(STAGE.x+STAIR)/2,STAGE.front,STAGE.x-STAIR,.12);
            solid(k*STAGE.x,(STAGE.back+STAGE.front)/2,.12,STAGE.front-STAGE.back);
            for(const z of rows)solid(k*1.6,z+.04,1.95,.5);
            pots.push({x:k*(o.w/2-.7),z:Z-.75});solid(k*(o.w/2-.7),Z-.75,.64,.64);
        }
        // Бассейн с шариками: вход спереди.
        solid(pit.x-pit.w/2,pit.z,.16,pit.d);solid(pit.x+pit.w/2,pit.z,.16,pit.d);solid(pit.x,pit.z-pit.d/2,pit.w,.16);
        solid(table.x,table.z,table.w,table.d);solid(gameTable.x,gameTable.z,gameTable.w,gameTable.d);
        solid(show.x,show.z,show.w,.16);solid(shelf.x,shelf.z,shelf.w,.36);solid(poster.x,poster.z,.8,.3);
        for(const x of columns)solid(x,Z+PORCH-.35,.56,.56);
        place('wooden_display_shelves_01',-o.w/2+.55,-4.75,.5,2.05,1.7,0);
        place('standing_chalkboard_01',-5.35,-3.2,.82,1.38,.69,.35);
        for(const x of [table.x-.45,table.x+.45])place('painted_wooden_chair_02',x,table.z+.86,.44,.92,.46,Math.PI);
        place('Ottoman_01',gameTable.x+1.15,gameTable.z,.6,.42,.6);
        return {counter:point(0,4.1)};
    }

    // ---------- общие кусочки ----------
    const holder={};
    function velvet(THREE,tex,shared,color){
        const key='v'+color;
        if(!holder[key]){
            const map=tex('culture/velvet.webp');map.wrapS=map.wrapT=THREE.RepeatWrapping;
            holder[key]=new THREE.MeshLambertMaterial({map,color,side:THREE.DoubleSide});
        }
        shared.add(holder[key]);return holder[key];
    }
    // Занавес складками: лента-волна, картинка бархата по метрам.
    function drape(THREE,w,h,folds,depth=.09,swag=0){
        const n=folds*8,g=new THREE.PlaneGeometry(w,h,n,3),p=g.attributes.position,uv=g.attributes.uv;
        for(let i=0;i<p.count;i++){
            const t=p.getX(i)/w+.5,low=.5-p.getY(i)/h;
            p.setZ(i,Math.sin(t*folds*Math.PI*2)*depth*(.55+.45*low));
            if(swag)p.setY(i,p.getY(i)-swag*low*Math.abs(Math.sin(t*Math.PI*3)));
            uv.setXY(i,uv.getX(i)*w*1.4,uv.getY(i)*h*.7);
        }
        g.computeVertexNormals();return g;
    }
    function add(THREE,parent,geometry,material,x=0,y=0,z=0,ry=0){
        const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);m.rotation.y=ry;m.receiveShadow=true;parent.add(m);return m;
    }
    function picture(THREE,w,h,draw){
        const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d',{willReadFrequently:true});
        if(g)draw(g,w,h);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
    }
    const image=src=>new Promise(ok=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>ok(null);i.src=src;});

    // Расписной задник сцены: как в настоящем театре, свой на каждый день.
    function backdrop(g,w,h,scene){
        let s=71;const rnd=()=>((s=Math.imul(s^s>>>15,2246822519)^Math.imul(s^s>>>13,3266489917))>>>0)/4294967296;
        const sky={castle:['#e7a77c','#f6dfb6'],meadow:['#7fb2d6','#e8f0df'],city:['#2b3558','#c77b62'],forest:['#8fae9b','#e6e6c6'],night:['#0f1738','#3b3f78'],lights:['#2a1238','#8a2f5f'],snow:['#8ea6c4','#eef2f6']}[scene];
        const f=g.createLinearGradient(0,0,0,h*.8);f.addColorStop(0,sky[0]);f.addColorStop(1,sky[1]);g.fillStyle=f;g.fillRect(0,0,w,h);
        const hill=(y,a,c)=>{g.fillStyle=c;g.beginPath();g.moveTo(0,h);for(let x=0;x<=w;x+=8)g.lineTo(x,y+Math.sin(x/w*7+a)*h*.05+Math.sin(x/w*17+a*3)*h*.015);g.lineTo(w,h);g.fill();};
        const fir=(x,y,k,c)=>{g.fillStyle=c;for(let i=0;i<4;i++){g.beginPath();g.moveTo(x,y-k+i*k*.2);g.lineTo(x-k*(.13+i*.07),y-k*.6+i*k*.2);g.lineTo(x+k*(.13+i*.07),y-k*.6+i*k*.2);g.fill();}};
        const stars=n=>{for(let i=0;i<n;i++){g.fillStyle=`rgba(255,250,220,${.4+rnd()*.6})`;g.beginPath();g.arc(rnd()*w,rnd()*h*.6,.8+rnd()*1.8,0,7);g.fill();}};
        if(scene==='castle'){
            hill(h*.62,1,'#b98f7d');g.fillStyle='#6d5262';
            for(const [x,k,t] of [[.4,.13,.3],[.5,.2,.2],[.62,.11,.34],[.32,.08,.42],[.7,.07,.44]]){
                g.fillRect(w*(x-k/4),h*t,w*k/2,h*.5);g.beginPath();g.moveTo(w*(x-k/3),h*t);g.lineTo(w*x,h*(t-.15));g.lineTo(w*(x+k/3),h*t);g.fill();}
            g.fillStyle='#f7d98a';for(let i=0;i<16;i++)g.fillRect(w*(.33+rnd()*.36),h*(.42+rnd()*.18),w*.007,h*.025);
            hill(h*.74,3,'#6e7a4e');hill(h*.86,5,'#4c5a38');
        }else if(scene==='meadow'){
            hill(h*.55,1,'#9db98a');hill(h*.66,3,'#7fa35f');hill(h*.78,5,'#5e8a45');
            for(let i=0;i<150;i++){const y=.72+rnd()*.27,r=w*.003+y*w*.004;g.fillStyle='#e9b51f';g.beginPath();g.arc(rnd()*w,h*y,r*1.7,0,7);g.fill();g.fillStyle='#5a3a1c';g.beginPath();g.arc(rnd()*w,h*y,r*.6,0,7);g.fill();}
        }else if(scene==='city'){
            for(let i=0;i<22;i++){const x=i*w/21-w*.03,k=h*(.25+rnd()*.3);g.fillStyle=['#3c3f5c','#4b4662','#2f3450'][i%3];g.fillRect(x,h*.85-k,w*.055,k);
                g.fillStyle='#ffd98a';for(let j=0;j<14;j++)if(rnd()<.5)g.fillRect(x+w*.006+(j%3)*w*.015,h*.87-k+Math.floor(j/3)*h*.05,w*.007,h*.018);}
            g.fillStyle='#26263a';g.fillRect(0,h*.85,w,h*.15);
        }else if(scene==='night'){stars(170);g.fillStyle='#f5ecc4';g.beginPath();g.arc(w*.76,h*.26,h*.12,0,7);g.fill();g.fillStyle='#252a5a';g.beginPath();g.arc(w*.735,h*.235,h*.11,0,7);g.fill();hill(h*.76,2,'#1f2b4e');hill(h*.86,4,'#141d38');
        }else if(scene==='lights'){for(let i=0;i<60;i++){const r=h*(.02+rnd()*.07),x=rnd()*w,y=rnd()*h,q=g.createRadialGradient(x,y,0,x,y,r),c=['255,190,90','90,200,255','255,110,170','150,255,170'][i%4];q.addColorStop(0,`rgba(${c},.85)`);q.addColorStop(1,`rgba(${c},0)`);g.fillStyle=q;g.fillRect(x-r,y-r,r*2,r*2);}
        }else{
            const snow=scene==='snow';hill(h*.6,1,snow?'#c9d5e2':'#a9bd9b');
            for(let i=0;i<34;i++)fir(rnd()*w,h*(.72+rnd()*.06),h*(.16+rnd()*.14),snow?'#5f7a83':'#6f8f72');
            for(let i=0;i<16;i++)fir(rnd()*w,h*(.86+rnd()*.06),h*(.3+rnd()*.2),snow?'#38565c':'#3f6145');
            hill(h*.84,4,snow?'#f3f6fa':'#6a7f4a');
            if(snow)for(let i=0;i<220;i++){g.fillStyle='rgba(255,255,255,.85)';g.beginPath();g.arc(rnd()*w,rnd()*h,.8+rnd()*2,0,7);g.fill();}
        }
    }

    // ---------- фасад: портик с колоннами и фронтоном, афиша у входа ----------
    function facade(THREE,{o,roof,front,merger,details,plaster,cream,tex,shared}){
        const Z=o.d/2,z=Z+PORCH-.35,b=details.batch(),white=0xf1ede2,shade=0xd9d3c4,W=columns[3]*2+1.3,top=4.55;
        details.skyline(o,b,roof);
        const shaft=new THREE.CylinderGeometry(.21,.26,top-.62,14,1,true);
        for(const x of columns){
            b.add(shaft,white,x,.3+(top-.62)/2,z);
            b.box(shade,x,.08,z,.72,.16,.72);b.can(white,x,.23,z,.31,.14,.31);
            b.can(white,x,top-.27,z,.29,.1,.29);b.box(shade,x,top-.14,z,.68,.16,.68);
            // Пилястры на стене напротив колонн.
            b.box(white,x,top/2,Z+.05,.42,top,.14);
        }
        // Антаблемент, плита над крыльцом и фронтон.
        b.box(white,0,top+.17,Z+PORCH/2-.02,W,.46,PORCH+.1);b.box(shade,0,top+.43,Z+PORCH/2+.02,W+.3,.09,PORCH+.36);
        const peak=top+2.05,zf=Z+PORCH-.08,zb=Z-.1,a=W/2+.12,y=top+.47;
        b.face(0xe9ddbd,[-a+.3,y,zf-.12],[a-.3,y,zf-.12],[0,peak-.16,zf-.12]);
        for(const k of [-1,1]){
            const e=[k*a,y,zf+.1],m=[0,peak,zf+.1],eb=[k*a,y,zb],mb=[0,peak,zb];
            k<0?b.face(0x9b9fa0,e,m,mb,eb):b.face(0x9b9fa0,m,e,eb,mb);
            const len=Math.hypot(a,peak-y);
            b.box(white,k*a/2,(y+peak)/2-.05,zf,len,.17,.24,0,0,-k*Math.atan2(peak-y,a));
        }
        // Лепнина: лира в венке.
        const gold=0xc49a4c,gy=top+1.17,ring=new THREE.TorusGeometry(.44,.05,6,28);
        b.add(ring,gold,0,gy,zf-.06);
        const horn=new THREE.TorusGeometry(.26,.032,6,14,Math.PI);b.add(horn,gold,0,gy-.02,zf-.05,1,1.1,1,0,0,Math.PI);
        for(const x of [-.09,0,.09])b.box(gold,x,gy+.02,zf-.05,.018,.5,.018);b.box(gold,0,gy+.27,zf-.05,.6,.045,.03);
        b.finish(roof).castShadow=true;
        // Афиша дня на улице, видна с тротуара.
        const f=details.batch(),px=4.2,pz=Z+PORCH+.75;
        f.box(0x4a3527,px,1.12,pz,1.5,2.0,.1);for(const k of [-1,1])f.box(0x3a2a20,px+k*.66,.35,pz,.09,.9,.09);
        f.finish(roof);
        const map=picture(THREE,256,352,(g,w,h)=>posterBase(g,w,h));
        add(THREE,roof,new THREE.PlaneGeometry(1.32,1.82),new THREE.MeshLambertMaterial({map}),px,1.12,pz+.056);
        fillPoster(map);
    }
    function posterBase(g,w,h){
        const p=CultureGames.programme();g.fillStyle='#f6ecd2';g.fillRect(0,0,w,h);
        g.save();g.translate(12,12);backdrop(g,w-24,h*.5,p.show.scene);g.restore();
        g.fillStyle='#f6ecd2';g.fillRect(0,h*.5+12,w,h);g.strokeStyle='#a03a32';g.lineWidth=7;g.strokeRect(6,6,w-12,h-12);
    }
    async function fillPoster(map){
        const p=CultureGames.programme(),g=map.image.getContext('2d');if(!g)return;
        const [big,...small]=await Promise.all([p.show.icon,CultureGames.icons.cinema,CultureGames.icons.club,CultureGames.icons.play].map(image));
        const w=map.image.width,h=map.image.height;
        g.fillStyle='#fffaf0';g.beginPath();g.arc(w/2,h*.29,w*.24,0,7);g.fill();
        if(big)g.drawImage(big,w*.31,h*.29-w*.19,w*.38,w*.38);
        small.forEach((i,k)=>{if(i)g.drawImage(i,w*(.09+k*.28),h*.66,w*.25,w*.25);});
        map.needsUpdate=true;
    }

    // ---------- зал ----------
    const live={};
    function fit(THREE,{o,plan,inside,sides,details,merger,lining,batch=()=>details.batch(),tex,lambert,shared,goods,gltf,mobile}){
        const X=o.w/2,Z=o.d/2,p=CultureGames.programme(),b=batch(),st=goods.stock(),decor=[];
        const red=velvet(THREE,tex,shared,0xb3202a),dark=velvet(THREE,tex,shared,0x7e151d);
        const wood=lambert({map:tex('decor/herringbone_parquet.jpg')}),boards=lambert({map:tex('decor/oak_wood_planks.jpg')});
        // Сцена и ступеньки.
        merger().box(STAGE.x*2,.05,STAGE.front-STAGE.back,0,RISE-.025,(STAGE.front+STAGE.back)/2,0,1.6).mesh(boards,inside).receiveShadow=true;
        b.box(0x5b3425,0,RISE/2-.02,STAGE.front-.02,STAGE.x*2,RISE-.04,.05);
        for(const k of [-1,1])b.box(0x5b3425,k*(STAGE.x-.02),RISE/2-.02,(STAGE.front+STAGE.back)/2,.05,RISE-.04,STAGE.front-STAGE.back);
        const steps=merger();for(let i=0;i<2;i++)steps.box(STAIR*2,RISE*(2-i)/3,STEP,0,RISE*(2-i)/6,STAGE.front+STEP*(i+.5),0,1.6);steps.mesh(boards,inside).receiveShadow=true;
        // Лампочки рампы вдоль края.
        for(let i=0;i<14;i++){const x=(i-6.5)*.62;if(Math.abs(x)>STAIR)b.can(0xfff0c0,x,RISE+.03,STAGE.front-.12,.05,.05,.05);}
        // Ковровая дорожка от двери к сцене.
        add(THREE,inside,new THREE.PlaneGeometry(1.3,Z-STAGE.front-STEP*2-.5).rotateX(-Math.PI/2),dark,0,.012,(Z+STAGE.front+STEP*2-.4)/2);
        // Кресла кинозала: один раз построить, дальше повторы одним вызовом.
        const chairs=[];for(const z of rows)for(const k of [-1,1])for(const x of seats)chairs.push([k*x,z]);
        const cloth=merger(),frame=details.batch();
        cloth.box(.5,.13,.46,0,.4,-.01,0,.6);cloth.add(new THREE.BoxGeometry(.5,.56,.11),0,.75,.25,0,.12);cloth.add(new THREE.CylinderGeometry(.055,.055,.5,10),0,1.03,.285,0,0,Math.PI/2);
        for(const k of [-1,1]){frame.box(0x3a2720,k*.29,.32,.05,.05,.64,.42);frame.box(0x6b4630,k*.29,.655,.03,.075,.035,.44);}
        const M=new THREE.Matrix4();
        for(const [g,m] of [[cloth.geometry(),red],[frame.geometry(),details.paint]]){
            const mesh=new THREE.InstancedMesh(g,m,chairs.length);chairs.forEach(([x,z],i)=>mesh.setMatrixAt(i,M.makeTranslation(x,0,z)));
            mesh.receiveShadow=true;mesh.castShadow=!mobile;mesh.name='culture-seats';mesh.computeBoundingSphere?.();inside.add(mesh);
        }
        // Кружок: стол, краски, полка с поделками.
        table3(b,table,.74,0x9a6b43);table3(b,gameTable,.56,0xb98a58);
        for(const [k,c] of [[-.45,'#d8432f'],[-.2,'#f6cf3c'],[.05,'#3f8fd2'],[.3,'#58a847']])b.can(new THREE.Color(c).getHex(),table.x+k,.79,table.z-.2,.035,.07,.035);
        for(const k of [-.45,.45])b.box(0xfdfbf4,table.x+k,.748,table.z+.18,.3,.006,.4,k*.3);
        st.put('stationery',table.x+.72,.745,table.z-.2,{s:1.1,ry:.4});st.put('football',pit.x-1.2,0,-2.4,{s:1});st.put('duck',shelf.x+.95,.43,shelf.z+.02,{h:.24,ry:Math.PI*.1});
        // Игровой стол и кубики.
        const cubes=[0xc8483a,0x3d7fb5,0xe0ad35,0x5a9a4e,0x8a5fa8];
        for(let i=0;i<7;i++)b.box(cubes[i%5],gameTable.x-.35+(i%4)*.17+(i>3?.08:0),.62+(i>3?.12:0),gameTable.z-.12,.12,.12,.12,(i*7%5-2)*.09);
        for(let i=0;i<5;i++)b.box(cubes[(i+2)%5],5.75+i%3*.42,.11,-1.3-(i>2?.35:0),.22,.22,.22,i*.5);
        // Мягкий бортик бассейна и коврик игровой.
        b.box(0x8fa9a0,pit.x,.008,-1.7,3.2,.014,5.6);
        const L=pit.x-pit.w/2,R=pit.x+pit.w/2,B=pit.z-pit.d/2,F=pit.z+pit.d/2;
        for(const [c,x,z,w,d] of [[0x2f6f9a,L,pit.z,.18,pit.d],[0x2f6f9a,R,pit.z,.18,pit.d],[0xd0a43a,pit.x,B,pit.w+.18,.18]])b.box(c,x,.24,z,w,.48,d);
        for(const k of [-1,1])b.box(0xd0a43a,pit.x+k*(pit.w/2-.45),.17,F,.9,.34,.18);b.box(0xc8483a,pit.x,.04,F,1.2,.08,.18);
        // Стенд выставки и полка кубков смотрят на дверь.
        b.box(0x5a4030,show.x,1.42,show.z,show.w,1.7,.07);for(const k of [-1,1]){b.box(0x3c2a20,show.x+k*(show.w/2-.1),.3,show.z,.07,.62,.07);b.box(0x3c2a20,show.x+k*(show.w/2-.1),.03,show.z,.09,.06,.5);}
        for(const y of [.4,1.05,1.7])b.box(0x6b4630,shelf.x,y,shelf.z,shelf.w,.045,.34);
        for(const k of [-1,0,1])b.box(0x55372a,shelf.x+k*(shelf.w/2-.02),.95,shelf.z,.045,1.9,.34);b.box(0x4a3024,shelf.x,.95,shelf.z-.16,shelf.w,1.9,.025);
        // Афиша у входа.
        b.box(0x4a3527,poster.x,1.12,poster.z,.8,1.12,.06);for(const k of [-1,1])b.box(0x3a2a20,poster.x+k*.32,.3,poster.z,.05,.6,.28);
        const map=picture(THREE,256,352,(g,w,h)=>posterBase(g,w,h));fillPoster(map);
        add(THREE,inside,new THREE.PlaneGeometry(.72,1),lambert({map}),poster.x,1.13,poster.z+.036);
        // Стены: панель из дерева, занавес и задник держатся за заднюю стену и прячутся вместе с ней.
        for(const {nx,nz,side} of sides){
            const h=new THREE.Group(),w=batch(),span=(nx?o.d:o.w)-.48;h.name='venue-wall-decor';side.add(h);decor.push(h);
            h.position.set(nx*(X-.24),0,nx?0:-Z+.24);h.rotation.y=-nx*Math.PI/2;
            // Светлая штукатурка внутри: та же обшивка с вырезами под окна, что в магазинах.
            lining(h,{low:'plain',lowColor:0xf1e6cf,top:0xf6ecd8},span,CITY_ROOM_CUT-.01,nx?citySideWindows(o.d).map(w=>({u:nx*w.z,width:w.width})):[]);
            w.box(0x8a5a3a,0,.42,.02,span,.84,.03);w.box(0x5b3425,0,.86,.035,span,.06,.06);w.box(0x5b3425,0,.06,.035,span,.12,.05);
            for(let x=-span/2+.5;x<span/2;x+=1)w.box(0x744830,x,.44,.037,.04,.7,.012);
            w.box(0xefe6d2,0,3.8,.04,span,.14,.09);
            w.finish(h);
            if(nz===-1){
                const back=h.position.z;
                add(THREE,h,drape(THREE,STAGE.x*2,3.3,mobile?16:24),dark,0,RISE+1.65,.14);
                const scene=picture(THREE,768,432,(g,a,c)=>backdrop(g,a,c,p.show.scene));
                add(THREE,h,new THREE.PlaneGeometry(4.9,2.75),new THREE.MeshLambertMaterial({map:scene,emissive:0xffffff,emissiveMap:scene,emissiveIntensity:.25}),0,RISE+1.62,.36).name='culture-screen';
                for(const k of [-1,1])add(THREE,h,drape(THREE,1.5,3.35,6,.11),red,k*(STAGE.x-.62),RISE+1.68,STAGE.front-.35-back);
                add(THREE,h,drape(THREE,STAGE.x*2+.1,.62,24,.05,.13),red,0,3.62,STAGE.front-.22-back);
            }
        }
        // Два луча на сцену: светящиеся конусы, без новых источников света.
        const beam=new THREE.MeshBasicMaterial({color:0xffe7ae,transparent:true,opacity:.075,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide});
        for(const k of [-1,1]){
            b.can(0x2b2b2e,k*3.4,3.6,-2.5,.12,.3,.12);
            const from=new THREE.Vector3(k*3.4,3.55,-2.5),to=new THREE.Vector3(-k*.4,RISE,-5),d=to.clone().sub(from);
            const cone=new THREE.Mesh(new THREE.CylinderGeometry(.09,.85,d.length(),20,1,true),beam);
            cone.position.copy(from).addScaledVector(d,.5);cone.quaternion.setFromUnitVectors(new THREE.Vector3(0,-1,0),d.normalize());cone.raycast=()=>{};cone.renderOrder=3;inside.add(cone);
        }
        b.finish(inside);
        const pots=plan.pots.map(q=>[q.x,q.z]);for(const [x,z] of pots)st.put('plant',x,0,z,{s:1.25});
        if(p.show.prop==='duck')st.put('duck',2.4,RISE+.3,-4.9,{h:.35,ry:.4});   // утка из шляпы фокусника
        // На нижних полках — мелочи дома культуры, верхние ждут кубков.
        st.put('teaset',shelf.x-.75,.425,shelf.z,{s:1});st.put('pillows',shelf.x+.3,.425,shelf.z,{s:.6});
        st.finish(inside);
        const room=live.room={props:null,balls:balls(THREE,inside,mobile),art:null,cups:null};
        art(THREE,room,inside);
        if(gltf)gltf.load('culture/props.glb',({scene})=>{
            if(!inside.parent)return;
            scene.traverse(m=>{if(m.isMesh){m.material=props(THREE,m.material,shared);m.userData.sharedGeo=true;m.castShadow=!mobile;m.receiveShadow=true;}});
            room.props=Object.fromEntries(scene.children.map(c=>[c.name,c]));
            const put=(name,x,y,z,h,ry=0)=>{const s=room.props[name];if(!s)return;const c=s.clone();c.scale.multiplyScalar(h);c.position.set(x,y,z);c.rotation.y=ry;inside.add(c);return c;};
            put('projector',-4.05,.98,1.35,1.2,Math.PI);put('elephant',-X+.55,1.1,-4.4,1.9,Math.PI/2);put('bust',-X+.55,.42,-5.05,.8,Math.PI/2);put('spray',-X+.55,1.72,-4.5,1,Math.PI/2);
            const prop=p.show.prop;if(prop==='boombox')put('boombox',2.7,RISE,-5.2,1.25,-.3);
            trophies(THREE,room,inside);room.ready?.(room.props);
        },undefined,()=>{});
        // Тумба проектора за последним рядом.
        const c=batch();c.box(0x4a3024,-4.05,.49,1.35,.55,.98,.75);
        if(p.show.prop==='duck'){c.can(0x17171b,2.4,RISE+.16,-4.9,.2,.32,.2);c.can(0x17171b,2.4,RISE+.01,-4.9,.32,.02,.32);c.can(0x9c2530,2.4,RISE+.06,-4.9,.205,.06,.205);}
        c.finish(inside);
        room.off=CultureGames.onChange(()=>{if(!inside.parent)return room.off();art(THREE,room,inside);trophies(THREE,room,inside);});
        return decor;
    }
    function table3(b,t,h,c){
        b.box(c,t.x,h-.02,t.z,t.w,.045,t.d);for(const i of [-1,1])for(const j of [-1,1])b.box(0x5b3f2b,t.x+i*(t.w/2-.07),(h-.04)/2,t.z+j*(t.d/2-.07),.06,h-.04,.06);
    }
    function props(THREE,m,shared){holder.props??=new THREE.MeshLambertMaterial({map:m.map,side:THREE.DoubleSide});shared.add(holder.props);return holder.props;}
    // Рисунки ребёнка: одна картинка на весь стенд. Пустые места — бледные контуры раскрасок.
    function art(THREE,room,inside){
        const s=CultureGames.load(),n=4,cell=192;
        const map=picture(THREE,cell*n,cell*2,(g,w,h)=>{
            g.fillStyle='#5a4030';g.fillRect(0,0,w,h);
            const c=document.createElement('canvas');c.width=c.height=cell-28;const q=c.getContext('2d',{willReadFrequently:true});
            for(let i=0;i<n*2;i++){
                const x=i%n*cell+14,y=Math.floor(i/n)*cell+14,a=s.art[s.art.length-1-i];
                g.fillStyle='#d8c39a';g.fillRect(x-6,y-6,cell-16,cell-16);g.fillStyle='#f4efe2';g.fillRect(x,y,cell-28,cell-28);
                if(a&&q){CultureGames.paintArt(q,a,cell-28);g.drawImage(c,x,y);}
                // Пустое место ждёт рисунка: бледный контур одной из раскрасок.
                else if(q){CultureGames.outline(q,CultureGames.templates[i%CultureGames.templates.length],cell-28);g.globalAlpha=.34;g.drawImage(c,x,y);g.globalAlpha=1;}
            }
        });
        if(room.art){room.art.material.map.dispose();room.art.material.map=map;return;}
        room.art=add(THREE,inside,new THREE.PlaneGeometry(show.w-.12,(show.w-.12)/2),new THREE.MeshLambertMaterial({map}),show.x,1.42,show.z+.04);room.art.name='culture-art';
    }
    function trophies(THREE,room,inside){
        const src=room.props?.goblet;if(!src)return;
        room.cups?.removeFromParent();const g=room.cups=new THREE.Group();inside.add(g);
        for(let i=0;i<CultureGames.cups(CultureGames.load());i++){const c=src.clone();c.position.set(shelf.x-1.05+(i%5)*.52,i<5?1.73:1.08,shelf.z+.02);c.rotation.y=i;g.add(c);}
    }
    // Шарики: каждый на пружинке у своего места, герой и дети расталкивают их.
    function balls(THREE,inside,mobile){
        const n=mobile?90:170,r=.115,mesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(r,1),new THREE.MeshLambertMaterial(),n),list=[],M=new THREE.Matrix4();
        const c=[0xc8483a,0x3d7fb5,0xe0ad35,0x5a9a4e,0xd9d5cc].map(x=>new THREE.Color(x));
        let s=5;const rnd=()=>((s=Math.imul(s^s>>>15,2246822519)^Math.imul(s^s>>>13,3266489917))>>>0)/4294967296;
        for(let i=0;i<n;i++){
            const x=pit.x+(rnd()-.5)*(pit.w-.42),z=pit.z+(rnd()-.5)*(pit.d-.42),y=r+rnd()*.2;
            list.push({x,y,z,hx:x,hy:y,hz:z,vx:0,vy:0,vz:0});mesh.setColorAt(i,c[i%5]);mesh.setMatrixAt(i,M.makeTranslation(x,y,z));
        }
        mesh.name='culture-balls';mesh.receiveShadow=true;mesh.frustumCulled=false;inside.add(mesh);
        let awake=0;
        return {list,mesh,update(dt,bodies){
            const near=bodies.filter(p=>Math.abs(p.x-pit.x)<pit.w/2+.4&&Math.abs(p.z-pit.z)<pit.d/2+.4&&p.moving);
            if(near.length)awake=1.6;else if((awake-=dt)<=0)return false;
            dt=Math.min(dt,.05);
            const lx=pit.w/2-.2,lz=pit.d/2-.2;
            list.forEach((q,i)=>{
                for(const p of near){
                    const dx=q.x-p.x,dz=q.z-p.z,d=Math.hypot(dx,dz);if(d>.42)continue;
                    const k=(.42-d)*26/Math.max(d,.05);q.vx+=dx*k*dt*6;q.vz+=dz*k*dt*6;if(q.y<.4)q.vy+=dt*26*(.6+i%5*.2);
                }
                q.vx+=(q.hx-q.x)*9*dt;q.vz+=(q.hz-q.z)*9*dt;q.vy-=9.8*dt;
                const f=Math.exp(-dt*3);q.vx*=f;q.vz*=f;
                q.x=Math.max(pit.x-lx,Math.min(pit.x+lx,q.x+q.vx*dt));q.z=Math.max(pit.z-lz,Math.min(pit.z+lz,q.z+q.vz*dt));q.y+=q.vy*dt;
                if(q.y<q.hy){q.y=q.hy;q.vy=q.vy<-.8?-q.vy*.42:0;}
                mesh.setMatrixAt(i,M.makeTranslation(q.x,q.y,q.z));
            });
            mesh.instanceMatrix.needsUpdate=true;return true;
        }};
    }

    // ---------- люди ----------
    // Танец поверх обычного клипа: поворот костей в осях мира, перед следующим кадром возвращаем как было.
    function dancer(THREE,actor){
        const j=actor.joints,q=new THREE.Quaternion(),pq=new THREE.Quaternion(),axis=new THREE.Vector3(),saved=[];
        function turn(bone,x,y,z,a){
            if(!bone)return;saved.push([bone,bone.quaternion.clone()]);
            axis.set(x,y,z).transformDirection(actor.body.matrixWorld);bone.parent.getWorldQuaternion(pq);
            q.setFromAxisAngle(axis,a);bone.quaternion.premultiply(pq.clone().invert().multiply(q).multiply(pq));bone.updateWorldMatrix(false,true);
        }
        return {before(){while(saved.length){const [b,k]=saved.pop();b.quaternion.copy(k);}},
            after(t,style,k=1){
                const s=Math.sin(t*(style==='dance'?5.2:2.1)),c=Math.cos(t*(style==='dance'?2.6:1.05));
                turn(j.spine,0,0,1,s*.09*k);turn(j.chest,0,1,0,c*.16*k);
                // Модель смотрит в −Z: правая рука со стороны +X, левая со стороны −X.
                const up=style==='dance'?[1.5+s*.75,1.5-s*.75]:style==='magic'?[1.1+c*.5,.35]:[.55+Math.max(0,s)*.6,.55+Math.max(0,-s)*.6];
                turn(j.upperarmr,0,0,1,up[0]*k);turn(j.upperarml,0,0,1,-up[1]*k);
                turn(j.lowerarmr,0,0,1,.5*k);turn(j.lowerarml,0,0,1,-.5*k);
            }};
    }
    function crew(THREE,{inside,plan,item:o,shared,mobile}){
        const Kit=VenueCrewKit,p=CultureGames.programme(),people=[],head=new THREE.Vector3(),eye=new THREE.Vector3(),hero={x:0,z:o.d/2,moving:false};
        let disposed=false,time=0,tune=6,leading=null,clapping=0;
        const kid=1.2,sit=h=>SEAT*(1-h/1.72);
        function join(role,look,height,x,y,z,yaw,act){
            const who={role,act,x,y,z,yaw,actor:null,seed:people.length*1.7,anim:null,left:0};people.push(who);
            Kit.person(THREE,look,height).then(actor=>{
                if(disposed)return Kit.release(THREE,actor.body,shared);
                who.actor=actor;who.dance=role==='artist'?dancer(THREE,actor):null;
                const b=who.body=actor.body;b.name='culture-'+role;if(role==='viewer'||role==='painter')who.y+=Kit.seat(actor);b.position.set(x,who.y,z);b.rotation.y=yaw;b.traverse(m=>{if(m.isMesh)m.castShadow=!mobile;});inside.add(b);
                who.bubble=Kit.bubble(THREE);inside.add(who.bubble.sprite);
                if(who===people[0])give(who);
            }).catch(e=>console.warn('Дом культуры: житель не загрузился',e));
            return who;
        }
        // Сегодняшние артисты, ведущий кружка, дети в зале, у стола и у шариков. На телефоне трое взрослых и ребёнок.
        const cast=p.show.people;
        join('artist',cast[0],1.7,.55,RISE,-4.75,Math.PI,'stage');
        if(!mobile){join('artist',cast[1],1.64,-2.25,RISE,-5.15,Math.PI,'stage');join('artist',cast[2],1.72,2.05,RISE,-5.3,Math.PI,'stage');}
        join('teacher',4,1.68,table.x-.1,0,table.z-.85,Math.PI,'club');
        join('viewer',6,kid,-1.6,sit(kid),-1.9,0,'cinema');
        if(!mobile){join('viewer',3,kid+.06,1.6,sit(kid+.06),-1.9,0,'cinema');join('painter',0,kid,table.x-.45,sit(kid),table.z+.82,0,'club');join('player',7,kid,pit.x+.5,.03,pit.z+.2,Math.PI,'play');}
        join('host',1,1.7,host.x,0,host.z,Math.PI,'board');
        // Укулеле в руках у певца.
        function give(who){
            const src=live.room?.props?.ukulele;if(p.show.prop!=='ukulele'||!who?.actor||who.held)return;
            if(!src){if(live.room)live.room.ready=()=>give(who);return;}
            const u=who.held=src.clone(),chest=who.actor.joints.chest||who.actor.joints.spine;if(!chest)return;
            who.body.updateWorldMatrix(true,true);chest.getWorldPosition(head);who.body.worldToLocal(head);
            who.body.add(u);u.position.set(head.x+.12,head.y-.2,head.z-.2);u.rotation.set(0,Math.PI,-1.15);u.scale.multiplyScalar(1.15);chest.attach(u);
        }
        // Значок над местом занятия: одно нажатие — и герой идёт туда.
        const pins=typeof document==='undefined'?[]:[...CultureGames.ACTS.map(id=>({id,...spots[id],y:id==='stage'?2.9:1.75})),{id:'board',x:host.x,z:host.z,y:2.1}].map(s=>{
            const el=document.createElement('button');el.type='button';el.className='culture-pin';el.dataset.act=s.id;el.hidden=true;
            el.onclick=()=>go(s.id);document.body.append(el);return {...s,el};
        });
        let waiting=null;
        function go(id){
            if(id==='board')return CultureGames.board(go);
            const acts=globalThis.objectActs,s=spots[id],at=plan.point(s.x,s.z),from=s.from?plan.point(s.from.x,s.from.z):at;
            if(!acts?.perform||!globalThis.walkResident)return;
            inside.getWorldPosition(eye);const spot={x:at.x,z:at.z,y:eye.y+s.y,yaw:(o.r||0)+s.yaw,pose:s.pose};
            stopWaiting();
            // Занятие открывается, когда герой дошёл и сел (или встал на своё место).
            const started=e=>{if(e.detail.phase!=='start')return;stopWaiting();waiting={timer:setTimeout(()=>{waiting=null;if(!disposed)start(id);},s.pose==='sit'?1100:500)};};
            window.addEventListener('walk:act',started);waiting={started};
            acts.perform('sit',{spot,approach:from,mood:s.pose==='sit'?'sit':'idle',label:CultureGames.names[id],valid:()=>!disposed});
        }
        function stopWaiting(){if(!waiting)return;if(waiting.started)window.removeEventListener('walk:act',waiting.started);clearTimeout(waiting.timer);waiting=null;}
        function start(id){
            const closed=()=>{leading=null;globalThis.objectActs?.wake?.();};
            if(id!=='stage')return CultureGames[id](closed);
            leading=people[0];
            CultureGames.stage({closed,
                lead:m=>{leading?.actor?.gesture(m);},
                hero:m=>globalThis.walkCountryHelp?.(m),
                cheer:ok=>applause(ok)});
        }
        function applause(ok){
            clapping=ok?3:0;
            for(const w of people)if(w.actor){
                if(w.role==='viewer'){w.anim=ok?'sit_happy':'sit_wave';w.left=2.4;}
                else if(ok&&w.role!=='artist')w.actor.gesture('happy');
                if(ok&&w.role==='viewer')w.bubble.show('👏',2.2);
            }
            if(ok&&globalThis.GameAudio)for(let i=0;i<9;i++)GameAudio.burst(1500+i*90,900,.05,.03,{type:'noise',delay:i*.09+(i%3)*.02});
        }
        function update(dt,u,v,height=1.7){
            if(disposed)return;
            time+=dt;clapping-=dt;
            const inHall=Math.abs(u)<o.w/2&&Math.abs(v)<o.d/2;
            hero.moving=Math.hypot(u-hero.x,v-hero.z)>.004;hero.x=u;hero.z=v;
            inside.localToWorld(eye.set(u,height*.9+lift(u,v),v));
            for(const w of people){
                const a=w.actor;if(!a)continue;
                if(w.left>0&&(w.left-=dt)<=0)w.anim=null;
                w.dance?.before();
                if(w.role==='artist'){
                    const still=leading,style=p.show.style;
                    w.body.position.x=still?w.x:w.x+Math.sin(time*.45+w.seed)*.3;
                    w.body.position.y=w.y+(style==='dance'&&!still?Math.abs(Math.sin(time*5.2+w.seed))*.045:0);
                    w.body.rotation.y=Kit.turn(w.body.rotation.y,w.yaw+(still?0:Math.sin(time*.8+w.seed)*.4),dt,4);
                    a.play('idle',24,dt);w.body.updateWorldMatrix(true,true);
                    if(!still&&!w.held)w.dance.after(time+w.seed,style);
                }else{
                    const seated=w.role==='viewer'||w.role==='painter',d=Math.hypot(w.x-u,w.z-v);
                    if(!seated&&d<3.4&&!CultureGames.open){
                        w.body.rotation.y=Kit.turn(w.body.rotation.y,Math.atan2(w.x-u,w.z-v),dt);a.life?.lookAt(eye);
                        if(!w.met){w.met=true;a.gesture('wave');a.react('smile');}
                    }else{if(d>6)w.met=false;w.body.rotation.y=Kit.turn(w.body.rotation.y,w.yaw,dt);if(!seated)a.life?.lookAt(null);}
                    // Маленькие зрители время от времени смеются и хлопают.
                    if(w.role==='viewer'&&!w.anim&&(time+w.seed*4)%13<dt){w.anim='sit_laugh';w.left=2.2;}
                    if(w.role==='player'&&(time+w.seed)%6<dt)a.gesture('happy');
                    a.play(w.anim||(w.role==='painter'?'sit_cook':seated?'sit':'idle'),24,dt,undefined,seated);
                }
                a.joints.head.getWorldPosition(head);inside.worldToLocal(head);w.bubble.update(dt,head);
            }
            const kids=people.filter(w=>w.role==='player'&&w.actor).map(w=>({x:w.x,z:w.z,moving:(time+w.seed)%6<1.4}));
            live.room?.balls.update(dt,[hero,...kids]);
            // Мелодия дня: один раз, как вошёл, потом изредка.
            if(inHall&&!CultureGames.open&&globalThis.GameAudio?.music!==false&&(tune-=dt)<=0){tune=38;p.show.tune.forEach((f,i)=>GameAudio?.burst(f,f*.997,.42,.028,{type:'triangle',delay:i*.3,attack:.012}));}
            const busy=CultureGames.open||!inHall||!!waiting||globalThis.objectActs?.acting;
            const done=CultureGames.load().done;
            for(const q of pins){
                const near=!busy&&Math.hypot(q.x-u,q.z-v)<(q.id==='board'?4.5:13);q.el.hidden=!near;   // от двери видны все занятия
                if(!near||!globalThis.WorldPins)continue;
                const at=inside.localToWorld(head.set(q.x,q.y,q.z));
                WorldPins.set(q.el,{img:q.id==='board'?p.show.icon:q.id==='stage'?p.show.icon:CultureGames.icons[q.id],label:CultureGames.names[q.id]||'Афиша',badge:done[q.id]?'✓':'',soft:true,room:true,at:{x:at.x,y:at.y,z:at.z}});
            }
        }
        function pick(caster,limit=Infinity){
            if(!inside.visible)return;
            let hit=null;
            for(const w of people){if(!w.actor)continue;const d=Kit.hitPerson(caster.ray,w.actor,limit);if(d!=null){limit=d;hit={distance:d,crew:()=>go(w.act)};}}
            for(const [name,id] of [['culture-screen','stage'],['culture-art','club'],['culture-balls','play'],['culture-seats','cinema']])
                scenery(name).forEach(m=>{const h=caster.intersectObject(m,false)[0];if(h&&h.distance<limit){limit=h.distance;hit={distance:h.distance,crew:()=>go(id)};}});
            return hit||undefined;
        }
        const found=new Map();
        function scenery(name){
            if(!found.has(name)){const l=[];inside.parent?.traverse(m=>{if(m.name===name)l.push(m);});if(!l.length)return l;found.set(name,l);}
            return found.get(name);
        }
        function dispose(){
            disposed=true;stopWaiting();CultureGames.close();
            for(const w of people){if(!w.actor)continue;w.held?.removeFromParent();Kit.release(THREE,w.actor.body,shared);w.bubble.sprite.removeFromParent();}
            people.length=0;for(const q of pins){globalThis.WorldPins?.clear(q.el);q.el.remove();}
        }
        return {update,pick,dispose,go,get people(){return people;}};
    }
    const crews=globalThis.VenueCrew=globalThis.VenueCrew||{};
    crews.culture=(THREE,opts)=>typeof loadForestActor==='function'?(live.crew=crew(THREE,opts)):null;
    return {fits,layout,lift,facade,fit,backdrop,balls,live,spots,stage:STAGE,pit,rows,seats,open:()=>live.crew?.go('board')};
})();
globalThis.CultureHouse=CultureHouse;
