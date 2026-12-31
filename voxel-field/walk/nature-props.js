'use strict';

// Природа разнообразнее: настоящие 3D-модели Poly Haven (CC0, models/CREDITS.md) —
// мшистые валуны, пни, упавшие стволы, сухие ветки, широкие папоротники, крапива,
// барвинок, чистотел, одуванчики — раскиданы вокруг жителя в диком краю.
// Место для каждой вещи выбирается по клетке мира (хеш), поэтому при возвращении
// всё лежит там же. Одна модель = один InstancedMesh (один вызов отрисовки).
// Большое (камни, пни, брёвна) — твёрдое: через collision.add в walk.js.
// В долине у домов вещи ставятся только рядом с уже растущими там дикими растениями,
// чтобы ничего не появилось на участках, грядках и дорожках.
const NATURE_PROPS={
    // name: [вид, размер от–до, радиус твёрдости (×размер), тень]
    moss_rock_a:['rock',.45,.8,.8,true],moss_rock_b:['rock',.4,.75,.85,true],
    moss_rock_c:['rock',.6,1.2,.6,true],moss_rock_d:['rock',.6,1.15,.62,true],
    stump_a:['wood',.8,1.1,.42,true],stump_b:['wood',.8,1.1,.42,true],
    log:['log',.9,1.2,0,true],branches:['twig',1.5,2.1,0,false],
    fern_a:['fern',.9,1.35,0,false],fern_b:['fern',.9,1.3,0,false],
    nettle:['herb',2.6,3.4,0,false],periwinkle:['flower',2,2.6,0,false],
    dandelion_a:['flower',1.8,2.4,0,false],celandine_a:['flower',2,2.6,0,false],
    celandine_b:['flower',1.8,2.4,0,false],weed:['herb',1.8,2.4,0,false],
};

function natureHash(x,z,n){
    let h=Math.imul(x|0,73856093)^Math.imul(z|0,19349663)^Math.imul(n|0,83492791);
    h=Math.imul(h^(h>>>13),1274126177);
    return ((h^(h>>>16))>>>0)/4294967296;
}

