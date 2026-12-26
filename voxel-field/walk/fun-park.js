'use strict';
// Детский парк с аттракционами (22.12.2026): карусель с конями, колесо обозрения, качели, горка,
// качалка и батуты. На всём герой правда катается, рядом катаются дети и гуляют взрослые.
// Подключение: CityParts.add('fun',kit=>({update,obstacles,pick,dispose})) в конце файла
// (карта кварталов — project-files/city-expand/карта.md). Парк создаётся рядом с героем и удаляется вдали.
//
// Герой катается через общие «дела у предметов» (objectActs.perform с pose): джойстик или кнопка
// «Встать» прерывают катание, как и любое другое дело. Место на аттракционе — funPark.*Seat,
// чистый расчёт от времени (проверяется в tests/fun-park.test.js).
// Модели: конь, тележка, стол — Poly Haven (CC0), walk/city/fun/models.glb; остальное собрано из
// труб и досок с текстурами Poly Haven. Новых ламп нет: вечером светятся сами лампочки (emissive).

const funPark=(()=>{
    const TAU=Math.PI*2;
    const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t);};
    // Места внутри парка, метры от центра. Вход с севера: (0,-20).
    const at={
        carousel:{x:-14,z:-4,r:4.7},
        wheel:{x:0,z:12.5,R:6.4,hub:8.3,cabins:8},
        swings:{x:16,z:-13,L:1.95,beam:2.5,seats:[-.85,.85]},
        slide:{x:19.5,z:-2,deck:1.55},
        seesaw:{x:9,z:-9.5,half:1.55,hub:.62},
        jump:{x:9,z:-1.5},
        sand:{x:14,z:6.5,w:5,d:4},
        cart:{x:-5.6,z:-14.6},
        table:{x:-11,z:7.5},table2:{x:-16.5,z:9.5}
    };
    // Карусель: кони по двум кругам; h — насколько конь поднят в этот миг.
    const horses=[...Array.from({length:8},(_,i)=>({r:3.75,a:i*TAU/8,p:i*2.1})),...Array.from({length:4},(_,i)=>({r:2.35,a:(i+.5)*TAU/4,p:i*1.7+1}))];
    function horseSeat(i,angle,time){
        // angle — поворот группы карусели (rotation.y): точка с углом a уходит на a−angle, конь смотрит по ходу.
        const h=horses[i],a=h.a-angle;
        return {x:Math.cos(a)*h.r,z:Math.sin(a)*h.r,a,y:.5+.17*Math.sin(time*1.7+h.p),yaw:Math.PI-a};
    }
    // Кабинка колеса висит под своей осью; k — номер, angle 0 — нулевая кабинка внизу.
    function cabinSeat(k,angle){
        const w=at.wheel,a=angle+k*TAU/w.cabins;
        return {x:Math.sin(a)*w.R,y:w.hub-Math.cos(a)*w.R,a};
    }
    // Какая кабинка подъедет к низу следующей и сколько до неё осталось (рад).
    function nextCabin(angle){
        const step=TAU/at.wheel.cabins;let left=((-angle%step)+step)%step;
        if(left<1e-4)left=0;
        const k=((-Math.round((angle+left)/step))%at.wheel.cabins+at.wheel.cabins)%at.wheel.cabins;
        return {k,left};
    }
    // Плавная остановка ровно в нужной точке.
    const brake=(left,top,a=.05)=>left<=.0004?0:Math.min(top,Math.max(.012,Math.sqrt(2*a*left)));
    const swingRate=Math.sqrt(9.8/1.95);
    // Горка: лестница → площадка → сел → едет → встал. Координаты горки: x вдоль спуска (к −x), y вверх.
    const slideTime={climb:3,sit:.9,ride:2.1,up:.7};
    function slidePoint(s){
        // Профиль спуска: s 0…1 от площадки до конца лотка.
        const x=-.75-3.7*s,y=.36+(at.slide.deck-.36)*(1-smooth(Math.min(1,s*1.12)));
        return {x,y};
    }
    function slideSeat(t){
        const T=slideTime,d=at.slide.deck;
        if(t<T.climb){const k=t/T.climb;return {phase:'climb',x:2.05-1.35*k,y:d*Math.min(1,k*1.12),k};}
        t-=T.climb;
        if(t<T.sit){const k=smooth(t/T.sit);return {phase:'sit',x:.7-1.45*k,y:d,k};}
        t-=T.sit;
        if(t<T.ride){const k=t/T.ride,s=k*k*(1.6-.6*k),p=slidePoint(s),q=slidePoint(Math.min(1,s+.02));
            return {phase:'ride',...p,k:s,tilt:s>.97?0:Math.atan2(p.y-q.y,p.x-q.x)};}
        t-=T.ride;
        const p=slidePoint(1),k=smooth(t/T.up);
        return {phase:t<T.up?'up':'end',x:p.x-.55*k,y:p.y*(1-k),k};
    }
    // Качалка: у земли — мягкий толчок ногами, наверху короткая пауза.
    const seesawTilt=t=>{const s=Math.sin(t*2.35);return .3*Math.sign(s)*Math.pow(Math.abs(s),.7);};
    // Батут: каждый прыжок выше прошлого, потом ровно. Возвращает высоту и поворот.
    function jumpAt(t){
        let n=0,h,T;
        for(;;n++){h=Math.min(1.5,.35+n*.24);T=2*Math.sqrt(2*h/9.8)+.16;if(t<T||n>400)break;t-=T;}
        const air=T-.16,u=t<.16?0:(t-.16)/air;
        return {y:t<.16?-.12*Math.sin(Math.PI*t/.16):4*h*u*(1-u),n,air:t>=.16,spin:n>3&&n%3===1?TAU*smooth(u):0};
    }
    const rides=['carousel','wheel','swings','slide','seesaw','jump'];
    const price={carousel:5,wheel:8};
    // День в игре для наград — календарный, как у ежедневных заданий.
    function day(d=new Date()){return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();}
    function progress(saved,today=day()){
        const ok=saved&&saved.day===today&&Array.isArray(saved.done);
        return {day:today,done:ok?saved.done.filter(r=>rides.includes(r)):[],prize:!!(ok&&saved.prize)};
    }
    // Первый раз в день каждый аттракцион бесплатный: без монет ребёнок тоже покатается.
    const cost=(ride,p)=>price[ride]&&p.done.includes(ride)?price[ride]:0;
    return {TAU,smooth,at,horses,horseSeat,cabinSeat,nextCabin,brake,swingRate,slideTime,slidePoint,slideSeat,seesawTilt,jumpAt,rides,price,progress,cost,day};
})();

// ---------- сборка из простых деталей ----------
// Все детали одного материала склеиваются в одну сетку с цветом в вершинах: один вызов отрисовки.
// lite — для телефона: у труб и шаров меньше граней.
function funBatch(THREE,lite=false){
    const few=(n,min=3)=>lite?Math.max(min,Math.ceil(n*.6)):n;
    const pos=[],nor=[],uv=[],col=[],idx=[],c=new THREE.Color(),m=new THREE.Matrix4(),n3=new THREE.Matrix3(),v=new THREE.Vector3(),n=new THREE.Vector3();
    const e=new THREE.Euler(),q=new THREE.Quaternion(),s=new THREE.Vector3(1,1,1),p=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
    const api={
        // Готовая геометрия. Развёртка — по размеру в метрах: рисунок везде одного масштаба.
        geo(g,color,matrix){
            const P=g.attributes.position,N=g.attributes.normal,base=pos.length/3;
            c.set(color);n3.getNormalMatrix(matrix);
            for(let i=0;i<P.count;i++){
                v.fromBufferAttribute(P,i).applyMatrix4(matrix);n.fromBufferAttribute(N,i).applyMatrix3(n3).normalize();
                pos.push(v.x,v.y,v.z);nor.push(n.x,n.y,n.z);col.push(c.r,c.g,c.b);
                const ax=Math.abs(n.x),ay=Math.abs(n.y),az=Math.abs(n.z);
                if(ay>=ax&&ay>=az)uv.push(v.x*.7,v.z*.7);else if(ax>=az)uv.push(v.z*.7,v.y*.7);else uv.push(v.x*.7,v.y*.7);
            }
            if(g.index)for(let i=0;i<g.index.count;i++)idx.push(base+g.index.getX(i));
            else for(let i=0;i<P.count;i++)idx.push(base+i);
            g.dispose();return api;
        },
        put(g,color,x,y,z,rx=0,ry=0,rz=0){q.setFromEuler(e.set(rx,ry,rz,'YXZ'));return api.geo(g,color,m.compose(p.set(x,y,z),q,s));},
        box(w,h,d,color,x,y,z,rx=0,ry=0,rz=0){
            if(lite)return api.put(new THREE.BoxGeometry(w,h,d),color,x,y,z,rx,ry,rz);
            // Скруглённый вид без лишних граней: фаска по длинным рёбрам.
            const b=Math.min(w,h,d)*.16,shape=new THREE.Shape();
            const a=w/2-b,k=h/2-b;
            shape.moveTo(-a,-h/2);shape.lineTo(a,-h/2);shape.lineTo(w/2,-k);shape.lineTo(w/2,k);shape.lineTo(a,h/2);shape.lineTo(-a,h/2);shape.lineTo(-w/2,k);shape.lineTo(-w/2,-k);
            const g=new THREE.ExtrudeGeometry(shape,{depth:d,bevelEnabled:false});g.translate(0,0,-d/2);
            return api.put(g,color,x,y,z,rx,ry,rz);
        },
        // Труба между двумя точками.
        tube(a,b,r,color,sides=8,r2=r){
            const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),d=B.clone().sub(A),len=d.length();
            const g=new THREE.CylinderGeometry(r2,r,len,few(sides),1,r<.03);
            q.setFromUnitVectors(up,d.normalize());
            return api.geo(g,color,m.compose(A.add(B).multiplyScalar(.5),q,s));
        },
        bend(points,r,color,steps=12,sides=7,closed=false){
            const curve=new THREE.CatmullRomCurve3(points.map(a=>new THREE.Vector3(...a)),closed);
            return api.geo(new THREE.TubeGeometry(curve,few(steps,6),r,few(sides),closed),color,m.identity());
        },
        cyl(r0,r1,h,color,x,y,z,sides=24){return api.put(new THREE.CylinderGeometry(r1,r0,h,sides),color,x,y+h/2,z);},
        ball(r,color,x,y,z,seg=12){return api.put(new THREE.SphereGeometry(r,few(seg,7),Math.ceil(few(seg,7)*.7)),color,x,y,z);},
        get empty(){return !idx.length;},
        mesh(material){
            const g=new THREE.BufferGeometry();
            g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
            g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
            g.setIndex(idx);
            const o=new THREE.Mesh(g,material);o.castShadow=o.receiveShadow=true;return o;
        }
    };
    return api;
}
const FUN_COLORS={red:0x9e2b22,blue:0x24507f,yellow:0xd39a24,cream:0xe8dcc2,green:0x3a6b48,white:0xe9e7e0,dark:0x2c3034,gold:0xc79a3c,orange:0xc2601f,teal:0x2f7f82,steel:0x9aa1a5};

// Резные детали: четырёхугольники с кусками листа carousel.webp. uv — [слева, сверху, справа, снизу], доли листа.
function funCarving(THREE){
    const pos=[],uv=[],idx=[];
    return {
        // a,b — низ, c,d — верх. Снаружи круга угол растёт справа налево: a и c — правый край картинки.
        quad(a,b,c,d,[u0,v0,u1,v1]){const n=pos.length/3;pos.push(...a,...b,...c,...d);uv.push(u1,1-v1,u0,1-v1,u1,1-v0,u0,1-v0);idx.push(n,n+2,n+1,n+1,n+2,n+3);},
        mesh(material){
            const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
            g.setIndex(idx);g.computeVertexNormals();const o=new THREE.Mesh(g,material);o.castShadow=o.receiveShadow=true;return o;
        }
    };
}
// Кони одной картинкой: маска в прозрачности (tools/carousel/art.py) говорит, где масть, где золото и грива
// (как нарисовано), а где попона своего цвета. Масть — цвет экземпляра, попона — свойство tack.
function herdLook(m){
    m.onBeforeCompile=shader=>{
        shader.vertexShader='attribute vec3 tack;varying vec3 vTack;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvTack=tack;');
        shader.fragmentShader='varying vec3 vTack;\n'+shader.fragmentShader.replace('#include <color_fragment>',
            'float coat=diffuseColor.a*2.-1.;diffuseColor.rgb*=mix(vec3(1.),vColor,clamp(coat,0.,1.))*mix(vec3(1.),vTack,clamp(-coat,0.,1.));diffuseColor.a=1.;');
    };
    m.customProgramCacheKey=()=>'fun-herd';
    m.roughness=.38;return m;
}

