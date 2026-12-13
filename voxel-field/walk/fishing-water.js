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
    morning: {sky:'golf_course_sunrise', yaw:.052,sun:[.5844,.4661], sunPower:2.4, wind:.06, rain:0, fog:.55, tint:[.05,.06,.055], light:.8,   exposure:.92},
    evening: {sky:'qwantani_dusk_2',     yaw:.069,sun:[.6039,.4119], sunPower:.9,  wind:.20, rain:0, fog:.2,  tint:[.035,.04,.05], light:.55,  exposure:.95}
};
FishingWeather.pick=function(date=new Date()){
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
    uniform sampler2D skyMap; uniform float skyYaw; uniform float skyExposure;
    vec3 skyLinear(vec3 c){return pow(c,vec3(2.2));}
    vec3 skyAt(vec3 d){
        d=normalize(d);
        float u=atan(d.x,-d.z)*.15915494+.5+skyYaw;
        float vi=acos(clamp(d.y,-1.,1.))*.31830989;
        float v=1.-min(vi,.5600)/.5625;
        return skyLinear(texture2D(skyMap,vec2(u,v)).rgb)*skyExposure;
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
// The mean bed meets the water at z ≈ 2.63. Match the GPU shore fade
// for the float, including one inverse step for horizontal displacement.
const fishingShore=2.65;
function fishingWaveHeight(x,z,t,wind,shoreOffset=0){
    let px=x,pz=z,y=0;
    for(let pass=0;pass<2;pass++){
        const u=Math.min(1,Math.max(0,(pz-shoreOffset)/fishingShore));
        const strength=(.012+.075*wind)*(1-u*u*(3-2*u));
        let ox=0,oz=0;
        for(const [dx,dz,L,q,amp] of fishingWaves){
            const k=2*Math.PI/L,c=Math.sqrt(9.8/k);
            const phase=k*(dx*px+dz*pz)-c*k*t*.55;
            if(pass===0){
                const offset=q*amp*strength*Math.cos(phase);
                ox+=dx*offset;oz+=dz*offset;
            }else y+=amp*strength*Math.sin(phase);
        }
        px=x+ox;pz=z+oz;
    }
    return y;
}

// Distant layers are baked once into the session panorama, in angular space.
// Reflections then use the same shoreline as the horizon, at no extra draw
// calls or texture bindings. Do not consume the simulation random stream.
function fishingTreeLine(ctx,width,height,weather){
    let seed=915;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const dusk=weather===FishingWeather.evening||weather===FishingWeather.morning;
    const palettes=dusk?['#907987','#705e71','#464659','#31394a']:
        ['#7996a7','#587c89','#395e62','#294947'];
    const span=width/(2*Math.PI),base=height*.5/.5625;
    ctx.save();ctx.translate(0,base);ctx.scale(span,span*.68);
    const widthRad=2*Math.PI;
    for(let layer=0;layer<4;layer++){
        const phase=layer*2.1;
        const crest=x=>.011+.006*Math.sin(13*x+phase)+
            (1-layer/3)*(.068+.035*Math.sin(x*7+phase)+.016*Math.sin(17*x)+.009*Math.sin(35*x+phase));
        ctx.globalAlpha=[.42,.59,.76,.95][layer]*(1-weather.fog*.37);
        ctx.fillStyle=palettes[layer];
        ctx.beginPath();ctx.moveTo(0,.035);
        for(let i=0;i<=width;i++){
            const x=i/span;
            ctx.lineTo(x,-crest(x)-random()*.004);
        }
        ctx.lineTo(widthRad,.035);ctx.fill();
        if(layer===0||(width<=1024&&layer<3))continue;
        ctx.beginPath();
        for(let x=0;x<widthRad;x+=.003+random()*.006){
            const y=-crest(x)+.003;
            const group=.58+.27*Math.cos(x*22+phase)+.15*Math.sin(x*46);
            const h=.005+(.015+random()*.05)*group*(.58+layer*.19);
            const w=h*(.12+random()*.21);
            ctx.moveTo(x,y-h);
            for(let i=1;i<5;i++){
                ctx.lineTo(x+w*i*.25,y-h*(1-i*.25));
                ctx.lineTo(x+w*i*.12,y-h*(1-i*.25));
            }
            for(let i=4;i>0;i--){
                ctx.lineTo(x-w*i*.25,y-h*(1-i*.25));
                ctx.lineTo(x-w*i*.12,y-h*(1-(i-1)*.25));
            }
            ctx.closePath();
        }
        ctx.fill();
    }
    ctx.restore();
}

function createFishingWorld(THREE,{renderer,scene,camera,weather,economy=false,detail=false,base='fishing/',shore=4,land=false}){
    const W=weather;
    const shoreOffset=shore-4;
    let disposed=false;
    const loader=new THREE.TextureLoader();
    // Большая панорама нужна для неба, но для освещения металла хватит
    // размытой копии. Ограничиваем размер до первой отправки на видеокарту.
    function fitSky(image,width){
        if(image.width<=width)return image;
        const c=document.createElement('canvas');
        c.width=width;c.height=Math.round(image.height*width/image.width);
        c.getContext('2d').drawImage(image,0,0,c.width,c.height);
        return c;
    }
    const skyMap=loader.load(base+'sky-'+W.sky+'.jpg',tex=>{
        if(disposed)return;
        const width=Math.min(tex.image.width,renderer.capabilities.maxTextureSize,economy?(detail?2048:1024):4096);
        const c=document.createElement('canvas');c.width=width;c.height=Math.round(width*tex.image.height/tex.image.width);
        const ctx=c.getContext('2d');
        if(!ctx)return;
        ctx.drawImage(tex.image,0,0,c.width,c.height);
        fishingTreeLine(ctx,c.width,c.height,W);
        tex.image=c;
    });
    skyMap.wrapS=THREE.RepeatWrapping;skyMap.minFilter=THREE.LinearMipmapLinearFilter;skyMap.anisotropy=4;
    const normals=loader.load('models/water-normals.jpg');
    normals.wrapS=normals.wrapT=THREE.RepeatWrapping;
    const sunDir=FishingWeather.sunDir(W);
    const shared={skyMap:{value:skyMap},skyYaw:{value:W.yaw},skyExposure:{value:W.exposure}};

    // --- Небо: большой шар с панорамой (без тональной компрессии: она уже запечена) ---
    const skyMat=new THREE.ShaderMaterial({
        uniforms:{...shared,fogAmount:{value:W.fog},fogColor:{value:new THREE.Color()}},
        vertexShader:`varying vec3 vDir;void main(){vDir=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}`,
        fragmentShader:fishingSkyGLSL+`varying vec3 vDir;uniform float fogAmount;uniform vec3 fogColor;
            void main(){
                vec3 d=normalize(vDir);
                float u=atan(d.x,-d.z)*.15915494+.5+skyYaw;
                float vi=acos(clamp(d.y,-1.,1.))*.31830989;
                vec3 c=texture2D(skyMap,vec2(u,1.-min(vi,.56)/.5625)).rgb;
                // Туман у горизонта (утро, дождь).
                float haze=fogAmount*exp(-max(d.y,0.)*9.);
                c=mix(c,fogColor,haze*.75);
                gl_FragColor=vec4(c,1.);
            }`,
        side:THREE.BackSide,depthWrite:false
    });
    const sky=new THREE.Mesh(new THREE.SphereGeometry(900,48,24),skyMat);
    // The opaque water already contains the underwater view. Fill sky only
    // where no closer geometry has written depth, avoiding a full-screen redraw.
    sky.renderOrder=10;sky.frustumCulled=false;scene.add(sky);

    // Цвет тумана и освещения берём из самой панорамы (после загрузки).
    const horizonColor=new THREE.Color(.62,.68,.72),zenithColor=new THREE.Color(.4,.55,.8);
    function sampleSky(img){
        const c=document.createElement('canvas');c.width=64;c.height=18;
        const g=c.getContext('2d');g.drawImage(img,0,0,64,18);
        const px=g.getImageData(0,0,64,18).data;
        const avg=(r0,r1)=>{let s=[0,0,0],n=0;for(let y=r0;y<r1;y++)for(let x=0;x<64;x++){const i=(y*64+x)*4;s[0]+=px[i];s[1]+=px[i+1];s[2]+=px[i+2];n++;}return s.map(v=>v/n/255);};
        horizonColor.setRGB(...avg(14,16));zenithColor.setRGB(...avg(0,3));
        skyMat.uniforms.fogColor.value.copy(horizonColor);
        api.onSky?.(horizonColor,zenithColor);
    }

    // --- Слои: 1 = подводное (дно, рыбы, сваи) — рисуется в текстуру преломления ---
    const UNDER=1;
    const hdr=renderer.capabilities.isWebGL2&&renderer.extensions.has('EXT_color_buffer_float');
    const depth=renderer.capabilities.isWebGL2||renderer.extensions.has('WEBGL_depth_texture');
    const size=new THREE.Vector2();renderer.getDrawingBufferSize(size);
    const underScale=economy?(detail?.4:.32):.5;
    const refraction=new THREE.WebGLRenderTarget(Math.max(2,size.x*underScale|0),Math.max(2,size.y*underScale|0),{
        type:hdr&&!economy?THREE.HalfFloatType:THREE.UnsignedByteType
    });
    if(depth&&!economy)refraction.depthTexture=new THREE.DepthTexture(refraction.width,refraction.height,THREE.UnsignedIntType);

    // Круги на воде: x, z, время начала, сила.
    const RINGS=economy?4:12,rings=Array.from({length:RINGS},()=>new THREE.Vector4(0,0,-99,0));let ringIndex=0;

    // --- Вода ---
    const waterUniforms={
        ...shared,time:{value:0},wind:{value:W.wind},rain:{value:W.rain},
        normalMap:{value:normals},refractMap:{value:refraction.texture},depthMap:{value:refraction.depthTexture},
        sunDir:{value:sunDir},sunPower:{value:W.sunPower},sunColor:{value:new THREE.Color(1,.95,.85)},
        tint:{value:new THREE.Vector3(...W.tint)},lightLevel:{value:W.light},
        camNear:{value:camera.near},camFar:{value:camera.far},screen:{value:new THREE.Vector2(size.x,size.y)},
        rings:{value:rings},fogAmount:{value:W.fog},fogColor:{value:horizonColor}
    };
    const waveGLSL=fishingWaves.map(([dx,dz,L,q,amp],i)=>`
        {float k=${(2*Math.PI/L).toFixed(8)};float c=${Math.sqrt(9.8/(2*Math.PI/L)).toFixed(8)};
         vec2 d=vec2(${dx.toFixed(3)},${dz.toFixed(3)});float a=${amp.toFixed(3)}*(.012+.075*wind)*fade;
         float f=k*dot(d,baseXZ)-c*k*time*.55;
         p.y+=a*sin(f);
         p.xz-=d*${q.toFixed(3)}*a*cos(f);
         dPdx+=vec3(d.x*d.x*${q.toFixed(3)}*a*k*sin(f),d.x*a*k*cos(f),d.x*d.y*${q.toFixed(3)}*a*k*sin(f));
         dPdz+=vec3(d.x*d.y*${q.toFixed(3)}*a*k*sin(f),d.y*a*k*cos(f),d.y*d.y*${q.toFixed(3)}*a*k*sin(f));}`).join('');
    const waterMat=new THREE.ShaderMaterial({
        uniforms:waterUniforms,transparent:false,
        defines:{HAS_DEPTH:depth?1:0,FILTER_GLINT:renderer.capabilities.isWebGL2?1:0},
        vertexShader:`
            uniform float time,wind;varying vec3 vWorld;varying vec3 vNormal;varying vec4 vClip;
            void main(){
                vec3 p=(modelMatrix*vec4(position,1.)).xyz;
                vec2 baseXZ=p.xz;
                float dist=length(baseXZ-cameraPosition.xz);
                float shore=clamp((baseXZ.y-(${shoreOffset.toFixed(2)}))/${fishingShore},0.,1.);
                float fade=(1.-smoothstep(60.,220.,dist))*(1.-shore*shore*(3.-2.*shore));
                vec3 dPdx=vec3(1.,0.,0.),dPdz=vec3(0.,0.,1.);
                ${waveGLSL}
                // Differentiate the shore fade as well as each wave phase.
                if(shore>0.&&shore<1.){
                    vec3 displaced=p-vec3(baseXZ.x,0.,baseXZ.y);
                    float envelope=(1.-shore)*(1.-shore)*(1.+2.*shore);
                    dPdz-=displaced*(6.*shore*(1.-shore)/(${fishingShore}*max(envelope,.0001)));
                }
                vWorld=p;vNormal=normalize(cross(dPdz,dPdx));
                vClip=projectionMatrix*viewMatrix*vec4(p,1.);gl_Position=vClip;
            }`,
        fragmentShader:fishingSkyGLSL+`
            uniform float time,wind,rain,sunPower,lightLevel,camNear,camFar,fogAmount;
            uniform sampler2D normalMap,refractMap,depthMap;uniform vec3 sunDir,sunColor,tint,fogColor;uniform vec2 screen;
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
                // Сохраняем яркость блика, расширяя его на субпиксельной ряби.
                float gloss=900.;
                #if FILTER_GLINT
                    vec3 nx=dFdx(N),ny=dFdy(N);
                    gloss/=1.+min(8.,110.*(dot(nx,nx)+dot(ny,ny)));
                #endif
                float ndh=clamp(dot(N,H),0.,1.);
                float spec=(pow(ndh,gloss)*gloss*(12./900.)+pow(ndh,90.)*.08)*sunPower;
                // Преломление: дно и рыбы из текстуры, сдвинутые рябью.
                vec2 suv=vClip.xy/vClip.w*.5+.5;
                float surfaceZ=linearDepth(gl_FragCoord.z);
                // At the waterline the bottom is too close to refract a full ripple.
                float shallow=1.-smoothstep(0.,${fishingShore},vWorld.z-(${shoreOffset.toFixed(2)}));
                vec2 off=N.xz*.045*(1.-smoothstep(5.,60.,dist))*shallow;
                #if HAS_DEPTH
                float sceneZ=linearDepth(texture2D(depthMap,suv+off).r);
                if(sceneZ<surfaceZ){off=vec2(0.);sceneZ=linearDepth(texture2D(depthMap,suv).r);}
                float thick=max(sceneZ-surfaceZ,0.);
                #else
                // WebGL 1 без текстуры глубины: профиль дна совпадает с bedHeight.
                float d=max(4.-vWorld.z,0.);
                float thick=clamp(d*.32+d*d*.006-.45,0.,3.75)/max(facing,.25);
                #endif
                vec3 below=texture2D(refractMap,suv+off).rgb;
                // Чем толще слой воды, тем меньше видно: красный гаснет быстрее (зеленовато-бурая речная вода).
                vec3 absorb=exp(-thick*vec3(1.1,.62,.55));
                vec3 deep=tint*lightLevel*(.55+.45*clamp(sunDir.y*2.,0.,1.));
                vec3 water=below*absorb+deep*(1.-absorb);
                // Мутность у самой поверхности при взгляде вскользь.
                water=mix(water,deep,clamp(1.-facing,0.,1.)*.35);
                vec3 color=mix(water,refl,fresnel)+sunColor*spec;
                // Пена у кромки и у опор (там, где вода тонкая).
                float foamEdge=1.-smoothstep(.02,.22,thick);
                float foamNoise=texture2D(normalMap,uv*.9+time*.03).r;
                color=mix(color,vec3(.9,.92,.9)*lightLevel,foamEdge*smoothstep(.35,.75,foamNoise)*.55);
                // Даль тонет в дымке у горизонта.
                float haze=clamp(1.-exp(-dist*(.002+.012*fogAmount)),0.,1.);
                color=mix(color,skyAt(vec3(-V.x,.02,-V.z)),haze*.85);
                gl_FragColor=vec4(color,1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    });
    // Same wave displacement and float rings, one normal lookup, no depth reads or rain loop.
    if(economy)waterMat.fragmentShader=(detail?fishingSkyGLSL:'')+`
        varying vec3 vWorld,vNormal;varying vec4 vClip;
        uniform float time,wind,rain,sunPower,lightLevel;
        uniform sampler2D normalMap,refractMap;
        uniform vec3 sunDir,tint,fogColor;
        uniform vec4 rings[${RINGS}];
        void main(){
            vec3 V=normalize(cameraPosition-vWorld);
            vec2 ripple=(texture2D(normalMap,vWorld.xz*.105+time*vec2(.014,-.019)).xy-.5)*(.13+wind*.25+rain*.1);
            for(int i=0;i<${RINGS};i++){
                vec4 r=rings[i];float age=time-r.z;
                if(age<0.||age>3.)continue;
                vec2 delta=vWorld.xz-r.xy;float d=length(delta);
                float front=d-age*(.55+.35*r.w);
                ripple+=delta/max(.001,d)*max(0.,1.-abs(front)*7.)*(1.-age/3.)*r.w*.12;
            }
            vec3 N=normalize(vNormal+vec3(ripple.x,0.,ripple.y));
            vec2 uv=vClip.xy/vClip.w*.5+.5;
            vec3 bed=texture2D(refractMap,uv+N.xz*.019).rgb;
            float edge=clamp(1.-dot(N,V),0.,1.);
            float glint=pow(max(0.,dot(N,normalize(V+sunDir))),180.)*sunPower;
            // Keep the original two-sampler budget on weak devices.
            ${detail?`
            vec3 R=reflect(-V,N);
            R.y=abs(R.y)+.003;
            vec3 reflected=skyAt(R);`:`
            vec3 reflected=fogColor*mix(vec3(.56,.78,.86),vec3(1.),smoothstep(.05,.4,V.y));`}

            float deep=smoothstep(0.,6.,-vWorld.z);
            vec3 base=mix(bed,tint*lightLevel,.24+.68*deep);
            float f=edge*edge;
            vec3 surface=mix(base,reflected,.034+.94*f*f*edge);
            surface=mix(surface,fogColor,.17*smoothstep(14.,120.,length(cameraPosition-vWorld)));
            gl_FragColor=vec4(surface+glint*.65,1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }`;
    // Сетка воды: мелкая у игрока, крупная вдали (кольца).
    function waterGeometry(){
        const pos=[],idx=[];const radial=[];
        for(let r=0;r<=1;r+=.001){const d=r<.4?r*50:20+Math.pow((r-.4)/.6,2.2)*640;radial.push(d);if(d>660)break;}
        const step=Math.max(1,Math.floor(radial.length/110));
        const rs=radial.filter((d,i)=>i%(economy&&d>20?step*2:step)===0);
        const seg=economy?96:160;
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
    const bedMat=economy?new THREE.MeshLambertMaterial({map:bedMap,color:0xb0a898}):new THREE.MeshStandardMaterial({map:bedMap,normalMap:bedTex('nor'),roughness:.95,color:0xb0a898});
    const caustic={time:{value:0},sunPower:{value:W.sunPower*W.light}};
    if(!economy)bedMat.onBeforeCompile=sh=>{
        Object.assign(sh.uniforms,caustic);
        sh.vertexShader='varying vec3 vBed;\n'+sh.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvBed=(modelMatrix*vec4(transformed,1.)).xyz;');
        sh.fragmentShader='uniform float time,sunPower;varying vec3 vBed;\nfloat cst(vec2 p){vec2 i=floor(p),f=fract(p);float m=1.;for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){vec2 g=vec2(a,b);vec2 o=fract(sin(vec2(dot(i+g,vec2(127.1,311.7)),dot(i+g,vec2(269.5,183.3))))*43758.5453);o=.5+.5*sin(time*.8+6.2831*o);m=min(m,length(g+o-f));}return m;}\n'
            +sh.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
                {float depth=clamp(-vBed.y,0.,4.);
                 float c=pow(1.-cst(vBed.xz*1.3),5.)*.6+pow(1.-cst(vBed.xz*2.1+3.1),6.)*.4;
                 totalEmissiveRadiance+=diffuseColor.rgb*c*sunPower*.35*exp(-depth*.45)*smoothstep(0.,.25,depth);}`);
    };
    const bedSize=120,bedSeg=economy?56:120;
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
    // Draw the angler and the pier first, then the water, then the bed.
    // Refraction still sees the entire bed in its separate pass.
    bed.renderOrder=2;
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
        const lg=new THREE.PlaneGeometry(90,26,economy?90:180,economy?26:52);lg.rotateX(-Math.PI/2);lg.translate(0,0,11);
        const lp=lg.attributes.position,colors=new Float32Array(lp.count*3);
        for(let i=0;i<lp.count;i++){
            const x=lp.getX(i),z=lp.getZ(i),b=bedHeight(x,z);
            // Ниже уровня воды трава прячется под илистое дно: у воды видна полоска мокрой земли.
            const y=b>.05?landHeight(x,z):b-.06;lp.setY(i,y);
            const wet=Math.min(1,Math.max(0,(y-.05)/.18));
            colors[i*3]=.55+.45*wet;colors[i*3+1]=.5+.5*wet;colors[i*3+2]=.42+.58*wet;
        }
        lg.setAttribute('color',new THREE.BufferAttribute(colors,3));
        lg.computeVertexNormals();
        {const uv=lg.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*90/2.2,uv.getY(i)*26/2.2);}
        const grass=loader.load('models/ground-grass.webp');grass.wrapS=grass.wrapT=THREE.RepeatWrapping;grass.colorSpace=THREE.SRGBColorSpace;grass.anisotropy=4;
        const turf=economy?new THREE.MeshLambertMaterial({map:grass,vertexColors:true}):
            new THREE.MeshStandardMaterial({map:grass,vertexColors:true,roughness:.95});
        landMesh=new THREE.Mesh(lg,turf);
        landMesh.receiveShadow=true;landMesh.layers.enable(UNDER);scene.add(landMesh);
    }

    // A narrow band of rushes frames the cast, including on the lightweight
    // path without the optional plant downloads. One draw, open centre.
    let rushMat;
    if(land){
        const xyz=[],colors=[],idx=[];
        const frac=n=>n-Math.floor(n);
        for(let i=0;i<124;i++){
            const n=frac(i*.618034),q=frac(i*.34889);
            const x=(i%2?-1:1)*(.70+.94*n),z=-.93+q*.89;
            const y=landHeight(x,z)-.026,h=.29+.67*frac(i*.7334);
            const dx=.23*Math.sin(i*4.2),dz=.13*Math.cos(i*.97);
            const b=xyz.length/3,w=.009+.018*frac(i*.17);
            xyz.push(x-w,y,z,x+w,y,z,x+dx*.27-w*.57,y+h*.63,z+dz*.4,
                x+dx*.27+w*.57,y+h*.63,z+dz*.4,x+dx,y+h,z+dz);
            const tint=.31+q*.58;
            for(const shade of [.18,.21,.8,1,1.3]){
                colors.push(.21*tint*shade,.40*tint*shade,.068*tint*shade);
            }
            idx.push(b,b+1,b+2,b+2,b+1,b+3,b+2,b+3,b+4);
            // Taller brown seed heads break up the green at the waterline.
            if(i%13===0){
                const top=y+.68+.43*q,lean=dx*.54;
                const strip=[[y,.005],[top-.01,.005],[top,.015],[top+.113,.015],[top+.125,.007],[top+.136,.002]];
                for(let j=0;j<strip.length;j++){
                    const [level,radius]=strip[j],k=xyz.length/3;
                    const centre=x+lean*(level-y)/(top-y);
                    xyz.push(centre-radius,level,z,centre+radius,level,z);
                    if(j<2)colors.push(.075,.11,.025,.14,.2,.036);
                    else colors.push(.068,.028,.012,.22,.095,.032);
                    if(j)idx.push(k-2,k-1,k,k,k-1,k+1);
                }
            }
        }
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
        g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(idx);
        rushMat=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,color:new THREE.Color().setScalar(W.light)});
        scene.add(new THREE.Mesh(g,rushMat));
    }

    // Свет: солнце из панорамы + мягкий свет неба.
    const hemi=new THREE.HemisphereLight(0xfff7ec,0x998875,(economy?2.25:1.24)*W.light);scene.add(hemi);
    const sun=new THREE.DirectionalLight(0xfff1dc,(.6+W.sunPower*.55)*W.light);
    sun.position.copy(sunDir).multiplyScalar(40);sun.target.position.set(0,0,-6);scene.add(sun,sun.target);
    const shadowSize=economy?512:1024;
    sun.castShadow=!economy;sun.shadow.mapSize.set(shadowSize,shadowSize);
    Object.assign(sun.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:1,far:90});sun.shadow.bias=-.0004;sun.shadow.normalBias=.03;
    sun.layers.enable(UNDER);hemi.layers.enable(UNDER);
    // Окружение для металла и лака снастей — та же панорама.
    let environment=null;
    function useEnvironment(){
        if(!hdr)return;
        const pmrem=new THREE.PMREMGenerator(renderer);
        const tex=new THREE.Texture(fitSky(skyMap.image,economy?512:1024));
        tex.mapping=THREE.EquirectangularReflectionMapping;tex.colorSpace=THREE.SRGBColorSpace;tex.needsUpdate=true;
        try{
            environment=pmrem.fromEquirectangular(tex);
            scene.environment=environment.texture;
        }finally{tex.dispose();pmrem.dispose();}
    }
    let skyReady=false;

    const api={
        UNDER,water,bed,sky,sun,sunDir,hemi,bedHeight,landHeight,land:landMesh,horizonColor,
        surface(x,z,t){return fishingWaveHeight(x,z,t,W.wind,shoreOffset);},
        ring(x,z,strength=1,t=waterUniforms.time.value){rings[ringIndex].set(x,z,t,strength);ringIndex=(ringIndex+1)%RINGS;},
        resize(w,h){refraction.setSize(Math.max(2,w*underScale|0),Math.max(2,h*underScale|0));waterUniforms.screen.value.set(w,h);},
        update(t){
            // PMREM сам рисует сцену. Вызов из Texture.onUpdate менял активный
            // шейдер посреди отрисовки неба. Готовим отражения до обоих проходов.
            if(!skyReady&&skyMap.image){
                skyReady=true;
                sampleSky(skyMap.image);
                if(!economy)useEnvironment();
            }
            waterUniforms.time.value=t;caustic.time.value=t;
        },
        // Перед кадром: подводный слой в текстуру преломления.
        renderUnder(){
            const mask=camera.layers.mask;water.visible=false;sky.visible=false;
            camera.layers.set(UNDER);
            renderer.setRenderTarget(refraction);renderer.setClearColor(0x2a3a2c,1);
            renderer.render(scene,camera);renderer.setRenderTarget(null);
            camera.layers.mask=mask;water.visible=true;sky.visible=true;
        },
        dispose(){
            if(disposed)return;
            disposed=true;
            if(environment&&scene.environment===environment.texture)scene.environment=null;
            refraction.dispose();environment?.dispose();sun.shadow.dispose();rushMat?.dispose();
            // These resources belong to this fishing session. Leave shared
            // model textures and materials in the tackle cache alone.
            for(const tex of [skyMap,normals,bedMap,bedMat.normalMap])tex?.dispose();
            if(landMesh){landMesh.material.map.dispose();landMesh.material.dispose();}
            for(const mat of [skyMat,waterMat,bedMat])mat.dispose();
            scene.traverse(o=>{o.geometry?.dispose();});
        }
    };
    return api;
}
