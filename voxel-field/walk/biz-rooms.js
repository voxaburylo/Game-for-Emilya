'use strict';
// Комнаты улицы заведений: полки с игрушками, вёдра тюльпанов, торты, кресла парикмахера,
// вольер и аквариум. Вещи — Poly Haven (CC0) и Google Scanned Objects (CC-BY 4.0), одна
// картинка-атлас city/inside/biz-goods.glb (tools/venue-goods.mjs + tools/biz-goods.json);
// на телефоне — biz-goods-lite.glb, те же вещи примерно вдвое легче (tools/goods-lite.mjs).
// Мебель и стены рисует city-interiors.js, здесь — расстановка и то, что собирает игрок.
const BizRooms=(()=>{
    const tau=Math.PI*2,white=0xf3f3ef,dark=0x2f3437,steel=0xb4babd,oak=0xb98a5c,walnut=0x6b4a30;
    const looks={
        candy:{top:0xf9e6e2,low:'tile',line:0xb23a63,accent:0xb23a63,floorMat:0x4d3138,window:'curtain',cloth:0xe9b7c4,shade:0xb06a80,lamp:'warm',front:'oak',bare:true},
        toys:{top:0xe3eef7,low:'planks',line:0x1f5fa8,accent:0x1f5fa8,floorMat:0x2c3a4c,window:'blind',cloth:0xffe39a,lamp:'warm',front:'white',bare:true,plain:true},
        pets:{top:0xe9f1e2,low:'plain',lowColor:0xb9cfae,line:0x39783a,accent:0x39783a,floorMat:0x2f3a30,window:'blind',cloth:0xf4f4ea,lamp:'tube',front:'oak',bare:true,plain:true},
        florist:{top:0xf2ecf5,low:'planks',line:0x7a3f93,accent:0x7a3f93,floorMat:0x3c3242,window:'curtain',cloth:0xe4d4ea,shade:0x9a72ab,lamp:'warm',front:'oak',bare:true,plain:true},
        barber:{top:0xf2f4f5,low:'tile',line:0xb4282d,accent:0xb4282d,floorMat:0x30363c,window:'slats',cloth:0xe6e9ea,lamp:'tube',front:'white',bare:true,plain:true}
    };
    let goods=null;   // хранилище вещей: его же берёт biz-crew.js для вещи на столе
    // Большая картинка заведения на стене за прилавком: видно с улицы, читать не надо.
    function sign(THREE,holder,b,s,look){
        const c=document.createElement('canvas');c.width=c.height=256;
        const g=c.getContext('2d');if(!g||!globalThis.WalkSigns?.picture)return;
        const ink='#'+look.accent.toString(16).padStart(6,'0');
        g.fillStyle=ink;g.fillRect(0,0,256,256);g.fillStyle='#fffdf6';g.beginPath();g.arc(128,128,112,0,tau);g.fill();
        WalkSigns.picture(g,s,50,50,156,ink);
        const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
        const m=new THREE.Mesh(new THREE.CircleGeometry(.52,40),new THREE.MeshLambertMaterial({map}));
        m.position.set(0,2.92,.082);m.userData.skipSunCast=true;holder.add(m);
    }

    // ---------- вещи на полках ----------
    // Разложить по полке длиной long: [имя, ширина, высота]; полки — через kit.rack.
    function fill(q,at,long,level,room,list,start,turn){
        let u=-long/2+.06,i=start;
        while(u<long/2-.1){
            const [name,w,h,ry=0]=list[i++%list.length];
            if(u+w>long/2-.03)break;
            const [x,z]=at(u+w/2,.02);
            q.put(name,x,level,z,{h:Math.min(h,room),ry:turn+ry});u+=w+.05;
        }
        return i;
    }
    function shelving(q,b,st,a,turn,kit,look,list,{levels=4,wood=true,start=0}={}){
        const long=Math.max(a.w,a.d),D=Math.min(a.w,a.d),at=kit.place(a.x,a.z,turn),step=(a.h-.14)/levels;
        kit.rack(b,st,a,turn,null,{accent:look.accent,wood,levels});
        let i=start;
        for(let k=0;k<levels;k++)i=fill(q,at,long,.135+k*step,step-.05,list,i,turn);
        // Сверху — то, что повыше.
        return {at,long,D,next:i};
    }
    function low(q,b,a,turn,kit,list,top,start){
        const long=Math.max(a.w,a.d),D=Math.min(a.w,a.d),at=kit.place(a.x,a.z,turn);
        const bar=(c,u,y,v,w,h,d)=>{const [x,z]=at(u,v);b.box(c,x,y,z,w,h,d,turn);};
        bar(dark,0,.03,0,long-.06,.06,D-.05);
        for(const s of [-1,1])bar(oak,s*(long/2-.015),.4,0,.03,.74,D);
        for(const y of [.08,.42,.785])bar(y>.7?0xd2a877:oak,0,y,0,long,.03,D);
        bar(0xa87a4e,0,.42,-D/2+.01,long,.72,.02);
        let i=start;
        for(const y of [.095,.435])i=fill(q,at,long,y,.29,list,i,turn);
        return fill(q,at,long,.8,.5,top,i,turn);
    }
    function table(b,a,color=0xd2a877){
        b.box(color,a.x,a.h-.025,a.z,a.w,.05,a.d);
        for(const s of [-1,1])for(const k of [-1,1])b.box(walnut,a.x+s*(a.w/2-.06),(a.h-.05)/2,a.z+k*(a.d/2-.06),.06,a.h-.05,.06);
        b.box(oak,a.x,.24,a.z,a.w-.14,.03,a.d-.14);
    }
    const toyList=[['elephant',.24,.3,.3],['bunnycar',.24,.27,-.4],['rings',.16,.32],['schoolbus',.3,.17,1.1],['stackbear',.2,.32],['chickcar',.24,.27,.4],
        ['dog',.3,.3,-.2],['firetruck',.27,.25,.8],['blocks',.33,.2,.1],['dino',.34,.2,.2],['sheep',.26,.22,.7],['helicopter',.24,.24,.9],['duck',.22,.25,.3],
        ['horse',.34,.27,.1],['babycar',.24,.2,.5],['xylophone',.32,.13,1.4],['plane',.26,.2,.7],['teaset',.34,.15],['dinoB',.28,.2,-.2],['puppy',.27,.2,1]];
    // Ведро со свежими цветами: стебли расходятся от середины.
    const kinds=[['tulipRed',.5],['tulipYellow',.5],['tulip',.5],['tulipPink',.5],['narcissus',.42],['anemone1',.38],['anemone2',.38]];
    function bucket(q,x,y,z,kind,n,pot='urn',size=.24){
        const [name,h]=kinds[kind%kinds.length];
        q.put(pot,x,y,z,{h:size,ry:kind});
        for(let i=0;i<n;i++){
            const a=i*2.4+kind,r=n<2?0:.075*Math.sqrt(i/n)*size/.24;
            q.put(name,x+Math.cos(a)*r,y+size*.32,z+Math.sin(a)*r,{h:h*(.94+.06*(i%3)),ry:a*1.7,rx:.16*Math.sin(a)*(r/.075),rz:-.16*Math.cos(a)*(r/.075)});
        }
    }
    const rooms={
        candy(c){
            const {q,b,st,kit,props,look,mobile}=c;
            const sweets=[['carrotcake',.3,.14],['berrycake',.3,.12],['croissant',.2,.075,1.2],['gift',.24,.24,.3],['teapot',.22,.18,.6],['croissant',.2,.075,1.4],['berrycake',.3,.12,1]];
            for(const [i,a] of props.back_shelf.entries())shelving(q,b,st,a,0,kit,look,sweets,{start:i*3});
            for(const [i,a] of props.low_shelf.entries())low(q,b,a,a.x>0?-Math.PI/2:Math.PI/2,kit,[['gift',.24,.22,.2],['basket',.3,.2],['gift',.2,.18,-.3]],i%2?[['teaset',.4,.17],['lemon',.12,.1],['lime',.1,.08]]:[['carrotcake',.32,.15],['berrycake',.32,.13]],i);
            const s=props.side_table[0];table(b,s,0xe7d0b8);
            // Горка с тортами на подставках.
            for(const [i,[n,u,v,h]] of [['berrycake',-.45,.05,.16],['carrotcake',0,.1,.27],['berrycake',.45,.02,.1]].entries()){
                const x=s.x+u,z=s.z+v;b.can(white,x,s.h+.006,z,.1,.012,.1);b.can(white,x,s.h+h/2,z,.018,h,.018);b.can(white,x,s.h+h,z,.17,.014,.17);
                q.put(n,x,s.h+h+.008,z,{s:1.15,ry:i});
            }
            table(b,props.work_table[0],0xefe6da);
            const w=props.work_table[0];
            q.put('teapot',w.x+.58,w.h,w.z-.18,{s:1});for(let i=0;i<3;i++)q.put(i%2?'lime':'lemon',w.x-.62+i*.1,w.h,w.z-.24,{ry:i});
            if(!mobile)q.put('gnome',3.7,0,3.45,{s:.9,ry:-2.4});
        },
        toys(c){
            const {q,b,st,kit,props,look,mobile}=c;
            for(const [i,a] of props.back_shelf.entries())shelving(q,b,st,a,0,kit,look,toyList,{start:i*9,wood:false});
            for(const [i,a] of props.low_shelf.entries())low(q,b,a,a.x>0?-Math.PI/2:Math.PI/2,kit,toyList,[['dino',.42,.26,.2],['stackbear',.26,.38],['horse',.46,.36],['rings',.2,.36]],i*7+3);
            const s=props.side_table[0];table(b,s,0xf2d27a);q.put('castle',s.x-.1,s.h,s.z,{s:3.1});q.put('sheep',s.x+.6,s.h,s.z+.2,{s:1.8,ry:-.6});
            table(b,props.work_table[0],0xd9e6f0);
            // Большой пёс у входа — видно с улицы.
            q.put('dog',-3.55,0,3.62,{h:.5,ry:2.3});q.put('elephant',3.55,0,3.62,{h:.55,ry:-2.4});
            if(!mobile)q.put('blocks',1.5,.02,3.35,{s:2,ry:.4});
        },
        florist(c){
            const {q,b,st,kit,props,look,mobile}=c,n=mobile?4:7;
            for(const a of props.back_shelf){
                kit.rack(b,st,a,0,null,{accent:look.accent,wood:true,levels:3});
                const step=(a.h-.14)/3;
                for(let k=0;k<3;k++)for(let i=0;i<4;i++){
                    const x=a.x+(i-1.5)*.62,y=.135+k*step,j=k*4+i+(a.x>0?3:0);
                    if(k===2||(j%3))q.put(['vaseA','vaseB','vaseC','potRed'][j%4],x,y,a.z,{h:[.36,.3,.34,.24][j%4],ry:j});
                    else if(k===0)bucket(q,x,y,a.z,j,2,'potRed',.16);else q.put('wickerbox',x,y,a.z,{s:1,ry:.3});
                }
            }
            // Ступеньками под окнами: вёдра с тюльпанами.
            for(const [i,a] of props.low_shelf.entries()){
                const s=Math.sign(a.x);
                b.box(oak,a.x,.2,a.z,a.w,.4,a.d);b.box(0xd2a877,a.x,.405,a.z,a.w+.02,.02,a.d+.02);
                b.box(oak,a.x-s*.36,.08,a.z,.3,.16,a.d);b.box(0xd2a877,a.x-s*.36,.165,a.z,.32,.02,a.d+.02);
                for(let k=0;k<3;k++){
                    bucket(q,a.x,.415,a.z+(k-1)*.56,i*3+k,n,k%2?'urn':'potRed');
                    bucket(q,a.x-s*.36,.175,a.z+(k-1)*.56,i*3+k+4,Math.ceil(n*.6),k%2?'potRed':'urn',.2);
                }
            }
            const t=props.side_table[0];table(b,t);q.put('planter',t.x,t.h,t.z,{s:1.2});
            for(let i=0;i<(mobile?6:11);i++)q.put(kinds[i%7][0],t.x-.45+(i%6)*.18,t.h+.16,t.z+(i>5?.1:-.08),{h:.46,ry:i*2});
            const w=props.work_table[0];table(b,w);q.put('scissors',w.x+.5,w.h+.006,w.z+.1,{s:1.2,ry:.6});
            // Рулоны бумаги для букетов.
            for(const [i,k] of [0x8e55a6,0xf4c8d4,0xcfe3c4].entries())b.can(k,w.x+.35,w.h+.05+(i===2?.08:0),w.z-.26+(i%2)*.1,.05,.6,.05,0,0,Math.PI/2);
            kit.floorPlant(b,st,-3.6,3.6,0xe8e0d2);if(!mobile)q.put('gnome',3.65,0,3.6,{s:1,ry:-2.5});
        },
        pets(c){
            const {q,b,st,g,kit,props,look,mobile}=c;
            const list=[['bowlPink',.26,.1],['bowlGrey',.26,.09],['wickerbox',.36,.24],['duck',.24,.24,.3],['sheep',.24,.2,.6],['basket',.32,.22]];
            for(const [i,a] of props.back_shelf.entries()){
                const {at}=shelving(q,b,st,a,0,kit,look,list,{start:i*2,levels:4});
                // Корм пачками на средней полке.
                for(let k=0;k<5;k++){const [x,z]=at(-.95+k*.19,.05);st.pack(i?'catfood':'dogfood',x,a.h,z,.16,.25,.09,.05*(k%3));}
            }
            // Аквариум: дно, вода, растения, рыбки (плавают в biz-crew.js).
            const f=props.aquarium[0],y=.78,H=.62,D=.5;
            table(b,{...f,h:y,d:.6});
            b.box(0xd8c49a,f.x,y+.035,f.z,f.w-.06,.07,D-.03);b.box(dark,f.x,y+.01,f.z,f.w,.03,D+.02);b.box(dark,f.x,y+H+.02,f.z,f.w,.05,D+.02);
            b.box(0x3f86a8,f.x,y+H/2,f.z-D/2+.01,f.w-.03,H,.012);
            for(const s of [-1,1])for(const k of [-1,1])b.box(dark,f.x+s*(f.w/2-.01),y+H/2,f.z+k*(D/2),.025,H,.025);
            for(let i=0;i<9;i++){const x=f.x-.62+i*.155,h=.18+.14*((i*5)%3)/2;for(let k=0;k<3;k++)b.box([0x3f8a3c,0x5aa84a,0x2f6f45][k],x+k*.018,y+.07+h/2,f.z-.12+.07*((i+k)%3),.014,h*(1-.15*k),.03,i+k,.1*k-.1);}
            for(const [dx,s] of [[-.4,.09],[.1,.07],[.5,.1]])b.bud(0x8a8a84,f.x+dx,y+.1,f.z+.08,s,s*.7,s);
            g.box(f.w-.02,H,.01,f.x,y+H/2,f.z+D/2);for(const s of [-1,1])g.box(.01,H,D,f.x+s*(f.w/2),y+H/2,f.z);
            // Вольер щенка: заборчик, подстилка, миски.
            const p=props.pen[0],x0=p.x-p.w/2,z0=p.z-p.d/2;
            b.box(0xcfb98e,p.x,.012,p.z,p.w-.06,.024,p.d-.06);
            const picket=(x,z)=>{b.box(0xe9dcc0,x,.3,z,.045,.56,.045);};
            for(let i=0;i<=10;i++){picket(x0+i*p.w/10,z0);picket(x0+i*p.w/10,z0+p.d);picket(x0,z0+i*p.d/10);picket(x0+p.w,z0+i*p.d/10);}
            for(const h of [.18,.48]){for(const z of [z0,z0+p.d])b.box(oak,p.x,h,z,p.w,.05,.03);for(const x of [x0,x0+p.w])b.box(oak,x,h,p.z,.03,.05,p.d);}
            b.can(0x8a5a6a,p.x+.45,.07,p.z-.6,.4,.1,.4);b.can(0xe9d3d8,p.x+.45,.115,p.z-.6,.33,.03,.33);
            q.put('bowlGrey',p.x-.65,.025,p.z+.75,{s:1.1});q.put('duck',p.x+.6,.025,p.z+.7,{s:.55,ry:-1});
            // Домик-когтеточка.
            const t=props.cat_tree[0];
            b.box(0x9c8a72,t.x,.04,t.z,t.w,.08,t.d);for(const [dx,dz,h] of [[-.25,-.25,1.1],[.25,.2,.62]]){b.can(0xc2a676,t.x+dx,.08+h/2,t.z+dz,.06,h,.06);b.box(0xb39d80,t.x+dx,.1+h,t.z+dz,.52,.06,.5);}
            q.put('bowlPink',t.x+.36,.08,t.z+.33,{s:.9});
            // Клетка с птичкой на ножке.
            const k=props.bird_cage[0],cy=1.02,R=.3,ch=.62;
            b.can(dark,k.x,.03,k.z,.22,.04,.22);b.can(dark,k.x,cy/2,k.z,.022,cy,.022);b.can(0xc9a05a,k.x,cy,k.z,R+.02,.05,R+.02);
            for(let i=0;i<18;i++){const a=i*tau/18;b.can(0xc9a05a,k.x+Math.cos(a)*R,cy+ch/2,k.z+Math.sin(a)*R,.006,ch,.006);
                b.can(0xc9a05a,k.x+Math.cos(a)*R/2,cy+ch+.09,k.z+Math.sin(a)*R/2,.006,R*1.18,.006,-a,0,.99);}
            b.can(0xc9a05a,k.x,cy+ch+.2,k.z,.03,.05,.03);b.can(oak,k.x,cy+.26,k.z,.012,R*1.9,.012,0,0,Math.PI/2);
            table(b,props.work_table[0]);
        },
        barber(c){
            const {q,b,st,g,kit,props,look,mobile}=c;
            for(const a of props.barber_chair)q.put('barberchair',a.x,0,a.z,{h:1.42,ry:Math.PI});
            for(const a of props.mirror_shelf){
                // Большое зеркало в раме с лампочками и полка с флаконами.
                b.box(walnut,a.x,1.72,-3.72,1.5,1.5,.05);
                for(const s of [-1,1])for(let i=0;i<5;i++)b.bud(0xfff1c8,a.x+s*.69,1.18+i*.27,-3.68,.035,.035,.035);
                b.box(0xe7e2d8,a.x,.86,a.z,a.w,.05,a.d);b.box(white,a.x,.6,a.z-.04,a.w-.06,.46,a.d-.1);
                for(const s of [-1,1])b.box(steel,a.x+s*.12,.66,a.z+a.d/2-.085,.03,.12,.02);
                for(let i=0;i<5;i++){const x=a.x-.7+i*.13,h=.14+.05*(i%3);b.can([0x3f7fb0,0xd9b04a,0xb4282d,0xf0f0ea,0x4a8f6a][i],x,.885+h/2,a.z-.05,.034,h,.034);b.can(dark,x,.9+h,a.z-.05,.018,.04,.018);}
                q.put('dryer',a.x+.55,.885,a.z,{s:.8,ry:.4});q.put('scissors',a.x+.1,.89,a.z+.06,{s:1,ry:.9});
                q.put(a.x>0?'towelBlue':'towelPink',a.x+.25,.885,a.z-.08,{s:.7,ry:.2});
            }
            if(props.waiting?.[0])kit.waiting(b,st,props.waiting[0],look.accent);
            const s=props.low_shelf[0];
            low(q,b,s,-Math.PI/2,kit,[['towelBlue',.32,.09],['towelPink',.36,.07],['wickerbox',.34,.22]],[['towelPink',.36,.07],['vaseA',.2,.34],['towelBlue',.32,.09]],0);
            bucket(q,-.65,1,-1.98,0,3,'vaseB',.2);
            kit.floorPlant(b,st,3.6,3.55,0xe9ebea);
        }
    };
    function furnish(THREE,c){
        const s=c.o.s;if(!looks[s]||!rooms[s])return;
        const props={};for(const a of c.plan.props.slice(1))(props[a.model]??=[]).push(a);
        if(!c.plan.work)return;   // тесный дом разработчика: только прилавок
        const q=c.wares.stock();
        rooms[s]({...c,q,props,THREE});
        q.finish(c.inside);
        if(s==='barber'){
            // Зеркала: светлое стекло с бликом (без второй съёмки комнаты).
            const m=mirror(THREE);
            for(const a of props.mirror_shelf){const p=new THREE.Mesh(new THREE.PlaneGeometry(1.26,1.36),m);p.position.set(a.x,1.72,-3.69);p.userData.skipSunCast=true;c.inside.add(p);}
        }
    }
    let glassy=null;
    function mirror(THREE){
        if(glassy)return glassy;
        const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');
        if(g){
            const f=g.createLinearGradient(0,0,0,128);f.addColorStop(0,'#e8f0f3');f.addColorStop(.62,'#c3d0d6');f.addColorStop(.66,'#a9a49a');f.addColorStop(1,'#8d8479');
            g.fillStyle=f;g.fillRect(0,0,128,128);g.fillStyle='#ffffff55';
            for(const [x,w] of [[18,22],[50,8]]){g.beginPath();g.moveTo(x+40,0);g.lineTo(x+40+w,0);g.lineTo(x+w-20,128);g.lineTo(x-20,128);g.fill();}
        }
        const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
        glassy=new THREE.MeshBasicMaterial({map});return glassy;
    }

    // ---------- то, что собирает игрок ----------
    const creams={white:0xfff6e6,pink:0xf3a6bb,cocoa:0x6b3b22},sponge={choco:0x5a321d,vanilla:0xe8bf74,berry:0xc65a6c};
    const paper={red:0xc4343a,blue:0x2f68b4,green:0x3f8d4a},bow={gold:0xe0b040,white:0xfaf7ee,pink:0xec8fb0};
    let shapes=null;
    function kitOf(THREE){
        return shapes??={disc:new THREE.CylinderGeometry(1,1,1,40),drop:new THREE.SphereGeometry(1,12,8),cone:new THREE.ConeGeometry(1,1,10),
            berry:new THREE.LatheGeometry([[0,-1],[.35,-.75],[.72,-.2],[.86,.3],[.7,.62],[.3,.72],[0,.7]].map(p=>new THREE.Vector2(...p)),12),
            ring:new THREE.TorusGeometry(1,.28,8,18)};
    }
    // Торт растёт по шагам: коржи → крем → украшения.
    function cake(THREE,details,parent,[base,cream,top]){
        const b=details.batch(),S=kitOf(THREE),R=.17;
        b.add(S.disc,0xffffff,0,.006,0,.23,.012,.23);
        const soft=creams[cream]??sponge[base];
        for(const y of [.045,.115]){
            b.add(S.disc,sponge[base],0,y,0,R,.055,R);
            for(let i=0;i<22;i++){const a=i*2.399;b.add(S.drop,sponge[base],Math.cos(a)*R*.995,y-.02+.04*((i*7)%10)/10,Math.sin(a)*R*.995,.008,.006,.008);}
        }
        b.add(S.disc,cream?soft:0xf7e3c0,0,.08,0,R+.004,.018,R+.004);
        if(cream){
            b.add(S.disc,soft,0,.152,0,R+.008,.026,R+.008);b.add(S.drop,soft,0,.158,0,R,.016,R);
            for(let i=0;i<14;i++){const a=i*tau/14,h=.018+.02*((i*5)%4)/3;b.add(S.drop,soft,Math.cos(a)*(R+.004),.148-h,Math.sin(a)*(R+.004),.019,.018+h,.014,-a);}
            for(let i=0;i<10;i++){const a=i*tau/10,x=Math.cos(a)*R*.8,z=Math.sin(a)*R*.8;for(let k=0;k<3;k++)b.add(S.ring,soft,x,.172+k*.012,z,.02-k*.0055,.02-k*.0055,.02-k*.0055,k,Math.PI/2);b.add(S.cone,soft,x,.215,z,.008,.022,.008);}
        }
        if(top==='strawberry')for(let i=0;i<6;i++){
            const a=i*tau/5,r=i<5?.066:0,x=Math.cos(a)*r,z=Math.sin(a)*r;b.add(S.berry,0xc81f2b,x,.2,z,.03,.034,.03,i,Math.PI+.25);
            for(let k=0;k<5;k++)b.add(S.drop,0x3f8a34,x+Math.cos(k*1.26)*.012,.178,z+Math.sin(k*1.26)*.012,.012,.003,.005,-k*1.26);
        }
        if(top==='cherry')for(let i=0;i<6;i++){const a=i*tau/5,r=i<5?.066:0,x=Math.cos(a)*r,z=Math.sin(a)*r;b.add(S.drop,0x9c1024,x,.192,z,.024,.022,.024);b.can(0x4a6a2a,x+.006,.225,z,.002,.05,.002,0,0,.3);}
        if(top==='candles')for(let i=0;i<5;i++){const a=i*tau/5,x=Math.cos(a)*.07,z=Math.sin(a)*.07;b.can([0xe8506a,0x4a90d0,0xf0c040,0x5ab060,0xa070c0][i],x,.215,z,.007,.1,.007);b.add(S.drop,0xffb52e,x,.278,z,.007,.016,.007);b.add(S.drop,0xfff3b0,x,.275,z,.004,.009,.004);}
        if(top==='lemon')for(let i=0;i<5;i++){const a=i*tau/5,x=Math.cos(a)*.062,z=Math.sin(a)*.062;b.add(S.disc,0xf2c31c,x,.2,z,.036,.008,.036,-a,1.1);b.add(S.disc,0xfff3b8,x,.2,z,.031,.0095,.031,-a,1.1);b.add(S.disc,0xf7dc5a,x,.2,z,.027,.011,.027,-a,1.1);}
        b.finish(parent);
    }
    function box(THREE,details,parent,color,ribbon){
        const b=details.batch(),S=kitOf(THREE),c=paper[color],W=.36,H=.3;
        b.box(c,0,H/2,0,W,H,W);b.box(c,0,H+.02,0,W+.02,.05,W+.02);
        if(ribbon){
            const r=bow[ribbon];b.box(r,0,H/2+.02,0,.05,H+.055,W+.026);b.box(r,0,H/2+.02,0,W+.026,H+.055,.05);
            for(const s of [-1,1]){b.add(S.ring,r,s*.055,H+.085,0,.05,.032,.05,0,0,s*.35);b.add(S.drop,r,s*.07,H+.05,.05,.05,.006,.016,s*.7);}
            b.add(S.drop,r,0,H+.07,0,.02,.02,.02);
        }
        b.finish(parent);
    }
    function wrap(details,parent,color=0xf4c8d4){
        // Кулёк бумаги вокруг стеблей.
        const b=details.batch(),n=20,p=(i,y,r)=>{const a=i*tau/n;return [Math.cos(a)*r,y+(y>.2?.025*Math.sin(i*2.5):0),Math.sin(a)*r];};
        for(let i=0;i<n;i++){b.face(color,p(i,.02,.03),p(i+1,.02,.03),p(i+1,.31,.135),p(i,.31,.135));}
        b.can(0xffffff,0,.12,0,.066,.02,.066);b.finish(parent);
    }
    // Одна вещь из атласа отдельной сеткой (на стол, в руку).
    function thing(THREE,name,h){
        const g=new THREE.Group();
        goods?.load().then(data=>{
            const m=data?.map.get(name);if(!m)return;
            const mesh=new THREE.Mesh(m.g,data.material);mesh.geometry.userData.kitchenKeep=true;mesh.scale.setScalar(h/m.size.y);mesh.castShadow=true;g.add(mesh);
        });
        return g;
    }
    // Одно хранилище вещей на комнаты и аллею: атлас грузится один раз.
    let keep=null;
    function store(THREE,o){if(goods&&keep===o.shared)return goods;keep=o.shared;return goods=createVenueGoods(THREE,{...o,file:'city/inside/biz-goods'+(o.mobile?'-lite':'')+'.glb'});}
    return {bucket,store,looks,sign,furnish,cake,box,wrap,thing,creams,sponge,paper,bow,get goods(){return goods;}};
})();
globalThis.BizRooms=BizRooms;