// Вход у парка сам по себе на севере (−z); у участка r — куда смотрит фасад (r=π — на север), отсюда поправка.
function createFunPark(kit){
    const THREE=kit.THREE,F=funPark,C=FUN_COLORS,{at,TAU,smooth}=F,mobile=!!kit.mobile,lot={...kit.lot,r:(kit.lot.r??Math.PI)-Math.PI},ground=kit.ground;
    const G=new THREE.Group();G.name='fun-park';G.position.set(lot.x,0,lot.z);G.rotation.y=lot.r||0;kit.root.add(G);G.updateMatrixWorld(true);
    const cr=Math.cos(lot.r||0),sr=Math.sin(lot.r||0);
    const world=(x,z)=>({x:lot.x+x*cr+z*sr,z:lot.z-x*sr+z*cr});
    const high=(x,z)=>{const w=world(x,z);return ground(w.x,w.z);};
    const W=typeof WorldWeather!=='undefined'?WorldWeather:null,winter=!!W?.winter;
    let gone=false;
    // ---------- материалы ----------
    const texLoader=new THREE.TextureLoader(),pictures=[];
    const picture=path=>{let t;pictures.push(new Promise(done=>{t=texLoader.load(path,done,undefined,done);}));return t;};
    function tex(path){
        const t=picture(path);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=mobile?2:4;return t;
    }
    const snowy=m=>{W?.patchSnow?.(m);return m;};
    const wear=tex('city/fun/paint.webp'),plank=tex('city/fun/wood.webp');
    const paint=snowy(new THREE.MeshStandardMaterial({map:wear,vertexColors:true,roughness:.46,metalness:.08}));
    const roofPaint=snowy(new THREE.MeshStandardMaterial({map:wear,vertexColors:true,roughness:.7,metalness:0,side:THREE.DoubleSide}));
    const steel=new THREE.MeshStandardMaterial({map:wear,vertexColors:true,roughness:.33,metalness:.78});
    const wood=snowy(new THREE.MeshStandardMaterial({map:plank,vertexColors:true,roughness:.78}));
    // Вечером карусель и колесо подсвечены своими лампочками: краска сама чуть теплится (новых ламп нет).
    const warmth={value:0};
    function cosy(m,share){
        const own=m.onBeforeCompile,key=m.customProgramCacheKey;
        m.onBeforeCompile=function(shader,...a){
            own?.call(this,shader,...a);shader.uniforms.funWarmth=warmth;shader.uniforms.funShare={value:share};
            shader.fragmentShader='uniform float funWarmth,funShare;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',
                '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.74,.46)*funWarmth*funShare;');
        };
        m.customProgramCacheKey=function(){return (key?key.call(this):'')+'-fun-warm';};
        return m;
    }
    // Под крышей карусели снега не бывает: снежная шапка только у шатра и у колеса.
    const twin=(m,share,open=true)=>{const c=m.clone();c.userData={};c.onBeforeCompile=()=>{};delete c.customProgramCacheKey;return cosy(open?snowy(c):c,share);};
    const showPaint=twin(paint,.42,false),showRoof=twin(roofPaint,.5),showWood=twin(wood,.4,false),wheelPaint=twin(paint,.3);
    // Резьба карусели (tools/carousel/art.py): львы, золотые рамы с картинами, зеркала — один лист на всё.
    const relief=picture('city/fun/carousel-nor.webp');relief.anisotropy=mobile?2:4;
    const carved=cosy(new THREE.MeshStandardMaterial({map:tex('city/fun/carousel.webp'),normalMap:relief,roughness:.42,metalness:.1}),.6);
    // Лампочки: две очереди, чтобы вечером огоньки «бежали». Света не дают, только светятся сами.
    const bulbs=[0,1].map(()=>new THREE.MeshStandardMaterial({color:0xfff1d0,emissive:0xffb648,emissiveIntensity:.05,roughness:.35}));
    const obstacles=[];
    const solid=(x,z,o)=>{const w=world(x,z);obstacles.push({x:w.x,z:w.z,...o,...(o.hw?{rot:(o.rot||0)+(lot.r||0)}:{})});};

    // ---------- земля: плитка, резина, песок ----------
    // Покрытие ложится по рельефу. shape — радиус края в направлении a (звёздная фигура).
    function cover(x,z,shape,material,lift,scale,rings=5,seg=mobile?40:64){
        // Углы берём гуще у коротких сторон: у вытянутой дорожки иначе срезаются концы.
        const wide=shape.w||1,deep=shape.d||1,turn=i=>Math.atan2(Math.sin((i+.5)*TAU/seg)*deep,Math.cos((i+.5)*TAU/seg)*wide);
        const pos=[],uv=[],idx=[];
        const add=(px,pz)=>{pos.push(px,high(px,pz)+lift,pz);uv.push(px/scale,pz/scale);};
        add(x,z);
        for(let j=1;j<=rings;j++)for(let i=0;i<seg;i++){const a=turn(i),r=shape(a)*j/rings;add(x+Math.cos(a)*r,z+Math.sin(a)*r);}
        for(let i=0;i<seg;i++){
            const k=(i+1)%seg;idx.push(0,1+k,1+i);
            for(let j=0;j<rings-1;j++){const a=1+j*seg+i,b=1+j*seg+k,c=a+seg,d=b+seg;idx.push(a,b,c,b,d,c);}
        }
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        g.setIndex(idx);g.computeVertexNormals();
        const o=new THREE.Mesh(g,material);o.receiveShadow=true;G.add(o);return o;
    }
    const boxShape=(w,d,round=1.2)=>Object.assign(a=>{   // прямоугольник со скруглёнными углами
        const c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),n=2+9/round;
        return 1/Math.pow(Math.pow(c/(w/2),n)+Math.pow(s/(d/2),n),1/n);
    },{w,d});
    const flat=(o)=>{const m=new THREE.MeshStandardMaterial({roughness:.95,...o});W?.patchSnow?.(m);W?.liftOverSnow?.(m);return m;};
    const paving=flat({map:tex('city/paving-tile.webp')}),rubber=flat({map:tex('city/fun/rubber.webp'),color:0x9c4a3c}),
        rubber2=flat({map:tex('city/fun/rubber.webp'),color:0x44708e}),sand=flat({map:tex('city/fun/sand.webp')});
    cover(0,-4,boxShape(5,32,.8),paving,.03,1.6);
    cover(at.carousel.x,at.carousel.z,()=>6.9,paving,.034,1.6);
    cover(-6,at.carousel.z,boxShape(8,4,.8),paving,.032,1.6,3,24);
    cover(0,at.wheel.z-1,boxShape(13,9),paving,.036,1.6);
    cover(-11.5,8.5,boxShape(13,6),paving,.031,1.6,4);
    cover(4.5,-5,boxShape(6,4,.8),paving,.033,1.6,3,24);
    cover(14.5,-6,boxShape(18,19),rubber,.045,2.2);
    cover(at.swings.x,at.swings.z+.2,boxShape(5.6,5.8),rubber2,.055,2.2,4);
    cover(at.jump.x,at.jump.z,boxShape(3.4,6.4),rubber2,.056,2.2,4);
    cover(at.slide.x-4.1,at.slide.z,()=>1.5,rubber2,.057,2.2,3,24);

    const still=funBatch(THREE,mobile),stillWood=funBatch(THREE,mobile),stillSteel=funBatch(THREE,mobile);
    const lights=[[],[]];   // места лампочек (неподвижных)
    const light=(x,y,z)=>lights[(lights[0].length+lights[1].length)%2].push([x,y,z]);

    // ---------- карусель ----------
    const spin=new THREE.Group();spin.position.set(at.carousel.x,high(at.carousel.x,at.carousel.z)+.02,at.carousel.z);G.add(spin);
    const ringBulbs=[[],[]];let tent=null;
    {
        const p=funBatch(THREE,mobile),w=funBatch(THREE,mobile),r=funBatch(THREE,mobile),R=at.carousel.r,round=42;
        w.put(new THREE.CircleGeometry(R-.12,round),0xc9a888,0,.29,0,-Math.PI/2);
        p.cyl(R+.05,R+.05,.06,C.red,0,.02,0,round);
        p.cyl(1.32,1.2,.22,C.red,0,.28,0,8);p.cyl(1.2,1.42,.34,C.red,0,3.1,0,8);
        // Резной борт помоста (узор повторяется 14 раз) и восемь панелей тумбы: зеркало, картина, зеркало, картина.
        const base=funCarving(THREE),turn=(k,rad,y)=>[Math.cos(k*TAU)*rad,y,Math.sin(k*TAU)*rad];
        for(let i=0;i<round;i++){
            const k=i/round,q=(i+1)/round,u=(2-i%3)/3;
            base.quad(turn(k,R,.045),turn(q,R,.045),turn(k,R,.3),turn(q,R,.3),[u,.313,u+1/3,.374]);
            base.quad(turn(k,R,.3),turn(q,R,.3),turn(k,R-.15,.3),turn(q,R-.15,.3),[.27,.41,.28,.415]);
        }
        for(let i=0;i<8;i++){const k=i/8,q=(i+1)/8,u=(i%4)/4;base.quad(turn(k,1.12,.5),turn(q,1.12,.5),turn(k,1.12,3.1),turn(q,1.12,3.1),[u+.001,.376,u+.249,.999]);}
        // Шатёр: шестнадцать полос, волнистый край и золотой шар.
        const n=mobile?32:48,top=5.6,edge=3.95,out=R+.42;
        const strips=[];
        for(let i=0;i<n;i++){
            const a0=i*TAU/n,a1=(i+1)*TAU/n,color=Math.floor(i*16/n)%2?C.cream:C.red;
            const g=new THREE.BufferGeometry(),v=[];
            const pt=(k,a)=>{const rr=out*k,y=edge+(top-edge)*Math.pow(1-k,1.25);return [Math.cos(a)*rr,y,Math.sin(a)*rr];};
            const ks=[.04,.35,.7,1];
            for(let j=0;j<3;j++){const a=pt(ks[j],a0),b=pt(ks[j],a1),c=pt(ks[j+1],a0),d=pt(ks[j+1],a1);v.push(...a,...b,...c,...b,...d,...c);}
            const e0=pt(1,a0),e1=pt(1,a1),low=a=>edge-.41-.15*Math.abs(Math.sin(a*8)),mid=(a0+a1)/2,em=pt(1,mid);
            for(const [p,pa,q,qa] of [[e0,a0,em,mid],[em,mid,e1,a1]])v.push(...p,...q,p[0],low(pa),p[2],...q,q[0],low(qa),q[2],p[0],low(pa),p[2]);
            g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();strips.push([g,color]);
        }
        const id=new THREE.Matrix4();for(const [g,color] of strips)r.geo(g,color,id);
        r.ball(.2,C.gold,0,top+.12,0);r.tube([0,top+.2,0],[0,top+.95,0],.025,C.gold);
        r.put(new THREE.BoxGeometry(.5,.28,.012),C.blue,.27,top+.78,0);
        // Карниз: шестнадцать щитов со львами и картинами; изнутри — гладкие, кремовые. Прячется вместе с шатром.
        const crown=funCarving(THREE),low0=3.62,high0=4.38,parts=mobile?2:4;
        for(let i=0;i<16;i++)for(let j=0;j<parts;j++){
            const k=(i+j/parts)/16,q=(i+(j+1)/parts)/16,u=(i%2+1-(j+1)/parts)/2,v=i%4<2?0:.15625,o=out+.07,O=out+.16;
            crown.quad(turn(k,o,low0),turn(q,o,low0),turn(k,O,high0),turn(q,O,high0),[u,v+.0012,u+.5/parts,v+.155]);
            crown.quad(turn(q,o-.02,low0),turn(k,o-.02,low0),turn(q,O-.05,high0),turn(k,O-.05,high0),[.27,.45,.28,.455]);
            crown.quad(turn(k,O,high0),turn(q,O,high0),turn(k,O-.05,high0),turn(q,O-.05,high0),[u,.005,u+.5/parts,.009]);
        }
        const beam=low0-.02;
        p.bend(Array.from({length:12},(_,i)=>[Math.cos(i*TAU/12)*(out+.1),beam,Math.sin(i*TAU/12)*(out+.1)]),.045,C.gold,48,6,true);
        for(let i=0;i<16;i++){const a=i*TAU/16;p.tube([Math.cos(a)*1.2,3.5,Math.sin(a)*1.2],[Math.cos(a)*out,beam,Math.sin(a)*out],.03,C.cream,5);}
        for(let i=0;i<36;i++){const a=i*TAU/36;ringBulbs[i%2].push([Math.cos(a)*(out+.15),beam,Math.sin(a)*(out+.15)]);}
        for(let i=0;i<8;i++)for(let k=0;k<3;k++){const a=i*TAU/8;ringBulbs[(i+k)%2].push([Math.cos(a)*1.14,1+k*.95,Math.sin(a)*1.14]);}
        tent=new THREE.Group();tent.add(r.mesh(showRoof),crown.mesh(carved));
        spin.add(p.mesh(showPaint),w.mesh(showWood),base.mesh(carved),tent);
    }
    const bulbGeo=mobile?new THREE.IcosahedronGeometry(.05,0):new THREE.SphereGeometry(.045,6,5),dummy=new THREE.Object3D();
    if(mobile){const P=bulbGeo.attributes.position,N=bulbGeo.attributes.normal,n=new THREE.Vector3();for(let i=0;i<P.count;i++){n.fromBufferAttribute(P,i).normalize();N.setXYZ(i,n.x,n.y,n.z);}}   // гранёный шарик выглядит круглым
    function bulbSet(parent,sets){
        return sets.map((list,i)=>{
            const o=new THREE.InstancedMesh(bulbGeo,bulbs[i],Math.max(1,list.length));
            list.forEach(([x,y,z],k)=>{dummy.position.set(x,y,z);dummy.rotation.set(0,0,0);dummy.scale.setScalar(1);dummy.updateMatrix();o.setMatrixAt(k,dummy.matrix);});
            o.count=list.length;o.computeBoundingSphere();parent.add(o);return o;
        });
    }
    bulbSet(spin,ringBulbs);
    solid(at.carousel.x,at.carousel.z,{r:at.carousel.r+.05});
    // Витые латунные шесты — вместе с конём ходят вверх-вниз.
    const poleGeo=(()=>{
        const N=mobile?4:6,rows=mobile?17:42,pos=[],nor=[],col=[],idx=[],hot=new THREE.Color(0xf0bc5a),deep=new THREE.Color(0x7d5420),c=new THREE.Color();
        for(let i=0;i<=rows;i++)for(let j=0;j<N;j++){
            // Телефон: скрученный четырёхгранник, светлые и тёмные рёбра; ПК: два витка каната.
            const a=j*TAU/N+i*(mobile?TAU/8:TAU/12),ridge=Math.cos(2*j*TAU/N),rad=.027+(mobile?.002:.0045)*ridge;
            pos.push(Math.cos(a)*rad,3.3*i/rows,Math.sin(a)*rad);nor.push(Math.cos(a),0,Math.sin(a));c.copy(deep).lerp(hot,.5+.5*ridge);col.push(c.r,c.g,c.b);
            if(i){const k=i*N+j,q=i*N+(j+1)%N;idx.push(k-N,k,q-N,k,q,q-N);}
        }
        const g=new THREE.BufferGeometry();
        for(const [n,list,size] of [['position',pos,3],['normal',nor,3],['color',col,3],['uv',pos.flatMap((_,i)=>i%3?[]:[pos[i]*3,pos[i+1]*.7]),2]])g.setAttribute(n,new THREE.Float32BufferAttribute(list,size));
        g.setIndex(idx);return g;
    })();
    const poles=new THREE.InstancedMesh(poleGeo,showPaint,F.horses.length);poles.castShadow=true;poles.frustumCulled=false;spin.add(poles);
    F.horses.forEach((h,i)=>{dummy.position.set(Math.cos(h.a)*h.r,.28,Math.sin(h.a)*h.r);dummy.rotation.set(0,0,0);dummy.scale.setScalar(1);dummy.updateMatrix();poles.setMatrixAt(i,dummy.matrix);});
    // На телефоне едет только внешний круг коней.
    const herd=mobile?8:F.horses.length;poles.count=herd;
    let horseMesh=null;

    // ---------- колесо обозрения ----------
    const wheel=new THREE.Group(),wh=at.wheel,wy=high(wh.x,wh.z);wheel.position.set(wh.x,wy+wh.hub,wh.z);G.add(wheel);
    {
        const p=funBatch(THREE,mobile),s=funBatch(THREE,mobile),seg=mobile?40:64,ring=[[],[]];
        for(const z of [-.78,.78]){
            for(const [r,t] of [[wh.R,.062],[wh.R-1,.04]])p.put(new THREE.TorusGeometry(r,t,mobile?4:6,seg),C.white,0,0,z);
            for(let i=0;i<16;i++){
                const a=i*TAU/16,b=a+TAU/16;
                p.tube([Math.sin(a)*.4,-Math.cos(a)*.4,z*.8],[Math.sin(a)*wh.R,-Math.cos(a)*wh.R,z],.032,C.white,5);
                p.tube([Math.sin(a)*wh.R,-Math.cos(a)*wh.R,z],[Math.sin(b)*(wh.R-1),-Math.cos(b)*(wh.R-1),z],.018,C.white,4);
                p.tube([Math.sin(a)*(wh.R-1),-Math.cos(a)*(wh.R-1),z],[Math.sin(b)*wh.R,-Math.cos(b)*wh.R,z],.018,C.white,4);
            }
            for(let i=0;i<48;i++){const a=i*TAU/48;ring[i%2].push([Math.sin(a)*wh.R,-Math.cos(a)*wh.R,z*1.09]);}
            p.put(new THREE.CylinderGeometry(.62,.62,.1,20),C.red,0,0,z*.82,Math.PI/2);
        }
        s.put(new THREE.CylinderGeometry(.2,.2,2.9,14),C.steel,0,0,0,Math.PI/2);
        for(let k=0;k<wh.cabins;k++){const a=k*TAU/wh.cabins;s.tube([Math.sin(a)*wh.R,-Math.cos(a)*wh.R,-.8],[Math.sin(a)*wh.R,-Math.cos(a)*wh.R,.8],.035,C.steel,7);}
        wheel.add(p.mesh(wheelPaint),s.mesh(steel));bulbSet(wheel,ring);
        // Ноги буквой «А», растяжки, бетонные подушки.
        for(const z of [-1.45,1.45])for(const x of [-3.7,3.7]){
            still.tube([wh.x+x,wy,wh.z+z*1.5],[wh.x,wy+wh.hub+.15,wh.z+z*.9],.14,C.white,10,.1);
            still.box(.8,.24,.8,0x9c9a94,wh.x+x,wy+.1,wh.z+z*1.5);
            solid(wh.x+x,wh.z+z*1.5,{r:.42});
        }
        for(const z of [-1.45,1.45]){
            const k=.42,zz=wh.z+z*(1.5-.6*k);still.tube([wh.x-3.7*(1-k),wy+wh.hub*k,zz],[wh.x+3.7*(1-k),wy+wh.hub*k,zz],.07,C.white,7);
            still.ball(.26,C.red,wh.x,wy+wh.hub,wh.z+z*.98,14);
        }
        // Ограда, чтобы не подходить под кабинки: спереди широкий вход по середине.
        for(const [x0,x1,z] of [[-5.6,-1.5,-2.6],[1.5,5.6,-2.6]]){
            for(const y of [.55,.95])still.tube([wh.x+x0,wy+y,wh.z+z],[wh.x+x1,wy+y,wh.z+z],.026,C.blue,6);
            for(let i=0;i<=4;i++)still.tube([wh.x+x0+(x1-x0)*i/4,wy,wh.z+z],[wh.x+x0+(x1-x0)*i/4,wy+.98,wh.z+z],.032,C.blue,6);
            solid(wh.x+(x0+x1)/2,wh.z+z,{hw:Math.abs(x1-x0)/2,hd:.1});
        }
        solid(wh.x,wh.z,{hw:3.6,hd:1.5});
    }
    // Кабинки: лодочка со скамейками (цветная) и рама с зонтиком (белая).
    const cabinPaints=[C.red,C.yellow,C.blue,C.green,C.orange,C.teal,C.red,C.blue];
    const boats=[[[.02,-1.42],[.45,-1.42],[.7,-1.3],[.8,-1.02],[.83,-.72],[.8,-.72],[.76,-1.02],[.64,-1.22],[.02,-1.3]],
        [[.02,-.08],[.74,-.25],[.8,-.3],[.78,-.24],[.3,-.06],[.02,-.02]]].map(line=>{
        const b=funBatch(THREE,mobile);b.put(new THREE.LatheGeometry(line.map(([x,y])=>new THREE.Vector2(x,y)),mobile?14:24),0xffffff,0,0,0);
        const o=new THREE.InstancedMesh(b.mesh(showRoof).geometry,showRoof,wh.cabins);
        cabinPaints.forEach((c,i)=>o.setColorAt(i,new THREE.Color(c)));o.castShadow=o.receiveShadow=true;o.frustumCulled=false;G.add(o);return o;
    });
    const [tubs,hoods]=boats;
    const frames=(()=>{
        const b=funBatch(THREE,mobile);
        for(let i=0;i<4;i++){const a=(i+.5)*TAU/4;b.tube([Math.cos(a)*.77,-.74,Math.sin(a)*.77],[Math.cos(a)*.7,-.2,Math.sin(a)*.7],.02,C.white,6);}
        b.tube([0,-.05,0],[0,-1.3,0],.03,C.white,7);
        for(const s of [-1,1])b.box(.34,.05,1,C.cream,s*.5,-.98,0);
        b.put(new THREE.TorusGeometry(.16,.018,5,16),C.white,0,-.72,0,Math.PI/2);
        const o=new THREE.InstancedMesh(b.mesh(paint).geometry,paint,wh.cabins);o.castShadow=true;o.frustumCulled=false;G.add(o);return o;
    })();

    // ---------- качели ----------
    const sw=at.swings,sy=high(sw.x,sw.z),swingSeats=[];
    {
        const h=sw.beam;
        still.tube([sw.x-2.1,sy+h,sw.z],[sw.x+2.1,sy+h,sw.z],.055,C.blue,10);
        for(const s of [-1,1]){
            for(const z of [-1.1,1.1]){still.tube([sw.x+s*2.25,sy,sw.z+z],[sw.x+s*1.95,sy+h+.02,sw.z],.05,C.yellow,9);solid(sw.x+s*2.25,sw.z+z,{r:.12});}
            still.tube([sw.x+s*2.16,sy+.75,sw.z-.77],[sw.x+s*2.16,sy+.75,sw.z+.77],.032,C.yellow,7);
            still.ball(.085,C.blue,sw.x+s*2.1,sy+h,sw.z,10);
        }
        for(const x of sw.seats){
            const g=new THREE.Group();g.position.set(sw.x+x,sy+h-.05,sw.z);G.add(g);
            const c=funBatch(THREE,mobile),d=funBatch(THREE,mobile);
            for(const s of [-1,1])c.tube([s*.24,0,0],[s*.24,-sw.L,0],.011,C.steel,4);
            for(const s of [-1,1])if(!mobile)for(let i=0;i<14;i++)c.put(new THREE.TorusGeometry(.019,.006,3,6),C.steel,s*.24,-.07-i*sw.L/14,0,0,i%2*Math.PI/2);
            // Сиденье — гибкая резина, прогибается посередине.
            for(let i=0;i<5;i++){const u=(i-2)/2;d.box(.13,.03,.2,C.dark,u*.21,-sw.L-.035+.035*u*u,0,0,0,u*.28);}
            g.add(c.mesh(steel),d.mesh(paint));
            swingSeats.push({g,x,A:0,want:0,t:x*3,rider:null});
        }
    }

    // ---------- горка с домиком ----------
    const sl=at.slide,ly=high(sl.x,sl.z);
    {
        const X=x=>sl.x+x,d=sl.deck;
        for(const x of [-.6,.6])for(const z of [-.6,.6]){stillWood.box(.11,d+1.75,.11,0xd9b48c,X(x),ly+(d+1.75)/2,sl.z+z);solid(X(x),sl.z+z,{r:.1});}
        stillWood.box(1.3,.07,1.3,0xe0bd96,X(0),ly+d-.035,sl.z);
        for(const z of [-.6,.6])for(let i=0;i<6;i++)still.box(.17,.72,.03,i%2?C.yellow:C.red,X(-.46+i*.185),ly+d+.45,sl.z+z);
        for(const z of [-.6,.6])stillWood.box(1.2,.06,.07,0xd9b48c,X(0),ly+d+.84,sl.z+z);
        // Двускатная крыша из досок.
        for(const s of [-1,1])for(let i=0;i<5;i++)still.box(1.62,.03,.235,i%2?C.green:0x437a52,X(0),ly+d+2.14-i*.11,sl.z+s*(.1+i*.19),s*.52);
        for(const x of [-.6,.6])stillWood.put(new THREE.CylinderGeometry(.02,.62,.44,3),0xe0bd96,X(x),ly+d+1.9,sl.z,0,Math.PI/2);
        // Лестница с перилами.
        for(let i=1;i<=6;i++)stillWood.box(.2,.045,.86,0xe0bd96,X(2.05-1.35*i/7),ly+d*i/7*1.12*.93,sl.z);
        for(const z of [-.47,.47]){
            still.tube([X(2.15),ly,sl.z+z],[X(.66),ly+d,sl.z+z],.035,C.blue,7);
            still.bend([[X(2.12),ly+.1,sl.z+z],[X(2.1),ly+.85,sl.z+z],[X(1.4),ly+1.5,sl.z+z],[X(.66),ly+d+.84,sl.z+z]],.024,C.blue,12,6);
        }
        // Лоток: полированная сталь с жёлтыми бортами.
        const n=22,g=new THREE.BufferGeometry(),v=[],ix=[];
        for(let i=0;i<=n;i++){const p=F.slidePoint(i/n);for(const z of [-.3,0,.3])v.push(X(p.x),ly+p.y-.02+(z?.02:0),sl.z+z);}
        for(let i=0;i<n;i++)for(let k=0;k<2;k++){const a=i*3+k;ix.push(a,a+1,a+3,a+1,a+4,a+3);}
        g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setIndex(ix);g.computeVertexNormals();
        if(g.attributes.normal.getY(4)<0){for(let i=0;i<ix.length;i+=3)[ix[i],ix[i+1]]=[ix[i+1],ix[i]];g.setIndex(ix);g.computeVertexNormals();}
        stillSteel.geo(g,0xd4dadd,new THREE.Matrix4());
        for(const z of [-.32,.32]){
            const line=h=>Array.from({length:12},(_,i)=>{const p=F.slidePoint(i/11);return [X(p.x),ly+p.y+h,sl.z+z];});
            still.bend(line(.2),.034,C.yellow,24,7);still.bend(line(.09),.05,C.yellow,24,5);
        }
        for(const s of [.45,.82]){const p=F.slidePoint(s);for(const z of [-.3,.3])still.tube([X(p.x),ly,sl.z+z*1.4],[X(p.x),ly+p.y,sl.z+z],.03,C.blue,6);}
        solid(X(-2.6),sl.z,{hw:1.9,hd:.36});solid(X(1.35),sl.z,{hw:.5,hd:.5});
    }

    // ---------- качалка ----------
    const ss=at.seesaw,ey=high(ss.x,ss.z),seesaw=new THREE.Group();seesaw.position.set(ss.x,ey+ss.hub,ss.z);G.add(seesaw);
    {
        const b=funBatch(THREE,mobile);
        b.box(ss.half*2+.5,.09,.16,C.red,0,.02,0);
        for(const s of [-1,1]){
            b.box(.34,.05,.27,C.yellow,s*ss.half,.09,0);
            b.bend([[s*(ss.half-.4),.06,-.17],[s*(ss.half-.37),.36,-.15],[s*(ss.half-.37),.36,.15],[s*(ss.half-.4),.06,.17]],.018,C.dark,12,6);
        }
        seesaw.add(b.mesh(paint));
        for(const z of [-.2,.2])for(const x of [-.32,.32])still.tube([ss.x+x,ey,ss.z+z*1.5],[ss.x,ey+ss.hub,ss.z+z],.035,C.blue,7);
        still.tube([ss.x,ey+ss.hub,ss.z-.24],[ss.x,ey+ss.hub,ss.z+.24],.045,C.blue,9);
        for(const s of [-1,1])still.put(new THREE.TorusGeometry(.17,.07,7,14),C.dark,ss.x+s*(ss.half+.12),ey+.02,ss.z);   // старая шина смягчает удар
        solid(ss.x,ss.z,{hw:ss.half+.2,hd:.2});
    }

    // ---------- батуты ----------
    const mats=[-1.45,1.45].map(z=>{
        const x=at.jump.x,zz=at.jump.z+z,y=high(x,zz);
        for(const s of [-1,1]){still.box(2.3,.2,.3,C.blue,x,y+.12,zz+s*1);still.box(.3,.2,2.3,C.blue,x+s*1,y+.12,zz);}
        for(let i=0;i<8;i++)for(const s of [-1,1]){stillSteel.tube([x-.8+i*.229,y+.2,zz+s*.84],[x-.8+i*.229,y+.2,zz+s*.72],.012,C.steel,4);stillSteel.tube([x+s*.84,y+.2,zz-.8+i*.229],[x+s*.72,y+.2,zz-.8+i*.229],.012,C.steel,4);}
        const g=new THREE.PlaneGeometry(1.5,1.5,8,8);g.rotateX(-Math.PI/2);
        const o=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:0x23262a,roughness:.85}));o.position.set(x,y+.2,zz);o.receiveShadow=true;G.add(o);
        return {o,x,z:zz,y:y+.2,sag:0};
    });
    function sagMat(m,depth){
        if(Math.abs(depth-m.sag)<.002)return;m.sag=depth;
        const P=m.o.geometry.attributes.position;
        for(let i=0;i<P.count;i++){const k=Math.max(0,1-Math.abs(P.getX(i))/.75)*Math.max(0,1-Math.abs(P.getZ(i))/.75);P.setY(i,-depth*Math.sqrt(k));}
        P.needsUpdate=true;
    }

    // ---------- песочница ----------
    {
        const q=at.sand,y=high(q.x,q.z);
        cover(q.x,q.z,boxShape(q.w,q.d,.4),sand,.09,2,4,32);
        for(const s of [-1,1]){
            stillWood.box(q.w+.3,.24,.2,0xcfa578,q.x,y+.12,q.z+s*q.d/2);stillWood.box(.2,.24,q.d+.3,0xcfa578,q.x+s*q.w/2,y+.12,q.z);
            solid(q.x,q.z+s*q.d/2,{hw:q.w/2,hd:.1});
        }
        solid(q.x+q.w/2,q.z,{hw:.1,hd:q.d/2});
        // Куличики, ведёрко и совок.
        const heap=new THREE.Mesh(new THREE.SphereGeometry(.55,14,6,0,TAU,0,Math.PI/2),sand);heap.scale.set(1.3,.55,1);heap.position.set(q.x+1.2,y+.07,q.z-.8);heap.castShadow=heap.receiveShadow=true;G.add(heap);
        for(const [x,z] of [[-.9,.4],[-.55,.62],[-1.2,.72]])still.put(new THREE.CylinderGeometry(.075,.11,.14,10),0xb79a62,q.x+x,y+.16,q.z+z);
        still.put(new THREE.CylinderGeometry(.13,.095,.2,14,1,false),C.red,q.x-.2,y+.19,q.z+.2);
        still.box(.1,.012,.14,C.blue,q.x+.25,y+.12,q.z+.5,0,.6);still.tube([q.x+.28,y+.12,q.z+.56],[q.x+.42,y+.15,q.z+.76],.014,C.blue,6);
    }

    // ---------- ворота, ограда, фонари, гирлянды ----------
    const hw=lot.w/2-.6,hd=lot.d/2-.6;
    {
        const gx=3,z=-hd;
        for(const s of [-1,1]){
            const y=high(s*gx,z);
            still.box(.62,.5,.62,0xb9b3a6,s*gx,y+.25,z);still.box(.4,3.5,.4,C.cream,s*gx,y+2.1,z);still.box(.56,.14,.56,C.gold,s*gx,y+3.9,z);still.ball(.22,C.red,s*gx,y+4.16,z,14);
            for(let k=0;k<5;k++)light(s*gx+s*.0,y+.9+k*.6,z-.22);
            solid(s*gx,z,{hw:.32,hd:.32});
        }
        const y=high(0,z),arc=h=>Array.from({length:9},(_,i)=>{const u=i/4-1;return [u*gx,y+h+1.15*(1-u*u),z];});
        still.bend(arc(3.5),.07,C.red,24,8);still.bend(arc(3.05),.05,C.red,24,8);
        for(let i=1;i<12;i++){const u=i/6-1,b=y+3.05+1.15*(1-u*u);still.tube([u*gx,b,z],[u*gx,b+.45,z],.02,C.gold,5);light(u*gx,b+.52,z-.06);}
        // Вывеска без слов: колесо обозрения и карусельный конь видны издалека сами.
        const sign=new THREE.Mesh(new THREE.CircleGeometry(.62,32),new THREE.MeshStandardMaterial({map:signTexture(),roughness:.6,side:THREE.DoubleSide}));
        sign.position.set(0,y+4.42,z-.09);sign.rotation.y=Math.PI;G.add(sign);
        still.put(new THREE.TorusGeometry(.64,.05,7,32),C.gold,0,y+4.42,z);
        still.put(new THREE.CylinderGeometry(.62,.62,.05,32),C.cream,0,y+4.42,z-.03,Math.PI/2);
        // Низкая кованая ограда по краю, проход 6 м на севере.
        const posts=[],line=(x0,z0,x1,z1)=>{
            const len=Math.hypot(x1-x0,z1-z0),n=Math.max(1,Math.round(len/2.4));
            for(let i=0;i<n;i++)posts.push([x0+(x1-x0)*(i+.5)/n,z0+(z1-z0)*(i+.5)/n,Math.atan2(-(z1-z0),x1-x0),len/n]);
            solid((x0+x1)/2,(z0+z1)/2,{hw:Math.abs(x1-x0)/2+.05,hd:Math.abs(z1-z0)/2+.05});
        };
        line(-hw,z,-gx-.3,z);line(gx+.3,z,hw,z);line(hw,-hd,hw,hd);line(hw,hd,-hw,hd);line(-hw,hd,-hw,-hd);
        const f=funBatch(THREE,mobile);
        for(const h of [.2,.8])f.box(2.4,.035,.03,0x2f4a3b,0,h,0);
        for(let i=0;i<9;i+=mobile?2:1)f.tube([-1.2+i*.3,.1,0],[-1.2+i*.3,i%4?.92:1.02,0],i%4?.012:.026,0x2f4a3b,4);
        const fence=new THREE.InstancedMesh(f.mesh(paint).geometry,paint,posts.length);
        posts.forEach(([x,zz,r,len],i)=>{dummy.position.set(x,high(x,zz),zz);dummy.rotation.set(0,r,0);dummy.scale.set(len/2.4,1,1);dummy.updateMatrix();fence.setMatrixAt(i,dummy.matrix);});
        dummy.scale.setScalar(1);fence.receiveShadow=true;fence.castShadow=!mobile;fence.computeBoundingSphere();G.add(fence);
        // Гирлянды лампочек от столбика к столбику вдоль главной дорожки.
        const masts=[[-3.1,-13],[3.1,-13],[-3.1,-6.8],[3.1,-6.8],[-3.1,-.6],[3.1,-.6],[-3.1,5],[3.1,5]];
        for(const [x,zz] of masts){const y0=high(x,zz);still.tube([x,y0,zz],[x,y0+3.5,zz],.05,C.dark,8,.036);still.cyl(.11,.07,.22,C.dark,x,y0,zz,10);still.ball(.07,C.gold,x,y0+3.53,zz,8);solid(x,zz,{r:.12});}
        const span=(a,b)=>{
            const ya=high(...a)+3.42,yb=high(...b)+3.42,p=[];
            for(let i=0;i<=8;i++){const u=i/8;p.push([a[0]+(b[0]-a[0])*u,ya+(yb-ya)*u-.62*4*u*(1-u),a[1]+(b[1]-a[1])*u]);}
            still.bend(p,.009,C.dark,10,3);
            for(let i=1;i<12;i++){const u=i/12;light(a[0]+(b[0]-a[0])*u,ya+(yb-ya)*u-.62*4*u*(1-u)-.05,a[1]+(b[1]-a[1])*u);}
        };
        for(const i of [0,2,4])for(const k of [0,1])span(masts[i+k],masts[i+k+2]);
        for(const i of [0,2,4,6])span(masts[i],masts[i+1]);
    }
    bulbSet(G,lights);
    function signTexture(){
        const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
        if(!g)return null;
        g.fillStyle='#efe6d0';g.fillRect(0,0,256,256);
        g.strokeStyle='#9e2b22';g.lineWidth=9;g.beginPath();g.arc(128,116,70,0,7);g.stroke();
        g.lineWidth=5;for(let i=0;i<8;i++){const a=i*Math.PI/4;g.beginPath();g.moveTo(128,116);g.lineTo(128+Math.cos(a)*70,116+Math.sin(a)*70);g.stroke();}
        g.lineWidth=9;g.beginPath();g.moveTo(84,226);g.lineTo(128,116);g.lineTo(172,226);g.moveTo(70,226);g.lineTo(186,226);g.stroke();
        ['#24507f','#d39a24','#3a6b48','#c2601f','#24507f','#d39a24','#3a6b48','#c2601f'].forEach((f,i)=>{const a=i*Math.PI/4;g.fillStyle=f;g.beginPath();g.arc(128+Math.cos(a)*70,122+Math.sin(a)*70,15,0,7);g.fill();});
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
    }

    // ---------- шарики у тележки ----------
    const balloons=(()=>{
        const g=new THREE.LatheGeometry([[0,-.2],[.03,-.17],[.09,-.1],[.135,0],[.14,.06],[.11,.14],[.06,.18],[0,.19]].map(a=>new THREE.Vector2(...a)),mobile?9:14);
        const o=new THREE.InstancedMesh(g,new THREE.MeshStandardMaterial({roughness:.22,metalness:.05}),9);
        const colors=[0xb3262a,0xd9a01e,0x2a62a8,0x3f8a4f,0xc65a86,0xd9681f,0x7650a0,0xb3262a,0x2a62a8];
        colors.forEach((c,i)=>o.setColorAt(i,new THREE.Color(c)));o.castShadow=true;o.frustumCulled=false;G.add(o);
        const s=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(54),3)),new THREE.LineBasicMaterial({color:0xd8d8d8}));
        s.frustumCulled=false;G.add(s);
        return {o,s,colors,x:at.cart.x+1.15,z:at.cart.z+.55,y:high(at.cart.x,at.cart.z)};
    })();
    function sway(t){
        const b=balloons,P=b.s.geometry.attributes.position;
        for(let i=0;i<9;i++){
            const a=i*2.4,r=.13+.055*i%.32,x=b.x+Math.cos(a)*r+.05*Math.sin(t*1.1+i),z=b.z+Math.sin(a)*r+.05*Math.cos(t*.9+i*2),y=b.y+1.95+(i%4)*.2+.02*Math.sin(t*1.7+i);
            dummy.position.set(x,y,z);dummy.rotation.set(.08*Math.sin(t+i),0,.1*Math.cos(t*.8+i));dummy.scale.setScalar(1);dummy.updateMatrix();b.o.setMatrixAt(i,dummy.matrix);
            P.setXYZ(i*2,x,y-.2,z);P.setXYZ(i*2+1,b.x,b.y+.95,b.z);
        }
        b.o.instanceMatrix.needsUpdate=true;P.needsUpdate=true;
    }

    // ---------- модели Poly Haven ----------
    const loadModel=path=>new Promise((ok,no)=>new THREE.GLTFLoader().load(path,g=>ok(g.scene),undefined,no));
    // Модели рисуются «пачками» (InstancedMesh) — у пачки своя программа, не та, что у самой
    // модели. Раньше готовилась модель, а пачки ставились сразу и собирались в кадре, где
    // парк впервые виден (стенд 22.12: лошадки, сёдла, стёкла фонарей). Теперь пачки
    // ставятся спрятанными, готовятся (gpu-warm.js) и только потом показываются.
    const hidden=parent=>{const h=new THREE.Group();h.visible=false;parent.add(h);return h;};
    const ready=(o,add)=>{
        if(gone)return;
        const holders=[];add(parent=>{const h=hidden(parent);holders.push(h);return h;});
        return Promise.all(holders.map(h=>Promise.resolve(globalThis.prepareForScreen?.(h)).catch(()=>{})))
            .then(()=>{for(const h of holders)h.visible=true;});
    };
    function many(source,list,shadow=true,lift=.03,into=G){
        source.updateMatrixWorld(true);
        source.traverse(m=>{
            if(!m.isMesh)return;
            snowy(m.material);
            const o=new THREE.InstancedMesh(m.geometry,m.material,list.length),local=m.matrixWorld;
            list.forEach(([x,z,r=0,s=1],i)=>{dummy.position.set(x,high(x,z)+lift,z);dummy.rotation.set(0,r,0);dummy.scale.setScalar(s);dummy.updateMatrix();o.setMatrixAt(i,new THREE.Matrix4().multiplyMatrices(dummy.matrix,local));});
            dummy.scale.setScalar(1);o.castShadow=shadow;o.receiveShadow=true;o.computeBoundingSphere();into.add(o);
        });
    }
    loadModel('city/fun/models.glb?v=3').then(scene=>{
        if(gone)return;
        return ready(scene,hold=>{
            const ride=hold(spin),stand=hold(G);
            const get=n=>{const o=scene.getObjectByName(n);return o.isMesh?o:o.children[0];};
            const horse=get(mobile?'horseLite':'horse');cosy(herdLook(horse.material),.38);
            horseMesh=new THREE.InstancedMesh(horse.geometry,horse.material,F.horses.length);
            const tint=[0xffffff,0xb98a5e,0xe9dcc6,0x8a5a3c,0xffffff,0xc9b8a4,0x6e4a36,0xf3e6d2,0xd9b48c,0xffffff,0x9a6a48,0xe9dcc6];
            tint.forEach((c,i)=>horseMesh.setColorAt(i,new THREE.Color(c)));horseMesh.castShadow=horseMesh.receiveShadow=true;horseMesh.frustumCulled=false;horseMesh.count=herd;ride.add(horseMesh);
            const cloth=F.horses.flatMap((_,i)=>new THREE.Color([0xa3231c,0x1f4f96,0x1f6b45,0x6b2a78][i%4]).toArray());
            horse.geometry.setAttribute('tack',new THREE.InstancedBufferAttribute(new Float32Array(cloth),3));
            const c=at.cart;
            for(const n of ['cart','goods']){const m=get(n);many(m,[[c.x,c.z,Math.PI*.5]],true,.03,stand);}
            for(const n of ['tableLegs','tableTop'])many(get(n),[[at.table.x,at.table.z,.2],[at.table2.x,at.table2.z,-.5]],true,.03,stand);
        });
    }).catch(e=>console.warn('fun-park models',e));
    solid(at.cart.x,at.cart.z,{hw:.75,hd:1.2});for(const t of [at.table,at.table2])solid(t.x,t.z,{r:.95});
    const soil=funBatch(THREE,mobile),benches=[[-7.4,.6,Math.PI*.8],[-7.6,-9,Math.PI*.2],[3.9,-10,-Math.PI/2],[3.9,1.8,-Math.PI/2],[12.6,-15.6,0],[19.6,-15.6,0],[23,3.6,-Math.PI/2],[10.2,6.6,Math.PI/2],[-5.6,9.6,Math.PI/2]];
    const lamps=[[-22.5,-17.5,0],[-22.5,2,0],[-21,16.5,0],[23,-17.8,0],[23,7.5,0],[8,17,0],[-8,17,0],[5.2,-17.6,0]];
    // Земля в вазонах; летом в них цветёт чистотел, зимой лежит снег.
    const planters=[[-4.6,-18.6,0],[4.6,-18.6,0],[-4.6,-7.6,Math.PI/2],[-4.6,-.4,Math.PI/2],[-7,6,0],[7.4,8.6,0]].slice(0,mobile?2:6);
    for(const [x,z,r] of planters)soil.box(.88,.05,.36,0x4a3524,x,high(x,z)+.39,z,0,r);
    G.add(soil.mesh(snowy(new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}))));
    if(!winter)loadModel('city/fun/flowers.glb').then(s=>{
        s.traverse(m=>{if(m.isMesh)Object.assign(m.material,{transparent:false,depthWrite:true,alphaTest:.42,side:THREE.DoubleSide});});
        return ready(s,hold=>many(s,planters.flatMap(([x,z,r],k)=>[-.24,.2].map((d,i)=>[x+Math.cos(r)*d,z-Math.sin(r)*d,k*1.3+i*2,2.5])),false,.4,hold(G)));}).catch(e=>console.warn('fun-park flowers',e));
    if(mobile)lamps.splice(4,3);
    const props=[['furniture/painted_wooden_bench/painted_wooden_bench.glb',benches,o=>({hw:.6,hd:.28,rot:o[2]})],
        ['city/street-lamp.glb',lamps,()=>({r:.18})],
        ['city/bin.glb',[[-7.6,-12.2,0],[4,-1.2,0],[-6.6,13.2,0]],()=>({r:.32})],
        ['city/planter.glb',planters,o=>({hw:.48,hd:.24,rot:o[2]})]];
    for(const [path,all,shape] of props){
        // На телефоне лавочек и вазонов и фонарей меньше: они самые «тяжёлые» из мелочей.
        const list=mobile&&/bench/.test(path)?all.slice(0,4):all;
        if(mobile&&/planter/.test(path)){for(const [x,z,r] of list){stillWood.box(.97,.4,.42,0xb08a62,x,high(x,z)+.2,z,0,r);solid(x,z,shape([x,z,r]));}continue;}
        for(const o of list)solid(o[0],o[1],shape(o));
        loadModel(path).then(s=>ready(s,hold=>many(s,list,!mobile,.03,hold(G)))).catch(e=>console.warn('fun-park',path,e));
    }
    G.add(still.mesh(paint),stillWood.mesh(wood),stillSteel.mesh(steel));
    // Стёкла фонарей светятся вечером вместе с лампочками.
    const lampGlow=bulbSet(G,[lamps.map(([x,z])=>[x,high(x,z)+3.3,z])])[0];lampGlow.material=bulbs[0].clone();
    lampGlow.geometry=new THREE.SphereGeometry(.1,8,6);
    // Ореол у фонарей и тёплые пятна света на земле — рисунок, а не лампы.
    const haze=(()=>{
        const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');
        if(g){const q=g.createRadialGradient(64,64,0,64,64,64);for(const [k,a] of [[0,1],[.12,.62],[.35,.26],[.65,.07],[1,0]])q.addColorStop(k,`rgba(255,255,255,${a})`);g.fillStyle=q;g.fillRect(0,0,128,128);}
        const t=new THREE.CanvasTexture(c),look={map:t,color:0xffc27a,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,fog:false};
        // Фонари освещают землю и людей сами (night-lamps.js), здесь — только пятна от аттракционов.
        G.userData.nightLamps=lamps.map(([x,z])=>{const w=world(x,z);return {...w,head:{...w,y:3.3},ownHalo:true};});
        const spots=[[at.carousel.x,at.carousel.z,10.5],[0,-hd,5],[0,at.wheel.z,8],[at.cart.x,at.cart.z,3.6],...[-10,-3.7,2.2].map(z=>[0,z,5])];
        const flatGeo=new THREE.PlaneGeometry(2,2);flatGeo.rotateX(-Math.PI/2);
        const pools=new THREE.InstancedMesh(flatGeo,new THREE.MeshBasicMaterial(look),spots.length);
        spots.forEach(([x,z,r],i)=>{dummy.position.set(x,high(x,z)+.09,z);dummy.rotation.set(0,0,0);dummy.scale.set(r,1,r);dummy.updateMatrix();pools.setMatrixAt(i,dummy.matrix);});
        dummy.scale.setScalar(1);pools.computeBoundingSphere();
        const p=new THREE.BufferGeometry();p.setAttribute('position',new THREE.Float32BufferAttribute(lamps.flatMap(([x,z])=>[x,high(x,z)+3.3,z]),3));
        const halos=new THREE.Points(p,new THREE.PointsMaterial({...look,size:2.6}));halos.raycast=()=>{};pools.raycast=()=>{};
        for(const o of [pools,halos]){o.visible=false;o.renderOrder=3;G.add(o);}
        return {set(k){warmth.value=k;pools.material.opacity=k*.34;halos.material.opacity=k*.8;pools.visible=halos.visible=k>.01;}};
    })();

    return finishFunPark(kit,{G,world,high,lot,mobile,winter,spin,tent,wheel,wy,tubs,hoods,frames,swingSeats,sy,seesaw,ey,mats,sagMat,ly,bulbs,lampGlow,haze,balloons,sway,obstacles,solid,
        get horse(){return horseMesh;},poles,dummy,ready:Promise.all(pictures),isGone:()=>gone,end(){gone=true;}});
}

