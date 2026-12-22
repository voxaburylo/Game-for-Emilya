'use strict';
// Настоящие дома и дворы пяти владений за городом (22.12.2026): ферма, лесопилка,
// автосервис, гараж, загородный дом. Раньше это были одинаковые одноцветные сарайчики.
// Стены, крыши и доски — фото-материалы Poly Haven, которые в игре уже есть (decor/, roof/, city/);
// ящики, бочки, шины, мешки — модели Poly Haven (CC0) в одном файле yard/yard.glb
// (tools/yard-goods.json + tools/venue-goods.mjs). Один дом — одна сетка с группами материалов.
// Картинки и модели грузятся, только когда герой подходит (property-sites.js, dress()).

// Где стоят дома: без THREE, этим же пользуются лес, трава и камни.
const propertyYards=Object.freeze([['farm',-197,10],['mill',-37,-186],['service',231,-5],['garage',-151,201],['cottage',111,95]]);
// Подъезды от дороги: только там, где склон пологий.
const propertyDrives=Object.freeze([[-38.5,-182.5,-42.6,-190.6,-42.2,-194.4],[112.2,98.2,116,100.4,119.6,101.2]]);
const propertyPads=Object.freeze({farm:[8.2,6.6],mill:[8.6,6.2],service:[7.6,4.6],garage:[5.4,5.6],cottage:[3.4,3.2]});
function propertyDriveDistance(x,z){
    let best=Infinity;
    for(const p of propertyDrives)for(let i=0;i+3<p.length;i+=2){
        const dx=p[i+2]-p[i],dz=p[i+3]-p[i+1],t=Math.max(0,Math.min(1,((x-p[i])*dx+(z-p[i+1])*dz)/(dx*dx+dz*dz)));
        best=Math.min(best,Math.hypot(x-p[i]-dx*t,z-p[i+1]-dz*t));
    }
    return best;
}
// Тут не растут трава, кусты и деревья (как litterDumpClear). m — запас для крон.
function propertyYardClear(x,z,m=0){
    for(const [id,px,pz] of propertyYards){
        if(Math.abs(x-px)>15||Math.abs(z-pz)>15)continue;
        const [w,d]=propertyPads[id];
        if(Math.abs(x-px)<4.6+m&&z>pz-2.7-m&&z<pz+2.4)return true;
        const k=((x-px)/(w/2+.5+m))**4+((z-pz-2-d/2)/(d/2+.5+m))**4;
        if(k<1)return true;
    }
    return propertyDriveDistance(x,z)<1.25+m*.5;
}

