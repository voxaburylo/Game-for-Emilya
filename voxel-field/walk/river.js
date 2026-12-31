'use strict';
const riverLevel = 4.38;

// Add small undulations to the dry meadow before any terrain, props or contacts
// are sampled. Keep the surveyed waterline and submerged riverbed intact.
function shapeMeadow(world){
    for(let j=0;j<world.depth;j++)for(let i=0;i<world.width;i++){
        const k=j*world.width+i,x=world.x+i-.5,z=world.z+j-.5;
        const dry=clamp((.5+.5*world.heights[k]-riverLevel-.16)/.80,0,1);
        const hummock=.105*Math.sin(.82*x+.27*z)*Math.cos(.58*z-.19*x)
            +.045*Math.sin(1.51*z-.90*x);
        world.heights[k]+=2*hummock*dry*dry*(3-2*dry);
    }
}

// Пологие берега. e — расстояние (м) от уреза воды: e>0 — суша, e<0 — вода.
// У воды уклон ~0.1 (можно спокойно зайти), дальше берег плавно становится круче,
// чтобы догнать холмы и не срезать их слишком далеко от реки. Урез воды не двигается:
// мосты и рыбалка остаются на своих местах. Работает и для дома, и для дальних рек (frontier.js).
function bankShape(x,z){
    // Чуть разная крутизна вдоль реки: где-то пляж шире, где-то уже.
    return .03+.008*Math.sin(x*.043+z*.061)+.004*Math.sin(z*.17-x*.11);
}
function bankRise(e,x,z){
    const k=bankShape(x,z);
    // Уклон .08+2k·e растёт с расстоянием, но не круче 2.
    const bend=(2-.08)/(2*k);
    return e<bend?.08*e+k*e*e:.08*bend+k*bend*bend+2*(e-bend);
}
function bankDepth(u,slope){
    // Под водой: мелководье у кромки (уклон 0.3), за 2.4 м уклон плавно
    // доходит до прежнего откоса русла (интеграл плавной ступеньки).
    const L=2.4,t=Math.min(u/L,1),ramp=L*(t*t*t-t*t*t*t/2)+Math.max(0,u-L);
    return .3*u+(slope-.3)*ramp;
}
// У мостов берег оставляем прежним: опоры и въезды моста рассчитаны на него.
// 1 — рядом с мостом (старый берег), 0 — дальше 11 м (новый пологий).
function bridgeKeep(x,z){
    if(typeof cityPlan==='undefined')return 0;
    let keep=0;
    for(const b of cityPlan.bridges){
        const ax=b.a[0],az=b.a[1],dx=b.b[0]-ax,dz=b.b[1]-az,far=b.half+11;
        if(x<Math.min(ax,ax+dx)-far||x>Math.max(ax,ax+dx)+far||z<Math.min(az,az+dz)-far||z>Math.max(az,az+dz)+far)continue;
        const t=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1),0,1),d=Math.hypot(x-ax-dx*t,z-az-dz*t);
        const w=clamp((far-d)/8,0,1);keep=Math.max(keep,w*w*(3-2*w));
    }
    return keep;
}
// Новая высота точки берега: old — прежняя высота (м), e — расстояние от уреза.
function bankHeight(old,e,x,z,slope=1){
    return e>=0?Math.min(old,riverLevel+bankRise(e,x,z)):Math.max(old,riverLevel-bankDepth(-e,slope));
}
// Высота берега, вырезанного в ровной земле (дальние реки и ручьи).
function riverBank(e,x,z,slope,maxDepth){
    return e>=0?riverLevel+bankRise(e,x,z):riverLevel-Math.min(maxDepth,bankDepth(-e,slope));
}
// Keep the valley survey intact. The two unbuilt reaches are outside the
// estates, road network, piers and the transition to valley.json.
function riverAxis(z){
    const u=z-10,t=clamp((Math.abs(u)-24)/40,0,1);
    return 2.3*Math.sin(u*.058)+.9*Math.sin(u*.12)+t*t*(3-2*t)*(7*Math.sin(u*.027)+2*Math.sin(u*.063));
}
function riverLobe(d,r){
    if(Math.abs(d)>=r)return 0;
    const k=1-d*d/(r*r);
    return k*k;
}
function riverReach(x,z){
    const a=Math.abs(z);
    if(a<=320||a>=462||Math.abs(x)>=32)return 0;
    const t=Math.min(1,(a-320)/18,(462-a)/18,(32-Math.abs(x))/9);
    return t*t*(3-2*t);
}
function riverBend(z){
    return 2.65*Math.sin((Math.abs(z)-336)*.096);
}
function riverShoal(z){
    return riverLobe(Math.abs(z)-365,13);
}
function riverWidth(z){
    const a=Math.abs(z);
    return 5.24+3.1*riverLobe(a-402,25)+1.4*riverLobe(a-343,12)-1.38*riverShoal(z);
}
function riverSection(x,z,axis,old){
    const blend=riverReach(x,z);
    if(!blend||Math.abs(x-axis)>23||bridgeKeep(x,z)>0)return old;
    if(typeof cityPlan!=='undefined'&&cityPlan.clear(x,z))return old;
    const bend=riverBend(z)*blend,d=x-axis-bend,side=clamp(d/.62,-1,1);
    const inner=Math.max(0,-side*bend/2.65);
    const spit=riverLobe(Math.abs(z)-386,10)*inner;
    const e=Math.abs(d)-riverWidth(z)+2.95*spit+.75*inner;
    // frontier adds half a metre after cutting the channels.
    const riffle=riverShoal(z);
    const depth=2.65-.88*inner-1.94*riffle;
    const slope=.93-.41*inner-.31*riffle;
    // A recessed clay shelf starts behind the shallow exit apron.
    const ledge=d<0?riverLobe(z-392,8)*riverLobe(e-5.1,2.1):0;
    const bed=riverBank(e,x,z,slope,depth)-.5+.76*ledge;
    const fade=clamp((23-Math.abs(x-axis))/7,0,1);
    return old+(bed-old)*blend*fade*fade*(3-2*fade);
}

