'use strict';

// Version 1. World positions in metres; a chunk starts at (32 * index - .5).
// Integer coordinates identify trees independently of who visits a chunk first.
function slideAround(x,z,oldX,oldZ,cx,cz,radius){
    const ox=x-cx,oz=z-cz,d=Math.hypot(ox,oz);
    if(d>=radius-1e-7)return null;
    // At a head-on contact radial projection alone erases every subsequent step.
    // Use the untravelled part of this short step to slide along the rim.
    const dx=x-oldX,dz=z-oldZ,length=Math.hypot(dx,dz);
    let nx=d>1e-6?ox/d:1,nz=d>1e-6?oz/d:0;
    if(length>1e-6){
        const side=nx*dz-nz*dx;
        const arc=Math.min(length,radius-d)*.82/radius*(side< -1e-8?-1:1);
        const c=Math.cos(arc),s=Math.sin(arc);
        [nx,nz]=[c*nx-s*nz,s*nx+c*nz];
    }
    return {x:cx+nx*radius,z:cz+nz*radius};
}

function createFrontier(world){
    const size=32,limit=4096,types=['forest_oak','forest_birch','forest_pine','forest_spruce','wild_rock'];
    // world.heights may cover a larger box than the valley (a district estate, homestead.js):
    // «home» is the valley plus that estate only; the rest of the box is ordinary wild land.
    const west=world.x-.5,north=world.z-.5;
    const V=world.valley||world,vw=V.x-.5,vn=V.z-.5,ve=vw+V.width-1,vs=vn+V.depth-1,E=world.estate||null;
    const home=(x,z)=>x>=vw&&x<=ve&&z>=vn&&z<=vs||!!E&&x>=E.x0-.5&&x<=E.x1+.5&&z>=E.z0-.5&&z<=E.z1+.5;
    // Two corners can belong to different plots with untouched land in between.
    // Skip a whole tile only when a single surveyed rectangle covers it.
    const coversChunk=(x,z)=>x>=vw&&x+size<=ve&&z>=vn&&z+size<=vs||
        !!E&&x>=E.x0-.5&&x+size<=E.x1+.5&&z>=E.z0-.5&&z+size<=E.z1+.5;
    // No trees on the house pads of district plots, whoever lives there (homestead.js).
    const padClear=(x,z)=>typeof estatePadAt==='function'&&estatePadAt(x,z,1);
    const within=(x,z)=>Math.abs(x)<=limit&&Math.abs(z)<=limit;
    const mix=(a,b,t)=>a+(b-a)*t;
    function smooth(a,b,x){const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);}
    // Match the summit lattice and main river of district/wilderness.lua.
    function hash(x,z,n){
        const v=((x*928371+z*52213+x*z*17+n*19391)%65521+65521)%65521;
        return (v*(v+31)+173)%65521;
    }
    // «Грибная гора»: отдельная лесистая гора с мягкими склонами к северу от дома.
    // На склонах под елями растут грибы (mushrooms.js), макушка выше леса — каменистая.
    const mushroomMount={x:-105,z:-222,r:62,top:47};
    function mountLift(x,z){
        const m=mushroomMount,d=Math.hypot(x-m.x,z-m.z)/m.r;
        if(d>=1)return 0;
        const t=1-d*d,rough=1+.05*Math.sin(x*.09+z*.05)+.04*Math.cos(z*.12-x*.07);
        return 8.6+(m.top-8.6)*t*t*rough;
    }
    const summits=[[-42,72,43],[-59,92,47],[32,79,45],[46,105,55],[-37,130,56],[57,47,31],[-85,-82,52],[84,-57,49],[-73,43,38]];
    let lastX,lastZ,peaks=[];
    // One direct-mapped height cache for the 7×7 streaming window plus its
    // border. Keep only numeric samples, never terrain, colliders or meshes.
    // The two arrays use 768 KiB together and are not needed by estate probes.
    // Global grid coordinates distinguish opposite sides of a wrap or teleport.
    let vertexIds,vertexValues;
    function heightVertex(x,z){
        if(home(x,z))return .5+.5*world.heights[Math.round(z-north)*world.width+Math.round(x-west)];
        // All callers sample half-integer lattice points. The raw height
        // outside the surveyed valley is static; edits and bridges use their
        // own layers, and the home lookup above always reads the live survey.
        if(!vertexIds||Math.abs(x)>=8191||Math.abs(z)>=8191)return wildVertex(x,z);
        const i=x+.5,j=z+.5,k=(i&255)+((j&255)<<8),id=(j+8192)*16384+i+8192;
        if(vertexIds[k]===id)return vertexValues[k];
        const y=wildVertex(x,z);
        vertexValues[k]=y;vertexIds[k]=id;
        return y;
    }
    function wildVertex(x,z){
        const cx=Math.floor(x/86),cz=Math.floor(z/86);
        if(cx!==lastX||cz!==lastZ){
            lastX=cx;lastZ=cz;peaks=[];
            for(let j=cz-1;j<=cz+1;j++)for(let i=cx-1;i<=cx+1;i++){
                const px=i*86+16+hash(i,j,2)%54,pz=j*86+15+hash(i,j,5)%54;
                if(Math.abs(px)>80||Math.abs(pz)>125)peaks.push([px,pz,33+hash(i,j,9)%28]);
            }
            for(const p of summits)if(Math.abs(p[0]/86-cx)<2&&Math.abs(p[1]/86-cz)<2)peaks.push(p);
        }
        let h=9+1.7*Math.sin(x*.072+z*.032)+1.5*Math.cos(z*.056-x*.022);
        for(const [px,pz,elevation] of peaks){
            const dx=x-px,dz=z-pz;
            h=Math.max(h,elevation-Math.sqrt(.75*dx*dx+.68*dz*dz+1));
        }
        h=Math.max(h,mountLift(x,z));
        h+=.65*Math.sin(x*.11+z*.047)+.36*Math.cos(z*.131-x*.065);
        const u=z-10;
        const channel=2.3*Math.sin(u*.058)+.9*Math.sin(u*.12)+smooth(24,64,Math.abs(u))*(7*Math.sin(u*.027)+2*Math.sin(u*.063));
        // Repeating tributaries cut side valleys and meet the main channel.
        const side=z-.27*Math.abs(x)-24*Math.sin(x*.014);
        const creek=Math.abs(side-320*Math.round((side-160)/320)-160);
        // Русло и ручьи с пологими берегами (riverBank в river.js); урез воды прежний.
        const keep=bridgeKeep(x,z),steep=keep>0?Math.min(h,1.8+.91*Math.max(0,Math.abs(x-channel)-2.4),2.8+creek*.74):0;
        h=Math.min(h,riverBank(Math.abs(x-channel)-2.4-(riverLevel-1.8)/.91,x,z,.91,riverLevel-1.8),
            riverBank(creek-(riverLevel-2.8)/.74,x,z,.74,riverLevel-2.8));
        if(keep>0)h+=(steep-h)*keep;
        const rimX=Math.max(vw,Math.min(ve,x)),rimZ=Math.max(vn,Math.min(vs,z));
        const gap=Math.hypot(x-rimX,z-rimZ),blend=smooth(0,15,gap);
        const y=mix(.5+.5*world.heights[Math.round(rimZ-north)*world.width+Math.round(rimX-west)],h+.5,blend);
        return typeof cityPlan==='undefined'?y:cityPlan.shape(x,z,y,gap);
    }
    function height(x,z){
        const deck=typeof cityPlan==='undefined'?null:cityPlan.deck(x,z);
        if(deck!==null)return deck;
        const ax=Math.floor(x+.5)-.5,az=Math.floor(z+.5)-.5,u=x-ax,v=z-az;
        const b=heightVertex(ax+1,az),c=heightVertex(ax,az+1);
        if(u+v<=1){const a=heightVertex(ax,az);return a+u*(b-a)+v*(c-a);}
        const d=heightVertex(ax+1,az+1);return d+(1-u)*(c-d)+(1-v)*(b-d);
    }
    // The dense forest («Густой лес») in the lowland west of the mountains: trees every
    // few metres and footpaths through it. The same numbers drive the ground shader.
    const grove={cx:-176,cz:-92,rx:38,rz:42};
    function groveMask(x,z){
        const d=Math.hypot((x-grove.cx)/grove.rx,(z-grove.cz)/grove.rz)+.10*Math.sin(x*.21+z*.13)+.07*Math.sin(z*.31-x*.17);
        return Math.max(1-smooth(.82,1,d),mountForest(x,z));
    }
    // Склоны «Грибной горы» — тоже густой лес (чуть реже, чем бор), до границы леса.
    function mountForest(x,z){
        const m=mushroomMount,d=Math.hypot(x-m.x,z-m.z)/m.r+.06*Math.sin(x*.23+z*.17);
        return .5*(1-smooth(.74,.96,d));
    }
    // Footpaths: x=f(z) or z=f(x), f(u)=c+a1·sin(u·f1+p1)+a2·sin(u·f2+p2). The first one
    // continues the dirt road that comes to «Сосновый бор» from the home street.
    const trails=[
        {along:'x',from:-218,to:-148,c:-90,a1:6,f1:.08,p1:12,a2:2,f2:.19,p2:0},
        {along:'z',from:-138,to:-48,c:-178,a1:6,f1:.07,p1:1,a2:3,f2:.17,p2:0},
        {along:'x',from:-208,to:-158,c:-112,a1:5,f1:.1,p1:1,a2:0,f2:0,p2:0},
        // Тропа на «Грибную гору»: от площадки у подножия (конец грунтовки) вверх к макушке.
        {along:'x',from:-112,to:-58,c:-202.5,a1:14,f1:.03,p1:2.55,a2:1.5,f2:.17,p2:1}
    ];
    for(const t of trails){
        t.f=u=>t.c+t.a1*Math.sin(u*t.f1+t.p1)+t.a2*Math.sin(u*t.f2+t.p2);
        t.d=u=>t.a1*t.f1*Math.cos(u*t.f1+t.p1)+t.a2*t.f2*Math.cos(u*t.f2+t.p2);
    }
    function trailDistance(x,z){
        let best=Infinity;
        for(const t of trails){
            const u=t.along==='z'?z:x,v=t.along==='z'?x:z;
            if(u<t.from||u>t.to)continue;
            best=Math.min(best,Math.abs(v-t.f(u))/Math.hypot(1,t.d(u)));
        }
        return best;
    }
    const groveKinds=[3,3,2,3,2,0,1,3];
    // Extra trees of the dense forest, on a 3 m lattice inside each 8 m cell.
    function extras(gx,gz,main){
        const list=[];
        if(groveMask(gx*8+4,gz*8+4)<.05)return list;
        if(main===undefined)main=prop(gx,gz);
        for(let j=0;j<3;j++)for(let i=0;i<3;i++){
            const r=hash(gx*3+i,gz*3+j,57),x=gx*8+1+3*i+r%2,z=gz*8+1+3*j+Math.floor(r/5)%2;
            if(main&&Math.abs(main.x-x)<2&&Math.abs(main.z-z)<2)continue;
            const m=groveMask(x,z);
            if(m<.3||(r>>3)%100>=96*m||trailDistance(x,z)<2.4||home(x,z)||padClear(x,z)||!within(x,z)||typeof cityPlan!=='undefined'&&cityPlan.clear(x,z)||typeof litterDumpClear==='function'&&litterDumpClear(x,z,3))continue;
            const y=height(x,z);
            if(y<riverLevel+1.15||y>38)continue;
            if(typeof fishingPierClear==='function'&&fishingPierClear(x,z,y))continue;
            const patch=Math.sin(x*.05+1.3)+Math.cos(z*.043);
            const kind=patch>.9?(r%3===0?1:0):groveKinds[(r>>5)%groveKinds.length];
            list.push({x,z,y,kind,type:types[kind],turn:(r>>9)%4,scale:.8+hash(x,z,43)%36*.01,grove:true});
        }
        return list;
    }
    function prop(gx,gz){
        const r=hash(gx,gz,31),x=gx*8+1+r%6,z=gz*8+1+Math.floor(r/9)%6;
        if(home(x,z)||padClear(x,z)||!within(x,z)||typeof cityPlan!=='undefined'&&cityPlan.clear(x,z)||typeof litterDumpClear==='function'&&litterDumpClear(x,z,3))return null;
        const y=height(x,z),roll=Math.floor(r/19)%100;
        if(y<riverLevel+.12)return null;
        if(typeof fishingPierClear==='function'&&fishingPierClear(x,z,y))return null;
        const dense=groveMask(x,z);
        if(dense>.3&&trailDistance(x,z)<2.4)return null;
        const forest=.5+.26*Math.sin(x*.047+z*.023)+.24*Math.cos(z*.053-x*.011)+dense;
        const tree=y>riverLevel+1.15&&y<37&&roll<24+60*forest;
        if(!tree&&roll%4!==0)return null;
        const kind=tree?(y>20||r%7<3?2+r%2:r%2):4;
        return {x,z,y,kind,type:types[kind],turn:r%4,scale:.87+hash(gx,gz,41)%31*.01};
    }
    function propAt(x,z){
        if(home(x,z)||!within(x,z))return null;
        const gx=Math.floor(x/8),gz=Math.floor(z/8),p=prop(gx,gz);
        if(p&&p.x===x&&p.z===z)return p;
        // Крайний ряд дополнительных деревьев может попасть на границу соседней ячейки.
        return extras(Math.floor((x-1)/8),Math.floor((z-1)/8)).find(e=>e.x===x&&e.z===z)||null;
    }
    function collide(x,z,felled,oldX=x,oldZ=z){
        const gx=Math.floor(x/8),gz=Math.floor(z/8),p=prop(gx,gz);
        const near=p&&!felled.has(p.x+','+p.z)?[p]:[];
        if(groveMask(x,z)>.02)for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)
            for(const e of extras(gx+i,gz+j))if(!felled.has(e.x+','+e.z)&&Math.abs(e.x-x)<1.5&&Math.abs(e.z-z)<1.5)near.push(e);
        for(const t of near){
            const slide=slideAround(x,z,oldX,oldZ,t.x,t.z,(t.kind===4?.62:.34)*t.scale+.28);
            if(slide){x=slide.x;z=slide.z;}
        }
        return {x,z};
    }
    function chunk(cx,cz,work){
        if(!vertexIds){
            vertexIds=new Uint32Array(256*256);
            vertexValues=new Float64Array(vertexIds.length);
        }
        const x=cx*size-.5,z=cz*size-.5,props=[];
        const heights=work?.heights??new Float32Array((size+1)**2);
        // Far tiles may yield between rows. Never expose a partial mesh or
        // retain this array after its request leaves the streaming window.
        for(let j=work?.row??0;j<=size;j++){
            for(let i=0;i<=size;i++)heights[j*(size+1)+i]=heightVertex(x+i,z+j);
            if(work&&performance.now()>=work.until){
                work.heights=heights;work.row=j+1;
                return null;
            }
        }
        for(let j=0;j<4;j++)for(let i=0;i<4;i++){const p=prop(cx*4+i,cz*4+j);if(p)props.push(p);props.push(...extras(cx*4+i,cz*4+j,p));}
        return {cx,cz,x,z,heights,props};
    }
    return {id:'riverside-v1',size,limit,within,home,coversChunk,height,mapHeight:(x,z)=>heightVertex(Math.round(x+.5)-.5,Math.round(z+.5)-.5),chunk,prop,extras,propAt,collide,hash,types,grove,mushroomMount,groveMask,trailDistance,trails};
}

