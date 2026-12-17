'use strict';
// Гараж (17.12.2026): мебель для гаража, подъёмник, цвет ворот, поломки машины и ремонт с тюнингом.
//
// Мебель — модели Poly Haven (CC0, furniture/<id>/): тележка и ящик с инструментами, верстак, тиски,
// компрессор, сварка, насос, стеллажи, шина, канистра, масло, бочка, тачка, генератор, лампа.
// Подъёмник для машины собран здесь из простых форм (две стойки с лапами).
//
// Машина (street-cars.js) от сильного удара ломается: c.hp 100 → 0. Чем больше поломка, тем
// темнее и грязнее кузов, ниже 40 из-под капота идёт дым, ниже 35 машина еле едет.
// Если машина стоит в гараже (рядом с подъёмником, инструментами или воротами гаража),
// на панели появляется круглая кнопка с ключом. Она открывает окно гаража — только картинки:
// ремонт, цвет кузова, диски, мотор, подвеска, неон, спойлер. Всё сохраняется в
// earth.family.cars[ключ машины] (earth.js, carTune).
furnitureKinds.wallBack.push('steel_frame_shelves_02','worn_metal_rack','metal_office_desk');
furnitureKinds.tabletop.push('metal_tool_chest','bench_vice_01','oil_tin');
furnitureKinds.ceiling.push('hanging_industrial_lamp');
Object.assign(furnitureSpecial,{car_lift:250,tool_cart:60,metal_tool_chest:35,metal_office_desk:70,bench_vice_01:20,
    old_military_compressor:90,portable_welding_cart:80,tire_pump:15,industrial_storage_cart:45,steel_frame_shelves_02:40,
    worn_metal_rack:50,old_tyre:10,metal_jerrycan:10,oil_tin:5,barrel_03:15,hand_truck:25,portable_generator:70,
    hanging_industrial_lamp:30});

// Подъёмник: стойки по бокам (x = ±1,6 м), машина въезжает между ними вдоль Z.
const carLift={post:1.62,height:2.75};
Object.assign(globalThis.furnitureBuilds||(globalThis.furnitureBuilds={}),{
    car_lift(THREE,{metal}){
        const g=new THREE.Group();
        const blue=new THREE.MeshStandardMaterial({color:0x2d5d93,roughness:.42,metalness:.25});
        const steel=new THREE.MeshStandardMaterial({color:0x8d9296,roughness:.38,metalness:.85});
        const rubber=new THREE.MeshStandardMaterial({color:0x1d1e1f,roughness:.9});
        const yellow=new THREE.MeshStandardMaterial({color:0xe0b324,roughness:.5});
        const add=(geo,mat,x,y,z,parent=g)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);parent.add(m);return m;};
        const H=carLift.height,P=carLift.post;
        for(const s of [-1,1]){
            add(new THREE.BoxGeometry(.5,.02,.6),steel,s*P,.01,0);                         // плита в полу
            add(new THREE.BoxGeometry(.26,H,.3),blue,s*P,H/2,0);                           // стойка
            add(new THREE.BoxGeometry(.06,H-.3,.06),steel,s*(P-.16),H/2,0);                // направляющая
            add(new THREE.BoxGeometry(.12,.5,.16),yellow,s*(P+.18),1.1,0);                 // пульт
            add(new THREE.CylinderGeometry(.07,.07,.36,16),steel,s*(P+.05),H-.45,-.22);    // мотор
        }
        add(new THREE.BoxGeometry(2*P+.26,.16,.22),blue,0,H+.08,0);                        // перекладина
        // Лапы: каретка на стойке и две поворотные лапы с резиновыми пятками.
        const arms=new THREE.Group();arms.name='lift-arms';g.add(arms);
        for(const s of [-1,1]){
            add(new THREE.BoxGeometry(.2,.32,.34),steel,s*(P-.2),.2,0,arms);
            for(const e of [-1,1]){
                const arm=add(new THREE.BoxGeometry(.1,.07,1.15),steel,s*(P-.62),.09,e*.5,arms);
                arm.rotation.y=-s*e*.48;
                add(new THREE.CylinderGeometry(.075,.075,.06,16),rubber,s*(P-.9),.15,e*1.0,arms);
            }
        }
        return g;
    }
});
// Для общих столкновений (furniture.js solids): только стойки, середина свободна.
globalThis.carLiftSolids=(o,out)=>{
    if(o.id!=='car_lift')return false;
    const c=Math.cos(o.rot||0),s=Math.sin(o.rot||0);
    for(const side of [-1,1])out.push({x:o.x+c*side*carLift.post,z:o.z-s*side*carLift.post,hw:.2,hd:.22,rot:o.rot||0,tag:'furniture'});
    return true;
};

