'use strict';
// Грязь, которую колёса выносят на асфальт (26.12.2026): бурый след протектора и комья. Сколько её на шине — w.caked (mud-wheels.js).
// Полоса — та же сетка, что у следов резины (createSkidMarks, drift-fx.js), только с рисунком шашек.
// globalThis.roadMudAt(x,z) — сколько грязи лежит на дороге в этом месте, 0…1. Сцепление на ней считает road-grip.js.
const roadMud={cells:new Map(),clock:0,limit:6000,life:420};   // life — за сколько секунд без дождя грязь растаскивается втрое
const roadMudKey=(x,z)=>(Math.round(x*2)+16384)*32768+Math.round(z*2)+16384;
function roadMudAt(x,z){
    const c=roadMud.cells.size?roadMud.cells.get(roadMudKey(x,z)):null;
    return c?c.much*Math.exp((c.at-roadMud.clock)/roadMud.life):0;
}
function layRoadMud(x,z,much){
    const k=roadMudKey(x,z),now=Math.min(1,Math.max(much,roadMudAt(x,z)));
    roadMud.cells.delete(k);roadMud.cells.set(k,{much:now,at:roadMud.clock});
    if(roadMud.cells.size>roadMud.limit)roadMud.cells.delete(roadMud.cells.keys().next().value);
}
// Дождь смывает грязь за минуту-другую, под снегом её не видно.
function ageRoadMud(dt,wet=0){roadMud.clock+=dt*(1+9*wet);}
function mudCarryTexture(T){
    const c=document.createElement('canvas');c.width=64;c.height=256;
    const d=c.getContext('2d');let seed=41;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    d.fillStyle='rgba(255,255,255,.2)';d.fillRect(7,0,50,256);
    // Шашки шины: где-то отпечатались, где-то нет.
    for(let row=0;row<16;row++)for(const [x,w,shift] of [[8,13,0],[24,7,8],[33,7,0],[43,13,8]]){
        d.fillStyle='rgba(255,255,255,'+(.25+.7*rand()**.7).toFixed(2)+')';
        d.fillRect(x+rand()*2,row*16+shift%16+rand()*2,w,8+rand()*3);
    }
    // Комки по краям и мелкая крошка.
    for(let i=0;i<150;i++){
        const edge=rand()<.6,x=edge?(rand()<.5?4+rand()*8:52+rand()*8):rand()*64;
        d.fillStyle='rgba(255,255,255,'+(.4+.6*rand()).toFixed(2)+')';d.beginPath();d.arc(x,rand()*256,.6+rand()**3*3.4,0,7);d.fill();
    }
    const t=new T.CanvasTexture(c);t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t;
}
function createMudCarry(T,root,ground,{coarse=false,light=()=>1,hard=()=>true,clod=null}={}){
    let marks=null,shown=1;
    function drive(c,wheels,yaw,half,dt){
        const speed=c.v||0;
        for(const [i,w] of wheels.entries()){
            const much=w.contact&&w.caked>.05&&!(w.mud>.05)&&hard(w.x,w.z)?w.caked:0;
            if(!much){marks?.lift(i);continue;}
            if(!marks){
                if(typeof createSkidMarks!=='function')return;
                marks=createSkidMarks(T,root,ground,coarse?600:1400,{tone:[.082,.05,.028],map:mudCarryTexture(T),name:'road-mud'});
            }
            if(shown<=.02)marks.clear();
            shown=Math.max(shown,.6);
            marks.wheel(i,{x:w.x,z:w.z,yaw:yaw-(c.rig?.wheels[i]?.front?c.steer||0:0),half:half*1.15,dark:Math.min(1,much*1.5)});
            layRoadMud(w.x,w.z,Math.min(1,much*1.2));
            // Комья слетают с шины тем чаще, чем быстрее едешь.
            if(clod&&Math.abs(speed)>4&&Math.random()<dt*much*Math.min(18,Math.abs(speed))*.8)clod(w.x,w.z,yaw,w.x*Math.cos(yaw)-w.z*Math.sin(yaw)>c.x*Math.cos(yaw)-c.z*Math.sin(yaw)?1:-1,speed,much);
        }
    }
    function update(dt){
        const wx=globalThis.WorldWeather?.uniforms,wet=wx?.wxWet.value||0,snow=wx?.wxSnow.value||0;
        ageRoadMud(dt,wet);
        if(!marks)return;
        // Один множитель на всю сетку: дождь смывает след целиком, ночью он не светится.
        shown*=Math.exp(-dt*(wet*.012+1/1500));
        const m=marks.mesh.material;m.opacity=shown*(1-Math.min(1,snow));m.color.setScalar(.1+.9*light());
        if(shown<=.02&&marks.count)marks.clear();
    }
    return {drive,update,get marks(){return marks;}};
}
Object.assign(globalThis,{roadMudAt,createMudCarry});
if(typeof module!=='undefined')module.exports={roadMud,roadMudAt,layRoadMud,ageRoadMud,createMudCarry};
