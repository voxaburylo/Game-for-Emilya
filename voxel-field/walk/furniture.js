'use strict';

// Furniture, doors and windows. Items are chosen in «Предметы → Стройка → Мебель»,
// shown as a ghost, moved by tapping the floor and turned with a button.
// Placement rules:
//  - everything snaps to a 25 cm grid and stands on the foundation deck (or the ground);
//  - beds, sofas, cupboards and the like turn their back to a nearby wall and slide flush to it;
//  - pictures, mirrors and clocks hang on the nearest wall at eye level;
//  - lamps for the ceiling hang under the top of the walls;
//  - TVs, microwaves and small lamps stand on the furniture under them;
//  - doors and windows sit inside a wall and cut their opening out of it;
//  - a ghost that would overlap other furniture or a wall turns red and cannot be placed.
// Built here rather than loaded: curtains hang by a wall from the floor up, steps lead from
// the ground up to a foundation, a parking pad lies on the ground.
const curtainColors={curtain_linen:[0xe9e1d0,.95,1],curtain_blue:[0x55708f,.9,1],curtain_green:[0x4e6b4a,.85,1],
    curtain_red:[0x8c2f2f,.8,1],curtain_sheer:[0xf8f6f0,.9,.55]};
const stepMaterials={steps_stone:0x9c968c,steps_wood:'oak',steps_brick:0x95503a};
const parkingIds=['parking_pad'],stairIds=['stair_wood','stair_white'],railingIds=['railing_wood','railing_metal','railing_white'];
const furnitureKinds={
    wallBack:['Sofa_01','sofa_02','sofa_03','painted_wooden_sofa','GothicBed_01','old_bed_frame','vintage_day_bed','ClassicNightstand_01',
        'painted_wooden_nightstand','GothicCommode_01','vintage_wooden_drawer_01','drawer_cabinet','ClassicConsole_01','electric_stove',
        'wooden_bookshelf_worn','wooden_display_shelves_01','modern_wooden_cabinet','painted_wooden_cabinet','chinese_cabinet','GothicCabinet_01',
        'vintage_grandfather_clock_01','scandinavian_masonry_heater','gallinera_table'],
    wallHang:[...Object.keys(curtainColors),'fancy_picture_frame_01','hanging_picture_frame_02','wall_clock','ornate_mirror_01'],
    ceiling:['Chandelier_01','modern_ceiling_lamp_01'],
    tabletop:['Television_01','vintage_microwave','desk_lamp_arm_01','vintage_oil_lamp'],
};
const furnitureOpenings={ // span in wall sections, opening from/to height above the floor
    door_oak_panel:{span:1,bottom:0,top:2.15},door_white_panel:{span:1,bottom:0,top:2.15},door_green_front:{span:1,bottom:0,top:2.15},
    door_walnut_glass:{span:1,bottom:0,top:2.15},door_flush_oak:{span:1,bottom:0,top:2.15},door_flush_anthracite:{span:1,bottom:0,top:2.15},
    door_french:{span:2,bottom:0,top:2.15},door_barn:{span:1,bottom:0,top:2.15},
    win_classic_white:{span:1,bottom:.85,top:2.15},win_classic_oak:{span:1,bottom:.85,top:2.15},win_shutters_blue:{span:1,bottom:.85,top:2.15},
    win_arched:{span:1,bottom:.85,top:2.25},win_dark_wood:{span:2,bottom:.85,top:2.15},win_picture:{span:2,bottom:.55,top:2.15},
    door_red_front:{span:1,bottom:0,top:2.15},door_blue_cottage:{span:1,bottom:0,top:2.15},door_glass_modern:{span:1,bottom:0,top:2.15},
    door_double_oak:{span:2,bottom:0,top:2.15},door_sliding_glass:{span:2,bottom:0,top:2.15},
    win_tall_white:{span:1,bottom:.3,top:2.25},win_small_oak:{span:1,bottom:1.3,top:2.0},win_shutters_green:{span:1,bottom:.85,top:2.15},
    win_wide_white:{span:2,bottom:.85,top:2.15},win_dark_cross:{span:1,bottom:.85,top:2.15},
};
globalThis.wallOpenings=globalThis.wallOpenings||new Map();
// Prices: a door 25 ₵, a window 20 ₵ (double ones more), furniture 15–150 ₵ by kind.
const furniturePrices={'Сантехника':90,'Кровати':120,'Диваны и кресла':80,'Столы':45,'Стулья':15,'Хранение':60,'Техника':90,'Свет':30,'Декор':25};
const furnitureSpecial={scandinavian_masonry_heater:150,vintage_grandfather_clock_01:110,Chandelier_01:70,GothicBed_01:140,GothicCabinet_01:90};

// Exterior flights run along local +Z. Prefer an actual doorway over a nearby
// blank wall. The foundation deck, including raised foundations, is the landing.
function fitEntrance(earth,placed,item,px,pz,ground){
    let best=null;
    for(let x=Math.round(px)-2;x<=Math.round(px)+2;x++)for(let z=Math.round(pz)-2;z<=Math.round(pz)+2;z++){
        if(earth.foundationAt(x,z))continue;
        for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
            const f=earth.foundationAt(x+dx,z+dz);if(!f)continue;
            const key=wallKey(x+Math.max(dx,0),z+Math.max(dz,0),dx?'z':'x');
            const door=placed.find(o=>o.id.startsWith('door_')&&o.wall?.includes(key));
            if(earth.walls.has(key)&&!door)continue;
            const tx=door?.x??x+dx*.5,tz=door?.z??z+dz*.5;
            const dist=Math.hypot(px-tx,pz-tz);
            if(dist>1.65)continue;
            const score=dist-(door?1.25:0);
            if(best&&best.score<=score)continue;
            const rail=stairIds.includes(item.id);
            let run=rail?1.5:1.2;
            const approach=r=>ground(tx-dx*r,tz-dz*r);
            // Solve the run against the ground at the foot, not under the door.
            for(let i=0;i<3;i++){
                const h=f.deck-approach(run);
                run=Math.max(rail?1.2:.9,Math.min(6,Math.ceil(h/.19)*.29));
            }
            const base=approach(run+.08),rise=f.deck-base;
            if(!(rise>.06&&rise<=4.5))continue;
            let blocked=false;
            for(let t=.25;t<run;t+=.25){
                const bx=tx-dx*t,bz=tz-dz*t;
                if(earth.foundationAt(bx,bz)||earth.bedAt?.(bx,bz)){blocked=true;break;}
            }
            if(blocked)continue;
            best={score,x:tx-dx*run/2,z:tz-dz*run/2,rot:Math.atan2(dx,dz),
                y:base,sy:rise,run};
        }
    }
    return best;
}

// The casing stays in the wall. Each cloned instance owns its moving groups.
// Only the parts built before the casing belong to the leaf.
function rigOpening(THREE,model,id){
    const pair=furnitureOpenings[id].span===2;
    const sliding=id==='door_sliding_glass'||id==='door_barn';
    const parts=model.children.filter(o=>!o.userData.fixed);
    for(const side of pair?[-1,1]:[-1]){
        const group=new THREE.Group();
        group.name='door-leaf';
        const hinge=sliding?0:side*(pair ? .9 : .4);
        group.position.x=hinge;
        group.userData.side=pair?side:sliding?1:side;
        for(const mesh of parts){
            if(pair&&Math.sign(mesh.position.x)!==side)continue;
            mesh.position.x-=hinge;
            group.add(mesh);
        }
        // In the lowered-wall view keep a matching low panel on the same
        // hinge. The passage stays visible and can still be tapped.
        const width=pair ? .9 : .8;
        const low=new THREE.Mesh(new THREE.BoxGeometry(width-.012,.42,.055),group.children[0].material);
        low.name='door-cutaway';
        low.position.set((pair?side*width/2:0)-hinge,.21,0);
        low.visible=false;
        group.add(low);
        model.add(group);
    }
}

