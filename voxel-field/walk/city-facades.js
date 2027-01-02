'use strict';
// Боковые и задние стены готовых домов (city-models.js). Модели рисовали только спереди, поэтому
// сбоку и сзади стояли огромные голые стены. Здесь к ним добавлены пластиковые окна с подоконниками,
// каменный цоколь, водосточные трубы, задняя дверь и кондиционеры, как у настоящих городских домов.
//
// Размеры сняты с моделей (31.12.2026). Стена: сторона (R — правая, L — левая, B — задняя), расстояние
// плоскости от середины дома, край слева и справа, высота карниза, столбцы и ряды окон (середины).
// Координата вдоль стены идёт слева направо, если смотреть на эту стену снаружи.
const cityModelWalls=(()=>{
    const wall=(side,z,from,to,top,cols,rows,more={})=>({side,z,from,to,top,cols,rows,...more});
    return {
        stone:[wall('L',5.06,-5.1,5.4,10.3,[-3.4,.2,3.6],[7.6,5.2,2])],
        'corner-shop':[wall('R',2.24,-5.4,5.9,7.9,[-1.3,1.6,4.3],[5.9,2.8],{plinth:false}),
            wall('L',3.32,-5.9,5.4,7.9,[-4.3,-1.2,1.9],[5.9,2.8],{plinth:false}),
            wall('B',5.83,-2.2,3.4,7.9,[-.9,2.1],[5.9,2.8],{plinth:false,air:1})],
        twin:[wall('R',3.95,-4,5.3,7.4,[-2.4,.6,3.5],[5,2]),
            wall('L',4.14,-5.3,4,8.7,[-3.6,-.6,2.4],[7,4.4,1.9]),
            wall('B',5.47,-3.9,3.9,7.4,[-2.9,-1.1,1.1,2.9],[5,2],{door:2,air:0})],
        brick:[wall('R',2.6,-6.5,6.9,8.5,[-4.3,-.2,4],[6.9,4.6,2]),
            wall('L',2.6,-6.9,6.5,8.5,[-4,.2,4.3],[6.9,4.6,2]),
            wall('B',6.84,-2.55,2.5,8.4,[-1.25,1.2],[6.9,4.6,2],{door:1,air:0})],
        flowers:[wall('R',3.62,-3.4,6.8,9.9,[-1.6,4.4],[8.2,5.3,2.2]),
            wall('L',3.62,-6.8,3.4,9.9,[-4.4,1.6],[8.2,5.3,2.2]),
            wall('B',6.72,-3.6,3.6,9.2,[-2.3,0,2.3],[7.9,5.1,2.1],{door:1,air:2})],
        red:[wall('R',4.2,-7.4,8,10.3,[-5,-1.6,1.8,5.4],[9,6.4,2.2]),
            wall('L',4.2,-8,7.4,10.3,[-5.4,-1.8,1.6,5],[9,6.4,2.2]),
            wall('B',7.96,-4.2,4.2,10.7,[-2.7,0,2.7],[9,6.4,2.2],{door:1,air:0})],
        tiled:[wall('R',3,-6.6,6.9,7.1,[-4.4,0,4.4],[5,1.8],{plinth:false}),
            wall('L',1.93,-6.9,6.6,7.1,[-4.8,-.5,3.8],[5],{plinth:false}),
            wall('B',6.97,-2.9,1.9,7.1,[-1.7,.7],[5,1.8],{plinth:false,air:1})],
        townhouse:[wall('L',4.15,-3.9,3.9,9.2,[-2,1.9],[7.7,5,1.9]),
            wall('B',4.02,-4,4,9.2,[-2.6,0,2.6],[7.7,5,1.9],{door:1,air:2})],
        narrow:[wall('R',3.93,-2.5,2.5,9.2,[0],[7.7,5,1.9]),wall('L',3.93,-2.5,2.5,9.2,[0],[7.7,5,1.9]),
            wall('B',2.64,-3.8,3.8,9.2,[-2.4,0,2.4],[7.7,5,1.9],{door:1,air:0})],
        hotel:[wall('R',8.6,-6,7.4,9.6,[-4,-.9,2.2,5.3],[7.8,5,2]),
            wall('L',8.83,-4.9,6.3,9.1,[-3.2,.6,4.3],[7.4,4.8,2]),
            wall('B',7.71,-8.5,-4.9,9.5,[-6.7],[7.6,4.8,2]),
            wall('B',9.75,-4.6,-1,9.5,[-2.8],[7.6,4.8]),
            wall('B',7.71,-.6,5.4,9.5,[1,3.9],[7.6,4.8,2],{door:0,air:1})]
    };
})();

