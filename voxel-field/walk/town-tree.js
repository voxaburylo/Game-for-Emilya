'use strict';
// Третья общая стройка города: домик на дереве, 80 шагов по 50 ₵ (town-build.js).
// Дуб вырастает из ростка; по лестнице — на крыльцо и в домик, по мостику — на вышку, оттуда горка вниз.
// Размеры от середины участка: x на восток, z на юг (к дороге), y от земли.
const TOWN_TREE={
    x:142,z:-4.5,oak:{x:-2.5,z:-3.9,s:2.3},h:2.5,
    deck:{x0:-5.4,x1:-.2,z0:-3.9,z1:.8},cabin:{x0:-5,x1:-.9,z0:-3.8,z1:-.95,door:[-4.3,-3.3],wall:1.95},
    stairs:{x0:-2.5,x1:1.4,z0:.8,z1:1.75,top:-3.5,n:14},
    bridge:{z:-.6,half:.5,sag:.22},look:{x0:2.8,x1:4.9,z0:-2.2,z1:.2},
    slide:{x:3.85,z0:.2,z1:4.15,low:.34},swing:{x:1.3,z:-3.1,h:2.75,l:1.85},board:{x:-5,z:3.6,rot:Math.PI},
    plan:townPlanOf([['tree',10],['posts',8],['deck',8],['stairs',10],['walls',12],['roof',8],['bridge',8],['look',6],['slide',4],['swing',2],['lanterns',2],['inside',1],['flags',1]])
};
function townPlanOf(list){return (typeof townPlan==='function'?townPlan:require('./town-grow.js').townPlan)(list);}
const treeSmooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
const treeSlideY=z=>{const S=TOWN_TREE.slide;return S.low+(TOWN_TREE.h+.04-S.low)*(1-treeSmooth((z-S.z0-.25)/(S.z1-S.z0-.75)));};
// Полы над точкой на готовом шаге step, от земли.
function treeFloors(x,z,step){
    const T=TOWN_TREE,P=T.plan,dx=x-T.x,dz=z-T.z,out=[],done=n=>step>=P[n][1],in_=(b,m=0)=>dx>b.x0-m&&dx<b.x1+m&&dz>b.z0-m&&dz<b.z1+m;
    if(Math.abs(dx)>7||Math.abs(dz)>5)return out;
    const s=T.stairs,g=T.bridge;
    if(done('deck')&&in_(T.deck))out.push(T.h);
    if(done('stairs')&&dz>=s.z0&&dz<s.z1){
        if(dx>s.top&&dx<=s.x0)out.push(T.h);
        else if(dx>s.x0&&dx<s.x1)out.push(T.h*(1-Math.floor((dx-s.x0)/(s.x1-s.x0)*s.n)/s.n)-T.h/s.n);
    }
    if(done('bridge')&&dx>=T.deck.x1&&dx<=T.look.x0&&Math.abs(dz-g.z)<g.half){const t=(dx-T.deck.x1)/(T.look.x0-T.deck.x1);out.push(T.h-g.sag*4*t*(1-t));}
    if(done('look')&&in_(T.look))out.push(T.h);
    return out;
}
function treeObstacles(step){
    const T=TOWN_TREE,P=T.plan,out=[{x:T.x+T.board.x,z:T.z+T.board.z,hw:.75,hd:.12,rot:0}],begun=n=>step>=P[n][0],done=n=>step>=P[n][1];
    const box=(x0,x1,z0,z1,y0,y1)=>out.push({x:T.x+(x0+x1)/2,z:T.z+(z0+z1)/2,hw:Math.abs(x1-x0)/2,hd:Math.abs(z1-z0)/2,rot:0,y0,y1});
    const post=(x,z,y1=T.h-.2)=>out.push({x:T.x+x,z:T.z+z,r:.12,y0:0,y1}),up=[T.h-.1,T.h+1.4],D=T.deck,L=T.look,C=T.cabin,S=T.stairs,B=T.bridge,e=.05;
    if(begun('tree')){const k=Math.min(1,step/10);out.push({x:T.x+T.oak.x,z:T.z+T.oak.z+.75*k,r:.2+.7*k});}
    if(begun('posts'))for(const [x,z] of treePosts())post(x,z);
    if(done('deck')){
        box(D.x0-e,D.x0+e,D.z0,D.z1,...up);box(D.x0,D.x1,D.z0-e,D.z0+e,...up);
        if(done('stairs')){box(D.x0,S.top,D.z1-e,D.z1+e,...up);box(S.x0,D.x1,D.z1-e,D.z1+e,...up);box(S.top-e,S.top+e,S.z0,S.z1,...up);box(S.top,S.x0,S.z1-e,S.z1+e,...up);}
        else box(D.x0,D.x1,D.z1-e,D.z1+e,...up);
        if(done('bridge')){box(D.x1-e,D.x1+e,D.z0,B.z-B.half,...up);box(D.x1-e,D.x1+e,B.z+B.half,D.z1,...up);for(const s of [-1,1])box(D.x1,L.x0,B.z+s*B.half-e,B.z+s*B.half+e,2,4);}
        else box(D.x1-e,D.x1+e,D.z0,D.z1,...up);
    }
    if(begun('stairs'))for(let i=0;i<4;i++){const a=S.x0+(S.x1-S.x0)*i/4,b=S.x0+(S.x1-S.x0)*(i+1)/4;box(a,b,S.z0+.1,S.z1,0,T.h*(1-(i+1)/4)-.12);}
    if(begun('walls')){
        const w=.08,y=[T.h,T.h+2];box(C.x0-w,C.x0+w,C.z0,C.z1,...y);box(C.x1-w,C.x1+w,C.z0,C.z1,...y);box(C.x0,C.x1,C.z0-w,C.z0+w,...y);
        box(C.x0,C.door[0],C.z1-w,C.z1+w,...y);box(C.door[1],C.x1,C.z1-w,C.z1+w,...y);
    }
    if(begun('look'))for(const x of [L.x0+.1,L.x1-.1])for(const z of [L.z0+.1,L.z1-.1])post(x,z);
    if(done('look')){
        box(L.x1-e,L.x1+e,L.z0,L.z1,...up);box(L.x0,L.x1,L.z0-e,L.z0+e,...up);box(L.x0,L.x1,L.z1-e,L.z1+e,...up);
        box(L.x0-e,L.x0+e,L.z0,B.z-B.half,...up);box(L.x0-e,L.x0+e,B.z+B.half,L.z1,...up);
    }
    if(begun('slide'))box(T.slide.x-.48,T.slide.x+.48,T.slide.z0,T.slide.z1+.1,0,2.2);
    if(done('swing')){const s=T.swing;for(const a of [-1,1])post(s.x+a*.95,s.z);out.push({x:T.x+s.x,z:T.z+s.z,r:.42,y0:0,y1:1.2});}
    return out;
}
function treePosts(){const D=TOWN_TREE.deck,out=[];for(const x of [D.x0+.15,-2.9,D.x1-.15])for(const z of [D.z0+.15,D.z1-.15])if(x!==-2.9||z>0)out.push([x,z]);return out;}
function townTreeClear(x,z,m=0){const T=TOWN_TREE;return Math.abs(x-T.x)<6+m&&z-T.z>-4.4-m&&z-T.z<4.6+m;}
function createTownTree(kit){
    const {THREE,shared,tex,mobile,plants}=kit,T=TOWN_TREE,P=T.plan,H=T.h,level=cityPlan.level,tools=townTools(kit,'city/town-tree.glb'),{at,noise}=tools,grow=townGrower(kit,tools,P);
    const keep=t=>{shared.add(t);return t;},lambert=o=>new THREE.MeshLambertMaterial(o),oak=keep(tex('furniture/tex/oak_veneer_01_Diffuse.jpg'));
    const mat={
        wood:lambert({map:oak,color:0xc3c9dd}),dark:lambert({map:oak,color:0x959bb0}),wall:lambert({map:oak,color:0xe0e9ff}),
        roof:lambert({map:keep(tex('roof/reed_roof_04_diff.jpg')),color:0xd6cdbb,side:THREE.DoubleSide}),rope:lambert({color:0xb59a6a}),
        slide:lambert({color:0xd9a227,side:THREE.DoubleSide}),rug:lambert({color:0xa8453a})
    };
    const lampGlass=new THREE.MeshBasicMaterial({color:0xffe2a0,transparent:true,opacity:.75});
    const W=(x,y,z,ry=0,s=1,rx=0,rz=0)=>at(T.x+x,level+y,T.z+z,ry,s,rx,rz),O=W(0,0,0),box3=(x0,y0,z0,x1,y1,z1)=>[T.x+x0,level+y0,T.z+z0,T.x+x1,level+y1,T.z+z1];
    const D=T.deck,L=T.look,C=T.cabin,S=T.stairs,B=T.bridge,G=T.slide,cy=H+C.wall;
    const inside=p=>{const x=p.x-T.x,z=p.z-T.z;return x>C.x0&&x<C.x1&&z>C.z0&&z<C.z1+.2&&p.y>level+2;};
    grow.fade('front',[box3(C.x0,H,C.z1-.1,C.x1,cy,C.z1+.1),box3(C.x0-.3,cy,C.z0-.3,C.x1+.3,cy+1.3,C.z1+.4)],inside).fade('back',[box3(C.x0,H,C.z0-.1,C.x1,cy,C.z0+.1)]);
    // ---------- дуб: живое дерево игры, растёт целиком ----------
    const t=plants?.get?.('forest_oak');let crown=null,size=-1;
    if(t){shared.add(t.geometry);shared.add(t.material);crown=new THREE.InstancedMesh(t.geometry,t.material,1);crown.castShadow=!mobile;crown.receiveShadow=true;crown.frustumCulled=false;kit.root.add(crown);}
    grow.spot(W(T.oak.x,0,T.oak.z),{part:'tree'});
    function raise(now){
        const s=now<=0?0:T.oak.s*(.16+.84*Math.min(1,now/P.tree[1]));if(!crown||s===size)return;
        size=s;crown.visible=s>0;crown.setMatrixAt(0,W(T.oak.x,0,T.oak.z,0,Math.max(.01,s)));crown.instanceMatrix.needsUpdate=true;
    }
    // ---------- столбы и полы ----------
    grow.make(mat.dark,O,{part:'posts'},b=>{
        for(const [x,z] of treePosts()){b.add(new THREE.CylinderGeometry(.1,.13,H-.1,9),x,(H-.1)/2,z);for(const s of [-1,1])if(x+s*.7>D.x0&&x+s*.7<D.x1)grow.beam(b,[x,H-.85,z],[x+s*.65,H-.15,z],.09);}
    });
    const planks=(b,x0,x1,z0,z1,y=H)=>{const n=Math.round((x1-x0)/.2),w=(x1-x0)/n;for(let i=0;i<n;i++)b.box(w-.012,.06,z1-z0+(noise(i)-.5)*.06,x0+w*(i+.5),y-.03,(z0+z1)/2);};
    grow.make(mat.wood,O,{part:'deck',to:.7},b=>{
        for(const z of [D.z0+.15,(D.z0+D.z1)/2,D.z1-.15])b.box(D.x1-D.x0,.14,.12,(D.x0+D.x1)/2,H-.13,z);planks(b,D.x0,D.x1,D.z0,D.z1);
    });
    const rail=(b,p,q)=>{      // столбики-ветки и две жерди
        const l=Math.hypot(q[0]-p[0],q[1]-p[1]),n=Math.max(1,Math.round(l/.9)),y=u=>H-(p[2]||0)*4*u*(1-u);
        for(let i=0;i<=n;i++){const u=i/n;b.box(.07,.95,.07,p[0]+(q[0]-p[0])*u,y(u)+.46,p[1]+(q[1]-p[1])*u);}
        for(let i=0;i<n;i++)for(const h of [.92,.5])grow.beam(b,[p[0]+(q[0]-p[0])*i/n,y(i/n)+h,p[1]+(q[1]-p[1])*i/n],[p[0]+(q[0]-p[0])*(i+1)/n,y((i+1)/n)+h,p[1]+(q[1]-p[1])*(i+1)/n],.055);
    };
    grow.make(mat.dark,O,{part:'deck',from:.7},b=>{
        rail(b,[D.x0,C.z1],[D.x0,D.z1]);rail(b,[D.x0,D.z1],[S.top,D.z1]);rail(b,[S.x0,D.z1],[D.x1,D.z1]);
        rail(b,[D.x1,D.z0],[D.x1,B.z-B.half]);rail(b,[D.x1,B.z+B.half],[D.x1,D.z1]);
    });
    // ---------- лестница ----------
    grow.make(mat.wood,O,{part:'stairs'},b=>{
        const run=(S.x1-S.x0)/S.n,zc=(S.z0+S.z1)/2,w=S.z1-S.z0;
        for(let i=0;i<S.n-1;i++)b.box(run+.04,.05,w,S.x0+run*(i+.5),H*(1-(i+1)/S.n)-.025,zc);
        planks(b,S.top,S.x0,S.z0,S.z1);
        for(const z of [S.z0+.06,S.z1-.05]){grow.beam(b,[S.x0,H-.2,z],[S.x1-.1,.02,z],.06,.2);}
        for(const x of [S.top+.1,S.x0-.05])b.box(.12,H,.12,x,H/2-.05,S.z1-.08);
        grow.beam(b,[S.x0,H+.9,S.z1-.05],[S.x1-.2,1.0,S.z1-.05],.06);for(const u of [.33,.66,1])b.box(.07,.95,.07,S.x0+(S.x1-.2-S.x0)*u,H*(1-u)+.55-.05*u,S.z1-.05);
        rail(b,[S.top,S.z1-.05],[S.x0,S.z1-.05]);rail(b,[S.top,S.z0],[S.top,S.z1-.05]);
    });
    // ---------- домик ----------
    const wall=(b,x0,x1,z,hole)=>{      // доски стены вдоль x; hole [x0,x1,y0,y1] — дверь или окно
        const n=Math.round((x1-x0)/.17),w=(x1-x0)/n;
        for(let i=0;i<n;i++){const x=x0+w*(i+.5),cut=hole.find(h=>x>h[0]&&x<h[1]),top=C.wall-.02*noise(i*3);
            for(const [a,c] of cut?[[0,cut[2]],[cut[3],top]]:[[0,top]])if(c-a>.03)b.box(w-.01,c-a,.05,x,H+(a+c)/2,z+(noise(i)-.5)*.015);}
    };
    const side=(b,x)=>{const n=Math.round((C.z1-C.z0)/.17),w=(C.z1-C.z0)/n;for(let i=0;i<n;i++){const z=C.z0+w*(i+.5),win=Math.abs(z-(C.z0+C.z1)/2)<.42;for(const [a,c] of win?[[0,.75],[1.5,C.wall]]:[[0,C.wall]])b.box(.05,c-a,w-.01,x+(noise(i+7)-.5)*.015,H+(a+c)/2,z);}};
    grow.make(mat.wall,O,{part:'walls',layer:'back',to:.6},b=>{wall(b,C.x0,C.x1,C.z0,[]);side(b,C.x0);side(b,C.x1);for(const x of [C.x0,C.x1])b.box(.11,C.wall,.11,x,H+C.wall/2,C.z0);});
    grow.make(mat.wall,O,{part:'walls',layer:'front',from:.6},b=>{
        wall(b,C.x0,C.x1,C.z1,[[...C.door,0,1.8],[-2.5,-1.5,.75,1.5]]);for(const x of [C.x0,C.x1])b.box(.11,C.wall,.11,x,H+C.wall/2,C.z1);
    });
    grow.make(mat.dark,O,{part:'walls',layer:'front',from:.8},b=>{
        const z=C.z1+.04,[a,c]=C.door;for(const x of [a,c])b.box(.08,1.85,.08,x,H+.92,z);b.box(c-a+.16,.09,.08,(a+c)/2,H+1.84,z);
        for(const y of [.72,1.53])b.box(1.16,.07,.09,-2,H+y,z);for(const x of [-2.54,-1.46,-2])b.box(.06,.8,.07,x,H+1.12,z);b.box(1.2,.16,.22,-2,H+.62,z+.12);
    });
    {
        const o={part:'roof',layer:'front'},x0=C.x0-.35,x1=C.x1+.35,zc=(C.z0+C.z1)/2,half=(C.z1-C.z0)/2+.42,rise=1.2,slope=Math.atan2(rise,half),w=Math.hypot(rise,half);
        grow.make(mat.dark,O,{...o,to:.4},b=>{
            for(let i=0;i<5;i++)for(const s of [-1,1])grow.beam(b,[x0+.1+(x1-x0-.2)*i/4,cy-.02,zc+s*half],[x0+.1+(x1-x0-.2)*i/4,cy+rise-.03,zc],.08);
            for(const x of [C.x0,C.x1])for(let i=1;i<9;i++){const u=Math.abs(i/9-.5)*2,h=(1-u)*rise*.92;b.box(.05,h,.2,x,cy+h/2,C.z0+(C.z1-C.z0)*i/9);}
        });
        grow.make(mat.roof,O,{...o,from:.4},b=>{for(const s of [-1,1]){
            const g=new THREE.BoxGeometry(x1-x0,.09,w),uv=g.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*(x1-x0)/1.6,uv.getY(i)*w/1.6);b.add(g,(x0+x1)/2,cy+rise/2+.04,zc+s*half/2,0,1,s*slope);}});
    }
    // ---------- мостик и вышка ----------
    grow.make(mat.wood,O,{part:'bridge',to:.6},b=>{const n=15,l=L.x0-D.x1;for(let i=0;i<n;i++){const u=(i+.5)/n;b.box(l/n-.03,.05,B.half*2,D.x1+l*u,H-B.sag*4*u*(1-u)-.03,B.z,0,0,-Math.atan(-B.sag*4*(1-2*u)/l));}});
    grow.make(mat.rope,O,{part:'bridge',from:.6},b=>{for(const s of [-1,1])rail(b,[D.x1,B.z+s*B.half,B.sag],[L.x0,B.z+s*B.half]);});
    grow.make(mat.dark,O,{part:'look',to:.5},b=>{for(const x of [L.x0+.1,L.x1-.1])for(const z of [L.z0+.1,L.z1-.1])b.add(new THREE.CylinderGeometry(.09,.12,H+1.9,9),x,(H+1.9)/2,z);for(const z of [L.z0+.1,L.z1-.1])b.box(L.x1-L.x0,.13,.12,(L.x0+L.x1)/2,H-.12,z);});
    grow.make(mat.wood,O,{part:'look',from:.5,to:.75},b=>planks(b,L.x0,L.x1,L.z0,L.z1));
    grow.make(mat.dark,O,{part:'look',from:.7},b=>{
        rail(b,[L.x1,L.z0],[L.x1,L.z1]);rail(b,[L.x0,L.z0],[L.x1,L.z0]);rail(b,[L.x0,L.z0],[L.x0,B.z-B.half]);
        for(const [a,c] of [[L.x0,G.x-.45],[G.x+.45,L.x1]])rail(b,[a,L.z1],[c,L.z1]);
    });
    {
        const g=new THREE.ConeGeometry(1.75,1.15,4,1,true).rotateY(Math.PI/4),uv=g.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*6,uv.getY(i)*1.1);
        const o={part:'look',from:.75,layer:'cap'},m=W((L.x0+L.x1)/2,H+2.4,(L.z0+L.z1)/2);grow.fade('cap',[box3(L.x0,H+1.8,L.z0,L.x1,H+3,L.z1)]).add(g,mat.roof,m,o);
    }
    // ---------- горка ----------
    {
        const pts=[];for(let i=0;i<=20;i++){const z=G.z0+(G.z1-G.z0)*i/20;pts.push([G.x,treeSlideY(z),z]);}
        const o={part:'slide',from:.4};
        grow.make(mat.dark,W(G.x,0,G.z1-1),{part:'slide',to:.4},b=>{for(const z of [G.z1-.25,G.z1-1.9]){const y=treeSlideY(z)-.06;for(const s of [-1,1])b.box(.08,y,.08,s*.34,y/2,z-G.z1+1);b.box(.76,.08,.08,0,y,z-G.z1+1);}});
        grow.add(grow.sweep([[-.46,.24],[-.42,.24],[-.38,.03],[-.3,0],[.3,0],[.38,.03],[.42,.24],[.46,.24]],pts),mat.slide,O,o);
    }
    // ---------- качели-шина, фонарики, уют внутри ----------
    const Q=T.swing,swing=new THREE.Group();swing.position.set(T.x+Q.x,level+Q.h,T.z+Q.z);swing.visible=false;kit.root.add(swing);
    grow.make(mat.dark,W(Q.x,0,Q.z),{part:'swing',to:.6},b=>{b.box(2.3,.14,.14,0,Q.h+.05,0);for(const s of [-1,1]){b.box(.13,Q.h,.13,s*.95,Q.h/2,0);grow.beam(b,[s*.95,1.2,0],[s*.95,0,.75],.08);grow.beam(b,[s*.95,1.2,0],[s*.95,0,-.75],.08);}});
    {
        const b=tools.gather();for(let i=0;i<3;i++){const a=i/3*Math.PI*2+.5;grow.beam(b,[0,0,0],[Math.sin(a)*.36,-Q.l,Math.cos(a)*.36],.022);}swing.add(b.mesh(mat.rope,false));
        const tyre=tools.placed('tyre',[at(0,-Q.l-.02,0,0,1.5,Math.PI/2)]);swing.add(tyre);
    }
    grow.put('lantern',[W(-2.95,cy-.62,C.z1+.32,0,.9),W(L.x0+.3,H+1.32,L.z1-.3,0,.8),W(-2.2,cy-.62,-1.7,0,.8)],{part:'lanterns',together:true,glass:lampGlass});
    grow.make(mat.dark,O,{part:'lanterns'},b=>b.box(.05,.05,.5,-2.95,cy-.1,C.z1+.25));
    const cosy={part:'inside',together:true};
    grow.put('pillows',[W(-4.45,H+.03,-2.6,1.2,1),W(-1.45,H+.03,-1.5,-1.2,1)],cosy).put('crate',W(-1.35,H,-2.35,0,.8),cosy).put('basket',W(-1.35,H+.36,-2.35,.3,1.1),cosy)
        .put('barrel',[W(-5,H,.35,0,.6),W(2.2,.01,3.5,1,.75)],cosy).put('binoculars',W(L.x1-.12,H+.98,-1,-Math.PI/2,1.6),cosy);
    grow.make(mat.rug,W(-3.1,H+.012,-1.55),cosy,b=>b.box(1.9,.02,.95,0,0,0));
    const flags=[],extra={[P.total]:(g,ax,az)=>{
        const b=tools.gather();b.box(.05,1.5,.05,0,.7,0);const pole=b.mesh(mat.dark),x=T.x+(L.x0+L.x1)/2-ax,z=T.z+(L.z0+L.z1)/2-az;pole.position.set(x,H+2.9,z);g.add(pole);
        const f=townFlag(kit,.95,.55,0x2f63b0,0xe6bd3a);f.position.set(x,H+4.05,z);g.add(f);flags.push(f);
    }};
    grow.spot(W((L.x0+L.x1)/2,H,-1),{part:'flags'});grow.seal();
    // ---------- жизнь: горка, качели ----------
    const ride=townRide(kit),pins=townPins(kit);let time=0,shown=0,bucket=null,push=0,angle=0,phase=0,amp=0;
    const slide={label:'Горка',start:{x:T.x+G.x,z:T.z-.12,yaw:0},
        seat(t){
            const u=Math.min(1,Math.max(0,t-.2)/1.9),z=G.z0+.2+(G.z1-G.z0-.3)*u*u*(1.6-.6*u),y=treeSlideY(z),d=(treeSlideY(z+.1)-treeSlideY(z-.1))/.2;
            return {x:T.x+G.x,y:level+y+.03,z:T.z+z,yaw:0,pitch:Math.atan(d)*.75,done:t>2.25};
        },exit:()=>({x:T.x+G.x,y:level,z:T.z+G.z1+.75,yaw:0})};
    const swinging={label:'Качели',start:{x:T.x+Q.x,z:T.z+Q.z+.95,yaw:Math.PI},begin(){phase=0;},
        seat(t){push=t<16?1:0;return {x:T.x+Q.x,y:level+Q.h-Math.cos(angle)*Q.l+.12,z:T.z+Q.z-Math.sin(angle)*Q.l,yaw:Math.PI,pitch:-angle,done:t>16&&amp<.08};},
        end(){push=0;},exit:()=>({x:T.x+Q.x,y:level,z:T.z+Q.z+1,yaw:0})};
    const ready=(n,x,y,z)=>{const q={x:T.x+x,y:level+y,z:T.z+z};return ()=>townDone(P,n,shown)?q:null;};
    pins.add('city/town-slide.webp','Горка',ready('slide',G.x,H+1.5,.35),1.7,()=>ride.start(slide));
    pins.add('city/town-tyre.webp','Качели',ready('swing',Q.x,1.75,Q.z),2.6,()=>ride.start(swinging));
    const view=townSite(kit,tools,{index:2,steps:grow.steps(extra),place:{x:T.x+T.board.x,z:T.z+T.board.z,rot:T.board.rot},wood:mat.wood,solid:step=>townLevels(treeObstacles(step),townHeroY()),
        onFrame(dt,p,night,now){
            shown=now;time+=dt;grow.update(dt,now,p);raise(Math.min(now,Math.max(0,grow.now)));pins.update(p);ride.update();
            amp+=((push?.62:0)-amp)*-Math.expm1(-dt*(push?.35:1.1));phase+=dt*2.25;angle=amp*Math.sin(phase);
            swing.visible=townDone(P,'swing',now);swing.rotation.x=angle;
            if(now>=P.total)for(const f of flags)f.wave(time);
            lampGlass.color.setRGB(.55+.45*night,.5+.32*night,.4+.1*night);
            if(p){const b=Math.round((p.y-level)*5);if(b!==bucket&&bucket!==null)view.obstacles.splice(0,Infinity,...townLevels(treeObstacles(now),b/5));bucket=b;}
        }});
    return {...view,get obstacles(){return view.obstacles;},grow,ride,slide,swinging,dispose(){tools.dispose();pins.dispose();view.dispose();}};
}
if(typeof CityParts!=='undefined')CityParts.add('spare1',createTownTree);
if(typeof townClears!=='undefined')townClears.push(townTreeClear);
globalThis.CityBuild?.addFloor(2,(x,z,step)=>{const y=townPick(treeFloors(x,z,step),townHeroY());return y===null?null:cityPlan.level+y;});
if(typeof module!=='undefined')module.exports={TOWN_TREE,treeFloors,treeObstacles,treeSlideY,townTreeClear};