// Reprioritize from the current position, including after fast travel. Never keep
// an old queue or rebuild the whole visible window in one frame.
function streamFrontier(field,radius,load,release,budget=Infinity){
    const active=new Map();
    const covered=field.coversChunk??((x,z)=>field.home(x,z)&&field.home(x+field.size,z+field.size));
    let centerX,centerZ,queue=[];
    // A one metre dead band keeps a whole row from churning on a boundary.
    // The retained window still covers the fog range (2×32−1 or 3×32−1).
    function center(pos,previous){
        const offset=pos+.5-previous*field.size;
        if(previous!==undefined&&offset>=-1&&offset<field.size+1)return previous;
        return Math.floor((pos+.5)/field.size);
    }
    function update(x,z){
        const cx=center(x,centerX),cz=center(z,centerZ);
        if(cx!==centerX||cz!==centerZ){
            // Carry over only a partial tile that still belongs to this window.
            const partial=queue[0];
            centerX=cx;centerZ=cz;queue=[];
            for(const [key,c] of active)if(Math.max(Math.abs(cx-c.cx),Math.abs(cz-c.cz))>radius){
                release(c);active.delete(key);
            }
            for(let j=-radius;j<=radius;j++)for(let i=-radius;i<=radius;i++){
                const a=cx+i,b=cz+j,k=a+','+b,s=field.size,ox=a*s-.5,oz=b*s-.5;
                if(active.has(k)||covered(ox,oz))continue;
                // After a teleport near a corner, fill the tiles underfoot first.
                const dx=Math.max(ox-x,x-ox-s,0),dz=Math.max(oz-z,z-oz-s,0);
                queue.push({a,b,k,work:partial?.k===k?partial.work:undefined,d:x>=ox&&x<ox+s&&z>=oz&&z<oz+s?-1:dx*dx+dz*dz});
            }
            queue.sort((a,b)=>a.d-b.d);
        }
        const next=queue[0];
        if(!next)return;
        // Always build the tile underfoot and its immediate neighbours
        // synchronously, including after fast travel. The map stays synchronous.
        const sliced=budget<Infinity&&next.d>=field.size*field.size;
        if(sliced){
            if(!next.work)next.work={};
            next.work.until=performance.now()+budget;
        }
        const c=field.chunk(next.a,next.b,sliced?next.work:undefined);
        if(!c)return;
        queue.shift();load(c);active.set(next.k,c);
    }
    return {active,update,get pending(){return queue.length;}};
}