// Что вырастет в клетке (3×3 м). Возвращает список {name,x,z,size,turn} или [].
// ctx: {grove:0..1 густота леса, y:высота, meadow: поляна или нет}
function natureCell(cx,cz,ctx){
    const r=natureHash(cx,cz,201),pick=(list,k)=>list[Math.floor(natureHash(cx,cz,k)*list.length)%list.length];
    const at=(k,spread)=>({x:cx*3+.5+2*natureHash(cx,cz,k)+(spread||0),z:cz*3+.5+2*natureHash(cx,cz,k+1)});
    // Пятна: цветы и папоротник растут куртинами, а не ровным ситом.
    const patch=.5+.3*Math.sin(cx*.31+cz*.17+1.1)+.2*Math.cos(cz*.43-cx*.13);
    const one=(name,k)=>{const p=at(k);return [{name,x:p.x,z:p.z,k}];};
    const clump=(name,k,n)=>{
        const c=at(k),out=[];
        for(let i=0;i<n;i++){
            const a=natureHash(cx,cz,k+10+i)*6.283,d=.15+.55*natureHash(cx,cz,k+20+i);
            out.push({name:typeof name==='function'?name(i):name,x:c.x+Math.cos(a)*d,z:c.z+Math.sin(a)*d,k:k+30+i});
        }
        return out;
    };
    const {grove,y}=ctx;
    if(ctx.zone==='meadow'&&patch>.43&&r<.35)
        return clump(pick(['dandelion_a','celandine_a','periwinkle'],241),242,4);
    if(ctx.zone==='birch'&&patch>.5&&r<.21)return clump('periwinkle',248,3);
    if(y>27)return r<.07+.04*Math.min(1,(y-27)/8)?one(pick(['moss_rock_a','moss_rock_b','moss_rock_c'],202),203):[];
    if(grove>.3){
        if(r<.07)return one(pick(['stump_a','stump_b'],204),205);
        if(r<.13)return one('log',206);
        if(r<.22)return one('branches',207);
        if(r<.32)return one(pick(['moss_rock_a','moss_rock_b','moss_rock_c','moss_rock_d'],208),209);
        if(r<.32+.24*patch)return clump(i=>i%2?'fern_a':'fern_b',210,1+Math.floor(natureHash(cx,cz,211)*3));
        if(r<.62)return clump('nettle',212,2+Math.floor(natureHash(cx,cz,213)*3));
        return [];
    }
    if(grove>.08||ctx.edge){   // опушка
        if(r<.04)return one(pick(['stump_a','stump_b'],214),215);
        if(r<.06)return one('log',231);
        if(r<.1)return one('branches',216);
        if(r<.16)return one(pick(['moss_rock_a','moss_rock_b','moss_rock_c','moss_rock_d'],217),218);
        if(r<.16+.14*patch)return clump(i=>i%2?'fern_b':'fern_a',219,1+Math.floor(natureHash(cx,cz,220)*2));
        if(r<.38)return clump('nettle',221,2+Math.floor(natureHash(cx,cz,222)*3));
        if(r<.5)return clump(pick(['celandine_a','periwinkle'],232),233,3+Math.floor(natureHash(cx,cz,234)*3));
        return [];
    }
    // Луг
    if(r<.03)return one(pick(['moss_rock_a','moss_rock_b','moss_rock_c','moss_rock_d'],223),224);
    if(r<.04)return one('branches',225);
    if(r<.045)return one(pick(['stump_a','stump_b'],235),236);
    const flowers=patch>.62?.4:patch>.45?.18:.05;
    if(r<.045+flowers){
        const kind=pick(['celandine_a','celandine_b','periwinkle','dandelion_a'],226);
        return clump(i=>i%3===2?'dandelion_a':kind,227,3+Math.floor(natureHash(cx,cz,228)*4));
    }
    if(r<.045+flowers+.06)return clump('weed',229,2+Math.floor(natureHash(cx,cz,230)*3));
    return [];
}

// Что река вынесла на берег: сухие ветки, изредка бревно, пара замшелых камней.
// Те же модели и пулы, что в лесу. h — высота над водой в середине клетки.
function shoreCell(cx,cz,h){
    if(h<.12||h>1.5)return [];
    const r=natureHash(cx,cz,301);
    if(r>.17)return [];
    const name=r<.085?'branches':r<.11?'log':['moss_rock_a','moss_rock_b','moss_rock_c'][Math.floor(natureHash(cx,cz,302)*3)%3];
    return [{name,x:cx*3+.5+2*natureHash(cx,cz,303),z:cz*3+.5+2*natureHash(cx,cz,304),k:305,shore:true}];
}

