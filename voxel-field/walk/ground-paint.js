'use strict';

// The WebGL1 EXT_sRGB path in Three r160 disables mipmaps. Keep repeating
// photos in ordinary RGBA on that backend and decode after filtering. The
// cubic approximates the sRGB transfer function without a pow per channel.
function terrainPhotos(THREE,legacy){
    return {
        prepare(t){
            t.wrapS=t.wrapT=THREE.RepeatWrapping;
            if(legacy){
                t.colorSpace=THREE.NoColorSpace;
                t.generateMipmaps=true;
                t.minFilter=THREE.LinearMipmapLinearFilter;
            }
        },
        shader:`
            vec3 terrainPhoto(sampler2D photo,vec2 coords){
                vec3 c=texture2D(photo,coords).rgb;
                ${legacy?'return c*(c*(c*.305306011+.682171111)+.012522878);':'return c;'}
            }
        `
    };
}

// Smooth ground paint.
// Garden beds, paths and flower beds are still stored per 1×1 m cell, but the
// ground no longer shows those squares. The cells are painted into a soft mask
// (4 texels per metre, blurred), and the terrain shader blends real textures
// (Poly Haven, CC0) along an uneven, noisy edge: grass → trodden grass → soil.
//
// Channels of the mask: R garden bed, G trodden earth around paths,
// B gravel spill around gravel paths, A dark earth around flower beds.
function createGroundPaint(THREE,world,earth,texture,photos,full=true){
    const res=4,W=world.width*res,H=world.depth*res;
    const x0=world.x-.5,z0=world.z-.5;
    const cells=new Uint8Array(W*H*4),swap=new Float32Array(W*H),blur=new Float32Array(W*H);
    const mask=new THREE.DataTexture(new Uint8Array(W*H*4),W,H);
    mask.magFilter=mask.minFilter=THREE.LinearFilter;mask.needsUpdate=true;
    const maps={grass:'models/ground-grass.webp',dirt:'models/ground-dirt.webp'};
    if(full)Object.assign(maps,{soil:'models/ground-soil.webp',
        gravel:'models/ground-gravel.webp',grassRelief:'models/ground-grass-relief.webp',soilRelief:'models/ground-soil-relief.webp'});
    const uniforms={groundPaint:{value:mask}};
    const ready=Promise.all(Object.entries(maps).map(async([name,url])=>{
        const t=await texture(url);
        photos.prepare(t);
        // Relief maps hold surface directions and heights, not colours.
        if(name.endsWith('Relief')){t.colorSpace=THREE.NoColorSpace;t.needsUpdate=true;}
        uniforms['paint_'+name]={value:t};
    }));

    // Fill whole cells, then blur twice with a box a little under one metre wide.
    // Two box passes give a soft, rounded falloff; the shader adds the ragged edge.
    function stamp(x,z,channel,grow){
        const i0=Math.floor((x-.5-grow-x0)*res),i1=Math.ceil((x+.5+grow-x0)*res);
        const j0=Math.floor((z-.5-grow-z0)*res),j1=Math.ceil((z+.5+grow-z0)*res);
        for(let j=Math.max(0,j0);j<Math.min(H,j1);j++)for(let i=Math.max(0,i0);i<Math.min(W,i1);i++)
            cells[4*(j*W+i)+channel]=255;
    }
    // Мир может быть больше долины (усадьба в районе): красим только внутри долины и усадьбы,
    // остальное всегда пусто. Каждая область размывается отдельно (с запасом по краям).
    const regions=[];
    {
        const pad=8,rect=(x0r,z0r,x1r,z1r)=>{
            const i0=Math.max(0,Math.floor((x0r-x0)*res)-pad),i1=Math.min(W,Math.ceil((x1r-x0)*res)+pad);
            const j0=Math.max(0,Math.floor((z0r-z0)*res)-pad),j1=Math.min(H,Math.ceil((z1r-z0)*res)+pad);
            regions.push([i0,i1,j0,j1]);
        };
        const V=world.valley||world,E=world.estate;
        if(E){rect(V.x-.5,V.z-.5,V.x+V.width-1.5,V.z+V.depth-1.5);rect(E.x0-.5,E.z0-.5,E.x1+.5,E.z1+.5);}
        else regions.push([0,W,0,H]);
    }
    function blurChannel(channel,radius,out){
        for(const [i0,i1,j0,j1] of regions)blurRegion(channel,radius,out,i0,i1,j0,j1);
    }
    function blurRegion(channel,radius,out,i0,i1,j0,j1){
        const last=i1-1,bottom=j1-1;
        for(let j=j0;j<j1;j++)for(let i=i0;i<i1;i++){const k=j*W+i;blur[k]=cells[4*k+channel];}
        for(let pass=0;pass<2;pass++){
            const span=2*radius+1;
            for(let j=j0;j<j1;j++){
                let sum=0;const row=j*W;
                for(let i=-radius;i<=radius;i++)sum+=blur[row+Math.min(last,Math.max(i0,i0+i))];
                for(let i=i0;i<i1;i++){
                    swap[row+i]=sum/span;
                    sum+=blur[row+Math.min(last,i+radius+1)]-blur[row+Math.max(i0,i-radius)];
                }
            }
            for(let i=i0;i<i1;i++){
                let sum=0;
                for(let j=-radius;j<=radius;j++)sum+=swap[Math.min(bottom,Math.max(j0,j0+j))*W+i];
                for(let j=j0;j<j1;j++){
                    blur[j*W+i]=sum/span;
                    sum+=swap[Math.min(bottom,j+radius+1)*W+i]-swap[Math.max(j0,j-radius)*W+i];
                }
            }
        }
        for(let j=j0;j<j1;j++)for(let i=i0;i<i1;i++){const k=j*W+i;out[4*k+channel]=Math.round(blur[k]);}
    }
    let signature='';
    function update(){
        const next=earth.revision+':'+earth.terrainRevision+':'+earth.beds.size+':'+earth.landscape.size;
        if(next===signature)return;
        signature=next;
        cells.fill(0);
        for(const b of earth.beds.values())stamp(b.x,b.z,0,0);
        // Где прошла лопата трактора — голая земля, как у тропинок.
        for(const c of earth.scraped||[]){const [x,z]=c.split(',').map(Number);stamp(x,z,1,.1);}
        for(const c of earth.landscape.values()){
            if(c.type==='path'){
                stamp(c.x,c.z,1,.18);
                if(c.material==='gravelPath')stamp(c.x,c.z,2,.12);
            }else if(c.type==='flowers')stamp(c.x,c.z,3,.08);
        }
        const out=mask.image.data;
        blurChannel(0,1,out);blurChannel(1,2,out);blurChannel(2,1,out);blurChannel(3,1,out);
        // Narrow tyre marks use the existing 25 cm mask, without blurring the
        // entire metre square into bare ground or adding a terrain texture.
        for(const [key,depth] of earth.rutDepth||[]){
            const {x,z}=earth.coords(key),i=Math.round((x-x0)*res),j=Math.round((z-z0)*res);
            const wear=Math.min(255,132+depth*2400);
            for(let v=j-1;v<=j;v++)for(let u=i-1;u<=i;u++){
                const k=4*(v*W+u)+1;
                out[k]=Math.max(out[k],wear);
            }
        }
        mask.needsUpdate=true;
    }
    // Dug beds stand a little proud of the lawn, like loosened, heaped soil.
    // The rise follows the same soft outline as the painted soil and is zero
    // on the bed's outer border, so it never leaves a step on the grass.
    const bedRise=.12;
    world.bedLift=(x,z)=>{
        const u=(x-x0)*res-.5,v=(z-z0)*res-.5;
        if(u<0||v<0||u>=W-1||v>=H-1)return 0;
        const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,d=mask.image.data,k=4*(j*W+i);
        const r=((d[k]*(1-a)+d[k+4]*a)*(1-b)+(d[k+4*W]*(1-a)+d[k+4*W+4]*a)*b)/255;
        if(r<=.5)return 0;
        const t=Math.min(1,(r-.5)/.45);
        return bedRise*t*t*(3-2*t);
    };

    // GLSL run right after the base colour is read. `soilXZ` is the world
    // position, `soilDetail` the existing grey noise texture.
    // Both the garden and streamed terrain use the same world-space turf and relief.
    const lawnShader=`
            float paintPatch=smoothstep(.25,.75,texture2D(soilDetail,soilXZ*.021+.53).r);
            float paintClump=smoothstep(.30,.70,texture2D(soilDetail,soilXZ*.083+.19).r);
            // Lawn from a photographed meadow: two samples at different sizes and
            // angles hide the repeat. Only brightness and a little hue are taken
            // from the photo, so the valley keeps its colours.
            vec2 lawnUV=soilXZ*.43;
            vec3 lawnA=terrainPhoto(paint_grass,lawnUV);
            vec3 lawnB=terrainPhoto(paint_grass,vec2(soilXZ.y,-soilXZ.x)*.29+.21);
            vec3 lawnRelief=texture2D(paint_grassRelief,lawnUV).rgb;
            float lumA=dot(lawnA,vec3(.2126,.7152,.0722))/.0478,lumB=dot(lawnB,vec3(.2126,.7152,.0722))/.0478;
            // A green cast alone cannot distinguish turf from wet sand or shaded stone.
            float green=turfMask*smoothstep(.004,.05,diffuseColor.g-max(diffuseColor.r*.92,diffuseColor.b));
            float lawnShade=mix(lumA,lumB,.38)*(.62+.76*lawnRelief.b);
            // Real lawns are never one colour: dense dark-green clumps, paler dry
            // patches and a cooler tone than the painted map underneath.
            vec3 lawnTint=mix(vec3(.80,1.00,.74),vec3(1.06,1.02,.80),paintPatch);
            lawnTint*=mix(.84,1.08,paintClump);
            diffuseColor.rgb*=mix(vec3(1.),clamp(lawnShade*lawnTint,.25,2.0),green*.9);
`;
    function applyLawn(target){
        target.uniforms.paint_grass=uniforms.paint_grass;
        target.uniforms.paint_grassRelief=uniforms.paint_grassRelief;
        target.fragmentShader=photos.shader+'uniform sampler2D paint_grass,paint_grassRelief;\n'+target.fragmentShader;
    }
    const shader=`
            vec2 paintUV=(soilXZ-vec2(${x0.toFixed(1)},${z0.toFixed(1)}))/vec2(${world.width.toFixed(1)},${world.depth.toFixed(1)});
            vec4 paint=texture2D(groundPaint,paintUV);
            float paintNoise=(texture2D(soilDetail,soilXZ*.61).r-.5)*.62+(texture2D(soilDetail,soilXZ*.15+.37).r-.5)*.58;
            float paintSpeck=texture2D(soilDetail,soilXZ*2.7+.11).r;
${lawnShader}
            // Trodden grass and bare earth beside paths: wide and soft, ragged edge.
            vec3 dirt=terrainPhoto(paint_dirt,soilXZ*.38)*1.12;
            // Carry dirt under the gravel edge so lawn relief also fades out here.
            float pathWear=paint.g+paint.b*.35;
            float trod=smoothstep(.10,.55,pathWear+paintNoise*.30);
            diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.04,.96,.84),trod*.5);
            diffuseColor.rgb=mix(diffuseColor.rgb,dirt,smoothstep(.42,.72,pathWear+paintNoise*.34+(paintSpeck-.5)*.25)*.92);
            vec3 gravel=terrainPhoto(paint_gravel,soilXZ*.55)*1.25;
            diffuseColor.rgb=mix(diffuseColor.rgb,gravel,smoothstep(.40,.66,paint.b+paintNoise*.30+(paintSpeck-.5)*.35));
            // Retain the valley's painted routes but break up the solid brush stroke.
            float nativeTrack=turfMask*smoothstep(.0,.048,diffuseColor.r-diffuseColor.g*.94);
            float wear=max(nativeTrack,smoothstep(.13,.72,pathWear+paintNoise*.45));
            vec3 grains=mix(dirt,gravel,smoothstep(.34,.63,paintPatch+paintNoise*.28));
            diffuseColor.rgb=mix(diffuseColor.rgb,grains,.34*wear);
            diffuseColor.rgb=trailSurface(diffuseColor.rgb,soilXZ,wear,paintSpeck,1.-wear);
            // Garden and flower-bed soil, photographed: colour, plus its height map
            // to darken the gaps between crumbs.
            vec2 soilUV=soilXZ*.62;
            vec3 bedSoil=terrainPhoto(paint_soil,soilUV);
            vec3 soilRelief=texture2D(paint_soilRelief,soilUV).rgb;
            bedSoil*=.50+1.0*soilRelief.b;
            float flowerSoil=smoothstep(.36,.62,paint.a+paintNoise*.32)*.85;
            diffuseColor.rgb=mix(diffuseColor.rgb,bedSoil*.62,flowerSoil);
            // Garden soil: one continuous surface across neighbouring beds, with
            // crumbs scattered onto the grass just outside its uneven border.
            float gardenEdge=paint.r+paintNoise*.48+(paintSpeck-.5)*.10;
            float gardenCover=smoothstep(.42,.54,gardenEdge);
            float crumbs=smoothstep(.20,.42,gardenEdge)*step(.60,paintSpeck+gardenEdge*.30);
            diffuseColor.rgb=mix(diffuseColor.rgb,bedSoil*.82,max(gardenCover,crumbs*.75));
            float soilBump=max(max(gardenCover,crumbs*.75),flowerSoil);
            float lawnBump=green*(1.-soilBump)*(1.-trod);
`;
    // Light falls on the photographed relief: each blade clump and soil crumb
    // gets its own lit and shaded side. Runs after the surface normal is ready.
    const normalShader=`
            vec2 bumpXZ=(lawnRelief.rg*2.-1.)*lawnBump*.85+(soilRelief.rg*2.-1.)*soilBump*1.25;
            normal=normalize(normal+(viewMatrix*vec4(bumpXZ.x,0.,bumpXZ.y,0.)).xyz);
`;
    // Final look of a dug bed while the spade is still finishing it.
    const bedShader=`
            vec3 dugSoil=bedSoil*.82;
`;
    function apply(target){
        Object.assign(target.uniforms,uniforms);
        target.fragmentShader=photos.shader+'uniform sampler2D groundPaint,paint_grass,paint_soil,paint_dirt,paint_gravel,paint_grassRelief,paint_soilRelief;\n'+target.fragmentShader;
    }
    // How much bed, path, gravel or flower-bed earth covers a point (0 = plain lawn).
    function cover(x,z){
        const i=Math.floor((x-x0)*res),j=Math.floor((z-z0)*res);
        if(i<0||j<0||i>=W||j>=H)return 0;
        const d=mask.image.data,k=4*(j*W+i);
        return Math.max(d[k],d[k+1],d[k+2],d[k+3])/255;
    }
    return {ready,update,shader,photos,lawnShader,applyLawn,normalShader,bedShader,apply,cover,
        get grassPhoto(){return uniforms.paint_grass;},mask:uniforms.groundPaint};
}