function frontierTint(h,slope){
    const bank=Math.max(0,Math.min(1,(riverLevel+1.6-h)/1.3));
    const stone=Math.min(1,Math.max(0,(h-23)/14+slope*.34));
    const snow=Math.min(1,Math.max(0,(h-44)/9));
    return [106+38*stone+60*snow+77*bank,139+2*stone+66*snow+24*bank,76+59*stone+78*snow+38*bank];
}

function frontierScene(field,scene,mobile,templates,atlas,groundMat,earth,treeMeshes,treeSlots,waterMat){
    const radius=mobile?2:3,lands=[];
    const shallow=new THREE.Color(riverShallow),deep=new THREE.Color(riverDeep),waterTint=new THREE.Color();
    const place=new THREE.Object3D();
    let playerX=0,playerZ=0;
    function surface(c){
        const n=field.size,stride=n+1,count=stride*stride;
        // Fill the final vertex buffers directly. Only triangle counts vary by tile.
        const pos=new Float32Array(count*3),uv=new Float32Array(count*2),idx=[],wet=[];
        for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
            const k=j*stride+i,y=c.heights[k],x=c.x+i,z=c.z+j;
            pos[k*3]=x;pos[k*3+1]=y;pos[k*3+2]=z;uv[k*2]=x/4;uv[k*2+1]=z/4;
            if(i===n||j===n||field.home(x+.5,z+.5))continue;
            idx.push(k,k+stride,k+1,k+1,k+stride,k+stride+1);
            if(Math.min(y,c.heights[k+1],c.heights[k+stride],c.heights[k+stride+1])<riverLevel+.12){
                wet.push(k,k+stride,k+1,k+1,k+stride,k+stride+1);
            }
        }
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.BufferAttribute(pos,3));
        g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
        g.setIndex(idx);g.computeVertexNormals();
        // Both tiles at a seam must use the same slope, including their corners.
        const normals=g.attributes.normal,normal=new THREE.Vector3();
        // Reuse loaded neighbours when smoothing seams, or round to their
        // exact Float32 precision if that side hasn't streamed in yet.
        const neighbour=(dx,dz)=>stream.active.get((c.cx+dx)+','+(c.cz+dz))?.heights;
        const west=neighbour(-1,0),east=neighbour(1,0),north=neighbour(0,-1),south=neighbour(0,1);
        function sample(i,j){
            if(i>=0&&i<=n&&j>=0&&j<=n)return c.heights[j*stride+i];
            if(i<0&&west)return west[j*stride+n-1];
            if(i>n&&east)return east[j*stride+1];
            if(j<0&&north)return north[(n-1)*stride+i];
            if(j>n&&south)return south[stride+i];
            return Math.fround(field.mapHeight(c.x+i,c.z+j));
        }
        for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
            if(i&&j&&i<n&&j<n)continue;
            normal.set(sample(i-1,j)-sample(i+1,j),2,sample(i,j-1)-sample(i,j+1)).normalize();
            normals.setXYZ(j*stride+i,normal.x,normal.y,normal.z);
        }
        c.land=new THREE.Mesh(g,groundMat);
        c.land.receiveShadow=true;scene.add(c.land);lands.push(c.land);
        if(wet.length){
            const points=new Float32Array(count*3),tints=new Float32Array(count*4),clearance=new Float32Array(count);
            for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
                const k=j*stride+i,depthHere=riverLevel-c.heights[k];
                clearance[k]=depthHere;
                const depth=Math.min(1,Math.max(0,depthHere/2.3));
                waterTint.copy(shallow).lerp(deep,Math.sqrt(depth));
                points[k*3]=c.x+i;points[k*3+1]=-c.z-j;
                tints[k*4]=waterTint.r;tints[k*4+1]=waterTint.g;tints[k*4+2]=waterTint.b;tints[k*4+3]=riverAlpha(depth);
            }
            const wg=new THREE.BufferGeometry();wg.setAttribute('position',new THREE.BufferAttribute(points,3));
            wg.setAttribute('riverBed',new THREE.BufferAttribute(clearance,1));
            wg.setAttribute('color',new THREE.BufferAttribute(tints,4));wg.setIndex(wet);wg.computeVertexNormals();
            c.water=new THREE.Mesh(wg,waterMat);c.water.rotation.x=-Math.PI/2;c.water.position.y=riverLevel;scene.add(c.water);
        }
    }
    function detail(c){
        const dx=Math.max(c.x-playerX,playerX-c.x-field.size,0),dz=Math.max(c.z-playerZ,playerZ-c.z-field.size,0);
        return Math.hypot(dx,dz)<(c.near?38:30);
    }
    // Undergrowth sits on the triangles already built for this tile. Sampling
    // that grid avoids regenerating up to 1,728 mountain/river vertices per tile.
    function plantHeight(c,x,z){
        const deck=typeof cityPlan==='undefined'?null:cityPlan.deck(x,z);
        if(deck!==null)return deck;
        const dx=x-c.x,dz=z-c.z,i=Math.floor(dx),j=Math.floor(dz);
        const u=dx-i,v=dz-j,stride=field.size+1,k=j*stride+i,h=c.heights;
        const b=h[k+1],a=h[k],d=h[k+stride+1],e=h[k+stride];
        return u+v<=1?a+u*(b-a)+v*(e-a):d+(1-u)*(e-d)+(1-v)*(b-d);
    }
    function populate(c){
        c.near=detail(c);c.models=[];c.keys=[];c.solids=[];
        for(const [kind,type] of field.types.entries()){
            // Far away the dense forest keeps one tree in three (none extra on phones): the
            // crowns still close up at that distance and the phone draws far fewer leaves.
            const props=c.props.filter(p=>p.kind===kind&&!earth.felled.has(p.x+','+p.z)&&(!p.grove||c.near||!mobile&&(p.x+p.z)%3===0));
            if(!props.length)continue;
            c.solids.push(...props);
            const template=templates.get(type);
            const mesh=new THREE.InstancedMesh(template.geometry,template.material,props.length);
            mesh.castShadow=!mobile&&c.near;mesh.receiveShadow=true;
            const trunks=[];
            for(let i=0;i<props.length;i++){
                const p=props[i];place.rotation.y=p.turn*Math.PI/2;
                place.scale.setScalar(p.scale);place.position.set(p.x,p.y-template.geometry.boundingBox.min.y*p.scale-.05,p.z);place.updateMatrix();
                mesh.setMatrixAt(i,place.matrix);
                if(kind!==4){
                    const key=p.x+','+p.z;c.keys.push(key);trunks.push([p.x,p.z]);
                    treeSlots.set(key,{mesh,i,base:place.matrix.clone()});
                }
            }
            if(kind!==4){mesh.userData.trunks=trunks;treeMeshes.push(mesh);}
            mesh.userData.viewMargin=.55;
            c.models.push(mesh);scene.add(mesh);
        }
        if(c.near){
            const patches=new Map();
            // The dense forest has a thicker undergrowth of ferns and grass, kept off the paths.
            const groveChunk=field.groveMask(c.x+16,c.z+16)>.05||field.groveMask(c.x,c.z)>.05||field.groveMask(c.x+32,c.z+32)>.05||field.groveMask(c.x+32,c.z)>.05||field.groveMask(c.x,c.z+32)>.05;
            const n=groveChunk?(mobile?20:24):14;
            for(let j=0;j<n;j++)for(let i=0;i<n;i++){
                const seed=field.hash(c.cx*n+i,c.cz*n+j,76);
                const x=c.x+(i+.12+(seed%73)/100)*field.size/n;
                const z=c.z+(j+.12+(Math.floor(seed/73)%73)/100)*field.size/n;
                if(field.home(x,z)||typeof cityPlan!=='undefined'&&cityPlan.paved(x,z)||typeof litterDumpClear==='function'&&litterDumpClear(x,z))continue;
                const y=plantHeight(c,x,z);
                if(y<riverLevel+.35||y>35)continue;
                if(y<riverLevel+3.2&&sandMargin(x,z,y)<.05+(seed%19)*.018)continue;
                const grove=groveChunk?field.groveMask(x,z):0;
                if(grove>.2&&field.trailDistance(x,z)<1.1)continue;
                if(!grove&&n>14&&seed%3)continue;
                // Leafy bushes: a real thicket in the dense forest, a few along the edges
                // of other woods and meadows; never on the trails themselves.
                const bushy=grove>.3?seed%9<3:!grove&&seed%23===0&&y>riverLevel+2;
                const type=bushy&&field.trailDistance(x,z)>2.2?'wild_bush':grove>.4?['wild_fern','wild_fern','wild_grass','wild_fern','wild_heather','wild_grass','wild_flowers'][seed%7]:
                    y<riverLevel+2?'wild_grass':['wild_grass','wild_grass','wild_fern','wild_heather','wild_flowers'][seed%5];
                if(!patches.has(type))patches.set(type,[]);
                patches.get(type).push({x,y,z,seed});
            }
            for(const [type,plants] of patches){
                const model=templates.get(type);
                if(!model)continue;
                const mesh=new THREE.InstancedMesh(model.geometry,model.material,plants.length);
                mesh.receiveShadow=true;
                plants.forEach(({x,y,z,seed},i)=>{
                    const size=type==='wild_bush'?.8+(seed%53)*.012:(.72+(seed%61)*.01)*(type==='wild_grass'?.5:1);
                    place.rotation.y=seed*.1;place.scale.setScalar(size);if(type==='wild_bush')place.scale.set(size*(1+(seed%7)*.07),size*(.7+(seed%5)*.06),size*(.9+(seed%11)*.03));
                    place.position.set(x,y-model.geometry.boundingBox.min.y*size-.05,z);place.updateMatrix();
                    mesh.setMatrixAt(i,place.matrix);
                });
                mesh.userData.viewMargin=.55;
                c.models.push(mesh);scene.add(mesh);
            }
        }
    }
    function clearProps(c){
        for(const key of c.keys)treeSlots.delete(key);
        for(const mesh of c.models){
            const i=treeMeshes.indexOf(mesh);if(i>=0)treeMeshes.splice(i,1);
            scene.remove(mesh);mesh.dispose();
        }
    }
    const budget=mobile?3:4;
    const stream=streamFrontier(field,radius,c=>{surface(c);populate(c);},c=>{
        clearProps(c);lands.splice(lands.indexOf(c.land),1);
        for(const mesh of [c.land,c.water])if(mesh){scene.remove(mesh);mesh.geometry.dispose();}
    },budget);
    let deferred=false;
    function update(x,z){
        const start=performance.now();
        playerX=x;playerZ=z;stream.update(x,z);
        // Defer vegetation refresh after an expensive terrain build, but
        // always give it a turn on the next update during continuous motion.
        if(!deferred&&performance.now()-start>=budget){deferred=true;return;}
        deferred=false;
        for(const c of stream.active.values())if(c.near!==detail(c)){clearProps(c);populate(c);break;}
    }
    return {update,lands,chunks:stream.active,get pending(){return stream.pending;}};
}

