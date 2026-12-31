'use strict';

// Decorations use the same local coordinates as the furniture and wall openings.
// The runner lies between the counter and the entrance, including in resized rooms.
function cityInteriorPlan(o,plan){
    const counter=plan.props[0],start=counter.z+counter.d/2+.25,end=o.d/2-.38;
    const length=Math.min(7,end-start),width=Math.min(1.86,o.w*.4);
    const margin=(o.w-counter.w)/2-.24;
    const artWidth=Math.min(1.74,margin-.46);
    const paintings=artWidth<.67?[]:[-1,1].map(dir=>({
        x:dir*(counter.w/2+margin/2),w:artWidth,h:artWidth*.71
    }));
    const windows=citySideWindows(o.d);
    const lamps=[];
    for(let i=1;i<windows.length;i++){
        if(i%2===1||windows.length===3)lamps.push((windows[i-1].z+windows[i].z)/2);
    }
    // A small hall with one window per side gets a sconce on each side of it.
    if(windows.length===1){
        const z=Math.min(windows[0].width/2+.55,(o.d-.48)/2-.3);
        lamps.push(-z,z);
    }
    return {runner:{width,length,z:end-length/2},paintings,windows,lamps};
}

// Rooms are cut at this height: with somebody inside, the walls above it hide with the roof.
const CITY_ROOM_CUT=3.9;

// What each room is finished with. Shops differ by their address: a supermarket, a store with
// household goods and toys, a corner grocery.
function cityRoomLook(o){
    const base={
        cafe:{top:0xefe2ca,low:'planks',line:0x6b4a30,accent:0x8a4b32,floorMat:0x4a3a30,window:'curtain',cloth:0xb9785a,shade:0x8d5640,lamp:'warm',front:'oak'},
        bakery:{top:0xf5ead6,low:'tile',line:0xb07a3e,accent:0xb07a3e,floorMat:0x5a4634,window:'blind',cloth:0xe9d9b8,lamp:'warm',front:'oak'},
        shop:{top:0xffffff,low:'plain',lowColor:0xd9dee0,line:0x2f8a45,accent:0x2f8a45,floorMat:0x3b4043,window:'blind',cloth:0xf4f4f0,lamp:'tube',front:'white'},
        police:{top:0xfbfbf6,low:'plain',lowColor:0x8fa6b8,line:0x2a4a78,accent:0x24508c,floorMat:0x30363c,window:'slats',cloth:0xe4e6e6,lamp:'tube',front:'white'},
        office:{top:0xffffff,low:'plain',lowColor:0xd5d8d6,line:0x8a9094,accent:0x3f6a8a,floorMat:0x3b4043,window:'slats',cloth:0xeceeee,lamp:'tube',front:'oak'},
        post:{top:0xffffff,low:'plain',lowColor:0xdcdedf,line:0x1f7a8c,accent:0x1f7a8c,floorMat:0x3b4043,window:'blind',cloth:0xf4f4f0,lamp:'tube',front:'white'},
        culture:{top:0xf6ecd8}   // свои стены и мебель — в culture-house.js
    }[o.s]||globalThis.BizRooms?.looks[o.s];
    if(o.s!=='shop')return base;
    if(o.id==='sin-atb')return {...base,line:0x24508d,accent:0x24508d,goods:[['drinks','sweets'],['dry','home']],signs:['signDry','signHome'],back:['dairy','drinks']};
    if(o.id==='sin-avr')return {...base,line:0xe2a21c,accent:0xb8322a,goods:[['toys','toys'],['home','homeB']],signs:['signToys','signHome'],back:['homeB','sweets']};
    if(o.id==='sin-fort')return {...base,line:0xd0702a,accent:0xb85a20,goods:[['produce','sweets'],['dry','drinks']],signs:['signVeg','signDry'],back:['dairy','sweets']};
    return {...base,goods:[['produce','produce'],['dry','sweets']],signs:['signVeg','signDry'],back:['dairy','drinks']};
}

// Пол и стены комнаты с мягкими тенями в углах: сетка с цветом в вершинах, без новых вызовов рисования.
// Линии сетки чаще у стен, где тень меняется быстро.
function cityRoomLines(from,to,edges,step=1.2){
    const list=[from,to];
    for(const [e,dir] of edges)for(const d of [.08,.2,.4,.75,1.2]){const v=e+dir*d;if(v>from+.02&&v<to-.02)list.push(v);}
    list.sort((a,b)=>a-b);
    const out=[list[0]];
    for(const v of list.slice(1)){
        const last=out[out.length-1];if(v-last<.02)continue;
        const n=Math.ceil((v-last)/step);for(let i=1;i<=n;i++)out.push(last+(v-last)*i/n);
    }
    return out;
}
// Насколько темнее возле стены: d — расстояние до угла в метрах.
function cityCornerShade(d,deep,wide){return 1-deep*Math.exp(-Math.max(0,d)/wide);}