// Transient state belongs to the instance, never to the saved furniture or template.
function createDoorMotion(item){
    const model=item.obj.children[0];
    const leaves=model.children.filter(o=>o.name==='door-leaf');
    const sliding=item.id==='door_sliding_glass'||item.id==='door_barn';
    const half=leaves.length===2 ? .9 : .4;
    let phase=0,direction=1,hold=0,pinned=false,closedByHand=false,lowered=false;
    function local(p){
        if(!p)return {x:Infinity,z:Infinity};
        const dx=p.x-item.x,dz=p.z-item.z,c=Math.cos(item.rot),s=Math.sin(item.rot);
        return {x:c*dx-s*dz,z:s*dx+c*dz};
    }
    function apply(){
        const k=phase*phase*(3-2*phase);
        for(const leaf of leaves){
            const side=leaf.userData.side;
            if(sliding){
                // Clear the trim before translating the panel along the wall.
                leaf.position.z=.16*Math.min(1,k*5);
                leaf.position.x=side*(half===.4 ? .87 : .94)*Math.max(0,(k-.12)/.88);
            }else leaf.rotation.y=-side*direction*k*Math.PI/2;
        }
    }
    return {
        get open(){return pinned||hold>0;},
        toggle(p){
            if(this.open){closedByHand=true;pinned=false;hold=0;}
            else{
                if(!phase)direction=local(p).z<0?-1:1;
                pinned=true;closedByHand=false;
            }
        },
        update(dt,p,low=false){
            if(lowered!==low){
                lowered=low;
                for(const piece of model.children){
                    if(piece.userData.fixed)piece.visible=!low;
                    else for(const part of piece.children)part.visible=(part.name==='door-cutaway')===low;
                }
            }
            if(!phase&&!pinned&&p&&(Math.abs(p.x-item.x)>2||Math.abs(p.z-item.z)>2)){
                closedByHand=false;return;
            }
            const {x,z}=local(p),d=Math.abs(z);
            const aligned=Math.abs(x)<half+.14&&Math.abs(p?.y-item.y)<1.1;
            const near=aligned&&d<1.55;
            if(!near)closedByHand=false;
            // A manual close waits until the threshold and swing arc are clear.
            const occupied=aligned&&(d<.47||(!sliding&&phase>0&&z*direction<0&&d<1.12));
            if(occupied||near&&!closedByHand)hold=.42;
            else hold=Math.max(0,hold-dt);
            if(!phase&&!this.open)return;
            if(!phase&&!pinned)direction=z<0?-1:1;
            const prev=phase;
            phase=this.open?Math.min(1,phase+dt/.38):Math.max(0,phase-dt/.57);
            // Even a fast approach on a slow frame must clear the passage.
            if(aligned&&this.open)phase=Math.max(phase,Math.min(1,(1.22-d)/.93));
            if(prev!==phase)apply();
        }
    };
}