// Щиты поверх надписей на фото: цвет, кромка, середина x и y, плоскость фасада z, ширина, высота.
const cityModelBoards={
    twin:[[0x2f3b3a,0x9c8455,-2.2,3.08,4.2,3.6,.62],[0xb7a690,0x8f7d69,-2.22,6.14,4.06,1.7,.46]],
    'corner-shop':[[0x5b2b27,0xa98d62,.4,3.82,5.74,2.9,.58]],
    brick:[[0xddd6c6,0xb9b09c,.03,3.7,6.61,3.5,.5]],
    red:[[0x2b3a36,0x9c8455,0,3.42,7.41,8,1.12]],
    hotel:[[0x9d9b86,0x86836f,2.89,10.43,6.11,2.8,.46],[0xaaa99c,0x8b897c,4.28,3.5,6.11,7.5,.4]]
};
// Рекламный щит, висящий в воздухе перед окном: спереди он виден красной полоской, сбоку — чужой рекламой.
const cityModelAds={hotel:['Object_415']};

// Витрины, где на фото остались чужие слова: поверх ставится чистое стекло. Середина x и y, плоскость, ширина, высота.
const cityModelPanes={'corner-shop':[[-.3,1.74,5.77,1.25,1.88],[1.02,1.74,5.77,1.25,1.88]]};

