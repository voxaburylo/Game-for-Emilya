'use strict';
// Новые предметы для действий (object-acts.js): холодильник, раковина, душ,
// компьютерный стол, ящик с игрушками. Собраны из простых форм с текстурами
// Poly Haven (CC0): дерево, белая плитка, мрамор; ноутбук, уточка и мяч — модели Poly Haven.
// Вперёд (лицом к комнате) смотрит +Z, как у остальной мебели.
// Общие детали мебели, собранной кодом (31.12.2026).
// soft — коробка со скруглёнными рёбрами: приём из three.js RoundedBoxGeometry (MIT).
// drape — трубка по точкам: краны, шланги, ручки. fuse — склейка кусков одного материала,
// чтобы видеокарта рисовала вещь за несколько команд, а не за двадцать.
globalThis.furnitureParts={
    soft(THREE,w,h,d,r=.012,seg=2){
        const n=seg*2+1,g=new THREE.BoxGeometry(1,1,1,n,n,n),p=g.attributes.position,nor=g.attributes.normal,uv=g.attributes.uv;
        r=Math.min(r,w/2,h/2,d/2);
        const v=new THREE.Vector3(),q=new THREE.Vector3(),half=.5/n,cut=x=>x-Math.sign(x)*half;
        for(let i=0;i<p.count;i++){
            v.fromBufferAttribute(p,i);
            q.set(cut(v.x),cut(v.y),cut(v.z)).normalize();
            const side=Math.abs(nor.getX(i))>.5,flat=Math.abs(nor.getY(i))>.5;
            v.set(Math.sign(v.x)*(w/2-r)+q.x*r,Math.sign(v.y)*(h/2-r)+q.y*r,Math.sign(v.z)*(d/2-r)+q.z*r);
            p.setXYZ(i,v.x,v.y,v.z);nor.setXYZ(i,q.x,q.y,q.z);
            uv.setXY(i,(side?v.z/d:v.x/w)+.5,(flat?v.z/d:v.y/h)+.5);
        }
        g.computeBoundingBox();g.computeBoundingSphere();return g;
    },
    pipe(THREE,points,r=.012,steps=28,round=12){
        const curve=new THREE.CatmullRomCurve3(points.map(a=>new THREE.Vector3(...a)),false,'centripetal');
        return new THREE.TubeGeometry(curve,steps,r,round);
    },
    fuse(THREE,root){
        root.updateMatrixWorld(true);
        const groups=new Map(),inv=root.matrixWorld.clone().invert();
        for(const o of [...root.children]){
            if(!o.isMesh||o.name||o.children.length||Array.isArray(o.material)||!o.geometry.attributes.uv)continue;
            if(!groups.has(o.material))groups.set(o.material,[]);groups.get(o.material).push(o);
        }
        for(const [material,list] of groups){
            if(list.length<2)continue;
            const pos=[],nor=[],uv=[],index=[];
            for(const o of list){
                const m=inv.clone().multiply(o.matrixWorld),g=o.geometry.clone().applyMatrix4(m),base=pos.length/3;
                for(const a of g.attributes.position.array)pos.push(a);for(const a of g.attributes.normal.array)nor.push(a);for(const a of g.attributes.uv.array)uv.push(a);
                const flip=m.determinant()<0,src=g.index?g.index.array:Array.from({length:g.attributes.position.count},(_,i)=>i);
                for(let i=0;i<src.length;i+=3)index.push(base+src[i],base+src[i+(flip?2:1)],base+src[i+(flip?1:2)]);
                root.remove(o);g.dispose();o.geometry.dispose();
            }
            const g=new THREE.BufferGeometry();
            g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
            g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(index);
            root.add(new THREE.Mesh(g,material));
        }
        return root;
    },
};
// Блеск металла. В игре нет карты отражений (sky-light.js), поэтому хром, латунь и зеркала
// были чёрными. Здесь металл «видит» простую комнату: светлый верх, тёмный низ и два мягких
// окна. Яркость берётся из света вокруг вещи, поэтому ночью металл темнеет вместе с комнатой.
// Картинок и памяти не нужно, пиксели без металла пропускаются.
globalThis.homeShine=(()=>{
    const code=`
        #if defined( RE_IndirectSpecular )
        if ( metalnessFactor > .05 ) {
            vec3 shineRay = inverseTransformDirection( reflect( - geometryViewDir, normal ), viewMatrix );
            float shineBlur = clamp( roughnessFactor * 1.6, .06, 1. );
            float shineRoom = mix( .3, 1.7, smoothstep( - .45 - shineBlur * .5, .35 + shineBlur * .5, shineRay.y ) );
            float shineSide = sin( atan( shineRay.z, shineRay.x + 1e-4 ) * 2. + .7 );
            float shinePane = smoothstep( .45 - shineBlur, .5 + shineBlur, shineSide ) *
                smoothstep( - .1 - shineBlur, .05 + shineBlur, shineRay.y ) * ( 1. - smoothstep( .6 - shineBlur * .3, .7 + shineBlur, shineRay.y ) );
            vec3 shineLight = mix( irradiance, vec3( dot( irradiance, vec3( .2126, .7152, .0722 ) ) ), .55 );
            radiance += shineLight * RECIPROCAL_PI * ( shineRoom + 2.4 * shinePane ) * metalnessFactor;
        }
        #endif
        #include <lights_fragment_end>`;
    const compile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <lights_fragment_end>',code);};
    const key=()=>'home-shine',plain=globalThis.THREE?.Material.prototype.onBeforeCompile;
    function shine(m){
        if(m?.isMeshStandardMaterial&&m.metalness>=.5&&!m.transparent&&m.onBeforeCompile!==compile&&
            (!plain||m.onBeforeCompile===plain)){m.onBeforeCompile=compile;m.customProgramCacheKey=key;m.needsUpdate=true;}
        return m;
    }
    shine.is=m=>m.onBeforeCompile===compile;   // furniture-batch.js: такие куски можно рисовать пачкой
    return shine;
})();
furnitureKinds.wallBack.push('fridge_retro','kitchen_sink','shower_cabin','computer_desk');
Object.assign(furnitureSpecial,{fridge_retro:110,kitchen_sink:70,shower_cabin:130,computer_desk:120,toy_box:35});
globalThis.furnitureBuilds={
    fridge_retro(THREE,{paint,metal}){
        const g=new THREE.Group(),{soft,pipe,fuse}=furnitureParts;
        const enamel=new THREE.MeshPhysicalMaterial({color:0xece6d6,roughness:.24,clearcoat:.6,clearcoatRoughness:.12});
        const inner=paint(0xf4f5f4,.35),chrome=metal(0xe2e4e6),seal=paint(0x77756f,.75),glass=paint(0xcfdcdc,.15);
        const put=(to,geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);to.add(m);return m;};
        const add=(...a)=>put(g,...a);
        const W=.68,H=1.72;
        // Корпус: стенки, спинка, перегородка и скруглённый верх; холодильная камера внутри пустая.
        for(const s of[-1,1]){add(soft(THREE,.036,H-.09,.6,.014),enamel,s*(W/2-.018),.085+(H-.09)/2,-.015);
            add(new THREE.BoxGeometry(.006,1.06,.55),inner,s*(W/2-.039),.62,-.01);}
        add(soft(THREE,W,.07,.6,.03,3),enamel,0,H-.035,-.015);
        add(new THREE.BoxGeometry(W-.05,H-.12,.03),enamel,0,.09+(H-.12)/2,-.298);
        add(new THREE.BoxGeometry(W-.07,1.06,.006),inner,0,.62,-.285);
        add(new THREE.BoxGeometry(W-.07,.5,.54),inner,0,1.41,-.02);
        for(const h of [.1,1.14])add(new THREE.BoxGeometry(.61,.026,.56),inner,0,h,0);
        for(const h of [.44,.81])add(new THREE.BoxGeometry(.6,.012,.52),glass,0,h,-.01);
        add(new THREE.BoxGeometry(W-.06,.075,.54),paint(0x2c2c2c,.8),0,.0375,-.03);              // цоколь
        // Еда на полках.
        const green=paint(0x66855a),red=paint(0xce4f34);
        for(let i=0;i<4;i++)add(new THREE.SphereGeometry(.061,14,10),i%2?green:red,-.21+i*.14,.51,.13);
        for(const x of [-.19,-.05])add(new THREE.CylinderGeometry(.042,.046,.2,16),paint(0xf0ead8,.3),x,.92,.02);
        // Дверцы: толстые, с мягкими краями и резинкой. Нижняя открывается (object-acts.js).
        const front=(to,h,y)=>{put(to,new THREE.BoxGeometry(W-.03,h-.03,.022),seal,0,y,.29);put(to,soft(THREE,W,h,.055,.022,3),enamel,0,y,.322);};
        const bar=(to,y,h,name)=>{const x=W/2-.075;
            const m=put(to,pipe(THREE,[[0,h/2,-.006],[0,h/2-.012,.018],[0,h/2-.05,.027],[0,0,.03],[0,-h/2+.05,.027],[0,-h/2+.012,.018],[0,-h/2,-.006]],.0115,30),chrome,x,y,.348);
            if(name)m.name=name;
            for(const s of[-1,1])put(to,new THREE.CylinderGeometry(.017,.019,.008,16),chrome,x,y+s*h/2,.352).rotation.x=Math.PI/2;};
        front(g,.535,1.435);bar(g,1.36,.2);
        const cold=new THREE.Group();front(cold,1.065,.622);bar(cold,.88,.3,'cold-handle');fuse(THREE,cold);
        const door=new THREE.Group();door.name='cold-door';door.position.set(-W/2,0,.29);g.add(door);
        for(const m of [...cold.children]){m.position.sub(door.position);door.add(m);}
        add(soft(THREE,.17,.03,.01,.004,1),chrome,-.17,1.6,.353);                               // шильдик
        for(const y of[1.161,.082])add(new THREE.CylinderGeometry(.011,.011,.014,12),chrome,-W/2+.03,y,.325);   // петли
        return fuse(THREE,g);
    },
    kitchen_sink(THREE,{paint,metal,tex}){
        const g=new THREE.Group(),{soft,pipe,fuse}=furnitureParts,chrome=metal(0xe6e8ea);
        const steel=new THREE.MeshStandardMaterial({color:0xc6cacd,metalness:.95,roughness:.3});
        const doors=paint(0xf1eee6,.38),inset=paint(0xe9e5db,.42),stone=tex('marble_01',[1,1]);
        const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);g.add(m);return m;};
        const W=.9,D=.6,y=.89;                                                                  // y — верх столешницы
        add(new THREE.BoxGeometry(W,.76,.02),doors,0,.45,-D/2+.01);
        for(const s of[-1,1])add(new THREE.BoxGeometry(.02,.78,D-.03),doors,s*(W/2-.01),.46,-.015);
        add(new THREE.BoxGeometry(W-.04,.02,D-.05),doors,0,.08,-.01);
        add(new THREE.BoxGeometry(W-.03,.78,.01),paint(0xb9b4a9,.8),0,.46,D/2-.035);              // тень в щелях за дверцами
        add(new THREE.BoxGeometry(W-.06,.07,D-.08),paint(0x3a3a3a,.8),0,.035,-.03);
        for(const s of[-1,1]){                                                                   // рамочные дверцы
            const w=W/2-.012,h=.74,x=s*(W/4),z=D/2-.018,f=.062;
            add(new THREE.BoxGeometry(w-.06,h-.06,.012),inset,x,.46,z-.006);
            for(const q of[-1,1]){add(soft(THREE,f,h,.022,.004,1),doors,x+q*(w/2-f/2),.46,z);
                add(soft(THREE,w-2*f+.004,f,.021,.004,1),doors,x,.46+q*(h/2-f/2),z);}
            add(pipe(THREE,[[0,.065,0],[0,.06,.014],[0,.03,.019],[0,-.03,.019],[0,-.06,.014],[0,-.065,0]],.0055,18,8),chrome,s*.045,.66,z+.01);
        }
        // Столешница с круглыми углами выреза, в вырезе — настоящая глубокая чаша.
        const hole=(shape,w,d,r,cz)=>{const a=-w/2,b=w/2,c=cz-d/2,e=cz+d/2;shape.moveTo(a+r,c);shape.lineTo(b-r,c);shape.quadraticCurveTo(b,c,b,c+r);
            shape.lineTo(b,e-r);shape.quadraticCurveTo(b,e,b-r,e);shape.lineTo(a+r,e);shape.quadraticCurveTo(a,e,a,e-r);shape.lineTo(a,c+r);shape.quadraticCurveTo(a,c,a+r,c);return shape;};
        const slab=(shape,cut,h,b)=>{shape.holes.push(cut);const q=new THREE.ExtrudeGeometry(shape,{depth:h,bevelEnabled:b>0,bevelThickness:b,bevelSize:b,bevelSegments:2,curveSegments:8});
            q.rotateX(-Math.PI/2);return q;};
        const bw=.54,bd=.36,bz=-.03;                                                             // чаша: ширина, глубина, центр (ось z экструзии перевёрнута)
        const top=slab(hole(new THREE.Shape(),W+.008,D-.008,.012,0),hole(new THREE.Path(),bw+.034,bd+.034,.06,bz),.028,.006);
        const uv=top.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)+.5,uv.getY(i)+.5);
        add(top,stone,0,y-.034,0);
        add(slab(hole(new THREE.Shape(),bw+.06,bd+.06,.07,bz),hole(new THREE.Path(),bw-.012,bd-.012,.045,bz),.002,.0015),steel,0,y+.0005,0);
        const bowl=soft(THREE,bw,.3,bd,.045,4);                                                  // видна изнутри: грани вывернуты, верх срезан
        {const ix=[...bowl.index.array],p=bowl.attributes.position,n=bowl.attributes.normal,keep=[];
            for(let i=0;i<ix.length;i+=3){if([0,1,2].every(k=>p.getY(ix[i+k])>.05))continue;keep.push(ix[i],ix[i+2],ix[i+1]);}
            for(let i=0;i<p.count;i++){n.setXYZ(i,-n.getX(i),-n.getY(i),-n.getZ(i));if(p.getY(i)>.05)p.setY(i,.15);}
            bowl.setIndex(keep);}
        add(bowl,steel,0,y-.149,-bz);
        add(new THREE.CylinderGeometry(.036,.036,.003,24),chrome,0,y-.297,-bz);
        add(new THREE.CylinderGeometry(.022,.022,.004,20),paint(0x33383a,.5),0,y-.295,-bz);
        // Высокий смеситель: излив над чашей там же, где струя (object-acts.js).
        add(new THREE.CylinderGeometry(.026,.03,.018,24),chrome,0,y+.009,-D/2+.075);
        add(new THREE.CylinderGeometry(.019,.021,.09,20),chrome,0,y+.06,-D/2+.075);
        add(pipe(THREE,[[0,y+.1,-D/2+.075],[0,y+.2,-D/2+.078],[0,y+.262,-D/2+.11],[0,y+.285,-D/2+.162],[0,y+.262,-D/2+.215],[0,y+.2,-.05],[0,y+.165,-.05]],.0115,36,14),chrome,0,0,0);
        add(new THREE.CylinderGeometry(.0145,.0145,.03,16),chrome,0,y+.17,-.05);
        add(pipe(THREE,[[.015,y+.07,-D/2+.075],[.045,y+.075,-D/2+.078],[.085,y+.098,-D/2+.09]],.0065,14,10),chrome,0,0,0);
        return fuse(THREE,g);
    },
    shower_cabin(THREE,{paint,metal,glass,tex}){
        const g=new THREE.Group(),chrome=metal(0xe1e3e5),tiles=tex('long_white_tiles',[1,2]);
        const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);g.add(m);return m;};
        const S=.95,H=2.05,{soft,pipe,fuse}=furnitureParts;
        const white=new THREE.MeshPhysicalMaterial({color:0xf4f4f1,roughness:.18,clearcoat:.6});
        add(soft(THREE,S,.085,S,.02,3),white,0,.0425,0);
        for(const s of[-1,1]){add(soft(THREE,.05,.045,S,.014,2),white,s*(S/2-.025),.0975,0);add(soft(THREE,S,.045,.05,.014,2),white,0,.0975,s*(S/2-.025));}   // бортик поддона
        add(new THREE.CylinderGeometry(.045,.045,.006,20),chrome,0,.088,0);                // слив
        add(new THREE.BoxGeometry(S,H-.12,.05),tiles,0,.12+(H-.12)/2,-S/2+.025);             // стена из плитки
        const pane=new THREE.MeshStandardMaterial({color:0xcfe3ea,metalness:.1,roughness:.05,transparent:true,opacity:.22,depthWrite:false,side:THREE.DoubleSide});
        for(const s of[-1,1])add(new THREE.BoxGeometry(.01,H-.2,S-.06),pane,s*(S/2-.01),.12+(H-.2)/2,.02);
        const door=add(new THREE.BoxGeometry(S*.55,H-.2,.01),pane,-S*.2,.12+(H-.2)/2,S/2-.02);
        for(const s of[-1,1]){add(new THREE.BoxGeometry(.025,H-.18,.025),chrome,s*(S/2-.012),.12+(H-.18)/2,S/2-.015);}
        add(new THREE.BoxGeometry(S,.025,.025),chrome,0,H-.07,S/2-.015);
        add(pipe(THREE,[[0,.16,-.02],[0,.155,.012],[0,.12,.02],[0,-.12,.02],[0,-.155,.012],[0,-.16,-.02]],.009,24,10),chrome,S*.04,1.2,S/2-.036);   // ручка двери
        for(const y of[.32,1.86])add(soft(THREE,.05,.07,.018,.004,1),chrome,-S/2+.045,y,S/2-.02);                                       // петли
        // Стойка и лейка душа
        add(pipe(THREE,[[.18,1,-S/2+.08],[.18,1.5,-S/2+.08],[.18,1.9,-S/2+.08],[.18,1.955,-S/2+.11],[.18,1.968,-S/2+.2],[.18,1.968,-S/2+.31],[.18,1.955,-S/2+.355],[.18,1.93,-S/2+.36]],.0115,48,12),chrome,0,0,0);
        add(new THREE.CylinderGeometry(.03,.11,.018,36),chrome,.18,1.929,-S/2+.36);
        add(new THREE.CylinderGeometry(.11,.108,.01,36),chrome,.18,1.915,-S/2+.36);
        // Термостат с двумя ручками и ручная лейка на шланге.
        add(new THREE.CylinderGeometry(.021,.021,.2,20),chrome,.18,1.02,-S/2+.085).rotation.z=Math.PI/2;
        for(const s of[-1,1])add(new THREE.CylinderGeometry(.027,.027,.045,20),chrome,.18+s*.115,1.02,-S/2+.085).rotation.z=Math.PI/2;
        add(pipe(THREE,[[.14,1.01,-S/2+.09],[.13,.7,-S/2+.09],[.07,.52,-S/2+.09],[0,.66,-S/2+.09],[-.02,1.1,-S/2+.09],[-.02,1.42,-S/2+.09]],.0065,44,8),chrome,0,0,0);
        add(pipe(THREE,[[-.02,1.42,-S/2+.09],[-.02,1.54,-S/2+.095],[-.02,1.6,-S/2+.12]],.011,14,10),chrome,0,0,0);
        const hand=add(new THREE.CylinderGeometry(.045,.03,.022,28),chrome,-.02,1.605,-S/2+.135);hand.rotation.x=1.2;
        add(soft(THREE,.03,.05,.05,.006,1),chrome,-.02,1.46,-S/2+.068);
        return fuse(THREE,g);
    },
    async computer_desk(THREE,{paint,loader}){
        // Стол — модель Amazon Berkeley Objects (CC BY 4.0), ноутбук — Poly Haven.
        const g=new THREE.Group(),H=.75;
        const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);g.add(m);return m;};
        const desk=(await loader.loadAsync('furniture/extra/computer_desk.glb')).scene;
        {const b=new THREE.Box3().setFromObject(desk),c=b.getCenter(new THREE.Vector3());desk.position.set(-c.x,-b.min.y,-c.z);g.add(desk);}
        try{
            const lap=(await loader.loadAsync('furniture/extra/classic_laptop.glb')).scene;
            const b=new THREE.Box3().setFromObject(lap),c=b.getCenter(new THREE.Vector3());
            lap.position.set(-.12-c.x,H-b.min.y,-.02-c.z);g.add(lap);
        }catch{}
        // Мышка
        const mouse=add(new THREE.SphereGeometry(.03,14,10),paint(0x3a3c3f,.35),.28,H+.012,.08);mouse.scale.set(.75,.45,1.15);
        return g;
    },
    async toy_box(THREE,{wood,paint,loader}){
        const g=new THREE.Group(),pine=wood('brown_planks_09',[1,.32]);
        const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);g.add(m);return m;};
        const W=.64,D=.45,H=.4,t=.024,{soft,pipe,fuse}=furnitureParts;
        // Ящик из отдельных досок с мягкими краями, по углам стойки, по бокам верёвочные ручки.
        add(new THREE.BoxGeometry(W-.04,t,D-.04),pine,0,.045,0);
        for(let i=0;i<3;i++){const h=(H-.02)/3,y=.03+h*(i+.5);
            for(const s of[-1,1]){add(soft(THREE,W,h-.006,t,.005,1),pine,0,y,s*(D/2-t/2));add(soft(THREE,t,h-.006,D-2*t,.005,1),pine,s*(W/2-t/2),y,0);}}
        for(const s of[-1,1])for(const q of[-1,1])add(soft(THREE,.04,H+.005,.04,.006,1),pine,s*(W/2-t-.02),(H+.005)/2,q*(D/2-t-.02));
        const rope=paint(0xc2a475,.95);
        for(const s of[-1,1])add(pipe(THREE,[[0,.03,-.09],[s*.022,.02,-.085],[s*.03,-.03,-.05],[s*.032,-.045,0],[s*.03,-.03,.05],[s*.022,.02,.085],[0,.03,.09]],.009,26,8),rope,s*(W/2),.3,0);
        add(new THREE.BoxGeometry(W-.06,.01,D-.06),paint(0x8f7d64,.95),0,H-.1,0);                 // игрушек много: дна не видно
        const put=async(file,size,x,y,z,ry=0,rx=0)=>{try{
            const o=(await loader.loadAsync('furniture/extra/'+file+'.glb')).scene;
            const b=new THREE.Box3().setFromObject(o),sz=b.getSize(new THREE.Vector3()),k=size/Math.max(sz.x,sz.y,sz.z),c=b.getCenter(new THREE.Vector3());
            const w=new THREE.Group();o.position.set(-c.x,-c.y,-c.z);w.add(o);w.scale.setScalar(k);w.position.set(x,y,z);w.rotation.set(rx,ry,0);g.add(w);
        }catch{}};
        await Promise.all([put('football',.24,-.12,H-.02,0,.4,.3),put('rubber_duck_toy',.13,.17,H-.02,-.06,-.6),put('rubber_duck_toy',.1,.24,H-.05,-.15,.9)]);
        // Кубики
        const cols=[0xb8473d,0x3f6fa6,0xd8b23f];
        cols.forEach((c,i)=>{const cube=add(soft(THREE,.07,.07,.07,.007,1),paint(c,.5),.02+i*.07,H-.02+(i%2)*.02,.13);cube.rotation.y=i*.5;});
        return fuse(THREE,g);
    },
};