// Reuse the garden's pebble and willow instance pools. These locations
// are also the obstacles in the flow map. No new physics blockers.
const riverRocks=[
    [-2.8,363,.77],[-2.1,363.5,.42],[-2.9,364.4,.38],
    [.7,366,1.08],[1.5,365.8,.60],[2.1,367,.42],
    [3.8,364,.72],[4.6,364.7,.54],[5.4,365.1,.41]
];
const riverWillows=[[-20,392],[-18,402],[-17,405],[1,409],[0,396]];
function riverPlantZone(x,z){
    if(Math.abs(x)>24||z<332||z>430)return '';
    if(z<349)return 'beach';
    if(z<359)return 'meadow';
    if(z<372)return 'shingle';
    if(z<385)return 'reed';
    if(x< -11&&z<400)return 'clay';
    return 'willow';
}

// Сгладить берега реки у дома (сетка valley.json, шаг 1 м). Ищем линию уреза
// между соседними клетками и для каждой клетки считаем расстояние до неё.
function softenBanks(world){
    const W=world.width,D=world.depth,h=world.heights,y=k=>.5+.5*h[k],shore=[];
    for(let j=0;j<D;j++)for(let i=0;i<W;i++){
        const k=j*W+i;
        for(const [di,dj] of [[1,0],[0,1]]){
            if(i+di>=W||j+dj>=D)continue;
            const a=y(k),b=y(k+dj*W+di);
            if((a<riverLevel)===(b<riverLevel))continue;
            const t=(riverLevel-a)/(b-a);
            shore.push(i+di*t,j+dj*t);
        }
    }
    if(!shore.length)return;
    const out=new Float32Array(h.length);
    for(let j=0;j<D;j++)for(let i=0;i<W;i++){
        const k=j*W+i,old=y(k);
        if(Math.abs(old-riverLevel)>30){out[k]=h[k];continue;}
        let best=Infinity;
        for(let n=0;n<shore.length;n+=2){
            const dx=shore[n]-i,dz=shore[n+1]-j,d=dx*dx+dz*dz;
            if(d<best)best=d;
        }
        const e=Math.sqrt(best)*(old<riverLevel?-1:1);
        const x=world.x+i-.5,z=world.z+j-.5,keep=bridgeKeep(x,z);
        out[k]=(bankHeight(old,e,x,z)+(old-bankHeight(old,e,x,z))*keep-.5)*2;
    }
    for(let k=0;k<h.length;k++)h[k]=out[k];
}

function surveyHeight(world, x, z) {
    if(world.frontier&&!world.frontier.home(x,z))return world.frontier.height(x,z);
    const u = clamp(x - world.x + .5, 0, world.width - 1.001);
    const v = clamp(z - world.z + .5, 0, world.depth - 1.001);
    const i = Math.floor(u), j = Math.floor(v), k = j * world.width + i;
    const a = u - i, b = v - j, h = world.heights, stride = world.width;
    // Use the same diagonal as the visible terrain. Bilinear sampling floats
    // above the downhill triangle of a saddle and sinks into its uphill half.
    const height=a+b<=1?h[k]+a*(h[k+1]-h[k])+b*(h[k+stride]-h[k]):
        h[k+stride+1]+(1-a)*(h[k+stride]-h[k+stride+1])+(1-b)*(h[k+1]-h[k+stride+1]);
    return .5+.5*height+(world.earth?.offset(x,z)||0)+(world.bedLift?world.bedLift(x,z):0);
}

