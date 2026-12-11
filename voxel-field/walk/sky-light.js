'use strict';

// Light from the whole sky, a soft tone curve and a fill light for rooms.
//
// Sky light: the diffuse light of a real sky photo (Poly Haven HDRI
// "kloofendal_48d_partly_cloudy", CC0) packed into 9 numbers per colour
// (spherical harmonics). The sun disc is cut out because the game has its own
// sun, and the panorama is turned so its bright side matches the game sun.
// It replaces the flat two-colour hemisphere light: walls facing away from the
// sun now get blue light from the sky above and warm light bounced off the
// ground. It costs nothing to download and almost nothing to draw, so phones
// get it too.
const skyLightSH=[
    [2.0627,2.1269,2.734],[.6615,1.1055,1.997],[.1969,.3441,.5964],[-.3732,-.526,-.8184],
    [-.6496,-.7145,-.936],[.5427,.5816,.7589],[-.3089,-.2769,-.3026],[-.3146,-.3467,-.4751],[-.2217,-.1164,-.0853]
];

// Khronos "PBR Neutral" tone curve: colours stay as painted up to bright
// highlights, so white walls stay white instead of turning grey (as ACES does).
THREE.ShaderChunk.tonemapping_pars_fragment=THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    /vec3 CustomToneMapping\( vec3 color \) \{[^}]*\}/,
    `vec3 CustomToneMapping( vec3 color ) {
        const float startCompression = 0.8 - 0.04;
        const float desaturation = 0.15;
        color *= toneMappingExposure;
        float x = min( color.r, min( color.g, color.b ) );
        float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
        color -= offset;
        float peak = max( color.r, max( color.g, color.b ) );
        if ( peak < startCompression ) return color;
        float d = 1. - startCompression;
        float newPeak = 1. - d * d / ( peak + d - startCompression );
        color *= newPeak / peak;
        float g = 1. - 1. / ( desaturation * ( peak - newPeak ) + 1. );
        return mix( color, vec3( newPeak ), g );
    }`);

function createSkyLight(THREE,scene,renderer,{sky,earth,mobile=false}={}){
    renderer.toneMapping=THREE.CustomToneMapping;
    renderer.toneMappingExposure=1;

    // Sky light. The side-to-side part is softened a little so no wall is left dull.
    const probe=new THREE.LightProbe();
    probe.sh.coefficients.forEach((c,i)=>{
        const k=i===0?1:i===1?.9:.7;
        c.fromArray(skyLightSH[i]).multiplyScalar(k);
    });
    probe.intensity=1.15;
    scene.add(probe);
    const hemisphere=scene.children.find(light=>light.isHemisphereLight);
    if(hemisphere)hemisphere.intensity=.18;   // a little green from the grass under eaves

    // Reflections for metal and glass only (lamps, taps, frames): they look black without them.
    let reflections=null;
    function makeReflections(){
        if(reflections||!sky||sky.image?.length!==6||!sky.image.every(i=>i?.complete&&i.width))return;
        const pmrem=new THREE.PMREMGenerator(renderer);
        reflections=pmrem.fromCubemap(sky).texture;pmrem.dispose();
    }

    // «White» covers and bricks are dark in their photos: bring them up to a real white.
    const brighter={'wall-cover:white_plaster_02':1.5,'wall-cover:castle_brick_02_white':1.3,'wall-cover:beige_wall_001':1.2,'wall-white-brick':1.12};
    const seen=new WeakSet();
    function tune(){
        makeReflections();
        scene.traverse(o=>{
            if(!o.isMesh)return;
            const lift=brighter[o.name];
            if(lift&&!seen.has(o.material)){seen.add(o.material);o.material.color.multiplyScalar(lift);}
            if(!reflections)return;
            for(const m of Array.isArray(o.material)?o.material:[o.material]){
                if(!m?.isMeshStandardMaterial||m.envMap||seen.has(m))continue;
                seen.add(m);
                if(m.metalness>=.4||m.transparent&&m.roughness<.2){m.envMap=reflections;m.envMapIntensity=.8;m.needsUpdate=true;}
            }
        });
    }

    // Room light: a soft lamp under the ceiling of the house you are in, or of the
    // house you look into with the walls lowered. It switches on and off smoothly.
    const lamp=new THREE.PointLight(0xfff0dc,0,8,1.4);
    lamp.castShadow=false;scene.add(lamp);
    let level=0,scan=0,house=null,houseCell='';
    function findHouse(x,z){
        const start=earth?.foundationAt(Math.round(x),Math.round(z));
        if(!start)return null;
        const key=start.x+','+start.z+':'+earth.revision;
        if(key===houseCell)return house;
        houseCell=key;
        // The floor cells joined to this one make the house; keep it small for speed.
        const queue=[start],seenCells=new Set([start.x+','+start.z]);
        let x0=start.x,x1=start.x,z0=start.z,z1=start.z;
        while(queue.length&&seenCells.size<160){
            const c=queue.pop();
            x0=Math.min(x0,c.x);x1=Math.max(x1,c.x);z0=Math.min(z0,c.z);z1=Math.max(z1,c.z);
            for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
                const n=earth.foundationAt(c.x+dx,c.z+dz),k=(c.x+dx)+','+(c.z+dz);
                if(n&&!seenCells.has(k)&&n.deck===start.deck){seenCells.add(k);queue.push(n);}
            }
        }
        house={x:(x0+x1)/2,z:(z0+z1)/2,deck:start.deck,size:Math.hypot(x1-x0+1,z1-z0+1)/2};
        return house;
    }
    function update(dt,focus){
        scan-=dt;
        if(scan<=0){scan=2;tune();}
        let want=0;
        const lowered=globalThis.loweredWalls?.size>0;
        if(earth?.walls.size){
            const h=findHouse(focus.x,focus.z);
            if(h)want=1;
            else if(lowered&&house&&Math.hypot(focus.x-house.x,focus.z-house.z)<house.size+6)want=1;
        }
        level+=(want-level)*Math.min(1,dt*3);
        if(level<.01||!house){lamp.intensity=0;return;}
        lamp.position.set(house.x,house.deck+2.25,house.z);
        lamp.distance=house.size+2.5;
        lamp.intensity=level*(5+house.size*1.5);
    }
    return {update,probe,lamp};
}