// Cross-fade two vertical projections of the same rock in the land atlas.
// Irregular bedding runs in world space across chunk and plot boundaries.
// Fade narrow seams with distance so they do not sparkle when walking.
const cliffShader=`
    vec3 cliffColour(sampler2D atlas,vec3 p,float side){
        vec2 uvX=sandMirror(p.zy*.09),uvZ=sandMirror(p.xy*.09+.35);
        vec3 xFace=texture2D(atlas,vec2(.012,.22)+uvX*vec2(.22,.20)).rgb;
        vec3 zFace=texture2D(atlas,vec2(.012,.22)+uvZ*vec2(.22,.20)).rgb;
        vec3 rock=mix(zFace,xFace,side);
        float value=dot(rock,vec3(.30,.55,.15));
        float fold=sin(p.z*.83+p.x*.52);
        float band=p.y*.56+dot(p.xz,vec2(.061,-.033))+.26*fold+1.1*value;
        float strata=fract(band+.13*sin(2.51*band));
        float seam=1.-smoothstep(.015,.10,abs(strata-.18));
        float rim=1.-smoothstep(.01,.11,abs(strata-.29));
        float gaps=smoothstep(-.57,.76,fold+sin(p.y*1.9-p.x*.31+p.z*.42));
        float fade=gaps*(1.-smoothstep(9.,35.,distance(cameraPosition,p)));
        vec3 stone=mix(vec3(.72,.75,.79),vec3(1.03,.88,.73),smoothstep(.10,.42,value));
        return mix(rock,stone*value,.74)*(.89+fade*(.12*rim-.20*seam));
    }
`;

