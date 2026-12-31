'use strict';

// Roofs. Every closed room (foundation cells shut in by walls on all sides) gets a roof
// on top of its walls. The rooms of one house are cut into rectangles and each rectangle
// gets a gable roof along its longer side, so an L-shaped house gets two crossing roofs.
// One connected house owns the cutaway, including across a stair gap.
// Its neighbours keep their own walls and roofs.
// A save contains a single foundation per x,z. Split-level houses can have
// contiguous slabs or a narrow gap for stairs. Keep their original coordinates.
function cottageLevels(earth){
    const byCell=new Map(),gaps=new Map();
    let signature='',current=null,manual=null;
    function rebuild(){
        const cells=new Map();
        for(const c of earth.landscape.values())if(c.type==='foundation')cells.set(c.x+','+c.z,c);
        byCell.clear();gaps.clear();
        const seen=new Set();
        for(const seed of cells.values()){
            if(seen.has(seed))continue;
            const queue=[seed],parts=[];
            seen.add(seed);
            for(let i=0;i<queue.length;i++){
                const cell=queue[i];parts.push(cell);
                for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){
                    const d=Math.abs(a)+Math.abs(b);
                    if(!d||d>2)continue;
                    const n=cells.get((cell.x+a)+','+(cell.z+b));
                    if(!n||seen.has(n))continue;
                    const rise=Math.abs(n.deck-cell.deck);
                    if(rise>4.8||d>1&&rise<1.25)continue;
                    seen.add(n);queue.push(n);
                }
            }
            const floors=[],home=new Set(parts);
            for(const c of parts.sort((a,b)=>a.deck-b.deck)){
                let floor=floors[floors.length-1];
                if(!floor||c.deck-floor.y>=1.25){
                    floor={floors,home,y:c.deck,x:0,z:0,index:floors.length,cells:new Set(),hidden:new Set(),walls:new Set()};
                    floors.push(floor);
                }
                floor.cells.add(c);floor.x+=c.x;floor.z+=c.z;
            }
            for(const floor of floors){
                floor.x/=floor.cells.size;floor.z/=floor.cells.size;
                for(const c of floor.cells)byCell.set(c,floor);
                // An L-shaped floor's centre can land in the yard or on another level.
                if(!floor.cells.has(earth.foundationAt(floor.x,floor.z))){
                    let best=Infinity,centre;
                    for(const c of floor.cells){
                        const d=(c.x-floor.x)**2+(c.z-floor.z)**2;
                        if(d<best){best=d;centre=c;}
                    }
                    floor.x=centre.x;floor.z=centre.z;
                }
            }
            for(const floor of floors)for(const c of parts)if(byCell.get(c).index>floor.index)floor.hidden.add(c);
        }
        // A one-cell stair opening has no slab of its own. Only bridge opposite
        // landings of the same house, never an arbitrary empty cell in the yard.
        for(const [c,f] of byCell){
            if(f.floors.length<2)continue;
            for(const [dx,dz] of [[1,0],[0,1]]){
                const key=(c.x+dx)+','+(c.z+dz);
                if(cells.has(key))continue;
                const other=cells.get((c.x+2*dx)+','+(c.z+2*dz)),to=byCell.get(other);
                if(to?.home===f.home&&to!==f&&Math.abs(c.deck-other.deck)>=1.25&&Math.abs(c.deck-other.deck)<=4.8)
                    gaps.set(key,c.deck<other.deck?[c,other]:[other,c]);
            }
        }
        for(const [key,w] of earth.walls){
            const a=earth.foundationAt(w.x,w.z),b=earth.foundationAt(w.x-(w.axis==='z'?1:0),w.z-(w.axis==='x'?1:0));
            // A shared edge belongs to the slab at the wall's elevation. A remote
            // snapshot can also arrive with an elevated wall but only one support.
            const base=a&&Math.abs(a.deck-w.deck)<.01?a:b||a;
            const own=byCell.get(base);
            if(!own)continue;
            for(const f of own.floors){
                if(f.index<own.index||f===own&&w.deck-base.deck>=1.25)f.walls.add(key);
            }
        }
        const previous=manual;
        current=manual=null;
        if(previous)for(const cell of previous.cells){
            const base=earth.foundationAt(cell.x,cell.z);
            if(base&&Math.abs(base.deck-cell.deck)<.01){manual=byCell.get(base);break;}
        }
    }
    function standingAt(p){
        const cell=earth.foundationAt(p.x,p.z);
        if(!cell&&gaps.size){
            const gap=gaps.get(Math.round(p.x)+','+Math.round(p.z));
            if(gap&&p.y>=gap[0].deck-.4&&p.y<=gap[1].deck+.2)
                return byCell.get(p.y>=gap[1].deck-.4?gap[1]:gap[0]);
        }
        return cell&&p.y>=cell.deck-.4&&p.y<cell.deck+(cell.ceiling??wallHeight)+.2?byCell.get(cell):null;
    }
    function update(p,editing=false,disabled=false,resident=p){
        const key=earth.revision+'/'+earth.walls.size+'/'+earth.landscape.size;
        if(key!==signature){signature=key;rebuild();}
        if(disabled||!editing){
            manual=null;
            current=disabled?null:standingAt(resident);
            return current;
        }
        active=transition=null;
        // In build mode the camera locates the house, not the active storey.
        current=byCell.get(earth.foundationAt(p.x,p.z))||null;
        if(!current){
            let best=12*12;
            for(const [c,floor] of byCell){
                const d=(p.x-c.x)**2+(p.z-c.z)**2;
                if(d<best){current=floor;best=d;}
            }
        }
        if(manual?.home!==current?.home)manual=null;
        if(!current||manual)return manual;
        const standing=standingAt(resident);
        return standing?.home===current.home?standing:current.floors[0];
    }
    // Walking in the yard should give the same cutaway as standing just
    // inside the door. Cache the nearest house per tile, never per frame.
    let yard=null,lastTile='',active=null,transition=null;
    function play(p,dt,groundOnly=false){
        const standing=update(p,false,groundOnly);
        const tile=signature+'/'+Math.round(p.x)+','+Math.round(p.z);
        if(tile!==lastTile){
            lastTile=tile;
            let best=22*22;
            yard=null;
            for(const [c,f] of byCell){
                const distance=(p.x-c.x)**2+(p.z-c.z)**2;
                if(distance<best){best=distance;yard=f.floors[0];}
            }
        }
        let target=standing||yard;
        if(!target){active=transition=null;return null;}
        // The resident can already be well above the lower slab while
        // walking up a staircase. Never promote a bystander on a hillside.
        if(!groundOnly){
            for(const f of target.floors){
                if(f.index<=target.index)continue;
                const below=f.floors[f.index-1];
                const fraction=(p.y-below.y)/(f.y-below.y);
                if(fraction<(active===f ? .48 : .64)||fraction>1.12)continue;
                if(standing===below||(!standing&&earth.foundationAt(p.x,p.z)==null&&
                    gaps.has(Math.round(p.x)+','+Math.round(p.z))))target=f;
            }
        }
        if(!active||active.home!==target.home||groundOnly){
            active=target;transition=null;
        }else if(active!==target){
            const up=target.index>active.index;
            const lower=up?active:target,upper=up?target:active;
            if(transition?.lower!==lower||transition.upper!==upper)
                transition={lower,upper,t:up?0:1,alpha:up?0:1};
            active=target;
        }
        if(transition){
            const f=transition;
            f.t=Math.max(0,Math.min(1,f.t+(active===f.upper?1:-1)*dt/.38));
            f.alpha=f.t*f.t*(3-2*f.t);
            if(f.t===0||f.t===1)transition=null;
        }
        return transition?.upper||active;
    }
    function choose(i){
        manual=current?.floors[i]||null;
        return manual;
    }
    // Same floor as layStairFloors, without turning a visual landing
    // into an extra foundation block in the save or the build editor.
    function landingAt(x,z){
        if(gaps.size)return gaps.get(Math.round(x)+','+Math.round(z))?.[0];
    }
    return {update,play,choose,landingAt,get transition(){return transition;},get focus(){return manual;},get nearby(){return current?.floors||null;}};
}

