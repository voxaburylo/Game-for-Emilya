'use strict';
// Cosmetic layer for the six passenger cars. Keep the drivetrain, controls,
// purchased race kits and tyre contact radii independent of the bodywork.
(()=>{
const prices={spoke:25,airfoil:50,nose:45,valance:45,hood:40,pipes:35,tint:25,lens:25,
    mats:15,covers:30,finish:30,second:30,decal:15,paint:30,rim:25};
const labels={
    spoke:['Турбіна','Роздвоєні спиці','Сітка','Ралі','Пелюстки','Промені'],
    airfoil:['Низький спойлер','Подвійне крило','Дуга','Спортивне крило'],
    nose:['Передній бампер','Передній бампер з решіткою'],valance:['Задній бампер','Дифузор'],
    hood:['Повітрозабірник'],pipes:['Дві труби','Чотири труби'],
    tint:['Димчасте скло','Синє скло'],lens:['Блакитні фари','Бурштинові фари','Лілові фари','Зелені фари'],
    mats:['Пісочні килимки','Червоні килимки','Сині килимки'],covers:['Медові чохли','Вишневі чохли','Морські чохли'],
    finish:['Матова фарба','Перламутр'],second:['Білий верх','Графітовий верх','Медовий верх','Бірюзовий верх'],
    decal:['Смуги','Полум’я','Зірки','Квіти','Лапки']
};
const roofs=[0,0xfaf4e4,0x202731,0xf9af35,0x179b9a],lights=[0,0x39caff,0xffad23,0xbc7aff,0x55fdb3];
const packs=[
    {paint:0xc0221d,rim:0x151515,spoke:2,airfoil:4,nose:2,pipes:2,second:2,decal:1,covers:2},
    {paint:0x2f8a3c,rim:0x151515,spoke:4,nose:1,hood:1,finish:1,lens:2,mats:1},
    {paint:0x2c5fb3,rim:0xb8b8b8,spoke:6,tint:1,finish:2,second:1,covers:1},
    {paint:0x7a3aa0,rim:0xd4a636,spoke:5,airfoil:3,lens:3,second:3,decal:3,mats:2,covers:2}
];
const names=['Гонка','Бездоріжжя','Місто','Свято'];
const keys=Object.keys(prices);
const normalize=values=>Object.fromEntries(keys.map(k=>[k,values[k]||0]));
const choose=(values,random)=>values[Math.floor(random()*values.length)];
function surprise(random=Math.random){
    const [paint,rim,second,lens,covers]=choose([
        [0x2c5fb3,0xf0f0f0,1,1,3],[0xc0221d,0x151515,2,2,2],[0xe86aa8,0xf0f0f0,1,3,2],
        [0x1d1f22,0xd4a636,3,2,1],[0xf2f2ee,0x151515,4,4,3],[0x7a3aa0,0xd4a636,3,3,1],
        [0xe0702a,0x151515,2,2,1],[0x7cc6e6,0xf0f0f0,1,1,3]],random);
    return normalize({paint,rim,second,lens,covers,mats:covers,spoke:choose([1,2,3,4,5,6],random),
        airfoil:choose([0,1,2,3,4],random),finish:choose([1,2],random),decal:choose([1,2,3,4,5],random),
        hood:choose([0,1],random),pipes:choose([0,1,2],random),tint:1});
}
// Calculate on a copy. Only individual parts go in the inventory, never the
// dice button or a pack ID, so a shared component cannot be billed twice.
function plan(r,values){
    const own=new Set(r.own||[]),patch={};
    let cost=0;
    for(const [key,value] of Object.entries(values)){
        if(!Object.hasOwn(prices,key)||value===(r[key]??0))continue;
        if(r[key]!=null)own.add(key+':'+r[key]);
        const part=key+':'+value;
        if(value&&!own.has(part)){own.add(part);cost+=prices[key];}
        patch[key]=value;
    }
    return {cost,changed:!!Object.keys(patch).length,apply(out){
        for(const [k,v] of Object.entries(patch))if(v)out[k]=v;else delete out[k];
        if(own.size)out.own=[...own];
    }};
}
const sections=[['pack'],['spoke'],['airfoil'],['nose','valance','hood','pipes'],['tint','lens'],['mats','covers'],['finish','second'],['decal']];
const titles=['Набори','Диски','Спойлери','Кузов','Скло та світло','Салон','Фарба','Наклейки'];
const dice='<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="5" width="38" height="38" rx="10" fill="#27684f"/><path stroke="white" stroke-width="6" stroke-linecap="round" d="M15 15h.1M33 15h.1M24 24h.1M15 33h.1M33 33h.1"/></svg>';
const pages=new WeakMap();
function render(body,g){
    const page=pages.get(g.car)||0,r=g.r,img=id=>g.thumb(g.car.model,id);
    const photo=(k,i)=>img(k+'-'+i);
    const tile=(html,on,price,key,label)=>g.big(html,on,price,key).replace('<button ','<button aria-label="'+label+'" ');
    const menu=sections.map(([k],i)=>`<button type="button" data-pick="page:${i}" aria-pressed="${i===page}" aria-label="${titles[i]}">${photo(k,k==='decal'?4:1)}</button>`);
    let html='<div class="style-menu">'+menu.join('')+'</div>';
    if(page===0){
        html+=tile(dice,false,0,'shuffle','Випадковий вигляд');
        packs.forEach((set,i)=>{
            const p=plan(r,normalize(set));
            html+=tile(photo('pack',i+1),!p.changed,p.cost,'pack:'+i,names[i]);
        });
    }else for(const k of sections[page]){
        labels[k].forEach((title,i)=>{
            const n=i+1,on=r[k]===n;
            html+=tile(photo(k,n),on,on?0:plan(r,{[k]:n}).cost,'look:'+k+':'+n,title);
        });
    }
    body.innerHTML=html;
    body.scrollTop=0;
}
function pick(b,k,v,g){
    if(g.car.farm||g.car.netTune)return;
    if(k==='page'){
        if(sections[v]){pages.set(g.car,+v);g.render();}
        return;
    }
    let values;
    if(k==='shuffle')values=surprise();
    else if(k==='pack'&&packs[v])values=normalize(packs[v]);
    else if(k==='look'){
        const n=Number(b.dataset.pick.split(':')[2]);
        if(!Object.hasOwn(labels,v)||!labels[v][n-1])return;
        values={[v]:g.r[v]===n?0:n};
    }else return;
    const p=plan(g.r,values);
    if((p.changed||k==='shuffle')&&g.charge(b,p.cost)){p.apply(g.r);g.apply();}
}
if(typeof document!=='undefined'){
    const sheet=document.createElement('style');
    sheet.textContent=`
#garage-ui .style-menu{display:grid;grid-template-columns:repeat(8,1fr);gap:4px;flex-basis:100%;max-width:570px}
#garage-ui .style-menu button{min-width:0;padding:0;background:#fff;border-radius:10px;border:2px solid #d5dacd;overflow:hidden}
#garage-ui .style-menu button[aria-pressed=true]{border-color:#23704b;box-shadow:0 0 0 1px #23704b}
#garage-ui .style-menu img{width:100%;height:44px;object-fit:cover;display:block}
#garage-ui:has(.style-menu) .gu-tabs{display:flex;flex-wrap:nowrap;overflow-x:auto;padding:4px;min-width:0}
#garage-ui:has(.style-menu) .gu-tabs button{width:46px;height:46px}
#garage-ui:has(.style-menu) .gu-body{max-height:min(46dvh,355px);padding-top:5px}
#garage-ui:has(.style-menu) .gu-big[data-pick=shuffle]{height:80px}
#garage-ui:has(.style-menu):has(.gu-try) .gu-tabs,
#garage-ui:has(.style-menu):has(.gu-try) .style-menu,
#garage-ui:has(.style-menu):has(.gu-try) .gu-big:not(.gu-trying),
#garage-ui:has(.style-menu) .gu-trying small{display:none}
#garage-ui:has(.style-menu):has(.gu-try) .gu-top{justify-content:flex-end}
#garage-ui:has(.style-menu) .gu-try{display:contents}
#garage-ui:has(.style-menu) .gu-try [data-trial=yes]{order:3}
#garage-ui:has(.style-menu) .gu-trying{order:2;outline:none}
#garage-ui:has(.style-menu) .gu-trying:not([data-pick=shuffle]){pointer-events:none}
#garage-ui:has(.style-menu):has(.gu-try) .gu-body{gap:12px;padding:5px 0 23px;min-height:0;align-items:center}
@media(max-height:480px){
 #garage-ui:has(.style-menu):has(.gu-try) .gu-top{position:absolute;right:14px;top:10px}
 #garage-ui:has(.style-menu):has(.gu-try) .gu-body{justify-content:flex-start}
 #garage-ui:has(.style-menu):has(.gu-try) .gu-coins{display:none}
}
`;
    document.head.append(sheet);
}

// Coordinates are in metres, from measurements of city/cars/*.glb in rest
// position. Forward is positive even for the reversed SUV. Mounts move with
// the suspension, never with the spinning hub or the steering angle.
// deck = distance behind origin / height of foot / half post separation.
// fascia = height followed by five pairs of body depths at increasing widths.
const fit={
    hatchback:{deck:[1.265,1.443,.45],bonnet:[1.275,.985,.37],belt:.96,
        front:[.36,1.909,1.883,1.846,1.797,1.695],back:[.36,1.867,1.848,1.832,1.78,1.688],lamp:[.68,.70,[1.748, 1.735, 1.722, 1.697, 1.645, 1.6, 1.564],[1.732, 1.719, 1.706, 1.68, 1.628, 1.576, 1.523],[1.714, 1.702, 1.689, 1.661, 1.608, 1.556, 1.503]],seat:[.38,.42,.07,.225]},
    Hybrid:{deck:[2.03,1.15,.41],bonnet:[1.59,.914,.276],belt:.94,
        front:[.38,2.23,2.2,2.096,2.015,1.89],back:[.38,2.184,2.184,2.184,2.17,2.127],lamp:[.68,.69,[2.08, 2.064, 2.043, 1.986, 1.929, 1.872, 1.815],[2.045, 2.029, 1.992, 1.94, 1.888, 1.836, 1.786],[2.005, 1.982, 1.931, 1.88, 1.83, 1.78, 1.695]],seat:[.38,.46,.24,.25]},
    suv:{deck:[1.78,1.843,.51],bonnet:[1.52,1.30,.20],belt:1.33,
        front:[.69,2.159,2.148,2.139,2.132,2.11],back:[.69,2.134,2.129,2.124,2.11,2.093],lamp:[.71,.93,[2.11, 2.109, 2.107, 2.104, 2.097, 2.089, 2.081],[2.095, 2.092, 2.088, 2.086, 2.086, 2.042, 2.034],[2.034, 2.03, 2.027, 2.023, 2.079, 2.035, 2.027]],seat:[.43,.79,.02,.496]},
    niva:{deck:[1.27,1.505,.41],bonnet:[1.22,.969,.11],belt:.99,
        front:[.485,1.712,1.711,1.672,1.652],back:[.485,1.882,1.882,1.853,1.837],lamp:[.6,.725,[1.619, 1.564, 1.576, 1.576, 1.567, 1.576, 1.571],[1.627, 1.581, 1.572, 1.571, 1.576, 1.606, 1.57],[1.608, 1.602, 1.595, 1.589, 1.582, 1.576, 1.565]],seat:[.37,.529,-.03,.344]},
    canyon:{deck:[2.56,1.319,.84],bonnet:[2.08,1.305,.16],belt:1.23,
        front:[.63,2.566,2.491,2.515,2.451,2.388],back:[.63,2.692,2.689,2.814,2.804,2.792],lamp:[.79,1.05,[2.424, 2.41, 2.392, 2.37, 2.34, 2.309, 2.277],[2.388, 2.365, 2.343, 2.314, 2.299, 2.285, 2.248],[2.378, 2.357, 2.336, 2.312, 2.284, 2.242, 2.176]],seat:[.43,.84,.31,.59]},
    raptor:{deck:[2.78,1.465,.90],bonnet:[2.34,1.427,.19],belt:1.4,
        front:[.72,2.797,2.801,2.746,2.663],back:[.72,2.952,3.077,3.077,3.067,3.061],lamp:[.855,1.13,[2.535, 2.512, 2.464, 2.438, 2.407, 2.364, 2.347],[2.514, 2.464, 2.464, 2.434, 2.404, 2.355, 2.312],[2.512, 2.485, 2.458, 2.429, 2.397, 2.344, 2.263]],seat:[.5,1.012,.28,.693]}
};
const stickers=new Map();
function sticker(T,id){
    if(stickers.has(id))return stickers.get(id);
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=192;
    const ctx=canvas.getContext('2d');
    function finish(color,line='#292237',width=5){
        ctx.lineJoin='round';ctx.strokeStyle=line;ctx.lineWidth=width;ctx.stroke();
        ctx.fillStyle=color;ctx.fill();
    }
    const circle=(x,y,r,color)=>{
        ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);finish(color);
    };
    if(id===2){
        for(const [scale,color] of [[1,'#c31420'],[.74,'#ff7322'],[.46,'#ffde4e']]){
            ctx.save();ctx.translate(18,96);ctx.scale(scale,scale);
            ctx.beginPath();ctx.moveTo(0,50);ctx.bezierCurveTo(110,102,300,10,475,26);
            ctx.bezierCurveTo(339,-13,193,51,208,9);ctx.bezierCurveTo(226,-24,286,-61,381,-79);
            ctx.bezierCurveTo(191,-63,140,19,112,-23);ctx.quadraticCurveTo(79,-70,0,-51);
            ctx.quadraticCurveTo(32,-12,0,50);finish(color,scale===1?'#fff1ba':color,6);ctx.restore();
        }
    }else for(let i=0;i<3;i++){
        ctx.save();ctx.translate(95+162*i,i===1?79:112);ctx.scale(i===1?1:.78,i===1?1:.78);ctx.rotate((i-1)*.28);
        if(id===3){
            ctx.beginPath();
            for(let j=0;j<10;j++){const a=j*Math.PI/5,r=j%2?36:78;ctx.lineTo(Math.sin(a)*r,-Math.cos(a)*r);}
            ctx.closePath();finish('#ffc842','#fffbe6',10);
        }else if(id===4){
            for(let j=0;j<6;j++){const a=Math.PI*j/3;circle(Math.cos(a)*48,Math.sin(a)*48,28,['#ff96af','#fff2fb','#ec99ff'][i]);}
            circle(0,0,28,'#ffc440');
        }else if(id===5){
            for(let j=0;j<4;j++){const a=(j-1.5)*.69;circle(Math.sin(a)*65,6-Math.cos(a)*56,16,'white');}
            ctx.beginPath();ctx.moveTo(0,52);ctx.bezierCurveTo(-83,98,-39,-15,0,-15);ctx.bezierCurveTo(39,-15,83,98,0,52);finish('white');
        }
        ctx.restore();
    }
    const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;stickers.set(id,t);return t;
}
// Paint in the original material, masked by the car's own atlas. Capture the
// rest matrix before carRig reparents the door, so decals open with the door.
function prepare(T,c,look,bodyNames){
    const spec=fit[c.model];if(!spec)return;
    const u=look.styleUniforms={
        vFinish:{value:0},vSecond:{value:new T.Color()},vRoof:{value:0},vTint:{value:0},vDecal:{value:0},
        vArt:{value:null},vBelt:{value:spec.belt}
    };
    c.mesh.updateMatrixWorld(true);
    const inv=c.mesh.matrixWorld.clone().invert();
    c.mesh.traverse(o=>{
        if(!o.isMesh)return;
        const name=o.material?.name;
        const glass=/^(Windows|windows1|steklo|stecloTon|RaptorM_Glass_WindowFront_Low1)$/.test(name);
        if(!glass&&!bodyNames.includes(name))return;
        if(glass)o.material=o.material.clone();
        const m=o.material,base=m.onBeforeCompile,cache=m.customProgramCacheKey();
        const local=new T.Matrix4().multiplyMatrices(inv,o.matrixWorld);
        if(carSpec(c).flip)local.premultiply(new T.Matrix4().makeScale(1,1,-1));
        const atlas=['suv','hatchback'].includes(c.model);
        const coord='varying vec3 vPanel;\n';
        m.customProgramCacheKey=()=>cache+'-style-'+(glass?'window':atlas?'atlas':'panel');
        m.onBeforeCompile=sh=>{
            base.call(m,sh);
            Object.assign(sh.uniforms,u,{styleMatrix:{value:local}});
            sh.vertexShader=coord+'uniform mat4 styleMatrix;\n'+sh.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\nvPanel=(styleMatrix*vec4(position,1.)).xyz;');
            const tint=`if(vTint>0. && vPanel.y>vBelt-.065){
                diffuseColor.rgb=mix(diffuseColor.rgb,vTint<1.5?vec3(.009,.018,.032):vec3(.019,.108,.185),.84);
                diffuseColor.a=max(diffuseColor.a,.86);
            }`;
            sh.fragmentShader=coord+'uniform float vFinish,vBelt,vTint,vRoof,vDecal;uniform vec3 vSecond;uniform sampler2D vArt;\n'+sh.fragmentShader;
            if(glass){
                sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n'+tint)
                    .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
                        if(vTint>0.&&vPanel.y>vBelt-.065)metalnessFactor=.14;`);
                return;
            }
            sh.fragmentShader=sh.fragmentShader
                .replace('#include <map_fragment>','float styleMask=0.;\n#include <map_fragment>')
                .replace('// style-paint',`
                    styleMask=k;
                    ${atlas?'if(k<.25){'+tint+'}':''}
                    if(vRoof>.5)diffuseColor.rgb=mix(diffuseColor.rgb,vSecond*(.81+.19*l),k*smoothstep(vBelt-.008,vBelt+.008,vPanel.y));
                    if(vDecal>.5&&k>.01){
                        float a=abs(vPanel.x);
                        float side=smoothstep(.48,.67,a);
                        vec2 uv=vec2(.5-vPanel.z/1.47,(vPanel.y-vBelt+.525)/.51);
                        if(vDecal<1.5){
                            float d=mix(abs(a-.16),abs(vPanel.y-vBelt+.19),side);
                            float stripe=1.-smoothstep(.052,.061,d)+smoothstep(.074,.08,d)*(1.-smoothstep(.09,.096,d));
                            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.97,.95,.89),k*stripe);
                        }else if(min(uv.x,uv.y)>0.&&max(uv.x,uv.y)<1.&&side>.8){
                            vec4 mark=texture2D(vArt,uv);
                            diffuseColor.rgb=mix(diffuseColor.rgb,mark.rgb,k*mark.a);
                        }
                    }
                    `)
                .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
                    if(vFinish>0.)roughnessFactor=mix(roughnessFactor,vFinish<1.5?.94:.23,styleMask);`)
                .replace('skyLight,gloss*','skyLight,(vFinish==1.?gloss*.09:gloss)*')
                .replace('#include <opaque_fragment>',`
                    if(vFinish>1.5){
                        float angle=1.-abs(dot(normalize(vViewPosition),normal));
                        outgoingLight=mix(outgoingLight,outgoingLight.brg*.73+vec3(.12,.08,.23),styleMask*(.15+.71*angle*angle));
                    }
                    #include <opaque_fragment>`);
        };
    });
}

