'use strict';

// Sampling by travelled distance keeps the tyre pitch stable even at low FPS.
function wheelTrail(earth,draw,splash){
    const lanes=new Map();
    const spacing=.14;
    function wheel(id,x,z,yaw,width,load,sign,side,speed,slip=0){
        let lane=lanes.get(id);
        if(!lane||Math.hypot(x-lane.x,z-lane.z)>1.6){
            lanes.set(id,{x,z,yaw,remaining:spacing,travel:0});
            return;
        }
        const dx=x-lane.x,dz=z-lane.z,dist=Math.hypot(dx,dz);
        if(!dist)return;
        const turn=Math.atan2(Math.sin(yaw-lane.yaw),Math.cos(yaw-lane.yaw));
        for(;lane.remaining<=dist;lane.remaining+=spacing){
            const f=lane.remaining/dist,u=lane.x+dx*f,v=lane.z+dz*f;
            const soft=earth.wheelSoftness?.(u,v)||0;
            lane.travel+=spacing*sign;
            if(!soft){lane.last=null;continue;}
            const pressure=spacing*load*(.006+.15*soft*soft)*(1+1.2*slip);
            const depth=earth.rut(u,v,pressure,soft);
            if(!depth||!width){lane.last=null;continue;}
            const point={x:u,z:v,yaw:lane.yaw+turn*f,s:lane.travel,width,soft,depth};
            if(splash&&soft>.53&&Math.abs(speed)>.6){
                const mud=(soft-.53)/.47*Math.min(1,.3+depth*10);
                splash(u,v,point.yaw,side,speed*(1+slip),mud);
            }
            if(lane.last)draw(lane.last,point);
            lane.last=point;
        }
        lane.remaining-=dist;
        lane.x=x;lane.z=z;lane.yaw=yaw;
    }
    // Integrate belt travel, not frames. Even when the axle barely advances
    // the lugs displace soil backwards through the contact patch.
    function churn(id,x,z,yaw,width,load,side,scrub,dt,speed){
        const lane=lanes.get(id);
        if(!lane||!scrub||dt<=0)return;
        // Do not transfer a partly completed tooth to the opposite side
        // of the contact patch when rocking out of a trench.
        const direction=Math.sign(scrub);
        if(lane.spinDir!==direction){lane.spinDir=direction;lane.spinTravel=0;}
        lane.spinTravel+=Math.abs(scrub)*dt;
        const pitch=.18;
        const steps=Math.floor((lane.spinTravel+1e-9)/pitch);
        if(!steps)return;
        lane.spinTravel-=steps*pitch;
        const soft=earth.wheelSoftness(x,z);
        if(soft<=.42)return;
        const force=(soft-.42)/.58;
        const power=pitch*load*force*force*.094;
        const dx=Math.sin(yaw)*.14,dz=Math.cos(yaw)*.14;
        let depth=0;
        for(let i=0;i<steps;i++){
            depth=earth.rut(x,z,power,soft,scrub<0?yaw+Math.PI:yaw);
            if(!depth)return;
            if(splash)splash(x,z,yaw,side,scrub+speed,force);
        }
        // At crawling speed there may not be two rolling samples yet.
        // Use the actual contact length, never connect to the previous lane.
        if(Math.abs(speed)<.35){
            const centre={x,z,yaw,width,depth,soft,s:lane.travel};
            for(const sign of [-1,1]){
                const edge={...centre,x:x+dx*sign,z:z+dz*sign,s:centre.s+.14*sign};
                if(!earth.wheelSoftness(edge.x,edge.z))continue;
                if(sign<0)draw(edge,centre);else draw(centre,edge);
            }
        }
    }
    return {wheel,churn,lift:id=>lanes.delete(id),reset:()=>lanes.clear()};
}

