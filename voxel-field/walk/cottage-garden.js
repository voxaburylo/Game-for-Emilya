'use strict';

// Generated shapes are stable in world space so a path can grow in any direction.
const cottageShapes = (() => {
    const cache = new Map();
    const stones=['#8c938c','#a9a498','#b3a698','#96968f','#b6ae99','#868b85','#b7afa3','#a0a397'];
    function hash(x,z,salt) {
        let n=Math.imul(x,374761393)+Math.imul(z,668265263)+Math.imul(salt,1274126177);
        n=Math.imul(n^(n>>>13),1274126177);
        return ((n^(n>>>16))>>>0)/4294967296;
    }
    function clip(poly,a,b,c){
        const out=[];
        let p=poly[poly.length-1];
        for(const q of poly){
            const d=p[0]*a+p[1]*b-c,e=q[0]*a+q[1]*b-c;
            if((d<0)!==(e<0)){
                const t=d/(d-e),v=[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
                if(p.length===3)v.push(p[2]+(q[2]-p[2])*t);
                out.push(v);
            }
            if(e<=0)out.push(q);
            p=q;
        }
        return out;
    }
    const sx=.43,sz=.37;
    const center=(i,j)=>[(i+.42+(j&1)*.24+(hash(i,j,5)-.5)*.82)*sx,(j+.5+(hash(i,j,7)-.5)*.76)*sz];
    function tile(x,z){
        const key=x+','+z;
        if(cache.has(key))return cache.get(key);
        const output=[];
        for(let i=Math.floor((x-.5)/sx)-1;i<=Math.floor((x+.5)/sx)+1;i++){
            for(let j=Math.floor((z-.5)/sz)-1;j<=Math.floor((z+.5)/sz)+1;j++){
                const [cx,cz]=center(i,j), r=.61;
                let poly=[[cx-r,cz-r],[cx+r,cz-r],[cx+r,cz+r],[cx-r,cz+r]];
                for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){
                    if(a===0&&b===0)continue;
                    const [nx,nz]=center(i+a,j+b), dx=nx-cx,dz=nz-cz;
                    poly=clip(poly,dx,dz,(nx*nx+nz*nz-cx*cx-cz*cz)*.5);
                }
                // Inset once in global space, then trim at the boundary of this path cell.
                const trim=points=>{
                    for(const [a,b,c] of [[1,0,x+.5],[-1,0,.5-x],[0,1,z+.5],[0,-1,.5-z]]){
                        if(!points.length)break;
                        points=clip(points,a,b,c);
                    }
                    return points;
                };
                const inset=(scale,lift)=>poly.map(([px,pz])=>[cx+(px-cx)*scale,cz+(pz-cz)*scale,lift]);
                const bevelHeight=.010+.006*hash(i,j,17);
                const outer=inset(.959,0), face=inset(.894,bevelHeight),outline=trim(outer);
                if(outline.length>2){
                    const bands=[];
                    for(let q=0;q<outer.length;q++){
                        const n=(q+1)%outer.length;
                        const quad=trim([outer[q],outer[n],face[n],face[q]]);
                        if(quad.length>2)bands.push(quad);
                    }
                    output.push({poly:outline,top:trim(face),bands,color:stones[Math.floor(hash(i,j,13)*stones.length)],
                        height:.022+.016*hash(i,j,11)});
                }
            }
        }
        // The complete valley is much larger than the visible garden.
        if(cache.size>=1200)cache.delete(cache.keys().next().value);
        cache.set(key,output);return output;
    }
    function edges(bed,landscape){
        if(!bed.edged)return [];
        return [[-1,0],[1,0],[0,-1],[0,1]].filter(([dx,dz])=>{
            const other=landscape.get((bed.x+dx)+','+(bed.z+dz));
            return !(other?.type==='flowers'&&other.edged);
        });
    }
    function runsNorth(cell,landscape){
        const matches=(x,z)=>landscape.get(x+','+z)?.type==='path'?1:0;
        return matches(cell.x,cell.z-1)+matches(cell.x,cell.z+1)>
            matches(cell.x-1,cell.z)+matches(cell.x+1,cell.z);
    }
    // Куда лежат доски настила. Дорожка в одну клетку — поперёк соседей, как раньше; у площадки
    // шире (есть блок 2×2) все доски одного настила идут вдоль его длинной стороны, без лоскутов.
    function deckRuns(landscape){
        const same=(x,z)=>{const c=landscape.get(x+','+z);return c?.type==='path'&&c.material==='boardPath';},out=new Map();
        const wide=(x,z)=>[[0,0],[-1,0],[0,-1],[-1,-1]].some(([a,b])=>
            same(x+a,z+b)&&same(x+a+1,z+b)&&same(x+a,z+b+1)&&same(x+a+1,z+b+1));
        for(const c of landscape.values()){
            const key=c.x+','+c.z;if(!same(c.x,c.z)||out.has(key))continue;
            if(!wide(c.x,c.z)){out.set(key,runsNorth(c,landscape));continue;}
            const cells=[[c.x,c.z]],seen=new Set([key]);
            let x0=c.x,x1=c.x,z0=c.z,z1=c.z;
            for(const [x,z] of cells)for(const [nx,nz] of [[x+1,z],[x-1,z],[x,z+1],[x,z-1]]){
                const k=nx+','+nz;if(seen.has(k)||!same(nx,nz)||!wide(nx,nz))continue;
                seen.add(k);cells.push([nx,nz]);
                x0=Math.min(x0,nx);x1=Math.max(x1,nx);z0=Math.min(z0,nz);z1=Math.max(z1,nz);
            }
            for(const k of seen)out.set(k,z1-z0>x1-x0);
        }
        return out;
    }
    // Плитняк не режут по линейке: край дорожки из дикого камня неровный, углы скруглены.
    // Сдвиг зависит только от места в мире, поэтому соседние клетки сходятся без щелей.
    function raggedEdge(x,z,landscape){
        const paved=(a,b)=>landscape.get(a+','+b)?.type==='path';
        const u=x+.5,v=z+.5,onX=Math.abs(u-Math.round(u))<.01,onZ=Math.abs(v-Math.round(v))<.01;
        if(!onX&&!onZ)return [0,0];
        let nx=0,nz=0,empty=0;
        for(const a of onX?[-1,1]:[0])for(const b of onZ?[-1,1]:[0])
            if(!paved(onX?Math.round(u)+(a>0?0:-1):Math.round(x),onZ?Math.round(v)+(b>0?0:-1):Math.round(z))){nx-=a;nz-=b;empty++;}
        if(!empty||(!nx&&!nz))return [0,0];
        const deep=(empty>2?.13:.015)+.085*hash(Math.round(x*4),Math.round(z*4),23);
        return [Math.sign(nx)*deep,Math.sign(nz)*deep];
    }
    return {hash,tile,edges,clip,runsNorth,deckRuns,raggedEdge};
})();

function bankPlantType(id){return id==='tuft'||id==='cattail';}

// Подлесок хранится только в отрисовке. Корни привязаны к клеткам,
// чтобы грядки и стройка убирали кусты так же, как дикую траву.
function valleyShrubs(world){
    const {hash}=cottageShapes,field={...world,earth:null},shrubs=[];
    const pads=Object.values(world.homePads||{});
    const occupied=new Set(world.plants.filter(p=>p[2]!=='wild_grass').map(([x,z])=>x+','+z));
    const height=(x,z)=>surveyHeight(field,x,z);
    function sprout(x,z){
        const row=z-world.z,col=x-world.x;
        if(row<1||row>=world.depth-1||col<1||col>=world.width-1)return;
        if(world.live&&!world.live[row*world.width+col])return;
        if(occupied.has(x+','+z)||Math.abs(x-world.trail[row])<2.3||Math.hypot(x+4,z-36)<3)return;
        if(pads.some(p=>Math.max(Math.abs(x-p.x),Math.abs(z-p.z))<=homePlotRules.pad+1))return;
        if(world.frontier?.trailDistance(x,z)<2.3||bridgeKeep(x,z)>.28)return;
        if(typeof cityPlan!=='undefined'&&cityPlan.paved(x,z))return;
        if(typeof litterDumpClear==='function'&&litterDumpClear(x,z))return;
        if(typeof raceTrackClear==='function'&&raceTrackClear(x,z))return;
        if(typeof countryFarmClear==='function'&&countryFarmClear(x,z)||typeof propertyYardClear==='function'&&propertyYardClear(x,z))return;
        const y=height(x,z);
        if(y<riverLevel+.6||y>35||sandMargin(x,z,y)<-.25)return;
        if(typeof fishingPierClear==='function'&&fishingPierClear(x,z,y))return;
        if(Math.hypot(height(x+.5,z)-height(x-.5,z),height(x,z+.5)-height(x,z-.5))>.86)return;
        occupied.add(x+','+z);
        shrubs.push([x,z,hash(x,z,87)*4]);
    }
    for(const [x,z,type] of world.plants){
        if(type!=='wild_rock'&&!type.startsWith('forest_'))continue;
        if(hash(x,z,91)>.63)continue;
        const angle=hash(x,z,90)*Math.PI*2;
        for(let i=0;i<3;i++){
            const a=angle+i*.84,r=1.3+hash(x,z,92+i)*.8;
            sprout(Math.round(x+Math.cos(a)*r),Math.round(z+Math.sin(a)*r));
        }
    }
    // Low scrub follows occasional pockets on the sandy shoulder. Leave
    // the open beach and the sightline from the piers clear.
    const valley=world.valley||world;
    for(let z=valley.z+1;z<valley.z+valley.depth-1;z+=2){
        for(let x=valley.x+1;x<valley.x+valley.width-1;x+=2){
            if(hash(x,z,96)>.32)continue;
            const y=height(x,z);
            if(y<riverLevel+.6||y>riverLevel+4||Math.abs(sandMargin(x,z,y))>.93)continue;
            sprout(x,z);
            sprout(x+1,z+1);
        }
    }
    return shrubs;
}

// Keep the same wild patches in both views and across saved games. A constructed
// cell takes precedence over the naturally occurring plant underneath it.
function bankPlantPatch(world,earth,ground,chunks=null){
    const field={...world,earth:null},wild=[],blocked=new Set();
    const hash=cottageShapes.hash;
    for(const [x,z,kind] of world.plants){
        if(kind.startsWith('forest_')||kind==='wild_rock')blocked.add(Math.round(x)+','+Math.round(z));
    }
    function plant(x,z,kind,planted){
        const seed=hash(x,z,19),size=(kind==='cattail'?1.27:1.1)*(.87+.25*seed);
        return {x,z,kind,size,seed,planted,variant:kind};
    }
    // Both shores use the same world-space patches. Short stretches of
    // shingle, wet meadow and reeds continue across streaming boundaries.
    function shoreline(x,z,h){
        if(bridgeKeep(x,z)>.28||globalThis.ForestCamp?.underBridge(x,z))return null;
        const pierNear=typeof fishingPierSpots!=='undefined'&&fishingPierSpots.find(q=>Math.abs(z-q.z)<2.7&&(x-3)*q.side>0);
        if(pierNear){
            // У мостков: на берегу чисто (проход), а на воде по бокам настила — кувшинки.
            if(h>=-.23||Math.abs(z-pierNear.z)<1.55||hash(x,z,75)>.7)return null;
            const p=plant(x+(hash(x,z,13)-.5)*.4,z+(hash(x,z,12)-.5)*.3,'lily',false);
            p.size=.8+.4*p.seed;return p;
        }
        if(typeof cityPlan!=='undefined'&&cityPlan.paved(x,z))return null;
        const patch=.52*Math.sin(.39*z+.18*x)+.36*Math.cos(.14*z-.31*x)+.12*Math.sin(.73*x-.66*z);
        const pick=hash(x,z,31);
        const zone=typeof riverPlantZone==='function'?riverPlantZone(x,z):'';
        if(zone==='beach'||zone==='shingle'||zone==='clay'){
            if(h<-.15||zone!=='shingle'&&pick<.85)return null;
            const stone=plant(x,z,'cattail',false);
            stone.variant='shingle';return stone;
        }
        if(zone==='meadow'&&h>-.05)return plant(x,z,'tuft',false);
        if(zone==='reed'&&h>-.2&&h<.24&&patch>-.42)return plant(x,z,'cattail',false);
        if(h<-.23){
            if(patch<.03||hash(x,z,75)>.16+.53*patch)return null;
            const p=plant(x,z,'lily',false);
            // Jitter within the same editable cell, keeping pads off dry sand.
            const px=x+(hash(x,z,13)-.5)*.56,pz=z+(hash(x,z,12)-.5)*.49;
            const depth=riverLevel-surveyHeight(field,px,pz);
            if(depth>.26&&depth<=1.05){p.x=px;p.z=pz;}
            p.size=.72+.4*p.seed;
            return p;
        }
        const p=plant(x,z,'cattail',false);
        if(patch<-.37){
            // Small fans of pebbles with stretches of open sand between.
            if(h<-.12||pick<.24)return null;
            p.variant='shingle';
        }else if(h<-.08){
            p.variant=pick<.64?'arrowhead':'sedge';
        }else if(patch>.24&&pick<.84){
            p.variant=(h>.20||pick<.18&&h>.04)?'loosestrife':'iris';
            p.size=.78+.42*p.seed;
        }else if(pick<.3)p.variant='sedge';
        else if(pick<.48&&h<.13)p.variant='arrowhead';
        return p;
    }
    for(let row=1;row<world.depth-1;row++)for(let col=1;col<world.width-1;col++){
        const x=world.x+col,z=world.z+row;
        if(world.live&&!world.live[row*world.width+col])continue;   // вне долины и усадьбы — лес (frontier)
        if(Math.abs(x-world.trail[row])<1.35||blocked.has(x+','+z))continue;
        const height=surveyHeight(field,x,z)-riverLevel,seed=hash(x,z,72);
        if(Math.hypot(x+4,z-36)<1.65)continue; // keep the initial landing clear
        if(typeof fishingPierSpots!=='undefined'&&fishingPierSpots.some(q=>Math.abs(z-q.z)<2.4&&(x-3)*q.side>0))continue;// проход к мосткам
        if(height>=-1.05&&height<.46){
            if(height>=-.23&&seed>=.29)continue;
            const p=shoreline(x,z,height);
            if(p)wild.push(p);
        }else if(height>.46&&height<2.8&&Math.abs(sandMargin(x,z,height+riverLevel))<.85&&seed<.17){
            const fringe=plant(x,z,'tuft',false);
            fringe.size*=.33+.36*fringe.seed;
            wild.push(fringe);
        }else if(height>.48&&sandMargin(x,z,height+riverLevel)>.15&&world.turf[row*world.width+col]!=='0'&&seed<.045)
            wild.push(plant(x,z,'tuft',false));
    }
    // Use heights from the streamed tile, never search the entire river.
    // Patches follow the bank in groups with gaps for fishing and crossings.
    const reeds=new WeakMap();
    function bankOf(chunk){
        if(reeds.has(chunk))return reeds.get(chunk);
        const plants=[],size=world.frontier.size,row=size+1;
        for(let j=0;j<size;j++)for(let i=0;i<size;i++){
            const k=j*row+i,h=(chunk.heights[k+1]+chunk.heights[k+row])*.5-riverLevel;
            if(h < -1.05||h>=.46)continue;
            const x=chunk.x+i+.5,z=chunk.z+j+.5;
            if(world.frontier.home(x,z)||world.frontier.trailDistance?.(x,z)<1.6)continue;
            const cluster=hash(Math.floor(x/4),Math.floor(z/4),31);
            const dense=typeof riverPlantZone==='function'&&riverPlantZone(x,z)==='reed';
            if(h>=-.23&&hash(x,z,72)>(dense?.76:.07+cluster*cluster*.64))continue;
            const p=shoreline(x,z,h);
            if(p)plants.push(p);
        }
        reeds.set(chunk,plants);
        return plants;
    }
    let cx=Infinity,cz=Infinity,rev=-1,wildRev=-1,reach=0,visible=[],chunkCount=0;
    return function nearby(x,z,radius){
        if(rev===earth.revision&&wildRev===earth.wildRevision&&radius===reach&&Math.hypot(x-cx,z-cz)<1&&chunkCount===(chunks?.size||0))return visible;
        chunkCount=chunks?.size||0;wildRev=earth.wildRevision;
        cx=x;cz=z;rev=earth.revision;reach=radius;
        const around=p=>Math.hypot(x-p.x,z-p.z)<radius;
        // Дикие розетки не должны «переезжать» на дно карьера или верх отвала.
        const available=p=>around(p)&&!earth.bedAt(p.x,p.z)&&!earth.landscapeAt(p.x,p.z)&&
            !earth.scraped.has(Math.round(p.x)+','+Math.round(p.z));
        // Dry tufts are seeded separately from reeds. Apply the same road
        // exclusion before selecting the closest 240. Keep hand-planted beds.
        visible=wild.filter(p=>available(p)&&(p.kind!=='tuft'||
            (!world.frontier?.reserved?.(p.x,p.z)&&(typeof cityPlan==='undefined'||!cityPlan.paved(p.x,p.z)))));
        if(chunks)for(const c of chunks.values()){
            const size=world.frontier.size;
            if(!c.water||x+radius<c.x||z+radius<c.z||x-radius>c.x+size||z-radius>c.z+size)continue;
            for(const p of bankOf(c))if(available(p)&&!world.frontier.ruts.grassWear(p.x,p.z))visible.push(p);
        }
        for(const c of earth.landscape.values())if(bankPlantType(c.flowers)&&around(c))
            visible.push(plant(c.x,c.z,c.flowers,true));
        visible.sort((a,b)=>Number(b.planted)-Number(a.planted)||((a.x-x)**2+(a.z-z)**2)-((b.x-x)**2+(b.z-z)**2));
        visible=visible.slice(0,240).filter(p=>{
            const y=ground(p.x,p.z);
            if(p.kind==='lily'){
                if(y>=riverLevel-.23||y<riverLevel-1.05)return false;
                p.y=riverLevel+.025;
            }else p.y=y+(p.planted?.026:0);
            return true;
        });
        return visible;
    };
}