// Вода: цвет мелководья и глубины, прозрачность по глубине (0 — берег, 1 — глубоко).
const riverShallow=0x739d87, riverDeep=0x144758;
const riverAlpha=depth=>.15+.79*Math.pow(depth,.83);
// Пологая зыбь: четыре маленькие волны в разные стороны, а не две большие.
// Одна и та же формула в JS (поплавок) и в шейдере (сетка воды).
const riverSwellWaves=[[.018,.83,.56,1.5],[.012,-.52,1.42,1.8],[.008,1.37,-.71,2.3],[.006,.31,2.17,2.9]];
function riverSwellAt(x,z,t){
    let y=0;for(const [a,kx,kz,w] of riverSwellWaves)y+=a*Math.sin(kx*x+kz*z-w*t);
    return y;
}
const riverSwellShader=`
    float riverSwell(vec2 p,float t){
        return `+riverSwellWaves.map(([a,kx,kz,w])=>`${a.toFixed(3)}*sin(dot(p,vec2(${kx.toFixed(2)},${kz.toFixed(2)}))-${w.toFixed(2)}*t)`).join('+')+`;
    }
`;
// Pack current and turbulent water into three signed bytes per grid point.
// The bed remains the authority for depth (including subsequent earthworks).
function riverFlowMap(T,g,x0,z0){
    const p=g.attributes.position,flow=new Int8Array(p.count*3);
    const centre=z=>riverAxis(z)+riverBend(z)*riverReach(0,z);
    let row,axis,dx,speed;
    for(let i=0;i<p.count;i++){
        const x=x0+p.getX(i),z=z0-p.getY(i);
        if(row!==z){
            row=z;axis=centre(z);
            dx=(centre(z+1)-centre(z-1))*.5;
            speed=.36+(2.5/riverWidth(z)-.36+.32*riverShoal(z))*riverReach(0,z);
        }
        let u=dx*speed,v=speed,white=0;
        if(Math.abs(x-axis)>12){
            // Tributaries drain toward the channel along the same curve as frontier.
            u=x<axis?.38:-.38;
            v=u*(.27*Math.sign(x)+.336*Math.cos(x*.014));
        }else if(Math.abs(z-365)<10){
            white=.29*riverShoal(z);
            for(const [rx,rz,r] of riverRocks){
                const a=(x-rx)/r,b=(z-rz)/r;
                const wrap=riverLobe(a,2.5)*riverLobe(b,2.8);
                u+=.62*a*wrap;
                v*=1-.62*wrap;
                white+=.95*riverLobe(a,1.8)*riverLobe(b-.9,3.2);
            }
        }
        flow[i*3]=Math.round(127*clamp(u,-1,1));
        flow[i*3+1]=Math.round(127*v);
        flow[i*3+2]=Math.round(127*Math.min(1,white));
    }
    g.setAttribute('riverFlow',new T.BufferAttribute(flow,3,true));
}

// Analytic derivatives of the same wave table used by swimmers and floats.
const riverGradientShader=`
    vec3 riverGradient(vec2 p,float t){
        vec3 h=vec3(0.);
        ${riverSwellWaves.map(([a,x,z,w])=>`{
            vec2 k=vec2(${x.toFixed(2)},${z.toFixed(2)});
            float phase=dot(p,k)-${w.toFixed(2)}*t;
            h+=${a.toFixed(3)}*vec3(sin(phase),k*cos(phase));
        }`).join('\n')}
        return h;
    }
`;
const riverRippleShader=`
    varying vec3 current;
    uniform float riverRain;
    vec3 riverRipples(vec2 p,float t){
        // Two overlapping advection phases prevent a permanent stretch at bends.
        float a=fract(t*.146),b=fract(a+.5);
        vec2 d=current.xy*6.85;
        vec2 q=p*.152;
        vec2 slope=mix(texture2D(waterNormals,q-d*.152*a).xy,
            texture2D(waterNormals,q-d*.152*b+vec2(.31,.57)).xy,abs(2.*a-1.))*2.-1.;
        vec2 fine=texture2D(waterNormals,mat2(.8,-.6,.6,.8)*p*.37+vec2(-.017,.048)*t).xy*2.-1.;
        vec2 swell=texture2D(waterNormals,mat2(-.44,.9,-.9,-.44)*p*.042-vec2(.008,.035)*t).xy*2.-1.;
        if(riverRain>.02){
            vec2 grid=p*2.7,cell=floor(grid);
            vec2 hash=fract(sin(vec2(dot(cell,vec2(127.1,311.7)),dot(cell,vec2(269.5,183.3))))*43758.54);
            vec2 delta=fract(grid)-.5+(hash-.5)*.24;
            float phase=fract(2.16*t+hash.x),r=length(delta)-phase*.39;
            slope+=delta*(1.-smoothstep(.0,.064,abs(r)))*riverRain*4.2*(1.-phase);
        }
        return vec3(slope*.71+fine*.44+swell*.46,slope.x-fine.y+.36*swell.x);
    }
`;

// Preserve the exact shoreline, chunk border and one-metre edges. In each
// submerged 4×4 block replace 32 triangles by a fan sharing its 16 rim vertices.
function riverFarIndices(wet,n,depth){
    const stride=n+1,far=[],blocks=new Set();
    const cells=new Uint8Array(n*n);
    for(let i=0;i<wet.length;i+=6)cells[wet[i]-Math.floor(wet[i]/stride)]=1;
    for(let i=0;i<wet.length;i+=6){
        const k=wet[i],x=k%stride,z=Math.floor(k/stride);
        const start=k-x%4-(z%4)*stride;
        if(blocks.has(start))continue;
        if(k===start&&x+4<=n&&z+4<=n){
            let full=true;
            for(let j=0;j<=4&&full;j++)for(let a=0;a<=4;a++)
                if(depth[k+j*stride+a]<.24||(a<4&&j<4&&!cells[(z+j)*n+x+a])){full=false;break;}
            // Home-valley cells are omitted from wet even below water.
            if(full){
                const centre=k+2*stride+2;
                for(let j=0;j<4;j++){
                    const a=k+j*stride,b=k+4*stride+j,c=k+4+(4-j)*stride,d=k+4-j;
                    far.push(centre,a,a+stride,centre,b,b+1,centre,c,c-stride,centre,d,d-1);
                }
                blocks.add(start);
                continue;
            }
        }
        for(let j=0;j<6;j++)far.push(wet[i+j]);
    }
    return far;
}

