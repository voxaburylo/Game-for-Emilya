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
                floor.cellar=!!earth.underground&&[...floor.cells].every(earth.underground);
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
    // Погреб во дворе — тоже «нижний этаж», но показываем сначала то, что стоит на земле: иначе дом,
    // гараж и терраса рядом с погребом пропадали с экрана (31.12.2026).
    const mainFloor=floors=>floors.find(f=>!f.cellar)||floors[0];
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
        const key=(earth.landRevision??earth.revision)+'/'+earth.walls.size+'/'+earth.landscape.size;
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
        return standing?.home===current.home?standing:mainFloor(current.floors);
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
                if(distance<best){best=distance;yard=mainFloor(f.floors);}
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

// Shape of a roof (31.12.2026). Every rectangle of the house carries its own simple roof (two or
// four slopes), and the house roof is the upper surface of all of them together. The parts that
// lie under a neighbour are cut off exactly, so joined wings meet in clean valleys: nothing pokes
// through, and there are far fewer triangles than in the old half-metre grid.
// Slopes are planes y = base + pitch*(D - d·p), where d is the downhill side.
// Pure numbers without THREE: points are [x,y,z]. See tests/roof-shape.test.js.
function roofShape(cells,{gable=false,pitch=.85,overhang=.5,base=0}={}){
    const E=1e-5,inside=new Set(cells.map(c=>c.x+','+c.z)),has=(x,z)=>inside.has(x+','+z);
    // All largest rectangles that fit into the house.
    function largest(){
        const out=new Map(),clear=(x0,x1,z0,z1)=>{for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++)if(!has(x,z))return false;return true;};
        for(const c of cells){
            if(has(c.x,c.z-1))continue;   // the top row of a largest rectangle touches the outline somewhere
            let a=c.x,b=c.x;while(has(a-1,c.z))a--;while(has(b+1,c.z))b++;
            // go down from this cell, narrowing the strip whenever the outline does
            for(let z=c.z;has(c.x,z);z++){
                let l=c.x,r=c.x;while(l>a&&has(l-1,z))l--;while(r<b&&has(r+1,z))r++;a=l;b=r;
                if(clear(a,b,z+1,z+1)||clear(a-1,a-1,c.z,z)||clear(b+1,b+1,c.z,z))continue;
                out.set([a,b,c.z,z].join(),{x0:a,x1:b,z0:c.z,z1:z});
            }
        }
        return [...out.values()];
    }
    const short=r=>Math.min(r.x1-r.x0,r.z1-r.z0),area=r=>(r.x1-r.x0+1)*(r.z1-r.z0+1);
    let rects=largest().sort((a,b)=>short(b)-short(a)||area(b)-area(a)||a.x0-b.x0||a.z0-b.z0);
    if(gable){
        // Two slopes: the widest wings first, and only those that cover something new.
        const left=new Set(inside);
        rects=rects.filter(r=>{let fresh=false;for(let x=r.x0;x<=r.x1;x++)for(let z=r.z0;z<=r.z1;z++)fresh=left.delete(x+','+z)||fresh;return fresh;});
    }
    const prisms=[];
    for(const r of rects){
        const p={x0:r.x0-.5-overhang,x1:r.x1+.5+overhang,z0:r.z0-.5-overhang,z1:r.z1+.5+overhang,ends:[],r};
        const slope=(dx,dz)=>({dx,dz,D:dx>0?p.x1:dx<0?-p.x0:dz>0?p.z1:-p.z0});
        if(!gable)p.slopes=[slope(1,0),slope(-1,0),slope(0,1),slope(0,-1)];
        else{
            const alongX=p.alongX=r.x1-r.x0>=r.z1-r.z0;
            p.slopes=alongX?[slope(0,1),slope(0,-1)]:[slope(1,0),slope(-1,0)];
            // A wing that reaches across a bigger one ends at its ridge instead of showing a
            // second little gable on the far wall.
            const [u0,u1,v0,v1]=alongX?['x0','x1','z0','z1']:['z0','z1','x0','x1'];
            const free={[u0]:true,[u1]:true};
            for(const q of prisms){
                if(q.alongX===alongX||q[v0]>p[v0]+E||q[v1]<p[v1]-E)continue;
                const mid=(q[u0]+q[u1])/2;
                if(free[u0]&&Math.abs(q[u0]-p[u0])<E&&p[u1]>q[u1]+E){p[u0]=mid;free[u0]=false;}
                else if(free[u1]&&Math.abs(q[u1]-p[u1])<E&&p[u0]<q[u0]-E){p[u1]=mid;free[u1]=false;}
            }
            for(const [side,s] of [[u0,-1],[u1,1]])if(free[side])p.ends.push({dx:alongX?s:0,dz:alongX?0:s,at:p[side]-s*overhang});
        }
        prisms.push(p);
    }
    const plane=(s,x,z)=>base+pitch*(s.D-s.dx*x-s.dz*z);
    function height(x,z){
        let top=-Infinity;
        for(const p of prisms){
            if(x<p.x0-E||x>p.x1+E||z<p.z0-E||z>p.z1+E)continue;
            let y=Infinity;for(const s of p.slopes)y=Math.min(y,plane(s,x,z));
            top=Math.max(top,y);
        }
        return top;
    }
    // Everything under a prism satisfies all of these (value >= 0).
    const bounds=p=>[q=>q[0]-p.x0,q=>p.x1-q[0],q=>q[2]-p.z0,q=>p.z1-q[2],...p.slopes.map(s=>Object.assign(q=>plane(s,q[0],q[2])-q[1],{slope:true}))];
    const walls=prisms.map(bounds);
    // Cut a convex polygon (or a segment) in two along f=0.
    function split(points,f){
        const d=points.map(f),closed=points.length>2,plus=[],minus=[];
        for(let i=0;i<points.length;i++){
            const a=points[i],da=d[i];
            if(da>=-E)plus.push(a);if(da<=E)minus.push(a);
            if(!closed&&i)break;
            const j=(i+1)%points.length,b=points[j],db=d[j];
            if(da>E&&db<-E||da<-E&&db>E){const t=da/(da-db),m=a.map((v,k)=>v+(b[k]-v)*t);plus.push(m);minus.push(m);}
        }
        const least=closed?3:2;
        return [d.some(v=>v>E)&&plus.length>=least?plus:null,d.some(v=>v<-E)&&minus.length>=least?minus:null];
    }
    const same=(e,w)=>e.dx===w.dx&&e.dz===w.dz&&Math.abs(e.at-w.at)<E;
    // The parts of a piece of roof i that no other prism covers.
    function visible(i,points,wall=null){
        let pieces=[points];
        for(let j=0;j<prisms.length&&pieces.length;j++){
            if(j===i)continue;
            // a neighbour whose own wall ends here only hangs its eave over this one
            if(wall&&(wall.dx>0?prisms[j].x1:wall.dx<0?-prisms[j].x0:wall.dz>0?prisms[j].z1:-prisms[j].z0)<(wall.dx+wall.dz)*wall.at+overhang+E&&
                !prisms[j].ends.some(e=>same(e,wall)))continue;
            const next=[];
            for(let rest of pieces){
                let meet=rest;for(const f of walls[j]){const [plus,minus]=split(meet,f);if(minus)meet=plus;if(!meet)break;}
                if(!meet){next.push(rest);continue;}   // never meets the neighbour: stays whole
                // two gables standing in one wall: the first of them covers the common part
                let shared=!!wall&&prisms[j].ends.some(e=>same(e,wall));const out=[];
                for(const f of walls[j]){
                    const [plus,minus]=split(rest,f);
                    if(!plus&&!minus){shared||=!!f.slope;continue;}   // lies in this very plane
                    if(minus)out.push(minus);
                    rest=plus;if(!rest)break;
                }
                // the same piece of the same plane belongs to the first of the two
                if(rest&&shared&&j>i)next.push(rest,...out);
                else next.push(...out);
            }
            pieces=next;
        }
        return pieces;
    }
    const slopes=[],edges=[],gables=[];
    prisms.forEach((p,i)=>{
        const at=(s,x,z)=>[x,plane(s,x,z),z];
        const {x0,x1,z0,z1}=p,rect=[[x0,0,z0],[x0,0,z1],[x1,0,z1],[x1,0,z0]];
        for(const s of p.slopes){
            let poly=rect;
            for(const o of p.slopes)if(o!==s&&poly)poly=split(poly,q=>plane(o,q[0],q[2])-plane(s,q[0],q[2]))[0];
            if(!poly)continue;
            poly=poly.map(q=>at(s,q[0],q[2]));
            for(const points of visible(i,poly))slopes.push({slope:s,points});
            // eave: the low edge
            const eave=s.dx?[[s.dx*s.D,base,z0],[s.dx*s.D,base,z1]]:[[x0,base,s.dz*s.D],[x1,base,s.dz*s.D]];
            for(const [a,b] of visible(i,eave))edges.push({kind:'eave',dx:s.dx,dz:s.dz,D:s.D,a,b});
            // verges: the sloping edges over a gable
            for(const e of p.ends){
                const u=e.at+(e.dx+e.dz)*overhang;
                const line=(s.dx?[[s.dx*s.D,u],[(x0+x1)/2,u]]:[[u,s.dz*s.D],[u,(z0+z1)/2]]).map(([x,z])=>at(s,x,z));
                for(const [a,b] of visible(i,line))edges.push({kind:'verge',dx:e.dx,dz:e.dz,a,b});
            }
        }
        for(const e of p.ends){
            // The wall above the wall: from the top of the storey up to the tiles.
            const low=base+pitch*overhang,a=e.dx?z0+overhang:x0+overhang,b=e.dx?z1-overhang:x1-overhang,m=(a+b)/2;
            const poly=[[a,low-.1],[b,low-.1],[b,low],[m,low+(m-a)*pitch],[a,low]].map(([v,y])=>e.dx?[e.at,y,v]:[v,y,e.at]);
            for(const points of visible(i,poly,e))gables.push({dx:e.dx,dz:e.dz,at:e.at,points});
        }
    });
    // One eave per straight run.
    const eaves=[],along=e=>e.dx?2:0;
    for(const e of edges.filter(e=>e.kind==='eave')){
        const k=along(e);if(e.a[k]>e.b[k])[e.a,e.b]=[e.b,e.a];
        eaves.push(e);
    }
    eaves.sort((p,q)=>p.dx-q.dx||p.dz-q.dz||p.D-q.D||p.a[along(p)]-q.a[along(q)]);
    for(let i=eaves.length-1;i>0;i--){
        const p=eaves[i-1],q=eaves[i],k=along(p);
        if(p.dx===q.dx&&p.dz===q.dz&&Math.abs(p.D-q.D)<E&&q.a[k]<=p.b[k]+1e-3){if(q.b[k]>p.b[k])p.b=q.b;eaves.splice(i,1);}
    }
    // Corners: 1 — the next eave turns away (outer corner), -1 — it comes towards us (inner), 0 — a gable end.
    for(const e of eaves){
        const k=along(e),turn=(p,s)=>{
            for(const o of eaves){
                if(o===e||along(o)===k)continue;
                if([o.a,o.b].some(q=>Math.hypot(q[0]-p[0],q[2]-p[2])<1e-3))return (k?o.dz:o.dx)*s;
            }
            return 0;
        };
        e.turnA=turn(e.a,-1);e.turnB=turn(e.b,1);
    }
    // Ridges, hips and valleys: walk along every line where two planes cross and keep what is really on top.
    const unique=new Map();for(const p of prisms)for(const s of p.slopes)unique.set([s.dx,s.dz,s.D.toFixed(3)].join(),s);
    const planes=[...unique.values()],folds=[];
    for(let i=0;i<planes.length;i++)for(let j=i+1;j<planes.length;j++){
        const s=planes[i],o=planes[j],nx=s.dx-o.dx,nz=s.dz-o.dz,n2=nx*nx+nz*nz;
        if(!n2)continue;
        const c=(s.D-o.D)/n2,px=nx*c,pz=nz*c,len=Math.sqrt(n2),tx=-nz/len,tz=nx/len;
        const cuts=[],cut=(a,b,d)=>{const k=a*tx+b*tz;if(Math.abs(k)>E)cuts.push((d-a*px-b*pz)/k);};
        for(const p of prisms){cut(1,0,p.x0);cut(1,0,p.x1);cut(0,1,p.z0);cut(0,1,p.z1);}
        for(const q of planes)cut(q.dx-s.dx,q.dz-s.dz,q.D-s.D);
        cuts.sort((a,b)=>a-b);
        let open=null;
        const close=()=>{if(open&&open.t1-open.t0>.02){const at=t=>{const x=px+tx*t,z=pz+tz*t;return [x,plane(s,x,z),z];};folds.push({kind:open.kind,a:at(open.t0),b:at(open.t1),planes:[s,o]});}open=null;};
        for(let k=1;k<cuts.length;k++){
            const t0=cuts[k-1],t1=cuts[k];if(t1-t0<1e-4)continue;
            const t=(t0+t1)/2,x=px+tx*t,z=pz+tz*t,y=plane(s,x,z),d=Math.min(.02,(t1-t0)/4),ux=nx/len*d,uz=nz/len*d;
            let kind=null;
            if(Math.abs(height(x,z)-y)<1e-4){
                const p=height(x+ux,z+uz),m=height(x-ux,z-uz),near=(v,sx,sz,w)=>Math.abs(v-plane(w,sx,sz))<1e-4;
                const swap=near(p,x+ux,z+uz,s)&&near(m,x-ux,z-uz,o)||near(p,x+ux,z+uz,o)&&near(m,x-ux,z-uz,s);
                if(swap&&Math.abs(p+m-2*y)>1e-4)kind=p+m<2*y?'ridge':'valley';
            }
            if(open&&(open.kind!==kind||t0-open.t1>1e-3))close();
            if(kind){if(open)open.t1=t1;else open={kind,t0,t1};}
        }
        close();
    }
    return {slopes,eaves,verges:edges.filter(e=>e.kind==='verge'),gables,folds,height,prisms};
}