// Rosettes and seed spikes are opaque surfaces. Their silhouettes and lighting
// are independent of viewing angle; the leaf crease catches the light at a turn.
function bankGeometry(THREE,reed){
    const points=[],colors=[],index=[],color=new THREE.Color();
    function vertex(x,y,z,tint,light=1){
        points.push(x,y,z);color.setHex(tint).multiplyScalar(light);
        colors.push(color.r,color.g,color.b);return colors.length/3-1;
    }
    const hash=cottageShapes.hash;
    for(let i=0;i<(reed?17:16);i++){
        const a=i*2.39996,dx=Math.cos(a),dz=Math.sin(a),age=hash(i,23,5);
        // Рогоз: узкие почти прямые листья в рост стебля, наружные ниже и отогнуты.
        const reach=(reed?.10+.34*age*age:.32+.25*age),height=reed?1.42-.52*age+.24*hash(i,7,2):.36+.27*hash(i,7,2);
        const w=reed?.0135+.006*age:.033+.014*age,root=.04+.10*age;
        const curl=(hash(i,33,9)-.5)*1.15,droop=.04+.22*age;
        const tint=(reed?[0x5b7440,0x7d8a4a,0x4f6c40,0x6f7f43]:[0x597e3a,0x839842,0x4e763e,0x738b3b])[i%4];
        let prev;
        // Twist the leaf about its bent midrib. Older outer blades droop
        // and dry at the end. All three base vertices stay at ground level.
        for(let j=0;j<=6;j++){
            const t=j/6,r=root+reach*t*t,y=height*t*(1.42-.52*t)-droop*t*t*t;
            if(j===6){
                // A single tip shared by the two sides of the fold.
                const tip=vertex(dx*r,y,dz*r,age>.85?0xc9aa60:0x95ac56);
                index.push(prev[0],tip,prev[1],prev[1],tip,prev[2]);
                break;
            }
            const dr=2*reach*t,dy=height*(1.42-1.04*t)-3*droop*t*t;
            const span=w*(1-t*t)*(.62+.38*Math.sin(Math.PI*t));
            const side=span*Math.cos(curl*t),lift=span*Math.sin(curl*t);
            const length=Math.hypot(dr,dy),light=.48+.64*t*(2-t);
            function edge(across,fold,k){
                const radius=r-dy*fold/length;
                return vertex(dx*radius-dz*across,y+dr*fold/length,dz*radius+dx*across,tint,light*k);
            }
            const row=[edge(side,lift,.89),edge(0,span*.32,1.22),edge(-side,-lift,1)];
            if(prev)for(let k=0;k<2;k++)index.push(prev[k],row[k],prev[k+1],prev[k+1],row[k],row[k+1]);
            prev=row;
        }
    }
    if(reed)for(let i=0;i<5;i++){
        const a=i*2.39996,dx=Math.cos(a),dz=Math.sin(a),r=.07+.15*hash(i,4,7);
        const h=1.27+.50*hash(i,27,2),lean=.035+.085*hash(i,33,9);
        const base=h-.22-.065*hash(i,32,3),width=.0175+.005*hash(i,55,9);
        const rings=[[0,.014,0x4f5d2d],[.48,.012,0x829044],[base-.008,.010,0x9ca15a],
            [base+.012,width*.91,0x4a2f20],[(base+h)*.5,width,0x633a24],
            [h-.028,width*.96,0x593421],[h-.011,width*.78,0x6f4a30],
            [h,.007,0x9b723f],[h+.037,.003,0xb08f4c]];
        // Cross sections perpendicular to the curved stalk keep the seed
        // head round on its underside as well as at the shoulder.
        const sides=9;
        let prev;
        for(const [y,w,tint] of rings){
            const slope=2*lean*y,scale=w/Math.hypot(1,slope),row=[];
            for(let j=0;j<sides;j++){
                const rad=j*2*Math.PI/sides,offset=scale*Math.cos(rad);
                const radius=r+lean*y*y+offset,side=w*Math.sin(rad);
                row.push(vertex(dx*radius-dz*side,y-offset*slope,dz*radius+dx*side,tint,.86+.22*hash(i,j,13)));
            }
            if(prev)for(let j=0;j<sides;j++){
                const k=(j+1)%sides;
                index.push(prev[j],row[j],row[k],prev[j],row[k],prev[k]);
            }
            prev=row;
        }
        const end=h+.055+.025*hash(i,9,7),radius=r+lean*end*end;
        const tip=vertex(dx*radius,end,dz*radius,0xc8ac64);
        for(let j=0;j<sides;j++)index.push(prev[j],tip,prev[(j+1)%sides]);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setIndex(index);geo.computeVertexNormals();
    return geo;
}
// A rounded river stone and a cheaper angular chip for the path. Distort
// shared coordinates identically so adjacent triangles always meet.
function gravelShape(THREE,rounded){
    const stone=new THREE.IcosahedronGeometry(1,rounded?1:0);
    const {position,normal}=stone.attributes,colors=[];
    const v=new THREE.Vector3();
    for(let i=0;i<position.count;i++){
        v.fromBufferAttribute(position,i);
        const seam=Math.sin(v.x*8+v.y*5+v.z*3);
        const fleck=Math.sin(v.z*19-v.x*12+v.y*7);
        const light=(.41+.69*Math.max(0,v.y))*(1+.15*fleck+.26*Math.max(0,seam)**6);
        colors.push(light,light*(.96+.036*fleck),light*(.92+.052*fleck));
        v.x*=1+.17*v.z;v.y*=1+.10*fleck;v.z*=1-.15*v.y;
        position.setXYZ(i,v.x,v.y,v.z);
        v.normalize();normal.setXYZ(i,v.x,v.y,v.z);
    }
    stone.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    return stone;
}

// Four bent sections share a single opaque mesh, including the side shoot.
function fallenTwig(THREE){
    const pos=[],idx=[],colors=[];
    function stick(x,z,u,w,r,t){
        const n=pos.length/3,a=Math.atan2(w-z,u-x);
        for(let i=0;i<5;i++){
            const angle=2*Math.PI*i/5,h=Math.cos(angle),dx=-Math.sin(a)*h,dz=Math.cos(a)*h,y=Math.sin(angle);
            pos.push(x+r*dx,r*y,z+r*dz,u+t*dx,t*y,w+t*dz);
            const l=.64+.34*y;
            colors.push(l,l,l,l*1.2,l*1.1,l);
            const k=n+i*2,j=n+((i+1)%5)*2;
            idx.push(k,k+1,j,k+1,j+1,j);
        }
    }
    stick(-.58,.08,-.12,0,.049,.043);
    stick(-.14,0,.21,.07,.045,.031);
    stick(.19,.07,.53,.03,.033,.016);
    stick(-.09,.01,.15,-.24,.028,.011);
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.setIndex(idx);g.computeVertexNormals();return g;
}

// Visit only the nearby rows of each trail. The seed uses the original
// world row, never the order in which tiles happened to load.
function trailScatter(THREE,scene,mobile,world,field,ground,earth){
    const {hash}=cottageShapes,reach=mobile?8:12;
    const pose=new THREE.Object3D(),tint=new THREE.Color();
    const palette=[0xbca58c,0x947668,0x918577,0xc7b698,0x77665a,0x807f70];
    function pool(geo,limit){
        const m=new THREE.InstancedMesh(geo,new THREE.MeshLambertMaterial({vertexColors:true}),limit);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.frustumCulled=false;m.receiveShadow=true;m.userData.skipSunCast=true;
        m.count=0;m.visible=false;scene.add(m);return m;
    }
    const chips=pool(gravelShape(THREE,false),mobile?104:174),twigs=pool(fallenTwig(THREE),mobile?14:24);
    let previous='';
    return (x,z)=>{
        const cx=Math.round(x),cz=Math.round(z);
        const key=[cx,cz,earth.revision,earth.terrainRevision,earth.wildRevision,cityPlan.revision].join('/');
        if(previous===key)return;
        previous=key;chips.count=twigs.count=0;
        function row(k,id,alongZ,centre,slope){
            if(!Number.isFinite(centre)||Math.abs(centre-(alongZ?cx:cz))>reach+3)return;
            for(const side of [-1,1]){
                const salt=id*37+side*237;
                const offset=(hash(k,salt,0)-.5)*.94;
                const axis=centre+slope*offset;
                const edge=side*(.47+.65*hash(k,salt,1))*Math.hypot(1,slope);
                const n=1+Math.floor(6*hash(k,salt,2));
                for(let i=0;i<n;i++){
                    const twig=i===0&&hash(k,salt,3)<.27,m=twig?twigs:chips;
                    if(m.count>=m.instanceMatrix.count)continue;
                    const u=k+offset+(hash(k,salt,12+i)-.5)*.59;
                    const v=axis+edge+(hash(k,salt,26+i)-.5)*.51;
                    const px=alongZ?v:u,pz=alongZ?u:v;
                    const fade=Math.min(1,(reach-Math.hypot(px-cx,pz-cz))*.45);
                    if(fade<=0||earth.bedAt(px,pz)||earth.landscapeAt(px,pz)||earth.foundationAt(px,pz))continue;
                    if(earth.scraped.has(Math.round(px)+','+Math.round(pz))||earth.grassWear(px,pz)>.12||cityPlan.paved(px,pz))continue;
                    const y=ground(px,pz);
                    if(y<riverLevel+.36)continue;
                    const r=hash(k,salt,36+i),size=fade*(twig?.16+.25*r:.017+.061*r*r);
                    const a=hash(k,salt,48+i)*Math.PI;
                    pose.rotation.set(0,a,0,'YXZ');
                    if(twig){
                        const dx=.5*size*Math.cos(a),dz=-.5*size*Math.sin(a);
                        const l=ground(px-dx,pz-dz),h=ground(px+dx,pz+dz);
                        if(Math.abs(.5*(l+h)-y)>.025)continue;
                        pose.rotation.z=Math.atan2(h-l,size);
                    }
                    pose.scale.set(size,size*(twig?1:.32+.23*r),size*(twig?1:.65+.24*r));
                    pose.position.set(px,y+size*(twig?.021:-.052),pz);pose.updateMatrix();
                    m.setMatrixAt(m.count,pose.matrix);
                    tint.setHex(twig?0x805433:palette[Math.floor(hash(k,salt,65+i)*palette.length)]);
                    m.setColorAt(m.count++,tint);
                }
            }
        }
        for(let k=cz-reach;k<=cz+reach;k++){
            const j=k-world.z,a=world.trail[j],b=world.trail[j+1];
            if(a>-9999&&b>-9999)row(k,0,true,a,b-a);
        }
        field.trails.forEach((t,i)=>{
            const alongZ=t.along==='z',u=alongZ?cz:cx;
            for(let k=Math.max(t.from+1,u-reach);k<=Math.min(t.to-1,u+reach);k++)
                row(k,i+1,alongZ,t.f(k),t.d(k));
        });
        for(const m of [chips,twigs]){
            m.visible=m.count>0;
            if(!m.visible)continue;
            for(const a of [m.instanceMatrix,m.instanceColor]){
                a.clearUpdateRanges();a.addUpdateRange(0,m.count*a.itemSize);a.needsUpdate=true;
            }
        }
    };
}

function bankPebbles(THREE,scene,mobile,ground,earth,contact=null){
    const capacity=mobile?108:216,reach=mobile?12:17;
    const stone=gravelShape(THREE,true);
    const material=new THREE.MeshLambertMaterial({vertexColors:true});
    // Stone-space mineral flecks stay attached when the camera rotates.
    // Fade the high frequencies before the grain becomes subpixel.
    material.customProgramCacheKey=()=>'beach-gravel31';
    material.onBeforeCompile=shader=>{
        const data='varying vec3 gravelLocal;\n';
        shader.vertexShader=data+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
            gravelLocal=position*length(instanceMatrix[0].xyz)+fract(instanceMatrix[3].xyz);`);
        shader.fragmentShader=data+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
            float grainFade=1.-smoothstep(2.,8.,length(vViewPosition));
            float band=dot(gravelLocal,vec3(46.,23.,-36.))+.35*sin(gravelLocal.x*99.);
            float seam=1.-smoothstep(.02,.12,abs(sin(band)));
            vec3 crystal=fract(floor(gravelLocal*138.)*vec3(.1031,.11369,.13787));
            crystal+=dot(crystal,crystal.yzx+19.19);
            float grain=fract((crystal.x+crystal.y)*crystal.z);
            diffuseColor.rgb*=1.+grainFade*(.42*(grain-.5)+.27*seam);`);
    };
    const mesh=new THREE.InstancedMesh(stone,material,capacity);
    mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.visible=false;mesh.count=0;
    mesh.userData.skipSunCast=true;
    scene.add(mesh);
    const {hash}=cottageShapes,pose=new THREE.Object3D(),color=new THREE.Color();
    const palette=[0x9c8b76,0x8a8174,0x6d6a64,0xa39b8b,0x7b6d60,0x75716a];
    return (plants,x,z)=>{
        let n=0;
        if(typeof riverRocks!=='undefined'&&Math.abs(z-365)<reach+4)for(const [px,pz,r] of riverRocks){
            const d=Math.hypot(px-x,pz-z);
            if(d>=reach||earth.landscapeAt(px,pz)||earth.scraped.has(Math.round(px)+','+Math.round(pz)))continue;
            const y=ground(px,pz),size=r*Math.min(1,(reach-d)*.6);
            if(y<riverLevel-1||y>riverLevel+.58)continue;
            pose.position.set(px,y-size*.08,pz);
            pose.rotation.set(.18,px,.14);
            pose.scale.set(size,size*.97,size*.74);
            pose.updateMatrix();mesh.setMatrixAt(n,pose.matrix);
            mesh.setColorAt(n++,color.setHex(0x82776b).multiplyScalar(.81+.15*Math.cos(pz*4)));
        }
        for(const p of plants){
            if(n>=capacity)break;
            const submerged=p.kind==='lily';
            if(p.planted||(!submerged&&p.kind!=='cattail')||Math.abs(p.y-riverLevel)>.52)continue;
            const distance=Math.hypot(x-p.x,z-p.z);
            if(distance>=reach)continue;
            const fade=Math.min(1,(reach-distance)*.36);
            const angle=p.seed*6.28,dx=Math.cos(angle),dz=Math.sin(angle);
            const bar=p.variant==='shingle',count=(bar?20:9)+Math.floor(hash(p.x,p.z,83)*11);
            // Group small stones in the lee of a larger, partly buried rock.
            const fan=submerged?.78:1.14;
            for(let i=0;i<count&&n<capacity;i++){
                const t=hash(p.x,p.z,90+i),r=.28+fan*t;
                const across=(hash(p.x,p.z,118+i)-.5)*(.32+.92*t);
                const px=p.x+r*dx-across*dz,pz=p.z+r*dz+across*dx;
                const y=ground(px,pz),h=y-riverLevel;
                if(submerged?(h<-.62||h>-.09):(h<-.16||h>.57||Math.abs(y-p.y)>.46))continue;
                if(earth.landscapeAt(px,pz)||earth.bedAt(px,pz)||earth.scraped.has(Math.round(px)+','+Math.round(pz)))continue;
                if(typeof cityPlan!=='undefined'&&cityPlan.paved(px,pz))continue;
                if(typeof fishingPierSpots!=='undefined'&&fishingPierSpots.some(q=>Math.abs(pz-q.z)<2.35&&(px-3)*q.side>0))continue;
                if(Math.hypot(px+4,pz-36)<1.65||bridgeKeep(px,pz)>.28)continue;
                const anchor=i===0||(bar&&i<3),grain=hash(p.x,p.z,136+i);
                const size=(anchor?.15+.13*grain:.030+.124*grain*grain)*(1.05-.35*t)*fade;
                const tone=hash(p.x,p.z,163+i);
                pose.position.set(px,y-size*.061,pz);
                pose.rotation.set(.32*(t-.5),angle+tone*5,.34*(tone-.5));
                pose.scale.set(size,size*(.32+.27*tone),size*(.62+.31*t));
                pose.updateMatrix();mesh.setMatrixAt(n,pose.matrix);
                color.setHex(palette[Math.floor(tone*palette.length)]);
                const dry=Math.max(0,Math.min(1,(h+.045)*3.4));
                color.multiplyScalar(submerged?.88:.66+.54*dry);
                color.b*=1-.06*(1-dry);// мокрый камень темнее, но не синий
                mesh.setColorAt(n++,color);
                if(contact&&size>.066&&h>-.045)contact(px,y,pz,size);
            }
        }
        mesh.count=n;mesh.visible=n>0;
        if(!n)return;
        for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
            attr.clearUpdateRanges();attr.addUpdateRange(0,n*attr.itemSize);attr.needsUpdate=true;
        }
    };
}

