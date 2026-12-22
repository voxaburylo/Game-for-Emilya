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
    // Integrate belt travel, not frames. Even when the axle barely advances
    // the lugs displace soil backwards through the contact patch.
    function churn(id,x,z,yaw,width,load,side,scrub,dt,speed){
        const lane=lanes.get(id);
        if(!lane||!scrub||dt<=0)return;
        // Do not transfer a partly completed tooth to the opposite side
        // of the contact patch when rocking out of a trench.
        const direction=Math.sign(scrub);
        if(lane.spinDir!==direction){lane.spinDir=direction;lane.spinTravel=0;}
        lane.spinTravel+=Math.abs(scrub)*dt;
        const pitch=.18;
        const steps=Math.floor((lane.spinTravel+1e-9)/pitch);
        if(!steps)return;
        lane.spinTravel-=steps*pitch;
        const soft=earth.wheelSoftness(x,z);
        if(soft<=.42)return;
        const force=(soft-.42)/.58;
        const power=pitch*load*force*force*.094;
        const dx=Math.sin(yaw)*.14,dz=Math.cos(yaw)*.14;
        let depth=0;
        for(let i=0;i<steps;i++){
            depth=earth.rut(x,z,power,soft,scrub<0?yaw+Math.PI:yaw);
            if(!depth)return;
            if(splash)splash(x,z,yaw,side,scrub+speed,force);
        }
        // At crawling speed there may not be two rolling samples yet.
        // Use the actual contact length, never connect to the previous lane.
        if(Math.abs(speed)<.35){
            const centre={x,z,yaw,width,depth,soft,s:lane.travel};
            for(const sign of [-1,1]){
                const edge={...centre,x:x+dx*sign,z:z+dz*sign,s:centre.s+.14*sign};
                if(!earth.wheelSoftness(edge.x,edge.z))continue;
                if(sign<0)draw(edge,centre);else draw(centre,edge);
            }
        }
    }
    return {wheel,churn,lift:id=>lanes.delete(id),reset:()=>lanes.clear()};
}

// All wheel paths share these maps, including the lighter distant strips.
// Tread, crumbling edges and grit share a small, locally generated texture.
function tyreTexture(THREE){
    const w=128,h=256,bytes=new Uint8Array(w*h*4);
    const height=new Float32Array(w*h);
    let seed=83;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const k=(j*w+i)*4,x=(i+.5)*2/w-1,d=Math.abs(x),v=j/h;
        const grain=rand()-.5;
        const crumbs=Math.sin(31*x+14*Math.sin(v*18.85))*.07+Math.sin(v*75.4+9*x)*.06;
        const line=v*5-d*.84+(x>0?.23:0)+grain*.036+crumbs*.18;
        const tooth=line-Math.floor(line);
        const tread=d>.025&&d<.64?tooth<.085?1.55:tooth<.39?.37:tooth<.49?.68:1:1;
        const indent=d>.025&&d<.64?Math.max(0,Math.min(1,(tooth-.02)*14,(.44-tooth)*14)):0;
        height[k/4]=-indent+crumbs*1.8+grain*.14;
        const grit=.86+grain*.52+.09*Math.sin(33*x+12*Math.sin(6.283*v))+(rand()>.97?.38:0);
        const c=Math.min(255,148*tread*grit*(1+1.5*crumbs));
        bytes[k]=c;bytes[k+1]=c*.92;bytes[k+2]=c*.82;
        bytes[k+3]=Math.min(255,Math.max(0,(.97+.047*Math.sin(44*v+3*x)+grain*.23+crumbs-d)*1000));
    }
    // Gradients of the same stamp provide recessed lug faces in moving
    // light. Wrap along the tyre, clamp across it at the two shoulders.
    const normals=new Uint8Array(bytes.length);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const p=j*w+i;
        const dx=(height[p-(i>0?1:0)]-height[p+(i<w-1?1:0)])*.86;
        const dy=(height[((j+h-1)%h)*w+i]-height[((j+1)%h)*w+i])*.62;
        const len=127/Math.sqrt(1+dx*dx+dy*dy);
        normals[4*p]=128+dx*len;normals[4*p+1]=128+dy*len;
        normals[4*p+2]=128+len;normals[4*p+3]=255;
    }
    function texture(data){
        const t=new THREE.DataTexture(data,w,h);
        t.wrapT=THREE.RepeatWrapping;t.generateMipmaps=true;
        t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.needsUpdate=true;
        return t;
    }
    return {map:texture(bytes),normalMap:texture(normals)};
}

