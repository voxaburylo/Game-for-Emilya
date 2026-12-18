'use strict';

// Decorations use the same local coordinates as the furniture and wall openings.
// The runner lies between the counter and the entrance, including in resized rooms.
function cityInteriorPlan(o,plan){
    const counter=plan.props[0],start=counter.z+counter.d/2+.25,end=o.d/2-.38;
    const length=Math.min(7,end-start),width=Math.min(1.86,o.w*.4);
    const margin=(o.w-counter.w)/2-.24;
    const artWidth=Math.min(1.74,margin-.46);
    const paintings=artWidth<.67?[]:[-1,1].map(dir=>({
        x:dir*(counter.w/2+margin/2),w:artWidth,h:artWidth*.71
    }));
    const windows=citySideWindows(o.d);
    const lamps=[];
    for(let i=1;i<windows.length;i++){
        if(i%2===1||windows.length===3)lamps.push((windows[i-1].z+windows[i].z)/2);
    }
    // A small hall with one window per side gets a sconce on each side of it.
    if(windows.length===1){
        const z=Math.min(windows[0].width/2+.55,(o.d-.48)/2-.3);
        lamps.push(-z,z);
    }
    return {runner:{width,length,z:end-length/2},paintings,windows,lamps};
}

function createCityInteriors(THREE,{details,tex,merger,shared}){
    const styles={
        cafe:{cloth:0x923438,shade:0x60272f,wood:0x643a27,rug:['#952f32','#203f48','#edb860','#ffedc1']},
        bakery:{cloth:0x427799,shade:0x294664,wood:0x87532c,rug:['#2d596d','#9d4735','#ffc06b','#fff0d3']},
        shop:{cloth:0x397056,shade:0x234c43,wood:0x553c28,rug:['#235c4d','#702e29','#d99039','#fff1c2']},
        police:{cloth:0x1f4e8c,shade:0x2c3e66,wood:0x4a4f57,rug:['#1f4e8c','#2c3e66','#e6c84a','#eef0f2']},
        office:{cloth:0x2b4f7a,shade:0x3b4048,wood:0x5a4030,rug:['#2b4f7a','#3b4048','#c9b27a','#eef0f2']},
        post:{cloth:0xc8202a,shade:0x5a5f66,wood:0x6b6f75,rug:['#5a5f66','#c8202a','#d9dde2','#f4f5f6']}
    };
    const gold=0xdba353,cream=0xffebbd,iron=0x352b27,walnut=0x5b3521;
    const tau=Math.PI*2,cache=new Map();
    function material(key,make){
        if(!cache.has(key)){
            const m=make();cache.set(key,m);shared.add(m);
        }
        return cache.get(key);
    }
    function canvas(w,h,draw){
        const c=document.createElement('canvas');c.width=w;c.height=h;
        draw(c.getContext('2d'));
        const t=new THREE.CanvasTexture(c);
        t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
        return t;
    }
    function hang(parent,geometry,mat,x,y,z,rx=0){
        const m=new THREE.Mesh(geometry,mat);
        m.position.set(x,y,z);m.rotation.x=rx;m.userData.skipSunCast=true;
        m.receiveShadow=true;parent.add(m);
        return m;
    }

    // Woven borders, rosettes and a stepped central medallion. One reusable map
    // per shop, independent of the size of the floor or the number of copies.
    function textile(g,[red,blue,ochre,ivory]){
        function border(p,c){
            g.fillStyle=c;g.fillRect(p,p,384-2*p,768-2*p);
        }
        function star(x,y,r,n,c){
            g.fillStyle=c;g.beginPath();
            for(let i=0;i<n*2;i++){
                const a=i*Math.PI/n,d=i%2?r*.58:r;
                g.lineTo(x+Math.cos(a)*d,y+Math.sin(a)*d);
            }
            g.closePath();g.fill();
        }
        function flower(x,y,r){
            star(x,y,r,8,ivory);star(x,y,r*.76,8,red);
            star(x,y,r*.48,6,ochre);star(x,y,r*.21,4,blue);
        }
        [blue,ochre,red,ivory,blue].forEach((c,i)=>border([0,5,9,15,19][i],c));
        for(let x=32;x<384;x+=32)for(const y of [34,734])flower(x,y,13);
        for(let y=64;y<725;y+=32)for(const x of [34,350])flower(x,y,13);
        border(49,ochre);border(54,ivory);border(58,blue);border(63,red);
        for(let i=0;i<13;i++)for(let j=0;j<5;j++){
            const x=88+j*52,y=84+i*50;
            star(x,y,13,4,ochre);star(x,y,8,4,blue);
        }
        for(const y of [177,384,591]){
            const r=y===384?122:87;
            star(192,y,r,4,ivory);star(192,y,r*.94,4,blue);
            star(192,y,r*.71,8,ochre);star(192,y,r*.63,8,blue);
            flower(192,y,r*.47);
        }
        for(let x=0;x<384;x+=3){
            g.fillStyle='rgba(255,244,204,.11)';g.fillRect(x,0,1,768);
        }
        for(let y=0;y<768;y+=3){
            g.fillStyle='rgba(35,20,12,.15)';g.fillRect(0,y,384,1);
        }
    }
    function rug(parent,b,r,s){
        const mat=material('rug-'+s,()=>new THREE.MeshLambertMaterial({
            map:canvas(384,768,g=>textile(g,styles[s].rug))
        }));
        b.box(styles[s].shade,0,.006,r.z,r.width,.012,r.length);
        hang(parent,new THREE.PlaneGeometry(r.width,r.length),mat,0,.014,r.z,-Math.PI/2);
        for(const sign of [-1,1])for(let i=0;i<44;i++){
            const x=r.width*((i+.5)/44-.5),z=r.z+sign*(r.length/2+.039);
            b.box(i%3?cream:gold,x,.006,z,r.width/67,.008,.084+.012*Math.cos(i));
        }
    }

    function plant(b,x,y,z,size,variant){
        const pot=[0xab5634,0x3e7674,0xf3dbaf][variant%3];
        b.can(pot,x,y+.091*size,z,.11*size,.182*size,.11*size);
        b.can(gold,x,y+.157*size,z,.119*size,.024*size,.119*size);
        b.can(0x392d22,x,y+.185*size,z,.098*size,.012*size,.098*size);
        for(let i=0;i<8;i++){
            const a=tau*i/8+variant,lean=i%2?.85:.43,dx=.1*size*Math.sin(a),dz=.1*size*Math.cos(a);
            b.bud([0x4c763a,0x7da53d,0x315a38][i%3],x+dx,y+(.31+.06*Math.cos(2*i))*size,z+dz,
                .055*size,.184*size,.048*size,a,lean);
        }
    }
    function curtains(b,z,width,style){
        const half=width/2;
        b.can(walnut,z,2.72,.136,.026,width+.5,.026,0,0,Math.PI/2);
        for(const dir of [-1,1]){
            b.bud(gold,z+dir*(half+.26),2.72,.136,.067,.067,.067);
            // The pleats narrow at the tie and fan back out over the sill.
            const rows=[[2.7,.64,0],[2.14,.47,.025],[1.53,.18,.012],[.78,.45,.064]];
            function point(row,i){
                const [y,w,p]=rows[row],u=i/12;
                return [z+dir*(half+.15-u*w),y-(row===3?.035*Math.sin(u*10):0),
                    .14+p+.042*Math.cos(i*Math.PI/2)];
            }
            for(let i=0;i<12;i++){
                for(let j=0;j<3;j++)b.face(i===11?cream:i%4===2?style.shade:style.cloth,
                    point(j,i),point(j,i+1),point(j+1,i+1),point(j+1,i));
                if(i%3===0)b.can(gold,z+dir*(half+.14-i*.053),2.7,.136,.016,.11,.016);
            }
            b.box(gold,z+dir*(half+.063),1.53,.197,.21,.069,.055);
            b.can(cream,z+dir*half,1.431,.232,.014,.18,.014);
            b.bud(gold,z+dir*half,1.33,.232,.037,.082,.037);
        }
    }

    // Local +Z faces into the room. Sconces and their light on the plaster
    // belong to the same wall so that cutaway views hide both together.
    function wallLights(parent,b,positions){
        if(!positions.length)return;
        const glow=merger();
        for(const [x,y] of positions){
            b.box(iron,x,y-.12,.052,.17,.46,.09);
            b.box(gold,x,y-.27,.174,.066,.067,.31);
            b.can(iron,x,y-.207,.28,.15,.07,.15);
            b.can(0xffedab,x,y,.28,.119,.39,.119);
            b.can(gold,x,y+.2,.28,.155,.056,.155);
            b.add(new THREE.CylinderGeometry(.036,.19,.14,8),iron,x,y+.29,.28);
            b.bud(gold,x,y+.39,.28,.044,.062,.044);
            for(const k of [-1,1])b.box(walnut,x+k*.089,y,.364,.018,.39,.017);
            glow.add(new THREE.PlaneGeometry(1.86,2.03),x,y,.025);
            glow.add(new THREE.PlaneGeometry(.82,.82),x,y,.41);
        }
        const m=material('light',()=>new THREE.MeshBasicMaterial({
            map:canvas(96,96,g=>{
                const gradient=g.createRadialGradient(48,48,0,48,48,48);
                gradient.addColorStop(0,'rgba(255,208,111,.88)');
                gradient.addColorStop(.31,'rgba(255,177,66,.42)');
                gradient.addColorStop(1,'rgba(255,151,26,0)');
                g.fillStyle=gradient;g.fillRect(0,0,96,96);
            }),blending:THREE.AdditiveBlending,transparent:true,depthWrite:false
        }));
        glow.mesh(m,parent).renderOrder=1;
    }

    function gallery(parent,b,paintings){
        const lights=[];
        for(const {x,w,h} of paintings){
            const y=1.62,old=x<0;
            b.box(walnut,x,y,.048,w+.15,h+.15,.087);
            b.box(gold,x,y,.095,w+.09,h+.09,.035);
            b.box(cream,x,y,.117,w+.035,h+.035,.016);
            const art=material(old?'mill':'palace',()=>new THREE.MeshLambertMaterial({map:tex(old?
                'furniture/fancy_picture_frame_01/textures/fancy_picture_frame_01_canvas_diff_1k.jpg':
                'furniture/hanging_picture_frame_02/textures/hanging_picture_frame_02_artwork_diff_1k.jpg')}));
            const plane=new THREE.PlaneGeometry(w,h),uv=plane.attributes.uv;
            for(let i=0;i<uv.count;i++)uv.setXY(i,.04+.92*uv.getX(i),(old?.18:.255)+(old?.67:.475)*uv.getY(i));
            hang(parent,plane,art,x,y,.13);
            lights.push([x,Math.min(2.59,y+h/2+.39)]);
        }
        wallLights(parent,b,lights);
    }
    function serviceWall(o,parent,b){
        if(o.h<3.3||o.w<6||!['shop','bakery','cafe'].includes(o.s))return;
        const style=styles[o.s],y=2.69;
        const words={
            shop:['З РИНКУ','Овочі  •  Фрукти  •  Зелень'],
            bakery:['З ПЕЧІ','Хліб  •  Булочки  •  Пироги'],
            cafe:['КАВОВА КАРТА','Еспресо  •  Лате  •  Капучино']
        }[o.s];
        const panel=material('menu-'+o.s,()=>new THREE.MeshLambertMaterial({map:canvas(768,192,g=>{
            g.fillStyle='#18322e';g.fillRect(0,0,768,192);
            g.strokeStyle='#d7bb7b';g.lineWidth=4;g.strokeRect(10,10,748,172);
            g.textAlign='center';g.fillStyle='#ffe0a0';g.font='bold 54px Georgia';g.fillText(words[0],384,77);
            g.fillStyle='#fff8e4';g.font='39px sans-serif';g.fillText(words[1],384,145,695);
        })}));
        b.box(style.wood,0,y,.07,3.46,.94,.14);
        hang(parent,new THREE.PlaneGeometry(3.32,.83),panel,0,y,.15);
        const x=o.w*.34;
        b.can(walnut,x,y,.105,.316,.13,.316,0,Math.PI/2);
        b.can(cream,x,y,.178,.276,.018,.276,0,Math.PI/2);
        for(let i=0;i<12;i++){
            const a=i*tau/12;
            b.box(iron,x+Math.sin(a)*.233,y+Math.cos(a)*.233,.193,.015,.043,.012,0,0,-a);
        }
        b.box(iron,x-.054,y+.036,.21,.018,.13,.012,0,0,.98);
        b.box(iron,x+.076,y+.054,.21,.012,.19,.012,0,0,-.95);
        for(const u of [-1.08,1.08]){
            b.box(iron,u,3.18,.2,.045,.045,.34);
            b.can(gold,u,3.132,.36,.101,.072,.101);
            b.can(cream,u,3.09,.36,.084,.027,.084);
        }
    }
    function wall(o,layout,part){
        const holder=new THREE.Group(),b=details.batch(),{nx,side}=part,style=styles[o.s];
        holder.name='venue-wall-decor';
        side.add(holder);
        const span=(nx?o.d:o.w)-.48;
        holder.position.set(nx*(o.w/2-.24),0,nx?0:-o.d/2+.24);
        holder.rotation.y=-nx*Math.PI/2;
        // Recessed wooden dado below the windows.
        b.box(style.wood,0,.39,.012,span,.66,.024);
        b.box(gold,0,.686,.034,span,.018,.028);
        const panels=Math.round(span/.78);
        for(let i=0;i<panels;i++){
            const x=span*((i+.5)/panels-.5);
            b.box(0x452b21,x,.406,.033,span/panels-.068,.45,.023);
            b.box(style.wood,x,.406,.046,span/panels-.122,.395,.023);
        }
        if(nx){
            for(const [i,win] of layout.windows.entries()){
                curtains(b,win.z,win.width,style);
                b.box(0xa27040,win.z,.88,.075,win.width+.04,.067,.17);
                plant(b,win.z+(i%2?-.18:.18),.915,.067,.7,i);
            }
            wallLights(holder,b,layout.lamps.map(x=>[x,2.04]));
        }else{gallery(holder,b,layout.paintings);serviceWall(o,holder,b);}
        b.finish(holder);
        return holder;
    }

    function board(parent,a,s){
        const special=a.x>0&&s==='bakery';
        const mat=material(special?'pie':'board-'+s,()=>new THREE.MeshLambertMaterial({
            map:canvas(256,384,g=>{
                g.fillStyle='#1e3435';g.fillRect(0,0,256,384);
                g.strokeStyle='#eec27d';g.lineWidth=3;g.strokeRect(9,9,238,366);
                g.font='bold 40px Georgia,serif';g.textAlign='center';g.fillStyle='#ffde99';
                if(special){
                    const pie=cityMeals.bakery[2];
                    g.fillText('Сегодня',128,67,205);
                    g.strokeStyle='#fbe1b0';g.lineWidth=6;
                    g.beginPath();g.ellipse(128,170,83,59,0,0,tau);
                    g.fillStyle='#b64054';g.fill();g.stroke();
                    for(const dir of [-1,1])for(let i=-2;i<=2;i++){
                        const t=Math.sqrt(1-i*i*.115),x=i*19;
                        g.beginPath();g.moveTo(128+x-55*t,170+dir*(x+55*t)*.7);
                        g.lineTo(128+x+55*t,170+dir*(x-55*t)*.7);g.stroke();
                    }
                    g.fillStyle='#fff3d9';g.font='italic 29px Georgia,serif';g.fillText(pie.name,128,284,222);
                    g.fillStyle='#ffde99';g.font='bold 33px Georgia,serif';g.fillText('—  '+pie.price+'  —',128,337);
                    return;
                }
                g.fillText(s==='shop'?'РЫНОК':'МЕНЮ',128,68);
                g.fillRect(48,86,160,2);
                const rows=cityMeals[s]||[{name:'Ягоды'},{name:'Овощи'},{name:'Фрукты'}];
                rows.slice(0,3).forEach(({name,price},i)=>{
                    g.fillStyle='#fff3d9';g.font='italic 27px Georgia,serif';
                    g.fillText(name,128,131+80*i,214);
                    g.fillStyle='#eec27d';g.font='bold 23px Georgia,serif';
                    g.fillText(price?'—  '+price+'  —':'✦',128,162+80*i);
                });
            })
        }));
        // Inclination and inset follow the two faces of standing_chalkboard_01.
        const rise=a.h*.735,run=a.d*.31;
        for(const dir of [-1,1]){
            const face=hang(parent,new THREE.PlaneGeometry(a.w*.807,Math.hypot(rise,run)*.971),mat,
                a.x,a.h*.584,a.z+dir*a.d*.247,-dir*Math.atan2(run,rise));
            if(dir===-1)face.rotateY(Math.PI);
        }
    }

    // Closed rings share vertices across the seam. Each profile is made once,
    // then batched with the room, so a full crate costs no extra draw calls.
    const forms=new Map();
    function form(name,profile,lobes=0,depth=0,n=14){
        if(forms.has(name))return forms.get(name);
        const xyz=[],idx=[],shade=[];
        for(let j=0;j<profile.length;j++){
            const [r,y]=profile[j];
            for(let i=0;i<n;i++){
                const a=i*tau/n,g=lobes?Math.cos(a*lobes):0,radius=r*(1+g*depth);
                xyz.push(radius*Math.cos(a),y,radius*Math.sin(a));
                shade.push((.58+.48*y)*(1+g*depth));
                if(j){
                    const u=(j-1)*n+i,v=(j-1)*n+(i+1)%n;
                    if(profile[j-1][0])idx.push(u,u+n,v);
                    if(r)idx.push(v,u+n,v+n);
                }
            }
        }
        const shape=new THREE.BufferGeometry();
        shape.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
        shape.setIndex(idx);shape.userData.shade=shade;
        forms.set(name,shape);
        return shape;
    }
    function produceModels(){
        const round=[[0,.01],[.45,.03],[.77,.14],[.94,.32],[1,.56],[.92,.79],[.68,.94],[.36,1],[0,.9]];
        return [
            ['Томаты',0xdc3420,form('tomato',round,5,.036,20),.11,.174],
            ['Груши',0xb3cc35,form('pear',[[0,0],[.55,.03],[.9,.14],[1,.31],[.92,.48],[.63,.66],[.43,.85],[.28,.98],[0,1]]),.094,.237],
            ['Тыквы',0xf8881d,form('pumpkin',round,8,.115,16),.108,.17],
            ['Яблоки',0xc61e30,form('apple',[[0,.06],[.45,0],[.79,.18],[1,.55],[.96,.79],[.75,.96],[.42,1],[0,.84]],5,.035,15),.1,.195],
            ['Баклажаны',0x633572,form('aubergine',[[0,0],[.58,.03],[.89,.12],[1,.28],[.84,.54],[.56,.79],[.44,.93],[0,1]]),.084,.264],
            ['Перцы',0xf2b722,form('pepper',[[0,.08],[.64,.01],[.83,.12],[.92,.54],[1,.8],[.83,.97],[.53,1],[0,.85]],4,.109,16),.091,.205]
        ];
    }
    const crops=produceModels();
    const leaf=form('leaf',[[0,0],[.69,.24],[1,.49],[.7,.72],[0,1]],0,0,7);
    function fruit(b,kind,x,y,z,angle,size=1){
        const [,color,model,r,h]=crops[kind];
        b.add(model,color,x,y,z,r*size,h*size,r*size,angle);
        const tip=y+h*size*(kind===1||kind===4?.98:.92);
        b.can(kind===1||kind===3?walnut:0x386829,x,tip+.018*size,z,.009*size,.057*size,.009*size,0,.16);
        const calyx=kind===0||kind===4||kind===5;
        for(let i=0;i<(calyx?5:1);i++){
            const a=angle+i*tau/5;
            b.add(leaf,i%2?0x34732c:0x579335,x,tip+.018*size,z,
                (calyx?.019:.027)*size,.081*size,.009*size,a,calyx?1.67:1.07);
        }
    }
    const jar=form('jar',[[0,0],[.84,0],[.96,.05],[1,.12],[1,.77],[.96,.86],[.77,.93],[.76,1],[0,1]]);
    const bottle=form('bottle',[[0,0],[.84,0],[1,.055],[1,.58],[.93,.67],[.45,.79],[.38,.85],[.38,1],[0,1]],0,0,10);
    function preserves(b,x,y,z,color){
        b.add(jar,color,x,y,z,.092,.25,.092);
        b.can(cream,x,y+.122,z,.094,.096,.094);
        for(const v of [.084,.16])b.can(color,x,y+v,z,.095,.008,.095);
        b.can(gold,x,y+.254,z,.083,.029,.083);
        b.can(color,x,y+.269,z,.066,.004,.066);
    }
    function produce(b,a,tags){
        const dir=-Math.sign(a.x),top=a.h;
        for(let i=-1;i<=1;i++){
            const z=a.z+i*a.d/3,kind=i+1+(a.z>0?3:0);
            const color=crops[kind][1];
            preserves(b,a.x+.19*dir,top*.265,z,color);
            for(const k of [-1,1]){
                const x=a.x+.136*dir,cz=z+k*.105,y=top*.508;
                b.add(bottle,k===1?0x547330:0x983f20,x,y,cz,.068,.31,.068);
                b.can(cream,x,y+.121,cz,.069,.081,.069);
                b.can(gold,x,y+.306,cz,.032,.043,.032);
                fruit(b,(kind+2)%6,x,top*.754,cz,i*2.4+k,.88);
            }
            b.box(0x86502e,a.x,top+.026,z,.56,.052,.54);
            for(const k of [-1,1]){
                for(const h of [.078,.144]){
                    b.box(h>.1?0xc38c52:0xb6763c,a.x+.263*k,top+h,z,.03,.052,.54);
                    b.box(0xb77641,a.x,top+h,z+.255*k,.51,.052,.03);
                }
                for(const side of [-1,1]){
                    b.box(walnut,a.x+.268*k,top+.11,z+side*.238,.038,.145,.044);
                }
            }
            tags.push({x:a.x+dir*.293,y:top+.108,z,dir,kind});
            for(let j=0;j<5;j++){
                const x=a.x+(j===4?0:j%2?.112:-.112),cz=z+(j===4?0:j>1?.11:-.11);
                const y=top+.052+(j===4?crops[kind][4]*.7:0);
                fruit(b,kind,x,y,cz,j*2.4+i,.93+.06*Math.sin(j+kind));
            }
        }
    }
    function labels(parent,tags){
        const mat=material('market-labels',()=>new THREE.MeshLambertMaterial({
            map:canvas(384,768,g=>{
                for(let i=0;i<crops.length;i++){
                    const y=128*i;
                    g.fillStyle='#e3ac62';g.fillRect(0,y,384,128);
                    g.fillStyle='#193b32';g.fillRect(6,y+6,372,116);
                    g.fillStyle='#fff6dc';g.font='bold 64px Georgia,serif';g.textAlign='center';
                    g.fillText(crops[i][0],192,y+84,338);
                }
            })
        }));
        const batch=merger();
        for(const {x,y,z,dir,kind} of tags){
            const plate=new THREE.PlaneGeometry(.382,.127),uv=plate.attributes.uv;
            for(let i=0;i<uv.count;i++)uv.setY(i,(5-kind+uv.getY(i))/6);
            batch.add(plate,x,y,z,dir*Math.PI/2);
            plate.dispose();
        }
        batch.mesh(mat,parent);
    }
    // Cardboard parcels with a strip of tape and a white label, a few per cubby.
    const cardboard=[0xb98a56,0xa8794a,0xc79c66,0x9c6e42];
    function parcels(b,x,y,z,width,depth,seed,ry=0){
        const c=Math.cos(ry),n=Math.sin(ry);
        const at=(u,v,dy,c0,w,h,d)=>b.box(c0,x+u*c+v*n,y+dy,z-u*n+v*c,w,h,d,ry);
        let u=-width/2+.03,i=seed;
        while(u<width/2-.12){
            const w=.16+.1*((i*7)%3),h=.11+.06*((i*5)%3),d=Math.min(depth-.06,.2+.08*((i*3)%2));
            if(u+w>width/2-.02)break;
            const m=u+w/2;
            at(m,0,h/2,cardboard[i%4],w,h,d);
            at(m,0,h+.002,0xd6c08a,.05,.004,d+.004);
            at(m+w*.15,d/2+.002,h*.55,0xf4f4f0,w*.4,h*.4,.004);
            u+=w+.025;i++;
        }
    }
    function backShelf(b,a,s){
        if(s==='post'){
            for(const level of [.265,.508,.754])parcels(b,a.x,a.h*level,a.z+.05,a.w,a.d,Math.round(level*10+a.x));
            return;
        }
        // Center goods in each cubby; otherwise they intersect the dividers.
        if(s==='shop')for(let i=-1;i<=1;i++){
            preserves(b,a.x+i*a.w/3,a.h*.265,a.z+.05,crops[i+1][1]);
        }
        for(const level of [.508,.754]){
            const y=a.h*level,z=a.z+.051;
            for(let i=-1;i<=1;i++){
                const x=a.x+i*a.w/3;
                if(s==='shop'&&level<.7){
                    for(const k of [-1,1])fruit(b,i+1+(a.x>0?3:0),x+k*.126,y,z,k+i);
                }else if(s==='cafe'&&i===0){
                    for(let j=0;j<4;j++)b.can(j%2?cream:0x487377,x,y+.026+j*.05,z,.137,.047,.137);
                }else if(s==='bakery'&&level>.7){
                    b.box(0xb97b45,x,y+.065,z,.33,.13,.24);
                    for(const k of [-1,0,1]){
                        b.bud(0xf5b552,x+k*.091,y+.227,z,.069,.226,.078,0,-.24,-k*.21);
                    }
                }else{
                    const colors=s==='cafe'?[0x492819,0x8a4824,0x46735f]:[0xb53b42,0x79943c,0xee9327];
                    for(const k of [-1,1])preserves(b,x+k*.106,y,z,colors[(i+1+(k===1?1:0)+(level>.7?1:0))%3]);
                }
            }
        }
    }
    function coffeeMachine(b,x,z){
        const steel=0xb9b6a6;
        b.box(iron,x,1.04,z,1,.08,.52);
        b.box(steel,x,1.28,z-.175,.94,.49,.13);
        for(const k of [-1,1]){
            b.box(0x922c26,x+k*.433,1.31,z,.102,.51,.49);
            b.can(iron,x+k*.165,1.465,z+.081,.079,.11,.078);
            b.box(walnut,x+k*.165,1.45,z+.204,.053,.048,.21);
            b.can(cream,x+k*.165,1.155,z+.072,.087,.15,.087);
            b.can(0x4a2411,x+k*.165,1.231,z+.072,.073,.006,.073);
        }
        b.box(0x892127,x,1.616,z,1.013,.22,.541);
        b.box(steel,x,1.727,z,1.026,.033,.55);
        b.can(cream,x,1.61,z+.283,.082,.032,.082,0,Math.PI/2);
        b.box(iron,x+.012,1.623,z+.306,.058,.012,.012,0,0,.86);
        for(const offset of [-.36,-.28,.28,.36])b.bud(gold,x+offset,1.62,z+.28,.033,.032,.024);
    }
    // Office binders and file boxes in coloured rows on the open shelves.
    const binderColors=[0x2b4f7a,0x8a2f2a,0x3d6b46,0xd9b54a,0x4a4f57,0xe8e4da];
    function binders(b,a){
        let k=Math.round(a.x*7);
        for(const level of [.31,.55,.78]){
            let u=-a.w/2+.08;
            const y=a.h*level;
            while(u<a.w/2-.14){
                if((k*5)%7===0){u+=.12;k++;continue;}  // gaps between the rows
                const t=.045+.02*(k%3),h=.24+.04*((k*3)%3);
                b.box(binderColors[k%6],a.x+u+t/2,y+h/2,a.z+.02,t,h,a.d*.7);
                u+=t+.006;k++;
            }
        }
    }
    // A monitor at the wall side of an office desk, keyboard and mouse in front of the chair.
    function computer(b,a){
        const s=Math.sign(a.x)||1,y=a.h,x=a.x+s*.2;
        b.box(iron,x,y+.012,a.z,.2,.024,.24);
        b.box(iron,x,y+.13,a.z,.04,.22,.05);
        b.box(iron,x,y+.37,a.z,.04,.32,.56);
        b.box(0x1d3a52,x-s*.022,y+.37,a.z,.006,.28,.52);
        b.box(0xd9dcdf,a.x-s*.12,y+.01,a.z,.16,.018,.46);
        b.box(0xd9dcdf,a.x-s*.14,y+.012,a.z+.33,.1,.022,.06);
        b.box(0xf4f4f0,a.x+s*.05,y+.004,a.z-.45,.3,.008,.21,.2);
    }
    function dining(b,a){
        const {x,z}=a;
        // Porcelain, folded linen and a biscuit opposite the existing cup.
        b.can(cream,x+.312,.805,z,.147,.023,.147);
        b.can(0xe0ab5b,x+.312,.826,z,.088,.025,.088);
        for(let i=0;i<5;i++)b.bud(walnut,x+.312+.05*Math.cos(i*tau/5),.839,z+.05*Math.sin(i*tau/5),.013,.009,.013);
        b.box(0xf8dfb0,x+.312,.8,z+.237,.21,.019,.117,.18);
        b.box(0x9d3535,x+.312,.811,z+.237,.056,.008,.117,.18);
        b.box(0x823632,x,.797,z,.24,.009,1.07);
        for(const sign of [-1,1])b.box(gold,x+sign*.099,.802,z,.012,.006,1.07);
    }
    function till(b,a,s){
        const style=styles[s],x=a.w/2,z=a.z+.369;
        const count=Math.max(2,Math.round(a.w/.83));
        for(let i=0;i<count;i++){
            const u=a.w*((i+.5)/count-.5);
            b.box(style.wood,u,.524,z,a.w/count-.045,.602,.048);
            b.box(gold,u,.524,z+.026,a.w/count-.102,.532,.016);
            b.box(style.cloth,u,.524,z+.04,a.w/count-.138,.496,.021);
            b.bud(gold,u,.524,z+.065,.045,.045,.023);
        }
        if(a.w<3)return;
        // Card terminal with a screen, keypad and a printed slip beside the till.
        const px=a.w*.32,pz=a.z+.27;
        b.box(iron,px,1.056,pz,.19,.1,.26,0,.18);
        b.box(0x79c6ba,px,1.122,pz-.054,.145,.012,.082,0,.18);
        for(let i=-1;i<=1;i++)for(let j=0;j<3;j++)
            b.box(j===2?0x74ad75:cream,px+i*.042,1.109-j*.007,pz+.015+j*.032,.032,.014,.021);
        b.box(0xfffaeb,px-.178,1.012,pz-.02,.103,.009,.171);
        for(let j=0;j<5;j++)b.box(0x605642,px-.178,1.018,pz-.073+j*.023,.071,.003,.004);
        plant(b,-x+.2,1,a.z,.92,2);
        if(s==='cafe'){
            for(let i=0;i<3;i++)b.can(cream,x-.203,1.021+i*.038,a.z,.148,.037,.148);
        }else preserves(b,x-.175,1,a.z,0x993d25);
    }
    function furnish(o,plan,inside,sides){
        const layout=cityInteriorPlan(o,plan),b=details.batch();
        const tags=[];
        if(o.s==='shop'){
            const till=plan.props[0];
            for(let i=0;i<6;i++)fruit(b,i,till.w*((i+.5)*.56/6-.4),1.036,till.z,i,Math.min(1,till.w/3));
        }
        const walls=sides.map(part=>wall(o,layout,part));
        rug(inside,b,layout.runner,o.s);
        till(b,plan.props[0],o.s);
        if(o.s==='cafe'&&plan.props[0].w>=3.9)coffeeMachine(b,-plan.props[0].w*.25,plan.props[0].z);
        for(const {x,z} of plan.pots){
            plant(b,x,0,z,2.65,o.s==='shop'?0:o.s==='cafe'?1:2);
        }
        for(const a of plan.props.slice(1)){
            if(a.model==='round_wooden_table_01')dining(b,a);
            if(a.model==='standing_chalkboard_01')board(inside,a,o.s);
            if(a.model==='WoodenTable_01'&&['office','police'].includes(o.s))computer(b,a);
            if(a.model==='wooden_bookshelf_worn')binders(b,a);
            if(a.model==='wooden_display_shelves_01'){
                if(a.d>a.w&&o.s==='post'){
                    // Side racks run along the wall; the labels face the room.
                    for(const level of [.265,.508,.754])parcels(b,a.x,a.h*level,a.z,a.d-.06,a.w,Math.round(level*10+a.z),a.x>0?-Math.PI/2:Math.PI/2);
                }else if(a.d>a.w)produce(b,a,tags);
                else backShelf(b,a,o.s);
            }
        }
        if(tags.length)labels(inside,tags);
        b.finish(inside);
        return walls;
    }
    return {furnish};
}
