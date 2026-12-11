'use strict';

// Город «Центр» на восточном берегу реки. Дорога выходит от края участка, идёт по мосту
// через реку и становится главной улицей города: площадь с фонтаном, доска объявлений,
// магазин, кафе, офис и больница. Стены из тех же фото-текстур Poly Haven, что и стройка.
// cityPlan — только числа: его читают земля (frontier.js), деревья и карта районов.
const cityPlan=(()=>{
    const level=9.3,deckY=9.0;
    const pad={x0:38,x1:92,z0:-15,z1:25,blend:14};
    const street={z:7,x0:36,x1:92,half:3.5,walk:2.5};
    // Дорога: точки [x,z,высота]. Между B0 и B1 — мост.
    const key=[[-13.5,14.6,9.1],[-8,12.5,deckY],[11,10.5,deckY],[20,8.6,9.1],[30,7.4,9.25],[street.x0,street.z,level],[street.x1,street.z,level]];
    const bridge={a:1,b:2,half:3.8,rail:3.35};
    // Сглаженная линия дороги через каждые ~1 м (мост остаётся прямым).
    const samples=[];
    function push(x,z,y,onBridge){samples.push({x,z,y,bridge:onBridge});}
    const along=(p,q,k)=>[p[0]+(q[0]-p[0])*k,p[1]+(q[1]-p[1])*k];
    for(let i=0;i<key.length-1;i++){
        let p0=key[Math.max(0,i-1)],p3=key[Math.min(key.length-1,i+2)];const p1=key[i],p2=key[i+1];
        const len=Math.hypot(p2[0]-p1[0],p2[1]-p1[1]),n=Math.max(1,Math.ceil(len));
        const straight=i===bridge.a||i===key.length-2;
        // Next to the bridge the curve leaves and enters along the bridge itself.
        const bl=Math.hypot(key[bridge.b][0]-key[bridge.a][0],key[bridge.b][1]-key[bridge.a][1]);
        if(i===bridge.a-1)p3=along(p1,[p1[0]+key[bridge.b][0]-key[bridge.a][0],p1[1]+key[bridge.b][1]-key[bridge.a][1]],2*len/bl);
        if(i===bridge.a+1)p0=along(p2,[p2[0]-key[bridge.b][0]+key[bridge.a][0],p2[1]-key[bridge.b][1]+key[bridge.a][1]],2*len/bl);
        for(let k=0;k<n;k++){
            const t=k/n;let x,z;
            if(straight){x=p1[0]+(p2[0]-p1[0])*t;z=p1[1]+(p2[1]-p1[1])*t;}
            else{
                const t2=t*t,t3=t2*t,c=(a,b,c,d)=>.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t2+(-a+3*b-3*c+d)*t3);
                x=c(p0[0],p1[0],p2[0],p3[0]);z=c(p0[1],p1[1],p2[1],p3[1]);
            }
            push(x,z,p1[2]+(p2[2]-p1[2])*t,i===bridge.a);
        }
    }
    push(...key[key.length-1],false);
    // Even spacing of about 1 m along the whole road.
    {
        const src=samples.splice(0),out=[src[0]];let carry=0;
        for(let i=0;i<src.length-1;i++){
            const a=src[i],b=src[i+1],l=Math.hypot(b.x-a.x,b.z-a.z);let t=1-carry;
            while(t<=l){const k=t/l;out.push({x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k,y:a.y+(b.y-a.y)*k,bridge:a.bridge&&b.bridge});t+=1;}
            carry=l-(t-1);
        }
        const end=src[src.length-1];if(Math.hypot(end.x-out[out.length-1].x,end.z-out[out.length-1].z)>.3)out.push(end);else out[out.length-1]=end;
        samples.push(...out);
    }
    const B0=key[bridge.a],B1=key[bridge.b],bx=B1[0]-B0[0],bz=B1[1]-B0[1],blen=Math.hypot(bx,bz);
    const bdir={x:bx/blen,z:bz/blen,len:blen};
    const buildings=[
        {id:'shop',name:'Магазин',x0:41,x1:51,z0:-8,z1:1,h:6.4,face:1,wall:'painted_brick',wallSize:1.8,trim:0xf3efe6,sign:0x2f6f4f,awning:['#2f6f4f','#f3efe6']},
        {id:'cafe',name:'Кафе',x0:77,x1:87,z0:-7,z1:1,h:4.6,face:1,wall:'yellow_plaster',wallSize:2,trim:0xffffff,sign:0x8a3b2e,awning:['#b5413a','#fbf3e6']},
        {id:'office',name:'Офис',x0:43,x1:53,z0:13,z1:22,h:10.6,face:-1,wall:'castle_brick_02_white',wallSize:2.5,trim:0x50565e,sign:0x2b4f7a},
        {id:'hospital',name:'Больница',x0:70,x1:86,z0:13,z1:23,h:7.8,face:-1,wall:'white_stucco',wallSize:2,trim:0xc8d4dc,sign:0xc0392b,cross:true},
    ];
    const square={x0:54,x1:74,z0:-13,z1:1};
    const fountain={x:64,z:-6,r:3.1};
    const board={x:57.2,z:-0.2,w:2.6,d:.5};
    const center={x:64,z:4};
    const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
    // All roads: the asphalt one and the dirt roads to the districts (city-roads.js).
    const dirt=(typeof cityDirtRoads==='undefined'?[]:cityDirtRoads).map(r=>({
        ...r,kind:'dirt',half:1.7,core:2.4,blend:5,
        samples:r.pts.map(([x,z,y,b])=>({x,z,y,bridge:!!b})),
    }));
    const roads=[{kind:'asphalt',to:'Центр',half:street.half,core:4.5,blend:7.5,samples},...dirt];
    // Bridges: the stone one into town and a small wooden one wherever a dirt road meets water.
    const bridges=[{a:B0,b:B1,y:deckY,half:bridge.half,rail:bridge.rail,stone:true}];
    for(const r of dirt){
        const s=r.samples;
        for(let i=0;i<s.length;i++){
            if(!s[i].bridge||s[i-1]?.bridge)continue;
            let e=i;while(s[e+1]?.bridge)e++;
            const a=s[i],b=s[e];
            bridges.push({a:[a.x,a.z],b:[b.x,b.z],y:s[i].y,half:1.9,rail:1.5,stone:false,road:r});
        }
    }
    for(const b of bridges){const dx=b.b[0]-b.a[0],dz=b.b[1]-b.a[1],l=Math.hypot(dx,dz);b.dir={x:dx/l,z:dz/l,len:l};}
    // Round little squares where a dirt road reaches its district: the road never just stops.
    const ends=dirt.map(r=>{const p=r.samples[r.samples.length-1];return {x:p.x,z:p.z,y:p.y,r:4.5,name:r.to};});
    // Spatial index of road pieces in 8 m cells so the ground can ask quickly.
    const CELL=8,index=new Map(),reach=12;
    let bx0=Infinity,bx1=-Infinity,bz0=Infinity,bz1=-Infinity;
    roads.forEach((r,ri)=>{
        for(let i=0;i<r.samples.length-1;i++){
            const a=r.samples[i],b=r.samples[i+1];
            const x0=Math.floor((Math.min(a.x,b.x)-reach)/CELL),x1=Math.floor((Math.max(a.x,b.x)+reach)/CELL);
            const z0=Math.floor((Math.min(a.z,b.z)-reach)/CELL),z1=Math.floor((Math.max(a.z,b.z)+reach)/CELL);
            for(let cz=z0;cz<=z1;cz++)for(let cx=x0;cx<=x1;cx++){const k=cx+','+cz;if(!index.has(k))index.set(k,[]);index.get(k).push(ri,i);}
            bx0=Math.min(bx0,a.x);bx1=Math.max(bx1,a.x);bz0=Math.min(bz0,a.z);bz1=Math.max(bz1,a.z);
        }
    });
    const bound={x0:Math.min(bx0,pad.x0)-reach-pad.blend,x1:Math.max(bx1,pad.x1)+reach+pad.blend,z0:Math.min(bz0,pad.z0)-reach-pad.blend,z1:Math.max(bz1,pad.z1)+reach+pad.blend};
    const inBound=(x,z)=>x>=bound.x0&&x<=bound.x1&&z>=bound.z0&&z<=bound.z1;
    // Nearest point of each road near (x,z): [{road,d,y,bridge}], closest first.
    function near(x,z){
        const list=index.get(Math.floor(x/CELL)+','+Math.floor(z/CELL));if(!list)return [];
        const best=new Map();
        for(let n=0;n<list.length;n+=2){
            const r=roads[list[n]],i=list[n+1],a=r.samples[i],b=r.samples[i+1],dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz;
            const t=l2?Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/l2)):0;
            const d=Math.hypot(x-a.x-dx*t,z-a.z-dz*t),o=best.get(r);
            if(!o||d<o.d)best.set(r,{road:r,d,y:a.y+(b.y-a.y)*t,bridge:a.bridge&&b.bridge||a.bridge&&t<.5||b.bridge&&t>=.5});
        }
        return [...best.values()].sort((p,q)=>p.d-q.d);
    }
    function nearest(x,z){return near(x,z)[0]||{d:Infinity,y:level,bridge:false,road:null};}
    const outsideRect=(x,z,r)=>Math.hypot(Math.max(r.x0-x,0,x-r.x1),Math.max(r.z0-z,0,z-r.z1));
    // Shape the terrain: level ground for the town, a gentle bed for every road, flat
    // little squares at the road ends. homeGap is how far the point is from the home plot.
    function shape(x,z,h,homeGap){
        if(!inBound(x,z))return h;
        const fade=smooth(0,6,homeGap);
        const p=outsideRect(x,z,pad);
        if(p<pad.blend)h+=(level-h)*(1-smooth(0,pad.blend,p))*fade;
        for(const e of ends){
            const d=Math.hypot(x-e.x,z-e.z);
            if(d<e.r+5)h+=(e.y-h)*(1-smooth(e.r,e.r+5,d));
        }
        // Dirt first, asphalt last: where they meet, the asphalt wins.
        const hits=near(x,z).sort((a,b)=>(a.road.kind==='asphalt')-(b.road.kind==='asphalt')||b.d-a.d);
        for(const r of hits){
            const R=r.road;
            if(r.d>=R.core+R.blend||r.bridge&&h<=r.y)continue;
            let w=1-smooth(R.core,R.core+R.blend,r.d);
            // Never fill the river: bridges carry the roads over the water.
            if(r.y>h)w*=smooth(riverLevel+.1,riverLevel+.9,h);
            h+=(r.y-h)*w*fade;
        }
        return h;
    }
    const onBridge=(b,x,z)=>{const ox=x-b.a[0],oz=z-b.a[1];return [ox*b.dir.x+oz*b.dir.z,-ox*b.dir.z+oz*b.dir.x];};
    // Height of a bridge deck under (x,z), or null when not on one.
    function deck(x,z){
        if(!inBound(x,z))return null;
        for(const b of bridges){
            const [t,s]=onBridge(b,x,z);
            if(t>=-.5&&t<=b.dir.len+.5&&Math.abs(s)<=b.half)return b.y;
        }
        return null;
    }
    // No wild trees or rocks on the town, the roads, the bridges and the road ends.
    function clear(x,z){
        if(!inBound(x,z))return false;
        if(outsideRect(x,z,pad)<5)return true;
        for(const e of ends)if(Math.hypot(x-e.x,z-e.z)<e.r+3)return true;
        const r=nearest(x,z);
        return r.d<(r.road?.kind==='asphalt'?7.5:r.road?r.road.half+2.4:0);
    }
    // Asphalt, paving, dirt, the square and the houses: no wild grass grows through them.
    function paved(x,z){
        if(!inBound(x,z))return false;
        const m=.6,S=street;
        if(x>S.x0-1&&x<S.x1+1&&Math.abs(z-S.z)<S.half+S.walk+m)return true;
        if(x>square.x0-m&&x<square.x1+m&&z>square.z0-m&&z<square.z1+m)return true;
        for(const b of buildings)if(x>b.x0-m&&x<b.x1+m&&z>b.z0-m&&z<b.z1+m)return true;
        for(const e of ends)if(Math.hypot(x-e.x,z-e.z)<e.r+.6)return true;
        const r=nearest(x,z);
        return !!r.road&&r.d<r.road.half+(r.road.kind==='asphalt'?1.2:.5);
    }
    // Keep the resident out of walls, the fountain, the notice board and off the bridge sides.
    function collide(x,z,oldX,oldZ){
        if(!inBound(x,z))return null;
        let moved=false;
        const r=.32;
        for(const b of buildings){
            if(x>b.x0-r&&x<b.x1+r&&z>b.z0-r&&z<b.z1+r){
                const out=[[b.x0-r-x,0],[b.x1+r-x,0],[0,b.z0-r-z],[0,b.z1+r-z]].sort((p,q)=>Math.abs(p[0]+p[1])-Math.abs(q[0]+q[1]))[0];
                x+=out[0];z+=out[1];moved=true;
            }
        }
        const fx=x-fountain.x,fz=z-fountain.z,fd=Math.hypot(fx,fz),fr=fountain.r+.3;
        if(fd<fr){const s=fd>1e-6?fr/fd:0;x=fountain.x+(s?fx*s:fr);z=fountain.z+(s?fz*s:0);moved=true;}
        const bw=board.w/2+r,bd=board.d/2+r;
        if(Math.abs(x-board.x)<bw&&Math.abs(z-board.z)<bd){
            const ex=bw-Math.abs(x-board.x),ez=bd-Math.abs(z-board.z);
            if(ex<ez)x+=Math.sign(x-board.x||1)*ex;else z+=Math.sign(z-board.z||1)*ez;moved=true;
        }
        for(const b of bridges){
            const [t0,s0]=onBridge(b,oldX,oldZ),[t1,s1]=onBridge(b,x,z);
            if(t1>.3&&t1<b.dir.len-.3&&Math.abs(s0)<=b.rail&&Math.abs(s1)>b.rail){
                const s=Math.sign(s1)*b.rail;
                x=b.a[0]+b.dir.x*t1-b.dir.z*s;z=b.a[1]+b.dir.z*t1+b.dir.x*s;moved=true;
            }
        }
        return moved?{x,z}:null;
    }
    return {level,deckY,pad,street,key,samples,roads,dirt,bridges,ends,bridge,B0,B1,bdir,buildings,square,fountain,board,center,shape,deck,clear,paved,collide,nearest,near,inBound};
})();

