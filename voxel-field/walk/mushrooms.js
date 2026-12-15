'use strict';
// Грибы на «Грибной горе» (frontier.js mushroomMount). Растут на лесных склонах под
// елями и соснами: белые, подосиновики, лисички и ядовитые мухоморы. Коснись гриба —
// житель подойдёт и срежет его в рюкзак, через 15 минут на том же месте вырастет новый.
// Мухомор не берут: его можно только рассмотреть (это шаг задания).
// Модели строятся прямо здесь (вращение профиля + цвет по вершинам), без картинок.
const mushroomKinds={
    porcini:{name:'Белый гриб',size:1.7},
    boletus:{name:'Подосиновик',size:1.7},
    chanterelle:{name:'Лисички',size:1.7},
    amanita:{name:'Мухомор',size:1.6,poison:true}
};
const mushroomRegrow=15*60*1000;

// Места грибов: одни и те же у всех игроков (по сетке 3,5 м и хешу), только на лесных
// склонах — не на тропе, не в ручье, не выше границы леса и не внутри ствола.
function mushroomSpots(field){
    const m=field.mushroomMount,list=[],step=3.5;
    if(!m)return list;
    for(let j=-Math.ceil(m.r/step);j<=Math.ceil(m.r/step);j++)for(let i=-Math.ceil(m.r/step);i<=Math.ceil(m.r/step);i++){
        const r=field.hash(i+500,j+500,91);
        if(r%100>=26)continue;
        const x=m.x+i*step+(r%37)/37*step*.8,z=m.z+j*step+(Math.floor(r/37)%37)/37*step*.8;
        const d=Math.hypot(x-m.x,z-m.z)/m.r;
        if(d<.1||d>.9)continue;
        const y=field.height(x,z);
        if(y>36.5||y<riverLevel+.8||field.trailDistance(x,z)<1.3||typeof cityPlan!=='undefined'&&(cityPlan.paved(x,z)||cityPlan.clear(x,z)))continue;
        let inTrunk=false;
        for(const [ax,az] of [[Math.floor(x),Math.floor(z)],[Math.ceil(x),Math.floor(z)],[Math.floor(x),Math.ceil(z)],[Math.ceil(x),Math.ceil(z)]]){
            const p=field.propAt(ax,az);
            if(p&&Math.hypot(p.x-x,p.z-z)<(p.kind===4?1.1:.7)*p.scale){inTrunk=true;break;}
        }
        if(inTrunk)continue;
        // Белые и мухоморы чаще выше, под елями; лисички и подосиновики — ниже.
        const k=(r>>7)%100,high=d<.55;
        const kind=k<(high?36:24)?'porcini':k<(high?54:52)?'boletus':k<86?'chanterelle':'amanita';
        list.push({key:Math.round(x*10)+','+Math.round(z*10),x,z,y,kind,turn:(r>>4)%628/100,scale:.82+(r>>11)%40*.011});
    }
    return list;
}