// A clump is a single indexed mesh. Folded leaves and petals have their own
// silhouettes, without cutout textures or outlines against the water.
function bankFlowerGeometry(THREE,kind){
    const pos=[],rgb=[],faces=[],c=new THREE.Color();
    function vertex(x,y,z,tint,light=1){
        pos.push(x,y,z);
        c.setHex(tint).multiplyScalar(light);
        rgb.push(c.r,c.g,c.b);
        return pos.length/3-1;
    }
    // Sweep a folded ribbon along a radial profile [reach, height, half width].
    function blade(x,y,z,a,profile,base,tip){
        const u=Math.cos(a),v=Math.sin(a);
        let prev;
        for(let i=0;i<profile.length;i++){
            const [r,h,w]=profile[i],t=i/(profile.length-1),tint=t<.5?base:tip;
            const px=x+r*u,pz=z+r*v;
            const mid=vertex(px,y+h,pz,tint,.65+.52*t);
            if(!w){faces.push(prev,mid,prev+1,prev+2,mid,prev);break;}
            const left=vertex(px-v*w,y+h-.25*w,pz+u*w,tint,.48+.56*t);
            const right=vertex(px+v*w,y+h-.25*w,pz-u*w,tint,.59+.48*t);
            if(i)faces.push(prev,mid,left, prev,left,prev+1, prev+2,right,mid, prev+2,mid,prev);
            prev=mid;
        }
    }
    // Tapered stalks, flower centres and the tiers of a flowering spike.
    function stalk(x,z,y0,y1,r0,r1,bottom,top,sides=5,foot=1){
        const start=pos.length/3;
        for(let j=0;j<sides;j++){
            const a=j*2*Math.PI/sides,u=Math.cos(a),v=Math.sin(a);
            vertex(x*foot+u*r0,y0,z*foot+v*r0,bottom,.8);
            vertex(x+u*r1,y1,z+v*r1,top);
            const k=start+j*2,l=start+(j+1)%sides*2;
            faces.push(k,k+1,l,l,k+1,l+1);
        }
        for(let i=1;i<sides-1;i++)faces.push(start+1,start+2*i+3,start+2*i+1);
    }
    if(kind==='lily'){
        // The notch between the two lobes, a raised rim and rays along the veins.
        const pads=[[.02,0,.175],[-.25,.12,.138],[.20,-.22,.151],[.31,.14,.101],[-.22,-.24,.106],[-.03,.33,.09]];
        pads.forEach(([x,z,r],k)=>{
            const y=k===0?.009:0,col=[0x447742,0x688e42,0x37694a,0x578248,0x406139,0x85a04d][k];
            const center=vertex(x,y-.005,z,col,.49);
            for(let j=0;j<=18;j++){
                const a=k*2.4+.15+j*(2*Math.PI-.30)/18;
                const radius=r*(1+.043*Math.sin(a*3+k)+.023*Math.cos(a*5));
                const u=Math.cos(a)*radius,v=Math.sin(a)*radius*.93;
                const inner=vertex(x+u*.65,y,z+v*.65,col,j%2?.88:1.16);
                const outer=vertex(x+u,y+.005+.003*Math.sin(a*4),z+v,col,1.18);
                if(j)faces.push(center,inner,inner-2,inner-2,inner,outer,inner-2,outer,outer-2);
            }
        });
    }else if(kind==='waterBloom'){
        for(let i=0;i<15;i++){
            const inner=i>=9;
            blade(.02,.017,0,i*2.39996,inner?
                [[.009,.01,.008],[.046,.044,.021],[.064,.10,0]]:
                [[.012,0,.009],[.062,.017,.032],[.114,.057,0]],0xf6adab,0xfff9eb);
        }
        stalk(.02,0,.029,.072,.033,.022,0xd97b14,0xffcf39,8);
    }else{
        const iris=kind==='iris';
        for(let i=0;i<15;i++){
            const root=.025+.135*cottageShapes.hash(i,22,17);
            const r=root+.10+.20*cottageShapes.hash(i,44,13);
            const h=(iris?.73:.63)-r*.9;
            blade(0,0,0,i*2.4,[[root,-.082,.009],[root+.04,h*.48,.022],[r*.73,h*.92,.018],[r,h,0]],
                iris?0x245e38:0x395d29,i%3?0x75a44b:0xa9bc54);
        }
        for(let i=0;i<(iris?4:3);i++){
            const a=i*2.4,x=Math.cos(a)*(.065+i*.052),z=Math.sin(a)*(.065+i*.052);
            const h=(iris?.75:.98)-[0,.22,.09,.31][i];
            const stem=iris?h:h-.225;
            stalk(x,z,-.10,stem,.011,.006,0x344d20,0x91ad44,4,.36);
            if(iris){
                for(let j=0;j<3;j++){
                    const angle=a+j*2*Math.PI/3;
                    const t=.2+j*.10;
                    blade(x*(.36+.64*t),t*(h+.10)-.10,z*(.36+.64*t),angle,
                        [[0,0,.009],[.059,.18,.019],[.12,.27,0]],0x255c30,0x8ca745);
                    blade(x,h,z,angle,[[0,0,.014],[.048,.019,.041],[.098,-.017,.036],[.105,-.072,0]],0xe79312,0xffce24);
                    blade(x,h,z,angle+1,[[0,0,.011],[.029,.05,.033],[.043,.099,0]],0xffb11a,0xffe459);
                }
            }else{
                for(let j=0;j<5;j++){
                    const leaf=h-.53+j*.063,f=.36+.64*(leaf+.10)/(stem+.10);
                    blade(x*f,leaf,z*f,a+j*2.4,[[0,0,.006],[.076,.036,.031],[.13,.083,0]],0x356833,0x6f9846);
                    const y=h-.225+j*.046,r=.038-.004*j;
                    const pink=j%2?0xff91bd:0xe461aa;
                    stalk(x,z,y,y+.053,r*.65,r,0x962f6c,pink);
                    for(let k=0;k<3;k++){
                        blade(x,y,z,k*2.094+j,[[0,0,.009],[r,.02,.018],[r*1.62,.045,0]],0x9c326f,pink);
                    }
                }
                stalk(x,z,h,h+.045,.022,.007,0xe461aa,0xffabcd);
            }
        }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
    geo.setIndex(faces);geo.computeVertexNormals();
    return geo;
}

function createBankFoliage(THREE,scene,nearby,shadeMaterial,ground,earth,time){
    // One instanced draw per silhouette. Only rebuild on a new patch or a terrain edit.
    const shade=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),shadeMaterial,240+216);
    shade.count=0;shade.frustumCulled=false;scene.add(shade);
    const spot=new THREE.Object3D(),up=new THREE.Vector3(0,0,1),normal=new THREE.Vector3();
    function shadeRoots(p){
        const {x,y,z}=p;
        if(y<riverLevel-.12)return;
        normal.set(ground(x-.22,z)-ground(x+.22,z),.44,ground(x,z-.22)-ground(x,z+.22)).normalize();
        spot.quaternion.setFromUnitVectors(up,normal);
        spot.position.set(x+.055,y+.035,z-.035);
        spot.scale.set(p.size*1.12,p.size*.94,1);
        spot.updateMatrix();shade.setMatrixAt(shade.count++,spot.matrix);
    }
    const material=fieldWind.material(new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}),
        '.14*position.y*position.y');
    const pools={};
    const floating=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    // Same clock and long waves as the water. No matrix uploads on each frame.
    floating.onBeforeCompile=shader=>{
        shader.uniforms.bankTime=time;
        shader.vertexShader='uniform float bankTime;\n'+riverSwellShader+shader.vertexShader.replace(
            '#include <begin_vertex>',`#include <begin_vertex>
            vec2 padXZ=(instanceMatrix*vec4(position,1.)).xz;
            transformed.y+=riverSwell(padXZ,bankTime)/instanceMatrix[1].y;`);
    };
    for(const kind of ['tuft','cattail','iris','loosestrife','lily','waterBloom']){
        const pad=kind==='lily'||kind==='waterBloom';
        const geo=bankPlantType(kind)?bankGeometry(THREE,kind==='cattail'):bankFlowerGeometry(THREE,kind);
        const mesh=new THREE.InstancedMesh(geo,pad?floating:material,240);
        mesh.name='bank-'+kind;
        if(pad)mesh.userData.skipSunCast=true;
        mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;scene.add(mesh);pools[kind]=mesh;
    }
    // Near the resident the waterside plants are real 3D models with photo leaves;
    // further away the light hand-made rosettes stand in for them.
    const mobile=matchMedia('(pointer: coarse)').matches,near=mobile?9:14,cap=mobile?14:36;
    // Share the root shadow draw. Set the tangent from the actual footprint,
    // keeping the contact spot close to the sand even on a sloping bank.
    function stoneContact(x,y,z,r){
        normal.set(ground(x-r,z)-ground(x+r,z),2*r,ground(x,z-r)-ground(x,z+r)).normalize();
        spot.quaternion.setFromUnitVectors(up,normal);
        spot.position.set(x+r*.12,y+.006,z-r*.13);
        spot.scale.set(r*2.85,r*2.54,1);spot.updateMatrix();
        shade.setMatrixAt(shade.count++,spot.matrix);
    }
    const stones=earth?bankPebbles(THREE,scene,mobile,ground,earth,stoneContact):null;
    const models={sedge:[['1',1]],arrowhead:[['2',1]]},modelPools={};
    const loader=new THREE.TextureLoader();
    for(const [variant,parts] of Object.entries(models))modelPools[variant]=parts.map(([part])=>{
        const mesh=new THREE.InstancedMesh(new THREE.BufferGeometry(),new THREE.MeshLambertMaterial({side:THREE.DoubleSide}),cap);
        mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;scene.add(mesh);
        const url='models/reeds/'+variant+'-'+part;
        fetch(url+'.mesh').then(r=>r.arrayBuffer()).then(buffer=>{
            const [count,indices]=new Uint32Array(buffer,0,2),data=new Float32Array(buffer,8,count*8),g=new THREE.BufferGeometry();
            const packed=new THREE.InterleavedBuffer(data,8);
            g.setAttribute('position',new THREE.InterleavedBufferAttribute(packed,3,0));
            g.setAttribute('normal',new THREE.InterleavedBufferAttribute(packed,3,3));
            g.setAttribute('uv',new THREE.InterleavedBufferAttribute(packed,2,6));
            g.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer,8+count*32,indices),1));
            const map=loader.load(url+'.webp');map.colorSpace=THREE.SRGBColorSpace;map.flipY=false;
            mesh.material=fieldWind.material(new THREE.MeshLambertMaterial({map,side:THREE.DoubleSide}),'.10*position.y*position.y');
            mesh.geometry.dispose();mesh.geometry=g;previous=null;
        }).catch(()=>{});
        return mesh;
    });
    const pose=new THREE.Object3D(),tint=new THREE.Color();let previous=null;
    return (x,z)=>{
        const plants=nearby(x,z,29);if(plants===previous)return;previous=plants;
        shade.count=0;
        stones?.(plants,x,z);
        for(const mesh of Object.values(pools))mesh.count=0;
        for(const list of Object.values(modelPools))for(const mesh of list)mesh.count=0;
        for(const p of plants){
            const variant=p.variant||p.kind,list=modelPools[variant];
            if(variant==='shingle')continue;
            pose.position.set(p.x,p.y,p.z);pose.rotation.y=p.seed*6.283;
            const distance=Math.hypot(p.x-x,p.z-z);
            const detailed=list&&list[0].count<cap&&distance<near&&list[0].geometry.index;
            if(variant==='lily'){
                pose.scale.setScalar(p.size);pose.updateMatrix();
                const pads=pools.lily,flowers=pools.waterBloom;
                pads.setMatrixAt(pads.count,pose.matrix);
                pads.setColorAt(pads.count++,tint.setRGB(.72+.53*p.seed,.84+.21*p.seed,1.04-.21*p.seed));
                if(p.seed<.58){
                    flowers.setMatrixAt(flowers.count,pose.matrix);
                    flowers.setColorAt(flowers.count++,tint.setRGB(1,.64+.59*p.seed,.80+.28*p.seed));
                }
                continue;
            }
            if(distance<near+3)shadeRoots(p);
            if(detailed){
                pose.scale.setScalar(p.size*(variant==='sedge'?1.25:1.6));pose.updateMatrix();
                for(const mesh of list)mesh.setMatrixAt(mesh.count++,pose.matrix);
                continue;
            }
            const mesh=pools[variant]||pools.tuft;
            // Silhouette and leaf age vary separately. Keep the base fixed and
            // preserve the garden's planted size and colour.
            const age=p.planted?.5:cottageShapes.hash(p.x,p.z,61);
            const spread=p.planted?1:.81+.38*p.seed;
            pose.scale.set(p.size*spread,p.size*(.79+.42*age),p.size*(2.-spread));
            pose.updateMatrix();mesh.setMatrixAt(mesh.count,pose.matrix);
            mesh.setColorAt(mesh.count++,tint.setRGB(.64+.72*age,1.04-.08*age,1.15-.30*age));
        }
        shade.visible=shade.count>0;shade.instanceMatrix.needsUpdate=true;
        for(const mesh of Object.values(pools)){
            mesh.visible=mesh.count>0;
            if(!mesh.count)continue;
            for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
                attr.clearUpdateRanges();attr.addUpdateRange(0,mesh.count*attr.itemSize);attr.needsUpdate=true;
            }
        }
        for(const list of Object.values(modelPools))for(const mesh of list){mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true;}
    };
}
function drawBankFoliage(ctx,plants,angle){
    const c=Math.cos(angle),s=Math.sin(angle);
    for(const p of plants){
        const reed=(p.variant||p.kind)==='cattail',wind=fieldWind.at(p.x,p.z),side=wind.x*c+wind.z*s;
        ctx.save();ctx.translate(p.x,p.z);ctx.scale(1,-1);ctx.rotate(-angle);ctx.scale(p.size,p.size);
        if(p.variant==='lily'||p.variant==='shingle'){
            const lily=p.variant==='lily';
            ctx.fillStyle=lily?'#51813d':'#887b69';
            for(let i=0;i<5;i++){
                const a=i*2.4+p.seed*6.28;
                ctx.beginPath();ctx.arc(.24*Math.cos(a),.24*Math.sin(a),lily?.135:.08,0,Math.PI*2);ctx.fill();
            }
            if(lily&&p.seed<.58){
                ctx.fillStyle='#ffe9df';ctx.beginPath();ctx.arc(0,0,.11,0,Math.PI*2);ctx.fill();
            }
            ctx.restore();continue;
        }
        for(let i=0;i<11;i++){
            const a=i*2.39996+p.seed*6.28+angle,dx=Math.cos(a),z=Math.sin(a);
            const height=(reed?.60:.37)+.15*z,tx=.40*dx+.14*height*height*side,ty=-height+.11*z;
            ctx.fillStyle=['#648741','#83a34e','#597b3f'][i%3];ctx.beginPath();ctx.moveTo(dx*.09-.032,0);
            ctx.quadraticCurveTo(dx*.14-.05,-height*.76,tx,ty);
            ctx.quadraticCurveTo(dx*.18+.046,-height*.62,dx*.09+.032,0);ctx.fill();
        }
        if(p.variant==='iris'||p.variant==='loosestrife'){
            ctx.fillStyle=p.variant==='iris'?'#ffca24':'#da599f';
            for(let i=0;i<4;i++){
                ctx.beginPath();ctx.arc(.12*i-.18,-.54-.17*(i%2),.078,0,Math.PI*2);ctx.fill();
            }
        }
        if(reed)for(let i=0;i<5;i++){
            const a=i*2.40+p.seed*6.28+angle,base=.19*Math.cos(a),h=1.19+.21*Math.sin(a+1.2);
            const tip=base+.15*Math.cos(a)+.14*h*h*side;
            ctx.strokeStyle='#819151';ctx.lineWidth=.025;ctx.beginPath();ctx.moveTo(base,0);
            ctx.quadraticCurveTo(base,-.65*h,tip,-h);ctx.stroke();
            ctx.strokeStyle='#805737';ctx.lineWidth=.072;ctx.lineCap='round';ctx.beginPath();
            ctx.moveTo(.78*tip+.22*base,-h+.23);ctx.lineTo(tip,-h+.04);ctx.stroke();
        }
        ctx.restore();
    }
}

