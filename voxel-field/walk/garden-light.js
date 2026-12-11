'use strict';

// Bake shade in world XZ. Soil, beds and paving sample the same continuous image
// as they follow the terrain, including patches whose mesh is rebuilt by digging.
function createGardenLight(THREE,scene,world,ground,sun,options={}){
    sun.color.setHex(0xffe0ad);
    sun.intensity=1.76;
    sun.position.set(-46,56,32);
    const sky=scene.children.find(light=>light.isHemisphereLight);
    if(sky){
        sky.color.setHex(0xdceafb);
        sky.groundColor.setHex(0xb09a73);
        sky.intensity=1.19;
    }
    if(scene.fog?.isFogExp2){
        scene.fog.color.setHex(0xc3d6d9);
        scene.fog.density=.0069;
    }

    const x0=world.x-.5,z0=world.z-.5;
    const spanX=world.width-1,spanZ=world.depth-1;
    const resolution=512,pixels=new Uint8Array(resolution*resolution*4);
    const px=resolution/spanX,pz=resolution/spanZ;
    const texture=new THREE.DataTexture(pixels,resolution,resolution,THREE.RGBAFormat);
    texture.minFilter=THREE.LinearMipmapLinearFilter;
    texture.magFilter=THREE.LinearFilter;
    texture.generateMipmaps=true;
    texture.name='Garden canopy shade';
    const rayX=-sun.position.x/sun.position.y,rayZ=-sun.position.z/sun.position.y;
    function projected(x,z,height){
        // Intersect the sun ray with the surveyed slope; shadows on rising ground shorten.
        const top=ground(x,z)+height;
        let drop=height;
        for(let i=0;i<3;i++){
            const floor=ground(x+rayX*drop,z+rayZ*drop);
            drop=Math.max(0,Math.min(height*2.4,drop*.4+(top-floor)*.6));
        }
        return [x+rayX*drop,z+rayZ*drop];
    }

    // A dab is an elliptical patch of partial cover. Red stores direct canopy shade
    // and green stores local contact shade at the trunk, feet of shrubs, and rocks.
    function dab(x,z,radiusX,radiusZ,angle,density,contact=0){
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
                const n=4*(iz*resolution+ix);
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
    function paintPlant({x,z,type,height,radius,rotation=0,scale=1}){
        if(type==='rock'||type==='shrub'||type==='rose'){
            const r=radius??(type==='rock'?.57:type==='rose'?.43:.71);
            const [sx,sz]=projected(x,z,height??(type==='rock'?.18:.38));
            dab(sx,sz,r*.95,r*.78,rotation,.36);
            dab(x,z,r*.90,r*.72,rotation,.19,.50);
            return;
        }
        const crown=crowns[type];
        if(!crown)return;
        const h=height??crown[0]*scale,r=radius??crown[1]*scale;
        const conifer=type==='forest_pine'||type==='forest_spruce';
        const offset=crown[2]*scale,cx=x+Math.sin(rotation)*offset,cz=z+Math.cos(rotation)*offset;
        const [tx,tz]=projected(x,z,h*.42);
        const dx=tx-x,dz=tz-z,len=Math.hypot(dx,dz);
        dab(x,z,r*.54,r*.49,rotation,.12,.53);
        dab(x,z,r*.18+.15,r*.14+.14,rotation,.24,.63);
        dab(x+dx*.48,z+dz*.48,len*.56+.16,.15+r*.042,Math.atan2(dz,dx),.52);

        // Gaps between uneven boughs let patches of sunlight through. Conifer
        // rings narrow higher up; willow and oak spread around a lower, broader dome.
        const rings=conifer?4:2;
        for(let ring=0;ring<rings;ring++){
            const t=ring/(rings-1),y=h*(conifer?.40+.49*t:.52+.22*t);
            const [bx,bz]=projected(cx,cz,y);
            const spread=r*(conifer?1-.67*t:1-.31*t);
            dab(bx,bz,spread*.84,spread*.75,rotation,conifer?.32:.34);
            const count=conifer?6:10;
            for(let i=0;i<count;i++){
                const k=ring*count+i,seed=hash(x,z,k);
                const a=rotation+6.28318*(i+.48*ring+.32*seed)/count;
                const radial=spread*(.43+.47*seed);
                const lx=bx+Math.cos(a)*radial,lz=bz+Math.sin(a)*radial;
                const soft=spread*(.39+.24*hash(x,z,k+43));
                dab(lx,lz,soft*1.22,soft*.78,a,.53);
                // A smaller leaf cluster at the outer edge breaks up the silhouette.
                dab(lx+Math.cos(a+.48)*soft*.70,lz+Math.sin(a+.48)*soft*.70,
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
    const surveyed=pixels.slice(),permanent=[];
    let landscapeKey='',editable=[];
    texture.needsUpdate=true;
    function repaint(){
        pixels.set(surveyed);
        for(const plant of permanent)paintPlant(plant);
        for(const plant of editable)paintPlant(plant);
        texture.needsUpdate=true;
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
    // Compose with the terrain's tilled-soil and plot-selection transforms.
    // Works on both instanced and merged Lambert/Standard garden surfaces.
    const receivers=new WeakSet();
    function applyTerrain(material){
        if(receivers.has(material))return;
        receivers.add(material);
        const previous=material.onBeforeCompile;
        const previousKey=material.customProgramCacheKey();
        material.onBeforeCompile=function(shader,renderer){
            previous.call(this,shader,renderer);
            shader.uniforms.gardenShade={value:texture};
            shader.uniforms.gardenBounds={value:new THREE.Vector4(x0,z0,1/spanX,1/spanZ)};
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
                    reflectedLight.directDiffuse*=1.-canopy.r*vec3(.76,.71,.62);
                    reflectedLight.indirectDiffuse*=1.-canopy.g*vec3(.40,.36,.28)-canopy.r*vec3(.12,.10,.05);
                `);
        };
        material.customProgramCacheKey=()=>previousKey+'|garden-shade-v1';
        material.needsUpdate=true;
    }
    return {applyTerrain,syncLandscape,refreshForest(){pixels.fill(0);bakeForest();surveyed.set(pixels);repaint();},addPlant(plant){permanent.push(plant);repaint();}};
}