const riverMobileShader=`
        // Compact mobile path. No extra pass, depth texture or scene copy.
        #if RIVER_TIER < 2
        {
            vec3 eye=normalize(vViewPosition);
            float nearWater=1.-smoothstep(8.,34.,length(vViewPosition));
            vec2 slope;
            vec2 uv=riverXZ*.136;
            float phase=fract(forestTime*.125);
            vec2 drift=current.xy*1.088;
            vec2 a=texture2D(waterNormals,uv-phase*drift).xy;
            vec2 b=texture2D(waterNormals,uv-fract(phase+.5)*drift+.41).xy;
            slope=2.*mix(a,b,abs(2.*phase-1.))-1.;
            if(RIVER_TIER==1){
                vec2 fine=texture2D(waterNormals,mat2(.8,-.6,.6,.8)*riverXZ*.37+vec2(-.017,.048)*forestTime).xy;
                slope+=(fine-.5)*nearWater;
            }
            vec3 n=normalize(vNormal+mat3(viewMatrix)*vec3(slope.x,0.,slope.y)*(.09+.24*nearWater+.13*current.z));
            vec3 ray=inverseTransformDirection(reflect(-eye,n),viewMatrix);
            float f=1.-clamp(dot(n,eye),0.,1.);
            float reflectance=.07+.81*f*f*f*f;
            vec3 tint=vColor.rgb*(.19+.96*wxDay);
            #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE)
                vec3 cloud=textureCube(envMap,vec3(flipEnvMap*ray.x,abs(ray.y),ray.z)).rgb;
                cloud=mix(cloud*riverSun*(.16+.73*wxDay),riverSky,.19+.51*riverRain);
                tint=mix(tint,cloud,reflectance);
            #endif
            float spark=pow(max(0.,dot(n,normalize(sunView+eye))),570.);
            tint+=riverSun*spark*.54*(1.-riverRain);
            float crest=abs(slope.x+.64*slope.y);
            float edge=1.-smoothstep(.01,.068,abs(waterColumn-.08+slope.x*.073));
            float foam=max(edge,current.z)*smoothstep(.11,.47,crest)*nearWater;
            if(RIVER_TIER==1){
                float pattern=1.-smoothstep(.003,.055,abs(slope.x-.51*slope.y));
                tint+=vec3(.19,.21,.12)*pattern*nearWater*wxDay*(1.-smoothstep(.13,1.4,waterColumn));
            }
            float alpha=max(vColor.a,reflectance)+spark+.45*foam;
            tint=mix(tint,vec3(.7,.82,.76)*(.2+.8*wxDay),foam*.6);
            gl_FragColor=vec4(tint,clamp(alpha,0.,1.)*smoothstep(.0,.145,waterColumn));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            #include <fog_fragment>
            return;
        }
        #endif
`;

// Keep shoreline triangles in their original order. Wave crests (0.044 m
// plus six simultaneous 0.16 m disturbances) and the foam band fit in 1.25 m.
// The land below an edited cell can dip between its four one-metre corners.
function riverCoverage(geometry,valley){
    const columns=valley.width-1,rows=valley.depth-1;
    const index=geometry.index,original=index.array.slice();
    const edited=new Uint8Array(columns*rows);
    function mark(point){
        const x=point.x-valley.x+.5,z=point.z-valley.z+.5;
        for(let j=Math.max(0,Math.ceil(z)-1);j<=z&&j<rows;j++)
            for(let i=Math.max(0,Math.ceil(x)-1);i<=x&&i<columns;i++)
                edited[j*columns+i]=1;
    }
    return function update(bed,earth){
        edited.fill(0);
        for(const k of earth.graded)mark(earth.coords(k));
        for(const k of earth.changed)mark(earth.coords(k));
        const gap=bed.array;
        let used=0;
        for(let j=0,cell=0;j<rows;j++)for(let i=0;i<columns;i++,cell++){
            const a=j*(columns+1)+i,b=a+columns+1;
            if(!edited[cell]&&gap[a]<-1.25&&gap[a+1]<-1.25&&gap[b]<-1.25&&gap[b+1]<-1.25)continue;
            for(let t=0;t<6;t++)index.array[used++]=original[6*cell+t];
        }
        geometry.setDrawRange(0,used);
        index.clearUpdateRanges();
        if(used){
            index.addUpdateRange(0,used);
            index.needsUpdate=true;
        }
    };
}

