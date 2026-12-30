'use strict';
// Рыбалка, часть 1: небо, вода и дно.
// Небо — фотопанорама Poly Haven (CC0), запечённая в JPG (верхняя половина + полоска под горизонтом).
// Вода — свой шейдер: волны Герстнера (сила от ветра), рябь из water-normals.jpg (three.js, MIT),
// отражение панорамы по Френелю, блик солнца, преломление дна с поглощением цвета по толщине воды,
// пена у берега и опор, круги от поплавка, рыбы и дождя.

const FishingWeather={
    // yaw: какая часть панорамы видна прямо перед игроком; sun: точка солнца на панораме (u,v).
    sunny:   {sky:'lakeside',            yaw:.20, sun:[.6002,.3235], sunPower:3.2, wind:.35, rain:0, fog:0,   tint:[.030,.065,.052], light:1.0,  exposure:.95},
    cloudy:  {sky:'resting_place',       yaw:.16, sun:[.6005,.2766], sunPower:1.3, wind:.55, rain:0, fog:0,   tint:[.035,.062,.05], light:.9,   exposure:.9},
    rain:    {sky:'dresden_moat',        yaw:.27, sun:[.40,.10],     sunPower:0,   wind:.80, rain:1, fog:.25, tint:[.03,.05,.042], light:.62,  exposure:.82},
    morning: {sky:'golf_course_sunrise', yaw:-.06,sun:[.5844,.4661], sunPower:2.4, wind:.06, rain:0, fog:.55, tint:[.05,.06,.055], light:.8,   exposure:.92},
    evening: {sky:'qwantani_dusk_2',     yaw:.20, sun:[.6039,.4119], sunPower:.9,  wind:.20, rain:0, fog:.2,  tint:[.035,.04,.05], light:.55,  exposure:.95},
    // Те же закат и вода, но темнее (глубокая ночь) и с дождём.
    night:   {sky:'qwantani_dusk_2',     yaw:.20, sun:[.6039,.4119], sunPower:.35, wind:.15, rain:0, fog:.2,  tint:[.018,.022,.034], light:.34, exposure:.14, dim:[.17,.2,.32]},
    wetnight:{sky:'qwantani_dusk_2',     yaw:.20, sun:[.6039,.4119], sunPower:0,   wind:.70, rain:1, fog:.3,  tint:[.02,.024,.034], light:.36, exposure:.13, dim:[.16,.18,.27]}
};
FishingWeather.pick=function(date=new Date(),game=globalThis.walkWeather){
    // На реке то же время и та же погода, что и в самой игре (weather.js).
    if(game?.state){
        const h=game.minute/60,wet=game.raining;
        if(h>=20.5||h<5)return wet?'wetnight':'night';
        if(wet)return 'rain';
        if(h>=18.5)return 'evening';
        if(h<8.5)return 'morning';
        return game.state.w.cloud>.5||game.snowing?'cloudy':'sunny';
    }
    // Погода меняется по дням и по времени суток (одинаково для всех игроков в этот день).
    const h=date.getHours(),day=Math.floor(date.getTime()/864e5);
    if(h>=5&&h<9)return 'morning';
    if(h>=19||h<5)return 'evening';
    const roll=Math.abs(Math.sin(day*12.9898)*43758.5453)%1;
    return roll<.45?'sunny':roll<.8?'cloudy':'rain';
};
FishingWeather.sunDir=function(w){
    const [u,v]=w.sun,el=(.5-v)*Math.PI,a=(u-.5-w.yaw)*Math.PI*2;
    return new THREE.Vector3(Math.sin(a)*Math.cos(el),Math.sin(el),-Math.cos(a)*Math.cos(el)).normalize();
};

// Общий код шейдеров: выборка панорамы по направлению.
const fishingSkyGLSL=`
    uniform sampler2D skyMap; uniform float skyYaw; uniform float skyExposure; uniform vec3 skyTint;
    vec3 skyLinear(vec3 c){return pow(c,vec3(2.2));}
    vec3 skyAt(vec3 d){
        d=normalize(d);
        float u=atan(d.x,-d.z)*.15915494+.5+skyYaw;
        float vi=acos(clamp(d.y,-1.,1.))*.31830989;
        float v=1.-min(vi,.5600)/.5625;
        return skyLinear(texture2D(skyMap,vec2(u,v)).rgb)*skyExposure*skyTint;
    }
`;

