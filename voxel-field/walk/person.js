'use strict';
// Grid cell as one number instead of an 'x,y,z' string: same cells, several times
// faster (fitting clothes on a new resident froze tablets for a moment).
const personCellKey=(x,y,z)=>((x+1024)*2048+(y+1024))*2048+(z+1024);
const personFitCache=new Map();
// Сборка жителя посреди игры идёт шагами: проработали 8 мс — пропускаем кадр (иначе на планшете
// подвисание до секунды). До входа в игру торопимся: там экран загрузки.
let personPaused=0;
const personBreathe=()=>typeof globalThis.prepareForScreen==='function'&&performance.now()-personPaused>8?
    new Promise(r=>setTimeout(()=>{personPaused=performance.now();r();},0)):null;
// Настраиваемый житель: формы тела и лица (цели MakeHuman, CC0), тон кожи,
// цвет волос и макияж в одном материале, причёски и одежда из гардероба игры.
const Person=(()=>{
    // Reuse the licensed MakeHuman patterns and maps. The winter cuts have
    // their own saved IDs, insulation, cuffs and fabric finishes.
    const winter={
        winter_parka:'elvs_hooded_sweat_jacket1',winter_trousers:'toigo_wool_pants',
        winter_cap:'mindfront_sherpa_hat',winter_boots:'punkduck_winter_boots'
    };
    // Готові речі CC0 і CC BY зі зміненим кроєм та оздобленням.
    // Використовуємо звичайні поля збереження одягу MakeHuman.
    const patterns={
        school_shirt:'elvs_male_shirt_tie_tucked1',
        sport_shirt:'toigo_basic_tucked_t-shirt',sport_pants:'toigo_wool_pants',
        party_suit:'toigo_suit_with_jacket_and_bowtie',
        rain_jacket:'elvs_hooded_sweat_jacket1',rain_boots:'punkduck_winter_boots',rain_hat:'mindfront_fishing_hat_01',
        beach_shirt:'toigo_basic_tucked_t-shirt',
        sleep_shirt:'elvs_male_shirt_untucked_bd1',sleep_pants:'toigo_harem_pants',sleep_shoes:'toigo_ballet_flats',
        farm_suit:'male_worksuit01',field_hat:'mindfront_fishing_hat_01',
        garage_shirt:'elvs_male_shirt_untucked_bd1',garage_pants:'toigo_wool_pants',garage_cap:'mindfront_patrol_cap',
        chef_shirt:'elvs_male_shirt_untucked_bd1',chef_cap:'mindfront_patrol_cap',
        doctor_shirt:'namuhekam_male_polo_shirt',doctor_pants:'toigo_wool_pants'
    };
    const footwear=s=>/shoe|sneaker|boots|sandals|flats|maryjane|t-bar/.test(s);
    const skirted=s=>/_dress|skirt/.test(s)||s==='female_elegantsuit01'||s==='toigo_female_suit';
    const smooth=THREE.MathUtils.smoothstep;
    function completeOutfit(items){
        // Old saves can contain just a hat, or one half of an outfit.
        const result=items.slice();
        if(!items.some(s=>/suit|_dress/.test(s))){
            if(!items.some(s=>/shirt|jacket|top|sweater|blouse|tank|parka/.test(s)))result.push('toigo_basic_tucked_t-shirt');
            if(!items.some(s=>/pants|jeans|trouser|shorts|skirt|trunks/.test(s)))result.push('elvs_jeans_straight_leg');
        }
        return result;
    }

    // The exported fitting proxies of the three shod residents end at the
    // ankle. Restore only shoe anchors from the complete MakeHuman proxy,
    // scaled to the actual foot in the wardrobe pack, fading into the calf.
    let footPattern;
    async function shoeAnchors(B,legs,load){
        if(!footPattern)footPattern=new Float32Array(await load('models/resident-basefit.bin'));
        const p=legs.geometry.attributes.position,box=new THREE.Box3(),v=new THREE.Vector3();
        for(let i=0;i<p.count;i++)if(p.getX(i)>0&&p.getY(i)<.15)box.expandByPoint(v.fromBufferAttribute(p,i));
        if(box.isEmpty())return;
        const width=(box.max.x-box.min.x)/.089,length=(box.max.z-box.min.z)/.210;
        for(let i=0;i<B.length;i+=3){
            const x=footPattern[i],y=footPattern[i+1],z=footPattern[i+2];
            if(y>=.25)continue;
            const mix=1-smooth(y,.085,.25);
            B[i]+=mix*(Math.sign(x)*(box.min.x+(Math.abs(x)-.127)*width)-B[i]);
            B[i+1]+=mix*(y*Math.sqrt(length)-B[i+1]);
            B[i+2]+=mix*(box.min.z+(z+.010)*length-B[i+2]);
        }
    }

    function drape(P,si,sw,sk,thigh,knee,skirt){
        const bone=name=>sk.bones.findIndex(b=>b.name===name);
        const l=bone('thighl'),r=bone('thighr'),hip=bone('hips'),sl=bone('shinl'),sr=bone('shinr');
        const length=thigh.y-knee.y;
        let hem=Infinity;
        for(let i=1;i<P.length;i+=3)hem=Math.min(hem,P[i]);
        // Щоб сидячи вистачило тканини, подовжуємо нижнє полотнище
        // вздовж усіх складок зі збереженням ярусів.
        const extra=skirt?Math.max(0,hem-(knee.y+.14*length)):0;
        for(let i=0,j=0;i<P.length;i+=3,j+=4){
            if(extra)P[i+1]-=extra*smooth(thigh.y-P[i+1],0,thigh.y-hem);
            const x=P[i],y=P[i+1],z=P[i+2];
            if(y>thigh.y+.15*length)continue;
            // A single sheet across the lap. Interpolate continuously from
            // left to right instead of snapping the centre to either shin.
            const side=smooth(x,-1.5*thigh.x,1.5*thigh.x);
            const fall=skirt?smooth(thigh.y-y,-.10*length,.42*length):smooth(thigh.y-y,-.15*length,.20*length);
            const front=smooth(z-knee.z,-.04,.04);
            // Ease the knee bend without lengthening mini or midi hems.
            const ease=(skirt?.026:.095)*length*(1-smooth(Math.abs(y-knee.y),.04*length,.32*length));
            P[i+1]-=ease;
            const below=skirt?smooth(knee.y-y,-.08*length,.40*length):smooth(knee.y-y+ease,-.29*length,.34*length);
            const shin=fall*below,upper=fall-shin;
            si[j]=l;si[j+1]=r;
            sw[j]=upper*side;sw[j+1]=upper*(1-side);
            if(below>0){
                si[j+2]=sl;si[j+3]=sr;sw[j+2]=shin*side;sw[j+3]=shin*(1-side);
            }else{
                si[j+2]=hip;si[j+3]=hip;sw[j+2]=1-fall;sw[j+3]=0;
            }
            // Linear skinning flattens the front of a 90° bend. Give the
            // cloth room for both kneecaps, including the central pleat.
            const pad=1-smooth(Math.abs(knee.y-y),.04*length,.52*length);
            const face=front*(1-smooth(Math.abs(x),knee.x*1.28,knee.x*1.82));
            if(skirt){
                // Заокруглюємо тканину над коліном, зберігаючи складки.
                const lower=smooth(thigh.y-y,0,.52*length);
                const centre=1-smooth(Math.abs(x),0,knee.x);
                const arc=knee.z+length*(.286-.026*pad-.035*centre);
                P[i+2]+=face*lower*Math.max(0,arc-z)*.85;
                P[i]+=x*.08*lower;
            }else P[i+2]+=face*pad*Math.max(0,knee.z+.375*length-z);
            // Soft vertical folds hanging from the waist, not a split seam.
            P[i+2]+=.003*fall*Math.sin(72*x+4*y)*(2*smooth(z-thigh.z,-.035,.035)-1);
        }
    }

    // Переднє полотнище спирається на обидва стегна. Заднє вільно
    // звисає. Згин вмикається лише під час підйому обох колін.
    function lapFold(mesh,bones,thigh,knee,minY){
        const updateHands=mesh.onBeforeRender;
        const length=thigh.y-knee.y;
        const left=new THREE.Vector3(),right=new THREE.Vector3(),temp=new THREE.Vector3();
        const lap=new THREE.Vector4(),cut=new THREE.Vector4(thigh.y,length,minY,knee.z);
        mesh.onBeforeRender=()=>{
            updateHands.call(mesh);
            const point=(v,b)=>v.setFromMatrixPosition(b.matrixWorld).applyMatrix4(mesh.bindMatrixInverse);
            point(left,bones.shinl);point(right,bones.shinr);
            const bend=Math.min(left.z-point(temp,bones.thighl).z,right.z-point(temp,bones.thighr).z);
            lap.set((left.x+right.x)/2,(left.y+right.y)/2,(left.z+right.z)/2,smooth(bend/length,.54,.94));
        };
        const mat=mesh.material,compile=mat.onBeforeCompile,key=mat.customProgramCacheKey();
        mat.customProgramCacheKey=()=>key+'-lap';
        mat.onBeforeCompile=sh=>{
            compile(sh);
            sh.uniforms.skirtCut={value:cut};sh.uniforms.lap={value:lap};
            if(!sh.vertexShader.includes('attribute vec3 cutAt;'))sh.vertexShader='attribute vec3 cutAt;\n'+sh.vertexShader;
            sh.vertexShader='uniform vec4 skirtCut,lap;\n'+sh.vertexShader.replace('#include <skinning_vertex>',`
                #include <skinning_vertex>
                // Let the centre follow the rising knee instead of hanging
                // below both side panels when the legs separate.
                if(lap.w<1. && cutAt.y<skirtCut.x){
                    float L=skirtCut.y;
                    float middle=1.-smoothstep(.0,.36,abs(cutAt.x)/L);
                    float lower=smoothstep(.4,.8,(skirtCut.x-cutAt.y)/L);
                    float lift=clamp(lap.y+cutAt.y-(skirtCut.x-L)-transformed.y,0.,.15*L);
                    transformed.y+=middle*lower*lift*(1.-lap.w);
                }
                if(lap.w>0. && cutAt.y<skirtCut.x){
                    float L=skirtCut.y;
                    float down=(skirtCut.x-cutAt.y)/L;
                    float front=smoothstep(-.31,.10,(cutAt.z-skirtCut.w)/L);
                    float over=smoothstep(.23,.6,down)*front*lap.w;
                    float panel=(skirtCut.x-skirtCut.z)/L;
                    float edge=clamp(down/max(.5,panel),0.,1.);
                    float turn=smoothstep(.72,1.,edge);
                    float side=smoothstep(.35,.64,abs(cutAt.x)/L);
                    float folds=.005*sin(cutAt.x*73.);
                    vec2 cover=lap.yz+L*vec2(.32-.06*edge-.35*turn-.09*side,
                        -.68+.99*edge-.015*turn-.089*side);
                    cover.x+=folds;
                    cover.y+=.12*(cutAt.z-skirtCut.w)+folds;
                    // Keep both sides of the same panel on a shared lap axis.
                    transformed.x=mix(transformed.x,lap.x+cutAt.x,over);
                    transformed.yz=mix(transformed.yz,cover,over);
                    // The back panel rests on the seat between the thighs.
                    float seat=lap.y-.15*L+.35*folds;
                    transformed.y+=max(0.,seat-transformed.y)*lap.w*(1.-front)*smoothstep(.3,.7,down);
                }
            `);
        };
    }

    // Складений капюшон спирається на плечі. Згладжуємо його
    // перед поділом вершин уздовж швів UV.
    function fitHood(G,P,si,sw,sk,joints,winter){
        const sh=joints.uSh,neck=joints.uNeck;
        const chest=sk.bones.findIndex(b=>b.name==='chest');
        const sum=new Float32Array(P.length),degree=new Uint16Array(G.J.n);
        for(let pass=0;pass<3;pass++){
            sum.fill(0);degree.fill(0);
            for(let t=0;t<G.tris.length;t++){
                const a=G.rv[G.tris[t]],b=G.rv[G.tris[t%3===2?t-2:t+1]];
                degree[a]++;
                for(let k=0;k<3;k++)sum[a*3+k]+=P[b*3+k];
            }
            for(let v=0;v<degree.length;v++){
                const i=v*3,hood=smooth(P[i+1],sh.y-.025,neck.y-.02);
                if(!hood||!degree[v])continue;
                for(let k=i;k<i+3;k++)P[k]+=(sum[k]/degree[v]-P[k])*.65*hood;
            }
        }
        for(let i=0;i<P.length;i+=3){
            const x=Math.abs(P[i]),y=P[i+1];
            const shoulder=smooth(y,sh.y-.15,sh.y+.07)*smooth(x,.055,.20);
            const hood=smooth(y,sh.y+.02,neck.y);
            // Taper the padded shoulder cap, fading out towards the elbow.
            const cap=winter?shoulder*(1-smooth(x,.22,.36)):0;
            P[i]*=1-.062*shoulder-.16*hood-.069*cap;
            P[i+1]+=.006*shoulder-.014*hood;
            if(P[i+2]>.03){
                const fold=smooth(y,sh.y-.085,sh.y+.055)*(1-smooth(x,.046,.135));
                P[i+2]+=.025*fold;
                P[i]*=1-.18*fold;
            }
            // Загортаємо підкладку біля V-подібного вирізу над ключицями.
            const rim=smooth(y,neck.y-.09,neck.y-.05)*(1-smooth(y,neck.y-.01,neck.y+.04))
                *(1-smooth(x,.068,.13))*smooth(P[i+2]-neck.z,-.006,.045);
            P[i+2]+=rim*Math.max(0,neck.z+.125-.45*(y-neck.y+.06)-P[i+2]);
            P[i]*=1-.15*rim;
            const opening=smooth(y,neck.y-.14,neck.y+.025);
            if(P[i+2]>neck.z+.038&&x<.125&&opening>0){
                const half=.071*opening;
                const lip=smooth(P[i+2]-neck.z,.038,.095);
                P[i]+=Math.sign(P[i])*Math.max(0,half-Math.abs(P[i]))*lip;
            }
            if(hood>.15&&x<.15){
                const j=i/3*4;
                si[j]=chest;sw.fill(0,j,j+4);sw[j]=1;
            }
        }
    }

    // Find real open hems before UV seams duplicate their vertices.
    function edgeLoops(G){
        if(G.loops)return G.loops;
        const {tris,rv}=G,edges=new Map(),links=new Map();
        for(let i=0;i<tris.length;i++){
            const a=rv[tris[i]],b=rv[tris[i%3===2?i-2:i+1]];
            const key=Math.min(a,b)*65536+Math.max(a,b);
            if(!edges.delete(key))edges.set(key,[a,b]);
        }
        for(const [a,b] of edges.values())links.set(a,b);
        const loops=[];
        for(const start of links.keys()){
            const ring=[];
            let i=start;
            while(links.has(i)){ring.push(i);const next=links.get(i);links.delete(i);i=next;}
            if(i===start&&ring.length>=10)loops.push(ring);
        }
        return G.loops=loops;
    }

    // shoes01 includes long socks. Draw their two upper rings inwards
    // under slim jeans, leaving the shoe and the visible ankle untouched.
    function tuckSocks(P){
        for(const side of [-1,1]){
            let top=0,x=0,z=0,count=0;
            for(let i=0;i<P.length;i+=3)if(side*P[i]>0)top=Math.max(top,P[i+1]);
            for(let i=0;i<P.length;i+=3)if(side*P[i]>0&&P[i+1]>top*.73){
                x+=P[i];z+=P[i+2];count++;
            }
            if(!count)continue;
            x/=count;z/=count;
            for(let i=0;i<P.length;i+=3)if(side*P[i]>0){
                const tuck=.48*smooth(P[i+1]/top,.52,.82);
                P[i]+=(x-P[i])*tuck;
                P[i+2]+=(z-P[i+2])*tuck;
            }
        }
    }

    function finishSleeves(G,P,si,sw,sk,joints){
        const shoulder=joints.uSh,axis=joints.uEl.clone().sub(shoulder);
        const length=axis.length();
        axis.normalize();
        for(const ring of edgeLoops(G)){
            const center=new THREE.Vector3(),v=new THREE.Vector3();
            for(const i of ring)center.add(v.fromArray(P,i*3));
            center.divideScalar(ring.length);
            if(center.y<joints.uEl.y)continue;
            if(Math.abs(center.x)<.05){
                // Ease the neck opening over the collarbones.
                for(const i of ring){
                    P[3*i]*=1.09;P[3*i+1]+=.009;
                    P[3*i+2]+=.005*Math.sign(P[3*i+2]-.025);
                }
                continue;
            }
            if(Math.abs(center.x)<shoulder.x)continue;
            const bone=sk.bones.findIndex(b=>b.name===(center.x>0?'upperarml':'upperarmr'));
            const n=axis.clone();n.x*=Math.sign(center.x);
            // Ease the last few centimetres into the cuff rather than
            // widening only the outermost ring (which leaves a flared lip).
            center.z+=(joints.uSh.z-center.z)*.45;
            const radius=length*.248;
            for(let i=0;i<G.J.n;i++){
                v.fromArray(P,3*i).sub(center);
                const t=v.dot(n);
                if(t<-.065||t>.025)continue;
                v.addScaledVector(n,-t);
                if(v.lengthSq()>radius*radius||v.lengthSq()<.0001)continue;
                const ease=smooth(t,-.065,-.012);
                v.setLength(v.length()*(1-ease)+(radius-.05*t)*ease);
                v.addScaledVector(n,t).add(center).toArray(P,3*i);
            }
            // A turned cuff follows one cross-section of the upper arm.
            // Vertices from opposite sides must not choose different joints.
            for(const i of ring){
                v.fromArray(P,3*i).sub(center);
                v.addScaledVector(n,-v.dot(n));
                v.setLength(Math.max(v.length(),radius)).add(center).toArray(P,3*i);
                si[4*i]=bone;sw.fill(0,4*i,4*i+4);sw[4*i]=1;
            }
        }
    }

    // The walk clip swings the hand close to the hip. Compress the
    // side panels locally, without moving the hand or changing the gait.
    function handContact(mesh,bones,hipY,skirt){
        const material=mesh.material,compile=material.onBeforeCompile,key=material.customProgramCacheKey();
        const points=['handl','middle2l','handr','middle2r'].map(name=>({
            bone:bones[name],position:new THREE.Vector3()
        }));
        if(points.some(p=>!p.bone))return;
        mesh.onBeforeRender=()=>{
            for(const p of points)p.position.setFromMatrixPosition(p.bone.matrixWorld).applyMatrix4(mesh.bindMatrixInverse);
        };
        material.customProgramCacheKey=()=>key+(skirt?'-hand-skirt':'-hand');
        material.onBeforeCompile=sh=>{
            compile(sh);
            sh.uniforms.hipY??={value:hipY};
            if(!sh.vertexShader.includes('attribute vec3 cutAt;'))sh.vertexShader='attribute vec3 cutAt;\n'+sh.vertexShader;
            sh.uniforms.palms={value:points.map(p=>p.position)};
            sh.vertexShader='uniform vec3 palms[4];uniform float hipY;\n'+sh.vertexShader.replace('#include <skinning_vertex>',`
                #include <skinning_vertex>
                if(cutAt.y<hipY+.19 && cutAt.y>hipY-.33 && abs(cutAt.x)<${skirt?".45":".265"}){
                    float side=sign(cutAt.x);
                    vec3 wrist=side>0.?palms[0]:palms[2];
                    vec3 fingers=side>0.?palms[1]:palms[3];
                    vec3 line=fingers-wrist;
                    float t=clamp(dot(transformed-wrist,line)/max(.0001,dot(line,line)),0.,1.);
                    vec3 gap=transformed-(wrist+line*t);
                    float touch=1.-smoothstep(.035,.119,length(gap.yz));
                    float pressure=clamp(side*gap.x+mix(.032,.024,t),0.,${skirt?".105":".043"});
                    transformed.x-=side*pressure*touch*smoothstep(.065,.138,abs(cutAt.x));
                }
            `);
        };
    }

    // Розміщуємо оздоблення на сітці одягу в початковій позі,
    // щоб шви й кишені рухалися разом із тканиною.
    function setFabric(mat,slug,hipY){
        const detailing={
            school_shirt:`
                cloth*=clamp(.62+value*28.,.64,1.25);
                if(st.y>.72&&st.x>.5)cloth=vec3(.04,.065,.13)*(.7+.25*sin(140.*(st.x+st.y)));
            `,
            sport_shirt:`
                float stripe=abs(y-.35-.25*x);
                cloth=mix(cloth,vec3(.91),1.-smoothstep(.012,.015,stripe));
                cloth*=1.-.52*smoothstep(.16,.174,x);
            `,
            sport_pants:`
                cloth=mix(vec3(.016,.027,.05),diffuse,smoothstep(.146,.164,x));
            `,
            party_suit:`
                cloth*=clamp(.34+value*16.,.45,1.55);
                if(st.x>.73)cloth=mix(vec3(.05,.018,.035),sampledDiffuseColor.rgb,smoothstep(.04,.28,value));
            `,
            rain_jacket:`
                float band=abs(y-.19);
                cloth=mix(cloth,vec3(.73,.79,.73),1.-smoothstep(.011,.014,band));
                cloth*=1.-front*.79*(1.-smoothstep(.005,.008,x));
                cloth*=1.-front*.45*boxEdge(vec2(x-.091,y-.06),vec2(.044,.009));
            `,
            rain_boots:`
                cloth*=mix(.16,.74,smoothstep(.025,.033,cutPosition.y));
            `,
            rain_hat:'cloth*=.92;',
            beach_shirt:`
                float stripe=abs(fract(14.*y)-.5);
                cloth=mix(cloth,vec3(.97,.92,.8),1.-smoothstep(.18,.22,stripe));
            `,
            sleep_shirt:`
                cloth*=.9+.1*cos(132.*cutPosition.x);
                cloth=mix(cloth,vec3(.94),.88*front*(1.-smoothstep(.002,.004,abs(x-.014))));
                cloth*=1.-.42*buttonRow(vec2(x,y),.065);
            `,
            sleep_pants:'cloth*=.9+.1*cos(132.*cutPosition.x);',
            sleep_shoes:'cloth*=.75;',
            farm_suit:`
                float check=step(.5,fract(29.*y))+step(.5,fract(27.*(cutPosition.x+.3*cutPosition.z)));
                cloth=mix(diffuse*(.28+value*2.6),vec3(.82,.72,.52)*(1.-.28*check),smoothstep(.68,.87,value));
            `,
            field_hat:'cloth=vec3(.52,.34,.15)*(.78+.2*sin(st.y*280.)+.22*value);',
            garage_shirt:`
                cloth*=.8+.22*smoothstep(.17,.18,y);
                cloth=mix(cloth,vec3(.94,.36,.04),1.-smoothstep(.012,.016,abs(y-.305)));
                cloth*=1.-front*.75*(1.-smoothstep(.004,.006,x));
                cloth*=1.-front*.37*boxEdge(vec2(x-.085,y-.24),vec2(.048,.013));
            `,
            garage_pants:'cloth*=.74;',
            garage_cap:'cloth*=.86;',
            chef_shirt:`
                float contrast=step(.28,dot(diffuse,vec3(.333)));
                float buttons=buttonRow(vec2(x-.055,y),.062);
                float piping=(1.-smoothstep(.001,.003,abs(cutPosition.x-.074)))*front;
                cloth=mix(cloth,vec3(mix(.92,.016,contrast)),max(buttons,piping));
            `,
            chef_cap:'cloth=mix(vec3(.94),diffuse,1.-smoothstep(.032,.05,y-.72));',
            doctor_shirt:`
                vec2 badge=vec2(cutPosition.x-.082,y-.358);
                cloth*=1.-.28*front*boxEdge(badge+vec2(0.,.04),vec2(.048,.04));
                cloth=mix(cloth,vec3(.98),front*boxEdge(badge,vec2(.038,.024)));
                cloth=mix(cloth,vec3(.015,.18,.26),front*boxEdge(badge-vec2(0.,.014),vec2(.037,.008)));
                cloth=mix(cloth,vec3(.07,.46,.53),front*max(boxEdge(badge+vec2(.021,.008),vec2(.005,.012)),
                    boxEdge(badge+vec2(.021,.008),vec2(.012,.005))));
            `,
            doctor_pants:'cloth*=.84;'
        };
        mat.roughness=slug.startsWith('rain_')?.48:.84;
        mat.customProgramCacheKey=()=>'outfit-'+slug;
        mat.onBeforeCompile=sh=>{
            sh.uniforms.hipY={value:hipY};
            sh.vertexShader='attribute vec3 cutAt;varying vec3 cutPosition;\n'+sh.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\ncutPosition=cutAt;');
            sh.fragmentShader=`
                varying vec3 cutPosition;
                uniform float hipY;
                float boxEdge(vec2 p,vec2 size){
                    vec2 d=abs(p)-size;
                    return 1.-smoothstep(-.001,.001,max(d.x,d.y));
                }
                float buttonRow(vec2 p,float pitch){
                    if(cutPosition.z<.07||p.y<.02||p.y>.42)return 0.;
                    return 1.-smoothstep(.006,.009,length(vec2(p.x,mod(p.y,pitch)-.5*pitch)));
                }
            `+sh.fragmentShader.replace('#include <map_fragment>',`
                #include <map_fragment>
                vec2 st=vMapUv;
                float value=dot(sampledDiffuseColor.rgb,vec3(.299,.587,.114));
                float x=abs(cutPosition.x),y=(cutPosition.y-hipY)*.82/hipY;
                float front=smoothstep(.04,.085,cutPosition.z);
                vec3 cloth=diffuse*(.88+.12*value);
                ${detailing[slug]}
                diffuseColor.rgb=cloth;
            `);
        };
        return mat;
    }

    function finishFabric(slug,G,tint,hipY,neck){
        const denim=/jeans|casualsuit|worksuit/.test(slug);
        const knit=/sweater|sherpa|winter_cap/.test(slug);
        const leather=/boots|oxford|maryjane|shoes0|flatshoe/.test(slug);
        const parka=slug==='winter_parka';
        const jersey=/^(female_(casualsuit0[12]|sportsuit01)|male_casualsuit0[246])$/.test(slug);
        const mat=new THREE.MeshStandardMaterial({map:G.tex,normalMap:G.nrm,roughness:leather?.49:denim?.90:knit?.96:parka?.64:.81,
            metalness:0,side:THREE.DoubleSide,alphaTest:.5});
        if(!G.tex&&G.J.color)mat.color.setRGB(...G.J.color);
        if(tint?.[slug])mat.color.set(tint[slug]);
        if(Object.prototype.hasOwnProperty.call(patterns,slug))return setFabric(mat,slug,hipY);
        if(!G.tex||!(denim||knit||leather||parka||jersey||winter[slug]))return mat;
        // Reuse patterns in UV space, fading before threads get smaller
        // than a pixel. Keep the original normal maps and tint uniforms.
        const kind=parka?4:leather?3:knit?2:denim?1:0;
        const color=slug==='male_casualsuit06'?[.76,.76,.72]:[.033,.095,.215];
        const dye={winter_parka:[.04,.23,.27],winter_trousers:[.047,.069,.097],
            winter_cap:[.71,.32,.12],winter_boots:[.31,.14,.065]}[slug];
        mat.customProgramCacheKey=()=>'mh-fabric-'+kind+'-'+Number(jersey)+'-'+Number(!!dye);
        mat.onBeforeCompile=sh=>{
            sh.uniforms.hipY={value:hipY};
            if(parka)sh.uniforms.neckSeam={value:neck};
            sh.uniforms.threadColor={value:new THREE.Vector3(...(dye||color))};
            sh.vertexShader='attribute vec3 cutAt;varying vec3 cutPosition;\n'+sh.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\ncutPosition=cutAt;');
            sh.fragmentShader='varying vec3 cutPosition;uniform vec3 threadColor;uniform vec3 neckSeam;uniform float hipY;\n'+sh.fragmentShader.replace('#include <map_fragment>',`
                #include <map_fragment>
                vec2 st=vMapUv;
                float yarn=1.-smoothstep(.15,.55,max(fwidth(st.x),fwidth(st.y))*145.);
                ${jersey?`
                // Upper UV islands, including detached sleeves. The button
                // and pockets below the waistband retain the original atlas.
                if(st.y>.595 || (st.x>.71 && cutPosition.y>.89) || (st.y>.56 && cutPosition.y>.91))
                    diffuseColor.rgb=diffuse*threadColor;
                `:''}
                ${dye?`
                float value=dot(sampledDiffuseColor.rgb,vec3(.299,.587,.114));
                ${kind===3?`
                // Preserve the lining, seam lines and sole in the boot map.
                vec3 upper=mix(threadColor*(.12+value*1.5),sampledDiffuseColor.rgb,.26);
                vec3 leather=mix(upper,sampledDiffuseColor.rgb,smoothstep(.40,.68,value));
                diffuseColor.rgb=diffuse*mix(vec3(.038,.031,.029),leather,smoothstep(.012,.022,cutPosition.y));
                `:kind===2?`
                diffuseColor.rgb=diffuse*(sampledDiffuseColor.rgb*1.38+threadColor*.065);
                `:`
                diffuseColor.rgb=diffuse*threadColor*(${parka?'clamp(.46+value*22.,.32,1.4)':'(.32+1.4*sqrt(value))'});
                `}
                `:''}
                ${kind===1?`
                float twill=sin((st.x+st.y*.63)*905.)*cos(st.y*620.);
                diffuseColor.rgb*=1.+.115*twill*yarn;
                `:kind===2?`
                float wale=cos(st.x*503.);
                float stitch=cos(st.y*628.+2.1*wale);
                diffuseColor.rgb*=1.+yarn*(.089*wale+.115*stitch);
                `:kind===3?`
                float grain=fract(52.982*fract(dot(floor(st*216.),vec2(.06711,.00584))))-.5;
                diffuseColor.rgb*=1.+grain*.13*yarn;
                `:parka?`
                // Рівний V-подібний край підкладки над застібкою.
                vec3 rim=cutPosition-neckSeam;
                float opening=max(0.,rim.y+.115);
                float border=abs(rim.x)-min(.089,opening*(.49+2.9*opening));
                float lining=smoothstep(.012,.032,rim.z)*smoothstep(.0,.025,opening);
                diffuseColor.rgb*=1.-.35*lining*(1.-smoothstep(-.006,.004+fwidth(border),border));
                float course=cutPosition.y*11.+.16*sin(cutPosition.x*12.);
                float seam=abs(fract(course)-.5);
                float piping=1.-smoothstep(.012,.05+fwidth(course),seam);
                diffuseColor.rgb*=.93-.09*cos(6.283*(course-.5))-.29*piping;
                // Zipper tape and two slanted pocket welts on the front panels.
                float x=abs(cutPosition.x),y=cutPosition.y-hipY;
                float fw=max(fwidth(x),.0005);
                float pocket=abs(y-.157+1.14*x);
                float welt=(1.-smoothstep(.005,.007+fwidth(pocket),pocket))*smoothstep(.048,.055,x)*(1.-smoothstep(.147,.156,x));
                float front=smoothstep(.055,.095,cutPosition.z);
                diffuseColor.rgb*=1.-front*(.62*welt+.56*(1.-smoothstep(.008,.009+fw,x)));
                float zip=1.-smoothstep(.0015,.003+fw,x);
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.18,.185,.19),front*zip*.85);
                `:''}
            `);
        };
        return mat;
    }

    const loader=new THREE.GLTFLoader();
    loader.partsOnly=true;                       // см. gpu-warm.js: заготовки не идут в видеокарту
    const cache=new Map(),colors=new Map(),packs=new Map(),garments=new Map(),atlases=new Map(),poseBoxes=new Map();
    // Картинка в видеокарте одна на всех, кто её носит. У каждого своя обёртка
    // (Texture) с общим Source: можно спокойно освобождать свою, three.js считает
    // пользователей сам. Когда не осталось ни одного, забываем картинку совсем.
    function share(store,key,make){
        let entry=store.get(key);
        if(!entry){
            entry={users:0,ready:Promise.resolve().then(make)};store.set(key,entry);
            entry.ready.catch(()=>{if(store.get(key)===entry)store.delete(key);});
        }
        return entry;
    }
    function borrow(store,key,entry,texture){
        if(!texture)return null;
        const own=texture.clone();entry.users++;
        const done=()=>{
            own.removeEventListener('dispose',done);
            if(!--entry.users&&!entry.keep&&store.get(key)===entry)store.delete(key);
        };
        own.addEventListener('dispose',done);
        return own;
    }
    // Сжатый двойник картинки (UASTC, вид тот же): в видеокарте вчетверо меньше.
    // Нет двойника или KTX2 недоступен — null, берём обычную.
    async function compressed(file){
        const ktx2=THREE.GLTFLoader.sharedKTX2?.();if(!ktx2)return null;
        try{
            const url=await Assets.need(file);
            return await new Promise((ok,no)=>ktx2.load(url,ok,undefined,no));
        }catch{return null;}
    }
    function fetchData(id){
        if(!cache.has(id))cache.set(id,Promise.all([
            fetch('models/'+id+'-morphs.json').then(r=>r.json()),
            Assets.need('models/'+id+'-morphs.bin').then(u=>fetch(u)).then(r=>r.arrayBuffer()),
            Assets.need('models/'+id+'.glb').then(()=>loader.loadAsync('models/'+id+'.glb'))
        ]).catch(error=>{cache.delete(id);throw error;}));
        // Тело разбираем один раз. Каждый житель получает свои кости, а сетки копирует ниже.
        return cache.get(id).then(([m,b,g])=>[{scene:THREE.GLTFLoader.cloneScene(g.scene),animations:g.animations},m,b]);
    }
    // clone() оставляет общий userData, а в нём пометки именно этой сетки.
    function ownGeometry(source){
        const g=source.clone();g.userData={...source.userData};return g;
    }
    function decode(geo,manifestPrim,names,bin){
        const n=geo.attributes.position.count,list=[];
        names.forEach((name,t)=>{
            for(let dir=0;dir<2;dir++){
                const arr=new Float32Array(n*3),slot=manifestPrim[t][dir];
                if(slot){
                    const [off,count]=slot,idx=new Uint32Array(bin,off,count),q=new Int16Array(bin,off+count*4,count*3);
                    for(let k=0;k<count;k++){const i=idx[k]*3;arr[i]=q[k*3]*2e-6;arr[i+1]=q[k*3+1]*2e-6;arr[i+2]=q[k*3+2]*2e-6;}
                }
                const a=new THREE.BufferAttribute(arr,3);a.name=name+(dir?'+':'-');list.push(a);
            }
        });
        geo.morphAttributes.position=list;geo.morphTargetsRelative=true;
    }
    // Средний цвет участка атласа: нужен, чтобы перекрашивать кожу и волосы, сохраняя детали.
    function average(img,x0,y0,x1,y1,skipDark){
        const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d',{willReadFrequently:true});
        g.drawImage(img,x0*img.width,y0*img.height,(x1-x0)*img.width,(y1-y0)*img.height,0,0,128,128);
        const d=g.getImageData(0,0,128,128).data;let r=0,gg=0,b=0,k=0;
        for(let i=0;i<d.length;i+=4){
            const l=d[i]+d[i+1]+d[i+2];
            if(d[i+3]<200||l<(skipDark?120:30)||l>720)continue;r+=d[i];gg+=d[i+1];b+=d[i+2];k++;
        }
        return new THREE.Color().setRGB(r/k/255,gg/k/255,b/k/255,THREE.SRGBColorSpace);
    }
    function makeMaterial(base,marks){
        const m=base.clone();
        const u={
            uSkinGain:{value:new THREE.Vector3(1,1,1)},uSkinAvg:{value:new THREE.Vector3(1,1,1)},uSkinLift:{value:0},uHairGain:{value:new THREE.Vector3(1,1,1)},uHairOn:{value:0},
            uLip:{value:new THREE.Vector4(.7,.2,.25,0)},uBlush:{value:new THREE.Vector4(.9,.4,.4,0)},
            uShadow:{value:new THREE.Vector4(.5,.3,.6,0)},uLiner:{value:0},uLash:{value:0},uCloth:{value:new THREE.Vector4(1,1,1,0)},uClothAvg:{value:.3},
            uEyeL:{value:marks.eyeL},uEyeR:{value:marks.eyeR},uMouth:{value:marks.mouth},uScale:{value:marks.scale}
        };
        m.userData.u=u;
        m.onBeforeCompile=sh=>{
            Object.assign(sh.uniforms,u);
            sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vBind;')
                .replace('#include <morphtarget_vertex>','#include <morphtarget_vertex>\nvBind=transformed;');
            sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 vBind;uniform float uSkinLift;uniform vec3 uSkinAvg,uSkinGain,uHairGain,uEyeL,uEyeR,uMouth;uniform float uHairOn,uLiner,uLash,uScale;uniform vec4 uLip,uBlush,uShadow,uCloth;uniform float uClothAvg;
float blob(vec3 p,vec3 c,vec3 r){vec3 d=(p-c)/(r*uScale);return exp(-dot(d,d));}
float lumi(vec3 c){return dot(c,vec3(.3,.55,.15));}`)
            .replace('#include <map_fragment>',`#include <map_fragment>
{
 vec2 st=vMapUv;
 if(st.x<.5&&st.y<.5){
  vec3 base=diffuseColor.rgb;
  diffuseColor.rgb*=uSkinGain;
  vec3 p=vBind;
  // Тёмную кожу осветляем бережно: иначе вместе с ней белеют блики и сереют губы.
  if(uSkinLift>0.){
   float deep=max(.02,lumi(base)/lumi(uSkinAvg));vec3 hue=base/uSkinAvg/deep;
   float tone=pow(deep,mix(1.,deep<1.?.85:.45,uSkinLift));
   vec3 even=uSkinAvg*uSkinGain*tone*mix(hue,vec3(1.),.8*uSkinLift);
   float lips=blob(p,uMouth,vec3(.030,.0135,.03))*smoothstep(1.12,1.5,hue.b/hue.r);
   diffuseColor.rgb=mix(diffuseColor.rgb,mix(even,uSkinAvg*uSkinGain*min(tone,1.1)*vec3(.80,.50,.50),clamp(lips*1.8,0.,.9)),uSkinLift);
  }
  // Помада: только там, где на текстуре губы (они краснее кожи) и рядом со ртом.
  float lipZone=blob(p,uMouth,vec3(.028,.0115,.03));
  float ratio=base.r/(base.g+.02);float pig=smoothstep(1.33,1.5,ratio);
  float lip=uLip.w*lipZone*pig;
  diffuseColor.rgb=mix(diffuseColor.rgb,uLip.rgb*clamp(lumi(base)/.36,.55,1.35),clamp(lip*1.1,0.,.92));
  // Румяна на скулах.
  float side=sign(p.x);vec3 cheek=vec3(side*.037,uMouth.y+.030,uMouth.z-.016);
  float bl=uBlush.w*blob(p,cheek,vec3(.017,.013,.02));
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*uBlush.rgb*1.2,clamp(bl*.45,0.,.5));
  // Тени и подводка над глазами.
  vec3 eye=p.x>0.?uEyeL:uEyeR;vec3 q=(p-eye)/uScale;
  float lid=smoothstep(-.002,.004,q.y)*exp(-pow(q.x/.017,2.)-pow((q.y-.006)/.008,2.))*step(-.012,q.z);
  diffuseColor.rgb=mix(diffuseColor.rgb,uShadow.rgb*(.4+lumi(base)*1.6),clamp(uShadow.w*lid*.85,0.,.85));
  float rim=exp(-pow((length(q.xy*vec2(.82,1.35))-.0128)/.0022,2.))*smoothstep(-.001,.003,q.y)*step(-.01,q.z);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.02,.025),clamp(uLiner*rim,0.,.9));
 } else if(st.x>=.5&&st.y<.5&&uCloth.w>.5){
  float l=lumi(diffuseColor.rgb);diffuseColor.rgb=mix(diffuseColor.rgb,uCloth.rgb*(l/uClothAvg)*.9,.88);
 } else if(st.x<.5&&uHairOn>.5){
  float l=lumi(diffuseColor.rgb);diffuseColor.rgb=uHairGain*(.25+2.2*l);
 }
}`);
        };
        m.customProgramCacheKey=()=>'person-v1';
        return m;
    }
    async function createElina(look){
        const path=PersonLook.modelPath('elina',look);
        const costume=look?.base==='elina'&&look.costume==='rumi'?'rumi':'dress';
        await Assets.need(path);
        const {scene,animations}=await loader.loadAsync(path);
        const bones={},meshes=[];
        scene.traverse(o=>{
            if(o.isBone)bones[o.name]=o;
            if(o.isSkinnedMesh){o.frustumCulled=false;o.castShadow=true;meshes.push(o);}
        });
        const root=new THREE.Group(),holder=new THREE.Group();
        root.add(holder);holder.add(scene);
        const clips=new Map(animations.map(c=>[c.name,c])),mixer=new THREE.AnimationMixer(scene);
        const elina=ElinaLook.attach(scene);
        mixer.clipAction(clips.get('Idle')).play();mixer.update(.01);scene.updateMatrixWorld(true);
        const box=new THREE.Box3().setFromObject(scene,true);
        const natural=costume==='rumi'?ElinaLook.referenceHeight:box.max.y-box.min.y;
        mixer.stopAllAction();scene.position.y=-box.min.y;
        function dispose(){
            mixer.stopAllAction();mixer.uncacheRoot(scene);
            elina.dispose();
            const resources=new Set();
            for(const mesh of meshes){
                resources.add(mesh.geometry);resources.add(mesh.skeleton);resources.add(mesh.material);
                for(const item of Object.values(mesh.material))if(item?.isTexture)resources.add(item);
            }
            for(const resource of resources)resource.dispose();
        }
        return {id:'elina',root,holder,scene,mixer,clips,bones,meshes,skin:scene,natural,elina,costume,dispose,
            names:['smile','browLift'],set:elina.set,height(h){holder.scale.setScalar(h/natural);}};
    }
    async function create(id,options,{only=null}={}){
        if(id==='elina')return createElina(options);
        const [gltf,manifest,bin]=await fetchData(id);
        await personBreathe();
        const scene=gltf.scene;
        const meshes=[];scene.traverse(o=>{if(o.isSkinnedMesh){meshes.push(o);o.frustumCulled=false;o.castShadow=true;}});
        // Готовому жителю нужны только формы, которые есть в его внешности: остальные
        // полсотни заготовок даже не распаковываем. Редактору нужны все.
        // Из mouth_width мимика строит звук «о» (resident-expression.js).
        const need=only&&new Set([...only,'mouth_width']);
        const picked=manifest.targets.map((_,t)=>t).filter(t=>!need||need.has(manifest.targets[t]));
        const names=picked.map(t=>manifest.targets[t]);
        let skin,eyes=[];
        meshes.forEach((mesh,i)=>{
            mesh.geometry=ownGeometry(mesh.geometry);
            decode(mesh.geometry,picked.map(t=>manifest.prims[i][t]),names,bin);mesh.updateMorphTargets();
            const uv=mesh.geometry.attributes.uv,x=uv.getX(0),y=uv.getY(0);
            if(x<.5&&y<.5)skin=mesh;
            if(x>=.5&&y>=.5&&x<.7&&y<.7)eyes.push(mesh);
        });
        await personBreathe();
        refineResident(scene,id);
        // Новый горожанин собирается кусками: между большими шагами отдаём кадр
        // (телефон 22.12: create одним куском 150–580 мс).
        if(typeof setTimeout==='function')await new Promise(r=>setTimeout(r,0));
        // Ориентиры лица в позе привязки.
        const eyeL=new THREE.Vector3(),eyeR=new THREE.Vector3();let nl=0,nr=0;
        for(const e of eyes){const p=e.geometry.attributes.position;for(let i=0;i<p.count;i++){if(p.getX(i)>0){eyeL.x+=p.getX(i);eyeL.y+=p.getY(i);eyeL.z+=p.getZ(i);nl++;}else{eyeR.x+=p.getX(i);eyeR.y+=p.getY(i);eyeR.z+=p.getZ(i);nr++;}}}
        eyeL.divideScalar(nl);eyeR.divideScalar(nr);
        const pos=skin.geometry.attributes.position,suv=skin.geometry.attributes.uv;
        let best=Infinity,mi=0;
        for(let i=0;i<pos.count;i++){const d=(2048*suv.getX(i)-930)**2+(2048*suv.getY(i)-529)**2;if(d<best){best=d;mi=i;}}
        const mouth=new THREE.Vector3().fromBufferAttribute(pos,mi);
        const scale=(eyeL.x-eyeR.x)/.060;
        const base=skin.material,img=base.map.image;
        // Средние цвета зависят только от картинки тела.
        if(!colors.has(id))colors.set(id,[average(img,.05,.05,.45,.45,true),average(img,.05,.55,.45,.95,false),average(img,.55,.05,.95,.45,false)]);
        const [skinAvg,hairAvg,clothAvg]=colors.get(id);
        const material=makeMaterial(base,{eyeL,eyeR,mouth,scale});
        let mobileAtlas=null;
        const small=img.width>1024&&typeof mobileGraphics==='function'&&mobileGraphics();
        // Телефон и планшет: полная картинка 2048², сжатая и одна на всех с этим телом.
        // Она занимает столько же, сколько уменьшенная 1024² копия одного жителя.
        if(small){
            const entry=share(atlases,id,()=>compressed('models/'+id+'-atlas.ktx2')),atlas=await entry.ready;
            if(atlas){
                // Оригинал ниже отпускаем, поэтому сжатую не забываем. Если все с этим телом
                // ушли, сначала возвращаем её точки, чтобы новый не появился чёрным.
                entry.keep=true;
                if(!entry.users)await THREE.TextureRelease?.ready(atlas);
                mobileAtlas=borrow(atlases,id,entry,atlas);
                for(const key of ['wrapS','wrapT','anisotropy','channel'])mobileAtlas[key]=base.map[key];
                mobileAtlas.offset.copy(base.map.offset);mobileAtlas.repeat.copy(base.map.repeat);
                material.map=mobileAtlas;
            }
        }
        // Без KTX2 оставляем 1024² для настраиваемого жителя.
        if(small&&!mobileAtlas){
            const c=document.createElement('canvas');c.width=c.height=1024;
            c.getContext('2d').drawImage(img,0,0,1024,1024);
            // GLTFLoader делит Source между жителями. Даже clone() помечает
            // общий Source для загрузки. Передаём свой Source уже в copy().
            mobileAtlas=new THREE.Texture().copy({...base.map,source:new THREE.Source(c),mipmaps:[]});
            material.map=mobileAtlas;
        }
        material.userData.u.uClothAvg.value=Math.max(.08,clothAvg.r*.3+clothAvg.g*.55+clothAvg.b*.15);
        for(const m of meshes)if(m.material===base||m.material.map?.image===img)m.material=material;
        // Показываем сжатую картинку: распакованный оригинал (16 МБ) больше не нужен.
        // Размер оставляем, по нему узнаём сетки с этим атласом.
        if(mobileAtlas?.isCompressedTexture&&!img.released){
            THREE.GLTFLoader.forgetImage(base.map);
            base.map.source=new THREE.Source({width:img.width,height:img.height,released:true});
        }
        const mixer=new THREE.AnimationMixer(scene);
        // Движения у одного тела одинаковые: набор один на всех.
        if(typeof relaxShoulders==='function')gltf.animations.forEach(relaxShoulders);
        const clips=new Map(gltf.animations.map(c=>[c.name,c]));
        const bones={};scene.traverse(o=>{if(o.isBone)bones[o.name]=o;});
        // Рост по сцене: измеряем в позе «Idle».
        // Точная рамка считает каждую вершину с костями (50–160 мс на горожанина).
        // Для одного тела в позе «Idle» она всегда одна и та же (формы ещё не включены):
        // считаем один раз на тело.
        mixer.clipAction(clips.get('Idle')).play();mixer.update(.01);scene.updateMatrixWorld(true);
        let box=poseBoxes.get(id)?.clone();
        if(!box){box=new THREE.Box3().setFromObject(scene,true);poseBoxes.set(id,box.clone());}
        mixer.stopAllAction();
        const root=new THREE.Group();const holder=new THREE.Group();root.add(holder);holder.add(scene);
        const natural=box.max.y-box.min.y;
        scene.position.y=-box.min.y;
        const state={};
        const u=material.userData.u;
        function setShape(name,v){
            const t=names.indexOf(name);if(t<0)return;
            for(const m of [...meshes,...worn])for(const [key,w] of [[name+'-',-v],[name+'+',v]]){
                const i=m.morphTargetDictionary?.[key];
                if(i!==undefined)m.morphTargetInfluences[i]=Math.max(0,w);
            }
        }
        let worn=[];
        // Готовому жителю ползунки редактора больше не нужны. Полсотни форм тела
        // и лица (на каждой сетке, плюс копии для видеокарты) занимали десятки
        // мегабайт на человека и копились, пока герой обходил карту. Складываем
        // выбранные формы в сами вершины и отпускаем заготовки: вид тот же.
        // Мимика, моргание, взгляд и ползунки из keep остаются.
        function freeze(keep=[]){
            const old=new Set(names.filter(n=>!keep.includes(n)).flatMap(n=>[n+'-',n+'+'])),done=new Map();
            for(const m of new Set([...meshes,...worn])){
                const g=m.geometry,weights=m.morphTargetInfluences,dict=m.morphTargetDictionary;
                if(!weights||!dict)continue;
                if(!done.has(g)){
                    const list=g.morphAttributes.position||[],left=[];
                    // Швы и карманы рисуются по выкройке: она остаётся прежней.
                    if(g.attributes.cutAt)g.setAttribute('position',g.attributes.position.clone());
                    const p=g.attributes.position;
                    list.forEach((a,t)=>{
                        if(!old.has(a.name)){left.push(a);return;}
                        const w=weights[t];
                        if(w)for(let i=0;i<p.count;i++)p.setXYZ(i,p.getX(i)+w*a.getX(i),p.getY(i)+w*a.getY(i),p.getZ(i)+w*a.getZ(i));
                    });
                    done.set(g,list.map(a=>!old.has(a.name)));
                    // Видеокарта могла уже получить полный набор.
                    g.dispose();p.needsUpdate=true;
                    if(left.length)g.morphAttributes.position=left;else delete g.morphAttributes.position;
                    g.boundingBox=g.boundingSphere=null;
                }
                // Массив весов и словарь — те же объекты: на них ссылаются мимика и взгляд.
                const stays=done.get(g),rest=weights.filter((w,t)=>stays[t]);
                weights.length=0;weights.push(...rest);
                for(const key in dict)delete dict[key];
                (g.morphAttributes.position||[]).forEach((a,t)=>{dict[a.name]=t;});
            }
        }
        // Перенос форм тела на надетую одежду: каждая вершина берёт смещение ближайшей вершины тела.
        function transfer(mesh){
            const g=mesh.geometry=ownGeometry(mesh.geometry),p=g.attributes.position,n=p.count;
            // У Алёны от руки и ключицы до края сменной кожи бывает до 9 мм.
            // На обеих сторонах стыка совпадают координаты атласа, в том
            // числе на внутреннем крае плеча. Переносим также веса и формы.
            const join=id==='resident'&&mesh.name==='worn-skinTop';
            const body=skin.geometry.attributes;
            if(join)g.setAttribute('color',new THREE.BufferAttribute(new Uint8Array(n*3).fill(255),3,true));
            const cell=.02,grid=new Map(),pts=[];
            meshes.forEach((m,mi)=>{if(eyes.includes(m))return;const q=m.geometry.attributes.position;for(let i=0;i<q.count;i+=1){
                const k=personCellKey(Math.floor(q.getX(i)/cell),Math.floor(q.getY(i)/cell),Math.floor(q.getZ(i)/cell));
                if(!grid.has(k))grid.set(k,[]);grid.get(k).push(pts.length);pts.push([mi,i,q.getX(i),q.getY(i),q.getZ(i)]);}});
            const list=names.flatMap(nm=>[nm+'-',nm+'+']).map(nm=>{const a=new THREE.BufferAttribute(new Float32Array(n*3),3);a.name=nm;return a;});
            for(let i=0;i<n;i++){
                const x=p.getX(i),y=p.getY(i),z=p.getZ(i);let bd=Infinity,bp=null;
                for(let r=0;r<3&&!bp;r++){
                    const cx=Math.floor(x/cell),cy=Math.floor(y/cell),cz=Math.floor(z/cell);
                    for(let a=-1-r;a<=1+r;a++)for(let b=-1-r;b<=1+r;b++)for(let c=-1-r;c<=1+r;c++){
                        const s=grid.get(personCellKey(cx+a,cy+b,cz+c));if(!s)continue;
                        for(const k of s){
                            const P=pts[k],d=(P[2]-x)**2+(P[3]-y)**2+(P[4]-z)**2;
                            if(join&&d<.01**2&&meshes[P[0]]===skin&&
                                Math.abs(suv.getX(P[1])-g.attributes.uv.getX(i))<.02/2048&&
                                Math.abs(suv.getY(P[1])-g.attributes.uv.getY(i))<.02/2048){
                                for(const key of ['position','normal','skinIndex','skinWeight'])g.attributes[key].copyAt(i,body[key],P[1]);
                                const col=body.color;
                                g.attributes.color.setXYZ(i,col.getX(P[1]),col.getY(P[1]),col.getZ(P[1]));
                                bd=0;bp=P;
                            }
                            if(d<bd){bd=d;bp=P;}
                        }
                    }
                }
                if(!bp)continue;
                const src=meshes[bp[0]].geometry.morphAttributes.position;
                for(let t=0;t<list.length;t++){const s=src[t].array,o=bp[1]*3;list[t].array[i*3]=s[o];list[t].array[i*3+1]=s[o+1];list[t].array[i*3+2]=s[o+2];}
            }
            g.morphAttributes.position=list;g.morphTargetsRelative=true;mesh.updateMorphTargets();
            if(mesh.material.map?.image===material.map.image)mesh.material=material;
            // В сменных частях тела нет COLOR_0. Общий материал жителя
            // умножает текстуру на цвет вершин, поэтому нужен белый множитель.
            if(mesh.material.vertexColors&&!g.hasAttribute('color')){
                g.setAttribute('color',new THREE.BufferAttribute(new Uint8Array(n*3).fill(255),3,true));
            }
            worn.push(mesh);
        }
        // Гардероб игры: причёски, шапки, очки, одежда.
        let outfit=null,wear=null,sheetPromise=null;
        function wardrobeSetup(){
            if(outfit)return;
            const center=(u0,v0)=>{let b=Infinity,k=0;for(let i=0;i<pos.count;i++){const d=(2048*suv.getX(i)-u0)**2+(2048*suv.getY(i)-v0)**2;if(d<b){b=d;k=i;}}return new THREE.Vector3().fromBufferAttribute(pos,k);};
            const ears=[671,387].map(v=>({center:center(860,v),lobe:center(884,v),helix:center(842,v)}));
            let originalClothes=null;
            for(const m of meshes){const uv=m.geometry.attributes.uv;if(uv.getX(0)>=.5&&uv.getY(0)<.5)originalClothes=m;}
            outfit=ResidentClothing.fit(skin,originalClothes);
            wear=ResidentWardrobe.headwear(skin,center(867,530),center(670,530),center(865,387),id,ears);
        }
        let hatEdge=null; // край шапки из одежды: волосы под ней примяты
        let look={hair:-1,hat:-1,glasses:-1,ears:-1,outfit:-1,bottom:-1,bag:-1};
        let originalHair=meshes.find(m=>{const uv=m.geometry.attributes.uv;return uv.getX(0)<.5&&uv.getY(0)>=.5;});
        let wardrobeRequest=0;
        async function setWardrobe(part){
            const request=++wardrobeRequest;
            Object.assign(look,part);
            // Legacy avatars may refer to a cell outside the hair atlas.
            if(!Number.isInteger(look.hair)||look.hair<0||look.hair>=ResidentWardrobe.ranges.hair)look.hair=-1;
            await personBreathe();
            wardrobeSetup();
            const images=await ResidentWardrobe.assets({...look,brows:-1,eyes:-1,nose:-1,lips:-1},id);
            if(request!==wardrobeRequest)return;
            const real=(look.hair>=0||look.hat>=0)&&typeof HairStrands==='object'
                ?await HairStrands.load(look.hair>=0?look.hair:ResidentWardrobe.stockHair[id],id):null;
            if(request!==wardrobeRequest){real?.release();return;}
            wear.brim(hatEdge?.y,hatEdge?.flaps);wear.apply(look,images,real);outfit.apply(look,images);
            if(originalHair)originalHair.visible=!(look.hair>=0||look.hat>=0||ResidentClothing.hood(look.outfit));
            worn=worn.filter(m=>m.parent);
            skin.parent.traverse(o=>{if(o.isSkinnedMesh&&o.name.startsWith('worn-')&&!worn.includes(o))transfer(o);});
            for(const [k,v] of Object.entries(state))setShape(k,v);
            if(dressGroup)dressVisibility();
            // Вязаная причёска игры тоже перекрашивается.
            hairTint();
        }
        let hairColor=null;
        function recolor(m){
            if(m.userData.recolor)return;
            m.userData.recolor={value:new THREE.Vector4(0,0,0,0)};
            const hairSurface=m.onBeforeCompile,key=m.customProgramCacheKey();
            m.onBeforeCompile=(sh,renderer)=>{hairSurface.call(m,sh,renderer);sh.uniforms.uRe=m.userData.recolor;
                sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform vec4 uRe;')
                .replace('#include <map_fragment>','#include <map_fragment>\nif(uRe.w>.5){float l=dot(diffuseColor.rgb,vec3(.3,.55,.15));diffuseColor.rgb=uRe.rgb*(.25+2.2*l);}');};
            m.customProgramCacheKey=()=>key+'-hair-recolor';m.needsUpdate=true;
        }
        function hairTint(){
            const target=hairColor?new THREE.Color(hairColor):null;
            u.uHairOn.value=target?1:0;
            if(target)u.uHairGain.value.set(target.r,target.g,target.b);
            skin.parent.parent.traverse(o=>{
                if(!o.isMesh||o.isSkinnedMesh||!o.material?.userData?.hair)return;
                recolor(o.material);const r=o.material.userData.recolor.value;
                const own=o.material.userData.tone;
                if(target)r.set(target.r,target.g,target.b,1);
                else if(own!==undefined){const c=new THREE.Color(own);r.set(c.r,c.g,c.b,1);}
                else r.w=0;
            });
        }
        let clothColor=null;
        function clothTint(){
            const t=clothColor?new THREE.Color(clothColor):null;
            u.uCloth.value.set(t?t.r:1,t?t.g:1,t?t.b:1,t?1:0);
        }
        // ---------- Одежда: оболочка поверх тела с ровными краями ----------
        // Ткань — копия поверхности тела, чуть раздутая по нормалям. Края кроятся в шейдере
        // по координатам позы привязки, поэтому вырез и рукава ровные при любой сетке,
        // а полнота и рост меняют одежду вместе с телом.
        const sk=skin.skeleton,invBind=skin.bindMatrix.clone().invert();
        const J=n=>{const i=sk.bones.findIndex(b=>b.name===n);return new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert()).applyMatrix4(invBind);};
        const thighJoint=J('thighl');
        const joints={uNeck:J('neck'),uChestJ:J('chest'),uHipsJ:J('hips'),uSh:J('upperarml'),uEl:J('lowerarml'),uWr:J('handl'),uKn:J('shinl'),uAn:J('footl')};
        const REGION=`
