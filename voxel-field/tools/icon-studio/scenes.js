// Маленькие 3D-сценки для кнопок стройки и мебели (задачи B1, B4, B8, C1 гида, 20.12.2026).
// Всё собирается из НАСТОЯЩИХ фактур и моделей игры: фундамент и стены — материалы сцены
// 'foundation-<id>' / 'wall-<id>', пол — материал пола игры, настил — доски Poly Haven из
// decor-data.js, забор — модель жердевого забора фермы (fence-rustic.js), мебель — furnitureShop.preview.
// Размеры как в игре: стена 2,6 м высотой и 0,16 м толщиной, цоколь 0,35 м (earth.js).
// Подключает shoot.py после studio.js. API: iconScenes.<имя>(…) → THREE.Group; iconScenes.cross(url) — красный крестик сверху.
window.iconScenes=(()=>{
    const T=THREE,sc=g.scene;
    const named=n=>{const o=sc.getObjectByName(n);if(!o)throw new Error('нет '+n);return Array.isArray(o.material)?o.material[0]:o.material;};
    const white=geo=>{const n=geo.attributes.position.count;if(!geo.attributes.color)geo.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(n*3).fill(1),3));return geo;};
    function metricBox(w,h,d,scale=1){
        const geo=new T.BoxGeometry(w,h,d),p=geo.attributes.position,n=geo.attributes.normal,uv=geo.attributes.uv;
        for(let i=0;i<p.count;i++){const ax=Math.abs(n.getX(i)),ay=Math.abs(n.getY(i));
            uv.setXY(i,(ax>.5?p.getZ(i):p.getX(i))*scale,(ay>.5?p.getZ(i):p.getY(i))*scale);}
        return white(geo);
    }
    // Коробка в мировых координатах: UV считаются уже после сдвига, чтобы кирпич шёл без шва.
    function box(group,m,scale,w,h,d,x,y,z){
        const geo=metricBox(w,h,d,1);geo.translate(x,y,z);
        const p=geo.attributes.position,n=geo.attributes.normal,uv=geo.attributes.uv;
        for(let i=0;i<p.count;i++){const ax=Math.abs(n.getX(i)),ay=Math.abs(n.getY(i));
            uv.setXY(i,(ax>.5?p.getZ(i):p.getX(i))*scale,(ay>.5?p.getZ(i):p.getY(i))*scale);}
        const o=new T.Mesh(geo,m);o.castShadow=o.receiveShadow=true;group.add(o);return o;
    }
    const F=id=>({m:named('foundation-'+id),s:foundationMaterials[id].scale});
    const W=id=>({m:named('wall-'+id),s:foundationMaterials[id].scale});
    const deckMat=()=>new T.MeshLambertMaterial({map:decorTexture(T,'rustic_boards','floor'),...decorSurface(T,'rustic_boards','floor'),vertexColors:true});
    const deckScale=1/decorFloors.rustic_boards.size;
    const tex=(src,rep=1)=>{const t=new T.TextureLoader().load(src);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(rep,rep);return t;};
    const lambert=(src)=>new T.MeshLambertMaterial({map:tex(src),vertexColors:true});
    const soil=()=>lambert('models/ground-soil.webp'),grass=()=>lambert('models/ground-grass.webp');
    const wood=new T.MeshLambertMaterial({color:0x8a6a4a});
    const H=2.6,TW=.16,PL=.35;

    // Фундамент под комнату: каменный цоколь с выровненной землёй вокруг.
    function foundation(id='stone',w=3,d=2.6){
        const G=new T.Group(),f=F(id);
        box(G,soil(),.5,w+1,.06,d+1,0,.03,0);
        box(G,f.m,f.s,w,PL,d,0,.06+PL/2,0);
        return G;
    }
    // Комната: фундамент, пол и две стены сзади-слева (как срез стен в стройке), спереди низкий бортик.
    function room({wall='white-brick',floor='laminate-3',w=3,d=2.6}={}){
        const G=foundation('stone',w,d),y=.06+PL,wm=W(wall),fl=named('foundation-'+floor);
        box(G,fl,1,w-.02,.02,d-.02,0,y+.01,0);
        box(G,wm.m,wm.s,w,H,TW,0,y+H/2,-d/2+TW/2);
        box(G,wm.m,wm.s,TW,H,d-TW,-w/2+TW/2,y+H/2,TW/2);
        // окно в левой стене — тёмный проём со стеклом
        const glass=new T.MeshLambertMaterial({color:0x9fb8c4,emissive:0x1b2a33});
        box(G,glass,1,TW+.02,.9,.8,-w/2+TW/2,y+1.4,.25);
        return G;
    }
    // Гараж: три стены и спереди широкие ворота из профлиста (крыша «Профнастил» из roof.js).
    function garage(){
        const w=3.2,d=3.4,G=foundation('stone',w,d),y=.06+PL,wm=W('brick');
        box(G,named('foundation-marble-4'),1,w,.02,d,0,y+.01,0);
        box(G,wm.m,wm.s,w,H,TW,0,y+H/2,-d/2+TW/2);
        box(G,wm.m,wm.s,TW,H,d,-w/2+TW/2,y+H/2,0);
        box(G,wm.m,wm.s,TW,H,d,w/2-TW/2,y+H/2,0);
        // стена над воротами и сами ворота
        box(G,wm.m,wm.s,w,.5,TW,0,y+H-.25,d/2-TW/2);
        const gate=walkRoofs.swatch('sheet').clone();gate.map=null;gate.color.set(0xc4c9cc);gate.needsUpdate=true;
        box(G,gate,1.6,w-TW*2-.04,H-.5,.05,0,y+(H-.5)/2,d/2-TW/2);
        // подъезд к воротам
        box(G,lambert('models/ground-gravel.webp'),.5,w-.4,.05,1.2,0,.085,d/2+.6);
        // ручка
        box(G,new T.MeshLambertMaterial({color:0x2c2c2c}),1,.5,.05,.05,0,y+.35,d/2+.0);
        return G;
    }
    // Терраса: открытый настил из досок на низком цоколе, перила на двух сторонах.
    function railing(G,len,axis,x,z,y,h=.9){
        const n=Math.max(2,Math.round(len/.6)+1);
        for(let i=0;i<n;i++){const t=-len/2+len*i/(n-1);box(G,wood,1,.07,h,.07,axis==='x'?x+t:x,y+h/2,axis==='x'?z:z+t);}
        box(G,wood,1,axis==='x'?len+.07:.09,.07,axis==='x'?.09:len+.07,x,y+h,z);
        box(G,wood,1,axis==='x'?len:.05,.05,axis==='x'?.05:len,x,y+h*.45,z);
    }
    function terrace(){
        const w=3.2,d=2.4,G=new T.Group(),f=F('stone');
        box(G,grass(),.5,w+1,.05,d+1,0,.025,0);
        box(G,f.m,f.s,w,.25,d,0,.05+.125,0);
        const y=.3;box(G,deckMat(),deckScale,w+.1,.06,d+.1,0,y+.03,0);
        railing(G,w,'x',0,-d/2,y+.06);railing(G,d,'z',-w/2,0,y+.06);
        // ступенька спереди
        box(G,deckMat(),deckScale,1,.15,.35,.6,.12,d/2+.22);
        return G;
    }
    // Второй этаж: слева комната в разрезе с настоящей лестницей игры, справа высокая комната, куда она ведёт.
    async function upstairs(){
        const G=new T.Group(),f=F('stone'),wm=W('white-brick'),fl=named('foundation-laminate-3'),d=2.6,a=3.4,b=2.4,y=.06+PL;
        box(G,soil(),.5,a+b+.8,.06,d+1,0,.03,0);
        const xa=-(a+b)/2+a/2,xb=(a+b)/2-b/2,j=xa+a/2,up=y+H;
        box(G,f.m,f.s,a+b,PL,d,0,.06+PL/2,0);
        box(G,fl,1,a,.02,d,xa,y+.01,0);
        box(G,wm.m,wm.s,a,H,TW,xa,y+H/2,-d/2+TW/2);
        box(G,wm.m,wm.s,b,H,d,xb,y+H/2,0);
        box(G,fl,1,b,.04,d,xb,up+.02,0);
        box(G,wm.m,wm.s,b,H,TW,xb,up+H/2,-d/2+TW/2);
        box(G,wm.m,wm.s,TW,H,d-TW,xb+b/2-TW/2,up+H/2,TW/2);
        const s=await furnitureShop.preview('stair_wood');s.rotation.y=Math.PI/2;s.position.set(j-1.6,y,.45);G.add(s);
        return G;
    }
    // Балкон: площадка на высоких столбах, перила с трёх сторон.
    function balcony(){
        const w=2.6,d=1.8,G=new T.Group(),f=F('stone'),y=2;
        box(G,grass(),.5,w+.8,.05,d+.8,0,.025,0);
        for(const [x,z] of [[-1,-1],[1,-1],[-1,1],[1,1]])box(G,f.m,f.s,.25,y,.25,x*(w/2-.15),.05+y/2,z*(d/2-.15));
        box(G,deckMat(),deckScale,w,.12,d,0,.05+y+.06,0);
        const top=.05+y+.12;railing(G,w,'x',0,d/2,top);railing(G,d,'z',-w/2,0,top);railing(G,d,'z',w/2,0,top);
        return G;
    }
    // Погреб: яма в земле с каменными стенками и ступенями вниз.
    function cellar(){
        // кусок земли в разрезе, в нём яма с каменными стенками и ступенями вниз
        const G=new T.Group(),f=F('stone'),s=soil(),w=3.4,d=3,hw=1.25,hd=1.05,depth=1,top=1.1,bot=top-depth;
        const ring=(h,y)=>{
            box(G,s,.5,w,h,(d-2*hd)/2,0,y,-(hd+(d-2*hd)/4));box(G,s,.5,w,h,(d-2*hd)/2,0,y,(hd+(d-2*hd)/4));
            box(G,s,.5,(w-2*hw)/2,h,2*hd,-(hw+(w-2*hw)/4),y,0);box(G,s,.5,(w-2*hw)/2,h,2*hd,(hw+(w-2*hw)/4),y,0);};
        ring(depth,bot+depth/2);box(G,s,.5,w,bot,d,0,bot/2,0);
        const rim=.14;
        box(G,f.m,f.s,2*hw+rim*2,.1,rim,0,top+.05,-hd-rim/2);box(G,f.m,f.s,2*hw+rim*2,.1,rim,0,top+.05,hd+rim/2);
        box(G,f.m,f.s,rim,.1,2*hd,-hw-rim/2,top+.05,0);box(G,f.m,f.s,rim,.1,2*hd,hw+rim/2,top+.05,0);
        box(G,new T.MeshLambertMaterial({color:0x3a332a}),1,2*hw,.04,2*hd,0,bot+.02,0);
        box(G,f.m,f.s,2*hw,depth,.08,0,bot+depth/2,-hd+.04);
        box(G,f.m,f.s,.08,depth,2*hd,-hw+.04,bot+depth/2,0);box(G,f.m,f.s,.08,depth,2*hd,hw-.04,bot+depth/2,0);
        // ступени у дальней стенки: сверху вниз к нам
        for(let i=0;i<5;i++){const st=depth-i*depth/5;box(G,f.m,f.s,.9,st,.34,-hw+.55,bot+st/2,-hd+.25+i*.34);}
        return G;
    }
    // Чертёж: синий лист с белой сеткой и контуром комнаты, над ним прозрачные голубые стены.
    function blueprintTexture(){
        const c=document.createElement('canvas');c.width=c.height=512;const x=c.getContext('2d');
        x.fillStyle='#1f5fa8';x.fillRect(0,0,512,512);
        x.strokeStyle='#ffffff40';x.lineWidth=1.5;for(let i=0;i<=512;i+=32){x.beginPath();x.moveTo(i,0);x.lineTo(i,512);x.stroke();x.beginPath();x.moveTo(0,i);x.lineTo(512,i);x.stroke();}
        x.strokeStyle='#fff';x.lineWidth=10;x.strokeRect(96,96,320,320);
        x.lineWidth=5;x.beginPath();x.moveTo(256,96);x.lineTo(256,250);x.moveTo(256,300);x.lineTo(256,416);x.stroke();
        x.setLineDash([12,10]);x.lineWidth=4;x.beginPath();x.arc(256,250,50,Math.PI/2,Math.PI);x.stroke();
        const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t;
    }
    function blueprint(){
        const G=new T.Group(),w=3,d=3;
        const paper=new T.MeshLambertMaterial({map:blueprintTexture(),vertexColors:true});
        const sheet=new T.Mesh(white(new T.BoxGeometry(w*1.25,.02,d*1.25)),paper);sheet.position.y=.01;sheet.receiveShadow=true;G.add(sheet);
        const ghost=new T.MeshBasicMaterial({color:0x7fc4ff,transparent:true,opacity:.32,depthWrite:false});
        const edge=new T.LineBasicMaterial({color:0xffffff});
        const s=w*1.25*320/512,h=1.5;
        for(const [bw,bd,x,z] of [[s,.06,0,-s/2],[.06,s,-s/2,0],[.06,s,s/2,0],[s,.06,0,s/2]]){
            const geo=new T.BoxGeometry(bw,h,bd);const m=new T.Mesh(geo,ghost);m.position.set(x,h/2+.02,z);G.add(m);
            const l=new T.LineSegments(new T.EdgesGeometry(geo),edge);l.position.copy(m.position);G.add(l);
        }
        return G;
    }
    // Мои чертежи: свёрнутые синие листы на поддоне с кирпичом — «чертёж приедет и построится».
    function projects(){
        const G=new T.Group(),b=W('brick');
        box(G,wood,1,1.4,.12,1.1,0,.06,0);
        for(let i=0;i<3;i++)box(G,b.m,b.s,1.3,.25,1,0,.12+.125+i*.26,0);
        const paper=new T.MeshLambertMaterial({map:blueprintTexture()});
        for(let i=0;i<3;i++){const r=new T.Mesh(new T.CylinderGeometry(.09,.09,1.3,20),paper);r.rotation.z=Math.PI/2;r.position.set(0,.12+.78+.09+i*0,-.25+i*.22);r.castShadow=true;G.add(r);}
        return G;
    }

    // B4: кусок стены с углом — видно и кирпич, и как он поворачивает.
    function corner(m,scale){
        const G=new T.Group(),h=1.3,l=1.4,t=.16;
        box(G,m,scale,l,h,t,0,h/2,-l/2+t/2);
        box(G,m,scale,t,h,l-t,-l/2+t/2,h/2,t/2);
        G.userData.view='item';return G;
    }

    // B8: участок.
    function wavyGround(w,d,bumpy){
        const geo=new T.PlaneGeometry(w,d,48,48);geo.rotateX(-Math.PI/2);
        const p=geo.attributes.position,uv=geo.attributes.uv;
        for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i);
            const k=bumpy(x,z);p.setY(i,k);uv.setXY(i,x*.5,z*.5);}
        geo.computeVertexNormals();return white(geo);
    }
    function levelLand(){
        // слева кочки, справа ровно — «сделать ровно»
        const G=new T.Group(),w=3.2,d=2.2;
        const m=soil();m.map.repeat.set(1,1);
        const bump=(x,z)=>x<-.15?.18+.18*Math.sin(x*4.2+1)*Math.cos(z*3.6)+.1*Math.sin(z*7+x*3):.18;
        const top=new T.Mesh(wavyGround(w,d,bump),m);top.receiveShadow=top.castShadow=true;G.add(top);
        // бортики, чтобы кусок земли читался объёмом
        box(G,m,.5,w,.18,d,0,.09,0);
        // граница: колышки и шнурок
        const peg=new T.MeshLambertMaterial({color:0xd9c27a});
        box(G,peg,1,.05,.5,.05,-.1,.42,-d/2+.1);box(G,peg,1,.05,.5,.05,-.1,.42,d/2-.1);
        box(G,new T.MeshBasicMaterial({color:0xffffff}),1,.015,.015,d-.2,-.1,.6,0);
        return G;
    }
    function clearCell(){
        // трава, а в середине пустая клетка голой земли в белой рамке
        const G=new T.Group(),c=1;
        box(G,grass(),.5,3,.2,3,0,.1,0);
        box(G,soil(),.5,c,.21,c,0,.105,0);
        const fr=new T.MeshBasicMaterial({color:0xffffff});
        for(const [w,d,x,z] of [[c+.08,.06,0,-c/2],[c+.08,.06,0,c/2],[.06,c+.08,-c/2,0],[.06,c+.08,c/2,0]])box(G,fr,1,w,.02,d,x,.22,z);
        return G;
    }
    function edgeBed(){
        // клумба с каменным бордюром: одного камня нет, он лежит рядом
        const G=new T.Group(),edge=lambert('models/yard-edge.webp');
        box(G,grass(),.5,3,.18,2.4,0,.09,0);
        box(G,soil(),.5,1.8,.2,1.2,0,.1,0);
        const n=6;for(let i=0;i<n;i++){const x=-.9+1.8*(i+.5)/n;box(G,edge,1,1.8/n-.03,.18,.12,x,.27,-.66);if(i<4)box(G,edge,1,1.8/n-.03,.18,.12,x,.27,.66);}
        for(const s of [-1,1])box(G,edge,1,.12,.18,1.44,s*.96,.27,0);
        const loose=box(G,edge,1,.28,.18,.12,1.1,.27,1);loose.rotation.y=.7;
        return G;
    }
    function fencedYard(){
        // земля участка, вдоль двух краёв — жердевой забор фермы
        const G=new T.Group(),w=3.2,d=2.6;
        box(G,grass(),.5,w,.12,d,0,.06,0);
        box(G,soil(),.5,1.4,.13,.9,.35,.065,.2);
        const raw=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;
        const geo=new T.BufferGeometry(),uv=new Float32Array(raw(rusticFenceMesh.uv));for(let i=1;i<uv.length;i+=2)uv[i]=1-uv[i];
        geo.setAttribute('position',new T.BufferAttribute(new Float32Array(raw(rusticFenceMesh.position)),3));
        geo.setAttribute('normal',new T.BufferAttribute(new Float32Array(raw(rusticFenceMesh.normal)),3));
        geo.setAttribute('uv',new T.BufferAttribute(uv,2));geo.setIndex(new T.BufferAttribute(new Uint16Array(raw(rusticFenceMesh.index)),1));
        const fm=new T.MeshLambertMaterial({map:tex('models/fence-rustic.webp'),side:T.DoubleSide});
        const put=(x,z,ry)=>{const o=new T.Mesh(geo,fm);o.position.set(x,.12,z);o.rotation.y=ry;o.castShadow=true;G.add(o);};
        for(let i=0;i<3;i++)put(-w/2+.5+i,-d/2,0);
        for(let i=0;i<2;i++)put(-w/2,-d/2+.5+i,Math.PI/2);
        return G;
    }

    // C1: уголок комнаты с её мебелью. Вещи — те же модели, что ставятся в дом.
    async function interior(ids,{outdoor=false,wall='plastered_wall_02',floor='laminate-3',w=3.4,d=2.6}={}){
        const G=new T.Group(),fl=decorFloors[floor]?new T.MeshLambertMaterial({map:decorTexture(T,floor,'floor'),...decorSurface(T,floor,'floor'),vertexColors:true}):named('foundation-'+floor);
        const fs=decorFloors[floor]?1/decorFloors[floor].size:1;
        const wm=new T.MeshLambertMaterial({map:decorTexture(T,wall,'wall'),...decorSurface(T,wall,'wall'),vertexColors:true});
        const ws=1/decorWalls[wall].size;
        box(G,fl,fs,w,.06,d,0,.03,0);
        if(outdoor){
            for(const x of [-w/2,0,w/2])box(G,fl,fs,.11,.87,.11,x,.47,-d/2);
            for(const y of [.46,.86])box(G,fl,fs,w,.09,.09,0,y,-d/2);
        }else{
            box(G,wm,ws,w,2.2,.1,0,1.1,-d/2+.05);
            box(G,wm,ws,.1,2.2,d-.1,-w/2+.05,1.1,.05);
        }
        for(const p of ids){
            const o=await furnitureShop.preview(p.id);if(!o)continue;
            const bb=new T.Box3().setFromObject(o),c=bb.getCenter(new T.Vector3());
            o.position.x-=c.x;o.position.z-=c.z;o.position.y-=bb.min.y;
            const holder=new T.Group();holder.add(o);holder.rotation.y=p.r||0;holder.position.set(p.x,.06+(p.y||0),p.z);
            G.add(holder);
        }
        G.userData.view='room';
        return G;
    }

    // Красный кружок с крестиком в правом нижнем углу снимка (снос).
    async function cross(url){
        const im=new Image();im.src=url;await im.decode();
        const c=document.createElement('canvas');c.width=c.height=im.width;const x=c.getContext('2d');x.drawImage(im,0,0);
        const S=im.width,r=S*.17,cx=S-r-S*.05,cy=S-r-S*.05;
        x.beginPath();x.arc(cx,cy,r,0,Math.PI*2);x.fillStyle='#d64b3a';x.fill();x.lineWidth=S*.03;x.strokeStyle='#fff';x.stroke();
        x.lineCap='round';x.lineWidth=S*.045;x.beginPath();const k=r*.45;x.moveTo(cx-k,cy-k);x.lineTo(cx+k,cy+k);x.moveTo(cx+k,cy-k);x.lineTo(cx-k,cy+k);x.stroke();
        return c.toDataURL('image/webp',.88);
    }
    return {foundation,room,garage,terrace,balcony,upstairs,cellar,blueprint,projects,corner,levelLand,clearCell,edgeBed,fencedYard,interior,cross};
})();