// World-space stamps survive vehicle changes, streaming and saves. Coordinates
// are in centimetres, angles in milliradians, depths in mm. The two endpoints
// share one texture period so a wrap never stretches a lug across a whole row.
function createTrackHistory(){
    const limit=16384,stamps=new Map();
    function put(a,b,onEvict){
        const id=Math.round((a.x+b.x)*7)+','+Math.round((a.z+b.z)*7)+','+Math.round(b.width*100);
        const entry={a,b,id};
        stamps.delete(id);stamps.set(id,entry);
        if(stamps.size>limit){
            const oldest=stamps.keys().next().value;
            stamps.delete(oldest);onEvict?.(oldest);
        }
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
    const mat=new THREE.MeshStandardMaterial({...tyreTexture(THREE),vertexColors:true,side:THREE.DoubleSide,
        alphaTest:.38,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    // Water held in compacted wet mud. Use the local saturation, so dry
    // grass never gets the metallic highlights of the bottom of a wet rut.
    mat.onBeforeCompile=shader=>{
        shader.vertexShader='attribute float saturation;attribute float fade;varying float wetRut;varying float trackFade;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>','#include <begin_vertex>\nwetRut=saturation;trackFade=fade;');
        shader.fragmentShader='varying float wetRut;varying float trackFade;\n'+shader.fragmentShader.replace(
            '#include <color_fragment>',`#include <color_fragment>
            diffuseColor.a*=trackFade;
            float ripple=.06*sin(vMapUv.y*34.+sin(vMapUv.x*19.))+.03*sin(vMapUv.y*62.);
            float pooling=.18*sin(vMapUv.y*9.2+sin(23.*vMapUv.y))+.08*sin(vMapUv.y*27.);
            float film=smoothstep(.46,.82,wetRut+ripple+pooling);
            float glint=pow(1.-abs(dot(normalize(vViewPosition),normalize(vNormal))),3.);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.067,.048,.032)+.16*glint+ripple*.13,film*.58);`).replace(
            '#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
            roughnessFactor=mix(.96,.22,film);`).replace(
            '#include <normal_fragment_maps>',`#include <normal_fragment_maps>
            normal=normalize(mix(normal,nonPerturbedNormal,.82*film));`).replace(
            '#include <opaque_fragment>',`float flooded=smoothstep(.57,.88,wetRut+pooling*.56);
            float reflectSky=pow(1.-abs(normalize(inverseTransformDirection(vViewPosition,viewMatrix)).y),3.);
            outgoingLight=mix(outgoingLight,mix(vec3(.10,.106,.084),vec3(.49,.60,.68),reflectSky)+ripple*.19,flooded*.94);
            #include <opaque_fragment>`);
    };
    globalThis.WorldWeather?.liftOverSnow?.(mat);   // колея не тонет в снегу (иначе мигает)

    // Keep indices 16-bit even for a full saved history. A normal drive needs
    // only the original mesh. Dense yards add shared-material pages on demand.
    function page(capacity,profile){
        const n=profile.length;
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
        const pool=attribute('saturation',1);
        const fade=attribute('fade',1);
        const mesh=new THREE.Mesh(geometry,mat);
        mesh.name='tyre-ribbons';mesh.frustumCulled=false;mesh.receiveShadow=true;
        mesh.userData.skipSunCast=true;mesh.visible=false;scene.add(mesh);

        return {capacity,profile,n,mesh,pos,uv,color,normal,pool,fade,attributes:[pos,uv,color,normal,pool,fade],
            slots:[],free:[]};
    }
    const detail=page(capacity,[-1,-.81,-.67,-.51,0,.51,.67,.81,1]),extras=[];
    function available(p){return p.free.length||p.slots.length<p.capacity;}
    function compact(){
        // Two shoulders and the centreline keep the tyre pitch and colour
        // without modelling every clump on the lip (4 triangles instead of 16).
        let p=extras.find(available);
        if(!p){p=page(4096,[-1,0,1]);extras.push(p);}
        return p;
    }
    const raceSpots=new WeakMap();   // трасса не двигается: грязь под отпечатком ищем один раз
    function row({profile,n,pos,uv,color,normal,pool,fade},k,p){
        const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
        // Затягивающийся след (earth.healRuts) мельчает и растворяется по краям.
        const now=earth.rutAt(p.x,p.z),life=Math.min(1,now/Math.max(.003,p.depth)*1.4);
        const depth=Math.max(p.depth*life,now);
        const wet=Math.max(0,(p.soft-.44)/.56),y=ground(p.x,p.z);
        // Лента гоночной грунтовки и жижа на ней лежат выше земли (race-track.js), иначе след под ними не видно.
        let race=raceSpots.get(p);
        if(race===undefined)raceSpots.set(p,race=typeof raceMudAt==='function'?raceMudAt(p.x,p.z):null);
        const road=race!==null||typeof cityPlan!=='undefined'&&cityPlan.dirtAt?.(p.x,p.z);
        const lift=race!==null?(race>0?.095:.06):road ? .035 : 0;
        // Use the same sand bars as the terrain shader, including bends.
        const soil=road?0:earth.trackDensity?.(p.x,p.z)||0;
        const stone=Math.max(0,Math.min(1,(soil-1550)/500));
        const sand=soil?Math.max(0,Math.min(1,(soil-1440)/110))*(1-stone):!road&&typeof sandMargin==='function'?Math.max(0,Math.min(1,.7-sandMargin(p.x,p.z,y+depth))):0;
        const dry=Math.max(0,Math.min(1,(.62-p.soft)/.4-depth*10));
        const displaced=Math.min(.079,depth*.51+.012*wet)*Math.min(1,p.width/.24);
        for(let i=0;i<n;i++){
            const u=profile[i],edge=Math.abs(u);
            const lump=.5+.32*Math.sin(13*p.x+11*p.z+u*6)+.18*Math.sin(31*p.z-18*p.x+u*12);
            const offset=u*p.width*(1+edge*edge*(.18+(lump-.5)*.27));
            const x=p.x+c*offset,z=p.z-s*offset;
            // Keep a shallow lip even on the three-point strip. Otherwise
            // overlapping treads sink into a flat patch on compacted soil.
            const bank=n===3?edge*.6:edge===.81?1:edge===.67?.53:edge===.51?.12:0;
            const rise=bank*displaced*(.55+.96*lump);
            pool.setX(k+i,wet*Math.min(1,depth*12)*Math.max(0,1-2.5*u*u));
            fade.setX(k+i,life*(1-.35*edge*(1-life)));
            pos.setXYZ(k+i,x,(u===0?y:ground(x,z))+lift+.006+p.width*.023+rise,z);
            uv.setXY(k+i,.5+.5*u,p.s/1.55);
            const a=(race!==null?.36:road?.69:1)*(.79+.39*lump)*(.81+.36*edge+.22*bank)*(1-.41*wet);
            const rim=sand*(.22+.78*edge*edge);
            const grass=road||soil?0:dry*(1-sand);
            color.setXYZ(k+i,(.31-.06*grass+.47*rim+.04*stone)*a,
                (.174+.17*grass+.39*rim+.16*stone)*a,(.085+.039*grass+.235*rim+.22*stone)*a);
        }
        // Derive lighting from both the real depression and its displaced lip.
        for(let i=0;i<n;i++){
            const l=k+Math.max(0,i-1),r=k+Math.min(n-1,i+1);
            const tilt=(pos.getY(l)-pos.getY(r))/((profile[r-k]-profile[l-k])*p.width);
            normal.setXYZ(k+i,c*tilt,1,-s*tilt);
        }
    }
    const active=new Map();
    let cursor=0,revision=earth.terrainRevision,edit=earth.revision,wild=earth.wildRevision,focus=null;
    function touch(n,slot,attrs){
        for(const attr of attrs){
            // The first WebGL upload can leave a range queued. Reusing a
            // slot must still bump the version even if its range is covered.
            attr.needsUpdate=true;
            const size=2*n*attr.itemSize,last=attr.updateRanges.at(-1);
            if(last&&slot*size>=last.start&&slot*size<last.start+last.count)continue;
            if(attr.updateRanges.length>=32){
                attr.clearUpdateRanges();attr.addUpdateRange(0,attr.array.length);
            }else if(last&&last.start+last.count===slot*size)last.count+=size;
            else attr.addUpdateRange(slot*size,size);
        }
    }
    function write({buffer,slot,entry}){
        const {a,b}=entry,{n,attributes}=buffer,k=slot*2*n;
        if(b.s<a.s){row(buffer,k,b);row(buffer,k+n,a);}else{row(buffer,k,a);row(buffer,k+n,b);}
        touch(n,slot,attributes);
    }
    function show(buffer,entry){
        const {slots,free,mesh,n}=buffer,slot=free.pop()??slots.length;
        const mark={buffer,slot,entry};
        slots[slot]=mark;active.set(entry.id,mark);
        write(mark);
        mesh.visible=true;
        mesh.geometry.setDrawRange(0,slots.length*(n-1)*6);
    }
    function hide({buffer,slot,entry}){
        const {slots,free,mesh,pos,n}=buffer;
        active.delete(entry.id);slots[slot]=null;free.push(slot);
        pos.array.fill(0,slot*6*n,(slot+1)*6*n);touch(n,slot,[pos]);
        if(free.length===slots.length){
            slots.length=free.length=0;mesh.visible=false;
            mesh.geometry.setDrawRange(0,0);
        }
    }
    function evict(id){
        const mark=active.get(id);
        if(mark)hide(mark);
    }
    function append(a,b){
        const entry=history.put(a,b,evict),old=active.get(entry.id);
        if(old?.buffer===detail){old.entry=entry;write(old);return;}
        if(old)hide(old);
        if(!available(detail)){
            const mark=detail.slots[cursor++%capacity],e=mark.entry;
            hide(mark);
            if(focus&&inRange(e,focus)&&valid(e.a)&&valid(e.b))show(compact(),e);
        }
        show(detail,entry);
    }
    function valid(p){
        return earth.rutAt(p.x,p.z)&&!earth.landscapeAt(p.x,p.z)&&!earth.bedAt(p.x,p.z)&&!earth.stairAt?.(p.x,p.z);
    }
    const distance2=(e,at)=>(e.a.x-at.x)**2+(e.a.z-at.z)**2;
    const inRange=(e,at)=>distance2(e,at)<34*34;
    const pending=[];
    let next=0,rescan=false;
    function stream(at){
        focus={x:at.x,z:at.z};rescan=false;
        pending.length=next=0;
        const buckets=Array.from({length:17},()=>[]),full=new Set();
        for(const mark of active.values()){
            const e=mark.entry;
            if(!inRange(e,at)||history.stamps.get(e.id)!==e)hide(mark);
            // Don't change the relief of a visible strip every five metres.
            else if(mark.buffer===detail&&distance2(e,at)<12*12)full.add(e);
        }
        for(const e of history.stamps.values()){
            const d=distance2(e,at);
            if(d<34*34&&!full.has(e))buckets[Math.floor(Math.sqrt(d)/2)].push(e);
        }
        for(const bucket of buckets)for(let i=bucket.length-1;i>=0;i--){
            const e=bucket[i];
            if(full.size<capacity){
                if(active.has(e.id)||valid(e.a)&&valid(e.b))full.add(e);
            }else if(!active.has(e.id))pending.push(e);
        }
        // Transfer visible stamps immediately. Only unseen history is queued.
        for(const mark of detail.slots){
            if(mark&&!full.has(mark.entry)){
                hide(mark);show(compact(),mark.entry);
            }
        }
        for(const e of full){
            const mark=active.get(e.id);
            if(mark?.buffer===detail)continue;
            if(mark)hide(mark);
            show(detail,e);
        }
    }
    function refresh(at){
        if(at&&(rescan||!focus||(at.x-focus.x)**2+(at.z-focus.z)**2>25))stream(at);
        // Spread the cost of restoring a heavily worked area across frames.
        const end=Math.min(next+256,pending.length);
        for(;next<end;next++){
            const e=pending[next];
            if(!active.has(e.id)&&history.stamps.get(e.id)===e&&valid(e.a)&&valid(e.b))show(compact(),e);
        }
        const streamed=wild!==earth.wildRevision,single=wild+1===earth.wildRevision;
        wild=earth.wildRevision;
        if(!streamed&&revision===earth.terrainRevision&&edit===earth.revision)return;
        const change=!streamed&&earth.machineBoundsSince?.(revision,edit);
        const wildChange=single&&revision===earth.terrainRevision&&edit===earth.revision?earth.wildBounds:null;
        if(!streamed&&!change){
            // Undoing a levelling stroke can expose previously hidden ruts.
            rescan=true;
        }
        for(const mark of active.values()){
            const {a,b}=mark.entry;
            if(wildChange&&(a.x<wildChange.x0||a.z<wildChange.z0||a.x>wildChange.x1||a.z>wildChange.z1))continue;
            if(change&&(Math.max(a.x,b.x)<change.x0||Math.max(a.z,b.z)<change.z0||
                Math.min(a.x,b.x)>change.x1||Math.min(a.z,b.z)>change.z1))continue;
            if(!valid(a)||!valid(b))hide(mark);
            else if(streamed||revision!==earth.terrainRevision)write(mark);
        }
        revision=earth.terrainRevision;edit=earth.revision;
    }
    return {append,refresh};
}

// One draw for the entire spray. Soil fragments rotate while airborne and
// flatten on the local slope. Use a private random stream, independent of play.
function tyreSpray(THREE,scene,ground){
    const eco=lowTrackBudget(),capacity=eco?44:112;
    const pool=Array.from({length:capacity},()=>({age:Infinity,life:0}));
    const clods=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
        new THREE.MeshLambertMaterial({flatShading:true}),capacity);
    clods.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    clods.name='tyre-spray';clods.visible=false;clods.frustumCulled=false;
    clods.receiveShadow=true;clods.userData.skipSunCast=true;scene.add(clods);
    const model=new THREE.Object3D(),colour=new THREE.Color(),dirtTint=[.113,.056,.023];
    let next=0,seed=12489,awake=false;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    // tint — цвет комьев (песок светлее грязи); без него — тёмная земля.
    function emit(x,y,z,yaw,side,speed,mud,tint=null){
        const force=Math.min(1,Math.abs(speed)/4)*Math.sqrt(mud);
        const s=Math.sin(yaw),c=Math.cos(yaw);
        const count=eco?1:1+Math.floor(2.5*force);
        for(let k=0;k<count;k++){
            const d=pool[next++%capacity];
            const lateral=side*(.26+force*(.55+rand()*1.24));
            const back=Math.sign(speed)*(.28+force*(.98+rand()*1.83));
            const rim=side*(.07+.13*rand());
            d.x=x+c*rim;d.y=y;d.z=z-s*rim;d.age=0;
            d.vx=c*lateral-s*back;d.vz=-s*lateral-c*back;
            d.vy=.58+force*(1.06+rand()*2.15);
            d.spin=(rand()-.5)*31;
            d.size=.01+(.022+.033*force)*rand()**2;
            d.tone=.46+.95*rand();d.landed=false;d.tint=tint;
            d.life=1.3+rand()*2;
        }
        awake=true;
    }
    function update(dt){
        if(!awake)return;
        let count=0;
        for(const d of pool){
            if(d.age>=d.life)continue;
            d.age+=dt;
            if(!d.landed){
                d.x+=d.vx*dt;d.z+=d.vz*dt;
                d.y+=(d.vy-4.905*dt)*dt;d.vy-=9.81*dt;
                const floor=ground(d.x,d.z);
                if(d.y<=floor){d.landed=true;d.y=floor+d.size*.22;}
            }
            const size=d.size*Math.min(1,Math.max(0,d.life-d.age)*2);
            model.position.set(d.x,d.y,d.z);
            model.rotation.set(d.landed?0:d.spin*d.age,d.spin,d.landed?0:d.spin*d.age*.7);
            model.scale.set(size*1.32,size*(d.landed?.42:.86),size);
            model.updateMatrix();clods.setMatrixAt(count,model.matrix);
            const t=d.tint||dirtTint;
            clods.setColorAt(count++,colour.setRGB(t[0]*d.tone,t[1]*d.tone,t[2]*d.tone));
        }
        clods.count=count;awake=clods.visible=count>0;
        if(count)clods.instanceMatrix.needsUpdate=clods.instanceColor.needsUpdate=true;
    }
    return {emit,update};
}
