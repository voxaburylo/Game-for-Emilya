'use strict';
const host = document.querySelector('#scene');
const statusBox = document.querySelector('#status');
const pad = document.querySelector('#pad');
const stick = pad.querySelector('i');
const hint = document.querySelector('#hint');
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

async function getAsset(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Не удалось загрузить ' + url);
    return response;
}

function geometry(buffer) {
    const [count, indices] = new Uint32Array(buffer, 0, 2);
    const stride = 8;
    const packed = new THREE.InterleavedBuffer(new Float32Array(buffer, 8, count * stride), stride);
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.InterleavedBufferAttribute(packed, 3, 0));
    mesh.setAttribute('normal', new THREE.InterleavedBufferAttribute(packed, 3, 3));
    mesh.setAttribute('uv', new THREE.InterleavedBufferAttribute(packed, 2, 6));
    mesh.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, 8 + count * stride * 4, indices), 1));
    return mesh;
}

// A .rig is one skinned model with its key frames (district-build/export_walk_rigs.py).
function parseRig(buffer) {
    const length = new Uint32Array(buffer, 0, 1)[0];
    const info = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)));
    let at = 4 + length;
    const packed = new THREE.InterleavedBuffer(new Float32Array(buffer, at, info.vertices * 8), 8);
    at += info.vertices * 32;
    const owner = new Uint8Array(buffer, at, info.vertices);
    at += Math.ceil(info.vertices / 4) * 4;
    const skinIndex = new Uint16Array(info.vertices * 4), skinWeight = new Float32Array(info.vertices * 4);
    for (let i = 0; i < info.vertices; i++) { skinIndex[i * 4] = owner[i]; skinWeight[i * 4] = 1; }
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.InterleavedBufferAttribute(packed, 3, 0));
    mesh.setAttribute('normal', new THREE.InterleavedBufferAttribute(packed, 3, 3));
    mesh.setAttribute('uv', new THREE.InterleavedBufferAttribute(packed, 2, 6));
    mesh.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
    mesh.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
    mesh.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, at, info.indices), 1));
    return {mesh, info};
}

// One animated body. Several animals share a rig's geometry and key frames.
function makeActor(rig, material) {
    const {info} = rig;
    const bones = info.bones.map(spec => {
        const bone = new THREE.Bone();
        bone.position.fromArray(spec.position);
        return bone;
    });
    const body = new THREE.SkinnedMesh(rig.mesh, material);
    info.bones.forEach((spec, i) => (spec.parent < 0 ? body : bones[spec.parent]).add(bones[i]));
    body.bind(new THREE.Skeleton(bones));
    body.scale.setScalar(.1);
    body.frustumCulled = false;
    const from = bones.map(() => new THREE.Quaternion()), a = new THREE.Quaternion(), b = new THREE.Quaternion();
    const fromPosition = bones.map(() => new THREE.Vector3());
    const rest = new THREE.Vector3(), next = new THREE.Vector3();
    let clip = null, time = 0, blend = 1;
    function sample(frame) {
        info.bones.forEach((spec, i) => {
            const keys = spec.frames;
            let k = 0;
            while (k + 2 < keys.length && keys[k + 1] <= frame) k++;
            const span = keys[k + 1] - keys[k], t = span > 0 ? clamp((frame - keys[k]) / span, 0, 1) : 0;
            a.fromArray(spec.rotations, k * 4); b.fromArray(spec.rotations, k * 4 + 4); a.slerp(b, t);
            if (blend < 1) bones[i].quaternion.copy(from[i]).slerp(a, blend); else bones[i].quaternion.copy(a);
            if (spec.positions) {
                rest.fromArray(spec.positions, k * 3); next.fromArray(spec.positions, k * 3 + 3);
                rest.lerp(next, t);
                if (blend < 1) bones[i].position.copy(fromPosition[i]).lerp(rest, blend); else bones[i].position.copy(rest);
            }
        });
    }
    return {
        body,
        // rate is in key frames per second; the files are authored at info.fps.
        play(name, rate, dt) {
            if (name !== clip) {
                const locomotion = (clip === 'walk' || clip === 'run') && (name === 'walk' || name === 'run');
                const phase = locomotion ? time / (info.clips[clip][1]-info.clips[clip][0]) : 0;
                bones.forEach((bone,i)=>{from[i].copy(bone.quaternion);fromPosition[i].copy(bone.position);});
                blend = clip ? 0 : 1; clip = name; time = phase * (info.clips[name][1]-info.clips[name][0]);
            }
            const [first, last] = info.clips[name];
            time = (time + dt * rate) % (last - first);
            blend = Math.min(1, blend + dt * 5);
            sample(first + time);
        },
    };
}

