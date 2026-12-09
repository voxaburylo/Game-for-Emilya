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

// Browsers that cannot create a WebGL context can still explore the same map.
async function mapWalk(world) {
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
    host.append(canvas);
    const atlas=new Image(); atlas.src='ground.jpg'; await atlas.decode();
    const overview=Array.from(world.plants).filter(row=>row[2].startsWith('forest_'));
    let x=-15,z=36,dx=0,dz=0,target=null,active=null;
    hint.textContent='Вид сверху · веди джойстик или коснись тропы';
    document.querySelector('#center').onclick=()=>{x=-15;z=36;target=null;};
    const scale=12;
    function steer(e){
        const r=pad.getBoundingClientRect(), a=(e.clientX-r.left-r.width/2)/35,b=(e.clientY-r.top-r.height/2)/35;
        const d=Math.max(1,Math.hypot(a,b));dx=a/d;dz=-b/d;target=null;
        stick.style.transform='translate('+dx*24+'px,'+(-dz*24)+'px)';
    }
    pad.onpointerdown=e=>{active=e.pointerId;pad.setPointerCapture(active);steer(e);};
    pad.onpointermove=e=>{if(e.pointerId===active)steer(e);};
    pad.onlostpointercapture=()=>{active=null;dx=dz=0;stick.style.transform='';};
    canvas.onpointerup=e=>{target=[x+(e.clientX-host.clientWidth/2)/scale,z-(e.clientY-host.clientHeight/2)/scale];};
    let last=performance.now();
    function frame(now){
        const dt=Math.min(.06,(now-last)/1000);last=now;
        let a=dx,b=dz;
        if(target){const d=Math.hypot(target[0]-x,target[1]-z);if(d<.15)target=null;else{a=(target[0]-x)/d;b=(target[1]-z)/d;}}
        x=clamp(x+a*4*dt,world.x+1,world.x+world.width-2);z=clamp(z+b*4*dt,world.z+1,world.z+world.depth-2);
        const w=host.clientWidth,h=host.clientHeight;
        if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
        ctx.fillStyle='#728975';ctx.fillRect(0,0,w,h);
        ctx.save();ctx.translate(w/2,h/2);ctx.scale(scale,-scale);ctx.translate(-x,-z);
        ctx.drawImage(atlas,world.x-.5,world.z-.5,world.width-1,world.depth-1);
        function dot(cx,cz,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.arc(cx,cz,r,0,Math.PI*2);ctx.fill();}
        for(const [tx,tz] of overview){if(Math.abs(tx-x)*scale<w/2+25&&Math.abs(tz-z)*scale<h/2+25){dot(tx,tz,1.6,'#335b43');dot(tx-.35,tz+.3,1.15,'#51744e');}}
        dot(-16+Math.sin(now/4000),44,0.55,'#ae744d');dot(-10,49+Math.cos(now/3500),.38,'#b95d31');
        dot(x,z,.68,'#fff');dot(x,z,.45,'#32655f');ctx.restore();requestAnimationFrame(frame);
    }
    statusBox.hidden=true;requestAnimationFrame(frame);
}