// The same wave field drives the mesh, flotation and hit testing. Transient
// disturbances propagate outwards from a splash and decay in time and distance.
function riverSurface() {
    const ripples = Array.from({length: 6}, () => ({x:0,z:0,time:-100,force:0}));
    let next = 0;
    function disturb(x,z,time,force) {
        Object.assign(ripples[next], {x,z,time,force});
        next = (next+1)%ripples.length;
    }
    function height(x,z,t) {
        let y=riverSwellAt(x,z,t);
        for(const r of ripples){
            const age=t-r.time;
            if(age<0 || age>3)continue;
            const d=Math.hypot(x-r.x,z-r.z), front=d-2.35*age;
            y+=r.force*Math.exp(-2.6*front*front-.9*age)*Math.cos(5.8*front);
        }
        return riverLevel+y;
    }
    return {ripples,height,disturb};
}

function fishingTrip(world, earth, position, walkTo, react=()=>{}, openTools=()=>{}) {
    const label=document.querySelector('#catch');
    const reward=document.querySelector('#fish-reward');
    let cast=null,bank=null,bite=0,missed=0,biting=false,landed=null,approach=null;
    function show(text){label.textContent=text;label.hidden=!text;}
    function reset(){
        cast=bank=approach=null;biting=false;show('');
    }
    function positionReward(x,y,now){
        const age=landed?now-landed.at:Infinity;
        reward.hidden=age<0 || age>=1.65;
        if(reward.hidden)return;
        reward.textContent=landed.name+' +'+(landed.count||1);
        reward.style.left=x+'px';reward.style.top=(y-17*age)+'px';
        reward.style.opacity=String(Math.min(1,age/.15,(1.65-age)/.5));
    }
    // Prefer a bank on the resident's side and keep the float at the tapped point.
    function shore(tx,tz){
        const p=position();
        let best=Infinity,spot=null;
        const minX=Math.max(world.frontier?-world.frontier.limit:world.x+3,Math.floor(tx)-13), maxX=Math.min(world.frontier?.limit??(world.x+world.width-4),Math.ceil(tx)+13);
        const minZ=Math.max(world.frontier?-world.frontier.limit:world.z+3,Math.floor(tz)-13), maxZ=Math.min(world.frontier?.limit??(world.z+world.depth-4),Math.ceil(tz)+13);
        for(let z=minZ;z<=maxZ;z++) for(let x=minX;x<=maxX;x++){
            const h=surveyHeight(world,x,z)-riverLevel;
            if(h<.10||h>1.35)continue;
            const reach=Math.hypot(tx-x,tz-z);
            if(reach<.75||reach>13)continue;
            // Не выбирать берег, где стоит дерево, камень или забор: туда не подойти.
            if(globalThis.walkCollision&&!globalThis.walkCollision.free(x,z))continue;
            const score=Math.hypot(x-p.x,z-p.z)+reach*.85+Math.abs(reach-3)*.3;
            if(score<best){best=score;spot={x,z,float:{x:tx,z:tz}};}
        }
        return spot;
    }
    // Новая рыбалка — отдельная мини-игра (fishing-game.js). Старый поплавок остаётся запасным вариантом.
    const mini=()=>typeof FishingGame==='object'&&typeof FishingGame.open==='function';
    let pointer=null,offerAt=null,iceNotice;
    addEventListener('pointerdown',e=>{pointer={x:e.clientX,y:e.clientY};},true);
    // Через полминуты игры, когда всё уже загрузилось, тихо подкачиваем рыбалку.
    if(mini())setTimeout(()=>(globalThis.requestIdleCallback||setTimeout)(()=>FishingGame.warm()),30000);
    function openMini(){
        // С мостков (fishing-piers.js) — рыбалка на мостках, иначе — с травяного берега с камышом, как в игре.
        const place=bank?.pier?'pier':'bank',bankX=bank?.x,bankZ=bank?.z;
        bank=approach=null;walkTo(null);show('');
        FishingGame.open({earth,at:offerAt,place,bank:[bankX,bankZ],hero:globalThis.walkHero?.model||(typeof ResidentChoice==='object'?ResidentChoice.selected:undefined),look:globalThis.walkHero?globalThis.walkHero.look():typeof PersonLook==='object'?PersonLook.mine():null,
            onClose(){reset();react('smile');}}).catch(e=>{console.warn('fishing game',e);show('');});
    }
    function start(now){
        if(mini()){openMini();return;}
        const p=position(); cast={...bank.float,origin:{x:p.x,z:p.z},time:now};
        bank=null;walkTo(null);bite=now+(4.2+Math.random()*3)*(globalThis.Skills?.bonus('fishing')??1);missed=bite+3.5;
        show('Следи за поплавком');
    }
    function reel(now){
        if(!cast||cast.landing)return;
        if(now<bite||now>missed){
            reset();react('sad');show('Рыба ушла. Коснись воды для нового заброса.');return;
        }
        const roll=Math.random(),species=roll<.44?'perch':roll<.70?'trout':roll<.88?'salmon':'catfish';
        const name=fishStock[species].name;
        if(!earth.recordCatch(species)){
            show('Не удалось сохранить улов. Освободи место и попробуй снова.');return;
        }
        // Навык «Рыбалка»: опыт за улов и иногда двойной улов.
        let count=1;
        if(globalThis.Skills){Skills.addXp('fishing',6);if(Skills.lucky('fishing')&&earth.recordCatch(species))count=2;}
        cast.landing={start:now,name,species};react('smile');
        reward.setAttribute('data-art',species==='trout'?'fishing-trout':'catch-'+species);
        landed={name,count,at:now+1.08};biting=false;show('');
    }
    function tap(x,z,now){
        if(globalThis.WorldWeather?.winter){
            // Зимой рыбу ловят в лунке: стрелки ведут к ней (winter-fest.js).
            globalThis.winterFest?.guide('iceFish');
            show('❄️ Река замёрзла. Рыбачить можно в лунке.');
            clearTimeout(iceNotice);iceNotice=setTimeout(()=>show(''),2600);
            return;
        }
        if(!earth.family.tools.rod){openTools();return;}
        if(cast){reel(now);return;}
        // Рядом мостки — идём на их край (сначала на начало настила, потом по нему).
        const pier=globalThis.fishingPiers?.near(x,z,13);
        const next=pier?{x:pier.end.x,z:pier.end.z,float:{x,z},pier:true,via:{x:pier.x0-pier.dir*.8,z:pier.z}}:shore(x,z);
        if(!next){show('Здесь далеко до берега. Выбери место ближе.');return;}
        const go=()=>{
            bank=next;
            if(mini())FishingGame.prepare?.(bank.pier?'pier':'bank');
            const p=position();
            if(Math.hypot(bank.x-p.x,bank.z-p.z)<.8)start(performance.now()/1000);
            else if(bank.via&&globalThis.fishingPiers?.deckAt(p.x,p.z)==null){// ещё не на мостках — сначала к их началу
                walkTo(bank.via);approach={best:Infinity,at:performance.now()/1000};show('Идём к мосткам');}
            else {bank.via=null;walkTo(bank);approach={best:Infinity,at:performance.now()/1000};show('Идём к берегу');}
        };
        // Сначала над водой появляется значок «рыба с удочкой»; нажали его — идём к берегу и садимся рыбачить.
        // 22.12: здесь раньше был FishingGame.preload() — он разбирал все модели рыб и готовил их
        // картинки для видеокарты при первом же касании воды. Ребёнок плывёт и касается воды
        // постоянно, и планшет замирал на секунды. Теперь только тихая докачка в кеш (warm),
        // а модели разбираются за экраном загрузки рыбалки, когда нажат значок.
        if(mini()&&pointer){if(!FishingGame.active){offerAt={...pointer};FishingGame.warm();FishingGame.offer(pointer.x,pointer.y,go);}return;}
        go();
    }
    function update(now){
        const p=position();
        if(bank?.via){
            // Дошли до начала мостков — дальше по настилу к краю.
            if(Math.hypot(bank.via.x-p.x,bank.via.z-p.z)<.7){bank.via=null;walkTo(bank);approach={best:Infinity,at:now};}
            else if(approach){const l=Math.hypot(bank.via.x-p.x,bank.via.z-p.z);if(l<approach.best-.05){approach.best=l;approach.at=now;}else if(now-approach.at>5){bank.via=null;walkTo(bank);approach={best:Infinity,at:now};}}
            return;
        }
        if(bank){
            const left=Math.hypot(bank.x-p.x,bank.z-p.z);
            if(left<.42){start(now);}
            else if(approach){
                // Герой упёрся и не подходит ближе: закидываем отсюда, если вода рядом.
                if(left<approach.best-.05){approach.best=left;approach.at=now;}
                else if(now-approach.at>1.4){
                    const reach=Math.hypot(bank.float.x-p.x,bank.float.z-p.z);
                    if(reach<13&&(surveyHeight(world,p.x,p.z)>riverLevel+.05||globalThis.fishingPiers?.deckAt(p.x,p.z)!=null)){walkTo(null);start(now);}
                    else {walkTo(null);reset();show('К этому месту не подойти. Коснись воды в другом месте.');}
                }
            }
        }
        if(!cast)return;
        if(cast.landing){if(now-cast.landing.start>=1.25)reset();return;}
        if(Math.hypot(p.x-cast.origin.x,p.z-cast.origin.z)>1){reset();return;}
        if(now>missed){reset();react('sad');show('Рыба ушла. Коснись воды для нового заброса.');return;}
        if(now>=bite&&!biting){biting=true;react('open');show('Клюёт! Коснись поплавка или воды');}
    }
    reset();
    return {reset,update,tap,reel,positionReward,interrupt(){if(mini())FishingGame.hideOffer();if(cast||bank)reset();},get cast(){return cast;},get biting(){return biting;}};
}

