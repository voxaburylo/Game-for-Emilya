'use strict';

// Sampling by travelled distance keeps the tyre pitch stable even at low FPS.
function wheelTrail(earth,draw,splash){
    const lanes=new Map();
    const spacing=.14;
    function wheel(id,x,z,yaw,width,load,sign,side,speed,slip=0){
        let lane=lanes.get(id);
        if(!lane||Math.hypot(x-lane.x,z-lane.z)>1.6){
            lanes.set(id,{x,z,yaw,remaining:spacing,travel:0});
            return;
        }
        const dx=x-lane.x,dz=z-lane.z,dist=Math.hypot(dx,dz);
        if(!dist)return;
        const turn=Math.atan2(Math.sin(yaw-lane.yaw),Math.cos(yaw-lane.yaw));
        for(;lane.remaining<=dist;lane.remaining+=spacing){
            const f=lane.remaining/dist,u=lane.x+dx*f,v=lane.z+dz*f;
            const soft=earth.wheelSoftness?.(u,v)||0;
            lane.travel+=spacing*sign;
            if(!soft){lane.last=null;continue;}
            const pressure=spacing*load*(.006+.15*soft*soft)*(1+1.2*slip);
            const depth=earth.rut(u,v,pressure,soft);
            if(!depth||!width){lane.last=null;continue;}
            const point={x:u,z:v,yaw:lane.yaw+turn*f,s:lane.travel,width,soft,depth};
            if(splash&&soft>.53&&Math.abs(speed)>.6){
                const mud=(soft-.53)/.47*Math.min(1,.3+depth*10);
                splash(u,v,point.yaw,side,speed*(1+slip),mud);
            }
            if(lane.last)draw(lane.last,point);
            lane.last=point;
        }
        lane.remaining-=dist;
        lane.x=x;lane.z=z;lane.yaw=yaw;
    }
    return {wheel,lift:id=>lanes.delete(id),reset:()=>lanes.clear()};
}

// A single, fixed GPU buffer for both ruts, including the displaced banks.
// Tread, crumbling edges and grit share a small, locally generated texture.
function tyreTexture(THREE){
    const w=128,h=256,bytes=new Uint8Array(w*h*4);
    let seed=83;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const k=(j*w+i)*4,x=(i+.5)*2/w-1,d=Math.abs(x),v=j/h;
        const grain=rand()-.5;
        const crumbs=Math.sin(31*x+14*Math.sin(v*18.85))*.07+Math.sin(v*75.4+9*x)*.06;
        const line=v*5-d*.84+(x>0?.23:0)+grain*.036+crumbs*.18;
        const tooth=line-Math.floor(line);
        const tread=d>.025&&d<.64?tooth<.085?1.55:tooth<.39?.37:tooth<.49?.68:1:1;
        const grit=.86+grain*.52+.09*Math.sin(33*x+12*Math.sin(6.283*v))+(rand()>.97?.38:0);
        const c=Math.min(255,148*tread*grit*(1+1.5*crumbs));
        bytes[k]=c;bytes[k+1]=c*.92;bytes[k+2]=c*.82;
        bytes[k+3]=Math.min(255,Math.max(0,(.97+.047*Math.sin(44*v+3*x)+grain*.23+crumbs-d)*1000));
    }
    const map=new THREE.DataTexture(bytes,w,h);
    map.wrapT=THREE.RepeatWrapping;map.generateMipmaps=true;
    map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;map.needsUpdate=true;
    return map;
}

