'use strict';
// Парк по сезонам (22.12.2026), участок 'season' на карте города (CityParts, city-parts.js).
// Площадка за бортиками: зимой настоящий лёд, в остальные сезоны роликовая площадка.
// Зашёл в калитку — коньки (ролики) на ногах сами, вышел — сами снялись: читать ничего не нужно.
// На площадке звёзды, их собирают на ходу: собрал все — монетки (до трёх раз в день).
// Прыжок на коньках — с поворотом. Рядом кофейная тележка (Poly Haven, CC0): меню по сезону,
// и поляна: зимой сугробы, весной лужи, летом фонтанчики, осенью кучи листьев.
//
// Часть без THREE (её читают тесты):
//   seasonRink               — размеры площадки в метрах участка (u вправо, v вперёд)
//   seasonRinkOutline(n)     — линия бортика от одного края калитки до другого
//   seasonGlide(...)         — скольжение: разгон, накат, повороты с заносом
//   seasonStars(day,n)       — где лежат звёзды (рисунок меняется каждый день и после сбора)
//   seasonMenu               — что продаёт тележка в каждый сезон
const seasonRink=Object.freeze({u:0,v:-8.6,hw:12,hd:7,r:5,gate:1.35,rise:.16,edge:.1});
const seasonMenu={
    winter:[['mulled',0],['cocoa',1],['gingerbread',2]],
    spring:[['juice',3],['cocoa',1],['bun',4]],
    summer:[['icecream',5],['lemonade',6],['juice',3]],
    autumn:[['tea',7],['cocoa',1],['gingerbread',2]]
};
// Насколько точка внутри площадки: >0 внутри (расстояние до бортика), <0 снаружи.
function seasonRinkInside(u,v){
    const R=seasonRink,x=Math.abs(u-R.u)-R.hw+R.r,z=Math.abs(v-R.v)-R.hd+R.r;
    return R.r-(Math.hypot(Math.max(x,0),Math.max(z,0))+Math.min(Math.max(x,z),0));
}
// Калитка — в середине южной стороны. Линия идёт от её правого края вокруг площадки к левому.
function seasonRinkOutline(corner=8){
    const R=seasonRink,out=[[R.u+R.gate,R.v+R.hd]];
    for(const [cx,cz,a0] of [[1,1,90],[1,-1,0],[-1,-1,-90],[-1,1,-180]])for(let i=0;i<=corner;i++){
        const a=(a0-90*i/corner)*Math.PI/180;
        out.push([R.u+cx*(R.hw-R.r)+R.r*Math.cos(a),R.v+cz*(R.hd-R.r)+R.r*Math.sin(a)]);
    }
    out.push([R.u-R.gate,R.v+R.hd]);
    return out;
}
// Лёд почти не тормозит: разгон плавный, накат долгий. Лезвие держит вдоль и немного скользит вбок.
function seasonGlide(vx,vz,dx,dz,dt,ice=true){
    const top=ice?6.2:5.2,push=ice?4.2:4.6,drag=ice?.42:.75,grip=ice?3.4:6;
    const n=Math.max(1,Math.ceil(dt*60)),h=dt/n,want=Math.min(1,Math.hypot(dx,dz));
    for(let i=0;i<n;i++){
        const speed=Math.hypot(vx,vz);
        if(want>.04){
            const ux=dx/Math.hypot(dx,dz),uz=dz/Math.hypot(dx,dz),along=vx*ux+vz*uz;
            const sx=vx-along*ux,sz=vz-along*uz,k=Math.exp(-grip*h);
            // Навстречу движению — это торможение, оно сильнее толчка.
            const a=along<0?push*1.9:along<top*want?push*want:-drag*2;
            const next=along+a*h;
            vx=ux*next+sx*k;vz=uz*next+sz*k;
        }else{
            const k=Math.exp(-drag*h),s=speed*k-.25*h;
            if(s<=.02){vx=vz=0;}else{vx*=s/speed;vz*=s/speed;}
        }
    }
    return {vx,vz,speed:Math.hypot(vx,vz)};
}
function seasonStars(day,count=8){
    const R=seasonRink,out=[],kind=((day%4)+4)%4;
    for(let i=0;i<count;i++){
        const a=i/count*Math.PI*2+.2;let x,z;
        if(kind===0){x=Math.cos(a)*.72;z=Math.sin(a)*.66;}                                   // круг
        else if(kind===1){x=Math.sin(a)*.8;z=Math.sin(a*2)*.6;}                             // восьмёрка
        else if(kind===2){x=.78*Math.sin(a)**3;z=-(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a))/17*.62;}  // сердце
        else{x=-.82+1.64*i/(count-1);z=i%2?.55:-.55;}                                      // змейка
        out.push([R.u+x*(R.hw-1),R.v+z*(R.hd-1)]);
    }
    return out;
}