// ---------- жизнь парка: движение, катание героя, дети и взрослые, значки, музыка ----------
function finishFunPark(kit,park){
    const THREE=kit.THREE,F=funPark,{at,TAU,smooth}=F,{G,world,high,mobile,winter,dummy}=park;
    const v=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),quat=()=>new THREE.Quaternion(),UP=v(0,1,0);
    const S={time:0,angle:0,omega:0,turn:.12,roll:0,see:0,hop:0};
    let heroAt=null;   // где герой: шатёр прозрачен, когда он у карусели
    const flip=quat().setFromAxisAngle(UP,Math.PI);
    const P=v(),Q=quat(),A=v(),B=v(),D=v(),fwd=v(),side=v(),top=v();
    // Место для седока: предмет-якорь на движущейся части. Седок смотрит в его +Z.
    const anchor=(parent,x,y,z,yaw=0)=>{const o=new THREE.Object3D();o.position.set(x,y,z);o.rotation.y=yaw;parent.add(o);return o;};
    const horseAnchors=F.horses.map(()=>anchor(park.spin,0,0,0));
    const cabinAnchors=Array.from({length:at.wheel.cabins},()=>anchor(G,0,0,0));
    const swingAnchors=park.swingSeats.map(s=>anchor(s.g,0,-at.swings.L-.01,0));
    const seesawAnchors=[-1,1].map(s=>anchor(park.seesaw,s*at.seesaw.half,.115,0,-s*Math.PI/2));
    const free=anchor(G,0,0,0);   // горка и батут: место считается по времени

    // ---------- посадка ----------
    const tall=a=>a.funHeight||a.height||1.7;
    // hold: точки для рук {l,r,axis}; feet: сдвиг ступней от сиденья {side,down,front}.
    function seat(actor,spot,dt,{hold=null,feet=null,clip='sit',lift=.1,weight=1}={}){
        const body=actor.body,j=actor.joints,k=tall(actor)/1.76;
        spot.updateWorldMatrix(true,false);spot.matrixWorld.decompose(P,Q,D);
        actor.play(clip,24,dt,undefined,true);
        body.rotation.order='YXZ';body.quaternion.copy(Q).multiply(flip);body.position.copy(P);body.updateMatrixWorld(true);
        if(!j.thighl||!j.thighr)return;
        top.set(0,1,0).applyQuaternion(Q);fwd.set(0,0,1).applyQuaternion(Q);side.set(-1,0,0).applyQuaternion(Q);   // side — правая рука седока
        j.thighl.getWorldPosition(A);j.thighr.getWorldPosition(B);
        body.position.add(P).addScaledVector(top,lift*k).sub(A.add(B).multiplyScalar(.5));body.updateMatrixWorld(true);
        if(weight<=0)return;
        if(feet&&typeof fitLimb==='function')for(const [name,s] of [['l',-1],['r',1]]){
            const foot=j['foot'+name];if(!foot||!j['shin'+name])continue;
            A.copy(P).addScaledVector(side,s*feet.side*k).addScaledVector(top,-feet.down*k).addScaledVector(fwd,feet.front*k);
            A.sub(foot.getWorldPosition(B)).multiplyScalar(weight);
            fitLimb(j['thigh'+name],j['shin'+name],foot,A,B.copy(fwd).addScaledVector(side,s*(feet.spread||.15)));
        }
        if(hold&&actor.grip)for(const [name,s] of [['l',-1],['r',1]]){
            const h=hold[name];if(!h)continue;
            A.copy(P).addScaledVector(side,h[0]*k).addScaledVector(top,h[1]*k).addScaledVector(fwd,h[2]*k);
            // Для верёвок и шеста — точное место в метрах, рост тут ни при чём.
            if(hold.exact)A.copy(P).addScaledVector(side,h[0]).addScaledVector(top,h[1]*k).addScaledVector(fwd,h[2]);
            const grip=actor.grip[name];
            B.copy(hold.bar?side:top);
            grip.reach(A,B,D.copy(fwd).addScaledVector(side,-s*.5).normalize(),top.clone().multiplyScalar(-1).addScaledVector(side,s*.5),weight);
            grip.close(weight);
        }
    }
    const pose={
        horse:{hold:{exact:true,l:[-.03,.34,.17],r:[.03,.47,.17]},feet:{side:.27,down:.5,front:.12,spread:.7},lift:.07},
        cabin:{feet:{side:.1,down:.36,front:.3}},
        swing:t=>({hold:{exact:true,l:[-.24,.42,.02],r:[.24,.42,.02]},feet:{side:.09,down:.34-.2*Math.max(0,t),front:.42+.18*t}}),
        seesaw:t=>({hold:{bar:true,l:[-.13,.23,.34],r:[.13,.23,.34]},feet:{side:.2,down:.44-.05*t,front:.24}}),
        slide:{feet:{side:.11,down:-.02,front:.8},lift:.08}
    };

    // ---------- катание героя ----------
    let run=null;   // {ride,stage,t,k,from,yaw,exit,…}
    const acts=()=>globalThis.objectActs,hero=()=>globalThis.walkResident;
    const local={
        carousel:{x:at.carousel.x+5.5,z:at.carousel.z,yaw:-Math.PI/2},
        wheel:{x:0,z:at.wheel.z-2.15,yaw:0},
        swings:{x:at.swings.x+at.swings.seats[0],z:at.swings.z+1.2,yaw:0},
        slide:{x:at.slide.x+2.62,z:at.slide.z,yaw:-Math.PI/2},
        seesaw:{x:at.seesaw.x-2.45,z:at.seesaw.z,yaw:Math.PI/2},
        jump:{x:at.jump.x-1.65,z:at.jump.z-1.45,yaw:Math.PI/2},
        cart:{x:at.cart.x+1.35,z:at.cart.z-.35,yaw:-Math.PI/2}
    };
    const lotYaw=park.lot.r||0;
    // Ключ riverside.walk.*: progress.js хранит его отдельно для каждого аккаунта и отправляет на сервер.
    const key='riverside.walk.funpark.v1';
    try{const old=localStorage.getItem('riverside.funpark.v1');if(old&&!localStorage.getItem(key))localStorage.setItem(key,old);localStorage.removeItem('riverside.funpark.v1');}catch{}
    let day=F.progress(null);
    const store=()=>{try{localStorage.setItem(key,JSON.stringify(day));}catch{}};
    function refresh(){let s=null;try{s=JSON.parse(localStorage.getItem(key)||'null');}catch{}day=F.progress(s);}
    refresh();
    const say=(title,text,ms=2500)=>{if(typeof walkNotice==='function')walkNotice(title,text,ms);};
    function start(ride){
        const a=acts();if(!a||run||a.busy)return;
        refresh();
        const cost=F.cost(ride,day),l=local[ride],w=world(l.x,l.z);
        if(cost&&(globalThis.walkEarth?.family?.coins??0)<cost){say('🪙 '+cost,'Не вистачає монет');return;}
        const mine={ride,stage:'wait',t:0,k:0,cost,paid:false,exit:l,finished:false};
        const spot={x:w.x,z:w.z,yaw:l.yaw+lotYaw+Math.PI,pose:'stand'};
        mine.pose=(person,act,dt)=>ridePose(mine,person,act,dt);
        a.perform('ride',{label:'Атракціон',approach:{x:w.x,z:w.z},spot,pose:mine.pose});
    }
    const hopOn=.75;
    function begin(m,person,act){
        run=m;m.actor=person;m.stage='wait';m.t=0;m.from=person.body.position.clone();m.fromQ=person.body.quaternion.clone();
        if(m.cost)globalThis.walkEarth?.pay?.(m.cost);
        if(m.ride==='wheel')S.hold=true;
        if(m.ride==='carousel')S.stop=true;
        const words={carousel:'Карусель',wheel:'Оглядове колесо',swings:'Гойдалка',slide:'Гірка',seesaw:'Гойдалка-балансир',jump:'Батут'};
        const label=document.querySelector('#act-status span');if(label)label.textContent=words[m.ride];
        act.spot.pose='sit';
    }
    const setFree=(x,y,z,yaw,pitch=0)=>{free.position.set(x,y,z);free.rotation.set(pitch,yaw,0,'YXZ');};
    // Сидит ли герой уже; возвращает true, когда круг закончен.
    function rideStep(m,dt){
        const T=m.t;
        if(m.ride==='carousel'){
            if(m.stage==='wait'){
                if(S.omega<.012){S.omega=0;m.seat=nearestHorse();m.stage='on';m.t=0;}
                return false;
            }
            if(m.stage==='on'){if(T>hopOn+.2){m.stage='go';m.t=0;S.stop=false;S.fast=true;}return false;}
            if(T>25){S.fast=false;S.stop=true;}
            return T>25&&S.omega<.02;
        }
        if(m.ride==='wheel'){
            if(m.stage==='wait'){if(S.turn===0){m.seat=F.nextCabin(S.roll).k;m.stage='on';m.t=0;}return false;}
            if(m.stage==='on'){if(T>hopOn+.35){m.stage='go';m.t=0;m.start=S.roll;S.hold=false;}return false;}
            // Полный круг и остановка внизу той же кабинкой.
            if(S.roll-m.start>TAU-.5)S.hold=true;
            return S.roll-m.start>TAU-.01&&S.turn===0;
        }
        if(m.stage==='wait'){m.stage='on';m.t=0;return false;}
        if(m.stage==='on'&&T>hopOn){m.stage='go';m.t=0;}
        if(m.stage!=='go')return false;
        if(m.ride==='swings'){park.swingSeats[0].want=T<38?.82:0;return T>38&&park.swingSeats[0].A<.09;}
        if(m.ride==='slide')return T>=F.slideTime.climb+F.slideTime.sit+F.slideTime.ride+F.slideTime.up;
        if(m.ride==='seesaw')return T>28&&S.tilt<-.24;
        if(m.ride==='jump')return T>20&&!m.air;
        return false;
    }
    function nearestHorse(){
        // Ближний к герою конь внешнего круга, на котором никто не сидит.
        let best=0,bd=1e9;
        for(let i=0;i<8;i++){
            if(people.some(p=>p.horse===i&&p.actor))continue;
            const q=F.horseSeat(i,S.angle,S.time),d=Math.hypot(at.carousel.x+q.x-local.carousel.x,at.carousel.z+q.z-local.carousel.z);
            if(d<bd){bd=d;best=i;}
        }
        return best;
    }
    function placeRider(m,person,dt,w){
        const o={weight:w};
        if(m.ride==='carousel')seat(person,horseAnchors[m.seat],dt,{...pose.horse,...o});
        else if(m.ride==='wheel')seat(person,cabinAnchors[m.seat],dt,{...pose.cabin,...o,clip:m.stage==='go'&&m.t%13>9.5&&person.has?.('sit_wave')?'sit_wave':'sit'});
        else if(m.ride==='swings')seat(person,swingAnchors[0],dt,{...pose.swing(park.swingSeats[0].pump||0),...o});
        else if(m.ride==='seesaw')seat(person,seesawAnchors[0],dt,{...pose.seesaw(S.tilt/.3),...o});
        else if(m.ride==='slide'){
            const s=F.slideSeat(m.stage==='go'?m.t:0),x=at.slide.x+s.x,y=park.ly+s.y,z=at.slide.z,body=person.body;
            const sit=s.phase==='sit'?smooth((s.k-.35)/.65):s.phase==='ride'?1:s.phase==='up'?1-smooth(s.k*1.6):0;
            setFree(x,y,z,-Math.PI/2,s.tilt||0);
            if(sit>.02){
                seat(person,free,dt,{...pose.slide,weight:w*sit});
                if(sit<1){free.getWorldPosition(A);body.position.y+=(1-sit)*.34*tall(person)/1.76;}
            }else{
                free.updateWorldMatrix(true,false);free.matrixWorld.decompose(P,Q,D);
                person.play(s.phase==='end'?'idle':'walk',24*.75,dt,undefined,true);
                body.rotation.order='YXZ';body.quaternion.copy(Q).multiply(flip);body.position.copy(P);body.updateMatrixWorld(true);
                if(s.phase==='climb'&&person.grip)for(const [name,sd] of [['l',1],['r',-1]]){
                    // Руки скользят по перилам лестницы.
                    A.set(x-.32,y+.82*Math.min(1,tall(person)/1.5),z+sd*.47);G.localToWorld(A);
                    person.grip[name].reach(A,B.set(-1,.9,0).normalize(),D.set(0,0,sd),fwd.set(.3,-1,sd*.4),w*Math.min(1,s.k*5));person.grip[name].close(w);
                }
            }
        }else if(m.ride==='jump'){
            const mat=park.mats[0],q=F.jumpAt(m.stage==='go'?m.t:0);m.air=q.air;
            jumper(person,mat,q,Math.PI*.75,dt,w);
        }
    }
    function jumper(actor,mat,q,yaw,dt,w=1){
        setFree(mat.x,mat.y+q.y,mat.z,yaw+q.spin);free.updateWorldMatrix(true,false);free.matrixWorld.decompose(P,Q,D);
        const body=actor.body,j=actor.joints,k=tall(actor)/1.76;
        actor.play('idle',24,dt,undefined,true);
        body.rotation.order='YXZ';body.quaternion.copy(Q).multiply(flip);body.position.copy(P);body.updateMatrixWorld(true);
        if(typeof fitLimb!=='function'||!j.handl||!j.footl)return;
        // В воздухе — «звёздочка», на батуте пружинит коленями.
        const star=q.air?smooth(q.y/.5):0,crouch=q.air?0:1;
        side.set(-1,0,0).applyQuaternion(Q);fwd.set(0,0,1).applyQuaternion(Q);
        if(crouch)body.position.y-=.12*k*Math.sin(Math.PI*Math.min(1,-q.y/.12))*w;
        body.updateMatrixWorld(true);
        for(const [name,s] of [['l',-1],['r',1]]){
            A.copy(P).addScaledVector(side,s*(.1+.27*star)*k).addScaledVector(UP,.09*k+.04*star).sub(j['foot'+name].getWorldPosition(B)).multiplyScalar(w);
            fitLimb(j['thigh'+name],j['shin'+name],j['foot'+name],A,B.copy(fwd).addScaledVector(side,s*.3));
            A.copy(P).addScaledVector(side,s*(.3+.32*star)*k).addScaledVector(UP,(.95+.75*star)*k).addScaledVector(fwd,.12*k).sub(j['hand'+name].getWorldPosition(B)).multiplyScalar(w);
            fitLimb(j['upperarm'+name],j['lowerarm'+name],j['hand'+name],A,B.copy(fwd).multiplyScalar(-1).addScaledVector(side,s));
        }
    }
    const lastPos=v(),lastQ=quat();
    function ridePose(m,person,act,dt){
        if(run!==m)begin(m,person,act);
        const body=person.body;
        if(!act.leaving){
            m.t+=dt;
            const done=rideStep(m,dt);
            if(m.stage==='wait'){
                person.play('idle',24,dt);body.position.copy(m.from);body.quaternion.copy(m.fromQ);
                const yaw=(m.exit.yaw+lotYaw)+Math.PI,turn=yaw-body.rotation.y;
                body.rotation.set(0,body.rotation.y+Math.atan2(Math.sin(turn),Math.cos(turn))*smooth(m.t/.5),0,'YXZ');
                m.waitQ=body.quaternion.clone();
            }else{
                const on=m.stage==='on'?smooth(m.t/hopOn):1;
                placeRider(m,person,dt,on);
                if(on<1){
                    // Запрыгивает: от места посадки по дуге на сиденье.
                    A.copy(body.position);body.position.lerpVectors(m.from,A,on);body.position.y+=.32*Math.sin(Math.PI*on);
                    Q.copy(body.quaternion);body.quaternion.copy(m.waitQ||m.fromQ).slerp(Q,on);body.updateMatrixWorld(true);
                }
                if(m.stage==='go'&&!m.smile&&m.t>1.2){m.smile=true;person.react?.('smile');}
            }
            lastPos.copy(body.position);lastQ.copy(body.quaternion);
            if(done&&!m.finished){m.finished=true;complete(m);acts()?.wake?.();}
        }else{
            if(!m.out){m.out=exitOf(m);m.outPos=lastPos.clone();m.outQ=lastQ.clone();S.hold=S.stop=S.fast=false;park.swingSeats[0].want=0;}
            const e=smooth(act.k);person.play(e>.55&&m.ride!=='slide'&&m.ride!=='jump'?'sit':'idle',24,dt);
            // С высоты кабинки не прыгаем через полгорода: сразу стоим у выхода.
            const up=m.outPos.y-m.out.y>1.6?0:e;
            body.position.set(m.out.x,m.out.y,m.out.z).lerp(m.outPos,up);if(up)body.position.y+=.18*Math.sin(Math.PI*up);
            Q.setFromAxisAngle(UP,m.out.yaw);body.rotation.order='YXZ';body.quaternion.copy(Q).slerp(m.outQ,up);
            body.updateMatrixWorld(true);
        }
        act.spot.x=body.position.x;act.spot.z=body.position.z;
        return true;
    }
    function exitOf(m){
        let x=m.exit.x,z=m.exit.z,yaw=m.exit.yaw+Math.PI;
        if(m.ride==='carousel'&&m.seat!==undefined){
            // Сходит там, где остановился его конь: шаг наружу от центра.
            const q=F.horseSeat(m.seat,S.angle,S.time);x=at.carousel.x+Math.cos(q.a)*5.55;z=at.carousel.z+Math.sin(q.a)*5.55;yaw=Math.atan2(Math.cos(q.a),Math.sin(q.a));
        }
        if(m.ride==='slide'&&m.stage==='go'&&m.t>F.slideTime.climb+F.slideTime.sit){x=at.slide.x-5.05;yaw=-Math.PI/2;}
        const w=world(x,z);return {x:w.x,z:w.z,y:high(x,z)+.04,yaw:yaw+lotYaw+Math.PI};
    }
    // Джойстик прервал катание: «дело» уже закончилось, а герой ещё на аттракционе — ставим у выхода.
    function release(){
        const m=run;if(!m)return;
        if(acts()?.interaction===m.pose)return;
        run=null;S.hold=S.stop=S.fast=false;park.swingSeats[0].want=0;
        const body=hero();if(!body)return;
        if(!m.out&&m.stage!=='wait'){
            const o=exitOf(m);body.position.set(o.x,o.y,o.z);body.rotation.set(0,o.yaw,0,'XYZ');
        }
    }

    // ---------- награда: все шесть аттракционов за день ----------
    function complete(m){
        refresh();
        const first=!day.done.includes(m.ride);if(first)day.done.push(m.ride);
        globalThis.Mood?.happen?.('fun',1,'Весело!');
        if(first&&['swings','slide','seesaw','jump'].includes(m.ride))globalThis.Skills?.addXp?.('sport',2);
        let won=false;
        if(day.done.length===F.rides.length&&!day.prize){day.prize=won=true;globalThis.walkEarth?.pay?.(-25);}
        store();if(first)card(m.ride,won);if(won)party();
    }
    // Полоска с картинками: что уже попробовал сегодня. Сама уходит через несколько секунд.
    let cardBox=null,cardTimer=0;
    const thumb=r=>r==='balloon'?'icons/pics/balloon.webp':'city/fun/icons/'+r+'.webp?v=1';
    function card(now,won){
        cardBox?.remove();clearTimeout(cardTimer);
        const box=cardBox=document.createElement('div');box.id='fun-card';box.setAttribute('role','status');box.setAttribute('aria-label','Атракціони сьогодні: '+day.done.length+' з 6');
        for(const r of F.rides){const i=document.createElement('i');i.className=(day.done.includes(r)?'yes':'')+(r===now?' now':'');i.style.backgroundImage='url("'+thumb(r)+'")';box.append(i);}
        const gift=document.createElement('i');gift.className='gift'+(day.prize?' yes':'')+(won?' now':'');gift.style.backgroundImage='url("'+thumb('balloon')+'")';box.append(gift);
        if(won){const b=document.createElement('b');b.textContent='🪙 +25';box.append(b);}
        document.body.append(box);cardTimer=setTimeout(()=>{box.remove();if(cardBox===box)cardBox=null;},won?7000:4200);
    }
    if(typeof document!=='undefined'&&document.head&&!document.getElementById('fun-park-css')){
        const css=document.createElement('style');css.id='fun-park-css';css.textContent=`
#fun-card{position:fixed;left:50%;top:max(72px,calc(env(safe-area-inset-top) + 64px));transform:translateX(-50%);z-index:9;display:flex;gap:6px;align-items:center;padding:8px 10px;border-radius:20px;background:#fbfaf3f2;box-shadow:0 6px 20px #0004;pointer-events:none;animation:fun-in .35s ease-out}
#fun-card i{position:relative;width:clamp(34px,10vw,46px);aspect-ratio:1;border-radius:12px;background:#e9e5d8 center/cover;filter:grayscale(1) opacity(.45)}
#fun-card i.yes{filter:none}#fun-card i.yes::after{content:'⭐';position:absolute;right:-5px;bottom:-6px;font-size:16px}
#fun-card i.now{animation:fun-pop .6s ease-out .3s}#fun-card i.gift{border-radius:50%;margin-left:4px}#fun-card b{font:800 16px var(--ui-font,system-ui);color:#24302a}
@keyframes fun-in{from{opacity:0;translate:0 -14px}}@keyframes fun-pop{45%{transform:scale(1.35)}}
@media (prefers-reduced-motion:reduce){#fun-card,#fun-card i{animation:none!important}}`;
        document.head.append(css);
    }
    let confetti=null,gift=null;
    function party(){
        const n=mobile?50:110,o=new THREE.InstancedMesh(new THREE.PlaneGeometry(.06,.09),new THREE.MeshStandardMaterial({side:THREE.DoubleSide,roughness:.5}),n),bits=[];
        const c=[0xd6322f,0xe8b02a,0x2f72c0,0x3f9a58,0xd86a9a];
        for(let i=0;i<n;i++){const a=Math.random()*TAU,s=1+Math.random()*1.8;bits.push({x:0,y:1.6,z:0,vx:Math.cos(a)*s,vy:3+Math.random()*2.6,vz:Math.sin(a)*s,r:Math.random()*6});o.setColorAt(i,new THREE.Color(c[i%5]));}
        const b=hero();if(b)o.position.copy(b.position);o.frustumCulled=false;kit.root.add(o);confetti={o,bits,t:0};
        acts();globalThis.walkResident&&run?.actor?.gesture?.('happy');
    }
    // Шарик-приз на ниточке летит за героем, пока он в парке; цвет каждый день другой.
    function updateGift(dt){
        if(!day.prize||!hero())return;
        if(!gift){
            const m=new THREE.Mesh(park.balloons.o.geometry,new THREE.MeshStandardMaterial({color:park.balloons.colors[new Date().getDate()%7],roughness:.22}));m.castShadow=true;
            const line=new THREE.Line(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(15),3)),new THREE.LineBasicMaterial({color:0xe0e0e0}));
            line.frustumCulled=false;kit.root.add(m,line);gift={m,line,p:hero().position.clone().add(v(.2,2.2,0))};gift.m.scale.setScalar(1.25);
        }
        const b=hero(),h=b.position,yaw=b.rotation.y,hx=h.x+Math.cos(yaw)*.27,hz=h.z-Math.sin(yaw)*.27,hy=h.y+.85;
        A.set(hx+.08*Math.sin(S.time),hy+1.35,hz+.08*Math.cos(S.time*.8));gift.p.lerp(A,1-Math.exp(-dt*3));gift.m.position.copy(gift.p);
        gift.m.rotation.set((gift.p.z-hz)*.35,0,-(gift.p.x-hx)*.35);
        const L=gift.line.geometry.attributes.position;
        for(let i=0;i<5;i++){const u=i/4;L.setXYZ(i,hx+(gift.p.x-hx)*u*u,hy+(gift.p.y-.24-hy)*u,hz+(gift.p.z-hz)*u*u);}
        L.needsUpdate=true;gift.m.visible=gift.line.visible=b.visible;
    }

    // ---------- дети и взрослые ----------
    const kidLook=i=>{
        const list=typeof FAMILY_KIDS!=='undefined'?FAMILY_KIDS.filter(k=>k.stage==='child'):[],k=list[i%Math.max(1,list.length)];
        if(!k||typeof PersonLook==='undefined')return null;
        return PersonLook.clean({base:k.base,height:PersonLook.BASES[k.base],shape:KID_FACE,skin:k.skin,hairColor:k.hairColor,hairStyle:-1,makeup:{},glasses:-1,hat:-1,earrings:-1,outfit:k.outfit});
    };
    const people=[
        {id:'swing',kid:0},{id:'vendor',look:1},{id:'seesaw',kid:1},{id:'horse',kid:2,horse:3},
        ...(mobile?[]:[{id:'jump',kid:3},{id:'mum',look:4},{id:'dad',look:3}])
    ].map((p,i)=>({...p,phase:i*1.7,actor:null}));
    let loading=false;
    function loadPerson(p){
        if(typeof loadForestActor!=='function')return;
        loading=true;
        const job=p.kid!==undefined?(()=>{const look=kidLook(p.kid);return loadForestActor('resident',1.25,look?.base||'mark',look,{savedFace:false}).then(actor=>{
            // Рост ребёнка меряем по готовой модели, голова чуть крупнее (как у детей семьи).
            for(let i=0;i<3;i++)actor.play('idle',24,.033);
            actor.joints.head?.scale.setScalar(1.17);actor.body.updateMatrixWorld(true);
            const b=new THREE.Box3().setFromObject(actor.body,true),h=b.max.y-b.min.y;
            if(h>.05&&Number.isFinite(h))actor.body.scale.multiplyScalar(1.25/h);
            actor.funHeight=1.25;return actor;
        });})():VenueCrewKit.person(THREE,p.look,p.id==='dad'?1.8:1.66,{fixed:false});
        job.then(actor=>{
            if(park.isGone()){VenueCrewKit.release(THREE,actor.body);return;}
            actor.body.name='fun-'+p.id;actor.body.visible=false;kit.root.add(actor.body);
            return Promise.resolve(globalThis.prepareForScreen?.(actor.body)).catch(()=>{}).then(()=>{if(!park.isGone())p.actor=actor;});
        }).catch(e=>{p.failed=true;console.warn('fun-park person',p.id,e);}).finally(()=>{loading=false;});
    }
    const parkWalk=[[-2,-17],[-2,-9],[-6.2,-4],[-2,1],[-1.6,8.4],[-7.4,8],[-1.6,8.4],[1.7,2],[1.7,-4.6],[4.9,-5],[1.7,-8],[1.6,-17]];
    const walkLen=parkWalk.map((a,i)=>{const b=parkWalk[(i+1)%parkWalk.length];return Math.hypot(b[0]-a[0],b[1]-a[1]);}),walkAll=walkLen.reduce((a,b)=>a+b,0);
    function stand(actor,x,z,yaw,anim,dt,rate=24){
        const w=world(x,z);actor.body.rotation.order='YXZ';actor.body.position.set(w.x,high(x,z)+.035,w.z);
        const goal=yaw+lotYaw+Math.PI,t=goal-actor.body.rotation.y;
        actor.body.rotation.set(0,actor.body.rotation.y+Math.atan2(Math.sin(t),Math.cos(t))*Math.min(1,dt*7),0,'YXZ');
        actor.play(actor.has?.(anim)?anim:'idle',rate,dt);
    }
    function updatePeople(dt,p,minute){
        const open=!Number.isFinite(minute)||minute>=480&&minute<1260;
        for(const q of people){
            if(!q.actor){if(open&&!loading&&!q.failed)loadPerson(q);continue;}
            const a=q.actor;a.body.visible=open;if(!open)continue;
            q.phase+=dt;
            if(q.id==='swing')seat(a,swingAnchors[1],dt,pose.swing(park.swingSeats[1].pump||0));
            else if(q.id==='seesaw')seat(a,seesawAnchors[1],dt,{...pose.seesaw(-S.tilt/.3),clip:run?.ride==='seesaw'&&a.has?.('sit_laugh')?'sit_laugh':'sit'});
            else if(q.id==='horse')seat(a,horseAnchors[q.horse],dt,pose.horse);
            else if(q.id==='jump')jumper(a,park.mats[1],q.hop=F.jumpAt(q.phase%60),Math.PI*.7,dt);
            else if(q.id==='vendor'){
                const near=Math.hypot(p.x-world(at.cart.x,at.cart.z).x,p.z-world(at.cart.x,at.cart.z).z);
                if(near<5&&!q.met){q.met=true;a.gesture?.('wave');a.react?.('smile');}else if(near>9)q.met=false;
                stand(a,at.cart.x-1.25,at.cart.z,Math.PI/2,near<5?'idle':q.phase%14<6?'cook':'idle',dt);
            }else if(q.id==='mum')stand(a,at.swings.x+at.swings.seats[1]+.35,at.swings.z+2.7,Math.PI,q.phase%11<2.4?'wave':'idle',dt);
            else if(q.id==='dad'){
                // Прогулка по дорожкам; иногда останавливается посмотреть на колесо.
                if(q.phase%26<21)q.way=(q.way||0)+dt*1.15;
                let s=(q.way||0)%walkAll,i=0;while(s>walkLen[i]){s-=walkLen[i];i++;}
                const f=parkWalk[i],g=parkWalk[(i+1)%parkWalk.length],k=s/walkLen[i],go=q.phase%26<21;
                stand(a,f[0]+(g[0]-f[0])*k,f[1]+(g[1]-f[1])*k,go?Math.atan2(g[0]-f[0],g[1]-f[1]):Math.atan2(at.wheel.x-f[0],at.wheel.z-f[1]),go?'walk':'phone',dt,go?24*1.15/1.4:24);
            }
        }
    }

    // ---------- значки над аттракционами ----------
    const pinAt={carousel:[at.carousel.x+3.6,2.5,at.carousel.z],wheel:[0,2.7,at.wheel.z-1.6],swings:[at.swings.x-.4,2.95,at.swings.z],slide:[at.slide.x+.4,2.7,at.slide.z],
        seesaw:[at.seesaw.x,1.75,at.seesaw.z],jump:[at.jump.x,1.9,at.jump.z],cart:[at.cart.x,2.5,at.cart.z]};
    const names={carousel:'Покататися на каруселі',wheel:'Покататися на оглядовому колесі',swings:'Погойдатися',slide:'З’їхати з гірки',seesaw:'Погойдатися вдвох',jump:'Пострибати на батуті',cart:winter?'Гаряче какао':'Попкорн'};
    const pins=new Map();
    if(typeof document!=='undefined'&&document.body)for(const r of [...F.rides,'cart']){
        const b=document.createElement('button');b.type='button';b.hidden=true;b.className='fun-pin';b.onclick=e=>{e.stopPropagation();b.hidden=true;use(r);};document.body.append(b);pins.set(r,b);
    }
    const treat=4;
    function use(r){
        if(r!=='cart'){start(r);return;}
        const a=acts();if(!a||run||a.busy)return;
        if((globalThis.walkEarth?.family?.coins??0)<treat){say('🪙 '+treat,'Не вистачає монет');return;}
        const l=local.cart,w=world(l.x,l.z);
        treating=true;
        a.perform(winter?'drink':'eat',{label:names.cart,approach:{x:w.x,z:w.z},spot:{x:w.x,z:w.z,yaw:l.yaw+lotYaw+Math.PI,pose:'stand'},seconds:6,
            done(){if(globalThis.walkEarth?.pay?.(treat))globalThis.Mood?.happen?.('fun',1,'Смачно!');}});
    }
    // На плашке — то, что куплено, а не общее «Їсть» или «П'є воду».
    let treating=false;
    function nameTreat(){
        if(!treating)return;
        if(!acts()?.busy){treating=false;return;}
        const label=document.querySelector('#act-status span');if(label&&label.textContent!==names.cart)label.textContent=names.cart;
    }
    let pinWait=0;
    function updatePins(dt,p){
        if((pinWait-=dt)>0||!pins.size)return;pinWait=.25;
        const busy=!!(run||acts()?.busy||globalThis.walkAutos?.active||globalThis.walkTractor?.driving);
        const list=[...pins.keys()].map(r=>{const l=local[r],w=world(l.x,l.z);return {r,d:Math.hypot(p.x-w.x,p.z-w.z)};}).sort((a,b)=>a.d-b.d);
        list.forEach(({r,d},i)=>{
            const b=pins.get(r),show=!busy&&i<2&&d<7.5;
            if(!show){if(!b.hidden)b.hidden=true;return;}
            const [x,y,z]=pinAt[r],w=world(x,z),cost=r==='cart'?treat:F.cost(r,day);
            globalThis.WorldPins?.set(b,{img:thumb(r==='cart'?(winter?'cocoa':'popcorn'):r),label:names[r],soft:true,badge:cost?'🪙 '+cost:day.done.includes(r)?'⭐':'',at:{x:w.x,y:high(x,z)+y,z:w.z}});
            b.hidden=false;
        });
    }

    // ---------- музыка карусели ----------
    // Зимой — «Щедрик» (М. Леонтович, 1916, общественное достояние), в остальное время — простой вальс.
    const hz=n=>440*Math.pow(2,(n-69)/12);
    const tune=winter?{beat:.21,steps:6,bars:[[43],[41],[39],[38]],note:(s)=>[70,null,69,70,67,null][s]}:
        {beat:.2,steps:6,bars:[[48,64,67],[43,62,67],[45,60,64],[41,65,69],[48,64,67],[43,62,65],[48,64,67],[48,60,64]],note:(s,bar)=>[[76,null,79,null,84,null],[83,null,79,null,74,null],[72,null,76,null,81,null],[81,77,null,72,null,77],[76,null,79,null,84,null],[83,81,79,77,null,74],[72,null,76,null,79,null],[72,null,null,null,null,null]][bar][s]};
    let noteWait=0,note=0;
    function music(dt,p){
        const c=world(at.carousel.x,at.carousel.z),d=run?.ride==='carousel'?0:Math.hypot(p.x-c.x,p.z-c.z);
        // Кнопка «Музика» выключает и мелодию карусели (это музыка, а не звук аттракциона).
        if(d>30||S.omega<.12||globalThis.GameAudio?.music===false){noteWait=0;return;}
        if((noteWait-=dt)>0)return;
        noteWait=Math.max(0,noteWait+tune.beat);
        const s=note%tune.steps,bar=Math.floor(note/tune.steps)%tune.bars.length,loud=.03*Math.pow(1-d/30,1.6),play=globalThis.GameAudio?.burst;note++;
        if(!play||!loud)return;
        const m=tune.note(s,bar),chord=tune.bars[bar];
        if(m)play(hz(m),hz(m),.5,loud,{type:'triangle',attack:.004});
        if(m)play(hz(m+12),hz(m+12),.28,loud*.35,{attack:.003});
        if(s===0)play(hz(chord[0]),hz(chord[0]),.6,loud*.9,{type:'triangle'});
        else if(s%2===0&&chord.length>1)for(const q of chord.slice(1))play(hz(q-12),hz(q-12),.25,loud*.4);
    }

    // ---------- кадр ----------
    const M=new THREE.Matrix4(),hq=quat(),one=v(1,1,1),e=new THREE.Euler();
    // Модель коня смотрит вдоль −x и стоит на дыбах: наклоняем вперёд — получается скачущий карусельный конь.
    const lean=.62,horseFit=quat().setFromEuler(new THREE.Euler(lean,0,0)).multiply(quat().setFromAxisAngle(UP,Math.PI/2));
    function move(dt){
        S.time+=dt;
        const goal=S.stop?0:S.fast?.78:.34;S.omega+=Math.max(-.32*dt,Math.min(.2*dt,goal-S.omega));if(S.stop&&S.omega<.012)S.omega=0;
        S.angle=(S.angle+S.omega*dt)%(TAU*100);park.spin.rotation.y=S.angle;
        for(let i=0;i<F.horses.length;i++){
            const q=F.horseSeat(i,0,S.omega>.01?S.time:S.time),o=horseAnchors[i];
            o.position.set(q.x,q.y+.83,q.z);o.rotation.set(0,q.yaw,0);
            if(park.horse){hq.setFromEuler(e.set(0,q.yaw,0)).multiply(horseFit);park.horse.setMatrixAt(i,M.compose(A.set(q.x-Math.sin(q.yaw)*.4,q.y+.05,q.z-Math.cos(q.yaw)*.4),hq,one));}
            o.position.x-=Math.sin(q.yaw)*.17;o.position.z-=Math.cos(q.yaw)*.17;
        }
        if(park.horse)park.horse.instanceMatrix.needsUpdate=true;
        // Колесо: медленно крутится само; когда герой ждёт — кабинка плавно встаёт внизу.
        if(S.hold){
            const n=F.nextCabin(S.roll),settled=S.turn===0&&n.left<.002;
            const need=run?.stage==='go'?Math.max(0,TAU-(S.roll-run.start)):settled?0:n.left;
            const w=F.brake(need,Math.max(.03,S.turn+.05*dt));
            if(need<=w*dt+.0005){S.roll+=need;S.turn=0;}else{S.turn=w;S.roll+=w*dt;}
        }else{S.turn+=Math.max(-.1*dt,Math.min(.06*dt,(run?.ride==='wheel'?.24:.12)-S.turn));S.roll+=S.turn*dt;}
        park.wheel.rotation.z=S.roll;
        for(let k=0;k<at.wheel.cabins;k++){
            const q=F.cabinSeat(k,S.roll),x=at.wheel.x+q.x,y=park.wy+q.y,rock=.05*Math.sin(S.time*1.3+k)*Math.min(1,S.turn*8);
            dummy.position.set(x,y,at.wheel.z);dummy.rotation.set(0,0,rock);dummy.scale.setScalar(1);dummy.updateMatrix();
            park.tubs.setMatrixAt(k,dummy.matrix);park.frames.setMatrixAt(k,dummy.matrix);
            // Пока герой катается, зонтик его кабинки убран: сверху видно, кто внутри.
            if(run?.ride==='wheel'&&run.stage!=='wait'&&run.seat===k)dummy.matrix.makeScale(0,0,0);park.hoods.setMatrixAt(k,dummy.matrix);
            const o=cabinAnchors[k];o.position.set(x-.47+rock,y-.95,at.wheel.z);o.rotation.set(0,Math.PI/2,0);
        }
        park.hoods.instanceMatrix.needsUpdate=park.tubs.instanceMatrix.needsUpdate=park.frames.instanceMatrix.needsUpdate=true;
        // Качели: размах растёт и гаснет плавно. На втором сиденье качается ребёнок.
        const kidOn=people.some(p=>p.id==='swing'&&p.actor?.body.visible);park.swingSeats[1].want=kidOn?.5:0;
        for(const s of park.swingSeats){
            s.A+=(s.want-s.A)*(1-Math.exp(-dt*(s.want?.28:.7)));s.t+=dt*F.swingRate;
            // Седок сидит лицом к +z: вперёд — нижний конец уходит в +z (поворот вокруг x отрицательный).
            const a=s.A*Math.sin(s.t);s.g.rotation.x=-a;s.pump=s.A>.05?Math.cos(s.t)*Math.min(1,s.A*2):0;
        }
        const partner=people.some(p=>p.id==='seesaw'&&p.actor?.body.visible),active=run?.ride==='seesaw'&&run.stage==='go';
        // Без героя ребёнок ждёт внизу: пустой конец доски вверху… герой садится — и поехали.
        if(active){S.see+=dt;S.tilt+=(F.seesawTilt(S.see)-S.tilt)*(1-Math.exp(-dt*9));}
        else{const rest=run?.ride==='seesaw'?-.28:partner?.28:-.28;S.see=0;S.tilt=(S.tilt??rest)+(rest-(S.tilt??rest))*(1-Math.exp(-dt*3));}
        // Камера выше шатра: пока герой катается или стоит у карусели, шатёр прозрачен, иначе героя под ним не видно.
        const c=world(at.carousel.x,at.carousel.z),beside=!!heroAt&&Math.hypot(heroAt.x-c.x,heroAt.z-c.z)<at.carousel.r+1.2;
        park.tent.visible=!((run?.ride==='carousel'&&run.stage!=='wait'||beside)&&kit.camera&&kit.camera.position.y>park.spin.position.y+3.6);
        park.seesaw.rotation.z=-S.tilt;
        const q0=run?.ride==='jump'&&run.stage==='go'?F.jumpAt(run.t):null,k1=people.find(p=>p.id==='jump');
        park.sagMat(park.mats[0],q0&&!q0.air?-q0.y:0);park.sagMat(park.mats[1],k1?.actor?.body.visible&&k1.hop&&!k1.hop.air?-k1.hop.y:0);
    }
    let glow=0;
    function lightsUp(dt,night){
        const want=typeof night==='number'?Math.min(1,Math.max(0,night)):night?1:0;glow+=(want-glow)*(1-Math.exp(-dt*1.4));
        park.bulbs.forEach((m,i)=>{m.emissiveIntensity=.05+glow*(1.5+1.1*Math.sin(S.time*3.2+i*Math.PI));});
        park.lampGlow.material.emissiveIntensity=.05+glow*2.4;park.haze.set(glow);
    }
    function update(dt,p,{minute,night}={}){
        dt=Math.min(dt,.1);
        heroAt=p;release();move(dt);park.sway(S.time);lightsUp(dt,night);updatePeople(dt,p,minute);updatePins(dt,p);nameTreat();music(dt,p);updateGift(dt);
        if(confetti){
            const c=confetti;c.t+=dt;
            c.bits.forEach((b,i)=>{b.vy-=5*dt;b.vx*=1-dt;b.vz*=1-dt;b.vy=Math.max(-1.3,b.vy);b.x+=b.vx*dt;b.y=Math.max(.05,b.y+b.vy*dt);b.z+=b.vz*dt;b.r+=dt*6;
                dummy.position.set(b.x,b.y,b.z);dummy.rotation.set(b.r,b.r*.7,0);dummy.scale.setScalar(1);dummy.updateMatrix();c.o.setMatrixAt(i,dummy.matrix);});
            c.o.instanceMatrix.needsUpdate=true;if(c.t>6){c.o.removeFromParent();c.o.geometry.dispose();c.o.material.dispose();confetti=null;}
        }
    }
    // Нажатие на сам аттракцион — то же, что на значок.
    const hitAt={carousel:[at.carousel.x,2.2,at.carousel.z,4.2],wheel:[0,park.wy-high(0,0)+at.wheel.hub,at.wheel.z,6.2],swings:[at.swings.x,1.3,at.swings.z,1.5],slide:[at.slide.x-1,1.4,at.slide.z,1.7],seesaw:[at.seesaw.x,.7,at.seesaw.z,1.1],jump:[at.jump.x,.3,at.jump.z-1.45,1],cart:[at.cart.x,1.1,at.cart.z,1.1]};
    const ball=new THREE.Sphere();
    function pick(ray,limit=Infinity){
        if(run)return null;
        let best=null;const p=hero()?.position;if(!p)return null;
        for(const [r,[x,y,z,radius]] of Object.entries(hitAt)){
            const w=world(x,z),l=local[r],q=world(l.x,l.z);if(Math.hypot(p.x-q.x,p.z-q.z)>14)continue;
            ball.center.set(w.x,high(x,z)+y,w.z);ball.radius=radius;
            const hit=ray.intersectSphere(ball,A);if(!hit)continue;
            const distance=hit.distanceTo(ray.origin);if(distance<limit&&(!best||distance<best.distance))best={distance,tap(){use(r);}};
        }
        return best;
    }
    function dispose(){
        if(run){acts()?.cancel?.();release();}
        park.end();for(const b of pins.values())b.remove();pins.clear();cardBox?.remove();clearTimeout(cardTimer);
        for(const p of people)if(p.actor){VenueCrewKit.release(THREE,p.actor.body);p.actor=null;}
    }
    move(0);
    return {ready:park.ready,update,obstacles:park.obstacles,pick,dispose,start,people,state:S,get run(){return run;},park};
}
if(typeof CityParts!=='undefined')CityParts.add('fun',kit=>createFunPark(kit));
if(typeof module!=='undefined')module.exports={funPark,funBatch,createFunPark};