function createCityInteriors(THREE,{details,tex,merger,shared,mobile,goods,gltf}){
    const gold=0xc9a05a,cream=0xfff3dc,iron=0x352b27,walnut=0x5b3521;
    const tau=Math.PI*2,cache=new Map();
    // Rounder than the batch's own cylinder: things seen from an arm's length.
    const disc=new THREE.CylinderGeometry(1,1,1,28),cone=new THREE.CylinderGeometry(.62,1,1,20,1,true),handle=new THREE.TorusGeometry(1,.26,mobile?3:4,mobile?5:8,Math.PI*1.25);
    function material(key,make){
        if(!cache.has(key)){
            const m=make();cache.set(key,m);shared.add(m);
        }
        return cache.get(key);
    }
    function canvas(w,h,draw){
        const c=document.createElement('canvas');c.width=w;c.height=h;
        draw(c.getContext('2d'));
        const t=new THREE.CanvasTexture(c);
        t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
        return t;
    }
    function hang(parent,geometry,mat,x,y,z,rx=0){
        const m=new THREE.Mesh(geometry,mat);
        m.position.set(x,y,z);m.rotation.x=rx;m.userData.skipSunCast=true;
        m.receiveShadow=true;parent.add(m);
        return m;
    }

    // Smooth-shaded painted parts are batched per room; textured ones share a material.
    const surfaces={
        plaster:()=>({map:tex('decor/white_stucco.jpg')}),
        planks:()=>({map:tex('decor/oak_wood_planks.jpg')}),
        tile:()=>({map:tex('city/inside/wall-tile.webp')})
    };
    // Отражение комнаты в глянцевом полу и на лаке: светлый потолок с лампами и окна по бокам.
    // Маленькая картинка 6×32×32, одна на все комнаты.
    let mirrored=null;
    function roomSky(){
        if(mirrored)return mirrored;
        const n=32,faces=[];
        for(let f=0;f<6;f++){
            const data=new Uint8Array(n*n*4);
            for(let y=0;y<n;y++)for(let x=0;x<n;x++){
                const u=(x+.5)/n*2-1,up=1-(y+.5)/n*2,i=(y*n+x)*4;let v;
                if(f===2)v=Math.abs(Math.abs(u)-.42)<.1&&Math.abs(up)<.8?255:120;       // потолок с лампами
                else if(f===3)v=46;                                                      // пол
                else{const win=(f<2||f===4)&&up>-.12&&up<.42&&Math.abs(Math.abs(u)-.45)<.24;v=win?215:70+40*(up+1)/2;}
                data.set([v,v*.985,v*.95,255],i);
            }
            const t=new THREE.DataTexture(data,n,n);t.needsUpdate=true;faces.push(t);
        }
        mirrored=new THREE.CubeTexture(faces);mirrored.colorSpace=THREE.SRGBColorSpace;
        mirrored.generateMipmaps=true;mirrored.minFilter=THREE.LinearMipmapLinearFilter;mirrored.magFilter=THREE.LinearFilter;mirrored.needsUpdate=true;
        return mirrored;
    }
    // One program for every floor, wall and wooden board: photo × baked shade + grazing reflection.
    function glossy(options,shine){
        // Планшет и телефон на пределе: там отражения нет, остаются свет, тени в углах и фото.
        if(mobile)return new THREE.MeshLambertMaterial({...options,vertexColors:true});
        const m=new THREE.MeshLambertMaterial({...options,vertexColors:true,envMap:roomSky(),combine:THREE.AddOperation,reflectivity:shine});
        m.onBeforeCompile=shader=>{
            shader.fragmentShader=shader.fragmentShader.replace('#include <envmap_fragment>',
                THREE.ShaderChunk.envmap_fragment.replace('outgoingLight += envColor.xyz * specularStrength * reflectivity;',
                    'outgoingLight += envColor.xyz * reflectivity * ( .12 + .88 * pow( 1. - saturate( dot( -cameraToFrag, worldNormal ) ), 3. ) );'));
        };
        m.customProgramCacheKey=()=>'city-room';
        return m;
    }
    const finish=(name,color=0xffffff,shine=.03)=>material('finish-'+name+color,()=>glossy({...surfaces[name](),color},shine));
    // Vertices of a flat sheet with baked shade: at(u,v) → point, shade(u,v) → brightness.
    function sheets(size){
        const pos=[],nor=[],uv=[],col=[],idx=[];
        return {
            add(us,vs,at,normal,shade){
                const base=pos.length/3;
                for(const v of vs)for(const u of us){pos.push(...at(u,v));nor.push(...normal);uv.push(u/size,v/size);const k=shade(u,v);k.length?col.push(...k):col.push(k,k,k);}
                for(let j=0;j<vs.length-1;j++)for(let i=0;i<us.length-1;i++){const a=base+j*us.length+i,b=a+us.length;idx.push(a,a+1,b+1,a,b+1,b);}
            },
            mesh(mat,parent){
                if(!idx.length)return null;
                const g=new THREE.BufferGeometry();
                for(const [name,list,k] of [['position',pos,3],['normal',nor,3],['uv',uv,2],['color',col,3]])g.setAttribute(name,new THREE.Float32BufferAttribute(list,k));
                g.setIndex(idx);g.computeBoundingSphere();
                const m=new THREE.Mesh(g,mat);m.receiveShadow=true;m.matrixAutoUpdate=false;parent.add(m);return m;
            }
        };
    }
    // The floor: dark where it meets the walls, a little lighter in the middle under the lamps.
    const floors={
        shop:['decor/granite_tile_03.jpg',1.9,0xe4e9ee,3.3,.34],post:['decor/granite_tile_03.jpg',1.9,0xe4e9ee,3.1,.3],pets:['decor/granite_tile_03.jpg',1.9,0xfff3e0,2.9,.26],
        hospital:['city/inside/linoleum.webp',2.1,0xe2effa,1.42,.36],police:['city/inside/linoleum.webp',2.1,0xffffff,1,.2],
        barber:['decor/floor_tiles_06.jpg',1.9,0xffffff,1.5,.34],candy:['decor/interior_tiles.jpg',1.7,0xffffff,1.25,.3],bakery:['decor/floor_tiles_08.jpg',2.1,0xffffff,1.15,.14],
        office:['decor/laminate_floor_03.jpg',2.1,0xffffff,1,.17],toys:['decor/laminate_floor_03.jpg',2.1,0xffffff,1,.17],
        cafe:['decor/herringbone_parquet.jpg',2.1,0xffffff,1,.17],culture:['decor/herringbone_parquet.jpg',2.1,0xffffff,1,.17],florist:['decor/herringbone_parquet.jpg',2.1,0xffffff,1,.15]
    };
    function floor(o,parent){
        const [url,size,tone,lift,shine]=floors[o.s]||['city/inside/floor-tile.webp',2.1,0xffffff,1.1,.2];
        const X=o.w/2,Z=o.d/2,x=X-.24,z=Z-.24,m=sheets(size);
        m.add(cityRoomLines(-X,X,[[-x,1],[x,-1]]),cityRoomLines(-Z,Z,[[-z,1],[z,-1]]),(u,v)=>[u,0,-v],[0,1,0],(u,v)=>
            cityCornerShade(x-Math.abs(u),.34,.26)*cityCornerShade(v>0?z-v:z+v,v>0?.34:.12,.26)*(.95+.08*Math.cos(u/X*1.5)*Math.cos(v/Z*1.5)));
        return m.mesh(material('floor-'+url+tone,()=>glossy({map:tex(url),color:new THREE.Color(tone).multiplyScalar(lift)},shine)),parent);
    }
    // Wooden parts of the furniture take the photo of oak instead of one flat colour.
    const timber=new Set([0xb98a5c,0xa87a4e,0xc79a6a,0xd2a877,0xb98a56,0x6b4a30,0x5b3521,0x7a5638,0xc9a271,0xbd935f,0xc39a68,0x4b3a2e,0xd09d6a,0xb4865a,0x5b3425,0x6b4630,0x4a3024,0x8a5a3a,0x744830,0x9a6b43,0xb98a58,0x5b3f2b,0x3a2720,0x55372a,0x5a4030,0x4a3527]);
    const grain={has:c=>timber.has(c),size:1.5,tone:[1.75,2.55,3.55],get material(){return material('grain',()=>glossy({map:tex('decor/oak_wood_planks.jpg')},.12));}};
    const roomBatch=()=>details.batch(grain);
    const surface=(name,color=0xffffff)=>material(name+color,()=>new THREE.MeshLambertMaterial({...surfaces[name](),color}));
    const glassy=()=>material('glass',()=>new THREE.MeshPhongMaterial({color:0xcfe4ea,transparent:true,opacity:.16,
        shininess:80,depthWrite:false,side:THREE.DoubleSide}));
    const white=0xf3f3ef,steel=0xb4babd,dark=0x2f3437,rubber=0x1e2022,oak=0xb98a5c,grey=0x9aa1a5;

    // Everything against a wall or on a counter is laid out in its own frame:
    // u along the front, v towards the room; turn=0 looks at the entrance (+Z).
    function place(x,z,turn){
        const c=Math.cos(turn),s=Math.sin(turn);
        return (u,v)=>[x+u*c+v*s,z-u*s+v*c];
    }

    // ---------- goods on the shelves ----------
    const ranges={
        dairy:[['milk',.09,.23,.08],['kefir',.09,.21,.08],['@yogurt',.035,.13],['cheese',.15,.1,.1],['butter',.13,.09,.09],['@milkBottle',.045,.24]],
        dry:[['buckwheat',.13,.21,.08],['rice',.13,.21,.08],['flour',.16,.25,.1],['sugar',.13,.2,.09],['pasta',.14,.26,.07],['oats',.15,.22,.08],['tea',.15,.11,.08],['coffee',.12,.18,.08]],
        sweets:[['cookies',.17,.2,.07],['wafers',.17,.17,.07],['chocolate',.13,.19,.05],['chips',.18,.25,.09],['tea',.15,.11,.08],['juiceA',.09,.22,.08]],
        drinks:[['@water',.05,.29],['@lemonade',.05,.29],['juiceA',.09,.23,.08],['juiceO',.09,.23,.08],['@kvass',.055,.29],['@grape',.045,.26],['@compote',.05,.27],['@oil',.045,.28]],
        home:[['powder',.17,.26,.09],['*bleach',.1,.26],['*spray',.15,.27],['soap',.13,.09,.08],['napkins',.17,.15,.1],['*canister',.2,.27],['toothpaste',.15,.09,.05],['*cleaner',.1,.24]],
        homeB:[['lamp',.12,.2,.12],['candles',.12,.2,.08],['*pot',.24,.17],['*bowl',.2,.11],['*jug',.25,.2],['napkins',.17,.15,.1],['catfood',.15,.22,.08],['dogfood',.16,.25,.09]],
        toys:[['doll',.17,.27,.09],['blocks',.2,.22,.1],['car',.2,.16,.12],['bear',.18,.25,.12],['*duck',.17,.19],['paints',.2,.17,.05],['ball',.2,.24,.12],['*football',.22,.21]]
    };
    // One shelf row: a few faces of the same product side by side, as a shop lays them out.
    function row(st,range,at,y,length,depth,room,turn,seed){
        const list=ranges[range];
        let u=-length/2+.03,i=seed;
        while(u<length/2-.08){
            const [name,w,h,d]=list[i%list.length],kind=name[0],id=name.replace(/^[@*]/,'');
            const width=kind==='@'?w*2+.012:w+.014,height=Math.min(h,room);
            const faces=Math.max(2,Math.round(.4/width));
            for(let k=0;k<faces&&u+width<=length/2-.02;k++,u+=width){
                const deep=kind==='*'||mobile?1:2;
                for(let j=0;j<deep;j++){
                    const span=kind==='@'?w*2:kind==='*'?w:d,[x,z]=at(u+width/2,depth/2-.03-span/2-j*(span+.015));
                    // Now and then somebody has already taken a pack from the front.
                    if(!j&&(i*7+k*5)%11===0&&deep>1)continue;
                    if(kind==='@')st.bottle(id,x,y,z,w,height);
                    else if(kind==='*')st.put(id,x,y,z,{h:height,ry:turn+(id==='bleach'?0:.1*(k%2))});
                    else st.pack(id,x,y,z,w,height,d,turn);
                }
            }
            u+=.012;i++;
        }
    }
    // White metal shelving with a perforated back, price rails and an optional sign on top.
    function rack(b,st,a,turn,fill,{accent=0x2f8a45,levels,sign,seed=0,wood=false}={}){
        const long=Math.max(a.w,a.d),D=Math.min(a.w,a.d),at=place(a.x,a.z,turn);
        const body=wood?oak:white,bar=(c,u,y,v,w,h,d)=>{const [x,z]=at(u,v);b.box(c,x,y,z,w,h,d,turn);};
        levels??=a.h>1.8?5:4;
        bar(dark,0,.05,0,long-.04,.1,D-.08);
        bar(wood?0xa87a4e:0xdadedf,0,a.h/2,-D/2+.015,long,a.h-.04,.03);
        for(const s of [-1,1])bar(body,s*(long/2-.015),a.h/2,0,.03,a.h,D);
        const step=(a.h-.14)/levels;
        for(let i=0;i<levels;i++){
            const y=.12+i*step;
            bar(body,0,y,0,long-.06,.026,D-.02);
            if(fill){
                bar(accent,0,y-.002,D/2-.004,long-.06,.05,.012);
                const [x,z]=at(0,D/2+.004);st.tags(x,y-.002,z,long-.1,turn,i+seed);
                fill(i,y+.013,step-.05,long-.07,D-.05,at);
            }
        }
        bar(body,0,a.h-.012,0,long,.024,D);
        if(sign){
            const [x,z]=at(0,D/2+.012),[bx,bz]=at(0,D/2-.02);
            b.box(accent,bx,a.h+.11,bz,Math.min(1.5,long)+.04,.27,.04,turn);
            st.print(sign,x,a.h+.11,z,Math.min(1.5,long),.24,turn);
        }
    }
    // Fruit and vegetables: plastic crates on a stand, the upper row tilted to the buyer.
    const crops=[['apple',.1],['pear',.1],['lemon',.1],['onion',.085],['pomegranate',.11],['kiwi',.09],['banana',.05],['lime',.09]];
    function produce(b,st,a,turn,seed,accent,sign){
        const long=Math.max(a.w,a.d),D=Math.min(a.w,a.d),at=place(a.x,a.z,turn),n=Math.max(1,Math.round(long/.6));
        const bar=(c,u,y,v,w,h,d,rx=0)=>{const [x,z]=at(u,v);b.box(c,x,y,z,w,h,d,turn,rx);};
        for(const s of [-1,1]){bar(dark,s*(long/2-.03),.5,-D/2+.04,.05,1,.05);bar(dark,s*(long/2-.03),.33,D/2-.06,.05,.66,.05);}
        bar(oak,0,.16,0,long,.04,D);bar(accent,0,.12,D/2,long,.09,.02);
        for(let i=0;i<n;i++){
            const u=long*((i+.5)/n-.5),[name,step]=crops[(i+seed)%crops.length],tilt=.3,w=long/n-.05;
            for(const [y,v,rx,full] of [[.86,-.06,tilt,true],[.19,.02,0,false]]){
                // A plywood tray: bottom and four sides, then the fruit in rows.
                const c=Math.cos(rx),s=Math.sin(rx),on=(du,h,dv)=>{const [x,z]=at(u+du,v+dv*c+h*s);return [x,y+h*c-dv*s,z];};
                const panel=(du,h,dv,W,H,d)=>{const [x,py,z]=on(du,h,dv);b.box((i+(full?0:1))%2?0xc9a271:0xbd935f,x,py,z,W,H,d,turn,rx);};
                panel(0,.012,0,w,.024,.54);
                for(const k of [-1,1]){panel(k*(w/2-.01),.08,0,.02,.14,.54);panel(0,.08,k*.262,w,.14,.02);}
                const [crop,gap]=full?[name,step]:crops[(i+seed+3)%crops.length],loose=crop==='banana';
                const nu=loose?Math.floor(w/.13):Math.floor((w-.05)/gap),nv=loose?2:Math.floor(.5/gap);
                for(let layer=0;layer<(mobile||!full?1:2);layer++)for(let j=0;j<nv-layer;j++)for(let k=0;k<nu-layer;k++){
                    if(mobile&&(j+k)%2)continue;
                    const turnBy=(i*3+j*5+k*7+layer)*1.7;
                    const [x,py,z]=on((k-(nu-1-layer)/2)*(loose?.12:gap),(mobile?.05:.028)+layer*gap*.72,(j-(nv-1-layer)/2)*(loose?.22:gap));
                    st.put(crop,x,py,z,{s:crop==='pear'||crop==='onion'||crop==='kiwi'||crop==='lime'?1.25:1,ry:turnBy,rx:loose?0:.3*Math.sin(turnBy*3)});
                }
                if(full){const [x,py,z]=on(0,.08,.275);st.tags(x,py,z,.13,turn,i+seed);}
            }
        }
        if(sign){
            const [x,z]=at(0,-D/2+.09),[bx,bz]=at(0,-D/2+.05);
            for(const s of [-1,1]){const [px,pz]=at(s*.6,-D/2+.04);b.box(dark,px,1.25,pz,.04,.6,.04,turn);}
            b.box(accent,bx,1.62,bz,1.54,.34,.04,turn);st.print(sign,x,1.62,z,1.5,.3,turn);
        }
    }
    // A tall glass-door fridge: lit white inside, drinks and dairy on wire shelves.
    function fridge(b,st,g,{x,z,w,h,d},turn,range,sign,accent){
        const at=place(x,z,turn),bar=(c,u,y,v,W,H,D)=>{const [X,Z]=at(u,v);b.box(c,X,y,Z,W,H,D,turn);};
        bar(dark,0,.07,0,w-.04,.14,d-.06);
        bar(0xdfe6e8,0,h/2,-d/2+.03,w,h-.1,.06);
        for(const s of [-1,1])bar(accent,s*(w/2-.03),h/2+.05,0,.06,h-.1,d);
        bar(white,0,h-.13,0,w,.26,d);bar(white,0,.18,0,w-.1,.1,d-.04);
        const [sx,sz]=at(0,d/2+.006);st.print(sign,sx,h-.13,sz,Math.min(w-.04,.98),.24,turn);
        const step=(h-.55)/4;
        for(let i=0;i<4;i++){
            const y=.24+i*step;
            if(i)bar(steel,0,y,0,w-.12,.016,d-.14);
            row(st,range,(u,v)=>at(u,v),y+.012,w-.14,d-.12,step-.05,turn,i*2+(sign==='signDairy'?0:1));
        }
        const doors=w>1?2:1;
        for(let i=0;i<doors;i++){
            const W=(w-.08)/doors,u=(i-(doors-1)/2)*W;
            for(const s of [-1,1])bar(dark,u+s*(W/2-.015),h/2-.04,d/2-.01,.03,h-.46,.03);
            for(const y of [.21,h-.28])bar(dark,u,y,d/2-.01,W,.03,.03);
            bar(steel,u+(i?-1:1)*(W/2-.06),h/2,d/2+.02,.022,.5,.03);
            const [px,pz]=at(u,d/2-.005);g.box(W-.03,h-.48,.008,px,h/2-.04,pz,turn);
        }
    }
    // Steel racks at the post office: bare posts and shelves with parcels.
    function parcelRack(b,st,a,turn,seed){
        const long=Math.max(a.w,a.d),D=Math.min(a.w,a.d),at=place(a.x,a.z,turn),levels=a.h>1.8?4:3,step=(a.h-.1)/levels;
        const bar=(c,u,y,v,w,h,d)=>{const [x,z]=at(u,v);b.box(c,x,y,z,w,h,d,turn);};
        for(const u of [-1,1])for(const v of [-1,1])bar(0x59636b,u*(long/2-.02),a.h/2,v*(D/2-.02),.04,a.h,.04);
        for(let i=0;i<levels;i++){
            const y=.12+i*step;
            bar(0xaeb5b9,0,y,0,long,.03,D);bar(i%2?0x1f7a8c:0x59636b,0,y,D/2,long,.055,.014);
            const [cx,cz]=at(0,0);parcels(b,cx,y+.015,cz,long-.08,D,seed+i*2,turn);
        }
    }
    // Lockers (police) and a parcel terminal (post): a steel bank of doors.
    function lockers(b,{x,z,w,h,d},turn,color,doors,rows){
        const at=place(x,z,turn),bar=(c,u,y,v,W,H,D)=>{const [X,Z]=at(u,v);b.box(c,X,y,Z,W,H,D,turn);};
        bar(dark,0,.04,0,w-.04,.08,d-.04);bar(color,0,h/2+.04,0,w,h-.08,d);
        const W=w/doors,H=(h-.12)/rows;
        for(let i=0;i<doors;i++)for(let j=0;j<rows;j++){
            const u=(i-(doors-1)/2)*W,y=.1+(j+.5)*H;
            bar(white,u,y,d/2+.006,W-.025,H-.025,.014);
            bar(dark,u+W*.34,y,d/2+.02,.022,Math.min(.1,H*.4),.02);
            if(rows===1)for(let k=0;k<4;k++)bar(grey,u,h-.28-k*.04,d/2+.014,W*.5,.012,.006);
        }
    }
    // Folders on open shelves of a white cabinet with two doors below.
    const binderColors=[0x2b4f7a,0x8a2f2a,0x3d6b46,0xd9b54a,0x4a4f57,0xe8e4da];
    function files(b,st,a,turn,accent){
        const at=place(a.x,a.z,turn);
        rack(b,st,a,turn,null,{accent,wood:true,levels:5});
        const step=(a.h-.14)/5,D=a.d;
        for(const s of [-1,1]){
            const [x,z]=at(s*a.w/4,D/2);b.box(0xc79a6a,x,.12+step,z,a.w/2-.03,step*2-.02,.022,turn);
            const [hx,hz]=at(s*.06,D/2+.02);b.box(steel,hx,.12+step,hz,.016,.16,.02,turn);
        }
        let k=Math.round(a.x*7+50);
        for(let i=2;i<5;i++){
            let u=-a.w/2+.06;
            while(u<a.w/2-.1){
                if(k*5%7===0){u+=.1;k++;continue;}
                const t=.05+.02*(k%3),h=Math.min(step-.05,.26+.03*(k%2)),[x,z]=at(u+t/2,.02),[lx,lz]=at(u+t/2,.02+D*.35+.002);
                b.box(binderColors[k%6],x,.135+i*step+h/2,z,t,h,D*.7,turn);
                b.box(white,lx,.135+i*step+h*.62,lz,t*.6,h*.34,.004,turn);
                u+=t+.006;k++;
            }
        }
    }
    function cupboard(b,st,a,turn,side,s){
        const at=place(a.x,a.z,turn),bar=(c,u,y,v,W,H,D)=>{const [X,Z]=at(u,v);b.box(c,X,y,Z,W,H,D,turn);};
        const H=.86;
        bar(dark,0,.04,0,a.w-.06,.08,a.d-.06);bar(0xc79a6a,0,H/2+.02,0,a.w,H-.08,a.d-.02);bar(white,0,H,0,a.w+.03,.035,a.d+.02);
        for(const k of [-1,1]){bar(0xd2a877,k*a.w/4,H/2+.02,a.d/2-.004,a.w/2-.02,H-.12,.016);bar(steel,k*.05,H*.66,a.d/2+.012,.016,.14,.02);}
        if(side<0){
            // Printer with a sheet in the tray.
            bar(0xe9eaea,0,H+.15,0,.46,.26,.38);bar(dark,0,H+.285,0,.44,.02,.36);bar(white,0,H+.09,.24,.24,.008,.2);
            bar(0x3a7ac0,.15,H+.24,.192,.1,.03,.006);
        }else{
            const [x,z]=at(-.18,0);st.put('kettle',x,H+.018,z,{s:.85,ry:turn+.4});
            for(let i=0;i<3;i++){const [cx,cz]=at(.1+i*.11,.05*(i%2));b.can([white,0x3f6a8a,0xc9a05a][i],cx,H+.065,cz,.036,.09,.036);}
        }
    }
    function officeChair(b,a,turn,color){
        const at=place(a.x,a.z,turn);
        for(let i=0;i<5;i++){
            const t=i*tau/5;b.box(dark,a.x+.13*Math.sin(t),.07,a.z+.13*Math.cos(t),.04,.03,.27,t);
            b.bud(rubber,a.x+.25*Math.sin(t),.03,a.z+.25*Math.cos(t),.03,.03,.03);
        }
        b.can(steel,a.x,.25,a.z,.024,.36,.024);
        b.box(color,a.x,.445,a.z,.46,.07,.44,turn);
        const [x,z]=at(0,-.225),[x2,z2]=at(0,-.25);
        b.box(dark,x2,.58,z2,.06,.3,.03,turn);b.box(color,x,.74,z,.42,.44,.055,turn,-.1);
    }
    // Two monitors, keyboard and papers; the screen looks at the chair.
    function workplace(b,st,a,turn,i,s){
        const at=place(a.x,a.z,turn),y=a.h,bar=(c,u,Y,v,W,H,D,rx=0)=>{const [X,Z]=at(u,v);b.box(c,X,Y,Z,W,H,D,turn,rx);};
        for(const u of i%2?[-.02]:[-.29,.29]){
            bar(dark,u,y+.013,-.16,.2,.026,.16);bar(dark,u,y+.12,-.18,.04,.22,.03);
            bar(dark,u,y+.34,-.16,.54,.33,.03);
            const [x,z]=at(u,-.143);st.print(s==='police'&&u>0?'screenCams':u<0?'screenIcons':'screenText',x,y+.34,z,.51,.3,turn);
        }
        bar(0xd9dcdf,0,y+.014,.1,.44,.02,.15);bar(0xd9dcdf,.31,y+.016,.12,.06,.022,.1);
        let p=at(-.52,.12);st.put(i%2?'notepads':'clipboard',p[0],y+.004,p[1],{s:i%2?.42:1,ry:turn+.25});
        p=at(.56,.1);st.put('stationery',p[0],y+.004,p[1],{s:.85,ry:turn});
        p=at(.6,-.2);if(i%2)st.put('succulent',p[0],y,p[1],{s:.8});else st.put('binder',p[0],y+.004,p[1],{ry:turn+.4});
        p=at(-.62,-.2);b.can(i%2?0x3f6a8a:0xb8503a,p[0],y+.045,p[1],.036,.09,.036);
    }
    function floorPlant(b,st,x,z,color){
        b.can(color,x,.2,z,.24,.4,.24);b.can(dark,x,.02,z,.2,.04,.2);
        b.can(0x3a2c20,x,.395,z,.22,.02,.22);
        st.put('plant',x,.22,z,{s:1.25,ry:x+z});
    }
    function baskets(b,x,z,color){
        for(let i=0;i<5;i++){
            const y=.06+i*.075;
            b.box(color,x,y,z,.44,.05,.3);b.box(0x2a2d30,x,y+.03,z,.46,.016,.32);
        }
        b.box(dark,x,.44,z,.4,.012,.26);
        for(const k of [-1,1])b.box(steel,x+k*.2,.5,z,.014,.012,.3,0,.4);
    }
    function cooler(b,x,z,turn){
        const at=place(x,z,turn),[fx,fz]=at(0,.16);
        b.box(white,x,.5,z,.32,1,.32,turn);b.box(0x3f6a8a,fx,.82,fz,.24,.18,.012,turn);
        for(const k of [-1,1]){const [tx,tz]=at(k*.05,.18);b.box(k>0?0xc83a30:0x3a7ac0,tx,.8,tz,.03,.05,.04,turn);}
        b.can(0x9cc8e4,x,1.19,z,.135,.34,.135);b.can(0x86b8da,x,1.03,z,.07,.06,.07);b.can(0xb8dcf0,x,1.35,z,.12,.03,.12);
    }
    // A pyramid of packs on a pallet: the offer of the week.
    function promo(b,st,x,z,name){
        b.box(oak,x,.05,z,.62,.1,.62);
        for(let j=0;j<3;j++){
            const n=3-j;
            for(let i=0;i<n;i++)for(let k=0;k<n;k++)st.pack(name,x+(i-(n-1)/2)*.19,.1+j*.25,z+(k-(n-1)/2)*.19,.17,.24,.16,0);
        }
        st.print('sale',x,1.06,z,.27,.4,0);b.box(white,x,1.06,z-.01,.29,.42,.01);b.box(steel,x,.88,z-.012,.02,.2,.012);
    }

    // ---------- walls ----------
    // Rugs under the tables and in the middle of the office: photo of woven wool, a darker hem.
    const rugs={
        cafe:o=>o.w>=7.6&&o.d>=6?[-1,1].map(k=>[k*o.w*.295,.85,2.5,3,0x9a6a58]):[],
        office:o=>o.w>=9&&o.d>=8?[[0,.75,3.2,3.4,0x74808a]]:[],
        florist:()=>[[0,.95,2.7,2.3,0x93859a]],toys:()=>[[0,1.05,3.2,2.6,0x7490a8]]
    };
    function carpets(o,parent){
        const m=sheets(.9);
        for(const [x,z,w,d,color] of rugs[o.s]?.(o)||[]){
            // A dark hem, a cream stripe, then the field.
            const tone=new THREE.Color(color).toArray(),bands=[0,.1,.101,.22,.221,.29,.291];
            const lines=l=>[...bands.map(e=>e-l/2),...bands.map(e=>l/2-e).reverse()];
            m.add(lines(w),lines(d),(u,v)=>[x+u,.006,z-v],[0,1,0],(u,v)=>{
                const e=Math.min(w/2-Math.abs(u),d/2-Math.abs(v));
                return e<.1005?tone.map(c=>c*.45):e>.2205&&e<.2905?[.62,.55,.44]:tone;
            });
        }
        m.mesh(material('rug',()=>glossy({map:tex('decor/wool_boucle.jpg'),color:new THREE.Color(1,1,1).multiplyScalar(1.7)},0)),parent);
    }

    function wallLights(parent,b,positions,kind){
        if(!positions.length)return;
        const glow=merger(),warm=kind==='warm';
        for(const [x,y] of positions){
            if(warm){
                // A brass arm with a linen shade.
                b.add(disc,gold,x,y-.09,.022,.055,.03,.055,0,Math.PI/2);b.box(gold,x,y-.09,.075,.018,.018,.11);b.add(disc,gold,x,y-.05,.13,.011,.1,.011);
                b.add(cone,0xffe9bf,x,y+.04,.13,.105,.17,.105);b.add(disc,0xfffbe8,x,y+.05,.13,.062,.1,.062);
                for(const [h,r] of [[-.045,.106],[.125,.067]])b.add(disc,0xb98d4a,x,y+h,.13,r,.008,r);
                glow.add(new THREE.PlaneGeometry(.95,1.5),x,y,.03);
            }else{
                b.box(0xd4d7d8,x,y,.035,1.02,.09,.06);b.box(0xfffdf2,x,y-.012,.07,.98,.05,.03);
                glow.add(new THREE.PlaneGeometry(1.9,1),x,y,.03);
            }
        }
        const m=material('light-'+(warm?'warm':'tube'),()=>new THREE.MeshBasicMaterial({
            map:canvas(96,96,g=>{
                const gradient=g.createRadialGradient(48,48,0,48,48,48),c=warm?'255,196,110':'236,240,236';
                gradient.addColorStop(0,`rgba(${c},${warm?.55:.4})`);gradient.addColorStop(.35,`rgba(${c},${warm?.24:.16})`);gradient.addColorStop(1,`rgba(${c},0)`);
                g.fillStyle=gradient;g.fillRect(0,0,96,96);
            }),blending:THREE.AdditiveBlending,transparent:true,depthWrite:false
        }));
        glow.mesh(m,parent).renderOrder=1;
    }
    function blinds(b,u,width,look){
        const top=2.6;
        b.box(white,u,top+.04,.12,width+.2,.1,.1);
        if(look.window==='slats'){
            for(let i=0;i<9;i++)b.box(look.cloth,u,top-.05-i*.062,.12,width+.12,.007,.05,0,.5);
            b.box(white,u,top-.6,.12,width+.12,.03,.05);
        }else{
            b.box(look.cloth,u,top-.25,.12,width+.12,.52,.008);b.box(grey,u,top-.52,.12,width+.12,.025,.02);
        }
        b.can(0xdedede,u+width/2+.02,top-.5,.15,.004,.9,.004);
    }
    function poster(b,st,name,x,y,w=.62,h=.93){
        b.box(0xc9cdce,x,y,.035,w+.05,h+.05,.022);st.print(name,x,y,.05,w,h);
    }
    function clock(b,x,y){
        b.add(disc,dark,x,y,.05,.2,.05,.2,0,Math.PI/2);b.add(disc,white,x,y,.075,.178,.012,.178,0,Math.PI/2);
        for(let i=0;i<12;i++){const a=i*tau/12;b.box(dark,x+Math.sin(a)*.15,y+Math.cos(a)*.15,.084,.012,.03,.006,0,0,-a);}
        b.box(dark,x-.035,y+.03,.09,.015,.1,.006,0,0,.9);b.box(dark,x+.05,y+.035,.09,.01,.14,.006,0,0,-.95);
    }
    function lining(holder,look,span,cut,windows){
        const bottom=.87,head=2.58,size=look.low==='planks'?1.6:look.low==='tile'?1.27:2;
        const low=sheets(size),top=sheets(2),X=span/2;
        // Darker by the floor and in the corners of the room, as walls are.
        const shade=(u,y)=>cityCornerShade(X-Math.abs(u),.24,.32)*cityCornerShade(y,.26,.22)*(.96+.05*Math.min(1,y/cut));
        const sheet=(m,x0,x1,y0,y1)=>{
            if(x1-x0<=.01||y1-y0<=.01)return;
            m.add(cityRoomLines(x0,x1,[[-X,1],[X,-1]],1.6),cityRoomLines(y0,y1,[[0,1]],1.6),(u,y)=>[u,y,.022],[0,0,1],shade);
        };
        sheet(low,-X,X,0,bottom);
        let edge=-X;
        for(const {u,width} of [...windows].sort((a,b)=>a.u-b.u)){sheet(top,edge,u-width/2,bottom,head);edge=u+width/2;}
        sheet(top,edge,X,bottom,head);sheet(top,-X,X,head,cut);
        low.mesh(finish(look.low==='plain'?'plaster':look.low,look.lowColor,look.low==='tile'?.22:look.low==='planks'?.1:.04),holder);
        top.mesh(finish('plaster',look.top,.02),holder);
    }
    function wall(o,layout,part,look){
        const holder=new THREE.Group(),b=details.batch(),st=goods.stock(),{nx,side}=part,s=o.s;
        holder.name='venue-wall-decor';
        side.add(holder);
        const span=(nx?o.d:o.w)-.48,cut=Math.min(o.h,CITY_ROOM_CUT)-.01;
        holder.position.set(nx*(o.w/2-.24),0,nx?0:-o.d/2+.24);
        holder.rotation.y=-nx*Math.PI/2;
        const windows=nx?layout.windows.map(w=>({u:nx*w.z,width:w.width})):[];
        lining(holder,look,span,cut,windows);
        b.box(look.line,0,.885,.026,nx?span:span,.035,.012);
        b.box(look.low==='planks'?0x5a3d28:0x8b9195,0,.05,.028,span,.1,.018);
        b.box(0xc9c7c0,0,cut-.03,-.1,span+.46,.07,.3);
        if(nx){
            for(const [i,w] of windows.entries()){
                if(look.window==='curtain')curtains(b,w.u,w.width,look);else blinds(b,w.u,w.width,look);
                b.box(white,w.u,.88,.09,w.width+.1,.04,.2);
                if((i+(nx>0?1:0))%2===0)st.put('succulent',w.u+(i%2?-.4:.4),.9,.1,{s:1});
                else st.put(s==='bakery'||s==='cafe'?'jug':'succulent',w.u-.3,.9,.1,{s:.8,ry:1});
            }
            wallLights(holder,b,layout.lamps.map(x=>[nx*x,look.lamp==='warm'?2:2.34]),look.lamp);
            if(!layout.lamps.length)wallLights(holder,b,[[0,cut-.35]],look.lamp);
            if(look.signs)st.print(look.signs[nx>0?1:0],0,3.18,.09,2.4,.6),b.box(look.accent,0,3.18,.055,2.5,.68,.05);
            // The end of the wall by the entrance: extinguisher, evacuation plan, camera.
            const end=nx*(span/2-.24);
            if(nx>0){
                st.put('extinguisher',end,.12,.2,{s:.8,ry:0});b.box(0xc83028,end,.1,.12,.3,.03,.2);
                if(o.d>=6)st.put('camera',end-.05,3.05,.3,{s:.7,ry:-nx*.6});
            }else if(o.d>=6)poster(b,st,'exit',end,1.62,.36,.54);
            // Pictures over the lamps' level, between and beside the windows.
            const posters={police:['call','lights'],office:['calendar','ukraine'],post:['parcel','town'],hospital:[],bakery:['baking','vitamins'],cafe:['coffeeTime','ukraine'],shop:[]}[s]||[];
            if(posters.length&&o.d>=6){
                const room=windows.length?Math.min(...windows.map(w=>w.u-w.width/2))+span/2:span;
                if(room>.72)poster(b,st,posters[nx>0?1:0],-nx*(span/2-room/2),1.66,Math.min(.56,room-.14),Math.min(.56,room-.14)*1.5);
            }
        }else rear(o,layout,holder,b,st,look,cut);
        b.finish(holder);st.finish(holder);
        return holder;
    }
    function rear(o,layout,holder,b,st,look,cut){
        const s=o.s,wide=o.w>=6&&o.h>=3.3;
        if(wide&&look.bare)globalThis.BizRooms.sign(THREE,holder,b,s,look);
        else if(wide&&s!=='office'&&s!=='police'){
            const sign={shop:'signTill',bakery:'signBread',cafe:null,post:'signPost'}[s];
            if(sign){b.box(look.accent,0,2.68,.06,2.9,.76,.06);st.print(sign,0,2.68,.095,2.8,.7);}
            else{b.box(0x3a2c22,0,2.83,.055,1.66,1.26,.05);st.print('menu',0,2.83,.085,1.56,1.17);}
        }else if(wide){
            b.box(0xcfd3d4,0,2.75,.05,1.5,1.14,.04);st.print(s==='police'?'notices':'plan',0,2.75,.075,1.4,1.05);
        }
        if(wide)clock(b,s==='police'||s==='office'||s==='cafe'?1.25:s==='post'?1.85:o.w*.34,2.86);
        const row=layout.paintings.map(p=>p.x);
        if(s==='cafe')for(const [i,p] of layout.paintings.entries()){
            // Two quiet pictures in thin frames beside the counter.
            const y=1.85,w=Math.min(1.05,p.w),h=w*.71;
            b.box(0x3a2c22,p.x,y,.04,w+.07,h+.07,.03);
            const art=material(i?'palace':'mill',()=>new THREE.MeshLambertMaterial({map:tex(i?
                'furniture/hanging_picture_frame_02/textures/hanging_picture_frame_02_artwork_diff_1k.jpg':
                'furniture/fancy_picture_frame_01/textures/fancy_picture_frame_01_canvas_diff_1k.jpg')}));
            const plane=new THREE.PlaneGeometry(w,h),uv=plane.attributes.uv;
            for(let k=0;k<uv.count;k++)uv.setXY(k,.04+.92*uv.getX(k),(i?.255:.18)+(i?.475:.67)*uv.getY(k));
            hang(holder,plane,art,p.x,y,.06);
        }else if(s==='police'||s==='office')for(const [i,at] of row.entries())poster(b,st,s==='police'?['safety','town'][i]:['town','safety'][i],at,2.5,.6,.9);
        else if(s==='post'&&row.length)poster(b,st,'tariffs',row[0],2.45,1.05,.79);
        const lights=row.length&&s!=='cafe'?[-1,1].map(k=>[k*o.w*.3,cut-.22]):(row.length?row:[-o.w*.3,o.w*.3]).map(x=>[x,2.6]);
        wallLights(holder,b,lights,look.lamp);
    }

    // ---------- the counter ----------
    function till(b,st,g,a,o,look,inside){
        const s=o.s,x=a.w/2,z=a.z,front=z+a.d/2;
        const body=merger().box(a.w,.86,a.d-.06,0,.51,z,0,1.6);
        body.mesh(look.front==='oak'?surface('planks'):surface('plaster',white),inside).receiveShadow=true;
        b.box(dark,0,.04,z,a.w-.08,.08,a.d-.14);
        b.box(look.front==='oak'?0x4b3a2e:0xd3d7d8,0,.97,z,a.w+.08,.045,a.d+.06);
        if(look.front==='white'||s==='office'){
            b.box(look.accent,0,.72,front-.022,a.w,.1,.02);b.box(steel,0,.13,front-.022,a.w,.06,.02);
        }else{
            const n=Math.max(2,Math.round(a.w/.75));
            for(let i=1;i<n;i++)b.box(0x7a5638,a.w*(i/n-.5),.5,front-.026,.012,.8,.01);
            b.box(dark,0,.13,front-.022,a.w,.07,.02);
        }
        const top=.995,near=z+.18;
        if(a.w<2.6||look.plain)return;
        // Card terminal beside the till.
        const px=a.w*.32,pz=z+.26;
        if(s!=='office'&&s!=='police'){
            b.box(rubber,px-.27,top+.03,pz,.09,.05,.17,0,.25);b.box(0x79c6ba,px-.27,top+.063,pz-.035,.07,.006,.05,0,.25);
            st.print('screenPrice',px,1.33,z-.045,.34,.17,Math.PI);
        }
        if(s==='shop'){
            // The belt with somebody's shopping on it.
            const L=a.w*.52,cx=-x+.12+L/2;
            b.box(rubber,cx,top+.012,z,L,.025,.44);for(const k of [-1,1])b.box(steel,cx,top+.02,z+k*.24,L,.04,.03);
            const list=o.id==='sin-avr'?['doll','powder','lamp','car']:['milk','buckwheat','cookies','juiceA'];
            list.forEach((n,i)=>st.pack(n,cx-L/2+.2+i*.27,top+.025,z+(i%2?.06:-.05),.13,.2,.08,.3*i));
            st.put('banana',cx+L/2-.2,top+.025,z,{ry:1});st.put('bun',cx+L/2-.4,top+.025,z+.1);

        }else if(s==='post'){
            b.box(steel,-x+.5,top+.03,z,.46,.06,.4);b.box(0xdfe3e4,-x+.5,top+.068,z,.42,.014,.36);
            b.box(dark,-x+.5,top+.2,z-.25,.2,.12,.03);b.box(dark,-x+.5,top+.1,z-.25,.03,.16,.03);st.print('screenPrice',-x+.5,top+.2,z-.232,.18,.09);
            st.put('carton',-x+.5,top+.076,z,{s:.62,ry:.2});st.put('carton',.0,top,z-.05,{s:.5,ry:-.3});st.put('carton',.02,top+.17,z-.05,{s:.36,ry:.25});
            st.put('stationery',.55,top,near-.05,{s:.8});st.put('clipboard',.9,top,z+.12,{s:.9,ry:.2});
        }else if(s==='office'||s==='police'){
            st.put('stationery',-.45,top,near-.08,{s:.9});st.put('clipboard',-.9,top,z+.1,{ry:.2});st.put('succulent',-x+.2,top,z,{s:1});
            st.put('binder',.25,top,z-.02,{ry:.3});
            if(s==='police'){
                // Glass screen with a window for papers.
                for(const u of [-x+.02,-.4,.4,x-.02])b.box(steel,u,1.47,front-.03,.035,.96,.035);
                b.box(steel,0,1.95,front-.03,a.w,.04,.04);
                for(const [u,w] of [[(-x-.4)/2,x-.42],[(x+.4)/2,x-.42]])g.box(w,.92,.012,u,1.47,front-.03);
                g.box(.78,.56,.012,0,1.65,front-.03);
            }
        }else{
            // Pastry under glass.
            const cafe=s==='cafe',L=cafe?1.15:1.35,cx=cafe?.32:.02,H=.4,D=.5;
            const rows=[[top+.02,D],[top+.21,D-.14]];
            b.box(0x3a2c22,cx,top+.012,z+.03,L,.024,D);b.box(steel,cx,top+.2,z,L-.04,.012,D-.14);
            for(const k of [-1,1])b.box(dark,cx+k*(L/2-.01),top+H/2,z+.03,.02,H,.02),b.box(dark,cx+k*(L/2-.01),top+H/2,z+D/2+.02,.02,H,.02);
            b.box(dark,cx,top+H,z+.03,L,.02,D);
            g.box(L-.02,H,.008,cx,top+H/2,z+D/2+.025);for(const k of [-1,1])g.box(.008,H,D,cx+k*L/2,top+H/2,z+.03);
            const treats=[['croissant',.2],['chococake',.27],['bun',.13],['carrotcake',.25]];
            for(const [j,[y]] of rows.entries()){
                let u=cx-L/2+.16,i=j*2;
                while(u<cx+L/2-.1){
                    const [n,w]=treats[i%4],count=w>.22?1:2;
                    for(let k=0;k<count;k++){
                        if(w>.22)b.can(white,u,y+.004,z+.05,.14,.008,.14);
                        st.put(n,u,y+(w>.22?.012:.004),z+(count===1?.05:.14-.17*k),{ry:n==='croissant'?1.2+k*.2:k});
                    }
                    u+=w+.06;i++;
                }
                st.tags(cx,y+.01,z+D/2+.031,L-.1,0,j*4);
            }
            if(cafe)for(let i=0;i<7;i++)b.add(disc,i%2?0xe2e2dc:white,x-.203,top+.007+i*.012,z,.1+.008*(i%2),.011,.1+.008*(i%2));
        }
    }
    function mat(b,o,look){
        const z=o.d/2-.78;
        b.box(look.floorMat,0,.012,z,1.6,.024,.8);
        for(let i=0;i<9;i++)b.box(0x14171a,0,.026,z-.34+i*.085,1.48,.006,.03);
    }
    // Shelves behind the counter of the bakery and the cafe are the wooden ones of the game.
    function backShelf(b,st,a,s){
        for(const level of [.265,.508,.754]){
            const y=a.h*level,z=a.z+.05;
            for(let i=-1;i<=1;i++){
                const x=a.x+i*a.w/3,k=i+1+Math.round(level*10)+(a.x>0?1:0);
                if(s==='bakery'){
                    b.box(0xb98a56,x,y+.03,z,a.w/3-.07,.05,.32);
                    if(k%2)for(let j=0;j<(mobile?2:3);j++)st.put('croissant',x+(j-1)*.1,y+.055,z+.04*(j%2),{s:1.15,ry:1.4+j*.2});
                    else for(let j=0;j<(mobile?2:4);j++)st.put('bun',x+(j%2?.08:-.08),y+.055,z+(j>1?.09:-.07),{s:1.5,ry:j});
                }else if(k%3===0){
                    // Cups in rows, two high.
                    for(let j=0;j<8;j++)mug(b,[white,0x487377,0xb8604a][k%2?j%2:2*(j%2)],x+(j%4-1.5)*.104,y+(j>3?.082:0),z+.06,.042,j*1.3);
                    for(let j=0;j<4;j++)mug(b,white,x+(j-1.5)*.104,y,z-.06,.042,j);
                }else if(k%3===1)for(let j=0;j<6;j++)st.pack(j%3?'coffee':'tea',x+(j%3-1)*.135,y,z+(j>2?-.05:.08),.12,j%3?.2:.13,.08);
                else{st.put(level>.6?'jug':'pot',x-.09,y,z+.03,{s:.8,ry:.5});st.bottle('kvass',x+.12,y,z+.02,.045,.26);st.bottle('lemonade',x+.12,y,z-.08,.045,.26);}
            }
        }
    }
    function curtains(b,z,width,style){
        const half=width/2;
        b.can(iron,z,2.72,.136,.026,width+.5,.026,0,0,Math.PI/2);
        for(const dir of [-1,1]){
            b.bud(gold,z+dir*(half+.26),2.72,.136,.067,.067,.067);
            // The pleats narrow at the tie and fan back out over the sill.
            const rows=[[2.7,.64,0],[2.14,.47,.025],[1.53,.18,.012],[.78,.45,.064]];
            function point(row,i){
                const [y,w,p]=rows[row],u=i/12;
                return [z+dir*(half+.15-u*w),y-(row===3?.035*Math.sin(u*10):0),
                    .14+p+.042*Math.cos(i*Math.PI/2)];
            }
            for(let i=0;i<12;i++){
                for(let j=0;j<3;j++)b.face(i%4===2?style.shade:style.cloth,
                    point(j,i),point(j,i+1),point(j+1,i+1),point(j+1,i));
                if(i%3===0)b.can(gold,z+dir*(half+.14-i*.053),2.7,.136,.016,.11,.016);
            }
            b.box(gold,z+dir*(half+.063),1.53,.197,.21,.069,.055);
            b.can(cream,z+dir*half,1.431,.232,.014,.18,.014);
            b.bud(gold,z+dir*half,1.33,.232,.037,.082,.037);
        }
    }

    function dining(b,st,a){
        const {x,z}=a;
        // Napkins, a plate with a cake opposite the cup and a small plant.
        b.can(cream,x+.312,.805,z,.147,.02,.147);st.put('carrotcake',x+.312,.816,z,{s:.75,ry:.6});
        b.box(white,x+.312,.8,z+.24,.2,.012,.12,.18);b.box(steel,x+.312,.81,z+.24,.012,.006,.16,.18);
        b.box(0xd9c8a6,x,.797,z,.3,.006,1.02);
        st.put('succulent',x+.02,.8,z+.02,{s:.75});
    }
    // Cardboard parcels with a strip of tape and a white label, a few per cubby.
    const cardboard=[0xb98a56,0xa8794a,0xc79c66,0x9c6e42];
    function parcels(b,x,y,z,width,depth,seed,ry=0){
        const c=Math.cos(ry),n=Math.sin(ry);
        const at=(u,v,dy,c0,w,h,d)=>b.box(c0,x+u*c+v*n,y+dy,z-u*n+v*c,w,h,d,ry);
        let u=-width/2+.03,i=seed;
        while(u<width/2-.12){
            const w=.16+.1*((i*7)%3),h=.11+.06*((i*5)%3),d=Math.min(depth-.06,.2+.08*((i*3)%2));
            if(u+w>width/2-.02)break;
            const m=u+w/2;
            at(m,0,h/2,cardboard[i%4],w,h,d);
            at(m,0,h+.002,0xd6c08a,.05,.004,d+.004);
            at(m+w*.15,d/2+.002,h*.55,0xf4f4f0,w*.4,h*.4,.004);
            u+=w+.025;i++;
        }
    }
    // A mug: slightly wider at the rim, coffee or shadow inside, a handle.
    const mugShape=new THREE.LatheGeometry([[0,0],[.78,0],[.86,.1],[1,1.9],[.9,1.9],[.82,.3],[0,.25]].map(p=>new THREE.Vector2(...p)),mobile?8:14);
    function mug(b,color,x,y,z,r,ry=0,full=false){
        b.add(mugShape,color,x,y,z,r,r,r);
        b.add(handle,color,x+Math.cos(ry)*r*.95,y+r,z-Math.sin(ry)*r*.95,r*.5,r*.6,r*.7,ry,0,-Math.PI*.625);
        if(full)b.add(disc,0x4a2a16,x,y+r*1.55,z,r*.84,.003,r*.84);
    }
    // A two-group espresso machine: chrome body with rounded shoulders, red sides, portafilters, steam wands.
    function coffeeMachine(b,x,z){
        const chrome=0xc9ced1,shade=0x8d9498,red=0x9a2a25,y0=.995,W=.84,D=.5;
        for(const k of [-1,1])for(const v of [-1,1])b.add(disc,rubber,x+k*(W/2-.07),y0+.025,z+v*(D/2-.07),.026,.05,.026);
        b.box(shade,x,y0+.09,z,W,.08,D);                                       // drip tray
        for(let i=0;i<17;i++)b.box(dark,x+(i-8)*.045,y0+.132,z+.09,.02,.006,.27);
        b.box(chrome,x,y0+.27,z-.16,W,.3,.16);                                   // back with the boiler
        const side=new THREE.Shape();side.moveTo(-D/2,0);side.lineTo(D/2-.12,0);side.quadraticCurveTo(D/2-.2,.16,D/2-.06,.3);side.quadraticCurveTo(D/2+.02,.34,D/2-.04,.43);side.quadraticCurveTo(D/2-.07,.48,D/2-.15,.48);side.lineTo(-D/2+.06,.48);side.quadraticCurveTo(-D/2,.48,-D/2,.42);side.closePath();
        const slab=new THREE.ExtrudeGeometry(side,{depth:.034,bevelEnabled:true,bevelThickness:.006,bevelSize:.006,bevelSegments:2,curveSegments:6});
        for(const k of [-1,1])b.add(slab,red,x+k*(W/2+.012)-.017,y0+.05,z,1,1,1,-Math.PI/2);
        slab.dispose();
        const hood=new THREE.Shape();hood.moveTo(-D/2+.02,0);hood.lineTo(D/2-.09,0);hood.quadraticCurveTo(D/2,.03,D/2-.05,.12);hood.quadraticCurveTo(D/2-.07,.16,D/2-.15,.16);hood.lineTo(-D/2+.02,.16);hood.closePath();
        const top=new THREE.ExtrudeGeometry(hood,{depth:W-.01,bevelEnabled:false,curveSegments:8});
        b.add(top,chrome,x+W/2-.005,y0+.37,z,1,1,1,-Math.PI/2);top.dispose();
        b.box(red,x,y0+.445,z+D/2-.032,W*.62,.05,.02);
        b.add(disc,white,x,y0+.445,z+D/2-.02,.034,.012,.034,0,Math.PI/2);b.box(dark,x+.006,y0+.452,z+D/2-.012,.005,.03,.003,0,0,.7);
        for(const k of [-1,1]){
            const u=x+k*.2,v=z+.07;
            b.add(disc,shade,u,y0+.35,v,.05,.06,.05);b.add(disc,chrome,u,y0+.31,v,.044,.04,.044);
            b.add(disc,shade,u,y0+.297,v+.1,.012,.1,.012,0,Math.PI/2);b.add(disc,walnut,u,y0+.292,v+.19,.018,.11,.016,0,Math.PI/2);
            b.box(shade,u,y0+.278,v,.05,.02,.014);
            mug(b,white,u,y0+.136,v,.036,k>0?.4:2.7,true);
            const s=x+k*.355;b.add(disc,chrome,s,y0+.27,z+.17,.007,.24,.007,0,.16);b.add(disc,dark,s,y0+.4,z+.225,.026,.03,.026,0,Math.PI/2);
        }
        // Cups warm on the rail on top.
        for(const v of [-1,1])b.box(chrome,x,y0+.575,z-.03+v*.17,W-.06,.012,.012);
        for(const k of [-1,1])b.box(chrome,x+k*(W/2-.03),y0+.575,z-.03,.012,.012,.35);
        for(let i=0;i<(mobile?6:12);i++)mug(b,i%5===3?0x487377:white,x+(i%6-2.5)*.115,y0+.535,z-.1+(i>5?.15:0),.04,i*1.9);
    }
    function board(parent,a,s){
        const special=a.x>0&&s==='bakery';
        const mat=material(special?'pie':'board-'+s,()=>new THREE.MeshLambertMaterial({
            map:canvas(256,384,g=>{
                g.fillStyle='#1e3435';g.fillRect(0,0,256,384);
                g.strokeStyle='#eec27d';g.lineWidth=3;g.strokeRect(9,9,238,366);
                g.font='bold 40px Georgia,serif';g.textAlign='center';g.fillStyle='#ffde99';
                if(special){
                    const pie=cityMeals.bakery[2];
                    g.fillText('Сегодня',128,67,205);
                    g.strokeStyle='#fbe1b0';g.lineWidth=6;
                    g.beginPath();g.ellipse(128,170,83,59,0,0,tau);
                    g.fillStyle='#b64054';g.fill();g.stroke();
                    for(const dir of [-1,1])for(let i=-2;i<=2;i++){
                        const t=Math.sqrt(1-i*i*.115),x=i*19;
                        g.beginPath();g.moveTo(128+x-55*t,170+dir*(x+55*t)*.7);
                        g.lineTo(128+x+55*t,170+dir*(x-55*t)*.7);g.stroke();
                    }
                    g.fillStyle='#fff3d9';g.font='italic 29px Georgia,serif';g.fillText(pie.name,128,284,222);
                    g.fillStyle='#ffde99';g.font='bold 33px Georgia,serif';g.fillText('—  '+pie.price+'  —',128,337);
                    return;
                }
                g.fillText(s==='shop'?'РЫНОК':'МЕНЮ',128,68);
                g.fillRect(48,86,160,2);
                const rows=cityMeals[s]||[{name:'Ягоды'},{name:'Овощи'},{name:'Фрукты'}];
                rows.slice(0,3).forEach(({name,price},i)=>{
                    g.fillStyle='#fff3d9';g.font='italic 27px Georgia,serif';
                    g.fillText(name,128,131+80*i,214);
                    g.fillStyle='#eec27d';g.font='bold 23px Georgia,serif';
                    g.fillText(price?'—  '+price+'  —':'✦',128,162+80*i);
                });
            })
        }));
        // Inclination and inset follow the two faces of standing_chalkboard_01.
        const rise=a.h*.735,run=a.d*.31;
        for(const dir of [-1,1]){
            const face=hang(parent,new THREE.PlaneGeometry(a.w*.807,Math.hypot(rise,run)*.971),mat,
                a.x,a.h*.584,a.z+dir*a.d*.247,-dir*Math.atan2(run,rise));
            if(dir===-1)face.rotateY(Math.PI);
        }
    }

    function furnish(o,plan,inside,sides){
        const layout=cityInteriorPlan(o,plan),look=cityRoomLook(o),s=o.s,b=roomBatch(),st=goods.stock(),g=merger();
        const walls=sides.map(part=>wall(o,layout,part,look));
        const counter=plan.props[0],X=o.w/2;
        mat(b,o,look);carpets(o,inside);
        till(b,st,g,counter,o,look,inside);
        globalThis.BizRooms?.furnish(THREE,{o,plan,inside,b,st,g,look,mobile,shared,tex,merger,glass:glassy,surface,
            wares:globalThis.BizRooms?.store(THREE,{tex,shared,mobile,gltf}),
            kit:{rack,place,waiting,floorPlant}});
        if(s==='cafe'&&counter.w>=3.9)coffeeMachine(b,-counter.w*.25,counter.z);
        let desk=0;
        for(const [i,a] of globalThis.BizRooms?.looks[s]?[]:plan.props.slice(1).entries()){
            const right=a.x>0,turn=right?-Math.PI/2:Math.PI/2;
            if(a.model==='round_wooden_table_01')dining(b,st,a);
            else if(a.model==='standing_chalkboard_01')board(inside,a,s);
            else if(a.model==='metal_office_desk')workplace(b,st,a,turn,desk++,s);
            else if(a.model==='office_chair')officeChair(b,a,-turn,s==='police'?0x24344a:0x3d4a50);
            else if(a.model==='files')files(b,st,a,0,look.accent);
            else if(a.model==='cupboard')cupboard(b,st,a,0,Math.sign(a.x),s);
            else if(a.model==='lockers')lockers(b,a,0,s==='post'?0x1f7a8c:0x5f7486,s==='post'?3:Math.max(2,Math.round(a.w/.38)),s==='post'?6:1);
            else if(a.model==='fridge')fridge(b,st,g,a,0,right?'drinks':'dairy',right?'signDry':'signDairy',look.accent);
            else if(a.model==='waiting')waiting(b,st,a,look.accent);
            else if(a.model==='stock_pile')pile(b,st,a,s,i);
            else if(a.model==='wooden_display_shelves_01')backShelf(b,st,a,s);
            else if(a.model==='market_shelf'){
                const back=a.w>a.d;
                if(s==='post')parcelRack(b,st,a,back?0:turn,i);
                else{
                    const kind=back?look.back[right?1:0]:look.goods[right?1:0][a.z>0?1:0];
                    if(kind==='produce')produce(b,st,a,turn,a.z>0?0:3,look.accent);
                    else rack(b,st,a,back?0:turn,(level,y,room,length,depth,at)=>row(st,kind,at,y,length,depth,room,back?0:turn,level*3+i),{accent:look.accent,seed:i});
                    if(kind!=='produce'){
                        // Boxes with the reserve on top of the shelving.
                        const n=back?2:3;
                        for(let k=0;k<n;k++){
                            if((k+i)%3===2)continue;
                            const u=(k-(n-1)/2)*.6+.05*k;
                            st.put(back||(k+i)%2?'carton':'container',a.x+(back?u:0),a.h,a.z+(back?0:u),{s:back?.62:(k+i)%2?.72:.5,ry:back?.1*k:Math.PI/2+.12*k});
                        }
                    }
                }
            }
        }
        const colors={cafe:0xe8e0d2,shop:look.accent,office:0xe9ebea,police:0x5f7486};
        for(const [i,{x,z}] of plan.pots.entries()){
            if(i===0&&s==='shop')baskets(b,x,z,look.accent);
            else if(i===1&&s==='shop')promo(b,st,x,z,o.id==='sin-avr'?'blocks':'cookies');
            else if(i===0&&s==='office')cooler(b,x,z,Math.PI/2);
            else floorPlant(b,st,x,z,colors[s]||white);
        }
        if(typeof cityRoomContacts==='function')cityRoomContacts(THREE,inside,[...plan.props,...plan.pots.map(p=>({...p,w:.5,d:.5}))],shared,rugs[s]?.012:.004);
        b.finish(inside);st.finish(inside);
        g.mesh(glassy(),inside);
        return walls;
    }
    // Three seats on a steel beam by the window, facing the room.
    function waiting(b,st,a,color){
        const at=place(a.x,a.z,Math.PI),bar=(c,u,y,v,W,H,D,rx=0)=>{const [X,Z]=at(u,v);b.box(c,X,y,Z,W,H,D,Math.PI,rx);};
        bar(dark,0,.36,0,a.w,.05,.06);
        for(const k of [-1,1]){bar(dark,k*(a.w/2-.2),.18,0,.05,.34,.05);bar(dark,k*(a.w/2-.2),.02,0,.06,.04,.5);}
        for(let i=-1;i<=1;i++){
            const u=i*a.w/3;
            bar(color,u,.43,.04,a.w/3-.06,.045,.44);bar(color,u,.68,-.2,a.w/3-.06,.42,.04,-.16);
            bar(steel,u+a.w/6,.55,.02,.03,.03,.36);
        }
    }
    // Cartons, crates and canisters waiting behind the shelves.
    function pile(b,st,a,s,seed){
        const n=Math.floor(a.d/.5);
        for(let i=0;i<n;i++){
            const z=a.z+a.d*((i+.5)/n-.5),k=i+seed;
            b.box(oak,a.x,.05,z,a.w-.1,.08,a.d/n-.06);
            if(k%3===2&&s==='shop'){for(let j=0;j<3;j++)st.put('crate',a.x,.09+j*.2,z,{s:.85,ry:Math.PI/2});}
            else{st.put('carton',a.x,.09,z,{s:.9,ry:.12*(k%3)-.1});if(k%2)st.put('carton',a.x+.03,.39,z,{s:.68,ry:.5});else st.put('container',a.x,.39,z,{s:.5,ry:Math.PI/2});}
        }
    }
    // The hospital keeps its own desks and wards (clinic-room.js); here are its side walls,
    // posters with pictures, a wheelchair and a scale with a height rod.
    function clinic(o,plan,inside,sides){
        const look={top:0xffffff,low:'plain',lowColor:0xa9d3cb,line:0x226d69,window:'slats',cloth:0xf0f4f2};
        const cut=Math.min(o.h,CITY_ROOM_CUT)-.01,layout=citySideWindows(o.d),groups=[];
        for(const {nx,nz,side} of sides){
            const holder=new THREE.Group(),b=details.batch(),st=goods.stock(),span=(nx?o.d:o.w)-.48;
            holder.name='venue-wall-decor';side.add(holder);groups.push(holder);
            holder.position.set(nx*(o.w/2-.24),0,nx?0:-o.d/2+.24);holder.rotation.y=-nx*Math.PI/2;
            b.box(0xc9c7c0,0,cut-.03,-.1,span+.46,.07,.3);
            if(nx){
                const windows=layout.map(w=>({u:nx*w.z,width:w.width}));
                lining(holder,look,span,cut,windows);
                b.box(look.line,0,.885,.026,span,.035,.012);b.box(0x8b9195,0,.05,.028,span,.1,.018);
                for(const [i,w] of windows.entries()){
                    blinds(b,w.u,w.width,look);b.box(white,w.u,.88,.09,w.width+.1,.04,.2);
                    if(i%2===0)st.put('succulent',w.u+.4,.9,.1,{s:1});
                }
                wallLights(holder,b,windows.map(w=>[w.u,3.2]),'tube');
                // Between the windows: children's posters, the doctor's side and the vet's side.
                const gaps=windows.slice(1).map((w,i)=>{const p=windows[i],a=Math.min(p.u,w.u),c=Math.max(p.u,w.u);return (a+c)/2;});
                gaps.forEach((u,i)=>poster(b,st,(nx<0?['teeth','hands','lights']:['vet','hands','safety'])[i%3],u,1.75,.46,.69));
                const end=nx*(span/2-.24);
                if(nx>0){st.put('extinguisher',end,.12,.2,{s:.8});b.box(0xc83028,end,.1,.12,.3,.03,.2);}
                else poster(b,st,'exit',end,1.66,.36,.54);
            }else{
                wallLights(holder,b,[-1,0,1].map(k=>[k*o.w*.31,cut-.22]),'tube');
                clock(b,0,3.38);
            }
            b.finish(holder);st.finish(holder);
        }
        const b=roomBatch(),st=goods.stock(),{chair,scale,couch,desk}=plan.clinic;
        st.put('wheelchair',chair.x,0,chair.z,{s:.92,ry:-Math.PI/2-.3});
        // Scale with a height rod for a check-up.
        b.box(white,scale.x,.05,scale.z,.42,.1,.5);b.box(rubber,scale.x,.105,scale.z+.03,.34,.01,.36);
        b.box(steel,scale.x,1.05,scale.z-.2,.05,1.95,.04);b.box(white,scale.x,1.45,scale.z-.17,.26,.18,.05);
        b.box(steel,scale.x,1.75,scale.z-.05,.06,.02,.28);
        for(let i=0;i<14;i++)b.box(dark,scale.x,1.05+i*.06,scale.z-.178,i%2?.02:.035,.006,.004);
        st.put('medkit',desk.x+1.05,1.04,desk.z-.2,{s:.7,ry:Math.PI});
        // A folding screen by the examination couch.
        for(let i=0;i<3;i++){
            const z=couch.z+.55+i*.5,x=couch.x-.72+.03*(i%2);
            b.box(0xcfe6e2,x,1.02,z,.02,1.4,.44,i%2?.12:-.12);
            for(const y of [.3,1.75])b.box(steel,x,y,z,.03,.03,.48,i%2?.12:-.12);
            b.box(steel,x,.9,z-.24,.03,1.76,.03);
        }
        cityRoomContacts(THREE,inside,[chair,scale],shared);
        b.finish(inside);st.finish(inside);
        return groups;
    }
    // The room's own finish of the front wall: the band above the shop window.
    function front(o,parent){
        const look=cityRoomLook(o),cut=Math.min(o.h,CITY_ROOM_CUT)-.01,Z=o.d/2-.24,m=merger();
        m.box(o.w-.48,cut-2.6,.02,0,(cut+2.6)/2,Z-.012,0,2).mesh(surface('plaster',look.top),parent);
    }
    return {furnish,front,clinic,lining,floor,batch:roomBatch};
}
