'use strict';

// Furnished apartments use the same plot, coordinate system and furniture as
// the street. The room replaces just its own closed shell for the local visit.
function apartmentPlan(P,o,repairs=0){
    const {w,d}=P.dims(o),X=w/2,Z=d/2,compact=d<6;
    const R=Math.PI/2,things=[],walls=[],obstacles=[];
    function point(x,z){
        const [u,v]=P.rot(x,z,o.r);
        return {x:o.x+u,z:o.z+v};
    }
    function local(x,z){return P.rot(x-o.x,z-o.z,-o.r);}
    function solid(x,z,w,d,r=0){
        const record={...point(x,z),hw:w/2,hd:d/2,rot:o.r+r};
        obstacles.push(record);
        return record;
    }
    function wall(x,z,length,r,partition=false){
        walls.push({x,z,length,r,partition});
        solid(x,z,length,.14,r);
    }
    function put(id,x,z,w,h,d,r=0){
        things.push({id,x,z,w,h,d,r,obstacle:solid(x,z,w,d,r)});
    }
    // The 1.8 m doorway is also a walking exit. The middle aisle stays clear.
    wall(0,-Z+.09,w,0);
    for(const k of [-1,1]){
        wall(k*(X-.09),0,d,-k*R);
        wall(k*(X+.9)/2,Z-.09,X-.9,Math.PI);
    }
    const bathW=compact?2.1:2.65,bathD=compact?2.16:2.75;
    const bx=X-bathW,bz=Z-bathD;
    wall(X-bathW/2,bz,bathW,0,true);
    wall(bx,bz+.38,.76,R,true);
    wall(bx,Z-.22,.44,R,true);
    put('shower_cabin',X-.72,bz+.63,1,2.14,1);
    put('bath_toilet',bx+.54,Z-.55,.5,.84,.66,Math.PI);
    put('bath_basin',X-.64,Z-.48,.72,.94,.54,Math.PI);
    put('GothicBed_01',-X+1.32,-Z+1.32,1.78,1.35,2.23);
    put('ClassicNightstand_01',-X+2.62,-Z+.58,.61,.63,.53);
    const kitchen=X-.54;
    put('fridge_retro',kitchen,-Z+.58,.67,1.79,.76);
    put('kitchen_sink',kitchen-1.1,-Z+.52,1.48,.92,.64);
    put('electric_stove',kitchen-2.18,-Z+.52,.65,.92,.63);
    if(compact){
        put('GreenChair_01',-X+.69,Z-.77,.76,1,.86,R);
        put('round_wooden_table_01',-X+1.88,Z-.79,.93,.76,.93);
        put('drawer_cabinet',-X+2.74,Z-.48,.72,.93,.51,Math.PI);
    }else{
        const divider=-X+3.35;
        wall(divider,-Z+1.5,3,R,true);
        put('modern_wooden_cabinet',divider-.51,-Z+2.28,1.18,1.96,.59,-R);
        put('Sofa_01',-X+.77,Z-2.03,2.46,.94,1.03,R);
        put('coffee_table_round_01',-X+2.11,Z-2.05,.9,.47,.9);
        put('wooden_bookshelf_worn',-X+2.32,Z-.46,1.44,1.86,.49,Math.PI);
        const tableX=Math.min(X-1.72,2.74),tableZ=-Z+2.45;
        put('round_wooden_table_01',tableX,tableZ,1.23,.78,1.23);
        for(const k of [-1,1])put('WoodenChair_01',tableX+k*.99,tableZ,.48,.93,.51,-k*R);
        if(d>10)put('ArmChair_01',-X+1.18,-.45,.95,1,.96,R);
        if(repairs>0)put('modern_arm_chair_01',-X+3.1,Z-2.48,.88,.95,.92,-R);
    }
    return {w,d,X,Z,bx,bz,compact,point,local,things,obstacles,walls,spawn:point(0,Z-1.12)};
}