function mushroomGeometry(THREE,kind){
    const parts=[];
    const noise=(x,y,z)=>{const v=Math.sin(x*127.1+y*311.7+z*74.7)*43758.5453;return v-Math.floor(v);};
    const tint=(c,f)=>[c.r*f,c.g*f,c.b*f];
    const col=hex=>new THREE.Color(hex);
    // Профиль сглаживаем (между точками добавляем промежуточные), чтобы край шляпки был круглым.
    function smoothProfile(pts){
        let p=pts;
        for(let pass=0;pass<2;pass++){
            const out=[p[0]];
            for(let i=0;i<p.length-1;i++){
                const a=p[i],b=p[i+1];
                out.push([.75*a[0]+.25*b[0],.75*a[1]+.25*b[1]],[.25*a[0]+.75*b[0],.25*a[1]+.75*b[1]]);
            }
            out.push(p[p.length-1]);p=out;
        }
        return p;
    }
    let partNo=0;
    // profile: [радиус, высота] снизу вверх; paint(x,y,z,r) → [r,g,b]
    function lathe(profile,paint,{segments=24,wave=0,waves=0,lean=0,at=[0,0],irregular=.03,bump=null,band=null,uRep=3}={}){
        const g=new THREE.LatheGeometry(smoothProfile(profile).map(([r,y])=>new THREE.Vector2(r,y)),segments);
        const pos=g.getAttribute('position'),uv=g.getAttribute('uv'),colors=[],seed=++partNo*1.7;
        for(let i=0;i<pos.count;i++){
            let x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
            const a=Math.atan2(z,x),rr=Math.hypot(x,z);
            // живая форма: шляпка и ножка чуть неровные, не идеальный круг
            let k=1+irregular*(.6*Math.sin(a*3+seed)+.4*Math.sin(a*5+seed*2.3));
            if(wave)k+=wave*Math.sin(a*waves+seed)*Math.min(1,rr/.03);
            x*=k;z*=k;
            if(bump)y+=bump(x,y,z,rr);
            x+=lean*y+at[0];z+=at[1];
            pos.setXYZ(i,x,y,z);
            colors.push(...paint(x,y,z,rr).map(v=>v*1.16));
            if(band)uv.setXY(i,uv.getX(i)*uRep,band[0]+uv.getY(i)*(band[1]-band[0]));
            else uv.setXY(i,uv.getX(i)*uRep+seed*.37,uv.getY(i)*.8+seed*.21);
        }
        g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
        g.computeVertexNormals();
        parts.push(g.toNonIndexed());
    }
    const earthy=(y,c)=>{const f=.55+.45*Math.min(1,y/.03);return Array.isArray(c)?c.map(v=>v*f):tint(c,f);};   // у самой земли темнее
    if(kind==='porcini'){
        const stem=col(0xd8ccae),stemTop=col(0xe7dfc8),net=col(0xbda98a),cap=col(0x6e4424),capEdge=col(0x93633a),pores=col(0xcdb56e);
        lathe([[0,0],[.03,0],[.038,.018],[.04,.04],[.035,.068],[.029,.092],[.026,.112]],(x,y,z)=>{
            const c=stem.clone().lerp(stemTop,y/.11);if(noise(x*3,y*9,z*3)>.72&&y>.05)c.lerp(net,.5);return earthy(y,c);});
        lathe([[.024,.108],[.05,.107],[.072,.111],[.08,.119],[.078,.131],[.068,.146],[.05,.158],[.026,.165],[0,.167]],(x,y,z,r)=>{
            if(y<.112&&r<.075)return tint(pores,.92+.1*noise(x,y,z));
            const c=cap.clone().lerp(capEdge,Math.min(1,r/.08)**2);return tint(c,.88+.2*noise(x*4,y*4,z*4));},{segments:30});
    }else if(kind==='boletus'){
        const stem=col(0xe2dccf),scale=col(0x3b3128),cap=col(0xb24c1c),capTop=col(0xc7652d),under=col(0xd8cfbb);
        lathe([[0,0],[.024,0],[.03,.02],[.026,.06],[.022,.11],[.019,.15],[.018,.162]],(x,y,z)=>{
            const c=stem.clone();if(noise(x*7,y*13,z*7)>.66)c.lerp(scale,.75);return earthy(y,c);});
        lathe([[.017,.158],[.045,.156],[.063,.161],[.068,.172],[.062,.19],[.045,.204],[.022,.211],[0,.213]],(x,y,z,r)=>{
            if(y<.162&&r<.064)return tint(under,.95+.08*noise(x,y,z));
            const c=capTop.clone().lerp(cap,Math.min(1,r/.068));return tint(c,.86+.22*noise(x*5,y*5,z*5));},{segments:30});
    }else if(kind==='chanterelle'){
        const stem=col(0xd99a2f),cap=col(0xe5a733),gill=col(0xd89327);
        // Небольшая семейка: лисички растут кучкой.
        const family=[[0,0,1,.12],[.05,.02,.78,-.2],[-.035,.04,.66,.25],[.012,-.05,.72,-.1]];
        for(const [ox,oz,s,lean] of family){
            const k=p=>p.map(([r,y])=>[r*s,y*s]);
            lathe(k([[0,0],[.009,0],[.011,.02],[.016,.035],[.03,.05],[.038,.058],[.036,.062],[.02,.056],[0,.052]]),(x,y,z,r)=>{
                const top=y>.05*s&&r<.033*s;const c=(y<.04*s?stem:top?cap:gill).clone();
                return earthy(y,tint(c,.85+.25*noise(x*6,y*6,z*6)));},{segments:20,wave:.07,waves:6,lean,at:[ox,oz],irregular:.05});
        }
    }else{
        // Цвет и белые хлопья мухомора — в его собственной картинке (mushroomAmanitaTexture):
        // ножка — нижняя половина картинки, шляпка — верхняя.
        const white=col(0xffffff);
        lathe([[0,0],[.034,0],[.04,.015],[.032,.03],[.024,.07],[.022,.11],[.034,.118],[.022,.121],[.02,.15],[.019,.165]],(x,y,z)=>earthy(y,tint(white,.95+.05*noise(x,y,z))),{band:[0,.48]});
        lathe([[.018,.16],[.06,.158],[.085,.163],[.092,.172],[.086,.186],[.068,.2],[.04,.21],[0,.214]],(x,y,z)=>tint(white,.84+.06*noise(x*5,y*5,z*5)),{segments:40,irregular:.02,band:[.52,1],uRep:1});
    }
    // склеиваем части в одну геометрию
    let n=0;for(const p of parts)n+=p.getAttribute('position').count;
    const out=new THREE.BufferGeometry(),P=new Float32Array(n*3),N=new Float32Array(n*3),C=new Float32Array(n*3);
    let o=0;
    for(const p of parts){
        P.set(p.getAttribute('position').array,o);N.set(p.getAttribute('normal').array,o);C.set(p.getAttribute('color').array,o);
        o+=p.getAttribute('position').count*3;p.dispose();
    }
    out.setAttribute('position',new THREE.BufferAttribute(P,3));out.setAttribute('normal',new THREE.BufferAttribute(N,3));out.setAttribute('color',new THREE.BufferAttribute(C,3));
    out.computeBoundingSphere();
    const U=new Float32Array(n*2);o=0;
    for(const p of parts){U.set(p.getAttribute('uv').array,o);o+=p.getAttribute('uv').count*2;}
    out.setAttribute('uv',new THREE.BufferAttribute(U,2));
    return out;
}
// Мелкая фактура поверх цвета: волокна вдоль шляпки и ножки, пятнистость, крапинки.
// Рисуется один раз в браузере (без файлов картинок).
let mushroomDetail=null;
function mushroomDetailTexture(THREE){
    if(mushroomDetail)return mushroomDetail;
    const size=256,cv=document.createElement('canvas');cv.width=cv.height=size;
    const ctx=cv.getContext('2d'),img=ctx.createImageData(size,size);
    const fibre=new Float32Array(size);for(let i=0;i<size;i++)fibre[i]=Math.random();
    for(let k=0;k<3;k++)for(let i=0;i<size;i++)fibre[i]=(fibre[(i+size-1)%size]+2*fibre[i]+fibre[(i+1)%size])/4;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const blot=.5+.25*Math.sin(x*.07+Math.sin(y*.05)*2)+.25*Math.sin(y*.09+Math.cos(x*.06)*2);
        let v=.80+.14*fibre[x]+.10*blot+.07*(Math.random()-.5);
        if(Math.random()<.012)v*=.72;
        v=Math.max(.55,Math.min(1,v))*255;
        const i=4*(y*size+x);img.data[i]=v;img.data[i+1]=v*.985;img.data[i+2]=v*.96;img.data[i+3]=255;
    }
    ctx.putImageData(img,0,0);
    mushroomDetail=new THREE.CanvasTexture(cv);mushroomDetail.wrapS=mushroomDetail.wrapT=THREE.RepeatWrapping;
    mushroomDetail.colorSpace=THREE.SRGBColorSpace;mushroomDetail.anisotropy=4;
    return mushroomDetail;
}
let mushroomAmanita=null;
function mushroomAmanitaTexture(THREE){
    if(mushroomAmanita)return mushroomAmanita;
    const W=512,H=512,cv=document.createElement('canvas');cv.width=W;cv.height=H;
    const ctx=cv.getContext('2d'),row=v=>(1-v)*H;   // v=0 внизу картинки
    // ножка: белая с лёгкими волокнами
    ctx.drawImage(mushroomDetailTexture(THREE).image,0,row(.48),W,H*.48);
    ctx.globalCompositeOperation='screen';ctx.fillStyle='#5a5852';ctx.fillRect(0,row(.48),W,H*.48);ctx.globalCompositeOperation='source-over';
    // шляпка: снизу (пластинки) кремовая, сверху красная, к макушке темнее и насыщеннее
    const cap=v=>.52+v*.48;
    const g=ctx.createLinearGradient(0,row(cap(0)),0,row(cap(1)));
    g.addColorStop(0,'#efe9da');g.addColorStop(.37,'#e9e2d0');g.addColorStop(.41,'#c8321f');g.addColorStop(.75,'#c42a17');g.addColorStop(1,'#a81e10');
    ctx.fillStyle=g;ctx.fillRect(0,row(1),W,row(.52)-row(1));
    // пятнистость красного
    for(let i=0;i<260;i++){const x=Math.random()*W,v=cap(.42+Math.random()*.58);ctx.fillStyle=`rgba(${Math.random()<.5?'150,20,10':'230,80,40'},.12)`;ctx.beginPath();ctx.ellipse(x,row(v),8+Math.random()*20,4+Math.random()*10,0,0,Math.PI*2);ctx.fill();}
    // белые хлопья (с повтором по краю, чтобы не было шва)
    for(let i=0;i<70;i++){
        const lv=.47+Math.random()*.48,v=cap(lv),x=Math.random()*W,r=5+Math.random()*7,ry=r*(.6+.4*(1-lv));
        for(const dx of [-W,0,W]){
            ctx.fillStyle='#f4efe3';ctx.beginPath();ctx.ellipse(x+dx,row(v),r*(.8+.4*(1-lv)),ry,0,0,Math.PI*2);ctx.fill();
            ctx.fillStyle='rgba(190,180,160,.5)';ctx.beginPath();ctx.ellipse(x+dx+1,row(v)+1.5,r*.5,ry*.4,0,0,Math.PI*2);ctx.fill();
        }
    }
    mushroomAmanita=new THREE.CanvasTexture(cv);mushroomAmanita.wrapS=THREE.RepeatWrapping;mushroomAmanita.colorSpace=THREE.SRGBColorSpace;mushroomAmanita.anisotropy=4;
    return mushroomAmanita;
}
function mushroomMaterial(THREE,kind){return new THREE.MeshLambertMaterial({vertexColors:true,map:kind==='amanita'?mushroomAmanitaTexture(THREE):mushroomDetailTexture(THREE)});}

