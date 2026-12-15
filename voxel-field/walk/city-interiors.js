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
    return {runner:{width,length,z:end-length/2},paintings,windows,lamps};
}

function createCityInteriors(THREE,{details,tex,merger,shared}){
    const styles={
        cafe:{cloth:0x923438,shade:0x60272f,wood:0x643a27,rug:['#952f32','#203f48','#edb860','#ffedc1']},
        bakery:{cloth:0x427799,shade:0x294664,wood:0x87532c,rug:['#2d596d','#9d4735','#ffc06b','#fff0d3']},
        shop:{cloth:0x397056,shade:0x234c43,wood:0x553c28,rug:['#235c4d','#702e29','#d99039','#fff1c2']}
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
        }else gallery(holder,b,layout.paintings);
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
                rows.forEach(({name,price},i)=>{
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

    function preserves(b,x,y,z,color){
        b.can(color,x,y+.128,z,.092,.25,.092);
        b.can(cream,x,y+.128,z,.094,.092,.094);
        b.can(gold,x,y+.264,z,.098,.032,.098);
        b.can(color,x,y+.281,z,.07,.003,.07);
    }
    function produce(b,a){
        // Fill the open side of each cubby, and the crates on the top shelf.
        const dir=-Math.sign(a.x),top=a.h;
        for(let i=-1;i<=1;i++){
            const z=a.z+i*a.d/3;
            preserves(b,a.x+.229*dir,top*.265,z,[0xb74125,0x739732,0xe89429][i+1]);
            b.box(0x99623b,a.x,top+.055,z,.55,.103,.54);
            for(const k of [-1,1]){
                b.box(0xbb8045,a.x+.26*k,top+.132,z,.039,.137,.54);
                b.box(walnut,a.x+.26*k,top+.144,z,.043,.023,.54);
                b.box(0xb77641,a.x,top+.132,z+.25*k,.49,.136,.032);
            }
            for(let j=0;j<5;j++){
                const x=a.x+(j===4?0:j%2?.104:-.104),cz=z+(j===4?0:j>1?.11:-.11);
                const y=top+(j===4?.314:.196);
                b.bud([0x9eba39,0xe6a725,0xc13220][i+1],x,y,cz,.122,.114,.122,j);
                b.bud(0x427b34,x+.022,y+.1,cz,.054,.019,.035,j,0,.43);
            }
        }
    }
    function backShelf(b,a,s){
        // Three cubbies per tier. Keep the lower row for plated items.
        for(const level of [.508,.754]){
            const y=a.h*level,z=a.z+.051;
            for(let i=-1;i<=1;i++){
                const x=a.x+i*a.w/3;
                if(s==='cafe'&&i===0){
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
        plant(b,-x+.2,1,a.z,.92,2);
        if(s==='cafe'){
            for(let i=0;i<3;i++)b.can(cream,x-.203,1.021+i*.038,a.z,.148,.037,.148);
        }else preserves(b,x-.175,1,a.z,0x993d25);
    }
    function furnish(o,plan,inside,sides){
        const layout=cityInteriorPlan(o,plan),b=details.batch();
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
            if(a.model==='wooden_display_shelves_01'){
                if(a.d>a.w)produce(b,a);
                else backShelf(b,a,o.s);
            }
        }
        b.finish(inside);
        return walls;
    }
    return {furnish};
}