function createNatureProps(THREE,{scene,mobile,ground,allow,field,earth,world,applyLight}){
    const reach=mobile?16:30,cell=3;
    const pools=new Map(),solidList=[];
    let ready=false,previous='';
    // Деревья рядом (стволы леса и долины), чтобы не класть камень в ствол.
    const trees=new Map();
    for(const [x,z,type] of world.plants||[]){
        if(!/^(forest_|wild_rock|wild_fern|wild_heather|wild_bush|wild_berry)/.test(type))continue;
        const k=Math.floor(x/cell)+','+Math.floor(z/cell);
        if(!trees.has(k))trees.set(k,[]);
        trees.get(k).push([x,z,type.startsWith('forest_')||type==='wild_rock']);
    }
    const frontierCells=new Map();
    function frontierTrees(gx,gz){
        const k=gx+','+gz;let list=frontierCells.get(k);
        if(list)return list;
        if(frontierCells.size>3000)frontierCells.clear();
        list=[];
        const p=field.prop(gx,gz);if(p)list.push(p);
        if(field.groveMask(gx*8+4,gz*8+4)>.05)list.push(...field.extras(gx,gz));
        frontierCells.set(k,list);return list;
    }
    function nearTrunk(x,z,gap){
        const gx=Math.floor(x/8),gz=Math.floor(z/8);
        for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)for(const t of frontierTrees(gx+i,gz+j)){
            if(!earth.felled?.has(t.x+','+t.z)&&Math.hypot(t.x-x,t.z-z)<gap)return true;
        }
        const cx=Math.floor(x/cell),cz=Math.floor(z/cell);
        for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
            const l=trees.get((cx+i)+','+(cz+j));
            if(l)for(const [tx,tz,solid] of l)if(solid&&Math.hypot(tx-x,tz-z)<gap)return true;
        }
        return false;
    }
    // В долине: клетка годится, только если рядом уже растёт дикое (не газон участка).
    function wildValley(cx,cz){
        for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)if(trees.has((cx+i)+','+(cz+j)))return true;
        return false;
    }
    const loader=new THREE.GLTFLoader();
    loader.load('models/nature-props.glb?v=1',gltf=>{
        gltf.scene.traverse(o=>{
            if(!o.isMesh||!NATURE_PROPS[o.name])return;
            const [kind,,, ,shadow]=NATURE_PROPS[o.name],src=o.material;
            const plant=kind!=='rock'&&kind!=='wood'&&kind!=='log';
            const material=new THREE.MeshLambertMaterial({map:src.map,normalMap:src.normalMap||null,
                side:plant||kind==='twig'?THREE.DoubleSide:THREE.FrontSide,alphaTest:src.alphaTest||(src.transparent?.5:0)});
            if(plant)material.color.setRGB(.92,.95,.9);   // в тон приглушённой зелени игры
            else if(kind==='rock')material.color.setRGB(.86,.88,.86);   // меньше рыжины, ближе к серым камням игры
            applyLight?.(material);
            if(!plant)globalThis.WorldWeather?.patchSnow?.(material);   // зимой — шапка снега
            const geometry=o.geometry;geometry.computeBoundingBox();
            const capacity=kind==='flower'||kind==='herb'?(mobile?260:620):kind==='fern'?(mobile?90:200):(mobile?40:90);
            const mesh=new THREE.InstancedMesh(geometry,material,capacity);
            mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;
            mesh.castShadow=shadow&&!mobile;mesh.receiveShadow=true;
            if(!shadow)mesh.userData.skipSunCast=true;
            mesh.name='nature-'+o.name;
            scene.add(mesh);pools.set(o.name,mesh);
        });
        ready=true;previous='';
    },undefined,e=>console.warn('nature-props',e));

    const pose=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),tilt=new THREE.Vector3();
    function place(item,list){
        const spec=NATURE_PROPS[item.name],mesh=pools.get(item.name);
        if(!spec||!mesh||mesh.count>=mesh.instanceMatrix.count)return;
        const {x,z}=item,[kind,s0,s1,solid]=spec;
        if(globalThis.WorldWeather?.winter&&(kind==='flower'||kind==='herb'||kind==='fern'))return;
        // На телефоне и планшете куртины цветов и трав вдвое реже.
        if(mobile&&(kind==='flower'||kind==='herb')&&item.k%2)return;
        const size=s0+(s1-s0)*natureHash(Math.round(x*10),Math.round(z*10),item.k);
        const yaw=natureHash(Math.round(x*7),Math.round(z*7),item.k+1)*6.283;
        const y=ground(x,z);
        pose.position.set(x,y,z);pose.rotation.set(0,yaw,0);pose.scale.setScalar(size);
        if(kind==='log'||kind==='rock'||kind==='wood'||kind==='twig'){
            // Лечь по склону и чуть утонуть в земле, чтобы не висеть краем в воздухе.
            const dx=ground(x-.6,z)-ground(x+.6,z),dz=ground(x,z-.6)-ground(x,z+.6);
            pose.quaternion.setFromUnitVectors(up,tilt.set(dx/1.2,1,dz/1.2).normalize());
            pose.rotateY(yaw);
            pose.position.y-=kind==='rock'?.12*size:kind==='log'?.06:.03;
        }else pose.position.y-=.02;
        pose.updateMatrix();
        mesh.setMatrixAt(mesh.count++,pose.matrix);
        if(solid)list.push({x,z,r:solid*size*(mesh.geometry.boundingBox.max.x-mesh.geometry.boundingBox.min.x)/2});
        if(kind==='log'){
            const b=mesh.geometry.boundingBox;
            list.push({x,z,hw:(b.max.x-b.min.x)/2*size*.95,hd:Math.max(.18,(b.max.z-b.min.z)/2*size),rot:yaw});
        }
    }
    function willow(x,z,seed){
        if(!world.wildWillow||nearTrunk(x,z,2.6))return;
        if(!pools.has('willow')){
            const [wood,bark,crown,leaf]=world.wildWillow;
            for(const [name,g,m] of [['willow',wood,bark],['sprays',crown,leaf]]){
                const mesh=new THREE.InstancedMesh(g,m,mobile?4:9);
                mesh.count=0;mesh.frustumCulled=false;mesh.receiveShadow=true;
                pools.set(name,mesh);scene.add(mesh);
            }
        }
        const tree=pools.get('willow'),leaves=pools.get('sprays');
        if(tree.count>=tree.instanceMatrix.count)return;
        const y=Math.min(ground(x-.23,z),ground(x+.23,z),ground(x,z-.23),ground(x,z+.23));
        pose.position.set(x,y-.05,z);pose.rotation.set(0,seed*6.28,0);
        pose.scale.setScalar(.79+seed*.33);pose.updateMatrix();
        tree.setMatrixAt(tree.count++,pose.matrix);
        if(!globalThis.WorldWeather?.winter)leaves.setMatrixAt(leaves.count++,pose.matrix);
        solidList.push({x,z,r:.29});
    }
    // На берегу свободно: мостки, мосты, дороги, место появления и посадки не загорожены.
    function shoreFree({name,x,z}){
        const spread=name==='log'?1.6:.6,y=ground(x,z);
        if(y<riverLevel+.06||y>riverLevel+1.7)return false;
        if(typeof sandMargin!=='function'||sandMargin(x,z,y)>.4)return false;   // только песок у воды
        if(Math.hypot(x+4,z-36)<4||field.trailDistance(x,z)<2.6+spread||field.reserved?.(x,z))return false;
        if(typeof fishingPierSpots!=='undefined'&&fishingPierSpots.some(q=>Math.abs(z-q.z)<4+spread&&(x-3)*q.side>0))return false;
        if(typeof bridgeKeep==='function'&&bridgeKeep(x,z)>0||globalThis.ForestCamp?.underBridge?.(x,z))return false;
        if(typeof estatePadAt==='function'&&estatePadAt(x,z,2))return false;
        if(typeof countryFarmClear==='function'&&countryFarmClear(x,z,1.5)||typeof propertyYardClear==='function'&&propertyYardClear(x,z,1.5))return false;
        for(const [dx,dz] of [[0,0],[spread,0],[-spread,0],[0,spread],[0,-spread]]){
            const a=x+dx,b=z+dz,h=ground(a,b);
            if(h<riverLevel-.12||Math.abs(h-y)>.45)return false;
            if(typeof cityPlan!=='undefined'&&(cityPlan.paved?.(a,b)||cityPlan.clear?.(a,b)))return false;
            if(earth.foundationAt?.(a,b)||earth.bedAt?.(a,b)||earth.landscapeAt?.(a,b)||
                earth.scraped?.has(Math.round(a)+','+Math.round(b)))return false;
        }
        return !nearTrunk(x,z,1.2+spread);
    }
    function update(x,z){
        if(!ready)return;
        const cx=Math.round(x/cell),cz=Math.round(z/cell);
        const key=[cx,cz,(earth.landRevision??earth.revision),earth.terrainRevision,earth.wildRevision,typeof cityPlan!=='undefined'?cityPlan.revision:0].join('/');
        if(key===previous)return;
        previous=key;
        for(const m of pools.values())m.count=0;
        solidList.length=0;
        const span=Math.ceil(reach/cell);
        // Ближние клетки первыми: если пул переполнен, обрезается дальнее.
        const order=[];
        for(let j=-span;j<=span;j++)for(let i=-span;i<=span;i++){const d=i*i+j*j;if(d<=span*span)order.push([d,cx+i,cz+j]);}
        order.sort((a,b)=>a[0]-b[0]);
        for(const [,gx,gz] of order){
            const mx=gx*cell+1.5,mz=gz*cell+1.5;
            const home=field.home(mx,mz);
            const low=ground(mx,mz)-riverLevel;
            if(low>=.12&&low<1.5){
                for(const it of shoreCell(gx,gz,low))if(shoreFree(it))place(it,solidList);
                if(home)continue;
            }
            if(home&&!wildValley(gx,gz))continue;
            if(typeof estatePadAt==='function'&&estatePadAt(mx,mz,2))continue;
            if(typeof cityPlan!=='undefined'&&cityPlan.clear?.(mx,mz))continue;
            if(typeof countryFarmClear==='function'&&countryFarmClear(mx,mz,1.5)||typeof propertyYardClear==='function'&&propertyYardClear(mx,mz,1.5))continue;   // поле и двор хутора
            const y=ground(mx,mz);
            if(y<riverLevel+.45)continue;
            const grove=home?0:field.groveMask(mx,mz);
            const zone=home?null:field.habitat?.(mx,mz,y);
            if(!home&&field.reserved?.(mx,mz))continue;
            if(zone==='bank'&&natureHash(gx,gz,284)<.21&&field.trailDistance(mx,mz)>3&&
                allow(mx,mz)>.05&&!earth.landscapeAt?.(mx,mz)&&!earth.bedAt?.(mx,mz)){
                willow(mx,mz,natureHash(gx,gz,285));continue;
            }
            const items=natureCell(gx,gz,{grove,y,zone,edge:home||zone==='birch'});
            for(const it of items){
                const big=/rock|stump|log/.test(it.name);
                if(allow(it.x,it.z)<=.05||field.reserved?.(it.x,it.z))continue;
                if(field.trailDistance(it.x,it.z)<(big?2.4:1.4))continue;
                if(earth.foundationAt?.(it.x,it.z)||earth.bedAt?.(it.x,it.z)||earth.landscapeAt?.(it.x,it.z))continue;
                if(earth.scraped?.has(Math.round(it.x)+','+Math.round(it.z)))continue;
                if(nearTrunk(it.x,it.z,big?1.5:.8))continue;
                if(it.name==='log'){
                    // Ствол 3 м: оба конца должны лежать на ровной допустимой земле.
                    const yaw=natureHash(Math.round(it.x*7),Math.round(it.z*7),it.k+1)*6.283,c=Math.cos(yaw)*1.5,s=-Math.sin(yaw)*1.5;
                    if(allow(it.x+c,it.z+s)<=.05||allow(it.x-c,it.z-s)<=.05||Math.abs(ground(it.x+c,it.z+s)-ground(it.x-c,it.z-s))>.7)continue;
                    if(nearTrunk(it.x+c,it.z+s,1.4)||nearTrunk(it.x-c,it.z-s,1.4))continue;
                }
                place(it,solidList);
            }
        }
        for(const m of pools.values()){
            m.visible=m.count>0;
            if(m.visible){m.instanceMatrix.needsUpdate=true;}
        }
    }
    function solids(x0,z0,x1,z1,out){
        for(const s of solidList)if(s.x>x0-2&&s.x<x1+2&&s.z>z0-2&&s.z<z1+2)out.push({...s,rock:true});
    }
    function count(){let n=0;const by={};for(const [k,m] of pools){n+=m.count;if(m.count)by[k]=m.count;}return {n,by,meshes:[...pools.values()].filter(m=>m.visible).length};}
    return {update,solids,count,pools};
}

if(typeof module!=='undefined')module.exports={NATURE_PROPS,natureCell,shoreCell,natureHash,createNatureProps};