// Use the same trees and rocks as populate(), including dense stands and edge
// trees at x/z = 32 * chunk + 32. Regenerate only when walking ahead of streaming.
function frontierObstacles(field,chunks,felled){
    return function gather(x0,z0,x1,z1,out){
        const size=field.size;
        function add(p){
            if(!p||p.x<x0||p.x>x1||p.z<z0||p.z>z1||felled.has(p.x+','+p.z))return;
            out.push({x:p.x,z:p.z,r:(p.kind===4?.62:.34)*p.scale+.02,tag:p.kind===4?undefined:[p.x,p.z]});
        }
        for(let cx=Math.floor((x0-1)/size);cx<=Math.floor(x1/size);cx++)
        for(let cz=Math.floor((z0-1)/size);cz<=Math.floor(z1/size);cz++){
            const chunk=chunks.get(cx+','+cz);
            if(chunk){for(const p of chunk.solids)add(p);continue;}
            for(let gx=Math.max(cx*4,Math.floor(x0/8));gx<=Math.min(cx*4+3,Math.floor(x1/8));gx++)
            for(let gz=Math.max(cz*4,Math.floor(z0/8));gz<=Math.min(cz*4+3,Math.floor(z1/8));gz++)
                add(field.prop(gx,gz));
        }
    };
}

