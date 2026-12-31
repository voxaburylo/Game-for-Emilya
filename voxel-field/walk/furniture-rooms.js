'use strict';
// Мебель для ванной и прихожей (12.12.2026, доработана 31.12): унитаз, ванна, раковина, полотенцесушитель,
// стиральная машина; вешалка-стойка, настенная вешалка, коврик. Обувница — модель hall_shoe_cabinet.glb. Скамья — модель Poly Haven
// (painted_wooden_bench, CC0). Остальное собрано из простых форм: фаянс — гладкий белый с блеском,
// хром, дерево и ткань — фактуры Poly Haven (oak_veneer_01, long_white_tiles, terry_cloth, hessian_380).
// Как у всей мебели: лицом к комнате смотрит +Z, спиной к стене −Z, стоит на y=0.
furnitureKinds.wallBack.push('bath_toilet','bath_tub','bath_basin','bath_washer','hall_shoe_cabinet');
furnitureKinds.wallHang.push('bath_towel_rail','hall_wall_hooks');
Object.assign(furnitureSpecial,{bath_toilet:70,bath_tub:140,bath_basin:60,bath_towel_rail:25,bath_washer:110,
    hall_coat_stand:30,hall_wall_hooks:20,hall_shoe_cabinet:55,painted_wooden_bench:45,hall_doormat:10,painted_wooden_stool:15,wooden_stool_01:15,Rockingchair_01:70});
