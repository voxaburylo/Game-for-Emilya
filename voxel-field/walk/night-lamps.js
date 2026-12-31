'use strict';
// Тёплый свет уличных фонарей ночью (22.12.2026).
//
// Настоящий источник света three.js на каждый фонарь — слишком дорого: их больше сотни,
// и число источников входит в программу каждой поверхности (см. gpu-warm.js). Поэтому:
//  - ближние фонари (8 на компьютере, 5 на телефоне) считает маленькая вставка в общий
//    шейдер света: тёплый круг ложится на землю, стены, траву, людей и машины;
//  - у дальних фонарей на земле лежит светлое пятно — все пятна рисуются одним вызовом.
// Фонарь переходит из дальних в ближние плавно, по расстоянию, без мигания.
// Днём первый фонарь имеет силу 0, и вставка сразу заканчивает работу.
//
// Подключать после three.min.js и до создания материалов: вставка меняет ShaderChunk.
const NightLamps=(()=>{
    const SLOTS=8,COLOR=[1,.57,.24];
    // Столб у дороги: лампа на семи метрах светит вниз широким кругом.
    // Чугунный фонарь: лампа на трёх метрах, светит во все стороны, круг меньше.
    const kinds={pole:{power:125,reach:17,down:1},post:{power:30,reach:11,down:0},
        small:{power:13,reach:7,down:0}};   // фонарик во дворе игрока (yard-ground.js)
    const kindOf=l=>l.pole?kinds.pole:l.small?kinds.small:kinds.post;
    // Доля «ближнего» света: 1 рядом, 0 у первого фонаря, которому не хватило места.
    const share=(d,cut)=>{const t=Math.max(0,Math.min(1,(d/cut-.72)/.28));return 1-t*t*(3-2*t);};
    // Ближайшие к точке фонари по порядку и расстояние cut, дальше которого вставка не светит.
    function choose(list,x,z,count,far=70){
        const near=[];
        for(const l of list){
            const d=Math.hypot(l.x-x,l.z-z);
            if(d>=far||near.length>count&&d>=near[count].d)continue;
            let i=near.length;while(i&&near[i-1].d>d)i--;
            near.splice(i,0,{l,d});if(near.length>count+1)near.pop();
        }
        const cut=near.length>count?Math.max(1e-3,near[count].d):far;
        return {near:near.slice(0,count),cut};
    }

    const T=typeof THREE!=='undefined'?THREE:null;
    // Одни и те же векторы у всех материалов: three.js при копировании настроек
    // копирует массив, но не то, что в нём лежит.
    const at=[],how=[];
    if(T?.ShaderChunk?.lights_fragment_end){
        for(let i=0;i<SLOTS;i++){at.push(new T.Vector4());how.push(new T.Vector4(1,0,0,0));}
        for(const name of ['lambert','phong','toon','standard','physical']){
            const u=T.ShaderLib[name]?.uniforms;
            if(u){u.nightLampAt={value:at};u.nightLampHow={value:how};}
        }
        // At: место лампы в мире и сила. How: радиус круга, направление (1 — вниз, 0 — во все стороны), белизна (фары).
        T.ShaderChunk.lights_pars_begin+=`
            uniform vec4 nightLampAt[${SLOTS}];
            uniform vec4 nightLampHow[${SLOTS}];`;
        T.ShaderChunk.lights_fragment_end+=`
            #if defined( RE_Direct )
            if(nightLampAt[0].w>0.){
                // Из координат камеры в координаты мира (viewMatrix — поворот, обратный ему — транспонированный).
                vec3 nlP=cameraPosition+vec3(dot(viewMatrix[0].xyz,geometryPosition),dot(viewMatrix[1].xyz,geometryPosition),dot(viewMatrix[2].xyz,geometryPosition));
                vec3 nlN=vec3(dot(viewMatrix[0].xyz,geometryNormal),dot(viewMatrix[1].xyz,geometryNormal),dot(viewMatrix[2].xyz,geometryNormal));
                vec3 nlSum=vec3(0.);
                for(int i=0;i<${SLOTS};i++){
                    vec4 nlA=nightLampAt[i];
                    if(nlA.w<=0.)break;
                    vec3 nlD=nlA.xyz-nlP;
                    float nlQ=dot(nlD,nlD),nlR=nightLampHow[i].x;
                    if(nlQ>nlR*nlR)continue;
                    nlD*=inversesqrt(nlQ+1e-4);
                    float nlEdge=1.-nlQ/(nlR*nlR);
                    float nlCone=mix(.35+.65*smoothstep(-.5,.3,nlD.y),smoothstep(.02,.5,nlD.y),nightLampHow[i].y);
                    // Немного света и на бока: вокруг он отражается от земли и стен.
                    nlSum+=mix(vec3(${COLOR.map(c=>c.toFixed(2)).join(',')}),vec3(1.,.9,.72),nightLampHow[i].z)*nlA.w*nlEdge*nlEdge*nlCone*(.14+.86*max(dot(nlN,nlD),0.))/(nlQ+2.);
                }
                reflectedLight.directDiffuse+=nlSum*BRDF_Lambert(material.diffuseColor);
            }
            #endif`;
    }

    function create(THREE,{scene,camera,height=()=>0,mobile=false}){
        const count=mobile?5:SLOTS,look=new THREE.Vector3();
        let list=[],pools=null,on=0;
        const U={focus:{value:new THREE.Vector2()},cut:{value:70},on:{value:0}};
        const material=new THREE.ShaderMaterial({uniforms:U,transparent:true,depthWrite:false,fog:false,
            blending:THREE.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4,
            vertexShader:`attribute vec4 lampSpot;uniform vec2 focus;uniform float cut;varying float vR,vA;
                void main(){
                    vR=lampSpot.w;vec4 mv=modelViewMatrix*vec4(position,1.);
                    vA=smoothstep(.72,1.,distance(lampSpot.xy,focus)/cut)*lampSpot.z*(1.-smoothstep(70.,150.,-mv.z));
                    gl_Position=vA<.004?vec4(2.,2.,2.,1.):projectionMatrix*mv;}`,
            // В «Ультра» кадр сначала линейный, иначе — сразу sRGB: сила прибавки разная.
            fragmentShader:`uniform float on;varying float vR,vA;void main(){
                    float a=on*vA*pow(max(0.,1.-vR),1.6);
                    float srgb=step(.6,linearToOutputTexel(vec4(.5)).r);
                    gl_FragColor=vec4(vec3(${COLOR.join(',')})*a*mix(.10,.21,srgb),1.);}`});
        // Пятно повторяет землю: кольца точек вокруг фонаря, у каждой своя высота.
        function build(){
            if(pools){scene.remove(pools);pools.geometry.dispose();pools=null;}
            if(!list.length)return;
            const rings=[.35,.7,1],seg=12,pos=[],spot=[],index=[];
            for(const l of list){
                const r=kindOf(l).reach*.62,k=l.pole?1:l.small?.6:.8,base=pos.length/3;
                const point=(x,z,t)=>{pos.push(x,height(x,z)+.17,z);spot.push(l.x,l.z,k,t);};
                point(l.x,l.z,0);
                for(const t of rings)for(let i=0;i<seg;i++){const a=i/seg*Math.PI*2;point(l.x+Math.cos(a)*r*t,l.z+Math.sin(a)*r*t,t);}
                for(let i=0;i<seg;i++){
                    const j=(i+1)%seg;index.push(base,base+1+j,base+1+i);
                    for(let q=1;q<rings.length;q++){const a=base+1+(q-1)*seg,b=a+seg;index.push(a+i,a+j,b+i,b+i,a+j,b+j);}
                }
            }
            const g=new THREE.BufferGeometry();
            g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
            g.setAttribute('lampSpot',new THREE.Float32BufferAttribute(spot,4));g.setIndex(index);
            pools=new THREE.Mesh(g,material);pools.name='lamp-pools';pools.frustumCulled=false;pools.renderOrder=1;
            pools.raycast=()=>{};pools.visible=false;scene.add(pools);
        }
        // Другие сцены (снимки для меню, гараж, рыбалка) этими фонарями не освещаются.
        const strength=new Float32Array(SLOTS),before=scene.onBeforeRender,after=scene.onAfterRender;
        scene.onBeforeRender=function(...a){before.apply(this,a);for(let i=0;i<at.length;i++)at[i].w=strength[i];};
        scene.onAfterRender=function(...a){for(const v of at)v.w=0;after.apply(this,a);};
        return {
            // list: [{x,y,z,pole}] — где горит лампа (y — в мире).
            set(lamps){list=lamps;build();},
            update(power,{indoors=false,head=null}={}){
                on=power;strength.fill(0);
                if(pools)pools.visible=on>.01;
                U.on.value=on;
                if(!at.length)return;
                // Фары своей машины: круг света перед ней. Отдельный источник three.js при включении
                // пересобирал бы все материалы, и игра замирала бы.
                let n=0;
                if(head){at[n].set(head.x,head.y,head.z,0);how[n].set(17,1,1,0);strength[n++]=110;}
                if(on<=.01)return;
                // Считаем фонари вокруг места, куда смотрит камера, а не у неё за спиной.
                camera.getWorldDirection(look);
                const flat=Math.hypot(look.x,look.z)||1,x=camera.position.x+look.x/flat*13,z=camera.position.z+look.z/flat*13;
                const {near,cut}=choose(list,x,z,count);
                U.focus.value.set(x,z);U.cut.value=cut;
                for(const {l,d} of near){
                    if(n>=SLOTS)break;
                    const k=kindOf(l),w=k.power*on*share(d,cut)*(indoors?.25:1);
                    if(w<=.01)break;
                    at[n].set(l.x,l.y,l.z,0);how[n].set(k.reach,k.down,0,0);strength[n++]=w;
                }
            },
            strength,get pools(){return pools;}
        };
    }
    return {create,choose,share,kinds,SLOTS};
})();
globalThis.NightLamps=NightLamps;
if(typeof module!=='undefined')module.exports=NightLamps;