function createMushrooms(THREE,scene,{field,earth,pickupRoute,message,react}){
    const storage='riverside.walk.mushrooms.v1',hintKey='riverside.walk.mushrooms.hint';
    const spots=mushroomSpots(field),m=field.mushroomMount;
    let picked={};
    try{picked=JSON.parse(localStorage.getItem(storage)||'{}')||{};}catch{}
    for(const k of Object.keys(picked))if(Date.now()-picked[k]>mushroomRegrow)delete picked[k];
    const save=()=>{try{localStorage.setItem(storage,JSON.stringify(picked));}catch{}};
    const ripe=s=>!(Date.now()-(picked[s.key]||0)<mushroomRegrow);
    const group=new THREE.Group();group.name='mushrooms';scene.add(group);
    const meshes=new Map(),place=new THREE.Object3D(),hidden=new THREE.Matrix4().makeScale(0,0,0);
    for(const kind of Object.keys(mushroomKinds)){
        const list=spots.filter(s=>s.kind===kind);
        if(!list.length)continue;
        const mesh=new THREE.InstancedMesh(mushroomGeometry(THREE,kind),mushroomMaterial(THREE,kind),list.length);
        mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.userData.spots=list;
        list.forEach((s,i)=>{s.mesh=mesh;s.i=i;});
        meshes.set(kind,mesh);group.add(mesh);
    }
    function seat(s){
        const size=mushroomKinds[s.kind].size*s.scale;
        // Чуть наклонён по склону, ножка уходит в землю на сантиметр.
        const gx=field.height(s.x+.3,s.z)-field.height(s.x-.3,s.z),gz=field.height(s.x,s.z+.3)-field.height(s.x,s.z-.3);
        place.position.set(s.x,field.height(s.x,s.z)-.012,s.z);
        place.rotation.set(Math.atan(gz/.6)*.35,s.turn,-Math.atan(gx/.6)*.35,'YXZ');
        place.scale.setScalar(size);place.updateMatrix();
        return place.matrix;
    }
    function refresh(){
        for(const mesh of meshes.values()){
            let changed=false;
            mesh.userData.spots.forEach((s,i)=>{
                const on=ripe(s);if(s.on===on)return;
                s.on=on;changed=true;mesh.setMatrixAt(i,on?seat(s):hidden);
            });
            if(changed)mesh.instanceMatrix.needsUpdate=true;
        }
    }
    refresh();
    let pending=null,picking=null,approach=null,lastCheck=0,hinted=false,looked=0;
    try{hinted=!!localStorage.getItem(hintKey);}catch{}
    const nearMount=(x,z,extra=0)=>m&&Math.hypot(x-m.x,z-m.z)<m.r+extra;
    function nearest(x,z,limit){
        let best=null,d=limit;
        for(const s of spots){if(!s.on)continue;const g=Math.hypot(s.x-x,s.z-z);if(g<d){d=g;best=s;}}
        return best;
    }
    function tap(ray,hit,from){
        if(!nearMount(from.x,from.z,30))return false;
        let s=null;
        const direct=ray.intersectObjects([...meshes.values()],false)[0];
        if(direct&&(!hit||direct.distance<hit.distance+.4))s=direct.object.userData.spots[direct.instanceId];
        else if(hit)s=nearest(hit.point.x,hit.point.z,.6);
        if(!s||!s.on)return false;
        if(mushroomKinds[s.kind].poison){
            message('Это мухомор: красная шляпка в белых точках. Он ядовитый, его не берём — только смотрим!');
            if(Date.now()-looked>3000){looked=Date.now();dispatchEvent(new CustomEvent('mushroom',{detail:{kind:'amanita',action:'look'}}));}
            react('open');return true;
        }
        approach=pickupRoute(from,s.x,s.z,.41);
        pending=approach?s:null;picking=null;
        return true;
    }
    function update(p,dt,busy){
        const now=Date.now();
        group.visible=nearMount(p.x,p.z,140);
        if(now-lastCheck>2000){lastCheck=now;refresh();}
        if(!hinted&&!busy&&nearMount(p.x,p.z)){
            const s=nearest(p.x,p.z,3);
            if(s&&!mushroomKinds[s.kind].poison){hinted=true;try{localStorage.setItem(hintKey,'1');}catch{}
                message('Здесь растут грибы! Коснись гриба, чтобы срезать его в рюкзак. Красные в белых точках — мухоморы, их не трогаем.');}
        }
        if(pending!==null||picking){
            const state=approach(p,busy);
            if(state==='cancel'||pending!==null&&!pending.on){pending=picking=null;}
            else if(pending!==null&&state==='here'){
                const {x,z}=pending;
                picking={s:pending,phase:0,done:false,yaw:Math.atan2(x-p.x,z-p.z)+Math.PI};
                pending=null;
            }
        }
        if(picking){
            picking.phase=Math.min(1,picking.phase+dt/2);
            if(!picking.done&&picking.phase>.55){
                picking.done=true;
                const s=picking.s,n=s.kind==='chanterelle'?3+Math.floor(Math.random()*3):1;
                if(s.on&&earth.gather(s.kind,n)){
                    picked[s.key]=now;save();refresh();
                    message(mushroomKinds[s.kind].name+(n>1?' +'+n:' +1')+' · в рюкзаке');react('smile');
                    dispatchEvent(new CustomEvent('mushroom',{detail:{kind:s.kind,action:'pick',n}}));
                }
            }
            if(picking.phase>=1)picking=null;
        }
    }
    return {tap,update,cancel(){pending=null;picking=null;},get picking(){return picking;},spots,meshes};
}