// Карта высот отпечатка, одна на все следы. Плитка повторяется вдоль следа каждые 1,55 м.
//   R — рисунок легковой шины (1 — вдавлено блоком), A — «ёлочка» трактора,
//   G — комья выдавленной грязи, B — мелкое зерно.
function tyreTexture(THREE){
    const w=128,h=512,bytes=new Uint8Array(w*h*4);
    let seed=83;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    // Гладкий шум, который сходится сам с собой на стыке плитки (только вдоль следа).
    function noise(cx,cy){
        const grid=Float32Array.from({length:(cx+2)*cy},rand),ease=t=>t*t*(3-2*t);
        return (x,y)=>{
            const u=x*cx,v=y*cy,i=Math.floor(u),j=Math.floor(v),a=ease(u-i),b=ease(v-j),at=(m,n)=>grid[(n%cy)*(cx+2)+m];
            return (at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b;
        };
    }
    const lumps=noise(5,16),clods=noise(12,40),crumbs=noise(30,110);
    const frac=v=>v-Math.floor(v),clamp=v=>Math.max(0,Math.min(1,v));
    const block=(t,a,b,soft)=>clamp((t-a)/soft)*clamp((b-t)/soft);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const k=(j*w+i)*4,x=i/(w-1),v=j/h,u=(x*2-1)/.57,d=Math.abs(u);   // d=1 — край шины
        const wobble=(crumbs(x,v)-.5)*.1;
        // Легковая вездеходная шина: два ряда шашек посередине и косые грунтозацепы по плечам.
        const mid=block(frac(v*16+(u>0?.5:0)+d*.35+wobble),.05,.72,.12)*block(d,.05,.5,.07);
        const side=block(frac(v*16+(u>0?.25:.75)-d*.3+wobble),.08,.62,.12)*block(d,.56,1.02,.06);
        // Трактор: длинные косые грунтозацепы, сходятся у середины со сдвигом в полшага.
        const lug=block(frac(v*7-d*.95+(u>0?.5:0)+wobble*.7),.04,.4,.09)*block(d,-.04,1.03,.07);
        bytes[k]=255*Math.max(mid,side);
        bytes[k+1]=255*clamp(.55*lumps(x,v)+.45*clods(x,v));
        bytes[k+2]=255*clamp(.5*crumbs(x,v)+.5*rand());
        bytes[k+3]=255*lug;
    }
    const t=new THREE.DataTexture(bytes,w,h);
    t.wrapT=THREE.RepeatWrapping;t.generateMipmaps=true;t.anisotropy=4;
    t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.needsUpdate=true;
    return t;
}