// Browsers that cannot create a WebGL context can still explore the same map.
async function mapWalk(world) {
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
    host.append(canvas);
    const atlas=new Image(); atlas.src='map-ground.jpg';
    const sprites=new Image(); sprites.src='map-sprites.png';
    await Promise.all([sprites.decode(),atlas.decode()]);
    const overview=Array.from(world.plants).filter(row=>row[2].startsWith('forest_'));
    let x=-15,z=36,dx=0,dz=0,target=null,active=null;
    const fishing=fishingTrip(world,()=>({x,z}),p=>{target=p?[p.x,p.z]:null; hint.hidden=true;});
    hint.textContent='Вид сверху · веди джойстик или коснись тропы';
    document.querySelector('#center').onclick=()=>{x=-15;z=36;target=null;fishing.reset();};
    const scale=12;
    function steer(e){
        fishing.interrupt();
        const r=pad.getBoundingClientRect(), a=(e.clientX-r.left-r.width/2)/35,b=(e.clientY-r.top-r.height/2)/35;
        const d=Math.max(1,Math.hypot(a,b));dx=a/d;dz=-b/d;target=null;
        stick.style.transform='translate('+dx*24+'px,'+(-dz*24)+'px)';
    }
    pad.onpointerdown=e=>{active=e.pointerId;pad.setPointerCapture(active);steer(e);};
    pad.onpointermove=e=>{if(e.pointerId===active)steer(e);};
    pad.onlostpointercapture=()=>{active=null;dx=dz=0;stick.style.transform='';};
    canvas.onpointerup=e=>{fishing.interrupt();target=[x+(e.clientX-host.clientWidth/2)/scale,z-(e.clientY-host.clientHeight/2)/scale];};
    let last=performance.now();
    function frame(now){
        const dt=Math.min(.06,(now-last)/1000);last=now;
        let a=dx,b=dz;
        if(target){const d=Math.hypot(target[0]-x,target[1]-z);if(d<.15)target=null;else{a=(target[0]-x)/d;b=(target[1]-z)/d;}}
        const speed=4/(1+Math.max(0,riverLevel-surveyHeight(world,x,z)));
        x=clamp(x+a*speed*dt,world.x+1,world.x+world.width-2);z=clamp(z+b*speed*dt,world.z+1,world.z+world.depth-2);
        const w=host.clientWidth,h=host.clientHeight;
        if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
        ctx.fillStyle='#728975';ctx.fillRect(0,0,w,h);
        ctx.save();ctx.translate(w/2,h/2);ctx.scale(scale,-scale);ctx.translate(-x,-z);
        ctx.drawImage(atlas,world.x-.5,world.z-.5,world.width-1,world.depth-1);
        const visible=[];
        const kinds=['forest_oak','forest_birch','forest_pine','forest_spruce'];
        for(const [tx,tz,type] of overview){
            if(Math.abs(tx-x)*scale<w/2+65&&Math.abs(tz-z)*scale<h/2+90)
                visible.push([tx,tz,kinds.indexOf(type),7.4]);
        }
        visible.push([x,z,4,2.7],[-16+Math.sin(now/4000),44,5,3.15],[-10,49+Math.cos(now/3500),6,1.9]);
        visible.sort((a,b)=>b[1]-a[1]);
        for(const [tx,tz,kind,span] of visible){
            ctx.save();ctx.translate(tx,tz);ctx.scale(1,-1);
            ctx.drawImage(sprites,kind*160,0,160,160,-span*.5,-span*.78,span,span);
            ctx.restore();
        }
        fishing.update(now/1000);
        if(surveyHeight(world,x,z)<riverLevel && (a||b)){
            ctx.strokeStyle='#b8f1e6';ctx.lineWidth=.08;ctx.beginPath();
            ctx.ellipse(x,z,.6+(now%950)/950,.32+(now%950)/1800,0,0,Math.PI*2);ctx.stroke();
        }
        if(fishing.cast){
            const f=fishing.cast;
            ctx.lineWidth=.08;ctx.strokeStyle='#493b25';ctx.beginPath();ctx.moveTo(x,z);
            const tx=(x+f.x)/2,tz=(z+f.z)/2+1.2;ctx.lineTo(tx,tz);ctx.stroke();ctx.beginPath();ctx.moveTo(tx,tz);ctx.lineTo(f.x,f.z);ctx.strokeStyle='#edf9f0';ctx.stroke();
            ctx.fillStyle='#e65a38';ctx.beginPath();ctx.arc(f.x,f.z,fishing.biting?.15:.27,0,Math.PI*2);ctx.fill();
        }
        ctx.restore();requestAnimationFrame(frame);
    }
    statusBox.hidden=true;requestAnimationFrame(frame);
}

