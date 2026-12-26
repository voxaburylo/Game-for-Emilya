'use strict';
// Шестая общая стройка города: каменный замок в долине за рынком, 200 шагов по 50 ₵ (town-build.js).
// Стены и башни — набор modular_fort_01 (Poly Haven, CC0; tools/town-models.mjs) вдвое меньше настоящего.
// Можно войти в ворота, подняться по каменной лестнице, обойти замок по стенам и взойти на башню.
// Все размеры — от середины замка: z к воротам, y от земли. В мире ворота смотрят на север:
// замок повёрнут на пол-оборота, поэтому место в мире — это середина минус размер.
const TOWN_CASTLE={
    x:116,z:173,y:11.9,scale:.5,
    tower:10.05,r:3.55,deck:5.75,ring:2.45,               // место башен, радиус, площадка и её радиус
    wall:9,inner:7.31,walk:3.55,corner:11.6,wood:7.4,      // внутренний край стены, край хода по ней, высота хода, углы, деревянный ход у ворот
    gate:.86,stairs:{x0:-7.31,x1:-5.54,z0:-3.7,z1:1.7,end:3.55},
    ramp:{x0:-10.5,x1:-9.35,z0:2.5,z1:6.6,low:4.3,high:6.07,door:1.5},
    keep:{z:-4.4,r:2.6},throne:{x:0,z:-.95},board:{x:4.8,z:14.4,rot:0},
    plan:townPlanOf([['court',6],['towers',64],['west',14],['north',14],['east',14],['south',18],['stairs',8],['corners',8],['doors',4],['keep',18],['roofs',10],
        ['rails',6],['ramp',4],['lanterns',3],['cannons',3],['banners',3],['throne',2],['flags',1]])
};
function townPlanOf(list){return (typeof townPlan==='function'?townPlan:require('./town-grow.js').townPlan)(list);}
// Полы под точкой (от земли) на готовом шаге step.
function castleFloors(x,z,step){
    const C=TOWN_CASTLE,P=C.plan,dx=C.x-x,dz=C.z-z,ax=Math.abs(dx),az=Math.abs(dz),out=[],done=n=>step>=P[n][1];
    if(Math.max(ax,az)>14)return out;
    const strip=(across,along,low)=>across>low&&across<C.wall+.2&&along<7.9;
    if(done('west')&&dx<0&&strip(ax,az,C.inner)||done('east')&&dx>0&&strip(ax,az,C.inner)||done('north')&&dz<0&&strip(az,ax,C.inner)||
        done('south')&&dz>0&&strip(az,ax,C.wood)||done('corners')&&ax<C.wall&&az<C.wall&&ax+az>C.corner)
        out.push(C.walk+(done('stairs')&&dx>-7.65&&dx<-7&&dz>1.7&&dz<3.45&&dx<0?.24:0));
    const s=C.stairs;
    if(done('stairs')&&dx>s.x0-.02&&dx<s.x1&&dz>s.z0&&dz<s.end)out.push(dz>1.65?C.walk:.3+Math.max(0,Math.ceil((dz-s.z0)/.4)-1)*.245);
    const r=C.ramp;
    if(done('ramp')&&dx>r.x0-.1&&dx<C.stairs.x0&&dz>r.door-.05){
        if(dx<r.x1){if(dz<r.z0)out.push(r.low);else if(dz<r.z1)out.push(r.low+(r.high-r.low)*(dz-r.z0)/(r.z1-r.z0));else if(dz<7.75)out.push(r.high);}
        else if(dx<-9.02&&dz<r.z0)out.push((C.walk+r.low)/2);
    }
    if(done('towers')&&Math.hypot(dx+C.tower,dz-C.tower)<C.ring+.05)out.push(C.deck);
    return out;
}
function castleObstacles(step){
    const C=TOWN_CASTLE,P=C.plan,out=[{x:C.x-C.board.x,z:C.z-C.board.z,hw:.75,hd:.12,rot:0}],begun=n=>step>=P[n][0],done=n=>step>=P[n][1];
    const box=(x0,x1,z0,z1,y0,y1)=>out.push({x:C.x-(x0+x1)/2,z:C.z-(z0+z1)/2,hw:Math.abs(x1-x0)/2,hd:Math.abs(z1-z0)/2,rot:0,y0,y1});
    const line=(xa,za,xb,zb,y0,y1)=>out.push({x:C.x-(xa+xb)/2,z:C.z-(za+zb)/2,hw:Math.hypot(xb-xa,zb-za)/2,hd:.07,rot:-Math.atan2(zb-za,xb-xa),y0,y1});
    const W=C.wall,I=C.inner,T=C.tower,O=11.1,top=[C.walk+.05,5.1];
    [[-1,1],[1,1],[-1,-1],[1,-1]].forEach(([a,b],i)=>{if(step>=P.towers[0]+i*16)out.push({x:C.x-a*T,z:C.z-b*T,r:C.r,y0:0,y1:5.6});});
    if(done('towers'))out.push({x:C.x+T,z:C.z-T,r:.62,y0:5.7,y1:7});
    // Площадка юго-западной башни: зубцы кругом, проход со стороны лестницы.
    if(done('towers'))for(let i=0;i<20;i++){
        const a=i/20*Math.PI*2,x=-T+Math.sin(a)*2.85,z=T+Math.cos(a)*2.85;
        if(done('ramp')&&z<T&&Math.abs(x-(C.ramp.x0+C.ramp.x1)/2)<.75)continue;
        out.push({x:C.x-x,z:C.z-z,r:.42,y0:5.7,y1:7.5});
    }
    if(begun('west')){box(-O,-I,-7,7,0,3.3);box(-O,-W-(done('ramp')?1.6:.25),-7,7,...top);if(done('ramp')){box(-O,-W-.25,-7,C.ramp.door-.1,...top);}}
    if(begun('east')){box(I,O,-7,7,0,3.3);box(W+.25,O,-7,7,...top);}
    if(begun('north')){box(-7,7,-O,-I,0,3.3);box(-7,7,-O,-W-.25,...top);}
    if(begun('south')){for(const s of [-1,1])box(s*C.gate,s*7,W,10.3,0,3.3);box(-7,7,W+.25,10.3,...top);}
    // Низкий парапет со стороны двора: вниз с хода не упасть.
    const gap=done('stairs')?[1.85,3.4]:null,c=C.corner-I;
    if(done('west'))for(const [a,b] of gap?[[-c,gap[0]],[gap[1],c]]:[[-7,7]])line(-I-.12,a,-I-.12,b,...top);
    if(done('east'))line(I+.12,-c,I+.12,c,...top);
    if(done('north'))line(-c,-I-.12,c,-I-.12,...top);
    if(done('south'))line(-C.corner+C.wood,C.wood+.05,C.corner-C.wood,C.wood+.05,...top);
    if(done('corners')){for(const a of [-1,1])for(const b of [-1,1])line(a*I,b*c,a*c,b*I,...top);
        for(const a of [-1,1])for(const b of [-1,1])out.push({x:C.x-a*5.95,z:C.z-b*5.95,r:.1,y0:0,y1:3.4});}
    if(begun('stairs')){
        const s=C.stairs;for(let i=1;i<5;i++)box(s.x0,s.x1,s.z0+i*1.08,i<4?s.z0+(i+1)*1.08:s.end,0,i*.66-.3);
        if(done('stairs')){line(s.x1+.05,1.7,s.x1+.05,s.end,...top);line(s.x0,s.end+.05,s.x1,s.end+.05,...top);}
    }
    if(done('ramp')){const r=C.ramp;box(r.x0-.6,r.x0-.05,r.door-.1,7.4,3.7,8);line(r.x1+.05,r.z0,r.x1+.05,7.3,3.6,8);line(r.x0,r.door-.05,-9,r.door-.05,4,6);}
    if(done('doors'))for(const s of [-1,1])box(s*.93,s*1.03,8,8.95,0,2.8);
    if(begun('keep'))out.push({x:C.x,z:C.z-C.keep.z,r:C.keep.r});
    if(done('throne'))box(C.throne.x-.45,C.throne.x+.45,C.throne.z-.35,C.throne.z+.3,0,1.4);
    if(done('cannons')){for(const s of [-1,1])out.push({x:C.x-s*3.4,z:C.z-12,r:.6,y0:0,y1:1});out.push({x:C.x+T,z:C.z-T-1.4,r:.4,y0:5.7,y1:7});}
    return out;
}
// Во дворе, под стенами и на дорожке к воротам трава и кусты не растут.
function townCastleClear(x,z,m=0){
    const C=TOWN_CASTLE,ax=Math.abs(x-C.x),dz=C.z-z;
    return ax<11.2+m&&Math.abs(dz)<11.2+m||ax<1.5+m&&dz>0&&dz<16;
}
function createTownCastle(kit){
    const {THREE,shared,tex,mobile}=kit,C=TOWN_CASTLE,P=C.plan,k=C.scale,tools=townTools(kit,'city/town-castle.glb'),{at,anchor}=tools;
    const grow=townGrower(kit,tools,P),level=C.y;
    const keep=t=>{shared.add(t);return t;},lambert=o=>new THREE.MeshLambertMaterial(o);
    const oak=keep(tex('furniture/tex/oak_veneer_01_Diffuse.jpg'));
    const mat={
        wood:lambert({map:oak,color:0xc3c9dd}),dark:lambert({map:oak,color:0x7c8196}),
        court:lambert({map:keep(tex('models/ground-gravel.webp')),color:0xcfc6b6,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),
        roof:lambert({map:keep(tex('roof/clay_roof_tiles_02_diff.jpg')),color:0xd8c9c0}),
        red:lambert({color:0x9c2f28,side:THREE.DoubleSide}),gold:lambert({color:0xd9a93a,side:THREE.DoubleSide})
    };
    globalThis.WorldWeather?.liftOverSnow?.(mat.court);
    const lampGlass=new THREE.MeshBasicMaterial({color:0xffe2a0,transparent:true,opacity:.75});
    // Точка замка в мире; поворот ry у готовых кусков: наружная сторона куска смотрит в −x.
    const W=(x,y,z,ry=0,s=k,rx=0,rz=0)=>at(C.x-x,level+y,C.z-z,ry+Math.PI,s,rx,rz),O=W(0,0,0,0,1);
    const {tower:T,wall:w,inner:I,walk:H}=C,B=(x0,y0,z0,x1,y1,z1)=>[C.x-x1,level+y0,C.z-z1,C.x-x0,level+y1,C.z-z0];
    // Что прячется, когда стоит между камерой и героем.
    const N=11.2,at4={sw:[-T,T],se:[T,T],nw:[-T,-T],ne:[T,-T]};
    for(const [name,[x,z]] of Object.entries(at4))grow.fade(name,[B(x-3.2,0,z-3.2,x+3.2,6.2,z+3.2),...(z<0?[B(x-2.2,6,z-2.2,x+2.2,9,z+2.2)]:[])]);
    grow.fade('west',[B(-N,0,-6.8,-I,4,6.8)]).fade('east',[B(I,0,-6.8,N,4,6.8)]).fade('north',[B(-6.8,0,-N,6.8,4,-I)])
        .fade('south',[B(-6.8,0,C.wood,-1,4,10.4),B(1,0,C.wood,6.8,4,10.4),B(-1,2.8,C.wood,1,4,10.4)])
        .fade('keep',[B(-2.6,0,C.keep.z-2.6,2.6,7,C.keep.z+2.6)]);
    // ---------- двор ----------
    {
        const g=cityGeometry(THREE,[new THREE.PlaneGeometry(16.4,18).rotateX(-Math.PI/2).translate(0,.03,.6),new THREE.PlaneGeometry(2.6,8).rotateX(-Math.PI/2).translate(0,.028,13)]);
        const p=g.attributes.position,uv=g.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/2.4,p.getZ(i)/2.4);
        const o={part:'court'},m=W(0,0,0,0,1);grow.spot(W(0,0,3),o).add(g,mat.court,m,o);
    }
    // ---------- башни и стены ----------
    ['sw','se','nw','ne'].forEach((name,i)=>grow.put('tower',W(at4[name][0],0,at4[name][1],.35),{part:'towers',layer:name,from:i/4,to:(i+1)/4}));
    for(const [part,ry,place] of [['west',0,(o,a)=>[-o,a]],['east',Math.PI,(o,a)=>[o,a]],['north',-Math.PI/2,(o,a)=>[a,-o]]])for(const [i,a] of [-3.64,3.64].entries()){
        const o={part,layer:part,from:i/2,to:(i+1)/2},[x,z]=place(w,a),[u,v]=place(I,a);
        grow.put('thick',W(x,0,z,ry),o).put('walk',W(u,0,v,ry),o);
    }
    const S=Math.PI/2,front=(from,to)=>({part:'south',layer:'south',from,to});
    grow.put('gate',W(0,0,w,S),front(0,.25)).put('bastion',[W(-3.06,0,w,S),W(3.06,0,w,S)],front(.2,.55)).put('thin',[W(-6.1,0,w,S),W(6.1,0,w,S)],front(.5,.85));
    grow.make(mat.wood,O,{...front(.85,1)},b=>{
        for(let i=0;i<34;i++)b.box(.43,.06,w-C.wood+.1,-7.45+i*.4515,H-.03,(w+C.wood)/2+.05);
        for(const x of [-4.3,-1.35,1.35,4.3]){b.box(.16,H-.2,.16,x,(H-.2)/2,C.wood+.16);b.box(.12,.12,1.5,x,H-.13,(w+C.wood)/2);}
        b.box(15,.16,.12,0,H-.15,C.wood+.16);
    });
    // ---------- лестница, углы, перила ----------
    grow.put('stairs',W(C.stairs.x1,0,0),{part:'stairs',layer:'steps'});
    [[-1,1],[1,1],[1,-1],[-1,-1]].forEach(([a,b],i)=>{
        const o={part:'corners',layer:'steps',from:i/4,to:(i+1)/4},spot=W(a*6.5,0,b*6.5,0,1);
        grow.make(mat.wood,spot,o,g=>{
            const ry=Math.atan2(a,b);
            for(let s=C.corner/Math.SQRT2+.1;s<11;s+=.21){const l=(15.6-s*Math.SQRT2)*Math.SQRT2;if(l<.3)break;const q=s/Math.SQRT2;g.box(l,.06,.2,a*(q-6.5),H-.025,b*(q-6.5),ry);}
            const q=C.corner/2+.12;g.box(4.3,.16,.12,a*(q-6.5),H-.13,b*(q-6.5),ry);g.box(.18,H-.1,.18,a*(q-6.5),(H-.1)/2,b*(q-6.5),ry);
        });
    });
    for(const front of [false,true])grow.make(mat.dark,O,{part:'rails',layer:front?'south':'steps',from:front?.5:0,to:front?1:.5},b=>{
        const c=C.corner-I,rail=(xa,za,xb,zb)=>{
            const l=Math.hypot(xb-xa,zb-za),n=Math.max(1,Math.round(l/1.5));
            for(let i=0;i<=n;i++)b.box(.09,.95,.09,xa+(xb-xa)*i/n,H+.45,za+(zb-za)*i/n);
            for(const y of [.9,.5])grow.beam(b,[xa,H+y,za],[xb,H+y,zb],.07);
        };
        for(const a of [-1,1])rail(a*I,(front?c:-c),a*c,(front?I:-I));
        if(front)return void rail(-C.corner+C.wood,C.wood+.06,C.corner-C.wood,C.wood+.06);
        rail(C.stairs.x1+.03,1.75,C.stairs.x1+.03,C.stairs.end);rail(C.stairs.x0,C.stairs.end,C.stairs.x1,C.stairs.end);
    });
    // Деревянная лесенка со стены на юго-западную башню.
    grow.make(mat.wood,W(-9.9,0,4.5,0,1),{part:'ramp',layer:'ramp'},b=>{
        const r=C.ramp,X=x=>x+9.9,Z=z=>z-4.5,mid=(r.x0+r.x1)/2,wide=r.x1-r.x0;
        b.box(wide,.08,r.z0-r.door,X(mid),r.low-.04,Z((r.door+r.z0)/2));b.box(.36,.37,r.z0-r.door,X(-9.18),H+.19,Z((r.door+r.z0)/2));
        const n=9,rise=r.high-r.low,run=r.z1-r.z0;
        for(let i=0;i<n;i++)b.box(wide,.06,run/n+.03,X(mid),r.low+rise*(i+.5)/n,Z(r.z0+run*(i+.5)/n));
        b.box(wide-.3,.08,1.2,X(mid),r.high-.04,Z(r.z1+.55));
        for(const x of [r.x0+.05,r.x1-.05]){
            grow.beam(b,[X(x),r.low-.12,Z(r.z0)],[X(x),r.high-.12,Z(r.z1)],.07,.2);
            grow.beam(b,[X(x),r.low+.95,Z(r.z0)],[X(x),r.high+.9,Z(r.z1)],.07);
            for(let i=0;i<4;i++)b.box(.08,1,.08,X(x),r.low+rise*i/3+.45,Z(r.z0+run*i/3));
        }
        b.box(.08,r.high-H,.08,X(r.x1-.05),(r.high+H)/2,Z(r.z1));
    });
    // ---------- ворота ----------
    grow.put('left',W(-.06,.02,w-.03,Math.PI/2+.12,[.9,.98,1]),{part:'doors',layer:'south',from:0,to:.5}).put('right',W(.06,.02,w-.03,-Math.PI/2-.12,[.9,.98,1]),{part:'doors',layer:'south',from:.5,to:1});
    // ---------- главная башня и крыши ----------
    const Kz=C.keep.z,cone=(r,h,name)=>{const g=new THREE.ConeGeometry(r,h,mobile?16:24,6,true),uv=g.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*r*2.4,uv.getY(i)*h/1.8);return g;};
    grow.put('tower',W(0,0,Kz,.35,.36),{part:'keep',layer:'keep',from:0,to:.6}).put('tower',W(0,4.1,Kz,.1,.24),{part:'keep',layer:'keep',from:.6,to:1});
    const roof=(x,y,z,r,h,layer,from,to)=>{const o={part:'roofs',layer,from,to},m=W(x,y+h/2,z,0,1);grow.spot(m,o).add(cone(r,h),mat.roof,m,o);};
    roof(0,7.05,Kz,2.05,2.9,'keep',0,.4);roof(-T,6.35,-T,3.45,4.2,'nw',.4,.7);roof(T,6.35,-T,3.45,4.2,'ne',.7,1);
    // ---------- украшения ----------
    grow.put('lantern',[W(-1.45,2.3,10.42,0,1),W(1.45,2.3,10.42,0,1),W(-1.9,2,C.throne.z+.7,0,1),W(1.9,2,C.throne.z+.7,0,1),W(-8.9,3.95,0,0,.9),W(8.9,3.95,0,0,.9)],{part:'lanterns',layer:'small',together:true,glass:lampGlass});
    grow.make(mat.dark,O,{part:'lanterns',layer:'small'},b=>{for(const s of [-1,1])b.box(.1,2,.1,s*1.9,1,C.throne.z+.7).box(.26,.05,.3,s*1.45,2.28,10.4);});
    // Украшения живут в слое своей стены: пропадает стена — пропадают и они.
    grow.put('shield',[W(-1.9,2.1,10.32,0,.9,0,0),W(1.9,2.1,10.32,0,.9,0,0)],{part:'banners',layer:'south',together:true}).put('shield',[W(-1.05,3,Kz+2.5,-.38,1),W(1.05,3,Kz+2.5,.38,1)],{part:'banners',layer:'keep',together:true});
    for(const [layer,places] of [['south',[[-4.2,3.2,11.2],[4.2,3.2,11.2]]],['keep',[[0,4.05,Kz+2.62,1.7,.9]]]]){
        const cloth=[],gold=[],flagShape=(x,y,z,h=2.1,s=1)=>{
            const a=new THREE.Shape();a.moveTo(-.45*s,0);a.lineTo(.45*s,0);a.lineTo(.45*s,-h);a.lineTo(0,-h+.4);a.lineTo(-.45*s,-h);cloth.push(new THREE.ShapeGeometry(a).translate(x,y,z));
            const c=new THREE.Shape();for(const [i,[u,v]] of [[-.26,-.2],[-.3,.2],[-.13,.02],[0,.26],[.13,.02],[.3,.2],[.26,-.2]].entries())c[i?'lineTo':'moveTo'](u*s,v*s-h*.42);
            gold.push(new THREE.ShapeGeometry(c).translate(x,y,z+.015),new THREE.PlaneGeometry(1.05*s,.07).translate(x,y,z+.02));
        };
        for(const q of places)flagShape(...q);
        const o={part:'banners',layer},m=W(0,0,0,0,1);grow.spot(W(0,2,10),o).add(cityGeometry(THREE,cloth),mat.red,m,o).add(cityGeometry(THREE,gold),mat.gold,m,o);
    }
    grow.put('cannon',[W(-3.4,.03,12,0,.95),W(3.4,.03,12,0,.95),W(-T,C.deck,T+1.45,0,.7)],{part:'cannons',layer:'small'});
    grow.put('barrel',[W(5.6,.03,5.9,0,.8),W(6.3,.03,5.2,1,.8),W(5.4,.03,5,2,.8)],{part:'cannons',layer:'small',together:true}).put('chest',W(4.9,.03,-5.6,-.7,1),{part:'throne',layer:'small'});
    grow.put('throne',W(C.throne.x,.26,C.throne.z,0,1.12),{part:'throne',layer:'small'}).put('statue',[W(-3.9,.03,-1.6,.3,1.15),W(3.9,.03,-1.6,-.3,1.15)],{part:'throne',layer:'small',together:true});
    grow.make(mat.dark,O,{part:'throne',layer:'small'},b=>b.box(2.2,.13,1.7,0,.09,C.throne.z+.15).box(1.7,.12,1.25,0,.2,C.throne.z));
    {const o={part:'throne',layer:'small'},g=new THREE.PlaneGeometry(1.1,7.6).rotateX(-Math.PI/2).translate(0,.05,4);grow.add(g,mat.red,W(0,0,0,0,1),o);}
    // ---------- живое: флаги, залп из пушек, трон ----------
    const flags=[],poles={};
    poles[P.total]=(g,ax,az)=>{
        for(const [x,y,z,a,b] of [[0,9.9,Kz,0x2f63b0,0xe6bd3a],[-T,10.5,-T,0x9c2f28,0xd9a93a],[T,10.5,-T,0x9c2f28,0xd9a93a]]){
            const p=tools.gather();p.box(.07,1.9,.07,0,.9,0);const pole=p.mesh(mat.dark);pole.position.set(C.x-x-ax,y,C.z-z-az);g.add(pole);
            const f=townFlag(kit,1.5,.85,a,b);f.position.set(C.x-x-ax+.03,y+1.4,C.z-z-az);f.rotation.y=-.5;g.add(f);flags.push(f);
        }
    };
    grow.spot(W(0,9,Kz),{part:'flags'});
    grow.seal();
    const burst=townBurst(kit),ride=townRide(kit),pins=townPins(kit);let time=0,ready=false;
    const boom=(x,y,z,dir)=>{burst.fire([C.x-x,level+y,C.z-z],[-dir[0],dir[1],-dir[2]],10);globalThis.GameAudio?.cue?.('item');globalThis.AnimLayers?.emote?.('laugh');};
    const active=n=>()=>townDone(P,n,shown)?1:0;let shown=0;
    const point=(n,x,y,z)=>{const q={x:C.x-x,y:level+y,z:C.z-z};return ()=>active(n)()?q:null;};
    for(const [x,y,z,dir] of [[-3.4,1.1,13.4,[0,.75,.65]],[3.4,1.1,13.4,[0,.75,.65]],[-T,C.deck+1,T+2.6,[0,.75,.65]]])
        pins.add('city/town-boom.webp','Гармата',point('cannons',x,y+.2,z-1),2.6,()=>boom(x,y,z,dir));
    const {x:tx,z:tz}=C.throne,throne={label:'Трон',start:{x:C.x-tx,z:C.z-tz-1.15,yaw:Math.PI},begin:()=>boom(0,3.2,tz,[0,1,.25]),
        seat:t=>({x:C.x-tx,y:level+.78,z:C.z-tz-.02,yaw:Math.PI,done:t>40}),exit:()=>({x:C.x-tx,y:level+.03,z:C.z-tz-1.25,yaw:Math.PI})};
    pins.add('icons/pics/crown.webp','Трон',point('throne',0,2.05,C.throne.z),2.8,()=>ride.start(throne));
    let bucket=-9;
    const view=townSite(kit,tools,{index:5,steps:grow.steps(poles),place:{x:C.x-C.board.x,z:C.z-C.board.z,rot:C.board.rot},wood:mat.wood,
        solid:step=>townLevels(castleObstacles(step),townHeroY(C.y)),
        onFrame(dt,p,night,now){
            time+=dt;shown=now;grow.update(dt,now,p);burst.update(dt);ride.update();pins.update(p);
            lampGlass.color.setRGB(.55+.45*night,.5+.32*night,.4+.1*night);
            if(now>=P.total)for(const f of flags)f.wave(time);
            // Этаж героя сменился — другие препятствия.
            const y=Math.round(townHeroY(C.y)*5);if(y!==bucket&&ready){bucket=y;view.obstacles.splice(0,Infinity,...townLevels(castleObstacles(now),y/5));}
            // Стена выросла на герое (монеты принёс друг) — вывести его к щиту.
            if(p&&p.y-level<.5&&now>0&&!ride.riding&&townLevels(castleObstacles(now),0).some(o=>o.r?Math.hypot(p.x-o.x,p.z-o.z)<o.r-.2:Math.min(o.hw,o.hd)>.5&&Math.abs(p.x-o.x)<o.hw-.2&&Math.abs(p.z-o.z)<o.hd-.2)){p.x=C.x-1;p.z=C.z-15.6;}
        }});
    ready=true;
    return {...view,get obstacles(){return view.obstacles;},grow,dispose(){tools.dispose();pins.dispose();view.dispose();}};
}
if(typeof CityParts!=='undefined')CityParts.add('castle',createTownCastle);
if(typeof townClears!=='undefined')townClears.push(townCastleClear);
globalThis.CityBuild?.addFloor(5,(x,z,step)=>{const y=townPick(castleFloors(x,z,step),townHeroY(TOWN_CASTLE.y));return y===null?null:TOWN_CASTLE.y+y;});
if(typeof module!=='undefined')module.exports={TOWN_CASTLE,castleFloors,castleObstacles,townCastleClear};
