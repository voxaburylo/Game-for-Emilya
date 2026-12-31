'use strict';
// Дальние горы. Раньше у края дымки (63 м на телефоне, 95 м на ПК) мир кончался ровной
// бледной стеной. Теперь:
// 1) туман у своего края оставляет предмету часть его цвета и гаснет дальше плавно, как
//    настоящий воздух. Одна строка в общем тумане, без новых картинок и источников света;
// 2) за загруженной землёй стоит грубая сетка тех же самых гор (высоты из frontier.js, шаг
//    12 м): один вызов отрисовки, самый простой материал.
// В густой туман и в «режиме гонки» дымка снова глухая: там отношение near/far меньше.
const FarHills=(()=>{
    const KEEP=.36;      // сколько своего цвета остаётся у края дымки
    const REACH=170;     // метров, на которых этот остаток слабеет в e раз
    const STEP=12,SIDE=72,COUNT=SIDE+1,MOVE=6;   // клетка, клеток в стороне, сдвиг в клетках
    const clear=(near,far)=>{const t=Math.max(0,Math.min(1,(near/far-.6)/.08));return t*t*(3-2*t);};
    const keep=(near,far,d)=>KEEP*clear(near,far)*Math.exp(-Math.max(0,d-far)/REACH);
    const marker='float fogRise = clamp(';
    const patchFog=source=>{
        if(!source.includes(marker))throw new Error('far-hills: sky-light.js fog changed');
        return source.replace(marker,`fogFactor *= 1. - ${KEEP.toFixed(2)} * smoothstep( .6, .68, fogNear / fogFar ) * exp( - max( 0., vFogRay.y - fogFar ) / ${REACH.toFixed(1)} );
	`+marker);
    };
    // Цвета земли издали (линейные), те же, что в среднем даёт шейдер вблизи.
    const tones={meadow:[.128,.190,.062],forest:[.046,.082,.034],heath:[.150,.158,.072],stone:[.158,.150,.138],
        snow:[.62,.70,.76],sand:[.46,.37,.23],water:[.055,.115,.125],town:[.24,.225,.20]};
    const mix=(a,b,t)=>a+(b-a)*t,smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
    function tone(y,slope,wood,town,water){
        if(y<=water+.05)return tones.water;
        const c=tones.meadow.slice(),blend=(b,t)=>{for(let i=0;i<3;i++)c[i]=mix(c[i],b[i],t);};
        blend(tones.forest,wood*.8);
        blend(tones.heath,.75*smooth(20,32,y));
        blend(tones.stone,Math.max(smooth(29,43,y),.8*smooth(.62,.95,slope)));
        blend(tones.snow,smooth(46,53,y)*(1-smooth(.75,1.1,slope)));
        blend(tones.sand,1-smooth(water+.6,water+2,y));
        if(town)blend(tones.town,.75);
        return c;
    }
    // Издали видно только силуэт: ломаем ровные конусы гребнями в несколько метров. Гребни
    // появляются только дальше загруженной земли (в шейдере), поэтому разницы высот вблизи не видно.
    const rough=(x,z)=>3.2*Math.sin(.041*x+.067*z+1.9*Math.sin(.019*z))+2.6*Math.sin(.083*x-.052*z+1.4*Math.sin(.027*x))+
        1.9*Math.sin(.149*x+.117*z)-2.4*Math.abs(Math.sin(.058*x-.079*z))-1.;
    function create(T,scene,{height,wood=()=>0,town=()=>false,water=-99,snow={value:0}}){
        const n=COUNT*COUNT,pos=new Float32Array(n*3),nor=new Float32Array(n*3),col=new Float32Array(n*3),crest=new Float32Array(n),idx=[];
        for(let j=0;j<SIDE;j++)for(let i=0;i<SIDE;i++){
            const k=j*COUNT+i;
            // Клетки у героя закрыты настоящей землёй: не рисуем их вовсе.
            if(Math.max(Math.abs(i+.5-SIDE/2),Math.abs(j+.5-SIDE/2))<2)continue;
            if((i+j)&1)idx.push(k,k+COUNT,k+1,k+1,k+COUNT,k+COUNT+1);
            else idx.push(k,k+COUNT,k+COUNT+1,k,k+COUNT+1,k+1);
        }
        const g=new T.BufferGeometry();
        for(const [name,a] of [['position',pos],['normal',nor],['color',col]])g.setAttribute(name,new T.BufferAttribute(a,3));
        g.setAttribute('farCrest',new T.BufferAttribute(crest,1));
        g.setIndex(idx);
        const from={value:95};   // край дымки: 63 м на телефоне, 95 м на ПК
        const material=new T.MeshLambertMaterial({vertexColors:true});
        material.onBeforeCompile=shader=>{
            shader.uniforms.farSnow=snow;shader.uniforms.farFrom=from;
            shader.vertexShader='attribute float farCrest;uniform float farFrom;\n'+shader.vertexShader.replace('#include <project_vertex>',`
                // Under the real ground near the hero: only the loaded chunks are seen there.
                float farGap=distance(position.xz,cameraPosition.xz);
                transformed.y+=farCrest*smoothstep(1.2,2.,farGap/farFrom)-9.*(1.-smoothstep(.65,1.2,farGap/farFrom));
                #include <project_vertex>
                // Behind everything the camera really draws, yet still sorted among themselves.
                gl_Position.z=gl_Position.w*mix(.9996,.99999,clamp(farGap/700.,0.,1.));`);
            shader.fragmentShader='uniform float farSnow;\n'+shader.fragmentShader.replace('#include <color_fragment>',
                '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.77,.84),farSnow*.85*smoothstep(.3,.75,dot(normalize(vNormal),viewMatrix[1].xyz)));');
        };
        const mesh=new T.Mesh(g,material);
        mesh.name='far-hills';mesh.frustumCulled=false;mesh.visible=false;mesh.matrixAutoUpdate=false;
        mesh.userData.skipSunCast=true;mesh.renderOrder=4;   // после всей земли и домов: закрытые ими точки видеокарта не красит
        scene.add(mesh);
        const known=new Map(),key=(i,j)=>(j+4096)*8192+i+4096;
        let cx=null,cz=null,at=0,revision=-1;
        const sample=(i,j)=>{
            const k=key(i,j);let p=known.get(k);
            if(!p){
                const x=i*STEP,z=j*STEP,y=height(x,z),inTown=town(x,z);
                // Кроны издали поднимают склон: лес не выглядит лысым.
                const w=inTown||y<=water+1.2||y>37?0:Math.max(0,Math.min(1,wood(x,z)));
                p=[Math.max(y,water),w,inTown,inTown?0:smooth(14,24,y)*rough(x,z)];known.set(k,p);
            }
            return p;
        };
        function commit(){
            for(let j=0,k=0;j<COUNT;j++)for(let i=0;i<COUNT;i++,k++){
                const a=cx+i-SIDE/2,b=cz+j-SIDE/2,p=sample(a,b),patch=.5+.5*Math.sin(.071*a*STEP+.9*b)*Math.cos(.083*b*STEP-.7*a);
                const high=(i,j)=>{const q=sample(i,j);return q[0]+q[3];};
                const dx=high(a-1,b)-high(a+1,b),dz=high(a,b-1)-high(a,b+1);
                const l=Math.hypot(dx,2*STEP,dz);
                pos[3*k]=a*STEP;pos[3*k+1]=p[0];pos[3*k+2]=b*STEP;crest[k]=p[3];
                nor[3*k]=dx/l;nor[3*k+1]=2*STEP/l;nor[3*k+2]=dz/l;
                col.set(tone(p[0],Math.hypot(dx,dz)/(2*STEP)*(.8+.4*patch),p[1]*(.55+.7*patch),p[2],water),3*k);
            }
            for(const a of Object.values(g.attributes))a.needsUpdate=true;
            if(known.size>4*n)for(const k of known.keys()){
                const i=k%8192-4096,j=Math.floor(k/8192)-4096;
                if(Math.max(Math.abs(i-cx),Math.abs(j-cz))>SIDE/2+MOVE+1)known.delete(k);
            }
        }
        let ready=false;
        const row=COUNT+2;
        // Высоты считаются понемногу (budget мс на кадр), сетка меняется разом, когда всё готово.
        function update(x,z,{budget=1.2,near=68,far=95,plan=0,hidden=false}={}){
            if(plan!==revision){revision=plan;known.clear();cx=null;}
            const px=Math.round(x/STEP),pz=Math.round(z/STEP);
            if(cx===null||Math.max(Math.abs(px-cx),Math.abs(pz-cz))>=MOVE){
                if(cx!==null&&Math.max(Math.abs(px-cx),Math.abs(pz-cz))>2*MOVE)ready=false;
                cx=px;cz=pz;at=0;
            }
            if(at<row*row){
                const end=performance.now()+budget;
                do{
                    for(let i=0;i<16&&at<row*row;i++,at++)sample(cx+at%row-SIDE/2-1,cz+Math.floor(at/row)-SIDE/2-1);
                }while(at<row*row&&performance.now()<end);
                if(at>=row*row){commit();ready=true;}
            }
            from.value=Math.min(far,110);
            mesh.visible=ready&&!hidden&&far<200&&clear(near,far)>.02;
        }
        return {mesh,update,get ready(){return ready;}};
    }
    return {create,patchFog,keep,tone,KEEP,REACH,STEP,SIDE};
})();
if(typeof THREE!=='undefined'&&THREE.ShaderChunk)THREE.ShaderChunk.fog_fragment=FarHills.patchFog(THREE.ShaderChunk.fog_fragment);
if(typeof module!=='undefined')module.exports=FarHills;