// Use temporary copies: the same material may also be on the ground
// floor, on another house or on the original furniture model.
function floorFade(){
    const originals=new Map(),copies=new Map();
    function translucent(m){
        if(!copies.has(m)){
            const copy=m.clone();
            copy.onBeforeCompile=m.onBeforeCompile;
            copy.customProgramCacheKey=m.customProgramCacheKey;
            copy.transparent=true;copy.depthWrite=false;
            copies.set(m,copy);
        }
        return copies.get(m);
    }
    function add(mesh,partial=false){
        if(originals.has(mesh))return;
        const m=mesh.material;
        originals.set(mesh,m);
        mesh.material=partial?[m,translucent(m)]:Array.isArray(m)?m.map(translucent):translucent(m);
    }
    function update(alpha){
        for(const [m,copy] of copies)copy.opacity=m.opacity*alpha;
    }
    function clear(){
        for(const [mesh,m] of originals)mesh.material=m;
        for(const copy of copies.values())copy.dispose();
        copies.clear();originals.clear();
    }
    return {add,update,clear};
}

function createRoofs(THREE,scene,earth){
    const group=new THREE.Group();group.name='roofs';scene.add(group);
    // Drawings have no collisions, shadows or picking surfaces.
    const drafts=new THREE.Group();drafts.name='blueprints';scene.add(drafts);
    let cube,glass,wire,edges,lastPlans=[],draftRevision=-1;
    function renderDrafts(){
        if(!earth.projects||draftRevision===earth.revision)return;
        draftRevision=earth.revision;
        const plans=[...earth.projects.values()];
        if(plans.length===lastPlans.length&&plans.every((p,i)=>p===lastPlans[i]))return;
        lastPlans=plans;drafts.clear();
        if(!plans.length)return;
        if(!cube){
            cube=new THREE.BoxGeometry(1,1,1);edges=new THREE.EdgesGeometry(cube);
            glass=new THREE.MeshBasicMaterial({color:0x39c7ff,transparent:true,opacity:.25,depthWrite:false});
            wire=new THREE.LineBasicMaterial({color:0xb7faff,transparent:true,opacity:.91,depthWrite:false});
        }
        function block(x,y,z,w,h,d){
            const box=new THREE.Mesh(cube,glass),line=new THREE.LineSegments(edges,wire);
            box.position.set(x,y,z);box.scale.set(w,h,d);box.add(line);
            box.raycast=line.raycast=()=>{};drafts.add(box);
        }
        for(const p of plans){
            const x=(p.x0+p.x1)/2,z=(p.z0+p.z1)/2,w=p.x1-p.x0+1,d=p.z1-p.z0+1;
            block(x,p.deck+.02,z,w,.035,d);
            if(p.kind==='terrace'||p.kind==='balcony')continue;
            const height=p.ceiling;
            for(const s of [-1,1]){
                if(p.kind==='garage'&&s===1){
                    const gap=Math.floor(x);
                    for(const side of [-1,1]){
                        const edge=x+side*w/2,jamb=gap+side*1.5;
                        block((edge+jamb)/2,p.deck+height/2,z+d/2,Math.abs(edge-jamb),height,wallWidth);
                    }
                    block(gap,p.deck+height-.12,z+d/2,3,.24,wallWidth);
                }else block(x,p.deck+height/2,z+s*d/2,w,height,wallWidth);
                block(x+s*w/2,p.deck+height/2,z,wallWidth,height,d);
            }
        }
    }
    const overhang=.5,pitch=.85,lift=.1;   // pitch: rise per metre (about 40°); lift: the roof sits just above the wall tops
    // Roof styles and colours, kept on this device.
    const styles={hip:'Общая',gable:'Двускатная',flat:'Плоская'};
    // Colours: real Poly Haven tiles (clay or slate), tinted; caps and rounded edges in a plain matching colour.
    const colors={red:['Красная',0xb0563a,'clay',0xffffff,0x9a4a30],brown:['Коричневая',0x7a5038,'clay',0x9c7c6c,0x6a4834],sand:['Песочная',0xc7a878,'clay',0xffe6bf,0xb98e62],
        graphite:['Графит',0x4a4d52,'slate',0xffffff,0x55585d],green:['Зелёная',0x4f6b45,'slate',0x9cc29a,0x4c6844],blue:['Синяя',0x3f5a78,'slate',0x9db6de,0x3f5a78],
        // 17.12.2026: more real roofs from Poly Haven, shown as photo swatches
        flatClay:['Плоская черепица',0xa4553a,'clay_roof_tiles_03',0xffffff,0x8e4630],wave:['Черепица волной',0xa86a4e,'roof_09',0xffffff,0x8f5a44],
        slates:['Сланец',0x6c7075,'roof_slates_03',0xffffff,0x5a5e63],shingle:['Гибкая черепица',0x3e4146,'grey_roof_01',0xffffff,0x3a3d42],
        sheet:['Профнастил',0x7a2a20,'box_profile_metal_sheet',0xffffff,0x6e261d],tin:['Жесть',0xa9b2b4,'corrugated_iron',0xffffff,0x9aa3a5],
        shakes:['Деревянная дранка',0x8f8270,'roof_slates_02',0xffffff,0x6e6456],reed:['Камыш',0xa89270,'reed_roof_04',0xffffff,0x8a7656]};
    // tile sets: picture, metres per repeat, size of one ridge tile picture patch
    const kinds={clay:['clay_roof_tiles_02',2.5,.09,.16],slate:['grey_roof_tiles_02',1.5,.15,.25],
        clay_roof_tiles_03:['clay_roof_tiles_03',2.6,.1,.16],roof_09:['roof_09',4,.06,.1],roof_slates_03:['roof_slates_03',3,.08,.14],
        grey_roof_01:['grey_roof_01',4,.06,.1],box_profile_metal_sheet:['box_profile_metal_sheet',2,.12,.2],corrugated_iron:['corrugated_iron',1.12,.2,.3],
        roof_slates_02:['roof_slates_02',3,.08,.14],reed_roof_04:['reed_roof_04',2.5,.1,.16]};
    let style='hip',color='red';
    try{const s=JSON.parse(localStorage.getItem('riverside.walk.roofStyle')||'{}');if(styles[s.style])style=s.style;if(colors[s.color])color=s.color;}catch{}
    const loader=new THREE.TextureLoader(),sets={};
    function tileSet(name,size){
        const load=(file,srgb)=>{const t=loader.load('roof/'+name+'_'+file+'.jpg');t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1/size,1/size);t.anisotropy=typeof decorDetail==='function'?decorDetail().anisotropy:8;if(srgb)t.colorSpace=THREE.SRGBColorSpace;return t;};
        return {map:load('diff',true),normalMap:load('nor_gl'),roughnessMap:load('rough')};
    }
    const textures=()=>{const id=colors[color][2];return sets[id]??=tileSet(kinds[id][0],kinds[id][1]);};
    const tiles=new THREE.MeshStandardMaterial({roughness:1,side:THREE.DoubleSide});
    const capMat=new THREE.MeshStandardMaterial({roughness:.75});
    const fascia=new THREE.MeshStandardMaterial({color:0xefe9dd,roughness:.8,side:THREE.DoubleSide});
    const soffit=new THREE.MeshStandardMaterial({color:0xd8cdbb,roughness:.9,side:THREE.DoubleSide});
    const gable=new THREE.MeshStandardMaterial({color:0xe8e2d4,roughness:.9,side:THREE.DoubleSide});
    const trim=new THREE.MeshStandardMaterial({color:0xf3efe6,roughness:.7});
    for(const m of [tiles,capMat])globalThis.WorldWeather?.patchSurface?.(m);
    function paintRoof(){
        const [,swatch,,tint,cap]=colors[color],t=textures();
        if(tiles.map!==t.map){Object.assign(tiles,t);tiles.needsUpdate=true;}
        tiles.color.setHex(tint);capMat.color.setHex(cap);flatMat.color.setHex(swatch);
    }
    // Volume: a real roof is thick. Under every slope goes a soffit a little lower, the open
    // edges (eaves and verges) get a fascia board, and every ridge and hip is covered with ridge tiles.
    const thick=.12;
    // Ridge and hip tiles: separate half-round tiles laid one over the next along the line.
    const capTiles={};
    function capMaterial(){
        const id=colors[color][2];
        if(!capTiles[id]){
            const [name,,rx,ry]=kinds[id];
            const load=(file,srgb)=>{const t=loader.load('roof/'+name+'_'+file+'.jpg');t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx,ry);if(srgb)t.colorSpace=THREE.SRGBColorSpace;return t;};
            capTiles[id]=new THREE.MeshStandardMaterial({map:load('diff',true),normalMap:load('nor_gl'),roughness:.9,side:THREE.DoubleSide});
        }
        globalThis.WorldWeather?.patchSurface?.(capTiles[id]);
        capTiles[id].color.setHex(colors[color][3]);return capTiles[id];
    }
    function ridgeTiles(list){
        const out=[],up=new THREE.Vector3(0,1,0);
        for(const [a,b] of list){
            const dir=b.clone().sub(a),len=dir.length();if(len<1e-4)continue;dir.normalize();
            const side=new THREE.Vector3().crossVectors(dir,up);if(side.lengthSq()<1e-6)continue;side.normalize();
            const arch=new THREE.Vector3().crossVectors(side,dir).normalize();
            const n=Math.max(1,Math.round(len/.3)),step=len/n;
            for(let i=0;i<n;i++){
                // each tile is a little wider at its lower end and overlaps the next one
                const t=new THREE.CylinderGeometry(.092,.108,step*1.16,10,1,true,-Math.PI/2,Math.PI);
                const centre=a.clone().addScaledVector(dir,(i+.5)*step).addScaledVector(arch,.035);
                t.applyMatrix4(new THREE.Matrix4().makeBasis(side,dir,arch).setPosition(centre));
                out.push(t.toNonIndexed());
            }
        }
        return out.length?merge(out,true):null;
    }
    // Eaves and verges: a straight fascia board under the edge of the tiles.
    function boards(list){
        const pos=[];
        for(const [a,b] of list){
            const a2=a.clone(),b2=b.clone();a2.y-=thick+.04;b2.y-=thick+.04;
            pos.push(a.x,a.y,a.z,b.x,b.y,b.z,b2.x,b2.y,b2.z, a.x,a.y,a.z,b2.x,b2.y,b2.z,a2.x,a2.y,a2.z);
        }
        const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.computeVertexNormals();return geo;
    }
    function merge(list,withUv=false){
        let n=0;for(const g of list)n+=g.attributes.position.count;
        const pos=new Float32Array(n*3),nor=new Float32Array(n*3),uv=new Float32Array(n*2);let o=0;
        for(const g of list){pos.set(g.attributes.position.array,o*3);nor.set(g.attributes.normal.array,o*3);if(withUv)uv.set(g.attributes.uv.array,o*2);o+=g.attributes.position.count;g.dispose();}
        const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));geo.setAttribute('normal',new THREE.BufferAttribute(nor,3));
        if(withUv)geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));return geo;
    }
    function dress(geo,g){
        const under=new THREE.Mesh(geo.clone().translate(0,-thick,0),soffit);under.receiveShadow=true;g.add(under);
        const p=(geo.index?geo.toNonIndexed():geo).attributes.position;
        const key=v=>v.x.toFixed(3)+','+v.y.toFixed(3)+','+v.z.toFixed(3),edges=new Map();
        for(let i=0;i<p.count;i+=3){
            const v=[0,1,2].map(k=>new THREE.Vector3().fromBufferAttribute(p,i+k));
            const n=new THREE.Vector3().subVectors(v[1],v[0]).cross(new THREE.Vector3().subVectors(v[2],v[0]));
            if(n.lengthSq()<1e-10)continue;n.normalize();if(n.y<0)n.negate();
            for(let k=0;k<3;k++){
                const a=v[k],b=v[(k+1)%3],ka=key(a),kb=key(b),ek=ka<kb?ka+'|'+kb:kb+'|'+ka;
                let e=edges.get(ek);if(!e){e={a,b,tris:[]};edges.set(ek,e);}
                e.tris.push({n,far:v[(k+2)%3],a});
            }
        }
        const open=[],ridges=[];
        for(const e of edges.values()){
            if(e.tris.length===1)open.push([e.a,e.b]);
            else if(e.tris.length===2){
                const [t1,t2]=e.tris;if(t1.n.dot(t2.n)>.999)continue;
                // a ridge or hip bulges up: the other slope's far corner lies under this slope
                if(t1.n.dot(new THREE.Vector3().subVectors(t2.far,t1.a))<-1e-4)ridges.push([e.a,e.b]);
            }
        }
        if(open.length)g.add(new THREE.Mesh(boards(open),fascia));
        const caps=ridgeTiles(ridges);
        if(caps){const m=new THREE.Mesh(caps,capMaterial());m.castShadow=true;g.add(m);}
    }

    const storeyApart=(high,low)=>!!high&&!!low&&Math.abs(high.deck-low.deck-(low.ceiling??wallHeight))<.02;
    // Closed rooms: flood fill over foundation cells without crossing walls. A room that
    // reaches an edge of the foundation where no wall stands is open (a porch) and gets no roof.
    function closedCells(){
        const seen=new Set(),out=[];
        const step=(x,z)=>[[x,z-1,wallKey(x,z,'x')],[x,z+1,wallKey(x,z+1,'x')],[x-1,z,wallKey(x,z,'z')],[x+1,z,wallKey(x+1,z,'z')]];
        for(const cell of earth.landscape.values()){
            if(cell.type!=='foundation')continue;const k0=cell.x+','+cell.z;if(seen.has(k0))continue;
            const room=[],queue=[cell];seen.add(k0);let open=false;
            while(queue.length){
                const c=queue.pop();room.push(c);
                for(const [nx,nz,key] of step(c.x,c.z)){
                    if(earth.walls.has(key))continue;
                    const n=earth.foundationAt(nx,nz);
                    // сосед ровно на этаж выше или ниже: там стена между этажами, а не дыра на улицу
                    if(storeyApart(n,c)||storeyApart(c,n))continue;
                    if(!n||Math.abs(n.deck-c.deck)>.01){open=true;continue;}
                    const k=nx+','+nz;if(!seen.has(k)){seen.add(k);queue.push(n);}
                }
                if(room.length>600){open=true;break;}
            }
            if(!open)out.push(...room);
        }
        return out;
    }
    // Над лестницей на второй этаж крыша верхней комнаты продолжается вперёд, как у мансарды:
    // под ней идут стены, поэтому снаружи нет дыры, а внутри хватает высоты.
    function stairHoods(cells){
        const roofed=new Set(cells),out=[];
        for(const c of cells)for(const [dx,dz] of [[0,1],[1,0],[0,-1],[-1,0]]){
            const low=earth.foundationAt(c.x+dx,c.z+dz);
            if(!roofed.has(low)||!storeyApart(c,low))continue;
            if(earth.walls.has(dx?wallKey(c.x+Number(dx>0),c.z,'z'):wallKey(c.x,c.z+Number(dz>0),'x')))continue;
            const over=[];
            for(let n=1;n<=3;n++){
                const l=earth.foundationAt(c.x+dx*n,c.z+dz*n);
                if(!l||l.deck!==low.deck)break;
                over.push({x:l.x,z:l.z,deck:c.deck,ceiling:c.ceiling,type:'foundation',base:c});
            }
            out.push({cells:over,dx,dz,c});
        }
        return out;
    }
    function hoodWalls({cells,dx,dz,c}){
        let id='white-brick';
        for(const w of earth.walls.values())if(Math.abs(w.deck-c.deck)<.01&&Math.abs(w.x-c.x)<=2&&Math.abs(w.z-c.z)<=2){id=w.material;break;}
        const skin=scene.getObjectByName('wall-'+id)?.material,g=new THREE.Group();
        if(!skin)return g;
        const material=Array.isArray(skin)?skin[0]:skin,h=c.ceiling??wallHeight,n=cells.length,scale=foundationMaterials[id].scale,t=wallWidth;
        const wall=(w,d,x,z)=>{
            const geo=new THREE.BoxGeometry(w,h,d).translate(x,c.deck+h/2,z),p=geo.attributes.position,m=geo.attributes.normal,uv=geo.attributes.uv;
            for(let i=0;i<p.count;i++)uv.setXY(i,(Math.abs(m.getX(i))>.5?p.getZ(i):p.getX(i))*scale,(Math.abs(m.getY(i))>.5?p.getZ(i):p.getY(i))*scale);
            geo.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(p.count*3).fill(1),3));
            const mesh=new THREE.Mesh(geo,material);mesh.castShadow=mesh.receiveShadow=true;g.add(mesh);
        };
        const cx=c.x+dx*(n+1)/2,cz=c.z+dz*(n+1)/2;
        for(const s of [-1,1])wall(dx?n:t,dx?t:n,cx+(dx?0:s*.5),cz+(dx?s*.5:0));
        wall(dx?t:1+t,dx?1+t:t,c.x+dx*(n+.5),c.z+dz*(n+.5));
        return g;
    }
    // Greedy cover by rectangles: take a cell, grow along x, then along z while the whole row fits.
    function rectangles(cells){
        const left=new Map(cells.map(c=>[c.x+','+c.z,c])),out=[];
        const sorted=[...cells].sort((a,b)=>a.z-b.z||a.x-b.x);
        for(const c of sorted){
            if(!left.has(c.x+','+c.z))continue;
            const deck=c.deck,has=(x,z)=>{const v=left.get(x+','+z);return v&&(v.ceiling??wallHeight)===(c.ceiling??wallHeight)&&Math.abs(v.deck-deck)<.01;};
            let x1=c.x;while(has(x1+1,c.z))x1++;
            let z1=c.z;
            grow:for(;;){for(let x=c.x;x<=x1;x++)if(!has(x,z1+1))break grow;z1++;}
            for(let z=c.z;z<=z1;z++)for(let x=c.x;x<=x1;x++)left.delete(x+','+z);
            out.push({x0:c.x,x1,z0:c.z,z1,deck});
        }
        return out;
    }
    function quad(pos,uv,idx,a,b,c,d,ua,ub,uc,ud){
        const i=pos.length/3;pos.push(...a,...b,...c,...d);uv.push(...ua,...ub,...uc,...ud);idx.push(i,i+1,i+2,i,i+2,i+3);
    }
    function roofFor(r){
        const g=new THREE.Group();
        const alongX=r.x1-r.x0>=r.z1-r.z0;
        // work in local coordinates: u along the ridge, v across it
        const u0=(alongX?r.x0:r.z0)-.5-overhang,u1=(alongX?r.x1:r.z1)+.5+overhang;
        const v0=(alongX?r.z0:r.x0)-.5-overhang,v1=(alongX?r.z1:r.x1)+.5+overhang;
        const vm=(v0+v1)/2,half=(v1-v0)/2,rise=(half-overhang)*pitch,base=r.deck+wallHeight+lift-overhang*pitch,top=base+half*pitch;
        const P=(u,v,y)=>alongX?[u,y,v]:[v,y,u];
        const pos=[],uv=[],idx=[],slope=Math.hypot(half,half*pitch);
        quad(pos,uv,idx,P(u0,v0,base),P(u1,v0,base),P(u1,vm,top),P(u0,vm,top),[u0,0],[u1,0],[u1,slope],[u0,slope]);
        quad(pos,uv,idx,P(u1,v1,base),P(u0,v1,base),P(u0,vm,top),P(u1,vm,top),[u1,0],[u0,0],[u0,slope],[u1,slope]);
        const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
        geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
        const roof=new THREE.Mesh(geo,tiles);roof.castShadow=true;roof.receiveShadow=true;g.add(roof);dress(geo,g);
        // the triangles at both ends, standing on the walls
        const wallTop=r.deck+wallHeight+lift,ue=[(alongX?r.x0:r.z0)-.5,(alongX?r.x1:r.z1)+.5];
        for(const u of ue){
            const gp=[],gi=[];const a=P(u,v0+overhang,wallTop-lift),b=P(u,v1-overhang,wallTop-lift),c=P(u,vm,wallTop+rise);
            gp.push(...a,...b,...c);gi.push(0,1,2);
            const gg=new THREE.BufferGeometry();gg.setAttribute('position',new THREE.Float32BufferAttribute(gp,3));gg.setIndex(gi);gg.computeVertexNormals();
            g.add(new THREE.Mesh(gg,gable));
        }
        return g;
    }
    // Houses: closed cells joined side by side at the same height.
    function houses(cells){
        const left=new Map(cells.map(c=>[c.x+','+c.z,c])),out=[];
        for(const c of cells){
            if(!left.has(c.x+','+c.z))continue;
            const house=[],queue=[c];left.delete(c.x+','+c.z);
            while(queue.length){
                const q=queue.pop();house.push(q);
                for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
                    const k=(q.x+dx)+','+(q.z+dz),n=left.get(k);
                    if(n&&(n.ceiling??wallHeight)===(q.ceiling??wallHeight)&&Math.abs(n.deck-q.deck)<.01){left.delete(k);queue.push(n);}
                }
            }
            out.push(house);
        }
        return out;
    }
    // «Общая» roof, as in the Sims: one hipped roof over the whole house, whatever its shape.
    // Every point of the roof is as high as it is far (in squares) from the nearest eave,
    // so all sides slope in and the roofs of joined rooms meet in valleys and ridges.
    function hipRoof(house){
        const inside=new Set(house.map(c=>c.x+','+c.z)),deck=house[0].deck;
        const has=(x,z)=>inside.has(x+','+z);
        // distance from (px,pz) to the outside, measured as the largest square around it that
        // fits inside the house; just outside the walls it goes negative (the eaves)
        function depth(px,pz){
            const fits=r=>{
                for(let x=Math.ceil(px-r-.5+1e-6);x<=Math.floor(px+r+.5-1e-6);x++)
                    for(let z=Math.ceil(pz-r-.5+1e-6);z<=Math.floor(pz+r+.5-1e-6);z++)if(!has(x,z))return false;
                return true;
            };
            let near=false;
            for(let x=Math.round(px-1);x<=Math.round(px+1);x++)for(let z=Math.round(pz-1);z<=Math.round(pz+1);z++)
                if(has(x,z)&&Math.abs(x-px)<=.5+1e-6&&Math.abs(z-pz)<=.5+1e-6)near=true;
            if(!near){
                let best=Infinity;
                for(const c of house)best=Math.min(best,Math.max(Math.abs(c.x-px),Math.abs(c.z-pz))-.5);
                return best<=overhang+1e-6?-best:null;
            }
            let r=0;while(r<40&&fits(r+.25))r+=.25;
            return r;
        }
        let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
        for(const c of house){x0=Math.min(x0,c.x);x1=Math.max(x1,c.x);z0=Math.min(z0,c.z);z1=Math.max(z1,c.z);}
        const step=.5,ox=x0-.5-overhang,oz=z0-.5-overhang,nx=Math.round((x1-x0+1+2*overhang)/step),nz=Math.round((z1-z0+1+2*overhang)/step);
        const top=deck+wallHeight+lift,h=[];
        for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++)h.push(depth(ox+i*step,oz+j*step));
        const pos=[],uv=[],along=Math.sqrt(1+1/(pitch*pitch));
        const vert=(i,j)=>{const x=ox+i*step,z=oz+j*step,y=top+h[j*(nx+1)+i]*pitch;return [x,y,z];};
        function tri(a,b,c){
            // tile rows follow the eaves: across = along the slope's level line, up = height along the slope
            const n=new THREE.Vector3().crossVectors(new THREE.Vector3(...b).sub(new THREE.Vector3(...a)),new THREE.Vector3(...c).sub(new THREE.Vector3(...a)));
            const facingX=Math.abs(n.x)>Math.abs(n.z);
            for(const p of [a,b,c]){pos.push(...p);uv.push(facingX?p[2]:p[0],(p[1]-top)*along);}
        }
        for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
            const ha=h[j*(nx+1)+i],hb=h[j*(nx+1)+i+1],hc=h[(j+1)*(nx+1)+i+1],hd=h[(j+1)*(nx+1)+i];
            if(ha===null||hb===null||hc===null||hd===null)continue;
            const a=vert(i,j),b=vert(i+1,j),c=vert(i+1,j+1),d=vert(i,j+1);
            // split the square along the diagonal that matches the true height in its middle
            const mid=depth(ox+(i+.5)*step,oz+(j+.5)*step)??-overhang-.25;
            if(Math.abs((ha+hc)/2-mid)<=Math.abs((hb+hd)/2-mid)){tri(a,c,b);tri(a,d,c);}
            else{tri(a,d,b);tri(b,d,c);}
        }
        const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
        geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.computeVertexNormals();
        const g=new THREE.Group(),mesh=new THREE.Mesh(geo,tiles);mesh.castShadow=true;mesh.receiveShadow=true;g.add(mesh);dress(geo,g);return g;
    }
    // «Плоская»: one flat slab over the whole house with a low rim around its outside.
    const flatMat=new THREE.MeshStandardMaterial({roughness:.95});
    function flatRoof(house){
        const g=new THREE.Group(),top=house[0].deck+wallHeight+lift,inside=new Set(house.map(c=>c.x+','+c.z));
        for(const r of rectangles(house)){
            const w=r.x1-r.x0+1.3,d=r.z1-r.z0+1.3;
            const slab=new THREE.Mesh(new THREE.BoxGeometry(w,.18,d),flatMat);slab.position.set((r.x0+r.x1)/2,top+.09,(r.z0+r.z1)/2);
            slab.castShadow=slab.receiveShadow=true;g.add(slab);
        }
        const has=(x,z)=>inside.has(x+','+z);
        for(const c of house)for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
            if(has(c.x+dx,c.z+dz))continue;
            // along the edge: at an outer corner the rim runs on to meet the next one,
            // at an inner corner it stops where the other rim starts
            const tx=dz?1:0,tz=dx?1:0,end=s=>!has(c.x+s*tx,c.z+s*tz)?.15:has(c.x+s*tx+dx,c.z+s*tz+dz)?-.03:0;
            const e0=end(-1),e1=end(1),len=1+e0+e1,mid=(e1-e0)/2;
            const rim=new THREE.Mesh(new THREE.BoxGeometry(tx?len:.12,.22,tz?len:.12),trim);
            rim.position.set(c.x+dx*.59+tx*mid,top+.29,c.z+dz*.59+tz*mid);g.add(rim);
        }
        return g;
    }
    globalThis.WorldWeather?.patchSurface?.(flatMat);
    let shelters=[];
    const supports=new WeakMap(),covered=new Set();
    let cutHouse=null;
    let signature='',shown=localStorage.getItem('riverside.walk.roof')!=='off';
    function rebuild(){
        for(const c of [...group.children]){group.remove(c);c.traverse(o=>{if(o.isMesh&&o.geometry)o.geometry.dispose();});}
        paintRoof();
        const cells=closedCells();
        shelters=rectangles(cells);
        for(const r of shelters)r.top=r.deck+(earth.foundationAt(r.x0,r.z0)?.ceiling??wallHeight)+.15;
        covered.clear();for(const cell of cells)covered.add(cell);
        const add=(roof,cell)=>{roof.position.y+=(cell.ceiling??wallHeight)-wallHeight;supports.set(roof,cell.base??cell);group.add(roof);};
        const hoods=stairHoods(cells),high=new Set(hoods.map(h=>h.c.deck));
        const lists=hoods.length?[cells.filter(c=>!high.has(c.deck)),[...cells.filter(c=>high.has(c.deck)),...hoods.flatMap(h=>h.cells)]]:[cells];
        for(const h of hoods){const g=hoodWalls(h);supports.set(g,h.c);group.add(g);}
        if(style==='gable'){
            for(const list of lists)for(const r of rectangles(list))add(roofFor(r),list.find(c=>c.x===r.x0&&c.z===r.z0));
        }else{
            for(const list of lists)for(const h of houses(list))add(style==='hip'?hipRoof(h):flatRoof(h),h[0]);
        }
    }
    // A button beside «Стены» opens a small panel: show or hide the roof, its kind and colour.
    const button=document.createElement('button');button.id='roof-view';button.type='button';button.hidden=true;
    const panel=document.createElement('div');panel.id='roof-panel';panel.hidden=true;
    document.body.append(button,panel);
    const css=document.createElement('style');css.textContent=`#roof-view{position:fixed;right:calc(max(10px,env(safe-area-inset-right)) + 112px);top:calc(max(10px,env(safe-area-inset-top)) + 58px);z-index:6;
      display:flex;align-items:center;gap:6px;min-height:40px;padding:6px 12px;border-radius:12px;border:1px solid #cfd6c6;background:#fbfaf5f2;color:#24302a;font:600 14px system-ui;box-shadow:0 2px 8px #0002}
      #roof-view[hidden],#roof-panel[hidden]{display:none}#roof-view[aria-pressed=false]{background:#e6e9e1;color:#5b665d}
      #roof-panel{position:fixed;top:calc(max(10px,env(safe-area-inset-top)) + 104px);z-index:7;width:min(360px,calc(100vw - 20px));padding:12px;border-radius:14px;border:1px solid #cfd6c6;
        background:#fbfaf5f7;color:#24302a;font:14px system-ui;box-shadow:0 6px 20px #0003;display:grid;gap:8px}
      #roof-panel h4{margin:2px 0 0;font:600 13px system-ui;color:#5b6a60}
      #roof-panel .row{display:flex;flex-wrap:wrap;gap:6px}
      #roof-panel .row button:not(.ui-tile){flex:1 1 auto;min-height:36px;padding:4px 10px;border-radius:10px;border:1px solid #cfd6c6;background:#fff;color:#24302a;font:600 13px system-ui}
      #roof-panel .row button:not(.ui-tile):not(.swatch)[aria-pressed=true]{background:#2f7d4f;border-color:#2f7d4f;color:#fff}
      #roof-panel .row button.swatch{flex:0 0 46px;min-height:46px;height:46px;padding:0;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 1px #cfd6c6;background-size:300%;background-position:27% 62%}
      #roof-panel .row button.swatch[aria-pressed=true]{box-shadow:0 0 0 3px #2f7d4f}
      #roof-panel .row.shapes{flex-wrap:nowrap;justify-content:space-between;gap:4px}
      #roof-panel .row.shapes .ui-tile{flex:1 1 0;min-width:0;width:auto;height:auto;min-height:0;padding:4px 3px 5px}
      #roof-panel .row.shapes .ui-tile-name{min-height:0}
      #roof-panel .row.shapes .ui-tile-pic{height:64px;background:#f1f2ec}
      #roof-panel .row.dots{padding-top:8px;border-top:1px solid #e3e6dc}`;
    document.head.append(css);
    const save=()=>{try{
        localStorage.setItem('riverside.walk.roofStyle',JSON.stringify({style,color}));
        localStorage.setItem('riverside.walk.roof',shown?'on':'off');
    }catch{}
        // Выбор крыши — тоже шаг истории: «Отменить» возвращает прежнюю крышу, а не сносит что-то другое (22.12.2026).
        const now={style,color,shown},was=kept;kept=now;
        if(was.style===now.style&&was.color===now.color&&was.shown===now.shown)return;
        const set=v=>{({style,color,shown}=v);save();signature='';paint();};
        if(!undoing)earth.rememberParts?.([{hook:redo=>{undoing=true;try{set(redo?now:was);}finally{undoing=false;}}}],0,'roof');
        globalThis.syncBuildBar?.();
    };
    let kept={style,color,shown},undoing=false;
    function paint(){
        button.textContent=(shown?'🏠 Крыша':'⌂ Без крыши')+' ▾';button.setAttribute('aria-pressed',String(shown));button.title='Крыша: показать, тип и цвет';
        panel.replaceChildren();
        const btn=(text,on,act,cls)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.setAttribute('aria-pressed',String(on));if(cls)b.className=cls;
            b.onclick=e=>{e.stopPropagation();act();save();signature='';paint();};return b;};
        // B7: форма крыши — снимки домика (icons/roof-shapes, фотостудия A1), цвет — кружки со снимком
        // настоящей черепицы (icons/roofs). Слова только мелкой подписью, понятно и без чтения.
        const shapes=[['none','Без крыши'],...Object.entries(styles)].map(([id,name])=>{
            const on=id==='none'?!shown:shown&&style===id;
            const b=globalThis.Tile?Tile.create({img:'icons/roof-shapes/'+id+'.webp',label:name,selected:on,id,size:'s'})
                :btn(name,on,()=>{});
            b.setAttribute('data-shape',id);
            b.onclick=e=>{e.stopPropagation();if(id==='none')shown=false;else{style=id;shown=true;}save();signature='';paint();};
            return b;});
        const r1=document.createElement('div');r1.className='row shapes';r1.append(...shapes);
        const r2=document.createElement('div');r2.className='row dots';
        r2.append(...Object.entries(colors).map(([id,[name,hex]])=>{const b=btn('',color===id,()=>{color=id;shown=true;},'swatch');
            b.style.background=`#${hex.toString(16).padStart(6,'0')} url(icons/roofs/${id}.webp) 27% 62%/300%`;
            b.setAttribute('data-color',id);b.title=name;b.setAttribute('aria-label',name);return b;}));
        panel.append(r1,r2);
    }
    globalThis.addEventListener?.('resize',()=>{panel.hidden=true;});
    button.onclick=e=>{e.stopPropagation();panel.hidden=!panel.hidden;};
    document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&e.target!==button&&!e.target.closest?.('[data-v=roof]'))panel.hidden=true;});
    paint();
    // Фотостудия значков (tools/icon-studio) снимает каждую крышу тем же материалом, что на доме.
    function swatch(id){
        const [,,set,tint]=colors[id],t=sets[set]??=tileSet(kinds[set][0],kinds[set][1]);
        return new THREE.MeshStandardMaterial({...t,color:tint,roughness:1,side:THREE.DoubleSide});
    }
    // Домик для снимка формы крыши (B7): 3×2 клетки, стены как фронтоны, крыша — тем же кодом, что на доме.
    // kind: 'hip' | 'gable' | 'flat' | 'none' (без крыши — видно комнату сверху).
    function model(kind){
        paintRoof();
        const g=new THREE.Group(),cells=[];
        for(let x=0;x<3;x++)for(let z=0;z<2;z++)cells.push({x,z,deck:0,type:'foundation'});
        const base=new THREE.Mesh(new THREE.BoxGeometry(3.3,.2,2.3),new THREE.MeshStandardMaterial({color:0x9a958c,roughness:.95}));
        base.position.set(1,-.1,.5);g.add(base);
        const floor=new THREE.Mesh(new THREE.BoxGeometry(3,.02,2),new THREE.MeshStandardMaterial({color:0xb08a5e,roughness:.8}));
        floor.position.set(1,.01,.5);g.add(floor);
        for(const [x,z,w,d] of [[1,-.5,3,wallWidth],[1,1.5,3,wallWidth],[-.5,.5,wallWidth,2],[2.5,.5,wallWidth,2]]){
            const m=new THREE.Mesh(new THREE.BoxGeometry(w+(d>w?0:wallWidth),wallHeight,d),gable);m.position.set(x,wallHeight/2,z);g.add(m);
        }
        // дверь и окно спереди, чтобы домик узнавался
        const dark=new THREE.MeshStandardMaterial({color:0x5b4030,roughness:.8}),glass=new THREE.MeshStandardMaterial({color:0x9db7c9,roughness:.2});
        const door=new THREE.Mesh(new THREE.BoxGeometry(.8,1.9,.04),dark);door.position.set(.2,.95,1.5+wallWidth/2);g.add(door);
        const win=new THREE.Mesh(new THREE.BoxGeometry(.8,.7,.04),glass);win.position.set(1.7,1.5,1.5+wallWidth/2);g.add(win);
        if(kind==='gable')for(const r of rectangles(cells))g.add(roofFor(r));
        else if(kind==='hip')g.add(hipRoof(cells));
        else if(kind==='flat')g.add(flatRoof(cells));
        g.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true;});
        return g;
    }
    return {
        get shelters(){return shelters;},
        swatch,model,styles:Object.keys(styles),get colors(){return Object.fromEntries(Object.entries(colors).map(([k,v])=>[k,v[0]]));},
        get shown(){return shown;},get any(){return group.children.length>0;},
        coveredAt(x,z){return shown&&covered.has(earth.foundationAt(x,z));},
        hasFor(home){return group.children.some(roof=>home.has(supports.get(roof)));},
        closePanel(){if(!panel.hidden)panel.hidden=true;},
        // окно «Тип и цвет крыши» открывается из окна стройки
        openPanel(anchor){panel.hidden=!panel.hidden;if(!panel.hidden)paint();if(!panel.hidden&&anchor){const r=anchor.getBoundingClientRect();
            panel.style.right='auto';panel.style.left=Math.max(10,Math.min(innerWidth-370,r.left))+'px';const top=Math.min(r.top,document.querySelector('#bm:not([hidden])')?.getBoundingClientRect().top??r.top);
            panel.style.setProperty('top','auto','important');
            panel.style.bottom=(innerHeight-top+8)+'px';panel.style.maxHeight=Math.max(64,top-18)+'px';
            panel.style.boxSizing='border-box';panel.style.overflowY='auto';}},
        setShown(v){shown=v;},
        // T3 №3/№4: раздел «Крыша» в окне стройки (build-menu.js) выбирает форму и цвет без отдельного окна
        get style(){return shown?style:'none';},get color(){return color;},
        pick({style:st,color:c}={}){if(st==='none')shown=false;else if(styles[st]){style=st;shown=true;}
            if(colors[c]){color=c;shown=true;}save();signature='';paint();},
        update(home=null){
            renderDrafts();
            const key=earth.revision+'/'+earth.walls.size+'/'+earth.landscape.size;
            const changed=key!==signature;
            if(changed){signature=key;rebuild();}
            group.visible=shown;
            if(!changed&&cutHouse===home)return;
            cutHouse=home;
            for(const roof of group.children)roof.visible=!home?.has(supports.get(roof));
        }
    };
}