// Batch the machined pieces into one draw per wheel, one for the body and
// one for upholstery. The wheel geometry is shared across all four hubs.
const finishes=new Map();
function batch(T,metal=true){
    const p=[],n=[],rgb=[],v=new T.Vector3(),color=new T.Color();
    function add(geo,paint,x,y,z,rx=0,ry=0,rz=0){
        geo.rotateX(rx);geo.rotateY(ry);geo.rotateZ(rz);geo.translate(x,y,z);
        const {position,normal}=geo.attributes;
        color.setHex(paint);
        for(let i=0;i<(geo.index?.count||position.count);i++){
            const j=geo.index?geo.index.getX(i):i;
            v.fromBufferAttribute(position,j);p.push(v.x,v.y,v.z);
            v.fromBufferAttribute(normal,j);n.push(v.x,v.y,v.z);
            rgb.push(color.r,color.g,color.b);
        }
        geo.dispose();
    }
    function bar(a,b,w,h,paint){
        const from=new T.Vector3(...a),to=new T.Vector3(...b);
        const d=to.clone().sub(from),mid=from.lerp(to,.5);
        const geo=new T.BoxGeometry(d.length()+.002,h,w);
        geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(1,0,0),d.normalize()));
        add(geo,paint,mid.x,mid.y,mid.z);
    }
    function box(w,h,d,paint,...at){add(new T.BoxGeometry(w,h,d),paint,...at);}
    function mesh(name){
        if(!p.length)return;
        const geo=new T.BufferGeometry();
        for(const [key,array] of [['position',p],['normal',n],['color',rgb]])geo.setAttribute(key,new T.Float32BufferAttribute(array,3));
        if(!finishes.has(metal))finishes.set(metal,new T.MeshStandardMaterial({vertexColors:true,metalness:metal?.36:0,roughness:metal?.39:.85,side:T.DoubleSide}));
        const obj=new T.Mesh(geo,finishes.get(metal));obj.name=name;obj.userData.kit=name;
        obj.castShadow=true;obj.receiveShadow=true;return obj;
    }
    return {add,box,bar,mesh};
}
const carbon=0x222832,alloy=0xced2d6,black=0x101319;
function wheelFace(T,id,paint){
    const b=batch(T);
    const disc=(r,d,x,c,segments=36)=>b.add(new T.CylinderGeometry(r,r,d,segments),c,x,0,0,0,0,Math.PI/2);
    const ring=(r,t,x,c)=>b.add(new T.TorusGeometry(r,t,6,40),c,x,0,0,0,Math.PI/2);
    disc(.697,.119,-.06,black);disc(.507,.012,.008,0x60656c);
    ring(.657,.039,.014,alloy);ring(.608,.021,.018,paint);
    const polar=(r,a,x=.056)=>[x,r*Math.cos(a),r*Math.sin(a)];
    const count=[0,10,5,8,12,5,18][id];
    for(let i=0;i<count;i++){
        const a=i*2*Math.PI/count;
        const line=(r,t,u,v,width)=>b.bar(polar(r,t),polar(u,v),width,width,paint);
        if(id===1)line(.12,a,.625,a+.39,.103);
        if(id===2){
            line(.11,a,.335,a,.112);
            for(const s of [-1,1])line(.32,a,.615,a+s*.25,.072);
        }
        if(id===3)for(const s of [-1,1])line(.14,a,.635,a+s*.59,.044);
        if(id===4){
            line(.13,a,.606,a,.115);
            const [,y,z]=polar(.545,a);
            b.add(new T.CylinderGeometry(.023,.023,.026,6),alloy,.108,y,z,0,0,Math.PI/2);
        }
        if(id===5)for(const s of [-1,1]){
            line(.12,a,.42,a+s*.32,.083);line(.42,a+s*.32,.62,a,.076);
        }
        if(id===6)line(.14,a,.613,a,.039);
    }
    disc(.202,.1,.065,paint);disc(.106,.024,.127,carbon);ring(.089,.014,.137,alloy);
    for(let i=0;i<5;i++){
        const [,y,z]=polar(.152,i*2*Math.PI/5);
        b.add(new T.CylinderGeometry(.026,.026,.024,6),alloy,.127,y,z,0,0,Math.PI/2);
    }
    return b.mesh('style-wheel');
}
function wheels(T,c,look,r){
    const code=[r.spoke,r.rim,!!r.race].join('/');
    if(look.wheelStyle===code)return;
    look.wheelStyle=code;
    look.faceGeometry?.dispose();look.faceGeometry=null;
    const face=r.spoke&&wheelFace(T,r.spoke,r.rim??0xbec4cb);
    if(face)look.faceGeometry=face.geometry;
    for(const w of c.rig.wheels){
        w.face?.removeFromParent();w.face=null;
        if(!face)continue;
        const s=Math.sign(w.pivot.position.x);
        const box=partBox(T,w.m);
        const half=w.sport?.visible?w.baseR*.431:(box.max.x-box.min.x)*.5;
        const o=w.face=face.clone();
        o.scale.setScalar(w.baseR);
        o.position.x=s*(half+.003);
        if(s<0)o.rotation.y=Math.PI;
        w.pivot.add(o);
    }
}
function exterior(T,s,r){
    const b=batch(T),paint=r.paint??0x414854,trim=r.rim??alloy;
    const [z,y,x]=s.deck;
    if(r.airfoil){
        const id=r.airfoil,h=[0,.147,.238,.204,.285][id],span=Math.max(x+.115,id===4?.855:.74);
        const blade=(height,bow,depth,c)=>{
            let last;
            for(let i=-6;i<=6;i++){
                const t=i/6,pt=[span*t,y+height+bow*(t*t-(x/span)**2),-z-.048*t*t];
                if(last)b.bar(last,pt,depth,.045,c);
                last=pt;
            }
        };
        for(const side of [-1,1]){
            b.box(.104,.035,.15,carbon,x*side,y,-z);
            b.box(.054,h+.024,.113,carbon,x*side,y+h/2,-z-.014);
            if(id===4||id===2)b.add(new T.CylinderGeometry(.145,.145,.028,12).scale(1,1,.52),paint,side*span,y+h-.05,-z-.04,Math.PI/2,0,Math.PI/2);
        }
        blade(h,id===3?.115:id===1?.022:0,id===1?.195:.145,id===4?carbon:paint);
        if(id===2)blade(h-.11,0,.18,carbon);
        if(id===4)blade(h+.023,0,.04,paint);
    }
    if(r.hood){
        const [at,top,tilt]=s.bonnet;
        const shape=new T.Shape();
        shape.moveTo(-.26,-.028);shape.lineTo(-.19,.094);shape.quadraticCurveTo(0,.117,.19,.094);
        shape.lineTo(.26,-.028);shape.closePath();
        const geo=new T.ExtrudeGeometry(shape,{depth:.399,bevelSegments:2,bevelSize:.009,bevelThickness:.01});
        geo.translate(0,0,-.20);
        b.add(geo,paint,0,top,at,tilt);
        b.box(.352,.071,.015,black,0,top+.048-.206*Math.sin(tilt),at+.216*Math.cos(tilt)+.05*Math.sin(tilt),tilt);
        for(let i=-4;i<=4;i++)b.box(.009,.058,.012,carbon,i*.036,top+.049-.206*Math.sin(tilt),at+.226*Math.cos(tilt)+.05*Math.sin(tilt),tilt);
    }
    for(const [id,profile,sign] of [[r.nose,s.front,1],[r.valance,s.back,-1]]){
        if(!id)continue;
        const [y,...path]=profile;
        for(const side of [-1,1]){
            let prev;
            path.forEach((u,i)=>{
                const pt=[side*[0,.30,.55,.70,.80][i],y,sign*(u+.035)];
                if(prev){
                    b.bar(prev,pt,.147,.154,id===1?paint:carbon);
                    const lip=([x,y,z])=>[x,y-.079,z+sign*.036];
                    b.bar(lip(prev),lip(pt),.17,.034,id===1?carbon:trim);
                }
                prev=pt;
            });
            if(id===1)b.box(.126,.047,.02,alloy,.39*side,y,sign*(path[1]+.114));
        }
        if(id===2)for(let i=-3;i<=3;i++){
            const z=path[0]+(path[1]-path[0])*Math.abs(i)*.32;
            b.box(.026,.136,.079,sign===1?alloy:black,i*.093,y,sign*(z+.097),.18*sign);
        }
    }
    if(r.pipes){
        const pipe=new T.LatheGeometry([[.048,-.12],[.063,-.12],[.067,.117],[.048,.119],[.048,-.12]].map(v=>new T.Vector2(...v)),24);
        for(const side of [-1,1])for(let i=0;i<r.pipes;i++){
            const x=(.54-i*.15)*side,y=s.back[0]-.086,z=-s.back[3]-(r.valance?.147:.06);
            b.add(pipe.clone(),alloy,x,y,z,-Math.PI/2);
            b.add(new T.CylinderGeometry(.05,.05,.16,20),black,x,y,z,-Math.PI/2);
        }
        pipe.dispose();
    }
    if(r.lens){
        // Follow the lens curvature at three heights. The narrow return at
        // the edges seats the coloured insert in the existing bezel.
        const [x,y,low,mid,high]=s.lamp;
        for(const sign of [-1,1]){
            const at=(i,row,h,offset)=>[sign*(x+(i-3)*.04),y+h,row[i]+offset];
            for(let i=1;i<=6;i++){
                for(const [row,h,depth,color] of [[low,-.034,.031,carbon],[mid,0,.047,lights[r.lens]],[high,.035,.031,carbon]]){
                    b.bar(at(i-1,row,h,.006),at(i,row,h,.006),.044,depth,color);
                }
                b.bar(at(i-1,mid,.006,.03),at(i,mid,.006,.03),.008,.01,0xfffdf7);
            }
        }
    }
    return b.mesh('style-body');
}

