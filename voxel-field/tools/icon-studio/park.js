// Что продаёт тележка в парке по сезонам и значки площадки (walk/season-park.js, 22.12.2026).
// Маленькие 3D-сценки только для снимков: в саму игру они не попадают.
window.iconPark=(()=>{
    const T=THREE;
    const M=(color,o={})=>new T.MeshStandardMaterial({color,roughness:.5,...o});
    const glass=()=>new T.MeshPhysicalMaterial({color:0xe9f4f6,roughness:.05,transparent:true,opacity:.28,side:T.DoubleSide,depthWrite:false});
    const add=(g,geo,m,x=0,y=0,z=0,rx=0,ry=0,rz=0)=>{const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.rotation.set(rx,ry,rz);o.castShadow=o.receiveShadow=true;g.add(o);return o;};
    const pic=url=>new Promise(ok=>new T.TextureLoader().load(url,t=>{t.colorSpace=T.SRGBColorSpace;ok(t);},undefined,()=>ok(null)));
    const turned=(pts,n=40)=>new T.LatheGeometry(pts.map(p=>new T.Vector2(...p)),n);
    function slice(g,rind,flesh,x,y,z,r,rx=0,ry=0){
        const s=new T.Group();s.position.set(x,y,z);s.rotation.set(rx,ry,0);g.add(s);
        add(s,new T.CylinderGeometry(r,r,r*.2,36),M(rind));add(s,new T.CylinderGeometry(r*.9,r*.9,r*.21,36),M(0xfff3cf));
        for(let i=0;i<8;i++){const a=i*Math.PI/4;add(s,new T.CylinderGeometry(r*.8,r*.8,r*.23,8,1,false,a+.07,Math.PI/4-.14),M(flesh,{roughness:.25}));}
    }
    function mug(g,color,drink){
        add(g,turned([[0,0],[.26,0],[.29,.03],[.3,.6],[.28,.62],[.26,.6],[.25,.08],[0,.07]]),M(color,{roughness:.28}));
        add(g,new T.TorusGeometry(.17,.042,14,30,Math.PI*1.15),M(color,{roughness:.28}),.28,.31,0,0,0,-Math.PI*.575);
        add(g,new T.CylinderGeometry(.262,.262,.01,36),M(drink,{roughness:.12}),0,.555,0);
    }
    function tumbler(g,drink){
        const d=add(g,turned([[0,.03],[.19,.03],[.25,.62],[0,.62]]),M(drink,{roughness:.1,transparent:true,opacity:.93}));d.castShadow=true;
        add(g,turned([[.2,0],[.215,.02],[.28,.78],[.265,.78],[.2,.04],[0,.03]]),glass()).castShadow=false;
        add(g,new T.CylinderGeometry(.022,.022,.95,12),M(0xe2483d),.08,.62,.02,.05,0,-.2);
    }
    const make={
        mulled(g){mug(g,0xb5332c,0x6d0f22);slice(g,0xf08a24,0xf7a23a,-.06,.6,.04,.17,.25,.3);
            for(const s of [-1,1])add(g,new T.CylinderGeometry(.024,.024,.62,10),M(0x8a5229,{roughness:.9}),.1+s*.02,.66,-.08+s*.02,.12,0,-.35);
            for(const [x,z] of [[.14,.13],[-.2,.12],[.02,.19]])add(g,new T.SphereGeometry(.036,14,10),M(0xc4142c,{roughness:.2}),x,.57,z);},
        cocoa(g){mug(g,0xf1e7d3,0x5a321c);for(const [x,z,r] of [[-.1,.06,.3],[.08,.1,1],[0,-.1,.7],[.13,-.06,.2]])add(g,new T.CapsuleGeometry(.05,.05,6,12),M(0xfff8f1,{roughness:.9}),x,.59,z,1.3,r,0);},
        tea(g){tumbler2(g,0xb5591a);slice(g,0xf4cf2d,0xfbe37a,.02,.52,.03,.17,.3,0);},
        juice(g){tumbler(g,0xe9a52c);apple(g,-.42,.0,.16,.23);},
        lemonade(g){tumbler(g,0xf6e58b);slice(g,0xf4cf2d,0xfbe37a,-.27,.72,.02,.16,Math.PI/2,.5);
            for(const [x,z] of [[.0,.1],[-.1,-.04]])add(g,new T.BoxGeometry(.13,.13,.13),M(0xf4fbff,{transparent:true,opacity:.75,roughness:.05}),x,.6,z,.4,.6,.2);
            for(const a of [0,.8,-.8])add(g,new T.SphereGeometry(.07,12,8).scale(.55,.14,1),M(0x3d8f3a,{roughness:.7}),.13+Math.sin(a)*.05,.72,-.06+Math.cos(a)*.07,-.4,a,0);},
        gingerbread(g){
            const s=new T.Shape();s.absarc(0,1.02,.21,-1.15,Math.PI+1.15);s.quadraticCurveTo(-.2,.8,-.42,.78);s.absarc(-.42,.69,.09,Math.PI/2,Math.PI*1.5);s.lineTo(-.17,.58);s.lineTo(-.29,.16);s.absarc(-.2,.11,.1,Math.PI*.85,Math.PI*1.9);s.lineTo(0,.33);s.lineTo(.1,.08);s.absarc(.2,.11,.1,Math.PI*1.1,Math.PI*2.15);s.lineTo(.17,.58);s.lineTo(.42,.6);s.absarc(.42,.69,.09,-Math.PI/2,Math.PI/2);s.quadraticCurveTo(.2,.8,.09,.84);
            const b=new T.Group();b.rotation.x=-.18;g.add(b);
            add(b,new T.ExtrudeGeometry(s,{depth:.09,bevelEnabled:true,bevelSize:.02,bevelThickness:.025,bevelSegments:4,curveSegments:18}),M(0xa9622b,{roughness:.85}));
            const ice=M(0xfffaf0,{roughness:.6}),z=.122;
            for(const x of [-.075,.075])add(b,new T.SphereGeometry(.026,12,10),ice,x,1.06,z);
            add(b,new T.TorusGeometry(.09,.014,8,20,Math.PI*.8),ice,0,1.0,z,0,0,Math.PI*1.1);
            for(const y of [.72,.6,.48])add(b,new T.SphereGeometry(.034,14,10),M(0xc8202f,{roughness:.3}),0,y,z);
            for(const [x,y,r] of [[-.4,.69,Math.PI/2],[.4,.69,Math.PI/2],[-.2,.17,.35],[.2,.17,-.35]])add(b,new T.CapsuleGeometry(.013,.13,4,8),ice,x,y,z,0,0,r);},
        icecream(g){
            add(g,new T.ConeGeometry(.21,.62,36,1),M(0xd79a4d,{roughness:.8}),0,.31,0,Math.PI,0,0);
            for(let i=0;i<9;i++)for(const d of [-1,1]){const pts=[];for(let k=0;k<=12;k++){const t=k/12,a=i/9*Math.PI*2+d*t*1.5,r=.21*(1-t)+.004;pts.push(new T.Vector3(Math.cos(a)*r,.62-t*.62,Math.sin(a)*r));}add(g,new T.TubeGeometry(new T.CatmullRomCurve3(pts),16,.009,6),M(0xb4752f,{roughness:.8}));}
            for(const [x,y,z,c] of [[-.12,.72,.04,0xf7b6c4],[.12,.72,.02,0xfdf3dc],[0,.93,.02,0x6b3f25]]){const b=new T.SphereGeometry(.19,30,22),p=b.attributes.position;for(let i=0;i<p.count;i++){const n=1+.03*Math.sin(p.getX(i)*31+p.getY(i)*23)*Math.cos(p.getZ(i)*27);p.setXYZ(i,p.getX(i)*n,p.getY(i)*n,p.getZ(i)*n);}b.computeVertexNormals();add(g,b,M(c,{roughness:.75}),x,y,z);}},
        async bun(g){g.add(await VenueKitchen.food(T,'bun',true));},
        skate(g){boot(g,true);},roller(g){boot(g,false);}
    };
    function tumbler2(g,drink){mug(g,0xffffff,drink);}
    function apple(g,x,y,z,r){const o=add(g,new T.SphereGeometry(r,28,20),M(0xc52a25,{roughness:.3}),x,r*.92+y,z);o.scale.y=.9;add(g,new T.CylinderGeometry(.012,.016,.14,8),M(0x5b3a20),x,r*1.9+y,z,0,0,-.2);add(g,new T.SphereGeometry(.07,12,8).scale(1,.15,.5),M(0x4b9138),x+.07,r*1.98+y,z,0,0,.3);}
    function boot(g,ice){
        const col=ice?0xf6f4ef:0x3f7fb8,trim=ice?0xb9c6cf:0xf3c33c,s=new T.Shape();
        s.moveTo(-.34,0);s.lineTo(.42,0);s.quadraticCurveTo(.56,.02,.54,.14);s.quadraticCurveTo(.5,.27,.25,.33);s.quadraticCurveTo(.1,.4,.09,.6);s.lineTo(.12,.86);s.quadraticCurveTo(-.1,.93,-.33,.86);s.quadraticCurveTo(-.27,.5,-.36,.25);s.quadraticCurveTo(-.4,.05,-.34,0);
        add(g,new T.ExtrudeGeometry(s,{depth:.16,bevelEnabled:true,bevelSize:.05,bevelThickness:.07,bevelSegments:8,curveSegments:24}),M(col,{roughness:.45}),0,.3,-.08);
        add(g,new T.BoxGeometry(.96,.06,.24),M(ice?0x7a4b2b:0x23303a),.08,.24,0);
        for(let i=0;i<5;i++)add(g,new T.CapsuleGeometry(.017,.2,4,8),M(trim),.15-.004*i+(i<2?.12-.09*i:0),.67+i*.105,0,Math.PI/2,0,0);
        if(ice){for(const x of [-.22,.3])add(g,new T.BoxGeometry(.09,.13,.05),M(0xd5dde2,{metalness:.8,roughness:.2}),x,.15,0);
            const b=new T.Shape();b.moveTo(-.42,.02);b.lineTo(.5,.02);b.quadraticCurveTo(.64,.03,.62,.15);b.quadraticCurveTo(.56,.09,.48,.09);b.lineTo(-.42,.09);add(g,new T.ExtrudeGeometry(b,{depth:.03,bevelEnabled:false}),M(0xdfe6ea,{metalness:.8,roughness:.18}),0,0,-.015);}
        else for(let i=0;i<4;i++){add(g,new T.CylinderGeometry(.115,.115,.09,28),M(0xf3c33c,{roughness:.5}),-.28+i*.245,.115,0,Math.PI/2,0,0);add(g,new T.CylinderGeometry(.045,.045,.1,16),M(0xe8edf0,{metalness:.6}),-.28+i*.245,.115,0,Math.PI/2,0,0);}
    }
    return {ids:Object.keys(make),make:async id=>{const g=new T.Group();await make[id](g);if(id==='skate'||id==='roller')g.rotation.y=-.15;return g;}};
})();