// Silty pockets on the low bank. Same field in riverSand, including
// on streamed land; compaction alone never creates a new wetland.
function bankMire(x,z,aboveWater){
    if(aboveWater>=1||aboveWater<=0)return 0;
    const cover=.5+.27*Math.sin(x*.54+z*.29)+.23*Math.sin(z*.71-x*.16);
    const t=clamp((cover-.67)/.235,0,1),u=clamp((aboveWater-.44)/.56,0,1);
    return t*t*(3-2*t)*(1-u*u*(3-2*u));
}
// Exposed bars widen at bends. Their shoulders taper inland with the surveyed
// elevation; the two banks each have their own pockets of sand.
function sandMargin(x,z,height){
    if(height>riverLevel+8)return 1.5;
    let edge=1.65+.70*Math.sin(z*.122+x*.16)+.45*Math.sin(z*.29-x*.27)
        +.17*Math.sin(z*.91+x*.47);
    for(const bar of sandBars){
        const along=(z-bar.z)/bar.length;
        if(Math.abs(along)>=1||Math.sign(x-4)!==bar.side)continue;
        const taper=1-along*along;
        edge+=bar.rise*taper*taper*(.88+.12*Math.cos(.93*z+.62*x));
    }
    return height-riverLevel-edge;
}
const sandBars=[
    {z:49.5,length:8.8,rise:3.45,side:-1},
    {z:72,length:11.7,rise:2.94,side:1},
    {z:99,length:6.6,rise:2.45,side:-1}
];

