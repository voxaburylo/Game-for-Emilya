'use strict';
// Живые растения: полевые цветы можно сорвать (букет в рюкзак), через 10 минут
// на том же месте вырастают новые. Само действие (подойти, нагнуться) — object-acts.js.
const wildFlowerRegrow=10*60*1000;

function createFlowerPicking(THREE,{mesh,entries,earth,acts,message,react}){
    const storage='riverside.walk.flowers.v1';
    const keys=entries.map(([x,z])=>x+','+z);
    let picked={};
    try{picked=JSON.parse(localStorage.getItem(storage)||'{}')||{};}catch{}
    const base=entries.map((_,i)=>{const m=new THREE.Matrix4();mesh.getMatrixAt(i,m);return m;});
    const gone=new THREE.Matrix4().makeScale(0,0,0);
    const fresh=i=>!(Date.now()-(picked[keys[i]]||0)<wildFlowerRegrow);
    const shown=entries.map(()=>true);
    function refresh(){
        let changed=false;
        entries.forEach((_,i)=>{const f=fresh(i);if(shown[i]!==f){shown[i]=f;mesh.setMatrixAt(i,f?base[i]:gone);changed=true;}});
        if(changed){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere?.();}
    }
    refresh();
    function save(){try{localStorage.setItem(storage,JSON.stringify(picked));}catch{}}
    function nearest(x,z,limit){
        let best=-1,d=limit;
        entries.forEach(([bx,bz],i)=>{if(!shown[i])return;const g=Math.hypot(bx-x,bz-z);if(g<d){d=g;best=i;}});
        return best;
    }
    function tap(ray,hit,from){
        let i=-1;
        const direct=ray.intersectObject(mesh,false)[0];
        if(direct&&shown[direct.instanceId]&&(!hit||direct.distance<hit.distance+.4))i=direct.instanceId;
        else if(hit)i=nearest(hit.point.x,hit.point.z,.45);
        if(i<0)return false;
        const [fx,fz]=entries[i],dx=from.x-fx,dz=from.z-fz,d=Math.hypot(dx,dz)||1;
        const spot={x:fx+dx/d*.55,z:fz+dz/d*.55,pose:'stand'};spot.yaw=Math.atan2(fx-spot.x,fz-spot.z)+Math.PI;
        acts.perform('pick',{spot,approach:spot,seconds:2.4,done:()=>{
            if(!fresh(i))return;
            if(earth.gather('flowers',1)){picked[keys[i]]=Date.now();save();refresh();message('Букет полевых цветов · в рюкзаке. Можно продать или подарить.');react('smile');}
        }});
        return true;
    }
    let lastCheck=-1;
    function update(){
        const s=Math.floor(Date.now()/5000);if(s!==lastCheck){lastCheck=s;refresh();}
    }
    return {tap,update};
}