async function play() {
    const world = await (await getAsset('valley.json')).json();
    let renderer;
    try { renderer = new THREE.WebGLRenderer({antialias:false, alpha:false, powerPreference:'low-power'}); }
    catch { return mapWalk(world); }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    host.append(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xc4dbe2);
    scene.fog = new THREE.FogExp2(0xc4dbe2, .013);
    const camera = new THREE.PerspectiveCamera(52, 1, .12, 175);
    function resize() {
        renderer.setSize(host.clientWidth, host.clientHeight);
        camera.aspect = host.clientWidth / Math.max(1,host.clientHeight);
        camera.updateProjectionMatrix();
    }
    resize(); window.addEventListener('resize',resize);
    scene.add(new THREE.HemisphereLight(0xfff8e4,0x84927a,1.65));
    const sun = new THREE.DirectionalLight(0xfff0d4,1.5);
    sun.position.set(-40,70,22); scene.add(sun);
    const textureLoader = new THREE.TextureLoader();
    const textures = new Map();
    function texture(url) {
        if (!textures.has(url)) textures.set(url,textureLoader.loadAsync(url).then(t=>{
            t.colorSpace=THREE.SRGBColorSpace;
            return t;
        }));
        return textures.get(url);
    }
    const {width,depth} = world;
    const x0=world.x-.5, z0=world.z-.5;
    function height(i,j) {return .5+world.heights[j*width+i]*.5;}
    function ground(x,z) {
        const u=clamp(x-x0,0,width-1.001), v=clamp(z-z0,0,depth-1.001);
        const i=Math.floor(u), j=Math.floor(v), a=u-i, b=v-j;
        const low=height(i,j)*(1-a)+height(i+1,j)*a;
        const high=height(i,j+1)*(1-a)+height(i+1,j+1)*a;
        return low*(1-b)+high*b;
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
    const land = new THREE.Mesh(terrain,new THREE.MeshLambertMaterial({map:await texture('ground.jpg')}));
    scene.add(land);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(width-1,depth-1),new THREE.MeshLambertMaterial({color:0x78aba8}));
    water.rotation.x=-Math.PI/2; water.position.set(x0+(width-1)/2,4.38,z0+(depth-1)/2); scene.add(water);
    const groups = new Map();
    for(const [x,z,type,rotation] of world.plants) {
        if (!groups.has(type)) groups.set(type,[]);
        groups.get(type).push([x,z,rotation]);
    }
    const actors={};
    await Promise.all([...groups.keys(),'resident','deer','fox'].map(async type=>{
        const actor=!groups.has(type);
        const skin=actor?(type==='resident'?'resident':'wildlife_fur'):type.startsWith('wild_')?'wild_plants':type;
        const [file,map]=await Promise.all([getAsset(type+'.mesh').then(r=>r.arrayBuffer()),texture('../district/textures/district_'+skin+'.png')]);
        const model=geometry(file);
        const material=new THREE.MeshLambertMaterial({map,side:THREE.DoubleSide,alphaTest:actor?0:.45});
        if(actor) {
            const mesh=new THREE.Mesh(model,material);
            mesh.scale.setScalar(.1); scene.add(mesh); actors[type]=mesh;
        } else {
            const entries=groups.get(type), mesh=new THREE.InstancedMesh(model,material,entries.length);
            const pose=new THREE.Object3D();
            entries.forEach(([x,z,turn],i)=>{
                pose.position.set(x,ground(x,z)+.45,z);
                pose.rotation.y=turn*Math.PI/2; pose.updateMatrix();
                mesh.setMatrixAt(i,pose.matrix);
            });
            scene.add(mesh);
        }
    }));
    const resident=actors.resident;
    let yaw=0, pitch=.39, side=0, forward=0, look=null, joystick=null, target=null;
    const keys=new Set(), ray=new THREE.Raycaster();
    function reset() {
        resident.position.set(-15,ground(-15,36),36); resident.rotation.y=0;
        yaw=0; pitch=.39; target=null;
    }
    reset(); document.querySelector('#center').onclick=reset;
    function setStick(e) {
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
    let last=0, gait=0, elapsed=0;
    function frame(now) {
        const dt=Math.min(.05,(now-last)/1000);last=now;elapsed+=dt;
        const f=forward+Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
        const h=side+Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
        let dx=f*Math.sin(yaw)-h*Math.cos(yaw),dz=f*Math.cos(yaw)+h*Math.sin(yaw);
        const p=resident.position;
        if(f||h)target=null;
        if(target){
            dx=target.x-p.x; dz=target.z-p.z;const d=Math.hypot(dx,dz);
            if(d<.18){dx=dz=0;target=null;}else{dx/=d;dz/=d;}
        }
        const speed=Math.hypot(dx,dz);
        if(speed>.01){
            const step=3.5*dt/Math.max(1,speed);
            const x=clamp(p.x+dx*step,x0+3,x0+width-4), z=clamp(p.z+dz*step,z0+3,z0+depth-4);
            if(ground(x,z)>4.4){p.x=x;p.z=z;}else target=null;
            resident.rotation.y=Math.atan2(dx,dz)+Math.PI;gait+=dt*9;
        }
        p.y=ground(p.x,p.z)+(speed>.01?Math.abs(Math.sin(gait))*.055:0);
        for(const [name,x,z,rate] of [['deer',-16,44,.19],['fox',-10,49,.32]]){
            const animal=actors[name],t=elapsed*rate;
            const ax=x+1.3*Math.sin(t),az=z+1.8*Math.cos(t);
            animal.position.set(ax,ground(ax,az),az); animal.rotation.y=Math.atan2(1.3*Math.cos(t),-1.8*Math.sin(t))+Math.PI;
        }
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
