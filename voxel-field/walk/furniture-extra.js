'use strict';
// Новые предметы для действий (object-acts.js): холодильник, раковина, душ,
// компьютерный стол, ящик с игрушками. Собраны из простых форм с текстурами
// Poly Haven (CC0): дерево, белая плитка, мрамор; ноутбук, уточка и мяч — модели Poly Haven.
// Вперёд (лицом к комнате) смотрит +Z, как у остальной мебели.
furnitureKinds.wallBack.push('fridge_retro','kitchen_sink','shower_cabin','computer_desk');
Object.assign(furnitureSpecial,{fridge_retro:110,kitchen_sink:70,shower_cabin:130,computer_desk:120,toy_box:35});
globalThis.furnitureBuilds={
    fridge_retro(THREE,{paint,metal}){
        const g=new THREE.Group(),enamel=new THREE.MeshStandardMaterial({color:0xece6d6,roughness:.22,metalness:.05});
        const chrome=metal(0xd7d9db),seal=paint(0x8b8a86,.7);
        const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);g.add(m);return m;};
        const W=.68,D=.66,H=1.72;
        const panel=(w,h,d,x,y,z,mat=enamel)=>add(new THREE.BoxGeometry(w,h,d),mat,x,y,z);
        panel(W,.56,D-.04,0,1.44,-.02);
        panel(W,1.08,.04,0,.62,-.31);
        for(const sign of [-1,1])panel(.036,1.08,.58,.322*sign,.62,0);
        for(const h of [.1,.44,.81,1.14])panel(.61,.026,.56,0,h,0);
        const door=new THREE.Group();door.name='cold-door';door.position.set(-W/2,0,.29);g.add(door);
        door.attach(panel(W,1.06,.04,0,.62,.31));
        const green=paint(0x66855a),red=paint(0xce4f34);
        for(let i=0;i<4;i++)add(new THREE.SphereGeometry(.061,12,8),i%2?green:red,-.21+i*.14,.51,.13);
        for(const x of [-.19,-.05])panel(.096,.21,.10,x,.93,.02,green);
        add(new THREE.BoxGeometry(W-.04,.08,D-.1),paint(0x2c2c2c,.8),0,.04,-.02);          // цоколь
        add(new THREE.BoxGeometry(W+.004,.012,.04),seal,0,1.16,D/2-.04);                    // щель между дверцами
        // Скруглённый верх
        const top=add(new THREE.CylinderGeometry(.05,.05,W,16,1,false,0,Math.PI/2),enamel,0,H-.05,D/2-.07);top.rotation.z=Math.PI/2;top.rotation.y=Math.PI;
        for(const [y,h] of [[1.36,.22],[.82,.3]]){
            const bar=add(new THREE.CylinderGeometry(.013,.013,h,12),chrome,W/2-.08,y,D/2+.025);
            if(y<1){bar.name='cold-handle';door.attach(bar);}
            for(const s of[-1,1]){
                const pin=panel(.02,.02,.04,W/2-.08,y+s*h/2,D/2+.005,chrome);
                if(y<1)door.attach(pin);
            }
        }
        add(new THREE.BoxGeometry(.16,.035,.006),chrome,0,1.58,D/2-.018);                    // шильдик
        return g;
    },
    kitchen_sink(THREE,{wood,paint,metal,tex}){
        const g=new THREE.Group(),chrome=metal(0xdfe1e3),steel=new THREE.MeshStandardMaterial({color:0xb9bdc0,metalness:.9,roughness:.28});
        const doors=paint(0xf1eee6,.45),stone=tex('marble_01',[1,1]);
        const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);g.add(m);return m;};
        const W=.9,D=.6;
        add(new THREE.BoxGeometry(W,.8,D-.02),doors,0,.4+.05,-.01);
        add(new THREE.BoxGeometry(W-.06,.05,D-.08),paint(0x3a3a3a,.8),0,.025,-.03);
        for(const s of[-1,1]){
            add(new THREE.BoxGeometry(W/2-.03,.68,.02),doors,s*(W/4),.45,D/2-.005);
            add(new THREE.BoxGeometry(.012,.12,.02),chrome,s*.05,.68,D/2+.012);
        }
        // Столешница с мойкой: рамка вокруг чаши.
        const tH=.04,y=.87;
        add(new THREE.BoxGeometry(W+.02,tH,.12),stone,0,y,-D/2+.06);
        add(new THREE.BoxGeometry(W+.02,tH,.1),stone,0,y,D/2-.03);
        for(const s of[-1,1])add(new THREE.BoxGeometry(.18,tH,D-.22),stone,s*(W/2-.08),y,.01);
        const bowl=add(new THREE.BoxGeometry(W-.36,.16,D-.22),steel,0,y-.06,.01);bowl.material=steel;
        add(new THREE.BoxGeometry(W-.38,.01,D-.24),new THREE.MeshStandardMaterial({color:0x8f9497,metalness:.9,roughness:.35}),0,y-.02,.01);
        // Смеситель
        add(new THREE.CylinderGeometry(.022,.026,.2,16),chrome,0,y+.12,-D/2+.07);
        const arc=add(new THREE.TorusGeometry(.09,.013,10,24,Math.PI),chrome,0,y+.22,-D/2+.16);arc.rotation.y=Math.PI/2;
        add(new THREE.CylinderGeometry(.016,.013,.05,12),chrome,0,y+.2,-D/2+.25);
        for(const s of[-1,1])add(new THREE.CylinderGeometry(.018,.018,.04,12),chrome,s*.08,y+.04,-D/2+.07);
        return g;
    },
    shower_cabin(THREE,{paint,metal,glass,tex}){
        const g=new THREE.Group(),chrome=metal(0xe1e3e5),tiles=tex('long_white_tiles',[1,2]);
        const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);g.add(m);return m;};
        const S=.95,H=2.05;
        add(new THREE.BoxGeometry(S,.12,S),new THREE.MeshStandardMaterial({color:0xf4f4f1,roughness:.18}),0,.06,0);
        add(new THREE.CylinderGeometry(.045,.045,.006,20),chrome,0,.123,0);                // слив
        add(new THREE.BoxGeometry(S,H-.12,.05),tiles,0,.12+(H-.12)/2,-S/2+.025);             // стена из плитки
        const pane=new THREE.MeshStandardMaterial({color:0xcfe3ea,metalness:.1,roughness:.05,transparent:true,opacity:.22,depthWrite:false,side:THREE.DoubleSide});
        for(const s of[-1,1])add(new THREE.BoxGeometry(.01,H-.2,S-.06),pane,s*(S/2-.01),.12+(H-.2)/2,.02);
        const door=add(new THREE.BoxGeometry(S*.55,H-.2,.01),pane,-S*.2,.12+(H-.2)/2,S/2-.02);
        for(const s of[-1,1]){add(new THREE.BoxGeometry(.025,H-.18,.025),chrome,s*(S/2-.012),.12+(H-.18)/2,S/2-.015);}
        add(new THREE.BoxGeometry(S,.025,.025),chrome,0,H-.07,S/2-.015);
        add(new THREE.BoxGeometry(.02,.32,.02),chrome,S*.05,1.25,S/2-.035);                  // ручка двери
        // Стойка и лейка душа
        add(new THREE.CylinderGeometry(.013,.013,1.05,12),chrome,.18,1.4,-S/2+.08);
        const arm=add(new THREE.CylinderGeometry(.012,.012,.32,12),chrome,.18,1.93,-S/2+.22);arm.rotation.x=Math.PI/2;
        add(new THREE.CylinderGeometry(.11,.08,.025,28),chrome,.18,1.92,-S/2+.36);
        add(new THREE.CylinderGeometry(.035,.035,.08,16),chrome,.18,1.05,-S/2+.08).rotation.x=Math.PI/2;
        return g;
    },
    async computer_desk(THREE,{wood,paint,metal,loader}){
        const g=new THREE.Group(),oak=wood('oak_veneer_01',[1,1]),frame=paint(0x2d2f31,.5);
        const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);g.add(m);return m;};
        const W=1.2,D=.6,H=.75;
        add(new THREE.BoxGeometry(W,.035,D),oak,0,H-.0175,0);
        for(const sx of[-1,1])for(const sz of[-1,1])add(new THREE.BoxGeometry(.04,H-.035,.04),frame,sx*(W/2-.05),(H-.035)/2,sz*(D/2-.05));
        add(new THREE.BoxGeometry(W-.1,.06,.02),frame,0,H-.07,-D/2+.05);
        add(new THREE.BoxGeometry(.4,.14,D-.084),oak,W/2-.25,H-.12,0);                         // ящик
        add(new THREE.BoxGeometry(.1,.012,.02),metal(0xc9c9c9),W/2-.25,H-.12,D/2-.03);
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
        const g=new THREE.Group(),pine=wood('rough_pine_door',[1,1]);
        const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);g.add(m);return m;};
        const W=.7,D=.45,H=.4,t=.025;
        add(new THREE.BoxGeometry(W,t,D),pine,0,.03,0);
        for(const s of[-1,1]){add(new THREE.BoxGeometry(W,H,t),pine,0,H/2+.02,s*(D/2-t/2));add(new THREE.BoxGeometry(t,H,D),pine,s*(W/2-t/2),H/2+.02,0);}
        for(const s of[-1,1])for(const q of[-1,1])add(new THREE.CylinderGeometry(.025,.025,.02,10),paint(0x3b3b3b),s*(W/2-.06),.01,q*(D/2-.06));
        const put=async(file,size,x,y,z,ry=0,rx=0)=>{try{
            const o=(await loader.loadAsync('furniture/extra/'+file+'.glb')).scene;
            const b=new THREE.Box3().setFromObject(o),sz=b.getSize(new THREE.Vector3()),k=size/Math.max(sz.x,sz.y,sz.z),c=b.getCenter(new THREE.Vector3());
            const w=new THREE.Group();o.position.set(-c.x,-c.y,-c.z);w.add(o);w.scale.setScalar(k);w.position.set(x,y,z);w.rotation.set(rx,ry,0);g.add(w);
        }catch{}};
        await Promise.all([put('football',.24,-.12,H-.02,0,.4,.3),put('rubber_duck_toy',.13,.17,H+.02,.06,-.6),put('rubber_duck_toy',.1,.24,H-.03,-.1,.9)]);
        // Кубики
        const cols=[0xb8473d,0x3f6fa6,0xd8b23f];
        cols.forEach((c,i)=>{const cube=add(new THREE.BoxGeometry(.07,.07,.07),paint(c,.55),.02+i*.07,H-.02+(i%2)*.02,.13);cube.rotation.y=i*.5;});
        return g;
    },
};