// ---------- Фруктовые деревья ----------
// Саженец покупается и сажается на своём участке (меню клетки газона). Он растёт
// у всех на глазах ~15 минут, потом на нём появляются плоды. Коснись дерева:
// «Потрясти» — дерево качается, плоды падают и сами собираются в рюкзак.
// Плоды вырастают снова через 8 минут. Полив ускоряет рост саженца.
// Дерево — та же крона, что у дубов в лесу (из Poly Haven), только меньше;
// яблоки и груши — модели Poly Haven (market/apple.glb, market/pear.glb).
const orchardKinds={
    apple:{name:'Яблоня',fruit:'apple',price:40,grow:15*60e3,again:8*60e3,count:14,color:0xb8342a},
    pear:{name:'Груша',fruit:'pear',price:50,grow:18*60e3,again:9*60e3,count:12,color:0xc9b347},
};
function createOrchard(THREE,{scene,template,ground,earth,acts,collision,bump,message,react,openMenu}){
    const storage='riverside.walk.orchard.v1';
    let trees=[];
    // Деревья лежат в общем доме на сервере (net.js берёт их из этого же ключа), поэтому их видят гости.
    function load(){try{trees=(JSON.parse(localStorage.getItem(storage)||'[]')||[]).filter(t=>orchardKinds[t?.kind]&&Number.isFinite(t.x)&&Number.isFinite(t.z));}catch{trees=[];}dirty=true;}
    const save=()=>{try{localStorage.setItem(storage,JSON.stringify(trees));}catch{}};
    const max=40;
    const mesh=template?new THREE.InstancedMesh(template.geometry,template.material,max):null;
    if(mesh){mesh.count=0;mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;scene.add(mesh);}
    template?.geometry.computeBoundingBox();
    const box=template?.geometry.boundingBox,full=box?box.max.y:9;
    const crownR=box?Math.max(box.max.x-box.min.x,box.max.z-box.min.z)/2:3;
    // Плоды: по одной InstancedMesh на вид.
    const fruitMeshes={},loader=new THREE.GLTFLoader();
    for(const [kind,spec] of Object.entries(orchardKinds)){
        loader.load('market/'+spec.fruit+'.glb',g=>{
            let src=null;g.scene.traverse(o=>{if(o.isMesh&&!src)src=o;});if(!src)return;
            const geo=src.geometry.clone();geo.computeBoundingBox();const b=geo.boundingBox,s=.11/Math.max(b.max.y-b.min.y,1e-4);
            geo.translate(-(b.min.x+b.max.x)/2,-(b.min.y+b.max.y)/2,-(b.min.z+b.max.z)/2);geo.scale(s,s,s);
            const m=new THREE.InstancedMesh(geo,src.material,max*spec.count);m.count=0;m.castShadow=true;m.frustumCulled=false;
            // Программу видеокарты для «пачки» плодов готовим до показа (иначе рывок).
            Promise.resolve(globalThis.prepareForScreen?.(m)).catch(()=>{}).then(()=>{
                scene.add(m);fruitMeshes[kind]=m;dirty=true;
            });
        },undefined,()=>{});
    }
    const size=t=>{const k=Math.min(1,(Date.now()-t.planted)/orchardKinds[t.kind].grow);return {k,scale:.08+.4*k};};
    const ripe=t=>size(t).k>=1&&Date.now()-(t.shaken||0)>=orchardKinds[t.kind].again;
    const hash=(a,b)=>{const s=Math.sin(a*127.1+b*311.7)*43758.5453;return s-Math.floor(s);};
    let dirty=true,lastSecond=-1;
    load();
    const pose=new THREE.Object3D(),m4=new THREE.Matrix4();
    // Где висят плоды на кроне (в долях размера дерева), одинаково при каждой загрузке.
    function fruitSpots(t){
        const n=orchardKinds[t.kind].count,out=[];
        for(let i=0;i<n;i++){
            const a=(i+hash(t.x+i,t.z)*.8)/n*6.283,h=.38+.36*hash(t.z+i*3,t.x),r=(.62+.25*hash(i,t.x+t.z))*crownR/full*Math.sin(Math.PI*(.25+.6*(h-.38)/.36));
            out.push([Math.cos(a)*r,h,Math.sin(a)*r]);
        }
        return out;
    }
    const falling=[];   // падающие плоды после встряски
    function rebuild(){
        dirty=false;if(!mesh)return;
        mesh.count=0;for(const m of Object.values(fruitMeshes))m.count=0;
        for(const t of trees){
            const {scale}=size(t);
            pose.position.set(t.x,ground(t.x,t.z)-.04,t.z);pose.rotation.set(0,hash(t.x,t.z)*6.283,0);pose.scale.setScalar(scale);pose.updateMatrix();
            mesh.setMatrixAt(mesh.count++,pose.matrix);
            const fm=fruitMeshes[t.kind];
            if(fm&&ripe(t)&&!t.dropping)for(const [i,[fx,fy,fz]] of fruitSpots(t).entries()){
                if(droppedOf(t)?.has(i))continue;
                const h=full*scale;
                m4.makeTranslation(t.x+fx*h,ground(t.x,t.z)+fy*h,t.z+fz*h);fm.setMatrixAt(fm.count++,m4);
            }
        }
        mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();mesh.computeBoundingBox?.();
        for(const m of Object.values(fruitMeshes)){m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();}
    }
    function update(dt){
        const s=Math.floor(Date.now()/1000);
        if(s!==lastSecond){lastSecond=s;if(trees.some(t=>size(t).k<1||!ripe(t)||drops.has(t)&&!droppedOf(t)))dirty=true;}
        if(falling.length){
            for(let i=falling.length-1;i>=0;i--){
                const f=falling[i];f.v-=9.8*dt;f.y+=f.v*dt;
                if(f.y<=f.floor){f.y=f.floor;f.v=-f.v*.3;if(Math.abs(f.v)<.4){f.v=0;f.rest=(f.rest||0)+dt;}}
                f.obj.position.y=f.y;f.obj.rotation.x+=dt*4*(f.v?1:0);
                if(f.rest>1.2){f.obj.parent?.remove(f.obj);falling.splice(i,1);}
            }
        }
        if(dirty)rebuild();
    }
    collision?.add((x0,z0,x1,z1,out)=>{for(const t of trees)if(size(t).k>.35&&t.x>x0-1&&t.x<x1+1&&t.z>z0-1&&t.z<z1+1)out.push({x:t.x,z:t.z,hw:.18,hd:.18,rot:0,tag:'tree'});});
    const at=(x,z)=>trees.find(t=>Math.hypot(t.x-x,t.z-z)<.6);
    function canPlant(x,z){
        if(!earth.workable(x,z)||earth.bedAt(x,z)||earth.landscapeAt?.(x,z)||earth.treeAt?.(x,z))return false;
        return !trees.some(t=>Math.hypot(t.x-x,t.z-z)<2.5);
    }
    function plantAt(p,kind){
        const spec=orchardKinds[kind],x=Math.round(p.x),z=Math.round(p.z);
        if(!canPlant(x,z)){message('Здесь не посадить: нужно свободное место на своём участке, до других деревьев не меньше 2,5 м.');return;}
        if(earth.family.coins<spec.price){message('Не хватает монет: саженец стоит '+spec.price+' ₵.');return;}
        acts.perform('plant',{spot:standBy({x,z},.6),approach:standBy({x,z},.6),seconds:3,done:()=>{
            if(!canPlant(x,z)||earth.family.coins<spec.price)return;
            earth.family.coins-=spec.price;earth.touch?.();
            trees.push({x,z,kind,planted:Date.now(),shaken:0});save();dirty=true;
            message(spec.name+' посажена! Вырастет примерно за '+Math.round(spec.grow/60e3)+' мин. Полив ускоряет рост.');react('smile');
        }});
    }
    let lastFrom={x:0,z:0};
    function standBy(t,gap=.9){
        const dx=lastFrom.x-t.x,dz=lastFrom.z-t.z,l=Math.hypot(dx,dz)||1;
        const s={x:t.x+dx/l*gap,z:t.z+dz/l*gap,pose:'stand'};s.yaw=Math.atan2(t.x-s.x,t.z-s.z)+Math.PI;return s;
    }
    // Один плод срывается с кроны и падает на землю.
    function dropFruit(t,i,spot){
        const fm=fruitMeshes[t.kind];if(!fm)return;
        const {scale}=size(t),h=full*scale,floor=ground(t.x,t.z),[fx,fy,fz]=spot;
        const o=new THREE.Mesh(fm.geometry,fm.material);o.position.set(t.x+fx*h,floor+fy*h,t.z+fz*h);scene.add(o);
        falling.push({obj:o,y:o.position.y,v:-Math.random()*.8,floor:floor+.04+Math.random()*.02});
        if(!drops.has(t))drops.set(t,{set:new Set(),time:0});
        const d=drops.get(t);d.set.add(i);d.time=performance.now();dirty=true;
    }
    // Сорванные во время тряски плоды не сохраняются в доме. Если тряску
    // прервали, через несколько секунд они снова видны на кроне.
    const drops=new WeakMap();
    function droppedOf(t){
        const d=drops.get(t);
        if(d&&performance.now()-d.time>6000){drops.delete(t);return null;}
        return d?.set;
    }
    function shake(t){
        const spot=standBy(t,.75);
        acts.perform('shake',{spot,approach:spot,seconds:2.2,
            // Рывок жителя: крона качается, и с каждым рывком падает яблоко-другое.
            onShake:n=>{
                bump(t.x,t.z);
                if(!ripe(t))return;
                const spots=fruitSpots(t);
                for(let k=0;k<2;k++){const i=(n*2+k)%spots.length;if(!droppedOf(t)?.has(i))dropFruit(t,i,spots[i]);}
            },
            done:()=>{
            bump(t.x,t.z);
            if(!ripe(t)){drops.delete(t);dirty=true;message('Плодов пока нет.');return;}
            const spec=orchardKinds[t.kind];
            const gone=droppedOf(t);
            fruitSpots(t).forEach((s,i)=>{if(!gone?.has(i))dropFruit(t,i,s);});
            drops.delete(t);
            t.shaken=Date.now();save();dirty=true;
            if(earth.gather(spec.fruit,spec.count)){message(spec.count+' × '+(spec.fruit==='apple'?'яблоко':'груша')+' · в рюкзаке');react('smile');}
        }});
    }
    function waterTree(t){
        if(size(t).k>=1){message('Дерево уже выросло, поливать не нужно.');return;}
        if(Date.now()-(t.watered||0)<60e3){message('Недавно полито. Земля ещё влажная.');return;}
        const spot=standBy(t,.8);
        acts.perform('water',{spot,approach:spot,seconds:2.6,prop:'can',done:()=>{
            t.watered=Date.now();t.planted-=orchardKinds[t.kind].grow*.15;save();dirty=true;message('Полито 💧 Дерево подросло.');react('smile');
        }});
    }
    function tap(ray,hit,from,e){
        lastFrom={x:from.x,z:from.z};
        if(!mesh||!trees.length)return false;
        let t=null;
        const direct=ray.intersectObject(mesh,false)[0];
        if(direct&&(!hit||direct.distance<hit.distance+.3))t=trees[direct.instanceId];
        else if(hit)t=at(hit.point.x,hit.point.z);
        if(!t)return false;
        const spec=orchardKinds[t.kind],{k}=size(t),opts=[];
        if(k<1){
            opts.push({icon:'🌱',label:'Растёт · ещё '+Math.max(1,Math.ceil((1-k)*spec.grow/60e3))+' мин',fn:()=>{},disabled:true});
            opts.push({icon:'💧',label:'Полить',fn:()=>waterTree(t)});
        }else if(ripe(t))opts.push({icon:spec.fruit==='apple'?'🍎':'🍐',label:'Потрясти дерево',fn:()=>shake(t)});
        else opts.push({icon:'⏳',label:'Плоды созреют через '+Math.max(1,Math.ceil((spec.again-(Date.now()-t.shaken))/60e3))+' мин',fn:()=>{},disabled:true});
        opts.push({icon:'🪓',label:'Выкопать дерево',fn:()=>{trees=trees.filter(o=>o!==t);save();dirty=true;message(spec.name+' выкопана.');}});
        openMenu(spec.name,opts,e);
        return true;
    }
    return {tap,update,plantAt,canPlant,reload:load,kinds:orchardKinds,get trees(){return trees;}};
}