function createRoofs(THREE,scene,earth,env={}){
    const group=new THREE.Group();group.name='roofs';scene.add(group);
    // Drawings have no collisions, shadows or picking surfaces.
    const drafts=new THREE.Group();drafts.name='blueprints';scene.add(drafts);
    let cube,glass,wire,edges,lastPlans=[],draftRevision=-1;
    function renderDrafts(){
        if(!earth.projects||draftRevision===(earth.landRevision??earth.revision))return;
        draftRevision=(earth.landRevision??earth.revision);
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
    const colors={red:['Красная',0xb0563a,'clay',0xe2ecf4,0x7d4636],brown:['Коричневая',0x7a5038,'clay',0x9c7c6c,0x6a4834],sand:['Песочная',0xc7a878,'clay',0xffe6bf,0xb98e62],
        graphite:['Графит',0x4a4d52,'slate',0xffffff,0x55585d],green:['Зелёная',0x4f6b45,'slate',0xb0c6ac,0x4c6844],blue:['Синяя',0x3f5a78,'slate',0xacbfdc,0x3f5a78],
        // 17.12.2026: more real roofs from Poly Haven, shown as photo swatches
        flatClay:['Плоская черепица',0xa4553a,'clay_roof_tiles_03',0xffffff,0x8e4630],wave:['Черепица волной',0xa86a4e,'roof_09',0xffffff,0x8f5a44],
        slates:['Сланец',0x6c7075,'roof_slates_03',0xffffff,0x5a5e63],shingle:['Гибкая черепица',0x3e4146,'grey_roof_01',0xffffff,0x3a3d42],
        sheet:['Профнастил',0x7a2a20,'box_profile_metal_sheet',0xffffff,0x6e261d],tin:['Жесть',0xa9b2b4,'corrugated_iron',0xffffff,0x9aa3a5],
        shakes:['Деревянная дранка',0x8f8270,'roof_slates_02',0xffffff,0x6e6456],reed:['Камыш',0xa89270,'reed_roof_04',0xffffff,0x8a7656]};
    // tile sets: picture, metres per repeat, the patch of the picture on one ridge tile, and what covers
    // the ridges: round tiles, flat bent pieces ('flap'), a metal strip or a roll of reed
    const kinds={clay:['clay_roof_tiles_02',2.5,.09,.16,'round',.68],slate:['grey_roof_tiles_02',1.5,.15,.1,'flap'],
        clay_roof_tiles_03:['clay_roof_tiles_03',2.6,.1,.16,'round',.8],roof_09:['roof_09',3,.06,.1,'round'],roof_slates_03:['roof_slates_03',3,.08,.06,'flap'],
        grey_roof_01:['grey_roof_01',8,.06,.03,'flap'],box_profile_metal_sheet:['box_profile_metal_sheet',2,.12,.2,'metal'],corrugated_iron:['corrugated_iron',1.12,.2,.3,'metal'],
        roof_slates_02:['roof_slates_02',3,.08,.06,'flap'],reed_roof_04:['reed_roof_04',2.5,.1,.16,'roll']};
    let style='hip',color='red';
    try{const s=JSON.parse(localStorage.getItem('riverside.walk.roofStyle')||'{}');if(styles[s.style])style=s.style;if(colors[s.color])color=s.color;}catch{}
    const loader=new THREE.TextureLoader(),sets={};
    function tileSet(name,size){
        const set={ready:false};let left=3;
        const load=(file,srgb)=>{const t=loader.load('roof/'+name+'_'+file+'.jpg',()=>{if(!--left){set.ready=true;paintRoof();}});
            t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1/size,1/size);t.anisotropy=typeof decorDetail==='function'?decorDetail().anisotropy:8;if(srgb)t.colorSpace=THREE.SRGBColorSpace;return t;};
        set.maps={map:load('diff',true),normalMap:load('nor_gl'),roughnessMap:load('rough')};
        return set;
    }
    // A picture that has not arrived is drawn black. Until it comes the roof keeps the previous
    // tiles, or at the very start one even colour (same shader, so nothing compiles twice).
    const dot=(r,g,b,srgb)=>{const t=new THREE.DataTexture(new Uint8Array([r,g,b,255]),1,1);if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;return t;};
    const blank={map:dot(255,255,255,true),normalMap:dot(128,128,255),roughnessMap:dot(255,255,255)};
    function dressIn(m,set,tint,calm,plain){
        if(set.ready){
            if(m.map!==set.maps.map){Object.assign(m,set.maps);m.needsUpdate=true;}
        }else if(m.map&&m.map!==blank.map)return;
        else{Object.assign(m,blank);tint=plain;calm=1;}
        m.color.copy(tint);m.userData.calm.value=calm;
    }
    const textures=()=>{const id=colors[color][2];return sets[id]??=tileSet(kinds[id][0],kinds[id][1]);};
    // Tiles with a past: soft patches of lighter and darker tiles and a little dirt towards the
    // eaves, so that a big slope does not look like one repeated picture.
    function weathered(m){
        const calm=m.userData.calm={value:1};   // how much of the picture's own colour is kept
        m.onBeforeCompile=sh=>{
            sh.uniforms.roofCalm=calm;
            sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
                uniform float roofCalm;
                float roofHash(vec2 p){p=fract(p*vec2(.1031,.1097));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
                float roofNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
                    return mix(mix(roofHash(i),roofHash(i+vec2(1.,0.)),f.x),mix(roofHash(i+vec2(0.,1.)),roofHash(i+vec2(1.,1.)),f.x),f.y);}`)
                .replace('#include <map_fragment>',`#include <map_fragment>
                #ifdef USE_MAP
                float roofAge=roofNoise(vMapUv*vec2(2.3,1.4)+7.)*.62+roofNoise(vMapUv*vec2(7.,3.1)+19.)*.38;
                float roofDirt=(1.-smoothstep(0.,.42,vMapUv.y))*smoothstep(.3,.75,roofAge);
                diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.3,.59,.11))),diffuseColor.rgb,roofCalm);
                diffuseColor.rgb*=(.84+.3*roofAge)*mix(vec3(1.),vec3(.7,.71,.64),roofDirt);
                #endif`);
        };
        m.customProgramCacheKey=()=>'roof-age';
        return m;
    }
    const tiles=weathered(new THREE.MeshStandardMaterial({roughness:1,side:THREE.DoubleSide}));
    const felt=weathered(new THREE.MeshStandardMaterial({roughness:1}));
    tiles.normalScale.set(1.4,1.4);
    // Boards, gutters, pipes and flashing of one house are a single mesh coloured by vertex.
    const trim=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.62,side:THREE.DoubleSide});
    const gable=new THREE.MeshStandardMaterial({color:0xe8e2d4,roughness:.9});
    for(const m of [tiles,felt])globalThis.WorldWeather?.patchSurface?.(m);
    function paintRoof(){
        const [,swatch,,tint]=colors[color];
        const plain=new THREE.Color(swatch);
        if(style==='flat'){
            // the felt keeps only a hint of the chosen colour, the metal coping shows it in full
            dressIn(felt,sets.bitumen??=tileSet('bitumen',3.4),new THREE.Color(0xffffff).lerp(plain,.1).multiplyScalar(2.3),1,new THREE.Color(0x4c4844));
        }else dressIn(tiles,textures(),new THREE.Color(tint),kinds[colors[color][2]][5]??1,plain);
    }
    const V=(x,y,z)=>new THREE.Vector3(x,y,z);
    // Collects quads; every face is turned to look along the given direction.
    function builder(coloured){
        const pos=[],nor=[],uv=[],col=[],tint=new THREE.Color();
        const e1=V(),e2=V(),n=V();
        function face(points,out,uvs,hex=0xffffff,shades=null){
            e1.set(...points[1]).sub(n.set(...points[0]));e2.set(...points[2]).sub(n);
            n.crossVectors(e1,e2);
            if(n.lengthSq()<1e-12&&points[3]){e1.set(...points[2]).sub(e2.set(...points[0]));n.set(...points[3]).sub(e2);n.crossVectors(e1,n);}
            if(n.lengthSq()<1e-12)return;
            n.normalize();
            const order=points.map((_,i)=>i);if(n.dot(out)<0){n.negate();order.reverse();}
            tint.setHex(hex);
            for(let i=1;i<order.length-1;i++)for(const k of [order[0],order[i],order[i+1]]){
                pos.push(...points[k]);nor.push(n.x,n.y,n.z);uv.push(...(uvs?uvs[k]:[0,0]));const s=shades?shades[k]:1;col.push(tint.r*s,tint.g*s,tint.b*s);
            }
        }
        // smooth: a normal for every corner of the quad a,b,c,d
        function round(points,normals,uvs,hex=0xffffff){
            tint.setHex(hex);
            for(const k of [0,1,2,0,2,3]){pos.push(...points[k]);const v=normals[k];nor.push(v.x,v.y,v.z);uv.push(...(uvs?uvs[k]:[0,0]));col.push(tint.r,tint.g,tint.b);}
        }
        function mesh(material){
            if(!pos.length)return null;
            const g=new THREE.BufferGeometry();
            g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
            if(coloured)g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));else g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
            const m=new THREE.Mesh(g,material);m.receiveShadow=true;return m;
        }
        return {face,round,mesh};
    }
    // A profile [[outwards, up],...] drawn along an eave; at the corners it is mitred with the next one.
    function sweep(b,e,profile,hex,uvAt=null,closed=false){
        const k=e.dx?2:0,n=V(e.dx,0,e.dz);
        const at=([o,h],p,s,turn)=>{const q=[p[0]+e.dx*o,p[1]+h,p[2]+e.dz*o];q[k]+=s*turn*o;return q;};
        for(let i=0;i<profile.length-1;i++){
            const p=profile[i],q=profile[i+1],a=at(p,e.a,-1,e.turnA),c=at(p,e.b,1,e.turnB),d=at(q,e.b,1,e.turnB),f=at(q,e.a,-1,e.turnA);
            const out=V(n.x*(p[1]-q[1]),q[0]-p[0],n.z*(p[1]-q[1]));   // left of the direction of the profile
            b.face([a,c,d,f],out,uvAt&&[uvAt(a,p),uvAt(c,p),uvAt(d,q),uvAt(f,q)],hex);
        }
        if(closed)for(const [p,turn,s] of [[e.a,e.turnA,-1],[e.b,e.turnB,1]])if(!turn)b.face(profile.slice(1).map(q=>at(q,p,s,0)),V(k?0:s,0,k?s:0),null,hex);
    }
    // A round pipe through the given points, which bend in one upright plane; u is square to it.
    function pipe(b,points,r,hex,u){
        const p=points.map(q=>V(...q)),side=6;
        const rings=p.map((q,i)=>{
            const d=V();if(i)d.add(q.clone().sub(p[i-1]).normalize());if(i<p.length-1)d.add(p[i+1].clone().sub(q).normalize());d.normalize();
            const w=V().crossVectors(d,u);
            return Array.from({length:side},(_,s)=>{const a=s/side*Math.PI*2,m=u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w,Math.sin(a));return [q.clone().addScaledVector(m,r).toArray(),m];});
        });
        for(let i=1;i<rings.length;i++)for(let s=0;s<side;s++){
            const t=(s+1)%side,a=rings[i-1][s],c=rings[i-1][t],d=rings[i][t],e=rings[i][s];
            b.round([a[0],c[0],d[0],e[0]],[a[1],c[1],d[1],e[1]],null,hex);
        }
    }
    // Wall above the storey (a gable or a parapet) in the finish of the wall it stands on.
    function wallAbove(faces,cells,dx,dz,at,points,deck){
        const k=dx?2:0,vs=points.map(p=>p[k]),out=V(dx,0,dz);
        const cut=(poly,limit,s)=>{   // keep the part with s*(v-limit)>=0
            const res=[];
            for(let i=0;i<poly.length;i++){
                const a=poly[i],b=poly[(i+1)%poly.length],da=s*(a[k]-limit),db=s*(b[k]-limit);
                if(da>=0)res.push(a);if(da*db<0){const t=da/(da-db);res.push(a.map((v,i)=>v+(b[i]-v)*t));}
            }
            return res.length>2?res:null;
        };
        let last=null;
        const faceAt=v=>{
            const cx=dx?Math.round(at-dx*.5):v,cz=dx?v:Math.round(at-dz*.5);
            const w=earth.walls.get(dx?wallKey(cx+(dx>0?1:0),cz,'z'):wallKey(cx,cz+(dz>0?1:0),'x'));
            return w&&env.wallFace?.(w,dx+dz>0?'+':'-')||null;
        };
        const runs=[];
        for(let v=Math.round(Math.min(...vs)+.01);v<=Math.round(Math.max(...vs)-.01);v++){
            const f=faceAt(v)||last;last=f;
            const r=runs[runs.length-1];
            if(r&&r.f?.material===f?.material&&r.f?.tint===f?.tint)r.b=v+.5;else runs.push({f,a:v-.5,b:v+.5});
        }
        const first=runs.find(r=>r.f)?.f;
        runs.forEach((r,i)=>{
            const f=r.f||first,material=f?.material||gable,scale=f?.scale||1;
            let poly=points;
            if(i)poly=cut(poly,r.a,1);if(poly&&i<runs.length-1)poly=cut(poly,r.b,-1);
            if(!poly)return;
            if(!faces.has(material))faces.set(material,wallBuilder());
            // the wall is a little darker right under the roof: start from that tone and let it fade upwards
            const top=f?.top??1,shades=poly.map(p=>top+((f?.wide?.965:1)-top)*Math.min(1,Math.max(0,p[1]-deck-wallHeight)/.3));
            faces.get(material).face(poly,out,poly.map(p=>[f?.wide?.(p[0],p[2])??p[k]*scale,(p[1]-deck)*scale]),f?.tint??0xffffff,shades);
        });
    }
    function wallBuilder(){const b=builder(false),c=builder(true);   // walls need both a picture and a tint
        return {face(p,o,u,h,s){b.face(p,o,u,h);c.face(p,o,null,h,s);},mesh(m){const a=b.mesh(m),t=c.mesh(m);if(a&&t){a.geometry.setAttribute('color',t.geometry.attributes.color);}return a;}};}
    const slant=Math.hypot(1,pitch);   // metres along the slope per metre across
    // Colours of the details follow the roof: warm roofs get brown gutters, cold ones graphite.
    const warm=new Set(['clay','clay_roof_tiles_03','roof_09','roof_slates_02','reed_roof_04']);
    function slopedRoof(house,kind){
        const g=new THREE.Group(),id=colors[color][2],[,size,rx,ry,ridge]=kinds[id],capColor=colors[color][4];
        const reed=ridge==='roll',thick=reed?.26:.13,lip=reed?.24:.035;
        const deck=house[0].deck,base=deck+wallHeight+lift-overhang*pitch;
        const shape=roofShape(house,{gable:kind==='gable',pitch,overhang,base});
        const t=builder(false),d=builder(true),faces=new Map(),up=V(0,1,0),down=V(0,-1,0);
        const gutter=warm.has(id)?0x4c382e:0x4d5257,wood=0xc9b595,board=0xf0ebe0;
        const uvOf=(s,p)=>[s.dx?p[2]:p[0],(s.D-s.dx*p[0]-s.dz*p[2])*slant];
        for(const {slope:s,points} of shape.slopes){
            t.face(points,up,points.map(p=>uvOf(s,p)));
            d.face(points.map(p=>[p[0],p[1]-thick,p[2]]),down,null,wood);
        }
        // the front of the lowest row of tiles
        const lipUv=(p,k,h)=>[p[k],size*2+(reed?1.2:.02)+h];
        for(const e of shape.eaves){
            sweep(t,e,[[0,0],[0,-lip]],0,(p,[,h])=>lipUv(p,e.dx?2:0,h));
            if(reed)continue;
            sweep(d,e,[[-.03,-.05],[-.03,-thick-.05],[-.07,-thick-.05]],board);
            // half-round gutter hanging in front of the fascia
            const r=.062,arc=[];for(let i=0;i<=5;i++){const a=Math.PI*i/5;arc.push([.036+r*Math.cos(a),-.045-r*Math.sin(a)]);}
            sweep(d,e,[[.036+r+.012,-.04],...arc],gutter,null,true);
        }
        for(const {dx,dz,a,b} of shape.verges){
            const out=V(dx,0,dz),strip=(b0,o0,h0,o1,h1,dir,hex)=>b0.face([[a,o0,h0],[b,o0,h0],[b,o1,h1],[a,o1,h1]].map(([p,o,h])=>[p[0]+dx*o,p[1]+h,p[2]+dz*o]),dir,
                b0===t?[[a,h0],[b,h0],[b,h1],[a,h1]].map(([p,h])=>[(dx?p[2]:p[0])*slant,size*2+(reed?1.2:.02)+h]):null,hex);
            strip(t,0,.004,0,-lip,out);
            if(reed)continue;
            strip(d,-.025,-.05,-.025,-thick-.07,out,board);strip(d,-.025,-thick-.07,-.065,-thick-.07,down,board);strip(d,-.065,-thick-.07,-.065,-thick,out.clone().negate(),board);
        }
        for(const f of shape.folds){
            const a=V(...f.a),b=V(...f.b),dir=b.clone().sub(a),len=dir.length();dir.normalize();
            // the two slopes seen from the line: down for a ridge, up for a valley
            const flaps=f.planes.map(s=>{const n=V(s.dx*pitch,1,s.dz*pitch).normalize(),w=V().crossVectors(dir,n).normalize();
                const drop=-(s.dx*w.x+s.dz*w.z);if((f.kind==='ridge')===(drop>0))w.negate();return {n,w};});
            const flat=(to,width,rise,hex,uvs)=>{for(const {n,w} of flaps){
                const p=[a,b,b,a].map((q,i)=>q.clone().addScaledVector(up,rise).addScaledVector(w,i>1?width:0).addScaledVector(n,i>1?-rise*.6:0).toArray());
                to.face(p,n,uvs,hex);}};
            if(f.kind==='valley'){if(!reed)flat(d,.075,.022,gutter);continue;}
            if(ridge==='metal'){flat(d,.17,.035,capColor);continue;}
            // One ridge tile after another, each a little wider at its lower end and lying over the
            // next; bent flat pieces for slate and shingles, a long round roll for reed.
            const side=V().crossVectors(dir,up).normalize(),arch=V().crossVectors(side,dir).normalize();
            const n=reed?1:Math.max(1,Math.round(len/(ridge==='flap'?.28:.33))),step=len/n,flap=ridge==='flap';
            for(let i=0;i<n;i++){
                const s0=i*step,s1=(i+1)*step+(reed||i===n-1?0:.05);
                if(flap){for(const {n:nn,w} of flaps){
                    const q=(s,o,h)=>a.clone().addScaledVector(dir,s).addScaledVector(w,o).addScaledVector(nn,h).addScaledVector(up,.01).toArray();
                    const u=i*.37,uv=[[u,size],[u+step*.9,size],[u+step*.9,size+ry*size],[u,size+ry*size]];
                    t.face([q(s0,0,.016),q(s1,0,.03),q(s1,.13,.022),q(s0,.13,.008)],nn,uv);
                    t.face([q(s1,0,.03),q(s1,.13,.022),q(s1,.13,.002),q(s1,0,.002)],dir,uv);
                }continue;}
                const [r0,r1]=reed?[.17,.17]:[.093,.11],seg=reed?8:6,lift0=reed?-.03:.02,ring=[];
                for(let k=0;k<=seg;k++){const x=-.6+(Math.PI+1.2)*k/seg,m=side.clone().multiplyScalar(Math.cos(x)).addScaledVector(arch,Math.sin(x));
                    ring.push([[s0,r0],[s1,r1]].map(([s,r])=>a.clone().addScaledVector(dir,s).addScaledVector(arch,lift0).addScaledVector(m,r).toArray()).concat([m]));}
                for(let k=0;k<seg;k++){const p=ring[k],q=ring[k+1],u0=(reed?.8:rx)*size*k/seg,u1=(reed?.8:rx)*size*(k+1)/seg,v0=size,v1=size+(reed?len:ry*size);
                    t.round([p[0],p[1],q[1],q[0]],[p[2],p[2],q[2],q[2]],[[u0,v0],[u0,v1],[u1,v1],[u1,v0]]);}
            }
        }
        for(const p of shape.gables){
            // the outer face of the wall below
            const o=wallWidth/2,points=p.points.map(q=>[q[0]+p.dx*o,q[1]-.05,q[2]+p.dz*o]);   // the tiles lie over its top edge
            wallAbove(faces,house,p.dx,p.dz,p.at,points,deck);
        }
        if(!reed)for(const e of shape.eaves)downpipe(d,e,deck,gutter);
        const roof=t.mesh(tiles);roof.castShadow=true;g.add(roof);
        const details=d.mesh(trim);if(details)g.add(details);
        for(const [m,b] of faces){const w=b.mesh(m);if(w)g.add(w);}
        return g;
    }
    // Rain pipe at the end of an eave: out of the gutter, back to the wall and down to the ground.
    function downpipe(b,e,deck,hex){
        const k=e.dx?2:0,len=e.b[k]-e.a[k];
        if(len<2.4||e.turnA<0)return;
        // every outer corner has two eaves: only one of them brings the pipe
        if(e.turnA>0&&e.dx)return;
        const v=e.a[k]+overhang-.02,wall=(e.dx?e.a[0]:e.a[2])-(e.dx+e.dz)*overhang,s=e.dx+e.dz;
        const at=(o,y)=>e.dx?[wall+s*o,y,v]:[v,y,wall+s*o];
        const outside=e.dx?earth.foundationAt(Math.round(wall+s*.5),Math.round(v+.5)):earth.foundationAt(Math.round(v+.5),Math.round(wall+s*.5));
        if(outside)return;   // a porch or the next storey stands here
        const foot=Math.max(deck-3,Math.min(deck-.12,(env.ground?.(...(e.dx?[wall+s*.2,v]:[v,wall+s*.2]))??deck-.2)+.16));
        const y=e.a[1],close=wallWidth/2+.055;
        pipe(b,[at(overhang+.036,y-.1),at(overhang+.03,y-.2),at(close,y-.46),at(close,foot+.1),at(close+.13,foot)],.036,hex,V(e.dz,0,e.dx));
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
    // «Плоская»: roofing felt behind a low parapet. The parapet carries on the wall below it and
    // is covered with a metal coping in the chosen colour.
    function flatRoof(house){
        const g=new THREE.Group(),deck=house[0].deck,top=deck+wallHeight,inside=new Set(house.map(c=>c.x+','+c.z)),has=(x,z)=>inside.has(x+','+z);
        const f=builder(false),d=builder(true),faces=new Map(),up=V(0,1,0),floor=top+.14,rim=top+.44,w=wallWidth/2,cap=colors[color][4];
        for(const r of rectangles(house)){
            const q=[[r.x0-.5,floor,r.z0-.5],[r.x0-.5,floor,r.z1+.5],[r.x1+.5,floor,r.z1+.5],[r.x1+.5,floor,r.z0-.5]];
            f.face(q,up,q.map(p=>[p[0],p[2]+40]));
        }
        for(const c of house)for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
            if(has(c.x+dx,c.z+dz))continue;
            const tx=dz?1:0,tz=dx?1:0,same=s=>has(c.x+s*tx,c.z+s*tz)&&!has(c.x+s*tx+dx,c.z+s*tz+dz);
            if(same(-1))continue;   // one run per straight wall
            let n=1;while(has(c.x+n*tx,c.z+n*tz)&&!has(c.x+n*tx+dx,c.z+n*tz+dz))n++;
            const turn=(s,i)=>has(c.x+i*tx+s*tx,c.z+i*tz+s*tz)?-1:1;
            const x=c.x+dx*.5-tx*.5,z=c.z+dz*.5-tz*.5,turnA=turn(-1,0),turnB=turn(1,n-1);
            const e={dx,dz,a:[x,rim,z],b:[x+tx*n,rim,z+tz*n],turnA,turnB};
            sweep(d,e,[[w+.05,-.06],[w+.05,.012],[-w-.05,.03],[-w-.05,-.05]].reverse(),cap);
            sweep(d,e,[[w+.05,-.06],[w,-.06]],cap);
            sweep(d,e,[[-w,-.03],[-w,floor-rim]],0xcfc8ba);
            // outer face
            const k=dx?2:0,q=[[e.a,-turnA*w,0],[e.b,turnB*w,0],[e.b,turnB*w,1],[e.a,-turnA*w,1]].map(([p,o,h])=>{const v=[p[0]+dx*w,h?rim-.03:top-.005,p[2]+dz*w];v[k]+=o;return v;});
            wallAbove(faces,house,dx,dz,dx?x:z,q,deck);
        }
        const slab=f.mesh(felt);slab.castShadow=true;g.add(slab);
        const m=d.mesh(trim);m.castShadow=true;g.add(m);
        for(const [mat,b] of faces){const wall=b.mesh(mat);if(wall){wall.castShadow=true;g.add(wall);}}
        return g;
    }
    const makeRoof=(house,kind)=>kind==='flat'?flatRoof(house):slopedRoof(house,kind);
    let shelters=[];
    const supports=new WeakMap(),covered=new Set();
    let cutHouse=null;
    let signature='',shown=localStorage.getItem('riverside.walk.roof')!=='off';
    // Everything that shapes the roof of one house. Digging, planting or building elsewhere
    // changes the world too, but the roofs of untouched houses stay as they are.
    function houseKey(house){
        const own=new Set(house),out=[style,color];
        for(const c of house){
            out.push(c.x+','+c.z+','+c.deck.toFixed(3)+','+(c.ceiling??''));
            for(const [dx,dz,side] of [[1,0,'+'],[-1,0,'-'],[0,1,'+'],[0,-1,'-']]){
                const n=earth.foundationAt(c.x+dx,c.z+dz);if(own.has(n))continue;
                const w=earth.walls.get(dx?wallKey(c.x+(dx>0?1:0),c.z,'z'):wallKey(c.x,c.z+(dz>0?1:0),'x')),cover=w?.cover?.[side];
                out.push((n?'f':'')+(w?.material||'')+(cover?cover.id+(cover.tint||''):''));
            }
        }
        return out.join('|');
    }
    const drop=roof=>{group.remove(roof);roof.traverse(o=>{if(o.isMesh)o.geometry.dispose();});};
    let built=new Map(),hoodTurn=0;
    function rebuild(){
        paintRoof();
        const cells=closedCells();
        shelters=rectangles(cells);
        for(const r of shelters)r.top=r.deck+(earth.foundationAt(r.x0,r.z0)?.ceiling??wallHeight)+.15;
        covered.clear();for(const cell of cells)covered.add(cell);
        const next=new Map(),hoods=stairHoods(cells),high=new Set(hoods.map(h=>h.c.deck));
        // Над лестницей крыша верхней комнаты идёт дальше, поэтому этажи считаются отдельно.
        const lists=hoods.length?[cells.filter(c=>!high.has(c.deck)),[...cells.filter(c=>high.has(c.deck)),...hoods.flatMap(h=>h.cells)]]:[cells];
        for(const h of hoods){const g=hoodWalls(h);supports.set(g,h.c);next.set('hood '+ ++hoodTurn,g);}
        for(const list of lists)for(const h of houses(list)){
            const key=houseKey(h);
            let roof=built.get(key);
            if(!roof){roof=makeRoof(h,style);roof.position.y=(h[0].ceiling??wallHeight)-wallHeight;}
            supports.set(roof,h[0].base??h[0]);next.set(key,roof);
        }
        for(const [key,roof] of built)if(!next.has(key))drop(roof);
        for(const roof of next.values())if(roof.parent!==group)group.add(roof);
        built=next;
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
        const m=weathered(new THREE.MeshStandardMaterial({...t.maps,color:tint,roughness:1,side:THREE.DoubleSide}));m.normalScale.copy(tiles.normalScale);m.userData.calm.value=kinds[set][5]??1;return m;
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
        if(kind!=='none'){const kept=style;style=kind;paintRoof();g.add(makeRoof(cells,kind));style=kept;}
        g.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true;});
        return g;
    }
    return {
        get shelters(){return shelters;},
        swatch,model,styles:Object.keys(styles),get colors(){return Object.fromEntries(Object.entries(colors).map(([k,v])=>[k,v[0]]));},
        get shown(){return shown;},get ready(){return !!(style==='flat'?sets.bitumen:textures())?.ready;},get any(){return group.children.length>0;},
        coveredAt(x,z){return shown&&covered.has(earth.foundationAt(x,z));},
        // Габарит крыши дома: камера стройки показывает дом вместе с коньком
        boundsFor(home){const box=new THREE.Box3();for(const roof of group.children)if(home.has(supports.get(roof)))box.expandByObject(roof);return box;},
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
            const key=(earth.landRevision??earth.revision)+'/'+earth.walls.size+'/'+earth.landscape.size;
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
        if(revision===(earth.landRevision??earth.revision))return;
        revision=(earth.landRevision??earth.revision);byWall.clear();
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