// World-space stamps survive vehicle changes, streaming and saves. Coordinates
// are in centimetres, angles in milliradians, depths in mm. The two endpoints
// share one texture period so a wrap never stretches a lug across a whole row.
function createTrackHistory(){
    const limit=16384,stamps=new Map();
    function put(a,b){
        const id=Math.round((a.x+b.x)*7)+','+Math.round((a.z+b.z)*7)+','+Math.round(b.width*100);
        const entry={a,b,id};
        stamps.delete(id);stamps.set(id,entry);
        if(stamps.size>limit)stamps.delete(stamps.keys().next().value);
        return entry;
    }
    function pack(){
        const q=Math.round;
        return Array.from(stamps.values(),({a,b})=>[q(a.x*100),q(a.z*100),q(b.x*100),q(b.z*100),
            q(a.yaw*1000),q(b.yaw*1000),q(a.s*100)%155,q((b.s-a.s)*100),
            q(b.width*100),q(b.soft*100),q(a.depth*1000),q(b.depth*1000)]);
    }
    function restore(records){
        if(!Array.isArray(records))return;
        for(const r of records.slice(-limit)){
            if(!Array.isArray(r)||r.length!==12||!r.every(Number.isSafeInteger))continue;
            const [x,z,u,v,h,g,s,ds,w,m,d,e]=r;
            if(Math.hypot(u-x,v-z)>18||Math.abs(ds)>16||w<1||w>40||m<0||m>100||d<0||d>220||e<0||e>220)continue;
            const a={x:x/100,z:z/100,yaw:h/1000,s:s/100,width:w/100,soft:m/100,depth:d/1000};
            put(a,{...a,x:u/100,z:v/100,yaw:g/1000,s:(s+ds)/100,depth:e/1000});
        }
    }
    return {put,pack,restore,stamps};
}

function lowTrackBudget(){
    return globalThis.walkEconomy?.()||globalThis.navigator?.deviceMemory<=4||
        (globalThis.screen&&Math.min(screen.width,screen.height)<760);
}