// Колея в пикселях (23.12.2026). Приём из Spintires/MudRunner: след — лента вдоль пути колеса, а глубину
// показывает параллакс по карте высот. Проход луча взят из ParallaxShader three.js r110
// (MIT, https://github.com/mrdoob/three.js/blob/r110/examples/js/shaders/ParallaxShader.js), режим occlusion.
// Высоты — в метрах от поверхности земли, вниз — минус. Земля под лентой уже опущена (earth.rut),
// здесь — узкий профиль самой шины: дно, отвесные стенки, рисунок протектора, комья по краям, вода.
const trackGLSL=`
uniform sampler2D trackMap,mudMap;uniform samplerCube trackSky;uniform float trackSkyOn,wxWet,wxSnow,wxDay;
varying vec4 vTrack;varying vec3 vTrackWorld;varying vec2 vTrackUv;varying float vTrackFade,vTrackRoad;
float trackCut(){return clamp(.012+vTrack.x*.62,0.,.085)*smoothstep(.2,.5,vTrack.z+.35*wxWet);}
float trackHeight(vec2 p,float cut){
    vec4 t=texture2D(trackMap,p);
    float x=abs(p.x*2.-1.)+(t.g-.5)*.10;
    float bed=1.-smoothstep(.47,.61,x);
    // В жидкой грязи рисунок шины заплывает, в плотной сырой земле стоит чётко.
    float crisp=1.-.8*smoothstep(.72,1.,vTrack.z);
    float tread=mix(t.r,t.a,smoothstep(.17,.2,vTrack.y))*mix(.4,1.,crisp);
    float lug=min(.022,.35*cut+.004)*tread;
    float clod=(t.g-.62)*.035*smoothstep(.42,.6,x)*(1.-smoothstep(.8,1.,x))*smoothstep(.01,.05,cut);
    return -bed*(cut*.78+lug)+clod+(t.b-.5)*.006-.004;
}
// Сдвиг координат отпечатка на метр глубины вдоль направления dir (в осях камеры).
vec2 trackSlide(vec3 dir,vec3 n){
    vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
    vec3 r1=cross(sy,n),r2=cross(n,sx);
    float det=dot(sx,r1);
    if(abs(det)<1e-12)return vec2(0.);
    vec2 k=vec2(dot(r1,dir),dot(r2,dir))/det;
    return (dFdx(vTrackUv)*k.x+dFdy(vTrackUv)*k.y)/max(.22,abs(dot(n,dir)));
}
vec2 trackTrace(vec2 slide,float cut){
#ifdef TRACK_RELIEF
    float deep=cut+.03,stepH=deep/float(TRACK_RELIEF),layer=0.;
    vec2 at=vTrackUv,move=slide*stepH;
    float h=-trackHeight(at,cut),before=h;
    for(int i=0;i<TRACK_RELIEF;i++){
        if(h<=layer)break;
        layer+=stepH;at-=move;before=h;h=-trackHeight(at,cut);
    }
    float next=h-layer,prev=before-layer+stepH;
    return at+move*clamp(next/min(-1e-5,next-prev),0.,1.);
#else
    return vTrackUv;
#endif
}
`;
// Небо и мокрая грязь общие с болотцем (bog.js); пока картинка не пришла — ровный цвет.
function trackMaterial(THREE,scene,eco){
    const wx=globalThis.WorldWeather?.uniforms||{};
    const flat=new THREE.DataTexture(new Uint8Array([92,72,54,255]),1,1);flat.needsUpdate=true;
    const uniforms={trackMap:{value:tyreTexture(THREE)},mudMap:{value:flat},trackSky:{value:null},trackSkyOn:{value:0},
        wxWet:wx.wxWet||{value:0},wxSnow:wx.wxSnow||{value:0},wxDay:wx.wxDay||{value:1}};
    const mat=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true,depthWrite:false,
        roughness:.95,metalness:0,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
    if(!eco)mat.defines={...mat.defines,TRACK_RELIEF:10};
    mat.userData.track=uniforms;
    mat.userData.art=()=>{
        const art=globalThis.bogArt?.map;
        if(art)uniforms.mudMap.value=art;
        if(!uniforms.trackSky.value&&scene.background?.isCubeTexture){uniforms.trackSky.value=scene.background;uniforms.trackSkyOn.value=1;}
        return !!art;
    };
    mat.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,uniforms);
        shader.vertexShader='attribute vec4 trackInfo;attribute float fade,roadway;varying vec4 vTrack;varying vec3 vTrackWorld;varying vec2 vTrackUv;varying float vTrackFade,vTrackRoad;\n'+
            shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
            vTrack=trackInfo;vTrackFade=fade;vTrackRoad=roadway;vTrackUv=uv;vTrackWorld=(modelMatrix*vec4(position,1.)).xyz;`);
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+trackGLSL)
        .replace('#include <color_fragment>',`
            vec3 trackN=normalize(vNormal)*(gl_FrontFacing?1.:-1.);
            vec3 trackEye=normalize(vViewPosition);
            float cut=trackCut();
            vec2 trackAt=trackTrace(trackSlide(trackEye,trackN),cut);
            float th=trackHeight(trackAt,cut);
            vec4 tt=texture2D(trackMap,trackAt);
            float across=abs(trackAt.x*2.-1.);
            vec3 eyeWorld=normalize(cameraPosition-vTrackWorld);
            vec2 mudXZ=vTrackWorld.xz+eyeWorld.xz/max(.25,eyeWorld.y)*th;
            // Сколько тут настоящей грязи: сухой луг только примят и темнее, сырая земля выворочена.
            float moist=clamp((vTrack.z-.45)/.55+.55*wxWet,0.,1.);
            float mud=smoothstep(.2,.52,vTrack.z+.35*wxWet+vTrack.x*2.4);
            vec3 art=texture2D(mudMap,mudXZ*.62).rgb*.6+texture2D(mudMap,mudXZ.yx*.21+.37).rgb*.4;
            vec3 kind=vColor.rgb/max(.02,max(vColor.r,max(vColor.g,vColor.b)));
            vec3 clay=art*mix(vec3(1.),kind*vec3(1.,1.12,1.3),.72)*mix(1.3,.62,moist);
            clay*=.86+.34*tt.g+.16*(tt.b-.5);
            // Вывороченные комья на валике подсыхают и светлее дна.
            clay*=mix(1.,1.12,smoothstep(.5,.75,across)*(1.-.6*moist));
            // В болотце земля чёрная, торфяная.
            clay*=1.-.5*smoothstep(.88,1.,vTrack.z)*(1.-vTrackRoad);
            float sink=clamp(-th/max(.012,cut),0.,1.2);
            clay*=mix(1.,.6,sink*mud);
            vec3 pressed=vColor.rgb*.30;
            diffuseColor.rgb=mix(pressed,clay,mud);
            float ragged=across+(tt.g-.5)*.55;
            float bed=1.-smoothstep(.5,.62,across+(tt.g-.5)*.16);
            float tread=mix(tt.r,tt.a,smoothstep(.17,.2,vTrack.y));
            float alpha=mix(bed*(.20+.26*tread),1.-smoothstep(.62,.98,ragged),mud);
            // Вода стоит на дне: чем сырее и глубже, тем выше уровень.
            float level=-cut*mix(1.25,.30,moist)+.003*sin(mudXZ.x*5.+mudXZ.y*3.);
            float pool=smoothstep(-.001,.012,level-th)*smoothstep(.45,.8,moist)*smoothstep(.02,.05,cut)*bed*(1.-step(.3,wxSnow));
            // В луже на дороге следа под водой почти не видно.
            float under=vTrackRoad*smoothstep(.80,.94,vTrack.z);
            alpha*=1.-.82*under;pool*=1.-under;
            // В жидком болотце колею тут же затягивает жижей: зеркала воды в ней нет.
            pool*=1.-.8*smoothstep(.8,.95,vTrack.z)*(1.-vTrackRoad);
            // По снегу колёса выносят грязь: след серый, на дне тёмный. Грунтовки накатаны, снега на них нет.
            float snowy=clamp(wxSnow,0.,1.)*(1.-vTrackRoad);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.43,.45,.49)*(.75+.4*tt.g),snowy*mix(.85,.45,mud)*(1.-.4*sink));
            alpha=max(alpha,bed*.7*snowy);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.052,.037,.024),pool*.8);
            diffuseColor.a=alpha*vTrackFade;
            if(diffuseColor.a<.012)discard;`)
        .replace('#include <roughnessmap_fragment>',`float roughnessFactor=roughness;
            roughnessFactor=mix(mix(.95,.55,moist*mud*(.55+.45*tt.b)),.06,pool*pool);`)
        .replace('#include <normal_fragment_maps>',`
            {
                vec2 gx=dFdx(vTrackUv),gy=dFdy(vTrackUv);
                vec2 dH=vec2(trackHeight(trackAt+gx,cut),trackHeight(trackAt+gy,cut))-th;
                vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
                vec3 r1=cross(sy,normal),r2=cross(normal,sx);
                float det=dot(sx,r1);
                vec3 grad=sign(det)*(dH.x*r1+dH.y*r2)*mix(.35,1.,mud);
                vec3 bumped=normalize(abs(det)*normal-grad);
                normal=normalize(mix(bumped,normal,min(1.,pool*4.)));
            }
            #if NUM_DIR_LIGHTS > 0 && defined(TRACK_RELIEF)
            if(mud>.05){
                // Тень от стенки колеи: пять шагов от дна к солнцу.
                vec3 sun=directionalLights[0].direction;
                vec2 toSun=trackSlide(sun,trackN);
                float shade=0.,start=mix(th,max(th,level),pool);
                for(int i=1;i<=5;i++){
                    float up=float(i)*(cut+.02)*.2;
                    shade=max(shade,(trackHeight(trackAt+toSun*up,cut)-start-up)*70./float(i));
                }
                diffuseColor.rgb*=1.-.5*clamp(shade,0.,1.)*mud*step(0.,dot(sun,trackN));
            }
            #endif`)
        .replace('#include <opaque_fragment>',`
            if(pool>.01){
                float fresnel=.04+.72*pow(1.-clamp(dot(trackEye,normal),0.,1.),4.);
                vec3 bounce=reflect(-eyeWorld,vec3(0.,1.,0.));
                vec3 sky=mix(vec3(.42,.5,.56)*wxDay,textureCube(trackSky,vec3(-bounce.x,abs(bounce.y),bounce.z)).rgb*(.12+.88*wxDay),.7*trackSkyOn);
                outgoingLight=mix(outgoingLight,sky,pool*fresnel);
            }
            #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey=()=>'tyre-track-v6';
    return mat;
}

// World-space stamps survive vehicle changes, streaming and saves. Coordinates
// are in centimetres, angles in milliradians, depths in mm. The two endpoints
// share one texture period so a wrap never stretches a lug across a whole row.
function createTrackHistory(){
    const limit=16384,stamps=new Map();
    function put(a,b,onEvict){
        const id=Math.round((a.x+b.x)*7)+','+Math.round((a.z+b.z)*7)+','+Math.round(b.width*100);
        const entry={a,b,id};
        stamps.delete(id);stamps.set(id,entry);
        if(stamps.size>limit){
            const oldest=stamps.keys().next().value;
            stamps.delete(oldest);onEvict?.(oldest);
        }
        return entry;
    }
    function pack(){
        const q=Math.round;
        return Array.from(stamps.values(),({a,b})=>[q(a.x*100),q(a.z*100),q(b.x*100),q(b.z*100),
            q(a.yaw*1000),q(b.yaw*1000),q(a.s*100)%155,q((b.s-a.s)*100),
            q(b.width*100),q(b.soft*100),q(a.depth*1000),q(b.depth*1000)]);
    }
    function restore(records){
        if(!Array.isArray(records))return;
        for(const r of records.slice(-limit)){
            if(!Array.isArray(r)||r.length!==12||!r.every(Number.isSafeInteger))continue;
            const [x,z,u,v,h,g,s,ds,w,m,d,e]=r;
            if(Math.hypot(u-x,v-z)>18||Math.abs(ds)>16||w<1||w>40||m<0||m>100||d<0||d>220||e<0||e>220)continue;
            const a={x:x/100,z:z/100,yaw:h/1000,s:s/100,width:w/100,soft:m/100,depth:d/1000};
            put(a,{...a,x:u/100,z:v/100,yaw:g/1000,s:(s+ds)/100,depth:e/1000});
        }
    }
    return {put,pack,restore,stamps};
}

function lowTrackBudget(){
    return globalThis.walkEconomy?.()||globalThis.navigator?.deviceMemory<=4||
        (globalThis.screen&&Math.min(screen.width,screen.height)<760);
}

// Лента шире шины: по краям ложится выдавленная грязь.
const TRACK_WIDE=1.75;
function createTyreTracks(THREE,scene,ground,earth){
    const history=earth.tyreHistory||createTrackHistory();
    const capacity=lowTrackBudget()?1536:3072;
    const mat=trackMaterial(THREE,scene,lowTrackBudget());
    globalThis.WorldWeather?.liftOverSnow?.(mat);   // колея не тонет в снегу (иначе мигает)

    // Keep indices 16-bit even for a full saved history. A normal drive needs
    // only the original mesh. Dense yards add shared-material pages on demand.
    function page(capacity,profile){
        const n=profile.length;
        const geometry=new THREE.BufferGeometry(),index=[];
        function attribute(name,size){
            const a=new THREE.BufferAttribute(new Float32Array(capacity*2*n*size),size);
            a.setUsage(THREE.DynamicDrawUsage);geometry.setAttribute(name,a);return a;
        }
        const pos=attribute('position',3),uv=attribute('uv',2),color=attribute('color',3),normal=attribute('normal',3);
        for(let slot=0;slot<capacity;slot++)for(let i=0;i<n-1;i++){
            const a=slot*2*n+i;
            index.push(a,a+n,a+1,a+1,a+n,a+n+1);
        }
        geometry.setIndex(index);geometry.setDrawRange(0,0);
        const info=attribute('trackInfo',4),roadway=attribute('roadway',1);
        const fade=attribute('fade',1);
        const mesh=new THREE.Mesh(geometry,mat);
        mesh.name='tyre-ribbons';mesh.renderOrder=-1;mesh.frustumCulled=false;mesh.receiveShadow=true;
        mesh.userData.skipSunCast=true;mesh.visible=false;scene.add(mesh);

        return {capacity,profile,n,mesh,pos,uv,color,normal,info,roadway,fade,attributes:[pos,uv,color,normal,info,roadway,fade],
            slots:[],free:[]};
    }
    const detail=page(capacity,[-1,-.81,-.67,-.51,0,.51,.67,.81,1]),extras=[];
    function available(p){return p.free.length||p.slots.length<p.capacity;}
    function compact(){
        // Two shoulders and the centreline keep the tyre pitch and colour
        // without modelling every clump on the lip (4 triangles instead of 16).
        let p=extras.find(available);
        if(!p){p=page(4096,[-1,0,1]);extras.push(p);}
        return p;
    }
    const raceSpots=new WeakMap();   // трасса не двигается: грязь под отпечатком ищем один раз
    function row({profile,n,pos,uv,color,normal,info,roadway,fade},k,p){
        const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
        // Затягивающийся след (earth.healRuts) мельчает и растворяется по краям.
        const now=earth.rutAt(p.x,p.z),life=Math.min(1,now/Math.max(.003,p.depth)*1.4);
        const depth=Math.max(p.depth*life,now);
        const wet=Math.max(0,(p.soft-.44)/.56),y=ground(p.x,p.z);
        // Лента гоночной грунтовки и жижа на ней лежат выше земли (race-track.js), иначе след под ними не видно.
        let race=raceSpots.get(p);
        if(race===undefined)raceSpots.set(p,race=typeof raceMudAt==='function'?raceMudAt(p.x,p.z):null);
        const road=race!==null||typeof cityPlan!=='undefined'&&cityPlan.dirtAt?.(p.x,p.z);
        const lift=race!==null?(race>0?.095:.06):road ? .035 : 0;
        // Use the same sand bars as the terrain shader, including bends.
        const soil=road?0:earth.trackDensity?.(p.x,p.z)||0;
        const stone=Math.max(0,Math.min(1,(soil-1550)/500));
        const sand=soil?Math.max(0,Math.min(1,(soil-1440)/110))*(1-stone):!road&&typeof sandMargin==='function'?Math.max(0,Math.min(1,.7-sandMargin(p.x,p.z,y+depth))):0;
        const dry=Math.max(0,Math.min(1,(.62-p.soft)/.4-depth*10));
        const displaced=Math.min(.079,depth*.51+.012*wet)*Math.min(1,p.width/.24);
        for(let i=0;i<n;i++){
            const u=profile[i],edge=Math.abs(u);
            const lump=.5+.32*Math.sin(13*p.x+11*p.z+u*6)+.18*Math.sin(31*p.z-18*p.x+u*12);
            const offset=u*p.width*TRACK_WIDE*(1+edge*edge*(lump-.5)*.16);
            const x=p.x+c*offset,z=p.z-s*offset;
            // Keep a shallow lip even on the three-point strip. Otherwise
            // overlapping treads sink into a flat patch on compacted soil.
            const bank=n===3?edge*.6:edge===.81?1:edge===.67?.53:edge===.51?.12:0;
            const rise=bank*displaced*(.55+.96*lump);
            info.setXYZW(k+i,depth,p.width,p.soft,edge);roadway.setX(k+i,road?1:0);
            fade.setX(k+i,life*(1-.35*edge*(1-life)));
            pos.setXYZ(k+i,x,(u===0?y:ground(x,z))+lift+.008+rise,z);
            uv.setXY(k+i,.5+.5*u,p.s/1.55);
            const a=(race!==null?.36:road?.69:1)*(.79+.39*lump)*(.81+.36*edge+.22*bank)*(1-.41*wet);
            const rim=sand*(.22+.78*edge*edge);
            const grass=road||soil?0:dry*(1-sand);
            color.setXYZ(k+i,(.31-.06*grass+.47*rim+.04*stone)*a,
                (.174+.17*grass+.39*rim+.16*stone)*a,(.085+.039*grass+.235*rim+.22*stone)*a);
        }
        // Derive lighting from both the real depression and its displaced lip.
        for(let i=0;i<n;i++){
            const l=k+Math.max(0,i-1),r=k+Math.min(n-1,i+1);
            const tilt=(pos.getY(l)-pos.getY(r))/((profile[r-k]-profile[l-k])*p.width);
            normal.setXYZ(k+i,c*tilt,1,-s*tilt);
        }
    }
    const active=new Map();
    let cursor=0,revision=earth.terrainRevision,edit=earth.revision,wild=earth.wildRevision,focus=null;
    function touch(n,slot,attrs){
        for(const attr of attrs){
            // The first WebGL upload can leave a range queued. Reusing a
            // slot must still bump the version even if its range is covered.
            attr.needsUpdate=true;
            const size=2*n*attr.itemSize,last=attr.updateRanges.at(-1);
            if(last&&slot*size>=last.start&&slot*size<last.start+last.count)continue;
            if(attr.updateRanges.length>=32){
                attr.clearUpdateRanges();attr.addUpdateRange(0,attr.array.length);
            }else if(last&&last.start+last.count===slot*size)last.count+=size;
            else attr.addUpdateRange(slot*size,size);
        }
    }
    function write({buffer,slot,entry}){
        const {a,b}=entry,{n,attributes}=buffer,k=slot*2*n;
        if(b.s<a.s){row(buffer,k,b);row(buffer,k+n,a);}else{row(buffer,k,a);row(buffer,k+n,b);}
        touch(n,slot,attributes);
    }
    function show(buffer,entry){
        const {slots,free,mesh,n}=buffer,slot=free.pop()??slots.length;
        const mark={buffer,slot,entry};
        slots[slot]=mark;active.set(entry.id,mark);
        write(mark);
        mesh.visible=true;
        mesh.geometry.setDrawRange(0,slots.length*(n-1)*6);
    }
    function hide({buffer,slot,entry}){
        const {slots,free,mesh,pos,n}=buffer;
        active.delete(entry.id);slots[slot]=null;free.push(slot);
        pos.array.fill(0,slot*6*n,(slot+1)*6*n);touch(n,slot,[pos]);
        if(free.length===slots.length){
            slots.length=free.length=0;mesh.visible=false;
            mesh.geometry.setDrawRange(0,0);
        }
    }
    function evict(id){
        const mark=active.get(id);
        if(mark)hide(mark);
    }
    function append(a,b){
        const entry=history.put(a,b,evict),old=active.get(entry.id);
        if(old?.buffer===detail){old.entry=entry;write(old);return;}
        if(old)hide(old);
        if(!available(detail)){
            const mark=detail.slots[cursor++%capacity],e=mark.entry;
            hide(mark);
            if(focus&&inRange(e,focus)&&valid(e.a)&&valid(e.b))show(compact(),e);
        }
        show(detail,entry);
    }
    function valid(p){
        return earth.rutAt(p.x,p.z)&&!earth.landscapeAt(p.x,p.z)&&!earth.bedAt(p.x,p.z)&&!earth.stairAt?.(p.x,p.z);
    }
    const distance2=(e,at)=>(e.a.x-at.x)**2+(e.a.z-at.z)**2;
    const inRange=(e,at)=>distance2(e,at)<34*34;
    const pending=[];
    let next=0,rescan=false;
    function stream(at){
        focus={x:at.x,z:at.z};rescan=false;
        pending.length=next=0;
        const buckets=Array.from({length:17},()=>[]),full=new Set();
        for(const mark of active.values()){
            const e=mark.entry;
            if(!inRange(e,at)||history.stamps.get(e.id)!==e)hide(mark);
            // Don't change the relief of a visible strip every five metres.
            else if(mark.buffer===detail&&distance2(e,at)<12*12)full.add(e);
        }
        for(const e of history.stamps.values()){
            const d=distance2(e,at);
            if(d<34*34&&!full.has(e))buckets[Math.floor(Math.sqrt(d)/2)].push(e);
        }
        for(const bucket of buckets)for(let i=bucket.length-1;i>=0;i--){
            const e=bucket[i];
            if(full.size<capacity){
                if(active.has(e.id)||valid(e.a)&&valid(e.b))full.add(e);
            }else if(!active.has(e.id))pending.push(e);
        }
        // Transfer visible stamps immediately. Only unseen history is queued.
        for(const mark of detail.slots){
            if(mark&&!full.has(mark.entry)){
                hide(mark);show(compact(),mark.entry);
            }
        }
        for(const e of full){
            const mark=active.get(e.id);
            if(mark?.buffer===detail)continue;
            if(mark)hide(mark);
            show(detail,e);
        }
    }
    let dressed=false;
    function refresh(at){
        dressed||=mat.userData.art();
        if(at&&(rescan||!focus||(at.x-focus.x)**2+(at.z-focus.z)**2>25))stream(at);
        // Spread the cost of restoring a heavily worked area across frames.
        const end=Math.min(next+256,pending.length);
        for(;next<end;next++){
            const e=pending[next];
            if(!active.has(e.id)&&history.stamps.get(e.id)===e&&valid(e.a)&&valid(e.b))show(compact(),e);
        }
        const streamed=wild!==earth.wildRevision,single=wild+1===earth.wildRevision;
        wild=earth.wildRevision;
        if(!streamed&&revision===earth.terrainRevision&&edit===earth.revision)return;
        const change=!streamed&&earth.machineBoundsSince?.(revision,edit);
        const wildChange=single&&revision===earth.terrainRevision&&edit===earth.revision?earth.wildBounds:null;
        if(!streamed&&!change){
            // Undoing a levelling stroke can expose previously hidden ruts.
            rescan=true;
        }
        for(const mark of active.values()){
            const {a,b}=mark.entry;
            if(wildChange&&(a.x<wildChange.x0||a.z<wildChange.z0||a.x>wildChange.x1||a.z>wildChange.z1))continue;
            if(change&&(Math.max(a.x,b.x)<change.x0||Math.max(a.z,b.z)<change.z0||
                Math.min(a.x,b.x)>change.x1||Math.min(a.z,b.z)>change.z1))continue;
            if(!valid(a)||!valid(b))hide(mark);
            else if(streamed||revision!==earth.terrainRevision)write(mark);
        }
        revision=earth.terrainRevision;edit=earth.revision;
    }
    return {append,refresh};
}

// One draw for the entire spray. Soil fragments rotate while airborne and
// flatten on the local slope. Use a private random stream, independent of play.
function tyreSpray(THREE,scene,ground){
    const eco=lowTrackBudget(),capacity=eco?70:240;
    const pool=Array.from({length:capacity},()=>({age:Infinity,life:0}));
    const clods=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
        new THREE.MeshLambertMaterial({flatShading:true}),capacity);
    clods.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    clods.name='tyre-spray';clods.visible=false;clods.frustumCulled=false;
    clods.receiveShadow=true;clods.userData.skipSunCast=true;scene.add(clods);
    const up=new THREE.Vector3(0,1,0),flight=new THREE.Vector3();
    const model=new THREE.Object3D(),colour=new THREE.Color(),dirtTint=[.075,.043,.022];
    let next=0,seed=12489,awake=false;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    // tint — цвет комьев (песок светлее грязи); без него — тёмная земля.
    function emit(x,y,z,yaw,side,speed,mud,tint=null){
        const force=Math.min(1,Math.abs(speed)/4)*Math.sqrt(mud);
        const s=Math.sin(yaw),c=Math.cos(yaw);
        const count=eco?1+(force>.6?1:0):1+Math.floor(4*force);
        for(let k=0;k<count;k++){
            const d=pool[next++%capacity];
            const lateral=side*(.26+force*(.55+rand()*1.24));
            const back=Math.sign(speed)*(.28+force*(.98+rand()*1.83));
            const rim=side*(.07+.13*rand());
            d.x=x+c*rim;d.y=y;d.z=z-s*rim;d.age=0;
            d.vx=c*lateral-s*back;d.vz=-s*lateral-c*back;
            d.vy=.58+force*(1.06+rand()*2.15);
            d.spin=(rand()-.5)*31;
            d.size=.006+(.016+.028*force)*rand()**3;
            d.wet=mud>.5&&rand()<.55;   // жидкие брызги вытягиваются по полёту
            d.tone=.46+.95*rand();d.landed=false;d.tint=tint;
            d.life=1.3+rand()*2;
        }
        awake=true;
    }
    function update(dt){
        if(!awake)return;
        let count=0;
        for(const d of pool){
            if(d.age>=d.life)continue;
            d.age+=dt;
            if(!d.landed){
                d.x+=d.vx*dt;d.z+=d.vz*dt;
                d.y+=(d.vy-4.905*dt)*dt;d.vy-=9.81*dt;
                const floor=ground(d.x,d.z);
                if(d.y<=floor){d.landed=true;d.y=floor+d.size*.22;}
            }
            const size=d.size*Math.min(1,Math.max(0,d.life-d.age)*2);
            model.position.set(d.x,d.y,d.z);
            model.rotation.set(d.landed?0:d.spin*d.age,d.spin,d.landed?0:d.spin*d.age*.7);
            if(d.wet&&!d.landed){
                const v=Math.hypot(d.vx,d.vy,d.vz)||1;
                model.quaternion.setFromUnitVectors(up,flight.set(d.vx/v,d.vy/v,d.vz/v));
                model.scale.set(size*.55,size*(1+.32*v),size*.55);
            }else model.scale.set(size*(d.landed&&d.wet?2.1:1.32),size*(d.landed?d.wet?.16:.42:.86),size*(d.landed&&d.wet?1.9:1));
            model.updateMatrix();clods.setMatrixAt(count,model.matrix);
            const t=d.tint||dirtTint;
            clods.setColorAt(count++,colour.setRGB(t[0]*d.tone,t[1]*d.tone,t[2]*d.tone));
        }
        clods.count=count;awake=clods.visible=count>0;
        if(count)clods.instanceMatrix.needsUpdate=clods.instanceColor.needsUpdate=true;
    }
    return {emit,update};
}

// Грязь на самой машине (23.12.2026): снизу вверх брызгами, шины и диски — целиком.
// Материалы города общие, поэтому у машины, на которой едут, они один раз копируются.
//   coat.drive(мягкость под колёсами 0…1, пробуксовка м/с, путь м, в воде ли) — раз в кадр.
function carMudCoat(THREE,car){
    const amount={value:car.muddy||0},tyres={value:car.muddy||0},inverse={value:new THREE.Matrix4()};
    const eco=lowTrackBudget(),copies=new Map(),wheels=new Set((car.rig?.wheels||[]).map(w=>w.pivot)),size=new THREE.Vector3();
    car.mesh.updateMatrixWorld(true);
    function coat(source,wheel,scale){
        const key=source.uuid+wheel+scale.toFixed(3);
        if(copies.has(key))return copies.get(key);
        // Материал тюнинга (garage.js) уже свой: на него смотрят его цвет и потёртость, копия их потеряет.
        const mine=!!source.userData?.tune&&!source.userData.mudCoat,mat=mine?source:source.clone();
        const before=source.onBeforeCompile,tag=source.customProgramCacheKey?.()||'';
        mat.userData.mudCoat=true;
        mat.onBeforeCompile=function(shader,...rest){
            before?.call(this,shader,...rest);
            Object.assign(shader.uniforms,{mudAmount:wheel?tyres:amount,mudFrame:inverse,mudScale:{value:scale}});
            shader.vertexShader='uniform mat4 mudFrame;uniform float mudScale;varying vec3 mudAt,mudSkin;\n'+shader.vertexShader.replace('#include <begin_vertex>',
                `#include <begin_vertex>
                mudSkin=position*mudScale;mudAt=(mudFrame*modelMatrix*vec4(position,1.)).xyz;`);
            shader.fragmentShader=`uniform float mudAmount;varying vec3 mudAt,mudSkin;
                float mudHash(vec3 p){return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.55);}
                float mudNoise(vec3 p){vec3 i=floor(p),f=fract(p);f*=f*(3.-2.*f);vec2 e=vec2(0.,1.);
                    return mix(mix(mix(mudHash(i),mudHash(i+e.yxx),f.x),mix(mudHash(i+e.xyx),mudHash(i+e.yyx),f.x),f.y),
                               mix(mix(mudHash(i+e.xxy),mudHash(i+e.yxy),f.x),mix(mudHash(i+e.xyy),mudHash(i+e.yyy),f.x),f.y),f.z);}
                `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
                float carMud=0.;
                if(mudAmount>.01){
                    float splash=.42*mudNoise(mudSkin*vec3(6.,8.,6.)+1.7)+.28*mudNoise(mudSkin.zxy*19.)${eco?'+.15':'+.18*mudNoise(mudSkin.yzx*47.)+.12*mudNoise(mudSkin*110.)'};
                    float drops=smoothstep(.72,.84,mudNoise(mudSkin.yzx*62.))*(1.-smoothstep(.45,1.35,mudAt.y))*smoothstep(.4,.6,splash);
                    carMud=${wheel?'smoothstep(.25,.7,mudAmount*1.25+(splash-.5)*.8)':
                        'max(smoothstep(-.05,.42,mudAmount*1.15-(mudAt.y-.22)*1.15+(splash-.5)*1.1-.12),drops*smoothstep(.15,.5,mudAmount))'};
                    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.108,.069,.042)*(.55+.8*splash),carMud*.93);
                }`).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.88,carMud);')
                .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor*=1.-carMud;')
                .replace('gloss*smoothstep(','(1.-carMud)*gloss*smoothstep(');
        };
        mat.customProgramCacheKey=()=>tag+'-mud'+(wheel?'w':'b')+(eco?'e':'');
        mat.needsUpdate=true;
        copies.set(key,mat);return mat;
    }
    car.mesh.traverse(o=>{
        if(!o.isMesh||!o.material||o.isInstancedMesh)return;
        const fit=m=>m.transparent||m.isMeshBasicMaterial||m.userData?.mudCoat?m:coat(m,wheel,scale);
        let wheel=false;for(let q=o;q&&q!==car.mesh;q=q.parent)if(wheels.has(q))wheel=true;
        const scale=o.getWorldScale(size).x||1;
        o.material=Array.isArray(o.material)?o.material.map(fit):fit(o.material);
    });
    // caked — сколько грязи на шинах по расчёту колёс (mud-wheels.js): на асфальте они очищаются раньше кузова.
    function drive(soft,slip,path,wash,caked=null){
        const soil=Math.max(0,Math.min(1,(soft-.36)/.4)),travel=Math.abs(path)+Math.abs(slip)*.02;
        let m=car.muddy||0;
        if(wash)m*=Math.exp(-travel*.25-.004);
        else if(soil>m)m+=(soil-m)*(1-Math.exp(-travel*.03*(.3+soil)));
        else m*=Math.exp(-travel*.0009);
        car.muddy=amount.value=m;tyres.value=caked===null?m:Math.max(m*.55,caked);
        inverse.value.copy(car.mesh.matrixWorld).invert();
    }
    return {drive,amount};
}