// Each metre of the opening belongs to one shared motor. The panels follow
// a quarter-circle guide into the garage (negative Z).
function garageTrack(s,h){
    const r=.38,start=h-r;
    if(s<=start)return [s,0,0];
    const bend=Math.min(Math.PI/2,(s-start)/r);
    return [start+r*Math.sin(bend),r*(Math.cos(bend)-1)-Math.max(0,s-start-r*Math.PI/2),-bend];
}
function garageOccupied(g,o,spec){
    if(!o||!spec)return false;
    const c=Math.abs(Math.cos(o.yaw)),s=Math.abs(Math.sin(o.yaw));
    return Math.abs(o.x-g.x)<=g.width/2+.1+(spec.width*c+spec.len*s)/2&&
        Math.abs(o.z-g.z)<=.18+(spec.len*c+spec.width*s)/2;
}
function garageMotor(g,dt,p,tractor,driving){
    const near=(o,x,z)=>o&&Math.abs(o.x-g.x)<=x&&Math.abs(o.z-g.z)<=z;
    const active=near(p,driving?4:2.1,driving?10:3.6)||
        tractor.occupiesGarage(g);
    g.hold=active?2:Math.max(0,g.hold-dt);
    g.lift=Math.min(1,Math.max(0,g.lift+dt*(g.hold?1/1.25:-1/1.8)));
    return g.lift===1;
}
// Цвет ворот выбирают в меню стройки «Гараж» (garage.js); хранится в earth.family.gateStyle.
const garageGateStyles={steel:[0x80909a,.32,.48],white:[0xf1f0ea,.05,.38],graphite:[0x3a3e43,.35,.42],
    red:[0x922a22,.15,.4],green:[0x3e5d48,.12,.48],blue:[0x35557f,.18,.44],wood:'oak'};
