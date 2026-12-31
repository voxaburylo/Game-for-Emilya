'use strict';

// Мостки для рыбалки на реке в долине.
// Модель — кусок тех же деревянных мостков Poly Haven (modular_wooden_pier), что и в мини-игре рыбалки:
// models/fishing-pier.glb (спуск + 6 м настила). По настилу можно ходить (deckAt → пол для жителя),
// а рыбалка, начатая с мостков, открывается на мостках (river.js → FishingGame.open({place:'pier'})).

const fishingPierSpots=Object.freeze([
    // z — где на реке, side — с какого берега (−1 запад, +1 восток). Подальше от моста (z≈10) и старого места появления.
    {z:45,side:-1},{z:75,side:1},{z:105,side:-1},
]);

// Деревья и кусты у берега возле мостков убираем (frontier.js спрашивает), чтобы житель свободно доходил до настила.
function fishingPierClear(x,z,y){
    return y<riverLevel+3.2&&fishingPierSpots.some(s=>Math.abs(z-s.z)<6.5&&(x-3)*s.side>0);
}

const fishingPierLength=6.1;
function fishingPierLayout(world){
    const DECK=.35,LEN=fishingPierLength; // настил над водой, м
    const level=riverLevel+DECK;
    const piers=[];
    for(const s of fishingPierSpots){
        // Урез воды на этом берегу: идём от середины реки к берегу.
        let x=3;
        for(let i=0;i<160&&surveyHeight(world,x,s.z)<riverLevel;i++)x+=s.side*.25;
        if(surveyHeight(world,x,s.z)<riverLevel)continue;
        // Начало настила — там, где берег поднялся до высоты настила.
        let e=0;while(e<6&&surveyHeight(world,x+s.side*e,s.z)<level-.03)e+=.1;
        const sx=x+s.side*e,dir=-s.side;// мостки идут в реку
        piers.push({x0:sx,z:s.z,dir,x1:sx+dir*LEN,deck:level,
            end:{x:sx+dir*(LEN-.6),z:s.z}});// место рыбака — у края настила
    }
    return piers;
}

// Сваи темнеют от воды, у самой кромки — зелёный налёт. Без новых текстур и отрисовок.
function wetPosts(material){
    if(!material||material.userData.wetPosts)return;
    material.userData.wetPosts=true;
    const before=material.onBeforeCompile,key=material.customProgramCacheKey?.();
    material.onBeforeCompile=function(shader,...args){
        before?.call(this,shader,...args);
        shader.vertexShader='varying vec3 pierWorld;\n'+shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\npierWorld=(modelMatrix*vec4(position,1.)).xyz;');
        shader.fragmentShader='varying vec3 pierWorld;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
            float tide=pierWorld.y-${riverLevel.toFixed(2)}+.035*sin(pierWorld.x*9.)+.03*sin(pierWorld.z*13.);
            float soaked=1.-smoothstep(.06,.24,tide);
            float slime=soaked*smoothstep(-.42,.05,tide);
            diffuseColor.rgb*=mix(vec3(1.),vec3(.46,.44,.42),soaked);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.050,.078,.026),.55*slime);`);
    };
    material.customProgramCacheKey=()=>'wet-posts'+(key||'');
    globalThis.WorldWeather?.patchSnow?.(material);   // зимой настил в снегу
}

function createFishingPiers(THREE,scene,world){
    const piers=fishingPierLayout(world),LEN=fishingPierLength,HALF=1.25;
    function deckAt(x,z){
        for(const p of piers){
            const along=(x-p.x0)*p.dir;
            if(along>=-.05&&along<=LEN&&Math.abs(z-p.z)<=HALF)return p.deck;
        }
        return null;
    }
    // Ближайшие мостки, с которых достаёт до точки на воде.
    function near(x,z,reach=13){
        let best=null,bd=reach;
        for(const p of piers){const d=Math.hypot(x-p.end.x,z-p.end.z);if(d<bd){bd=d;best=p;}}
        return best;
    }
    // Модель: в файле настил вдоль −Z… спуск на z≈−12, край настила на z≈−3.4, верх настила на y≈2.6.
    const group=new THREE.Group();group.name='fishing-piers';scene.add(group);
    new THREE.GLTFLoader().load('models/fishing-pier.glb',gltf=>{
        const src=gltf.scene;
        src.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;wetPosts(o.material);}});
        for(const p of piers){
            const m=src.clone(true);
            // Повернуть: край настила (−3.4) смотрит в реку, начало настила (−9.5) — на берегу.
            m.rotation.y=p.dir>0?Math.PI/2:-Math.PI/2;
            const w=new THREE.Group();w.add(m);
            // Начало ровного настила в модели — z≈−9.5; ставим его на берег, верх настила — на высоту deck.
            const startLocal=new THREE.Vector3(0,2.62,-9.5).applyEuler(m.rotation);
            w.position.set(p.x0-startLocal.x,p.deck-startLocal.y,p.z-startLocal.z);
            group.add(w);
        }
    },undefined,()=>{});
    return {piers,deckAt,near,group};
}
