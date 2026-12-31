'use strict';

// Four bytes per vertex as before. Beds have their own vertices and store
// their signed relief in X. Positive Y is cut depth / 8 m. Negative Y
// is deposited coverage, with the premultiplied grain index in X.
function soilSurfaceAttribute(THREE,count){
    return new THREE.BufferAttribute(new Int16Array(count*2),2,true);
}

// Smooth ground paint.
// Garden beds, paths and flower beds are still stored per 1×1 m cell, but the
// ground no longer shows those squares. The cells are painted into a soft mask
// (4 texels per metre, blurred), and the terrain shader blends real textures
// (Poly Haven, CC0) along an uneven, noisy edge: grass → trodden grass → soil.
//
// Channels of the mask: R garden bed, G trodden earth around paths,
// B gravel spill around gravel paths, A dark earth around flower beds.
// Газон (31.12): снимок густой травы Poly Haven withered_grass, перекрашенный в зелёный.
// Прежний sparse_grass — это земля с соломой, вблизи он выглядел мутным пятном.
// На компьютере картинка вдвое подробнее; на телефоне и планшете размер прежний.
function lawnPictures(mobile){
    return mobile?{grass:'models/ground-lawn.webp',relief:'models/ground-lawn-relief.webp'}:
        {grass:'models/ground-lawn-2k.webp',relief:'models/ground-lawn-relief-1k.webp'};
}
function createGroundPaint(THREE,world,earth,texture,mobile){
    const res=4,W=world.width*res,H=world.depth*res;
    const x0=world.x-.5,z0=world.z-.5;
    const cells=new Uint8Array(W*H*4),swap=new Float32Array(W*H),blur=new Float32Array(W*H);
    const mask=new THREE.DataTexture(new Uint8Array(W*H*4),W,H);
    mask.magFilter=mask.minFilter=THREE.LinearFilter;mask.needsUpdate=true;
    const lawn=lawnPictures(mobile);
    const maps={grass:lawn.grass,soil:'models/ground-soil.webp',dirt:'models/ground-dirt.webp',
        gravel:'models/ground-gravel.webp',grassRelief:lawn.relief,soilRelief:'models/ground-soil-relief.webp'};
    const wetClock=new THREE.Vector2(),wetPour=new THREE.Vector3();
    const uniforms={groundPaint:{value:mask},wetClock:{value:wetClock},wetPour:{value:wetPour}};
    const ready=Promise.all(Object.entries(maps).map(async([name,url])=>{
        const t=await texture(url);
        t.wrapS=t.wrapT=THREE.RepeatWrapping;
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
    function blurRegion(channel,radius,out,i0,i1,j0,j1,write){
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
        if(write)[i0,i1,j0,j1]=write;
        for(let j=j0;j<j1;j++)for(let i=i0;i<i1;i++){const k=j*W+i;out[4*k+channel]=Math.round(blur[k]);}
    }
    // bedMap already holds the dug flag, hole and furrow angle. Its spare
    // alpha stores the remaining water time relative to the longest wait.
    // Between edits only the shader clock advances, even for a whole garden.
    const wetBeds=[];
    let bedMap,wetSince=0,lastPour=0;
    function updateWater(changed){
        if(!bedMap||(!changed&&wetClock.y>=wetClock.x))return;
        const now=Date.now();
        if(changed){
            const pixels=bedMap.image.data,hadWater=wetBeds.length;
            for(const {k} of wetBeds)pixels[k]=0;
            wetBeds.length=0;wetSince=now;wetClock.x=lastPour=0;
            for(const b of earth.beds.values()){
                if(!b.crop||!Number.isFinite(b.watered))continue;
                const i=b.x-world.x,j=b.z-world.z;
                if(i<0||j<0||i>=world.width||j>=world.depth)continue;
                const wait=earth.waterWait(b)/1000;
                if(wait<=0)continue;
                wetBeds.push({k:4*(j*world.width+i)+3,wait});
                wetClock.x=Math.max(wetClock.x,wait);
                if(b.watered>lastPour){lastPour=b.watered;wetPour.set(b.x,b.z,0);}
            }
            for(const {k,wait} of wetBeds)pixels[k]=Math.round(255*wait/wetClock.x);
            if(hadWater||wetBeds.length)bedMap.needsUpdate=true;
        }
        wetClock.y=Math.min(wetClock.x,Math.max(0,(now-wetSince)/1000));
        wetPour.z=Math.min(1,Math.max(0,(now-lastPour)/1000));
    }
    // Колёса и ковш меняют только G. Радиус штампа — один тексель,
    // два прохода размытия ещё на четыре. Читаем дополнительную рамку
    // радиуса 4, но не записываем её приближённые края обратно в маску.
    function blurSoil(out,box){
        for(const [l,r,t,b] of regions){
            const i0=Math.max(l,Math.floor((box.x0-x0)*res)-5),i1=Math.min(r,Math.ceil((box.x1-x0)*res)+6);
            const j0=Math.max(t,Math.floor((box.z0-z0)*res)-5),j1=Math.min(b,Math.ceil((box.z1-z0)*res)+6);
            if(i0>=i1||j0>=j1)continue;
            blurRegion(1,2,out,Math.max(l,i0-4),Math.min(r,i1+4),Math.max(t,j0-4),Math.min(b,j1+4),[i0,i1,j0,j1]);
        }
    }
    // The half-metre soil grid may extend beyond this texture (estate,
    // quarry or a cropped view). Keep the previous unblurred channels.
    // Two metres also cover any old rut overwritten by blurSoil's halo.
    function soilPatch(box){
        const {x,z}=earth.coords(0),{cols,rows}=earth;
        const l=Math.max(0,Math.floor((box.x0-x)*2)-4),r=Math.min(cols-1,Math.ceil((box.x1-x)*2)+4);
        const t=Math.max(0,Math.floor((box.z0-z)*2)-4),b=Math.min(rows-1,Math.ceil((box.z1-z)*2)+4);
        const graded=[],ruts=[];
        for(let j=t;j<=b;j++)for(let i=l;i<=r;i++){
            const k=j*cols+i;
            if(earth.graded.has(k))graded.push(k);
            const d=earth.rutDepth.get(k);
            if(d)ruts.push([k,d]);
        }
        const from=Math.max(0,Math.floor((box.x0-x0)*res)-1),to=Math.min(W,Math.ceil((box.x1-x0)*res)+2);
        const top=Math.max(0,Math.floor((box.z0-z0)*res)-1),bottom=Math.min(H,Math.ceil((box.z1-z0)*res)+2);
        for(let j=top;j<bottom;j++)for(let i=from;i<to;i++)cells[4*(j*W+i)+1]=0;
        return {graded,ruts};
    }
    let signature='',terrain,edit,bedCount,pathCount;
    // Клетки прошлого полного размытия (before) и те же байты по четыре сразу — для быстрого сравнения.
    const before=new Uint8Array(cells.length),stamped=new Uint32Array(cells.buffer),packed=new Uint32Array(before.buffer);
    let blurredTerrain;
    function update(){
        const next=(earth.landRevision??earth.revision)+':'+earth.terrainRevision+':'+earth.beds.size+':'+earth.landscape.size;
        updateWater(next!==signature);
        if(next===signature){edit=earth.revision;return;}   // монеты и еда землю не меняют
        const local=bedCount===earth.beds.size&&pathCount===earth.landscape.size&&earth.machineBoundsSince?.(terrain,edit);
        terrain=earth.terrainRevision;edit=earth.revision;
        bedCount=earth.beds.size;pathCount=earth.landscape.size;
        signature=next;
        const sameRuts=blurredTerrain===terrain;
        const patch=local&&earth.cols&&earth.rows&&earth.rutDepth&&soilPatch(local);
        if(!patch){
            cells.fill(0);
            for(const b of earth.beds.values())stamp(b.x,b.z,0,0);
        }
        // Где прошла лопата трактора — голая земля, как у тропинок.
        // 14.12.2026: красим не метровыми клетками, а точками сетки 0,5 м — и только там, где земля
        // правда сдвинута; чем больше срезано/насыпано, тем гуще земля (лёгкое касание почти не видно).
        if(earth.disturb){
            const D=earth.disturb,L=earth.loose,T=earth.BARE;
            for(const k of patch?.graded||earth.graded){
                const a=Math.min(1,Math.max(0,(D[k]-T.paint)/.05)+Math.max(0,(L[k]-.008)/.04));
                if(a<=0)continue;
                const {x,z}=earth.coords(k),i=Math.round((x-x0)*res),j=Math.round((z-z0)*res),v=Math.round(255*a);
                for(let jj=j-1;jj<=j+1;jj++)for(let ii=i-1;ii<=i+1;ii++){
                    if(ii<0||jj<0||ii>=W||jj>=H)continue;
                    const c=4*(jj*W+ii)+1;if(cells[c]<v)cells[c]=v;
                }
            }
        }else for(const c of earth.scraped||[]){const [x,z]=c.split(',').map(Number);stamp(x,z,1,.1);}
        for(const c of earth.landscape.values()){
            if(patch&&(c.type!=='path'||c.x<local.x0-2||c.x>local.x1+2||c.z<local.z0-2||c.z>local.z1+2))continue;
            if(c.type==='path'){
                // Вокруг плитки, досок и кирпича земля видна узкой каймой, а не широкой полосой грязи:
                // трава подходит к самому краю. Натоптанные дорожки — как были.
                const paved=c.material!=='dirtPath'&&c.material!=='gravelPath';
                stamp(c.x,c.z,1,paved?-.12:.18);
                if(c.material==='gravelPath')stamp(c.x,c.z,2,.12);
            }else if(c.type==='flowers')stamp(c.x,c.z,3,.08);
        }
        const out=mask.image.data;
        if(local){blurSoil(out,local);blurredTerrain=undefined;}
        else{
            // Размываем только те слои, где клетки правда стали другими: построили стену — тропинки те же.
            const redo=[0,1,2,3];
            if(blurredTerrain!==undefined){
                const moved=[false,!sameRuts,false,false];
                for(let k=0;k<stamped.length;k++)if(stamped[k]!==packed[k]){
                    for(let c=0;c<4;c++)if(cells[4*k+c]!==before[4*k+c])moved[c]=true;
                    if(moved[0]&&moved[1]&&moved[2]&&moved[3])break;
                }
                redo.splice(0,4,...[0,1,2,3].filter(c=>moved[c]));
            }
            for(const c of redo)blurChannel(c,c===1?2:1,out);
            before.set(cells);blurredTerrain=terrain;
            if(!redo.length)return;
        }
        // Колея (из версии ChatGPT): узкие полосы земли в маске 25 см, без голых квадратов по метру.
        for(const [key,depth] of patch?.ruts||earth.rutDepth||[]){
            const {x,z}=earth.coords(key),i=Math.round((x-x0)*res),j=Math.round((z-z0)*res);
            // До 2 см трава в основном примята. Полностью земля видна в глубокой
            // колее (насыщение от 7 см). Свежий рисунок протектора рисует tyre-tracks.
            const wear=Math.round(255*Math.min(1,depth/.07));
            if(!wear)continue;
            for(let v=j-1;v<=j;v++)for(let u=i-1;u<=i;u++){
                if(u<0||v<0||u>=W||v>=H)continue;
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
            float green=smoothstep(.004,.05,diffuseColor.g-max(diffuseColor.r*.92,diffuseColor.b));
            // Не усреднять два снимка (травинки размываются), а менять их местами пятнами.
            // Bare rock, sand and earth do not read the meadow pictures at all.
            vec3 lawnA=vec3(.046),lawnRelief=vec3(.5);float lawnShade=1.;
            if(green>0.){
                lawnA=texture2D(paint_grass,lawnUV).rgb;
                vec3 lawnB=texture2D(paint_grass,vec2(soilXZ.y,-soilXZ.x)*.29+.21).rgb;
                lawnRelief=texture2D(paint_grassRelief,lawnUV).rgb;
                float lumA=dot(lawnA,vec3(.2126,.7152,.0722))/.0478,lumB=dot(lawnB,vec3(.2126,.7152,.0722))/.0478;
                lawnShade=mix(lumA,lumB,smoothstep(.40,.60,mix(paintPatch,paintClump,.4)))*(.62+.76*lawnRelief.b);
            }
            // Real lawns are never one colour: dense dark-green clumps, paler dry
            // patches and a cooler tone than the painted map underneath.
            vec3 lawnTint=mix(vec3(.80,1.00,.74),vec3(1.06,1.02,.80),paintPatch);
            lawnTint*=mix(.84,1.08,paintClump);
            diffuseColor.rgb*=mix(vec3(1.),clamp(lawnShade*lawnTint,.25,2.0),green*.9);
`;
    function applyLawn(target){
        target.uniforms.paint_grass=uniforms.paint_grass;
        target.uniforms.paint_grassRelief=uniforms.paint_grassRelief;
        target.uniforms.paint_dirt=uniforms.paint_dirt;
        target.fragmentShader='uniform sampler2D paint_grass,paint_grassRelief,paint_dirt;\n'+target.fragmentShader;
    }
    // Unpainted pixels need no dirt, gravel or bed samples. Even the
    // maximum noise adds only .329/.355/.192/.16 to the four masks, below
    // the first nonzero blend weights (.42/.40/.36/.18). Keep trod on
    // grass, gravel on cuts and the full soil pair during a spade stroke.
    // Derivatives must be computed before neighbouring pixels diverge.
    const shader=`
            vec2 paintUV=(soilXZ-vec2(${x0.toFixed(1)},${z0.toFixed(1)}))/vec2(${world.width.toFixed(1)},${world.depth.toFixed(1)});
            vec4 paint=texture2D(groundPaint,paintUV);
            float paintNoise=(texture2D(soilDetail,soilXZ*.61).r-.5)*.62+(texture2D(soilDetail,soilXZ*.15+.37).r-.5)*.58;
            float paintSpeck=texture2D(soilDetail,soilXZ*2.7+.11).r;
${lawnShader}
            // Trodden grass and bare earth beside paths: wide and soft, ragged edge.
            // Keep a warm, grainy base in linear space even in the darkest parts of
            // the photo. Both components still receive the actual terrain lighting.
            vec3 loam=vec3(.25,.14,.065)*(.8+.4*paintSpeck);
            vec2 dirtUV=soilXZ*.38,gravelUV=soilXZ*(abs(soilState.y)>.0006?.55:.34),soilUV=soilXZ*.62;
            vec3 dirt,gravel,bedSoil,soilRelief;
#if __VERSION__ >= 300 && defined(MOBILE_GROUND)
            vec2 dirtDx=dFdx(dirtUV),dirtDy=dFdy(dirtUV);
            vec2 gravelDx=dFdx(gravelUV),gravelDy=dFdy(gravelUV);
            vec2 soilDx=dFdx(soilUV),soilDy=dFdy(soilUV);
            dirt=gravel=bedSoil=soilRelief=vec3(0.);
            if(paint.g>0.||trailMask>.04)dirt=textureGrad(paint_dirt,dirtUV,dirtDx,dirtDy).rgb;
            if(paint.b>0.||abs(soilState.y)>.0006)
                gravel=textureGrad(paint_gravel,gravelUV,gravelDx,gravelDy).rgb;
            if(paint.r>0.||paint.a>0.||soilStroke.z>=-1.){
                bedSoil=textureGrad(paint_soil,soilUV,soilDx,soilDy).rgb;
                soilRelief=textureGrad(paint_soilRelief,soilUV,soilDx,soilDy).rgb;
            }
#else
            dirt=texture2D(paint_dirt,dirtUV).rgb;
            gravel=texture2D(paint_gravel,gravelUV).rgb;
            bedSoil=texture2D(paint_soil,soilUV).rgb;
            soilRelief=texture2D(paint_soilRelief,soilUV).rgb;
#endif
            // The baked home road used to stretch one small patch of brown
            // over the entire path. Reuse the dirt, grain and relief samplers.
            if(trailMask>.04){
                float distanceToPath=(1.-trailMask)*2.+paintNoise*.44+(paintSpeck-.5)*.16;
                float tread=1.-smoothstep(.20,.92,distanceToPath);
                float border=1.-smoothstep(.87,1.67,distanceToPath);
                float fines=clamp(.62+paintNoise*1.36,.19,.90);
                vec3 gritBed=mix(dirt*1.38,loam*(.92+.36*paintNoise),.28+.4*tread);
                vec3 compacted=mix(gritBed,vec3(.31,.198,.102)*(.72+.51*paintSpeck),tread*fines*.61);
                float sprout=smoothstep(.72,1.55,distanceToPath)*smoothstep(.04,.26,paintNoise);
                compacted=mix(compacted,lawnA*2.4,sprout*.72);
                diffuseColor.rgb=mix(diffuseColor.rgb,compacted,border*.87);
            }
            dirt=mix(dirt,loam,.46);
            float trod=smoothstep(.10,.55,paint.g+paintNoise*.30);
            diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.04,.96,.84),trod*.5);
            diffuseColor.rgb=mix(diffuseColor.rgb,dirt,smoothstep(.42,.72,paint.g+paintNoise*.34+(paintSpeck-.5)*.25)*.92);
            // The ground mask is horizontal. Project aggregate onto each cut
            // face too, so a steep bank doesn't stretch into vertical streaks.
            if(abs(soilState.y)>.0006){
                float bank=smoothstep(.04,.37,landIncline);
                vec3 wallZ=texture2D(paint_gravel,vec2(soilXZ.x,landY)*.55).rgb;
                vec3 wallX=texture2D(paint_gravel,vec2(soilXZ.y,landY)*.55+.31).rgb;
                vec3 chip=mix(gravel,mix(wallZ,wallX,landCliff),bank);
                float grain=clamp(dot(chip,vec3(.3,.6,.1))-.38,-.28,.46);
                // Strata follow the old ground, with gently dipping seams.
                float cut=max(0.,soilState.y*8.);
                float ripple=.09*sin(dot(soilXZ,vec2(.72,.31)))+.05*sin(dot(soilXZ,vec2(-.39,1.38)));
                float layer=cut+ripple+.22*paintNoise+.13*grain;
                float sand=smoothstep(2.08,2.32,layer);
                float rock=smoothstep(4.86,5.14,layer);
                float seam=smoothstep(.73,.98,sin(13.*layer+1.6*sin(4.1*layer)));
                float band=.5+.5*sin(5.8*layer+2.*ripple);
                vec3 clay=mix(vec3(.24,.105,.046),vec3(.33,.16,.068),band);
                vec3 sandstone=mix(vec3(.40,.248,.11),vec3(.55,.395,.215),band);
                vec3 stone=mix(vec3(.33,.325,.30),vec3(.48,.46,.415),band);
                vec3 strata=mix(mix(clay,sandstone,sand),stone,rock);
                strata*=1.+grain*.85-.19*seam*bank;
                // A fresh deposit covers the rock until it is scooped away.
                float cover=soilState.y<0.?smoothstep(.035,.83,-soilState.y+paintNoise*.42+.08*grain)
                                           :smoothstep(.006,.17,soilState.x*(1.+paintNoise*.82+.56*grain));
                float grading=soilState.y<0.?soilState.x/max(.001,-soilState.y):0.;
                float fines=smoothstep(.045,.16,grading);
                float coarse=smoothstep(.33,.83,grading);
                vec3 sandFill=vec3(.43,.275,.128)*(.72+.49*paintSpeck+.34*grain);
                vec3 crushed=mix(vec3(.12,.112,.104),vec3(.32,.31,.29),smoothstep(-.24,.05,grain));
                vec3 heap=mix(mix(loam*(1.+grain),sandFill,fines),crushed,coarse);
                // A thin scree scatters over the underlying bedrock. Limit
                // the colour contrast at the edges of isolated half-metre cells.
                if(soilState.y>0.)heap=mix(mix(strata,heap,.26),heap,smoothstep(.08,.31,soilState.x));
                vec3 face=mix(strata,heap,cover);
                // Break the sod at the lip instead of stretching a vertical lawn
                // down the first half metre of an excavation.
                float exposed=soilState.y<0.?cover:smoothstep(.007,.073,cut+.12*ripple+.03*grain);
                face*=mix(1.,.69,smoothstep(.05,.68,cut));
                diffuseColor.rgb=mix(diffuseColor.rgb,face,exposed);
                green*=1.-exposed;
            }
            diffuseColor.rgb=mix(diffuseColor.rgb,gravel*vec3(.66,.63,.57)*(1.+paintNoise*.55)*(.82+.34*paintSpeck),smoothstep(.40,.66,paint.b+paintNoise*.30+(paintSpeck-.5)*.35));
            // Garden and flower-bed soil, photographed: colour, plus its height map
            // to darken the gaps between crumbs.
            bedSoil*=.50+1.0*soilRelief.b;
            float flowerSoil=smoothstep(.36,.62,paint.a+paintNoise*.32)*.97;
            diffuseColor.rgb=mix(diffuseColor.rgb,bedSoil*.62,flowerSoil);
            // Garden soil: one continuous surface across neighbouring beds, with
            // crumbs scattered onto the grass just outside its uneven border.
            float brokenEdge=.62*paintNoise+.24*(soilRelief.b-.5)+.09*(paintSpeck-.5);
            float gardenEdge=paint.r+clamp(brokenEdge,-.16,.16);
            float gardenCover=smoothstep(.37,.60,gardenEdge);
            float crumbs=smoothstep(.18,.43,gardenEdge)*smoothstep(.55,.73,mix(soilRelief.b,paintSpeck,.3)+gardenEdge*.25);
            diffuseColor.rgb=mix(diffuseColor.rgb,bedSoil*.82,max(gardenCover,crumbs*.75));
            float soilBump=max(max(gardenCover,crumbs*.75),flowerSoil);
            float lawnBump=green*(1.-soilBump)*(1.-trod);
`;
    // Light falls on the photographed relief: each blade clump and soil crumb
    // gets its own lit and shaded side. Runs after the surface normal is ready.
    const normalShader=`
            // A pour spreads from the root, then recedes into darker hollows.
            // Reuse the grain and relief already sampled for this fragment.
            float wetLeft=bedData.a*wetClock.x-wetClock.y;
            if(wetLeft>0. && gardenCover>0.){
                float spread=all(equal(plot,wetPour.xy))?smoothstep(0.,.65,wetPour.z):1.;
                float damp=spread*min(1.,wetLeft/20.);
                float irregular=clamp(.34*paintNoise+.16*(.5-soilRelief.b)+.06*micro,-.13,.13);
                // Мокрые пятна соседних грядок сливаются, а не темнеют чёрными кругами.
                float radius=.30+.42*damp+irregular;
                float stain=1.-smoothstep(radius-.26,radius,length(local));
                diffuseColor.rgb*=mix(vec3(1.),vec3(.52,.53,.56),stain*damp*gardenCover);
            }
            vec2 bumpXZ=(lawnRelief.rg*2.-1.)*lawnBump*.85+(soilRelief.rg*2.-1.)*soilBump*1.25;
            // Слежавшаяся после урожая земля: светлее, без борозд, с корочкой и трещинами.
            float crust=bedData.r>.5&&bedData.r<.9?gardenCover*smoothstep(-.04,.13,.5-max(abs(local.x),abs(local.y))+.22*paintNoise):0.;
            if(crust>0.){
                float crack=smoothstep(.035,.0,abs(paintNoise+.12*micro))+smoothstep(.03,.0,abs(paintSpeck-.5+.4*paintNoise));
                vec3 dry=vec3(.155,.082,.036)*(.72+.42*paintSpeck+.7*(soilRelief.b-.5));
                diffuseColor.rgb=mix(diffuseColor.rgb,dry*(1.-.5*min(1.,crack)),crust*.72);
            }
            if(bedData.r>.5 && gardenCover>0.){
                // Follow makeSoilField's centre cut and two shallower channels.
                // The stored angle runs along the furrow, not across the ridges.
                float angle=(bedData.b-.5)*6.2831853;
                vec2 axis=vec2(cos(angle),sin(angle)),across=vec2(-axis.y,axis.x);
                float bend=.025*sin(14.*dot(local,axis)+plot.x*3.+plot.y);
                float width=dot(local,across)-bend+.052*paintNoise;
                float t=2.*fract(width/.32)-1.;
                float shoulder=1.-t*t;
                float rim=.5-max(abs(local.x),abs(local.y));
                float strength=gardenCover*smoothstep(0.,.13,rim)*(1.-smoothstep(12.,27.,vViewPosition.z));
                strength*=1.-.52*smoothstep(.18,.38,abs(width));
                strength*=1.-.75*step(.001,crust);
                if(working)strength*=smoothstep(2.,3.,soilStroke.z);
                // A quartic profile has a zero slope both on the crest and
                // in the channel. Reinforce it with the actual foot imprints.
                float relief=.32*shoulder*shoulder-.18+micro*.16+clamp(soilState.x*.85,-.12,.09);
                diffuseColor.rgb*=1.+strength*relief;
                if(bedData.g>0. && bedData.g<.5){
                    float radius=.115+.66*bedData.g;
                    vec2 offset=local-vec2(.032,-.019);
                    float shade=1.-smoothstep(.0,radius*radius,dot(offset,offset));
                    diffuseColor.rgb*=1.-.59*shade*gardenCover;
                }
                bumpXZ+=across*(strength*.58*t*shoulder);
            }
            normal=normalize(normal+(viewMatrix*vec4(bumpXZ.x,0.,bumpXZ.y,0.)).xyz);
`;
    // Final look of a dug bed while the spade is still finishing it.
    const bedShader=`
            vec3 dugSoil=bedSoil*.82;
`;
    function apply(target){
        const map=target.uniforms.bedMap?.value;
        if(map&&map!==bedMap){bedMap=map;updateWater(true);}
        Object.assign(target.uniforms,uniforms);
        if(mobile)target.fragmentShader='#define MOBILE_GROUND\n'+target.fragmentShader;
        target.fragmentShader='uniform vec2 wetClock; uniform vec3 wetPour;\n'+target.fragmentShader;
        target.fragmentShader='uniform sampler2D groundPaint,paint_grass,paint_soil,paint_dirt,paint_gravel,paint_grassRelief,paint_soilRelief;\n'+target.fragmentShader;
    }
    // How much bed, path, gravel or flower-bed earth covers a point (0 = plain lawn).
    function cover(x,z,forGrass=false){
        const i=Math.floor((x-x0)*res),j=Math.floor((z-z0)*res);
        if(i<0||j<0||i>=W||j>=H)return 0;
        const d=mask.image.data,k=4*(j*W+i);
        // Disturbance and ruts share the path channel, but the grass mesh
        // samples their exact footprint per root instead of rounding to metres.
        const path=!forGrass||earth.landscapeAt(x,z)?.type==='path'?d[k+1]:0;
        return Math.max(d[k],path,d[k+2],d[k+3])/255;
    }
    return {ready,update,shader,lawnShader,applyLawn,normalShader,bedShader,apply,cover};
}

// Forest floor and exposed rock are both 512 px tiles already loaded for the
// forest and boulders. One sampler holds both, including with sun shadows: two layers
// of an array texture, each repeating by itself. WebGL 1 has no arrays and gets the
// two pictures side by side, mirrored at the edges.
function wildSurfaceAtlas(THREE,litter,rock,layers=true){
    const tile=litter.image.width,canvas=document.createElement('canvas');
    canvas.width=layers?tile:tile*2;canvas.height=layers?tile*2:tile;
    const ctx=canvas.getContext('2d',{willReadFrequently:layers});
    if(layers)ctx.setTransform(1,0,0,-1,0,canvas.height);   // rows go up, as in an ordinary picture
    ctx.drawImage(litter.image,0,layers?tile:0,tile,tile);
    ctx.drawImage(rock.image,layers?0:tile,0,tile,tile);
    let atlas;
    if(layers){
        atlas=new THREE.DataArrayTexture(new Uint8Array(ctx.getImageData(0,0,tile,tile*2).data.buffer),tile,tile,2);
        atlas.format=THREE.RGBAFormat;atlas.type=THREE.UnsignedByteType;
        atlas.wrapS=atlas.wrapT=THREE.RepeatWrapping;
        atlas.magFilter=THREE.LinearFilter;atlas.minFilter=THREE.LinearMipmapLinearFilter;
        atlas.generateMipmaps=true;atlas.needsUpdate=true;
    }else atlas=new THREE.CanvasTexture(canvas);
    atlas.colorSpace=THREE.SRGBColorSpace;
    atlas.anisotropy=litter.anisotropy;
    return atlas;
}
const wildSurfaceGLSL=`
#if __VERSION__ >= 300
    uniform sampler2DArray forestFloor;
    vec3 groundTile(float slot,vec2 uv){return texture(forestFloor,vec3(uv,slot)).rgb;}
#else
    uniform sampler2D forestFloor;
    vec3 groundTile(float slot,vec2 uv){
        vec2 inset=mix(vec2(.012),vec2(.988),1.-abs(mod(uv,2.)-1.));
        return texture2D(forestFloor,vec2((slot+inset.x)*.5,inset.y)).rgb;
    }
#endif
`;