(()=>{
    let porcelainMat=null,chromeMat=null,terryMat=null,terryStripe=null,screenMat=null,drumMat=null;
    const towelCloth=(THREE,tex)=>terryMat||(terryMat=Object.assign(tex('terry_cloth',[1.6,1.6]).clone(),{side:THREE.DoubleSide}));
    const porcelain=THREE=>porcelainMat||(porcelainMat=new THREE.MeshPhysicalMaterial({color:0xf6f5f1,roughness:.16,metalness:0,clearcoat:.8,clearcoatRoughness:.12}));
    const chrome=THREE=>chromeMat||(chromeMat=new THREE.MeshStandardMaterial({color:0xe4e6e8,metalness:1,roughness:.14}));
    // Тело вращения: профиль [[радиус, высота], …], по ширине/глубине можно сплюснуть.
    function lathe(THREE,profile,mat,sx=1,sz=1,seg=40){
        const geo=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),seg);geo.computeVertexNormals();
        const m=new THREE.Mesh(geo,mat);m.scale.set(sx,1,sz);return m;
    }
    // Брусок со скруглёнными углами (вид сверху), высота h.
    function rounded(THREE,w,d,h,r,mat,bevel=.008){
        const s=new THREE.Shape(),x=-w/2+bevel,y=-d/2+bevel,W=w-2*bevel,D=d-2*bevel,R=Math.min(r,W/2,D/2);
        s.moveTo(x+R,y);s.lineTo(x+W-R,y);s.quadraticCurveTo(x+W,y,x+W,y+R);s.lineTo(x+W,y+D-R);s.quadraticCurveTo(x+W,y+D,x+W-R,y+D);
        s.lineTo(x+R,y+D);s.quadraticCurveTo(x,y+D,x,y+D-R);s.lineTo(x,y+R);s.quadraticCurveTo(x,y,x+R,y);
        const geo=new THREE.ExtrudeGeometry(s,{depth:h-2*bevel,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel,bevelSegments:3,curveSegments:10});
        geo.rotateX(-Math.PI/2);geo.translate(0,bevel,0);
        return new THREE.Mesh(geo,mat);
    }
    const at=(m,x,y,z)=>{m.position.set(x,y,z);return m;};
    Object.assign(globalThis.furnitureBuilds||(globalThis.furnitureBuilds={}),{
        // ---------- ванная ----------
        bath_toilet(THREE,{paint}){
            const g=new THREE.Group(),white=porcelain(THREE),steel=chrome(THREE);
            // Ножка-постамент: овальная, к полу чуть уже.
            g.add(at(lathe(THREE,[[0,0],[.125,0],[.12,.04],[.115,.16],[.13,.26],[.16,.32],[0,.32]],white,.85,1.15),0,0,.06));
            // Чаша: снаружи шире кверху, внутри воронка с водой.
            const bowl=lathe(THREE,[[.15,.25],[.18,.33],[.195,.385],[.19,.4],[.165,.395],[.13,.33],[.07,.25],[.04,.22],[0,.215]],white,.95,1.25);
            bowl.material=white;bowl.material.side=THREE.DoubleSide;g.add(at(bowl,0,0,.1));
            const water=new THREE.Mesh(new THREE.CircleGeometry(.065,24),new THREE.MeshPhysicalMaterial({color:0x9fc7cf,roughness:.02,transmission:0,transparent:true,opacity:.75,clearcoat:1}));
            water.rotation.x=-Math.PI/2;water.scale.set(.95,1.25,1);g.add(at(water,0,.25,.11));
            // Сиденье — белое кольцо, крышка поднята и стоит у бачка.
            const ring=new THREE.Mesh(new THREE.TorusGeometry(.148,.024,12,40),white);ring.rotation.x=Math.PI/2;ring.scale.set(.98,1.28,.55);g.add(at(ring,0,.418,.1));
            const lid=new THREE.Mesh(new THREE.CylinderGeometry(.175,.175,.022,40),white);lid.scale.set(.95,1,1.22);lid.rotation.x=-Math.PI/2+.18;g.add(at(lid,0,.6,-.115));
            for(const s of[-1,1]){const h=at(new THREE.Mesh(new THREE.CylinderGeometry(.012,.012,.04,10),steel),s*.09,.425,-.09);h.rotation.z=Math.PI/2;g.add(h);}
            // Бачок со скруглёнными углами, крышка бачка и кнопка смыва.
            g.add(at(rounded(THREE,.38,.17,.37,.035,white,.012),0,.43,-.255));
            g.add(at(rounded(THREE,.4,.19,.035,.04,white,.01),0,.795,-.255));
            const btn=new THREE.Mesh(new THREE.CylinderGeometry(.028,.028,.012,24),steel);g.add(at(btn,0,.833,-.25));
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.3,.12,.1),white),0,.37,-.27));   // переход от чаши к бачку
            return g;
        },
        // Ванна на лапах — модель Mareck «Contemporary Bathroom» (CC0). Напольный кран стоит у стены, посередине.
        async bath_tub(THREE,{loader}){
            const g=new THREE.Group(),steel=chrome(THREE),{pipe,fuse}=furnitureParts,tub=(await loader.loadAsync('furniture/extra/bathtub.glb')).scene;
            tub.traverse(o=>{if(o.isMesh)o.material=o.material.name==='chrome'?steel:Object.assign(porcelain(THREE),{side:THREE.DoubleSide});});
            g.add(at(tub,0,0,.012));
            const z=-.362,put=(geo,x,y,q)=>g.add(at(new THREE.Mesh(geo,steel),x,y,q));
            for(const s of[-1,1]){
                put(new THREE.CylinderGeometry(.011,.011,.64,14),s*.075,.32,z);put(new THREE.CylinderGeometry(.026,.028,.01,20),s*.075,.005,z);
                put(new THREE.CylinderGeometry(.018,.018,.05,18),s*.075,.655,z);
                for(const q of[0,Math.PI/2]){const k=new THREE.Mesh(new THREE.CapsuleGeometry(.006,.05,4,8),steel);k.rotation.set(Math.PI/2,q,0,'YXZ');g.add(at(k,s*.075,.69,z));}
            }
            put(pipe(THREE,[[-.075,.64,0],[0,.645,0],[.075,.64,0]],.013,12,12),0,0,z);
            put(pipe(THREE,[[0,.645,0],[0,.685,.012],[0,.7,.06],[0,.695,.13],[0,.665,.165],[0,.64,.168]],.0125,30,14),0,0,z);
            return fuse(THREE,g);
        },
        bath_basin(THREE){
            const g=new THREE.Group(),white=porcelain(THREE),steel=chrome(THREE);
            // Пьедестал-колонна.
            g.add(at(lathe(THREE,[[0,0],[.12,0],[.115,.03],[.085,.1],[.07,.4],[.075,.62],[.11,.7],[0,.7]],white,1,.9),0,0,-.07));
            // Раковина: снаружи гладкая, внутри глубокая чаша, широкий бортик.
            const bowl=lathe(THREE,[[.1,.66],[.2,.74],[.27,.82],[.285,.86],[.28,.875],[.24,.872],[.2,.84],[.12,.78],[.03,.765],[0,.765]],white,1.05,.78,48);
            bowl.material=porcelain(THREE);g.add(at(bowl,0,0,-.03));
            g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.02,.02,.004,16),steel),0,.768,-.03));
            // Смеситель: круглая розетка, изогнутый излив, рычаг.
            {const {pipe}=furnitureParts,put=(geo,x,y,z)=>g.add(at(new THREE.Mesh(geo,steel),x,y,z));
                put(new THREE.CylinderGeometry(.026,.03,.012,24),0,.878,-.215);put(new THREE.CylinderGeometry(.019,.022,.1,20),0,.93,-.215);
                put(pipe(THREE,[[0,.97,-.215],[0,1.02,-.212],[0,1.045,-.18],[0,1.04,-.135],[0,1.005,-.108],[0,.975,-.104]],.0105,30,14),0,0,0);
                put(pipe(THREE,[[.014,.95,-.215],[.045,.955,-.215],[.078,.972,-.21]],.006,12,10),0,0,0);}
            // Кусочек мыла на бортике.
            const soap=new THREE.Mesh(furnitureParts.soft(THREE,.07,.024,.045,.01,2),new THREE.MeshStandardMaterial({color:0xd9e8d2,roughness:.6}));soap.rotation.y=.3;g.add(at(soap,.22,.885,-.12));
            return g;
        },
        bath_towel_rail(THREE,{tex}){
            const g=new THREE.Group(),steel=chrome(THREE),W=.5,H=.8;
            for(const s of[-1,1])g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.014,.014,H,14),steel),s*W/2,H/2,0));
            for(let i=0;i<6;i++){const b=new THREE.Mesh(new THREE.CylinderGeometry(.01,.01,W,12),steel);b.rotation.z=Math.PI/2;g.add(at(b,0,.08+i*(H-.14)/5,0));}
            for(const s of[-1,1])for(const y of[.12,H-.12]){const st=new THREE.Mesh(new THREE.CylinderGeometry(.009,.009,.05,10),steel);st.rotation.x=Math.PI/2;g.add(at(st,s*W/2,y,-.035));}
            // Полотенце перекинуто через перекладину: одна ткань, спереди длиннее, с мягкими складками.
            const top=.08+4*(H-.14)/5,tw=W*.62,nx=28,ny=48,front=.4,back=.27,R=.016,arc=Math.PI*R,all=front+arc+back;
            const pos=[],uv=[],ix=[],band=[];                                    // band — светлая тканая полоса у края
            for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
                const u=i/nx,d=all*j/ny,a=(d-front)/R;
                const hang=d<front?front-d:d>front+arc?d-front-arc:0;
                const fold=Math.min(1,hang/.12)*(.0042*Math.sin(u*15+.6)+.0026*Math.sin(u*31+hang*9));
                const y=d<front?top-hang:d>front+arc?top-hang:top+Math.sin(a)*R;
                const z=d<front?R+fold+hang*.012:d>front+arc?-R-fold*.6:Math.cos(a)*R;
                pos.push(-.02+(u-.5)*tw*(1-.035*Math.min(1,hang/front)),y,z);uv.push(u,d/tw);
                if(i<nx&&j<ny){const k=j*(nx+1)+i;(j===3||j===4||j===6?band:ix).push(k,k+1,k+nx+1,k+1,k+nx+2,k+nx+1);}
            }
            const cloth=new THREE.BufferGeometry();cloth.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
            cloth.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));cloth.setIndex([...ix,...band]);cloth.computeVertexNormals();cloth.setIndex(ix);
            const terry=towelCloth(THREE,tex);g.add(new THREE.Mesh(cloth,terry));
            const edge=cloth.clone();edge.setIndex(band);
            g.add(new THREE.Mesh(edge,terryStripe||(terryStripe=Object.assign(terry.clone(),{map:null,color:new THREE.Color(0xe8ecef)}))));
            furnitureParts.fuse(THREE,g);
            return g;
        },
        bath_washer(THREE,{paint}){
            const g=new THREE.Group(),steel=chrome(THREE),{soft,pipe,fuse}=furnitureParts,W=.6,H=.85,F=.27;   // F — передняя стенка
            const enamel=new THREE.MeshPhysicalMaterial({color:0xf2f2ef,roughness:.28,clearcoat:.5});
            const plastic=paint(0xe2e3e0,.35),dark=paint(0x2b2e30,.5),put=(geo,mat,x,y,z)=>{const m=at(new THREE.Mesh(geo,mat),x,y,z);g.add(m);return m;};
            put(soft(THREE,W,H-.061,.56,.012,2),enamel,0,.025+(H-.061)/2,-.01);
            put(soft(THREE,W,.032,.565,.01,2),enamel,0,H-.016,-.0075);                                 // крышка отдельной плитой
            put(new THREE.BoxGeometry(W-.014,.012,.54),dark,0,H-.034,-.012);                            // щель под крышкой
            for(const s of[-1,1])for(const q of[-1,1])put(new THREE.CylinderGeometry(.02,.024,.03,14),dark,s*(W/2-.06),.015,-.01+q*.22);
            // Панель: лоток для порошка, экран, кнопки, ручка программ.
            put(soft(THREE,W-.012,.104,.014,.005,1),plastic,0,H-.103,F+.002);
            put(soft(THREE,.15,.078,.012,.005,1),enamel,-.205,H-.103,F+.007);put(soft(THREE,.09,.014,.008,.004,1),dark,-.205,H-.126,F+.0125);
            put(soft(THREE,.12,.044,.008,.004,1),new THREE.MeshStandardMaterial({color:0x101719,roughness:.12}),-.03,H-.095,F+.0095);
            for(let i=0;i<3;i++)put(new THREE.BoxGeometry(.009,.016,.002),screenMat||(screenMat=new THREE.MeshBasicMaterial({color:0x7fe0d0})),-.055+i*.018+(i>0?.008:0),H-.094,F+.0142);
            for(let i=0;i<4;i++)put(new THREE.CylinderGeometry(.0065,.0065,.006,14),steel,-.075+i*.03,H-.133,F+.0105).rotation.x=Math.PI/2;
            put(new THREE.CylinderGeometry(.036,.038,.008,32),plastic,.17,H-.103,F+.011).rotation.x=Math.PI/2;
            put(new THREE.CylinderGeometry(.026,.029,.022,32),steel,.17,H-.103,F+.02).rotation.x=Math.PI/2;
            put(new THREE.BoxGeometry(.004,.018,.003),dark,.17,H-.092,F+.032);
            // Люк: пластиковый обод, хромовое кольцо и выпуклое тёмное стекло.
            const ring=(profile,mat,y=.39)=>{const m=lathe(THREE,profile,mat,1,1,48);m.rotation.x=Math.PI/2;g.add(at(m,0,y,F));return m;};
            ring([[.2,-.004],[.203,.008],[.198,.018],[.182,.023],[.176,.016]],plastic);
            ring([[.177,.01],[.176,.026],[.168,.034],[.157,.032],[.15,.022],[.146,.006]],steel);
            ring([[0,.03],[.05,.028],[.095,.021],[.13,.011],[.15,.002]].reverse(),drumMat||(drumMat=new THREE.MeshPhysicalMaterial({color:0x4c585d,roughness:.07,metalness:.85,clearcoat:1,clearcoatRoughness:.03})));
            put(pipe(THREE,[[0,.055,-.008],[.004,.04,.01],[.006,0,.014],[.004,-.04,.01],[0,-.055,-.008]],.009,18,10),plastic,.187,.39,F+.02);
            put(soft(THREE,.13,.07,.006,.003,1),plastic,.2,.085,F+.0005);                               // лючок фильтра
            return fuse(THREE,g);
        },
        // ---------- прихожая ----------
        hall_coat_stand(THREE,{wood,paint}){
            const g=new THREE.Group(),oak=wood('oak_veneer_01',[.4,3]),iron=paint(0x262626,.45);
            g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.026,.032,1.78,20),oak),0,.89,0));
            g.add(at(new THREE.Mesh(new THREE.SphereGeometry(.04,18,12),oak),0,1.8,0));
            for(let i=0;i<4;i++){                                   // ножки-лапы
                const a=i*Math.PI/2+Math.PI/4,leg=new THREE.Mesh(new THREE.BoxGeometry(.035,.035,.34),oak);
                leg.position.set(Math.sin(a)*.15,.075,Math.cos(a)*.15);leg.rotation.order='YXZ';leg.rotation.y=a;leg.rotation.x=.45;g.add(leg);
                g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.018,.018,.012,10),iron),Math.sin(a)*.3,.006,Math.cos(a)*.3));
            }
            for(let i=0;i<6;i++){                                   // крючки в два яруса
                const a=i*Math.PI/3,y=i%2?1.62:1.7,hook=new THREE.Mesh(new THREE.TorusGeometry(.065,.01,8,18,Math.PI*1.2),iron);
                hook.position.set(Math.sin(a)*.07,y,Math.cos(a)*.07);hook.rotation.y=a+Math.PI/2;hook.rotation.z=Math.PI*.6;g.add(hook);
                g.add(at(new THREE.Mesh(new THREE.SphereGeometry(.012,10,8),iron),Math.sin(a)*.14,y+.045,Math.cos(a)*.14));
            }
            return g;
        },
        // Планка с крючками — модель Amazon Berkeley Objects (CC BY 4.0), над ней полочка.
        async hall_wall_hooks(THREE,{wood,paint,loader}){
            const g=new THREE.Group(),oak=wood('dark_wood',[1,.25]),iron=paint(0x262626,.45),W=.9,{soft,pipe,fuse}=furnitureParts;
            const rail=(await loader.loadAsync('furniture/extra/wall_hooks.glb')).scene,b=new THREE.Box3().setFromObject(rail),c=b.getCenter(new THREE.Vector3());
            rail.position.set(-c.x,-b.min.y,-.02-b.min.z);g.add(rail);
            g.add(at(new THREE.Mesh(soft(THREE,W+.04,.024,.2,.006,2),oak),0,.3,.08));
            for(const s of[-1,1]){const x=s*(W/2-.07);
                g.add(at(new THREE.Mesh(soft(THREE,.022,.13,.008,.002,1),iron),x,.225,-.016));
                g.add(new THREE.Mesh(pipe(THREE,[[x,.175,-.012],[x,.185,.03],[x,.23,.095],[x,.285,.135]],.006,16,8),iron));}
            return fuse(THREE,g);
        },
        hall_doormat(THREE,{wood}){
            const g=new THREE.Group(),mat=tex2(THREE,'hessian_380',0xd2b48e,wood,[2,1.3]),edge=tex2(THREE,'hessian_380',0x5a4632,wood,[2,.15]);
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.796,.014,.496),mat),0,.007,0));
            for(const s of[-1,1]){g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.8,.016,.04),edge),0,.008,s*.23));g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.04,.016,.5),edge),s*.38,.008,0));}
            return g;
        },
    });
    // Ткань Poly Haven нужного цвета (копия материала с оттенком).
    const tinted=new Map();
    function tex2(THREE,name,color,wood,rep=[1,2]){
        const k=name+color+rep;if(tinted.has(k))return tinted.get(k);
        const m=wood(name,rep).clone();m.color=new THREE.Color(color);tinted.set(k,m);return m;
    }
})();