function createCottageGarden(THREE,scene,world,ground,earth,light){
    const {hash,tile,edges}=cottageShapes, pigments=new Map();
    const low=(navigator.deviceMemory||8)<=4 || (navigator.hardwareConcurrency||8)<=4;
    const pose=new THREE.Object3D();
    const V=(x,y,z)=>new THREE.Vector3(x,y,z);
    function geometryBuilder(){
        const positions=[],colors=[],uv=[],indices=[],fades=[];
        return {
            point(p,color,u=0,v=0){
                if(!pigments.has(color))pigments.set(color,new THREE.Color(color));
                const c=pigments.get(color);
                positions.push(p.x,p.y,p.z);colors.push(c.r,c.g,c.b);uv.push(u,v);
                return colors.length/3-1;
            },
            tri(a,b,c){indices.push(a,b,c);},
            quad(a,b,c,d){
                if(this.fading){
                    const last=fades.at(-1);
                    if(last&&last.end===indices.length)last.end+=6;
                    else fades.push({start:indices.length,end:indices.length+6});
                }
                indices.push(a,b,c,a,c,d);this.quads=(this.quads||0)+1;
            },
            finish(){
                const g=new THREE.BufferGeometry();
                g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
                g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
                g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
                g.setIndex(indices);g.computeVertexNormals();
                if(fades.length){
                    let offset=0;
                    for(const range of fades){
                        if(range.start>offset)g.addGroup(offset,range.start-offset,0);
                        g.addGroup(range.start,range.end-range.start,1);
                        offset=range.end;
                    }
                    if(offset<indices.length)g.addGroup(offset,indices.length-offset,0);
                }
                return g;
            },
        };
    }
    // Build tapered rings normal to the local growth direction at each knot.
    function branch(g,points,radii,bark,lit,sides=6){
        let previous;
        for(let i=0;i<points.length;i++){
            const axis=points[Math.min(points.length-1,i+1)].clone().sub(points[Math.max(0,i-1)]).normalize();
            const side=V(1,0,0);
            if(Math.abs(axis.x)>.9)side.set(0,0,1);
            side.cross(axis).normalize();
            const front=axis.clone().cross(side),ring=[];
            for(let j=0;j<sides;j++){
                const angle=j*2*Math.PI/sides;
                const offset=side.clone().multiplyScalar(Math.cos(angle)*radii[i]).addScaledVector(front,Math.sin(angle)*radii[i]);
                ring.push(g.point(offset.add(points[i]),j%4===1?lit:bark));
            }
            if(previous)for(let j=0;j<sides;j++)g.quad(previous[j],previous[(j+1)%sides],ring[(j+1)%sides],ring[j]);
            previous=ring;
        }
    }
    function blade(g,p,a,reach,lift,width,base,face){
        const x=Math.cos(a),z=Math.sin(a),mid=p.clone().add(V(x*reach*.52,lift*.67,z*reach*.52));
        const ids=[g.point(p,base),g.point(mid.clone().add(V(-z*width,0,x*width)),face),
            g.point(mid.clone().add(V(0,.22*width,0)),base),
            g.point(mid.clone().add(V(z*width,0,-x*width)),face),g.point(p.clone().add(V(x*reach,lift,z*reach)),face)];
        g.tri(ids[0],ids[1],ids[2]);g.tri(ids[0],ids[2],ids[3]);g.tri(ids[1],ids[4],ids[2]);g.tri(ids[2],ids[4],ids[3]);
    }
    function petal(g,p,angle,radius,width,lift,base,outer){
        const dir=V(Math.cos(angle),0,Math.sin(angle)), side=V(-dir.z,0,dir.x);
        const at=(r,w,h)=>p.clone().addScaledVector(dir,r*radius).addScaledVector(side,w*width).add(V(0,h,0));
        const a=g.point(at(.06,-.24,0),base),b=g.point(at(.06,.24,0),base),
            c=g.point(at(.63,.9,lift*.84),outer),d=g.point(at(.63,-.9,lift*.84),outer),
            e=g.point(at(1,0,lift),outer);
        g.quad(a,b,c,d);g.tri(c,e,d);
    }
    function flowerBush(type){
        const g=geometryBuilder(),seed={meadow:182,rose:353,lavender:648}[type];
        const count=type==='lavender'?14:type==='rose'?8:12;
        for(let i=0;i<count;i++){
            const a=i*2.39996, spread=.40*Math.sqrt((i+.3)/count),cx=Math.cos(a),cz=Math.sin(a);
            const h=(type==='lavender'?.43:type==='rose'?.51:.37)*(.70+.67*hash(i,seed,2));
            const root=V(cx*spread*.47,.009,cz*spread*.47),head=V(cx*spread,h,cz*spread);
            const mid=root.clone().lerp(head,.61).add(V(.016,0,-.019));
            branch(g,[root,mid,head],[type==='rose'?.008:.004,.004,.0025],type==='rose'?0x54613d:0x526e38,0x80914d,4);
            const pairs=type==='rose'?5:type==='lavender'?6:4;
            for(let k=0;k<pairs;k++){
                const p=root.clone().lerp(head,.12+.77*k/pairs),angle=a+k*1.57;
                for(const sign of [0,Math.PI]){
                    blade(g,p,angle+sign,type==='rose'?.132:type==='lavender'?.094:.106,
                        type==='lavender'?.057:.043,type==='rose'?.032:type==='lavender'?.010:.018,
                        type==='lavender'?0x7b8a71:0x456239,type==='lavender'?0xa7b59a:0x718d51);
                }
            }
            if(type==='lavender'){
                // A floret spike has separated whorls lower down and a tight terminal bud.
                for(let side=0;side<(i%2?1:2);side++){
                    const stalk=head.clone().add(V(side*Math.cos(a+1.3)*.09,-side*.068,side*Math.sin(a+1.3)*.09));
                    if(side)branch(g,[mid,stalk],[.0035,.002],0x738261,0x99aa85,3);
                    for(let k=0;k<6;k++){
                        const p=stalk.clone().add(V(cx*.007*k,(k-3)*.024,cz*.007*k));
                        for(let j=0;j<4;j++)petal(g,p,j*1.57+k*1.8,.034-.0016*k,.015,.020,
                            0x69539c,k%2?0x9981bc:0xb09dd1);
                    }
                }
            }else if(type==='rose'){
                // Compound leaves fan out from short petioles along each rose cane.
                for(let leafNo=0;leafNo<3;leafNo++){
                    const angle=a+leafNo*1.97,origin=root.clone().lerp(head,.29+leafNo*.21);
                    const end=origin.clone().add(V(Math.cos(angle)*.16,.066,Math.sin(angle)*.16));
                    branch(g,[origin,end],[.003,.0018],0x566d3d,0x819450,3);
                    for(let j=0;j<2;j++){
                        const n=origin.clone().lerp(end,.36+j*.37);
                        for(const sign of [-1,1])blade(g,n,angle+sign*.79,.076,.033,.029,0x476237,0x719250);
                    }
                    blade(g,end,angle,.075,.023,.027,0x4a683e,0x729459);
                }
                const soft=i%3!==0;
                if(i%3!==2){
                    const off=head.clone().add(V(Math.cos(a+1.8)*.085,.022-.052*hash(i,6,18),Math.sin(a+1.8)*.085));
                    branch(g,[mid.clone().lerp(head,.55),off],[.004,.002],0x586d40,0x789457,3);
                    for(let j=0;j<6;j++)petal(g,off,j*1.047+a,.045,.024,.029,0xb56773,soft?0xe9aeb4:0xe7b09a);
                    for(let j=0;j<3;j++)petal(g,off.clone().add(V(0,.016,0)),j*2.095,.028,.017,.028,0xb46c78,0xe4a2a1);
                }
                for(let ring=0;ring<3;ring++){
                    const p=head.clone().add(V(0,ring*.009,0));
                    const n=ring===0?7:ring===1?5:3;
                    for(let j=0;j<n;j++)petal(g,p,2*Math.PI*j/n+ring*1.39+a,.062-ring*.016,.030-ring*.005,.024+ring*.005,
                        soft?0xad5062:0xa85744,soft?(ring===0?0xe49ca4:0xd88593):(ring===0?0xe5a28a:0xde8874));
                }
            }else{
                const blue=i%3===1;
                for(let j=0;j<(blue?8:10);j++)petal(g,head,j*2*Math.PI/(blue?8:10)+a,.052,.013,blue?.012:-.004,
                    blue?0x8275ac:0xe0d8a7,blue?0xb2a3d5:0xfff8d6);
                const cap=head.clone().add(V(0,.011,0));branch(g,[head,cap],[.014,.012],0xc89a31,0xe2b746,6);
            }
        }
        for(let i=0;i<(type==='lavender'?34:22);i++){
            const a=i*2.39996,r=.32*Math.sqrt((i+.4)/(type==='lavender'?34:22));
            const p=V(Math.cos(a)*r,.012,Math.sin(a)*r);
            const silvery=type==='lavender';
            blade(g,p,a,.11+.1*hash(i,seed,3),.11+.09*hash(i,seed,8),
                silvery?.015:.032,silvery?0x718465:0x465e34,silvery?0xa6b69c:0x79945a);
        }
        return g.finish();
    }

    function leafyMound(type){
        const g=geometryBuilder(),n=low?19:31;
        for(let i=0;i<n;i++){
            const a=i*2.39996,ring=Math.sqrt((i+.4)/n),u=V(Math.cos(a),0,Math.sin(a)),side=V(-u.z,0,u.x);
            const r=ring*(type==='lavender'?.54:.57);
            const height=(type==='rose'?.44:type==='lavender'?.36:.29)*(1-.56*ring*ring)*(.86+.34*hash(i,64,2));
            let last;
            for(let j=0;j<4;j++){
                const t=j/3, mid=u.clone().multiplyScalar(r*(.14+.86*t)).add(V(0,.035+height*(1.8*t-.84*t*t),0));
                const w=(.12+.064*hash(i,73,7))*(.64+.36*Math.sin(Math.PI*t));
                const tint=ring>.58?0xfffbed:0xe2e8cb;
                const pair=[g.point(mid.clone().addScaledVector(side,-w),tint,0,t),g.point(mid.clone().addScaledVector(side,w),tint,1,t)];
                if(last)g.quad(last[0],last[1],pair[1],pair[0]);
                last=pair;
            }
        }
        return g.finish();
    }
    function softenCard(ctx,w,h){
        ctx.save();ctx.globalCompositeOperation='destination-in';
        for(const [dx,dy] of [[w,0],[0,h]]){
            const mask=ctx.createLinearGradient(0,0,dx,dy);
            mask.addColorStop(0,'transparent');mask.addColorStop(.065,'black');mask.addColorStop(.92,'black');mask.addColorStop(1,'transparent');
            ctx.fillStyle=mask;ctx.fillRect(0,0,w,h);
        }
        ctx.restore();
    }
    function shrubLeaves(type){
        const c=document.createElement('canvas');c.width=128;c.height=160;
        const ctx=c.getContext('2d'), lavender=type==='lavender', rose=type==='rose';
        const shades=lavender?['#a9b396','#9cae90','#b6bfaa']:rose?['#527746','#719653','#86a35c']:['#64914c','#8aaa64','#779853'];
        for(let sprig=0;sprig<6;sprig++){
            const x=20+hash(sprig,28,4)*90,begin=58+(hash(sprig,42,7)-.5)*28;
            const y=4+hash(sprig,86,2)*27;
            ctx.strokeStyle=lavender?'#85977a':'#71864d';ctx.lineWidth=2;
            ctx.beginPath();ctx.moveTo(begin,156);ctx.quadraticCurveTo(x,95,x,y);ctx.stroke();
            for(let j=0;j<11;j++){
                const t=(j+.5)/11, px=begin*(1-t)*(1-t)+x*(2*t-t*t),py=156*(1-t)+y*t;
                const side=(j%2?1:-1),dx=side*(7+hash(sprig,j,4)*(lavender?6:14)),dy=-13-hash(j,sprig,19)*15;
                const w=lavender?2.6:rose?7:5.3;
                ctx.fillStyle=shades[(sprig+j)%3];ctx.beginPath();ctx.moveTo(px,py);
                ctx.quadraticCurveTo(px+dx*.45-side*w,py+dy*.65,px+dx,py+dy);
                ctx.quadraticCurveTo(px+dx*.68+side*w,py+dy*.18,px,py);ctx.fill();
                if(rose){ctx.strokeStyle='#9eae78';ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(px,py);
                    ctx.lineTo(px+dx*.89,py+dy*.89);ctx.stroke();}
            }
        }
        softenCard(ctx,c.width,c.height);
        const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;return texture;
    }

    // Each translucent spray contains curved twigs and tapered, two-tone lanceolate leaves.
    // The same painted texture is wrapped around curved strips throughout the crown.
    function willowSpray(){
        const c=document.createElement('canvas');c.width=160;c.height=256;
        const ctx=c.getContext('2d');
        for(let k=0;k<10;k++){
            const x0=14+k*14.9, bend=(hash(k,6,4)-.5)*28;
            const end=.65+hash(k,8,1)*.34, wiggle=hash(k,4,4)*6.28;
            const at=t=>[x0+bend*t*t+Math.sin(t*5+wiggle)*5,3+t*249];
            ctx.strokeStyle=k%2?'#738351':'#849057';ctx.lineWidth=1.35;ctx.beginPath();
            for(let j=0;j<=24;j++){const p=at(j/24*end);if(!j)ctx.moveTo(...p);else ctx.lineTo(...p);}ctx.stroke();
            for(let j=0;j<23;j++){
                const t=(j+.3)/23*end,[x,y]=at(t),s=j%2?1:-1;
                const dx=s*(5+hash(j,k,18)*6),dy=8+hash(j,k,21)*8;
                ctx.fillStyle=['#b4c477','#8fa95e','#c1cb87','#91a662','#a7b971'][Math.floor(hash(j,k,14)*5)];
                ctx.beginPath();ctx.moveTo(x,y);
                ctx.quadraticCurveTo(x+dx*.9,y+dy*.10,x+dx,y+dy);
                ctx.quadraticCurveTo(x+dx*.23,y+dy*.50,x,y);ctx.fill();
            }
        }
        softenCard(ctx,c.width,c.height);
        const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;return tex;
    }
    function willow(){
        const wood=geometryBuilder(),leaves=geometryBuilder();
        const trunk=[V(0,0,0),V(-.12,.60,.03),V(.09,1.56,-.08),V(.03,2.38,.05),V(-.15,3.25,.21)];
        branch(wood,trunk,[.26,.23,.19,.14,.053],0x685c46,0x877859,9);
        for(let i=0;i<6;i++){
            const a=i*1.047+.21,root=V(Math.cos(a)*(.39+.12*hash(i,4,1)),-.007,Math.sin(a)*.46);
            branch(wood,[root,root.clone().multiplyScalar(.54).add(V(0,.17,0)),trunk[1]],
                [.007,.074,.10],0x675c48,0x86765b,6);
        }
        for(let i=0;i<8;i++){
            const a=i*2.39996+.34*(hash(i,82,2)-.5),u=V(Math.cos(a),0,Math.sin(a));
            const r=1.25+.92*hash(i,54,2),boughRise=(hash(i,92,10)-.5)*1.14;
            if(i===4)continue;
            const fork=trunk[i%3+1],upper=u.clone().multiplyScalar(r*.61).add(V(.06,3.20+.42*hash(i,21,5),.12));
            const outer=u.clone().multiplyScalar(r).add(V(.03,3.32+.34*hash(i,9,8),-.08));
            branch(wood,[fork,fork.clone().lerp(upper,.53).add(V(0,-.13,0)),upper,outer],
                [.12,.092,.061,.018],0x685c46,0x897d61,7);
            const branchCount=low?7:12;
            for(let j=0;j<branchCount;j++){
                const s=(j+.45)/branchCount,a2=a+(hash(i,j,2)-.5)*1.09,rad=r*(.30+.82*Math.sqrt(s));
                const top=V(Math.cos(a2)*rad+.18,3.30+boughRise+.75*(1-s)+.28*hash(i,j,6),Math.sin(a2)*rad+.13);
                const end=V(Math.cos(a2)*(rad+.22)+.39,.47+.72*hash(i,j,4)+1.22*(1-s)+boughRise,Math.sin(a2)*(rad+.22)+.15);
                const wide=(.27+.20*hash(i,j,5))*(low?1.22:1),across=V(-Math.sin(a2),0,Math.cos(a2));
                branch(wood,[upper,top.clone().add(V(0,-.23,0)),end.clone().lerp(top,.62)],[.019,.005,.0013],0x756749,0x8d825b,4);
                let prev;
                for(let k=0;k<=4;k++){
                    const t=k/4, mid=top.clone().lerp(end,t);
                    mid.x+=Math.cos(a2)*.30*Math.sin(Math.PI*t);
                    mid.z+=Math.sin(a2)*.30*Math.sin(Math.PI*t);
                    const w=wide*(.76+.24*Math.sin(Math.PI*t));
                    const tint=0xdce2cb;
                    const pair=[leaves.point(mid.clone().addScaledVector(across,-w),tint,0,1-t),
                        leaves.point(mid.clone().addScaledVector(across,w),tint,1,1-t)];
                    if(prev)leaves.quad(prev[0],pair[0],pair[1],prev[1]);
                    prev=pair;
                }
            }
        }
        return [wood.finish(),leaves.finish()];
    }
    const matte=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    const foliage=new THREE.MeshLambertMaterial({vertexColors:true,map:willowSpray(),alphaTest:.30,emissive:0x3e542b,emissiveIntensity:.37,side:THREE.DoubleSide});
    if(globalThis.WorldWeather?.autumn)foliage.color.setHex(0xffb058);
    fieldWind.material(foliage,'.16*(1.-uv.y)+.025*smoothstep(0.,4.,position.y)');
    globalThis.WorldWeather?.patchSnow?.(foliage);   // зимой ива в снегу, как остальные деревья
    const flowerMaterial=fieldWind.material(matte.clone(),'.12*position.y*position.y');
    function pool(geometry,material,count){
        const mesh=new THREE.InstancedMesh(geometry,material,count);mesh.count=0;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;scene.add(mesh);return mesh;
    }
    const flowers={},mounds={};
    for(const name of ['rose','lavender','meadow']){
        flowers[name]=pool(flowerBush(name),flowerMaterial,low?44:85);
        const shrubMaterial=new THREE.MeshLambertMaterial({vertexColors:true,map:shrubLeaves(name),alphaTest:.28,
            emissive:0x2c4523,emissiveIntensity:.27,side:THREE.DoubleSide});
        fieldWind.material(shrubMaterial,'.12*position.y*position.y');
        mounds[name]=pool(leafyMound(name),shrubMaterial,low?44:85);
    }
    // Real garden flowers (Sketchfab «Gardening flowers and tools pack»): four plants to a
    // bed cell, stems and leaves solid, petals cut out of their photo texture.
    const flowerModels={},flowerLoader=new THREE.TextureLoader();
    for(const name of ['tulip','narcissus','anemone','ranunculus'])flowerModels[name]=['leaf','petal'].map(part=>{
        const mesh=pool(new THREE.BufferGeometry(),matte,low?44:85),url='models/flowers/'+name+'-'+part;
        fetch(url+'.mesh').then(r=>r.arrayBuffer()).then(buffer=>{
            const [count,indices]=new Uint32Array(buffer,0,2),packed=new THREE.InterleavedBuffer(new Float32Array(buffer,8,count*8),8),g=new THREE.BufferGeometry();
            g.setAttribute('position',new THREE.InterleavedBufferAttribute(packed,3,0));
            g.setAttribute('normal',new THREE.InterleavedBufferAttribute(packed,3,3));
            g.setAttribute('uv',new THREE.InterleavedBufferAttribute(packed,2,6));
            g.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer,8+count*32,indices),1));
            const map=flowerLoader.load(url+'.webp');map.colorSpace=THREE.SRGBColorSpace;
            mesh.material=fieldWind.material(new THREE.MeshLambertMaterial({map,side:THREE.DoubleSide,alphaTest:part==='petal'?.45:0}),'.12*position.y*position.y');
            mesh.geometry=g;
        }).catch(()=>{});
        return mesh;
    });
    const [trunk,crown]=willow(),tw=pool(trunk,matte,low?9:20),canopy=pool(crown,foliage,low?9:20);
    // Wild willows share the garden geometry, seasonal material and wind.
    // Keep the whole planting allowance for player-owned trees.
    world.wildWillow=[trunk,matte,crown,foliage];
    // A small, shared mineral-grain texture breaks up large flat colors without extra geometry.
    const grainCanvas=document.createElement('canvas');grainCanvas.width=grainCanvas.height=128;
    const grainCtx=grainCanvas.getContext('2d'),pixels=grainCtx.createImageData(128,128);
    for(let j=0;j<128;j++)for(let i=0;i<128;i++){
        const grain=hash(i,j,7),vein=Math.sin(i*.147+.9*Math.sin(j*.09))+Math.cos(j*.147-i*.098);
        const v=Math.round(239+6*vein+(grain-.5)*24-(grain>.986?33:0)),k=4*(j*128+i);
        pixels.data.set([v,v,v,255],k);
    }
    grainCtx.putImageData(pixels,0,0);
    const gritTexture=new THREE.CanvasTexture(grainCanvas);gritTexture.wrapS=gritTexture.wrapT=THREE.RepeatWrapping;
    gritTexture.colorSpace=THREE.SRGBColorSpace;
    const pavingMaterial=new THREE.MeshLambertMaterial({vertexColors:true,map:gritTexture,side:THREE.DoubleSide});
    light?.applyTerrain(pavingMaterial);
    light?.applyTerrain(matte);
    const groundMesh=new THREE.Mesh(new THREE.BufferGeometry(),pavingMaterial);
    groundMesh.frustumCulled=false;scene.add(groundMesh);

    const yardTexture=new THREE.TextureLoader().load('models/yard-materials.webp');
    yardTexture.colorSpace=THREE.SRGBColorSpace;
    const yardMaterial=new THREE.MeshLambertMaterial({map:yardTexture,side:THREE.DoubleSide,alphaTest:.45});
    light?.applyTerrain(yardMaterial);
    const yardMesh=new THREE.Mesh(new THREE.BufferGeometry(),yardMaterial);
    yardMesh.frustumCulled=false;scene.add(yardMesh);
    // Дорожки (14.12.2026): вместо рисованной картинки — фото-текстуры Poly Haven (CC0) в мировых
    // координатах, без повтора по клеткам. Земляная и гравийная дорожки — вообще не плитка:
    // их рисует шейдер земли (ground-paint.js) с неровным краем, как натоптанную тропу.
    const pavers=Object.fromEntries([['boardPath','path-planks',1.6],['path','path-flagstone',1.8],['brickPath','path-bricks',1.4]].map(([id,file,size])=>{
        const t=new THREE.TextureLoader().load('models/'+file+'.webp');
        t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;
        const material=new THREE.MeshLambertMaterial({map:t,side:THREE.DoubleSide,vertexColors:true});
        // Рельеф камней и досок — только на компьютере: планшету дорога каждая картинка.
        if(typeof decorReliefFile==='function'&&!decorDetail().mobile){material.normalMap=decorReliefFile(THREE,file);material.normalScale.set(1.2,1.2);}
        light?.applyTerrain(material);
        const mesh=new THREE.Mesh(new THREE.BufferGeometry(),material);mesh.frustumCulled=false;mesh.name='paver-'+id;mesh.visible=false;scene.add(mesh);
        return [id,{mesh,size}];
    }));
    const softPaths=new Set(['dirtPath','gravelPath']);
    const foundationLayers=['slab','sand',...Object.keys(foundationMaterials),...Object.keys(floorMaterials)];
    const foundationMeshes=foundationLayers.map(layer=>{
        const decorId=layer.startsWith('floor-')?layer.slice(6):null;
        let texture=null;
        if(!decorId){
            const file=Object.hasOwn(floorMaterials,layer)?layer+'.jpg':'foundation-'+layer+'.'+(foundationMaterials[layer]?.extension??'webp');
            texture=new THREE.TextureLoader().load('models/'+file);
            texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
        }
        // Floors take a paint tint through vertex colours, outer walls their damp foot; decor floors load their picture on first use.
        const isFloor=Object.hasOwn(floorMaterials,layer),options={map:texture,vertexColors:true};
        const material=isFloor?floorMaterial(THREE,layer,options):new THREE.MeshLambertMaterial(options);
        if(decorId)material.userData.decorFloor=decorId;
        // relief (17.12.2026): bricks, stone and laminate get a normal map; marble stays smooth
        else if(texture&&!layer.startsWith('marble')){material.normalMap=decorReliefFile(THREE,foundationMaterials[layer]?.relief||(Object.hasOwn(floorMaterials,layer)?layer:'foundation-'+layer));material.normalScale.set(1.5,1.5);}
        light?.applyTerrain(material);
        const mesh=new THREE.Mesh(new THREE.BufferGeometry(),material);
        mesh.name='foundation-'+layer;mesh.visible=false;scene.add(mesh);
        return mesh;
    });
    // A picture that is still on its way is black to the video card: a freshly chosen floor was
    // a black hole for a second on a slow network. Until it arrives, the finish glows pale grey.
    function untilLoaded(material){
        const ready=()=>['map','normalMap','aoMap'].every(k=>{const i=material[k]?.image;return !material[k]||i&&i.width>0&&i.complete!==false;});
        if(ready())return;
        material.emissive.setRGB(.36,.34,.31);let tries=0;
        const look=()=>{if(ready()||++tries>150)material.emissive.setRGB(0,0,0);else setTimeout(look,200).unref?.();};look();
    }
    const wallMeshes=new Map();
    for(const finish of Object.keys(foundationMaterials)){
        const material=foundationMeshes[foundationLayers.indexOf(finish)].material;
        const mesh=new THREE.Mesh(new THREE.BufferGeometry(),material);
        mesh.name='wall-'+finish;mesh.visible=false;scene.add(mesh);wallMeshes.set(finish,mesh);
    }
    function coverMesh(id){
        const key='cover:'+id;
        if(!wallMeshes.has(key)){
            const material=new THREE.MeshLambertMaterial({map:decorTexture(THREE,id,'wall'),...decorSurface(THREE,id,'wall'),vertexColors:true,color:decorLight(THREE,id)});untilLoaded(material);
            light?.applyTerrain(material);
            const mesh=new THREE.Mesh(new THREE.BufferGeometry(),material);mesh.name='wall-'+key;mesh.visible=false;scene.add(mesh);
            mesh.userData.sections=[];mesh.userData.faces=[];wallMeshes.set(key,mesh);
        }
        return key;
    }
    let slice=null,transition=null;
    // Skirting, cornice and ceiling (interior-trim.js): one mesh for all rooms.
    const trimMaterial=interiorTrimMaterial(THREE);light?.applyTerrain(trimMaterial);
    const trimMesh=new THREE.Mesh(new THREE.BufferGeometry(),trimMaterial);
    trimMesh.name='wall-trim';trimMesh.visible=false;trimMesh.receiveShadow=true;trimMesh.userData.skipSunCast=true;trimMesh.raycast=()=>{};scene.add(trimMesh);
    function rebuildTrim(){
        const g=geometryBuilder();
        layInteriorTrim(THREE,g,earth,{hiddenCell:c=>slice?.hidden.has(c),hidden:key=>slice?.walls.has(key),
            low:key=>globalThis.loweredWalls?.has(key),hole:key=>globalThis.wallOpenings?.get(key),
            appearing:c=>transition?.lower.hidden.has(c)});
        trimMesh.geometry.dispose();trimMesh.geometry=g.finish();
        trimMesh.visible=trimMesh.geometry.index.count>0;syncFade(trimMesh);
    }
    const shaftMeshes=new Map();
    const fade=floorFade();
    // Walls and slabs are batched by finish. Split only those draws
    // containing the changing storey, for the duration of the fade.
    function syncFade(mesh){
        if(transition&&mesh.geometry.groups.length){
            fade.add(mesh,true);fade.update(transition.alpha);
        }
    }
    // Split-level storeys (просьба 17.12.2026 «стены над переходом между этажами»).
    // An upper slab stands one storey above a lower one of the same house. Its side
    // used to be a 2.6 m stone block: inside the lower room above the stairs and
    // outside as a stone tower. Now only the part below the lower floor stays a
    // plinth; above it the side is a wall of the same material as the room upstairs.
    let storeyRevision=-1;
    const storeyBases=new Map(),stairGaps=[];
    function scanStoreys(){
        if(storeyRevision===earth.revision)return;
        storeyRevision=earth.revision;storeyBases.clear();stairGaps.length=0;
        const cells=new Map();
        for(const c of earth.landscape.values())if(c.type==='foundation')cells.set(c.x+','+c.z,c);
        const seen=new Set();
        for(const seed of cells.values()){
            if(seen.has(seed))continue;
            const home=[seed];seen.add(seed);
            // The same links as cottageLevels in roof.js: touching slabs, or slabs
            // a storey apart across a one-cell stair opening.
            for(let i=0;i<home.length;i++){
                const c=home[i];
                for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){
                    const d=Math.abs(a)+Math.abs(b);if(!d||d>2)continue;
                    const n=cells.get((c.x+a)+','+(c.z+b));
                    if(!n||seen.has(n))continue;
                    const rise=Math.abs(n.deck-c.deck);
                    if(rise>4.8||d>1&&rise<1.25)continue;
                    seen.add(n);home.push(n);
                }
            }
            const decks=[...new Set(home.map(c=>c.deck))].sort((a,b)=>a-b);
            if(decks.length<2)continue;
            for(const c of home){
                let base=null;
                for(const d of decks)if(c.deck-d>=1.25)base=d;
                if(base!==null)storeyBases.set(c,base);
            }
        }
        // Stair openings: an empty cell between a lower and an upper slab.
        for(const c of cells.values())for(const [dx,dz] of [[1,0],[0,1]]){
            const x=c.x+dx,z=c.z+dz;
            if(cells.has(x+','+z))continue;
            const o=cells.get((x+dx)+','+(z+dz));
            if(!o)continue;
            const rise=Math.abs(o.deck-c.deck);
            if(rise<1.25||rise>4.8)continue;
            const [low,high]=c.deck<o.deck?[c,o]:[o,c];
            stairGaps.push({x,z,dx,dz,low,high});
        }
    }
    // ---- Outside of the house (31.12.2026) ----
    // The outline of every house, walked cell edge by cell edge, so bricks turn the corner
    // instead of being cut there. Sides of a cell: 0 west, 1 south, 2 east, 3 north, each
    // walked in the direction of layFoundation's corners. `turns` counts outer corners less
    // inner ones: a face standing `out` metres off the slab is 2*out longer after each.
    const sideNormal=[[-1,0],[0,1],[1,0],[0,-1]];
    let outlineRevision=-1;
    const outline=new Map();
    // The slab at a cell. An opening for stairs has none in the save, but the lower floor is
    // drawn on under the flight, so for the outside it is part of the lower storey.
    function slabAt(x,z){
        const cell=earth.foundationAt(x,z);if(cell)return cell;
        scanStoreys();
        for(const g of stairGaps)if(g.x===x&&g.z===z)return g.low;
        return null;
    }
    // A balcony stands on posts: the wall and plinth behind it are still outside.
    function solidAt(x,z){const cell=slabAt(x,z);return cell?.balcony?null:cell;}
    function scanOutline(){
        if(outlineRevision===earth.revision)return;
        outlineRevision=earth.revision;outline.clear();
        const slab=(x,z)=>!!solidAt(x,z),edges=[];
        for(const c of earth.landscape.values())if(c.type==='foundation'&&!c.balcony)
            for(let i=0;i<4;i++){
                if(slab(c.x+sideNormal[i][0],c.z+sideNormal[i][1]))continue;
                const [tx,tz]=sideNormal[(i+1)%4];
                // start at an outer corner where there is one
                edges[slab(c.x-tx,c.z-tz)?'push':'unshift']([c.x,c.z,i]);
            }
        for(let [x,z,i] of edges){
            const loop={length:0,turns:0};
            while(!outline.has(x+','+z+','+i)){
                outline.set(x+','+z+','+i,{s:loop.length,turns:loop.turns,loop});loop.length++;
                const [tx,tz]=sideNormal[(i+1)%4],[nx,nz]=sideNormal[i];
                if(!slab(x+tx,z+tz)){i=(i+1)%4;loop.turns++;}
                else if(slab(x+tx+nx,z+tz+nz)){x+=tx+nx;z+=tz+nz;i=(i+3)%4;loop.turns--;}
                else{x+=tx;z+=tz;}
            }
        }
    }
    // Texture coordinate of a point on an outer face: metres round the house times the
    // material's scale, stretched by a hair so the last corner meets the first one.
    function outlineU(x,z,i,px,pz,out,scale){
        scanOutline();
        const e=outline.get(x+','+z+','+i);if(!e)return null;
        const [tx,tz]=sideNormal[(i+1)%4],along=(px-x)*tx+(pz-z)*tz+.5;
        const whole=(e.loop.length+2*out*e.loop.turns)*scale;
        return (e.s+2*out*e.turns+along)*scale*Math.max(1,Math.round(whole))/whole;
    }
    // Rain and earth on the outside, kept in vertex colours: nothing extra for the video card.
    // Grid points of a wall and of its corner neighbour share one value, so no seam shows.
    const shadeSteps=48;
    function weathered(color,damp,x,z,k=1){
        k*=.93+.07*hash(Math.floor(x+.7),Math.floor(z+.7),31);
        const part=(shift,loss)=>{const v=Math.round(k*(1-loss*damp)*shadeSteps)/shadeSteps;return Math.round((color>>shift&255)*Math.min(1,v))<<shift;};
        return part(16,.24)|part(8,.27)|part(0,.33);
    }
    // The finish of the room on this edge of a slab, else the default whitewashed brick.
    function storeyFinish(cell,key){
        const w=earth.walls.get(key);
        if(w&&Object.hasOwn(foundationMaterials,w.material))return w.material;
        for(const k of [wallKey(cell.x,cell.z,'x'),wallKey(cell.x,cell.z+1,'x'),wallKey(cell.x,cell.z,'z'),wallKey(cell.x+1,cell.z,'z')]){
            const v=earth.walls.get(k);
            if(v&&Math.abs(v.deck-cell.deck)<.01&&Object.hasOwn(foundationMaterials,v.material))return v.material;
        }
        return 'white-brick';
    }
    // The outer sides of a stair opening have no slab, so the house had a hole there
    // from the ground to the upper ceiling. Close them with a wall that is only drawn:
    // the staircase, railings and the existing walls keep their collisions.
    function stairShafts(builder){
        const out=[],open=new Set(stairGaps.map(g=>g.x+','+g.z));
        for(const g of stairGaps){
            // with the upper storey cut away, only the lower storey's part stays
            const visible=slice?.hidden.has(g.high)?g.low:g.high;
            const top=visible.deck+(visible.ceiling??wallHeight);
            // the two sides along the stair, each with the outside beyond it
            for(const s of [-1,1]){
                const ox=g.dz?s:0,oz=g.dx?s:0;
                // a wide opening is several cells side by side: no wall between them
                if(earth.foundationAt(g.x+ox,g.z+oz)||open.has((g.x+ox)+','+(g.z+oz)))continue;
                const axis=ox?'z':'x',wx=g.x+Number(ox>0),wz=g.z+Number(oz>0);
                const key=wallKey(wx,wz,axis);
                if(earth.walls.has(key))continue;
                // the same finish as the walls on either side of the opening
                const along=[[wx-(axis==='x'?1:0),wz-(axis==='z'?1:0)],[wx+(axis==='x'?1:0),wz+(axis==='z'?1:0)]]
                    .map(([i,j])=>earth.walls.get(wallKey(i,j,axis))).filter(Boolean);
                const material=along.find(w=>Object.hasOwn(foundationMaterials,w.material))?.material||'white-brick';
                const low=along.some(w=>globalThis.loweredWalls?.has(wallKey(w.x,w.z,w.axis)));
                out.push({x:wx,z:wz,axis,material,deck:g.low.deck,ceiling:top-g.low.deck,shaft:true,low});
            }
        }
        return out;
    }
    function rebuildWalls(){
        scanStoreys();
        for(const mesh of wallMeshes.values()){mesh.userData.sections=[];mesh.userData.faces=[];}
        const wallGeometry=new Map();
        const builder=key=>{if(!wallGeometry.has(key))wallGeometry.set(key,geometryBuilder());return wallGeometry.get(key);};
        for(const w of earth.walls.values()){
            if(slice?.walls.has(wallKey(w.x,w.z,w.axis)))continue;
            const before=new Map([...wallGeometry].map(([k,g])=>[k,g.quads||0]));
            const fading=transition?.lower.walls.has(wallKey(w.x,w.z,w.axis));
            const part=key=>{const g=builder(key);g.fading=fading;return g;};
            layWall(part(w.material),w,id=>part(coverMesh(id)),part);
            wallMeshes.get(w.material).userData.sections.push(w);
            // Every quad is two triangles; remember which wall section owns each one.
            for(const k of wallGeometry.keys())for(let q=before.get(k)||0;q<(builder(k).quads||0);q++)wallMeshes.get(k).userData.faces.push(w,w);
        }
        // Stair shafts: own meshes, so picking a wall never returns a drawn-only section.
        const shaftGeometry=new Map();
        for(const w of stairShafts()){
            if(!shaftGeometry.has(w.material))shaftGeometry.set(w.material,geometryBuilder());
            layWall(shaftGeometry.get(w.material),w,null);
        }
        for(const [id,mesh] of shaftMeshes){if(!shaftGeometry.has(id)){mesh.visible=false;mesh.geometry.dispose();mesh.geometry=new THREE.BufferGeometry();}}
        for(const [id,builder] of shaftGeometry){
            if(!shaftMeshes.has(id)){
                const mesh=new THREE.Mesh(new THREE.BufferGeometry(),wallMeshes.get(id).material);
                mesh.name='wall-shaft-'+id;scene.add(mesh);shaftMeshes.set(id,mesh);
            }
            const mesh=shaftMeshes.get(id);
            mesh.geometry.dispose();mesh.geometry=builder.finish();mesh.visible=mesh.geometry.index.count>0;
        }
        for(const [id,mesh] of wallMeshes){
            const builder=wallGeometry.get(id);mesh.visible=!!builder;
            mesh.geometry.dispose();mesh.geometry=builder?builder.finish():new THREE.BufferGeometry();syncFade(mesh);
        }
        rebuildTrim();
    }
    function pickWall(ray,maxDistance){
        const hit=ray.intersectObjects([...wallMeshes.values()].filter(mesh=>mesh.visible),false)[0];
        if(!hit||hit.distance>maxDistance)return null;
        // Each section has five visible quads: its cap and four upright faces.
        const wall=hit.object.userData.faces[hit.faceIndex]||hit.object.userData.sections[Math.floor(hit.faceIndex/10)];
        return wallBounds(wall);
    }
    function layWall(g,w,coverBuilder,wallBuilder){
        const b=wallBounds(w),base=w.deck,height=w.ceiling??wallHeight,top=base+height,scale=foundationMaterials[w.material].scale;
        let x0=b.x-b.width/2,x1=b.x+b.width/2,z0=b.z-b.depth/2,z1=b.z+b.depth/2;
        const has=(x,z,axis)=>{
            const key=wallKey(x,z,axis),other=earth.walls.get(key);
            return other&&!slice?.walls.has(key)&&Math.abs(other.deck-base)<.01;
        };
        // At a corner the horizontal run owns the square where the two caps meet. The end of
        // that square is part of the crossing wall's face, so it wears that wall's finish.
        const ends=[null,null],crossing=i=>earth.walls.get(wallKey(i,has(i,w.z,'z')?w.z:w.z-1,'z'));
        if(w.axis==='x'){
            const joins=i=>has(i,w.z,'z')||has(i,w.z-1,'z');
            if(joins(w.x)&&!has(w.x-1,w.z,'x')){x0-=wallWidth/2;ends[0]=crossing(w.x);}
            if(joins(w.x+1)&&!has(w.x+1,w.z,'x')){x1+=wallWidth/2;ends[1]=crossing(w.x+1);}
        }else{
            const joins=j=>has(w.x,j,'x')||has(w.x-1,j,'x');
            if(joins(w.z))z0+=wallWidth/2;
            if(joins(w.z+1))z1-=wallWidth/2;
        }
        const rim=[[x0,z0],[x0,z1],[x1,z1],[x1,z0]];
        // A door or window cuts its opening out of the section: what stays is the
        // part under the sill and the lintel above, each a closed block.
        // A lowered wall (cutaway view) is a low kerb so the room behind it can be seen.
        // A doorway stays open in it: no kerb across the entrance (17.12.2026).
        const solid=s=>{
            const key=wallKey(s.x,s.z,s.axis),height=s.ceiling??wallHeight,low=s.shaft?s.low:globalThis.loweredWalls?.has(key);
            const hole=s.gate?{bottom:0,top:height-.24}:globalThis.wallOpenings?.get(key);
            return low?(s.gate||hole&&hole.bottom<.3?[]:[[0,.42]]):hole?[[0,hole.bottom],[hole.top,height]].filter(([a,b])=>b-a>.01):[[0,height]];
        };
        const spans=solid(w);
        // Where the next section of the same straight wall is solid, the end of this one cannot be
        // seen: both ends used to shimmer through the joint as a thin dark dashed line on every
        // metre (31.12.2026). Only the part beside an opening or above a lowered wall is drawn.
        const beside=(x,z)=>!w.shaft&&has(x,z,w.axis)?solid(earth.walls.get(wallKey(x,z,w.axis))):[];
        const covered=w.axis==='x'?{0:beside(w.x-1,w.z),2:beside(w.x+1,w.z)}:{1:beside(w.x,w.z+1),3:beside(w.x,w.z-1)};
        const open=(i,a,b)=>{
            let parts=[[a,b]];
            for(const [c,d] of covered[i]||[])parts=parts.flatMap(([p,q])=>[[p,Math.min(q,c)],[Math.max(p,d),q]].filter(([m,n])=>n-m>.01));
            return parts;
        };
        for(const [s0,s1] of spans){
            const lo=base+s0,hi=base+s1;
            g.quad(...rim.map(([x,z])=>g.point(V(x,hi,z),0xffffff,x*scale,z*scale)));
            if(s0>0)g.quad(...[...rim].reverse().map(([x,z])=>g.point(V(x,lo,z),0xffffff,x*scale,z*scale)));
            for(let i=0;i<4;i++){
                const [ax,az]=rim[i],[bx,bz]=rim[(i+1)%4];
                // The two long faces may carry paint or wallpaper: '+' looks toward larger x or z.
                const end=w.axis==='x'?(i===0?ends[0]:i===2?ends[1]:null):null,of=end||w;
                const side=end?(i===0?'-':'+'):w.axis==='x'?(i===1?'+':i===3?'-':null):(i===2?'+':i===0?'-':null);
                const cover=side&&of.cover?.[side],info=cover&&decorWalls[cover.id],papered=info&&coverBuilder;
                const gg=papered?coverBuilder(cover.id):end&&wallBuilder?wallBuilder(of.material):g;
                const k=info?1/info.size:foundationMaterials[of.material].scale,tint=info?(cover.tint||0xffffff):0xffffff;
                // The slab this face belongs to; open air in front of it makes it an outer face.
                const alongX=of.axis==='x',cx=of.x-Number(!alongX&&side==='+'),cz=of.z-Number(alongX&&side==='+');
                const facing=alongX?(side==='+'?1:3):(side==='+'?2:0),[nx,nz]=sideNormal[facing];
                const outer=side&&!w.shaft&&earth.foundationAt(cx,cz)&&!slabAt(cx+nx,cz+nz);
                const wide=(x,z)=>outer?outlineU(cx,cz,facing,x,z,wallWidth/2,k):(ax===bx?z:x)*k;
                // Walls reach just below the floor, so the sloping plinth ledge leaves no slit.
                for(const [e0,e1] of open(i,s0,s1)){
                    const foot=e0>0?e0:-.035,rows=[foot,...(outer?[.6,height-.3].filter(h=>h>foot+.05&&h<e1-.05):[]),e1];
                    const ink=(x,z,h)=>outer?weathered(tint,Math.max(0,1-Math.max(0,h)/.6)*.3,x,z,1-.1*Math.max(0,(h-height+.3)/.3)):tint;
                    const at=(x,z,h)=>gg.point(V(x,base+h,z),ink(x,z,h),wide(x,z),h*k);
                    for(let row=1;row<rows.length;row++)
                        gg.quad(at(ax,az,rows[row]),at(ax,az,rows[row-1]),at(bx,bz,rows[row-1]),at(bx,bz,rows[row]));
                }
            }
        }
    }
    // Under a staircase between storeys there was no floor: the ground and the stone
    // sides of the slabs showed through. Lay the lower room's floor there too (drawn only).
    function layStairFloors(layers){
        scanStoreys();
        for(const g of stairGaps){
            if(slice?.hidden.has(g.low))continue;
            const {floor,finish,balcony}=g.low;
            layFoundation(layers,{type:'foundation',x:g.x,z:g.z,deck:g.low.deck,ceiling:g.low.ceiling,floor,finish,balcony,stairwell:true});
        }
    }
    // Half a metre of plinth on an open side of the house. It stands a little proud of the
    // wall above and ends in a sloping concrete ledge that throws the rain off, so the wall
    // no longer hangs over its own foundation. Corners are mitred: no two faces share a plane.
    const plinthOut=.105,ledgeOut=.135;
    function layPlinth(stone,ledge,cell,side,part,topA,topB,finish){
        const {x,z}=cell,[nx,nz]=sideNormal[side],[tx,tz]=sideNormal[(side+1)%4],k=foundationMaterials[finish].scale;
        const slab=(a,b)=>{const f=solidAt(a,b);return f&&!slice?.hidden.has(f)?f:null;};
        const ahead=part?1:-1,next=slab(x+tx*ahead,z+tz*ahead);
        const beside=next&&slab(x+tx*ahead+nx,z+tz*ahead+nz),lower=f=>f&&f.deck<cell.deck-.01;
        const corner=!next?1:beside&&!lower(beside)?-1:0;
        // a: the point where this half starts, b: where it ends, `out` metres off the slab
        const spot=(end,out)=>{
            const t=(end+part)/2-.5+(end===part?ahead*corner*out:0);
            return [x+nx*(.5+out)+tx*t,z+nz*(.5+out)+tz*t];
        };
        const put=(end,out,h,color)=>{
            const [px,pz]=spot(end,out);
            return stone.point(V(px,h,pz),color,outlineU(x,z,side,px,pz,out,k)??(tx?px:pz)*k,h*k);
        };
        const face=[0,1].map(end=>{
            const [px,pz]=spot(end,plinthOut),top=(end?topB:topA)-.05,soil=Math.min(ground(px,pz),top);
            const damp=h=>weathered(0xffffff,1-Math.max(0,h-soil)/.3,px,pz);
            const mid=Math.min(top,soil+.3);
            return [put(end,plinthOut,top,damp(top)),put(end,plinthOut,mid,damp(mid)),put(end,plinthOut,soil-.08,damp(soil)),top-mid,px,pz,top,soil];
        });
        const [a,b]=face;
        if(a[3]>.02||b[3]>.02)stone.quad(a[0],a[1],b[1],b[0]);
        stone.quad(a[1],a[2],b[2],b[1]);
        // Beside a lower floor of the same house the end of the plinth stays in view: close it.
        if(lower(next)||lower(beside)){
            const [ex,ez]=spot(part,0),f=face[part],u=(tx?ez:ex)*k,v=(tx?f[5]:f[4])*k,tone=weathered(0xffffff,.4,ex,ez);
            const p=(px,pz,h,q)=>stone.point(V(px,h,pz),tone,q,h*k);
            const near=[p(f[4],f[5],f[6],v),p(f[4],f[5],f[7]-.08,v)],far=[p(ex,ez,f[6],u),p(ex,ez,f[7]-.08,u)];
            if(part)stone.quad(near[0],near[1],far[1],far[0]);else stone.quad(far[0],far[1],near[1],near[0]);
        }
        // The ledge: slope, front edge, and a bevel back to the stone. Its narrow strip of the
        // slab picture lies between two tile joints.
        const rim=(end,out,drop,row,color)=>{
            const [px,pz]=spot(end,out),h=(end?topB:topA)-drop;
            return ledge.point(V(px,h,pz),weathered(color,0,px,pz),(tx?px:pz)*.5,.12+row*.1);
        };
        const strip=(o0,d0,c0,o1,d1,c1,row)=>ledge.quad(rim(0,o0,d0,row+1,c0),rim(0,o1,d1,row,c1),rim(1,o1,d1,row,c1),rim(1,o0,d0,row+1,c0));
        strip(0,0,0xd9d6cf,ledgeOut,.03,0xe6e3dc,0);
        strip(ledgeOut,.03,0xe6e3dc,ledgeOut,.062,0xc9c5bc,1);
        strip(ledgeOut,.062,0x8f8a80,plinthOut-.004,.075,0x7d786e,2);
    }
    function layFoundation(layers,cell){
        scanStoreys();
        const hasFloor=Object.hasOwn(floorMaterials,cell.floor);
        const slab=hasFloor?layers[cell.floor]:layers.slab,finish=foundationFinish(cell),wall=layers[finish];
        const appearing=transition?.lower.hidden.has(cell);
        slab.fading=appearing;
        const {x,z,deck}=cell;
        const corners=[[x-.5,z-.5],[x-.5,z+.5],[x+.5,z+.5],[x+.5,z-.5]];
        const decor=hasFloor&&cell.floor.startsWith('floor-')?decorFloors[cell.floor.slice(6)]:null;
        const repeat=decor?1/decor.size:.5,tint=hasFloor&&cell.floorTint?cell.floorTint:0xffffff;
        const cap=corners.map(([u,v])=>slab.point(V(u,deck,v),tint,decor?u*repeat:(u+.5)/2,(hasFloor?-1:1)*(decor?v*repeat:(v+.5)/2)));
        slab.quad(...cap);
        if(cell.balcony&&!cell.stairwell){
            // Опоры под свободными углами балкона, до самой земли.
            const scale=foundationMaterials[finish].scale;wall.fading=appearing;
            for(const [u,v] of corners){
                const sx=u>x?1:-1,sz=v>z?1:-1;
                if(earth.foundationAt(x+sx,z)||earth.foundationAt(x,z+sz))continue;
                const cx=u-sx*.13,cz=v-sz*.13,foot=Math.min(ground(cx,cz),deck-.2)-.1;
                const post=[[-.12,-.12],[-.12,.12],[.12,.12],[.12,-.12]].map(([a,b])=>[cx+a,cz+b]);
                for(let i=0;i<4;i++){
                    const [ax,az]=post[i],[bx,bz]=post[(i+1)%4],at=(px,py,pz)=>wall.point(V(px,py,pz),0xffffff,(ax===bx?pz:px)*scale,py*scale);
                    wall.quad(at(ax,deck-.1,az),at(ax,foot,az),at(bx,foot,bz),at(bx,deck-.1,bz));
                }
            }
        }
        for(let side=0;side<4;side++){
            const [ax,az]=corners[side],[bx,bz]=corners[(side+1)%4];
            const dx=bz-az,dz=ax-bx;
            const neighbour=slabAt(x-dx,z-dz);
            // Cutting away an upper slab removes its top and the room above it.
            // Keep the face supporting that room, up to the lower ceiling. Its
            // normal faces the lower floor, so it never obscures a reverse view.
            if(neighbour&&slice?.hidden.has(neighbour)&&slice.cells.has(cell)){
                const key=dx?wallKey(x+Number(dx<0),z,'z'):wallKey(x,z+Number(dz<0),'x');
                // the landing at the head of the stairs has no wall of its own, yet the room below still ends here
                if(slice.walls.has(key)||neighbour.deck-deck>=1.25){
                    // this is the lower room's wall under the upper floor: build it as a wall
                    const material=storeyFinish(neighbour,key),g=layers[material],k=foundationMaterials[material].scale;
                    const top=Math.min(deck+(cell.ceiling??wallHeight),neighbour.deck);
                    const point=(u,v,h)=>g.point(V(u,h,v),0xffffff,(dx?v:u)*k,h*k);
                    g.fading=appearing;
                    g.quad(point(bx,bz,top),point(bx,bz,deck),point(ax,az,deck),point(ax,az,top));
                }
            }
            // Under a balcony the house keeps its plinth: only posts stand there.
            const under=neighbour?.balcony&&!cell.balcony&&!slice?.hidden.has(neighbour)&&neighbour.deck>=deck-.01;
            if(neighbour&&!slice?.hidden.has(neighbour)&&neighbour.deck>=deck-.01&&!under)continue;
            // The face shared with the lower room was already visible
            // before the upper floor appeared. Keep it opaque throughout.
            const shared=appearing&&transition.lower.cells.has(neighbour)&&
                (transition.lower.walls.has(dx?wallKey(x+Number(dx<0),z,'z'):wallKey(x,z+Number(dz<0),'x'))||deck-neighbour.deck>=1.25);
            wall.fading=layers.slab.fading=appearing&&!shared;
            const base=storeyBases.get(cell),edge=dx?wallKey(x+Number(dx<0),z,'z'):wallKey(x,z+Number(dz<0),'x');
            const storeyMaterial=base==null?null:storeyFinish(cell,edge),storey=storeyMaterial&&layers[storeyMaterial];
            if(storey)storey.fading=wall.fading;
            const open=!cell.balcony&&(!neighbour||under);   // открытый воздух: здесь цоколь с полочкой
            for(let part=0;part<2;part++){
                const u=ax+(bx-ax)*part/2,v=az+(bz-az)*part/2;
                const w=u+(bx-ax)/2,t=v+(bz-az)/2;
                const bottom=neighbour&&!under&&!slice?.hidden.has(neighbour)?neighbour.deck:-Infinity;
                // The plinth finds the ground under its own outer face.
                if(open&&!storey){layPlinth(wall,layers.slab,cell,side,part,deck,deck,finish);continue;}
                const y=Math.max(bottom,ground(u,v)),h=Math.max(bottom,ground(w,t));
                const band=(mesh,topA,topB,baseA,baseB,own)=>{
                    const scale=own??foundationMaterials[finish].scale;
                    // A storey wall is flush with the walls above it (half a wall out from the
                    // edge) and reaches the corners, so it never shares a plane with a wall end.
                    const out=own?wallWidth/2:0,ex=(bx-ax)*out,ez=(bz-az)*out;
                    const sx=-dx*out-(part===0?ex:0),sz=-dz*out-(part===0?ez:0),fx=-dx*out+(part===1?ex:0),fz=-dz*out+(part===1?ez:0);
                    const point=(px,py,pz)=>mesh.point(V(px,py,pz),0xffffff,(dx?pz:px)*scale,py*scale);
                    mesh.quad(point(u+sx,topA,v+sz),point(u+sx,baseA,v+sz),point(w+fx,baseB,t+fz),point(w+fx,topB,t+fz));
                };
                if(cell.balcony){band(wall,deck,deck,deck-.16,deck-.16);continue;}
                if(storey){
                    // Next to a lower slab of the house this side is a room wall from its floor.
                    // Outside, the plinth stays stone up to the lower floor, the rest is wall.
                    const indoor=bottom>-Infinity;
                    const stoneA=indoor?y:Math.min(deck,Math.max(y+.105,base)),stoneB=indoor?h:Math.min(deck,Math.max(h+.105,base));
                    if(deck-Math.max(stoneA,stoneB)>.5){
                        const lap=indoor?0:.035;
                        band(storey,deck,deck,stoneA-lap,stoneB-lap,foundationMaterials[storeyMaterial].scale);
                        if(indoor)continue;
                        // Поясок между этажами: прикрывает стык кладки, как у настоящего дома.
                        const lip=wallWidth/2+.035,ex=(bx-ax)*lip,ez=(bz-az)*lip,high=deck+.03,low=deck-.11;
                        const p0=[u-dx*lip-(part?0:ex),v-dz*lip-(part?0:ez)],p1=[w-dx*lip+(part?ex:0),t-dz*lip+(part?ez:0)];
                        const at=([px,pz],py,inset=0)=>layers.slab.point(V(px+dx*inset,py,pz+dz*inset),0xffffff,(dx?pz:px)*.5,py*.5+inset*.5);
                        const lipFade=layers.slab.fading;layers.slab.fading=wall.fading;
                        layers.slab.quad(at(p0,high),at(p0,low),at(p1,low),at(p1,high));
                        layers.slab.quad(at(p0,high,.06),at(p0,high),at(p1,high),at(p1,high,.06));
                        layers.slab.quad(at(p0,low),at(p0,low,.06),at(p1,low,.06),at(p1,low));
                        layers.slab.fading=lipFade;
                        if(open)layPlinth(wall,layers.slab,cell,side,part,stoneA,stoneB,finish);
                        else band(wall,stoneA,stoneB,y-.04,h-.04);
                        continue;
                    }
                }
                if(open)layPlinth(wall,layers.slab,cell,side,part,deck,deck,finish);
                else band(wall,deck,deck,y-.04,h-.04);
            }
        }
    }
    function pickFoundation(ray,maxDistance){
        const hits=ray.intersectObjects(foundationMeshes.filter(mesh=>mesh.visible),false);
        const hit=hits[0];
        if(!hit||hit.distance>maxDistance)return null;
        // Nudge side hits inside their cell so demolition selects the block we see.
        const p=hit.point.clone().addScaledVector(hit.face.normal,-.0001);
        // The plinth and its ledge stand outside the cell they belong to.
        if(!earth.foundationAt(p.x,p.z)){
            const d=ledgeOut+.01;
            const inside=[[d,0],[-d,0],[0,d],[0,-d],[d,d],[d,-d],[-d,d],[-d,-d]].find(([a,b])=>earth.foundationAt(p.x+a,p.z+b));
            if(inside){p.x+=inside[0];p.z+=inside[1];}
        }
        return slice?.hidden.has(earth.foundationAt(p.x,p.z))?null:p;
    }
    function yardPoint(g,x,z,h,col,row,u,v){
        return g.point(V(x,ground(x,z)+h,z),0xffffff,(col+.004+.992*u)/5,1-(row+.008+.984*v)/3);
    }
    function layPath(g,c,col){
        // Each tile shares its edge samples with its neighbour. Triangulating
        // about a centre point also follows the cut shoulders of adjoining beds.
        const turn=cottageShapes.runsNorth(c,earth.landscape);
        for(let j=0;j<4;j++)for(let i=0;i<4;i++){
            const vertex=(u,v)=>yardPoint(g,c.x+u-.5,c.z+v-.5,.024,col,0,turn?v:u,turn?1-u:v);
            const u=i/4,v=j/4,h=.25;
            const a=vertex(u,v),b=vertex(u+h,v),e=vertex(u+h,v+h),f=vertex(u,v+h);
            const mid=vertex(u+h/2,v+h/2);
            g.tri(mid,b,a);g.tri(mid,e,b);g.tri(mid,f,e);g.tri(mid,a,f);
        }
    }
    // Плитка/доски/кирпич: та же сетка 4×4, что у старой плитки, но UV — по миру (без шва между клетками).
    // У открытого края есть бок, уходящий в землю: дорожка выглядит уложенной, а не наклеенной.
    const paverLift={boardPath:.045,path:.03,brickPath:.034};
    let runs=null,runsRevision;
    function layPaver(g,c,size){
        if(runsRevision!==earth.revision||!runs){runs=cottageShapes.deckRuns(earth.landscape);runsRevision=earth.revision;}
        const boards=c.material==='boardPath',turn=boards&&runs.get(c.x+','+c.z),lift=paverLift[c.material];
        const place=(u,v)=>{
            const x=c.x+u-.5,z=c.z+v-.5;if(c.material!=='path')return [x,z];
            const [dx,dz]=cottageShapes.raggedEdge(x,z,earth.landscape);return [x+dx,z+dz];
        };
        const map=(x,z,skirt=0)=>[(turn?z:x)/size+(boards?0:skirt),(turn?x:z)/size+(boards?0:skirt)];
        const vertex=(u,v)=>{const [x,z]=place(u,v);return g.point(V(x,ground(x,z)+lift,z),0xffffff,...map(x,z));};
        for(let j=0;j<4;j++)for(let i=0;i<4;i++){
            const u=i/4,v=j/4,h=.25;
            const a=vertex(u,v),b=vertex(u+h,v),e=vertex(u+h,v+h),f=vertex(u,v+h),mid=vertex(u+h/2,v+h/2);
            g.tri(mid,b,a);g.tri(mid,e,b);g.tri(mid,f,e);g.tri(mid,a,f);
        }
        for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
            const next=earth.landscape.get((c.x+dx)+','+(c.z+dz));
            if(next?.type==='path'&&pavers[next.material])continue;
            const rim=t=>place(dx?(dx+1)/2:t,dz?(dz+1)/2:t);
            // Низ чуть шире верха: у края мягкий скос, а не чёрная черта.
            const at=(t,low)=>{let [x,z]=rim(t);if(low){x+=dx*.035;z+=dz*.035;}
                return g.point(V(x,ground(x,z)+(low?-.03:lift),z),low?0x9a9186:0xe2dcd2,...map(x,z,low?.05:0));};
            for(let i=0;i<4;i++)g.quad(at(i/4,0),at((i+1)/4,0),at((i+1)/4,1),at(i/4,1));
        }
    }
    function layBorder(g,c,dx,dz,col){
        const height=[.24,.21,.20,.185,.16][col],width=[.12,.065,.068,.14,.13][col];
        function at(u,across,h,row,v){
            const x=c.x+dx*(.45+across)+dz*(u-.5),z=c.z+dz*(.45+across)-dx*(u-.5);
            return yardPoint(g,x,z,h,col,row,u,v);
        }
        for(let i=0;i<4;i++){
            const a=i/4,b=(i+1)/4,half=width/2;
            for(const side of [-half,half]){
                g.quad(at(a,side,0,1,1),at(b,side,0,1,1),at(b,side,height,1,0),at(a,side,height,1,0));
            }
            g.quad(at(a,-half,height*.94,2,0),at(b,-half,height*.94,2,0),
                   at(b,half,height*.94,2,1),at(a,half,height*.94,2,1));
        }
    }
    function surface(g,polygon,color,height){
        if(polygon.length<3)return;
        const ids=polygon.map(([x,z,h=0])=>g.point(V(x,ground(x,z)+height+h,z),color,x*1.29,z*1.29));
        if(polygon.length===4 && Math.abs(polygon[0][0]-polygon[2][0])>.9){
            const x=(polygon[0][0]+polygon[2][0])*.5,z=(polygon[0][1]+polygon[2][1])*.5;
            const center=g.point(V(x,ground(x,z)+height,z),color,x*1.29,z*1.29);
            for(let i=0;i<4;i++)g.tri(center,ids[(i+1)%4],ids[i]);
        }else{
            for(let i=1;i<ids.length-1;i++)g.tri(ids[0],ids[i+1],ids[i]);
        }
    }
    function border(g,cell,dx,dz){
        const bx=cell.x+dx*.45,bz=cell.z+dz*.45;
        for(let i=0;i<3;i++){
            const t=(i-1)/3, cx=bx+dz*t,cz=bz+dx*t;
            const stone=hash(cell.x+i,cell.z,9+dx*3+dz), h=.10+.052*stone;
            const corners=[];
            for(const [a,b] of [[-.155,-.035],[-.129,-.064],[.108,-.063],[.155,-.034],[.151,.038],[.123,.061],[-.114,.064],[-.157,.039]]){
                const jitter=(hash(cell.x+i,cell.z+Math.sign(b),a>0?2:19)-.5)*.025;
                const x=cx+dz*a+dx*(b+jitter),z=cz+dx*a+dz*(b+jitter),y=ground(x,z);
                corners.push([V(x,y+.018,z),V(cx+(x-cx)*.90,y+h,cz+(z-cz)*.90)]);
            }
            const side=stone>.49?0x918572:0x877d6c,top=stone>.49?0xb2a695:0xa69c85;
            const lo=corners.map(p=>g.point(p[0],side,p[0].x*2,p[0].z*2)),hi=corners.map(p=>g.point(p[1],top,p[1].x*2,p[1].z*2));
            for(let j=0;j<lo.length;j++)g.quad(lo[j],lo[(j+1)%lo.length],hi[(j+1)%lo.length],hi[j]);
            for(let j=1;j<hi.length-1;j++)g.tri(hi[0],hi[j],hi[j+1]);
        }
    }
    const all=[tw,canopy,...Object.values(flowers),...Object.values(mounds),...Object.values(flowerModels).flat()];
    function instance(mesh,x,z,angle,size){
        pose.position.set(x,ground(x,z),z);pose.rotation.set(0,angle,0);pose.scale.setScalar(size);
        pose.updateMatrix();
        if(mesh!==tw&&mesh!==canopy){
            tiltGardenBase(pose.matrix.elements,ground,x,z,.35);
            pose.matrix.elements[13]-=.023;
        }
        mesh.setMatrixAt(mesh.count++,pose.matrix);
    }
    let visibleSignature='';
    function rebuild(x,z){
        const entries=[];
        for(const cell of earth.landscape.values()){
            const d=(cell.x-x)**2+(cell.z-z)**2;
            if(cell.type==='foundation'||d<(cell.type==='willow'?46:32)**2)entries.push([d,cell]);
        }
        entries.sort((a,b)=>a[0]-b[0]);
        const selected=[];
        let paved=0,planted=0,trees=0;
        for(const [,c] of entries){
            if(c.type==='foundation'){selected.push([c,false]);}
            else if(c.type==='willow'){
                if(trees++<tw.instanceMatrix.count)selected.push([c,true]);
            }else if(paved++<(low?240:480)){
                selected.push([c,c.type==='flowers' && planted++<(low?44:85)]);
            }
        }
        // Player landscaping always wins, including the last available slot.
        if(typeof riverWillows!=='undefined')for(const [wx,wz] of riverWillows){
            if(trees>=tw.instanceMatrix.count||Math.hypot(wx-x,wz-z)>36)continue;
            if(earth.landscapeAt(wx,wz)||earth.bedAt(wx,wz)||earth.scraped.has(wx+','+wz))continue;
            const h=ground(wx,wz)-riverLevel;
            if(h<.03||h>2.2||world.frontier?.trailDistance?.(wx,wz)<2)continue;
            selected.push([{type:'willow',x:wx,z:wz},true]);trees++;
        }
        // Crossing a camera-update boundary usually keeps the whole same garden visible.
        const signature=selected.map(([c,detail])=>c.x+','+c.z+'/'+Number(detail)).sort().join(';');
        if(visibleSignature===signature&&revision===earth.revision)return;
        visibleSignature=signature;
        for(const mesh of all)mesh.count=0;
        const grit=geometryBuilder(),yard=geometryBuilder(),paverGeo={};
        const foundation=Object.fromEntries(foundationLayers.map(layer=>[layer,geometryBuilder()]));
        for(const [c,detail] of selected){
            if(c.type==='foundation'){if(revision!==earth.revision&&!slice?.hidden.has(c))layFoundation(foundation,c);continue;}
            const turn=hash(c.x,c.z,14)*6.283, s=hash(c.x,c.z,7);
            if(c.type==='willow'){
                instance(tw,c.x,c.z,turn,.91+.28*s);if(!globalThis.WorldWeather?.winter)instance(canopy,c.x,c.z,turn,.91+.28*s);
                continue;
            }
            const square=[[c.x-.5,c.z-.5],[c.x+.5,c.z-.5],[c.x+.5,c.z+.5],[c.x-.5,c.z+.5]];
            if(c.type==='path'&&softPaths.has(c.material)){
                // натоптанная земля/гравий — только шейдер земли
            }else if(c.type==='path'&&pavers[c.material]){
                layPaver(paverGeo[c.material]??=geometryBuilder(),c,pavers[c.material].size);
            }else if(c.type==='path'&&pathMaterials.includes(c.material)){
                layPath(yard,c,pathMaterials.indexOf(c.material));
            }else if(c.type==='path'){
                surface(grit,square,0x817d68,.016);
                for(const stone of tile(c.x,c.z)){
                    for(const band of stone.bands)surface(grit,band,stone.color,stone.height);
                    surface(grit,stone.top,stone.color,stone.height);
                }
            }else if(c.type==='flowers'){
                surface(grit,square,0x604c38,.021);
                for(const [dx,dz] of edges(c,earth.landscape)){
                    const col=borderMaterials.indexOf(c.border);
                    if(col>=0)layBorder(yard,c,dx,dz,col);
                    else border(grit,c,dx,dz);
                }
                if(globalThis.WorldWeather?.winter)continue;
                if(flowerModels[c.flowers]){
                    if(detail)for(const mesh of flowerModels[c.flowers])instance(mesh,c.x,c.z,turn,.93+.12*s);
                    continue;
                }
                const name=flowers[c.flowers]?c.flowers:'meadow';
                if(detail&&!bankPlantType(c.flowers)){
                    instance(flowers[name],c.x,c.z,turn,.93+.12*s);
                    instance(mounds[name],c.x,c.z,turn,.96+.09*s);
                }
            }
        }
        if(revision!==earth.revision)rebuildWalls();
        // A step past garden plants changes none of the house: keep its slabs as they are.
        if(revision!==earth.revision){layStairFloors(foundation);applyFoundation(foundation);}
        yardMesh.geometry.dispose();yardMesh.geometry=yard.finish();yardMesh.visible=yardMesh.geometry.index.count>0;
        for(const [id,{mesh}] of Object.entries(pavers)){
            mesh.geometry.dispose();mesh.geometry=(paverGeo[id]||geometryBuilder()).finish();mesh.visible=mesh.geometry.index.count>0;
        }
        groundMesh.geometry.dispose();groundMesh.geometry=grit.finish();
        groundMesh.visible=groundMesh.geometry.index.count>0;
        for(const mesh of all){mesh.visible=mesh.count>0;if(mesh.visible)mesh.instanceMatrix.needsUpdate=true;}
    }
    let revision=-1,gx=Infinity,gz=Infinity;
    function pickWallRecord(ray,maxDistance=Infinity){
        const hit=ray.intersectObjects([...wallMeshes.values()].filter(mesh=>mesh.visible),false)[0];
        if(!hit||hit.distance>maxDistance)return null;
        return {wall:hit.object.userData.faces[hit.faceIndex]||null,point:hit.point,distance:hit.distance};
    }
    function applyFoundation(foundation){
        foundationMeshes.forEach((mesh,i)=>{
            mesh.geometry.dispose();mesh.geometry=foundation[foundationLayers[i]].finish();
            const material=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
            const lazy=material.userData.decorFloor;
            if(lazy&&!material.map&&mesh.geometry.index?.count){material.map=decorTexture(THREE,lazy,'floor');Object.assign(material,decorSurface(THREE,lazy,'floor'));material.needsUpdate=true;untilLoaded(material);}
            syncFade(mesh);
            mesh.visible=mesh.geometry.index.count>0;
        });
    }
    function setLevel(level,next=null){
        if(slice===level&&transition===next){
            if(next)fade.update(next.alpha);
            return;
        }
        if(transition)fade.clear();
        transition=next;
        slice=level;
        // Only rebuild the slabs here. Ground, trees and crops did not change.
        const layers=Object.fromEntries(foundationLayers.map(key=>[key,geometryBuilder()]));
        for(const cell of earth.landscape.values())if(cell.type==='foundation'&&!slice?.hidden.has(cell))layFoundation(layers,cell);
        layStairFloors(layers);
        applyFoundation(layers);
        rebuildWalls();return true;
    }
    return {wallMaterial(id){
        const m=wallMeshes.get(id).material;
        return Array.isArray(m)?m[0]:m;
    },pickFoundation,pickWall,pickWallRecord,refreshWalls:rebuildWalls,setLevel,update(x,z){
        if(revision!==earth.revision || Math.abs(x-gx)>3 || Math.abs(z-gz)>3){
            rebuild(x,z);revision=earth.revision;gx=x;gz=z;
        }
    }};
}