// Волны Герстнера: те же формулы в JS (поплавок, рыба) и в шейдере.
const fishingWaves=[
    // направление (x,z), длина волны м, крутизна, доля амплитуды
    [ .94,-.34, 7.5,.50,1.0],
    [ .62, .78, 4.1,.45,.55],
    [-.30, .95, 2.3,.40,.32],
    [ .99, .12, 1.35,.35,.18]
];
function fishingWaveHeight(x,z,t,wind){
    let y=0;
    for(const [dx,dz,L,,amp] of fishingWaves){
        const k=2*Math.PI/L,c=Math.sqrt(9.8/k);
        y+=amp*(.012+.075*wind)*Math.sin(k*(dx*x+dz*z)-c*k*t*.55);
    }
    return y;
}

function createFishingWorld(THREE,{renderer,scene,camera,weather,images,base='fishing/',shore=4,land=false}){
    const W=weather;
    const source=new THREE.TextureLoader();
    const loader={load(url){
        const image=images?.get(url);
        if(!image?.naturalWidth||!image.complete)return source.load(url);
        const tex=new THREE.Texture(image);tex.needsUpdate=true;return tex;
    }};
    const skyMap=loader.load(base+'sky-'+W.sky+'.jpg');
    skyMap.wrapS=THREE.RepeatWrapping;skyMap.minFilter=THREE.LinearMipmapLinearFilter;skyMap.anisotropy=4;
    const normals=loader.load('models/water-normals.jpg');
    normals.wrapS=normals.wrapT=THREE.RepeatWrapping;
    const sunDir=FishingWeather.sunDir(W);
    const shared={skyMap:{value:skyMap},skyYaw:{value:W.yaw},skyExposure:{value:W.exposure},
        skyTint:{value:new THREE.Vector3(...(W.dim?[.6,.8,1.45]:[1,1,1]))}};

    // --- Небо: большой шар с панорамой (без тональной компрессии: она уже запечена) ---
    const skyMat=new THREE.ShaderMaterial({
        uniforms:{...shared,fogAmount:{value:W.fog},fogColor:{value:new THREE.Color()},dim:{value:new THREE.Vector3(...(W.dim||[1,1,1]))}},
        vertexShader:`varying vec3 vDir;void main(){vDir=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}`,
        fragmentShader:fishingSkyGLSL+`varying vec3 vDir;uniform float fogAmount;uniform vec3 fogColor,dim;
            void main(){
                vec3 d=normalize(vDir);
                float u=atan(d.x,-d.z)*.15915494+.5+skyYaw;
                float vi=acos(clamp(d.y,-1.,1.))*.31830989;
                vec3 c=texture2D(skyMap,vec2(u,1.-min(vi,.56)/.5625)).rgb*dim;   // ночью то же небо, но тёмно-синее
                // Туман у горизонта (утро, дождь).
                float haze=fogAmount*exp(-max(d.y,0.)*9.);
                c=mix(c,fogColor,haze*.75);
                gl_FragColor=vec4(c,1.);
            }`,
        side:THREE.BackSide,depthWrite:false
    });
    const sky=new THREE.Mesh(new THREE.SphereGeometry(900,48,24),skyMat);
    sky.renderOrder=-10;sky.frustumCulled=false;scene.add(sky);

    // Цвет тумана и освещения берём из самой панорамы (после загрузки).
    const horizonColor=new THREE.Color(.62,.68,.72),zenithColor=new THREE.Color(.4,.55,.8);
    function sampleSky(img){
        const c=document.createElement('canvas');c.width=64;c.height=18;
        const g=c.getContext('2d');g.drawImage(img,0,0,64,18);
        const px=g.getImageData(0,0,64,18).data;
        const avg=(r0,r1)=>{let s=[0,0,0],n=0;for(let y=r0;y<r1;y++)for(let x=0;x<64;x++){const i=(y*64+x)*4;s[0]+=px[i];s[1]+=px[i+1];s[2]+=px[i+2];n++;}return s.map(v=>v/n/255);};
        horizonColor.setRGB(...avg(14,16));zenithColor.setRGB(...avg(0,3));
        if(W.dim)for(const c of [horizonColor,zenithColor]){c.r*=W.dim[0];c.g*=W.dim[1];c.b*=W.dim[2];}
        skyMat.uniforms.fogColor.value.copy(horizonColor);
        api.onSky?.(horizonColor,zenithColor);
    }

    // --- Слои: 1 = подводное (дно, рыбы, сваи) — рисуется в текстуру преломления ---
    const UNDER=1;
    const hdr=renderer.capabilities.isWebGL2&&renderer.extensions.has('EXT_color_buffer_float');
    const depth=renderer.capabilities.isWebGL2||renderer.extensions.has('WEBGL_depth_texture');
    const size=new THREE.Vector2();renderer.getDrawingBufferSize(size);
    const refraction=new THREE.WebGLRenderTarget(Math.max(2,size.x*.5|0),Math.max(2,size.y*.5|0),{
        type:hdr?THREE.HalfFloatType:THREE.UnsignedByteType
    });
    if(depth)refraction.depthTexture=new THREE.DepthTexture(refraction.width,refraction.height,THREE.UnsignedIntType);

    // Круги на воде: x, z, время начала, сила.
    const RINGS=12,rings=Array.from({length:RINGS},()=>new THREE.Vector4(0,0,-99,0));let ringIndex=0;

    // --- Вода ---
    const waterUniforms={
        ...shared,time:{value:0},wind:{value:W.wind},rain:{value:W.rain},
        normalMap:{value:normals},refractMap:{value:refraction.texture},depthMap:{value:refraction.depthTexture},
        sunDir:{value:sunDir},sunPower:{value:W.sunPower},sunColor:{value:new THREE.Color(1,.95,.85)},
        tint:{value:new THREE.Vector3(...W.tint)},lightLevel:{value:W.light},
        camNear:{value:camera.near},camFar:{value:camera.far},screen:{value:new THREE.Vector2(size.x,size.y)},
        rings:{value:rings},fogAmount:{value:W.fog},fogColor:{value:horizonColor},
        clearSpot:{value:new THREE.Vector4(0,0,1,0)}// x,z,радиус,сила: вода прозрачнее над пойманной рыбой
    };
    const waveGLSL=fishingWaves.map(([dx,dz,L,q,amp],i)=>`
        {float k=${(2*Math.PI/L).toFixed(5)};float c=${Math.sqrt(9.8/(2*Math.PI/L)).toFixed(5)};
         vec2 d=vec2(${dx.toFixed(3)},${dz.toFixed(3)});float a=${amp.toFixed(3)}*(.012+.075*wind)*fade;
         float f=k*dot(d,p.xz)-c*k*time*.55;
         p.y+=a*sin(f);
         p.xz-=d*${q.toFixed(3)}*a*cos(f);
         dPdx+=vec3(-d.x*d.x*${q.toFixed(3)}*a*k*sin(f),d.x*a*k*cos(f),-d.x*d.y*${q.toFixed(3)}*a*k*sin(f));
         dPdz+=vec3(-d.x*d.y*${q.toFixed(3)}*a*k*sin(f),d.y*a*k*cos(f),-d.y*d.y*${q.toFixed(3)}*a*k*sin(f));}`).join('');
    const waterMat=new THREE.ShaderMaterial({
        uniforms:waterUniforms,transparent:false,
        vertexShader:`
            uniform float time,wind;varying vec3 vWorld;varying vec3 vNormal;varying vec4 vClip;
            void main(){
                vec3 p=(modelMatrix*vec4(position,1.)).xyz;
                float dist=length(p.xz-cameraPosition.xz);
                float fade=1.-smoothstep(60.,220.,dist);
                vec3 dPdx=vec3(1.,0.,0.),dPdz=vec3(0.,0.,1.);
                ${waveGLSL}
                vWorld=p;vNormal=normalize(cross(dPdz,dPdx));
                vClip=projectionMatrix*viewMatrix*vec4(p,1.);gl_Position=vClip;
            }`,
        fragmentShader:fishingSkyGLSL+`
            uniform float time,wind,rain,sunPower,lightLevel,camNear,camFar,fogAmount;
            uniform sampler2D normalMap,refractMap,depthMap;uniform vec3 sunDir,sunColor,tint,fogColor;uniform vec2 screen;uniform vec4 clearSpot;
            uniform vec4 rings[${RINGS}];
            varying vec3 vWorld;varying vec3 vNormal;varying vec4 vClip;
            float linearDepth(float z){float n=camNear,f=camFar;return n*f/(f-z*(f-n));}
            vec2 hash2(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453);}
            // Капли дождя: в каждой клетке свой круг со своим временем.
            vec2 rainRipples(vec2 p){
                vec2 n=vec2(0.);
                for(int j=0;j<2;j++){
                    vec2 q=p*(j==0?2.3:3.7)+float(j)*7.3,cell=floor(q);
                    for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){
                        vec2 c=cell+vec2(a,b),h=hash2(c);
                        float t=fract(time*.9+h.x*7.);
                        vec2 o=q-(c+h);float d=length(o);
                        float r=t*.55,w=d-r;
                        float ring=exp(-w*w*900.)*(1.-t)*(1.-t);
                        n+=o/max(d,.001)*ring*sin(w*120.)*.9;
                    }
                }
                return n;
            }
            void main(){
                vec3 V=normalize(cameraPosition-vWorld);
                float dist=length(cameraPosition-vWorld);
                vec2 uv=vWorld.xz;
                float calm=.25+.75*wind;
                vec3 n1=texture2D(normalMap,uv*.055+vec2(time*.011,time*.007)).xzy*2.-1.;
                vec3 n2=texture2D(normalMap,uv*.13+vec2(-time*.016,time*.012)).xzy*2.-1.;
                vec3 n3=texture2D(normalMap,uv*.37+vec2(time*.021,-time*.027)).xzy*2.-1.;
                vec2 detail=(n1.xz*.55+n2.xz*.35+n3.xz*.25*calm)*(.12+.38*calm);
                // Дальше — спокойнее, иначе мерцает.
                detail*=1.-smoothstep(25.,140.,dist)*.85;
                // Круги от поплавка, рыбы, всплесков.
                for(int i=0;i<${RINGS};i++){
                    vec4 r=rings[i];float age=time-r.z;
                    if(age<0.||age>3.2)continue;
                    vec2 o=vWorld.xz-r.xy;float d=length(o);
                    float front=d-age*(.55+.35*r.w);
                    float k=exp(-front*front*18.)*exp(-age*1.4)*r.w;
                    detail+=o/max(d,.001)*k*sin(front*26.)*1.6;
                }
                if(rain>0.)detail+=rainRipples(uv)*rain*(1.-smoothstep(4.,30.,dist));
                vec3 N=normalize(vNormal+vec3(detail.x,0.,detail.y));
                if(dot(N,V)<.02)N=normalize(N+V*.05);
                // Отражение неба.
                vec3 R=reflect(-V,N);R.y=abs(R.y)+.004;
                vec3 refl=skyAt(R);
                float facing=clamp(dot(N,V),0.,1.);
                float fresnel=.02+.98*pow(1.-facing,5.);
                // Блик солнца.
                vec3 H=normalize(sunDir+V);
                float spec=pow(max(dot(N,H),0.),900.)*sunPower*12.+pow(max(dot(N,H),0.),90.)*sunPower*.08;
                // Преломление: дно и рыбы из текстуры, сдвинутые рябью.
                vec2 suv=vClip.xy/vClip.w*.5+.5;
                vec2 off=N.xz*.045*(1.-smoothstep(5.,60.,dist));
                ${depth?`
                float surfaceZ=linearDepth(gl_FragCoord.z);
                float sceneZ=linearDepth(texture2D(depthMap,suv+off).r);
                if(sceneZ<surfaceZ){off=vec2(0.);sceneZ=linearDepth(texture2D(depthMap,suv).r);}
                float thick=max(sceneZ-surfaceZ,0.);
                off*=smoothstep(0.,.34,thick);
                `:`
                // Без текстуры глубины используем средний профиль bedHeight.
                float bankDistance=max(${shore.toFixed(2)}-vWorld.z,0.);
                float localDepth=clamp(bankDistance*(.32+.006*bankDistance)-.45,0.,3.75);
                float thick=localDepth/max(.30,facing);
                off*=smoothstep(0.,.35,localDepth);
                `}
                // Над пойманной рыбой вода светлее: видно, как она бьётся.
                float cs=clearSpot.w*(1.-smoothstep(clearSpot.z*.3,max(.001,clearSpot.z),distance(vWorld.xz,clearSpot.xy)));
                thick*=1.-.92*cs;off*=1.-.6*cs;
                vec3 below=texture2D(refractMap,suv+off).rgb*(1.+.35*cs);
                // Чем толще слой воды, тем меньше видно: красный гаснет быстрее (зеленовато-бурая речная вода).
                vec3 absorb=exp(-thick*vec3(1.1,.62,.55)*mix(.64,1.,smoothstep(.12,1.35,thick)));
                vec3 deep=tint*lightLevel*(.55+.45*clamp(sunDir.y*2.,0.,1.));
                vec3 water=below*absorb+deep*(1.-absorb);
                // Мутность у самой поверхности при взгляде вскользь.
                water=mix(water,deep,clamp(1.-facing,0.,1.)*.35*(1.-cs));
                vec3 color=mix(water,refl,fresnel*(1.-.65*cs))+sunColor*spec;
                // Пена у кромки и у опор (там, где вода тонкая).
                float foamEdge=1.-smoothstep(.015,.16,thick);
                float foamNoise=texture2D(normalMap,uv*.9+time*.03).r;
                color=mix(color,vec3(.9,.92,.9)*lightLevel,foamEdge*smoothstep(.35,.75,foamNoise)*.32);
                // Даль тонет в дымке у горизонта.
                float haze=clamp(1.-exp(-dist*(.002+.012*fogAmount)),0.,1.);
                color=mix(color,skyAt(vec3(-V.x,.02,-V.z)),haze*.85);
                gl_FragColor=vec4(color,1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    });
    // Сетка воды: мелкая у игрока, крупная вдали (кольца).
    function waterGeometry(){
        const pos=[],idx=[];const radial=[];
        for(let r=0;r<=1;r+=.001){const d=r<.4?r*50:20+Math.pow((r-.4)/.6,2.2)*640;radial.push(d);if(d>660)break;}
        const step=Math.max(1,Math.floor(radial.length/110));
        const rs=radial.filter((_,i)=>i%step===0);const seg=160;
        pos.push(0,0,0);
        for(const d of rs.slice(1))for(let s=0;s<seg;s++){const a=s/seg*Math.PI*2;pos.push(Math.cos(a)*d,0,Math.sin(a)*d);}
        for(let s=0;s<seg;s++)idx.push(0,1+(s+1)%seg,1+s);
        for(let ring=0;ring<rs.length-2;ring++){
            const a0=1+ring*seg,a1=a0+seg;
            for(let s=0;s<seg;s++){const s1=(s+1)%seg;idx.push(a0+s,a0+s1,a1+s,a0+s1,a1+s1,a1+s);}
        }
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);
        return g;
    }
    const water=new THREE.Mesh(waterGeometry(),waterMat);water.frustumCulled=false;water.renderOrder=1;
    scene.add(water);

    // --- Дно: склон от берега в глубину, текстура Poly Haven brown_mud_rocks_01, каустика от солнца ---
    const bedTex=k=>{const t=loader.load(base+'bed-'+k+'.jpg');t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;return t;};
    const bedMap=bedTex('diff');bedMap.colorSpace=THREE.SRGBColorSpace;
    const bedMat=new THREE.MeshStandardMaterial({map:bedMap,normalMap:bedTex('nor'),roughness:.95,color:0xb0a898});
    const caustic={time:{value:0},sunPower:{value:W.sunPower*W.light}};
    bedMat.onBeforeCompile=sh=>{
        Object.assign(sh.uniforms,caustic);
        sh.vertexShader='varying vec3 vBed;\n'+sh.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvBed=(modelMatrix*vec4(transformed,1.)).xyz;');
        sh.fragmentShader='uniform float time,sunPower;varying vec3 vBed;\nfloat cst(vec2 p){vec2 i=floor(p),f=fract(p);float m=1.;for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){vec2 g=vec2(a,b);vec2 o=fract(sin(vec2(dot(i+g,vec2(127.1,311.7)),dot(i+g,vec2(269.5,183.3))))*43758.5453);o=.5+.5*sin(time*.8+6.2831*o);m=min(m,length(g+o-f));}return m;}\n'
            +sh.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
                {float depth=clamp(-vBed.y,0.,4.);
                 float c=pow(1.-cst(vBed.xz*1.3),5.)*.6+pow(1.-cst(vBed.xz*2.1+3.1),6.)*.4;
                 totalEmissiveRadiance+=diffuseColor.rgb*c*sunPower*.35*exp(-depth*.45)*smoothstep(0.,.25,depth);}`);
    };
    const bedSize=120,bedSeg=120;
    const bedGeo=new THREE.PlaneGeometry(bedSize,bedSize,bedSeg,bedSeg);bedGeo.rotateX(-Math.PI/2);
    // Берег на +Z (за спиной игрока), глубина растёт к -Z.
    function bedHeight(x,z){
        const d=Math.max(0,shore-z);// расстояние от кромки берега
        const n=.18*Math.sin(x*.31+z*.17)+.12*Math.sin(x*.71-z*.43)+.06*Math.sin(x*1.7+z*1.3);
        return .45-Math.min(4.2,d*.32+d*d*.006)+n*Math.min(1,d/3);
    }
    bedGeo.translate(0,0,-30);
    {const p=bedGeo.attributes.position;for(let i=0;i<p.count;i++)p.setY(i,bedHeight(p.getX(i),p.getZ(i)));}
    bedGeo.computeVertexNormals();
    {const uv=bedGeo.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*bedSize/3,uv.getY(i)*bedSize/3);}
    const bed=new THREE.Mesh(bedGeo,bedMat);bed.receiveShadow=true;
    bed.layers.enable(UNDER);scene.add(bed);

    // --- Травяной берег (как в игре: та же текстура травы) — когда рыбачим с берега, а не с мостков ---
    const landNoise=(x,z)=>.05*Math.sin(x*.9+z*.4)+.03*Math.sin(x*2.3-z*1.7);
    function landHeight(x,z){
        const b=bedHeight(x,z);
        // Чуть выше дна; за кромкой берег плавно поднимается от воды.
        return b+.02+Math.max(0,z-shore)*.07+landNoise(x,z)*Math.min(1,Math.max(0,b)/.3);
    }
    let landMesh=null;
    if(land){
        const lg=new THREE.PlaneGeometry(90,26,180,52);lg.rotateX(-Math.PI/2);lg.translate(0,0,11);
        const lp=lg.attributes.position,colors=new Float32Array(lp.count*3);
        for(let i=0;i<lp.count;i++){
            const x=lp.getX(i),z=lp.getZ(i),b=bedHeight(x,z);
            // Ниже уровня воды трава прячется под илистое дно: у воды видна полоска мокрой земли.
            const blend=THREE.MathUtils.smoothstep(b+landNoise(x,z)*.6,-.06,.14);
            const y=THREE.MathUtils.lerp(b-.06,landHeight(x,z),blend);lp.setY(i,y);
            const wet=Math.min(1,Math.max(0,(y-.05)/.18));
            colors[i*3]=.55+.45*wet;colors[i*3+1]=.5+.5*wet;colors[i*3+2]=.42+.58*wet;
        }
        lg.setAttribute('color',new THREE.BufferAttribute(colors,3));
        lg.computeVertexNormals();
        {const uv=lg.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*90/2.2,uv.getY(i)*26/2.2);}
        const grass=loader.load('models/ground-grass.webp');grass.wrapS=grass.wrapT=THREE.RepeatWrapping;grass.colorSpace=THREE.SRGBColorSpace;grass.anisotropy=4;
        landMesh=new THREE.Mesh(lg,new THREE.MeshStandardMaterial({map:grass,vertexColors:true,roughness:.95}));
        landMesh.receiveShadow=true;landMesh.layers.enable(UNDER);scene.add(landMesh);
        // Rounded river stones along the wet contour, one instanced draw call.
        const stones=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,2),
            new THREE.MeshStandardMaterial({roughness:.74}),36);
        const pebble=new THREE.Object3D(),shade=new THREE.Color();
        for(let i=0;i<stones.count;i++){
            const x=(i%2?1:-1)*(.79+Math.pow(i/36,1.6)*8+.18*Math.sin(i*5));
            const z=-.19+.24*Math.sin(i*3.7)+.17*Math.cos(i*.62);
            const radius=.046+.119*Math.pow(Math.cos(i*3.8),4);
            pebble.position.set(x,Math.max(landHeight(x,z),bedHeight(x,z))-.025,z);
            pebble.scale.set(radius*1.38,radius*.65,radius);
            pebble.rotation.set(.08,i*1.27,.22);pebble.updateMatrix();
            stones.setMatrixAt(i,pebble.matrix);
            stones.setColorAt(i,shade.setHex(i%3?0x978d7b:0x77736c).multiplyScalar(.58+.33*Math.sin(i)));
        }
        stones.receiveShadow=true;stones.layers.enable(UNDER);landMesh.add(stones);
    }

    // Свет: солнце из панорамы + мягкий свет неба.
    // Пока карты окружения нет, небо и отражённый свет воды освещают улов.
    const hemi=new THREE.HemisphereLight(0xe2f0ff,0x9daea7,3.3*W.light);scene.add(hemi);
    const sun=new THREE.DirectionalLight(0xfff1dc,(.6+W.sunPower*.55)*W.light);
    sun.position.copy(sunDir).multiplyScalar(40);sun.target.position.set(0,0,-6);scene.add(sun,sun.target);
    sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
    Object.assign(sun.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:1,far:90});sun.shadow.bias=-.0004;sun.shadow.normalBias=.03;
    sun.layers.enable(UNDER);hemi.layers.enable(UNDER);
    // Окружение для металла и лака снастей — та же панорама.
    let environment=null;
    function useEnvironment(){
        if(!hdr)return;
        let pmrem,tex;
        try{
            pmrem=new THREE.PMREMGenerator(renderer);
            tex=skyMap.clone();tex.mapping=THREE.EquirectangularReflectionMapping;
            tex.colorSpace=THREE.SRGBColorSpace;tex.needsUpdate=true;
            environment=pmrem.fromEquirectangular(tex);
            scene.environment=environment.texture;
            hemi.color.setHex(0xbfd6ff);hemi.groundColor.setHex(0x4a4030);
            hemi.intensity=.9*W.light;
        }catch{
            // Отражения в воде по-прежнему читают исходную панораму.
        }finally{tex?.dispose();pmrem?.dispose();}
    }
    let skyReady=false;

    const api={
        UNDER,water,bed,sky,sun,sunDir,hemi,bedHeight,landHeight,land:landMesh,horizonColor,
        surface(x,z,t){return fishingWaveHeight(x,z,t,W.wind);},
        clearSpot(x,z,r,strength){waterUniforms.clearSpot.value.set(x,z,r,strength);},
        ring(x,z,strength=1,t=waterUniforms.time.value){rings[ringIndex].set(x,z,t,strength);ringIndex=(ringIndex+1)%RINGS;},
        resize(w,h){refraction.setSize(Math.max(2,w*.5|0),Math.max(2,h*.5|0));waterUniforms.screen.value.set(w,h);},
        update(t,reflect=true){
            // PMREM сам рисует сцену. Вызов из Texture.onUpdate менял активный
            // шейдер посреди отрисовки неба. Готовим отражения до обоих проходов.
            if(reflect&&!skyReady&&skyMap.image){
                skyReady=true;
                sampleSky(skyMap.image);
                useEnvironment();
            }
            waterUniforms.time.value=t;caustic.time.value=t;
        },
        // Перед кадром: подводный слой в текстуру преломления.
        renderUnder(){
            const mask=camera.layers.mask;water.visible=false;sky.visible=false;
            camera.layers.set(UNDER);
            renderer.setRenderTarget(refraction);renderer.setClearColor(0x2a3a2c,1);renderer.clear();
            renderer.render(scene,camera);renderer.setRenderTarget(null);
            camera.layers.mask=mask;water.visible=true;sky.visible=true;
        },
        dispose(){
            if(environment&&scene.environment===environment.texture)scene.environment=null;
            environment?.dispose();environment=null;
            refraction.dispose();sun.shadow.dispose();
            for(const tex of [skyMap,normals,bedMap,bedMat.normalMap,landMesh?.material.map])tex?.dispose();
            for(const mat of [skyMat,waterMat,bedMat,landMesh?.material])mat?.dispose();
            for(const m of landMesh?.children||[]){m.dispose();m.material.dispose();}
            scene.traverse(o=>{o.geometry?.dispose();});
        }
    };
    return api;
}