function createCity(THREE,scene,{ground,mobile}){
    const P=cityPlan,root=new THREE.Group();root.name='city';scene.add(root);
    const loader=new THREE.TextureLoader(),texCache=new Map();
    function tex(url){
        if(texCache.has(url))return texCache.get(url);
        const t=loader.load(url);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;
        texCache.set(url,t);return t;
    }
    const lambert=(o)=>new THREE.MeshLambertMaterial(o);
    const mat={
        asphalt:lambert({map:tex('city/asphalt.jpg'),color:0xe2e2e2,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),
        paint:lambert({color:0xf2f2ec,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}),
        pavers:lambert({map:tex('city/pavers.jpg'),color:0xd8d4cc}),
        cobble:lambert({map:tex('city/cobble.jpg'),color:0xd0c8bc,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),
        curb:lambert({color:0xb9b6ae}),
        stone:lambert({map:tex('decor/castle_brick_02_white.jpg'),color:0xcfc6b8,side:THREE.DoubleSide}),
        iron:lambert({color:0x2e3a36}),
        wood:lambert({map:tex('furniture/tex/oak_veneer_01_Diffuse.jpg'),color:0xb08560}),
        glass:new THREE.MeshPhongMaterial({color:0x37505c,specular:0x9fb8c4,shininess:90}),
        roof:lambert({color:0x5b5e60}),
        water:new THREE.MeshPhongMaterial({color:0x4f9db0,transparent:true,opacity:.78,shininess:120,specular:0xffffff,depthWrite:false}),
        spray:new THREE.MeshBasicMaterial({color:0xdff3f8,transparent:true,opacity:.45,depthWrite:false}),
        bulb:new THREE.MeshBasicMaterial({color:0xfff0c4}),
    };
    // Repeat a texture by real size: UVs of each box face scaled to metres/size.
    function boxGeo(w,h,d,size){
        const g=new THREE.BoxGeometry(w,h,d);
        if(size){
            const uv=g.attributes.uv,dims=[[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]];
            for(let f=0;f<6;f++)for(let k=0;k<4;k++){const i=f*4+k;uv.setXY(i,uv.getX(i)*dims[f][0]/size,uv.getY(i)*dims[f][1]/size);}
        }
        return g;
    }
    // Many small parts with one material become one mesh (one draw call).
    function merger(){
        const parts=[];
        return {
            add(geo,x=0,y=0,z=0,ry=0,rx=0,rz=0){
                const m=new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz,'YXZ')),new THREE.Vector3(1,1,1));
                const g=(geo.index?geo.toNonIndexed():geo.clone()).applyMatrix4(m);parts.push(g);return this;
            },
            box(w,h,d,x,y,z,ry=0,size=0){return this.add(boxGeo(w,h,d,size),x,y,z,ry);},
            mesh(material){
                if(!parts.length)return null;
                let n=0;for(const g of parts)n+=g.attributes.position.count;
                const pos=new Float32Array(n*3),nor=new Float32Array(n*3),uv=new Float32Array(n*2);let o=0;
                for(const g of parts){
                    pos.set(g.attributes.position.array,o*3);nor.set(g.attributes.normal.array,o*3);
                    if(g.attributes.uv)uv.set(g.attributes.uv.array,o*2);o+=g.attributes.position.count;
                }
                const geo=new THREE.BufferGeometry();
                geo.setAttribute('position',new THREE.BufferAttribute(pos,3));geo.setAttribute('normal',new THREE.BufferAttribute(nor,3));geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
                geo.computeBoundingSphere();
                const mesh=new THREE.Mesh(geo,material);mesh.matrixAutoUpdate=false;root.add(mesh);return mesh;
            }
        };
    }
    const L=P.level;

    // ---------- road ribbon (draped on the shaped ground, over the deck on the bridge) ----------
    function ribbon(points,half,lift,material,uScale,vScale,from=-half,to=half,parent=root){
        const pos=[],uv=[],idx=[];let run=0;
        for(let i=0;i<points.length;i++){
            const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
            let tx=b.x-a.x,tz=b.z-a.z;const tl=Math.hypot(tx,tz)||1;tx/=tl;tz/=tl;
            if(i)run+=Math.hypot(points[i].x-points[i-1].x,points[i].z-points[i-1].z);
            for(const s of [from,to]){
                const x=points[i].x-tz*s,z=points[i].z+tx*s;
                pos.push(x,ground(x,z)+lift,z);uv.push((s-from)/uScale,run/vScale);
            }
            if(i){const k=i*2;idx.push(k-2,k-1,k,k-1,k+1,k);}
        }
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        g.setIndex(idx);g.computeVertexNormals();
        const m=new THREE.Mesh(g,material);m.matrixAutoUpdate=false;m.receiveShadow=true;parent.add(m);return m;
    }
    const road=P.samples;
    ribbon(road,P.street.half,.05,mat.asphalt,7,7);
    // Markings: dashed centre line, solid edge lines.
    const marks=merger();
    let run=0;
    for(let i=1;i<road.length;i++){
        const a=road[i-1],b=road[i],l=Math.hypot(b.x-a.x,b.z-a.z),ang=Math.atan2(b.x-a.x,b.z-a.z);
        const mx=(a.x+b.x)/2,mz=(a.z+b.z)/2,nx=Math.cos(ang),nz=-Math.sin(ang);
        if(Math.floor(run/3)%2===0)marks.box(.14,.02,l+.02,mx,ground(mx,mz)+.075,mz,ang);
        for(const s of [-1,1]){const ex=mx+nx*s*(P.street.half-.3),ez=mz+nz*s*(P.street.half-.3);marks.box(.12,.02,l+.02,ex,ground(ex,ez)+.075,ez,ang);}
        run+=l;
    }
    // Zebra crossing from the square to the south side.
    for(let k=-3;k<=3;k++)marks.box(.5,.02,P.street.half*2-.9,P.center.x+k*.9,L+.08,P.street.z,0);
    marks.mesh(mat.paint);

    // ---------- town: sidewalks, curbs, square ----------
    const S=P.street,walks=merger(),curbs=merger();
    for(const side of [-1,1]){
        const zc=S.z+side*(S.half+S.walk/2),len=S.x1-S.x0;
        walks.box(len,.16,S.walk,(S.x0+S.x1)/2,L+.08,zc,0,2.4);
        curbs.box(len,.2,.16,(S.x0+S.x1)/2,L+.1,S.z+side*(S.half+.08),0);
    }
    walks.mesh(mat.pavers);curbs.mesh(mat.curb);
    const sq=P.square,sqw=sq.x1-sq.x0,sqd=sq.z1-sq.z0;
    const plaza=new THREE.Mesh(new THREE.PlaneGeometry(sqw,sqd),mat.cobble);
    plaza.rotation.x=-Math.PI/2;plaza.position.set((sq.x0+sq.x1)/2,L+.1,(sq.z0+sq.z1)/2);
    plaza.geometry.attributes.uv.array.forEach((v,i,a)=>{a[i]=v*(i%2?sqd:sqw)/4;});
    plaza.receiveShadow=true;root.add(plaza);

    // ---------- buildings ----------
    function shopfrontSign(text,color,cross){
        const c=document.createElement('canvas');c.width=512;c.height=96;const g=c.getContext('2d');
        g.fillStyle='#'+color.toString(16).padStart(6,'0');g.fillRect(0,0,512,96);
        g.fillStyle='#ffffff';g.font='700 58px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';
        g.fillText(text,cross?290:256,52);
        if(cross){g.fillStyle='#fff';g.fillRect(70,18,26,62);g.fillRect(52,36,62,26);g.fillStyle='#'+color.toString(16).padStart(6,'0');}
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
    }
    function awningTexture(a,b){
        const c=document.createElement('canvas');c.width=128;c.height=16;const g=c.getContext('2d');
        for(let i=0;i<8;i++){g.fillStyle=i%2?b:a;g.fillRect(i*16,0,16,16);}
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
    }
    function hallTexture(){
        const c=document.createElement('canvas');c.width=64;c.height=128;const g=c.getContext('2d');
        const v=g.createLinearGradient(0,0,0,128);v.addColorStop(0,'#6b4a2c');v.addColorStop(.55,'#e8c58c');v.addColorStop(.72,'#b98d58');v.addColorStop(1,'#5a3f27');
        g.fillStyle=v;g.fillRect(0,0,64,128);
        const r=g.createRadialGradient(32,40,2,32,40,40);r.addColorStop(0,'#fff3d0cc');r.addColorStop(1,'#fff3d000');g.fillStyle=r;g.fillRect(0,0,64,128);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
    }
    const doors=[];
    const doorGlass=new THREE.MeshPhongMaterial({color:0x5d7a86,specular:0xb8d0da,shininess:90,transparent:true,opacity:.55});
    for(const b of P.buildings){
        const w=b.x1-b.x0,d=b.z1-b.z0,cx=(b.x0+b.x1)/2,cz=(b.z0+b.z1)/2,base=L+.05;
        const g=new THREE.Group();g.position.set(cx,base,cz);g.rotation.y=b.face>0?0:Math.PI;root.add(g);
        // In the group, the front is +z, width along x.
        const wallMat=lambert({map:tex('decor/'+b.wall+'.jpg')});
        const walls=new THREE.Mesh(boxGeo(w,b.h,d,b.wallSize),wallMat);walls.position.y=b.h/2;g.add(walls);
        const trim=lambert({color:b.trim}),tm=merger(),gm=merger(),rm=merger();
        // Plinth and cornice.
        tm.box(w+.12,.45,d+.12,0,.22,0);tm.box(w+.4,.35,d+.4,0,b.h+.05,0);
        rm.box(w-.2,.2,d-.2,0,b.h+.3,0);
        const floors=Math.max(1,Math.round(b.h/3.4)),fh=b.h/floors,fz=d/2;
        const glassBox=(ww,hh,x,y,z,ry=0)=>{gm.box(ww,hh,.06,x,y,z,ry);};
        const frame=(ww,hh,x,y,z,ry=0)=>{
            const s=Math.sin(ry),c=Math.cos(ry),off=(dx,dz)=>[x+dx*c+dz*s,z-dx*s+dz*c];
            const t=.1;let p;
            p=off(0,0);tm.box(ww+2*t,t,.14,p[0],y+hh/2+t/2,p[1],ry);tm.box(ww+2*t,t,.2,p[0],y-hh/2-t/2,p[1],ry);
            p=off(-ww/2-t/2,0);tm.box(t,hh,.14,p[0],y,p[1],ry);p=off(ww/2+t/2,0);tm.box(t,hh,.14,p[0],y,p[1],ry);
        };
        // Front: shop window(s) and a door on the ground floor; windows above.
        const doorW=1.4,doorH=2.4;
        const shopW=(w-doorW-2.4)/2;
        if(b.id==='office'||b.id==='hospital'){
            frame(doorW*1.4,doorH,0,doorH/2+.1,fz+.05);
            for(const s of [-1,1])for(let k=1;k<=Math.floor((w/2-1.6)/2.2);k++){const x=s*(1.2+k*2.1);glassBox(1.2,1.5,x,1.55,fz+.02);frame(1.2,1.5,x,1.55,fz+.05);}
        }else{
            frame(doorW,doorH,0,doorH/2+.1,fz+.05);
            for(const s of [-1,1]){const x=s*(doorW/2+.5+shopW/2);glassBox(shopW,2.1,x,1.55,fz+.02);frame(shopW,2.1,x,1.55,fz+.05);}
        }
        for(let f=1;f<floors;f++){
            const y=f*fh+fh*.5,n=Math.max(2,Math.floor(w/2.4));
            for(let k=0;k<n;k++){const x=-w/2+(k+.5)*w/n;glassBox(1.1,1.4,x,y,fz+.02);frame(1.1,1.4,x,y,fz+.05);}
        }
        // Sides and back get windows too, so the town looks lived-in from every street.
        for(let f=0;f<floors;f++){
            const y=f*fh+fh*.55,n=Math.max(1,Math.floor(d/3));
            for(let k=0;k<n;k++){const z=-d/2+(k+.5)*d/n;
                for(const s of [-1,1]){glassBox(1.1,1.3,s*(w/2+.02),y,z,Math.PI/2);frame(1.1,1.3,s*(w/2+.05),y,z,Math.PI/2);}
            }
            if(f>0||b.id==='office'||b.id==='hospital'){const n2=Math.max(2,Math.floor(w/3));for(let k=0;k<n2;k++){const x=-w/2+(k+.5)*w/n2;glassBox(1.1,1.3,x,y,-fz-.02);frame(1.1,1.3,x,y,-fz-.05);}}
        }
        tm.mesh(trim)&&g.add(...root.children.splice(-1));
        gm.mesh(mat.glass)&&g.add(...root.children.splice(-1));
        rm.mesh(mat.roof)&&g.add(...root.children.splice(-1));
        // The door: a warm lit hall behind it and a glass leaf that swings inwards.
        {
            const dw=b.id==='office'||b.id==='hospital'?doorW*1.4:doorW;
            const hall=new THREE.Mesh(new THREE.PlaneGeometry(dw,doorH),new THREE.MeshBasicMaterial({map:hallTexture()}));
            hall.position.set(0,doorH/2+.1,fz+.015);g.add(hall);
            const hinge=new THREE.Group();hinge.position.set(-dw/2,doorH/2+.1,fz+.04);g.add(hinge);
            const leafTrim=lambert({color:b.trim}),edge=.09;
            const pane=new THREE.Mesh(new THREE.BoxGeometry(dw-2*edge,doorH-2*edge,.03),doorGlass);pane.position.x=dw/2;hinge.add(pane);
            for(const [w2,h2,x2,y2] of [[dw,edge,dw/2,doorH/2-edge/2],[dw,edge,dw/2,-doorH/2+edge/2],[edge,doorH,edge/2,0],[edge,doorH,dw-edge/2,0]]){
                const m=new THREE.Mesh(new THREE.BoxGeometry(w2,h2,.06),leafTrim);m.position.set(x2,y2,0);hinge.add(m);
            }
            const handle=new THREE.Mesh(new THREE.BoxGeometry(.05,.5,.1),mat.metal||lambert({color:0x9a9a9a}));handle.position.set(dw-.2,0,.05);hinge.add(handle);
            const s=b.face>0?1:-1;
            doors.push({b,hinge,x:cx,z:s>0?b.z1:b.z0,s,open:0});
        }
        // Name sign above the ground floor.
        const signW=Math.min(w-1,b.cross?6.2:4.6);
        const sign=new THREE.Mesh(new THREE.PlaneGeometry(signW,signW*96/512),lambert({map:shopfrontSign(b.name.toUpperCase(),b.sign,b.cross)}));
        sign.position.set(0,b.id==='office'||b.id==='hospital'?doorH+.95:3.45,fz+.12);g.add(sign);
        if(b.awning){
            const aw=new THREE.Mesh(boxGeo(w-.8,.06,1.6),lambert({map:awningTexture(...b.awning)}));
            aw.geometry.attributes.uv.array.forEach((v,i,a)=>{if(i%2===0)a[i]=v*(w-.8)/2;});
            aw.position.set(0,2.7,fz+.8);aw.rotation.x=.28;g.add(aw);
        }
        g.traverse(o=>{if(o.isMesh)o.matrixAutoUpdate=true;});
    }

    // ---------- fountain ----------
    const F=P.fountain,fountain=new THREE.Group();fountain.position.set(F.x,L+.05,F.z);root.add(fountain);
    const rim=new THREE.Mesh(new THREE.CylinderGeometry(F.r,F.r+.15,.6,mobile?20:32,1,true),mat.stone);rim.position.y=.3;
    const rimTop=new THREE.Mesh(new THREE.RingGeometry(F.r-.35,F.r+.05,mobile?20:32),mat.stone);rimTop.rotation.x=-Math.PI/2;rimTop.position.y=.6;
    const pool=new THREE.Mesh(new THREE.CircleGeometry(F.r-.35,mobile?20:32),mat.water);pool.rotation.x=-Math.PI/2;pool.position.y=.45;pool.renderOrder=2;
    const column=new THREE.Mesh(new THREE.CylinderGeometry(.3,.45,1.7,12),mat.stone);column.position.y=.85;
    const bowl=new THREE.Mesh(new THREE.CylinderGeometry(1.2,.45,.35,20),mat.stone);bowl.position.y=1.75;
    const bowlWater=new THREE.Mesh(new THREE.CircleGeometry(1.05,20),mat.water);bowlWater.rotation.x=-Math.PI/2;bowlWater.position.y=1.93;bowlWater.renderOrder=2;
    const top=new THREE.Mesh(new THREE.CylinderGeometry(.12,.2,.7,8),mat.stone);top.position.y=2.25;
    const spray=new THREE.Mesh(new THREE.CylinderGeometry(.05,.55,1.25,14,1,true),mat.spray);spray.position.y=2.2;spray.renderOrder=3;
    const fall=new THREE.Mesh(new THREE.CylinderGeometry(1.15,1.5,1.3,24,1,true),mat.spray);fall.position.y=1.15;fall.renderOrder=3;
    fountain.add(rim,rimTop,pool,column,bowl,bowlWater,top,spray,fall);

    // ---------- notice board ----------
    const BD=P.board,boardG=new THREE.Group();boardG.position.set(BD.x,L+.05,BD.z);root.add(boardG);
    const bm=merger();
    for(const s of [-1,1])bm.box(.14,2.5,.14,s*(BD.w/2-.1),1.25,0);
    bm.box(BD.w+.3,.08,.7,0,2.6,0);bm.box(BD.w,.1,.12,0,.95,.05);
    bm.mesh(mat.wood);boardG.add(...root.children.splice(-1));
    const boardCanvas=document.createElement('canvas');boardCanvas.width=512;boardCanvas.height=288;
    {
        const g=boardCanvas.getContext('2d');
        g.fillStyle='#b98c5a';g.fillRect(0,0,512,288);g.fillStyle='#a27748';for(let i=0;i<40;i++)g.fillRect(Math.random()*512,Math.random()*288,3,3);
        g.fillStyle='#3d2a18';g.fillRect(0,0,512,54);
        g.fillStyle='#fff6df';g.font='700 34px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('ДОСКА ОБЪЯВЛЕНИЙ',256,29);
        const notes=[['#fffbe8','Нужен\nпродавец',-4],['#e9f6ff','Ищем\nкурьера',3],['#fff0f3','Кафе:\nофициант',-2],['#f1ffe9','Скоро\nработа!',5]];
        notes.forEach(([c,t,a],i)=>{
            g.save();g.translate(70+i*124,170);g.rotate(a*Math.PI/180);g.fillStyle='#0003';g.fillRect(-46,-62,100,128);
            g.fillStyle=c;g.fillRect(-50,-66,100,128);g.fillStyle='#d23b3b';g.beginPath();g.arc(0,-56,6,0,7);g.fill();
            g.fillStyle='#283a33';g.font='600 21px system-ui,sans-serif';t.split('\n').forEach((s,k)=>g.fillText(s,0,-18+k*28));
            g.fillStyle='#283a3355';for(let k=0;k<3;k++)g.fillRect(-36,38+k*9,72,3);g.restore();
        });
    }
    const boardTex=new THREE.CanvasTexture(boardCanvas);boardTex.colorSpace=THREE.SRGBColorSpace;boardTex.anisotropy=4;
    const panel=new THREE.Mesh(boxGeo(BD.w,1.45,.08),[mat.wood,mat.wood,mat.wood,mat.wood,lambert({map:boardTex}),mat.wood]);
    panel.position.set(0,1.75,0);boardG.add(panel);

    // ---------- street lamps (instanced: three draw calls for all of them) ----------
    const lamps=[];
    for(let x=S.x0+4;x<=S.x1-2;x+=11)for(const side of [-1,1])lamps.push([x,S.z+side*(S.half+.45),side>0?Math.PI:0]);
    lamps.push([sq.x0+.6,sq.z0+.6,Math.PI/4],[sq.x1-.6,sq.z0+.6,-Math.PI/4]);
    for(const t of [.02,.98])for(const side of [-1,1]){
        const x=P.B0[0]+P.bdir.x*P.bdir.len*t-P.bdir.z*side*(P.bridge.half-.25),z=P.B0[1]+P.bdir.z*P.bdir.len*t+P.bdir.x*side*(P.bridge.half-.25);
        lamps.push([x,z,Math.atan2(side*P.bdir.z,-side*P.bdir.x)]);
    }
    // Along the road between the bridge and the town.
    for(let i=0;i<road.length;i+=9){const p=road[i];if(p.bridge||p.x>S.x0-2||p.z>17)continue;
        const a=road[Math.min(road.length-1,i+1)],ang=Math.atan2(a.x-p.x,a.z-p.z),nx=Math.cos(ang),nz=-Math.sin(ang);
        lamps.push([p.x+nx*(S.half+.8),p.z+nz*(S.half+.8),Math.atan2(-nx,-nz)]);}
    const poleGeo=new THREE.CylinderGeometry(.06,.09,4.4,mobile?6:8);poleGeo.translate(0,2.2,0);
    const armGeo=new THREE.BoxGeometry(.09,.09,1.0);armGeo.translate(0,4.3,.45);
    const headGeo=new THREE.BoxGeometry(.34,.16,.55);headGeo.translate(0,4.25,.95);
    const lightGeo=new THREE.BoxGeometry(.26,.03,.42);lightGeo.translate(0,4.16,.95);
    const dummy=new THREE.Object3D();
    // Simple poles show at once; the real cast-iron lamps replace them when loaded.
    const simpleLamps=[];
    for(const [geo,m] of [[poleGeo,mat.iron],[armGeo,mat.iron],[headGeo,mat.iron],[lightGeo,mat.bulb]]){
        const im=new THREE.InstancedMesh(geo,m,lamps.length);
        lamps.forEach(([x,z,ry],i)=>{dummy.position.set(x,ground(x,z),z);dummy.rotation.set(0,ry,0);dummy.updateMatrix();im.setMatrixAt(i,dummy.matrix);});
        im.computeBoundingSphere();root.add(im);simpleLamps.push(im);
    }
    // Real 3D models from Poly Haven (CC0), simplified for phones, drawn as instances:
    // one draw call per part however many there are.
    const gltf=THREE.GLTFLoader?new THREE.GLTFLoader():null;
    const at=(x,y,z,ry=0,sc=1)=>new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),ry),new THREE.Vector3(sc,sc,sc));
    function instances(url,placed,parent,done){
        if(!gltf||!placed.length)return;
        gltf.load(url,g=>{
            g.scene.updateMatrixWorld(true);const made=[];
            g.scene.traverse(o=>{
                if(!o.isMesh)return;
                const im=new THREE.InstancedMesh(o.geometry,o.material,placed.length);
                placed.forEach((m,i)=>im.setMatrixAt(i,new THREE.Matrix4().multiplyMatrices(m,o.matrixWorld)));
                im.computeBoundingSphere();parent.add(im);made.push(im);
            });
            done&&done(made);
        },undefined,()=>{});
    }
    instances('city/street-lamp.glb',lamps.map(([x,z,ry])=>at(x,ground(x,z),z,ry)),root,()=>{
        for(const im of simpleLamps){root.remove(im);im.dispose();}
    });
    // Wall lanterns beside every door.
    const lanterns=[];
    for(const b of P.buildings){
        const cx=(b.x0+b.x1)/2,cz=(b.z0+b.z1)/2,fz=cz+b.face*(b.z1-b.z0)/2,ry=b.face>0?0:Math.PI;
        const off=b.id==='office'||b.id==='hospital'?1.5:1.15;
        for(const sd of [-1,1])lanterns.push(at(cx+sd*off*b.face,L+2.15,fz,ry));
    }
    instances('city/wall-lantern.glb',lanterns,root);
    // Wooden planters with shrubs on the square, and café tables on the pavement.
    const planters=[[sq.x0+1,sq.z0+1,0],[sq.x1-1,sq.z0+1,0],[sq.x0+.8,sq.z1-1.2,Math.PI/2],[sq.x1-.8,sq.z1-1.2,Math.PI/2]];
    instances('city/planter.glb',planters.map(([x,z,ry])=>at(x,L+.1,z,ry,1.5)),root);
    {
        const leaves=merger(),bloom=merger(),leaf=new THREE.IcosahedronGeometry(.26,1),flower=new THREE.IcosahedronGeometry(.07,0);
        for(const [x,z,ry] of planters){
            const ax=Math.cos(ry),az=-Math.sin(ry);
            for(let k=-2;k<=2;k++){
                const px=x+ax*k*.25,pz=z+az*k*.25;leaves.add(leaf,px,L+.72+(k%2)*.04,pz,k);
                for(let f=0;f<3;f++)bloom.add(flower,px+Math.sin(k*3+f*2)*.18,L+.9+f*.03,pz+Math.cos(k*5+f)*.12);
            }
        }
        leaves.mesh(lambert({color:0x4f7d3a}));bloom.mesh(lambert({color:0xe6a8c0}));
    }
    instances('city/cafe-table.glb',[at(79.2,L+.13,2.2,.3),at(82.6,L+.13,2.25,-.2)],root);
    // Round litter bins.
    const binSpots=[[53,2],[75.5,2],[60,12.3],[68,12.3],[S.x0+1,S.z+S.half+1.2]];
    {
        const bins=merger(),bin=new THREE.CylinderGeometry(.27,.24,.85,14,1),rim=new THREE.TorusGeometry(.27,.03,6,16);
        for(const [x,z] of binSpots){
            bins.add(bin,x,L+.55,z);bins.add(rim,x,L+.98,z,0,Math.PI/2);
        }
        bins.mesh(lambert({color:0x355a45}));
    }

    // ---------- bridge ----------
    {
        const {B0,bdir,bridge,deckY}=P,len=bdir.len+1,ang=Math.atan2(bdir.x,bdir.z);
        const g=new THREE.Group();g.position.set(B0[0]+bdir.x*bdir.len/2,0,B0[1]+bdir.z*bdir.len/2);g.rotation.y=ang;root.add(g);
        // In the group the bridge runs along z.
        const stone=merger(),iron=merger();
        stone.box(bridge.half*2,.8,len,0,deckY-.42,0,0,2.5);
        for(const s of [-1,1]){stone.box(.32,.75,len,s*(bridge.half-.16),deckY+.35,0,0,2.5);}   // low parapet walls
        const pierH=deckY-.8-1;
        for(const t of [-1/6,1/6])stone.box(bridge.half*2-.4,pierH,1.3,0,1+pierH/2,t*len,0,2.5);
        const endH=deckY-riverLevel+1.2;
        for(const s of [-1,1])stone.box(bridge.half*2+1,endH,2.4,0,deckY-endH/2,s*(len/2+.5),0,2.5);
        stone.mesh(mat.stone);g.add(...root.children.splice(-1));
        for(const s of [-1,1]){
            iron.box(.07,.07,len,s*(bridge.half-.16),deckY+1.05,0);
            for(let z=-len/2+.5;z<=len/2-.4;z+=1.5)iron.box(.05,.35,.05,s*(bridge.half-.16),deckY+.88,z);
        }
        iron.mesh(mat.iron);g.add(...root.children.splice(-1));
    }

    // ---------- signs: «Центр →» at the edge of the plot, a welcome arch at the town ----------
    function signTexture(lines,bg='#2f5d46'){
        const c=document.createElement('canvas');c.width=512;c.height=180;const g=c.getContext('2d');
        g.fillStyle=bg;g.fillRect(0,0,512,180);g.strokeStyle='#fff';g.lineWidth=8;g.strokeRect(10,10,492,160);
        g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';
        lines.forEach(([t,size],k)=>{g.font=`700 ${size}px system-ui,sans-serif`;g.fillText(t,256,(k+.5)*180/lines.length+4);});
        const tx=new THREE.CanvasTexture(c);tx.colorSpace=THREE.SRGBColorSpace;tx.anisotropy=4;return tx;
    }
    function signpost(x,z,ry,texture,w=1.6,parent=root){
        const g=new THREE.Group();g.position.set(x,ground(x,z),z);g.rotation.y=ry;parent.add(g);
        const pole=new THREE.Mesh(new THREE.CylinderGeometry(.05,.05,2.4,6),mat.iron);pole.position.y=1.2;
        const face=lambert({map:texture});
        const plate=new THREE.Mesh(new THREE.BoxGeometry(w,w*180/512,.05),[mat.iron,mat.iron,mat.iron,mat.iron,face,face]);plate.position.y=2.1;
        g.add(pole,plate);return g;
    }
    const k0=P.key[0];
    signpost(k0[0]+4.6,k0[1]-1.5,Math.PI*.15,signTexture([['ЦЕНТР  →',64],['город, площадь, работа',30]]));
    signpost(S.x0-1,S.z-S.half-1.2,Math.PI/2,signTexture([['Добро пожаловать',38],['в город ЦЕНТР',52]],'#7a3b4a'),2.4);

    // ---------- dirt roads to every district ----------
    // Always shown (each piece is culled on its own), unlike the town, which hides far away.
    const trails=new THREE.Group();trails.name='city-trails';scene.add(trails);
    const dirtMat=lambert({map:tex('models/ground-dirt.webp'),color:0xf2e6d0,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    const plankMat=lambert({map:tex('furniture/tex/rough_pine_door_Diffuse.jpg'),color:0xb79b78});
    for(const r of P.dirt){
        const s=r.samples;let run=[];
        const flush=()=>{for(let k=0;k<run.length-1;k+=40)ribbon(run.slice(k,k+41),r.half,.035,dirtMat,3,3,-r.half,r.half,trails);run=[];};
        for(const p of s){if(p.bridge){flush();continue;}run.push(p);}
        flush();
        // A sign where the road leaves: «→ Сосновый бор».
        const a=s[Math.min(4,s.length-1)],b=s[Math.min(6,s.length-1)],ang=Math.atan2(b.x-a.x,b.z-a.z);
        const nx=Math.cos(ang),nz=-Math.sin(ang);
        signpost(a.x+nx*(r.half+.9),a.z+nz*(r.half+.9),ang+Math.PI/2,signTexture([['→ '+r.to,r.to.length>13?44:54]],'#5a4632'),1.7,trails);
    }
    // Wooden bridges where a dirt road crosses a stream.
    for(const b of P.bridges){
        if(b.stone)continue;
        const len=b.dir.len+1.2,g=new THREE.Group();
        g.position.set((b.a[0]+b.b[0])/2,0,(b.a[1]+b.b[1])/2);g.rotation.y=Math.atan2(b.dir.x,b.dir.z);trails.add(g);
        const wood=merger();
        for(let z=-len/2;z<len/2;z+=.5)wood.box(b.half*2,.12,.46,0,b.y-.06,z+.25,0,1);
        for(const sd of [-1,1]){
            wood.box(.12,.12,len,sd*(b.half-.1),b.y+.95,0,0,1);
            wood.box(.18,.22,len,sd*(b.half-.15),b.y-.2,0,0,1);
            for(let z=-len/2+.3;z<=len/2-.2;z+=1.6){
                wood.box(.12,1.0,.12,sd*(b.half-.1),b.y+.45,z,0,1);
                const legH=b.y-riverLevel+1.6;wood.box(.2,legH,.2,sd*(b.half-.35),b.y-.2-legH/2,z,0,1);
            }
        }
        wood.mesh(plankMat);g.add(...root.children.splice(-1));
    }
    // Every dirt road ends on a little round square with the district's sign.
    for(const e of P.ends){
        const disc=new THREE.Mesh(new THREE.CircleGeometry(e.r,28),dirtMat);
        disc.geometry.attributes.uv.array.forEach((v,i,a)=>{a[i]=(v-.5)*e.r*2/3;});
        disc.rotation.x=-Math.PI/2;disc.position.set(e.x,e.y+.04,e.z);trails.add(disc);
        signpost(e.x+e.r+.6,e.z,-Math.PI/2,signTexture([[e.name,e.name.length>13?46:58]],'#2f5d46'),1.9,trails);
    }

    // ---------- benches (Poly Haven «Painted Wooden Bench», CC0) ----------
    const benchSpots=[[0,-1],[0,1],[-1,0],[1,0]].map(([dx,dz])=>[F.x+dx*5.6,F.z+dz*5.4,Math.atan2(-dx,-dz)]);
    benchSpots.push([sq.x1-1.6,sq.z0+1.3,0],[sq.x0+3.2,sq.z0+1.3,0]);
    if(THREE.GLTFLoader)new THREE.GLTFLoader().load('city/bench.gltf',gltf=>{
        const src=gltf.scene;src.updateMatrixWorld(true);
        for(const [x,z,ry] of benchSpots){const b=src.clone();b.position.set(x,L+.1,z);b.rotation.y=ry;root.add(b);}
    },undefined,()=>{});

    // ---------- the notice board button and window ----------
    const css=document.createElement('style');css.textContent=`
#city-act{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 84px);z-index:6;
 border:0;border-radius:999px;padding:10px 18px;min-height:44px;background:#fbfaf3;color:#24302a;font:700 15px system-ui;box-shadow:0 3px 12px #0004}
#city-board{border:0;border-radius:16px;padding:0;width:min(440px,94vw);max-height:90dvh;background:#fbfaf3;color:#24302a;overflow:auto}
#city-board::backdrop{background:#14231bcc}
#city-board header{position:static!important;display:flex;align-items:center;gap:8px;padding:12px 12px 6px 16px;background:none!important;box-shadow:none!important}
#city-board h2{margin:0;font-size:19px;flex:1}
#city-board header button{width:40px;height:40px;padding:0;border-radius:50%;font-size:22px;background:#eef1e8}
#city-board .cb-body{padding:4px 16px 16px;display:flex;flex-direction:column;gap:8px;font-size:15px}
#city-board .cb-job{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#fff;border:1px solid #dfe3d6}
#city-board .cb-job b{font-size:22px}#city-board .cb-job small{display:block;color:#6b776d}
#city-board .cb-job i{margin-left:auto;font-style:normal;font-size:12px;font-weight:700;color:#8a6d1f;background:#fbefc8;border-radius:999px;padding:3px 9px}
#city-fade{position:fixed;inset:0;background:#120d08;opacity:0;pointer-events:none;z-index:7}
#city-inside{border:0;border-radius:16px;padding:18px 18px 16px;width:min(380px,90vw);background:#fbfaf3;color:#24302a;text-align:center}
#city-inside::backdrop{background:transparent}
#city-inside h2{margin:0 0 8px;font-size:21px}#city-inside p{margin:0 0 14px;font-size:15px;line-height:1.4}
#city-inside button{border:0;border-radius:999px;padding:11px 20px;min-height:44px;background:#2f6f4f;color:#fff;font:700 15px system-ui}
body:has(#landscape-menu:not([hidden])) #city-act,body:has(#build-bar:not([hidden])) #city-act{display:none}`;
    document.head.append(css);
    const act=document.createElement('button');act.type='button';act.id='city-act';act.hidden=true;act.textContent='📋 Доска объявлений';document.body.append(act);
    const dlg=document.createElement('dialog');dlg.id='city-board';dlg.setAttribute('aria-label','Доска объявлений');
    const jobs=[['🛒','Продавец','магазин · сканировать товары'],['📦','Курьер','по всем районам · доставка посылок'],['☕','Официант','кафе · разносить заказы'],['🏥','Помощник в больнице','больница · забота о пациентах'],['🗂️','Офисный работник','офис · разбирать документы']];
    dlg.innerHTML=`<header><h2>📋 Доска объявлений</h2><button type="button" aria-label="Закрыть">×</button></header>
<div class="cb-body"><p style="margin:0">Здесь будут вакансии города. Работа откроется в следующем обновлении, а пока посмотри, кого будут искать:</p>
${jobs.map(([e,n,s])=>`<div class="cb-job"><b>${e}</b><span>${n}<small>${s}</small></span><i>скоро</i></div>`).join('')}</div>`;
    document.body.append(dlg);
    dlg.querySelector('header button').onclick=()=>dlg.close();
    dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});
    act.onclick=()=>{dlg.showModal();};

    // ---------- going into a building ----------
    const fade=document.createElement('div');fade.id='city-fade';document.body.append(fade);
    const inside=document.createElement('dialog');inside.id='city-inside';document.body.append(inside);
    const blurbs={shop:['🛒','Внутри полки с продуктами. Скоро здесь можно будет работать продавцом и покупать товары.'],
        cafe:['☕','Пахнет кофе и булочками. Скоро здесь можно будет работать официантом.'],
        office:['🗂️','Столы, компьютеры и шкафы с папками. Скоро здесь появится офисная работа.'],
        hospital:['🏥','Чистый светлый холл и стойка регистрации. Скоро здесь можно будет помогать врачам.']};
    let visit=null,goal=null,doorNear=null;
    const ease=t=>t<.5?2*t*t:1-2*(1-t)*(1-t);
    function enter(d){visit={d,step:'approach',t:0};goal={x:d.x,z:d.z+d.s*1.35};act.hidden=true;}
    function leave(){
        inside.close();
        visit.step='exit';visit.t=0;visit.jump=true;
    }
    act.onclick=()=>{if(doorNear)enter(doorNear);else dlg.showModal();};
    function turnTo(body,yaw,dt){if(!body)return;const d=yaw-body.rotation.y;body.rotation.y+=Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,dt*8);}
    function runScene(dt,p,body){
        const S=visit,d=S.d;S.t+=dt;
        const inward=Math.atan2(0,-d.s)+Math.PI,outward=Math.atan2(0,d.s)+Math.PI;
        if(S.step==='approach'){
            if(Math.hypot(p.x-goal.x,p.z-goal.z)<.12||S.t>8){S.step='open';S.t=0;goal=null;}
        }else if(S.step==='open'){
            turnTo(body,inward,dt);
            d.open=ease(Math.min(1,S.t/.7));
            if(S.t>.75){S.step='in';S.t=0;goal={x:d.x,z:d.z-d.s*1.6};}
        }else if(S.step==='in'){
            const depth=(d.z-p.z)*d.s;
            fade.style.opacity=Math.max(0,Math.min(1,(depth+.6)/1.4));
            if(depth>.95||S.t>4){
                fade.style.opacity=1;S.step='inside';S.t=0;goal=null;d.open=0;
                const [e,text]=blurbs[d.b.id]||['🚪',''];
                inside.innerHTML=`<h2>${e} ${d.b.name}</h2><p>${text}</p><button type="button">🚪 Выйти на улицу</button>`;
                inside.querySelector('button').onclick=leave;
                inside.addEventListener('cancel',ev=>{ev.preventDefault();leave();},{once:true});
                inside.showModal();
            }
        }else if(S.step==='inside'){
            fade.style.opacity=1;
        }else if(S.step==='exit'){
            if(S.jump){S.jump=false;p.x=d.x;p.z=d.z-d.s*.7;if(body)body.rotation.y=outward;}
            d.open=ease(Math.min(1,S.t/.6));
            fade.style.opacity=Math.max(0,1-S.t/.6);
            if(S.t>.6){S.step='out';S.t=0;goal={x:d.x,z:d.z+d.s*2.2};}
        }else if(S.step==='out'){
            fade.style.opacity=0;
            if(Math.hypot(p.x-goal.x,p.z-goal.z)<.12||S.t>5){S.step='close';S.t=0;goal=null;}
        }else if(S.step==='close'){
            d.open=1-ease(Math.min(1,S.t/.6));
            if(S.t>.6){d.open=0;visit=null;}
        }
    }

    let time=0;
    function update(dt,p,body){
        if(visit)runScene(dt,p,body);
        for(const d of doors)d.hinge.rotation.y=d.open*1.65;
        time+=dt;
        const far=Math.hypot(p.x-40,p.z-8)>240;root.visible=!far;
        if(far){act.hidden=true;doorNear=null;return;}
        const pulse=1+.07*Math.sin(time*5.3);spray.scale.set(pulse,1+.1*Math.sin(time*3.7),pulse);
        fall.scale.set(1,.96+.04*Math.sin(time*4.1),1);
        mat.water.color.setHSL(.53,.38,.47+.02*Math.sin(time*1.7));
        const near=Math.hypot(p.x-BD.x,p.z-(BD.z+1.2))<3.6;
        doorNear=null;
        if(!near&&!visit)for(const d of doors){const out=(p.z-d.z)*d.s;if(out>-.2&&out<3.2&&Math.abs(p.x-d.x)<2.2){doorNear=d;break;}}
        const label=doorNear?'🚪 Войти: '+doorNear.b.name:'📋 Доска объявлений';
        if(act.textContent!==label)act.textContent=label;
        const show=!visit&&(near||!!doorNear);
        if(act.hidden===show)act.hidden=!show;
    }
    // Фонари, урны, кадки, столики кафе и скамейки: сквозь них не пройти (collision.js).
    const obstacles=[
        ...lamps.map(([x,z])=>({x,z,r:.14})),
        ...binSpots.map(([x,z])=>({x,z,r:.3})),
        ...planters.map(([x,z,ry])=>({x,z,hw:.75,hd:.32,rot:ry})),
        {x:79.2,z:2.2,r:.5},{x:82.6,z:2.25,r:.5},
        ...benchSpots.map(([x,z,ry])=>({x,z,hw:.8,hd:.3,rot:ry})),
    ];
    return {root,update,collide:P.collide,board:dlg,doors,obstacles,
        get busy(){return !!visit;},get goal(){return goal;}};
}