function riverSandMask(world,rect=world){
    const cols=(rect.width-1)*4,rows=(rect.depth-1)*4,bytes=new Uint8Array(cols*rows*4);
    // Sample the original deposit. Earthworks and planting draw over this layer.
    const survey={...world,earth:null};
    for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
        const x=rect.x-.5+(col+.5)/4,z=rect.z-.5+(row+.5)/4;
        const height=surveyHeight(survey,x,z),k=(row*cols+col)*4;
        bytes[k]=Math.round(clamp((sandMargin(x,z,height)+1.5)/3,0,1)*255);
        bytes[k+1]=Math.round(clamp((height-riverLevel+.45)/1.45,0,1)*255);
        // Pack the winding home trail into the spare channel. Interpolate
        // rows before measuring distance, never join an absent estate row.
        const rowZ=clamp(z-world.z,0,world.depth-1.001),j=Math.floor(rowZ),t=rowZ-j;
        const a=world.trail?.[j],b=world.trail?.[j+1];
        const gap=a>-9999&&b>-9999?Math.abs(x-(a+(b-a)*t)):Infinity;
        bytes[k+2]=Math.round(255*clamp(1-.5*gap,0,1));bytes[k+3]=255;
    }
    return {cols,rows,bytes};
}

// The same material is baked into the overhead map. Each photograph has an
// inset at its atlas boundary; mirrored coordinates keep filtering continuous.
const riverSandShader=`
    uniform sampler2D soilDetail;
    uniform sampler2D sandAtlas;
    uniform sampler2D sandMask;
    vec2 sandMirror(vec2 p){return 1.-abs(mod(p,2.)-1.);}
    vec3 sandTile(vec2 slot,vec2 local){
        vec2 uv=(slot+mix(vec2(.006),vec2(.994),clamp(local,0.,1.)))*vec2(.5,.25);
        return texture2D(sandAtlas,vec2(uv.x,1.-uv.y)).rgb;
    }
    // Мелкая галька и щебёнка у воды: по камешку на клетку, без текстур и геометрии.
    // rgb — цвет, a — накрытие. Работает только у кромки и вблизи (scale — размер пикселя в клетках).
    vec4 riverGravel(vec2 p,float amount,float scale){
        vec2 cell=floor(p);
        vec3 h=fract(vec3(cell.xyx)*vec3(.1031,.1030,.0973));
        h+=dot(h,h.yxz+33.33);
        h=fract((h.xxy+h.yzz)*h.zyx);
        if(h.z>amount)return vec4(0.);
        float a=6.283*h.x,size=.12+.30*pow(fract(h.y*7.3),2.2);
        vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*(fract(p)-.5-(h.xy-.5)*(.94-2.*size));
        q.y*=1.18+.7*h.y;
        float d=length(q)/size,edge=max(.10,scale/size);
        // Верх светлее, у песка тень — камешек лежит, а не нарисован.
        float dome=sqrt(max(0.,1.-min(1.,d*d)));
        vec3 tone=mix(vec3(.47,.39,.29),vec3(.36,.325,.275),step(.6,fract(h.x*13.7)))*(.62+.70*fract(h.y*3.1+h.x));
        return vec4(tone*(.56+.56*dome),1.-smoothstep(1.-edge,1.+edge,d));
    }
    vec3 riverSand(vec3 grass,vec2 p,vec2 shore){
        if(shore.r>=.996)return grass;
        float m=shore.r*3.-1.5;
        vec2 uv=sandMirror(p*.215+vec2(.14*sin(p.y*.43),.1*cos(p.x*.91)));
        float sandVariation=.5+.30*sin(p.y*.41+p.x*.27)+.20*cos(p.x*.51-p.y*.19);
        vec3 fine=mix(sandTile(vec2(0.,0.),uv),sandTile(vec2(0.,1.),uv.yx),sandVariation);
        vec3 coarse=mix(sandTile(vec2(1.,0.),uv.yx),sandTile(vec2(1.,1.),uv),sandVariation);
        vec3 sand=mix(coarse,fine,smoothstep(.08,.92,shore.g));
        float wrack=smoothstep(.43,.79,sandVariation)*(.38+.48*(1.-shore.g));
        sand=mix(sand,sandTile(vec2(0.,2.),sandMirror(p*.157)),wrack);
        // Wind dries raised grains first. Both banks use the same world-space
        // relief, including where the local soil mask meets streamed terrain.
        float speckle=texture2D(soilDetail,p*.41).r-.5;
        float relief=texture2D(soilDetail,p*.076).r-.5;
        // Grain underfoot: the same photo at close scale, its mip levels fade it with distance.
        float grain=texture2D(soilDetail,mat2(.8,-.6,.6,.8)*p*1.7).r-.5;
        sand*=1.+.62*grain+.24*speckle;
        float strand=shore.g+.12*relief+.061*speckle+.08*(sandVariation-.5);
        float dry=smoothstep(.31,.77,strand);
        // Речной песок серо-бежевый, не пустынный: гасим желтизну фотографии.
        sand=mix(sand,vec3(dot(sand,vec3(.30,.55,.15)))*vec3(1.10,1.,.82),.27);
        sand*=mix(vec3(.50,.55,.54),vec3(.94,.915,.87),dry);
        sand*=1.+.34*speckle+.30*relief;
        if(shore.g<1.){
            float field=.5+.27*sin(p.x*.54+p.y*.29)+.23*sin(p.y*.71-p.x*.16);
            float silt=smoothstep(.57,.98,field+.28*relief+.14*speckle)*(1.-smoothstep(.30,.64,strand));
            vec3 clay=vec3(.116,.083,.047)*(.95+.82*speckle+.42*relief);
            sand=mix(sand,clay,.68*silt);
            float line=1.-smoothstep(.013,.083,abs(strand-.407));
            sand*=1.-line*(.09+.26*field);
            // Вдоль отметок воды лежат полосы гальки и сора, который принесла река.
            #if __VERSION__ >= 300
            float px=length(fwidth(p));
            if(px<.075){
                float band=smoothstep(.20,.33,strand)*(1.-smoothstep(.50,.86,strand));
                float heap=band*smoothstep(.40,.86,1.-field+.9*relief+.35*speckle);
                float near=1.-smoothstep(.028,.075,px);
                if(heap*near>.01){
                    vec4 pebble=riverGravel(p*6.3,heap*.50,px*6.3);
                    vec4 chip=riverGravel(p*14.7+3.7,heap*.85,px*14.7);
                    float wet=mix(.56,1.,dry);
                    sand*=1.-.12*heap*near;
                    sand=mix(sand,chip.rgb*wet,chip.a*near*.85);
                    sand=mix(sand,pebble.rgb*wet,pebble.a*near*.92);
                }
            }
            #endif
            float litter=(1.-smoothstep(.02,.085,abs(strand-.62-.05*sandVariation)))*smoothstep(.02,.20,speckle+.35*relief);
            sand=mix(sand,vec3(.088,.066,.042),.62*litter);
            // Зыбучий мокрый песок (bankMire, bog.js): тот же песок, чуть темнее, края плавные.
            float h=shore.g*1.45-.45;
            float quick=smoothstep(.56,.99,field+.10*relief)*smoothstep(-.05,.10,h)*(1.-smoothstep(.40,1.05,h));
            sand*=mix(vec3(1.),vec3(.74,.72,.69),quick);
        }
        // Use the same soil grain on both sides of the wet line.
        if(shore.g<.46){
            float algae=smoothstep(.38,.79,sandVariation+relief*.54+speckle*.19);
            sand=mix(sand,sand*vec3(.43,.75,.39),algae*(1.-smoothstep(.06,.38,strand)));
        }
        if(p.y>330.&&p.y<408.&&abs(p.x)<28.){
            float bank=1.-smoothstep(19.,27.,abs(p.x));
            float grassEdge=1.-smoothstep(2.,6.,abs(p.y-354.+relief*2.));
            m+=2.55*bank*grassEdge*smoothstep(.19,.45,strand);
            float clayFace=(1.-smoothstep(3.,8.,abs(p.y-392.)))*smoothstep(14.,19.,-p.x)*bank;
            vec3 ochre=vec3(.205,.142,.088)*(.95+relief*.56+speckle*.68);
            sand=mix(sand,ochre,.72*clayFace*smoothstep(.37,.88,strand+.5*relief));
            m-=1.12*clayFace;
        }
        // Трава спускается к песку языками и кочками, а не растушёвкой. Под дерниной — тёмная земля.
        float turf=m+.34+speckle*1.05+relief*1.9+.42*(sandVariation-.5);
        float humus=smoothstep(-.42,.24,turf)*(1.-smoothstep(.30,.62,turf));
        sand=mix(sand,vec3(.118,.088,.052)*(1.+1.1*speckle),.46*humus);
        return mix(sand,grass,smoothstep(.02,.60,turf));
    }
`;
