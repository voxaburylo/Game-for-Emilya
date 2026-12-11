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
    return .5+.5*height+(world.earth?.offset(x,z)||0);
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
        let y=.066*Math.sin(.83*x+.56*z-1.8*t)+.035*Math.sin(-.52*x+1.42*z-2.1*t);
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
    let cast=null,bank=null,bite=0,missed=0,biting=false,landed=null;
    function show(text){label.textContent=text;label.hidden=!text;}
    function reset(){
        cast=bank=null;biting=false;show('');
    }
    function positionReward(x,y,now){
        const age=landed?now-landed.at:Infinity;
        reward.hidden=age<0 || age>=1.65;
        if(reward.hidden)return;
        reward.textContent=landed.name+' +1';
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
            const score=Math.hypot(x-p.x,z-p.z)+reach*.85+Math.abs(reach-3)*.3;
            if(score<best){best=score;spot={x,z,float:{x:tx,z:tz}};}
        }
        return spot;
    }
    function start(now){
        const p=position(); cast={...bank.float,origin:{x:p.x,z:p.z},time:now};
        bank=null;walkTo(null);bite=now+4.2+Math.random()*3;missed=bite+3.5;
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
        cast.landing={start:now,name,species};react('smile');
        reward.setAttribute('data-art',species==='trout'?'fishing-trout':'catch-'+species);
        landed={name,at:now+1.08};biting=false;show('');
    }
    function tap(x,z,now){
        if(!earth.family.tools.rod){openTools();return;}
        if(cast){reel(now);return;}
        const next=shore(x,z);
        if(!next){show('Здесь далеко до берега. Выбери место ближе.');return;}
        bank=next;
        const p=position();
        if(Math.hypot(bank.x-p.x,bank.z-p.z)<.8)start(now);
        else {walkTo(bank);show('Идём к берегу');}
    }
    function update(now){
        const p=position();
        if(bank&&Math.hypot(bank.x-p.x,bank.z-p.z)<.42)start(now);
        if(!cast)return;
        if(cast.landing){if(now-cast.landing.start>=1.25)reset();return;}
        if(Math.hypot(p.x-cast.origin.x,p.z-cast.origin.z)>1){reset();return;}
        if(now>missed){reset();react('sad');show('Рыба ушла. Коснись воды для нового заброса.');return;}
        if(now>=bite&&!biting){biting=true;react('open');show('Клюёт! Коснись поплавка или воды');}
    }
    reset();
    return {reset,update,tap,reel,positionReward,interrupt(){if(cast||bank)reset();},get cast(){return cast;},get biting(){return biting;}};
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

function riverSandMask(world){
    const cols=(world.width-1)*4,rows=(world.depth-1)*4,bytes=new Uint8Array(cols*rows*4);
    // Sample the original deposit. Earthworks and planting draw over this layer.
    const survey={...world,earth:null};
    for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
        const x=world.x-.5+(col+.5)/4,z=world.z-.5+(row+.5)/4;
        const height=surveyHeight(survey,x,z),k=(row*cols+col)*4;
        bytes[k]=Math.round(clamp((sandMargin(x,z,height)+1.5)/3,0,1)*255);
        bytes[k+1]=Math.round(clamp((height-riverLevel+.45)/1.45,0,1)*255);
        bytes[k+2]=0;bytes[k+3]=255;
    }
    return {cols,rows,bytes};
}

// The same material is baked into the overhead map. Each photograph has an
// inset at its atlas boundary; mirrored coordinates keep filtering continuous.
const riverSandShader=`
    uniform sampler2D sandAtlas;
    uniform sampler2D sandMask;
    vec2 sandMirror(vec2 p){return 1.-abs(mod(p,2.)-1.);}
    vec3 sandTile(vec2 slot,vec2 local){
        vec2 uv=(slot+mix(vec2(.006),vec2(.994),clamp(local,0.,1.)))*vec2(.5,.25);
        return texture2D(sandAtlas,vec2(uv.x,1.-uv.y)).rgb;
    }
    vec3 riverSand(vec3 grass,vec2 p,vec2 mapUV){
        vec2 shore=texture2D(sandMask,mapUV).rg;
        if(shore.r>=.996)return grass;
        float m=shore.r*3.-1.5;
        vec2 uv=sandMirror(p*.215+vec2(.14*sin(p.y*.43),.1*cos(p.x*.91)));
        float sandVariation=.5+.30*sin(p.y*.41+p.x*.27)+.20*cos(p.x*.51-p.y*.19);
        vec3 fine=mix(sandTile(vec2(0.,0.),uv),sandTile(vec2(0.,1.),uv.yx),sandVariation);
        vec3 coarse=mix(sandTile(vec2(1.,0.),uv.yx),sandTile(vec2(1.,1.),uv),sandVariation);
        vec3 sand=mix(coarse,fine,smoothstep(.08,.92,shore.g));
        float wrack=smoothstep(.43,.79,sandVariation)*(.38+.48*(1.-shore.g));
        sand=mix(sand,sandTile(vec2(0.,2.),sandMirror(p*.157)),wrack);
        sand*=mix(vec3(.45,.47,.50),vec3(.93,.95,.96),smoothstep(.0,.95,shore.g));
        float along=sandMirror(vec2(p.y*.166+p.x*.045,0.)).x;
        vec2 edgeUV=vec2(1.-smoothstep(-.54,1.12,m),along);
        vec3 edge=mix(sandTile(vec2(1.,2.),edgeUV),sandTile(vec2(0.,3.),edgeUV),smoothstep(.28,.75,sandVariation));
        edge=mix(edge,sandTile(vec2(1.,3.),edgeUV),smoothstep(.10,.86,.5+.5*sin(p.y*.115-p.x*.13)));
        sand=mix(sand,edge,smoothstep(-.78,-.26,m));
        return mix(sand,grass,smoothstep(.27,1.07,m));
    }
`;
