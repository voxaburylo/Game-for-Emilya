'use strict';
// Рыбалка, часть 2: снасти. Каталог магазина, что куплено, и 3D-модели удочки, катушки, поплавка.
// Если в fishing/ лежат скачанные модели (rod.glb, reel.glb, float.glb, lure.glb), берутся они;
// иначе — свои модели из кода (тонкий бланк с кольцами, пробковая ручка, безынерционная катушка).

const FishingTackle=(()=>{
    // power — сколько кг выдержит леска с удилищем, cast — дальность заброса (м), feel — чувствительность.
    const rods={
        bamboo: {name:'Бамбуковая',price:0,   power:3,  cast:13, feel:.5, color:0xc9a66b,tint:0xe8c890,length:3.2,lure:false},
        carbon: {name:'Карбоновая',price:70,  power:6,  cast:18, feel:.8, color:0x23343a,tint:0x8fa6b0,length:3.8,lure:false},
        spin:   {name:'Спиннинг',  price:150, power:10, cast:28, feel:.9, color:0x3a2a22,tint:0xffffff,length:2.6,lure:true},
        carp:   {name:'Карповая',  price:280, power:18, cast:34, feel:.7, color:0x1f2a1e,tint:0x7f9a6e,length:3.6,lure:true},
        // Особая удочка на рыбу-монстра (осётр, крокодил): толстая, держит огромную рыбу, ловит на живца.
        monster:{name:'Монстр',    price:500, power:45, cast:30, feel:.6, color:0x141414,tint:0xd8a521,length:3.3,lure:false,monster:true}
    };
    // speed — сколько метров лески за оборот ручки, drag — плавность тормоза (меньше рывков).
    const reels={
        simple: {name:'Простая',    price:0,   speed:.45,drag:.5, size:.9, color:0x6d7377,tint:0xb8b8b8},
        r2000:  {name:'2000',       price:55,  speed:.62,drag:.75,size:1,  color:0x2f4f63,tint:0xffffff},
        r4000:  {name:'4000',       price:130, speed:.80,drag:.95,size:1.15,color:0x9a6b2a,tint:0xffc860}
    };
    // Поплавки: size — размер, sense — как сильно видна поклёвка, calm — устойчивость на волне/ветру,
    // cast — прибавка к дальности заброса (грузило тяжелее), tint — цвет антенны.
    const floats={
        light:{name:'Лёгкий',  price:0, size:1, sense:1.5,calm:.55,cast:-2,tint:0xff3b1f},
        std:  {name:'Обычный', price:20,size:1.15, sense:1,  calm:1,  cast:0, tint:0xff7a1a},
        heavy:{name:'Тяжёлый', price:45,size:1.4,sense:.7, calm:1.8,cast:5, tint:0xffd21a}
    };
    // pack — сколько штук в пачке; keep — не тратится (блесна), но может оторваться.
    const baits={
        worm:   {name:'Червь',   price:6, pack:10,color:0xa0524a},
        maggot: {name:'Опарыш',  price:7, pack:10,color:0xefe6c9},
        bread:  {name:'Хлеб',    price:3, pack:10,color:0xe8d3a0},
        corn:   {name:'Кукуруза',price:8, pack:10,color:0xf2c230},
        lure:   {name:'Блесна',  price:45,pack:1, color:0xd9dde0,keep:true,needs:'lure'},
        livebait:{name:'Живец',  price:25,pack:3, color:0xc8d0d8,needs:'monster'}
    };
    const key='riverside.walk.tackle.v1';
    let state=null;
    function load(){
        if(state)return state;
        try{state=JSON.parse(localStorage.getItem(key)||'null');}catch{state=null;}
        if(!state||typeof state!=='object')state={};
        state.rods??=['bamboo'];state.reels??=['simple'];state.floats??=['light'];state.float??='light';
        state.baits??={worm:10};state.rod??='bamboo';state.reel??='simple';state.bait??='worm';
        state.records??={};state.today??={day:0,list:[]};
        return state;
    }
    function save(){try{localStorage.setItem(key,JSON.stringify(state));return true;}catch{return false;}}
    function owned(kind,id){
        load();
        if(kind==='rod')return state.rods.includes(id);
        if(kind==='reel')return state.reels.includes(id);
        if(kind==='float')return state.floats.includes(id);
        return (state.baits[id]||0)>0;
    }
    // Покупка за монеты кошелька семьи (earth.pay). Возвращает true или текст причины.
    function buy(kind,id,earth){
        load();
        const item=(kind==='rod'?rods:kind==='reel'?reels:kind==='float'?floats:baits)[id];
        if(!item)return 'нет';
        if(kind!=='bait'&&owned(kind,id))return true;
        // Блесну или живца не продаём, пока нет удочки, на которую они ставятся.
        if(kind==='bait'&&!rodFor(id))return 'удочка';
        if(item.price>0&&!earth?.pay?.(item.price))return 'монеты';
        if(kind==='rod'){state.rods.push(id);state.rod=id;}
        else if(kind==='reel'){state.reels.push(id);state.reel=id;}
        else if(kind==='float'){state.floats.push(id);state.float=id;}
        else {state.baits[id]=(state.baits[id]||0)+item.pack;state.bait=id;state.rod=rodFor(id);}
        save();return true;
    }
    // Подходит ли наживка к удочке; какая из своих удочек для неё годится (та, что в руке, — первая).
    function fits(bait,rod){const n=baits[bait]?.needs;return !n||!!rods[rod]?.[n];}
    function rodFor(bait){load();return [state.rod,...state.rods].find(r=>fits(bait,r))||null;}
    // Выбрали наживку не под эту удочку — берём в руки свою подходящую.
    function choose(kind,id){
        load();if(!owned(kind,id))return false;
        if(kind==='bait'){const rod=rodFor(id);if(!rod)return false;state.rod=rod;}
        state[kind]=id;save();return true;
    }
    // Тратим ту наживку, что реально на крючке (на поплавочной удочке вместо блесны — червь и т.п.).
    function useBait(){
        load();const id=current().baitId,b=baits[id];
        if(!b||(state.baits[id]||0)<=0)return false;
        if(!b.keep)state.baits[id]--;
        save();return true;
    }
    function loseBait(){const id=current().baitId;if(baits[id]?.keep){state.baits[id]=Math.max(0,(state.baits[id]||0)-1);save();}}
    function current(){
        load();
        // Блесна только на спиннинг: на поплавочную ставим червя.
        let bait=state.bait;
        if(!fits(bait,state.rod))bait=Object.keys(state.baits).find(b=>state.baits[b]>0&&!baits[b].needs)||'worm';
        return {rod:rods[state.rod],reel:reels[state.reel],bait:baits[bait],rodId:state.rod,reelId:state.reel,baitId:bait,baitLeft:state.baits[bait]||0,float:floats[state.float]||floats.light,floatId:floats[state.float]?state.float:'light'};
    }
    // Рыба в ведре за сегодня (только те, что оставили себе).
    function addToday(species,kg){
        load();const day=Math.floor(Date.now()/864e5);
        if(state.today.day!==day)state.today={day,list:[]};
        state.today.list.push(species);(state.today.kg??=[]).push(+kg.toFixed(2));
        state.coach=(state.coach||0)+1;save();
    }
    function record(species,kg){
        load();const day=Math.floor(Date.now()/864e5);
        state.caught??={};state.caught[species]=(state.caught[species]||0)+1;state.biggest=Math.max(state.biggest||0,kg);
        const best=state.records[species]||0;const isRecord=kg>best;
        if(isRecord)state.records[species]=kg;
        save();return isRecord;
    }

    // ---------- 3D ----------
    // Удилище гнётся: бланк пересчитывается по кривой каждый кадр (bend 0..1, направление в локальных осях).
    function makeRod(THREE,spec){
        const group=new THREE.Group();group.name='rod';
        const L=spec.length*.62;// в игре удилище чуть короче настоящего, чтобы помещалось в кадр
        const blankMat=new THREE.MeshPhysicalMaterial({color:spec.color,roughness:.32,metalness:.1,clearcoat:1,clearcoatRoughness:.12});
        const corkMat=new THREE.MeshStandardMaterial({color:0xb88d5e,roughness:.92});
        const evaMat=new THREE.MeshStandardMaterial({color:0x1b1b1b,roughness:.8});
        const metal=new THREE.MeshStandardMaterial({color:0xb7bec2,metalness:.95,roughness:.22});
        const wrapMat=new THREE.MeshStandardMaterial({color:0x7a1f1a,roughness:.45,metalness:.2});
        // Ручка (пробка) и катушкодержатель — жёсткие.
        const handle=new THREE.Mesh(new THREE.CylinderGeometry(.016,.019,.36,16),spec.lure?evaMat:corkMat);
        handle.position.y=-.06;group.add(handle);
        const seat=new THREE.Mesh(new THREE.CylinderGeometry(.013,.013,.12,14),metal);seat.position.y=.17;group.add(seat);
        const fore=new THREE.Mesh(new THREE.CylinderGeometry(.013,.015,.12,14),spec.lure?evaMat:corkMat);fore.position.y=.29;group.add(fore);
        const butt=new THREE.Mesh(new THREE.SphereGeometry(.02,12,8),evaMat);butt.position.y=-.24;butt.scale.y=.6;group.add(butt);
        // Бланк: трубка по кривой.
        const SEG=28,RAD=8,start=.35;
        const pos=new Float32Array((SEG+1)*RAD*3),idx=[];
        for(let i=0;i<SEG;i++)for(let j=0;j<RAD;j++){const a=i*RAD+j,b=i*RAD+(j+1)%RAD,c=a+RAD,d=b+RAD;idx.push(a,c,b,b,c,d);}
        const blankGeo=new THREE.BufferGeometry();blankGeo.setAttribute('position',new THREE.BufferAttribute(pos,3));blankGeo.setIndex(idx);
        const blank=new THREE.Mesh(blankGeo,blankMat);blank.frustumCulled=false;group.add(blank);
        // Кольца на бланке (пересчитываются вместе с изгибом).
        const guideT=[.12,.3,.46,.6,.72,.82,.9,.96,1];
        const guides=guideT.map((t,i)=>{
            const g=new THREE.Group();
            const r=.018*(1-t*.7)+.004;
            const ring=new THREE.Mesh(new THREE.TorusGeometry(r,.0022,6,14),metal);ring.position.z=r+.008;
            const foot=new THREE.Mesh(new THREE.BoxGeometry(.004,.03*(1-t*.5),.004),metal);foot.position.z=.006;
            const wrap=new THREE.Mesh(new THREE.CylinderGeometry(.0075*(1-t*.6)+.002,.0075*(1-t*.6)+.002,.03,8),wrapMat);
            g.add(ring,foot,wrap);if(i===guideT.length-1)ring.scale.setScalar(.7);
            group.add(g);return {g,t};
        });
        const tipLocal=new THREE.Vector3();
        const P=new THREE.Vector3(),T=new THREE.Vector3(),N=new THREE.Vector3(),B=new THREE.Vector3(),tmp=new THREE.Vector3();
        // Точка на изогнутом бланке: t 0..1, изгиб в сторону dir (лок. xz) с силой bend.
        const curve=(t,bend,dir,out)=>{
            // Кончик гнётся сильнее (параболическая строй).
            const s=start+t*(L-start);
            const k=bend*1.15;
            const ang=k*t*t*1.4;
            out.set(dir.x*Math.sin(ang)*t*L*.55,start+(s-start)*Math.cos(ang*.6),dir.z*Math.sin(ang)*t*L*.55);
            out.y-=Math.max(0,dir.y)*0;// запас
            return out;
        };
        const dirL=new THREE.Vector3(0,0,1);let lastBend=-1;
        function bend(amount,towards){
            // towards — направление изгиба в локальных координатах удилища (обычно к леске).
            amount=Math.max(0,Math.min(1.2,amount));
            dirL.set(towards.x,0,towards.z);if(dirL.lengthSq()<1e-6)dirL.set(0,0,1);dirL.normalize();
            for(let i=0;i<=SEG;i++){
                const t=i/SEG;curve(t,amount,dirL,P);
                curve(Math.min(1,t+.01),amount,dirL,T);T.sub(P).normalize();
                N.set(1,0,0);if(Math.abs(T.x)>.9)N.set(0,0,1);
                B.crossVectors(T,N).normalize();N.crossVectors(B,T).normalize();
                const r=.0085*(1-t)+.0018;
                for(let j=0;j<RAD;j++){
                    const a=j/RAD*Math.PI*2;
                    tmp.copy(P).addScaledVector(N,Math.cos(a)*r).addScaledVector(B,Math.sin(a)*r);
                    pos.set([tmp.x,tmp.y,tmp.z],(i*RAD+j)*3);
                }
            }
            blankGeo.attributes.position.needsUpdate=true;blankGeo.computeVertexNormals();
            for(const {g,t} of guides){
                curve(t,amount,dirL,P);curve(Math.min(1,t+.01),amount,dirL,T);T.sub(P).normalize();
                g.position.copy(P);g.quaternion.setFromUnitVectors(tmp.set(0,1,0),T);
            }
            curve(1,amount,dirL,tipLocal);
        }
        bend(0,new THREE.Vector3(0,0,1));
        group.userData={bend,tip:tipLocal,length:L,guides,reelSeat:new THREE.Vector3(0,.17,0)};
        return group;
    }

    // Безынерционная катушка: корпус, шпуля с леской, дужка лесоукладывателя, ручка с крутящимся кноб.
    function makeReel(THREE,spec){
        const s=spec.size*.9;
        const reel=new THREE.Group();reel.name='reel';
        const body=new THREE.MeshPhysicalMaterial({color:spec.color,metalness:.6,roughness:.3,clearcoat:.6});
        const dark=new THREE.MeshStandardMaterial({color:0x151515,metalness:.4,roughness:.45});
        const chrome=new THREE.MeshStandardMaterial({color:0xd9dde0,metalness:1,roughness:.12});
        const lineMat=new THREE.MeshStandardMaterial({color:0xd6e4dc,roughness:.5});
        // Ножка к катушкодержателю (сверху, у бланка).
        const foot=new THREE.Mesh(new THREE.BoxGeometry(.012*s,.05*s,.06*s),body);foot.position.set(0,0,.03*s);reel.add(foot);
        const stem=new THREE.Mesh(new THREE.CylinderGeometry(.006*s,.008*s,.07*s,10),body);stem.position.set(0,0,.07*s);stem.rotation.x=Math.PI/2;reel.add(stem);
        // Корпус.
        const housing=new THREE.Mesh(new THREE.SphereGeometry(.03*s,18,12),body);housing.scale.set(.85,1.1,1);housing.position.set(0,-.005*s,.11*s);reel.add(housing);
        // Ротор и шпуля смотрят вперёд по удилищу (+Y).
        const rotor=new THREE.Group();rotor.position.set(0,.03*s,.11*s);reel.add(rotor);
        const cup=new THREE.Mesh(new THREE.CylinderGeometry(.027*s,.022*s,.03*s,20),dark);cup.position.y=.012*s;rotor.add(cup);
        const spool=new THREE.Mesh(new THREE.CylinderGeometry(.026*s,.026*s,.03*s,24),chrome);spool.position.y=.045*s;reel.add(spool);spool.position.add(rotor.position);
        const lineOnSpool=new THREE.Mesh(new THREE.CylinderGeometry(.0235*s,.0235*s,.024*s,24),lineMat);lineOnSpool.position.copy(spool.position);reel.add(lineOnSpool);
        const lip=new THREE.Mesh(new THREE.CylinderGeometry(.029*s,.026*s,.004*s,24),chrome);lip.position.copy(spool.position);lip.position.y+=.016*s;reel.add(lip);
        // Дужка (полукольцо проволоки).
        const bail=new THREE.Mesh(new THREE.TorusGeometry(.03*s,.0018*s,6,24,Math.PI),chrome);bail.rotation.y=Math.PI/2;bail.position.y=.05*s;rotor.add(bail);
        // Ручка: ось сбоку корпуса, рычаг и кноб.
        const crank=new THREE.Group();crank.position.set(.034*s,-.005*s,.11*s);reel.add(crank);
        const arm=new THREE.Mesh(new THREE.BoxGeometry(.006*s,.006*s,.055*s),chrome);arm.position.set(.012*s,0,.025*s);crank.add(arm);
        const axle=new THREE.Mesh(new THREE.CylinderGeometry(.005*s,.005*s,.02*s,10),chrome);axle.rotation.z=Math.PI/2;crank.add(axle);
        const knob=new THREE.Mesh(new THREE.CylinderGeometry(.008*s,.009*s,.022*s,12),dark);knob.rotation.z=Math.PI/2;knob.position.set(.024*s,0,.05*s);crank.add(knob);
        const knobPoint=new THREE.Object3D();knobPoint.position.set(.034*s,0,.05*s);crank.add(knobPoint);
        let angle=0;
        reel.userData={
            spin(turns){angle+=turns*Math.PI*2;crank.rotation.x=angle;rotor.rotation.y=angle*5.2;},
            knob:knobPoint,crank
        };
        return reel;
    }

    // Поплавок: перо с яркой антенной, грузило-«оливка» и крючок не видны над водой.
    function makeFloat(THREE){
        const f=new THREE.Group();f.name='float';
        const paint=new THREE.MeshPhysicalMaterial({color:0xf5f1e6,roughness:.35,clearcoat:.8});
        const red=new THREE.MeshPhysicalMaterial({color:0xff3b1f,roughness:.3,clearcoat:.8,emissive:0x501005});
        const black=new THREE.MeshStandardMaterial({color:0x1a1a1a,roughness:.4});
        const pts=[];for(let i=0;i<=14;i++){const t=i/14;pts.push(new THREE.Vector2(Math.sin(t*Math.PI)*(.012+.006*Math.sin(t*Math.PI*.9)),t*.09-.045));}
        const body=new THREE.Mesh(new THREE.LatheGeometry(pts,16),paint);f.add(body);
        const band=new THREE.Mesh(new THREE.CylinderGeometry(.0165,.0165,.008,16),black);band.position.y=.012;f.add(band);
        const antenna=new THREE.Mesh(new THREE.CylinderGeometry(.0028,.0035,.075,8),red);antenna.position.y=.08;f.add(antenna);
        const stem=new THREE.Mesh(new THREE.CylinderGeometry(.002,.0025,.04,6),black);stem.position.y=-.062;f.add(stem);
        f.userData={top:new THREE.Vector3(0,.117,0),bottom:new THREE.Vector3(0,-.082,0)};
        f.traverse(o=>{if(o.isMesh)o.castShadow=true;});
        return f;
    }

    // Блесна-колебалка: изогнутая металлическая ложечка с тройником.
    function makeLure(THREE){
        const g=new THREE.Group();
        const shape=new THREE.Shape();shape.absellipse(0,0,.012,.03,0,Math.PI*2);
        const geo=new THREE.ExtrudeGeometry(shape,{depth:.002,bevelEnabled:false,curveSegments:16});
        const p=geo.attributes.position;for(let i=0;i<p.count;i++)p.setZ(i,p.getZ(i)+(p.getX(i)*p.getX(i))*18);geo.computeVertexNormals();
        const spoon=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:0xe6e9ea,metalness:1,roughness:.15}));g.add(spoon);
        const dot=new THREE.Mesh(new THREE.CircleGeometry(.005,12),new THREE.MeshStandardMaterial({color:0xd02010,roughness:.4}));dot.position.set(0,.01,.004);g.add(dot);
        return g;
    }

    // ---------- готовые модели (Sketchfab, CC BY; см. models/CREDITS.md) ----------
    // rod.glb — удилище с катушкой и костями (гнётся), float.glb — поплавок, lure.glb — воблер.
    const files={};
    const fetchOnce=n=>files[n]??=fetch('fishing/'+n).then(r=>r.ok?r.arrayBuffer():null).catch(()=>null);
    const parse=buf=>new Promise((res,rej)=>new THREE.GLTFLoader().parse(buf.slice(0),'fishing/',res,rej));
    async function realRod(THREE,spec,reelSpec){
        const buf=await fetchOnce('rod.glb');if(!buf)return null;
        const {scene:s}=await parse(buf);s.updateMatrixWorld(true);
        const chain=[];s.traverse(o=>{if(o.isBone&&/^Bone\d+/.test(o.name))chain.push(o);});
        const mesh=n=>{let m=null;s.traverse(o=>{if(o.isMesh&&o.name===n)m=o;});return m;};
        const body=mesh('Object001_rod06_0'),rotorMesh=mesh('Rod02_rod06_0'),handleMesh=mesh('rod03_rod06_0');
        if(chain.length<4||!body||!handleMesh)return null;
        const V=()=>new THREE.Vector3();
        const butt=chain[0].getWorldPosition(V()),tipBone=chain[chain.length-1],tip0=tipBone.getWorldPosition(V());
        const reelC=new THREE.Box3().setFromObject(body).getCenter(V());
        const u=tip0.clone().sub(butt).normalize(),v=reelC.clone().sub(butt);
        const grip=butt.clone().addScaledVector(u,v.dot(u));
        const n=v.addScaledVector(u,-v.dot(u)).normalize();// куда висит катушка
        // Выравниваем: ось удилища → +Y, катушка → −Z, хват (катушкодержатель) — в начале координат.
        const z=n.clone().negate(),x=V().crossVectors(u,z).normalize();z.crossVectors(x,u);
        const basis=new THREE.Matrix4().makeBasis(x,u,z),inv=basis.clone().invert();
        const inner=new THREE.Group();inner.add(s);inner.quaternion.setFromRotationMatrix(inv);
        inner.position.copy(grip).applyMatrix4(inv).negate();
        const outer=new THREE.Group();outer.name='rod';outer.add(inner);
        const len=tip0.distanceTo(butt),L=spec.length*.62;outer.scale.setScalar(L/len);
        // Цвет бланка и катушки — свой у каждой снасти.
        s.traverse(o=>{if(!o.isMesh)return;o.castShadow=true;o.frustumCulled=false;
            if(o.isSkinnedMesh&&/Rod01/.test(o.name)){o.material=o.material.clone();o.material.color.setHex(spec.tint??0xffffff);}
            if(o===body||o===handleMesh){o.material=o.material.clone();o.material.color.setHex(reelSpec.tint??0xffffff);}
        });
        // Ручка катушки и ротор крутятся вокруг своих осей.
        const pivotFor=(m,axisWorld,centerWorld)=>{
            const par=m.parent,p=new THREE.Group();par.add(p);par.updateMatrixWorld(true);
            p.position.copy(par.worldToLocal(centerWorld.clone()));p.updateMatrixWorld(true);p.attach(m);
            const inverse=new THREE.Matrix4().copy(par.matrixWorld).invert();
            const a=axisWorld.clone().transformDirection(inverse);return {p,a};
        };
        // Ось ручки — поперёк корпуса (нормаль плоскости удилища и катушки).
        // Все расчёты дальше — в осях готового удилища (ось Y, катушка к −Z).
        outer.updateMatrixWorld(true);
        u.set(0,1,0);n.set(0,0,-1);
        const axle=V().crossVectors(u,n).normalize();
        // У rod.glb крайняя секция вдоль оси вращения — кноб, противоположная —
        // ступица. Их разделяет рычаг. Расстояние до удилища здесь не показательно.
        const hp=handleMesh.geometry.attributes.position,w=V();
        const bounds=new THREE.Box3(),hubBounds=new THREE.Box3(),knobBounds=new THREE.Box3();
        const sample=i=>w.fromBufferAttribute(hp,i).applyMatrix4(handleMesh.matrixWorld);
        for(let i=0;i<hp.count;i++)bounds.expandByPoint(sample(i));
        const width=bounds.max.x-bounds.min.x;
        for(let i=0;i<hp.count;i++){
            sample(i);
            if(w.x<=bounds.min.x+.32*width)knobBounds.expandByPoint(w);
            if(w.x>=bounds.max.x-.20*width)hubBounds.expandByPoint(w);
        }
        const hubC=hubBounds.getCenter(V()),knob=knobBounds.getCenter(V());
        const handle=pivotFor(handleMesh,axle,hubC);
        const knobPoint=new THREE.Object3D();handle.p.add(knobPoint);handle.p.updateMatrixWorld(true);knobPoint.position.copy(handle.p.worldToLocal(knob.clone()));
        let rotor=null;
        if(rotorMesh){outer.updateMatrixWorld(true);const rc=new THREE.Box3().setFromObject(rotorMesh).getCenter(V());rotor=pivotFor(rotorMesh.parent?.name==='Object_23'?rotorMesh.parent:rotorMesh,u,rc);}
        const base=chain.map(b=>b.rotation.z);
        let angle=0;const tipW=V();
        const api={
            bend(amount){
                amount=Math.max(0,Math.min(1.3,amount));
                for(let i=1;i<chain.length;i++){const t=i/(chain.length-1);chain[i].rotation.z=base[i]-amount*(.035+.11*t+.05*t*t);}
            },
            spin(turns){angle+=turns*Math.PI*2;handle.p.quaternion.setFromAxisAngle(handle.a,angle);if(rotor)rotor.p.quaternion.setFromAxisAngle(rotor.a,angle*5.2);},
            tipWorld(out){return tipBone.getWorldPosition(out);},
            knob:knobPoint,length:L,real:true
        };
        outer.userData=api;return outer;
    }
    async function realFloat(THREE){
        const buf=await fetchOnce('float.glb');if(!buf)return null;
        const {scene}=await parse(buf);
        const box=new THREE.Box3().setFromObject(scene),h=box.max.y-box.min.y;
        // Красная шапка сверху, ватерлиния — по её нижнему краю.
        const f=new THREE.Group();f.name='float';scene.position.y=-(box.min.y+h*.64);f.add(scene);
        // Настоящий поплавок 20 см — издалека не видно; в игре чуть крупнее.
        f.scale.setScalar(2.8);
        f.traverse(o=>{if(o.isMesh){o.castShadow=true;}});
        f.userData={top:new THREE.Vector3(0,(box.max.y+scene.position.y)*2.8,0),bottom:new THREE.Vector3(0,(box.min.y+scene.position.y)*2.8,0)};
        return f;
    }
    async function realLure(THREE){
        const buf=await fetchOnce('lure.glb');if(!buf)return null;
        const {scene}=await parse(buf);const g=new THREE.Group();g.add(scene);return g;
    }
    const models={
        async rod(THREE,spec,reel){return (await realRod(THREE,spec,reel).catch(e=>{console.warn('rod',e);return null;}))||makeRod(THREE,spec,reel);},
        async float(THREE){return (await realFloat(THREE).catch(()=>null))||makeFloat(THREE);},
        async lure(THREE){return (await realLure(THREE).catch(()=>null))||makeLure(THREE);}
    };

    const prefetch=()=>Promise.all(['rod.glb','float.glb','lure.glb'].map(fetchOnce));
    return {rods,reels,baits,floats,load,save,owned,buy,choose,fits,rodFor,useBait,loseBait,current,record,makeRod,makeReel,makeFloat,makeLure,models,prefetch,addToday,get state(){return load();}};
})();