function interior(T,s,r){
    if(!r.covers&&!r.mats)return;
    const b=batch(T,false),[x,y,z,floor]=s.seat;
    const colors=[carbon,0xcd9053,0x9c2436,0x247494];
    function pad(w,h,d,c,x,y,z,lean=0){
        const shape=new T.Shape(),a=w/2,bh=h/2,l=Math.min(.038,bh*.6);
        shape.moveTo(-a+l,-bh);shape.lineTo(a-l,-bh);shape.quadraticCurveTo(a,-bh,a,-bh+l);
        shape.lineTo(a,bh-l);shape.quadraticCurveTo(a,bh,a-l,bh);shape.lineTo(-a+l,bh);
        shape.quadraticCurveTo(-a,bh,-a,bh-l);shape.lineTo(-a,-bh+l);shape.quadraticCurveTo(-a,-bh,-a+l,-bh);
        const geo=new T.ExtrudeGeometry(shape,{depth:d,bevelThickness:.01,bevelSize:.012,bevelSegments:2,curveSegments:3});
        b.add(geo.translate(0,0,-d/2),c,x,y,z,lean);
    }
    for(const side of [-1,1]){
        const cx=x*side;
        // Shell-only cars also need floor pans and rails under the seats.
        // Build them only on the two closed shells without an interior.
        if(s===fit.hatchback||s===fit.suv){
            b.box(.602,.046,1.16,carbon,cx,floor-.022,z+.19);
            if(r.covers)for(const dx of [-.155,.155])
                b.box(.048,y-floor-.045,.423,black,cx+dx,(y+floor-.045)/2,z);
        }
        if(r.covers){
            const c=colors[r.covers],lean=-.155;
            pad(.433,.42,.082,c,cx,y-.015,z,Math.PI/2);
            pad(.42,.505,.093,c,cx,y+.256,z-.185,lean);
            pad(.253,.146,.108,carbon,cx,y+.568,z-.226,lean);
            pad(.248,.39,.02,carbon,cx,y+.27,z-.131,lean);
            for(let i=-3;i<=3;i++)b.box(.006,.36,.004,c,cx+i*.034,y+.27,z-.109,lean);
            for(const dx of [-.17,.17])pad(.063,.397,.056,c,cx+dx,y+.274,z-.121,lean);
        }
        if(r.mats){
            const c=colors[r.mats];
            pad(.413,.464,.015,c,cx,floor+.016,z+.485,Math.PI/2);
            pad(.365,.412,.009,carbon,cx,floor+.031,z+.485,Math.PI/2);
            for(let i=-4;i<=4;i++)b.box(.324,.008,.015,c,cx,floor+.054,z+.485+i*.041);
        }
    }
    return b.mesh('style-cabin');
}
function dress(c,look,r,T){
    const s=fit[c.model],u=look.styleUniforms;
    if(!s||!u||!c.rig)return;
    u.vTint.value=r.tint||0;
    u.vFinish.value=r.finish||0;
    u.vRoof.value=r.second||0;
    u.vSecond.value.setHex(roofs[r.second]||0);
    u.vDecal.value=r.decal||0;
    u.vArt.value=r.decal>1?sticker(T,r.decal):null;
    look.headlight=lights[r.lens];
    if(c.rig.beam)c.rig.beam.color.setHex(look.headlight??0xffefcb);
    wheels(T,c,look,r);
    function update(key,fields,build){
        const tag=fields.map(k=>r[k]||0).join('/');
        if(look[key+'Code']===tag)return;
        look[key+'Code']=tag;
        const old=look[key];
        if(old){old.removeFromParent();old.geometry.dispose();}
        const obj=look[key]=build(T,s,r);
        if(!obj)return;
        if(carSpec(c).flip)obj.rotation.y=Math.PI;
        obj.position.y=look.rise||0;
        c.mesh.add(obj);
    }
    update('styleBody',['paint','rim','airfoil','nose','valance','hood','pipes','lens'],exterior);
    update('styleCabin',['mats','covers'],interior);
}
globalThis.CarStyle={fit,labels,normalize,packs,plan,surprise,prepare};
(globalThis.garagePlugins??=[]).push({
    tabs:{looks:{icon:dice,name:'Стиль автомобіля',explicit:true,render}},
    handles:k=>['page','look','pack','shuffle'].includes(k),pick,dress
});
})();