uniform vec3 uNeck,uChestJ,uHipsJ,uSh,uEl,uWr,uKn,uAn;uniform float uShrink;
float armT(vec3 p){vec3 a=vec3(abs(p.x),p.y,p.z);vec3 u=uEl-uSh;float t=dot(a-uSh,u)/dot(u,u);
 if(t>1.){vec3 v=uWr-uEl;t=1.+dot(a-uEl,v)/dot(v,v);}return t;}
bool isArm(vec3 p){if(abs(p.x)<uSh.x*.8||armT(p)<=0.||p.y<uHipsJ.y-.05)return false;
 vec3 a=vec3(abs(p.x),p.y,p.z);vec3 u=uWr-uSh;float t=clamp(dot(a-uSh,u)/dot(u,u),0.,1.);
 vec3 u2=uEl-uSh;float t2=clamp(dot(a-uSh,u2)/dot(u2,u2),0.,1.);
 if(a.x<uSh.x+.035&&a.y<uSh.y-.04)return false;return armT(p)>.95||min(length(a-uSh-u*t),length(a-uSh-u2*t2))<.075;}
float legT(vec3 p){if(p.y>uKn.y)return (uHipsJ.y-p.y)/(uHipsJ.y-uKn.y);return 1.+(uKn.y-p.y)/(uKn.y-uAn.y);}
// g: x — вид (1 верх, 2 низ, 3 обувь), y — длина рукава/штанины, z — низ кофты или высота пояса, w — вырез.
bool covers(vec3 p,vec4 g){
 if(g.x<.5)return false;
 if(g.x<1.5){
  if(p.y<uHipsJ.y+.07-g.z*.14-(uShrink>0.?0.:.02)&&!isArm(p))return false;
  if(isArm(p))return armT(p)<g.y-uShrink*4.;
  float front=clamp((p.z-uNeck.z+.01)/.05,0.,1.),ax=abs(p.x);
  float r=length(vec2(p.x,p.z-uNeck.z));
  if(g.w>2.5)return p.y<uNeck.y+.045;
  float cut=uNeck.y-.012,wide=0.;
  if(g.w<.5){cut-=.03*front;wide=.06;}
  else if(g.w<1.5){cut-=front*max(.025,.13*(1.-ax/.075));wide=.075;}
  else{cut-=front*.09*max(0.,1.-pow(ax/.11,2.))+(1.-front)*.03;wide=.11;
   if(g.y<0.){if(p.y<uChestJ.y+.03-uShrink)return true;return ax>.05+uShrink&&ax<.1-uShrink&&p.y<uNeck.y+.09&&r>.072+uShrink;}}
  cut-=uShrink;bool neck=r<.072+uShrink||(front>.3&&ax<wide+uShrink);
  float top=neck?cut:uNeck.y+.09;
  return p.y<top;
 }
 if(g.x<2.5){
  if(isArm(p)||abs(p.x)>.3)return false;
  if(p.y>uHipsJ.y+.07-g.z*.05)return false;
  if(p.y<uHipsJ.y)return legT(p)<g.y-uShrink*4.;
  return true;
 }
 if(abs(p.x)>.3||isArm(p))return false;
 return p.y<uHipsJ.y&&legT(p)>g.y+uShrink*4.;
}`;
        // Самая выступающая точка груди: от неё строим гладкий купол, чтобы ткань не облегала соски.
        const bust={value:new THREE.Vector3()};
        {let best=-Infinity;for(const m of meshes){if(eyes.includes(m))continue;const p=m.geometry.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
            if(x>.035&&x<.15&&y>joints.uChestJ.y-.12&&y<joints.uChestJ.y+.06&&z>best){best=z;bust.value.set(x,y,z);}}}}
        const garmentUniform=()=>({value:new THREE.Vector4(0,0,0,0)});
        const covered={uG0:garmentUniform(),uG1:garmentUniform(),uG2:garmentUniform()};
        // Кожа под одеждой не рисуется: так тело не проступает сквозь ткань на сгибах.
        const prevCompile=material.onBeforeCompile;
        material.onBeforeCompile=sh=>{prevCompile(sh);
            for(const [k,v] of Object.entries(joints))sh.uniforms[k]={value:v};Object.assign(sh.uniforms,covered);sh.uniforms.uShrink={value:.012};
            sh.fragmentShader=sh.fragmentShader.replace('varying vec3 vBind;','varying vec3 vBind;'+REGION+'\nuniform vec4 uG0,uG1,uG2;')
                .replace('#include <map_fragment>','{vec3 q=vBind;vec4 s0=uG0;vec4 s1=uG1;vec4 s2=uG2;\n if(!(vMapUv.x<.5&&vMapUv.y>=.5)&&(vHide>.999||covers(q,s0)||covers(q,s1)||covers(q,s2)))discard;}\n#include <map_fragment>')
                .replace('#include <common>','#include <common>\nvarying float vHide;');
            sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute float aHide;varying float vHide;').replace('#include <begin_vertex>','#include <begin_vertex>\nvHide=aHide;');
        };
        material.customProgramCacheKey=()=>'person-v3';material.needsUpdate=true;
        finishResidentCards(scene);
        const eyeColor=lightResidentFace(scene);
        function fabric(spec,g,offset){
            const m=new THREE.MeshStandardMaterial({color:spec.color,roughness:spec.kind==='jeans'?.95:.85,side:THREE.FrontSide});
            const pat={plain:0,stripes:1,check:2,dots:3,knit:4,denim:5}[spec.pattern||'plain']||0;
            const uu={uG:{value:new THREE.Vector4(...g)},uOff:{value:offset},uPat:{value:pat},uC2:{value:new THREE.Color(spec.color2||'#ffffff')}};
            m.onBeforeCompile=sh=>{
                for(const [k,v] of Object.entries(joints))sh.uniforms[k]={value:v};Object.assign(sh.uniforms,uu);sh.uniforms.uShrink={value:0};sh.uniforms.uBust=bust;
                sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vBind;uniform float uOff;uniform vec3 uChestJ,uBust;attribute vec3 shellN;')
                    .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nif(uOff>.006&&uBust.z>0.){vec2 dn=vec2(abs(position.x)-uBust.x,position.y-uBust.y);float wn=smoothstep(.085,.045,length(dn))*step(0.,position.z-uChestJ.z);objectNormal=normalize(mix(objectNormal,normalize(vec3(sign(position.x)*12.*dn.x,12.*dn.y,1.)),wn));}')
                    .replace('#include <morphtarget_vertex>','#include <morphtarget_vertex>\nvBind=transformed;vec3 sn=length(shellN)>.1?normalize(shellN):normalize(normal);transformed+=sn*uOff;\n if(uOff>.006&&uBust.z>0.){vec2 d=vec2(abs(transformed.x)-uBust.x,transformed.y-uBust.y);float env=uBust.z-.002-6.*dot(d,d)+uOff;\n  float w=smoothstep(.085,.045,length(d))*step(0.,transformed.z-uChestJ.z);transformed.z=mix(transformed.z,env+(transformed.z-sn.z*uOff-position.z),w);}');
                sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\n#define DBGFLAG '+(window.DBG?'false':'true')+'\nvarying vec3 vBind;uniform vec4 uG;uniform float uPat;uniform vec3 uC2;'+REGION)
                    .replace('#include <map_fragment>',`#include <map_fragment>
 if(!covers(vBind,uG)){if(DBGFLAG)discard; else {gl_FragColor=vec4(1.,0.,0.,1.);return;}}
 vec3 p=vBind;float k=0.;
 if(uPat>.5&&uPat<1.5)k=step(.5,fract(p.y*26.));
 else if(uPat<2.5&&uPat>1.5)k=.5*step(.5,fract(p.x*18.+.25))+.5*step(.5,fract(p.y*18.));
 else if(uPat<3.5&&uPat>2.5){vec2 c=fract(vec2(atan(p.x,p.z)*.14*22.,p.y*22.))-.5;k=step(length(c),.2);}
 diffuseColor.rgb=mix(diffuseColor.rgb,uC2,k*.85);
 if(uPat>3.5&&uPat<4.5)diffuseColor.rgb*=.84+.16*smoothstep(.1,.9,abs(sin(atan(p.x,p.z)*.14*700.)));
 if(uPat>4.5)diffuseColor.rgb*=.9+.1*fract(sin(dot(floor(p.xy*900.),vec2(12.9898,78.233)))*43758.5453);
 float hem=0.;`);
            };
            m.customProgramCacheKey=()=>'fabric-v1'+(window.DBG?'d':'');
            return m;
        }
        // Юбка: конус от пояса до колен, привязанный к тазу и бёдрам.
        function skirt(spec,len){
            const hipY=joints.uHipsJ.y,top=hipY+.06,bottom=joints.uKn.y+(joints.uHipsJ.y-joints.uKn.y)*(1-len);
            // Ширина таза по вершинам тела.
            let rx=0,zmin=Infinity,zmax=-Infinity;
            for(const m of bodySurfaces()){const p=m.geometry.attributes.position;for(let i=0;i<p.count;i++){const y=p.getY(i);if(Math.abs(y-(hipY-.03))<.03&&Math.abs(p.getX(i))<.3){rx=Math.max(rx,Math.abs(p.getX(i)));zmin=Math.min(zmin,p.getZ(i));zmax=Math.max(zmax,p.getZ(i));}}}
            const rz=(zmax-zmin)/2,cz=(zmin+zmax)/2;
            const rows=14,cols=48,pos=[],idx=[],ji=[],wt=[];
            const hips=sk.bones.findIndex(b=>b.name==='hips'),tl=sk.bones.findIndex(b=>b.name==='thighl'),tr=sk.bones.findIndex(b=>b.name==='thighr');
            for(let r=0;r<=rows;r++){const t=r/rows,y=top+(bottom-top)*t,f=1+.04+t*spec.flare;
                for(let c=0;c<=cols;c++){const a=Math.PI+c/cols*Math.PI*2,x=Math.sin(a)*(rx+.012)*f,z=cz+Math.cos(a)*(rz+.014)*f;
                    pos.push(x,y,z);const front=Math.cos(a)>-.45?1:.6,tw=Math.min(1,t*1.7)*front,k=(rx+.012)*f*.5,sl=Math.min(1,Math.max(0,(x/k+1)/2)),sm=sl*sl*(3-2*sl);ji.push(hips,tl,tr,0);wt.push(1-tw,tw*sm,tw*(1-sm),0);
                    if(r&&c){const i=r*(cols+1)+c;idx.push(i-cols-2,i-1,i,i-cols-2,i,i-cols-1);}}}
            const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
            g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(ji,4));g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(wt,4));
            g.setIndex(idx);g.computeVertexNormals();
            const m=fabric(spec,[0,0,0,0],0);m.side=THREE.DoubleSide;
            m.onBeforeCompile=(orig=>sh=>{orig(sh);sh.fragmentShader=sh.fragmentShader.replace('if(!covers(vBind,uG))','if(false)');})(m.onBeforeCompile);
            m.customProgramCacheKey=()=>'skirt-v2';
            const mesh=new THREE.SkinnedMesh(g,m);mesh.name='worn-skirt';mesh.frustumCulled=false;mesh.castShadow=true;
            mesh.bind(sk,skin.bindMatrix);return mesh;
        }
        let pack=null,dressGroup=null,dressPieces=[],dressSpec={};
        const originalClothes=meshes.find(m=>{const uv=m.geometry.attributes.uv;return uv.getX(0)>=.5&&uv.getY(0)<.5;});
        function bodySurfaces(){return [skin,...dressPieces.filter(m=>/skin/.test(m.name))];}
        function bindPiece(name,group=dressGroup){
            const rootNode=pack.scene.getObjectByName(name);const out=[];if(!rootNode)return out;
            rootNode.traverse(part=>{if(!part.isMesh)return;
                const mesh=new THREE.SkinnedMesh(part.geometry,material);mesh.name='worn-'+name;mesh.frustumCulled=false;mesh.castShadow=true;
                mesh.bind(sk,skin.bindMatrix);group.add(mesh);transfer(mesh);out.push(mesh);});
            return out;
        }
        // Three of the four GLBs have separate stock footwear in the atlas.
        const originalShoes=meshes.find(m=>{
            const {uv,position}=m.geometry.attributes;
            if(uv.getX(0)<.5||uv.getY(0)<.5)return false;
            for(let i=0;i<position.count;i++)if(position.getY(i)>.4)return false;
            return true;
        });
        function dressVisibility(){
            if(originalClothes)originalClothes.visible=!dressGroup?.children.length;
            if(originalShoes)originalShoes.visible=!dressSpec.mh?.length&&!dressSpec.shoes;
        }
        // ---- Готовая одежда MakeHuman: каждая вещь описана через вершины базового тела MakeHuman. ----
        let baseFit=null;
        async function loadBin(name){
            const response=await fetch(await Assets.need(name));
            if(response.ok===false)throw new Error('Cannot load '+name);
            return response.arrayBuffer();
        }
        // Выкройка и картинки одной вещи общие для всех, кто её носит.
        async function mhGarment(slug){
            const entry=share(garments,slug,async()=>{
                const J=await (await fetch(await Assets.need('mh/'+slug+'.json'))).json(),buf=await loadBin('mh/'+slug+'.bin');let o=0;
                const take=(T,n,b)=>{const a=new T(buf.slice(o,o+n*b));o+=n*b;return a;};
                const refs=take(Uint16Array,J.n*3,2),w=take(Float32Array,J.n*6,4),rv=take(Uint16Array,J.nr,2),uv=take(Float32Array,J.nr*2,4);
                const tris=J.nr<65536?take(Uint16Array,J.nt*3,2):take(Uint32Array,J.nt*3,4),del=take(Uint16Array,J.nd,2);
                if(o!==buf.byteLength||!J.n||!J.nt)throw new Error('Incomplete garment '+slug);
                const tl=new THREE.TextureLoader();
                // Двойники .ktx2 уже перевёрнуты: сжатую картинку видеокарта не переворачивает.
                const picture=async file=>{
                    if(!file)return null;
                    const twin=await compressed('mh/'+file.replace(/\.webp$/,'.ktx2'));
                    if(twin)return twin;
                    const plain=await tl.loadAsync(await Assets.need('mh/'+file));plain.flipY=true;return plain;
                };
                const [tex,nrm]=await Promise.all([picture(J.tex),picture(J.nrm)]);
                if(tex)tex.colorSpace=THREE.SRGBColorSpace;
                return {J,refs,w,rv,uv,tris,del,tex,nrm};
            });
            const garment=await entry.ready;
            return {...garment,own:()=>({...garment,tex:borrow(garments,slug,entry,garment.tex),nrm:borrow(garments,slug,entry,garment.nrm)})};
        }
        // 130–250 мс одним куском на телефоне (22.12): отдаём кадр каждые ~8 мс.
        async function nearestIndex(points,dressPieces){ // ближайшая вершина тела для каждой точки
            const cell=.03,grid=new Map(),pts=[];
            dressPieces.concat([skin]).forEach((m,mi)=>{const q=m.geometry.attributes.position;for(let i=0;i<q.count;i++){
                const k=personCellKey(Math.floor(q.getX(i)/cell),Math.floor(q.getY(i)/cell),Math.floor(q.getZ(i)/cell));
                if(!grid.has(k))grid.set(k,[]);grid.get(k).push(pts.length);pts.push([m,i,q.getX(i),q.getY(i),q.getZ(i)]);}});
            const clock=typeof performance==='object'&&typeof setTimeout==='function'?performance:null;
            const out=[];let slice=clock?clock.now():0;
            for(let j=0;j<points.length;j+=3){
                if(clock&&(j&255)===0&&clock.now()-slice>8){await new Promise(r=>setTimeout(r,0));slice=clock.now();}
                const x=points[j],y=points[j+1],z=points[j+2];let bd=Infinity,bp=null;
                for(let r=0;r<4&&!bp;r++){const cx=Math.floor(x/cell),cy=Math.floor(y/cell),cz=Math.floor(z/cell);
                    for(let a=-1-r;a<=1+r;a++)for(let b=-1-r;b<=1+r;b++)for(let c=-1-r;c<=1+r;c++){const s=grid.get(personCellKey(cx+a,cy+b,cz+c));if(!s)continue;
                        for(const k of s){const P=pts[k],d=(P[2]-x)**2+(P[3]-y)**2+(P[4]-z)**2;if(d<bd){bd=d;bp=P;}}}}
                out.push(bp);}
            return out;
        }
        async function wearMH(slugs,tint,dressGroup,dressPieces){
            if(!baseFit){
                const body=new Float32Array(await loadBin('models/'+id+'-basefit.bin'));
                if(id!=='resident')await shoeAnchors(body,dressPieces.find(m=>m.name==='worn-skinLegs'),loadBin);
                baseFit=body;
            }
            // Fitting clothes takes a while on a tablet. Give the browser a moment between
            // the big steps, so a new resident does not freeze the game for half a second.
            const breathe=()=>typeof setTimeout==='function'?new Promise(r=>setTimeout(r,0)):Promise.resolve();
            await breathe();
            // Which body vertex lies under each point is the same for every resident built
            // from this base body: work it out once and reuse it (the slowest part of
            // dressing a townsperson). Checked against the actual vertex positions.
            const B=baseFit,pieces=dressPieces.concat([skin]);
            const sig=id+'|'+pieces.map(m=>{const a=m.geometry.attributes.position.array;let t=0;for(let n=0;n<a.length;n++)t+=a[n]*(1+n%7);return a.length+':'+t;}).join('|');
            let fit=personFitCache.get(sig);
            if(!fit){
                const found=await nearestIndex(B,dressPieces);
                await breathe();
            // какой вершине базового тела соответствует каждая вершина кожи жителя
            const bodyGrid=(()=>{const cell=.03,g=new Map();for(let i=0;i<13380;i++){const k=personCellKey(Math.floor(B[i*3]/cell),Math.floor(B[i*3+1]/cell),Math.floor(B[i*3+2]/cell));if(!g.has(k))g.set(k,[]);g.get(k).push(i);}
                return (x,y,z)=>{let bd=Infinity,bi=-1;for(let r=0;r<3&&bi<0;r++)for(let a=-1-r;a<=1+r;a++)for(let b=-1-r;b<=1+r;b++)for(let c=-1-r;c<=1+r;c++){const s=g.get(personCellKey(Math.floor(x/cell)+a,Math.floor(y/cell)+b,Math.floor(z/cell)+c));if(!s)continue;for(const i of s){const d=(B[i*3]-x)**2+(B[i*3+1]-y)**2+(B[i*3+2]-z)**2;if(d<bd){bd=d;bi=i;}}}return bi;};})();
                const base=[skin,...dressPieces].map(m=>{const q=m.geometry.attributes.position,a=new Int32Array(q.count);for(let n=0;n<q.count;n++)a[n]=bodyGrid(q.getX(n),q.getY(n),q.getZ(n));return a;});
                fit={near:found.map(p=>p&&[pieces.indexOf(p[0]),p[1]]),base};
                if(personFitCache.size>8)personFitCache.clear();
                personFitCache.set(sig,fit);
            }
            const near=fit.near.map(p=>p&&[pieces[p[0]],p[1]]);
            const hide=new Map();for(const m of [skin,...dressPieces])hide.set(m,new Float32Array(m.geometry.attributes.position.count));
            const bodyBase=new Map();[skin,...dressPieces].forEach((m,n)=>bodyBase.set(m,fit.base[n]));
            await breathe();
            for(const slug of slugs){
                const hooded=slug==='winter_parka'||slug==='rain_jacket';
                const source=Object.prototype.hasOwnProperty.call(patterns,slug)?patterns[slug]:winter[slug]||slug;
                const G=await mhGarment(source),{J,refs,w,rv,uv,tris,del}=G,n=J.n;
                await breathe();
                const sc=['x','y','z'].map((ax,k)=>{const s=J.scale[ax];return s?Math.abs(B[s[0]*3+k]-B[s[1]*3+k])/s[2]:.1;});
                const P=new Float32Array(n*3),SI=new Uint16Array(n*4),SW=new Float32Array(n*4);
                const morphSrc=names.flatMap((nm,t)=>[t*2,t*2+1]),M=morphSrc.map(()=>new Float32Array(n*3));
                const hideSet=new Set(del);
                for(let i=0;i<n;i++){
                    const acc=new Map();
                    for(let k=0;k<3;k++){const r=refs[i*3+k],wk=w[i*6+k];if(!wk)continue;
                        for(let c=0;c<3;c++)P[i*3+c]+=wk*B[r*3+c];
                        const nb=near[r];if(!nb)continue;const g=nb[0].geometry,si=g.attributes.skinIndex,sw=g.attributes.skinWeight;
                        for(let q=0;q<4;q++){const bone=si.getComponent(nb[1],q),bw=sw.getComponent(nb[1],q)*wk;if(bw>0)acc.set(bone,(acc.get(bone)||0)+bw);}
                        const src=g.morphAttributes.position;for(let t=0;t<M.length;t++){const a=src[t].array,o=nb[1]*3;M[t][i*3]+=wk*a[o];M[t][i*3+1]+=wk*a[o+1];M[t][i*3+2]+=wk*a[o+2];}
                    }
                    for(let c=0;c<3;c++)P[i*3+c]+=w[i*6+3+c]*sc[c];
                    const top=[...acc.entries()].sort((a,b)=>b[1]-a[1]).slice(0,4),tot=top.reduce((s,e)=>s+e[1],0)||1;
                    // A few loose tassels reference helper points outside the
                    // nearest-body grid. Never let a zero weight collapse them.
                    if(!top.length){
                        SI[i*4]=sk.bones.findIndex(b=>b.name===(P[i*3+1]>joints.uNeck.y?'head':'hips'));
                        SW[i*4]=1;
                    }
                    top.forEach((e,q)=>{SI[i*4+q]=e[0];SW[i*4+q]=e[1]/tot;});
                }
                // Fit the unsplit mesh so both sides of each UV seam match.
                // На бретелях оставляем запас на подъём руки при плавании.
                const boots=slugs.find(s=>/boots/.test(s));
                const lowWaist=slug==='toigo_basic_tucked_t-shirt'&&slugs.some(s=>
                    /cargo_pants|jeans_shorts|swim|female_trousers|tight_jeans|tiered_mini_skirt|male_trousers/.test(s));
                const trouser=/jeans|pants|trouser|casualsuit|worksuit|sportsuit|farm_suit/.test(slug)&&!skirted(slug);
                const sports=slug==='sport_shirt'||slug==='beach_shirt';
                const underCoat=(trouser||slug.includes('trunks'))&&slugs.some(s=>/winter_parka|rain_jacket|garage_shirt|doctor_shirt|sleep_shirt|chef_shirt|sport_shirt|beach_shirt/.test(s));
                const uniform=/^(garage|doctor|sleep|chef)_shirt$/.test(slug);
                const outer=sports||uniform||hooded||/sweater|hooded_sweat|_untucked|parka|polo_shirt|v_neck_top|sleeveless_shirt|long-sleeve_top|peasant_blouse|ladies_tank|tank_top_01/.test(slug);
                const sleeves=/t-shirt|casualsuit|sportsuit/.test(source);
                const halter=slug==='toigo_halter_dress_knee_length';
                const hem=skirted(slug),shoe=footwear(slug),head=/hat|cap|glass/.test(slug);
                const knee=joints.uKn,ankle=joints.uAn,hip=thighJoint;
                if(hem)drape(P,SI,SW,sk,hip,knee,slug.includes('skirt')&&!slug.includes('dress'));
                if(/hat|cap/.test(slug)){
                    // Leave room for the existing hairstyle. Grow the crown
                    // from the brow, keeping the ear flaps at their anchors.
                    let tip=-Infinity;
                    if(slug==='winter_cap')for(let i=1;i<P.length;i+=3)tip=Math.max(tip,P[i]);
                    const male=id==='mark'||id==='ilya',brow=joints.uNeck.y+.085;
                    for(let i=0;i<P.length;i+=3){
                        const crown=smooth(P[i+1],brow-.06,brow+.07);
                        if(slug==='winter_cap'){
                            P[i+1]-=.88*Math.max(0,P[i+1]-tip+.021);
                            // Tuck the drawstrings inside the stand collar.
                            const tuck=1-smooth(P[i+1],brow-.09,brow-.025);
                            P[i]*=1-.72*tuck;P[i+2]-=.11*tuck;
                        }
                        if(slug==='chef_cap'){
                            const band=smooth(P[i+1],brow+.07,brow+.145);
                            P[i+1]+=.066*band+.012;
                            P[i]*=1.095+.12*band;
                            P[i+2]-=.92*Math.max(0,P[i+2]-(male?.154:.122));
                            if(male)P[i+2]+=.017*smooth(P[i+2],.03,.125);
                        }
                        P[i]*=1+crown*(male?.22:.10);
                        P[i+1]+=crown*(male?.032:.014);
                        P[i+2]+=crown*((P[i+2]-.06)*(id==='mark'?.43:male?.25:.10)-(id==='mark'?.009:0));
                    }
                }
                if(!head){
                    const shell=new THREE.BufferGeometry();
                    shell.setAttribute('position',new THREE.BufferAttribute(P,3));
                    shell.setIndex(new THREE.BufferAttribute(tris.map(v=>rv[v]),1));
                    shell.computeVertexNormals();
                    const normal=shell.attributes.normal.array;
                    for(let i=0;i<P.length;i+=3){
                        const strap=THREE.MathUtils.smoothstep(P[i+1],joints.uSh.y-.08,joints.uSh.y+.025);
                        const x=P[i],y=P[i+1],z=P[i+2];
                        const leg=hip.y-knee.y;
                        const around=(a,width)=>Math.exp(-(((y-a)/width)**2));
                        let offset=shoe ? .0015 : hem ? .004 : .0025;
                        if(halter)offset+=.012*strap*smooth(Math.abs(x),.045,.09);
                        // Knee creases and gathered cuffs, in bind space so
                        // they travel with the pattern and match across UVs.
                        if(!shoe&&!hem&&y<hip.y){
                            const flex=around(knee.y,.22*leg)+around(ankle.y+.06,.14*leg);
                            offset+=.003*flex*Math.sin(44*(y-knee.y)/leg+z*22+Math.abs(x)*19);
                        }
                        if(hooded){
                            const band=Math.cos(2*Math.PI*(y*11+.16*Math.sin(x*12)));
                            const collar=smooth(y,joints.uSh.y-.06,joints.uNeck.y-.03);
                            offset=(slug==='rain_jacket'?.004:.009+.004*band)*(1-collar)+.003*collar;
                        }
                        if(slug==='winter_trousers')offset+=.007*smooth(y,ankle.y+.09,knee.y);
                        if(slug==='winter_boots')offset+=.005*smooth(y,.04,.16);
                        // Keep the pullover outside the belt and tuck in
                        // the tails of fitted shirts beneath it.
                        const waist=around(hip.y+.035,.14)*(1-smooth(Math.abs(x),.21,.28));
                        if(underCoat){
                            const belt=smooth(y,hip.y-.13,hip.y+.005);
                            P[i]-=belt*.14*x;
                            P[i+2]-=belt*.105*(z-.025);
                        }
                        if(outer){
                            if(hooded){
                                const lower=1-smooth(y,hip.y-.04,hip.y+.17);
                                P[i]-=lower*.14*x;
                                P[i+2]-=lower*.085*(z-.025);
                            }else if(uniform){
                                // Залишаємо місце для долонь біля стегон.
                                P[i]-=waist*.06*x;
                                P[i+2]+=waist*.06*(z-.025);
                            }else{
                                P[i]+=waist*.14*x;
                                P[i+2]+=waist*.24*(z-.025);
                            }
                            // Stop cuffs at the wrist, even on shorter arms.
                            if(hooded||uniform||slug==='elvs_hooded_sweat_jacket1'){
                                const end=smooth(Math.abs(x),joints.uEl.x,joints.uWr.x);
                                P[i]+=(joints.uEl.x*Math.sign(x)-x)*end*.26;
                                P[i+1]+=(joints.uEl.y-y)*end*.26;
                                P[i+2]+=(joints.uEl.z-z)*end*.26;
                            }
                        }else if(/crude_t-shirt|tucked_t-shirt/.test(slug)){
                            P[i]-=waist*.065*x;P[i+2]-=waist*.075*(z-.025);
                            if(lowWaist)P[i+1]-=.064*waist;
                        }
                        if(uniform){
                            const hem=1-smooth(y,hip.y-.005,hip.y+.16);
                            P[i+1]-=(slug==='doctor_shirt'?.012:0)*hem;
                            offset+=.005;
                        }
                        if(sports){
                            P[i+1]-=(slug==='beach_shirt'?.088:.043)*waist;
                            offset+=.004;
                        }
                        if(sleeves){
                            const sleeve=smooth(Math.abs(x),.14,.22)*smooth(y,hip.y+.16,hip.y+.25);
                            offset+=.006*sleeve;
                        }
                        for(let k=i;k<i+3;k++)P[k]+=offset*normal[k];
                        // Tuck trouser legs inside high boots. Use the shin
                        // axis, not the origin between the two legs.
                        if(boots&&trouser&&y<knee.y+.04){
                            const high=/winter|knee|rain/.test(boots)||slug==='farm_suit';
                            const shaft=ankle.y+(knee.y-ankle.y)*(high?.66:.34);
                            const tuck=1-smooth(y,shaft-.068,shaft+.058);
                            const t=Math.max(0,(y-ankle.y)/(knee.y-ankle.y));
                            const cx=Math.sign(x)*(ankle.x+(knee.x-ankle.x)*t);
                            const cz=ankle.z+(knee.z-ankle.z)*t;
                            P[i]+=(cx-P[i])*.55*tuck;
                            P[i+2]+=(cz-P[i+2])*.58*tuck;
                        }
                        // Transfer some strap weight to the clavicle for swimming.
                        if(!halter)continue;
                        const lift=THREE.MathUtils.smoothstep(P[i+1],joints.uSh.y-.007,joints.uSh.y+.098);
                        if(lift===0)continue;
                        const side=P[i]>0?'l':'r';
                        let arm=-1,clavicle=-1;
                        for(let j=i/3*4;j<i/3*4+4;j++){
                            const name=sk.bones[SI[j]].name;
                            if(name==='upperarm'+side)arm=j;
                            if(name==='shoulder'+side)clavicle=j;
                        }
                        if(arm>=0&&clavicle>=0){
                            const shift=SW[arm]*.56*lift*THREE.MathUtils.smoothstep(Math.abs(P[i]),.03,.068);
                            SW[arm]-=shift;
                            SW[clavicle]+=shift;
                        }
                    }
                }
                if(hooded)fitHood(G,P,SI,SW,sk,joints,slug==='winter_parka');
                if(/crude_t-shirt|female_casualsuit0[12]|female_sportsuit01|male_casualsuit0[46]/.test(source))
                    finishSleeves(G,P,SI,SW,sk,joints);
                if(slug==='shoes01'&&slugs.some(s=>!skirted(s)&&!/short/.test(s)&&/jeans|trouser|pants|female_casualsuit01|^male_casualsuit|worksuit/.test(s)))
                    tuckSocks(P);
                // разворачиваем по вершинам с разной развёрткой
                const nr=J.nr,g=new THREE.BufferGeometry(),pos=new Float32Array(nr*3),si=new Uint16Array(nr*4),sw=new Float32Array(nr*4),mt=M.map(()=>new Float32Array(nr*3));
                for(let v=0;v<nr;v++){const i=rv[v];pos.set(P.subarray(i*3,i*3+3),v*3);si.set(SI.subarray(i*4,i*4+4),v*4);sw.set(SW.subarray(i*4,i*4+4),v*4);for(let t=0;t<M.length;t++)mt[t].set(M[t].subarray(i*3,i*3+3),v*3);}
                g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
                // Выкройка для рисунка ткани: те же данные, пока freeze не сложит формы в position.
                g.setAttribute('cutAt',g.attributes.position);
                g.setAttribute('skinIndex',new THREE.BufferAttribute(si,4));g.setAttribute('skinWeight',new THREE.BufferAttribute(sw,4));
                g.setIndex(new THREE.BufferAttribute(tris,1));g.computeVertexNormals();
                g.morphAttributes.position=mt.map((a,t)=>{const b=new THREE.BufferAttribute(a,3);b.name=names[t>>1]+(t%2?'+':'-');return b;});g.morphTargetsRelative=true;
                const mat=finishFabric(slug,G.own(),tint,hip.y,joints.uNeck);
                const mesh=new THREE.SkinnedMesh(g,mat);mesh.name='worn-mh';mesh.userData.garment=slug;mesh.frustumCulled=false;mesh.castShadow=true;
                if(hem||hooded||slug==='winter_trousers'||uniform||/^(garage|doctor|sport|sleep)_pants$/.test(slug)||(G.tex&&/casualsuit|farm_suit|party_suit/.test(slug)))
                    handContact(mesh,bones,hip.y,hem);
                mesh.bind(sk,skin.bindMatrix);dressGroup.add(mesh);mesh.updateMorphTargets();worn.push(mesh);
                let minY=Infinity,maxY=-Infinity;
                for(let i=1;i<P.length;i+=3){
                    minY=Math.min(minY,P[i]);
                    maxY=Math.max(maxY,P[i]);
                }
                if(slug.includes('skirt')&&!slug.includes('dress')&&minY>knee.y-.42*(hip.y-knee.y))
                    lapFold(mesh,bones,hip,knee,minY);
                if(head||minY>joints.uNeck.y-.02)continue; // очки и шляпы кожу не прячут
                // The MakeHuman deletion mask assumes a straight leg. End it
                // *inside* the hem so a bent knee never has a jagged cutout.
                const hemLine=hem?Math.min(hip.y-.04,minY+.072):-Infinity;
                // Keep the hip covered when a palm presses the side seam inward.
                // Stay below the waistband and clear of hands in the bind pose.
                const tucked=slug==='toigo_tiered_mini_skirt'&&slugs.includes('toigo_basic_tucked_t-shirt');
                const waistLine=tucked?hip.y+.11:slug.includes('skirt')&&!slug.includes('dress')
                    ?Math.min(hip.y+.075,maxY-.045):-Infinity;
                for(const [m,a] of bodyBase){
                    const h=hide.get(m),p=m.geometry.attributes.position;
                    for(let i=0;i<a.length;i++)if(p.getY(i)>hemLine&&(
                        hideSet.has(a[i])||(p.getY(i)<waistLine&&Math.abs(p.getX(i))<.235))){
                        if(uniform&&Math.abs(p.getX(i))>joints.uWr.x-.01)continue;
                        h[i]=1;
                    }
                }
                await breathe();
                // Кожа прямо под тканью прячется: луч из кожи по нормали упирается в ткань.
                {const cell=.04,tg=new Map(),T=tris,nt=T.length/3;
                 for(let t=0;t<nt;t++){let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
                  for(let k=0;k<3;k++){const v=T[t*3+k];x0=Math.min(x0,pos[v*3]);x1=Math.max(x1,pos[v*3]);y0=Math.min(y0,pos[v*3+1]);y1=Math.max(y1,pos[v*3+1]);z0=Math.min(z0,pos[v*3+2]);z1=Math.max(z1,pos[v*3+2]);}
                  for(let X=Math.floor(x0/cell);X<=Math.floor(x1/cell);X++)for(let Y=Math.floor(y0/cell);Y<=Math.floor(y1/cell);Y++)for(let Z=Math.floor(z0/cell);Z<=Math.floor(z1/cell);Z++){const k=personCellKey(X,Y,Z);if(!tg.has(k))tg.set(k,[]);tg.get(k).push(t);}}
                 const hit=(ox,oy,oz,dx,dy,dz,t)=>{const a=T[t*3]*3,b=T[t*3+1]*3,c=T[t*3+2]*3;
                  const e1x=pos[b]-pos[a],e1y=pos[b+1]-pos[a+1],e1z=pos[b+2]-pos[a+2],e2x=pos[c]-pos[a],e2y=pos[c+1]-pos[a+1],e2z=pos[c+2]-pos[a+2];
                  const px=dy*e2z-dz*e2y,py=dz*e2x-dx*e2z,pz=dx*e2y-dy*e2x,det=e1x*px+e1y*py+e1z*pz;if(Math.abs(det)<1e-12)return Infinity;
                  const inv=1/det,sx=ox-pos[a],sy=oy-pos[a+1],sz=oz-pos[a+2],u=(sx*px+sy*py+sz*pz)*inv;if(u<-.02||u>1.02)return Infinity;
                  const qx=sy*e1z-sz*e1y,qy=sz*e1x-sx*e1z,qz=sx*e1y-sy*e1x,v=(dx*qx+dy*qy+dz*qz)*inv;if(v<-.02||u+v>1.04)return Infinity;
                  return (e2x*qx+e2y*qy+e2z*qz)*inv;};
                 for(const m of hide.keys()){const q=m.geometry.attributes.position,nn=m.geometry.attributes.normal,h=hide.get(m);
                  for(let i=0;i<q.count;i++){if(h[i]||q.getY(i)<=hemLine)continue;const x=q.getX(i),y=q.getY(i),z=q.getZ(i),nx=nn.getX(i),ny=nn.getY(i),nz=nn.getZ(i);
                   // У выреза платья луч из открытой ключицы может зацепить
                   // край бретели. Здесь прячем только кожу вплотную к ткани.
                   const reach=halter&&y>joints.uSh.y-.05&&Math.abs(x)<.08&&z>0 ? .01 : .07;
                   const seen=new Set();let ok=false;
                   for(let s2=-1;s2<=1&&!ok;s2+=2)for(let st=0;st<=2&&!ok;st++){const px=x+nx*s2*st*.03,py=y+ny*s2*st*.03,pz=z+nz*s2*st*.03,l=tg.get(personCellKey(Math.floor(px/cell),Math.floor(py/cell),Math.floor(pz/cell)));if(!l)continue;
                    for(const t of l){if(seen.has(t))continue;seen.add(t);const d=hit(x,y,z,nx,ny,nz,t);if(d>-.03&&d<reach){ok=true;break;}}}
                   if(uniform&&Math.abs(x)>joints.uWr.x-.01)continue;
                   if(ok&&!(hooded&&y>joints.uSh.y-.07&&Math.abs(x)<.115&&z>.02))h[i]=1;}}}
            }
            return hide;
        }
        function clearHide(){for(const m of [skin,...dressPieces])if(m.geometry.attributes.aHide)m.geometry.deleteAttribute('aHide');}
        function release(group){
            if(!group)return;
            for(const m of group.children){
                if(m.material!==material){
                    if(m.name==='worn-mh'){m.material.map?.dispose();m.material.normalMap?.dispose();}
                    m.material.dispose();
                }
                if(m.name!=='worn-fabric')m.geometry.dispose();
            }
            group.removeFromParent();group.clear();
            worn=worn.filter(m=>m.parent);
        }
        // Keep the previous complete outfit on screen until all assets and
        // masks are ready. Only one fit may commit at a time.
        let pending=Promise.resolve(),disposed=false;
        function dress(spec){
            const next=JSON.parse(JSON.stringify(spec||{}));
            const ready=pending.then(()=>changeDress(next));
            pending=ready.catch(()=>{});
            return ready;
        }
        async function changeDress(spec){
            if(disposed)return;
            const any=['top','bottom','dress','shoes'].some(k=>spec[k]);
            const mh=spec.mh?.length;
            // Зміна кольору зберігає прив’язку до кісток, маски й буфери GPU.
            if(mh&&dressSpec.mh?.length===mh&&spec.mh.every((s,i)=>s===dressSpec.mh[i]&&
                (Object.prototype.hasOwnProperty.call(patterns,s)||spec.tint?.[s]===dressSpec.tint?.[s]))){
                for(const m of dressGroup.children){
                    const key=m.userData.garment;
                    if(Object.prototype.hasOwnProperty.call(patterns,key))m.material.color.set(spec.tint?.[key]||'#ffffff');
                }
                dressSpec=spec;
                return;
            }
            if((any||mh)&&!pack){
                // Сетки из набора каждый копирует себе, сам набор один на всех.
                pack=await share(packs,id,async()=>{
                    await Assets.need('models/'+id+'-wardrobe.glb');
                    const parts=await loader.loadAsync('models/'+id+'-wardrobe.glb');
                    // Из набора берём только сетки, картинки в нём не нужны.
                    parts.scene.traverse(m=>{if(m.material?.map){THREE.GLTFLoader.forgetImage(m.material.map);m.material.map=null;}});
                    return parts;
                }).ready;
            }
            const next=new THREE.Group(),pieces=[];
            let hide;
            if(mh){
                try{
                    await personBreathe();
                    pieces.push(...bindPiece('skinTop',next));await personBreathe();
                    pieces.push(...bindPiece('skinLegs',next));
                    hide=await wearMH(completeOutfit(spec.mh),spec.tint,next,pieces);
                }catch(error){release(next);throw error;}
            }
            if(disposed){release(next);return;}
            clearHide();release(dressGroup);
            const cover=spec.mh?.find(s=>/hat|cap/.test(s));
            const flaps=cover==='winter_cap'||cover==='mindfront_sherpa_hat';
            hatEdge=cover?{y:joints.uNeck.y+(flaps?.13:cover==='garage_cap'?.215:.24),flaps}:null;wear?.brim(hatEdge?.y,hatEdge?.flaps);
            dressSpec=spec;dressPieces=pieces;dressGroup=next;skin.parent.add(next);
            for(const k of ['uG0','uG1','uG2'])covered[k].value.set(0,0,0,0);
            if(mh){
                for(const [m,h] of hide)m.geometry.setAttribute('aHide',new THREE.BufferAttribute(h,1));
                for(const nm of names)setShape(nm,state[nm]||0);
                dressVisibility();return;
            }
            if(!any){dressVisibility();return;}
            const top=spec.dress||spec.top,bottom=spec.dress?null:spec.bottom;
            dressPieces.push(...bindPiece(top?'skinTop':'stockTop'));
            dressPieces.push(...bindPiece(bottom||spec.dress||(spec.shoes&&!spec.bottom&&false)?'skinLegs':'stockLegs'));
            const surfaces=bodySurfaces();
            // Общие нормали на швах между кусками тела, чтобы ткань не расходилась щелями.
            const key=(p,i)=>Math.round(p.getX(i)*2e3)+','+Math.round(p.getY(i)*2e3)+','+Math.round(p.getZ(i)*2e3);
            const acc=new Map();
            for(const m of surfaces){const p=m.geometry.attributes.position,n=m.geometry.attributes.normal;for(let i=0;i<p.count;i++){const k=key(p,i);const a=acc.get(k)||[0,0,0];a[0]+=n.getX(i);a[1]+=n.getY(i);a[2]+=n.getZ(i);acc.set(k,a);}}
            for(const m of surfaces){const p=m.geometry.attributes.position,arr=new Float32Array(p.count*3);for(let i=0;i<p.count;i++){const a=acc.get(key(p,i));arr.set(a,i*3);}m.geometry.setAttribute('shellN',new THREE.BufferAttribute(arr,3));}
            const add=(s,g,off,slot)=>{
                covered[slot].value.set(...g);
                for(const src of surfaces){
                    const mesh=new THREE.SkinnedMesh(src.geometry,fabric(s,g,off));mesh.name='worn-fabric';mesh.frustumCulled=false;mesh.castShadow=true;
                    mesh.bind(sk,skin.bindMatrix);dressGroup.add(mesh);worn.push(mesh);
                }
            };
            const TOP={tee:[.42,0,0],tank:[-1,0,2],longsleeve:[1.92,0,0],sweater:[1.95,.25,3],crop:[.42,-.55,1],polo:[.38,0,1]};
            const BOT={jeans:[1.96,0],trousers:[1.97,.2],shorts:[.38,0],leggings:[1.96,0]};
            if(top){const d=TOP[top.kind]||TOP.tee;add(top,[1,d[0],d[1],d[2]],top.kind==='sweater'?.011:.0065,'uG0');}
            if(spec.dress){add(spec.dress,[2,.05,0,0],.004,'uG1');const s=skirt({...spec.dress,flare:spec.dress.kind==='maxi'?.45:.32},spec.dress.kind==='maxi'?1.75:spec.dress.kind==='mini'?.55:1.05);dressGroup.add(s);transfer(s);}
            if(bottom){
                if(bottom.kind==='skirt'||bottom.kind==='miniskirt'){add(bottom,[2,.05,0,0],.004,'uG1');const s=skirt({...bottom,flare:.3},bottom.kind==='miniskirt'?.5:1.0);dressGroup.add(s);transfer(s);}
                else{const d=BOT[bottom.kind]||BOT.jeans;add(bottom,[2,d[0],d[1],0],bottom.kind==='leggings'?.003:bottom.kind==='trousers'?.012:bottom.kind==='jeans'?.008:.0055,'uG1');}
            }
            if(spec.shoes){add(spec.shoes,[3,spec.shoes.kind==='boots'?1.4:1.86,0,0],.009,'uG2');}
            for(const [k,v] of Object.entries(state))setShape(k,v);
            dressVisibility();
        }
        const expression=typeof residentExpressions==='function'?residentExpressions(scene,skin):null;
        function dispose(){
            // wardrobeRequest: причёска, которая ещё грузится, уже никому не нужна.
            disposed=true;wardrobeRequest++;release(dressGroup);wear?.dispose();outfit?.dispose();
            mixer.stopAllAction();mixer.uncacheRoot(scene);
            expression?.dispose();
            // These are the editor's own cloned surfaces. Wardrobe textures
            // and cached accessory packs can be shared with the next person.
            const resources=new Set([material]);
            if(mobileAtlas)resources.add(mobileAtlas);
            for(const m of meshes){
                resources.add(m.geometry);resources.add(m.skeleton);resources.add(m.material);
            }
            for(const resource of resources)resource.dispose();
        }
        const person={id,root,holder,scene,mixer,clips,bones,meshes,skin,natural,material,names,expression,dress,dispose,freeze,get outfit(){return dressSpec;},
            set(name,v){
                state[name]=v;
                if(name==='smile'||name==='browLift')expression?.set(name,v);
                else {setShape(name,v);expression?.refit();}
            },
            get(name){return state[name]||0;},
            height(h){holder.scale.setScalar(h/natural);},
            eyeColor,
            skinTone(hex){
                const t=new THREE.Color(hex),lum=c=>.3*c.r+.55*c.g+.15*c.b;
                // Самые светлые тона на солнце становились меловыми: оставляем им теплоту.
                const pale=THREE.MathUtils.smoothstep(lum(t),.45,.75);
                t.r*=1-.10*pale;t.g*=1-.17*pale;t.b*=1-.22*pale;
                u.uSkinGain.value.set(t.r/skinAvg.r,t.g/skinAvg.g,t.b/skinAvg.b);
                u.uSkinAvg.value.set(skinAvg.r,skinAvg.g,skinAvg.b);
                u.uSkinLift.value=THREE.MathUtils.smoothstep(lum(t)/lum(skinAvg),1.5,3);
            },
            resetSkin(){u.uSkinGain.value.set(1,1,1);u.uSkinLift.value=0;},
            hair(hex){hairColor=hex;hairTint();},
            cloth(hex){clothColor=hex;clothTint();},
            makeup(m){
                const c=hex=>new THREE.Color(hex);
                if(m.lip!==undefined){const k=c(m.lipColor||'#b03050');u.uLip.value.set(k.r,k.g,k.b,m.lip);}
                if(m.blush!==undefined){const k=c(m.blushColor||'#e07b7b');u.uBlush.value.set(k.r,k.g,k.b,m.blush);}
                if(m.shadow!==undefined){const k=c(m.shadowColor||'#8a5a9a');u.uShadow.value.set(k.r,k.g,k.b,m.shadow);}
                if(m.liner!==undefined)u.uLiner.value=m.liner;
            },
            wardrobe:setWardrobe,get look(){return {...look};},
            marks:{eyeL,eyeR,mouth}
        };
        return person;
    }
    return {create};
})();
