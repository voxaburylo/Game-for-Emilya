'use strict';

// Ukrainian town details. On the walls of the town's houses: outdoor air-conditioner units
// (Poly Haven exterior_aircon_unit, CC0, clean and rusted), the yellow gas pipe that runs along
// the wall, blue address plates («вул. Центральна, 5»), satellite dishes and the national flag on
// the public buildings. In the street: the post office's parcel locker, a bus shelter, a coffee
// kiosk, the green waste containers and a flag pole. All of it is batched: one draw call per part.
function createCityUkraine(THREE,{root,gltf,shared,mobile,ground,P,tex}){
    const tau=Math.PI*2;
    const lambert=o=>{const m=new THREE.MeshLambertMaterial(o);shared.add(m);return m;};
    const canvasTex=(w,h,draw)=>{
        const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
    };
    const mat={
        gas:lambert({color:0xe0ad1f}),
        metal:lambert({color:0x8d9399}),
        white:lambert({color:0xe9ebe8}),
        dark:lambert({color:0x2b3036}),
        post:lambert({color:0x1f7a8c}),   // выдуманная почта: бирюзовый, как у отделения (city.js styles.post)
        green:lambert({color:0x2f6b3a}),
        glass:new THREE.MeshPhongMaterial({color:0x7d97a3,specular:0xbcd2dc,shininess:80,transparent:true,opacity:.35,depthWrite:false}),
        flag:lambert({side:THREE.DoubleSide,map:canvasTex(4,64,(g,w,h)=>{g.fillStyle='#0057b7';g.fillRect(0,0,w,h/2);g.fillStyle='#ffd500';g.fillRect(0,h/2,w,h/2);})}),
    };
    shared.add(mat.glass);
    let owner=null;   // дом, которому принадлежат добавляемые детали
    // Many parts with one material → one geometry, placed by a matrix.
    function merger(){
        const parts=[],owners=[];
        const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),v=new THREE.Vector3(),s=new THREE.Vector3(1,1,1);
        return {
            add(geo,x=0,y=0,z=0,ry=0,rx=0,rz=0){
                m4.compose(v.set(x,y,z),q.setFromEuler(e.set(rx,ry,rz,'YXZ')),s);
                const g=(geo.index?geo:geo).clone().applyMatrix4(m4);parts.push(g);owners.push(owner);return this;
            },
            box(w,h,d,x,y,z,ry=0,rx=0,rz=0){return this.add(new THREE.BoxGeometry(w,h,d),x,y,z,ry,rx,rz);},
            tube(r,len,x,y,z,ry=0,rx=0,rz=0,seg=mobile?5:7){return this.add(new THREE.CylinderGeometry(r,r,len,seg),x,y,z,ry,rx,rz);},
            geometry(){if(!parts.length)return null;const g=cityGeometry(THREE,parts);
                // Где в общей сетке детали каждого дома: чтобы спрятать их, когда игрок внутри (conceal).
                const spans=g.userData.houses=new Map();let start=0;
                parts.forEach((p,i)=>{const count=p.index?.count??p.attributes.position.count,o=owners[i];
                    if(o){if(!spans.has(o))spans.set(o,[]);spans.get(o).push([start,count]);}
                    start+=count;p.dispose();});
                parts.length=owners.length=0;return g;},
            get size(){return parts.length;}
        };
    }
    const part=(m,material)=>({geometry:m.geometry(),material,matrix:new THREE.Matrix4()});

    // ---------- street things (instanced by city.js like benches and lamps) ----------
    function lockerFront(){
        return canvasTex(512,384,(g,W,H)=>{
            g.fillStyle='#1f7a8c';g.fillRect(0,0,W,H);
            g.fillStyle='#fff';g.font='800 34px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';
            g.fillText('ПОШТОМАТ',W/2,26);
            // Doors of the parcel cells: three sizes.
            const cols=[[14,104],[124,104],[306,96],[408,90]],rows=[[56,58],[118,58],[180,90],[274,96]];
            for(const [x,w] of cols)for(const [y,h] of rows){
                g.fillStyle='#d9dcdf';g.fillRect(x,y,w-6,h-6);g.strokeStyle='#9aa1a8';g.lineWidth=2;g.strokeRect(x,y,w-6,h-6);
                g.fillStyle='#6c747c';g.fillRect(x+w-20,y+h/2-9,6,14);
            }
            // The screen with a parcel on it and a card reader.
            g.fillStyle='#1e2a33';g.fillRect(234,62,64,84);g.fillStyle='#7fd0ff';g.fillRect(240,68,52,62);
            g.fillStyle='#b98a4e';g.fillRect(252,82,28,28);g.strokeStyle='#fff';g.lineWidth=3;g.strokeRect(252,82,28,28);g.beginPath();g.moveTo(252,96);g.lineTo(280,96);g.stroke();
            g.fillStyle='#30363c';g.fillRect(244,160,44,26);
        });
    }
    function lockerBack(){
        return canvasTex(512,416,(g,W,H)=>{
            g.fillStyle='#1f7a8c';g.fillRect(0,0,W,H);
            // Four sheets of steel: a dark seam with a light edge, rivets along it.
            for(let k=1;k<4;k++){const x=k*W/4;g.fillStyle='#145261';g.fillRect(x-2,0,4,H);g.fillStyle='#3f97a8';g.fillRect(x+2,0,2,H);}
            g.fillStyle='#175f6e';for(let k=0;k<4;k++)for(const x of [12,W/4-12])for(let y=16;y<H;y+=64){g.beginPath();g.arc(k*W/4+x,y,3,0,7);g.fill();}
            for(const k of [0,3])for(let i=0;i<7;i++){g.fillStyle='#0f3f4b';g.fillRect(k*W/4+30,H-104+i*11,68,5);g.fillStyle='#3f97a8';g.fillRect(k*W/4+30,H-99+i*11,68,2);}
            // The parcel in a white circle: a child who can't read knows what the box is for.
            g.fillStyle='#f4f1e6';g.beginPath();g.arc(W/2,H/2-14,92,0,7);g.fill();
            g.fillStyle='#b98a4e';g.fillRect(W/2-52,H/2-54,104,84);g.fillStyle='#a2763f';g.fillRect(W/2-52,H/2-54,104,22);
            g.fillStyle='#ead9b4';g.fillRect(W/2-10,H/2-54,20,84);
            // Rain streaks and dust near the ground.
            const dust=g.createLinearGradient(0,H-70,0,H);dust.addColorStop(0,'rgba(70,60,45,0)');dust.addColorStop(1,'rgba(70,60,45,.45)');
            g.fillStyle=dust;g.fillRect(0,H-70,W,70);
        });
    }
    function locker(){
        const body=merger().box(2.4,1.95,.62,0,.05+1.95/2,0).box(2.5,.1,.7,0,2.05,.02);
        const feet=merger().box(2.3,.05,.55,0,.025,0);
        const front=new THREE.PlaneGeometry(2.36,1.77);front.translate(0,.05+1.95/2-.04,.312);
        // Спина и бока: швы листов, решётки и та же посылка, что на экране, — с улицы шкаф не голая коробка.
        const rear=new THREE.PlaneGeometry(2.4,1.95);rear.rotateY(Math.PI);rear.translate(0,.05+1.95/2,-.313);
        const cover=lambert({map:lockerBack()}),sides=merger();
        for(const s of [-1,1]){
            const g=new THREE.PlaneGeometry(.62,1.95),uv=g.attributes.uv;
            for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)*.24);
            sides.add(g,s*1.203,.05+1.95/2,0,s*Math.PI/2);
        }
        sides.add(rear);
        return [part(body,mat.post),part(feet,mat.dark),{geometry:front,material:lambert({map:lockerFront()}),matrix:new THREE.Matrix4()},part(sides,cover)];
    }
    function stopSign(){
        return canvasTex(128,160,(g,W,H)=>{
            g.fillStyle='#1d5fb4';g.fillRect(0,0,W,H);g.strokeStyle='#fff';g.lineWidth=6;g.strokeRect(6,6,W-12,H-12);
            g.fillStyle='#ffd500';g.beginPath();g.moveTo(W/2,20);g.lineTo(W-22,60);g.lineTo(22,60);g.closePath();g.fill();
            g.fillStyle='#fff';g.font='900 68px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('A',W/2,108);
        });
    }
    // A bus shelter: steel frame, glass back and sides, a roof and a bench; the stop sign on top.
    function shelter(){
        const W=3.6,D=1.5,H=2.45,frame=merger(),glass=merger(),roof=merger();
        for(const x of [-W/2,W/2])for(const z of [-D/2,D/2-.1])frame.box(.07,H,.07,x,H/2,z);
        frame.box(W,.06,.06,0,H-.05,-D/2).box(W,.06,.06,0,.25,-D/2);
        for(const x of [-W/2,W/2])frame.box(.06,.06,D,x,H-.05,0);
        glass.add(new THREE.PlaneGeometry(W-.1,H-.4),0,H/2+.08,-D/2+.02);
        for(const s of [-1,1])glass.add(new THREE.PlaneGeometry(D-.2,H-.4),s*W/2,H/2+.08,-.05,s*Math.PI/2);
        roof.box(W+.3,.1,D+.35,0,H+.04,.05,0,.06);
        // The bench: two steel legs and a wooden seat.
        frame.box(.06,.45,.06,-W/2+.5,.225,-D/2+.3).box(.06,.45,.06,W/2-.5,.225,-D/2+.3);
        const seat=merger().box(W-.8,.05,.36,0,.47,-D/2+.3);
        const sign=new THREE.PlaneGeometry(.5,.62);sign.translate(W/2-.35,H+.5,.42);
        frame.box(.05,.5,.05,W/2-.35,H+.2,.4);
        return [part(frame,mat.metal),part(roof,lambert({map:tex?.('roof/box_profile_metal_sheet_grey.webp')||null,color:0xa3adb3,emissive:0x23272a})),part(seat,lambert({color:0x8a5a34})),
            {geometry:sign,material:lambert({map:stopSign(),side:THREE.DoubleSide}),matrix:new THREE.Matrix4()},
            {geometry:glass.geometry(),material:mat.glass,matrix:new THREE.Matrix4()}];
    }
    function kioskFront(){
        // Big coffee cup and the word, so that a child who can't read still knows what it is.
        return canvasTex(512,128,(g,W,H)=>{
            g.fillStyle='#4a2c1d';g.fillRect(0,0,W,H);
            g.fillStyle='#f3e3c3';g.beginPath();g.moveTo(40,36);g.lineTo(104,36);g.lineTo(96,104);g.lineTo(48,104);g.closePath();g.fill();
            g.strokeStyle='#f3e3c3';g.lineWidth=8;g.beginPath();g.arc(108,62,14,-1.3,1.3);g.stroke();
            g.strokeStyle='#d9b98a';g.lineWidth=4;for(const x of [58,72,86]){g.beginPath();g.moveTo(x,28);g.quadraticCurveTo(x-8,18,x,8);g.stroke();}
            g.fillStyle='#f3e3c3';g.font='800 66px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('КАВА',320,68);
        });
    }
    // What stands behind the kiosk's window: a lit shelf with cups and packets, the coffee machine.
    function kioskInside(){
        return canvasTex(256,160,(g,W,H)=>{
            const light=g.createLinearGradient(0,0,0,H);light.addColorStop(0,'#fff1cf');light.addColorStop(1,'#8a6a48');
            g.fillStyle=light;g.fillRect(0,0,W,H);
            const colors=['#b5482f','#e8dcc2','#3f6f58','#d9a23c','#6a4a35','#c9c4b8'];
            for(let row=0;row<2;row++){
                g.fillStyle='#5a4330';g.fillRect(0,46+row*42,W,5);
                for(let i=0;i<15;i++){const h=16+(i*7+row*5)%14;g.fillStyle=colors[(i*5+row*2)%6];g.fillRect(6+i*16.5,46+row*42-h,12,h);}
            }
            g.fillStyle='#3a3d40';g.fillRect(150,96,74,52);g.fillStyle='#9aa0a4';g.fillRect(158,102,58,16);g.fillStyle='#1b1d1f';g.fillRect(172,122,30,20);
            g.fillStyle='#f4efe4';for(let i=0;i<6;i++)g.fillRect(24+i*18,126,12,22);
        });
    }
    // A small street kiosk (a «МАФ»): profiled metal walls, a lit window with a counter under a
    // short awning, a side door, and the sign on the roof edge where nothing covers it.
    function kiosk(){
        const W=2.6,D=2,H=2.5,F=D/2,body=merger(),trim=merger(),metal=merger();
        const wall=(w,h,x,y,z,ry)=>{const g=new THREE.PlaneGeometry(w,h),uv=g.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w/1.6,uv.getY(i)*h/1.6);body.add(g,x,y,z,ry);};
        for(const [w,ry,x,z] of [[W,0,0,F],[W,Math.PI,0,-F],[D,Math.PI/2,W/2,0],[D,-Math.PI/2,-W/2,0]])wall(w,H,x,H/2,z,ry);
        trim.box(W+.16,.1,D+.16,0,H+.05,0).box(W+.06,.16,D+.06,0,.08,0);
        for(const x of [-W/2,W/2])for(const z of [-F,F])trim.box(.07,H,.07,x,H/2,z);
        // Window frame, the counter shelf and the door with its handle.
        for(const x of [-.95,.05,1.05])metal.box(.06,1.12,.07,x,1.6,F+.02);
        for(const y of [1.04,2.16])metal.box(2.06,.06,.07,.05,y,F+.02);
        metal.box(2.1,.05,.36,.05,1.0,F+.17);
        trim.box(.03,1.95,.8,W/2+.015,1.05,-.25);metal.box(.04,.03,.14,W/2+.04,1.05,.04);
        const view=new THREE.PlaneGeometry(2,1.1);view.translate(.05,1.6,F+.012);
        const sign=new THREE.PlaneGeometry(W-.1,.6);sign.translate(0,H+.42,F+.075);
        trim.box(W-.04,.66,.12,0,H+.42,F+.01);
        const awning=merger().box(2.2,.035,.62,.05,2.27,F+.3,0,.24);
        return [part(body,lambert({map:tex?.('roof/box_profile_metal_sheet_grey.webp')||null,color:0x8f9a94})),part(trim,mat.dark),part(metal,mat.white),
            {geometry:view,material:lambert({map:kioskInside(),emissive:0x6b5636}),matrix:new THREE.Matrix4()},
            {geometry:sign,material:lambert({map:kioskFront()}),matrix:new THREE.Matrix4()},
            part(awning,lambert({color:0x2f6f4f}))];
    }
    // The green 1.1 m³ waste container: a tapered steel tub with stamped ribs, side lift pins,
    // two lids and four wheels. Paint: Poly Haven green_metal_rust (CC0).
    function container(){
        const body=merger(),lid=merger(),wheels=merger();
        const tub=new THREE.BoxGeometry(1.3,.92,1.04),p=tub.attributes.position;
        for(let i=0;i<p.count;i++)if(p.getY(i)<0){p.setX(i,p.getX(i)*.88);p.setZ(i,p.getZ(i)*.8);}
        tub.computeVertexNormals();body.add(tub,0,.66,0).box(1.36,.07,1.1,0,1.12,0);
        for(const s of [-1,1]){
            for(const x of [-.42,-.14,.14,.42])body.box(.07,.74,.05,x,.68,s*.475,0,s*.1);
            body.tube(.035,.14,s*.72,.98,0,0,0,Math.PI/2,8);
            lid.box(.64,.045,1.08,s*.33,1.19,0,0,-.04);lid.box(.3,.03,.04,s*.33,1.225,.44);
        }
        for(const x of [-.46,.46])for(const z of [-.34,.34])wheels.tube(.09,.06,x,.09,z,0,0,Math.PI/2,10).box(.05,.14,.05,x,.2,z);
        return [part(body,lambert({map:tex?.('city/green-metal.webp')||null,color:0xe6eadf})),part(lid,lambert({color:0x3a4a3d})),part(wheels,mat.dark)];
    }
    // A tall pole with the flag of Ukraine.
    function flagpole(){
        const pole=merger().tube(.05,7,0,3.5,0,0,0,0,8).add(new THREE.SphereGeometry(.08,8,6),0,7.04,0);
        return [part(pole,mat.metal),{geometry:waveFlag(1.8,1.2,.06,6.8),material:mat.flag,matrix:new THREE.Matrix4()}];
    }
    // A flag hanging from a pole: a wavy sheet, blue on top and yellow below (UV v from 1 to 0).
    function waveFlag(len,tall,x0,top,angle=0){
        const g=new THREE.PlaneGeometry(len,tall,10,2),p=g.attributes.position;
        for(let i=0;i<p.count;i++){
            const u=(p.getX(i)+len/2)/len;
            p.setXYZ(i,x0+u*len,top-tall/2+p.getY(i)-u*u*.12,Math.sin(u*7)*.09*u);
        }
        g.computeVertexNormals();
        if(angle)g.rotateZ(angle);
        return g;
    }
    const streetKinds={
        locker:{stand:locker,solid:{hw:1.22,hd:.34,rot:true}},
        busstop:{stand:shelter,solid:{hw:1.85,hd:.2,rot:true,dz:-.7}},
        kiosk:{stand:kiosk,solid:{hw:1.32,hd:1.02,rot:true}},
        container:{stand:container,solid:{hw:.66,hd:.54,rot:true}},
        flagpole:{stand:flagpole,solid:{r:.1}},
        // Poly Haven covered_car (CC0): the neighbour's car under a tarpaulin.
        coveredcar:{url:'city/ua/covered-car.glb',stand:()=>[],solid:{hw:.95,hd:2.2,rot:true}},
        chair:{url:'city/ua/chair.glb',stand:()=>[],solid:{r:.28}},
        chalkboard:{url:'city/ua/chalkboard.glb',stand:()=>[],solid:{r:.3}},
        // Poly Haven water_manhole_cover, utility_box_01/02 (CC0): flat covers in the street, grey boxes by the walls.
        manhole:{url:`city/ua/manhole${mobile?'-lite':''}.glb`,stand:()=>[]},
        utilitybox:{url:'city/ua/utilitybox.glb',stand:()=>[],solid:{hw:.28,hd:.24,rot:true}},
        utilitybox2:{url:'city/ua/utilitybox2.glb',stand:()=>[],solid:{hw:.48,hd:.24,rot:true}},
    };

    // ---------- details on the walls of the town's own houses ----------
    const hash=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0)/4294967296;};
    let aircon=null,airconWaiting=false;
    function loadAircon(done){
        if(aircon||!gltf)return done();
        if(airconWaiting)return;airconWaiting=true;
        gltf.load(`city/ua/aircon${mobile?'-lite':''}.glb`,g=>{
            g.scene.updateMatrixWorld(true);aircon=[];
            g.scene.traverse(o=>{
                if(!o.isMesh)return;
                shared.add(o.material);
                // Each variant (clean, rusted) is centred on its own node; the fan faces +z.
                const offset=new THREE.Matrix4().makeTranslation(-o.parent.position.x-o.position.x,0,-o.parent.position.z-o.position.z);
                const rusted=/rust/.test(o.name+o.parent.name)?1:0;
                aircon.push({rusted,geometry:o.geometry,material:o.material,matrix:offset.multiply(o.matrixWorld.clone())});
            });
            done();
        },undefined,()=>{});
    }
    const group=new THREE.Group();group.name='city-ukraine';root.add(group);
    function clear(){
        for(const o of [...group.children]){group.remove(o);if(!o.isInstancedMesh)o.geometry?.dispose();else o.dispose();}
    }
    let lastSig=null,lastItems=null;
    function streetOf(o){
        if(o.z<-15)return 'вул. Каштанова';
        return 'вул. Центральна';
    }
    // House numbers: along each street from the bridge, odd on one side and even on the other.
    function numbers(list){
        const out=new Map(),byStreet=new Map();
        for(const o of list){const s=streetOf(o);if(!byStreet.has(s))byStreet.set(s,[]);byStreet.get(s).push(o);}
        for(const arr of byStreet.values()){
            let odd=1,even=2;
            for(const o of arr.sort((a,b)=>a.x-b.x||a.z-b.z)){
                if(o.z<(streetOf(o)==='вул. Центральна'?P.street.z:-35)){out.set(o.id,odd);odd+=2;}else{out.set(o.id,even);even+=2;}
            }
        }
        return out;
    }
    function plateAtlas(list,nums){
        const cols=4,rows=Math.ceil(list.length/cols)||1,CW=256,CH=96;
        const tex=canvasTex(CW*cols,CH*rows,(g)=>{
            list.forEach((o,i)=>{
                const x=(i%cols)*CW,y=Math.floor(i/cols)*CH;
                g.fillStyle='#1f4f99';g.fillRect(x+2,y+2,CW-4,CH-4);g.strokeStyle='#fff';g.lineWidth=4;g.strokeRect(x+8,y+8,CW-16,CH-16);
                g.fillStyle='#fff';g.textBaseline='middle';g.textAlign='left';g.font='700 26px system-ui,sans-serif';
                g.fillText(streetOf(o),x+18,y+CH/2,CW-100);
                g.textAlign='center';g.font='900 52px system-ui,sans-serif';g.fillText(String(nums.get(o.id)),x+CW-44,y+CH/2+2);
                g.fillRect(x+CW-84,y+14,3,CH-28);
            });
        });
        return {tex,cols,rows};
    }
    const floorsOf=h=>Math.max(1,Math.round(h/3.4));
    function apply(items){
        const houses=items.filter(o=>o.t==='building');
        const sig=JSON.stringify(houses.map(o=>[o.id,o.x,o.z,o.r,o.w,o.d,o.h,o.s]))+(aircon?'a':'');
        lastItems=items;
        if(sig===lastSig)return;lastSig=sig;
        clear();
        if(!aircon)loadAircon(()=>{lastSig=null;if(lastItems)apply(lastItems);});
        const gas=merger(),dish=merger(),poles=merger(),plates=merger(),flags=merger();
        const units=[[],[]],unitHouses=[[],[]];
        const nums=numbers(houses),atlas=plateAtlas(houses,nums);
        const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),v=new THREE.Vector3(),one=new THREE.Vector3(1,1,1);
        houses.forEach((o,index)=>{
            owner=o.id;
            const w=o.w,d=o.d,h=o.h,r=o.r||0,X=w/2,Z=d/2,rnd=hash(o.id),fl=floorsOf(h),fh=h/fl;
            let base=Infinity;
            for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){const [dx,dz]=P.rot(a*X,b*Z,r);base=Math.min(base,ground(o.x+dx,o.z+dz));}
            base+=.05;
            const world=(lx,ly,lz)=>{const [dx,dz]=P.rot(lx,lz,r);return [o.x+dx,base+ly,o.z+dz];};
            const pipeSide=rnd<.5?-1:1,plateSide=-pipeSide;
            // Gas pipe: rises from the ground at the front corner, runs along the side wall above
            // on little brackets and goes into the wall near the back. The shop street has none.
            if(!o.id.startsWith('biz-')){
                // Just above the ground-floor windows (they end at 0.55 of the floor + 0.65 m).
                const px=pipeSide*(X+.12),y=Math.min(h-.5,fh*.55+.95),zf=Z-.35,zb=-Z+.6,len=zf-zb;
                const [x0,y0,z0]=world(px,y/2,zf);gas.tube(.045,y,x0,y0,z0);
                const [x1,y1,z1]=world(px,y,(zf+zb)/2);gas.tube(.045,len,x1,y1,z1,r,Math.PI/2);
                const [x2,y2,z2]=world(pipeSide*(X+.06),y,zb);gas.tube(.045,.14,x2,y2,z2,r,0,Math.PI/2);
                for(let z=zb+.5;z<zf;z+=1.8){const [bx,by,bz]=world(pipeSide*(X+.06),y-.07,z);gas.box(.14,.04,.05,bx,by,bz,r);}
                const [vx,vy,vz]=world(px,1.4,zf+.07);poles.box(.05,.05,.16,vx,vy,vz,r);   // the valve handle
            }
            // The address plate near the front corner on the other side wall.
            {
                const cell=index,u0=(cell%atlas.cols)/atlas.cols,u1=u0+1/atlas.cols,v1=1-Math.floor(cell/atlas.cols)/atlas.rows,v0=v1-1/atlas.rows;
                const g=new THREE.PlaneGeometry(.78,.29),uv=g.attributes.uv;
                for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)?u1:u0,uv.getY(i)?v1:v0);
                const [x,y,z]=world(plateSide*(X+.025),2.75,Z-.75);
                plates.add(g,x,y,z,r+plateSide*Math.PI/2);
            }
            // Air conditioners between the windows of the side and back walls, never on the front.
            const sideN=Math.max(1,Math.floor(d/3)),backN=Math.max(2,Math.floor(w/3));
            const spots=[];
            for(let f=0;f<fl;f++){
                const y=f*fh+fh*.55+(f===0?.55:.15);
                for(let k=1;k<sideN;k++)for(const s of [-1,1])spots.push([s*(X+.24),y,-Z+k*d/sideN,s*Math.PI/2]);
                for(let k=1;k<backN;k++)spots.push([-X+k*w/backN,y,-Z-.24,Math.PI]);
                if(sideN===1)for(const s of [-1,1])spots.push([s*(X+.24),y,-Z+.9,s*Math.PI/2]);
            }
            // Rooms you can walk into (shop, cafe, post…): units on their walls showed through from inside.
            const room=typeof cityVenuePlan==='function'&&cityVenuePlan(o,P);
            const count=room?0:Math.min(spots.length,1+Math.floor(rnd*3)+(fl>1?1:0));
            for(let i=0;i<count;i++){
                const k=Math.floor(hash(o.id+i)*spots.length),[lx,ly,lz,ry]=spots.splice(k,1)[0];
                if(Math.abs(lx)>X&&Math.sign(lx)===pipeSide&&Math.abs(ly-(fh*.55+.95))<.8)continue;   // clear of the gas pipe
                const [x,y,z]=world(lx,ly,lz);
                q.setFromAxisAngle(up,r+ry);m4.compose(v.set(x,y,z),q,one);
                const kind=hash(o.id+'r'+i)<.35?1:0;units[kind].push(m4.clone());unitHouses[kind].push(o.id);
            }
            // A satellite dish high on a side wall of every other house.
            if(rnd>.45){
                const s=rnd>.72?1:-1,[x,y,z]=world(s*(X+.32),h-.9,-Z+1.2),a=r+s*Math.PI/2;
                const plate=new THREE.SphereGeometry(.36,mobile?10:14,4,0,tau,0,.55);plate.rotateX(Math.PI/2+.35);
                dish.add(plate,x,y,z,a);
                const [ax,ay,az]=world(s*(X+.12),h-.95,-Z+1.2);dish.box(.24,.04,.04,ax,ay,az,a+Math.PI/2);
                const [lx,ly,lz]=world(s*(X+.62),h-.98,-Z+1.2);dish.box(.06,.06,.12,lx,ly,lz,a);
            }
            // The flag over the door of the town's public buildings.
            if(['police','fire','hospital','school','office','post'].includes(o.s)){
                const side=o.s==='post'?-1:1,lx=side*(X-.9),ly=Math.min(h-.9,o.s==='post'?3.2:4.8),tilt=.6;
                const [x,y,z]=world(lx,ly,Z+.05),a=r;
                poles.add(new THREE.CylinderGeometry(.025,.025,1.9,6).rotateX(Math.PI/2-tilt).translate(0,Math.sin(tilt)*.95,Math.cos(tilt)*.95),x,y,z,a);
                const f=waveFlag(1.05,.7,.12,0);f.rotateY(-Math.PI/2);f.rotateX(-tilt);
                f.translate(0,Math.sin(tilt)*1.85-.02,Math.cos(tilt)*.25);
                flags.add(f,x,y,z,a);
            }
        });
        owner=null;
        // Small wall things cast no shadow: no extra draw calls in the shadow pass on tablets.
        const add=(m,material,shadow=false)=>{const g=m.geometry();if(!g)return;const mesh=new THREE.Mesh(g,material);mesh.matrixAutoUpdate=false;mesh.castShadow=shadow&&!mobile;group.add(mesh);};
        add(gas,mat.gas,true);add(dish,lambert({color:0xd4d6d6}));add(poles,mat.metal);add(flags,mat.flag,true);
        {const g=plates.geometry();if(g){const mesh=new THREE.Mesh(g,lambert({map:atlas.tex}));mesh.matrixAutoUpdate=false;group.add(mesh);}}
        if(aircon)for(const p of aircon){
            const list=units[p.rusted];if(!list.length)continue;
            const im=new THREE.InstancedMesh(p.geometry,p.material,list.length);
            list.forEach((m,i)=>im.setMatrixAt(i,m.clone().multiply(p.matrix)));
            im.castShadow=!mobile;im.computeBoundingSphere?.();im.userData.owners=unitHouses[p.rusted];group.add(im);
        }
        const again=[...concealed];concealed=new Set();conceal(again);
    }
    // Дом спрятан целиком (игрок вошёл в него или камера смотрит сквозь него): табличка,
    // газовая труба, тарелка, флаг и кондиционеры без стены повисли бы в воздухе.
    let concealed=new Set();
    const gone=new THREE.Matrix4().makeScale(0,0,0);
    function conceal(ids=[]){
        const next=new Set([].concat(ids??[]));
        const changed=[...concealed].filter(id=>!next.has(id)).concat([...next].filter(id=>!concealed.has(id)));
        if(!changed.length)return;
        for(const mesh of group.children){
            const owners=mesh.userData.owners;
            if(owners){
                const at=mesh.instanceMatrix,kept=mesh.userData.order??=at.array.slice();
                owners.forEach((id,i)=>{
                    if(!changed.includes(id))return;
                    at.array.set(next.has(id)?gone.elements:kept.subarray(i*16,i*16+16),i*16);at.needsUpdate=true;
                });
                continue;
            }
            const g=mesh.geometry,houses=g?.userData.houses,index=g?.index;if(!houses||!index)continue;
            const kept=g.userData.order??=index.array.slice();
            for(const id of changed)for(const [start,count] of houses.get(id)||[]){
                if(next.has(id))index.array.fill(0,start,start+count);
                else index.array.set(kept.subarray(start,start+count),start);
                index.needsUpdate=true;
            }
        }
        concealed=next;
    }
    return {streetKinds,apply,conceal};
}
