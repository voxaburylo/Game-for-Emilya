'use strict';

// Bake shade in world XZ. Soil, beds and paving sample the same continuous image
// as they follow the terrain, including patches whose mesh is rebuilt by digging.
function createGardenLight(THREE,scene,world,ground,sun,options={}){
    sun.color.setHex(0xffd9a0);
    sun.intensity=2.55;
    sun.position.set(-38,92,26);
    const sky=scene.children.find(light=>light.isHemisphereLight);
    if(sky){
        sky.color.setHex(0xdceafb);
        sky.groundColor.setHex(0xb09a73);
        sky.intensity=.92;
    }
    if(scene.fog?.isFogExp2){
        scene.fog.color.setHex(0xcfe0e6);
        scene.fog.density=.0048;
    }

    // One fixed-size GPU texture follows the camera. Cache baked shadow tiles
    // on the CPU only while their chunk is active. The margin keeps branches
    // crossing a chunk border, without loading neighbours or re-projecting trees.
    const px=4,pz=4,span=128,resolution=span*px;
    const tile=(x0,z0,side)=>({x0,z0,resolution:side*px,pixels:new Uint8Array((side*px)**2*2)});
    const home=tile((world.valley||world).x-8,(world.valley||world).z-8,span);
    const bounds=new THREE.Vector4(home.x0,home.z0,1/span,1/span);
    const output=new Uint8Array(resolution*resolution*4);
    const texture=new THREE.DataTexture(output,resolution,resolution,THREE.RGBAFormat);
    let dirty=true;
    texture.minFilter=THREE.LinearMipmapLinearFilter;
    texture.magFilter=THREE.LinearFilter;
    texture.generateMipmaps=true;
    texture.name='Garden canopy shade';
    const rayX=-sun.position.x/sun.position.y,rayZ=-sun.position.z/sun.position.y;
    // The streamed mesh already holds heights. Avoid re-running the full
    // terrain and road generators several times for every branch of a tree.
    function elevation(chunk,x,z){
        if(!chunk)return ground(x,z);
        const n=world.frontier.size,h=chunk.heights;
        const a=Math.max(0,Math.min(x-chunk.x,n)),b=Math.max(0,Math.min(z-chunk.z,n));
        const i=Math.min(a|0,n-1),j=Math.min(b|0,n-1),u=a-i,v=b-j,k=i+j*(n+1);
        return u+v<=1?h[k]*(1-u-v)+h[k+1]*u+h[k+n+1]*v:
            h[k+n+2]*(u+v-1)+h[k+1]*(1-v)+h[k+n+1]*(1-u);
    }
    function projected(chunk,x,z,height){
        // Intersect the sun ray with the surveyed slope; shadows on rising ground shorten.
        const top=elevation(chunk,x,z)+height;
        let drop=height;
        for(let i=0;i<3;i++){
            const floor=elevation(chunk,x+rayX*drop,z+rayZ*drop);
            drop=Math.max(0,Math.min(height*2.4,drop*.4+(top-floor)*.6));
        }
        return [x+rayX*drop,z+rayZ*drop];
    }

    // A dab is an elliptical patch of partial cover. Red stores direct canopy shade
    // and green stores local contact shade at the trunk, feet of shrubs, and rocks.
    function dab(target,x,z,radiusX,radiusZ,angle,density,contact=0){
        const {pixels,resolution,x0,z0}=target;
        const cos=Math.cos(angle),sin=Math.sin(angle);
        const rx=Math.hypot(radiusX*cos,radiusZ*sin),rz=Math.hypot(radiusX*sin,radiusZ*cos);
        const firstX=Math.max(0,Math.floor((x-rx-x0)*px)),lastX=Math.min(resolution-1,Math.ceil((x+rx-x0)*px));
        const firstZ=Math.max(0,Math.floor((z-rz-z0)*pz)),lastZ=Math.min(resolution-1,Math.ceil((z+rz-z0)*pz));
        for(let iz=firstZ;iz<=lastZ;iz++){
            const dz=z0+(iz+.5)/pz-z;
            for(let ix=firstX;ix<=lastX;ix++){
                const dx=x0+(ix+.5)/px-x;
                const u=(cos*dx+sin*dz)/radiusX,v=(-sin*dx+cos*dz)/radiusZ;
                const fade=1-u*u-v*v;
                if(fade<=0)continue;
                const weight=fade*fade*(3-2*fade);
                const n=2*(iz*resolution+ix);
                pixels[n]+=Math.round((255-pixels[n])*density*weight);
                pixels[n+1]+=Math.round((255-pixels[n+1])*contact*weight);
            }
        }
    }
    function hash(x,z,index){
        const v=Math.sin(x*127.1+z*311.7+index*74.7)*43758.5453;
        return v-Math.floor(v);
    }

    // Crown dimensions and offsets are measured from the same local meshes as the trees.
    const crowns={
        forest_oak:[6.4,3.5,1.55],forest_birch:[7.1,1.9,.65],
        forest_spruce:[8.5,1.65,.15],forest_pine:[9.5,2.20,-.12],
        willow:[4.2,2.12,0],tree:[5.8,2.5,0]
    };
    function paintPlant({x,z,type,height,radius,rotation=0,scale=1},target=home){
        if(type==='rock'||type==='shrub'||type==='rose'){
            const r=radius??(type==='rock'?.96*scale:type==='rose'?.43:.71);
            const [sx,sz]=projected(target.chunk,x,z,height??(type==='rock'?.52:.38));
            dab(target,sx,sz,r*.95,r*.78,rotation,.52);
            dab(target,x,z,r*.90,r*.72,rotation,.38,.70);
            return;
        }
        const crown=crowns[type];
        if(!crown)return;
        const h=height??crown[0]*scale,r=radius??crown[1]*scale;
        const conifer=type==='forest_pine'||type==='forest_spruce';
        const offset=crown[2]*scale,cx=x+Math.sin(rotation)*offset,cz=z+Math.cos(rotation)*offset;
        const [tx,tz]=projected(target.chunk,x,z,h*.42);
        const dx=tx-x,dz=tz-z,len=Math.hypot(dx,dz);
        dab(target,x,z,r*.54,r*.49,rotation,.12,.53);
        dab(target,x,z,r*.18+.15,r*.14+.14,rotation,.24,.63);
        dab(target,x+dx*.48,z+dz*.48,len*.56+.16,.15+r*.042,Math.atan2(dz,dx),.52);

        // Gaps between uneven boughs let patches of sunlight through. Conifer
        // rings narrow higher up; willow and oak spread around a lower, broader dome.
        const rings=conifer?4:2;
        for(let ring=0;ring<rings;ring++){
            const t=ring/(rings-1),y=h*(conifer?.40+.49*t:.52+.22*t);
            const [bx,bz]=projected(target.chunk,cx,cz,y);
            const spread=r*(conifer?1-.67*t:1-.31*t);
            dab(target,bx,bz,spread*.84,spread*.75,rotation,conifer?.32:.34);
            const count=conifer?6:10;
            for(let i=0;i<count;i++){
                const k=ring*count+i,seed=hash(x,z,k);
                const a=rotation+6.28318*(i+.48*ring+.32*seed)/count;
                const radial=spread*(.43+.47*seed);
                const lx=bx+Math.cos(a)*radial,lz=bz+Math.sin(a)*radial;
                const soft=spread*(.39+.24*hash(x,z,k+43));
                dab(target,lx,lz,soft*1.22,soft*.78,a,.53);
                // A smaller leaf cluster at the outer edge breaks up the silhouette.
                dab(target,lx+Math.cos(a+.48)*soft*.70,lz+Math.sin(a+.48)*soft*.70,
                    soft*.51,soft*.32,a-.55,.37);
            }
        }
    }
    function bakeForest(){
        for(const [x,z,type,rotation] of world.plants){
            if(options.exclude?.(x,z,type))continue;
            if(crowns[type])paintPlant({x,z,type,rotation:rotation*Math.PI/2,scale:.94+.11*(.5+.5*Math.sin(x*13+z*7))});
            else if(type==='wild_rock')paintPlant({x,z,type:'rock',rotation:rotation*Math.PI/2});
        }
    }
    bakeForest();
    const surveyed=home.pixels.slice(),permanent=[];
    let landscapeKey='',editable=[];
    function repaint(){
        home.pixels.set(surveyed);
        for(const plant of permanent)paintPlant(plant);
        for(const plant of editable)paintPlant(plant);
        dirty=true;
    }
    function syncLandscape(landscape){
        const items=[];
        for(const cell of landscape.values()){
            if(cell.type==='willow'){
                const shapeHash=typeof cottageShapes==='undefined'?hash:cottageShapes.hash;
                items.push({type:'willow',x:cell.x,z:cell.z,scale:.91+.28*shapeHash(cell.x,cell.z,7),
                    rotation:shapeHash(cell.x,cell.z,14)*6.28318});
            }else if(cell.type==='flowers'&&cell.flowers==='rose'){
                items.push({type:'rose',x:cell.x,z:cell.z});
            }
        }
        const key=items.map(p=>p.x+','+p.z+','+p.type).join('|');
        if(key===landscapeKey)return;
        editable=items;landscapeKey=key;repaint();
    }
    const cache=new WeakMap();
    function forestTile(chunk){
        const target=tile(chunk.x-8,chunk.z-8,world.frontier.size+16);
        target.chunk=chunk;
        for(const p of chunk.props){
            if(p.grove&&!chunk.near||options.exclude?.(p.x,p.z,p.type))continue;
            paintPlant({x:p.x,z:p.z,type:p.kind===4?'rock':p.type,
                rotation:p.turn*Math.PI/2,scale:p.scale},target);
        }
        return target;
    }
    function composite(tile){
        const dx=(tile.x0-bounds.x)*px,dz=(tile.z0-bounds.y)*pz;
        const endX=Math.min(tile.resolution,resolution-dx),endZ=Math.min(tile.resolution,resolution-dz);
        for(let z=Math.max(0,-dz);z<endZ;z++){
            const row=(z+dz)*resolution+dx;
            for(let x=Math.max(0,-dx);x<endX;x++){
                const i=(z*tile.resolution+x)*2;
                if(!(tile.pixels[i]|tile.pixels[i+1]))continue;
                const j=(row+x)*4;
                output[j]=Math.max(output[j],tile.pixels[i]);
                output[j+1]=Math.max(output[j+1],tile.pixels[i+1]);
            }
        }
    }
    let revision=0,active=new Set(),next=new Set();
    function focus(x,z,chunks){
        const left=Math.round(x/16)*16-span/2,top=Math.round(z/16)*16-span/2;
        if(left!==bounds.x||top!==bounds.y){
            bounds.set(left,top,1/span,1/span);
            dirty=true;
        }
        next.clear();
        for(const c of chunks.values()){
            if(!c.props.length)continue;
            const end=world.frontier.size+8;
            if(c.x+end<left||c.z+end<top||c.x-8>left+span||c.z-8>top+span)continue;
            next.add(c);
            const old=cache.get(c);
            // A previously unloaded chunk can come back with a cached patch.
            if(old&&!active.has(c))dirty=true;
            // Only dense grove extras change at the near/far threshold.
            const hasGrove=old?.hasGrove??c.props.some(p=>p.grove);
            const near=hasGrove&&c.near;
            if(old&&old.near===near&&old.revision===revision)continue;
            // On a tree cut, only re-bake the chunk that contained the tree.
            // Saved plots can have the same number of cuts on different
            // trees. Record the changed indices, not only the count.
            let cuts='';
            if(options.exclude)for(let i=0;i<c.props.length;i++){
                const p=c.props[i];
                if(options.exclude(p.x,p.z,p.type))cuts+=i+',';
            }
            if(old&&old.near===near&&old.cuts===cuts){old.revision=revision;continue;}
            const patch=forestTile(c);
            cache.set(c,{patch,hasGrove,near,cuts,revision});
            if(old)dirty=true;
            if(!dirty){composite(patch);texture.needsUpdate=true;}
        }
        // Remove stale shade on stream eviction even without a focus snap.
        for(const c of active)if(!next.has(c)){dirty=true;break;}
        const previous=active;active=next;next=previous;next.clear();
        if(!dirty)return;
        output.fill(0);composite(home);
        for(const c of active){
            const entry=cache.get(c);
            if(entry)composite(entry.patch);
        }
        texture.needsUpdate=true;
        dirty=false;
    }
    // Compose with the terrain's tilled-soil and plot-selection transforms.
    // Works on both instanced and merged Lambert/Standard garden surfaces.
    function shadeTerrain(shader){
        shader.uniforms.gardenShade={value:texture};
        shader.uniforms.gardenBounds={value:bounds};
        shader.vertexShader='uniform vec4 gardenBounds; varying vec2 gardenShadeUV;\n'+shader.vertexShader.replace(
            '#include <project_vertex>',`
                vec4 gardenWorld=vec4(transformed,1.);
                #ifdef USE_INSTANCING
                    gardenWorld=instanceMatrix*gardenWorld;
                #endif
                gardenShadeUV=((modelMatrix*gardenWorld).xz-gardenBounds.xy)*gardenBounds.zw;
                #include <project_vertex>
            `);
        shader.fragmentShader='uniform sampler2D gardenShade; varying vec2 gardenShadeUV;\n'+shader.fragmentShader.replace(
            '#include <lights_fragment_end>',`
                #include <lights_fragment_end>
                vec2 canopy=texture2D(gardenShade,gardenShadeUV).rg;
                vec2 rim=abs(gardenShadeUV-.5);
                canopy*=1.-smoothstep(.38,.49,max(rim.x,rim.y));
                // Near the camera PCF already attenuated direct sunlight. Hand
                // over to the bake at the same edge as contact-shade.js.
                float bakedSun=canopy.r;
                #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
                    if(receiveShadow){
                        vec4 sc=vDirectionalShadowCoord[0];
                        vec2 rimSun=abs(sc.xy/sc.w-.5)*2.;
                        bakedSun*=smoothstep(.70,.97,max(rimSun.x,rimSun.y));
                    }
                #endif
                reflectedLight.directDiffuse*=1.-bakedSun*vec3(.76,.71,.62);
                reflectedLight.indirectDiffuse*=1.-canopy.g*vec3(.40,.36,.28)-canopy.r*vec3(.12,.10,.05);
            `);
    }
    const receivers=new WeakSet();
    function applyTerrain(material){
        if(receivers.has(material))return;
        receivers.add(material);
        const previous=material.onBeforeCompile;
        const previousKey=material.customProgramCacheKey();
        material.onBeforeCompile=function(shader,renderer){
            previous.call(this,shader,renderer);
            shadeTerrain(shader);
        };
        material.customProgramCacheKey=()=>previousKey+'|garden-shade-v2';
        material.needsUpdate=true;
    }
    return {applyTerrain,shadeTerrain,syncLandscape,focus,refreshForest(){revision++;home.pixels.fill(0);bakeForest();surveyed.set(home.pixels);repaint();},addPlant(plant){permanent.push(plant);repaint();}};
}
