'use strict';

// Sun shadows on phones and tablets, at almost no cost per frame.
//
// The sun never moves across the sky (weather.js changes only its colour and
// strength: day and night share one direction). So the shadow of everything that
// stands still can be drawn ONCE into the shadow map and reused for many frames.
// renderer.shadowMap.autoUpdate=false: the shadow pass runs only when
//   • the hero (or the point ahead of the camera) has gone 10 m from where the map
//     was drawn, or rose/fell 3 m;
//   • something that casts a shadow in the map moved or disappeared (a door, a car
//     driving off) — it is then left out of the map until it has stood still 30 s;
//   • the world was changed (built, dug, a tree felled): revision() changed;
//   • the graphics mode changed the map size.
// At most one redraw per 0.7 s; a change nearby waits 0.4 s to settle.
// Moving things (people, animals: skinned or morphed meshes, anything that moved
// recently) are never drawn into the map. They keep their soft blob or pose
// shadows (walk.js actorShadows, contact-shade.js mobilePoseShade).
//
// Everything that changes the shader programs (shadowMap.enabled, sun.castShadow,
// the map type) is set once at startup, before gpu-warm.js builds the programs, and
// never changes while playing. The map size and bounds are uniforms: no rebuilds.
//
// The phone variant of PCF reads 4 texels and blends them (bilinear), instead of
// the 17 reads of three.js PCF or the ~16 of PCFSoft on the PC. With a 3.5–4.7 cm
// texel the edge is as soft as the PC's.

function phoneShadowPlan({mobile=false,mode='auto',enhanced=false,webgl2=true,maxSide=4096,appleWebKit=false}={}){
    // Off: PC (its own every-frame shadow), «Эко», weak devices (≤4 GB / 2 cores /
    // WebGL 1 / small textures — render-quality.js graphicsLimits().enhanced).
    // Off on iPhone/iPad (23.12): every browser there is WebKit, which builds a new
    // video-card program on the spot, freezing the game, even with parallel building
    // (WebKit bug 251514). Programs with sun shadows are longer: the iPhone froze for
    // 0.5–2.3 s each time new things came near, and ran 24 fps instead of 33–43 on the
    // same road (black box, 23.12 22:01 by Kyiv).
    if(!mobile||mode==='eco'||!enhanced||!webgl2||maxSide<4096||appleWebKit)return {enabled:false};
    return {enabled:true,size:phoneShadowSize(mode),reach:36,lead:10,move:10,rise:3};
}
// iPhone, iPad (also an iPad that says it is a Mac), and any browser on them.
function isAppleWebKit(nav=globalThis.navigator){
    const ua=String(nav?.userAgent||'');
    return /iPhone|iPad|iPod/.test(ua)||/Macintosh/.test(ua)&&(nav?.maxTouchPoints||0)>1;
}
function phoneShadowSize(mode){return mode==='high'||mode==='ultra'?2048:1536;}

// Shadow-camera axes for a light that looks along -dir (three.js lookAt, up = +Y).
function shadowBasis(dir){
    const len=Math.hypot(dir.x,dir.y,dir.z)||1,z={x:dir.x/len,y:dir.y/len,z:dir.z/len};
    // right = up × z, then up' = z × right
    let rx=z.z,ry=0,rz=-z.x;const rl=Math.hypot(rx,rz)||1;rx/=rl;rz/=rl;
    const ux=z.y*rz-z.z*ry,uy=z.z*rx-z.x*rz,uz=z.x*ry-z.y*rx;
    return {right:{x:rx,y:ry,z:rz},up:{x:ux,y:uy,z:uz},z};
}
// Move p sideways (in the light's view) so the map's texels stay on one fixed grid
// in the world: redraws in a new place never make the edges crawl or shimmer.
function snapToTexels(p,dir,texel,out={}){
    const {right,up}=shadowBasis(dir);
    const u=right.x*p.x+right.y*p.y+right.z*p.z,v=up.x*p.x+up.y*p.y+up.z*p.z;
    const du=Math.round(u/texel)*texel-u,dv=Math.round(v/texel)*texel-v;
    out.x=p.x+right.x*du+up.x*dv;out.y=p.y+right.y*du+up.y*dv;out.z=p.z+right.z*du+up.z*dv;
    return out;
}
// Must the map be drawn again for this centre?
function shadowStale(baked,want,{move=10,rise=3}={}){
    if(!baked)return true;
    return Math.hypot(want.x-baked.x,want.z-baked.z)>move||Math.abs(want.y-baked.y)>rise;
}