async function play() {
    const world = await (await getAsset('valley.json')).json();
    let renderer;
    try { renderer = new THREE.WebGLRenderer({antialias:true, alpha:false, powerPreference:'low-power'}); }
    catch { return mapWalk(world); }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    host.append(renderer.domElement);
    const scene = new THREE.Scene();
    const sky = new THREE.CubeTextureLoader().setPath('../district/textures/').load(
        ['east','west','up','down','south','north'].map(face=>'district_terrain_sky_'+face+'.jpg'));
    sky.colorSpace=THREE.SRGBColorSpace;
    scene.background = sky;
    scene.fog = new THREE.FogExp2(0xbdd9e3, .008);
    const camera = new THREE.PerspectiveCamera(52, 1, .12, 175);
    function resize() {
        renderer.setSize(host.clientWidth, host.clientHeight);
        camera.aspect = host.clientWidth / Math.max(1,host.clientHeight);
        camera.updateProjectionMatrix();
    }
    resize(); window.addEventListener('resize',resize);
    scene.add(new THREE.HemisphereLight(0xd8eeff,0x9d956c,1.22));
    const sun = new THREE.DirectionalLight(0xffe5af,1.85);
    sun.position.set(-40,70,22); scene.add(sun);
    const textureLoader = new THREE.TextureLoader();
    const textures = new Map();
    function texture(url) {
        if (!textures.has(url)) textures.set(url,textureLoader.loadAsync(url).then(t=>{
            t.colorSpace=THREE.SRGBColorSpace;
            t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
            return t;
        }));
        return textures.get(url);
    }
    const {width,depth} = world;
    const x0=world.x-.5, z0=world.z-.5;
    function height(i,j) {return .5+world.heights[j*width+i]*.5;}
    function ground(x,z) {
        return surveyHeight(world,x,z);
    }
    const vertices=[], uvs=[], triangles=[];
    for(let j=0;j<depth;j++) for(let i=0;i<width;i++) {
        vertices.push(i+x0,height(i,j),j+z0); uvs.push(i/(width-1),1-j/(depth-1));
        const k=j*width+i;
        if(i+1<width && j+1<depth) triangles.push(k,k+width,k+1,k+1,k+width,k+width+1);
    }
    const terrain = new THREE.BufferGeometry();
    terrain.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    terrain.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    terrain.setIndex(triangles); terrain.computeVertexNormals();
    const grain=await texture('soil-detail.jpg');
    grain.colorSpace=THREE.NoColorSpace; grain.wrapS=grain.wrapT=THREE.RepeatWrapping;
    const land = new THREE.Mesh(terrain,new THREE.MeshLambertMaterial({map:await texture('ground.jpg')}));
    land.material.onBeforeCompile=shader=>{
        shader.uniforms.soilDetail={value:grain};
        shader.vertexShader='varying vec2 soilXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nsoilXZ=position.xz;');
        shader.fragmentShader='uniform sampler2D soilDetail; varying vec2 soilXZ;\n'+shader.fragmentShader.replace('#include <map_fragment>',
            '#include <map_fragment>\nfloat grit=texture2D(soilDetail,soilXZ*.47).r+texture2D(soilDetail,vec2(soilXZ.y,-soilXZ.x)*.23).r-1.; diffuseColor.rgb*=1.+grit*.62;');
    };
    scene.add(land);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(width-1,depth-1,width-1,depth-1),new THREE.MeshPhongMaterial({transparent:true,depthWrite:false,vertexColors:true,color:0xffffff,shininess:70,specular:0xa6e2d9,envMap:sky,reflectivity:.24}));
    water.rotation.x=-Math.PI/2; water.position.set(x0+(width-1)/2,riverLevel,z0+(depth-1)/2); scene.add(water);
    const waterVerts=water.geometry.getAttribute('position'),waterColors=[];
    for(let i=0;i<waterVerts.count;i++){
        const depthHere=clamp((riverLevel-ground(water.position.x+waterVerts.getX(i),water.position.z-waterVerts.getY(i)))/2.3,0,1);
        const color=new THREE.Color(0x8fcab1).lerp(new THREE.Color(0x257e88),depthHere);
        waterColors.push(color.r,color.g,color.b,.34+.52*depthHere);
    }
    water.geometry.setAttribute('color',new THREE.Float32BufferAttribute(waterColors,4));
    const groups = new Map();
    for(const [x,z,type,rotation] of world.plants) {
        if (!groups.has(type)) groups.set(type,[]);
        groups.get(type).push([x,z,rotation]);
    }
    // Leaf and blade edges are cut out of textures that carry leaf colour under the
    // cut, so the smaller mip levels stay green and distant crowns stay steady.
    const cutout=(map,side=THREE.DoubleSide)=>new THREE.MeshLambertMaterial({map,side,alphaTest:.4});
    const breeze={value:0};
    water.material.onBeforeCompile=shader=>{
        shader.uniforms.forestTime=breeze;
        shader.vertexShader='varying vec2 riverUV;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nriverUV=position.xy;');
        shader.fragmentShader='uniform float forestTime; varying vec2 riverUV;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',
            '#include <normal_fragment_maps>\nnormal=normalize(normal+mat3(viewMatrix)*vec3(.085*cos(riverUV.x*2.4+riverUV.y+forestTime),0.,.055*sin(riverUV.y*3.2-forestTime)));');
    };
    const rigs={};
    await Promise.all([...groups.keys()].map(async type=>{
        const skin=type.startsWith('wild_')?'wild_plants':type;
        const [file,map]=await Promise.all([getAsset(type+'.mesh').then(r=>r.arrayBuffer()),texture('../district/textures/district_'+skin+'.png')]);
        // Tree crowns already carry a back for every leaf card. Drawing both sides of
        // both copies made lit and shaded leaves fight for the same pixels and flicker.
        const model=geometry(file);
        let side=type.startsWith('forest_')?THREE.FrontSide:THREE.DoubleSide;
        if(type.startsWith('wild_')&&type!=='wild_rock'){
            // Small plants are single cards: light both faces like the ground beneath.
            const count=model.getAttribute('position').count, order=Array.from(model.index.array);
            model.setAttribute('normal',new THREE.Float32BufferAttribute(new Array(count).fill([0,1,0]).flat(),3));
            for(let i=0,n=order.length;i<n;i+=3) order.push(order[i],order[i+2],order[i+1]);
            model.setIndex(order); side=THREE.FrontSide;
        }
        const entries=groups.get(type), mesh=new THREE.InstancedMesh(model,cutout(map,side),entries.length);
        const isTree=type.startsWith('forest_');
        if(isTree) mesh.material.onBeforeCompile=shader=>{
            shader.uniforms.windTime=breeze;
            shader.vertexShader='uniform float windTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\nfloat crown=smoothstep(2.,9.,position.y); transformed.x+=crown*(.065*sin(windTime+instanceMatrix[3].x*.6)+.032*sin(2.2*windTime+position.z));');
        };
        const pose=new THREE.Object3D();
        entries.forEach(([x,z,turn],i)=>{
            pose.position.set(x,ground(x,z)+.45,z);
            pose.rotation.y=turn*Math.PI/2;
            if(isTree) pose.scale.setScalar(.94+.11*(.5+.5*Math.sin(x*13+z*7)));
            pose.updateMatrix();
            mesh.setMatrixAt(i,pose.matrix);
        });
        scene.add(mesh);
    }).concat(['resident','deer','fox'].map(async type=>{
        const [file,map]=await Promise.all([getAsset(type+'.rig').then(r=>r.arrayBuffer()),
            texture('../district/textures/district_'+(type==='resident'?'resident':'wildlife_fur')+'.png')]);
        rigs[type]={rig:parseRig(file),material:new THREE.MeshLambertMaterial({map})};
    })));
    // Small contact shadows follow the feet without a second scene render.
    const pixels=new Uint8Array(32*32*4);
    for(let y=0;y<32;y++) for(let x=0;x<32;x++){
        const radius=((x-15.5)**2+(y-15.5)**2)/240;
        const offset=(y*32+x)*4;
        pixels.set([38,38,26,Math.round(92*Math.max(0,1-radius)**2)],offset);
    }
    const shadowMap=new THREE.DataTexture(pixels,32,32);
    shadowMap.magFilter=THREE.LinearFilter;shadowMap.needsUpdate=true;
    const shadeMaterial=new THREE.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
    const shadePlane=new THREE.PlaneGeometry(1,1);
    const actorShadows=[];
    const shadeAxis=new THREE.Vector3(0,0,1);
    function spawn(type){
        const actor=makeActor(rigs[type].rig,rigs[type].material);
        const shadow=new THREE.Mesh(shadePlane,shadeMaterial);
        const size=type==='fox'?.85:type==='deer'?1.8:1;
        shadow.scale.set(size,size*1.2,1);
        actorShadows.push({body:actor.body,shadow});scene.add(actor.body,shadow);
        return actor;
    }

    // Meadow turf: one tuft of leaning cards per grassy cell, swaying in the wind.
    const sway={value:0};
    if(world.turf){
        const cells=[];
        for(let j=0;j<depth-1;j++) for(let i=0;i<width-1;i++) if(world.turf[j*width+i]!=='0') cells.push([i,j,world.turf[j*width+i]==='2']);
        let seed=7;
        const random=()=>(seed=(seed*16807)%2147483647)/2147483647;
        const points=[],coords=[],faces=[];
        for(let card=0;card<7;card++){
            const angle=card?Math.PI*2*(card+random()*.5-.25)/6:0, radius=card?.26+random()*.14:0;
            const cx=radius*Math.cos(angle),cz=radius*Math.sin(angle),facing=random()*Math.PI*2;
            const half=.28+random()*.09,tall=.26+random()*.14,lean=card%2?.06+random()*.08:tall*(.9+random()*.35);
            const dx=Math.cos(facing)*half,dz=Math.sin(facing)*half,nx=-Math.sin(facing)*lean,nz=Math.cos(facing)*lean;
            const u=Math.floor(random()*2)*.5,k=points.length/3;
            points.push(cx-dx,-.03,cz-dz, cx+dx,-.03,cz+dz, cx+dx+nx,tall,cz+dz+nz, cx-dx+nx,tall,cz-dz+nz);
            coords.push(u+.004,.004, u+.496,.004, u+.496,.996, u+.004,.996);
            // Both windings: the back of a card is lit like its front.
            faces.push(k,k+1,k+2,k,k+2,k+3,k,k+2,k+1,k,k+3,k+2);
        }
        const tuft=new THREE.BufferGeometry();
        tuft.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
        tuft.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2));
        // Lit like the ground beneath, whichever way a card faces.
        tuft.setAttribute('normal',new THREE.Float32BufferAttribute(new Array(points.length/3).fill([0,1,0]).flat(),3));
        tuft.setIndex(faces);
        const blades=cutout(await texture('../district/textures/district_wild_turf.png'),THREE.FrontSide);
        blades.onBeforeCompile=shader=>{
            shader.uniforms.sway=sway;
            shader.vertexShader='uniform float sway;\n'+shader.vertexShader.replace('#include <begin_vertex>',
                `#include <begin_vertex>
                float gust=sway+instanceMatrix[3].x*.37+instanceMatrix[3].z*.23;
                transformed.x+=(sin(gust)+.4*sin(gust*2.3))*.07*uv.y;
                transformed.z+=cos(gust*.8)*.04*uv.y;`);
        };
        const turf=new THREE.InstancedMesh(tuft,blades,cells.length);
        const pose=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),slope=new THREE.Vector3(),spin=new THREE.Quaternion();
        cells.forEach(([i,j,tall],n)=>{
            const x=i+x0+.5,z=j+z0+.5;
            pose.position.set(x,ground(x,z),z);
            // Stand on the slope, then turn about it so that no two tufts match.
            slope.set(ground(x-.5,z)-ground(x+.5,z),1,ground(x,z-.5)-ground(x,z+.5)).normalize();
            pose.quaternion.setFromUnitVectors(up,slope).multiply(spin.setFromAxisAngle(up,random()*Math.PI*2));
            const size=.9+random()*.3;
            pose.scale.set(size,size*(tall?1.3:1),size); pose.updateMatrix();
            turf.setMatrixAt(n,pose.matrix);
        });
        scene.add(turf);
    }

    // Animals keep to a home range: they stand, graze, stroll and bolt from the resident.
    const habits={deer:{speed:1.18,dash:3.35,fear:4.1,range:6,walk:21,run:20},
        fox:{speed:.87,dash:2.95,fear:3.2,range:5,walk:32,run:32}};
    const animals=[['deer',-16,44],['fox',-10,49],['deer',-19.5,46.5],['deer',-27,71],['fox',-6,82]]
        .filter(([,x,z])=>ground(x,z)>5.2)
        .map(([type,x,z],n)=>({...habits[type],actor:spawn(type),home:[x,z],x,z,yaw:n*2.1,goal:null,
            wait:1+n*1.7,mood:'idle',alarm:0,velocity:0}));
    function wander(animal,dt,person){
        const fromX=animal.x-person.x,fromZ=animal.z-person.z;
        animal.alarm=Math.max(0,animal.alarm-dt);
        let fled=false;
        if(!animal.alarm&&Math.hypot(fromX,fromZ)<animal.fear){animal.alarm=5.5;fled=true;}
        if(!animal.goal){animal.wait-=dt;}
        if(fled||(!animal.goal&&animal.wait<=0)){
            let angle=fled?Math.atan2(fromZ,fromX)+(Math.random()-.5)*.65:Math.random()*Math.PI*2;
            const far=fled?3.4:1.8+Math.random()*2.4;
            let gx=animal.x+Math.cos(angle)*far,gz=animal.z+Math.sin(angle)*far;
            if(Math.hypot(gx-animal.home[0],gz-animal.home[1])>animal.range){
                angle=Math.atan2(animal.home[1]-animal.z,animal.home[0]-animal.x)+(Math.random()-.5);
                gx=animal.x+Math.cos(angle)*far;gz=animal.z+Math.sin(angle)*far;
            }
            if(ground(gx,gz)>5.2){animal.goal=[gx,gz];animal.mood=fled?'run':'walk';}
            else animal.wait=1.2;
        }
        if(animal.goal){
            const dx=animal.goal[0]-animal.x,dz=animal.goal[1]-animal.z,left=Math.hypot(dx,dz);
            if(left<.12){
                animal.velocity=0;animal.goal=null;animal.wait=3+Math.random()*5;animal.mood=Math.random()<.5?'browse':'idle';
            }else{

                const turn=((Math.atan2(dx,dz)-animal.yaw+Math.PI)%(Math.PI*2)+Math.PI*2)%(Math.PI*2)-Math.PI;
                animal.yaw+=clamp(turn,-dt*3.7,dt*3.7);
                const cruise=animal.mood==='run'?animal.dash:animal.speed;
                const desired=Math.min(cruise,Math.sqrt(7*left))*Math.max(0,Math.cos(turn));
                animal.velocity+=(desired-animal.velocity)*(1-Math.exp(-6*dt));
                const step=Math.min(left,animal.velocity*dt);
                const nx=animal.x+Math.sin(animal.yaw)*step,nz=animal.z+Math.cos(animal.yaw)*step;
                if(ground(nx,nz)>4.55){animal.x=nx;animal.z=nz;}
                else {animal.goal=null;animal.mood='idle';animal.wait=1.2;animal.velocity=0;}
            }
        }
        const {body}=animal.actor;
        body.position.set(animal.x,ground(animal.x,animal.z),animal.z);
        body.rotation.y=animal.yaw+Math.PI;
        const cadence=animal.mood==='run'?animal.run*animal.velocity/animal.dash:animal.mood==='walk'?animal.walk*animal.velocity/animal.speed:24;
        animal.actor.play(animal.mood,Math.max(7,cadence),dt);
    }
    const person=spawn('resident');
    const resident=person.body;
    resident.rotation.order='YXZ';
    const limbs=Object.fromEntries(rigs.resident.rig.info.bones.map((bone,i)=>[bone.name,resident.skeleton.bones[i]]));
    let yaw=0, pitch=.39, side=0, forward=0, look=null, joystick=null, target=null;
    const keys=new Set(), ray=new THREE.Raycaster();
    let vx=0,vz=0;
    const fishing=fishingTrip(world,()=>resident.position,p=>{
        target=p?new THREE.Vector3(p.x,ground(p.x,p.z),p.z):null;vx=vz=0;hint.hidden=true;
    });
    const float=new THREE.Mesh(new THREE.SphereGeometry(.10,12,8),new THREE.MeshPhongMaterial({color:0xff573b}));
    const rod=new THREE.Mesh(new THREE.CylinderGeometry(.017,.032,1,8),new THREE.MeshLambertMaterial({color:0x865c34}));
    const thread=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3()]),new THREE.LineBasicMaterial({color:0xe3eee6}));
    const ripple=new THREE.Mesh(new THREE.RingGeometry(.90,1,40),new THREE.MeshBasicMaterial({color:0xcaf7ee,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
    ripple.rotation.x=-Math.PI/2; scene.add(float,rod,thread,ripple);ripple.renderOrder=2;thread.renderOrder=3;
    const up=new THREE.Vector3(0,1,0),hand=new THREE.Vector3(),tip=new THREE.Vector3(),along=new THREE.Vector3();

    function reset() {
        vx=vz=0;fishing.reset();
        resident.position.set(-15,ground(-15,36),36); resident.rotation.y=Math.PI;
        yaw=0; pitch=.39; target=null;
    }
    reset(); document.querySelector('#center').onclick=reset;
    function setStick(e) {
        fishing.interrupt();
        const r=pad.getBoundingClientRect();
        let x=(e.clientX-r.left-r.width/2)/35, y=(r.top+r.height/2-e.clientY)/35;
        const mag=Math.max(1,Math.hypot(x,y)); side=x/mag;forward=y/mag;
        stick.style.transform='translate('+side*24+'px,'+(-forward*24)+'px)'; target=null;
    }
    pad.onpointerdown=e=>{if(joystick!==null)return;joystick=e.pointerId;pad.setPointerCapture(joystick);setStick(e);hint.hidden=true;};
    pad.onpointermove=e=>{if(e.pointerId===joystick)setStick(e);};
    function release() {joystick=null;side=forward=0;stick.style.transform='';}
    pad.onlostpointercapture=release;
    const canvas=renderer.domElement;
    canvas.onpointerdown=e=>{if(look)return;look={id:e.pointerId,x:e.clientX,y:e.clientY,moved:0};canvas.setPointerCapture(e.pointerId);};
    canvas.onpointermove=e=>{
        if(!look||e.pointerId!==look.id)return;
        const dx=e.clientX-look.x,dy=e.clientY-look.y;
        look.moved+=Math.hypot(dx,dy);yaw+=dx*.005;pitch=clamp(pitch+dy*.003,.16,.95);
        look.x=e.clientX;look.y=e.clientY;
    };
    canvas.onpointerup=e=>{
        if(!look||e.pointerId!==look.id)return;
        if(look.moved<7) {
            fishing.interrupt();
            const r=canvas.getBoundingClientRect();
            ray.setFromCamera({x:(e.clientX-r.left)/r.width*2-1,y:1-(e.clientY-r.top)/r.height*2},camera);
            const hit=ray.intersectObject(land)[0]; if(hit)target=hit.point;
        }
        hint.hidden=true;look=null;
    };
    canvas.onlostpointercapture=()=>{look=null;};
    window.addEventListener('keydown',e=>{keys.add(e.code);});
    window.addEventListener('keyup',e=>keys.delete(e.code));
    window.addEventListener('blur',()=>{keys.clear();release();look=null;});
    let last=0, elapsed=0;
    function frame(now) {
        const dt=Math.min(.05,(now-last)/1000);last=now;elapsed+=dt;
        const f=forward+Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
        const h=side+Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
        let dx=f*Math.sin(yaw)-h*Math.cos(yaw),dz=f*Math.cos(yaw)+h*Math.sin(yaw);
        const p=resident.position;
        if(f||h){target=null;fishing.interrupt();}
        if(target){
            dx=target.x-p.x; dz=target.z-p.z;const d=Math.hypot(dx,dz);
            if(d<.18){dx=dz=0;target=null;}else{dx/=d;dz/=d;}
        }
        const length=Math.max(1,Math.hypot(dx,dz));
        const response=1-Math.exp(-dt*(f||h||target?7:12));
        vx+=(dx/length-vx)*response;vz+=(dz/length-vz)*response;
        dx=vx;dz=vz;
        const speed=Math.hypot(dx,dz);
        let pace=0;
        if(speed>.01){
            // A light push on the stick is a stroll, a full push a jog.
            pace=3.4*Math.min(1,speed)/(1+Math.min(1.6,Math.max(0,riverLevel-ground(p.x,p.z))));
            const step=pace*dt/speed;
            const x=clamp(p.x+dx*step,x0+3,x0+width-4), z=clamp(p.z+dz*step,z0+3,z0+depth-4);
            p.x=x;p.z=z;
            const turn=((Math.atan2(dx,dz)+Math.PI-resident.rotation.y+Math.PI)%(Math.PI*2)+Math.PI*2)%(Math.PI*2)-Math.PI;
            resident.rotation.y+=clamp(turn,-dt*11,dt*11);
        }
        const floorY=ground(p.x,p.z),depthHere=riverLevel-floorY;
        const swimming=clamp((depthHere-.68)/.60,0,1);
        resident.rotation.x=-swimming*.68;
        p.y=Math.max(floorY,riverLevel-1.02)+swimming*Math.sin(elapsed*2.8)*.045;
        fishing.update(now/1000);
        const cast=fishing.cast;
        rod.visible=thread.visible=float.visible=!!cast;
        if(cast){
            resident.rotation.y=Math.atan2(cast.x-p.x,cast.z-p.z)+Math.PI;
            along.set(cast.x-p.x,0,cast.z-p.z).normalize();
            hand.copy(p).addScaledVector(along,.27);hand.y+=1.04;
            tip.copy(hand).addScaledVector(along,1.45);tip.y+=.96;
            rod.position.copy(hand).lerp(tip,.5);rod.scale.y=tip.distanceTo(hand);
            rod.quaternion.setFromUnitVectors(up,along.subVectors(tip,hand).normalize());
            float.position.set(cast.x,riverLevel+.13+Math.sin(elapsed*(fishing.biting?14:3))*(fishing.biting?.13:.03),cast.z);
            const points=thread.geometry.attributes.position;
            points.setXYZ(0,tip.x,tip.y,tip.z);points.setXYZ(1,float.position.x,float.position.y,float.position.z);
            points.needsUpdate=true;thread.frustumCulled=false;
        }
        ripple.visible=!!cast||(depthHere>.05 && pace>.08);
        if(ripple.visible){
            const wave=(elapsed*(fishing.biting?1.8:.85))%1;
            ripple.position.set(cast?cast.x:p.x,riverLevel+.026,cast?cast.z:p.z);
            ripple.scale.setScalar(.14+wave*(cast?.56:1.0));ripple.material.opacity=(1-wave)*.55;
        }
        // One walking cycle covers about 1.7 m, a jogging cycle about 3 m.
        if(pace<.2) person.play('idle',24,dt);
        else if(pace<2.2) person.play('walk',Math.max(14,24*pace/1.7),dt);
        else person.play('run',16*pace/3,dt);
        if(swimming>0){
            const stroke=Math.sin(elapsed*(pace>.2?3.1:1.5))*swimming;
            limbs.LeftArm.rotateX(.5*swimming+stroke*.8);limbs.RightArm.rotateX(.5*swimming-stroke*.8);
            limbs.LeftArm.rotateZ(-.38*swimming);limbs.RightArm.rotateZ(.38*swimming);
            limbs.Head.rotateX(swimming*.40);
        }else if(cast){
            limbs.RightArm.rotateX(.76);limbs.RightElbow.rotateX(.53);
            limbs.LeftArm.rotateX(.55);limbs.LeftElbow.rotateX(.72);
        }
        for(const animal of animals) wander(animal,dt,p);
        for(const {body,shadow} of actorShadows){
            const {x,y,z}=body.position;
            const normal=shadow.up.set(ground(x-.3,z)-ground(x+.3,z),.6,ground(x,z-.3)-ground(x,z+.3)).normalize();
            shadow.visible=ground(x,z)>=riverLevel;
            shadow.position.set(x,y+.045,z);
            shadow.quaternion.setFromUnitVectors(shadeAxis,normal);
        }
        sway.value=elapsed*1.6; breeze.value=elapsed;
        const distance=9*Math.cos(pitch);
        const cx=p.x-Math.sin(yaw)*distance,cz=p.z-Math.cos(yaw)*distance;
        camera.position.set(cx,Math.max(p.y+1.35+9*Math.sin(pitch),ground(cx,cz)+1.4),cz);
        camera.lookAt(p.x,p.y+1.4,p.z);
        renderer.render(scene,camera);requestAnimationFrame(frame);
    }
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();statusBox.hidden=false;statusBox.textContent='Система приостановила 3D. Обнови страницу для продолжения.';});
    frame(performance.now());statusBox.hidden=true;
}
play().catch(err=>{
    statusBox.hidden=false;
    statusBox.textContent='Не удалось открыть тропу. '+err.message;
    const reload=document.createElement('button');reload.textContent='Повторить';reload.onclick=()=>location.reload();statusBox.append(document.createElement('br'),reload);
});
