'use strict';
// Рыбалка, часть 3: рыбы. Виды и их повадки, 3D-модели (реалистичные GLB из fishing/fish-*.glb,
// пока их нет — аккуратная модель из кода), плавание (изгиб тела в шейдере) и стайка у мостков.

const FishSpecies={
    // kg — вес от/до; len — длина (м) рыбы весом 1 кг (длина растёт как корень кубический из веса);
    // baits — что любит (вероятность клевать); bite — как клюёт; power — сила; speed — скорость;
    // jump — прыгает ли на вываживании; when — когда активнее; deep — держится у дна (1) или выше (0).
    bream:  {name:'Лещ',    kg:[.4,3.5], len:.38,baits:{bread:1,maggot:.8,corn:.7,worm:.6},bite:'lift',power:.55,speed:.7,jump:0,when:{sunny:.6,cloudy:1,rain:1.2,morning:1.3,evening:1.3},deep:.85,sale:24,
             look:{back:[.27,.25,.18],side:[.62,.55,.38],belly:[.85,.80,.65],bars:0,fins:[.25,.22,.2],tall:1.45}},
    carp:   {name:'Карп',   kg:[1,9],    len:.40,baits:{corn:1,bread:.8,worm:.4},bite:'slow',power:1.1,speed:.9,jump:0,when:{sunny:1.2,cloudy:1,rain:.7,morning:1.2,evening:1.1},deep:.8,sale:36,
             look:{back:[.28,.24,.12],side:[.62,.48,.20],belly:[.88,.76,.45],bars:0,scales:1,fins:[.42,.28,.16],tall:1.25}},
    trout:  {name:'Форель', kg:[.3,3],   len:.42,baits:{worm:1,lure:.9,maggot:.5},bite:'jerk',power:1,speed:1.5,jump:1,when:{sunny:.8,cloudy:1.1,rain:1.2,morning:1.4,evening:1},deep:.3,sale:28,
             look:{back:[.24,.30,.22],side:[.70,.66,.58],belly:[.95,.92,.88],spots:1,stripe:[.85,.35,.38],fins:[.5,.45,.4]}},
    pike:   {name:'Щука',   kg:[.8,9],   len:.50,baits:{lure:1,worm:.25,livebait:.5},bite:'take',power:1.2,speed:1.6,jump:.6,when:{sunny:.8,cloudy:1.1,rain:1.2,morning:1.3,evening:1.1},deep:.4,sale:34,
             look:{back:[.18,.24,.12],side:[.45,.52,.26],belly:[.88,.86,.70],spots:2,fins:[.55,.38,.2],slim:.75}},
    zander: {name:'Судак',  kg:[.6,6],   len:.48,baits:{lure:1,worm:.4},bite:'jerk',power:1,speed:1.3,jump:0,when:{sunny:.5,cloudy:.9,rain:1,morning:1.1,evening:1.5},deep:.85,sale:38,
             look:{back:[.28,.30,.26],side:[.62,.62,.55],belly:[.92,.90,.85],bars:8,fins:[.45,.45,.4],slim:.85}},
    // Мелкие речные рыбы. Своих моделей нет — берём похожую реалистичную (from) и перекрашиваем (tint),
    // fins — цвет плавников (если у модели плавники отдельным материалом).
    perch:  {name:'Окунь',  kg:[.08,1.4],len:.30,baits:{worm:1,maggot:.7,lure:.7},bite:'drown',power:.8,speed:1.2,jump:0,when:{sunny:1.3,cloudy:1.1,rain:.8,morning:1.2,evening:.9},deep:.5,sale:14,
             from:'zander',tint:[.88,1.1,.38],tall:1.3,look:{back:[.2,.28,.12],side:[.55,.62,.3],belly:[.9,.88,.75],bars:6,fins:[.85,.35,.15],tall:1.25}},
    roach:  {name:'Плотва', kg:[.05,.6], len:.30,baits:{maggot:1,bread:.8,worm:.6,corn:.3},bite:'quick',power:.5,speed:1.1,jump:0,when:{sunny:1.1,cloudy:1.1,rain:1,morning:1.3,evening:1.1},deep:.5,sale:8,
             from:'bream',tint:[.88,.96,1.12],slim:.78,look:{back:[.2,.25,.28],side:[.8,.82,.84],belly:[.95,.95,.95],fins:[.8,.3,.25],tall:1.1}},
    crucian:{name:'Карась', kg:[.1,1.5], len:.30,baits:{bread:1,worm:.8,corn:.6,maggot:.6},bite:'sway',power:.7,speed:.7,jump:0,when:{sunny:1.2,cloudy:1,rain:.8,morning:1.3,evening:1.2},deep:.75,sale:12,
             from:'carp',tint:[1.25,.98,.42],tall:1.35,look:{back:[.3,.26,.1],side:[.75,.6,.25],belly:[.9,.8,.5],scales:1,fins:[.5,.35,.15],tall:1.5}},
    catfish:{name:'Сом',    kg:[3,28],   len:.52,baits:{worm:1,corn:.2,livebait:.4},bite:'take',power:1.5,speed:.9,jump:0,when:{sunny:.3,cloudy:.8,rain:1.3,morning:.7,evening:1.6},deep:1,sale:34,
             look:{back:[.16,.16,.14],side:[.36,.34,.28],belly:[.75,.72,.62],mottle:1,fins:[.2,.2,.18],slim:.9,flat:1}},
};
// Рыбы-монстры: ловятся только особой удочкой на живца, вываживаются долго. reward — монеты за трофей.
// Пока нет своей модели осетра — вытянутая серая щука (from/tint/slim).
FishSpecies.sturgeon={name:'Осётр',kg:[25,90],len:.40,baits:{livebait:1},bite:'take',power:.6,speed:.8,jump:.25,when:{sunny:.9,cloudy:1,rain:1.2,morning:1.1,evening:1.3},deep:1,sale:0,monster:true,reward:150,
    look:{back:[.25,.25,.25],side:[.5,.5,.48],belly:[.85,.83,.8],fins:[.4,.4,.4]}};
