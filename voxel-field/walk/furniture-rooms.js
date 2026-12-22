'use strict';
// Мебель для ванной и прихожей (12.12.2026): унитаз, ванна, раковина, полотенцесушитель,
// стиральная машина; вешалка-стойка, настенная вешалка, обувница, коврик. Скамья — модель Poly Haven
// (painted_wooden_bench, CC0). Остальное собрано из простых форм: фаянс — гладкий белый с блеском,
// хром, дерево и ткань — фактуры Poly Haven (oak_veneer_01, long_white_tiles, terry_cloth, hessian_380).
// Как у всей мебели: лицом к комнате смотрит +Z, спиной к стене −Z, стоит на y=0.
furnitureKinds.wallBack.push('bath_toilet','bath_tub','bath_basin','bath_washer','hall_shoe_cabinet');
furnitureKinds.wallHang.push('bath_towel_rail','hall_wall_hooks');
Object.assign(furnitureSpecial,{bath_toilet:70,bath_tub:140,bath_basin:60,bath_towel_rail:25,bath_washer:110,
    hall_coat_stand:30,hall_wall_hooks:20,hall_shoe_cabinet:55,painted_wooden_bench:45,hall_doormat:10,painted_wooden_stool:15,wooden_stool_01:15,Rockingchair_01:70});
