'use strict';
// Действия с предметами. У каждого: куда подойти, где и как встать/сесть/лечь,
// базовый клип и поза рук на каждый кадр.
const Acts=(()=>{
    const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
    const L=Home.layout;
    // Реквизит: простая геометрия, которую житель держит в руке или ставит на стол.
    function props(){
        const m=(c,o={})=>new THREE.MeshStandardMaterial({color:c,roughness:.6,...o});
        const book=new THREE.Group();
        const cover=new THREE.Mesh(new THREE.BoxGeometry(.16,.22,.03),m('#b5413a'));book.add(cover);
        const pages=new THREE.Mesh(new THREE.BoxGeometry(.15,.21,.031),m('#f3ecd9'));pages.position.x=.006;book.add(pages);
        const phone=new THREE.Mesh(new THREE.BoxGeometry(.07,.145,.01),m('#1b1e24',{metalness:.4}));
        const spoon=new THREE.Group();
        const stick=new THREE.Mesh(new THREE.CylinderGeometry(.005,.005,.17,8),m('#c9c9c9',{metalness:.8,roughness:.3}));stick.position.y=.085;spoon.add(stick);
        const bowl=new THREE.Mesh(new THREE.SphereGeometry(.018,12,8),m('#c9c9c9',{metalness:.8,roughness:.3}));bowl.scale.set(1,.4,1.4);bowl.position.y=.175;spoon.add(bowl);
        const ladle=spoon.clone();ladle.traverse(o=>{if(o.isMesh)o.material=m('#7b5232');});ladle.scale.setScalar(1.6);
        const plate=new THREE.Group();
        const dish=new THREE.Mesh(new THREE.CylinderGeometry(.13,.09,.025,32),m('#f6f2ea'));plate.add(dish);
        const food=new THREE.Mesh(new THREE.SphereGeometry(.07,20,12),m('#d9902f'));food.scale.y=.35;food.position.y=.02;plate.add(food);
        const pot=new THREE.Group();
        const body=new THREE.Mesh(new THREE.CylinderGeometry(.12,.11,.13,28,1,true),m('#5d6b78',{metalness:.6,roughness:.35,side:THREE.DoubleSide}));body.position.y=.065;pot.add(body);
        const soup=new THREE.Mesh(new THREE.CircleGeometry(.115,28),m('#c6562c'));soup.rotation.x=-Math.PI/2;soup.position.y=.1;pot.add(soup);
        const bottom=new THREE.Mesh(new THREE.CircleGeometry(.11,28),m('#5d6b78'));bottom.rotation.x=-Math.PI/2;bottom.position.y=.002;pot.add(bottom);
        const steam=new THREE.Group();
        for(let i=0;i<3;i++){const s=new THREE.Mesh(new THREE.SphereGeometry(.03,10,8),new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.35,depthWrite:false}));s.userData.k=i;steam.add(s);}
        pot.add(steam);pot.userData.steam=steam;
        const cup=new THREE.Mesh(new THREE.CylinderGeometry(.04,.035,.09,20),m('#3f7fb5'));
        return {book,phone,spoon,ladle,plate,pot,cup};
    }
    const list={
        tv:{label:'Смотреть телевизор',item:'sofa',clip:'Sit_Chair_Idle',
            spot:()=>({pos:V(L.sofa.x-.35,0,L.sofa.z+.12),rot:0,seat:.44}),approach:()=>V(L.sofa.x-.35,0,L.sofa.z+.75),
            pose(m,t,w){
                const hip=m.joint('thighl'),knee=m.joint('shinl'),hipR=m.joint('thighr'),kneeR=m.joint('shinr');
                m.reach('l',hip.clone().lerp(knee,.62).add(V(.03,.07,0)),V(1,-.2,-1),w,V(.1,-.7,1));
                m.reach('r',hipR.clone().lerp(kneeR,.55).add(V(-.03,.07,0)),V(-1,-.2,-1),w,V(-.1,-.7,1));
                m.turn('head',Math.sin(t*.7)*3,Math.sin(t*.4)*6,0,w);
                // Иногда смеётся над передачей.
                m.turn('chest',Math.max(0,Math.sin(t*1.3))**8*6,0,0,w);
            },tv:true},
        read:{label:'Почитать книгу',item:'sofa',clip:'Sit_Chair_Idle',prop:'book',hand:'r',
            spot:()=>({pos:V(L.sofa.x+.35,0,L.sofa.z+.12),rot:0,seat:.44}),approach:()=>V(L.sofa.x+.35,0,L.sofa.z+.75),
            pose(m,t,w,p){
                const book=this.book(m);
                m.turn('neck',14,0,0,w);m.turn('head',16+Math.sin(t*.5)*2,Math.sin(t*.9)*4,0,w);
                m.reach('r',book.clone().add(V(-.085,-.02,-.02)),V(-1,-1.2,-.3),w,V(.35,.5,.8));
                m.reach('l',book.clone().add(V(.085,-.02,-.02)),V(1,-1.2,-.3),w,V(-.35,.5,.8));
            },book(m){return m.joint('chest').clone().add(V(0,-.2,.27));},
            propPose(m,t,o){o.position.copy(this.book(m));o.rotation.set(-1.0,0,0);}},
        eat:{label:'Поесть за столом',item:'table',clip:'Sit_Chair_Idle',prop:'spoon',hand:'r',
            spot:()=>({pos:V(L.chair.x,0,L.chair.z+.02),rot:0,seat:.47}),approach:()=>V(L.chair.x-.6,0,L.chair.z+.1),
            pose(m,t,w){
                const plate=V(-.06,0,0);
                const head=m.joint('head');
                const mouth=head.clone().add(V(-.05,-.16,.30));
                const table=m.joint('chest').clone().add(V(-.08,-.2,.36));
                const k=Math.max(0,Math.min(1,Math.sin(t*1.9)*1.6+.3));const e=k*k*(3-2*k);
                const target=table.clone().lerp(mouth,e);
                m.turn('spine',8,0,0,w);m.turn('head',10-e*10,0,0,w);
                m.reach('r',target,V(-1,-.8,-.2),w,V(.3+e*.6,.15+e*.35,1-e*.9));
                m.reach('l',m.joint('chest').clone().add(V(.17,-.21,.32)),V(1,-.5,-.3),w,V(-.3,-.15,1));
            },propPose(m,t,o){
                const k=Math.max(0,Math.min(1,Math.sin(t*1.9)*1.6+.3)),e=k*k*(3-2*k);
                const h=m.joint('handr'),lips=m.joint('head').add(V(0,-.02,.1)),plate=m.joint('chest').add(V(-.05,-.42,.45));
                const dir=plate.lerp(lips,e).sub(h).normalize();
                o.position.copy(h).addScaledVector(dir,.02);o.quaternion.setFromUnitVectors(V(0,1,0),dir);
            },plate:true},
        cook:{label:'Приготовить суп',item:'stove',clip:'Idle',prop:'ladle',hand:'r',
            spot:()=>({pos:V(L.stove.x+.58,0,L.stove.z),rot:-Math.PI/2}),approach:()=>V(L.stove.x+.95,0,L.stove.z),
            pose(m,t,w){
                const chest=m.joint('chest');
                const pot=chest.clone().add(V(0,-.24,.36));
                const stir=pot.clone().add(V(Math.cos(t*3.2)*.05-.04,.22,Math.sin(t*3.2)*.05));
                m.turn('spine',10,0,0,w);m.turn('head',14,Math.sin(t*.6)*5,0,w);
                m.reach('r',stir,V(-1,-.4,-.3),w,V(.2,-.9,.2));
                m.reach('l',pot.clone().add(V(.17,.1,-.02)),V(1,-.5,-.2),w,V(.6,-.2,.7));
            },propAt:{pos:[-.01,.06,.04],rot:[2.6,0,0]},pot:true},
        sleep:{label:'Поспать',item:'bed',clip:'Idle',lie:true,
            spot:()=>({pos:V(L.bed.x+.88,.58,L.bed.z),rot:Math.PI/2}),approach:()=>V(L.bed.x-.1,0,L.bed.z+1.25),
            pose(m,t,w){
                const b=Math.sin(t*1.3)*.5+.5;
                m.turn('chest',-b*2,0,0,w);m.turn('head',-8,14,0,w);
                m.aim('upperarml',V(.22,-1,-.02),w);m.aim('lowerarml',V(.12,-1,.12),w);
                m.aim('upperarmr',V(-.2,-1,.15),w);m.aim('lowerarmr',V(.95,.25,.3),w);
                m.aim('thighl',V(.06,-1,0),w);m.aim('shinl',V(.05,-1,0),w);m.aim('thighr',V(-.03,-1,.08),w);m.aim('shinr',V(-.03,-1,-.06),w);
            },timeScale:.15},
        phone:{label:'Поговорить по телефону',item:null,clip:'Idle',prop:'phone',hand:'r',
            pose(m,t,w){
                const head=m.joint('head');
                m.reach('r',head.clone().add(V(-.10,-.13,.03)),V(-.4,-1,-.3),w,V(.15,1,-.1));
                m.turn('head',0,Math.sin(t*.8)*10,-6,w);
                // Свободной рукой жестикулирует.
                const g=Math.max(0,Math.sin(t*1.7));
                m.reach('l',m.joint('chest').clone().add(V(.22,-.32+g*.12,.2+g*.08)),V(1,-.6,-.4),w,V(.2,.1+g*.3,1));
            },propPose(m,t,o){o.position.copy(m.joint('head')).add(V(-.083,-.02,.035));o.rotation.set(-.2,0,-.15);}},
        wave:{label:'Помахать',item:null,clip:'Idle',
            pose(m,t,w){
                const s=m.joint('upperarmr');
                const hand=s.clone().add(V(-.28+Math.sin(t*7)*.07,.27,.12));
                m.reach('r',hand,V(-.5,-1,-.3),w,V(Math.sin(t*7)*.5-.1,1,.1));
                m.turn('head',-2,-8,0,w);
            }},
        dance:{label:'Потанцевать',item:null,clip:'Idle',
            pose(m,t,w){
                const b=t*4.2,s=Math.sin(b),c=Math.cos(b*.5);
                m.bones.hips.position.x+=s*.035*w;m.bones.hips.position.y+=-Math.abs(Math.cos(b))*.03*w;
                m.turn('hips',0,c*14,s*4,w);m.turn('spine',0,-c*8,-s*6,w);m.turn('chest',0,-c*6,-s*4,w);m.turn('head',0,c*8,s*6,w);
                const sh=m.joint('chest');
                m.reach('l',sh.clone().add(V(.25,.05+Math.max(0,s)*.35,.22)),V(1,-.8,-.4),w,V(.3,1,.4));
                m.reach('r',sh.clone().add(V(-.25,.05+Math.max(0,-s)*.35,.22)),V(-1,-.8,-.4),w,V(-.3,1,.4));
                m.aim('thighl',V(.08,-1,.1+Math.max(0,s)*.35),w);m.aim('shinl',V(.08,-1,-Math.max(0,s)*.3),w);
                m.aim('thighr',V(-.08,-1,.1+Math.max(0,-s)*.35),w);m.aim('shinr',V(-.08,-1,-Math.max(0,-s)*.3),w);
            }}
    };
    return {list,props};
})();