// Крокодил: самый большой монстр, тоже только на живца и особую удочку.
FishSpecies.crocodile={name:'Крокодил',kg:[120,300],len:.55,baits:{livebait:1},bite:'take',power:.75,speed:.7,jump:0,when:{sunny:1.3,cloudy:1,rain:.8,morning:.9,evening:1.1},deep:1,sale:0,monster:true,reward:300,
    look:{back:[.3,.32,.22],side:[.45,.46,.35],belly:[.75,.72,.6],fins:[.35,.35,.28]}};
// Ночью рыба ведёт себя как вечером, ночью под дождём — как в дождь.
for(const s of Object.values(FishSpecies)){s.when.night=s.when.evening;s.when.wetnight=s.when.rain;}
FishSpecies.length=(id,kg)=>FishSpecies[id].len*Math.cbrt(kg);
// Какая рыба подойдёт на эту наживку в эту погоду (взвешенный случай). Редких больших чуть меньше.
FishSpecies.roll=(bait,weather,rand=Math.random)=>{
    const list=Object.entries(FishSpecies).filter(([k,s])=>typeof s==='object'&&s.baits&&s.baits[bait]);
    const rare={sturgeon:2.5,crocodile:1.2,salmon:.25,catfish:.45,pike:.7,zander:.7,carp:.8,trout:.8,perch:1.2,roach:1.4,crucian:1.1};
    let sum=0;const w=list.map(([k,s])=>{const v=s.baits[bait]*(s.when[weather]||1)*(rare[k]||1);sum+=v;return v;});
    let r=rand()*sum;for(let i=0;i<list.length;i++){if((r-=w[i])<=0)return list[i][0];}
    return list[0]?.[0]||'perch';
};
// Вес: чаще маленькие, иногда трофеи.
FishSpecies.weight=(id,skill=1,rand=Math.random)=>{
    const [a,b]=FishSpecies[id].kg;const r=Math.pow(rand(),2.4-.08*skill);
    return Math.round((a+(b-a)*r)*100)/100;
};