const PropertyYard=(()=>{
    // [картинка, метров на повтор, цвет, рельеф, повернуть доски]
    const looks={
        barn:['decor/brown_planks_03.jpg',2.2,0xd98066,'decor'],
        siding:['decor/brown_planks_07.jpg',1.25,0xc9a47c,'decor'],
        dark:['decor/dark_wooden_planks.jpg',1.6,0xb59a80,'decor'],
        white:['decor/brown_planks_05.jpg',2,0xf6f1e6,'decor'],
        fresh:['decor/oak_wood_planks.jpg',1.3,0xf1d2a2,'decor'],
        brick:['city/silicate.webp',2.2,0xe6e1d8,'city/relief/silicate_nor.webp'],
        blue:['decor/painted_brick.jpg',2,0xb9c8d6,'decor'],
        stucco:['decor/white_stucco.jpg',2.4,0xf2e3c4,'decor'],
        stone:['decor/sandstone_blocks_08.jpg',2,0xcfc7ba,'decor'],
        concrete:['city/concrete.webp',2.4,0xd2cec6,'city/relief/concrete_nor.webp'],
        tin:['roof/corrugated_iron_diff.jpg',1.12,0xc2bdb6,'roof/corrugated_iron_nor_gl.jpg'],
        sheet:['roof/box_profile_metal_sheet_grey.webp',2,0x6f8497,'roof/box_profile_metal_sheet_nor_gl.jpg'],
        clay:['roof/clay_roof_tiles_02_diff.jpg',2.5,0xffffff,'roof/clay_roof_tiles_02_nor_gl.jpg'],
        shutter:['yard/shutter.webp',2.4,0xffffff,null],
        bark:['furniture/tex/bark_brown_02_Diffuse.jpg',1.1,0xffffff,null],
        straw:['furniture/tex/thatch_roof_angled_Diffuse.jpg',1.6,0xf5d58a,'furniture/tex/thatch_roof_angled_nor_gl.jpg'],
        steel:[null,1,0x8d959a,null,{metalness:.55,roughness:.42}],
        iron:[null,1,0x35393b,null,{metalness:.35,roughness:.55}],
        glass:[null,1,0x2c3b44,null,{metalness:.5,roughness:.12}],
        red:[null,1,0xa83226,null,{metalness:.2,roughness:.45}],
        yellow:[null,1,0xd9a021,null,{metalness:.2,roughness:.45}],
        rings:['rings',1,0xffffff,null]
    };
    const made=new Map();
    // Спил бревна: годовые кольца — маленькая картинка из чисел, без файла.
    function rings(T){
        const n=64,data=new Uint8Array(n*n*4);
        for(let y=0;y<n;y++)for(let x=0;x<n;x++){
            const dx=(x-31)/31,dz=(y-33)/31,a=Math.atan2(dz,dx),r=Math.hypot(dx,dz)*(1+.03*Math.sin(a*5));
            const ring=.86+.14*Math.sin(r*46),edge=r>.92?.42:1,crack=Math.abs(Math.sin(a*3+1))<.03&&r>.2?.7:1,k=ring*edge*crack*(1-.12*r),i=(y*n+x)*4;
            data[i]=224*k;data[i+1]=178*k;data[i+2]=122*k;data[i+3]=255;
        }
        const t=new T.DataTexture(data,n,n);t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;
    }
    function material(T,key){
        if(made.has(key))return made.get(key);
        const [file,size,color,relief,more]=looks[key],mobile=typeof decorDetail==='function'&&decorDetail().mobile;
        const m=new T.MeshStandardMaterial({color,roughness:key==='tin'||key==='sheet'?.6:.92,...more});
        const load=(url,srgb)=>{
            const t=new T.TextureLoader().load(url);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(1/size,1/size);t.anisotropy=mobile?4:8;
            if(srgb)t.colorSpace=T.SRGBColorSpace;return t;
        };
        if(file==='rings')m.map=rings(T);
        else if(file)m.map=load(file,true);
        if(m.map)m.map.colorSpace=T.SRGBColorSpace;
        if(relief){
            m.normalMap=load(relief==='decor'?file.replace('decor/','decor/relief/').replace('.jpg',mobile?'-s.webp':'.webp'):relief);
            m.normalScale.set(1.2,1.2);
        }
        globalThis.WorldWeather?.patchSnow?.(m);
        made.set(key,m);return m;
    }

    // Сборщик: коробки, валы и двускатные крыши с развёрткой в метрах.
    function builder(T){
        const parts=new Map(),p=new T.Vector3(),n=new T.Vector3(),q=new T.Quaternion(),e=new T.Euler();
        const cube=new T.BoxGeometry(),tubes=new Map();
        const bucket=key=>{if(!parts.has(key))parts.set(key,{pos:[],nor:[],uv:[]});return parts.get(key);};
        function add(key,g,x,y,z,a,b,c,{rx=0,ry=0,rz=0,turn=false,uv=null}={}){
            const out=bucket(key),P=g.attributes.position,N=g.attributes.normal,U=g.attributes.uv;
            q.setFromEuler(e.set(rx,ry,rz,'YXZ'));
            for(const i of g.index.array){
                p.fromBufferAttribute(P,i);const lx=p.x*a,ly=p.y*b,lz=p.z*c;n.fromBufferAttribute(N,i);
                let u,v;
                if(uv){u=U.getX(i)*uv[0];v=U.getY(i)*uv[1];}
                // Метры по грани: доски лежат вдоль своей длинной стороны.
                else if(Math.abs(n.y)>.7){u=lx;v=lz;}else if(Math.abs(n.x)>.7){u=lz;v=ly;}else{u=lx;v=ly;}
                if(turn)[u,v]=[v,u];
                p.set(lx,ly,lz).applyQuaternion(q);n.applyQuaternion(q);
                out.pos.push(x+p.x,y+p.y,z+p.z);out.nor.push(n.x,n.y,n.z);
                out.uv.push(uv?u:u+x*.37+z*.21,uv?v:v+(turn?0:y));
            }
        }
        const api={
            box:(key,x,y,z,a,b,c,o)=>add(key,cube,x,y,z,a,b,c,o),
            // Вал или бревно радиуса r и длины len; без поворота стоит вертикально.
            tube(key,x,y,z,r,len,o={},cap=key,sides=14){
                const id=sides+'';
                if(!tubes.has(id)){
                    const side=new T.CylinderGeometry(1,1,1,sides,1,true),disc=new T.CylinderGeometry(1,1,0,sides,1);
                    disc.index.array.copyWithin?.(0,0);tubes.set(id,[side,disc]);
                }
                const [side]=tubes.get(id);
                add(key,side,x,y,z,r,len,r,{...o,uv:[r*6.28,len]});
                // Торцы: два круга.
                const out=bucket(cap);q.setFromEuler(e.set(o.rx||0,o.ry||0,o.rz||0,'YXZ'));
                for(const s of [-1,1])for(let i=0;i<sides;i++){
                    const t=[0,0,i,1,i+1,1];
                    const list=s>0?[t.slice(0,2),t.slice(2,4),t.slice(4,6)]:[t.slice(0,2),t.slice(4,6),t.slice(2,4)];
                    for(const [k,far] of list){
                        const a=k/sides*Math.PI*2,sx=far?Math.sin(a):0,cz=far?Math.cos(a):0;
                        p.set(sx*r,s*len/2,cz*r).applyQuaternion(q);n.set(0,s,0).applyQuaternion(q);
                        out.pos.push(x+p.x,y+p.y,z+p.z);out.nor.push(n.x,n.y,n.z);
                        out.uv.push(.5+sx*.49,.5+cz*.49);
                    }
                }
            },
            // Треугольник фронтона толщиной t на высоте y.
            gable(key,y,z,half,rise,t,turn){
                const out=bucket(key),f=z+t/2,b=z-t/2;
                const tri=(pts,nz)=>{for(const [x0,y0,z0] of pts){out.pos.push(x0,y0,z0);out.nor.push(0,0,nz);out.uv.push(...(turn?[y0,x0]:[x0,y0]));}};
                tri([[-half,y,f],[half,y,f],[0,y+rise,f]],1);tri([[half,y,b],[-half,y,b],[0,y+rise,b]],-1);
            },
            // Двускатная крыша: конёк вдоль z, свес over, спереди и сзади ещё ahead.
            roof(key,y,half,rise,depth,over=.32,ahead=.35,edge='dark'){
                const slope=Math.atan2(rise,half),len=half/Math.cos(slope)+over,mid=len/2;
                for(const s of [-1,1]){
                    const x=s*Math.cos(slope)*mid,cy=y+rise-Math.sin(slope)*mid;
                    api.box(key,x+s*Math.sin(slope)*.09,cy+Math.cos(slope)*.09,0,len,.06,depth+ahead*2,{rz:-s*slope,turn:key==='clay'});
                    for(const e of [-1,1])api.box(edge,x,cy+.02,e*(depth/2+ahead-.02),len,.17,.05,{rz:-s*slope});
                    for(let i=0;i<4;i++)api.box(edge,x,cy-.03,-depth/2+.3+i*(depth-.6)/3,len,.1,.08,{rz:-s*slope});
                }
                api.box(key==='clay'?'clay':'steel',0,y+rise+.13,0,.26,.07,depth+ahead*2);
            },
            finish(){
                cube.dispose();for(const [a,b] of tubes.values()){a.dispose();b.dispose();}
                const g=new T.BufferGeometry(),keys=[...parts.keys()];
                for(const [name,k,size] of [['position','pos',3],['normal','nor',3],['uv','uv',2]]){
                    const all=[];for(const key of keys)for(const v of parts.get(key)[k])all.push(v);
                    g.setAttribute(name,new T.Float32BufferAttribute(all,size));
                }
                let start=0;keys.forEach((key,i)=>{const count=parts.get(key).pos.length/3;g.addGroup(start,count,i);start+=count;});
                g.computeBoundingSphere();return {geometry:g,keys};
            }
        };
        return api;
    }

    function window_(b,x,y,z,w,h,{ry=0,frame='white',bars=true}={}){
        // Проём, откосы, рама и отлив. Повёрнутые окна стоят на боковых стенах.
        const c=Math.cos(ry),s=Math.sin(ry),put=(key,dx,dy,dz,a,bb,cc)=>b.box(key,x+dx*c+dz*s,y+dy,z-dx*s+dz*c,a,bb,cc,{ry});
        put('glass',0,0,.02,w,h,.03);
        for(const k of [-1,1]){put(frame,k*(w/2+.03),0,.05,.09,h+.14,.1);put(frame,0,k*(h/2+.03),.05,w+.14,.09,.1);}
        if(bars){put(frame,0,0,.045,.045,h,.05);put(frame,0,h*.12,.045,w,.04,.05);}
        put(frame,0,-h/2-.09,.1,w+.24,.045,.18);
    }
    function base(b,w,d=4){b.box('concrete',0,-.42,0,w+.16,1.04,d+.16);}
    function walls(b,key,w,h,d,turn){
        // Четыре стены, а не сплошной куб: у ворот видна толщина.
        for(const s of [-1,1]){b.box(key,0,h/2+.1,s*(d/2-.06),w,h,.12,{turn});b.box(key,s*(w/2-.06),h/2+.1,0,.12,h,d-.24,{turn});}
    }
    const lamp=(b,x,y,z)=>{b.box('iron',x,y+.1,z+.12,.05,.05,.26);b.tube('iron',x,y,z+.26,.14,.12);};
    // Штабель: ряды досок с прокладками.
    function boards(b,x,z,rows,len=2.6,ry=0){
        const c=Math.cos(ry),s=Math.sin(ry);
        for(let r=0;r<rows;r++){
            for(let i=0;i<5;i++){const dz=(i-2)*.21;b.box('fresh',x+dz*s,.16+r*.125,z+dz*c,len-(i*7+r*3)%4*.05,.05,.19,{ry});}
            for(const k of [-1,1])b.box('dark',x+k*len*.36*c,.1+r*.125,z-k*len*.36*s,.07,.07,1.05,{ry});
        }
    }
    function logs(b,x,z,rows,n,len=2.6,r=.2){
        for(let j=0;j<rows;j++)for(let i=0;i<n-j;i++){
            const k=(i*5+j*3)%4,R=r*(.9+k*.05);
            b.tube('bark',x+(i-(n-j-1)/2)*r*2.04,r+j*r*1.75,z+(k-1.5)*.05,R,len-k*.06,{rx:Math.PI/2},'rings',12);
        }
    }
    const bulky={crate:[.42,.3],drum:[.3,.3],tyre:[.31,.31],chest:[.36,.24],compressor:[.28,.64],handtruck:[.3,.3],compost:[.5,.9],planter:[.46,.22]};
    const builds={
        farm(b,{w,rooms,gear},goods,solid){
            // Амбар: тёсаные доски, жестяная крыша, ворота на рельсе, рулоны соломы.
            const h=2.95,half=w/2,rise=1.75;
            base(b,w);walls(b,'barn',w,h,4);
            for(const s of [-1,1])b.gable('barn',h+.1,s*1.94,half,rise,.12);
            for(const sx of [-1,1])for(const sz of [-1,1])b.box('white',sx*(half-.03),h/2+.1,sz*1.97,.17,h,.14,{turn:true});
            b.box('white',0,h+.08,2.02,w,.16,.08);
            b.roof('tin',h+.1,half,rise,4);
            b.box('iron',0,2.72,2.12,3.5,.07,.05);
            // Одна створка сдвинута: внутри темно и видна солома.
            b.box('iron',.05,1.32,2.015,1.95,2.44,.02);
            for(const [x,k] of [[-1.02,0],[1.32,1]]){
                b.box('barn',x,1.33,2.1+k*.02,1.2,2.5,.06);
                for(const y of [.17,1.33,2.5])b.box('white',x,y,2.15+k*.02,1.2,.14,.03);
                for(const s of [-1,1])b.box('white',x+s*.53,1.33,2.155+k*.02,.13,2.5,.03,{turn:true});
                for(const s of [-1,1])b.box('white',x,1.33+s*.58,2.15+k*.02,.13,1.46,.025,{rz:s*.72,turn:true});
                for(const s of [-1,1])b.box('iron',x+s*.35,2.65,2.15,.05,.24,.05);
            }
            b.tube('straw',.12,.62,1.88,.5,.7,{rz:Math.PI/2},'straw',18);
            // Люк на сеновал с кран-балкой.
            window_(b,0,h+.72,2,.86,.76,{bars:false});b.box('dark',0,h+1.45,2.3,.12,.14,.9);
            for(const s of [-1,1])for(const z of [-.9,.9])window_(b,s*half,1.75,z,.8,.8,{ry:s*Math.PI/2});
            lamp(b,-half+.45,2.35,2);
            for(let i=0;i<=rooms;i++){b.tube('straw',half+2.05,.6,-1.2+i*1.5,.62,1.2,{rz:Math.PI/2},'straw',20);solid(half+2.05,-1.2+i*1.5,.6,.6);}
            goods('crate',-half+.55,0,2.75,{ry:.2});goods('crate',-half+.6,.36,2.72,{ry:-.25,s:.92});goods('bucket',-half+1.25,0,2.6);
            for(const x of [1.9,2.95])goods('planter',x,0,7.1);
            goods('compost',-half-1.7,0,1.3,{ry:1.5});goods('handtruck',half-.5,0,2.45,{ry:.3});
            if(gear){water(b,half-.2,-3.05);solid(half-.2,-3.05,.6,.6);}
        },
        mill(b,{w,rooms,gear},goods,solid){
            // Лесопилка: навес на столбах со станком, сзади и с боков обшитый; брёвна и штабеля досок.
            const h=3,half=w/2,rise=1.25;
            base(b,w);
            b.box('siding',0,h/2+.1,-1.94,w,h,.12);
            for(const s of [-1,1]){b.box('siding',s*(half-.06),h/2+.1,-.9,.12,h,2.1);b.box('siding',s*(half-.06),.55,1.05,.12,.9,1.8);}
            for(const s of [-1,1]){b.box('dark',s*(half-.1),h/2+.1,1.9,.2,h,.2,{turn:true});b.box('dark',s*(half-.42),h-.28,1.9,.1,.95,.1,{rz:s*.8,turn:true});}
            b.box('dark',0,h+.02,1.9,w,.22,.18);b.box('dark',0,h+.02,0,w,.18,.16);
            for(const s of [-1,1])b.gable('siding',h+.1,s*1.94,half,rise,.1);
            b.roof('tin',h+.1,half,rise,4);
            // Рама пилы: станина на рельсах, бревно и диск.
            for(const s of [-1,1])b.box('steel',0,.52,.2+s*.42,w-1.4,.12,.09);
            for(const x of [-1,0,1])for(const s of [-1,1])b.box('iron',x*(half-.95),.3,.2+s*.42,.09,.5,.09);
            b.tube('bark',-.35,.84,.2,.25,w-2.3,{rz:Math.PI/2},'rings',16);
            b.tube('steel',half-1.45,.98,.2,.46,.02,{rz:Math.PI/2,ry:Math.PI/2},'steel',28);
            b.box('red',half-1.45,.75,-.42,.6,.62,.5);b.box('red',half-1.45,1.52,.2,.16,.12,.82);b.box('red',half-1.45,1.12,-.24,.16,.9,.08);
            logs(b,-half+.95,3.5,3,4,2.4,.2);solid(-half+.95,3.5,.84,1.22);solid(half-.55,3.25,1.16,.54);
            boards(b,half-.55,3.25,3+Math.min(gear,2)*2,2.3);
            if(rooms)boards(b,half-.6,-.95,7,1.2,Math.PI/2);
            if(rooms>1){logs(b,-half-1.3,.2,2,4,2.6,.2);solid(-half-1.3,.2,.84,1.3);}
            goods('ladder',-half+.75,0,-1.5);goods('barrel',half-.55,0,1.4);goods('chest',-half+.7,.1,.2,{ry:Math.PI/2});
            lamp(b,0,h-.35,1.9);
        },
        service(b,{w,rooms,gear},goods,solid){shop(b,w,'blue',goods,solid,{rooms,gear,bays:2});},
        garage(b,{w},goods,solid){shop(b,w,'brick',goods,solid,{rooms:0,gear:0,bays:1});},
        cottage(b,{w},goods,solid){
            // Дачный домик: штукатурка, каменный цоколь, черепица, крыльцо под навесом.
            const h=2.7,half=w/2,rise=1.75;
            base(b,w);walls(b,'stucco',w,h,4);
            b.box('stone',0,.32,0,w+.08,.5,4.08);
            for(const s of [-1,1])b.gable('siding',h+.1,s*1.95,half,rise,.12);
            b.box('dark',0,h+.1,2.02,w+.06,.16,.08);
            b.roof('clay',h+.1,half,rise,4,.4,.4);
            window_(b,0,h+.78,2.01,.7,.7);
            // Дверь, рама, ручка, ступеньки, навес на двух столбах.
            b.box('white',0,1.2,2.02,1.24,2.3,.1);b.box('dark',0,1.16,2.07,1.02,2.12,.06,{turn:true});
            b.box('glass',0,1.72,2.105,.5,.52,.02);b.box('steel',.38,1.1,2.13,.04,.18,.06);
            b.box('concrete',0,.02,2.62,1.9,.2,1.1);b.box('concrete',0,-.08,3.2,1.9,.2,.4);
            for(const s of [-1,1]){b.box('dark',s*.84,1.2,3.05,.1,2.3,.1,{turn:true});b.box('clay',s*.47,2.58,2.62,1.1,.07,1.3,{rz:-s*.42,turn:true});b.box('dark',s*.84,2.32,2.55,.09,.1,1.05);}
            for(const s of [-1,1])window_(b,s*1.72,1.62,2,1,1.15);
            for(const s of [-1,1])for(const z of [-.95,.95])window_(b,s*half,1.62,z,.95,1.15,{ry:s*Math.PI/2});
            b.box('brick',-1.45,h+1.3,-.7,.52,1.9,.52);b.box('concrete',-1.45,h+2.28,-.7,.66,.09,.66);
            for(const s of [-1,1])goods('planter',s*1.75,0,2.42);
            goods('bucket',half-.2,0,2.5,{s:.8});
        }
    };
    // Мастерская и гараж: кирпич, ворота-роллеты, профнастил, труба, шины.
    function shop(b,w,wall,goods,solid,{rooms,gear,bays}){
        const h=2.9,half=w/2,rise=.62,span=bays===2?(w-1.1)/2:2.9;
        base(b,w);walls(b,wall,w,h,4);
        for(const s of [-1,1])b.gable(wall,h+.1,s*1.94,half,rise,.12);
        b.roof('sheet',h+.1,half,rise,4,.28,.3,'iron');
        const doors=bays===2?[-1,1]:[0];
        for(const s of doors){
            const x=s*(span/2+.16);
            b.box('concrete',x,2.62,2.03,span+.2,.26,.14);
            b.box('iron',x,1.3,1.99,span,2.4,.06);
            // На открытом боксе роллета поднята наполовину.
            const up=bays===2&&s>0?.95:0;
            b.box('shutter',x,1.3+up/2,2.05,span-.12,2.36-up,.05);
            for(const k of [-1,1])b.box('steel',x+k*(span/2-.03),1.3,2.08,.08,2.4,.1);
            b.box('steel',x,.14+up,2.09,span-.12,.07,.07);
        }
        if(bays===1)for(const s of [-1,1])window_(b,s*(half+span/2)/2,1.75,2,.62,.8,{bars:false});
        for(const s of [-1,1])for(const z of [-.95,.95])window_(b,s*half,1.95,z,.95,.7,{ry:s*Math.PI/2});
        for(const s of [-1,1]){b.tube('steel',s*(half+.05),h/2+.1,2.12,.045,h);}
        b.box('steel',0,h+.05,2.34,w+.4,.09,.12);
        lamp(b,0,2.62,2.02);
        b.tube('steel',-half+.8,h+.95,-.9,.09,1.3);
        const X=half+1.25;
        for(let i=0;i<(bays===2?4:2);i++)goods('tyre',bays===2?X:half-.48,i*.17,bays===2?1.75:2.42,{rx:-Math.PI/2,ry:i*.7});
        if(bays===1){goods('drum',-half+.05,0,2.55);return;}
        goods('wheel',-half+.5,2.86,2.08);
        goods('drum',-half-1.15,0,1.5);goods('drum',-half-1.2,0,.85,{ry:1.2});
        goods('chest',-half-1.2,0,2.35,{ry:.15});
        if(gear)goods('compressor',X,0,.2);
        if(gear>1){for(const s of [-1,1])b.box('yellow',span/2+.16+s*.85,1.2,1.7,.18,2.2,.22);}
        for(let i=0;i<rooms;i++)goods('crate',-half-1.2,i*.36,-.3,{ry:i*.3});
    }
    // Бак с водой на вышке: поливочная система фермы.
    function water(b,x,z){
        for(const sx of [-1,1])for(const sz of [-1,1])b.box('dark',x+sx*.45,1.1,z+sz*.45,.11,2.2,.11,{turn:true});
        for(const s of [-1,1]){b.box('dark',x+s*.45,1.2,z,.06,1.3,.06,{rx:.7});b.box('dark',x,2.2,z+s*.45,1.15,.1,.12);}
        b.box('dark',x,2.28,z,1.2,.06,1.2);b.tube('steel',x,2.95,z,.55,1.3,{},'steel',20);b.tube('steel',x+.3,1.2,z+.3,.035,2.2);
    }

    // Гравийный двор и подъезд лежат по земле: край тает в траве.
    function pad(T,site,ground,mobile){
        const [w,d]=propertyPads[site.id],step=mobile?.8:.55,cells=[];
        const alpha=(x,z)=>{
            const wob=.16*Math.sin(x*2.1+z)+.12*Math.sin(z*3.3-x*.7);
            const k=(Math.abs(x-site.x)/(w/2))**4+(Math.abs(z-site.z-2-d/2)/(d/2))**4;
            const yard=(1-k+wob)*1.6,drive=(1.05-propertyDriveDistance(x,z)+wob*.7)*1.8;
            return Math.max(0,Math.min(1,Math.max(yard,drive)));
        };
        let x0=site.x-w/2-1,x1=site.x+w/2+1,z0=site.z+1.6,z1=site.z+d+3;
        for(const p of propertyDrives)if(Math.hypot(p[0]-site.x,p[1]-site.z)<8)for(let i=0;i<p.length;i+=2){x0=Math.min(x0,p[i]-1.6);x1=Math.max(x1,p[i]+1.6);z0=Math.min(z0,p[i+1]-1.6);z1=Math.max(z1,p[i+1]+1.6);}
        const nx=Math.ceil((x1-x0)/step),nz=Math.ceil((z1-z0)/step),pos=[],uv=[],col=[],idx=[];
        for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
            const x=x0+i*step,z=z0+j*step,a=alpha(x,z);cells.push(a);
            pos.push(x-site.x,ground(x,z)+.035-site.y,z-site.z);uv.push(x/2.3,z/2.3);col.push(1,1,1,a);
        }
        for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
            const a=j*(nx+1)+i,b=a+1,c=a+nx+1,e=c+1;
            if(cells[a]+cells[b]+cells[c]+cells[e]>0)idx.push(a,c,b,b,c,e);
        }
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
        g.setAttribute('color',new T.Float32BufferAttribute(col,4));g.setIndex(idx);g.computeVertexNormals();
        if(!made.has('gravel')){
            const t=new T.TextureLoader().load('models/ground-gravel.webp');t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.anisotropy=mobile?4:8;
            const m=new T.MeshStandardMaterial({map:t,color:0xcfc4b2,roughness:1,transparent:true,vertexColors:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
            globalThis.WorldWeather?.liftOverSnow?.(m);globalThis.WorldWeather?.patchSnow?.(m);made.set('gravel',m);
        }
        const mesh=new T.Mesh(g,made.get('gravel'));mesh.name='property-pad';mesh.receiveShadow=true;mesh.renderOrder=1;
        return mesh;
    }

    // Сетка дома без картинок (их ставит dress). goods — список вещей для двора.
    function build(T,site,gear){
        const b=builder(T),goods=[],solids=[],cars=[],half=site.w/2;
        const solid=(x,z,hw,hd)=>solids.push({x,z,hw,hd});
        const put=(name,x,y,z,o={})=>{
            goods.push({name,x,y,z,...o});
            // Большие вещи снаружи твёрдые: сквозь бочку не пройти.
            if(bulky[name]&&y<.1&&(z>2.05||Math.abs(x)>half+.1))solid(x,z,...bulky[name]);
        };
        builds[site.id](b,{w:site.w,rooms:site.rooms,gear},put,solid);
        // Купленная техника стоит во дворе: улучшение видно сразу.
        const park=(file,x,z,yaw,length,hw,hd)=>{cars.push({file,x,z,yaw,length});solid(x,z,hw,hd);};
        if(site.id==='farm'&&gear>1)park('models/tractor.glb',-half-2.2,4.3,.25,3.3,1,1.7);
        if(site.id==='mill'&&gear>1)park('models/jcb.glb',-half-3,2.2,.2,5.2,1.1,2.6);
        if(gear>2)park('city/cars/niva.glb',half+2.3,5.2,-.35,3.9,1.1,1.9);
        const {geometry,keys}=b.finish();
        return {geometry,keys,goods,solids,cars};
    }
    let store=null;
    // Герой рядом: настоящие материалы, вещи и двор.
    function dress(T,mesh,site,ground){
        const mobile=typeof decorDetail==='function'&&decorDetail().mobile,data=mesh.userData;
        mesh.material=data.keys.map(k=>material(T,k));
        mesh.add(pad(T,{...site,y:mesh.position.y},ground,mobile));
        store??=createVenueGoods(T,{tex:null,shared:new Set(),mobile,gltf:T.GLTFLoader?new T.GLTFLoader():null,file:'yard/yard.glb'});
        const stock=store.stock(),group=new T.Group();group.name='property-goods';mesh.add(group);
        for(const g of data.goods){
            const free=Math.abs(g.x)>site.w/2+.1||g.z>2.05;
            const y=free&&g.y<2?ground(site.x+g.x,site.z+g.z)-mesh.position.y+g.y:g.y+(free?0:.1);
            stock.put(g.name,g.x,y+(g.rx?.09:0),g.z,g);
        }
        stock.finish(group).catch(e=>console.warn('property goods',e));
        for(const v of data.cars||[])vehicle(T,mesh,site,ground,v);
    }
    // Купленная техника стоит во дворе: та же модель, что в игре, общая память.
    const lit=new Map();
    function vehicle(T,mesh,site,ground,{file,x,z,yaw,length}){
        if(!T.GLTFLoader?.shared)return;
        T.GLTFLoader.shared(file).then(({scene})=>{
            if(!mesh.parent)return;
            const body=T.GLTFLoader.cloneScene(scene),box=new T.Box3().setFromObject(body),size=box.getSize(new T.Vector3()),mid=box.getCenter(new T.Vector3());
            const k=length/Math.max(size.x,size.z),g=new T.Group();
            body.position.set(-mid.x,-box.min.y,-mid.z);
            const inner=new T.Group();inner.add(body);inner.scale.setScalar(k);if(size.x>size.z)inner.rotation.y=Math.PI/2;
            g.add(inner);g.position.set(x,ground(site.x+x,site.z+z)-mesh.position.y,z);g.rotation.y=yaw;g.name='property-vehicle';
            g.traverse(o=>{
                if(!o.isMesh)return;
                o.castShadow=o.receiveShadow=true;
                // Фотоскан трактора подсвечен сам собой и ночью сиял бы: свет берём только от солнца и фонарей.
                if(o.material.emissiveMap&&o.material.emissiveMap===o.material.map){
                    if(!lit.has(o.material)){const m=o.material.clone();m.color.setScalar(.88);m.emissive.setScalar(0);m.emissiveMap=null;lit.set(o.material,m);}
                    o.material=lit.get(o.material);
                }
            });mesh.add(g);
        }).catch(e=>console.warn('property vehicle',e));
    }
    // Где работают нанятые люди. Ходит и рисует их общий мозг улиц (town-brain.js, town-crowd.js):
    // те же жители, метла, ключ и лейка. Точка — [x, z, куда смотрит], x считается от половины дома h.
    const posts={
        farm:h=>[['yard-carry',[[-h+.6,3.5,0],[h-.5,3.25,0]]],['yard-water',[[1.9,6.35,Math.PI],[2.95,6.35,Math.PI]]],['yard-sweep',[[1.5,4.7,2.4],[-1.3,5.3,.6],[-.4,6.6,1.9]]]],
        mill:h=>[['yard-saw',[[-.2,2.55,0]]],['yard-carry',[[h-.55,4.25,0],[-h+2.25,4.2,Math.PI/2]]],['yard-sweep',[[.4,5.2,2.4],[1.7,6,.6],[-.9,6.5,1.9]]]],
        service:h=>[['yard-fix',[[-h-1.2,3.15,0],[-h*.5,2.75,0]]],['yard-carry',[[h+1.25,2.75,0],[h*.5,2.85,0]]],['yard-sweep',[[0,4.8,2.4],[-1.6,5.5,.6],[1.5,5.6,1.9]]]]
    };
    const jobs={
        'yard-carry':{anim:'pick',icon:'chest',label:'Складывает товар'},
        'yard-water':{anim:'harvest',prop:'can',icon:'water',label:'Поливает рассаду'},
        'yard-sweep':{anim:'dig',prop:'broom',icon:'bin',label:'Подметает двор',rate:.8},
        'yard-saw':{anim:'computer',prop:'wrench',ground:'toolbox',icon:'logs',label:'Налаживает пилу'},
        'yard-fix':{anim:'computer',prop:'wrench',ground:'toolbox',icon:'tools',label:'Чинит детали'}
    };
    // Кто нанят — тот и во дворе, с тем же лицом, что в окне бизнеса.
    function crew(brain,site,staff){
        if(!posts[site.id]||!brain)return;
        const spec=PropertyBook.catalog[site.id],list=posts[site.id](site.w/2);
        for(const [id,j] of Object.entries(jobs))if(!brain.jobs[id])brain.job(id,j);
        for(let i=0;i<3;i++){
            const id='yard-'+site.id+'-'+i;
            if(!staff.some(w=>w.id===i)){if(brain.get(id))brain.forget(id);continue;}
            const [job,loop]=list[i];
            brain.place(id,{stay:9+i*2,loop:loop.map(([x,z,yaw])=>[site.x+x,site.z+z,yaw])});
            brain.role(id,{name:spec.team[i],look:{from:spec.faces[i]},show:true,speed:1.1,agenda:[[0,id,job]],
                lines:['Привет, хозяин!','Работа идёт!','Загляни в кассу, там монетки.']});
        }
    }
    return {build,dress,looks,crew,posts};
})();
globalThis.PropertyYard=PropertyYard;
