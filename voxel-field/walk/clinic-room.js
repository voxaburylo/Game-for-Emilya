'use strict';

// Like other venues the entrance is at +Z. Keep all destinations local so the
// editor can rotate the whole visit, including employees and their obstacles.
function clinicRoomPlan(o,{solid,place}){
    const X=o.w/2,Z=o.d/2;
    function fixture(x,z,w,d){
        solid(x,z,w,d);
        return {x,z,w,d};
    }
    const desk=fixture(0,-1.9,3.6,.86);
    const doctor=fixture(-4.64,-1.5,.48,.46),receptionist=fixture(0,-2.8,.48,.46);
    const couch=fixture(-5.98,-1.24,.96,2.17),table=fixture(4.26,-1.89,1.48,.84);
    table.top=.895;
    const counter={x:desk.x,z:desk.z+1.05},exam={x:-3.9,z:-.92},vet={x:3.94,z:-.65};
    const dividers=[],plants=[],cabinets=[],shelves=[],tables=[];
    for(const s of [-1,1]){
        const start=-Z+.25,end=-1.48;
        dividers.push(fixture(s*2.62,(start+end)/2,.16,end-start));
        cabinets.push(fixture(s*5.49,-Z+.62,1.84,.72));
        const shelf={x:s*3.61,z:-Z+.58,w:1.46,h:1.86,d:.53};
        shelves.push(shelf);
        place('wooden_display_shelves_01',shelf.x,shelf.z,shelf.w,shelf.h,shelf.d,Math.PI/2);
        place('painted_wooden_sofa',s*3.67,Z-.95,2.36,1.13,.83,Math.PI);
        plants.push(fixture(s*(X-.88),Z-.95,.66,.66));
        tables.push(fixture(s*2.01,Z-.95,.68,.68));
    }
    // A wheelchair and a scale with a height rod stand under the side windows.
    const chair=fixture(X-.95,1.15,.9,.9),scale=fixture(-X+.62,1.7,.5,.6);
    // Waiting patients (clinic-life.js) sit on the inner ends of both sofas.
    const seats=[-1,1].map(s=>({x:s*3.2,z:Z-1.02}));
    return {counter,exam,vet,doctor,receptionist,desk,couch,table,dividers,plants,cabinets,shelves,tables,seats,chair,scale,room:{X,Z}};
}

// One small atlas per city, independent of plot dimensions. The wall owns its
// signs, so no lettering stays in mid-air when the camera cuts that wall away.
const clinicSigns=new WeakMap(),clinicShades=new WeakMap();
function clinicSignMaterial(THREE,shared){
    if(clinicSigns.has(shared))return clinicSigns.get(shared);
    const c=document.createElement('canvas');c.width=512;c.height=256;
    const g=c.getContext('2d');
    g.textAlign='center';g.textBaseline='middle';g.font='bold 48px system-ui';
    ['Регистратура','Кабинет врача','Ветеринар'].forEach((title,i)=>{
        g.fillStyle=['#176760','#236780','#93512d'][i];
        g.fillRect(0,i*84,384,88);
        g.fillStyle='#fffaf0';g.fillText(title,192,i*84+40,339);
    });
    g.fillStyle='#fffaf0';g.fillRect(384,0,128,256);
    g.fillStyle='#243b41';
    ['Ш Б','М Н К','Ы М Б Ш','К Н Ш М Ы','Н Ш И Б М К','Ш Б Н К М Ы И'].forEach((row,i)=>{
        g.font='bold '+[42,31,23,18,15,12][i]+'px system-ui';
        g.fillText(row,448,[39,88,126,160,191,220][i],106);
    });
    const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
    const material=new THREE.MeshLambertMaterial({map});
    clinicSigns.set(shared,material);shared.add(material);
    return material;
}