function createTyreTracks(THREE,scene,ground,earth){
    const history=earth.tyreHistory||createTrackHistory();
    const capacity=lowTrackBudget()?1536:3072;
    const profile=[-1,-.81,-.67,-.51,0,.51,.67,.81,1],n=profile.length;
    const geometry=new THREE.BufferGeometry(),index=[];
    function attribute(name,size){
        const a=new THREE.BufferAttribute(new Float32Array(capacity*2*n*size),size);
        a.setUsage(THREE.DynamicDrawUsage);geometry.setAttribute(name,a);return a;
    }
    const pos=attribute('position',3),uv=attribute('uv',2),color=attribute('color',3),normal=attribute('normal',3);
    for(let slot=0;slot<capacity;slot++)for(let i=0;i<n-1;i++){
        const a=slot*2*n+i;
        index.push(a,a+n,a+1,a+1,a+n,a+n+1);
    }
    geometry.setIndex(index);geometry.setDrawRange(0,0);
    const mat=new THREE.MeshLambertMaterial({map:tyreTexture(THREE),vertexColors:true,side:THREE.DoubleSide,
        alphaTest:.38,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    // Water held in compacted wet mud. Use the local saturation, so dry
    // grass never gets the metallic highlights of the bottom of a wet rut.
    const pool=attribute('saturation',1);
    mat.onBeforeCompile=shader=>{
        shader.vertexShader='attribute float saturation;varying float wetRut;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>','#include <begin_vertex>\nwetRut=saturation;');
        shader.fragmentShader='varying float wetRut;\n'+shader.fragmentShader.replace(
            '#include <color_fragment>',`#include <color_fragment>
            float ripple=.06*sin(vMapUv.y*34.+sin(vMapUv.x*19.))+.03*sin(vMapUv.y*62.);
            float pooling=.18*sin(vMapUv.y*9.2+sin(23.*vMapUv.y))+.08*sin(vMapUv.y*27.);
            float film=smoothstep(.46,.82,wetRut+ripple+pooling);
            float glint=pow(1.-abs(dot(normalize(vViewPosition),normalize(vNormal))),3.);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.067,.048,.032)+.16*glint+ripple*.13,film*.58);`);
    };
    const mesh=new THREE.Mesh(geometry,mat);
    mesh.name='tyre-ribbons';mesh.frustumCulled=false;mesh.receiveShadow=true;
    mesh.userData.skipSunCast=true;mesh.visible=false;scene.add(mesh);

    function row(k,p){
        const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
        const depth=Math.max(p.depth,earth.rutAt(p.x,p.z));
        const wet=Math.max(0,(p.soft-.44)/.56),y=ground(p.x,p.z);
        // Use the same sand bars as the terrain shader, including bends.
        const sand=typeof sandMargin==='function'?Math.max(0,Math.min(1,.7-sandMargin(p.x,p.z,y+depth))):0;
        const dry=Math.max(0,Math.min(1,(.62-p.soft)/.4-depth*10));
        const displaced=Math.min(.094,depth*.59+.012*wet)*Math.min(1,p.width/.24);
        for(let i=0;i<n;i++){
            const u=profile[i],edge=Math.abs(u);
            const lump=.5+.32*Math.sin(13*p.x+11*p.z+u*6)+.18*Math.sin(31*p.z-18*p.x+u*12);
            const offset=u*p.width*(1+edge*edge*(.18+(lump-.5)*.27));
            const x=p.x+c*offset,z=p.z-s*offset;
            const bank=edge===.81?1:edge===.67?.53:edge===.51?.12:0;
            const rise=bank*displaced*(.55+.96*lump);
            pool.setX(k+i,wet*Math.min(1,depth*12)*Math.max(0,1-2.5*u*u));
            pos.setXYZ(k+i,x,(u===0?y:ground(x,z))+.006+p.width*.023+rise,z);
            uv.setXY(k+i,.5+.5*u,p.s/1.55);
            const a=(.79+.39*lump)*(.81+.36*edge+.22*bank)*(1-.41*wet);
            const rim=sand*(.22+.78*edge*edge);
            const grass=dry*(1-sand);
            color.setXYZ(k+i,(.31-.06*grass+.47*rim)*a,(.174+.17*grass+.39*rim)*a,(.085+.039*grass+.235*rim)*a);
        }
        // Derive lighting from both the real depression and its displaced lip.
        for(let i=0;i<n;i++){
            const l=k+Math.max(0,i-1),r=k+Math.min(n-1,i+1);
            const tilt=(pos.getY(l)-pos.getY(r))/((profile[r-k]-profile[l-k])*p.width);
            normal.setXYZ(k+i,c*tilt,1,-s*tilt);
        }
    }
    const active=new Map(),slots=[],free=[],attributes=[pos,uv,color,normal,pool];
    let cursor=0,revision=earth.terrainRevision,edit=earth.revision,wild=earth.wildRevision,focus=null;
    function touch(slot,attrs){
        for(const attr of attrs){
            const size=2*n*attr.itemSize,last=attr.updateRanges.at(-1);
            if(last&&slot*size>=last.start&&slot*size<last.start+last.count)continue;
            if(attr.updateRanges.length>=32){
                attr.clearUpdateRanges();attr.addUpdateRange(0,attr.array.length);
            }else if(last&&last.start+last.count===slot*size)last.count+=size;
            else attr.addUpdateRange(slot*size,size);
            attr.needsUpdate=true;
        }
    }
    function write(slot,entry){
        slots[slot]=entry;active.set(entry.id,slot);
        const {a,b}=entry,k=slot*2*n;
        if(b.s<a.s){row(k,b);row(k+n,a);}else{row(k,a);row(k+n,b);}
        touch(slot,attributes);
    }
    function show(entry){
        let slot=active.get(entry.id)??free.pop();
        if(slot===undefined){
            if(slots.length<capacity)slot=slots.length;
            else{
                slot=cursor++%capacity;
                active.delete(slots[slot].id);
            }
        }
        write(slot,entry);
        mesh.visible=true;
        geometry.setDrawRange(0,slots.length*(n-1)*6);
    }
    function hide(i){
        active.delete(slots[i].id);slots[i]=null;free.push(i);
        pos.array.fill(0,i*6*n,(i+1)*6*n);touch(i,[pos]);
        mesh.visible=!!active.size;
    }
    function append(a,b){show(history.put(a,b));}
    function valid(p){
        return earth.rutAt(p.x,p.z)&&!earth.landscapeAt(p.x,p.z)&&!earth.bedAt(p.x,p.z)&&!earth.stairAt?.(p.x,p.z);
    }
    function refresh(at){
        // Only stream after moving a few metres. Bucket by distance so dense
        // traffic far away cannot evict the ruts immediately under the wheels.
        if(at&&(!focus||(at.x-focus.x)**2+(at.z-focus.z)**2>25)){
            focus={x:at.x,z:at.z};
            const buckets=Array.from({length:17},()=>[]);
            for(const entry of history.stamps.values()){
                const d=(entry.a.x-at.x)**2+(entry.a.z-at.z)**2;
                if(d<34*34)buckets[Math.floor(Math.sqrt(d)/2)].push(entry);
            }
            const nearby=new Set();
            outer:for(const bucket of buckets)for(let i=bucket.length-1;i>=0;i--){
                const e=bucket[i];
                if(!active.has(e.id)&&(!valid(e.a)||!valid(e.b)))continue;
                nearby.add(e);
                if(nearby.size===capacity)break outer;
            }
            for(let i=0;i<slots.length;i++)if(slots[i]&&!nearby.has(slots[i]))hide(i);
            for(const e of nearby)if(!active.has(e.id))show(e);
            if(!active.size){
                slots.length=free.length=0;geometry.setDrawRange(0,0);
            }
        }
        const streamed=wild!==earth.wildRevision,single=wild+1===earth.wildRevision;
        wild=earth.wildRevision;
        if(!streamed&&revision===earth.terrainRevision&&edit===earth.revision)return;
        const change=earth.lastRutChange;
        const local=!streamed&&change&&change.revision===earth.terrainRevision&&revision+1===change.revision&&edit+1===earth.revision;
        const wildChange=single&&revision===earth.terrainRevision&&edit===earth.revision?earth.wildBounds:null;
        if(!streamed&&!local){
            // Undoing a levelling stroke can expose previously hidden ruts.
            focus=null;
        }
        for(let i=0;i<slots.length;i++){
            const e=slots[i];if(!e)continue;
            const {a,b}=e;
            if(wildChange&&(a.x<wildChange.x0||a.z<wildChange.z0||a.x>wildChange.x1||a.z>wildChange.z1))continue;
            if(local&&(a.x<change.x0||a.z<change.z0||a.x>change.x1||a.z>change.z1))continue;
            if(!valid(a)||!valid(b))hide(i);
            else if(streamed||revision!==earth.terrainRevision)write(i,e);
        }
        revision=earth.terrainRevision;edit=earth.revision;
    }
    return {append,refresh};
}

// One draw for all splashes, with a fixed pool shared by the entire vehicle.
// The emitter uses its own random stream so splashes never change gameplay.
function tyreSpray(THREE,scene,map){
    const capacity=60,pool=Array.from({length:capacity},()=>({age:Infinity,life:0}));
    const geometry=new THREE.BufferGeometry();
    const positions=new THREE.BufferAttribute(new Float32Array(capacity*3),3);
    const colors=new THREE.BufferAttribute(new Float32Array(capacity*3),3);
    positions.setUsage(THREE.DynamicDrawUsage);colors.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position',positions);geometry.setAttribute('color',colors);
    const mat=new THREE.PointsMaterial({map,vertexColors:true,size:.125,alphaTest:.35,transparent:true,opacity:.97,depthWrite:false});
    const points=new THREE.Points(geometry,mat);
    points.name='tyre-spray';points.visible=false;points.frustumCulled=false;
    points.userData.skipSunCast=true;scene.add(points);
    let next=0,seed=12489,awake=false;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    function emit(x,y,z,yaw,side,speed,water){
        const force=Math.min(1,Math.abs(speed)/5)*Math.sqrt(water);
        const eco=lowTrackBudget();
        const s=Math.sin(yaw),c=Math.cos(yaw);
        const n=eco?1:1+Math.floor(3*force);
        for(let k=0;k<n;k++){
            const drop=pool[next++%(eco?16:capacity)];
            const lateral=side*(.26+force*(.65+rand()*1.3));
            const back=speed*(.12+rand()*.27);
            drop.x=x;drop.y=y;drop.z=z;drop.age=0;
            drop.vx=c*lateral-s*back;drop.vz=-s*lateral-c*back;
            drop.vy=.78+force*(.95+rand()*1.45);
            drop.life=2*drop.vy/9.81;
            drop.tone=rand();
        }
        awake=true;
    }
    function update(dt){
        if(!awake)return;
        let count=0;
        const eco=lowTrackBudget();
        for(let i=0;i<capacity;i++){
            const d=pool[i];
            if(eco&&i>=16)d.age=Infinity;
            if(d.age>=d.life)continue;
            const t=d.age;
            positions.setXYZ(count,d.x+d.vx*t,d.y+d.vy*t-4.905*t*t,d.z+d.vz*t);
            colors.setXYZ(count,.047+.17*d.tone,.018+.08*d.tone,.008+.033*d.tone);
            count++;d.age+=dt;
        }
        awake=points.visible=count>0;
        geometry.setDrawRange(0,count);
        if(count)positions.needsUpdate=colors.needsUpdate=true;
    }
    return {emit,update};
}