// Canvas shares the same world-space paving and perimeter tests as the mesh.
const cottageMapSprites = new Map();
function cottageMapSprite(type,variant){
    const key=type+variant;
    if(cottageMapSprites.has(key))return cottageMapSprites.get(key);
    const c=document.createElement('canvas');c.width=192;c.height=192;
    const g=c.getContext('2d'), hash=cottageShapes.hash;
    const rand=(i,s)=>hash(i,variant,s);
    function ellipse(x,y,rx,ry,turn,color){
        g.fillStyle=color;g.beginPath();g.ellipse(x,y,rx,ry,turn,0,Math.PI*2);g.fill();
    }
    function curve(x,y,cx,cy,ex,ey,width,color){
        g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(cx,cy,ex,ey);g.stroke();
    }
    if(type==='willow'){
        g.lineCap='round';
        curve(94,174,87,143,98,105,11,'#695d4b');
        curve(92,173,92,146,96,116,3,'#96886f');
        const sprays=[];
        for(let i=0;i<88;i++){
            const a=i*2.39996,d=Math.sqrt((i+.4)/88),x=96+Math.cos(a)*79*d;
            const y=38+Math.sin(a)*22*d+21*d*d,l=40+rand(i,4)*47+(1-d)*10;
            sprays.push({x,y,l,i});
        }
        sprays.sort((a,b)=>a.y-b.y);
        for(let i=0;i<9;i++){
            const a=i*2.39996,x=96+Math.cos(a)*57,y=60+Math.sin(a)*13;
            curve(95,134,99+(x-95)*.25,y+4,x,y,4.2,'#72664c');
        }
        for(const {x,y,l,i} of sprays){
            const bend=(rand(i,8)-.5)*16, shade=y<50?'#68864f':'#839c5b';
            curve(x,y,x+bend*1.4,y+l*.42,x+bend*.25,y+l,1.9,shade);
            for(let k=0;k<14;k++){
                const t=k/14,xx=x+bend*(2.6*t*(1-t)+.25*t*t),yy=y+l*t;
                const side=k%2?1:-1;
                ellipse(xx+side*1.5,yy+.7,1.75,4.4+rand(i,k)*3,side*.41,
                    (y<49?['#6b8b50','#89a45d','#879d61']:['#96ad67','#afbe7b','#a2b674'])[k%3]);
            }
        }
    }else{
        const n=type==='lavender'?18:17;
        for(let i=0;i<150;i++){
            const a=i*2.39996,r=Math.sqrt((i+.5)/150),px=96+Math.cos(a)*66*r,py=97+Math.sin(a)*36*r;
            ellipse(px,py+8*(1-r),type==='lavender'?2.2:4.1,6+rand(i,5)*4,a+.45,
                (type==='lavender'?['#829575','#9dae8f','#899d80']:['#64874c','#719350','#83a15d'])[i%3]);
        }
        for(let i=0;i<n;i++){
            const a=i*2.4,r=Math.sqrt((i+.5)/n);
            const x=96+Math.cos(a)*64*r,y=101+Math.sin(a)*34*r-(18+rand(i,6)*33),bottom=y+33+rand(i,9)*22;
            curve(x-(x-96)*.22,bottom,x+(rand(i,2)-.5)*10,y+23,x,y,2.2,'#608056');
            for(let j=0;j<5;j++){
                const sign=j%2?1:-1;
                ellipse(x+sign*5,y+8+j*4,type==='lavender'?2.7:4.7,type==='rose'?10:8,sign*.92,
                    type==='lavender'?'#93a38b':j%2?'#65884d':'#7c9659');
            }
            if(type==='rose'){
                const r=7+rand(i,5)*4;
                for(let j=0;j<7;j++)ellipse(x+Math.cos(j*.9)*r*.45,y+Math.sin(j*.9)*r*.38,r*.56,r*.46,j*.9,
                    i%3?['#ca7584','#e69aa4','#eeb2b4'][j%3]:['#c47660','#e09a83','#e8ad94'][j%3]);
                ellipse(x,y,r*.36,r*.30,.22,'#b75e68');
            }else if(type==='lavender'){
                for(let j=0;j<7;j++)ellipse(x+(j%2?1.8:-1.8),y-j*2.4,2.7,3.7,j*.41,j%2?'#b6a2c6':'#8c78a8');
            }else{
                for(let j=0;j<8;j++)ellipse(x+Math.cos(j*.785)*5,y+Math.sin(j*.785)*3.6,4.7,1.9,j*.785,
                    i%3===1?'#ac9fd4':'#faf3d8');
                ellipse(x,y,2.9,2.1,0,'#d3a742');
            }
        }
    }
    cottageMapSprites.set(key,c);return c;
}