(()=>{
    let porcelainMat=null,chromeMat=null;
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
        bath_tub(THREE,{paint,tex}){
            const g=new THREE.Group(),white=porcelain(THREE),steel=chrome(THREE),tiles=tex('long_white_tiles',[2,.7]);
            const L=1.7,W=.76,H=.56;
            // Боковины из белой плитки, сверху — фаянсовый бортик.
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(L,H-.04,W),tiles),0,(H-.04)/2,0));
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(L-.06,.06,W-.06),paint(0x3b3d3f,.9)),0,.03,0)); // цоколь в тени
            const rim=new THREE.Shape();const r=.09;
            rim.moveTo(-L/2,-W/2);rim.lineTo(L/2,-W/2);rim.lineTo(L/2,W/2);rim.lineTo(-L/2,W/2);rim.lineTo(-L/2,-W/2);
            const hole=new THREE.Path(),hx=L/2-.08,hz=W/2-.08;
            hole.moveTo(-hx+r,-hz);hole.lineTo(hx-r,-hz);hole.quadraticCurveTo(hx,-hz,hx,-hz+r);hole.lineTo(hx,hz-r);hole.quadraticCurveTo(hx,hz,hx-r,hz);
            hole.lineTo(-hx+r,hz);hole.quadraticCurveTo(-hx,hz,-hx,hz-r);hole.lineTo(-hx,-hz+r);hole.quadraticCurveTo(-hx,-hz,-hx+r,-hz);rim.holes.push(hole);
            const rg=new THREE.ExtrudeGeometry(rim,{depth:.04,bevelEnabled:true,bevelThickness:.008,bevelSize:.008,bevelSegments:3,curveSegments:12});rg.rotateX(-Math.PI/2);
            g.add(at(new THREE.Mesh(rg,white),0,H-.048,0));
            // Чаша: скруглённая коробка, видна изнутри (внутренние стороны и дно).
            const basin=rounded(THREE,L-.17,W-.17,.46,.09,new THREE.MeshPhysicalMaterial({color:0xf3f2ee,roughness:.12,clearcoat:.8,side:THREE.BackSide}),.05);
            g.add(at(basin,0,H-.5,0));
            g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.03,.03,.004,20),steel),L/2-.3,H-.496,0));     // слив
            // Смеситель у короткой стороны: излив и два вентиля.
            const spout=new THREE.Mesh(new THREE.CylinderGeometry(.016,.016,.16,14),steel);spout.rotation.z=Math.PI/2;g.add(at(spout,-L/2+.12,H+.09,0));
            g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.022,.026,.09,14),steel),-L/2+.04,H+.04,0));
            g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.013,.01,.03,12),steel),-L/2+.2,H+.075,0));
            for(const s of[-1,1]){g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.012,.012,.06,10),steel),-L/2+.04,H+.03,s*.1));
                const k=new THREE.Mesh(new THREE.SphereGeometry(.025,14,10),steel);k.scale.set(1,.55,1);g.add(at(k,-L/2+.04,H+.065,s*.1));}
            return g;
        },
        bath_basin(THREE){
            const g=new THREE.Group(),white=porcelain(THREE),steel=chrome(THREE);
            // Пьедестал-колонна.
            g.add(at(lathe(THREE,[[0,0],[.12,0],[.115,.03],[.085,.1],[.07,.4],[.075,.62],[.11,.7],[0,.7]],white,1,.9),0,0,-.07));
            // Раковина: снаружи гладкая, внутри глубокая чаша, широкий бортик.
            const bowl=lathe(THREE,[[.1,.66],[.2,.74],[.27,.82],[.285,.86],[.28,.875],[.24,.872],[.2,.84],[.12,.78],[.03,.765],[0,.765]],white,1.05,.78,48);
            bowl.material=porcelain(THREE);g.add(at(bowl,0,0,-.03));
            g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.02,.02,.004,16),steel),0,.768,-.03));
            // Смеситель: стойка, изогнутый излив, рычаг.
            g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.022,.025,.13,16),steel),0,.935,-.22));
            const arc=new THREE.Mesh(new THREE.TorusGeometry(.06,.011,10,22,Math.PI),steel);arc.rotation.y=Math.PI/2;g.add(at(arc,0,1,-.16));
            g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.011,.009,.03,10),steel),0,.985,-.1));
            const lever=new THREE.Mesh(new THREE.BoxGeometry(.012,.012,.08),steel);lever.rotation.x=-.4;g.add(at(lever,0,1.01,-.25));
            // Кусочек мыла на бортике.
            const soap=new THREE.Mesh(new THREE.BoxGeometry(.07,.022,.045),new THREE.MeshStandardMaterial({color:0xd9e8d2,roughness:.6}));soap.rotation.y=.3;g.add(at(soap,.22,.885,-.12));
            return g;
        },
        bath_towel_rail(THREE,{tex}){
            const g=new THREE.Group(),steel=chrome(THREE),W=.5,H=.8;
            for(const s of[-1,1])g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.014,.014,H,14),steel),s*W/2,H/2,0));
            for(let i=0;i<6;i++){const b=new THREE.Mesh(new THREE.CylinderGeometry(.01,.01,W,12),steel);b.rotation.z=Math.PI/2;g.add(at(b,0,.08+i*(H-.14)/5,0));}
            for(const s of[-1,1])for(const y of[.12,H-.12]){const st=new THREE.Mesh(new THREE.CylinderGeometry(.009,.009,.05,10),steel);st.rotation.x=Math.PI/2;g.add(at(st,s*W/2,y,-.035));}
            // Полотенце перекинуто через перекладину: две половинки и мягкий сгиб сверху.
            const towel=tex('terry_cloth',[1,1.5]);
            const top=.08+4*(H-.14)/5;
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W*.62,.36,.012),towel),-.02,top-.18,.022));
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W*.62,.26,.012),towel),-.02,top-.13,-.02));
            const fold=new THREE.Mesh(new THREE.CylinderGeometry(.022,.022,W*.62,14,1,false,0,Math.PI),towel);fold.rotation.z=Math.PI/2;fold.rotation.x=-Math.PI/2;g.add(at(fold,-.02,top,0));
            return g;
        },
        bath_washer(THREE,{paint}){
            const g=new THREE.Group(),steel=chrome(THREE),W=.6,D=.58,H=.85;
            const enamel=new THREE.MeshPhysicalMaterial({color:0xf2f2ef,roughness:.3,clearcoat:.5});
            g.add(at(rounded(THREE,W,D,H,.03,enamel,.012),0,0,0));
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W-.03,.1,.01),paint(0xe6e6e2,.35)),0,H-.07,D/2+.002));       // панель
            const dial=new THREE.Mesh(new THREE.CylinderGeometry(.03,.03,.025,28),steel);dial.rotation.x=Math.PI/2;g.add(at(dial,.17,H-.07,D/2+.012));
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.1,.035,.006),new THREE.MeshStandardMaterial({color:0x1f2a2c,roughness:.2,emissive:0x0d3a2a,emissiveIntensity:.6})),.03,H-.07,D/2+.008));
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.15,.06,.008),paint(0xdcdcd8,.35)),-.19,H-.07,D/2+.006));       // лоток для порошка
            // Круглая дверца: хромовое кольцо и тёмное стекло.
            const ringM=new THREE.Mesh(new THREE.TorusGeometry(.165,.025,14,48),steel);g.add(at(ringM,0,.4,D/2+.018));
            const glass=new THREE.Mesh(new THREE.CircleGeometry(.15,40),new THREE.MeshPhysicalMaterial({color:0x2a3438,roughness:.05,metalness:.2,clearcoat:1}));g.add(at(glass,0,.4,D/2+.02));
            const handle=new THREE.Mesh(new THREE.BoxGeometry(.03,.08,.02),paint(0xbfc2c4,.3));g.add(at(handle,.17,.4,D/2+.03));
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W-.04,.04,.01),paint(0x2c2c2c,.8)),0,.02,D/2-.01));
            return g;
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
        hall_wall_hooks(THREE,{wood,paint}){
            const g=new THREE.Group(),oak=wood('oak_veneer_01',[2,.3]),iron=paint(0x262626,.45),W=.9;
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W,.12,.022),oak),0,.06,0));
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W+.04,.025,.2),oak),0,.3,.08));              // полочка
            for(const s of[-1,1]){const br=new THREE.Mesh(new THREE.BoxGeometry(.02,.16,.16),iron);g.add(at(br,s*(W/2-.08),.21,.07));}
            for(let i=0;i<5;i++){
                const x=-W/2+.1+i*(W-.2)/4;
                const stem=new THREE.Mesh(new THREE.CylinderGeometry(.008,.008,.07,10),iron);stem.rotation.x=Math.PI/2;g.add(at(stem,x,.07,.045));
                const tip=new THREE.Mesh(new THREE.TorusGeometry(.03,.008,8,14,Math.PI),iron);tip.rotation.y=Math.PI/2;tip.rotation.z=Math.PI;g.add(at(tip,x,.1,.075));
            }
            return g;
        },
        hall_shoe_cabinet(THREE,{wood,paint}){
            const g=new THREE.Group(),oak=wood('oak_veneer_01',[1,.4]),white=paint(0xf1efe8,.4),W=.9,D=.32,H=.92;
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W,H-.06,D),white),0,(H-.06)/2+.03,0));
            g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W+.02,.03,D+.03),oak),0,H+.0,0.005));
            for(const s of[-1,1])g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.04,.04,.04),paint(0x2a2a2a,.6)),s*(W/2-.05),.02,0));
            // две откидные дверцы с тенью-щелью и ручками
            for(const y of[.25,.62]){
                g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W-.04,.34,.012),white),0,y,D/2+.006));
                g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W-.03,.006,.01),paint(0x9a978e,.8)),0,y+.177,D/2+.004));
                g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.16,.018,.02),chrome(THREE)),0,y+.13,D/2+.022));
            }
            // ключница-тарелочка сверху
            const tray=new THREE.Mesh(new THREE.CylinderGeometry(.09,.07,.025,28),paint(0x7a5a3c,.5));g.add(at(tray,.25,H+.028,0));
            return g;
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