globalThis.garageGateStyles=garageGateStyles;
function createGarageDoors(THREE,scene,earth){
    const gates=new Map(),byWall=new Map();
    let revision=-1,box,metal,frame,pose,styled='';
    function restyle(){
        const id=garageGateStyles[earth.family?.gateStyle]?earth.family.gateStyle:'steel';
        if(id===styled||!metal)return;
        styled=id;
        const look=garageGateStyles[id];
        if(look==='oak'){
            // Дуб — та же фактура Poly Haven, что у дубовых дверей (furniture/tex).
            const load=(f,srgb)=>{const t=new THREE.TextureLoader().load('furniture/tex/oak_veneer_01_'+f+'.jpg');
                t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(2,.25);if(srgb)t.colorSpace=THREE.SRGBColorSpace;return t;};
            metal.map=load('Diffuse',1);metal.normalMap=load('nor_gl');metal.color.setHex(0xffffff);metal.metalness=0;metal.roughness=.62;
        }else{
            metal.map=metal.normalMap=null;metal.color.setHex(look[0]);metal.metalness=look[1];metal.roughness=look[2];
        }
        metal.needsUpdate=true;
    }
    function make(x,z,width,h,y){
        if(!box){
            box=new THREE.BoxGeometry();
            metal=new THREE.MeshStandardMaterial({color:0x80909a,metalness:.32,roughness:.48});
            frame=new THREE.MeshStandardMaterial({color:0x283840,metalness:.45,roughness:.4});
            pose=new THREE.Object3D();
            restyle();
        }
        const count=Math.ceil(h/.21),step=h/count;
        const root=new THREE.Group(),panels=new THREE.InstancedMesh(box,metal,count);
        root.position.set(x,y,z);scene.add(root);root.add(panels);
        panels.castShadow=panels.receiveShadow=true;
        function trim(w,b,d,u,v){
            const part=new THREE.Mesh(box,frame);
            part.scale.set(w,b,d);part.position.set(u,v,0);root.add(part);return part;
        }
        for(const side of [-1,1])trim(.065,h,.15,side*(width-.065)/2,h/2);
        // Fascia covers the curved return above the last vertical section.
        trim(width,.32,.19,0,h-.09);
        const seal=trim(width-.08,.045,.095,0,.02);
        // Ручка на нижней секции, снаружи.
        const handle=trim(.34,.045,.06,0,.36);
        function move(obj,s){
            const [v,d,a]=garageTrack(s,h);
            obj.position.set(0,v,d);obj.rotation.x=a;
        }
        return {x,z,width,root,lift:0,hold:0,drawn:-1,update(){
            if(this.drawn===this.lift)return;
            this.drawn=this.lift;
            const offset=(h+.24)*this.lift*this.lift*(3-2*this.lift);
            move(seal,offset+.022);
            move(handle,offset+.36);handle.translateZ(.06);
            pose.scale.set(width-.08,step-.005,.07);
            for(let i=0;i<count;i++){
                move(pose,offset+(i+.5)*step);pose.updateMatrix();panels.setMatrixAt(i,pose.matrix);
            }
            panels.instanceMatrix.needsUpdate=true;
            panels.boundingSphere=null;
        },dispose(){scene.remove(root);panels.dispose();}};
    }
    function sync(){
        if(revision===earth.revision)return;
        revision=earth.revision;byWall.clear();
        const live=new Set();
        for(const w of earth.walls.values()){
            if(!w.gate||w.axis!=='x')continue;
            const same=x=>{const n=earth.walls.get(wallKey(x,w.z,'x'));return n?.gate&&n.deck===w.deck&&n.ceiling===w.ceiling;};
            if(same(w.x-1))continue;
            let width=1;
            while(same(w.x+width))width++;
            const id=[w.x,w.z,w.deck,width,w.ceiling].join(',');
            live.add(id);
            if(!gates.has(id))gates.set(id,make(w.x+(width-1)/2,w.z-.5,width,(w.ceiling??wallHeight)-.24,w.deck));
            for(let i=0;i<width;i++)byWall.set(wallKey(w.x+i,w.z,'x'),gates.get(id));
        }
        for(const [id,g] of gates)if(!live.has(id)){g.dispose();gates.delete(id);}
    }
    return {
        update(dt,p,tractor,driving){
            sync();restyle();
            for(const g of gates.values()){
                garageMotor(g,dt,p,tractor,driving);
                g.update();
            }
        },
        open:w=>byWall.get(wallKey(w.x,w.z,w.axis))?.lift===1
    };
}