function frontierMap(field,atlas){
    function paint(c){
        const n=field.size,tile=document.createElement('canvas');tile.width=tile.height=n;
        const ctx=tile.getContext('2d'),pixels=ctx.createImageData(n,n);
        for(let z=0;z<n;z++)for(let x=0;x<n;x++){
            const k=z*(n+1)+x,h=c.heights[k],dx=c.heights[k+1]-h,dz=c.heights[k+n+1]-h;
            const shade=Math.max(.65,Math.min(1.2,1-.28*dx+.18*dz));
            const rgb=h<riverLevel?[59,135,142]:frontierTint(h,Math.hypot(dx,dz));
            const i=4*(z*n+x);for(let v=0;v<3;v++)pixels.data[i+v]=shade*rgb[v];
            pixels.data[i+3]=255;
        }
        ctx.putImageData(pixels,0,0);
        const painted=document.createElement('canvas');
        painted.width=painted.height=n*8;
        const brush=painted.getContext('2d');
        brush.drawImage(tile,0,0,painted.width,painted.height);
        const image=atlas();
        brush.globalCompositeOperation='soft-light';
        brush.drawImage(image,16,16,350,330,0,0,painted.width,painted.height);
        c.tile=painted;
    }
    const stream=streamFrontier(field,3,paint,c=>{c.tile.width=c.tile.height=0;});
    function draw(ctx,x,z,w,h){
        stream.update(x,z);
        for(const c of stream.active.values())if(Math.abs(c.x+16-x)<w/2+16&&Math.abs(c.z+16-z)<h/2+16)
            ctx.drawImage(c.tile,c.x,c.z,field.size,field.size);
    }
    function objects(ctx,visible,earth,x,z,w,h){
        for(const c of stream.active.values())for(const p of c.props){
            if(Math.abs(p.x-x)>w/2+4||Math.abs(p.z-z)>h/2+6)continue;
            if(p.kind!==4){if(!earth.felled.has(p.x+','+p.z))visible.push([p.x,p.z,p.kind,7.4*p.scale]);}
            else{
                ctx.fillStyle='#747465';ctx.beginPath();ctx.ellipse(p.x,p.z,.66*p.scale,.46*p.scale,p.turn,0,Math.PI*2);ctx.fill();
            }
        }
    }
    return {draw,objects};
}