let yardMap;
const floorMapImages=new Map();
function drawCottageGardenMap(ctx,earth,ground,x,z,widthMetres,heightMetres,pass='all'){
    const {hash,tile,edges}=cottageShapes,near=[];
    if(!yardMap){yardMap=new Image();yardMap.src='models/yard-materials.webp';}
    const ready=yardMap.complete&&yardMap.naturalWidth;
    for(const c of earth.landscape.values()){
        if(Math.abs(c.x-x)<=widthMetres*.5+3 && Math.abs(c.z-z)<=heightMetres*.5+5)near.push(c);
    }
    const base=pass==='ground'||pass==='all',plants=pass==='plants'||pass==='all';
    ctx.save();
    if(base)for(const c of near){
        if(c.type==='foundation'){
            const left=c.x-.5,back=c.z-.5;
            ctx.fillStyle='#c7bba5';ctx.fillRect(left,back,1,1);
            const file=String(c.floor).startsWith('floor-')?'../decor/thumb-'+c.floor.slice(6)+'.jpg':Object.hasOwn(floorMaterials,c.floor)?c.floor+'.jpg':'foundation-slab.webp';
            if(!floorMapImages.has(file)){
                const image=new Image();image.src='models/'+file;floorMapImages.set(file,image);
            }
            const foundationMap=floorMapImages.get(file);
            if(foundationMap.complete&&foundationMap.naturalWidth){
                const half=foundationMap.naturalWidth/2;
                ctx.drawImage(foundationMap,(c.x&1)*half,(c.z&1)*half,half,half,left,back,1,1);
            }
            ctx.strokeStyle=foundationMaterials[foundationFinish(c)].color;ctx.lineWidth=.08;ctx.beginPath();
            for(const [dx,dz] of [[-1,0],[1,0],[0,1],[0,-1]]){
                if(earth.foundationAt(c.x+dx,c.z+dz))continue;
                const u=c.x+dx*.5,v=c.z+dz*.5;
                ctx.moveTo(u-dz*.5,v+dx*.5);ctx.lineTo(u+dz*.5,v-dx*.5);
            }
            ctx.stroke();
        }else if(c.type==='path'&&ready&&pathMaterials.includes(c.material)){
            ctx.save();ctx.translate(c.x,c.z);
            if(cottageShapes.runsNorth(c,earth.landscape))ctx.rotate(Math.PI/2);
            ctx.drawImage(yardMap,256*pathMaterials.indexOf(c.material),0,256,128,-.5,-.5,1,1);ctx.restore();
        }else if(c.type==='path'){
            ctx.fillStyle='#817d68';ctx.fillRect(c.x-.5,c.z-.5,1,1);
            for(const s of tile(c.x,c.z)){
                ctx.fillStyle=s.color;ctx.beginPath();ctx.moveTo(...s.poly[0]);
                for(let i=1;i<s.poly.length;i++)ctx.lineTo(s.poly[i][0],s.poly[i][1]);ctx.closePath();ctx.fill();
                ctx.strokeStyle='rgba(74,68,52,.22)';ctx.lineWidth=.014;ctx.stroke();
            }
        }else if(c.type==='flowers'){
            ctx.fillStyle='#634e3b';ctx.fillRect(c.x-.5,c.z-.5,1,1);
            ctx.lineCap='round';
            for(const [dx,dz] of edges(c,earth.landscape)){
                const col=borderMaterials.indexOf(c.border);
                if(ready&&col>=0){
                    ctx.save();ctx.translate(c.x+dx*.45,c.z+dz*.45);ctx.rotate(Math.atan2(-dx,dz));
                    ctx.drawImage(yardMap,col*256,256,256,128,-.5,-.062,1,.124);ctx.restore();
                    continue;
                }
                for(let i=-1;i<=1;i++){
                const ex=c.x+dx*.45+dz*i/3,ez=c.z+dz*.45+dx*i/3;
                ctx.strokeStyle=i===0?'#a49a84':'#b2a58e';ctx.lineWidth=.105;
                ctx.beginPath();ctx.moveTo(ex-dz*.101,ez-dx*.101);ctx.lineTo(ex+dz*.101,ez+dx*.101);ctx.stroke();
                }
            }
        }else if(c.type==='willow'){
            ctx.fillStyle='rgba(49,63,37,.19)';ctx.beginPath();ctx.ellipse(c.x+.29,c.z+.31,1.87,1.18,.2,0,Math.PI*2);ctx.fill();
        }
    }
    if(base)for(const w of earth.walls.values()){
        if(Math.abs(w.x-x)>widthMetres/2+2||Math.abs(w.z-z)>heightMetres/2+2)continue;
        const b=wallBounds(w);
        ctx.fillStyle=foundationMaterials[w.material].color;
        ctx.fillRect(b.x-b.width/2,b.z-b.depth/2,b.width,b.depth);
    }
    if(plants){
        near.sort((a,b)=>b.z-a.z);
        for(const c of near){
            if(globalThis.WorldWeather?.winter||c.type==='path'||c.type==='foundation'||bankPlantType(c.flowers))continue;
            const tree=c.type==='willow',type=tree?'willow':['rose','lavender'].includes(c.flowers)?c.flowers:'meadow',seed=hash(c.x,c.z,24);
            const sprite=cottageMapSprite(type,Math.floor(seed*5));
            const width=(tree?5.4:1.37)*(.91+seed*.15);
            ctx.save();ctx.translate(c.x,c.z);ctx.scale(1,-1);
            const wind=fieldWind.at(c.x,c.z);
            ctx.transform(1,0,-wind.x*(tree?.033:.08),1,0,0);
            ctx.drawImage(sprite,-width*.5,-width*(tree?.9:.77),width,width);ctx.restore();
        }
    }
    ctx.restore();
}