function createCarGarage(T,{scene,earth,furniture,collision,ground}){
    const garageTools=new Set(['car_lift','tool_cart','metal_tool_chest','metal_office_desk','old_military_compressor','portable_welding_cart','tire_pump','bench_vice_01']);
    const paints=[0xf2f2ee,0x1d1f22,0x9aa2a8,0xc0221d,0xe0702a,0xf2c230,0x2f8a3c,0x2c5fb5,0x7cc6e6,0x7a3aa0,0xe86aa8,0x5a3a22];
    const rims=[0xb8b8b8,0x151515,0xd4a636,0xb3261e,0x2b5fb3,0xf0f0f0];
    const neons=[0x2fa4ff,0xff3fb4,0x3dff6a,0xff8c1a,0xb05cff];
    const prices={paint:30,rim:25,engine:[0,60,120,200],low:40,neon:35,wing:50};
    // Средняя яркость краски в текстуре каждой модели (линейная), чтобы новый цвет не был темнее/светлее.
    const paintRef={hatchback:.09,Hybrid:.7,suv:.55};
    const texLoader=new T.TextureLoader(),masks={};
    const mask=model=>masks[model]??=(()=>{const t=texLoader.load('city/cars/'+model+'-paint.webp');t.flipY=false;return t;})();
    const bodyNames=['Hybrid','Hatchback','SUV_Body'],wheelNames=['Wheels3','SUV_Wheels'];
    let open=false,current=null,tab='fix',working=0,ui=null,dash=null;
    const record=c=>earth.family.cars?.[c.key];

    // ---------- вид машины ----------
    function tuneShader(mat,{mask:m,ref,rim}){
        const u={color:{value:new T.Color(1,1,1)},on:{value:0},dirt:{value:0}};
        mat.userData.tune=u;
        mat.onBeforeCompile=sh=>{
            sh.uniforms.tuneColor=u.color;sh.uniforms.tuneOn=u.on;sh.uniforms.tuneDirt=u.dirt;
            if(m)sh.uniforms.tuneMask={value:m};
            sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform vec3 tuneColor;uniform float tuneOn,tuneDirt;'+(m?'uniform sampler2D tuneMask;':''))
                .replace('#include <map_fragment>',`#include <map_fragment>
                {
                    float l=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
                    float k=${m?'texture2D(tuneMask,vMapUv).r':'smoothstep(.05,.16,l)'};
                    diffuseColor.rgb=mix(diffuseColor.rgb,tuneColor*pow(clamp(l/${ref.toFixed(3)},0.,1.6),.85),k*tuneOn);
                    float n=fract(sin(dot(floor(vMapUv*360.),vec2(12.9898,78.233)))*43758.5453);
                    diffuseColor.rgb*=1.-tuneDirt*(${rim?'.15':'.32'}+.25*step(.85,n));
                }`);
        };
        mat.customProgramCacheKey=()=>'car-tune-'+(m?'body':'rim')+ref;
        return u;
    }
    function own(c){
        // Свои материалы у купленной машины: остальные машины города их делят.
        if(c.look)return c.look;
        const look={body:[],rim:[],lowered:false,wing:null,neon:null,smoke:[]};
        c.mesh.traverse(o=>{
            if(!o.isMesh)return;
            const name=o.material?.name;
            if(bodyNames.includes(name)){o.material=o.material.clone();look.body.push(tuneShader(o.material,{mask:mask(c.model),ref:paintRef[c.model]||.5}));}
            else if(wheelNames.includes(name)){o.material=o.material.clone();look.rim.push(tuneShader(o.material,{ref:.32,rim:true}));}
        });
        c.look=look;
        return look;
    }
    function dress(c){
        if(!c?.mesh||!record(c))return;
        const r=record(c),look=own(c);
        r.hp??=100;
        for(const u of look.body){u.on.value=r.paint!==undefined?1:0;if(r.paint!==undefined)u.color.value.setHex(r.paint);u.dirt.value=(1-r.hp/100)*.8;}
        for(const u of look.rim){u.on.value=r.rim!==undefined?1:0;if(r.rim!==undefined)u.color.value.setHex(r.rim);u.dirt.value=(1-r.hp/100)*.5;}
        // Подвеска пониже: кузов (не колёса) опускается на 5 см.
        if(!!r.low!==look.lowered){
            look.lowered=!!r.low;
            for(const o of c.mesh.children)if(o!==look.neon&&!c.rig?.wheels.some(w=>w.pivot===o)&&!o.name.startsWith('wheel'))o.position.y+=look.lowered?-.05:.05;
        }
        wing(c,look,!!r.wing,r.paint);
        neon(c,look,r.neon);
        c.boost=boostOf(c);
    }
    function boostOf(c){
        const r=record(c);if(!r)return 1;
        const hp=r.hp??100;
        return (1+[0,.15,.3,.5][r.engine||0])*(hp<=0?.25:hp<35?.6:1);
    }
    // Спойлер: над задним краем крыши/багажника, высота найдена по точкам кузова.
    function wing(c,look,on,color){
        if(!on){if(look.wing)look.wing.visible=false;return;}
        if(!look.wing){
            const sign=c.model==='suv'?-1:1,rear=-sign*c.hd;
            let top=.9;
            c.mesh.updateMatrixWorld(true);
            c.mesh.traverse(o=>{
                if(!o.isMesh||!bodyNames.includes(o.material?.name))return;
                const p=o.geometry.attributes.position,v=new T.Vector3();
                for(let i=0;i<p.count;i+=3){
                    v.fromBufferAttribute(p,i);o.localToWorld(v);c.mesh.worldToLocal(v);
                    if(Math.abs(v.x)<.45&&Math.abs(v.z-rear)<.32)top=Math.max(top,v.y);
                }
            });
            const g=new T.Group(),mat=new T.MeshStandardMaterial({color:0x1b1c1e,roughness:.35,metalness:.2});
            const blade=new T.Mesh(new T.BoxGeometry(1.36,.035,.26),mat);blade.position.y=.2;blade.rotation.x=sign*.12;g.add(blade);
            for(const s of [-1,1]){
                const strut=new T.Mesh(new T.BoxGeometry(.04,.2,.1),mat);strut.position.set(s*.42,.1,0);g.add(strut);
                const end=new T.Mesh(new T.BoxGeometry(.03,.14,.3),mat);end.position.set(s*.69,.21,0);g.add(end);
            }
            g.position.set(0,top-.02,rear+sign*.22);
            g.traverse(o=>{if(o.isMesh)o.castShadow=true;});
            c.mesh.add(g);look.wing=g;look.wingMat=mat;
        }
        look.wing.visible=true;
        look.wingMat.color.setHex(color??0x1b1c1e);
    }
    // Неон: мягкое светящееся пятно на земле под машиной (без настоящего света — так быстрее).
    let glowTex=null;
    function neon(c,look,color){
        if(!color){if(look.neon)look.neon.visible=false;return;}
        if(!look.neon){
            if(!glowTex){
                const cv=document.createElement('canvas');cv.width=cv.height=128;
                const x=cv.getContext('2d'),g=x.createRadialGradient(64,64,6,64,64,64);
                g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.55,'rgba(255,255,255,.45)');g.addColorStop(1,'rgba(255,255,255,0)');
                x.fillStyle=g;x.fillRect(0,0,128,128);glowTex=new T.CanvasTexture(cv);
            }
            const m=new T.Mesh(new T.PlaneGeometry(c.hw*2+1.8,c.hd*2+1.6),new T.MeshBasicMaterial({map:glowTex,transparent:true,depthWrite:false,opacity:.85,toneMapped:false}));
            m.rotation.x=-Math.PI/2;m.position.y=.13;m.renderOrder=2;
            // Светящиеся трубки под порогами — их видно и днём.
            const tube=new T.MeshBasicMaterial({toneMapped:false});
            for(const s of [-1,1]){
                // Плоскость повёрнута: её ось Y идёт вдоль машины, ось Z — вверх.
                const t=new T.Mesh(new T.CylinderGeometry(.025,.025,c.hd*1.5,8),tube);
                t.position.set(s*(c.hw-.18),0,.06);m.add(t);
            }
            m.userData.tube=tube;
            c.mesh.add(m);look.neon=m;
        }
        look.neon.visible=true;look.neon.material.color.setHex(color);look.neon.userData.tube.color.setHex(color);
    }
    // Дым из-под капота у сильно побитой машины.
    let smokeTex=null;
    function smoke(c,dt){
        const r=record(c),look=c.look;if(!r||!look)return;
        const hp=r.hp??100;
        if(!smokeTex){
            const cv=document.createElement('canvas');cv.width=cv.height=64;
            const x=cv.getContext('2d'),g=x.createRadialGradient(32,32,2,32,32,32);
            g.addColorStop(0,'rgba(90,90,90,.85)');g.addColorStop(1,'rgba(90,90,90,0)');x.fillStyle=g;x.fillRect(0,0,64,64);
            smokeTex=new T.CanvasTexture(cv);
        }
        const sign=c.model==='suv'?-1:1;
        look.puff=(look.puff||0)-dt;
        if(hp<40&&look.puff<=0&&look.smoke.length<14){
            look.puff=.18+hp/120;
            const s=new T.Sprite(new T.SpriteMaterial({map:smokeTex,transparent:true,depthWrite:false,opacity:.7}));
            const p=carPoint(c,(Math.random()-.5)*.6,sign*(c.hd-.55));
            s.position.set(p.x,c.mesh.position.y+1.05,p.z);s.scale.setScalar(.35);s.userData.age=0;
            scene.add(s);look.smoke.push(s);
        }
        for(const s of [...look.smoke]){
            s.userData.age+=dt;s.position.y+=dt*.7;s.scale.setScalar(.35+s.userData.age*.9);
            s.material.opacity=.7*(1-s.userData.age/2.2);
            if(s.userData.age>2.2){scene.remove(s);s.material.dispose();look.smoke.splice(look.smoke.indexOf(s),1);}
        }
    }

    // ---------- где гараж ----------
    function liftUnder(c){
        for(const o of furniture.items||[]){
            if(o.id!=='car_lift'||!o.obj?.visible)continue;
            const dx=c.x-o.x,dz=c.z-o.z,cs=Math.cos(o.rot||0),sn=Math.sin(o.rot||0);
            if(Math.abs(dx*cs-dz*sn)<1&&Math.abs(dx*sn+dz*cs)<2.4)return o;
        }
        return null;
    }
    function inGarage(c){
        for(const o of furniture.items||[])if(garageTools.has(o.id)&&o.obj?.visible&&Math.hypot(c.x-o.x,c.z-o.z)<5.5)return true;
        for(const w of earth.walls.values())if(w.gate&&Math.hypot(c.x-(w.x+.5),c.z-w.z)<7)return true;
        return false;
    }

    // ---------- окно гаража ----------
    const css=document.createElement('style');
    css.textContent=`
#garage-key{position:fixed;z-index:91;left:50%;margin-left:-37px;bottom:calc(84px + env(safe-area-inset-bottom));width:74px;height:74px;border-radius:50%;
 border:3px solid #fff;background:#d8892b;box-shadow:0 6px 18px #0005;display:grid;place-items:center;padding:0;animation:garage-pulse 1.6s infinite}
#garage-key svg{width:44px;height:44px}
@keyframes garage-pulse{50%{transform:scale(1.08)}}
#garage-hp{position:fixed;z-index:90;left:max(12px,env(safe-area-inset-left));top:calc(max(10px,env(safe-area-inset-top)) + 150px);display:flex;gap:6px;align-items:center;
 background:#14271ddb;border-radius:14px;padding:6px 9px;pointer-events:none}
#garage-hp svg{width:24px;height:24px}#garage-hp i{display:block;width:84px;height:12px;border-radius:7px;background:#ffffff33;overflow:hidden}
#garage-hp b{display:block;height:100%;border-radius:7px;transition:width .4s,background .4s}
#garage-ui{position:fixed;z-index:95;left:50%;transform:translateX(-50%);bottom:0;width:min(100vw,760px);box-sizing:border-box;background:#fbfaf5f7;
 border-radius:22px 22px 0 0;box-shadow:0 -8px 28px #0004;padding:10px 12px max(12px,env(safe-area-inset-bottom));font:700 15px system-ui;color:#24302a}
#garage-ui[hidden],#garage-key[hidden],#garage-hp[hidden]{display:none}
#garage-ui .gu-top{display:flex;gap:8px;align-items:center}
#garage-ui .gu-top{flex-wrap:wrap}
#garage-ui .gu-tabs{display:flex;gap:6px;flex:1;overflow-x:auto;scrollbar-width:none}
#garage-ui button{font:inherit;color:inherit;cursor:pointer}
#garage-ui .gu-tabs button{flex:0 0 auto;width:58px;height:58px;border-radius:16px;border:2px solid #dfe3d6;background:#fff;display:grid;place-items:center;padding:0}
#garage-ui .gu-tabs button svg{width:36px;height:36px}
#garage-ui .gu-tabs button[aria-pressed=true]{border-color:#3d7a52;background:#e6f1e8;box-shadow:0 0 0 2px #3d7a52}
#garage-ui .gu-close{width:50px;height:50px;border-radius:50%;border:0;background:#eef1e8;font-size:24px}
#garage-ui .gu-coins{background:#f3e2a9;border-radius:12px;padding:6px 10px;white-space:nowrap}
#garage-ui .gu-body{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;padding:14px 2px 4px;min-height:96px;align-items:center}
#garage-ui .gu-dot{width:58px;height:58px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 2px #cfd6c6;padding:0;position:relative}
#garage-ui .gu-dot[aria-pressed=true]{box-shadow:0 0 0 4px #3d7a52}
#garage-ui .gu-dot small,#garage-ui .gu-big small{position:absolute;left:50%;transform:translateX(-50%);bottom:-18px;font-size:12px;color:#2f6b45;white-space:nowrap}
#garage-ui .gu-big{position:relative;min-width:92px;height:84px;border-radius:18px;border:2px solid #dfe3d6;background:#fff;display:grid;place-items:center;padding:4px 10px}
#garage-ui .gu-big svg{width:54px;height:54px}
#garage-ui .gu-big[aria-pressed=true]{border-color:#3d7a52;box-shadow:0 0 0 3px #3d7a52}
#garage-ui .gu-short{animation:garage-no .4s}
@keyframes garage-no{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
#garage-ui .gu-bar{width:min(70vw,320px);height:22px;border-radius:12px;background:#e3e6dc;overflow:hidden}
#garage-ui .gu-bar b{display:block;height:100%;border-radius:12px}
#garage-ui .gu-off{background:repeating-linear-gradient(45deg,#fff 0 8px,#e5e5e5 8px 16px)}
#garage-ui .gu-off:after{content:'';position:absolute;left:8px;right:8px;top:50%;height:4px;background:#c4432f;transform:rotate(-45deg);border-radius:2px}
#garage-ui .gu-spin svg{animation:garage-spin .7s linear infinite}@keyframes garage-spin{to{transform:rotate(360deg)}}
body.garage-open #autoDash,body.garage-open #car-drive{display:none!important}
@media (max-width:620px){#garage-ui .gu-tabs{order:3;flex-basis:100%;justify-content:space-between}#garage-ui .gu-coins{margin-left:auto}
 #garage-ui .gu-tabs button{width:48px;height:50px;border-radius:13px}#garage-ui .gu-tabs button svg{width:30px;height:30px}}
`;
    document.head.append(css);
    const wrench='<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M31 6a10 10 0 0 0-9.3 13.6L7.5 33.8a3.6 3.6 0 0 0 5.1 5.1l14.2-14.2A10 10 0 0 0 40.6 15l-6 6-6.3-1.4-1.4-6.3 6-6A10 10 0 0 0 31 6Z" fill="#fff" stroke="#3a2a18" stroke-width="2.2" stroke-linejoin="round"/></svg>';
    const ICONS={
        fix:wrench.replace('#fff','#f4c45a'),
        paint:'<svg viewBox="0 0 48 48"><path d="M10 30c0-9 6-20 14-20s14 11 14 20a14 14 0 0 1-28 0Z" fill="#e2493b"/><circle cx="18" cy="28" r="4" fill="#3f86d8"/><circle cx="30" cy="27" r="4" fill="#f2c230"/><circle cx="24" cy="36" r="4" fill="#2f8a3c"/></svg>',
        rim:'<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="#222"/><circle cx="24" cy="24" r="13" fill="#c9cdd1"/><g stroke="#7d8388" stroke-width="3.2">'+[0,72,144,216,288].map(a=>`<path d="M24 24 L${(24+12*Math.cos(a*Math.PI/180)).toFixed(1)} ${(24+12*Math.sin(a*Math.PI/180)).toFixed(1)}"/>`).join('')+'</g><circle cx="24" cy="24" r="3.5" fill="#555"/></svg>',
        engine:'<svg viewBox="0 0 48 48"><path d="M24 4c4 8 12 12 12 24a12 12 0 0 1-24 0c0-6 3-9 5-12 1 4 3 6 5 6-1-8 2-13 2-18Z" fill="#f08a24"/><path d="M24 22c2 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4 1-6 1-9Z" fill="#ffd34a"/></svg>',
        low:'<svg viewBox="0 0 48 48"><path d="M6 28c2-6 8-9 14-9h8c6 0 11 3 14 9v4H6Z" fill="#3f86d8"/><circle cx="14" cy="34" r="5" fill="#222"/><circle cx="34" cy="34" r="5" fill="#222"/><path d="M24 4v10m-5-5 5 5 5-5" stroke="#2f6b45" stroke-width="3.5" fill="none" stroke-linecap="round"/></svg>',
        neon:'<svg viewBox="0 0 48 48"><ellipse cx="24" cy="36" rx="20" ry="7" fill="#ff3fb4" opacity=".6"/><path d="M6 26c2-6 8-9 14-9h8c6 0 11 3 14 9v4H6Z" fill="#555"/><circle cx="14" cy="31" r="4.5" fill="#222"/><circle cx="34" cy="31" r="4.5" fill="#222"/></svg>',
        wing:'<svg viewBox="0 0 48 48"><path d="M4 32c2-6 8-9 14-9h10c6 0 11 3 14 9v4H4Z" fill="#3f86d8"/><path d="M30 14h16v4H30z" fill="#222"/><path d="M36 18v6m6-6v6" stroke="#222" stroke-width="3"/></svg>',
    };
    const coinSvg='<svg viewBox="0 0 24 24" width="18" height="18" style="vertical-align:-3px"><circle cx="12" cy="12" r="10" fill="#e9b93a" stroke="#a87a12" stroke-width="2"/><text x="12" y="16.5" font-size="12" text-anchor="middle" fill="#6b4a06" font-weight="800">₵</text></svg>';
    const tabNames={fix:'Ремонт',paint:'Цвет',rim:'Диски',engine:'Мотор',low:'Подвеска',neon:'Неон',wing:'Спойлер'};
    function build(){
        if(ui)return;
        ui=document.createElement('section');ui.id='garage-ui';ui.hidden=true;ui.setAttribute('aria-label','Гараж');
        ui.innerHTML=`<div class="gu-top"><div class="gu-tabs">${Object.keys(ICONS).map(k=>`<button type="button" data-tab="${k}" aria-label="${tabNames[k]}">${ICONS[k]}</button>`).join('')}</div>
<span class="gu-coins"></span><button type="button" class="gu-close" aria-label="Закрыть">✕</button></div><div class="gu-body"></div>`;
        document.body.append(ui);
        dash=document.createElement('div');
        dash.innerHTML=`<button type="button" id="garage-key" hidden aria-label="Гараж">${wrench}</button>
<div id="garage-hp" hidden>${wrench.replace('#fff','#f4c45a')}<i><b></b></i></div>`;
        document.body.append(dash);
        dash.querySelector('#garage-key').onclick=()=>show(true);
        ui.querySelector('.gu-close').onclick=()=>show(false);
        ui.addEventListener('click',e=>{
            const b=e.target.closest('button');if(!b)return;
            if(b.dataset.tab){tab=b.dataset.tab;render();return;}
            if(b.dataset.pick!==undefined)pick(b,b.dataset.pick);
        });
    }
    function show(on){
        build();
        open=!!on&&!!current;ui.hidden=!open;
        document.body.classList.toggle('garage-open',open);
        if(open)render();
    }
    const dot=(color,on,price,val)=>`<button type="button" class="gu-dot" style="background:#${color.toString(16).padStart(6,'0')}" data-pick="${val}" aria-pressed="${on}">${price?`<small>₵ ${price}</small>`:''}</button>`;
    const big=(svg,on,price,val,extra='')=>`<button type="button" class="gu-big ${extra}" data-pick="${val}" aria-pressed="${on}">${svg}${price?`<small>₵ ${price}</small>`:''}</button>`;
    const flames=n=>`<svg viewBox="0 0 ${Math.max(1,n)*20} 48">${Array.from({length:Math.max(1,n)},(_,i)=>`<g transform="translate(${i*20-14},0) scale(.85)">${n?ICONS.engine.replace(/<\/?svg[^>]*>/g,''):'<circle cx="24" cy="26" r="8" fill="#bbb"/>'}</g>`).join('')}</svg>`;
    function render(){
        if(!ui||!current)return;
        const r=record(current),coins=earth.family.coins;
        ui.querySelector('.gu-coins').innerHTML=coinSvg+' '+coins;
        for(const b of ui.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
        const body=ui.querySelector('.gu-body'),hp=r.hp??100;
        if(tab==='fix'){
            const cost=repairCost(r);
            body.innerHTML=`<div class="gu-bar"><b style="width:${hp}%;background:${hpColor(hp)}"></b></div>`+
                (working?big(wrench.replace('#fff','#f4c45a'),false,0,'','gu-spin'):hp<100?big(wrench.replace('#fff','#f4c45a'),false,cost,'fix'):big('<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="#3d9a5a"/><path d="m14 24 7 7 13-14" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',true,0,''));
        }else if(tab==='paint')body.innerHTML=dot(0xcccccc,r.paint===undefined,0,'paint:-').replace('class="gu-dot"','class="gu-dot gu-off"')+paints.map(c=>dot(c,r.paint===c,prices.paint,'paint:'+c)).join('');
        else if(tab==='rim')body.innerHTML=rims.map((c,i)=>dot(c,i?r.rim===c:r.rim===undefined,i?prices.rim:0,'rim:'+(i?c:'-'))).join('');
        else if(tab==='engine')body.innerHTML=[0,1,2,3].map(n=>big(flames(n),(r.engine||0)===n,n?prices.engine[n]:0,'engine:'+n)).join('');
        else if(tab==='low')body.innerHTML=big(ICONS.low.replace('<path d="M24 4v10m-5-5 5 5 5-5" stroke="#2f6b45" stroke-width="3.5" fill="none" stroke-linecap="round"/>',''),!r.low,0,'low:0')+big(ICONS.low,!!r.low,prices.low,'low:1');
        else if(tab==='neon')body.innerHTML=dot(0xcccccc,!r.neon,0,'neon:0').replace('class="gu-dot"','class="gu-dot gu-off"')+neons.map(c=>dot(c,r.neon===c,prices.neon,'neon:'+c)).join('');
        else if(tab==='wing')body.innerHTML=big(ICONS.wing.replace(/<path d="M30[^>]*\/><path d="M36[^>]*\/>/,''),!r.wing,0,'wing:0')+big(ICONS.wing,!!r.wing,prices.wing,'wing:1');
    }
    const hpColor=hp=>hp>66?'#3d9a5a':hp>33?'#e0a12a':'#d2473a';
    const repairCost=r=>Math.max(5,Math.ceil((100-(r.hp??100))*.8));
    function charge(b,price){
        if(!price)return true;
        if(earth.family.coins<price||!earth.pay(price)){b.classList.remove('gu-short');void b.offsetWidth;b.classList.add('gu-short');return false;}
        return true;
    }
    function pick(b,what){
        const c=current,r=record(c);if(!c||!r||working)return;
        const [k,v]=what.split(':');
        if(k==='fix'){
            if(!charge(b,repairCost(r)))return;
            working=2.6;render();return;
        }
        const val=v==='-'||v==='0'?undefined:k==='engine'?+v:k==='low'||k==='wing'?true:+v;
        const same=r[k]===val||(!r[k]&&!val);
        if(same)return;
        const price=val===undefined?0:k==='engine'?Math.max(0,prices.engine[val]-prices.engine[r.engine||0]):prices[k];
        if(!charge(b,price))return;
        if(val===undefined)delete r[k];else r[k]=val;
        dress(c);earth.save();render();
    }

    // ---------- каждый кадр, пока игрок за рулём ----------
    let raise=0;
    function drive(c,dt,seated){
        current=c;build();
        const r=record(c);if(!r)return;
        if(!c.look)dress(c);
        r.hp??=100;
        // Удар: чем быстрее, тем сильнее поломка (лёгкий толчок не считается).
        if(c.impact){
            const dmg=Math.max(0,(c.impact-2.2)*7);c.impact=0;
            if(dmg>0){r.hp=Math.max(0,r.hp-dmg);dress(c);earth.save();}
        }
        if(working>0){
            working-=dt;
            if(working<=0){working=0;r.hp=100;dress(c);earth.save();render();}
        }
        // Машина на подъёмнике едет вверх, пока её чинят.
        const lift=liftUnder(c),want=working>0&&lift?1.15:0;
        raise+=(want-raise)*(1-Math.exp(-2.2*dt));
        if(lift){const arms=lift.obj.getObjectByName('lift-arms');if(arms)arms.position.y=raise;}
        if(raise>.002)c.mesh.position.y+=raise;
        c.raised=raise;   // для проверки
        smoke(c,dt);
        const here=seated&&Math.abs(c.v)<.4&&inGarage(c);
        dash.querySelector('#garage-key').hidden=open||!here;
        const bar=dash.querySelector('#garage-hp');
        bar.hidden=!seated||open;
        const fill=bar.querySelector('b');fill.style.width=r.hp+'%';fill.style.background=hpColor(r.hp);
        if(open&&(!here&&!working))show(false);
        if(!seated){current=null;dash.querySelector('#garage-key').hidden=true;bar.hidden=true;if(open)show(false);}
    }
    // Камера, пока открыто окно: сбоку спереди, чтобы видеть цвет и колёса.
    function view(c){
        if(!open)return null;
        // На узком экране (телефон стоя) камера дальше, чтобы машина влезла целиком.
        const far=innerWidth<innerHeight?1.75:1,sign=c.model==='suv'?-1:1,eye=carPoint(c,3.6*far,sign*3.6*far),y=c.mesh.position.y-(c.raised||0);
        return {eye:{x:eye.x,y:y+1.9*far,z:eye.z},aim:{x:c.x,y:y+.7,z:c.z}};
    }
    // Ворота гаража: карточки для меню стройки (build-menu.js, раздел «Гараж»).
    const gateNames={steel:'Серые',white:'Белые',graphite:'Графит',red:'Красные',green:'Зелёные',blue:'Синие',wood:'Дуб'};
    function gateArt(id){
        const look=globalThis.garageGateStyles?.[id],fill=look==='oak'?'#b78a55':'#'+look[0].toString(16).padStart(6,'0');
        const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 86 68"><rect width="86" height="68" fill="#d9d2c5"/><rect x="10" y="8" width="66" height="60" fill="#5b5148"/><rect x="14" y="12" width="58" height="56" fill="${fill}"/>${[22,32,42,52,62].map(y=>`<path d="M14 ${y}h58" stroke="#0004" stroke-width="1.4"/>`).join('')}<rect x="38" y="56" width="10" height="2.4" rx="1" fill="#283840"/></svg>`;
        return 'data:image/svg+xml,'+encodeURIComponent(svg);
    }
    function gateItems(){
        const now=earth.family.gateStyle||'steel';
        return Object.keys(gateNames).map(id=>({id:'gate:'+id,label:gateNames[id],img:gateArt(id),price:id==='steel'||id===now?'':'₵ 20',on:id===now,
            run(){
                if(id===now)return;
                if(id!=='steel'&&(earth.family.coins<20||!earth.pay(20)))return;
                if(id==='steel')delete earth.family.gateStyle;else earth.family.gateStyle=id;
                earth.save();
            }}));
    }
    return {dress,drive,view,gateItems,close:()=>show(false),get open(){return open;},inGarage};
}
