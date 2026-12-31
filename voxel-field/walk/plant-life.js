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
// После первых плодов дерево не замирает: ещё полтора часа (и пока игра закрыта)
// оно тянется вверх и вширь, пока не станет большим старым деревом.
const orchardMature=90*60e3;
// Размеры молодого и взрослого дерева в метрах: высота и радиус кроны.
const orchardSizes={apple:{young:4.2,old:7.8,crown:5.2},pear:{young:4.8,old:9,crown:4.4}};
// 0 — молодое плодоносящее, 1 — совсем взрослое. room — метры от ствола до ближайшего
// дома: у стены крона остаётся меньше, чтобы ветки не росли сквозь комнаты.
function orchardMaturity(kind,age,room=Infinity){
    const spec=orchardKinds[kind],{young,old,crown}=orchardSizes[kind];
    const small=crown*young/old,fit=Math.max(0,Math.min(1,(room-small)/(crown-small)));
    return Math.min(fit,Math.max(0,Math.min(1,(age-spec.grow)/orchardMature)));
}
function createOrchard(THREE,{scene,template,ground,earth,acts,collision,bump,message,react,openMenu,sightTarget,sightRoom}){
    const storage='riverside.walk.orchard.v1';
    let trees=[];
    // Деревья лежат в общем доме на сервере (net.js берёт их из этого же ключа), поэтому их видят гости.
    function load(){try{trees=(JSON.parse(localStorage.getItem(storage)||'[]')||[]).filter(t=>orchardKinds[t?.kind]&&Number.isFinite(t.x)&&Number.isFinite(t.z));}catch{trees=[];}dirty=true;}
    const save=()=>{try{localStorage.setItem(storage,JSON.stringify(trees));}catch{}};
    const max=40;
    // Плодов на кроне видно больше, чем попадает в рюкзак: у большого дерева до 36.
    const shownFruit=36;
    // Дерево растёт по-настоящему: ez-tree (MIT, vendor/ez-tree.min.js) строит ствол, ветки и листья
    // для каждого возраста. Кора — Poly Haven bark_brown_02, листья — фото листа (garden/).
    globalThis.EzTreeBase??='garden/';
    const ez=()=>typeof EzTree==='object';
    // Запасной вид без ez-tree: прежняя крона дуба из леса.
    const mesh=!ez()&&template?new THREE.InstancedMesh(template.geometry,template.material,max):null;
    if(mesh){mesh.count=0;mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;scene.add(mesh);}
    template?.geometry.computeBoundingBox();
    const box=template?.geometry.boundingBox,full=box?box.max.y:9;
    // Плоды: по одной InstancedMesh на вид, зелёные плоды — тот же меш с цветом.
    const fruitMeshes={},looseMeshes={};
    // Плод на дереве — несколько сантиметров: вместо 1300–2500 треугольников хватает пары сотен.
    function lighter(geo){
        if(typeof MeshoptSimplifier==='undefined'||!MeshoptSimplifier.supported||!geo.index)return;
        MeshoptSimplifier.ready.then(()=>{
            const at=geo.attributes.position,xyz=new Float32Array(at.count*3);
            for(let i=0;i<at.count;i++)xyz.set([at.getX(i),at.getY(i),at.getZ(i)],i*3);
            const [few]=MeshoptSimplifier.simplify(new Uint32Array(geo.index.array),xyz,3,660,.05);
            if(few.length)geo.setIndex(new THREE.BufferAttribute(new Uint32Array(few),1));
        }).catch(()=>{});
    }
    const loader=new THREE.GLTFLoader();
    for(const [kind,spec] of Object.entries(orchardKinds)){
        loader.load('market/'+spec.fruit+'.glb',g=>{
            let src=null;g.scene.traverse(o=>{if(o.isMesh&&!src)src=o;});if(!src)return;
            const geo=src.geometry.clone();geo.computeBoundingBox();const b=geo.boundingBox,s=.12/Math.max(b.max.y-b.min.y,1e-4);
            geo.translate(-(b.min.x+b.max.x)/2,-(b.min.y+b.max.y)/2,-(b.min.z+b.max.z)/2);geo.scale(s,s,s);
            const many=n=>{
                const o=new THREE.InstancedMesh(geo,src.material,n);o.count=0;o.castShadow=true;o.frustumCulled=false;
                o.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(n*3).fill(1),3);return o;
            };
            const m=many(max*shownFruit),loose=many(shownFruit*2);loose.castShadow=false;
            lighter(geo);
            // Программу видеокарты для «пачки» плодов готовим до показа (иначе рывок).
            Promise.resolve(globalThis.prepareForScreen?.(m)).catch(()=>{}).then(()=>{
                scene.add(m,loose);fruitMeshes[kind]=m;looseMeshes[kind]=loose;dirty=true;
            });
        },undefined,()=>{});
    }
    const now=()=>Date.now();
    const age=start=>globalThis.WorldWeather?.growingTime?.(start,now())??now()-start;
    const size=t=>{const k=Math.min(1,age(t.planted)/orchardKinds[t.kind].grow);return {k,scale:.08+.4*k};};
    // Где стоят дома: клетки фундамента в общей земле (пересчёт раз в секунду вместе с деревьями).
    const reachMax=Math.max(...Object.values(orchardSizes).map(s=>s.crown));
    const homeRoom=new WeakMap();
    function measureRoom(){
        for(const t of trees)homeRoom.set(t,Infinity);
        for(const c of earth.landscape?.values?.()||[]){
            if(c.type!=='foundation')continue;
            for(const t of trees){
                const d=Math.hypot(Math.max(0,Math.abs(c.x-t.x)-.5),Math.max(0,Math.abs(c.z-t.z)-.5));
                if(d<reachMax&&d<homeRoom.get(t))homeRoom.set(t,d);
            }
        }
    }
    const maturity=t=>orchardMaturity(t.kind,age(t.planted),homeRoom.get(t));
    // Взрослое дерево по кругу: отдых (листья) → цветёт → зелёные плоды → спелые.
    function phase(t){
        if(globalThis.WorldWeather?.winter)return {name:'rest',c:0};
        const spec=orchardKinds[t.kind],{k}=size(t);
        if(k<1)return {name:'grow',c:0};
        const c=Math.min(age(t.planted)-spec.grow,age(t.shaken||0))/spec.again;
        return {name:c<.25?'rest':c<.5?'bloom':c<1?'fruit':'ripe',c};
    }
    const ripe=t=>phase(t).name==='ripe';
    const thirsty=t=>!globalThis.WorldWeather?.winter&&size(t).k<1&&age(t.watered||t.planted)>90e3;
    const hash=(a,b)=>{const s=Math.sin(a*127.1+b*311.7)*43758.5453;return s-Math.floor(s);};
    let dirty=true,lastSecond=-1;
    load();
    // ---------- модели деревьев по возрасту (одна на вид, возраст и вариант) ----------
    // Яблоня: короткий ствол и широкая круглая крона. Груша: выше и уже, ветки тянутся вверх.
    // card — размер веточки с листьями в метрах (фото веточек: garden/leaf-*.webp).
    const looks={
        apple:{angle:58,children:6,start:.30,trunk:.62,limb:4.9,card:.62,wide:1.0},
        pear:{angle:40,children:7,start:.24,trunk:.95,limb:3.4,card:.58,wide:1.0},
    };
    const pictures=new Map(),texLoader=new THREE.TextureLoader();
    function picture(name,color=true,repeat){
        let t=pictures.get(name);
        if(!t){
            t=texLoader.load('garden/'+name+'.webp');if(color)t.colorSpace=THREE.SRGBColorSpace;
            if(repeat){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(...repeat);}
            t.anisotropy=repeat?4:2;pictures.set(name,t);
        }
        return t;
    }
    const barkRepeat=[1,.12];
    const shapes=new Map();
    // old — взрослое дерево: тот же скелет (то же зерно), но ствол толще, а крона гуще.
    function shape(kind,a,variant,old=false){
        const id=kind+':'+(old?'old':a)+':'+variant;
        if(shapes.has(id))return shapes.get(id);
        const look=looks[kind],{young}=orchardSizes[kind],tree=new EzTree.Tree();
        tree.options.copy(JSON.parse(JSON.stringify(EzTree.TreePreset['Oak Small'])));
        const o=tree.options;
        o.seed=1000+variant*77+(kind==='pear'?13:0);
        o.bark.textured=false;o.leaves.type=kind;
        o.leaves.size=1;o.leaves.sizeVariance=.3;o.leaves.start=.1;o.leaves.count=old?11:5;
        o.branch.levels=a<.3?1:a<.7?2:3;
        o.branch.length[0]*=look.trunk;o.branch.length[1]*=look.limb/4.55*(.55+.45*a);
        // Саженец — тонкий прямой прутик, со временем ствол толстеет и чуть изгибается.
        const thick=.34+.66*a;
        for(const k of [0,1,2,3])o.branch.radius[k]*=k?1:thick*(old?1.3:1);
        o.branch.gnarliness[0]*=a*a;o.branch.sections={0:8,1:5,2:4,3:2};o.branch.segments={0:8,1:5,2:3,3:3};
        o.branch.start[1]=a<.3?.38:look.start+.1*(1-a);o.branch.angle[1]=look.angle;o.branch.children[0]=a<.3?5:look.children;
        o.branch.force.strength=.012;
        tree.generate();tree.updateMatrixWorld(true);
        const bb=new THREE.Box3().setFromObject(tree.branchesMesh),h=Math.max(.1,bb.max.y-bb.min.y);
        const tall=.7+(young-.7)*a,scale=tall/h/1.08;
        const twigs=dress(tree,h,look.card*(old?.62:.42+.58*a)/scale,a<.3?.16:.24);
        // Плоды висят снаружи кроны, поодиночке и парами.
        const spots=[];let top=h*scale;
        for(const q of twigs)top=Math.max(top,q.y*scale);
        // Смотрим из середины кроны во все стороны (больше вбок и вниз, где видно с земли)
        // и вешаем плод на самую дальнюю веточку — так он не прячется в листве.
        const cy=twigs.reduce((a,q)=>a+q.my,0)/Math.max(1,twigs.length),reach=[];
        for(let k=0;k<shownFruit&&twigs.length;k++){
            const n=(k*11)%shownFruit,up=-.62+1.15*(n+.5)/shownFruit,a=n*2.39996+variant,c=Math.sqrt(1-up*up),d=[Math.cos(a)*c,up,Math.sin(a)*c];
            let best=null,far=-Infinity;
            for(const q of twigs){
                const y=q.my-cy,l=Math.hypot(q.mx,y,q.mz),along=q.mx*d[0]+y*d[1]+q.mz*d[2],score=along-2.2*Math.sqrt(Math.max(0,l*l-along*along));
                if(score>far){far=score;best=q;}
            }
            const l=Math.hypot(best.mx,best.my-cy,best.mz)||1,push=best.card*.42;
            reach.push([best.mx+best.mx/l*push,best.my+(best.my-cy)/l*push*.5-.02*h,best.mz+best.mz/l*push]);
        }
        for(const [k,[x,y,z]] of reach.entries()){
            // Если две стороны выбрали одну веточку, плоды висят парой, а не один в другом.
            const same=reach.slice(0,k).filter(p=>Math.hypot(p[0]-x,p[1]-y,p[2]-z)<.02*h).length;
            const l=Math.hypot(x,z)||1,turn=same%2?1:-1,off=same?.026*h*Math.ceil(same/2)*turn:0;
            spots.push([(x-z/l*off)*scale,(y-(same?.012*h:0))*scale,(z+x/l*off)*scale]);
        }
        const box=new THREE.Box3().setFromObject(tree.leavesMesh);
        const crown=.38*Math.max(box.max.x-box.min.x,box.max.z-box.min.z);
        const bark=tree.branchesMesh.material;
        bark.color.setHex(0xffffff);bark.shininess=6;bark.specular.setHex(0x1c1a17);
        bark.map=picture('bark-'+kind,true,barkRepeat);bark.normalMap=picture('bark-'+kind+'-nor',false,barkRepeat);
        const leaf=tree.leavesMesh.material;
        leaf.vertexColors=true;
        // Картинку листьев уже загрузил ez-tree: берём ту же, второй раз не качаем.
        if(!pictures.has('leaf-'+kind))pictures.set('leaf-'+kind,leaf.map);
        leaf.alphaTest=.42;leaf.shininess=12;leaf.specular.setHex(0x1b2114);
        const v={tree,scale,spots,top,tall,kind,crown:crown*scale,leaves:{green:leaf},size:[h,crown]};shapes.set(id,v);
        seeThrough(bark,h,crown);seeThrough(leaf,h,crown,true);
        return v;
    }
    // Приводит крону ez-tree к виду настоящей: веточки нужного размера, ветки не лежат на земле,
    // свет ложится на всю крону как на шар (нормали наружу), внутри и снизу темнее.
    // Возвращает веточки: основание x,y,z и середина карточки mx,my,mz.
    function dress(tree,h,card,clear){
        const leaf=tree.leavesMesh.geometry,wood=tree.branchesMesh.geometry,p=leaf.attributes.position,b=wood.attributes.position;
        const lift=(x,y,z)=>{
            const far=Math.min(1,Math.max(0,(Math.hypot(x,z)-.05*h)/(.10*h))),low=clear*h*far,soft=.10*h;
            return y>=low+soft||!far?y:low+soft*Math.exp((y-low-soft)/soft);
        };
        for(let i=0;i<b.count;i++)b.setY(i,lift(b.getX(i),b.getY(i),b.getZ(i)));
        wood.computeVertexNormals();
        // Углы карточки ez-tree: 0 и 3 — верх, 1 и 2 — низ (там черешок).
        const twigs=[];let far=0,low=Infinity,high=0;
        for(let k=0;k<p.count;k+=4){
            const mid=c=>(p['get'+c](k+1)+p['get'+c](k+2))/2,x=mid('X'),y=mid('Y'),z=mid('Z'),up=lift(x,y,z)-y;
            for(let q=0;q<4;q++)p.setXYZ(k+q,x+(p.getX(k+q)-x)*card,y+up+(p.getY(k+q)-y)*card,z+(p.getZ(k+q)-z)*card);
            const at=c=>(p['get'+c](k)+p['get'+c](k+1)+p['get'+c](k+2)+p['get'+c](k+3))/4;
            twigs.push({y:y+up,x,z,card,mx:at('X'),my:at('Y'),mz:at('Z')});
        }
        for(const t of twigs){far=Math.max(far,Math.hypot(t.x,t.z));low=Math.min(low,t.y);high=Math.max(high,t.y);}
        const cy=(low+high)/2,ry=Math.max(1e-3,(high-low)/2),r=Math.max(1e-3,far);
        const n=new Float32Array(p.count*3),c=new Float32Array(p.count*3);
        for(let i=0;i<p.count;i++){
            const x=p.getX(i)/r,y=(p.getY(i)-cy)/ry,z=p.getZ(i)/r,l=Math.hypot(x,y+.25,z)||1;
            n.set([x/l,(y+.25)/l,z/l],i*3);
            const shade=Math.min(1.25,.50+.70*Math.min(1.1,Math.hypot(x,y,z))+.12*y);
            c.set([shade,shade,shade*.97],i*3);
        }
        leaf.setAttribute('normal',new THREE.BufferAttribute(n,3));leaf.setAttribute('color',new THREE.BufferAttribute(c,3));
        leaf.computeBoundingSphere();leaf.computeBoundingBox();wood.computeBoundingSphere();wood.computeBoundingBox();
        return twigs;
    }
    // Один материал листвы на состояние: зелёная, осенняя, в цвету (фото веточки с цветами).
    function foliage(s,state){
        if(!s.leaves[state]){
            const m=s.leaves[state]=s.leaves.green.clone();
            if(state==='autumn')m.color.setRGB(1.75,1.02,.34);
            else{m.map=picture('leaf-'+s.kind+'-bloom');m.color.setHex(0xffffff);}
            seeThrough(m,...s.size,true);
        }
        return s.leaves[state];
    }
    // Большая крона между камерой и жителем целиком становится полупрозрачной —
    // то же правило, что у лесных деревьев (treeFade в walk.js).
    const air=typeof fieldWind==='object'?fieldWind:null;
    function seeThrough(material,h,crown,leaves=false){
        const sight=!!(sightTarget&&sightRoom);
        material.onBeforeCompile=shader=>{
            if(leaves){
                // Ветер — общий с травой и грядками; лист освещён одинаково с обеих сторон;
                // издалека мелкие листья не тают (мип-уровни прозрачности чуть усилены).
                air?.shaderAir(shader);
                shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
                    ${air?`{
                        vec4 place=modelMatrix*vec4(transformed,1.);
                        vec2 gust=airAt(place.xz)*(.02+.05*uv.y);
                        float flutter=.018*uv.y*sin(fieldAir.z*9.+dot(place.xyz,vec3(2.7,3.1,2.3)));
                        mvPosition=viewMatrix*(place+vec4(gust.x+flutter,flutter,gust.y-flutter,0.));
                        gl_Position=projectionMatrix*mvPosition;
                    }`:''}`);
                shader.fragmentShader=shader.fragmentShader
                    .replace('#include <normal_fragment_begin>','vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
                    .replace('#include <map_fragment>',`#include <map_fragment>
                        {vec2 px=fwidth(vMapUv)*512.;diffuseColor.a*=1.+.28*max(0.,log2(max(px.x,px.y)));}`);
            }
            if(!sight)return;
            Object.assign(shader.uniforms,{sightTarget,sightRoom,crownShape:{value:new THREE.Vector3(h*.1,h,crown)}});
            shader.vertexShader='uniform vec3 sightTarget;uniform vec3 crownShape;varying float treeFade;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
                {
                    vec3 low=(modelViewMatrix*vec4(0.,crownShape.x,0.,1.)).xyz,high=(modelViewMatrix*vec4(0.,crownShape.y,0.,1.)).xyz;
                    float depth=-.5*(low.z+high.z),behind=sightTarget.z-depth;
                    vec2 a=low.xy/max(.3,-low.z),b=high.xy/max(.3,-high.z),s=-sightTarget.xy/max(.3,sightTarget.z),ab=b-a;
                    float t=clamp(dot(s-a,ab)/max(1e-5,dot(ab,ab)),0.,1.);
                    float miss=length(s-a-ab*t)*max(.3,depth),reach=crownShape.z*length(modelMatrix[0].xyz)+.45;
                    treeFade=(1.-smoothstep(.7*reach,1.25*reach,miss))*smoothstep(.4,1.6,behind);
                    treeFade=max(treeFade,1.-smoothstep(1.2,3.,depth));
                }`);
            shader.fragmentShader='uniform float sightRoom;varying float treeFade;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
                if(treeFade>.01&&fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<treeFade*(.74+9.*sightRoom))discard;`);
        };
        material.customProgramCacheKey=()=>'orchard-'+(leaves?'leaves':'bark')+(sight?'-fade':'');
    }
    const views=new Map();   // tree -> {group,key,shape,grow}
    function viewOf(t){
        const {k}=size(t),a=k>=1?1:Math.max(.1,Math.floor(k*8)/8),state=phase(t).name==='bloom'?'bloom':globalThis.WorldWeather?.autumn?'autumn':'green',variant=Math.floor(hash(t.x,t.z)*3);
        const big=maturity(t),old=big>=.3,key=t.kind+':'+(old?'old':a)+':'+variant;
        const {young,old:tall}=orchardSizes[t.kind];
        let v=views.get(t);
        if(v?.key!==key){
            if(v){scene.remove(v.group);kicks.delete(v);}
            const s=shape(t.kind,a,variant,old),group=new THREE.Group();
            for(const m of [s.tree.branchesMesh,s.tree.leavesMesh]){
                const leaves=m===s.tree.leavesMesh;
                if(leaves&&globalThis.WorldWeather?.winter)continue;
                const c=new THREE.Mesh(m.geometry,m.material);if(leaves)c.name='leaves';
                c.castShadow=true;c.receiveShadow=true;group.add(c);
            }
            group.position.set(t.x,ground(t.x,t.z)-.04,t.z);group.rotation.y=hash(t.x,t.z)*6.283;
            scene.add(group);
            v={group,key,shape:s};views.set(t,v);
        }
        // Взрослеет плавно, без скачков: та же модель понемногу увеличивается.
        // Саженец тоже тянется вверх каждую секунду, а не ступеньками.
        v.grow=k<1?Math.max(1,(.7+(young-.7)*k)/v.shape.tall):1+(tall/young-1)*big;
        const crown=v.group.getObjectByName('leaves');if(crown)crown.material=foliage(v.shape,state);
        v.group.scale.setScalar(v.shape.scale*v.grow);
        return v;
    }
    const pose=new THREE.Object3D(),tint=new THREE.Color();
    function spotsOf(t){
        if(!ez()){
            const n=orchardKinds[t.kind].count,out=[],{scale}=size(t),h=full*scale,crownR=box?Math.max(box.max.x-box.min.x,box.max.z-box.min.z)/2:3;
            for(let i=0;i<n;i++){
                const a=(i+hash(t.x+i,t.z)*.8)/n*6.283,hh=.38+.36*hash(t.z+i*3,t.x),r=(.62+.25*hash(i,t.x+t.z))*crownR/full*Math.sin(Math.PI*(.25+.6*(hh-.38)/.36));
                out.push([t.x+Math.cos(a)*r*h,ground(t.x,t.z)+hh*h,t.z+Math.sin(a)*r*h]);
            }
            return out;
        }
        const v=viewOf(t),ry=v.group.rotation.y,c=Math.cos(ry),s=Math.sin(ry),y0=v.group.position.y;
        return v.shape.spots.slice(0,Math.round(14+(shownFruit-14)*maturity(t))).map(([x,y,z])=>[t.x+(x*c+z*s)*v.grow,y0+y*v.grow,t.z+(z*c-x*s)*v.grow]);
    }
    const falling=[];   // падающие плоды после встряски
    // Все падающие плоды одного вида рисуются за один вызов, сколько бы их ни было.
    function drawLoose(){
        for(const m of Object.values(looseMeshes))m.count=0;
        tint.setRGB(1.25,1.15,1);
        for(const f of falling){
            const m=looseMeshes[f.kind];if(!m||m.count>=m.instanceMatrix.count)continue;
            pose.position.set(f.x,f.y,f.z);pose.rotation.set(f.roll,f.x*7,0);pose.scale.setScalar(f.size);pose.updateMatrix();
            m.setMatrixAt(m.count,pose.matrix);m.setColorAt(m.count,tint);m.count++;
        }
        for(const m of Object.values(looseMeshes)){m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;m.computeBoundingSphere();}
    }
    // Плод крупного дерева чуть крупнее: 11 см у молодого, 14 см у взрослого.
    const fruitSize=t=>(t.kind==='pear'?1.15:.95)+.25*maturity(t);
    function rebuild(){
        dirty=false;measureRoom();
        if(mesh)mesh.count=0;
        for(const m of Object.values(fruitMeshes))m.count=0;
        if(ez())for(const [t,v] of views)if(!trees.includes(t)){scene.remove(v.group);views.delete(t);}
        for(const t of trees){
            if(ez())viewOf(t);
            else if(mesh){
                const {scale}=size(t);
                pose.position.set(t.x,ground(t.x,t.z)-.04,t.z);pose.rotation.set(0,hash(t.x,t.z)*6.283,0);pose.scale.setScalar(scale);pose.updateMatrix();
                mesh.setMatrixAt(mesh.count++,pose.matrix);
            }
            if(t.dropping)continue;
            const ph=phase(t),fm=fruitMeshes[t.kind];
            if(fm&&(ph.name==='fruit'||ph.name==='ripe')){
                const grow=fruitSize(t)*(ph.name==='ripe'?1:.3+.6*(ph.c-.5)/.5),red=ph.name==='ripe'?1:Math.max(0,(ph.c-.75)/.25)*.6;
                tint.setRGB(.55+.7*red,.95+.2*red,.35+.65*red);
                const gone=ph.name==='ripe'?droppedOf(t):null;
                for(const [i,[x,y,z]] of spotsOf(t).entries()){
                    if(gone?.has(i))continue;
                    pose.position.set(x,y,z);pose.rotation.set(0,x*7,(z*13%1)*.4);pose.scale.setScalar(grow);pose.updateMatrix();
                    fm.setMatrixAt(fm.count,pose.matrix);fm.setColorAt(fm.count,tint);fm.count++;
                }
            }
        }
        if(mesh){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}
        for(const m of Object.values(fruitMeshes)){m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;m.computeBoundingSphere();}
    }
    function update(dt){
        const s=Math.floor(Date.now()/1000);
        if(s!==lastSecond){lastSecond=s;if(trees.length)dirty=true;}
        if(falling.length){
            for(let i=falling.length-1;i>=0;i--){
                const f=falling[i];f.v-=9.8*dt;f.y+=f.v*dt;
                if(f.y<=f.floor){f.y=f.floor;f.v=-f.v*.3;if(Math.abs(f.v)<.4){f.v=0;f.rest=(f.rest||0)+dt;}}
                f.roll+=dt*4*(f.v?1:0);
                if(f.rest>1.2)falling.splice(i,1);
            }
            drawLoose();
        }
        if(kicks.size)sway(dt);
        if(dirty)rebuild();
    }
    collision?.add((x0,z0,x1,z1,out)=>{for(const t of trees)if(size(t).k>.35&&t.x>x0-1&&t.x<x1+1&&t.z>z0-1&&t.z<z1+1){const half=.18+.12*maturity(t);out.push({x:t.x,z:t.z,hw:half,hd:half,rot:0,tag:'tree'});}});
    const at=(x,z)=>trees.find(t=>Math.hypot(t.x-x,t.z-z)<.6);
    function canPlant(x,z){
        if(globalThis.WorldWeather?.winter)return false;
        if(!earth.workable(x,z)||earth.bedAt(x,z)||earth.landscapeAt?.(x,z)||earth.treeAt?.(x,z))return false;
        return !trees.some(t=>Math.hypot(t.x-x,t.z-z)<2.5);
    }
    function plantAt(p,kind){
        if(globalThis.WorldWeather?.winter){message('❄️ Саджанці можна висадити навесні.');return;}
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
        const [x,y,z]=spot;
        falling.push({kind:t.kind,x,y,z,roll:0,size:fruitSize(t),v:-Math.random()*.8,floor:ground(x,z)+.04+Math.random()*.02});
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
    // Модель ez-tree не получает качание из шейдера леса (bump), поэтому
    // при каждом рывке наклоняем само дерево и даём ему затухающе покачаться.
    const kicks=new Map();
    function kick(t){const v=views.get(t);if(v)kicks.set(v,{age:0,yaw:Math.atan2(lastFrom.x-t.x,lastFrom.z-t.z)});}
    function sway(dt){
        for(const [v,k] of kicks){
            k.age+=dt;const a=.035*Math.sin(k.age*13)*Math.exp(-2.2*k.age);
            v.group.rotation.x=a*Math.cos(k.yaw);v.group.rotation.z=-a*Math.sin(k.yaw);
            if(k.age>2.5){v.group.rotation.x=v.group.rotation.z=0;kicks.delete(v);}
        }
    }
    function shake(t){
        const spot=standBy(t,.75);
        acts.perform('shake',{spot,approach:spot,seconds:2.2,
            // Рывок жителя: крона качается, и с каждым рывком падает яблоко-другое.
            onShake:n=>{
                bump(t.x,t.z);kick(t);
                if(!ripe(t))return;
                const spots=spotsOf(t);
                for(let k=0;k<2;k++){const i=(n*2+k)%spots.length;if(!droppedOf(t)?.has(i))dropFruit(t,i,spots[i]);}
            },
            done:()=>{
            bump(t.x,t.z);
            if(!ripe(t)){drops.delete(t);dirty=true;message('Плодов пока нет.');return;}
            const spec=orchardKinds[t.kind];
            const gone=droppedOf(t);
            spotsOf(t).forEach((s,i)=>{if(!gone?.has(i))dropFruit(t,i,s);});
            drops.delete(t);
            t.shaken=Date.now();save();dirty=true;
            if(earth.gather(spec.fruit,spec.count)){message(spec.count+' × '+(spec.fruit==='apple'?'яблоко':'груша')+' · в рюкзаке');react('smile');}
        }});
    }
    function waterTree(t){
        if(globalThis.WorldWeather?.winter)return;
        if(size(t).k>=1){message('Дерево уже выросло, поливать не нужно.');return;}
        if(Date.now()-(t.watered||0)<60e3){message('Недавно полито. Земля ещё влажная.');return;}
        const spot=standBy(t,.8);
        acts.perform('water',{spot,approach:spot,seconds:2.6,prop:'can',done:()=>{
            t.watered=Date.now();t.planted-=orchardKinds[t.kind].grow*.15;save();dirty=true;message('Полито 💧 Дерево подросло.');react('smile');
        }});
    }
    // Значки над деревьями (рисует garden-care.js): лейка — полить саженец, корзина — плоды созрели.
    function marks(){
        const out=[];
        for(const t of trees){
            if(globalThis.landOwns&&!globalThis.landOwns(t.x,t.z))continue;
            const need=ripe(t)?'shake':thirsty(t)?'water':null;if(!need)continue;
            const v=views.get(t),top=ez()?(v?v.shape.top*v.grow:2):full*size(t).scale;
            // Макушка большого дерева не помещается на экран: значок висит под кроной, со стороны жителя.
            let x=t.x,z=t.z,y=top+.5;
            if(y>5.2){
                const p=globalThis.walkResident?.position||lastFrom,dx=p.x-x,dz=p.z-z,l=Math.hypot(dx,dz)||1;
                // Житель снаружи — значок у края кроны, чтобы его не закрывали листья.
                const edge=v?v.shape.crown*v.grow*1.3:1.1,gap=l>edge+1.5?edge:1.1;
                x+=dx/l*gap;z+=dz/l*gap;y=2.1;
            }
            out.push({id:'tree:'+t.x+','+t.z,x,z,y:ground(t.x,t.z)+y,need,fruit:orchardKinds[t.kind].fruit,
                run:()=>{lastFrom=globalThis.walkResident?.position||lastFrom;need==='shake'?shake(t):waterTree(t);return true;}});
        }
        return out;
    }
    // Дерево стоит между камерой и жителем (на экране оно полупрозрачное).
    function faded(v,eye,from){
        const p=v.group.position,dx=from.x-eye.x,dz=from.z-eye.z,l=Math.hypot(dx,dz)||1;
        const along=((p.x-eye.x)*dx+(p.z-eye.z)*dz)/l,miss=Math.abs((p.x-eye.x)*dz-(p.z-eye.z)*dx)/l;
        return along<3||along<l-.4&&miss<1.25*(v.shape.crown*v.grow+.45);
    }
    function tap(ray,hit,from,e){
        lastFrom={x:from.x,z:from.z};
        if(!trees.length)return false;
        let t=null;
        if(mesh){
            const direct=ray.intersectObject(mesh,false)[0];
            if(direct&&(!hit||direct.distance<hit.distance+.3))t=trees[direct.instanceId];
        }else{
            let best=hit?hit.distance+.3:Infinity;
            for(const [tr,v] of views){
                // Сквозь прозрачную крону касаются земли и грядок за ней, а не дерева.
                const through=faded(v,ray.ray.origin,from);
                const d=ray.intersectObject(v.group,true).find(h=>!through||h.point.y<v.group.position.y+2.2);
                if(d&&d.distance<best){best=d.distance;t=tr;}
            }
        }
        if(!t&&hit)t=at(hit.point.x,hit.point.z);
        if(!t)return false;
        const spec=orchardKinds[t.kind],{k}=size(t),opts=[],ph=phase(t);
        if(globalThis.WorldWeather?.winter){
            opts.push({icon:'❄️',label:'Дерево відпочиває до весни',fn:()=>{},disabled:true});
        }else if(k<1){
            opts.push({icon:'🌱',label:'Растёт · ещё '+Math.max(1,Math.ceil((1-k)*spec.grow/60e3))+' мин',fn:()=>{},disabled:true});
            opts.push({icon:'💧',label:'Полить',fn:()=>waterTree(t)});
        }else if(ph.name==='ripe')opts.push({icon:spec.fruit==='apple'?'🍎':'🍐',label:'Потрясти дерево',fn:()=>shake(t)});
        else opts.push({icon:ph.name==='bloom'?'🌸':'⏳',label:(ph.name==='bloom'?'Цветёт · ':'')+'Плоды созреют через '+Math.max(1,Math.ceil((1-ph.c)*spec.again/60e3))+' мин',fn:()=>{},disabled:true});
        opts.push({icon:'🪓',label:'Выкопать дерево',fn:()=>{trees=trees.filter(o=>o!==t);save();dirty=true;message(spec.name+' выкопана.');}});
        openMenu(spec.name,opts,e);
        return true;
    }
    return {tap,update,plantAt,canPlant,marks,reload:load,kinds:orchardKinds,get trees(){return trees;}};
}