function createFurniture(THREE,scene,{earth,cottage,floorAt,menu,closeCatalog,message,openBuild}){
    const kindOf=id=>furnitureOpenings[id]?'opening':(stepMaterials[id]||stairIds.includes(id))?'steps':Object.keys(furnitureKinds).find(k=>furnitureKinds[k].includes(id))||'free';
    const storage='riverside.walk.furniture.v1',root=new THREE.Group();root.name='furniture';scene.add(root);
    const loader=new THREE.GLTFLoader(),models=new Map();
    let catalog=[],placed=[],ghost=null,selected=null,editing=false;

    // ---------- models ----------
    const texLoader=new THREE.TextureLoader(),texCache=new Map();
    function wood(name,rep=[1,2]){
        const key=name+rep;if(texCache.has(key))return texCache.get(key);
        const m=new THREE.MeshStandardMaterial({roughness:1});
        const set=(k,f,srgb)=>{const t=texLoader.load('furniture/tex/'+name+'_'+f+'.jpg');t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(...rep);if(srgb)t.colorSpace=THREE.SRGBColorSpace;m[k]=t;};
        set('map','Diffuse',1);set('normalMap','nor_gl');set('roughnessMap','Rough');texCache.set(key,m);return m;
    }
    const paint=(c,r=.45)=>new THREE.MeshStandardMaterial({color:c,roughness:r});
    const metal=(c=0xc9a86a)=>new THREE.MeshStandardMaterial({color:c,metalness:1,roughness:.3});
    const glass=new THREE.MeshStandardMaterial({color:0x9fb6bf,metalness:.9,roughness:.05,transparent:true,opacity:.38,depthWrite:false});
    const gap=new THREE.MeshStandardMaterial({color:0x2a2622,roughness:.9});
    function box(w,h,d,mat,x=0,y=0,z=0){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);return m;}
    // Trim on both faces so the opening looks finished from the room and from the street.
    function casing(g,w,h,mat,y0=0,sill=false){
        const first=g.children.length,c=.08,d=.03;
        for(const s of[-1,1]){const z=s*(.08+d/2);
            g.add(box(c,h+c,d,mat,-w/2-c/2,y0+(h+c)/2,z),box(c,h+c,d,mat,w/2+c/2,y0+(h+c)/2,z),box(w+2*c,c,d,mat,0,y0+h+c/2,z));
            if(sill)g.add(box(w+.24,.04,.12,mat,0,y0-.02,s*.12));}
        for(const part of g.children.slice(first))part.userData.fixed=true;
    }
    // Separate the moving leaf from the frame before cloning this model.
    function panelDoor(leaf,frame,{panels=4,glassTop=false,w=.8,h=2.05,handle=metal()}={}){
        const g=new THREE.Group(),t=.045;g.add(box(w,h,t,leaf,0,h/2,0));
        // a dark gap round the leaf, so even a white door stands out on a white wall
        g.add(box(w+.035,h+.018,t*.7,gap,0,(h+.018)/2,0));
        const rows=panels/2,pw=w*.32,ph=(glassTop?h*.42:h*.78)/rows-.06;
        for(const face of[-1,1])for(let r=0;r<rows;r++)for(const s of[-1,1]){
            if(glassTop&&r===rows-1)continue;const y=h*.08+ph/2+r*(ph+.08)+.05;
            g.add(box(pw,ph,.02,leaf,s*w*.22,y,face*(t/2+.006)),box(pw-.08,ph-.08,.03,leaf,s*w*.22,y,face*(t/2+.012)));}
        if(glassTop){const gy=h*.72;g.add(box(w*.74,h*.38,.012,glass,0,gy,0));
            for(const x of[-1,0,1])g.add(box(.025,h*.38,.05,leaf,x*w*.12,gy,0));g.add(box(w*.74,.025,.05,leaf,0,gy,0));}
        for(const s of[-1,1]){const k=new THREE.Mesh(new THREE.SphereGeometry(.03,20,14),handle);k.position.set(w*.38,1.0,s*(t/2+.05));g.add(k,box(.05,.14,.01,handle,w*.38,1.0,s*(t/2+.005)));}
        casing(g,w,h,frame);return g;
    }
    function flushDoor(mat,{w=.8,h=2.05}={}){
        const g=new THREE.Group(),t=.045;g.add(box(w,h,t,mat,0,h/2,0));const hm=metal(0x2b2b2b);
        for(const s of[-1,1])g.add(box(.025,1.0,.025,hm,w*.36,1.05,s*(t/2+.06)),box(.02,.02,.06,hm,w*.36,.65,s*(t/2+.03)),box(.02,.02,.06,hm,w*.36,1.45,s*(t/2+.03)));
        casing(g,w,h,paint(0xf4f2ee));return g;
    }
    function frenchDoors(mat){
        const g=new THREE.Group(),w=1.8,h=2.05,t=.045,lw=w/2,f=.08;
        for(const s of[-1,1]){const x=s*lw/2;
            g.add(box(lw,f,t,mat,x,h-f/2,0),box(lw,f*2,t,mat,x,f,0),box(f,h,t,mat,x-lw/2+f/2,h/2,0),box(f,h,t,mat,x+lw/2-f/2,h/2,0),box(lw-2*f,h-3*f,.01,glass,x,h/2+f/2,0));
            for(let i=1;i<5;i++)g.add(box(lw-2*f,.022,.035,mat,x,f*2+i*(h-3*f)/5,0));g.add(box(.022,h-3*f,.035,mat,x,h/2+f/2,0));
            g.add(box(.02,.16,.08,metal(),x-s*(lw/2-.13),1.0,0));}
        casing(g,w,h,mat);return g;
    }
    function barnDoor(mat){
        const g=new THREE.Group(),w=.8,h=2.05;
        for(let i=0;i<5;i++)g.add(box(w/5-.006,h,.04,mat,-w/2+w/10+i*w/5,h/2,0));
        const iron=metal(0x1f1f1f);iron.roughness=.5;
        for(const s of[-1,1]){g.add(box(w*.9,.12,.02,mat,0,h*.85,s*.03),box(w*.9,.12,.02,mat,0,h*.15,s*.03));
            const diag=box(.1,Math.hypot(w*.8,h*.7),.02,mat,0,h/2,s*.03);diag.rotation.z=Math.atan2(w*.8,h*.7);g.add(diag);}
        const rail=box(1.76,.05,.02,iron,.43,h+.12,.16);rail.userData.fixed=true;g.add(rail);for(const x of[-.25,.25])g.add(box(.03,.2,.012,iron,x,h+.03,.09));
        casing(g,w,h,paint(0xf4f2ee));return g;
    }
    function windowClassic(frame,{w=.8,h=1.3,y=.85,cols=2,rows=3,shutters=null,arch=false}={}){
        const g=new THREE.Group(),f=.06,t=.08;
        g.add(box(w,f,t,frame,0,y+h-f/2,0),box(w,f*1.2,t,frame,0,y+f*.6,0),box(f,h,t,frame,-w/2+f/2,y+h/2,0),box(f,h,t,frame,w/2-f/2,y+h/2,0));
        g.add(box(w-2*f,.05,t*.9,frame,0,y+h/2,0),box(w-2*f,h-2*f,.008,glass,0,y+h/2,0));
        for(let i=1;i<cols;i++)g.add(box(.022,h-2*f,.03,frame,-w/2+f+i*(w-2*f)/cols,y+h/2,0));
        for(let j=1;j<rows*2;j++)if(j!==rows)g.add(box(w-2*f,.022,.03,frame,0,y+f+j*(h-2*f)/(rows*2),0));
        if(arch){const a=new THREE.Mesh(new THREE.TorusGeometry(w/2-f/2,f/2,8,32,Math.PI),frame);a.position.set(0,y+h,0);g.add(a);
            const ag=new THREE.Mesh(new THREE.CircleGeometry(w/2-f,32,0,Math.PI),glass);ag.position.set(0,y+h,0);g.add(ag);
            // the wall above an arched window stays closed: fill the corners
            const fill=paint(0xe9e3d8,.9);for(const s of[-1,1])g.add(box(.001,.001,.001,fill,s,0,0));}
        if(shutters)for(const s of[-1,1]){const sh=new THREE.Group(),sw=w/2;
            sh.add(box(sw,h,.035,shutters,0,0,0));for(let k=0;k<12;k++){const sl=box(sw-.07,.05,.01,shutters,0,-h/2+.08+k*(h-.16)/11,.03);sl.rotation.x=-.5;sh.add(sl);}
            sh.position.set(s*(w/2+sw/2+.09),y+h/2,.14);g.add(sh);}
        casing(g,w,h+(arch?w/2:0),frame,y,true);return g;
    }
    function pictureWindow(frame){
        const g=new THREE.Group(),w=1.8,h=1.6,y=.55,f=.06,t=.08;
        g.add(box(w,f,t,frame,0,y+h-f/2,0),box(w,f,t,frame,0,y+f/2,0),box(f,h,t,frame,-w/2+f/2,y+h/2,0),box(f,h,t,frame,w/2-f/2,y+h/2,0),box(f,h,t,frame,0,y+h/2,0));
        g.add(box(w-2*f,h-2*f,.008,glass,0,y+h/2,0));casing(g,w,h,paint(0xf4f2ee),y,true);return g;
    }
    function glassDoor(frame,{w=.8,h=2.05}={}){
        const g=new THREE.Group(),f=.07,t=.05;
        g.add(box(w,f,t,frame,0,h-f/2,0),box(w,f*1.6,t,frame,0,f*.8,0),box(f,h,t,frame,-w/2+f/2,h/2,0),box(f,h,t,frame,w/2-f/2,h/2,0),box(w-2*f,h-2.6*f,.01,glass,0,h/2+f*.3,0));
        for(const s of[-1,1])g.add(box(.025,.9,.025,metal(0xb9bcc0),w*.34,1.05,s*(t/2+.05)));
        casing(g,w,h,frame);return g;
    }
    function doubleDoor(mat,frame){
        const g=new THREE.Group(),w=1.8,h=2.05,t=.045,lw=w/2;
        for(const s of[-1,1]){const x=s*lw/2;g.add(box(lw-.01,h,t,mat,x,h/2,0));
            for(const face of[-1,1])for(const r of[0,1]){const ph=r?h*.42:h*.36,y=r?h*.72:h*.28;
                g.add(box(lw*.62,ph,.02,mat,x,y,face*(t/2+.008)));}
            for(const face of[-1,1]){const k=new THREE.Mesh(new THREE.SphereGeometry(.03,16,12),metal());k.position.set(x-s*(lw/2-.1),1.0,face*(t/2+.05));g.add(k);}}
        casing(g,w,h,frame);return g;
    }
    // Two gathered panels and a rail. Folds are a wave across the cloth.
    function buildCurtain(id){
        const [color,rough,opacity]=curtainColors[id],g=new THREE.Group(),w=1.5,h=2.3;
        const cloth=new THREE.MeshStandardMaterial({color,roughness:rough,side:THREE.DoubleSide,transparent:opacity<1,opacity,depthWrite:opacity===1});
        for(const s of[-1,1]){
            const geo=new THREE.PlaneGeometry(.46,h-.06,24,1),pos=geo.attributes.position;
            for(let i=0;i<pos.count;i++){const x=pos.getX(i);pos.setZ(i,.035*Math.sin(x*44));}
            geo.computeVertexNormals();const m=new THREE.Mesh(geo,cloth);m.position.set(s*(w/2-.23),h/2-.04,0);g.add(m);
            const tie=box(.48,.04,.09,cloth,s*(w/2-.23),1.0,0);g.add(tie);
        }
        const rail=new THREE.Mesh(new THREE.CylinderGeometry(.018,.018,w+.1,12),metal(0x6b5a44));rail.rotation.z=Math.PI/2;rail.position.set(0,h-.02,0);g.add(rail);
        for(const s of[-1,1]){const end=new THREE.Mesh(new THREE.SphereGeometry(.035,12,10),metal(0x6b5a44));end.position.set(s*(w/2+.07),h-.02,0);g.add(end);}
        return g;
    }
    // Four steps one metre tall; each placed copy is stretched to the height of its foundation.
    function buildSteps(id){
        const g=new THREE.Group(),kind=stepMaterials[id];
        const mat=kind==='oak'?wood('oak_veneer_01',[1,1]):paint(kind,.9),n=4,run=1.2,w=1.2;
        for(let i=0;i<n;i++){const top=(i+1)/n,d=run/n;g.add(box(w,top,d,mat,0,top/2,-run/2+d/2+i*d));}
        return g;
    }
    // A straight staircase up to the top of the walls, with a handrail on one side.
    function buildStair(id){
        const g=new THREE.Group(),n=13,h=wallHeight,run=3.2,w=.95,d=run/n;
        const tread=id==='stair_white'?paint(0xf1eee6,.5):wood('oak_veneer_01',[1,1]),side=id==='stair_white'?paint(0xf7f5ef,.5):wood('dark_wood',[1,1]);
        for(let i=0;i<n;i++){const top=(i+1)*h/n;g.add(box(w,.05,d+.02,tread,0,top-.025,-run/2+d/2+i*d),box(w-.02,h/n,.02,side,0,top-h/n/2,-run/2+i*d));}
        const slope=Math.atan2(h,run),len=Math.hypot(h,run);
        for(const s of[-1,1]){const st=box(.05,.3,len,side,s*(w/2+.025),h/2-.1,0);st.rotation.x=-slope;g.add(st);}
        const rail=box(.05,.05,len,side,w/2+.025,h/2+.82,0);rail.rotation.x=-slope;g.add(rail);
        for(let i=0;i<n;i+=2){const top=(i+1)*h/n;g.add(box(.025,.9,.025,side,w/2+.025,top+.45,-run/2+d/2+i*d));}
        return g;
    }
    // One metre of railing: posts, balusters and a top rail.
    function buildRailing(id){
        const g=new THREE.Group(),mat=id==='railing_metal'?metal(0x2c2c2c):id==='railing_white'?paint(0xf3f1ea,.5):wood('dark_wood',[1,1]),h=.95,l=1;
        if(id==='railing_metal')mat.roughness=.45;
        for(const s of[-1,1])g.add(box(.07,h,.07,mat,s*(l/2-.035),h/2,0));
        g.add(box(l,.06,.08,mat,0,h-.03,0),box(l,.04,.05,mat,0,.12,0));
        for(let i=1;i<8;i++)g.add(box(.025,h-.2,.025,mat,-l/2+i*l/8,h/2+.02,0));
        return g;
    }
    function buildParking(){
        const g=new THREE.Group(),w=2.6,l=5;
        g.add(box(w,.08,l,paint(0x3d3f42,.95),0,.04,0));
        const line=paint(0xf2f0e8,.6);for(const s of[-1,1])g.add(box(.08,.01,l,line,s*(w/2-.08),.085,0));g.add(box(w,.01,.08,line,0,.085,-l/2+.08));
        const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
        x.fillStyle='#2d5fa8';x.fillRect(0,0,128,128);x.fillStyle='#fff';x.font='bold 100px system-ui';x.textAlign='center';x.textBaseline='middle';x.fillText('P',64,70);
        const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
        const post=new THREE.Mesh(new THREE.CylinderGeometry(.03,.03,2,10),metal(0x9a9ea3));post.position.set(w/2-.15,1,-l/2+.15);g.add(post);
        const sign=new THREE.Mesh(new THREE.BoxGeometry(.45,.45,.02),[paint(0x2d5fa8),paint(0x2d5fa8),paint(0x2d5fa8),paint(0x2d5fa8),new THREE.MeshStandardMaterial({map:tex,roughness:.5}),new THREE.MeshStandardMaterial({map:tex,roughness:.5})]);
        sign.position.set(w/2-.15,1.85,-l/2+.15);g.add(sign);
        return g;
    }
    function buildOpening(id){
        const white=paint(0xf5f3ee,.35),oak=wood('oak_veneer_01'),walnut=wood('american_walnut_veneer'),pine=wood('rough_pine_door',[1,1]),dark=wood('dark_wood');
        return {
            door_oak_panel:()=>panelDoor(oak,white),door_walnut_glass:()=>panelDoor(walnut,walnut,{glassTop:true}),
            door_white_panel:()=>panelDoor(paint(0xfbf8f1,.22),white,{handle:metal(0xb9bcc0)}),door_green_front:()=>panelDoor(paint(0x3f5f4a,.5),white,{panels:6}),
            door_flush_oak:()=>flushDoor(oak),door_flush_anthracite:()=>flushDoor(paint(0x3a3d40,.4)),door_french:()=>frenchDoors(white),door_barn:()=>barnDoor(pine),
            win_classic_white:()=>windowClassic(white),win_classic_oak:()=>windowClassic(oak,{rows:2}),win_shutters_blue:()=>windowClassic(white,{shutters:paint(0x6f8fa8,.5)}),
            win_arched:()=>windowClassic(white,{arch:true,h:1.0}),win_picture:()=>pictureWindow(paint(0x3a3d40,.4)),
            win_dark_wood:()=>windowClassic(dark,{cols:3,rows:2,w:1.8,h:1.3}),
            door_red_front:()=>panelDoor(paint(0x8e2f2a,.45),white,{panels:6}),door_blue_cottage:()=>panelDoor(paint(0x4f6f8f,.5),white,{glassTop:true}),
            door_glass_modern:()=>glassDoor(paint(0x2f3133,.4)),door_double_oak:()=>doubleDoor(oak,white),door_sliding_glass:()=>frenchDoors(paint(0x3a3d40,.4)),
            win_tall_white:()=>windowClassic(white,{y:.3,h:1.95,rows:4}),win_small_oak:()=>windowClassic(oak,{y:1.3,h:.7,w:.6,cols:1,rows:1}),
            win_shutters_green:()=>windowClassic(white,{shutters:paint(0x5d7a4e,.5)}),win_wide_white:()=>windowClassic(white,{w:1.8,cols:4,rows:2}),
            win_dark_cross:()=>windowClassic(paint(0x2f3133,.4),{rows:1,cols:2}),
        }[id]();
    }
    // Every model is wrapped so its footprint is centred on the origin and it stands on y=0.
    function load(id){
        if(models.has(id))return models.get(id);
        const promise=(async()=>{
            let obj;
            if(furnitureOpenings[id]){
                obj=buildOpening(id);
                if(id.startsWith('door_'))rigOpening(THREE,obj,id);
            }
            else if(curtainColors[id])obj=buildCurtain(id);
            else if(stepMaterials[id])obj=buildSteps(id);
            else if(parkingIds.includes(id))obj=buildParking();
            else if(stairIds.includes(id))obj=buildStair(id);
            else if(railingIds.includes(id))obj=buildRailing(id);
            else if(globalThis.furnitureBuilds?.[id])obj=await furnitureBuilds[id](THREE,{wood,paint,metal,glass,loader,tex:wood}); // furniture-extra.js
            else obj=(await loader.loadAsync('furniture/'+id+'/'+id+'.gltf')).scene;
            const wrap=new THREE.Group();wrap.add(obj);
            if(!furnitureOpenings[id]){
                const b=new THREE.Box3().setFromObject(obj),c=b.getCenter(new THREE.Vector3());
                obj.position.set(-c.x,-b.min.y,-c.z);
            }
            wrap.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
            const size=new THREE.Box3().setFromObject(wrap).getSize(new THREE.Vector3());
            wrap.userData.size=size;return wrap;
        })();
        models.set(id,promise);
        promise.catch(()=>models.delete(id));
        return promise;
    }
    async function instance(id){const m=await load(id),c=m.clone(true);c.userData.size=m.userData.size;return c;}

    // Reuse the same cube and materials while dragging between different heights.
    const stairCube=new THREE.BoxGeometry(1,1,1),stairFinishes=new Map();
    function fitFlight(item){
        const {id,run,sy:h,obj}=item,rail=stairIds.includes(id);
        if(!stairFinishes.has(id)){
            const tread=rail?(id==='stair_white'?paint(0xf1eee6,.5):wood('oak_veneer_01',[1,1])):
                stepMaterials[id]==='oak'?wood('oak_veneer_01',[1,1]):paint(stepMaterials[id],.9);
            stairFinishes.set(id,[tread,rail&&id==='stair_wood'?wood('dark_wood',[1,1]):tread]);
        }
        const [tread,side]=stairFinishes.get(id);
        const n=Math.max(2,Math.ceil(h/.19)),w=rail?1.04:1.2,d=run/n;
        item.treads=n;
        item.size=new THREE.Vector3(w,h+(rail?.88:0),run);
        if(obj.userData.run===run&&obj.userData.rise===h)return;
        obj.userData.run=run;obj.userData.rise=h;
        obj.clear();
        function part(a,b,c,m,x,y,z,angle=0){
            const mesh=new THREE.Mesh(stairCube,m);
            mesh.scale.set(a,b,c);mesh.position.set(x,y,z);mesh.rotation.x=angle;
            mesh.castShadow=mesh.receiveShadow=true;obj.add(mesh);
        }
        for(let i=0;i<n;i++){
            const top=(i+1)*h/n,z=-run/2+(i+.5)*d;
            part(w,top+.09,d,tread,0,(top-.09)/2,z);
            if(rail&&(i===0||i===n-1||i%3===0))
                part(.04,.88,.04,side,w/2-.035,top+.43,z);
        }
        if(rail)part(.055,.06,Math.hypot(run-d,h-h/n)+.08,side,w/2-.035,
            .86+(h+h/n)/2,0,-Math.atan2(h,run));
    }

    // ---------- placement rules ----------
    const snap=(v,step=.25)=>Math.round(v/step)*step;
    function footprint(item){ // axis-aligned XZ rectangle for a placement
        const {size}=item,turned=Math.abs(Math.sin(item.rot))>.5;
        const w=turned?size.z:size.x,d=turned?size.x:size.z;
        return {x0:item.x-w/2,x1:item.x+w/2,z0:item.z-d/2,z1:item.z+d/2};
    }
    const overlaps=(a,b,gap=.02)=>a.x0<b.x1-gap&&a.x1>b.x0+gap&&a.z0<b.z1-gap&&a.z1>b.z0+gap;
    function meetsWall(box,w){
        const b=wallBounds(w);
        return overlaps(box,{x0:b.x-b.width/2,x1:b.x+b.width/2,z0:b.z-b.depth/2,z1:b.z+b.depth/2},0);
    }
    function nearestWall(x,z,limit){
        let best=null,bestD=limit;
        for(const w of earth.walls.values()){
            const b=wallBounds(w),along=w.axis==='x';
            const da=along?Math.max(0,Math.abs(x-b.x)-.5):Math.max(0,Math.abs(z-b.z)-.5);
            const dn=along?Math.abs(z-b.z):Math.abs(x-b.x);
            const d=Math.hypot(da,dn);if(d<bestD){bestD=d;best={w,b,side:along?Math.sign(z-b.z)||1:Math.sign(x-b.x)||1,dist:d};}
        }
        return best;
    }
    // Rotation that makes the model's front (+Z) point away from the wall, into the room.
    const faceAway=(axis,side)=>axis==='x'?(side>0?0:Math.PI):(side>0?Math.PI/2:-Math.PI/2);
    function arrange(item,px,pz){
        const kind=kindOf(item.id),size=item.size;
        item.wall=null;item.px=px;item.pz=pz;
        if(kind==='opening'){
            const near=nearestWall(px,pz,1.2);if(!near){item.x=snap(px);item.z=snap(pz);item.y=floorAt(item.x,item.z);item.valid=false;return;}
            const {w,b}=near,span=furnitureOpenings[item.id].span,along=w.axis==='x';
            let keys=[wallKey(w.x,w.z,w.axis)],cx=b.x,cz=b.z;
            if(span===2){
                const t=along?px-b.x:pz-b.z,dir=t>=0?1:-1;
                const nx=w.x+(along?dir:0),nz=w.z+(along?0:dir);
                keys.push(wallKey(nx,nz,w.axis));if(along)cx+=dir*.5;else cz+=dir*.5;
            }
            item.x=cx;item.z=cz;item.y=w.deck;item.rot=faceAway(w.axis,near.side)+(item.flip?Math.PI:0);item.wall=keys;
            item.valid=keys.every(k=>earth.walls.has(k)&&!placed.some(o=>o!==item&&o.wall?.includes(k)));
            return;
        }
        if(kind==='steps'){
            const fit=fitEntrance(earth,placed,item,px,pz,earth.ungradedEntrance??floorAt);
            if(!fit){item.valid=false;item.x=snap(px);item.z=snap(pz);item.y=floorAt(px,pz);return;}
            Object.assign(item,fit);fitFlight(item);
            item.valid=!placed.some(o=>o!==item&&['free','wallBack','steps'].includes(kindOf(o.id))&&overlaps(footprint(item),footprint(o)));
            return;
        }
        if(kind==='wallHang'){
            const near=nearestWall(px,pz,1.5);
            if(near){const {w,b}=near,side=item.flip?-near.side:near.side,along=w.axis==='x',off=wallWidth/2+size.z/2+.005;
                item.rot=faceAway(w.axis,side);
                item.x=along?snap(px):b.x+side*off;item.z=along?b.z+side*off:snap(pz);
                item.x=along?Math.min(b.x+.5,Math.max(b.x-.5,item.x)):item.x;item.z=along?item.z:Math.min(b.z+.5,Math.max(b.z-.5,item.z));
                item.y=w.deck+Math.max(.9,1.55-size.y/2);item.valid=true;item.hang=true;
                if(curtainColors[item.id]){if(along)item.x=b.x;else item.z=b.z;item.y=w.deck+.02;}   // curtains hang from the floor, centred on the section
                return;}
            item.x=snap(px);item.z=snap(pz);item.y=floorAt(item.x,item.z)+1.4;item.valid=false;return;
        }
        item.x=snap(px);item.z=snap(pz);const floor=floorAt(item.x,item.z);item.y=floor;
        if(kind==='wallBack'){
            const near=nearestWall(px,pz,Math.max(size.x,size.z)/2+.8);
            item.rot=item.userRot;
            if(near){
                const {w,b,side}=near,along=w.axis==='x';
                if(!item.manual)item.rot=faceAway(w.axis,side);
                // Clearance is measured across the wall, including after a manual turn.
                const turned=Math.abs(Math.sin(item.rot))>.5;
                const depth=along===turned?size.x:size.z;
                const off=wallWidth/2+depth/2+.01;
                if(along){
                    if(!item.manual||side*(item.z-b.z)<off)item.z=b.z+side*off;
                }else if(!item.manual||side*(item.x-b.x)<off)item.x=b.x+side*off;
            }
            item.y=floorAt(item.x,item.z);
        }else item.rot=item.userRot;
        if(kind==='ceiling'){
            const deck=earth.foundationAt(item.x,item.z)?.deck;item.y=(deck??floor)+wallHeight-size.y-.02;
        }
        if(kind==='tabletop'){
            const me=footprint(item);let top=floor;
            for(const o of placed){if(o===item||kindOf(o.id)!=='free'&&kindOf(o.id)!=='wallBack')continue;
                const f=footprint(o);if(item.x>f.x0&&item.x<f.x1&&item.z>f.z0&&item.z<f.z1)top=Math.max(top,o.y+o.size.y);}
            item.y=top;item.valid=true;void me;return;
        }
        // Standing furniture must not overlap other furniture or walls.
        const me=footprint(item);
        const solid=o=>['free','wallBack'].includes(kindOf(o.id));
        let valid=!placed.some(o=>o!==item&&(kind==='ceiling'?kindOf(o.id)==='ceiling':solid(o))&&overlaps(me,footprint(o)));
        if(valid&&kind!=='ceiling')for(const w of earth.walls.values()){
            if(meetsWall(me,w)){valid=false;break;}
        }
        item.valid=valid;
    }
    function pose(item){
        if(item.run)fitFlight(item);
        item.obj.position.set(item.x,item.y,item.z);item.obj.rotation.y=item.rot;item.obj.scale.y=item.run?1:item.sy||1;
    }

    // ---------- ghost and selection ----------
    const bar=document.createElement('div');bar.id='furn-bar';bar.hidden=true;
    const action=(key,label,path)=>`<button type="button" data-f="${key}" hidden>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><span>${label}</span></button>`;
    bar.innerHTML=`<section class="furn-info"><img alt="" hidden><section><b id="furn-name"></b>
        <small id="furn-guide" role="status"></small></section><strong hidden></strong></section>
        <div class="furn-actions">
        ${action('close','Отмена','M6 6l12 12M18 6L6 18')}
        ${action('rotate','Повернуть','M20 10a8 8 0 1 0-2 8M20 4v6h-6')}
        ${action('move','Двигать','M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3')}
        ${action('remove','Убрать','M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7')}
        ${action('confirm','Убрать','M5 12l5 5L20 6')}
        ${action('place','Поставить','M5 12l5 5L20 6')}</div>`;
    const thumb=bar.querySelector('img'),amount=bar.querySelector('strong');
    document.body.append(bar);
    const css=document.createElement('style');css.textContent=`body:has(#build-bar:not([hidden])) #furn-shelf{bottom:calc(max(8px,env(safe-area-inset-bottom)) + 52px);left:8px;right:8px;border-radius:16px;padding-bottom:6px}

.garden-options button[data-furn-shop]::before{display:none}.garden-options button img{width:min(60px,13vw);height:min(60px,13vw);border-radius:8px;object-fit:cover}`;
    document.head.append(css);
    const nameEl=bar.querySelector('#furn-name'),btn=k=>bar.querySelector(`[data-f=${k}]`);
    const tintRed=new THREE.MeshBasicMaterial({color:0xff3b30,transparent:true,opacity:.35,depthWrite:false});
    const redShell=box(1,1,1,tintRed);
    const guide=bar.querySelector("#furn-guide");
    function aim(point){
        if(!point||!ghost||!Number.isFinite(point.x)||!Number.isFinite(point.z))return;
        if(!ghost.obj){ghost.px=point.x;ghost.pz=point.z;return;}
        arrange(ghost,point.x,point.z);
        if(slice&&(slice.hidden.has(earth.foundationAt(ghost.x,ghost.z))||ghost.wall?.some(k=>slice.walls.has(k))))ghost.valid=false;
        refreshGhost();
    }
    function priceOf(id){
        const o=furnitureOpenings[id];
        if(o)return id.startsWith('door')?(o.span>1?40:25):(o.span>1?30:20);
        if(furnitureSpecial[id])return furnitureSpecial[id];
        if(curtainColors[id])return id==='curtain_sheer'?20:id==='curtain_red'||id==='curtain_green'?35:25;
        if(stepMaterials[id])return id==='steps_stone'?30:40;
        if(parkingIds.includes(id))return 60;
        if(stairIds.includes(id))return 120;
        if(railingIds.includes(id))return 12;
        const it=catalog.find(c=>c.id===id);
        return it?furniturePrices[typeOf(it)]??40:40;
    }
    // While a door or window is being placed, the wall already gets its hole, so the
    // door itself is seen, not the wall in front of it (the wall used to hide the leaf
    // and the door looked painted the wall's colour).
    let previewHole=[];
    function holePreview(keys){
        const same=keys.length===previewHole.length&&keys.every((k,i)=>k===previewHole[i]);if(same)return;
        for(const k of previewHole)wallOpenings.delete(k);
        previewHole=keys.filter(k=>!wallOpenings.has(k));
        for(const k of previewHole)wallOpenings.set(k,furnitureOpenings[ghost?.id]);
        cottage.refreshWalls?.();
    }
    function refreshGhost(){
        if(!ghost?.obj)return;pose(ghost);btn('place').disabled=!ghost.valid||(!ghost.from&&priceOf(ghost.id)>earth.family.coins);
        if(furnitureOpenings[ghost.id])holePreview(ghost.valid&&ghost.wall?[...ghost.wall]:[]);
        redShell.removeFromParent();
        const kind=kindOf(ghost.id),short=ghost.from?0:priceOf(ghost.id)-earth.family.coins;
        if(!ghost.valid){
            const s=ghost.size;
            redShell.position.y=s.y/2;redShell.scale.set(s.x+.04,s.y+.04,s.z+.04);ghost.obj.add(redShell);
        }
        const text=short>0?'🪙 Не хватает ₵ '+short:ghost.valid?'👆 Перетащи или коснись места':
            kind==='steps'?'🚪 Подвинь к двери или краю пола':
            kind==='wallHang'||kind==='opening'?'🧱 Выбери свободное место на стене':
            '↔ Подвинь на свободное место';
        if(guide.textContent!==text)guide.textContent=text;
        guide.classList.toggle('blocked',btn('place').disabled);
        btn('rotate').disabled=false;
    }
    function refund(item){return item.paid?Math.floor(priceOf(item.id)/2):0;}
    function showBar(mode,label){
        const item=ghost||selected,confirm=mode==='confirm',preview=mode==='ghost',edit=mode==='selected';
        bar.hidden=false;bar.dataset.mode=mode;
        nameEl.textContent=label;
        thumb.hidden=!item;
        if(item)thumb.src='furniture/thumbs/'+item.id+'.jpg';
        const price=confirm?refund(item):preview&&!item.from?priceOf(item.id):0;
        amount.hidden=!price;
        amount.textContent=(confirm?'+':'')+'₵ '+price;
        guide.hidden=!preview&&!confirm;
        guide.textContent=confirm?(price?'Продать и вернуть монеты?':'Убрать без возврата монет?'):'⏳ Загружаю…';
        guide.classList.toggle('blocked',confirm);
        btn('close').hidden=false;
        btn('close').querySelector('span').textContent=preview||confirm?'Отмена':'Готово';
        btn('close').querySelector('path').setAttribute('d',preview||confirm?'M6 6l12 12M18 6L6 18':'M5 12l5 5L20 6');
        btn('rotate').disabled=preview;
        btn('rotate').hidden=!(preview||edit)||kindOf(item?.id)==='steps';
        btn('place').hidden=!preview;
        btn('move').hidden=btn('remove').hidden=!edit;
        btn('confirm').hidden=!confirm;
        if(confirm){
            btn('confirm').querySelector('span').textContent=price?'Продать':'Убрать';
            btn('close').focus?.({preventScroll:true});
        }
    }
    async function begin(id,from=null,fromIndex=placed.length){
        document.dispatchEvent(new CustomEvent('ui-mode',{detail:'furniture'}));cancelGhost();selected=null;editing=true;closeCatalog();
        const info=catalog.find(c=>c.id===id)||{name:id};
        const item={id,rot:from?.rot??0,userRot:from?.rot??0,manual:from?.manual,flip:from?.flip,x:from?.x??0,z:from?.z??0,y:0,from,fromIndex};
        if(from&&original.has(from))original.set(item,original.get(from));
        ghost=item;showBar('ghost',info.name);btn('place').disabled=true;
        message('');
        let obj;
        try{obj=await instance(id);}
        catch(error){
            if(ghost!==item)return;
            finish(); // restores the source of a move before returning to the shelf
            message?.('Не удалось загрузить предмет. Попробуй выбрать его ещё раз.');
            return;
        }
        if(ghost!==item)return;
        item.obj=obj;item.size=obj.userData.size;root.add(obj);
        obj.traverse(o=>{if(o.isMesh){o.castShadow=false;}});
        const c=from||focusPoint();
        if(from&&kindOf(id)==='wallHang'&&item.px===undefined)item.flip=false;
        arrange(item,item.px??c.x,item.pz??c.z);
        refreshGhost();
    }
    function cancelGhost(){
        if(!ghost)return;
        holePreview([]);
        if(ghost.obj)root.remove(ghost.obj);
        if(ghost.from)restore(ghost.from,ghost.fromIndex);
        ghost=null;redShell.removeFromParent();
    }
    // Demolition undo checks the exact order of saved items. Cancelling a
    // move or failing to sell must leave the original object in its slot.
    function restore(item,index){
        placed.splice(index,0,item);root.add(item.obj);
        if(item.wall)openWall(item);
    }
    function openWall(item){for(const k of item.wall)wallOpenings.set(k,furnitureOpenings[item.id]);cottage.refreshWalls?.();}
    function closeWall(item){if(!item.wall)return;for(const k of item.wall)wallOpenings.delete(k);cottage.refreshWalls?.();}
    function place(){
        if(!canSave){message?.('Дождись загрузки мебели.');return;}
        if(!ghost?.obj||!ghost.valid)return;
        if(!ghost.from){
            const price=priceOf(ghost.id);
            if(!earth.pay(price)){message(earth.family.coins<price?'Не хватает ₵ '+(price-earth.family.coins)+'.':'Покупка не сохранилась.');return;}
            ghost.paid=true;
        }else ghost.paid=ghost.from.paid;
        holePreview([]);
        const item=ghost;ghost=null;redShell.removeFromParent();
        item.obj.traverse(o=>{if(o.isMesh)o.castShadow=true;});const from=item.from;
        const index=from?item.fromIndex:placed.length;
        placed.splice(index,0,item);
        if(!save()){
            placed.splice(index,1);ghost=item;refreshGhost();
            if(!from&&!earth.pay(-priceOf(item.id)))message('Не удалось вернуть монеты. Проверь сохранение.');
            return;
        }
        delete item.from;delete item.fromIndex;
        if(item.wall)openWall(item);
        selected=null;bar.hidden=true;
        if(!shelfBack())finish();
        message('Поставлено. Коснись предмета, чтобы повернуть, переставить или убрать.');
    }
    function finish(){
        cancelGhost();selected=null;bar.hidden=true;
        if(shelfBack())return;
        shopping=false;editing=false;shelf.hidden=true;message('Коснись тропы, чтобы идти, или воды, чтобы рыбачить.');
    }
    function shelfBack(){if(!shopping)return false;renderShelf();shelf.hidden=false;message('');return true;}
    bar.onclick=e=>{
        const k=e.target.closest('button')?.dataset.f;if(!k)return;
        if(k==='rotate'){
            const target=ghost||selected;
            if(!target?.obj||bar.dataset.mode==='confirm')return;
            const kind=kindOf(target.id),was={...target};
            if(kind==='wallHang'&&target.px===undefined)target.flip=true;
            else if(kind==='opening'||kind==='wallHang')target.flip=!target.flip;   // turn to face the other side of the wall
            else{target.manual=true;target.userRot=target.rot+(kind==='free'?Math.PI/4:Math.PI/2);}
            arrange(target,target.px??target.x,target.pz??target.z);
            if(target===ghost){refreshGhost();return;}
            if(!target.valid||!save()){
                if(!target.valid)message('Сначала переставь предмет на свободное место.');
                // arrange() may introduce keys absent in an older save.
                for(const key of Object.keys(target))if(!Object.hasOwn(was,key))delete target[key];
                Object.assign(target,was);
                return;
            }
            pose(target);
            return;
        }
        if(k==='place')place();
        if(k==='close'){
            if(bar.dataset.mode==='confirm'&&selected)showBar('selected',nameOf(selected.id));
            else finish();
            return;
        }
        if(k==='remove'&&selected){showBar('confirm',nameOf(selected.id));return;}
        const selling=k==='confirm'&&bar.dataset.mode==='confirm';
        if(!selling&&(k!=='move'||bar.dataset.mode!=='selected'))return;
        const s=selected,index=placed.indexOf(s);
        if(!s||index<0)return;
        root.remove(s.obj);closeWall(s);placed.splice(index,1);selected=null;
        if(!selling){begin(s.id,s,index);return;}
        const back=refund(s);
        if(!save()){restore(s,index);selected=s;return;}
        if(back&&!earth.pay(-back)){
            restore(s,index);selected=s;
            if(save())message('Не удалось вернуть монеты.');
            showBar('selected',nameOf(s.id));return;
        }
        showBar('none',back?'Убрано · вернули ₵ '+back:'Убрано');btn('rotate').hidden=true;
    };
    let focusPoint=()=>({x:0,z:0});
    // Raycaster also hits invisible meshes, including the full door above a cutaway.
    function visibleHit(hit){
        for(let o=hit.object;o&&o!==root;o=o.parent)if(!o.visible)return false;
        return true;
    }
    // Returns true when the tap was used by furniture editing.
    function tap(ray,groundHit){
        if(ghost){
            // Aim at what the finger is on: the face of a wall for doors, windows and
            // things that hang, the floor of the house (which stands above the ground) for the rest.
            const far=groundHit?ray.ray.origin.distanceTo(groundHit)+.05:Infinity,kind=kindOf(ghost.id);
            const onWall=['opening','wallHang','steps'].includes(kind)?cottage.pickWallRecord?.(ray,far)?.point:null;
            const point=onWall||cottage.pickFoundation?.(ray,far)||groundHit;
            aim(point);
            return true;
        }
        const hit=ray.intersectObject(root,true).find(visibleHit);
        if(hit&&(!groundHit||hit.distance<=ray.ray.origin.distanceTo(groundHit)+.05)){
            let o=hit.object;while(o.parent&&o.parent!==root)o=o.parent;
            const item=placed.find(p=>p.obj===o);
            if(item){selected=item;editing=true;shelf.hidden=true;showBar('selected',catalog.find(c=>c.id===item.id)?.name||item.id);return true;}
        }
        if(editing&&selected){selected=null;showBar('none','Выбери предмет');btn('rotate').hidden=true;return true;}
        return false;
    }

    // ---------- menu: a shop shelf along the bottom of the screen ----------
    // Three levels, like a shop: a mode tab (by room / by type / doors and windows),
    // a row of category chips, then a scrolling row of item cards.
    const rooms={'Гостиная':'🛋','Спальня':'🛏','Кухня':'🍳','Ванная':'🛁','Домашние звери':'🐾','Лесные звери':'🦌','Всё':'🏠'};
    const types={'Диваны и кресла':'🛋','Кровати':'🛏','Столы':'🪑','Стулья':'🪑','Хранение':'🗄','Техника':'📺','Сантехника':'🚿','Свет':'💡','Декор':'🖼','Домашние звери':'🐾','Лесные звери':'🦌'};
    const build={'Двери':'🚪','Окна':'🪟','Шторы':'🎀','Лестницы':'🪜','Перила':'🚧','Парковка':'🅿️'};
    const roomOf={wooden_bookshelf_worn:'Гостиная',wooden_display_shelves_01:'Гостиная',modern_wooden_cabinet:'Гостиная',chinese_cabinet:'Гостиная',
        painted_wooden_cabinet:'Кухня',GothicCabinet_01:'Спальня',Chandelier_01:'Гостиная',modern_ceiling_lamp_01:'Кухня',desk_lamp_arm_01:'Спальня',
        vintage_oil_lamp:'Спальня',fancy_picture_frame_01:'Гостиная',hanging_picture_frame_02:'Спальня',wall_clock:'Кухня',
        vintage_grandfather_clock_01:'Гостиная',scandinavian_masonry_heater:'Гостиная'};
    function typeOf(it){
        const id=it.id,n=it.name.toLowerCase();
        if(it.cat==='Домашние звери'||it.cat==='Лесные звери')return it.cat;
        if(it.cat==='Свет'||it.cat==='Декор'||it.cat==='Хранение')return it.cat==='Хранение'?'Хранение':it.cat;
        if(/кроват|кушетк/.test(n))return 'Кровати';
        if(/диван|кресл|пуф/.test(n))return 'Диваны и кресла';
        if(/стул|табурет/.test(n))return 'Стулья';
        if(/телевиз|плита|микровол|холодил|компьют/.test(n))return 'Техника';
        if(/душ|раковин|мойк/.test(n))return 'Сантехника';
        if(/игрушк/.test(n))return 'Декор';
        if(/зеркал/.test(n))return 'Декор';
        if(/тумб|комод|консол/.test(n))return 'Хранение';
        return 'Столы';
    }
    const shelf=document.createElement('div');shelf.id='furn-shelf';shelf.hidden=true;
    shelf.innerHTML=`<div class="fs-top"><div class="fs-modes"><button type="button" data-act="back">‹ Стройка</button><button type="button" data-mode="room">По комнатам</button><button type="button" data-mode="type">По типу</button><button type="button" data-mode="build">Двери и окна</button></div>
<div class="fs-act"><button type="button" data-act="edit">✥ Переставить</button><button type="button" data-act="close" aria-label="Закрыть">✕</button></div></div>
<div class="fs-cats"></div><div class="fs-items"></div>`;
    document.body.append(shelf);
    const css2=document.createElement('style');css2.textContent=`#furn-shelf[hidden]{display:none!important}
#furn-shelf{position:fixed;left:0;right:0;bottom:0;z-index:29;background:#fbfaf5f5;border-top:1px solid #d9dccf;box-shadow:0 -6px 24px #0002;padding:6px 8px max(6px,env(safe-area-inset-bottom));font:600 13px system-ui;color:#24302a;border-radius:16px 16px 0 0}
#furn-shelf .fs-top{display:flex;justify-content:space-between;gap:6px;align-items:center}
#furn-shelf .fs-modes,#furn-shelf .fs-act{display:flex;gap:4px;flex-wrap:wrap}#furn-shelf .fs-top{align-items:flex-start!important}
#furn-shelf button{border:1px solid #cfd6c6;background:#eef1e8;border-radius:10px;padding:6px 10px;font:inherit;color:inherit;white-space:nowrap}
#furn-shelf .fs-modes button[aria-pressed=true]{background:#3d7a52;color:#fff;border-color:#3d7a52}
#furn-shelf .fs-cats{display:flex;gap:5px;overflow-x:auto;overflow-y:hidden;padding:6px 0 4px;scrollbar-width:none}
#furn-shelf .fs-cats button{border-radius:999px;padding:5px 11px;min-height:34px}
#furn-shelf .fs-cats button[aria-pressed=true]{background:#24302a;color:#fff;border-color:#24302a}
#furn-shelf .fs-items{display:flex;gap:7px;overflow-x:auto;padding:2px 0;scroll-snap-type:x proximity}
#furn-shelf .fs-items button{flex:0 0 auto;width:92px;padding:4px;display:flex;flex-direction:column;align-items:center;gap:3px;background:#fff;scroll-snap-align:start;white-space:normal;font-weight:500;font-size:11px;line-height:1.15}
#furn-shelf .fs-items img{width:80px;height:64px;object-fit:cover;border-radius:7px;background:#eef1e8}
#furn-shelf .fs-items span{height:2.3em;overflow:hidden}
#furn-shelf .fs-items small{color:#2f6b45;font-weight:700}
@media (max-height:430px){#furn-shelf .fs-items button{width:78px}#furn-shelf .fs-items img{width:68px;height:52px}}`;
    document.head.append(css2);
    const catsEl=shelf.querySelector('.fs-cats'),itemsEl=shelf.querySelector('.fs-items');
    let shopMode='room',shopCat='Гостиная',shopping=false;
    function groupsFor(mode){return mode==='room'?rooms:mode==='type'?types:build;}
    function itemsFor(mode,cat){
        if(mode==='build')return catalog.filter(c=>c.cat===cat);
        const furniture=catalog.filter(c=>!(c.cat in build));
        if(mode==='room')return cat==='Всё'?furniture:furniture.filter(c=>(roomOf[c.id]||c.cat)===cat);
        return furniture.filter(c=>typeOf(c)===cat);
    }
    function renderShelf(){
        for(const b of shelf.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',b.dataset.mode===shopMode);
        const groups=groupsFor(shopMode);if(!(shopCat in groups))shopCat=Object.keys(groups)[0];
        catsEl.innerHTML=Object.entries(groups).map(([k,icon])=>`<button type="button" data-cat="${k}" aria-pressed="${k===shopCat}">${icon} ${k}</button>`).join('');
        itemsEl.innerHTML=itemsFor(shopMode,shopCat).map(it=>`<button type="button" data-furn="${it.id}"><img loading="lazy" src="furniture/thumbs/${it.id}.jpg" alt=""><span>${it.name}</span><small>₵ ${priceOf(it.id)}</small></button>`).join('');
        itemsEl.scrollLeft=0;
    }
    function openShelf(){closeCatalog();document.dispatchEvent(new CustomEvent('ui-mode',{detail:'furniture'}));shopping=true;editing=true;bar.hidden=true;renderShelf();shelf.hidden=false;message('');}
    function hideShelf(){shelf.hidden=true;}
    shelf.onclick=e=>{
        const b=e.target.closest('button');if(!b)return;
        if(b.dataset.mode){shopMode=b.dataset.mode;shopCat=null;renderShelf();}
        else if(b.dataset.cat){shopCat=b.dataset.cat;renderShelf();}
        else if(b.dataset.furn){hideShelf();begin(b.dataset.furn);}
        else if(b.dataset.act==='back'){shopping=false;hideShelf();finish();openBuild?.();}
        else if(b.dataset.act==='close'){shopping=false;hideShelf();finish();}
        else if(b.dataset.act==='edit'){hideShelf();selected=null;showBar('none','Коснись предмета, чтобы его изменить');btn('rotate').hidden=true;}
    };
    // Новое меню стройки (build-menu.js) рисует свою полку и зовёт мебель через это.
    globalThis.furnitureShop={get catalog(){return catalog;},priceOf,typeOf,
        open:openShelf,
        pick(id){shopping=true;hideShelf();begin(id);},
        close(){if(!shelf.hidden||shopping){shopping=false;hideShelf();finish();}},
        get shopping(){return shopping&&!shelf.hidden;}};
    async function buildMenu(){
        catalog=await (await fetch('furniture/catalog.json')).json();
        // «Мебель» is the last build tab; it opens the furniture shelf
        const entry=document.createElement('button');entry.type='button';entry.dataset.furnShop='1';entry.textContent='Мебель';entry.hidden=true;
        menu.append(entry);   // opened from the «Мебель» tab of the catalog
        menu.addEventListener('click',e=>{if(e.target.closest('[data-furn-shop]')){e.stopPropagation();openShelf();}},true);
    }

    // ---------- saving ----------
    const original=new WeakMap();
    let raw,unavailable=[],canSave=false;
    function serialize(item){
        const {id,x,y,z,rot,wall,manual,flip,paid,sy,run}=item;
        return {...original.get(item),id,x,y,z,rot,wall,manual,flip,paid,sy,run};
    }
    function save(){
        if(!canSave)return false;
        // An absent mesh is not a deletion. Keep records even if a model
        // failed to download, or the next client knows more fields.
        const items=placed.map(serialize);
        if(ghost?.from)items.splice(ghost.fromIndex,0,serialize(ghost.from));
        try{raw=writeHomeSave(storage,raw,items.concat(unavailable));}
        catch(error){message?.('Не удалось сохранить мебель. Перезагрузи игру.');console.warn('furniture',error);return false;}
        syncPads();return true;
    }
    async function restoreAll(){
        canSave=false;
        raw=localStorage.getItem(storage);
        const data=furnitureRecords(JSON.parse(raw??'[]'));
        unavailable=[];
        const known=new Set(catalog.map(row=>row.id));
        for(const d of data){
            if(!known.has(d.id)){unavailable.push(d);continue;}
            try{
                const obj=await instance(d.id);
                const item={...d,userRot:d.rot,obj,size:obj.userData.size};
                if(item.wall&&!item.wall.every(k=>earth.walls.has(k)))item.wall=null;
                if(furnitureOpenings[item.id]&&!item.wall)continue;
                if(!stepMaterials[item.id]&&!stairIds.includes(item.id)||!Number.isFinite(item.run)||
                    item.run<.8||item.run>6||!Number.isFinite(item.sy)||item.sy<=0||item.sy>4.5)delete item.run;
                pose(item);original.set(item,d);placed.push(item);root.add(obj);
                if(item.wall)for(const k of item.wall)wallOpenings.set(k,furnitureOpenings[item.id]);
            }catch{unavailable.push(d);}
        }
        canSave=true;syncPads();
        cottage.refreshWalls?.();
    }
    // The support point used by floorAt is the item's centre. Keep it even
    // while a move is unconfirmed or a saved model is still downloading.
    earth.supportOccupied=(x,z)=>{
        const onCell=o=>!o.wall&&Math.round(o.x)===x&&Math.round(o.z)===z;
        return !canSave||placed.some(onCell)||unavailable.some(onCell)||!!(ghost?.from&&onCell(ghost.from));
    };
    // A moved wall («Комната» tool) takes its doors and windows along, and the furniture
    // standing by it on the side it leaves or in the strip it sweeps over.
    earth.planShiftFurniture=(run,n,wallEdits=[])=>{
        if(!canSave||ghost||selected)return {reason:'Закончи расстановку мебели перед сдвигом стены.'};
        const {axis,line,from,to}=run,keyOf=(a,l)=>axis==='x'?wallKey(a,l,'x'):wallKey(l,a,'z');
        const keys=new Map();for(let a=from;a<=to;a++)keys.set(keyOf(a,line),keyOf(a,line+n));
        const edge=line-.5,dir=Math.sign(n),cross=axis==='x'?'z':'x',pointer='p'+cross;
        const changes=[];
        for(const item of placed){
            if(item.wall){
                if(!item.wall.some(k=>keys.has(k)))continue;
                if(!item.wall.every(k=>keys.has(k)))return {reason:'Проём захватывает соседнюю стену.'};
                if(item.wall.some(k=>wallOpenings.has(keys.get(k))))return {reason:'На пути есть дверь или окно.'};
            }else{
                const along=axis==='x'?item.x:item.z,s=(item[cross]-edge)*dir;
                const box=footprint(item);
                // A deep bed can be flush with the wall although its centre
                // is more than a metre away. Test the edge of the furniture.
                const gap=Math.max(.9,(box[cross+'1']-box[cross+'0'])/2+.12);
                if(along<from-.5||along>to+.5||s< -gap||s>Math.abs(n)+gap)continue;
            }
            const before={[cross]:item[cross]},after={[cross]:item[cross]+n};
            if(item[pointer]!==undefined){before[pointer]=item[pointer];after[pointer]=item[pointer]+n;}
            if(item.wall){before.wall=item.wall;after.wall=item.wall.map(k=>keys.get(k));}
            changes.push({item,before,after});
        }
        // A shrinking room must not push a bed through a stationary
        // wardrobe. A group translating together keeps its own distances.
        if(changes.length){
            const moving=new Set(changes.map(c=>c.item));
            const solid=o=>['free','wallBack','steps'].includes(kindOf(o.id));
            const fixed=placed.filter(o=>!moving.has(o)&&solid(o)).map(footprint);
            const finalWalls=new Map(earth.walls);
            for(const [key,,wall] of wallEdits){
                if(wall)finalWalls.set(key,wall);else finalWalls.delete(key);
            }
            for(const {item,after} of changes)if(solid(item)){
                const box=footprint({...item,...after});
                if(fixed.some(other=>overlaps(box,other)))return {reason:'На пути мебель. Сначала переставь её.'};
                if(kindOf(item.id)!=='steps')for(const wall of finalWalls.values())
                    if(meetsWall(box,wall))return {reason:'Для мебели не хватит места. Сначала переставь её.'};
            }
        }
        // Only move these exact instances on undo. Recomputing the strip in
        // reverse can take unrelated furniture or move a newly placed object.
        let expected=raw;
        return {change(forward){
            if(!canSave||ghost||selected||raw!==expected||changes.some(c=>!placed.includes(c.item)))return false;
            if(!changes.length)return true;
            const next=forward?'after':'before',prev=forward?'before':'after';
            for(const c of changes)Object.assign(c.item,c[next]);
            if(!save()){
                for(const c of changes)Object.assign(c.item,c[prev]);
                return false;
            }
            expected=raw;
            for(const c of changes){
                pose(c.item);
                for(const k of c[prev].wall||[])wallOpenings.delete(k);
                for(const k of c[next].wall||[])wallOpenings.set(k,furnitureOpenings[c.item.id]);
            }
            cottage.refreshWalls?.();
            return true;
        }};
    };
    // Local save migration and older callers can still request a one-shot move.
    globalThis.shiftFurniture=(run,n)=>earth.planShiftFurniture(run,n).change?.(true)??false;
    // Keep fittings on shared walls. One undo entry owns both the structure
    // and the exact purchased instances, including their original save fields.
    earth.planFittings=(inside,wallKeys)=>{
        if(!canSave||ghost||selected)return {reason:'Закончи расстановку мебели перед сносом.'};
        const within=(x,z)=>inside.has(Math.round(x)+','+Math.round(z));
        const take=[];
        for(const o of placed){
            if(o.wall){
                if(o.wall.some(k=>wallKeys.has(k))){
                    if(!o.wall.every(k=>wallKeys.has(k)))return {reason:'Проём захватывает соседнюю комнату.'};
                    take.push(o);
                }
                continue;
            }
            if(kindOf(o.id)==='steps'){
                const reach=o.size.z/2+.12;
                if(within(o.x,o.z)||within(o.x+Math.sin(o.rot)*reach,o.z+Math.cos(o.rot)*reach))take.push(o);
            }else if(within(o.x,o.z))return {reason:'Сначала убери мебель из этой комнаты.'};
        }
        if(unavailable.some(o=>o.wall?.some?.(k=>wallKeys.has(k))||within(o.x,o.z)))
            return {reason:'Не все предметы загрузились. Повтори после загрузки.'};
        const before=placed.slice(),after=before.filter(o=>!take.includes(o));
        let expected=raw;
        return {count:take.length,refund:take.reduce((n,o)=>n+(o.paid?Math.floor(priceOf(o.id)/2):0),0),
            change(remove){
                const current=remove?before:after;
                if(!canSave||ghost||selected||expected!==raw||current.length!==placed.length||
                    current.some((o,i)=>placed[i]!==o))return false;
                if(!take.length)return true;
                placed=(remove?after:before).slice();
                if(!save()){placed=current.slice();return false;}
                expected=raw;
                for(const o of take){
                    if(remove)root.remove(o.obj);else root.add(o.obj);
                    for(const k of o.wall||[]){
                        if(remove)wallOpenings.delete(k);else wallOpenings.set(k,furnitureOpenings[o.id]);
                    }
                }
                return true;
            }};
    };
    const ready=buildMenu().then(restoreAll).catch(e=>{
        message?.('Не удалось прочитать мебель. Старое сохранение защищено.');
        console.warn('furniture',e);
    });
    function exit(){shopping=false;shelf.hidden=true;cancelGhost();selected=null;editing=false;bar.hidden=true;}
    // Only one bottom panel at a time: another panel opening closes this one.
    document.addEventListener('ui-mode',e=>{if(e.detail!=='furniture'&&(editing||ghost||!shelf.hidden))exit();});
    // Replace every placed item with the saved list (used when another player changes the house).
    let pending=ready;
    function reload(){
        pending=pending.then(replaceItems,replaceItems);
        return pending;
    }
    async function replaceItems(){
        cancelGhost();
        // wait for the first load to finish, or its items would be added on top of the new list
        await ready;
        for(const item of placed){root.remove(item.obj);if(item.wall)for(const k of item.wall)wallOpenings.delete(k);}
        placed=[];selected=null;await restoreAll();
    }
    // Что стоит на полу и мешает пройти (для общих столкновений collision.js):
    // мебель, лестницы, перила. Ковры, парковка и ступеньки (по ним ходят) — нет.
    function solids(x0,z0,x1,z1,out){
        for(const o of placed){
            const kind=stairIds.includes(o.id)&&!o.run?'free':kindOf(o.id);if((kind!=='free'&&kind!=='wallBack')||!o.size||o.size.y<.2||parkingIds.includes(o.id))continue;
            const half=Math.max(o.size.x,o.size.z)/2;if(o.x+half<x0||o.x-half>x1||o.z+half<z0||o.z-half>z1)continue;
            // модель чуть меньше своей рамки (ножки, спинки), поэтому 0.9
            out.push({x:o.x,z:o.z,hw:Math.max(.08,o.size.x*.45),hd:Math.max(.08,o.size.z*.45),rot:o.rot||0,tag:'furniture'});
        }
    }
    // Для меню действий (object-acts.js): какой предмет под пальцем, открыть его перестановку.
    function pick(ray,groundHit){
        const hit=ray.intersectObject(root,true).find(visibleHit);
        if(!hit||(groundHit&&hit.distance>ray.ray.origin.distanceTo(groundHit)+.05))return null;
        let o=hit.object;while(o.parent&&o.parent!==root)o=o.parent;
        return placed.find(p=>p.obj===o)||null;
    }
    function select(item){if(!placed.includes(item))return;selected=item;editing=true;shelf.hidden=true;showBar('selected',catalog.find(c=>c.id===item.id)?.name||item.id);}
    const nameOf=id=>catalog.find(c=>c.id===id)?.name||'';
    // Ступеньки у дома: по ним поднимаются (physics.js считает высоту каждой ступени).
    const steps=()=>placed.filter(o=>o.size&&(stepMaterials[o.id]||o.run));
    function syncPads(){earth.setStairPads?.(steps());}
    function doorAt(key){
        if(wallOpenings.get(key)?.bottom!==0||previewHole.includes(key))return null;
        return placed.find(o=>o.wall?.includes(key)&&furnitureOpenings[o.id]?.bottom===0);
    }
    let slice=null;
    const motions=new WeakMap();
    function door(item){
        if(!item?.obj||!item.id.startsWith('door_'))return null;
        if(!motions.has(item.obj))motions.set(item.obj,createDoorMotion(item));
        return motions.get(item.obj);
    }
    return {doorAt,door,ready,reload,storage,tap,exit,aim,get placing(){return ghost;},
        get targetsWall(){return !!ghost&&['opening','wallHang','steps'].includes(kindOf(ghost.id));},solids,steps,pick,select,nameOf,get items(){return placed;},get active(){return editing||!!ghost;},setFocus(fn){focusPoint=fn;},
        // walls taken away by the builder close their door or window too
        update(dt=0,walker,level=null){
            const changed=level!==slice;slice=level;
            const low=globalThis.loweredWalls;
            for(const item of placed)if(item.obj&&(item.wall||slice||changed)){
                const upstairs=slice&&(item.wall?item.wall.some(k=>slice.walls.has(k)):
                    slice.hidden.has(earth.foundationAt(item.x,item.z)));
                if(upstairs){item.obj.visible=false;continue;}
                if(!item.wall){item.obj.visible=true;continue;}
                const lowered=!!low?.size&&item.wall.some(k=>low.has(k)),motion=door(item);
                item.obj.visible=!!motion||!lowered;
                motion?.update(dt,walker,lowered);
            }
            for(const item of [...placed])if(item.wall&&!item.wall.every(k=>earth.walls.has(k))){root.remove(item.obj);closeWall(item);placed=placed.filter(o=>o!==item);save();}}};
}