// Ground-anchored details shared by the valley, forest trails and dirt roads.
// Two independent scales, no sprite atlas or extra meshes. Fade subpixel marks.
const trailSurfaceShader=`
vec3 trailSeed(vec2 cell){
    vec3 p=fract(vec3(cell.xyx)*vec3(.1031,.11369,.13787));
    p+=dot(p,p.yzx+33.33);
    return fract((p.xxy+p.yzz)*p.zyx);
}
vec3 trailSurface(vec3 base,vec2 worldPos,float cover,float grit,float verge){
    if(cover<.025)return base;
    float dist=distance(cameraPosition.xz,worldPos);
    if(dist>32.)return base;
    float nearFade=1.-smoothstep(9.,26.,dist);
    vec2 p=mat2(.8,-.6,.6,.8)*worldPos;
    vec3 pebbleSeed=trailSeed(floor(p*4.7));
    vec2 q=fract(p*4.7)-.5+(pebbleSeed.xy-.5)*.52;
    float rad=.055+.17*pebbleSeed.z;
    float r=length(q*vec2(1.,1.26));
    float aa=.016+.007*min(dist,15.);
    float gravel=(1.-smoothstep(rad-aa,rad+aa,r))*smoothstep(.18,.6,pebbleSeed.x);
    vec3 stone=mix(vec3(.091,.071,.048),vec3(.43,.36,.25),pebbleSeed.y);
    stone*=.86+.4*smoothstep(-rad,rad,q.y-q.x*.45);
    float sand=smoothstep(.30,.69,grit);
    vec3 dirt=mix(base,vec3(.38,.26,.132),sand*.24);
    dirt=mix(dirt,stone,gravel*.86);
    vec2 cell=p*1.27;
    vec3 seed=trailSeed(floor(cell)+vec2(42.,-15.));
    if(seed.z<.18+.26*verge){
        vec2 v=fract(cell)-.5+(seed.xy-.5)*.57;
        vec2 dir=normalize(vec2(seed.x-.5,seed.y-.499)+vec2(.0001));
        vec2 a=vec2(dot(dir,v),dot(vec2(-dir.y,dir.x),v));
        float edge=.003+.0014*min(dist,14.);
        if(seed.z<.105){
            // A tapered cone with overlapping rows of scales.
            vec2 cone=a*vec2(13.,23.+45.*a.x);
            float len=length(cone);
            float scales=sin(cone.x*16.+cos(cone.y*9.))*sin(cone.y*9.);
            float lit=.65+.24*cone.y+.16*scales;
            dirt=mix(dirt,vec3(.17,.072,.026)*lit,1.-smoothstep(.82,1.+edge*14.,len));
        }else{
            // Fallen forked twig, with a narrow highlight on the bark.
            float stem=length(vec2(max(0.,abs(a.x)-.135),a.y-.009*sin(24.*a.x)));
            vec2 branch=a-vec2(.014,.026);
            float fork=length(branch-vec2(.073,.057)*clamp(dot(branch,vec2(.073,.057))/.008578,0.,1.));
            float twig=min(stem,fork+.003);
            dirt=mix(dirt,vec3(.102,.052,.022)*(.91+.3*sign(a.y)),1.-smoothstep(.006,.013+edge,twig));
        }
    }
    return mix(base,dirt,cover*nearFade);
}
`;

