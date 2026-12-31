'use strict';

// Interior trim (31.12.2026): skirting boards, a small cornice and a ceiling in every
// closed room of a player's house. All of it is one mesh with one plain material and no
// pictures. The ceiling faces only downwards: from above, where the game camera usually
// looks, it is not drawn at all, and from inside or through a window there is no sky
// where the ceiling should be. Trim is only drawn: collisions and tools ignore it.
const interiorTrim=Object.freeze({
    // [distance from the wall, height from the floor], bottom to top
    skirting:[[.016,0],[.016,.068],[.011,.082],[.004,.09],[0,.09]],
    // [distance from the wall, height from the ceiling], bottom to top
    cornice:[[0,-.075],[.012,-.075],[.018,-.055],[.05,-.018],[.055,-.004],[0,-.004]],
    white:0xf3f0e9,ceiling:0xf7f5f0
});

// Cells of closed rooms: a flood over the slab that never leaves it except through a wall.
// Balconies, terraces and garages (their gate) get no trim.
function interiorCells(earth){
    const seen=new Set(),out=new Map();
    for(const seed of earth.landscape.values()){
        if(seed.type!=='foundation'||seen.has(seed))continue;
        const room=[seed];seen.add(seed);let closed=true;
        for(let i=0;i<room.length;i++){
            const c=room[i];if(c.balcony)closed=false;
            for(const [key,nx,nz] of [[wallKey(c.x,c.z,'x'),c.x,c.z-1],[wallKey(c.x,c.z+1,'x'),c.x,c.z+1],
                [wallKey(c.x,c.z,'z'),c.x-1,c.z],[wallKey(c.x+1,c.z,'z'),c.x+1,c.z]]){
                const w=earth.walls.get(key);
                if(w&&Math.abs(w.deck-c.deck)<.01){if(w.gate)closed=false;continue;}
                const n=earth.foundationAt(nx,nz);
                if(!n||Math.abs(n.deck-c.deck)>.01){closed=false;continue;}
                if(!seen.has(n)){seen.add(n);room.push(n);}
            }
        }
        if(closed)for(const c of room)out.set(c.x+','+c.z,c);
    }
    return out;
}

// g: geometry builder of cottage-garden.js. hidden(key): the wall is cut away with its storey;
// low(key): it is lowered to a kerb; hole(key): its door or window; appearing(record): it fades in.
function layInteriorTrim(THREE,g,earth,{hiddenCell=()=>false,hidden=()=>false,low=()=>false,hole=()=>null,appearing=()=>false}={}){
    const cells=interiorCells(earth),hw=wallWidth/2,{white,ceiling}=interiorTrim;
    const V=(x,y,z)=>new THREE.Vector3(x,y,z);
    const wallAt=(x,z,axis,deck)=>{const key=wallKey(x,z,axis),w=earth.walls.get(key);return w&&!hidden(key)&&Math.abs(w.deck-deck)<.01?key:null;};
    for(const c of cells.values()){
        if(hiddenCell(c))continue;
        g.fading=appearing(c);
        const top=c.deck+(c.ceiling??wallHeight)-.004;
        // anticlockwise from below: the front of the quad looks down
        g.quad(...[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([a,b])=>g.point(V(c.x+a,top,c.z+b),ceiling)));
        // the four walls of the cell: n points from the wall into the room, t runs along the wall
        for(const [wx,wz,axis,nx,nz] of [[c.x,c.z,'x',0,1],[c.x,c.z+1,'x',0,-1],[c.x,c.z,'z',1,0],[c.x+1,c.z,'z',-1,0]]){
            const key=wallAt(wx,wz,axis,c.deck);if(!key)continue;
            const w=earth.walls.get(key),tx=nz,tz=-nx,gap=hole(key),kerb=low(key),height=w.ceiling??wallHeight;
            const ends=[-1,1].map(s=>{
                const ox=c.x+tx*s,oz=c.z+tz*s;
                // a wall across this end, on our side: the profiles meet in the inner corner
                const across=wallAt(tx?c.x+Number(tx*s>0):c.x,tz?c.z+Number(tz*s>0):c.z,axis==='x'?'z':'x',c.deck);
                if(across)return {s,at:.5-hw,miter:-1,next:across};
                const along=wallAt(wx+tx*s,wz+tz*s,axis,c.deck);
                if(along)return {s,at:.5,miter:0,next:along};
                // the wall turns away from us around an outer corner of the room
                const bx=ox-nx,bz=oz-nz,away=wallAt(tx?c.x+Number(tx*s>0):bx,tz?c.z+Number(tz*s>0):bz,axis==='x'?'z':'x',c.deck);
                return away?{s,at:.5+hw,miter:1,next:away}:{s,at:.5,miter:0,next:null};
            });
            const run=(profile,base,joined)=>{
                const at=(p,e)=>{const l=e.s*(e.at+e.miter*p[0]),d=-.5+hw+p[0];return g.point(V(c.x+tx*l+nx*d,base+p[1],c.z+tz*l+nz*d),white);};
                for(let i=0;i<profile.length-1;i++)
                    g.quad(at(profile[i],ends[1]),at(profile[i+1],ends[1]),at(profile[i+1],ends[0]),at(profile[i],ends[0]));
                // a flat end where the neighbour carries no trim (a doorway, a lowered wall)
                for(const e of ends)if(!joined(e)){
                    const ring=profile.map(p=>at(p,e));
                    for(let i=1;i<ring.length-1;i++)e.s>0?g.tri(ring[0],ring[i+1],ring[i]):g.tri(ring[0],ring[i],ring[i+1]);
                }
            };
            const doorway=k=>{const h=hole(k);return !!h&&h.bottom<.12;};
            if(!doorway(key))run(interiorTrim.skirting,c.deck,e=>e.miter!==0||e.next&&!doorway(e.next));
            if(!kerb&&!(gap&&height-gap.top<.08))run(interiorTrim.cornice,c.deck+height,e=>e.next&&!low(e.next));
        }
    }
    g.fading=false;
}