// The regular furniture pool only covers home plots. Keep these soft shadows
// local to the room so a hidden one never draws its furniture contacts.
function cityRoomContacts(THREE,inside,spots,shared){
    const position=[],color=[],index=[];
    function spot(x,z,w,d){
        const base=position.length/3,n=16;
        position.push(x,.004,z);color.push(0,0,0,.48);
        for(let i=0;i<n;i++){
            const a=i*2*Math.PI/n,dx=w*Math.cos(a),dz=d*Math.sin(a);
            position.push(x+dx*.35,.004,z+dz*.35,x+dx*.68,.004,z+dz*.68);
            color.push(0,0,0,.37,0,0,0,0);
            const j=base+1+i*2,k=base+1+((i+1)%n)*2;
            index.push(base,k,j,j,k,k+1,j,k+1,j+1);
        }
    }
    for(const a of spots){
        spot(a.x,a.z,a.w+.09,a.d+.09);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(color,4));g.setIndex(index);
    let m=clinicShades.get(shared);
    if(!m){
        m=new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,vertexColors:true,
            polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
        clinicShades.set(shared,m);shared.add(m);
    }
    const shadow=new THREE.Mesh(g,m);
    shadow.userData.skipSunCast=true;shadow.raycast=()=>{};
    inside.add(shadow);
}