function createCityHomes(T,{P,root,ground,details,tex,furniture,camera,earth}){
    let current=null;
    function close(){
        if(!current)return;
        current.group.removeFromParent();
        // Furniture templates and their materials belong to the home editor.
        for(const disposable of current.owned)disposable.dispose();
        current=null;
    }
    function open(key,o,repairs){
        if(!o||!P.layout.items.includes(o))return;
        const dims=P.dims(o);
        if(dims.w<7.85||dims.d<4.55)return;
        close();
        const plan=apartmentPlan(P,o,repairs);
        const {X,Z,w,d,bx,bz,compact}=plan;
        const owned=[],parts=[],items=[],group=new T.Group();
        const room=current={key,o,plan,group,items,parts,owned,repairs,y:ground(o.x,o.z)+.145};
        group.name='apartment-'+key;group.position.set(o.x,room.y,o.z);group.rotation.y=o.r;root.add(group);
        const accents=[0x397965,0xa55245,0x426a90,0x9c7639],accent=accents[Number(key.slice(-1))||({flatHall:1,flatSouth:2}[key]||0)];
        const milk=0xfff3d9,oak=0x925d3c,bronze=0x755334;
        function own(a){owned.push(a);return a;}
        function plane(parent,material,width,height,x,y,z,repeat,ground=false){
            const g=own(new T.PlaneGeometry(width,height)),m=new T.Mesh(g,material);
            const uv=g.attributes.uv;
            for(let i=0;i<4;i++)uv.setXY(i,uv.getX(i)*width/repeat,uv.getY(i)*height/repeat);
            m.position.set(x,y,z);if(ground)m.rotation.x=-Math.PI/2;
            m.receiveShadow=true;parent.add(m);
        }
        const surface=name=>own(new T.MeshLambertMaterial({map:tex('decor/'+name+'.jpg')}));
        plane(group,surface(key==='flatHall'?'diagonal_parquet':'herringbone_parquet'),w,d,0,0,0,2.1,true);
        plane(group,surface('floor_tiles_04'),X-bx,Z-bz,(X+bx)/2,.012,(Z+bz)/2,1.5,true);
        // Repeating leaf print drawn once per visit, at a constant scale in metres.
        const c=document.createElement('canvas');c.width=c.height=256;
        const ctx=c.getContext('2d');
        ctx.fillStyle=repairs?'#fff1cf':'#f6e9d7';ctx.fillRect(0,0,256,256);
        ctx.fillStyle=ctx.strokeStyle='#'+accent.toString(16);ctx.globalAlpha=.35;ctx.lineWidth=2;
        for(let i=0;i<4;i++)for(let j=-1;j<4;j++){
            const x=i*64+32,y=j*64+32+(i%2)*32;
            ctx.beginPath();ctx.moveTo(x,y+19);ctx.lineTo(x,y-18);ctx.stroke();
            for(const k of [-1,1])for(const l of [-1,1]){
                ctx.beginPath();ctx.ellipse(x+k*7,y+l*8,4,10,k*.78,0,Math.PI*2);ctx.fill();
            }
        }
        const paper=own(new T.CanvasTexture(c));paper.colorSpace=T.SRGBColorSpace;
        paper.wrapS=paper.wrapT=T.RepeatWrapping;
        const finish=own(new T.MeshLambertMaterial({map:paper,side:T.DoubleSide}));
        const tiled=surface('interior_tiles');tiled.side=T.DoubleSide;
        const decorate=(b,parent)=>own(b.finish(parent).geometry);
        for(const wall of plan.walls){
            const {x,z,length:L,r,partition}=wall;
            const g=new T.Group(),b=details.batch();
            g.position.set(x,0,z);g.rotation.y=r;group.add(g);
            const bath=partition&&x>0;
            const H=partition?2.35:2.84;
            plane(g,bath?tiled:finish,L,H,0,H/2,0,1.58);
            b.box(accent,0,.45,0,L,.9,.1);
            for(const y of [.08,.91,H-.06])b.box(milk,0,y,0,L,.11,.17);
            const cols=Math.max(1,Math.round(L/.84));
            for(let i=0;i<cols;i++)b.box(milk,L*((i+.5)/cols-.5),.5,0,.035,.73,.13);
            if(!partition&&L>4){
                const windowX=!r?-X+1.36:0;
                if(r===0&&!compact){
                    const u=-.68,z=.16;
                    b.box(oak,u,1.92,z,1.58,1.08,.075);
                    b.box(milk,u,1.92,z+.04,1.48,1,.02);
                    b.box(0x82bace,u,1.92,z+.06,1.31,.84,.023);
                    b.can(0xffcd77,u-.27,2.07,z+.09,.18,.035,.18,0,Math.PI/2);
                    for(const k of [-1,1])b.face(k<0?0x4a7368:0x325457,
                        [u+k*.645,1.61,z+.12],[u+k*.32,2.02,z+.12],[u-k*.39,1.61,z+.12]);
                    b.box(0x276888,u,1.614,z+.13,1.3,.19,.05);
                }
                b.box(oak,windowX,1.82,.06,1.98,1.59,.1);
                b.box(0xafd6df,windowX,1.82,.13,1.83,1.45,.06);
                for(const side of [-1,1]){
                    b.box(milk,windowX+side*.92,1.82,.17,.09,1.54,.12);
                    b.box(milk,windowX,1.82+side*.76,.17,1.96,.09,.12);
                    for(let k=0;k<5;k++)b.box(k%2?accent:milk,windowX+side*(1.18-k*.08),1.72,.21+.04*(k%2),.1,1.83,.1);
                }
                b.box(milk,windowX,1.82,.18,.065,1.49,.09);
                b.box(milk,windowX,2.07,.19,1.86,.055,.09);
                b.box(bronze,windowX,2.66,.23,2.72,.052,.05);
                b.box(milk,windowX,1.01,.18,2.18,.095,.34);
            }
            decorate(b,g);
            parts.push({wall,g});
        }
        const b=details.batch();
        function rug(x,z,W,D){
            for(const [i,color] of [accent,milk,accent].entries())b.box(color,x,.013+i*.005,z,W-i*.11,.012,D-i*.11);
            for(const k of [-1,0,1])b.box(milk,x+k*W*.26,.029,z,.25,.007,.25,Math.PI/4);
        }
        rug(0,.05,compact?1.4:1.84,compact?1.75:3.2);
        if(!compact)rug(-X+2.06,Z-2.05,2.5,2.08);
        // Kitchen cupboards, brass pulls and a tiled splashback.
        const front=repairs>=2?0xf1cf83:accent;
        for(let i=0;i<4;i++){
            const x=X-1.17-i*.54;
            b.box(front,x,1.99,-Z+.34,.52,.77,.42);
            b.box(milk,x,1.99,-Z+.56,.45,.69,.025);
            b.box(bronze,x+.14,1.79,-Z+.59,.04,.14,.04);
            for(let j=0;j<3;j++)b.box(j%2?milk:0x98c5be,x,1.05+j*.2,-Z+.2,.53,.19,.065);
        }
        for(const x of [-X+.45,X-.45]){
            if(x<0&&d>10||x>0&&compact)continue;
            const z=compact?.12:-.38;
            b.can(0xae623d,x,.22,z,.22,.44,.22);
            for(let i=0;i<7;i++){
                const a=i*Math.PI*2/7;
                b.bud(i%2?0x337353:0x72a046,x+.14*Math.sin(a),.69+.04*i,z+.14*Math.cos(a),.12,.44,.16,a,.42);
            }
            plan.obstacles.push({...plan.point(x,z),r:.22});
        }
        // Keep decorative surfaces out of picking and collision. The playable
        // objects below retain their own transform and interaction identity.
        const lamp=plan.things.find(t=>t.id==='ClassicNightstand_01');
        b.can(bronze,lamp.x,.67,lamp.z,.14,.065,.14);
        b.can(bronze,lamp.x,.88,lamp.z,.03,.46,.03);
        b.can(0xffda8b,lamp.x,1.12,lamp.z,.21,.31,.21);
        const table=plan.things.find(t=>t.id==='round_wooden_table_01');
        b.can(milk,table.x,table.h+.03,table.z,.205,.06,.205);
        for(let i=0;i<5;i++){
            const a=i*Math.PI*.4;
            b.bud([0xc94028,0xf59821,0x8ead42][i%3],table.x+.105*Math.sin(a),table.h+.124,table.z+.105*Math.cos(a),.08,.083,.08);
        }
        if(!compact){
            for(let tier=0;tier<4;tier++)for(let i=0;i<10;i++){
                const height=.18+((tier*7+i)%5)*.022;
                b.box([0x725145,accent,0x98432e,0xb09756,0x435677][(tier+i)%5],
                    -X+1.79+i*.118,.23+tier*.39+height/2,Z-.71,.104,height,.16);
            }
        }
        decorate(b,group);
        room.ready=Promise.all(plan.things.map(async t=>{
            const {id,x,z,w,h,d,r,obstacle}=t;
            let obj;
            try{
                obj=await furniture.preview(id);
                if(room!==current)return;
                const size=obj.userData.size;
                obj.scale.set(w/size.x,h/size.y,d/size.z);
            }catch{
                if(room!==current)return;
                obj=new T.Mesh(own(new T.BoxGeometry(w,h,d).translate(0,h/2,0)),own(new T.MeshLambertMaterial({color:oak})));
                obj.name='unavailable-'+id;
            }
            obj.position.set(x,0,z);obj.rotation.y=r;
            group.add(obj);obj.updateWorldMatrix(true,true);
            items.push({id,obj,obstacle,local:t,...plan.point(x,z),y:room.y,rot:o.r+r,size:{x:w,y:h,z:d},
                present:()=>room===current&&!!group.parent&&!!earth.family.properties?.[key]&&!earth.family.properties[key].letOut});
        }));
        return {...plan.spawn,yaw:o.r+Math.PI};
    }
    // Готовая комната снаружи (apartment-hall.js): площадка или квартира многоэтажки.
    function adopt(room){close();root.add(room.group);current=room;}
    function update(p){
        if(!current)return;
        const {plan,o}=current,[x,z]=plan.local(p.x,p.z);
        // Вышел в дверь ногами: квартира ведёт на площадку, площадка — на улицу.
        if(current.leave){
            if(z>plan.Z-.42&&Math.abs(x)<1){holdIn(p);current.leave();return;}
            if(Math.abs(x)>plan.X+.5||Math.abs(z)>plan.Z+.5)return close();
        }else
        if(Math.abs(x)>plan.X+.1||z< -plan.Z||z>plan.Z+.42)return close();
        if(!P.layout.items.includes(o)){
            // A live layout refresh also replaces unchanged building records.
            const next=P.layout.items.find(item=>item.id===o.id);
            if(!next||['m','use','s','x','z','r','w','d'].some(k=>next[k]!==o[k]))return close();
            current.o=next;
        }
    }
    // Пока экран темнеет, житель не проходит сквозь порог.
    function holdIn(p){const q=current.plan.point(0,current.plan.Z-.3);p.x=q.x;p.z=q.z;}
    function view(p){
        if(!current)return;
        const {plan,parts}=current,[cx,cz]=plan.local(camera.position.x,camera.position.z);
        const [px,pz]=plan.local(p.x,p.z);
        for(const {wall,g} of parts){
            const {x,z,r,partition}=wall;
            const side=(u,v)=>(u-x)*Math.sin(r)+(v-z)*Math.cos(r);
            g.visible=partition?side(cx,cz)*side(px,pz)>=0:side(cx,cz)>-.08;
        }
    }
    function floorAt(x,z){
        if(!current)return;
        const {plan,y}=current,[u,v]=plan.local(x,z);
        // За порогом многоэтажки тоже пол: иначе на бегу житель упал бы с этажа.
        if(Math.abs(u)<=plan.X&&Math.abs(v)<=plan.Z+(current.leave?.8:0))return y;
    }
    function hit(ray,limit){
        if(!current)return;
        let best;
        for(const item of current.items){
            const hit=ray.intersectObject(item.obj,true)[0];
            if(hit&&hit.distance<limit){limit=hit.distance;best={distance:limit,item};}
        }
        for(const {obj,act} of current.taps||[]){
            const hit=ray.intersectObject(obj,true)[0];
            if(hit&&hit.distance<limit){limit=hit.distance;best={distance:limit,item:{act,present:()=>true}};}
        }
        return best;
    }
    return {open,close,adopt,details,update,view,hit,floorAt,get active(){return current;},
        // Вечерняя лампа комнаты (sky-light.js).
        get light(){return current&&(current.light??={x:current.o.x,z:current.o.z,deck:current.y,high:2.6,power:1.2,size:Math.hypot(current.plan.w,current.plan.d)/2+1});}};
}