const FishModels=(()=>{
    const cache={};
    // Текстура тела рисуется в канвасе: спина, бока, брюхо, полосы, пятна, чешуя.
    function paint(look){
        const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');
        const col=a=>`rgb(${a.map(v=>Math.round(v*255)).join(',')})`;
        const grad=g.createLinearGradient(0,0,0,256);
        grad.addColorStop(0,col(look.back));grad.addColorStop(.38,col(look.side));grad.addColorStop(.62,col(look.side));grad.addColorStop(1,col(look.belly));
        g.fillStyle=grad;g.fillRect(0,0,512,256);
        // Мелкий шум и чешуя.
        const img=g.getImageData(0,0,512,256),d=img.data;
        for(let y=0;y<256;y++)for(let x=0;x<512;x++){
            const i=(y*512+x)*4;
            const sx=x/9,sy=y/7+((Math.floor(x/9)%2)*.5);
            const fy=sy-Math.floor(sy),fx=sx-Math.floor(sx);
            const scale=(look.scales?.16:.07)*Math.max(0,1-Math.hypot(fx-.5,fy-.15)*1.6);
            const n=(Math.sin(x*12.9898+y*78.233)*43758.5453)%1*.05;
            for(let k=0;k<3;k++)d[i+k]=Math.max(0,Math.min(255,d[i+k]*(1-scale*.8+n)+scale*80));
        }
        g.putImageData(img,0,0);
        if(look.bars){g.fillStyle='rgba(20,25,12,.55)';for(let i=0;i<look.bars;i++){const x=90+i*(330/look.bars);g.beginPath();g.moveTo(x,0);g.quadraticCurveTo(x+14,70,x+4,150);g.lineTo(x+18,150);g.quadraticCurveTo(x+30,70,x+22,0);g.fill();}}
        if(look.stripe){g.fillStyle=`rgba(${look.stripe.map(v=>v*255|0).join(',')},.55)`;g.fillRect(40,110,440,26);}
        if(look.spots){
            for(let i=0;i<(look.spots===2?260:140);i++){
                const x=Math.random()*470+20,y=Math.random()*(look.spots===2?190:150)+10;
                g.fillStyle=look.spots===2?'rgba(225,215,150,.55)':look.spots===3?'rgba(20,25,30,.6)':'rgba(25,20,18,.75)';
                g.beginPath();g.ellipse(x,y,look.spots===2?7:3.2,look.spots===2?3.5:3.2,0,0,Math.PI*2);g.fill();
            }
        }
        if(look.mottle){for(let i=0;i<90;i++){g.fillStyle='rgba(15,15,12,.35)';g.beginPath();g.ellipse(Math.random()*512,Math.random()*170,12+Math.random()*20,6+Math.random()*10,Math.random()*3,0,Math.PI*2);g.fill();}}
        const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
        return tex;
    }
    // Тело вдоль +X (голова в +X), длина 1. Сечение — эллипс, профиль как у настоящей рыбы.
    function procedural(id){
        const s=FishSpecies[id],look=s.look;
        const tall=(look.tall||1)*(look.slim||1),flat=look.flat?1.3:1;
        const group=new THREE.Group();
        const SEG=40,RAD=20,pos=[],uv=[],idx=[];
        const profile=t=>{// t: 0 хвост .. 1 голова
            const body=Math.pow(Math.sin(Math.PI*Math.pow(t,.78)),.85);
            const tail=t<.12?.22+.78*(t/.12):1;
            return body*tail;
        };
        for(let i=0;i<=SEG;i++){
            const t=i/SEG,x=t-.5,h=profile(t)*.13*tall,w=profile(t)*.065*flat;
            for(let j=0;j<=RAD;j++){
                const a=j/RAD*Math.PI*2;
                const y=Math.cos(a)*h*(Math.cos(a)<0?.92:1),z=Math.sin(a)*w;
                pos.push(x,y+(look.flat?-.01:0)*(1-t),z);uv.push(t,.5+.5*Math.cos(a));
            }
        }
        for(let i=0;i<SEG;i++)for(let j=0;j<RAD;j++){const a=i*(RAD+1)+j,b=a+1,c=a+RAD+1,d=c+1;idx.push(a,b,c,b,d,c);}
        const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
        geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
        const skin=new THREE.MeshPhysicalMaterial({map:paint(look),roughness:.38,metalness:.08,clearcoat:.9,clearcoatRoughness:.25,sheen:.4,sheenColor:new THREE.Color(.8,.85,.9)});
        group.add(new THREE.Mesh(geo,skin));
        // Плавники: хвост, спинной, грудные, брюшные, анальный — полупрозрачные пластинки.
        const fin=new THREE.MeshStandardMaterial({color:new THREE.Color(...look.fins),roughness:.6,transparent:true,opacity:.82,side:THREE.DoubleSide});
        const plate=(pts)=>{const sh=new THREE.Shape(pts.map(([a,b])=>new THREE.Vector2(a,b)));return new THREE.ShapeGeometry(sh,8);};
        const tail=new THREE.Mesh(plate([[-.49,0],[-.62,.11*tall],[-.58,0],[-.62,-.11*tall]]),fin);group.add(tail);
        const dorsal=new THREE.Mesh(plate(look.bars>=7?[[.12,.10*tall],[.05,.19*tall],[-.05,.15*tall],[-.12,.11*tall]]:[[.08,.11*tall],[.02,.17*tall],[-.1,.1*tall]]),fin);group.add(dorsal);
        const anal=new THREE.Mesh(plate([[-.18,-.08*tall],[-.26,-.13*tall],[-.32,-.06*tall]]),fin);group.add(anal);
        for(const side of [-1,1]){
            const pect=new THREE.Mesh(plate([[.26,-.03],[.14,-.08],[.16,-.02]]),fin);pect.rotation.x=side*.9;pect.position.z=side*.04*flat;group.add(pect);
            const ventral=new THREE.Mesh(plate([[.02,-.10*tall],[-.08,-.15*tall],[-.06,-.09*tall]]),fin);ventral.position.z=side*.02;group.add(ventral);
            const eye=new THREE.Mesh(new THREE.SphereGeometry(.014,12,8),new THREE.MeshPhysicalMaterial({color:0x111111,roughness:.05,clearcoat:1}));
            eye.position.set(.40,.02*tall,side*.035*flat);group.add(eye);
            const iris=new THREE.Mesh(new THREE.TorusGeometry(.014,.004,6,16),new THREE.MeshStandardMaterial({color:id==='perch'||id==='zander'?0xc58a1c:0xb8a060,metalness:.4,roughness:.3}));
            iris.position.copy(eye.position);iris.rotation.y=Math.PI/2;group.add(iris);
        }
        if(id==='catfish'){// усы
            const whisker=new THREE.MeshStandardMaterial({color:0x222019,roughness:.7});
            for(const side of [-1,1]){const w=new THREE.Mesh(new THREE.CylinderGeometry(.002,.004,.22,5),whisker);w.position.set(.52,.0,side*.05);w.rotation.set(side*.6,0,-1.1);group.add(w);}
        }
        group.traverse(o=>{if(o.isMesh){o.castShadow=true;}});
        return group;
    }
    // Изгиб тела при плавании: волна от головы к хвосту (как у живой рыбы).
    function swimmable(model){
        const u={swimTime:{value:0},swimAmp:{value:.06},swimRate:{value:7},turn:{value:0}};
        model.traverse(o=>{
            if(!o.isMesh)return;
            o.material=o.material.clone();
            if(o.material.isMeshStandardMaterial&&o.material.map){
                o.material.roughness=Math.min(.42,o.material.roughness);
                o.material.metalness=Math.min(.09,o.material.metalness);
            }
            o.material.onBeforeCompile=sh=>{
                Object.assign(sh.uniforms,u);
                sh.vertexShader='uniform float swimTime,swimAmp,swimRate,turn;\n'+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
                    {vec4 wp=modelMatrix*vec4(transformed,1.);
                     float along=clamp(.55-transformed.x,0.,1.2);// 0 у головы, ~1 у хвоста
                     float phase=swimTime*swimRate-along*5.6;
                     float wave=.88*sin(phase)+.12*sin(phase*2.+.8);
                     transformed.z+=(swimAmp*along*along*1.4+.006)*wave+turn*along*along*.35;}`);
            };
            // A shared model needs a conservative radius including the moving tail.
            if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere();
            o.boundingSphere=o.geometry.boundingSphere.clone();
            o.boundingSphere.radius+=.56;
        });
        model.userData.swim=u;return model;
    }
    // Готовая реалистичная модель (если её положили в fishing/fish-<id>.glb): нормируем — голова в +X, длина 1.
    // Готовая реалистичная модель fishing/fish-<id>.glb (уже повёрнута: голова в +X, длина 1, по центру).
    // Сжатые (квантованные) модели: перед «запеканием» поворота переводим вершины в обычные числа.
    function toFloat(g){
        const get=['getX','getY','getZ','getW'];
        for(const k of Object.keys(g.attributes)){
            const a=g.attributes[k];if(a.array instanceof Float32Array&&!a.normalized)continue;
            const f=new Float32Array(a.count*a.itemSize);
            for(let i=0;i<a.count;i++)for(let j=0;j<a.itemSize;j++)f[i*a.itemSize+j]=a[get[j]](i);
            g.setAttribute(k,new THREE.BufferAttribute(f,a.itemSize));
        }
        return g;
    }
    async function real(id){
        try{
            const {scene}=await new THREE.GLTFLoader().loadAsync('fishing/fish-'+id+'.glb');
            scene.updateMatrixWorld(true);
            const flat=new THREE.Group();
            scene.traverse(o=>{if(o.isMesh){const g=toFloat(o.geometry.clone());g.applyMatrix4(o.matrixWorld);const m=new THREE.Mesh(g,o.material);m.castShadow=true;flat.add(m);}});
            return flat;
        }catch(e){return null;}
    }
    // Модель похожей рыбы, перекрашенная и чуть иначе сложенная (плотва стройнее, карась выше).
    function recolor(model,s){
        const t=s.tint||[1,1,1];
        model.traverse(o=>{if(!o.isMesh)return;o.material=o.material.clone();o.material.color.setRGB(o.material.color.r*t[0],o.material.color.g*t[1],o.material.color.b*t[2]);});
        model.scale.set(1,(s.tall||1)*(s.slim||1),s.slim||1);
        const box=new THREE.Box3().setFromObject(model),len=box.max.x-box.min.x;// длина снова 1
        if(len>0)model.scale.multiplyScalar(1/len);
        return model;
    }
    async function get(id){
        const s=FishSpecies[id];
        if(!cache[id])cache[id]=s.from
            ?(async()=>{const b=await (cache[s.from]??=real(s.from).then(m=>m||procedural(s.from)));const w=new THREE.Group();w.add(recolor(b.clone(true),s));return w;})()
            :real(id).then(m=>m||procedural(id));
        const base=await cache[id];
        const copy=base.clone(true);
        return swimmable(copy);
    }
    return {get,procedural,paint};
})();