// The overview samples a small fixed raster when opened. It does not visit or
// generate render chunks. Destinations use the same coordinates in either view.
function bindFrontierAtlas(world,position,travel){
    const field=world.frontier,dialog=document.getElementById('frontier-atlas');
    const canvas=dialog.querySelector('canvas'),ctx=canvas.getContext('2d');
    const key=field.id+'.position.'+ResidentChoice.selected;
    let previous='';
    function checkpoint(){
        const {x,z}=position(),next=JSON.stringify([Math.round(x*10)/10,Math.round(z*10)/10]);
        if(next!==previous)try{localStorage.setItem(key,next);previous=next;}catch{}
    }
    try{
        const saved=JSON.parse(localStorage.getItem(key));
        if(Array.isArray(saved)&&saved.length===2&&saved.every(Number.isFinite)&&field.within(...saved))travel(...saved);
    }catch{}
    window.addEventListener('pagehide',checkpoint);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint();});
    const destinations=[['Участок',-4,36],['Сосновый бор',-170,Math.round(field.trails[0].f(-170))],['Горный перевал',63,-55],['Грибная гора',-60,-192],['Берег притока',-128,168]];
    const here=document.getElementById('atlas-position');
    dialog.querySelector('.atlas-head button').onclick=()=>dialog.close();
    for(const [name,x,z] of destinations){
        const button=document.createElement('button');button.type='button';button.textContent=name;
        button.onclick=()=>{dialog.close();travel(x,z);checkpoint();};
        dialog.querySelector('.atlas-destinations').append(button);
    }
    let overview=false,paintId=0;
    for(const button of dialog.querySelectorAll('[data-scale]'))button.onclick=()=>{
        overview=button.dataset.scale==='world';paint();
    };
    function paint(){
        const p=position(),w=canvas.width,h=canvas.height,metres=overview?field.limit*2/Math.min(w,h):3;
        const cx=overview?0:Math.round(p.x),cz=overview?0:Math.round(p.z),pixels=ctx.createImageData(w,h);
        for(const button of dialog.querySelectorAll('[data-scale]'))
            button.setAttribute('aria-pressed',String((button.dataset.scale==='world')===overview));
        const id=++paintId;
        let row=0;
        function drawRows(){
            if(!dialog.open||id!==paintId)return;
            const start=row,until=performance.now()+3;
            do{
                let previous=0;
                for(let i=0;i<w;i++){
                    const x=cx+(i-w/2)*metres,z=cz+(h/2-row)*metres;
                    const y=field.mapHeight(x,z),slope=i?(y-previous)/metres:0;previous=y;
                    const shade=Math.min(1.16,Math.max(.69,1-.31*slope));
                    const rgb=!field.within(x,z)?[189,199,181]:y<riverLevel?[58,128,148]:frontierTint(y,Math.abs(slope));
                    const k=4*(row*w+i);
                    for(let v=0;v<3;v++)pixels.data[k+v]=shade*rgb[v];
                    pixels.data[k+3]=255;
                }
                row++;
            }while(row<h&&performance.now()<until);
            ctx.putImageData(pixels,0,0,0,start,w,row-start);
            if(row<h)requestAnimationFrame(drawRows);else markers();
        }
        ctx.clearRect(0,0,w,h);requestAnimationFrame(drawRows);
        function markers(){
            ctx.font='bold 10px system-ui';ctx.lineWidth=2;ctx.strokeStyle='#26382d';
            for(const [name,x,z] of destinations){
                if(overview&&name!=='Участок')continue;
                const px=w/2+(x-cx)/metres,py=h/2-(z-cz)/metres;
                if(px<0||py<0||px>=w||py>=h)continue;
                ctx.fillStyle='#fae3a1';ctx.fillRect(px-2,py-2,4,4);
                const tx=Math.min(w-ctx.measureText(name).width-2,px+5),ty=Math.max(11,py-3);
                ctx.strokeText(name,tx,ty);ctx.fillText(name,tx,ty);
            }
            // other players (net.js): friends green, the rest red
            for(const o of (typeof window.riversidePeople==='function'?window.riversidePeople():[])){
                const px=w/2+(o.x-cx)/metres,py=h/2-(o.z-cz)/metres;
                if(px<0||py<0||px>=w||py>=h)continue;
                ctx.fillStyle=o.friend?'#2fa35a':'#d9534f';ctx.beginPath();ctx.arc(px,py,3.5,0,Math.PI*2);ctx.fill();ctx.stroke();
                if(!overview||o.friend){const name=(o.friend?'💚 ':'')+o.name,tx=Math.min(w-ctx.measureText(name).width-2,px+5),ty=Math.max(11,py-4);
                    ctx.fillStyle='#fff';ctx.strokeText(name,tx,ty);ctx.fillText(name,tx,ty);}
            }
            ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(w/2+(p.x-cx)/metres,h/2-(p.z-cz)/metres,3,0,Math.PI*2);ctx.fill();ctx.stroke();
        }
        here.textContent='Вы здесь · X '+Math.round(p.x)+' · Z '+Math.round(p.z)+'   |   '+(overview?'8,2 × 8,2 км':'Ширина карты '+w*metres+' м');
    }
    document.getElementById('world-atlas').onclick=()=>{
        document.getElementById('life-menu').open=false;overview=false;paint();dialog.showModal();
    };
}