function furnishClinicRoom(THREE,{o,plan,inside,sides,details,merger,shared}){
    const c=plan.clinic,Z=o.d/2;
    const b=details.batch(),white=0xfffdf2,mint=0xb8ddd6,teal=0x226d69,blue=0x357794,clay=0xba6844;
    const oak=0xd09d6a,steel=0xbacace,dark=0x26444b,red=0xce4943;
    const ball=new THREE.SphereGeometry(1,10,6);
    const round=(...args)=>b.add(ball,...args);
    // A rounded, bevelled top. Bake it into the same vertex-colour batch as
    // the frame, including the curved edges that catch the light.
    function slab(color,x,y,z,w,h,d,r){
        const path=new THREE.Shape();
        const a=w/2-r,e=d/2-r,bevel=Math.min(.018,h*.24,r*.4);
        for(let i=0;i<4;i++){
            const angle=i*Math.PI/2;
            path.absarc(i===1||i===2?-a:a,i<2?e:-e,r-bevel,angle,angle+Math.PI/2);
        }
        path.closePath();
        const shape=new THREE.ExtrudeGeometry(path,{depth:h-2*bevel,curveSegments:2,
            bevelThickness:bevel,bevelSize:bevel,bevelSegments:1});
        b.add(shape,color,x,y-h/2+bevel,z,1,1,1,0,-Math.PI/2);
        shape.dispose();
    }
    function plant(x,y,z,s){
        b.add(new THREE.CylinderGeometry(.18,.13,.32,16),white,x,y+.16*s,z,s,s,s);
        b.can(teal,x,y+.28*s,z,.185*s,.03*s,.185*s);
        b.can(0x493f34,x,y+.32*s,z,.164*s,.01*s,.164*s);
        for(let i=0;i<9;i++){
            const a=i*2.4,l=(.2+.04*(i%3))*s;
            round([0x3c7c54,0x61976c,0x87ad65][i%3],x+.12*s*Math.sin(a),y+.47*s,z+.12*s*Math.cos(a),
                .078*s,l,.026*s,a,.26+i*.103);
        }
    }
    function plus(x,y,z,size){
        b.box(red,x,y,z,size,.3*size,.023);
        b.box(red,x,y,z,.3*size,size,.022);
    }
    function bottle(x,y,z,color){
        b.can(color,x,y+.081,z,.056,.162,.056);
        b.can(white,x,y+.09,z,.058,.086,.058);
        b.can(steel,x,y+.177,z,.039,.033,.039);
        b.can(dark,x,y+.204,z,.044,.028,.044);
    }
    function reception({x,z,w,d}){
        slab(dark,x,.08,z,w-.16,.16,d-.15,.16);
        slab(teal,x,.54,z,w-.08,.82,d-.07,.17);
        slab(white,x,.99,z,w,.1,d,.19);
        for(const s of [-1,1])for(let i=0;i<9;i++){
            b.box(i%2?oak:0xb4865a,s*(.59+.116*i),.536,z+.401,.088,.77,.035);
        }
        b.add(new THREE.CylinderGeometry(.36,.36,.024,32),white,0,.53,z+.406,1,1,1,0,Math.PI/2);
        plus(0,.53,z+.434,.48);
        // Monitor facing the registrar, keyboard, pen holder and forms.
        b.box(dark,-.82,1.06,z,.39,.04,.24);
        b.box(steel,-.82,1.18,z,.066,.26,.065);
        b.box(dark,-.82,1.38,z,.66,.39,.052,0,.12);
        b.box(blue,-.82,1.38,z-.029,.61,.332,.012,0,.12);
        b.box(dark,-.82,1.06,z-.27,.5,.03,.153);
        b.can(teal,-.33,1.12,z,.078,.16,.078);
        for(let i=-1;i<=1;i++)b.can(i?red:dark,-.33+i*.044,1.253,z,.011,.195,.011,0,0,-i*.16);
        b.box(oak,.57,1.059,z+.08,.42,.038,.52);
        b.box(white,.57,1.084,z+.08,.37,.012,.48);
        for(let i=0;i<5;i++)b.box(steel,.57,1.092,z+i*.053,.26,.003,.011);
        b.box(dark,.57,1.095,z-.129,.18,.017,.052);
        plant(1.39,1.04,z,.83);
    }
    function cabinet({x,z,w,d}){
        b.box(dark,x,.07,z,w-.13,.14,d-.13);
        b.box(mint,x,.5,z,w,.78,d-.045);
        slab(white,x,.93,z,w,.08,d,.05);
        for(const dir of [-1,1])for(let i=0;i<3;i++){
            const u=x+dir*w/4,y=.245+i*.255;
            b.box(white,u,y,z+d/2-.02,w/2-.028,.23,.038);
            b.box(steel,u,y+.042,z+d/2+.019,.26,.03,.047);
        }
        for(let i=-1;i<=1;i++)bottle(x-.52+i*.155,.97,z+.07,[teal,clay,blue][i+1]);
        const u=x+.32;
        if(x<0){
            // ECG monitor on the diagnostic cabinet.
            b.box(steel,u,1,z,.41,.06,.23);
            b.box(dark,u,1.23,z,.819,.47,.118);
            b.box(0x102629,u,1.23,z+.064,.745,.401,.017);
            const wave=[[-.34,0],[-.22,0],[-.18,.05],[-.11,-.03],[-.06,.16],[.01,-.13],[.06,0],[.15,0],[.2,.04],[.24,0],[.34,0]];
            for(let i=1;i<wave.length;i++){
                const [a,b0]=wave[i-1],[a1,b1]=wave[i];
                b.box(0x69eaa9,u+(a+a1)/2,1.23+(b0+b1)/2,z+.077,Math.hypot(a1-a,b1-b0)+.008,.015,.006,0,0,Math.atan2(b1-b0,a1-a));
            }
        }else{
            // Ceramic basin with a recessed drain and curved tap.
            const basin=new THREE.LatheGeometry([[0,.008],[.19,.008],[.29,.152],[.27,.171],[.238,.168],[.15,.067],[0,.067]].map(p=>new THREE.Vector2(...p)),24);
            b.add(basin,white,u,.97,z+.06,1.15,1,.93);
            b.can(steel,u,1.04,z+.06,.038,.008,.038);
            const arch=new THREE.CatmullRomCurve3([[0,0,-.25],[0,.25,-.25],[0,.29,-.18],[0,.27,-.04],[0,.225,-.04]].map(p=>new THREE.Vector3(...p)));
            b.add(new THREE.TubeGeometry(arch,12,.018,7),steel,u,.97,z);
            b.can(steel,u,.99,z-.25,.047,.04,.047);
        }
    }
    function cart({x,z,w,d,top=.895},bed){
        for(const dx of [-1,1])for(const dz of [-1,1]){
            const u=x+dx*(w/2-.141),v=z+dz*(d/2-.17);
            b.can(dark,u,.074,v,.074,.065,.074,0,Math.PI/2);
            b.can(steel,u,.074,v,.034,.076,.034,0,Math.PI/2);
            b.can(steel,u,.404,v,.034,.644,.034);
        }
        slab(steel,x,.253,z,w-.16,.058,d-.2,.076);
        slab(white,x,.72,z,w,.09,d,.105);
        slab(bed?blue:teal,x,top-.066,z,w-.035,.132,d-.035,.102);
        if(bed){
            slab(white,x,.973,z-.67,w-.143,.156,.467,.102);
            slab(mint,x,.941,z+.73,w-.12,.092,.409,.055);
        }else{
            // Paw motif printed on the non-slip mat.
            round(mint,x,.896,z+.05,.129,.003,.096);
            for(let i=0;i<4;i++)round(mint,x+(i-1.5)*.108,.896,z-(i===0||i===3?.066:.135),.041,.003,.054);
        }
    }

    reception(c.desk);
    cart(c.couch,true);cart(c.table,false);
    for(const a of c.cabinets)cabinet(a);
    for(const {x,z,w,d} of c.dividers){
        b.box(mint,x,.51,z,w,1.02,d);
        b.box(oak,x,1.045,z,w+.045,.062,d);
        b.box(teal,x,.51,z+d/2,w+.02,1.02,.044);
        // Keep the front of both bays open to the camera and the walking route.
        for(let i=0;i<6;i++)b.box(oak,x,1.774,z-d/2+.09+i*.155,.111,1.399,.086);
    }
    // A slim liner under each supply tray also supports the equipment while
    // the woodwork streams in. Heights match the real boards in the GLTF.
    for(const {x,z,w,h} of c.shelves){
        for(const s of [-1,1])b.box(steel,x+s*(w/2-.073),h*.38,z-.166,.033,h*.76,.049);
        for(const level of [.265,.508,.754]){
            const y=h*level;
            b.box(steel,x,y-.006,z,w-.11,.018,.392);
            for(let i=-1;i<=1;i++){
                const u=x+i*w/3;
                if(level===.508){
                    for(const s of [-1,1])bottle(u+s*.086,y,z+.048,s>0?blue:teal);
                }else{
                    b.box(i?mint:white,u,y+.132,z,.323,.264,.339);
                    b.box(teal,u,y+.132,z+.172,.132,.056,.008);
                    b.box(white,u,y+.132,z+.179,.077,.017,.007);
                }
            }
        }
    }
    for(const {x,z} of c.plants)plant(x,0,z,1.75);
    for(const {x,z} of c.tables){
        b.can(dark,x,.044,z,.226,.088,.226);
        b.can(steel,x,.29,z,.043,.43,.043);
        b.can(oak,x,.536,z,.34,.067,.34);
        for(let i=0;i<3;i++)b.box([teal,white,clay][i],x,.583+i*.026,z,.32,.026,.41,.43-i*.31);
        b.box(white,x,.651,z,.241,.006,.052);
    }
    b.finish(inside).castShadow=true;
    cityRoomContacts(THREE,inside,[c.doctor,c.receptionist,c.desk,c.couch,c.table,...c.cabinets,...c.dividers,...c.plants,...c.tables,...plan.props],shared);

    const rear=new THREE.Group(),wall=details.batch(),signs=merger(),z=-Z+.24;
    sides.find(part=>part.nz===-1).side.add(rear);
    wall.box(mint,0,1.57,z+.017,o.w-.5,3.14,.034);
    wall.box(teal,0,1.04,z+.041,o.w-.5,.093,.032);
    wall.box(oak,0,3.14,z+.042,o.w-.5,.085,.06);
    function plaque(x,y,w,h,u,v,du,dv){
        wall.box(white,x,y,z+.065,w+.085,h+.085,.061);
        const plate=new THREE.PlaneGeometry(w,h),uv=plate.attributes.uv;
        for(let i=0;i<uv.count;i++)uv.setXY(i,(u+du*uv.getX(i))/512,1-(v+dv*(1-uv.getY(i)))/256);
        signs.add(plate,x,y,z+.099);plate.dispose();
    }
    for(const [i,x] of [0,-4.64,4.64].entries()){
        const w=i?2.77:3.53;
        plaque(x,2.475,w,w*.196,3,i*84+4,378,76);
    }
    plaque(Math.max(-6.49,-o.w/2+.61),1.86,.51,1.02,388,2,120,252);
    wall.finish(rear);
    const letters=signs.mesh(clinicSignMaterial(THREE,shared),rear);
    letters.userData.skipSunCast=true;
    return [rear];
}