// Three r160 assigns one sampler slot per uniform, even for aliases of the
// same texture. Full terrain uses 15 slots at home, 9 in the streamed world,
// plus one directional shadow. Stay within the fragment-stage limit, not
// MAX_COMBINED_TEXTURE_IMAGE_UNITS. Check the actual link result too: drivers
// can reject a shader independently of the advertised texture count.
function fitsFullTerrain(renderer,shadows){
    return renderer.capabilities.maxTextures>=(shadows?16:15);
}
function guardTerrain(renderer,materials,shadows,useCompact){
    const fits=fitsFullTerrain(renderer,shadows);
    // A culled mesh keeps its previous program until its next draw. Don't
    // report that stale link failure as a second failure of the fallback.
    const replaced=new WeakSet();
    let compact=false;
    function switchOnce(){
        compact=true;
        materials.forEach((material,i)=>{
            const previous=renderer.properties.get(material).currentProgram;
            if(previous)replaced.add(previous);
            useCompact(material,i===0);
            material.needsUpdate=true;
        });
    }
    if(!fits)switchOnce();
    return ()=>{
        for(const material of materials){
            const program=renderer.properties.get(material).currentProgram;
            if(program?.diagnostics?.runnable===false&&!replaced.has(program)){
                if(compact)return false;
                switchOnce();
                break;
            }
        }
        return true;
    };
}