// White satin paint. The room lamp hangs 35 cm under the ceiling and would burn a white
// hole in it, so the light that reaches a face looking down is compressed.
function interiorTrimMaterial(THREE){
    const material=new THREE.MeshLambertMaterial({vertexColors:true});
    material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
            if(inverseTransformDirection(normal,viewMatrix).y<-.9){
                reflectedLight.directDiffuse*=.5/(.5+reflectedLight.directDiffuse);
                // the sky model bounces brown soil light from below; indoors it is the pale room itself
                reflectedLight.indirectDiffuse=mix(reflectedLight.indirectDiffuse,vec3(dot(reflectedLight.indirectDiffuse,vec3(.3333))),.8)*1.7;
            }`);
    };
    material.customProgramCacheKey=()=>'interior-trim-1';
    return material;
}

// Varnish on parquet, laminate, tiles and marble: a soft glint of the sun and of the room
// lamp, and the sky seen at a low angle. No reflection pictures: they broke sun shadows once.
const floorShine=Object.freeze({wood:.6,tile:.75,soft:0,
    rustic_boards:0,old_wooden_floor_03:.25,dark_wooden_planks:.25,slate_floor_03:.3,patio_tiles:.2,
    terracotta_floor_tiles:.4,checkered_pavement_tiles:.25,square_floor:.3,floor_tiles_04:.4,marble_01:1,white_stucco:.8});
function floorGloss(layer){
    if(layer.startsWith('marble'))return 1;
    if(layer.startsWith('laminate'))return .6;
    const id=layer.slice(6),info=decorFloors[id];
    return info?floorShine[id]??floorShine[info.group]:0;
}
function floorMaterial(THREE,layer,options){
    // phones and tablets are at their limit: there the floor stays matte, as before
    const gloss=decorDetail().mobile?0:floorGloss(layer);
    if(!gloss)return new THREE.MeshLambertMaterial(options);
    const material=new THREE.MeshPhongMaterial({...options,shininess:45,specular:new THREE.Color().setScalar(.06*gloss)});
    material.userData.gloss=gloss;
    // the strength is a uniform, so all floors share one program
    material.onBeforeCompile=shader=>{
        shader.uniforms.floorGloss={value:gloss};
        shader.fragmentShader='uniform float floorGloss;\n'+shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
            #ifdef USE_LIGHT_PROBES
                float grazing=1.-saturate(dot(normal,normalize(vViewPosition)));
                vec3 mirrored=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
                reflectedLight.indirectSpecular+=floorGloss*(.03+.5*grazing*grazing*grazing)*max(shGetIrradianceAt(mirrored,lightProbe),0.)*RECIPROCAL_PI;
            #endif`);
    };
    material.customProgramCacheKey=()=>'floor-gloss-1';
    return material;
}