// details — city-details.js; pane(w,h,rnd) — стекло с комнатой за ним (city.js); mat — общие материалы города.
function cityModelFacades(THREE,scene,id,{details,merger,pane,mat,rnd}){
    const walls=cityModelWalls[id];if(!walls)return 0;
    for(const name of cityModelAds[id]||[]){const ad=scene.getObjectByName(name);ad?.parent.remove(ad);ad?.geometry?.dispose();}
    const small=details.batch(),glass=merger(),W=1.06,H=1.46,EDGE=.05;
    // Белый пластик, иногда старые крашеные деревянные рамы.
    const frame=['twin','flowers','corner-shop'].includes(id)?0xdcd6c8:0xf1f1ec;
    const surround={red:0xd8cdb8,brick:0xd8cdb8,hotel:0xd8cdb8,townhouse:0xb3aa9b,narrow:0xb3aa9b,stone:0xc9bfac}[id]||0xe3ddd0;
    let windows=0;
    for(const w of walls){
        const a={R:Math.PI/2,L:-Math.PI/2,B:Math.PI}[w.side],s=Math.sin(a),c=Math.cos(a);
        const at=(u,out)=>[s*(w.z+out)+c*u,c*(w.z+out)-s*u];
        const box=(color,u,y,out,wide,tall,deep)=>{const [x,z]=at(u,out);small.box(color,x,y,z,wide,tall,deep,a);};
        const can=(color,u,y,out,r,tall)=>{const [x,z]=at(u,out);small.can(color,x,y,z,r,tall,r);};
        const low=Math.min(...w.rows);
        w.cols.forEach((u,i)=>w.rows.forEach(y=>{
            if(w.door===i&&y===low)return;
            // Оштукатуренный откос, рама одной плитой и три стекла поверх неё: перемычки — это видимая рама.
            box(surround,u,y,.01,W+.34,H+.32,.05);
            box(frame,u,y,.035,W+.08,H+.08,.07);
            box(0xb9bcbc,u,y-H/2-.1,.1,W+.3,.045,.2);
            const leaf=W/2-EDGE*1.5,vent=H*.27,main=H-vent-EDGE*3;
            // За всеми тремя стёклами одна комната: каждому достаётся свой кусок общей картинки.
            const room=rnd();
            const glazing=(uu,yy,ww,hh)=>{
                const [x,z]=at(uu,.076),g=pane(ww,hh,()=>room),uv=g.attributes.uv;
                const xs=[0,1,2,3].map(k=>uv.getX(k)),ys=[0,1,2,3].map(k=>uv.getY(k));
                const u0=Math.min(...xs),v0=Math.min(...ys),du=Math.max(...xs)-u0,dv=Math.max(...ys)-v0;
                for(let k=0;k<4;k++)uv.setXY(k,u0+du*((xs[k]>u0+du/2?ww/2:-ww/2)+uu-u+W/2)/W,v0+dv*((ys[k]>v0+dv/2?hh/2:-hh/2)+yy-y+H/2)/H);
                glass.add(g,x,yy,z,a);
            };
            glazing(u-W/4+EDGE/4,y,leaf,H-EDGE*2);
            glazing(u+W/4-EDGE/4,y+H/2-EDGE-vent/2,leaf,vent);
            glazing(u+W/4-EDGE/4,y-H/2+EDGE+main/2,leaf,main);
            windows++;
        }));
        if(w.door!=null){
            const u=w.cols[w.door];
            box(surround,u,1.2,.01,1.36,2.5,.06);
            box(0x5b4334,u,1.12,.04,1.04,2.2,.07);
            for(const y of [.68,1.62])box(0x6b5140,u,y,.08,.76,y>1?.98:.66,.02);
            box(0xa9adad,u+.4,1.08,.1,.05,.2,.07);
            box(0x9a978f,u,.0,.42,1.5,.18,.84);
            box(0x6d7478,u,2.62,.42,1.7,.06,.86);
            for(const k of [-1,1])box(0x565b5e,u+k*.7,2.42,.3,.04,.04,.62);
        }
        if(w.air!=null){
            // Наружный блок кондиционера под окном второго этажа.
            const u=w.cols[w.air],y=[...w.rows].sort((p,q)=>p-q)[Math.min(1,w.rows.length-1)]-H/2-.55;
            box(0xe6e5df,u,y,.21,.78,.54,.28);
            box(0x3a4044,u-.12,y,.355,.42,.42,.012);
            for(const k of [-2,-1,0,1,2])box(0xc9cbc8,u-.12,y+k*.075,.366,.42,.014,.012);
            for(const k of [-1,1])box(0x565b5e,u+k*.27,y-.3,.17,.04,.05,.34);
        }
        // Водосточная труба у дальнего от улицы угла, с коленом внизу и хомутами.
        const pipe=w.side==='R'?w.to-.3:w.from+.3;
        can(0x858c8c,pipe,(w.top+.25)/2,.12,.055,w.top-.25);
        box(0x858c8c,pipe,.2,.24,.1,.1,.3);
        for(let y=1.2;y<w.top;y+=2.8)box(0x5d6365,pipe,y,.09,.15,.05,.18);
        if(w.plinth!==false){
            // Цоколь обрывается у задней двери.
            const cuts=w.door==null?[[w.from,w.to]]:[[w.from,w.cols[w.door]-.7],[w.cols[w.door]+.7,w.to]];
            for(const [p,q] of cuts)if(q-p>.1)box(0x77736a,(p+q)/2,.2,.03,q-p,.75,.1);
        }
    }
    // Вывески чужих пивных с фотографий закрыты гладкими щитами в цвет фасада: играют дети.
    for(const [color,edge,x,y,z,wide,tall] of cityModelBoards[id]||[]){
        small.box(edge,x,y,z+.03,wide,tall,.07);
        small.box(color,x,y,z+.075,wide-.1,tall-.1,.03);
    }
    const lit=cityModelPanes[id]?rnd():0;
    for(const [x,y,z,wide,tall] of cityModelPanes[id]||[])glass.add(pane(wide,tall,()=>lit),x,y,z);
    if(id==='twin')for(const x of [-3.02,-1.38]){
        // Маленькие маркизы над окнами второго этажа, без надписей.
        small.box(0x6d2f35,x,5.62,4.24,1.12,.035,.44,0,.7);
        small.box(0x5d262c,x,5.44,4.4,1.12,.1,.02);
    }
    const trim=small.finish(scene);
    if(trim){trim.userData.sharedGeo=trim.userData.mergeStatic=true;trim.receiveShadow=true;}
    // Всего две сетки на дом: мелочи и стёкла. mergeStatic: склейка (static-merge.js) рисует их
    // вместе с такими же у соседних домов.
    const panes=glass.mesh(mat.window,scene);
    if(panes){panes.userData.sharedGeo=panes.userData.mergeStatic=true;panes.receiveShadow=true;}
    return windows;
}
