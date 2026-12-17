'use strict';
// У Эмилии ткань, кожа и радужка хранятся в отдельных материалах GLB.
// Управление одинаково в редакторе, игре и у сетевых копий героя.
const ElinaLook=(()=>{
    const clamp=v=>Math.max(0,Math.min(1,v));
    // Высота исходной модели с бантом в первой позе Idle, в метрах.
    // Смена одежды не меняет длину рук и ног, уровень глаз и точки хвата.
    const referenceHeight=1.19546;
    // Цвет из палитры заменяет исходный тон, сохраняя локальные оттенки.
    const green=.975,blue=1.093;
    const skinTone=(r,b)=>['skin',`base*elinaColor.rgb/vec3(${r},${.558*green},${b*blue})`];
    const fields={
        'Complexion':skinTone(.936,.35),
        'Rumi legs':skinTone(.956,.347),
        'Porcelain':skinTone(.956,.347),
        'Honey silk':['hairColor','elinaColor.rgb*lum*3.1'],
        'Fine hair':['hairColor','elinaColor.rgb*lum*3.1'],
        'Blue hazel':['eyeColor','elinaColor.rgb*lum*7.8'],
        'Embroidered satin':['cloth','elinaColor.rgb*lum*1.55'],
        'Smocked satin':['cloth','elinaColor.rgb*lum*1.55'],
        'Sugar glass':['trim','elinaColor.rgb*lum*4.0']
    };
    // Один раз в позе привязки. Оттенки остаются на тех же вершинах при
    // улыбке и движении суставов, включая швы развёртки и сетевые копии.
    const shadedSkin=new WeakSet();
    function shadeSkin(mesh){
        const {position:p,color}=mesh.geometry.attributes;
        if(!color||shadedSkin.has(color))return;
        const face=mesh.material.name==='Complexion',arms=mesh.material.name==='Porcelain';
        const smooth=THREE.MathUtils.smoothstep;
        const bell=(d,r)=>Math.exp(-((d/r)**2));
        for(let i=0;i<p.count;i++){
            const x=Math.abs(p.getX(i))*1000,y=p.getY(i)*1000,z=p.getZ(i)*1000;
            let warm=0,light=1,cool=0;
            if(face){
                const front=smooth(z,32,70);
                const cheek=front*bell(x-35,20)*bell(y-1020,15);
                const ear=smooth(x,73,84)*bell(y-1028,34);
                const nose=front*bell(x,13)*bell(y-1025,9);
                const lips=front*bell(x,19)*bell(y-994,8);
                warm=.5*cheek+.88*ear+.57*nose+.76*lips;
                cool=front*(bell(x-31,20)*bell(y-1041,7)+.52*bell(y-974,15));
                // Подчеркнуть переход от нижнего века к скуле и смягчить
                // уже запечённую тень в глазнице. Под подбородком свет гаснет.
                const socket=front*bell(x-28,22)*bell(y-1053,16);
                const neck=bell(y-948,27)*(1-smooth(z,27,56));
                light+=.15*socket+.045*cheek+.085*lips-.23*neck;
            }else if(arms){
                if(x<124)continue; // чулки заканчиваются на 118 мм, плечо начинается с 127 мм
                const elbow=bell(y-704,39),wrist=bell(y-562,19);
                // Плоскость ладони в позе привязки проходит через запястье.
                const palm=(1-smooth(y,524,568))*(1-smooth(.78*(x-330)+.625*(y-560),-9,4));
                warm=.54*elbow+.23*wrist+.21*(1-smooth(y,519,569))+.16*palm;
                cool=bell(y-624,61);
                light+=.125*palm-.065*elbow*(1-smooth(z,-15,15));
            }else{
                const knee=bell(y-303,39),shin=bell(y-211,72)*smooth(z,5,45);
                warm=knee*(.36+.44*smooth(z,-10,42))+.32*bell(y-139,21);
                cool=.85*shin;
                light+=.046*shin-.12*knee*(1-smooth(z,-37,8))-.07*(1-smooth(x,15,53));
            }
            color.setXYZ(i,color.getX(i)*light*(1+.048*warm-.025*cool),
                color.getY(i)*light*(green-.132*warm),
                color.getZ(i)*light*(blue-.038*warm+.07*cool));
        }
        color.needsUpdate=true;
        shadedSkin.add(color);
    }
    function tint(mesh,field,expression){
        const m=mesh.material=mesh.material.clone();
        const color=new THREE.Vector4(1,1,1,0);
        const arm=m.name==='Porcelain';
        // У материала Porcelain есть ещё ресницы и чулки. Окрашиваем только руки.
        if(arm&&mesh.morphTargetDictionary)return null;
        if(arm&&typeof shadeResidentHands==='function')shadeResidentHands(mesh);
        const iris=m.name==='Blue hazel';
        if(field==='skin'){
            shadeSkin(mesh);
            m.roughness=arm ? .71 : .67;
        }
        if(field==='hairColor')m.roughness=.72;
        const mask=iris?'(1.-smoothstep(.165,.193,length(vMapUv-.5)))*smoothstep(.065,.097,length(vMapUv-.5))':
            arm?'step(.124,abs(elinaX))':field==='cloth'?'(1.-.76*smoothstep(.64,.92,lum))':'1.';
        m.customProgramCacheKey=()=>'elina-v4-'+m.name;
        m.onBeforeCompile=sh=>{
            sh.uniforms.elinaColor={value:color};
            if(m.name==='Complexion'){
                // Лоб, переносица и нижняя губа отражают свет чуть уже,
                // чем щёки. Маска следует координатам исходного портрета.
                sh.fragmentShader=sh.fragmentShader.replace('#include <roughnessmap_fragment>',`
                    #include <roughnessmap_fragment>
                    vec2 p=vec2(abs(vMapUv.x-.5),vMapUv.y);
                    float bridge=(1.-smoothstep(.024,.165,p.x))*(1.-smoothstep(.5,.62,p.y));
                    vec2 lip=(p-vec2(0.,.704))*vec2(8.4,22.);
                    float lipMask=max(0.,1.-dot(lip,lip));
                    roughnessFactor-=.095*bridge+.155*lipMask;
                    // На тёмных тонах сохраняем более светлую середину губы.
                    float depth=elinaColor.a*(1.-smoothstep(.08,.62,elinaColor.r));
                    diffuseColor.rgb*=1.+vec3(.28,.24,.49)*lipMask*depth;
                `);
            }
            if(field==='skin'){
                // Мягкий переход в тень берёт цвет только из рассеянного
                // света сцены. В темноте он гаснет вместе с освещением.
                sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',`
                    float skinLight=dot(reflectedLight.directDiffuse,vec3(.30,.59,.11))
                        /max(.01,dot(diffuseColor.rgb,vec3(.30,.59,.11)));
                    float wrap=(1.-smoothstep(0.,.48,skinLight))*${mask};
                    // Match the adult palette's indirect bounce at the lower
                    // end of the editor scale, retaining the baked occlusion.
                    float darkTone=elinaColor.a*(1.-smoothstep(.045,.27,dot(elinaColor.rgb,vec3(.30,.55,.15))));
                    outgoingLight+=reflectedLight.indirectDiffuse*(vec3(.28,.175,.125)*wrap+
                        vec3(.55,.54,.50)*darkTone*${mask});
                    #include <opaque_fragment>
                `);
            }
            // One soft catchlight in each cornea, anchored to the eye normal.
            // Leave the underlying atlas and custom eye colour untouched.
            if(iris)sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',`
                float pixel=length(fwidth(vMapUv));
                float irisMask=1.-smoothstep(.17,.215,length(vMapUv-.5));
                float room=dot(outgoingLight,vec3(.29,.60,.11))/max(.002,dot(diffuseColor.rgb,vec3(.29,.60,.11)));
                float light=smoothstep(.035,.54,room)*irisMask;
                float upperLid=1.-smoothstep(.36,.53,vMapUv.y);
                outgoingLight*=1.-.32*upperLid;
                outgoingLight+=diffuseColor.rgb*light*.24*smoothstep(.46,.63,vMapUv.y);
                vec3 viewDir=normalize(vViewPosition);
                float glint=clamp(dot(normal,normalize(viewDir+vec3(-.28,.18,.94))),0.,1.);
                outgoingLight+=light*vec3(.86,.94,1.)*(.89*pow(glint,535.)*(1.-smoothstep(.06,.26,pixel))+.056*pow(glint,38.));
                #include <opaque_fragment>
            `);
            if(field==='skin'||field==='cloth'){
                // Retain texture in direct sunlight. The stockings share
                // Porcelain with the arms and keep their authored whites.
                sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',`
                    const float knee=${field==='skin'?'.54':'.68'};
                    vec3 highlight=max(outgoingLight-knee,vec3(0.));
                    vec3 roll=highlight*highlight/(highlight+.46);
                    float high=max(highlight.r,max(highlight.g,highlight.b));
                    vec3 tone=mix(roll,outgoingLight*(high*high/((high+.46)*(high+knee))),.48);
                    outgoingLight-=tone*${arm?mask:'1.'};
                    #include <opaque_fragment>
                `);
            }
            if(field==='hairColor'){
                // The strand atlas is greyscale. Vary the shine with its
                // value, following the locks even as they swing.
                sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',`
                    float strand=smoothstep(.21,.83,sampledDiffuseColor.g);
                    float edge=1.-abs(dot(normal,normalize(vViewPosition)));
                    outgoingLight*=.81+.36*strand;
                    outgoingLight+=vec3(.027,.025,.022)*strand*edge*edge;
                    #include <opaque_fragment>
                `);
            }
            if(arm){
                sh.vertexShader='varying float elinaX;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nelinaX=position.x;');
                sh.fragmentShader='varying float elinaX;\n'+sh.fragmentShader;
            }
            sh.fragmentShader='uniform vec4 elinaColor;\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
            if(elinaColor.a>0.){
                vec3 base=diffuseColor.rgb;
                float lum=dot(base,vec3(.299,.587,.114));
                diffuseColor.rgb=mix(base,${expression},${mask});
            }`);
        };
        return s=>{
            const hex=s[field];
            if(!hex){color.w=0;return;}
            const c=new THREE.Color(hex);
            color.set(c.r,c.g,c.b,1);
        };
    }
    // На одном материале Pearl satin находятся бант, кант фаты и отделка
    // платья. Выделяем связанные с костью фаты островки, включая их крепления.
    function withoutVeil(mesh){
        const i=mesh.skeleton.bones.findIndex(b=>b.name==='veil');
        const {index,attributes:{skinIndex,skinWeight}}=mesh.geometry;
        if(i<0||!index||!skinIndex)return;
        const parent=Uint32Array.from({length:skinIndex.count},(_,k)=>k);
        function root(k){
            while(k!==parent[k]){parent[k]=parent[parent[k]];k=parent[k];}
            return k;
        }
        const v=index.array;
        for(let k=0;k<v.length;k+=3){
            parent[root(v[k+1])]=root(v[k]);parent[root(v[k+2])]=root(v[k]);
        }
        const cut=new Set();
        for(let k=0;k<parent.length;k++)for(let j=0;j<4;j++){
            if(skinIndex.getComponent(k,j)===i&&skinWeight.getComponent(k,j)>0)cut.add(root(k));
        }
        const g=mesh.geometry.clone();
        g.setIndex(new THREE.BufferAttribute(v.filter(k=>!cut.has(root(k))),1));
        return g;
    }
    // Ключи клипов содержат ровно четыре веса на каждую часть головы.
    // Остальные движения задаём в локальной позе сетки, не меняя ни ширину
    // дорожек AnimationMixer, ни индексы LOD. Смещения рассчитаны в мм.
    function details(mesh){
        const g=mesh.geometry,p=g.attributes.position,d=mesh.morphTargetDictionary;
        const name=mesh.material.name,teeth=name==='Enamel and hoops';
        if(!teeth&&name!=='Complexion'&&name!=='Porcelain')return;
        const targets=g.morphAttributes.position,smile=targets[d.Smile];
        const smooth=THREE.MathUtils.smoothstep;
        const offsets=[],rows=[];
        const frontBrow=(a,y,z)=>smooth(z,68,84)*Math.exp(-(((a-16)/14)**2+((y-1073)/11)**2));
        for(let i=0;i<p.count;i++){
            const x=p.getX(i)*1000,y=p.getY(i)*1000,z=p.getZ(i)*1000,a=Math.abs(x);
            if(a>60||z<25||y>1106)continue;
            const side=Math.sign(x),lip=smile.getY(i)*1000;
            // Строка на каждую затронутую координату. В кадре берём только
            // исходные позиции, чтобы смена эмоций не накапливала погрешность.
            function row(axis,jaw,round=0,sad=0,frown=0,wink=0,wide=0,parting=0){
                if(Math.max(Math.abs(jaw),Math.abs(round),Math.abs(sad),Math.abs(frown),Math.abs(wink),Math.abs(wide),Math.abs(parting))<.012)return;
                const k=i*3+axis;
                offsets.push(k);
                rows.push(p.array[k],jaw*.001,round*.001,sad*.001,frown*.001,wink*.001,wide*.001,parting*.001);
            }
            if(teeth){
                // Нижние зубы повторяют ход челюсти. Верхний ряд и серьги
                // остаются неподвижны, у полости рта опускается только дно.
                if(smile.getZ(i)>0){
                    const color=g.attributes.color;
                    const light=(lip<0?.86:.98)*(1-.16*smooth(a,5,17));
                    color.setXYZ(i,color.getX(i)*light,color.getY(i)*light,color.getZ(i)*light);
                }
                if(lip<0){row(1,-10.4);row(2,-1.7);}
                else if(smile.getZ(i)===0&&y<992)row(1,-6*(1-smooth(y,983,992)));
                continue;
            }
            if(y>1024){
                const blink=targets[d[x>0?'Blink.L':'Blink.R']];
                const wide=-.21*blink.getY(i)*1000;
                // Внутренний край брови почти неподвижен в BrowLift.
                // Для хмурого взгляда он идёт вниз и к переносице.
                const brow=frontBrow(a,y,z);
                const arch=targets[d.BrowLift].getY(i)*1000;
                const inner=1-smooth(a,12,43);
                row(0,0,0,-side*(.32*inner*arch+.65*brow),-side*(.44*inner*arch+1.8*brow));
                row(1,0,0,arch*(2.48*inner-.61)+2.32*brow,arch*(.57-2.99*inner)-5.18*brow,-side*arch*.7,wide);
                row(2,0,0,0,arch*.24*inner+.46*brow);
                continue;
            }
            if(name!=='Complexion')continue;
            const front=smooth(z,25,68);
            const area=(cx,cy,w,h)=>front*Math.exp(-(((a-cx)/w)**2+((y-cy)/h)**2));
            const corner=area(23,995,14,13),mouth=area(0,995,24,13);
            // Сохраняем четыре авторских канала GLB. В самой форме Smile
            // оставляем подъём щёк и уголков, а раскрытие губ регулируем
            // отдельно, как у взрослых. Все правки в позе привязки.
            const center=front*(1-smooth(a,5,22))*smooth(y,981,990)*(1-smooth(y,1000,1009));
            const cheek=area(31,1010,17,13);
            const parting=.72*lip*center;
            const lift=.51*corner*side*smooth(a,0,17)+1.04*cheek;
            smile.setY(i,.001*(lip-parting+lift));
            smile.setZ(i,smile.getZ(i)+.001*(.79*cheek-.37*area(26,995,5,6)));
            // Кромки губ почти совпадают по высоте. Сторону шва определяет
            // направление, в котором расходятся губы в авторской улыбке.
            const part=(1-smooth(a,5,22))*smooth(y,976,988)*(1-smooth(y,998,1011))*front;
            const low=1-smooth(lip,-1.4,1.5);
            const jaw=(1-smooth(a,21,65))*(1-smooth(y,975,1005))*smooth(z,7,62);
            const drop=jaw*(1-part)+low*part;
            row(0,side*1.04*jaw,-x*(.18*corner+.29*mouth),-side*1.1*corner,side*.55*corner);
            row(1,-10.8*drop,3.45*(1-low)*part-2.65*corner-1.45*drop,
                -5.6*corner+1.55*mouth,(.47-.63*low)*mouth-1.65*corner,0,0,parting);
            row(2,-2.1*drop,3.3*mouth+1.2*corner,.88*mouth,-1.06*corner);
        }
        if(!offsets.length)return;
        const ids=new Uint16Array(offsets),coefs=new Float32Array(rows);
        let lastJaw=0,lastRound=0,lastSad=0,lastFrown=0,lastWink=0,lastWide=0,lastPart=0;
        return (v,blink,parting)=>{
            const jaw=v.open,round=teeth?0:jaw*(1-v.smile),wide=round*v.brow*(1-blink);
            if(teeth&&jaw===lastJaw)return;
            const wink=v.winkL-v.winkR;
            if(jaw===lastJaw&&round===lastRound&&v.sad===lastSad&&v.frown===lastFrown&&wink===lastWink&&wide===lastWide&&parting===lastPart)return;
            lastJaw=jaw;lastRound=round;lastSad=v.sad;lastFrown=v.frown;lastWink=wink;lastWide=wide;lastPart=parting;
            for(let i=0,k=0;i<ids.length;i++,k+=8){
                p.array[ids[i]]=coefs[k]+coefs[k+1]*jaw+coefs[k+2]*round+coefs[k+3]*v.sad+
                    coefs[k+4]*v.frown+coefs[k+5]*wink+coefs[k+6]*wide+coefs[k+7]*parting;
            }
            p.needsUpdate=true;
        };
    }
    // Both hairstyles cut through the rims of the ears. Lift the nearby locks
    // in bind space once, before skinning. Keep the flyaways on the same curve.
    const fittedHair=new WeakSet();
    function fitHair(g){
        const {position:p,normal:n}=g.attributes;
        if(fittedHair.has(p))return;
        const v=new THREE.Vector3();
        for(let i=0;i<p.count;i++){
            const x=p.getX(i),y=(p.getY(i)-1.029)/.082,z=(p.getZ(i)+.017)/.074;
            const falloff=1-y*y-z*z;
            if(falloff<=0||Math.abs(x)<.048)continue;
            const k=Math.sign(x)*.009*falloff;
            p.setX(i,x+k*falloff);
            // Inverse transpose of the lateral offset, preserving authored normals.
            v.fromBufferAttribute(n,i);
            v.y+=v.x*4*k*y/.082;
            v.z+=v.x*4*k*z/.074;
            v.normalize();
            n.setXYZ(i,v.x,v.y,v.z);
        }
        p.needsUpdate=n.needsUpdate=true;
        if(g.boundingBox)g.computeBoundingBox();
        if(g.boundingSphere)g.computeBoundingSphere();
        fittedHair.add(p);
    }
    function attach(scene){
        const colors=[],faces=[],parts=[],edging=[],veil=[];
        scene.traverse(o=>{
            if(!o.isSkinnedMesh)return;
            const name=o.material.name,style=fields[name];
            if(style){const apply=tint(o,...style);if(apply)colors.push(apply);}
            if(style?.[0]==='hairColor')fitHair(o.geometry);
            if(style?.[0]==='cloth'){
                o.material.metalness=0;
                o.material.roughness=.56;
            }
            if(name==='Rose gold'){
                o.material=o.material.clone();
                o.material.roughness=.51;
            }
            if(name==='Chiffon')veil.push(o);
            if(name==='Pearl satin')edging.push({mesh:o,full:o.geometry});
            const d=o.morphTargetDictionary;
            if(!d)return;
            const deform=details(o);
            if(deform)parts.push(deform);
            for(const key of ['Smile','BrowLift','Blink.L','Blink.R']){
                const index=d[key];
                if(index!=null)faces.push({weights:o.morphTargetInfluences,index,key,lid:key.startsWith('Blink'),base:0,last:null});
            }
        });
        // В костюме Руми материал Pearl satin используется на кроссовках.
        // Не разрезаем и не дублируем его, если у модели вообще нет фаты.
        if(!veil.length)edging.length=0;
        // Soften the reflected sun on the collar and bow. Rumi's shoes share
        // the name of the trim material but keep their original finish.
        for(const {mesh} of edging){
            mesh.material=mesh.material.clone();
            mesh.material.metalness=0;
            mesh.material.roughness=.54;
        }
        const motion=Emotions.create({riseTime:.225,part:.99,lids:.2,pause:1.17,laughPeriod:.31});
        let quiet=0,nextBlink=3.87,phase=0;
        function update(dt){
            const v=motion.update(dt);
            let blinking=false;
            for(const f of faces){
                // Миксер обновляет не каждый вес на каждом кадре. Не добавляем
                // выражение повторно, если клип оставил значение без изменений.
                if(f.weights[f.index]!==f.last)f.base=f.weights[f.index];
                if(f.lid&&f.base>.005)blinking=true;
            }
            // В некоторых действиях нет анимации век. Дополним длинные паузы
            // коротким морганием, не меняя движения век из самого клипа.
            quiet=blinking||v.winkL>0||v.winkR>0?0:quiet+dt;
            const t=quiet-nextBlink;
            const blink=Emotions.blinkWeight(t,dt);
            if(t>=.246){
                quiet=0;
                // Детерминированное чередование пауз без общего таймера
                // и без расхода случайных чисел игрового мира.
                phase=(phase+.618034)%1;
                nextBlink=3.17+1.54*phase;
            }
            // Улыбка на этой сетке уже приподнимает нижние веки.
            // Во время смеха оставляем место для взгляда между морганиями.
            const laugh=v.smile*THREE.MathUtils.smoothstep(v.open,0,.27);
            const squint=v.squint*(.23+.76*v.squint*v.squint)*(1-.48*laugh);
            let closed=Math.max(blink,squint),parting=v.lipPart;
            for(const f of faces){
                let weight;
                if(f.lid){
                    weight=Math.max(f.base,blink,squint,f.key==='Blink.L'?v.winkL:v.winkR);
                    closed=Math.max(closed,weight);
                }else{
                    weight=clamp(f.base*(1-v.active)+(f.key==='Smile'?v.smile:v.brow));
                    if(f.key==='Smile'&&f.base>.4){
                        const natural=THREE.MathUtils.smoothstep(f.base,.4,.98);
                        parting=Math.max(parting,natural*(1-v.active));
                    }
                }
                f.last=f.weights[f.index]=weight;
            }
            for(const deform of parts)deform(v,closed,parting);
        }
        // Первый play() должен запомнить нейтральную позу. Изменения
        // настроек применяются только после шага миксера.
        function set(name,value){motion.set(name,value);}
        function apply(s){
            colors.forEach(fn=>fn(s));
            for(const m of veil)m.visible=s.veil!==false;
            for(const e of edging){
                if(s.veil===false)e.short??=withoutVeil(e.mesh);
                e.mesh.geometry=s.veil===false&&e.short?e.short:e.full;
            }
            set('smile',s.shape?.smile||0);
            set('browLift',s.shape?.browLift||0);
        }
        function react(kind){motion.react(kind);}
        function preview(kind,immediate){motion.preview(kind,immediate);}
        function dispose(){
            // При снятии фаты создаётся дополнительная геометрия.
            for(const e of edging){
                if(e.short&&e.mesh.geometry!==e.short)e.short.dispose();
                if(e.mesh.geometry!==e.full)e.full.dispose();
            }
        }
        // Let the next mixer update decide whether a clip already closes
        // the eyes. A recent wink or authored blink takes priority.
        function requestBlink(){
            if(quiet>.9&&quiet<nextBlink)quiet=nextBlink;
        }
        // Do not queue a spontaneous blink while sleeping. Otherwise it can
        // land just as the upper lids are lifting during wake-up.
        function relax(){quiet=0;motion.relax();}
        return {apply,set,react,preview,update,dispose,requestBlink,relax};
    }
    return {attach,referenceHeight};
})();