// Phone PCF: 2×2 texels blended by position (4 reads instead of 17).
function phonePcfChunk(chunk){
    const start=chunk.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'),end=chunk.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )',start);
    if(start<0||end<0)return chunk;
    return chunk.slice(0,start)+`#if defined( SHADOWMAP_TYPE_PCF )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			vec2 grid = shadowCoord.xy * shadowMapSize - 0.5;
			vec2 f = fract( grid );
			vec2 uv = ( floor( grid ) + 0.5 ) * texelSize;
			shadow = mix(
				mix( texture2DCompare( shadowMap, uv, shadowCoord.z ), texture2DCompare( shadowMap, uv + vec2( texelSize.x, 0.0 ), shadowCoord.z ), f.x ),
				mix( texture2DCompare( shadowMap, uv + vec2( 0.0, texelSize.y ), shadowCoord.z ), texture2DCompare( shadowMap, uv + texelSize, shadowCoord.z ), f.x ),
				f.y );
		`+chunk.slice(end);
}

function createPhoneSunShadow(THREE,{renderer,scene,sun,plan,revision=()=>0,now=()=>performance.now()}){
    if(!plan?.enabled)return null;
    THREE.ShaderChunk.shadowmap_pars_fragment=phonePcfChunk(THREE.ShaderChunk.shadowmap_pars_fragment);
    const map=renderer.shadowMap;
    map.enabled=true;map.type=THREE.PCFShadowMap;map.autoUpdate=false;map.needsUpdate=false;
    sun.castShadow=true;sun.userData.phoneShadow=true;   // hd-render.js leaves the size alone
    sun.userData.shadowIdle=true;
    const reach=plan.reach;
    let size=plan.size;
    sun.shadow.mapSize.set(size,size);
    Object.assign(sun.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach,near:1,far:200});
    sun.shadow.camera.updateProjectionMatrix();
    // Texel 3.5–4.7 cm: same normal offset as the PC's (2.7 cm texel, .04) scaled up.
    sun.shadow.bias=-.0005;sun.shadow.normalBias=.06;

    const dir=new THREE.Vector3(),want=new THREE.Vector3(),snapped=new THREE.Vector3();
    let baked=null,lastBake=-Infinity,pending=false,pendingAt=0,lastRevision=null;
    // Things drawn into the map, with where they stood then.
    let drawn=[],snap=new Float64Array(0);
    const moved=new WeakMap();      // object → time it last moved
    const restMs=30000;             // moved less than 30 s ago → moving, left out
    const restless=new WeakSet();   // moved again after its rest: never in the map
    const stats={bakes:0,casters:0,skipped:0,lastMs:0,maxMs:0,reasons:{}};

    function moving(o,t){
        if(o.isSkinnedMesh||o.customDepthMaterial||o.userData.liveShadow||o.userData.skipSunCast)return true;
        // The sky dome and decals write no depth: they are not solid things.
        const m=Array.isArray(o.material)?o.material[0]:o.material;
        if(!m||m.depthWrite===false||m.transparent)return true;
        if(o.geometry?.morphAttributes?.position)return true;
        if(restless.has(o))return true;
        const at=moved.get(o);
        return at!==undefined&&t-at<restMs;
    }
    function request(at){
        if(!pending){pending=true;pendingAt=at;}
    }
    // The shadow pass of three.js runs inside renderer.render after the scene's
    // matrices are updated. Choose the casters there and give the flags back after.
    const render=map.render.bind(map);
    const flags=[];
    map.render=function(lights,scene_,camera){
        if(!map.needsUpdate)return render(lights,scene_,camera);
        // Another scene drawn with this renderer (a snapshot, a preview) keeps the
        // world's map as it is; the redraw waits for the world's own frame.
        if(scene_!==scene){map.needsUpdate=false;try{render(lights,scene_,camera);}finally{map.needsUpdate=true;}return;}
        const t0=now();
        const list=[];
        scene.traverseVisible(o=>{
            if(!o.castShadow||!(o.isMesh||o.isLine||o.isPoints))return;
            if(moving(o,t0)){o.castShadow=false;flags.push(o);stats.skipped++;return;}
            list.push(o);
        });
        try{render(lights,scene_,camera);}
        finally{
            for(const o of flags)o.castShadow=true;
            flags.length=0;
            sun.userData.shadowIdle=true;
        }
        // Keep watching only what is inside the map (the shadow pass also met
        // things outside it that it culled, or drew with culling off).
        const box=sun.shadow.getFrustum();let n=0;
        for(const o of list)if(inMap(o,box))list[n++]=o;
        list.length=n;
        drawn=list;snap=new Float64Array(list.length*4);
        for(let i=0;i<list.length;i++){const e=list[i].matrixWorld.elements,k=i*4;
            snap[k]=e[12];snap[k+1]=e[13];snap[k+2]=e[14];snap[k+3]=e[0]+e[2]*3+e[8]*7;}
        const ms=now()-t0;
        stats.bakes++;stats.casters=list.length;stats.lastMs=ms;stats.maxMs=Math.max(stats.maxMs,ms);
    };

    const sphere=new THREE.Sphere();
    function inMap(o,box){
        const g=o.geometry;
        if(o.isInstancedMesh){if(!o.boundingSphere)return true;sphere.copy(o.boundingSphere);}
        else if(!g)return true;
        else{if(!g.boundingSphere)g.computeBoundingSphere();sphere.copy(g.boundingSphere);}
        return box.intersectsSphere(sphere.applyMatrix4(o.matrixWorld));
    }
    function place(p){
        dir.copy(sun.userData.dir||(sun.userData.dir=sun.position.clone().sub(sun.target.position).normalize()));
        snapToTexels(p,dir,2*reach/size,snapped);
        sun.target.position.copy(snapped);
        sun.position.copy(snapped).addScaledVector(dir,100);
        sun.target.updateMatrixWorld();sun.updateMatrixWorld();
    }
    function bake(p,t,reason){
        stats.reasons[reason]=(stats.reasons[reason]||0)+1;
        place(p);
        baked={x:p.x,y:p.y,z:p.z};
        map.needsUpdate=true;lastBake=t;pending=false;
        // city.js keeps the houses behind the camera shown only for this frame.
        sun.userData.shadowIdle=false;
    }
    // Cheap per-frame check: did something drawn into the map move or vanish?
    // (matrixWorld is from the last frame — good enough, and no extra work.)
    function check(t){
        let changed=false;
        for(let i=0;i<drawn.length;i++){
            const o=drawn[i];
            if(moved.has(o)&&t-moved.get(o)<restMs)continue;
            const e=o.matrixWorld.elements,k=i*4;
            // Not o.visible: the city and the forest hide what the camera does not see
            // (and show it again for the frame that draws the map). Gone = no parent.
            if(!o.parent||e[12]!==snap[k]||e[13]!==snap[k+1]||e[14]!==snap[k+2]||
                e[0]+e[2]*3+e[8]*7!==snap[k+3]){
                if(moved.has(o))restless.add(o);
                moved.set(o,t);changed=true;
            }
        }
        if(changed)request(t);
    }
    // p: the hero (or the free camera's focus); ahead: camera's look direction.
    function update(p,ahead){
        const t=now();
        want.copy(p);
        if(ahead){const l=Math.hypot(ahead.x,ahead.z);if(l>1e-4){want.x+=ahead.x/l*plan.lead;want.z+=ahead.z/l*plan.lead;}}
        check(t);
        const r=revision();
        if(lastRevision===null)lastRevision=r;
        else if(r!==lastRevision){lastRevision=r;request(t);}
        if(t-lastBake<700)return;
        if(shadowStale(baked,want,plan))bake(want,t,baked?'walk':'start');
        else if(pending&&t-pendingAt>=400)bake(baked,t,'change');
    }
    // New graphics mode: map size is a uniform, not part of the programs.
    function setMode(mode){
        const next=phoneShadowSize(mode);
        if(next===size)return;
        size=next;sun.shadow.mapSize.set(size,size);
        sun.shadow.map?.dispose();sun.shadow.map=null;
        if(baked)bake(baked,now(),'size');
    }
    return {update,setMode,stats,bake(p){bake(p,now(),'start');},get size(){return size;},get drawn(){return drawn.length;}};
}

if(typeof module!=='undefined')module.exports={isAppleWebKit,phoneShadowPlan,phoneShadowSize,shadowBasis,snapToTexels,shadowStale,phonePcfChunk,createPhoneSunShadow};