// Emergency material for small WebGL1 GPUs and shader link failures. Seven
// textures + either the baked canopy on phones or a directional shadow map.
// Keep the same meshes, height edits,
// painting, holes, selection, and shoreline on both sides of the plot.
// A broken, sunlit lip and occluded base, using the existing terrain mask
// and local dirt noise on both the phone and full-detail paths.
const pitShading=`
    vec3 cutSoil(vec3 base,vec4 bed,vec2 local,float grain){
        if(bed.r>.5||bed.b<.15)return base;
        float r=length(local)*(1.+.14*grain);
        float rim=smoothstep(.23,.34,r)*(1.-smoothstep(.34,.46,r));
        float depth=(1.-smoothstep(.055,.36,r))*(.63+.31*bed.b);
        vec3 earth=vec3(.046,.021,.01)*(1.+.46*grain);
        return mix(base,earth,depth)+rim*vec3(.047,.025,.008);
    }
`;
function compactTerrain(THREE,{valley,world,paint,dirt,sandAtlas,sandMask,bedMap,overlay,
    trailDistanceShader,groveMaskShader,shade,level,wet={value:0},wetFocus={value:new THREE.Vector3()}}){
    const origin=new THREE.Vector4(valley.x-.5,valley.z-.5,valley.width-1,valley.depth-1);
    const bounds=new THREE.Vector4(world.x-.5,world.z-.5,world.width,world.depth);
    return (material,home)=>{
        material.customProgramCacheKey=()=>'compact-'+(home?'plot':'frontier')+(shade?'-canopy':'');
        material.onBeforeCompile=shader=>{
            Object.assign(shader.uniforms,{compactWet:wet,valleyRect:{value:origin},riverY:{value:level},
                sandAtlas:{value:sandAtlas},sandMask:{value:sandMask},dirtPhoto:{value:dirt},
                grassPhoto:paint.grassPhoto});
            if(home)Object.assign(shader.uniforms,{wetFocus,plotBounds:{value:bounds},bedMap:{value:bedMap},groundPaint:paint.mask});
            // Sample path distance at vertices to keep the directions of
            // forest trails without adding any more texture lookups.
            const varyings='varying vec3 terrainPos; varying vec4 terrainShape;\n';
            shader.vertexShader=varyings+shader.vertexShader.replace('#include <begin_vertex>',`
                #include <begin_vertex>
                vec3 terrainPoint=position;
                terrainPos=terrainPoint;
                vec2 soilXZ=position.xz;
                ${trailDistanceShader}
                ${groveMaskShader}
                float cliffSide=smoothstep(-.24,.24,abs(normal.x)-abs(normal.z));
                terrainShape=vec4(min(trail,3.),1.-normal.y,grove,cliffSide);
            `);
            shader.fragmentShader=paint.photos.shader+sandSurfaceShader+cliffShader+pitShading+varyings+`
                uniform vec4 valleyRect;
                uniform float riverY,compactWet;
                uniform sampler2D grassPhoto,dirtPhoto;
                ${home?'uniform vec3 wetFocus; uniform vec4 plotBounds; uniform sampler2D bedMap,groundPaint;':''}
            `+shader.fragmentShader.replace('#include <map_fragment>',`
                vec2 soilXZ=terrainPos.xz;
                vec2 valleyUV=(soilXZ-valleyRect.xy)/valleyRect.zw;
                vec2 edgeUV=clamp(valleyUV,0.,1.);
                float outside=smoothstep(0.,5.,length((valleyUV-edgeUV)*valleyRect.zw));
                vec3 base=texture2D(map,sandMirror(vec2(valleyUV.x,1.-valleyUV.y))).rgb;
                base=mix(base,vec3(.157,.261,.072),outside);
                float h=terrainPos.y-riverY;
                vec2 shore=shoreMix(soilXZ,h,edgeUV,outside);
                // One dirt sample supplies the trail, crumbled soil and sand
                // breakup. The texture is sRGB, so work with its linear red.
                vec3 dirt=terrainPhoto(dirtPhoto,soilXZ*.40);
                float detail=clamp((dirt.r-.08)*3.2,-.35,.5);
                float lawnPatch=terrainPhoto(grassPhoto,soilXZ*.055+vec2(.12,.3)).g;
                float grass=dot(terrainPhoto(grassPhoto,soilXZ*.43),vec3(4.45,14.96,1.51));
                float turf=smoothstep(.004,.05,base.g-max(base.r*.92,base.b));
                vec3 tint=mix(vec3(.69,.84,.83),vec3(1.15,1.04,.83),smoothstep(.022,.074,lawnPatch));
                base*=mix(vec3(1.),tint*clamp(.53+.47*grass,.66,1.40),turf);
                float grove=terrainShape.z*outside;
                base=mix(base,vec3(.18,.15,.047)+dirt*vec3(.43,.52,.28),grove*(.46+detail*.52));
                float track=outside*(1.-smoothstep(.53,1.13,terrainShape.x+.38*detail));
                vec3 earthTone=vec3(.07,.041,.020)+min(dirt*1.38,vec3(.39,.30,.20));
                base=mix(base,earthTone,track);
                float stone=smoothstep(.28,.54,terrainShape.y+max(0.,terrainPos.y-35.)*.015+detail*.14);
                if(stone*outside>.001)base=mix(base,cliffColour(map,terrainPos,terrainShape.w),outside*stone);
                base=mix(base,vec3(.81,.84,.83),outside*smoothstep(43.,54.,terrainPos.y+(lawnPatch-.05)*23.)*(1.-terrainShape.y));
                diffuseColor.rgb=riverSand(base,soilXZ,shore,detail)*(1.+detail*.18);
                ${home?`
                    vec2 cell=soilXZ-plotBounds.xy;
                    vec2 local=fract(cell)-.5;
                    vec2 bedUV=(floor(cell)+.5)/plotBounds.zw;
                    vec4 bed=texture2D(bedMap,bedUV);
                    if(bed.g>.5&&dot(local,local)<.19*.19)discard;
                    vec4 cover=texture2D(groundPaint,cell/plotBounds.zw);
                    vec3 path=mix(earthTone,vec3(.34,.30,.24)+.22*detail,cover.b);
                    diffuseColor.rgb=mix(diffuseColor.rgb,path*(1.+detail*.45),smoothstep(.16,.73,cover.g+cover.b));
                    float angle=(bed.b-.5)*6.2831853;
                    float rows=sin(dot(soilXZ,vec2(cos(angle),sin(angle)))*20.94);
                    vec3 soil=vec3(.155,.076,.038)*(1.+detail*.62+rows*.15*bed.r);
                    diffuseColor.rgb=mix(diffuseColor.rgb,soil,smoothstep(.29,.59,max(cover.r,cover.a)));
                    diffuseColor.rgb=cutSoil(diffuseColor.rgb,bed,local,detail);
                `:''}
                if(compactWet>.001){
                    float soilWet=compactWet*(.92+.08*sin(soilXZ.x*.8+soilXZ.y*.71));
                    diffuseColor.rgb*=mix(vec3(1.),vec3(.55,.60,.66),soilWet);
                    ${home?`
                        float rainRange=distance(soilXZ,wetFocus.xz);
                        if(rainRange<10. && bed.r<.5 && terrainShape.y<.018){
                            // Same bilinear basin as the full terrain, reusing the centre tap.
                            vec2 stepUV=sign(local)/plotBounds.zw;
                            float basin=mix(mix(bed.a,texture2D(bedMap,bedUV+vec2(stepUV.x,0.)).a,abs(local.x)),
                                mix(texture2D(bedMap,bedUV+vec2(0.,stepUV.y)).a,
                                    texture2D(bedMap,bedUV+stepUV).a,abs(local.x)),abs(local.y));
                            float pool=smoothstep(.29,.58,compactWet*basin+detail*.08)*(1.-smoothstep(7.,10.,rainRange));
                            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.38,.43),.62*pool);
                        }
                    `:''}
                }
            `);
            if(shade)shade(shader);
            if(home)overlay.applyShader(shader);
        };
    };
}