(()=>{
    if(typeof CityParts==='undefined'||typeof document==='undefined')return;
    const season=()=>globalThis.WorldWeather?.season||'summer';
    const TILE='icons/park/';
    // Снять коньки и вернуть обычную стойку. Нужна и после ухода с участка (друзья, net.js).
    function barefoot(actor){
        if(!actor)return;
        const m=actor.body.children[0];
        if(m){if(m.userData.seasonY!==undefined)m.position.y=m.userData.seasonY;m.rotation.y=Math.PI;}
        actor.body.rotation.z=0;
        for(const s of actor.seasonSkates||[])s.removeFromParent();
        actor.seasonSkates=null;
    }
    globalThis.SeasonPark={barefoot};
    const warm={top:'winter_parka',bottom:'winter_trousers',shoes:'winter_boots',hat:'winter_cap',tint:{}};
    let sellerFor='',crew=null;   // катающиеся жители живут дольше участка: второй раз не грузим
    CityParts.add('season',kit=>{
        const {THREE,root,lot,ground,mobile,gltf,shared}=kit,R=seasonRink,now=season(),ice=now==='winter';
        const base=ground(lot.x,lot.z),top=base+R.rise,obstacles=[],undo=[];
        const cr=Math.cos(lot.r||0)>.5?1:Math.cos(lot.r||0)<-.5?-1:1;          // вход с запада, но план внутри всегда по сторонам света
        const W=(u,v)=>({x:lot.x+cr*u,z:lot.z+cr*v}),L=(x,z)=>({u:(x-lot.x)*cr,v:(z-lot.z)*cr});
        const g=new THREE.Group();g.position.set(lot.x,base,lot.z);g.rotation.y=cr<0?Math.PI:0;root.add(g);
        const solid=(u,v,o)=>{const p=W(u,v);obstacles.push({...p,...o});};
        const over=m=>globalThis.WorldWeather?.liftOverSnow?.(m)||m;
        let alive=true;
        const pic=(url,u=1,v=u)=>{
            const t=new THREE.TextureLoader().load(url);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(u,v);
            t.colorSpace=/nor/.test(url)?THREE.NoColorSpace:THREE.SRGBColorSpace;t.anisotropy=4;return t;
        };
        const mesh=(geo,mat,x=0,y=0,z=0,parent=g)=>{
            const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.receiveShadow=true;m.castShadow=!mobile;parent.add(m);return m;
        };
        // Одинаковые вещи одной пачкой: list — [x,y,z,поворот,sx,sy,sz].
        const batch=(geo,mat,list,cast=!mobile)=>{
            const im=new THREE.InstancedMesh(geo,mat,list.length),o=new THREE.Object3D();
            list.forEach(([x,y,z,r=0,sx=1,sy=sx,sz=sx],i)=>{o.position.set(x,y,z);o.rotation.set(0,r,0);o.scale.set(sx,sy,sz);o.updateMatrix();im.setMatrixAt(i,o.matrix);});
            im.castShadow=cast;im.receiveShadow=true;im.computeBoundingSphere();g.add(im);return im;
        };

        // ---------- плитка и дорожка ----------
        const paving=over(new THREE.MeshStandardMaterial({map:pic('city/paving-tile.webp',1),roughness:.92}));
        const slab=(u0,u1,v0,v1)=>{
            const geo=new THREE.PlaneGeometry(u1-u0,v1-v0).rotateX(-Math.PI/2).translate((u0+u1)/2,.05,(v0+v1)/2);
            const p=geo.attributes.position,uv=geo.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/1.6,p.getZ(i)/1.6);
            const m=mesh(geo,paving);m.castShadow=false;return m;
        };
        slab(-13,13,-1.6,4.2);slab(-12.4,.6,4.2,11.2);

        // ---------- площадка: лёд или покрытие для роликов ----------
        const shape=new THREE.Shape(),line=seasonRinkOutline(8);
        line.forEach(([u,v],i)=>shape[i?'lineTo':'moveTo'](u,-v));
        const floorGeo=new THREE.ShapeGeometry(shape).rotateX(-Math.PI/2);
        let floorMat;
        if(ice&&WorldWeather.patchIce){
            // Тот же лёд, что на реке (weather.js), только расчищенный от снега.
            floorGeo.setAttribute('riverBed',new THREE.Float32BufferAttribute(new Float32Array(floorGeo.attributes.position.count).fill(.6),1));
            floorMat=new THREE.MeshPhongMaterial({color:0xffffff,shininess:90,specular:0x9fb8c8});
            floorMat.onBeforeCompile=s=>{
                WorldWeather.patchIce(s);s.uniforms.wxSnow={value:-3};
                s.fragmentShader=s.fragmentShader.replace('diffuseColor.rgb=mix(iceCol,iceSnowCol,iceSnow);','diffuseColor.rgb=mix(mix(iceCol,vec3(.80,.89,.94),.62),iceSnowCol,iceSnow*.5);');
            };
            floorMat.customProgramCacheKey=()=>'season-rink-ice';
        }else{
            const p=floorGeo.attributes.position,uv=floorGeo.attributes.uv;
            for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/4,p.getZ(i)/4);
            floorMat=new THREE.MeshStandardMaterial({map:pic('race/pad.webp'),normalMap:pic('race/pad-nor.webp'),color:new THREE.Color(1.15,2.5,2.9),roughness:.7});
        }
        mesh(floorGeo,floorMat,0,R.rise,0).castShadow=false;
        // Разметка: круг в центре и две линии, краской по полу.
        const paint=new THREE.MeshBasicMaterial({color:ice?0x3f74b5:0xe9eef0,transparent:true,opacity:ice?.55:.8,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,toneMapped:true});
        const marks=[new THREE.RingGeometry(2.4,2.5,48),new THREE.CircleGeometry(.18,20)];
        for(const s of [-1,1])marks.push(new THREE.PlaneGeometry(.12,R.hd*2-.3).translate(s*4.6,0,0));
        for(const m of marks){const k=mesh(m.rotateX(-Math.PI/2),paint,R.u,R.rise+.006,R.v);k.castShadow=k.receiveShadow=false;k.renderOrder=1;}
        // Порожек в калитке: площадка чуть выше плитки.
        mesh(new THREE.BoxGeometry(R.gate*2,R.rise-.01,.14),new THREE.MeshStandardMaterial({color:0x2b3238,roughness:.9}),R.u,R.rise/2-.005,R.v+R.hd+.05);
        let boardMat;
        // Бортик одной сеткой: жёлтый низ, белый щит, синий поручень.
        {
            const pos=[],col=[],index=[],bands=[[0,.2,0xd9a92c],[.2,1,0xe7eaec],[1,1.08,0x2f5f9e]],c=new THREE.Color(),t=R.edge/2;
            const quad=(a,b,d,e,hex)=>{const n=pos.length/3;pos.push(...a,...b,...d,...e);c.setHex(hex);for(let i=0;i<4;i++)col.push(c.r,c.g,c.b);index.push(n,n+1,n+2,n,n+2,n+3);};
            const side=line.map(([u,v],i)=>{
                const a=line[Math.max(0,i-1)],b=line[Math.min(line.length-1,i+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;
                return [-(b[1]-a[1])/l*t,(b[0]-a[0])/l*t];
            });
            for(let i=0;i<line.length-1;i++){
                const [a,b]=[line[i],line[i+1]],[p,q]=[side[i],side[i+1]];
                const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<.01)continue;
                for(const s of [1,-1])for(const [y0,y1,hex] of bands){
                    const A=[a[0]+p[0]*s,0,a[1]+p[1]*s],B=[b[0]+q[0]*s,0,b[1]+q[1]*s],y=(P,h)=>[P[0],h,P[2]];
                    s>0?quad(y(A,y0),y(B,y0),y(B,y1),y(A,y1),hex):quad(y(B,y0),y(A,y0),y(A,y1),y(B,y1),hex);
                }
                quad([a[0]+p[0],1.08,a[1]+p[1]],[b[0]+q[0],1.08,b[1]+q[1]],[b[0]-q[0],1.08,b[1]-q[1]],[a[0]-p[0],1.08,a[1]-p[1]],0x2f5f9e);
                solid((a[0]+b[0])/2,(a[1]+b[1])/2,{hw:len/2+.03,hd:t+.03,rot:-Math.atan2(b[1]-a[1],b[0]-a[0])});
            }
            const geo=new THREE.BufferGeometry();
            geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));geo.setIndex(index);geo.computeVertexNormals();
            boardMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.42,side:THREE.DoubleSide,emissive:0xbfd4e6,emissiveIntensity:0});mesh(geo,boardMat);
        }
        const steel=new THREE.MeshStandardMaterial({color:0x59626a,metalness:.6,roughness:.45});
        // ---------- столбы и гирлянды ----------
        const posts=[[-12.6,-15.9],[0,-16.1],[12.6,-15.9],[-12.6,-1],[-3.2,-1],[3.2,-1],[12.6,-1]],H=4.5;
        const postMat=new THREE.MeshStandardMaterial({color:0x59626a,metalness:.6,roughness:.45});
        if(typeof sightFade==='function')sightFade(postMat,[0,-H/2,0],[0,H/2,0],kit.sight);   // столб не закрывает катающегося героя
        batch(new THREE.CylinderGeometry(.045,.065,H,8),postMat,posts.map(([u,v])=>[u,H/2,v]));
        for(const [u,v] of posts)solid(u,v,{r:.09});
        const bulbs=[],wires=[];
        const cable=(a,b)=>{
            const [x0,z0]=posts[a],[x1,z1]=posts[b],n=Math.round(Math.hypot(x1-x0,z1-z0)/.8),pt=t=>[x0+(x1-x0)*t,H-.08-1.1*4*t*(1-t)*Math.min(1,n/18),z0+(z1-z0)*t];
            for(let i=0;i<n;i++){wires.push(...pt(i/n),...pt((i+1)/n));if(i)bulbs.push(pt(i/n));}
        };
        for(const [a,b] of [[0,1],[1,2],[3,4],[5,6],[0,3],[2,6],[1,4],[1,5],[0,4],[2,5]])cable(a,b);
        g.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(wires,3)),new THREE.LineBasicMaterial({color:0x22272b})));
        const lampMat=new THREE.MeshBasicMaterial({color:0xffffff}),lampMesh=batch(new THREE.SphereGeometry(.055,7,5),lampMat,bulbs.map(b=>[b[0],b[1]-.07,b[2]]),false);
        const tones=(ice?[0xffc46b,0xff6a5a,0x7fd0ff,0x8be08a]:[0xffd08a,0xffdba6]).map(h=>new THREE.Color(h));
        bulbs.forEach((_,i)=>lampMesh.setColorAt(i,tones[i%tones.length]));
        // Ореол вокруг лампочек ночью: точки, а не источники света.
        const haloTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const q=c.getContext('2d'),r=q.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,'#fff');r.addColorStop(.25,'#fff8');r.addColorStop(1,'#fff0');q.fillStyle=r;q.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);})();
        const haloGeo=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(bulbs.flatMap(b=>[b[0],b[1]-.07,b[2]]),3));
        haloGeo.setAttribute('color',new THREE.Float32BufferAttribute(bulbs.flatMap((_,i)=>tones[i%tones.length].toArray()),3));
        const halo=new THREE.Points(haloGeo,new THREE.PointsMaterial({map:haloTex,size:.75,vertexColors:true,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}));
        halo.raycast=()=>{};g.add(halo);

        // ---------- лавочки, урны, фонари: модели города ----------
        const place=(url,list,scale=1,cast=!mobile)=>gltf?.load(url,m=>{
            if(!alive)return;m.scene.updateMatrixWorld(true);
            m.scene.traverse(o=>{
                if(!o.isMesh)return;shared?.add?.(o.material);globalThis.seatArms?.(o.material);
                const im=new THREE.InstancedMesh(o.geometry,o.material,list.length),k=new THREE.Object3D();
                list.forEach(([x,z,r=0],i)=>{k.position.set(x,.05,z);k.rotation.y=r;k.scale.setScalar(scale);k.updateMatrix();im.setMatrixAt(i,new THREE.Matrix4().multiplyMatrices(k.matrix,o.matrixWorld));});
                im.castShadow=cast;im.receiveShadow=true;im.computeBoundingSphere();g.add(im);
            });
        },undefined,e=>console.warn('season-park',url,e));
        const benches=[[-8,-.75,Math.PI],[-4.6,-.75,Math.PI],[5.6,-.75,Math.PI],[9,-.75,Math.PI],[-1,10.4,Math.PI],[2.2,14.6,Math.PI/2]];
        place('city/ua/seat.glb',benches,.92);for(const [u,v,r] of benches)solid(u,v,{hw:Math.abs(Math.sin(r))>.5?.32:.88,hd:Math.abs(Math.sin(r))>.5?.88:.32});
        const bins=[[-6.3,-.8],[7.3,-.8],[-11.6,8.2]];place('city/bin.glb',bins);for(const [u,v] of bins)solid(u,v,{r:.3});
        const lamps=[[-12.3,4.6],[1,4.9],[12.3,4.6],[-12,15.6],[12,15.6]];place('city/street-lamp.glb',lamps,1,false);for(const [u,v] of lamps)solid(u,v,{r:.14});

        // Вечерний свет без новых ламп: светлые пятна на земле и огоньки в плафонах.
        const glowMat=new THREE.MeshBasicMaterial({map:haloTex,color:0xffb765,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-3});
        const pools=batch(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),glowMat,
            [[-7.2,.17,6.6,0,9,1,8],[0,R.rise+.02,R.v,0,32,1,20]],false);
        // Фонари освещают землю и людей сами (night-lamps.js).
        g.userData.nightLamps=lamps.map(([u,v])=>{const w=W(u,v);return {...w,head:{...w,y:3.35},ownHalo:true};});
        pools.receiveShadow=false;pools.renderOrder=3;pools.raycast=()=>{};
        const heads=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(lamps.flatMap(([u,v])=>[u,3.35,v]),3)),
            new THREE.PointsMaterial({map:haloTex,color:0xffc985,size:2.2,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}));
        heads.raycast=()=>{};g.add(heads);

        // ---------- домик с кофейной тележкой ----------
        const K={u:-7.2,v:8.2},hut=new THREE.Group();hut.position.set(K.u,.05,K.v);hut.rotation.y=Math.PI;g.add(hut);   // лицом к дорожке
        const wood=new THREE.MeshStandardMaterial({map:pic('decor/brown_planks_03.jpg',2,1),roughness:.85,emissive:0xffc79a,emissiveIntensity:0});wood.emissiveMap=wood.map;
        const tin=new THREE.MeshStandardMaterial({map:pic('roof/corrugated_iron_diff.jpg',3,1.2),normalMap:pic('roof/corrugated_iron_nor_gl.jpg',3,1.2),roughness:.6,metalness:.35,color:0x8d3b32});
        const box=(w,h,d,x,y,z,m=wood)=>mesh(new THREE.BoxGeometry(w,h,d),m,x,y,z,hut);
        box(3.4,2.3,.08,0,1.15,-1.5);for(const s of [-1,1]){box(.08,2.3,1.3,s*1.66,1.15,-.85);for(const z of [-1.46,.95])box(.12,2.45,.12,s*1.66,1.22,z);}
        for(const s of [-1,1]){const roof=box(3.9,.05,1.62,0,2.78,-.25+s*.74,tin);roof.rotation.x=s*.42;if(ice){const snow=box(3.94,.13,1.6,0,2.87,-.25+s*.72,new THREE.MeshStandardMaterial({color:0xf2f6fb,roughness:1}));snow.rotation.x=s*.42;}}
        solid(K.u,K.v+1.5,{hw:1.75,hd:.08});for(const s of [-1,1])solid(K.u+s*1.66,K.v+.3,{hw:.08,hd:1.3});solid(K.u,K.v-.35,{hw:1.15,hd:.42});
        const stoveAt={u:-3.6,v:7.2};solid(stoveAt.u,stoveAt.v,{r:.36});
        let ember=null;
        gltf?.load('park/goods.glb',m=>{
            if(!alive)return;
            m.scene.traverse(o=>{if(o.isMesh){o.castShadow=!mobile;o.receiveShadow=true;}});
            const cart=m.scene.getObjectByName('cart'),stove=m.scene.getObjectByName('stove');
            if(cart){cart.position.set(.3,0,.35);hut.add(cart);}
            if(stove){stove.position.set(stoveAt.u,.05,stoveAt.v);stove.visible=now!=='summer';g.add(stove);
                ember=mesh(new THREE.CircleGeometry(.2,18).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0xff7a24}),stoveAt.u,.93,stoveAt.v);ember.castShadow=false;ember.visible=stove.visible;}
        },undefined,e=>console.warn('season-park goods',e));
        // Вывеска — то, что тут продают, картинкой.
        const signTex=new THREE.TextureLoader().load(TILE+seasonMenu[now][0][0]+'.webp');signTex.colorSpace=THREE.SRGBColorSpace;
        const plate=mesh(new THREE.CylinderGeometry(.52,.52,.06,32).rotateX(Math.PI/2),new THREE.MeshStandardMaterial({color:0xfbf3e2,roughness:.7}),0,3.02,1.42,hut);
        const face=mesh(new THREE.CircleGeometry(.46,32),new THREE.MeshStandardMaterial({map:signTex,emissive:0xffffff,emissiveMap:signTex,emissiveIntensity:0,transparent:true,roughness:.7}),0,0,.035,plate);face.castShadow=false;

        // Продавщица — жительница общего мозга города (рисует town-crowd.js).
        const B=globalThis.TownBrain||(typeof TownBrain!=='undefined'?TownBrain:null),spot=W(K.u,K.v+.55),key=spot.x+','+spot.z;
        if(B&&sellerFor!==key){
            sellerFor=key;const away=W(-12.5,2.4),yaw=cr<0?Math.PI:0;
            B.job('park-sell',{anim:'idle',icon:'food',label:'Пригощає'});
            B.place('park-stall',{...spot,yaw});B.place('park-stall-home',{...away,indoor:true});
            const by=[W(-9.5,4.2),W(-9.6,10.4),W(K.u,10.4)].map(p=>[p.x,p.z]);
            B.role('park-seller',{name:'Леся',show:true,speed:1.1,look:{from:0,cloth:'#a8433a',...(ice?{outfit:warm}:{})},
                lines:['Смачного!','Тут завжди весело!','Каталися вже? Гайда на майданчик!'],
                agenda:[[0,'park-stall-home','rest'],[430,'park-stall','park-sell'],[1290,'park-stall-home','rest']],
                via:{'park-stall-home>park-stall':by,'park-stall>park-stall-home':[...by].reverse()}});
        }

        // ---------- звёзды на площадке ----------
        const starShape=new THREE.Shape();for(let i=0;i<10;i++){const a=i*Math.PI/5+Math.PI/2,r=i%2?.12:.27;starShape[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r);}
        const starGeo=new THREE.ExtrudeGeometry(starShape,{depth:.05,bevelEnabled:true,bevelSize:.02,bevelThickness:.02,bevelSegments:2}).center();
        const stars=new THREE.InstancedMesh(starGeo,new THREE.MeshStandardMaterial({color:0xffc22e,emissive:0x8a5200,roughness:.3,metalness:.4}),8);
        stars.frustumCulled=false;stars.castShadow=!mobile;g.add(stars);
        const today=()=>Math.floor((Date.now()+72e5)/864e5),saveKey='riverside.walk.season-park.v1';
        let prize={day:0,n:0};try{prize={...prize,...JSON.parse(localStorage.getItem(saveKey)||'{}')};}catch{}
        let round=today(),list=[],rest=0;
        const lay=()=>{list=seasonStars(round).map(([u,v])=>({u,v,got:0}));};lay();
        const chime=(hz,t=.22,vol=.05,delay=0)=>globalThis.GameAudio?.burst?.(hz,hz*1.01,t,vol,{type:'triangle',delay});
        const joy=text=>globalThis.Mood?.happen?.('fun',1,text);
        function reward(){
            const day=today();if(prize.day!==day)prize={day,n:0};
            const pay=prize.n<3&&globalThis.walkEarth?.pay?.(-8);
            if(pay){prize.n++;try{localStorage.setItem(saveKey,JSON.stringify(prize));}catch{}}
            pop(pay?'../ui/toys/coins.webp':'../ui/toys/medal.webp',pay?'+8':'');
            [523,659,784,1047].forEach((f,i)=>chime(f,.3,.06,i*.11));joy('Усі зірки!');
            hero?.react?.('laugh');globalThis.AnimLayers?.emote?.('laugh');
        }
        function pop(img,text){
            document.getElementById('season-pop')?.remove();
            const el=document.createElement('div');el.id='season-pop';
            const i=document.createElement('img');i.alt='';i.src=img;const s=document.createElement('span');s.textContent=text;el.append(i,s);
            document.body.append(el);setTimeout(()=>el.remove(),1700);
        }

        // ---------- брызги, снег, листья: одна пачка частиц на все сезоны ----------
        const fx=(()=>{
            const N=mobile?90:180,geo=now==='autumn'?new THREE.PlaneGeometry(.15,.15):new THREE.IcosahedronGeometry(now==='winter'?.05:.024,now==='winter'?1:0);
            const mat=now==='autumn'?new THREE.MeshLambertMaterial({map:pic('garden/leaf-aspen.webp'),alphaTest:.45,side:THREE.DoubleSide})
                :new THREE.MeshLambertMaterial({color:ice?0xf6f9ff:0xf2fbff,transparent:!ice,opacity:ice?1:.85});
            const im=new THREE.InstancedMesh(geo,mat,N),p=[],o=new THREE.Object3D(),c=new THREE.Color();
            for(let i=0;i<N;i++){p.push({life:0,x:0,y:-9,z:0,vx:0,vy:0,vz:0,a:0});if(now==='autumn')im.setColorAt(i,c.setHex([0xffb02e,0xe8752a,0xffd65a,0xc9502a][i%4]));}
            im.frustumCulled=false;g.add(im);let next=0,live=false;
            return {im,burst(u,y,v,n,up=3,out=1.6){
                live=true;for(let i=0;i<n;i++){const q=p[next=(next+1)%N],a=Math.random()*6.283,s=Math.random()*out;
                    Object.assign(q,{life:1.6+Math.random(),x:u+Math.cos(a)*.2,y:y+.05,z:v+Math.sin(a)*.2,vx:Math.cos(a)*s,vz:Math.sin(a)*s,vy:up*(.5+Math.random()*.6),a});}
            },update(dt){
                if(!live)return;live=false;
                for(let i=0;i<N;i++){const q=p[i];
                    if(q.life>0){live=true;q.life-=dt;const leaf=now==='autumn';q.vy-=(leaf?3.2:9.8)*dt;if(leaf){q.vy=Math.max(q.vy,-.9);q.vx*=1-dt*1.4;q.vz*=1-dt*1.4;q.a+=dt*4;}
                        q.x+=q.vx*dt;q.y+=q.vy*dt;q.z+=q.vz*dt;if(q.y<.07){q.y=.07;q.vx=q.vz=0;if(!leaf)q.life=0;}}
                    o.position.set(q.x,q.y,q.z);o.rotation.set(q.a,q.a*1.7,0);o.scale.setScalar(q.life>0?Math.min(1,q.life*3)*(.6+i%5*.2):0);o.updateMatrix();im.setMatrixAt(i,o.matrix);}
                im.instanceMatrix.needsUpdate=true;
            }};
        })();

        // ---------- поляна: на что можно наступить ----------
        let jets=null;
        const heaps=[[5.2,7.6,1],[9.6,8.6,1.15],[6.6,12,1.2],[10.4,12.8,.95]].map(([u,v,s])=>({u,v,s,k:1,wait:0,mesh:null}));
        if(now==='winter'||now==='autumn'){
            const geo=new THREE.SphereGeometry(1,18,8,0,6.2832,0,Math.PI/2),p=geo.attributes.position;
            for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i),n=1+.09*Math.sin(x*7+z*3)+.07*Math.cos(z*8-x*4);p.setXYZ(i,x*n,p.getY(i)*n,z*n);}geo.computeVertexNormals();
            const mat=ice?new THREE.MeshStandardMaterial({color:0xf3f7fc,roughness:1}):new THREE.MeshStandardMaterial({map:pic('models/ground-forest.webp',2),color:0xb87a34,roughness:1});
            for(const h of heaps)h.mesh=mesh(geo,mat,h.u,.02,h.v);
            if(!ice){
                // Осенняя куча вся в листьях: одна пачка листьев на кучу, приминается вместе с ней.
                const leaf=new THREE.PlaneGeometry(.36,.36).rotateX(-Math.PI/2),leafMat=new THREE.MeshLambertMaterial({map:pic('garden/leaf-aspen.webp'),alphaTest:.45,side:THREE.DoubleSide});
                const N=mobile?110:240,k=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),n=new THREE.Vector3(),c=new THREE.Color(),rnd=i=>{const x=Math.sin(i*127.1)*43758.5453;return x-Math.floor(x);};
                for(const [j,h] of heaps.entries()){
                    const im=new THREE.InstancedMesh(leaf,leafMat,N);
                    for(let i=0;i<N;i++){
                        const q=i+j*977,a=rnd(q)*6.2832,e=Math.pow(rnd(q+.3),.8)*1.35,r=1.03+(e<.12?rnd(q+.7)*.35:0);
                        n.set(Math.cos(a)*Math.cos(e),Math.sin(e),Math.sin(a)*Math.cos(e));
                        k.position.copy(n).multiplyScalar(r);n.x+=rnd(q+.5)-.5;n.z+=rnd(q+.6)-.5;n.normalize();
                        k.quaternion.setFromUnitVectors(up,n);k.rotateY(rnd(q+.9)*6.28);k.scale.setScalar(.75+rnd(q+.2)*.6);k.updateMatrix();im.setMatrixAt(i,k.matrix);
                        im.setColorAt(i,c.setHex([0xffb02e,0xe07a2a,0xffd65a,0xb8542a,0xd9922e][q%5]));
                    }
                    im.computeBoundingSphere();h.mesh.add(im);
                }
            }
        }else if(now==='spring'){
            const mat=new THREE.MeshStandardMaterial({color:0x3f4636,roughness:.04,metalness:.2,transparent:true,opacity:.9,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
            // Лужа: сверху видно тёмное мокрое дно, вдаль отражается небо; край мягко уходит в траву,
            // а не обрывается серым пятном (проверка 22.12: «плоские серые лужи»).
            mat.onBeforeCompile=s=>{
                s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vPuddle;').replace('#include <begin_vertex>','#include <begin_vertex>\nvPuddle=position.xz;');
                s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vPuddle;').replace('#include <opaque_fragment>',`#include <opaque_fragment>
                float glance=pow(1.-abs(dot(normalize(vViewPosition),normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz))),1.6);
                gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.62,.78,.92)*clamp(dot(outgoingLight,vec3(3.2)),.15,1.),.18+.7*glance);
                gl_FragColor.a*=smoothstep(1.18,.72,length(vPuddle));`);
                globalThis.WorldWeather?.patchPuddle?.(s,false);};
            for(const h of heaps){const s=new THREE.Shape();for(let i=0;i<20;i++){const a=i/20*6.2832,r=1+.16*Math.sin(a*3+h.u)+.1*Math.cos(a*5+h.v);s[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r);}
                h.mesh=mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI/2),mat,h.u,.05,h.v);h.mesh.scale.setScalar(h.s);h.mesh.castShadow=false;}
        }else{
            slab(3.6,12,6.2,14.2);
            batch(new THREE.CylinderGeometry(.12,.14,.05,14),steel,heaps.map(h=>[h.u,.07,h.v]),false);
            jets=batch(new THREE.CylinderGeometry(.075,.03,1,10,1,true).translate(0,.5,0),new THREE.MeshBasicMaterial({color:0xeaf8ff,transparent:true,opacity:.4,depthWrite:false,side:THREE.DoubleSide}),heaps.map(h=>[h.u,.08,h.v]),false);
            jets.frustumCulled=false;jets.receiveShadow=false;
        }
        const size=h=>{if(!h.mesh||now==='spring')return;h.mesh.scale.set(h.s*(.8+.2*h.k),h.s*.62*h.k+.03,h.s*(.8+.2*h.k));};heaps.forEach(size);
        const o=new THREE.Object3D();
        let laughed=0;
        function lawn(dt,u,v,speed){
            for(const [i,h] of heaps.entries()){
                if(h.wait>0){h.wait-=dt;if(h.wait<=0&&h.k<1)h.k=Math.min(1,h.k+.02),h.wait=.05;size(h);}
                const near=Math.hypot(u-h.u,v-h.v),t=performance.now()/1000;
                if(now==='summer'){
                    // Струйки бьют по очереди, как в «сухом» фонтане.
                    h.jet=(h.jet||0)-dt;const up=Math.max(0,Math.sin(t*1.1+i*1.7)+.35);
                    if(h.jet<=0&&up>.1){h.jet=.06;fx.burst(h.u,.1+1.35*up,h.v,mobile?1:2,1.3,.9);}
                    o.position.set(h.u,.08,h.v);o.rotation.set(0,t*3,0);o.scale.set(.8+.3*Math.sin(t*23+i),Math.max(.001,1.35*up),.8+.3*Math.cos(t*19+i));o.updateMatrix();jets.setMatrixAt(i,o.matrix);jets.instanceMatrix.needsUpdate=true;
                }
                if(near<h.s*.85&&(now==='summer'||speed>.4)&&!(h.hit>t)){
                    h.hit=t+(now==='spring'?.45:now==='summer'?1.4:5);
                    if(now==='winter'||now==='autumn'){if(h.k<.6)continue;h.k=.18;h.wait=35;size(h);fx.burst(h.u,.25,h.v,mobile?40:80,2.6,2.2);chime(220,.16,.03);}
                    else fx.burst(u,.08,v,mobile?30:60,3.2,1.7);
                    globalThis.GameAudio?.burst?.(now==='spring'||now==='summer'?900:420,180,.28,.09,{type:'noise'});
                    if(t-laughed>25){laughed=t;joy(({winter:'Пухкий сніг!',spring:'Хлюп!',summer:'Бризки!',autumn:'Шурх-шурх!'})[now]);}
                }
            }
        }

        // ---------- след лезвий ----------
        const trail=(()=>{
            if(!ice)return {add(){}};
            const N=mobile?120:260,geo=new THREE.BufferGeometry(),pos=new Float32Array(N*12),idx=[];
            for(let i=0;i<N;i++){const n=i*4;idx.push(n,n+1,n+2,n+1,n+3,n+2);}
            geo.setAttribute('position',new THREE.BufferAttribute(pos,3));geo.setIndex(idx);
            const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.5,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3}));
            m.frustumCulled=false;m.renderOrder=2;g.add(m);let k=0;const last=[null,null];
            return {add(s,u,v){
                const a=last[s];if(!a){last[s]=[u,v];return;}
                const l=Math.hypot(u-a[0],v-a[1]);if(l<.16)return;last[s]=[u,v];if(l>1)return;
                const nx=-(v-a[1])/l*.014,nz=(u-a[0])/l*.014,y=R.rise+.008,i=k++%N;
                pos.set([a[0]+nx,y,a[1]+nz,a[0]-nx,y,a[1]-nz,u+nx,y,v+nz,u-nx,y,v-nz],i*12);geo.attributes.position.needsUpdate=true;
            },lift(s){last[s]=null;}};
        })();

        // ---------- коньки и поза ----------
        const bladeGeo=new THREE.BoxGeometry(.012,.035,.3),holdGeo=new THREE.BoxGeometry(.03,.03,.24),wheelGeo=new THREE.CylinderGeometry(.034,.034,.026,12).rotateZ(Math.PI/2);
        const chrome=new THREE.MeshStandardMaterial({color:0xdfe6ea,metalness:.85,roughness:.22}),rubber=new THREE.MeshStandardMaterial({color:0xe2574c,roughness:.6});
        const leather=new THREE.MeshStandardMaterial({color:ice?0xeeebe4:0x2f6fa8,roughness:.5});
        // Ботинок: закрывает стопу и щиколотку, носок к −z.
        const bootGeo=(()=>{
            const s=new THREE.Shape();s.moveTo(-.105,0);s.lineTo(.15,0);s.quadraticCurveTo(.185,.01,.178,.045);s.quadraticCurveTo(.16,.085,.06,.105);s.quadraticCurveTo(.012,.12,.008,.2);s.quadraticCurveTo(-.05,.215,-.108,.2);s.quadraticCurveTo(-.09,.12,-.112,.07);s.closePath();
            return new THREE.ExtrudeGeometry(s,{depth:.05,bevelEnabled:true,bevelSize:.012,bevelThickness:.026,bevelSegments:mobile?2:4,curveSegments:mobile?4:8}).translate(0,0,-.025).rotateY(Math.PI/2);
        })();
        const v3=new THREE.Vector3(),q1=new THREE.Quaternion(),q2=new THREE.Quaternion(),H1=.075;
        // Конёк привязан к стопе и стоит под подошвой.
        function boots(actor){
            if(actor.seasonSkates)return actor.seasonSkates;
            actor.body.updateMatrixWorld(true);const s=actor.height/1.7,out=[];
            for(const side of ['l','r']){
                const foot=actor.joints['foot'+side];if(!foot)continue;
                const skate=new THREE.Group();
                skate.add(new THREE.Mesh(bootGeo,leather));
                const hold=new THREE.Mesh(holdGeo,ice?steel:rubber);hold.position.y=-.015;skate.add(hold);
                if(ice){const b=new THREE.Mesh(bladeGeo,chrome);b.position.y=-.052;skate.add(b);}
                else for(let i=0;i<4;i++){const w=new THREE.Mesh(wheelGeo,chrome);w.position.set(0,-.04,-.105+i*.07);skate.add(w);}
                // Центр подошвы: под лодыжкой и на 5 см ближе к носку (лицо жителя смотрит в −z тела).
                // Прямая стойка измерена один раз при загрузке, поэтому надеть можно и на бегу.
                const rest=actor.rideFeet[side==='l'?0:1];q1.copy(rest.neutral).invert();
                foot.getWorldScale(v3);const size=v3.x;
                skate.position.set(0,-rest.sole,-.055*s).applyQuaternion(q1).divideScalar(size);
                skate.quaternion.copy(q1);skate.scale.setScalar(s*1.06/size);
                foot.add(skate);out.push(skate);
            }
            return actor.seasonSkates=out;
        }
        const states=new WeakMap();
        // Толчок в сторону, накат на другой ноге, руки в противоход, наклон в поворот.
        function pose(actor,dt,speed,{spin=0,air=false}={}){
            let s=states.get(actor);if(!s)states.set(actor,s={phase:0,mix:0,yaw:actor.body.rotation.y,bank:0,last:speed,drive:0});
            const body=actor.body,j=actor.joints;
            const turn=Math.atan2(Math.sin(body.rotation.y-s.yaw),Math.cos(body.rotation.y-s.yaw))/Math.max(dt,.004);s.yaw=body.rotation.y;
            const ease=(a,b,k)=>a+(b-a)*(1-Math.exp(-dt*k));
            s.bank=ease(s.bank,Math.max(-.3,Math.min(.3,turn*speed*.028)),6);
            s.drive=ease(s.drive,speed>s.last+dt*.25||speed>4.2?1:.25,3);s.last=speed;
            s.mix=ease(s.mix,Math.min(1,speed/1.6),6);s.phase+=dt*(2.6+speed*.55)*(speed>.25?1:0);
            actor.play('idle',24,dt,undefined,true);   // keepPose: перед новым кадром кости возвращаются как были
            const m=s.mix,w=Math.sin(s.phase),amp=m*(.35+.65*s.drive)*(air?0:1);
            const left=Math.max(0,w)*amp,right=Math.max(0,-w)*amp,crouch=air?.12:.16+.22*m;
            for(const [side,sign,out] of [['l',1,left],['r',-1,right]]){
                const bend=crouch*(1-.75*out);
                j['thigh'+side]?.rotateX(-bend+.32*out);j['shin'+side]?.rotateX(2*bend+.12*out);j['foot'+side]?.rotateX(-bend-.2*out);
                if(j['thigh'+side])tilt(j['thigh'+side],body,sign*.46*out);
            }
            if(j.spine)j.spine.rotateX(.1+.2*m);if(j.neck)j.neck.rotateX(-.08-.14*m);
            const swing=.75*w*amp;
            if(air){tilt(j.upperarml,body,-.25);tilt(j.upperarmr,body,.25);}
            else{j.upperarml?.rotateX(swing);j.upperarmr?.rotateX(-swing);tilt(j.upperarml,body,.28*m);tilt(j.upperarmr,body,-.28*m);}
            const leg=actor.height*.235;
            const model=body.children[0];if(model)model.rotation.y=Math.PI+spin;
            body.rotation.z=-s.bank+.05*w*amp;
            return {drop:2*leg*(1-Math.cos(crouch))-H1*actor.height/1.7,left,right};
        }
        // Отвести кость вбок вокруг направления взгляда жителя, как бы ни были повёрнуты её оси.
        function tilt(bone,body,a){
            if(!bone||!a)return;
            v3.set(0,0,-1).applyQuaternion(body.getWorldQuaternion(q1)).applyQuaternion(bone.parent.getWorldQuaternion(q2).invert()).normalize();
            bone.quaternion.premultiply(q1.setFromAxisAngle(v3,a));
        }

        // ---------- герой на площадке ----------
        const skates={on:false,ice,deckAt(x,z){const p=L(x,z);return seasonRinkInside(p.u,p.v)>-.12?top:null;},
            inside(x,z){const p=L(x,z);return seasonRinkInside(p.u,p.v)>.05;},
            glide:(vx,vz,dx,dz,dt)=>seasonGlide(vx,vz,dx,dz,dt,ice),spin:0,
            // Вызывает walk.js вместо обычного шага.
            pose(actor,dt,speed,jumping){
                hero=actor;boots(actor);
                skates.spin=jumping?skates.spin+dt*10.2:skates.spin?0:0;
                if(jumping&&!skates.air){skates.air=true;chime(700,.12,.03);}
                else if(!jumping&&skates.air){skates.air=false;globalThis.GameAudio?.burst?.(1800,500,.16,.07,{type:'noise'});if(!(twirled>performance.now()-25000)){twirled=performance.now();joy('Оце піруєт!');}}
                const r=pose(actor,dt,speed,{spin:jumping?Math.min(6.2832,skates.spin):0,air:jumping});
                const model=actor.body.children[0];if(model){model.userData.seasonY??=model.position.y;model.position.y=model.userData.seasonY-r.drop;}
                if(!jumping&&speed>.6){
                    const p=L(actor.body.position.x,actor.body.position.z),yaw=actor.body.rotation.y,sx=Math.cos(yaw)*.09*cr,sz=-Math.sin(yaw)*.09*cr;
                    r.left<.15?trail.add(0,p.u-sx,p.v-sz):trail.lift?.(0);r.right<.15?trail.add(1,p.u+sx,p.v+sz):trail.lift?.(1);
                    scrape-=dt*speed;if(scrape<0){scrape=1.9;globalThis.GameAudio?.burst?.(ice?2600:900,ice?1300:420,.24,.018+.004*speed,{type:'noise',q:1.4,attack:.08});}
                }
            },
            // Чужие игроки на площадке тоже едут, а не шагают (net.js).
            other(actor,dt,speed){boots(actor);const r=pose(actor,dt,speed);const m=actor.body.children[0];if(m){m.userData.seasonY??=m.position.y;m.position.y=m.userData.seasonY-r.drop;}},
            release:barefoot
        };
        let hero=null,scrape=0,twirled=0;
        globalThis.IceSkates=skates;

        // ---------- жители на катке ----------
        crew??=[{from:1,name:'Соля',lane:.78,pace:2.7,at:0},{from:3,name:'Денис',lane:.6,pace:3.3,at:2.4},{from:6,name:'Ніка',lane:.9,pace:2.2,at:4.2},{from:5,name:'Остап',lane:.42,pace:1.8,at:1.2}]
            .slice(0,mobile?2:4).map(c=>({...c,a:c.at,v:0,actor:null}));
        const blob=new THREE.MeshBasicMaterial({map:haloTex,color:0x000000,transparent:true,opacity:.32,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4});
        let loading=false;
        function loadSkater(c){
            const look=typeof PersonLook!=='undefined'&&(PersonLook.presets[c.from]||PersonLook.presets[0]);
            if(!look||typeof loadForestActor!=='function'){c.failed=true;return;}
            loading=true;
            loadForestActor('resident',PersonLook.BASES[look.base],look.base,{...look,name:c.name,...(ice?{outfit:{...(c.at%2.4?warm:{...warm,top:'toigo_fisherman_sweater'}),shoes:undefined},hat:-1}:{})}).then(actor=>{c.actor=actor;actor.body.name='season-skater';actor.body.visible=false;return globalThis.prepareForScreen?.(actor.body);})
                .catch(e=>{c.failed=true;console.warn('season-park',c.name,e);}).finally(()=>{loading=false;});
        }
        for(const c of crew){c.shade=new THREE.Mesh(new THREE.PlaneGeometry(1.1,1.1).rotateX(-Math.PI/2),blob);c.shade.visible=false;c.shade.renderOrder=2;g.add(c.shade);}
        function skaters(dt,p,open){
            const me=L(p.x,p.z);
            for(const c of crew){
                if(!c.actor){if(!loading&&!c.failed)loadSkater(c);continue;}
                const body=c.actor.body;
                if(!open){body.visible=c.shade.visible=false;continue;}
                if(body.parent!==root){root.add(body);boots(c.actor);}
                const at=a=>[R.u+Math.cos(a)*(R.hw-1.2)*c.lane,R.v+Math.sin(a)*(R.hd-1.2)*c.lane],[u,v]=at(c.a),[nu,nv]=at(c.a+.02),step=Math.hypot(nu-u,nv-v)/.02;
                // Кто-то впереди — притормозить и пропустить.
                let goal=c.pace;const fu=(nu-u)/step*50,fv=(nv-v)/step*50;
                for(const o of [me,...crew.filter(o=>o!==c&&o.pos).map(o=>o.pos)]){const du=o.u-u,dv=o.v-v,f=du*fu+dv*fv;if(f>0&&f<2.4&&Math.abs(du*fv-dv*fu)<.75)goal=Math.min(goal,Math.max(0,(f-.9)*1.4));}
                c.v+=Math.max(-5*dt,Math.min(1.8*dt,goal-c.v));c.a+=c.v*dt/step;
                const [x,z]=at(c.a),w=W(x,z);c.pos={u:x,v:z};
                body.visible=true;body.position.set(w.x,top,w.z);
                const yaw=Math.atan2(fu*cr,fv*cr)+Math.PI;body.rotation.y=yaw;
                const far=Math.hypot(p.x-w.x,p.z-w.z);c.wait=(c.wait||0)+dt;
                if(far<14||c.wait>.07){const r=pose(c.actor,c.wait,c.v);c.wait=0;const m=body.children[0];if(m){m.userData.seasonY??=m.position.y;m.position.y=m.userData.seasonY-r.drop;}}
                c.actor.life?.lookAt?.(far<4?v3.set(p.x,p.y+1.4,p.z):null);
                c.shade.visible=true;c.shade.position.set(x,R.rise+.01,z);
            }
        }

        // ---------- покупка у тележки ----------
        if(!document.getElementById('season-park-css')){
            const s=document.createElement('style');s.id='season-park-css';s.textContent=`
#season-card{position:fixed;left:50%;bottom:max(14px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:30;display:flex;align-items:center;gap:8px;
  background:#fbfaf3;border-radius:22px;padding:12px;box-shadow:0 8px 28px #0006;max-width:96vw;box-sizing:border-box}
#season-card .ui-tile{width:min(104px,24vw)}
#season-card .season-x{width:48px;height:48px;flex:none;border:0;border-radius:50%;background:#ece6d6;font:700 26px system-ui;color:#24302a}
#season-pop{position:fixed;left:50%;top:36%;z-index:31;pointer-events:none;display:flex;align-items:center;gap:6px;font:900 34px system-ui;color:#fff;text-shadow:0 2px 6px #0008;animation:season-pop 1.6s ease-out forwards}
#season-pop img{width:52px;height:52px}
@keyframes season-pop{0%{opacity:0;transform:translate(-50%,20px) scale(.7)}15%{opacity:1;transform:translate(-50%,0) scale(1.1)}100%{opacity:0;transform:translate(-50%,-70px) scale(1)}}`;
            document.head.append(s);
        }
        let card=null;
        const shut=()=>{card?.remove();card=null;};
        function shop(){
            shut();const earth=globalThis.walkEarth;if(!earth||!globalThis.Tile)return;
            card=document.createElement('div');card.id='season-card';card.setAttribute('role','dialog');card.setAttribute('aria-label','Частування');
            for(const [id,i] of seasonMenu[now]){
                const meal=earth.mealOffer?.('park',i);if(!meal)continue;
                const b=Tile.create({img:TILE+id+'.webp',label:meal.name,price:meal.price,coins:earth.family?.coins??0});
                b.addEventListener('click',e=>{
                    e.stopPropagation();if(b.dataset.state==='locked')return;
                    const who=globalThis.ResidentChoice?.selected;
                    // Сытый герой тоже может выпить какао: тогда просто платим.
                    if(!earth.orderMeal('park',i,who,meal.price)&&!earth.pay(meal.price))return shop();
                    shut();const r=globalThis.walkResident,drink=!['gingerbread','bun','icecream'].includes(id);
                    if(r&&globalThis.objectActs?.perform){const at={x:r.position.x,z:r.position.z,yaw:r.rotation.y,pose:'stand'};globalThis.objectActs.perform(drink?'drink':'eat',{spot:at,approach:at,seconds:3.2,label:meal.name});}
                    pop(TILE+id+'.webp','');chime(660,.2,.04);joy(meal.name);
                });
                card.append(b);
            }
            const x=document.createElement('button');x.type='button';x.className='season-x';x.textContent='×';x.setAttribute('aria-label','Закрити');x.onclick=shut;card.append(x);
            card.addEventListener('pointerdown',e=>e.stopPropagation());document.body.append(card);
        }
        const pin=document.createElement('button');pin.type='button';pin.hidden=true;pin.onclick=()=>{pin.hidden=true;shop();};document.body.append(pin);
        const mark=document.createElement('button');mark.type='button';mark.hidden=true;document.body.append(mark);
        // Значок над калиткой ведёт внутрь: нажал — житель сам заходит на площадку.
        mark.onclick=()=>{const q=W(R.u,R.v+R.hd-1.6);globalThis.walkHeroTo?.(q);};
        undo.push(()=>{shut();pin.remove();mark.remove();document.getElementById('season-pop')?.remove();});

        const dayTone=new THREE.Color(.62,.6,.56),nightTone=new THREE.Color(1,1,1);
        let time=0,px=null,pz=0,glow=-1;
        function update(dt,p,{minute=720,night=0}={}){
            if(!alive)return;time+=dt;
            const {u,v}=L(p.x,p.z),speed=px===null||!dt?0:Math.hypot(p.x-px,p.z-pz)/dt;px=p.x;pz=p.z;
            const riding=!!(globalThis.walkRide?.riding||globalThis.walkAutos?.active),inside=seasonRinkInside(u,v)>.05&&Math.abs(p.y-top)<1.6&&!riding;
            if(inside!==skates.on){skates.on=inside;if(inside)chime(880,.18,.04);else{skates.release(hero);hero=null;}}
            // Гирлянды: днём стёклышки, вечером горят и перемигиваются.
            const lit=night>.35?1:0;
            if(lit!==glow){glow=lit;lampMat.color.copy(lit?nightTone:dayTone);wood.emissiveIntensity=lit*.62;face.material.emissiveIntensity=lit*.75;boardMat.emissiveIntensity=lit*.1;floorMat.emissive.setHex(ice?0x9fc8e0:0x4a7f92);floorMat.emissiveIntensity=lit*(ice?.2:.25);glowMat.opacity=lit*.4;heads.material.opacity=lit*.9;pools.visible=heads.visible=!!lit;if(ember)ember.material.color.setHex(lit?0xff8a34:0xd9642a);}
            halo.material.opacity=lit*(.62+.1*Math.sin(time*2.3));
            if(ember)ember.scale.setScalar(.94+.06*Math.sin(time*7));
            // Звёзды.
            if(rest>0&&(rest-=dt)<=0){round++;lay();}
            let left=0;
            list.forEach((s,i)=>{
                if(!s.got&&inside&&Math.hypot(u-s.u,v-s.v)<.8){s.got=time;const n=list.filter(q=>q.got).length;chime(520*2**(n/8),.25,.055);if(n===list.length){rest=14;reward();}}
                const gone=s.got?Math.max(0,1-(time-s.got)*3):1;if(!s.got)left++;
                o.position.set(s.u,R.rise+.85+.07*Math.sin(time*2+i)+(1-gone)*.9,s.v);o.rotation.set(0,time*1.6+i,0);o.scale.setScalar(gone);o.updateMatrix();stars.setMatrixAt(i,o.matrix);
            });
            stars.instanceMatrix.needsUpdate=true;
            lawn(dt,u,v,speed);fx.update(dt);skaters(dt,p,minute>540&&minute<1320&&Math.hypot(u-R.u,v-R.v)<(mobile?38:65));
            const shopNear=Math.hypot(u-K.u,v-(K.v-1.4))<2.6;
            if(card&&Math.hypot(u-K.u,v-K.v)>5)shut();
            pin.hidden=!shopNear||!!card||skates.on||!!globalThis.objectActs?.busy;
            if(!pin.hidden){const q=W(K.u,K.v-.9);globalThis.WorldPins?.set(pin,{img:TILE+seasonMenu[now][0][0]+'.webp',label:'Частування',soft:true,at:{x:q.x,y:base+2.1,z:q.z}});}
            mark.hidden=skates.on||riding||Math.hypot(u-R.u,v-R.v-R.hd)>9||Math.hypot(u-R.u,v-R.v-R.hd)<2.4||!globalThis.walkHeroTo;
            if(!mark.hidden){const q=W(R.u,R.v+R.hd);globalThis.WorldPins?.set(mark,{img:TILE+(ice?'skate':'roller')+'.webp',label:ice?'Ковзанка':'Ролики',soft:true,at:{x:q.x,y:base+2,z:q.z}});}
        }
        function dispose(){
            alive=false;for(const f of undo)f();
            skates.release(hero);skates.on=false;if(globalThis.IceSkates===skates)globalThis.IceSkates=null;
            for(const x of [bladeGeo,holdGeo,wheelGeo,bootGeo,leather,chrome,rubber,haloTex])x.dispose();
            // Жителей не удаляем: вынимаем из участка, пока общий код чистит его группу.
            for(const c of crew||[]){if(c.actor){barefoot(c.actor);c.actor.body.removeFromParent();}c.pos=null;c.shade=null;}
        }
        return {update,obstacles,pick:()=>null,dispose,debug:{skates,heaps,get stars(){return list;},shop,crew,fx}};
    });
})();
