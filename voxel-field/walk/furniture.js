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
const parkingIds=['parking_pad'],stairIds=['stair_wood','stair_white','stair_open'],railingIds=['railing_wood','railing_metal','railing_white'];
// Metres from room centre, quarter turns. The photo studio and placement share one layout.
const roomSets=[
    {id:'kids',name:'Дитяча',w:4.5,d:3.75,wall:'blue_plaster_wall',parts:[
        ['vintage_day_bed',-1.5,.25,1],['Shelf_01',-1.25,-1.5],['SchoolDesk_01',.75,-1.25],
        ['SchoolChair_01',.75,-.25,2],['toy_box',1.25,1.25]]},
    {id:'kitchen',name:'Кухня',w:5,d:4,wall:'white_stucco',floor:'marble-4',parts:[
        ['fridge_retro',-1.75,-1.25],['kitchen_sink',-.5,-1.25],['electric_stove',.75,-1.25],
        ['painted_wooden_cabinet_02',1.75,-1.25],['painted_wooden_table',-.75,.75],['folding_wooden_stool',.75,.75,3]]},
    {id:'bath',name:'Ванна',w:4.5,d:3.75,wall:'interior_tiles',floor:'marble-4',parts:[
        ['bath_tub',.75,-1.25],['bath_basin',-1,-1.25],['bath_toilet',-1.5,.25,1],
        ['bath_washer',-1.5,1.25,1],['wicker_basket_02',-.5,1.25],['potted_plant_02',1.75,.25]]},
    {id:'living',name:'Вітальня',w:5,d:4,parts:[
        ['chinese_sofa',.5,-1.25],['chinese_armchair',1.75,.75,3],['chinese_tea_table',.25,.25],
        ['drawer_cabinet',-1.5,-1.25],['chinese_console_table',-2,.75,1]]},
    {id:'study',name:'Кабінет',w:4.5,d:3.75,parts:[
        ['vintage_cabinet_01',-1,-1.25],['WoodenTable_03',1,-1.25],['modern_arm_chair_01',1,0,2],
        ['side_table_tall_01',-.25,.25],['desk_lamp_arm_01',1.25,-1.25,0,.764]]},
    {id:'garden',name:'Тераса й сад',w:4,d:3.5,outdoor:true,parts:[
        ['planter_box_03',-1.25,-1],['planter_box_01',.25,-1.25],['potted_plant_01',1.25,-1],
        ['small_wooden_table_01',-.75,.5],['plastic_monobloc_chair_01',.5,.5,3]]}
];

const furnitureKinds={
    wallBack:['Sofa_01','sofa_02','sofa_03','painted_wooden_sofa','GothicBed_01','old_bed_frame','vintage_day_bed','ClassicNightstand_01',
        'painted_wooden_nightstand','GothicCommode_01','vintage_wooden_drawer_01','drawer_cabinet','ClassicConsole_01','electric_stove',
        'wooden_bookshelf_worn','wooden_display_shelves_01','modern_wooden_cabinet','painted_wooden_cabinet','chinese_cabinet','GothicCabinet_01',
        'vintage_grandfather_clock_01','scandinavian_masonry_heater','gallinera_table'],
    wallHang:[...Object.keys(curtainColors),'fancy_picture_frame_01','hanging_picture_frame_02','wall_clock','ornate_mirror_01'],
    ceiling:['Chandelier_01','modern_ceiling_lamp_01'],
    tabletop:['Television_01','vintage_microwave','desk_lamp_arm_01','vintage_oil_lamp',
        // Вещи с городского рынка (market.js)
        'lambis_shell','Ukulele_01','concrete_cat_statue','dutch_ship_medium','carved_wooden_elephant','mantel_clock_01','bronze_whale_statue',
        'chess_set','horse_statue_01','bronze_shark_statue','ceramic_vase_02','ceramic_vase_04','jug_01','brass_vase_02','wooden_lantern_01','tea_set_01','potted_plant_04',
        // Букеты из цветочного (biz-crew.js)
        'bouquet_tulips','bouquet_spring','bouquet_field'],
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
// Виды мебели — один общий список для обоих меню. Порядок здесь = порядок групп в меню.
// Какой вид у вещи и в каких комнатах она лежит, записано у самой вещи в furniture/catalog.json
// (поля type, rooms, order); угадывать по названию больше не нужно.
// name — короткая подпись группы, price — цена по умолчанию, surface — на вещь можно ставить мелочи.
const furnitureTypes=[
    {k:'Сантехника',icon:'🚿',price:90},
    {k:'Вешалки',icon:'🧥',price:45},
    {k:'Обувь',icon:'👟',price:45,surface:true},
    {k:'Диваны и кресла',name:'Диваны',icon:'🛋',price:80},
    {k:'Кровати',icon:'🛏',price:120},
    {k:'Столы',icon:'🪑',price:45,surface:true},
    {k:'Стулья',icon:'🪑',price:15},
    {k:'Техника',icon:'📺',price:90,surface:true},
    {k:'Хранение',name:'Шкафы',icon:'🗄',price:60,surface:true},
    {k:'Полотенца',icon:'🧺',price:45},
    {k:'Ремонт',icon:'🔧',price:45,surface:true},
    {k:'Полки',icon:'🗄',price:45,surface:true},
    {k:'Запчасти',icon:'🛞',price:45},
    {k:'Свет',icon:'💡',price:30},
    {k:'Декор',icon:'🖼',price:25},
    {k:'Домашние звери',icon:'🐾',price:40},
    {k:'Лесные звери',icon:'🦌',price:40},
];
globalThis.wallOpenings=globalThis.wallOpenings||new Map();
// Prices: a door 25 ₵, a window 20 ₵ (double ones more), furniture 15–150 ₵ by kind.
const furniturePrices=Object.fromEntries(furnitureTypes.map(t=>[t.k,t.price]));
const furnitureSpecial={plastic_monobloc_chair_01:20,scandinavian_masonry_heater:150,vintage_grandfather_clock_01:110,Chandelier_01:70,GothicBed_01:140,GothicCabinet_01:90};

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
            // A mesh already reparented to the opposite hinge is in leaf-local
            // coordinates. Its X sign can no longer tell us which side it was on.
            if(mesh.parent!==model||pair&&Math.sign(mesh.position.x)!==side)continue;
            mesh.position.x-=hinge;
            group.add(mesh);
        }
        // In the lowered-wall view the doorway is open, as in a house builder: only a
        // flat threshold in the door's colour stays, so the door can still be tapped.
        // (Before 17.12.2026 a 42 cm panel stood across the entrance like a white block.)
        const width=pair ? .9 : .8;
        const low=new THREE.Mesh(new THREE.BoxGeometry(width-.012,.035,.16),group.children[0].material);
        low.name='door-cutaway';
        low.position.set((pair?side*width/2:0)-hinge,.0175,0);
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
                // The barn door already hangs in front of it.
                if(item.id!=='door_barn')leaf.position.z=.16*Math.min(1,k*5);
                leaf.position.x=side*(half===.4 ? .87 : .94)*Math.max(0,(k-.12)/.88);
            }else leaf.rotation.y=-side*direction*k*Math.PI/2;
        }
    }
    return {
        get open(){return pinned||hold>0;},
        get progress(){return phase;},
        // Точка захвата задана в локальных координатах створки. Вместе
        // с ручкой перемещается и при сдвиге, и при открывании на петлях.
        handle(out,p,face){
            const leaf=leaves.length===1?leaves[0]:leaves[Number(local(p).x>=0)];
            const grips=leaf.children.filter(m=>m.name==='door-handle');
            // Two grips, back then front. The barn door has both on the rail's side.
            return grips.reduce((a,b)=>(b.position.z-a.position.z)*face>0?b:a).getWorldPosition(out);
        },
        toggle(p){
            if(!item.obj.visible)return;
            if(this.open){closedByHand=true;pinned=false;hold=0;}
            else{
                if(!phase)direction=local(p).z<0?-1:1;
                pinned=true;closedByHand=false;
            }
        },
        update(dt,p,low=false,operator,pets){
            if(lowered!==low){
                lowered=low;
                for(const piece of model.children){
                    if(piece.userData.fixed)piece.visible=!low;
                    else for(const part of piece.children)part.visible=(part.name==='door-cutaway')===low;
                }
            }
            // A pet crossing the threshold needs clearance even when the
            // resident is far away. Never run the resident's hand IK for it.
            const prev=phase;
            let petSide=0;
            if(pets?.length){
                let distance=Infinity,side=1;
                for(const pet of pets){
                    if(pet.carried||Math.abs(pet.x-item.x)>1.7||Math.abs(pet.z-item.z)>1.7||
                        Math.abs(pet.y-item.y)>.75)continue;
                    const q=local(pet),d=Math.abs(q.z);
                    if(Math.abs(q.x)>half+.08||d>(pet.doing==='walk'?1.45:.5))continue;
                    if(d<distance){distance=d;side=q.z<0?-1:1;}
                }
                if(distance<Infinity){
                    const owner=local(p);
                    if(!phase&&!pinned&&(Math.abs(owner.x)>half+.14||Math.abs(owner.z)>1.55)){
                        petSide=side;
                    }
                    hold=Math.max(hold,.47);
                    phase=Math.max(phase,Math.min(1,(1.32-distance)/.94));
                }
            }
            if(!phase&&!pinned&&!hold&&p&&(Math.abs(p.x-item.x)>2||Math.abs(p.z-item.z)>2)){
                closedByHand=false;return;
            }
            const {x,z}=local(p),d=Math.abs(z);
            const aligned=Math.abs(x)<half+.14&&Math.abs(p?.y-item.y)<1.1;
            const reach=aligned&&operator?.aim(this,item,x,z,half);
            const near=aligned&&d<(reach||1.55);
            if(!near)closedByHand=false;
            // A manual close waits until the threshold and swing arc are clear.
            const occupied=aligned&&(d<Math.min(.47,reach||.47)||(!sliding&&phase>0&&z*direction<0&&d<1.12));
            if(occupied||near&&!closedByHand)hold=.42;
            else hold=Math.max(0,hold-dt);
            if(!phase&&!this.open)return;
            if(!prev&&!pinned)direction=petSide||(z<0?-1:1);
            phase=this.open?Math.min(1,phase+dt/.38):Math.max(0,phase-dt/.57);
            // Even a fast approach on a slow frame must clear the passage.
            if(aligned&&this.open){
                const start=reach||1.22;
                phase=Math.max(phase,Math.min(1,(start-d)/(reach?start*.79:.93)));
            }
            if(prev!==phase)apply();
        }
    };
}

function createFurniture(THREE,scene,{earth,cottage,floorAt,menu,closeCatalog,message,openBuild,camera,reveal,stepAside}){
    const yard=globalThis.YardGround;
    const kindOf=id=>furnitureOpenings[id]?'opening':stepMaterials[id]?'steps':Object.keys(furnitureKinds).find(k=>furnitureKinds[k].includes(id))||'free';
    const storage='riverside.walk.furniture.v1',root=new THREE.Group();root.name='furniture';scene.add(root);
    const loader=new THREE.GLTFLoader(),models=new Map(),sizes=new Map();
    let catalog=[],placed=[],ghost=null,selected=null,editing=false,slice=null;

    // ---------- models ----------
    const texLoader=new THREE.TextureLoader(),texCache=new Map();
    // Пока фото дерева не пришло, материал чёрный. Примерку показываем, когда фото на месте.
    const arriving=new Set();
    function arrival(){
        if(!texLoader.manager)return [];
        let done;const wait=new Promise(resolve=>{done=()=>{arriving.delete(wait);resolve();};});
        arriving.add(wait);return [done,undefined,done];
    }
    function wood(name,rep=[1,2]){
        const key=name+rep;if(texCache.has(key))return texCache.get(key);
        const m=new THREE.MeshStandardMaterial({roughness:1});
        const set=(k,f,srgb)=>{const t=texLoader.load('furniture/tex/'+name+'_'+f+'.jpg',...arrival());t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(...rep);if(srgb)t.colorSpace=THREE.SRGBColorSpace;m[k]=t;};
        set('map','Diffuse',1);set('normalMap','nor_gl');set('roughnessMap','Rough');texCache.set(key,m);
        // После перезахода двери и рамы стоят в доме раньше своих фото: до их прихода это светлое
        // дерево, а не чёрные дыры.
        const waits=[...arriving].slice(-3);
        if(waits.length){m.emissive.setRGB(.2,.13,.08);Promise.all(waits).then(()=>m.emissive.setRGB(0,0,0));}
        return m;
    }
    const paint=(c,r=.45)=>new THREE.MeshStandardMaterial({color:c,roughness:r});
    const metal=(c=0xc9a86a)=>new THREE.MeshStandardMaterial({color:c,metalness:1,roughness:.3});
    const glass=new THREE.MeshStandardMaterial({color:0x9fb6bf,metalness:.9,roughness:.05,transparent:true,opacity:.38,depthWrite:false});
    const gap=new THREE.MeshStandardMaterial({color:0x2a2622,roughness:.9});
    function box(w,h,d,mat,x=0,y=0,z=0){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);return m;}
    // ---------- двери, окна, шторы (31.12.2026) ----------
    // Проём в стене шириной ровно в секцию. Коробка заполняет его от края до края на всю толщину
    // стены, поэтому щелей вокруг двери и окна нет. Куски одного материала сразу склеены.
    // Брусок со снятой фаской: на кромке ловится блик, как у настоящей столярки. Рисунок дерева
    // в метрах, волокна вдоль длинной стороны.
    const sideways=new Set();   // фото, где волокна идут поперёк
    function slab(w,h,d,mat,x=0,y=0,z=0,b=.004){
        const half=[w/2,h/2,d/2],pos=[],nor=[],uv=[],index=[];
        const long=w>h&&w>d?0:h>=d?1:2;
        const at=(signs,out)=>signs.map((s,i)=>s*(half[i]-(i===out?0:b)));
        function face(points,n){
            const base=pos.length/3,[p,q,r]=points,u=q.map((v,i)=>v-p[i]),v=r.map((v,i)=>v-p[i]);
            const turn=n[0]*(u[1]*v[2]-u[2]*v[1])+n[1]*(u[2]*v[0]-u[0]*v[2])+n[2]*(u[0]*v[1]-u[1]*v[0])>0;
            const flat=n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
            const grain=flat===long?(long+1)%3:long,across=3-flat-grain;
            for(const c of points){pos.push(...c);nor.push(...n);const u=c[across]+x*1.7+z,v=c[grain]+y*.37+x*.61;uv.push(...(sideways.has(mat)?[v,u]:[u,v]));}
            for(let i=1;i<points.length-1;i++)index.push(base,base+(turn?i:i+1),base+(turn?i+1:i));
        }
        const both=[-1,1];
        for(let i=0;i<3;i++)for(const s of both){
            const j=(i+1)%3,k=(i+2)%3,sign=(a,c)=>{const v=[];v[i]=s;v[j]=a;v[k]=c;return v;},n=[0,0,0];n[i]=s;
            face([[-1,-1],[1,-1],[1,1],[-1,1]].map(c=>at(sign(...c),i)),n);
            if(b)for(const t of both){
                const m=[0,0,0];m[i]=s*Math.SQRT1_2;m[j]=t*Math.SQRT1_2;
                face([at(sign(t,-1),i),at(sign(t,1),i),at(sign(t,1),j),at(sign(t,-1),j)],m);
            }
        }
        if(b)for(const i of both)for(const j of both)for(const k of both)
            face([0,1,2].map(out=>at([i,j,k],out)),[i,j,k].map(v=>v/Math.sqrt(3)));
        const geo=new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
        geo.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
        geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        geo.setIndex(index);
        const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);return m;
    }
    // Один материал — одна сетка. x — середина створки: по ней rigOpening делит пару.
    function fuse(parts,{x=0,fixed=false}={}){
        const sets=new Map();
        for(const m of parts){if(!sets.has(m.material))sets.set(m.material,[]);sets.get(m.material).push(m);}
        return [...sets].map(([mat,list])=>{
            const data={position:[],normal:[],uv:[]},index=[];let base=0;
            for(const m of list){
                m.updateMatrix();const g=m.geometry;g.applyMatrix4(m.matrix);
                for(const k in data)for(const v of g.attributes[k].array)data[k].push(v);
                const n=g.attributes.position.count;
                for(let i=0;i<(g.index?.count??n);i++)index.push(base+(g.index?g.index.getX(i):i));
                base+=n;g.dispose();
            }
            const geo=new THREE.BufferGeometry();
            for(const k in data)geo.setAttribute(k,new THREE.Float32BufferAttribute(data[k],k==='uv'?2:3));
            geo.setIndex(index);geo.translate(-x,0,0);
            const mesh=new THREE.Mesh(geo,mat);mesh.position.x=x;mesh.userData.fixed=fixed;return mesh;
        });
    }
    // Без отражений чистый металл чёрный, поэтому доля металла неполная.
    const fitting=(color,roughness=.34)=>new THREE.MeshStandardMaterial({color,metalness:.45,roughness});
    const brass=fitting(0xcba35a),steel=fitting(0xc3c6c9),iron=fitting(0x34353a,.5);
    function rod(r,length,mat,x,y,z,axis='y',segments=12){
        const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,length,segments),mat);
        if(axis==='x')m.rotation.z=Math.PI/2;else if(axis==='z')m.rotation.x=Math.PI/2;
        m.position.set(x,y,z);return m;
    }
    // Коробка на всю толщину стены и наличник с обеих сторон. Он не шире секции: у соседних
    // окон наличники встречаются встык.
    function surround(id,w,h,mat,{y=0,door=false}={}){
        const {span,top}=furnitureOpenings[id],half=span/2,side=half-w/2,parts=[],over=top-y-h;
        for(const s of[-1,1])parts.push(slab(side,top-y,.16,mat,s*(w/2+side/2),(y+top)/2,0,0));
        const head=Math.max(over,.008);parts.push(slab(w,head,.16,mat,0,top-head/2,0,0));
        for(const face of[-1,1]){
            const cap=over>.01?over+.03:.075;
            for(const s of[-1,1])parts.push(slab(side,h,.024,mat,s*(w/2+side/2),y+h/2,face*.092,.006));
            parts.push(slab(span,cap,.028,mat,0,y+h+cap/2,face*.094,.006),slab(span,.02,.042,mat,0,y+h+cap+.01,face*.101,.006));
            if(!door)parts.push(slab(span,.032,.094,mat,0,y-.012,face*.077,.008),slab(span-.06,.05,.016,mat,0,y-.053,face*.088,.005));
        }
        if(door){
            // Тёмный уплотнитель в притворе и порог.
            for(const s of[-1,1])parts.push(slab(.01,h,.018,gap,s*w/2,h/2,0,0));
            parts.push(slab(w,.01,.018,gap,0,h,0,0),slab(w,.012,.16,mat,0,.006,0,.004));
        }
        return fuse(parts,{fixed:true});
    }
    function hinges(xs,mat){
        const parts=[];
        for(const x of xs)for(const y of[.25,1.05,1.82])parts.push(rod(.008,.1,mat,x,y,.026,'y',8),slab(.03,.09,.004,mat,x+Math.sign(x)*.012,y,.023,0));
        return fuse(parts,{fixed:true});
    }
    const doorHandle=mesh=>{mesh.name='door-handle';return mesh;};
    const leafDepth=.045;
    // Ручка-шар на накладке с замочной скважиной, с обеих сторон створки.
    function knobs(x,mat){
        const grips=[],plates=[];
        for(const s of[-1,1]){
            const z=s*(leafDepth/2+.05),k=new THREE.Mesh(new THREE.SphereGeometry(.03,18,12),mat);
            k.position.set(x,1,z);grips.push(doorHandle(k));
            plates.push(slab(.046,.17,.008,mat,x,.965,s*(leafDepth/2+.004),.003),rod(.012,.04,mat,x,1,s*(leafDepth/2+.018),'z',10),
                rod(.005,.002,gap,x,.915,s*(leafDepth/2+.009),'z',8),slab(.005,.018,.002,gap,x,.906,s*(leafDepth/2+.009),0));
        }
        return {grips,plates};
    }
    // Скоба на двух стойках.
    function pulls(x,y,length,mat,z=0,depth=leafDepth){
        const grips=[],plates=[];
        for(const s of[-1,1]){
            const front=z+s*(depth/2+.045),grip=rod(.0125,length,mat,x,y,front);grips.push(doorHandle(grip));
            for(const t of[-1,1])plates.push(rod(.008,.045,mat,x,y+t*(length/2-.05),z+s*(depth/2+.0225),'z',8));
        }
        return {grips,plates};
    }
    // Филёнчатая створка: стойки и перекладины выступают, филёнки утоплены и со скосом.
    // rows — высоты филёнок снизу вверх в долях; glazed — верхний ряд со стеклом.
    function framedLeaf(mat,x,w,h,{rows=[.42,.58],cols=2,glazed=false,edge=.095}={}){
        const parts=[],panes=[],rail=.1,foot=.18,t=leafDepth;
        for(const s of[-1,1])parts.push(slab(edge,h,t,mat,x+s*(w-edge)/2,h/2));
        const inner=w-2*edge,free=h-foot-rail*rows.length;
        parts.push(slab(inner,foot,t,mat,x,foot/2));
        let y=foot;
        rows.forEach((share,r)=>{
            const height=free*share,mid=y+height/2;
            if(glazed&&r===rows.length-1){
                panes.push(box(inner,height,.01,glass,x,mid,0));
                parts.push(slab(.022,height,.034,mat,x,mid),slab(inner,.022,.034,mat,x,mid));
                for(const s of[-1,1])parts.push(slab(.006,height,.026,gap,x+s*(inner/2-.003),mid,0,0),slab(inner,.006,.026,gap,x,mid+s*(height/2-.003),0,0));
            }else{
                const mullion=.08,pw=(inner-mullion*(cols-1))/cols;
                parts.push(slab(inner,height,.016,mat,x,mid,0,0));
                for(let c=0;c<cols;c++){
                    const px=x-inner/2+pw/2+c*(pw+mullion);
                    parts.push(slab(pw-.03,height-.03,.034,mat,px,mid,0,.013));
                    if(c)parts.push(slab(mullion,height,t,mat,px-(pw+mullion)/2,mid));
                }
            }
            parts.push(slab(inner,rail,t,mat,x,y+height+rail/2));y+=height+rail;
        });
        return {parts,panes};
    }
    // Рама со стеклом для французских, раздвижных и стеклянных дверей.
    function glazedLeaf(mat,x,w,h,{edge=.08,foot=.16,bars=0,middle=false}={}){
        const parts=[],t=leafDepth,inner=w-2*edge,height=h-edge-foot,mid=foot+height/2;
        for(const s of[-1,1])parts.push(slab(edge,h,t,mat,x+s*(w-edge)/2,h/2),slab(.006,height,.026,gap,x+s*(inner/2-.003),mid,0,0),
            slab(inner,.006,.026,gap,x,mid+s*(height/2-.003),0,0));
        parts.push(slab(inner,edge,t,mat,x,h-edge/2),slab(inner,foot,t,mat,x,foot/2));
        for(let i=1;i<=bars;i++)parts.push(slab(inner,.022,.034,mat,x,foot+i*height/(bars+1)));
        if(middle)parts.push(slab(.022,height,.034,mat,x,mid));
        return {parts,panes:[box(inner,height,.01,glass,x,mid,0)]};
    }
    function assemble(id,frame,leaves,{w,h=2.05,hinge=null}){
        const g=new THREE.Group();
        for(const {x=0,parts,panes=[],grips,plates} of leaves)g.add(...fuse([...parts,...plates],{x}),...panes,...grips);
        g.add(...surround(id,w,h,frame,{door:true}));
        if(hinge)g.add(...hinges(leaves.length>1?[-w/2,w/2]:[-w/2],hinge));
        return g;
    }
    const slit=.006;   // зазор между створкой и коробкой
    function panelDoor(id,mat,frame,{rows,glazed=false,handle=brass}={}){
        return assemble(id,frame,[{...framedLeaf(mat,0,.8-2*slit,2.05-slit,{rows,glazed}),...knobs(.304,handle)}],{w:.8,hinge:handle});
    }
    function flushDoor(id,mat,frame){
        return assemble(id,frame,[{parts:[slab(.8-2*slit,2.05-slit,leafDepth,mat,0,(2.05-slit)/2)],...pulls(.288,1.05,1,iron)}],{w:.8,hinge:iron});
    }
    function doubleDoor(id,mat,frame){
        return assemble(id,frame,[-1,1].map(s=>({x:s*.45,...framedLeaf(mat,s*.45,.9-slit,2.05-slit),...knobs(s*.1,brass)})),{w:1.8,hinge:brass});
    }
    function glassPair(id,mat,handle,bars,swing){
        return assemble(id,mat,[-1,1].map(s=>({x:s*.45,...glazedLeaf(mat,s*.45,.9-slit,2.05-slit,{bars,middle:!!bars}),...pulls(s*.04,1,.3,handle)})),{w:1.8,hinge:swing?handle:null});
    }
    function glassDoor(id,mat){
        return assemble(id,mat,[{...glazedLeaf(mat,0,.8-2*slit,2.05-slit,{edge:.07,foot:.11}),...pulls(.31,1.05,.9,steel)}],{w:.8,hinge:steel});
    }
    // Амбарная дверь висит на рельсе снаружи стены и ездит вдоль неё.
    function barnDoor(id,mat,frame){
        const parts=[],w=.92,h=2.09,z=.14,t=.036;
        for(let i=0;i<6;i++)parts.push(slab(w/6-.002,h,t,mat,-w/2+w/12+i*w/6,h/2,z,.006));
        for(const y of[.14,h/2,h-.14])parts.push(slab(w,.13,.018,mat,0,y,z+t/2+.009));
        for(const s of[-1,1]){
            const from=s<0?.205:h/2+.065,run=h/2-.27,brace=slab(.11,Math.hypot(w-.13,run)-.06,.016,mat,0,from+run/2,z+t/2+.008);
            brace.rotation.z=s*Math.atan2(w-.13,run);parts.push(brace);
        }
        const {grips,plates}=pulls(-.3,1.05,.3,iron,z,t+.036);
        // Ручка изнутри утоплена в проём: ближе к середине до неё достаёт и ребёнок.
        for(const m of [grips[0],plates[0],plates[1]])m.position.x=-.24;
        for(const x of[-.28,.28])plates.push(slab(.045,.36,.008,iron,x,h-.05,z+t/2+.022,.002),rod(.042,.02,iron,x,h+.105,z,'z',18));
        const g=assemble(id,frame,[{parts,grips,plates}],{w:.8});
        const track=[slab(1.86,.045,.012,iron,.43,h+.04,z,.002)];
        for(const x of[-.42,.14,.7,1.26])track.push(rod(.01,.07,iron,x,h+.04,z-.04,'z',8));
        g.add(...fuse(track,{fixed:true}));return g;
    }
    // Стекло окна: вечером home-windows.js зажигает за ним свет.
    function pane(mesh){mesh.userData.pane=true;return mesh;}
    function sash(mat,w,h,y,f,cols,rows,meeting=true){
        const parts=[],inner=w-2*f,height=h-2*f,mid=y+h/2;
        for(const s of[-1,1])parts.push(slab(f,h,.07,mat,s*(w-f)/2,mid),slab(inner,f,.07,mat,0,mid+s*(h-f)/2),
            slab(.006,height,.03,gap,s*(inner/2-.003),mid,0,0),slab(inner,.006,.03,gap,0,mid+s*(height/2-.003),0,0));
        if(meeting)parts.push(slab(inner,.045,.06,mat,0,mid));
        for(let i=1;i<cols;i++)parts.push(slab(cols===2&&!meeting?f:.022,height,cols===2&&!meeting?.07:.034,mat,-inner/2+i*inner/cols,mid));
        for(let j=1;j<rows;j++)if(!meeting||j*2!==rows)parts.push(slab(inner,.022,.032,mat,0,y+f+j*height/rows));
        // Поворотная ручка на раме.
        for(const s of[-1,1])parts.push(slab(.022,.05,.008,steel,(cols===2&&!meeting?0:w/2-f/2),mid-.1,s*.039,.002),slab(.014,.1,.012,steel,(cols===2&&!meeting?0:w/2-f/2),mid-.14,s*.052,.004));
        return parts;
    }
    function windowClassic(id,frame,{w=.8,h=1.3,y=.85,cols=2,rows=6,shutters=null,arch=false,meeting=true,trim=frame}={}){
        const g=new THREE.Group(),f=.05,parts=sash(frame,w,h,y,f,cols,rows,meeting);
        g.add(pane(box(w-2*f,h-2*f,.008,glass,0,y+h/2,0)));
        if(arch){
            // Полукруг вырезан в сплошной доске, она же закрывает углы над аркой.
            const r=w/2-f,top=y+h,board=new THREE.Shape();
            board.moveTo(-w/2,0);board.lineTo(-r,0);board.absarc(0,0,r,Math.PI,0,true);board.lineTo(w/2,0);board.lineTo(w/2,w/2);board.lineTo(-w/2,w/2);
            const panel=new THREE.Mesh(new THREE.ExtrudeGeometry(board,{depth:.07,bevelEnabled:false,curveSegments:24}),frame);panel.position.set(0,top,-.035);parts.push(panel);
            for(const s of[-1,1]){const bead=new THREE.Mesh(new THREE.TorusGeometry(r+.012,.009,6,28,Math.PI),frame);bead.position.set(0,top,s*.036);parts.push(bead);}
            for(const a of[Math.PI/3,Math.PI*2/3]){const ray=slab(.022,r,.032,frame,Math.cos(a)*r/2,top+Math.sin(a)*r/2);ray.rotation.z=a-Math.PI/2;parts.push(ray);}
            const fan=pane(new THREE.Mesh(new THREE.CircleGeometry(r,32,0,Math.PI),glass));fan.position.set(0,top,0);g.add(fan);
        }
        g.add(...fuse(parts));
        if(shutters){
            const leaves=[],sw=.4,mid=y+h/2;
            for(const s of[-1,1]){
                const x=s*(.5+sw/2+.004),z=.103;
                for(const t of[-1,1])leaves.push(slab(.05,h,.032,shutters,x+t*(sw-.05)/2,mid,z),slab(sw-.1,.07,.03,shutters,x,mid+t*(h-.07)/2,z),
                    rod(.007,.08,iron,s*.504,mid+t*(h/2-.18),z+.018,'y',8));
                leaves.push(slab(sw-.1,.06,.03,shutters,x,mid,z));
                for(const t of[-1,1])for(let k=0,n=8,span=h/2-.1;k<n;k++){
                    const slat=slab(sw-.1,span/n*1.35,.007,shutters,x,mid+t*(.03+span*(k+.5)/n),z,0);slat.rotation.x=-.55;leaves.push(slat);
                }
            }
            g.add(...fuse(leaves));
        }
        g.add(...surround(id,w,h+(arch?w/2:0),trim,{y}));return g;
    }
    // Шторы: складки собраны на кольцах, у бархата прихвачены лентой к краю окна.
    // Кронштейны держат карниз перед подоконником, ткань сквозь него не проходит.
    function buildCurtain(id){
        const [color,rough,opacity]=curtainColors[id],g=new THREE.Group(),w=1.5,h=2.3,panel=.5,reach=.105,drop=h-.075;
        const tied=id==='curtain_red'||id==='curtain_green',folds=tied?6:5;
        const cloth=new THREE.MeshStandardMaterial({color,roughness:rough,side:THREE.DoubleSide,transparent:opacity<1,opacity,depthWrite:opacity===1});
        if(!tied&&opacity===1){
            const weave=texLoader.load('furniture/tex/hessian_380_nor_gl.jpg');weave.wrapS=weave.wrapT=THREE.RepeatWrapping;weave.repeat.set(1.5,6);
            cloth.normalMap=weave;cloth.normalScale.set(.45,.45);
        }
        const smooth=t=>t*t*(3-2*t),hardware=[],bands=[];
        for(const s of[-1,1]){
            const geo=new THREE.PlaneGeometry(panel,drop,folds*8,tied?18:6),at=geo.attributes.position;
            for(let i=0;i<at.count;i++){
                const u=(at.getX(i)/panel+.5),v=at.getY(i)/drop+.5,y=v*drop,outer=s<0?u:1-u;
                // У ленты полотно сужается к внешнему краю, ниже снова расходится.
                const near=tied?(y>.95?smooth(Math.min(1,(y-.95)/1.05)):smooth(Math.min(1,(.95-y)/.7))*.55):1;
                const wide=.3+.7*near,loose=1-.45*v,phase=u*folds*Math.PI*2+Math.sin(u*9+s)*.5*loose;
                at.setXYZ(i,s*(w/2-outer*panel*wide),y,reach+(.02+.012*loose)*(tied?.55+.45*near:1)*Math.sin(phase));
            }
            geo.computeVertexNormals();
            g.add(new THREE.Mesh(geo,cloth));
            if(tied)bands.push(slab(panel*.3+.03,.05,.075,cloth,s*(w/2-panel*.15),.95,reach,.012));
            for(let i=0;i<folds+1;i++){
                const ring=new THREE.Mesh(new THREE.TorusGeometry(.021,.003,5,12),brass);
                ring.rotation.y=Math.PI/2;ring.position.set(s*(w/2-i*panel/folds),h-.052,reach);hardware.push(ring);
            }
            const tip=new THREE.Mesh(new THREE.SphereGeometry(.026,12,9),brass);tip.position.set(s*(w/2+.075),h-.045,reach);
            hardware.push(tip,slab(.035,.07,.006,brass,s*(w/2+.03),h-.045,.003,.002),rod(.007,reach,brass,s*(w/2+.03),h-.045,reach/2,'z',8));
        }
        hardware.push(rod(.013,w+.12,brass,0,h-.045,reach,'x'));
        g.add(...fuse(bands),...fuse(hardware));return g;
    }
    // Two draws per porch regardless of its length. Keep the finish and the
    // box geometry shared, but each copy owns its tread transforms.
    const porchWidth=1.2,maxSteps=24,block=new THREE.BoxGeometry(1,1,1);
    const stepMatrix=new THREE.Matrix4();
    function buildSteps(id){
        const g=new THREE.Group(),kind=stepMaterials[id];
        const mat=kind==='oak'?wood('oak_veneer_01',[1,1]):paint(kind,.9);
        const edge=kind==='oak'?mat:paint(id==='steps_stone'?0xbdb6aa:0xb76845,.86);
        g.add(new THREE.InstancedMesh(block,mat,maxSteps),new THREE.InstancedMesh(block,edge,maxSteps));
        shapeSteps(g,{treads:4,run:1.2,rise:.72,y:0});
        return g;
    }
    function shapeSteps(group,item){
        const [blocks,caps]=group.children,{treads:n,run,rise,y,bottoms}=item,d=run/n;
        for(let i=0;i<n;i++){
            const top=(i+1)*rise/n,z=(i+.5)*d-run/2;
            const thickness=Math.min(.036,rise/n*.32),base=(bottoms?.[i]??y)-y;
            const h=Math.max(.01,top-base-thickness);
            stepMatrix.makeScale(porchWidth-.024,h,d).setPosition(0,base+h/2,z);
            blocks.setMatrixAt(i,stepMatrix);
            stepMatrix.makeScale(porchWidth,thickness,d).setPosition(0,top-thickness/2,z);
            caps.setMatrixAt(i,stepMatrix);
        }
        for(const mesh of [blocks,caps]){
            mesh.count=n;mesh.instanceMatrix.needsUpdate=true;
            mesh.computeBoundingBox();mesh.computeBoundingSphere();
        }
    }

    // Size the indoor flight from the actual room height. Keep the same
    // 13 treads and 3.2 m footprint for a regular 2.6 m room.
    const stairWidth=.95,stairDepth=3.2/13;
    const indoorCount=h=>Math.ceil(h/.2-1e-7);
    // Крутая лестница для маленькой комнаты (22.12.2026): те же ступени, но короче, влезает в 3 клетки.
    const steepRun=2.8;
    const stairRun=(h,steep)=>steep?Math.min(steepRun,indoorCount(h)*stairDepth):indoorCount(h)*stairDepth;
    // Лестницы и перила (31.12.2026). Детали одного материала склеены в один предмет: раньше перила
    // рисовались 11 кусочками на метр, лестница — 45. Рисунок дерева идёт вдоль доски и не растягивается.
    const alongU=new Set();
    function joinery(){
        const bins=new Map(),spin=new THREE.Matrix4(),axes=['x','y','z'];let piece=0;
        function add(mat,geo,x=0,y=0,z=0,lean=0){
            geo.computeBoundingBox();
            const size=geo.boundingBox.getSize(new THREE.Vector3()).toArray(),p=geo.attributes.position.array,n=geo.attributes.normal.array,uv=geo.attributes.uv.array;
            const long=size.indexOf(Math.max(...size)),shift=(piece++*.37)%1;
            for(let i=0;i<uv.length/2;i++){
                const v=[0,1,2].map(k=>Math.abs(n[i*3+k])),face=v.indexOf(Math.max(...v));
                const rest=[0,1,2].filter(k=>k!==face),g=rest.includes(long)?long:rest[0],c=rest.find(k=>k!==g);
                const grain=p[i*3+g]+shift,cross=p[i*3+c]+shift*1.7;
                uv[i*2]=alongU.has(mat)?grain:cross;uv[i*2+1]=alongU.has(mat)?cross:grain;
            }
            geo.applyMatrix4(spin.makeRotationX(lean).setPosition(x,y,z));
            if(!bins.has(mat))bins.set(mat,[]);
            bins.get(mat).push(geo);
        }
        const board=(mat,w,h,d,x,y,z)=>add(mat,new THREE.BoxGeometry(w,h,d),x,y,z);
        // круглый поручень или прут вдоль z с наклоном
        const rod=(mat,r,len,x,y,z,lean=0,sides=10)=>add(mat,new THREE.CylinderGeometry(r,r,len,sides).rotateX(Math.PI/2),x,y,z,lean);
        // доска толщиной t по точкам [z,y]
        function cut(mat,points,t,x){
            const shape=new THREE.Shape(points.map(([z,y])=>new THREE.Vector2(z,y)));
            add(mat,new THREE.ExtrudeGeometry(shape,{depth:t,bevelEnabled:false}).rotateY(-Math.PI/2),x+t/2);
        }
        function finish(){
            const g=new THREE.Group();
            for(const [mat,list] of bins){
                const out={position:[],normal:[],uv:[]},index=[];let base=0;
                for(const geo of list){
                    for(const k in out)for(const v of geo.attributes[k].array)out[k].push(v);
                    const count=geo.attributes.position.count,ix=geo.index?.array||Array.from({length:count},(_,i)=>i);
                    for(const i of ix)index.push(i+base);
                    base+=count;geo.dispose();
                }
                const merged=new THREE.BufferGeometry();
                for(const [k,n] of [['position',3],['normal',3],['uv',2]])merged.setAttribute(k,new THREE.Float32BufferAttribute(out[k],n));
                merged.setIndex(index);g.add(new THREE.Mesh(merged,mat));
            }
            return g;
        }
        return {board,rod,cut,finish};
    }
    function railWood(){const m=wood('dark_wood',[1,1]);alongU.add(m);return m;}
    const blackSteel=()=>new THREE.MeshStandardMaterial({color:0x2f3437,metalness:.35,roughness:.5});
    // Наклонная доска под маршем: снизу срезана по полу, сверху — по полу второго этажа.
    function slopeCut(k,low,high,z0,z1,h){
        let poly=[[z0,k*z0+low],[z1,k*z1+low],[z1,k*z1+high],[z0,k*z0+high]];
        for(const [limit,sign] of [[0,1],[h,-1]]){
            const next=[],over=p=>(p[1]-limit)*sign;
            poly.forEach((a,i)=>{
                const b=poly[(i+1)%poly.length],p=over(a),q=over(b);
                if(p>=0)next.push(a);
                if(p*q<0){const t=p/(p-q);next.push([a[0]+(b[0]-a[0])*t,limit]);}
            });
            poly=next;
        }
        return poly;
    }
    function buildStair(id,h=wallHeight,steep=false){
        const n=indoorCount(h),run=stairRun(h,steep),w=stairWidth,d=run/n,rise=h/n,k=h/run;
        const j=joinery(),lean=-Math.atan2(h,run),side=w/2+.025,end=run/2-.03;
        const hand=h/2+rise/2+.9;            // высота поручня над серединой марша (рука в actors.js)
        const rail=(mat,r)=>{for(const s of [-1,1])j.rod(mat,r,Math.hypot(h,run)*(2*end/run),s*side,hand,0,lean);};
        if(id==='stair_open'){
            const steel=blackSteel(),oak=wood('oak_veneer_01',[1,1]);
            j.cut(steel,slopeCut(k,h/2-.3,h/2-.05,-run/2,run/2,h),.13,0);
            for(let i=0;i<n;i++){
                const y=(i+1)*rise,z=-run/2+d*(i+.5);
                j.board(oak,w,.06,d+.03,0,y-.03,z);
                j.board(steel,.12,.12,.12,0,y-.12,z);
                if(i%4===0||i===n-1)for(const s of [-1,1])j.board(steel,.03,k*z+hand-y+.05,.03,s*side,(y+k*z+hand-.05)/2,z);
            }
            // три прута вместо пустоты под поручнем
            for(const s of [-1,1])for(const down of [.2,.4,.6])j.rod(steel,.008,Math.hypot(h,run)*(n-1)/n,s*side,hand-down,0,lean,6);
            rail(oak,.028);
        }else{
            const white=id==='stair_white',tread=white?paint(0xf1eee6,.5):wood('oak_veneer_01',[1,1]),trim=white?paint(0xf7f5ef,.5):railWood();
            for(let i=0;i<n;i++){
                const top=(i+1)*rise,z=-run/2+i*d;
                j.board(tread,w,.04,d+.03,0,top-.02,z+d/2-.015);
                j.board(trim,w,rise-.04,.02,0,top-.04-(rise-.04)/2,z+.01);
            }
            for(const s of [-1,1]){
                j.cut(trim,slopeCut(k,h/2-.12,h/2+rise+.03,-run/2-.012,run/2,h),.05,s*side);
                for(let i=0;i<n;i++){
                    const z=-run/2+d*(i+.5),foot=Math.min(h,k*z+h/2+rise+.03),top=k*z+hand;
                    if(i&&i<n-1)j.board(trim,.024,top-foot+.02,.024,s*side,(top+foot)/2,z);
                }
                // столбики в начале и в конце: поручень больше не обрывается в воздухе
                for(const [z,foot] of [[-end,0],[end,h-.2]]){
                    const top=k*z+hand+.07;
                    j.board(trim,.06,top-foot,.06,s*side,(top+foot)/2,z);
                    j.board(trim,.076,.022,.076,s*side,top+.011,z);
                }
            }
            rail(trim,.028);
        }
        const g=j.finish();g.userData.height=h;g.userData.run=run;
        return g;
    }
    // One metre of railing. The posts stand exactly on the joints, so two neighbouring
    // metres share one post instead of showing a double one.
    function buildRailing(id){
        const j=joinery(),steel=id==='railing_metal',mat=steel?blackSteel():id==='railing_white'?paint(0xf3f1ea,.5):railWood(),h=.95,l=1,p=steel?.04:.07;
        for(const s of [-1,1]){j.board(mat,p,h-.02,p,s*l/2,(h-.02)/2,0);j.board(mat,p+.016,.02,p+.016,s*l/2,h-.01,0);}
        j.board(mat,l-p,steel?.03:.045,steel?.05:.075,0,h-.05,0);j.board(mat,l-p,steel?.02:.04,steel?.03:.05,0,.1,0);
        const count=steel?9:8,b=steel?.014:.026;
        for(let i=1;i<count;i++)j.board(mat,b,h-.16,b,-l/2+i*l/count,(h-.06+.1)/2,0);
        return j.finish();
    }
    function buildParking(){
        const g=new THREE.Group(),w=2.6,l=5;
        // Асфальт и разметка нарезаны на полоски, чтобы лечь по неровной земле (drape).
        const strip=(w,h,l,m,x,y,z)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,l,Math.ceil(w/.25),1,Math.ceil(l/.25)),m);o.position.set(x,y,z);g.add(o);};
        strip(w,.3,l,paint(0x3d3f42,.95),0,-.06,0);
        const line=paint(0xf2f0e8,.6);for(const s of[-1,1])strip(.08,.02,l,line,s*(w/2-.08),.09,0);strip(w,.02,.08,line,0,.09,-l/2+.08);
        const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
        x.fillStyle='#2d5fa8';x.fillRect(0,0,128,128);x.fillStyle='#fff';x.font='bold 100px system-ui';x.textAlign='center';x.textBaseline='middle';x.fillText('P',64,70);
        const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
        const post=new THREE.Mesh(new THREE.CylinderGeometry(.03,.03,2,10),metal(0x9a9ea3));post.position.set(w/2-.15,1,-l/2+.15);g.add(post);
        const sign=new THREE.Mesh(new THREE.BoxGeometry(.45,.45,.02),[paint(0x2d5fa8),paint(0x2d5fa8),paint(0x2d5fa8),paint(0x2d5fa8),new THREE.MeshStandardMaterial({map:tex,roughness:.5}),new THREE.MeshStandardMaterial({map:tex,roughness:.5})]);
        sign.position.set(w/2-.15,1.85,-l/2+.15);g.add(sign);
        return g;
    }
    function buildOpening(id){
        const white=paint(0xf5f3ee,.35),graphite=()=>paint(0x3a3d40,.4);
        const oak=()=>wood('oak_veneer_01',[1,1]),across=name=>{const m=wood(name,[1,1]);sideways.add(m);return m;};
        const dark=()=>across('dark_wood'),walnut=()=>across('american_walnut_veneer');
        const six=[.36,.42,.22];
        return {
            door_oak_panel:()=>panelDoor(id,oak(),white),door_walnut_glass:()=>panelDoor(id,walnut(),walnut(),{glazed:true}),
            door_white_panel:()=>panelDoor(id,paint(0xfbf8f1,.3),white,{handle:steel}),door_green_front:()=>panelDoor(id,paint(0x3f5f4a,.5),white,{rows:six}),
            door_red_front:()=>panelDoor(id,paint(0x8e2f2a,.45),white,{rows:six}),door_blue_cottage:()=>panelDoor(id,paint(0x4f6f8f,.5),white,{glazed:true}),
            door_flush_oak:()=>flushDoor(id,oak(),white),door_flush_anthracite:()=>flushDoor(id,graphite(),white),
            door_barn:()=>barnDoor(id,dark(),white),door_double_oak:()=>doubleDoor(id,oak(),white),door_glass_modern:()=>glassDoor(id,graphite()),
            door_french:()=>glassPair(id,white,brass,4,true),door_sliding_glass:()=>glassPair(id,graphite(),steel,0,false),
            win_classic_white:()=>windowClassic(id,white),win_classic_oak:()=>windowClassic(id,oak(),{rows:4}),
            win_shutters_blue:()=>windowClassic(id,white,{shutters:paint(0x6f8fa8,.5)}),win_shutters_green:()=>windowClassic(id,white,{shutters:paint(0x5d7a4e,.5)}),
            win_arched:()=>windowClassic(id,white,{arch:true,h:1}),win_picture:()=>windowClassic(id,graphite(),{w:1.8,h:1.6,y:.55,rows:1,meeting:false,trim:white}),
            win_dark_wood:()=>windowClassic(id,dark(),{cols:3,rows:4,w:1.8}),win_wide_white:()=>windowClassic(id,white,{w:1.8,cols:4,rows:4}),
            win_tall_white:()=>windowClassic(id,white,{y:.3,h:1.95,rows:8}),win_small_oak:()=>windowClassic(id,oak(),{y:1.3,h:.7,cols:1,rows:1,meeting:false}),
            win_dark_cross:()=>windowClassic(id,graphite(),{rows:2}),
        }[id]();
    }
    // Готовая модель из файла (furniture/<id>/<id>.glb, один файл с картинками внутри,
    // кэш на день) или null, если вещь собирается кодом (двери, окна, шторы, лестницы…).
    function modelUrl(id){
        if(furnitureOpenings[id]||curtainColors[id]||stepMaterials[id]||parkingIds.includes(id)||stairIds.includes(id)||
            railingIds.includes(id)||globalThis.furnitureBuilds?.[id])return null;
        return 'furniture/'+id+'/'+id+'.glb';
    }
    // Меню мебели заранее скачивает файлы вещей, которые видны на кнопках, по одному и
    // в фоне. Только байты в кэш браузера — в видеокарту ничего не идёт, память не растёт.
    // Когда ребёнок нажмёт кнопку, 3D-предмет в окне появится почти сразу.
    const fetched=new Set(),fetchQueue=[];let fetching=false;
    function prefetch(ids){
        fetchQueue.length=0;
        for(const id of ids){const url=modelUrl(id);if(url&&!fetched.has(url)&&!models.has(id))fetchQueue.push(url);}
        if(!fetching)nextFetch();
    }
    function nextFetch(){
        const url=fetchQueue.shift();if(!url){fetching=false;return;}
        fetching=true;fetched.add(url);
        fetch(url,{priority:'low'}).then(r=>r.arrayBuffer()).catch(()=>{}).then(()=>setTimeout(nextFetch,30));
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
            else obj=(await loader.loadAsync(modelUrl(id))).scene;
            const wrap=new THREE.Group();wrap.add(obj);
            // The stair's origin is the foot of the flight. Recentring on
            // the rails/stringers would lift the treads above their supports.
            if(!furnitureOpenings[id]&&!stairIds.includes(id)&&!stepMaterials[id]){
                const b=new THREE.Box3().setFromObject(obj),c=b.getCenter(new THREE.Vector3());
                obj.position.sub(c.setY(b.min.y));
            }
            // Стекло пропускает солнце: на полу светлое пятно от окна.
            wrap.traverse(o=>{if(o.isMesh){o.castShadow=o.material!==glass;o.receiveShadow=true;
                for(const m of [o.material].flat())globalThis.homeShine?.(m);}});   // хром и зеркала не чёрные
            const size=new THREE.Box3().setFromObject(wrap).getSize(new THREE.Vector3());
            if(railingIds.includes(id))size.set(1,.95,.08);   // общие столбики выступают за метр, место занимает ровно метр
            sizes.set(id,size);wrap.userData.size=size;
            yard?.lightUp(THREE,wrap,id);
            await yard?.fillPlanter(THREE,wrap,id,{load,mobile:typeof mobileGraphics==='function'&&mobileGraphics(),winter:!!globalThis.WorldWeather?.winter});
            return wrap;
        })();
        models.set(id,promise);
        promise.catch(()=>{if(models.get(id)===promise)models.delete(id);});
        return promise;
    }
    async function instance(id){const m=await load(id),c=m.clone(true);c.userData.size=m.userData.size;return c;}

    // ---------- placement rules ----------
    const snap=(v,step=.25)=>Math.round(v/step)*step;
    // Project the actual rotated rectangle onto both pairs of local axes.
    // A 45° turn can put just one corner through a wall, or beside its end.
    function footprint(item){
        const {x,z,size,rot=0}=item;
        return {x,z,c:Math.cos(rot),s:Math.sin(rot),w:size.x/2,d:size.z/2};
    }
    function overlaps(a,b,gap=.02){
        const dx=b.x-a.x,dz=b.z-a.z;
        const c=Math.abs(a.c*b.c+a.s*b.s),s=Math.abs(a.s*b.c-a.c*b.s);
        return Math.abs(dx*a.c-dz*a.s)<a.w+b.w*c+b.d*s-gap&&
            Math.abs(dx*a.s+dz*a.c)<a.d+b.d*c+b.w*s-gap&&
            Math.abs(dx*b.c-dz*b.s)<b.w+a.w*c+a.d*s-gap&&
            Math.abs(dx*b.s+dz*b.c)<b.d+a.d*c+a.w*s-gap;
    }
    function clearsWalls(item,walls=earth.walls.values()){
        const me=footprint(item);
        for(const w of walls){
            if(w.deck>=item.y+item.size.y||w.deck+(w.ceiling??wallHeight)<=item.y)continue;
            const b=wallBounds(w);
            if(overlaps(me,{x:b.x,z:b.z,w:b.width/2,d:b.depth/2,c:1,s:0},-.002))return false;
        }
        return true;
    }
    // 22.12.2026: вещь, которую подвинули в стену, встаёт к ней вплотную, а не краснеет.
    // Сдвигаем только поперёк стены и только на ту сторону, где вещь уже стоит.
    function pushOut(item){
        for(let pass=0;pass<3;pass++){
            let moved=false;
            const me=footprint(item);
            for(const w of earth.walls.values()){
                if(w.deck>=item.y+item.size.y||w.deck+(w.ceiling??wallHeight)<=item.y)continue;
                const b=wallBounds(w);
                if(!overlaps(me,{x:b.x,z:b.z,w:b.width/2,d:b.depth/2,c:1,s:0},-.002))continue;
                const along=w.axis==='x',c=Math.abs(me.c),n=Math.abs(me.s);
                const half=along?me.w*n+me.d*c:me.w*c+me.d*n;
                const gap=along?item.z-b.z:item.x-b.x,off=wallWidth/2+half+.01;
                if(off-Math.abs(gap)>half+.1)continue;
                const to=(Math.sign(gap)||1)*off;
                if(along)me.z=item.z=b.z+to;else me.x=item.x=b.x+to;
                moved=true;
            }
            if(!moved)return;
        }
    }
    // Wall hangings sit just outside the wall, sometimes over a different floor.
    // Keep their support separate from item.wall, which cuts a door/window opening.
    const hangHeight=item=>curtainColors[item.id] ? .02 : Math.max(.9,1.55-item.size.y/2);
    function hiddenByLevel(item,level=slice){
        if(!level)return false;
        if(item.wall)return item.wall.some(k=>level.walls.has(k));
        if(item.mount)return level.walls.has(item.mount);
        return level.hidden.has(earth.foundationAt(item.x,item.z));
    }
    function alignToWall(item){
        const wall=earth.walls.get(item.mount||item.wall[0]);
        if(!wall)return;
        // Windows include their sill height in the model itself.
        item.y=wall.deck+(item.mount?hangHeight(item):0);
        item.obj.position.y=item.y;
    }
    function nearestWall(x,z,limit,restoreAxis=null){
        let best=null,bestD=limit;
        for(const [key,w] of earth.walls){
            if(restoreAxis?w.axis!==restoreAxis:slice?.walls.has(key))continue;
            const b=wallBounds(w),along=w.axis==='x';
            const da=along?Math.max(0,Math.abs(x-b.x)-.5):Math.max(0,Math.abs(z-b.z)-.5);
            const dn=along?Math.abs(z-b.z):Math.abs(x-b.x);
            const d=Math.hypot(da,dn);if(d<bestD){bestD=d;best={key,w,b,side:along?Math.sign(z-b.z)||1:Math.sign(x-b.x)||1,dist:d};}
        }
        return best;
    }
    // Railings (17.12.2026: «перило попадает в стену»). A railing is one metre long,
    // like a wall section, so it goes on the edge between two cells, the same grid as
    // the walls: along the rim of a balcony, a landing or the opening of a staircase.
    // An edge that already has a wall (or another railing) is not offered.
    function railingOnEdge(item,px,pz){
        const ex=Math.round(px-.5)+.5,ez=Math.round(pz-.5)+.5,cx=Math.round(px),cz=Math.round(pz);
        // the nearer of the two edge lines through the finger's cell
        const alongX=Math.abs(pz-ez)<=Math.abs(px-ex);
        const x=alongX?cx:ex,z=alongX?ez:cz;
        const a=alongX?earth.foundationAt(x,z-.5):earth.foundationAt(x-.5,z);
        const b=alongX?earth.foundationAt(x,z+.5):earth.foundationAt(x+.5,z);
        const shown=c=>c&&!slice?.hidden.has(c);
        const deck=Math.max(shown(a)?a.deck:-Infinity,shown(b)?b.deck:-Infinity);
        item.x=x;item.z=z;item.rot=(alongX?0:Math.PI/2)+(item.flip?Math.PI:0);
        item.y=Number.isFinite(deck)?deck:floorAt(x,z);
        const key=alongX?wallKey(x,z+.5,'x'):wallKey(x+.5,z,'z'),wall=earth.walls.get(key);
        const blocked=wall&&wall.deck<item.y+item.size.y&&wall.deck+(wall.ceiling??wallHeight)>item.y;
        item.valid=Number.isFinite(deck)&&!blocked&&!placed.some(o=>o!==item&&(railingIds.includes(o.id)?
            Math.abs(o.x-x)<.01&&Math.abs(o.z-z)<.01&&Math.abs(o.y-item.y)<.5:
            occupied(item,o)));
    }
    const standing=o=>['free','wallBack'].includes(kindOf(o.id));
    // Furniture with a flat top that small things may stand on.
    const surfaceTypes=furnitureTypes.filter(t=>t.surface).map(t=>t.k);
    function surface(o){
        if(!standing(o)||stairIds.includes(o.id)||railingIds.includes(o.id)||!o.size)return false;
        const it=catalog.find(c=>c.id===o.id);
        return !!it&&surfaceTypes.includes(typeOf(it));
    }
    // Коврик лежит на полу и никому не мешает: мебель встаёт на него, он ложится под мебель.
    const flat=o=>o.id==='hall_doormat';
    // Лампа или телевизор стоят прямо на полу, а не на столе.
    const onFloor=o=>kindOf(o.id)==='tabletop'&&Math.abs(o.y-floorAt(o.x,o.z))<.05;
    // Вещь целиком на одном полу: край не висит за фундаментом и не утоплен в него.
    function levelFloor(item){
        if(parkingIds.includes(item.id)){
            // Только на улице и не на обрыве: машина должна заехать.
            const f=footprint(item);let low=Infinity,high=-Infinity;
            for(const a of [-1,0,1])for(const b of [-1,-.5,0,.5,1]){
                const x=item.x+a*f.w*f.c+b*f.d*f.s,z=item.z-a*f.w*f.s+b*f.d*f.c,y=floorAt(x,z);
                if(earth.foundationAt(x,z))return false;
                low=Math.min(low,y);high=Math.max(high,y);
            }
            return high-low<1.2;
        }
        const f=footprint(item),w=Math.max(0,f.w-.13),d=Math.max(0,f.d-.13),mid=earth.foundationAt(item.x,item.z);
        return [[w,d],[w,-d],[-w,d],[-w,-d]].every(([a,b])=>{
            const c=earth.foundationAt(item.x+a*f.c+b*f.s,item.z-a*f.s+b*f.c);
            return mid?!!c&&Math.abs(c.deck-mid.deck)<.05:!c||c.deck<item.y+.12;
        });
    }
    // Потолок: пол дома, у которого рядом стоят стены.
    function hasCeiling(item){
        const slab=earth.foundationAt(item.x,item.z);if(!slab)return false;
        for(const w of earth.walls.values())if(Math.abs(w.deck-slab.deck)<.01&&Math.hypot(w.x-item.x,w.z-item.z)<8)return true;
        return false;
    }
    // Место на стене занято другой вещью или шкафом, который её закроет.
    function wallTaken(item){
        const me=footprint(item),cloth=!!curtainColors[item.id];
        return placed.some(o=>{
            if(o===item||!o.size)return false;
            if(kindOf(o.id)==='wallHang')return o.y<item.y+item.size.y-.02&&item.y<o.y+o.size.y-.02&&overlaps(me,footprint(o),-.01);   // картина тоньше обычного допуска
            return !cloth&&standing(o)&&!railingIds.includes(o.id)&&o.y<item.y+item.size.y&&o.y+o.size.y>item.y+item.size.y/2&&overlaps(me,footprint(o),-.01);
        });
    }
    function occupied(a,b){
        if(a===b||!b.size||!standing(b)&&!stepMaterials[b.id]&&!onFloor(b))return false;
        if(flat(a)!==flat(b))return false;
        if(!overlaps(footprint(a),footprint(b)))return false;
        // The top tread meets a railing at exactly deck height. A railing
        // across the mouth of the flight still blocks the passage.
        const clearance=(stepMaterials[a.id]||stepMaterials[b.id]) ? .015 : 0;
        return b.y<a.y+a.size.y+clearance&&a.y<b.y+b.size.y+clearance;
    }
    function porchEdge(o){
        const dx=Math.round(Math.sin(o.rot)),dz=Math.round(Math.cos(o.rot)),r=(o.run||1.2)/2;
        // Pre-existing porches were always 1.2 m deep. Recover the fixed
        // connection to the house, not the obsolete centre of the model.
        return {x:snap(o.x+dx*r,.5),z:snap(o.z+dz*r,.5),dx,dz};
    }
    function porchSpace(plan,edge,ignore){
        if(placed.some(o=>o!==ignore&&occupied(plan,o)))return false;
        if(!clearsWalls(plan))return false;
        const key=wallKey(Math.round(edge.x),Math.round(edge.z),edge.dx?'z':'x');
        const wall=earth.walls.get(key);
        if(wall&&Math.abs(wall.deck-plan.y-plan.rise)<.01&&!wall.gate&&!(wallOpenings.get(key)?.bottom<.3))return false;
        return true;
    }
    // Solve from the fixed upper edge down. Extending the run moves the
    // bottom onto a different elevation, so measuring at the old foot is wrong.
    function porchPlan(item,edge,deck,depth,limit){
        const {x,z,dx,dz}=edge;
        let n=1,run,y,rise;
        for(;n<=maxSteps;n++){
            run=limit??n*depth;
            y=floorAt(x-dx*run,z-dz*run);
            rise=deck-y;
            if(rise<=.19*n+1e-7)break;
        }
        if(n>maxSteps||!Number.isFinite(rise)||rise<.055||rise>4.5)return null;
        const bottoms=[],d=run/n;
        let clear=true;
        for(let i=0;i<n;i++){
            const top=y+(i+1)*rise/n;
            let bottom=y;
            for(const offset of [.01,d-.01]){
                const u=run-i*d-offset;
                for(const side of [-.57,0,.57]){
                    const a=x-dx*u+dz*side,b=z-dz*u-dx*side;
                    const ground=floorAt(a,b);
                    if(!Number.isFinite(ground))return null;
                    if(ground>top-.005)clear=false;
                    if(globalThis.landOwns&&!landOwns(Math.round(a),Math.round(b)))clear=false;
                    if(earth.bedAt?.(a,b))clear=false;
                    bottom=Math.min(bottom,ground);
                }
            }
            bottoms.push(bottom-.065);
        }
        const plan={id:item.id,x:x-dx*run/2,z:z-dz*run/2,rot:Math.atan2(dx,dz),y,sy:rise,
            run,rise,treads:n,treadWidth:porchWidth,size:new THREE.Vector3(porchWidth,rise,run),bottoms};
        plan.valid=clear&&porchSpace(plan,edge,item);
        return plan;
    }
    function fitPorch(item,edge,deck,existing=false){
        let plan=porchPlan(item,edge,deck,.28);
        if(!plan?.valid){
            const short=porchPlan(item,edge,deck,.245);
            if(!plan||short?.valid)plan=short;
        }
        // On crowded old lots keep the original footprint instead of silently
        // stretching it into another room, or deleting a paid-for item.
        if(existing&&!plan?.valid){
            const run=item.run||1.2;
            plan=porchPlan(item,edge,deck,0,run);
            if(!plan)return false;
        }
        if(!plan)return false;
        Object.assign(item,plan);
        return true;
    }
    function refitPorch(item){
        const e=porchEdge(item);
        const slab=earth.foundationAt(e.x+e.dx*.5,e.z+e.dz*.5);
        if(slab&&fitPorch(item,e,slab.deck,true))return;
        // Orphaned legacy item: keep its original position and top.
        const rise=Math.min(4.5,Math.max(.08,item.sy||1)),run=item.run||1.2;
        Object.assign(item,{rise,run,treadWidth:porchWidth,treads:Math.ceil(rise/.19),
            size:new THREE.Vector3(porchWidth,rise,run),bottoms:null});
    }
    function arrangePorch(item,px,pz){
        let best=null;
        for(let cx=Math.round(px)-2;cx<=Math.round(px)+2;cx++)for(let cz=Math.round(pz)-2;cz<=Math.round(pz)+2;cz++){
            if(earth.foundationAt(cx,cz))continue;
            for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
                const f=earth.foundationAt(cx+dx,cz+dz);
                if(!f||slice?.hidden.has(f))continue;
                const x=cx+dx*.5,z=cz+dz*.5,d=Math.hypot(px-x,pz-z);
                if(d<=1.6&&(!best||d<best.d))best={x,z,dx,dz,d,deck:f.deck};
            }
        }
        item.reason=null;
        if(best&&fitPorch(item,best,best.deck)){
            if(!item.valid)item.reason='Звільни прохід до сходів';
            return;
        }
        item.reason=best?'Обери пологіший схил':'Торкнися краю фундаменту';
        item.x=snap(px);item.z=snap(pz);item.y=floorAt(item.x,item.z);item.valid=false;
        Object.assign(item,{treads:4,run:1.2,rise:.72,bottoms:null,size:new THREE.Vector3(porchWidth,.72,1.2)});
    }
    const indoorModels=new Map();
    function fitIndoor(item){
        const cell=earth.foundationAt(item.x,item.z);
        const h=cell?.ceiling??wallHeight,count=indoorCount(h);
        const old=item.obj.children[0];
        // у сохранённой крутой лестницы записана её длина (run)
        item.steep??=item.run>0&&item.run<count*stairDepth-.01;
        const run=stairRun(h,item.steep);
        if(old.userData.height===h&&old.userData.run===run&&item.rise===h&&item.run===run)return;
        if(old.userData.height!==h||old.userData.run!==run){
            const key=item.id+':'+h+':'+run;
            if(!indoorModels.has(key))indoorModels.set(key,buildStair(item.id,h,item.steep));
            const model=indoorModels.get(key).clone(true);
            model.traverse(o=>{if(o.isMesh){o.castShadow=item!==ghost;o.receiveShadow=true;}});
            item.obj.remove(old);
            item.obj.add(model);
            // Keep the model first even with an invalid-placement overlay.
            if(item.obj.children.length>1)item.obj.children.unshift(item.obj.children.pop());
            if(item===ghost)seeThrough(item.obj,true);   // примерка остаётся полупрозрачной
        }
        item.sy=h/wallHeight;
        item.treads=count;item.run=run;item.treadWidth=stairWidth;item.rise=h;
        item.size=new THREE.Vector3(stairWidth+.1,h+.95,item.run+.025);
    }
    // Лестница сама находит место в комнате (22.12.2026). Раньше в маленькой комнате она была красной
    // в любом месте и повороте. Порядок: как держит палец → чуть сдвинуть → повернуть → взять покороче.
    function seatStair(item){
        const {x,z,y}=item,turn=item.rot;
        const clear=()=>clearsWalls(item)&&!placed.some(o=>occupied(item,o));
        const spots=[[0,0]];
        for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++)if(i||j)spots.push([i*.25,j*.25]);
        spots.sort((a,b)=>Math.hypot(...a)-Math.hypot(...b));
        const home=earth.foundationAt(x,z);item.reason=item.room=null;
        // с пола не выталкиваем на улицу; на улице, как раньше, просто проверяем место
        for(const steep of [false,true])for(const quarter of home?[0,1]:[0]){
            item.steep=steep;item.rot=turn+quarter*Math.PI/2;fitIndoor(item);
            for(const [dx,dz] of home?spots:[[0,0]]){
                item.x=x+dx;item.z=z+dz;
                if(home&&(!earth.foundationAt(item.x,item.z)||Math.abs(floorAt(item.x,item.z)-y)>.01))continue;
                if(clear())return true;
            }
        }
        item.x=x;item.z=z;item.rot=turn;item.steep=false;fitIndoor(item);
        const room=home&&earth.snapRoom?.({x:home.x,z:home.z},{x:home.x,z:home.z});
        if(room){
            const w=Math.abs(room.b.x-room.a.x)+1,d=Math.abs(room.b.z-room.a.z)+1;
            if(Math.min(w,d)<2||Math.max(w,d)<3){item.reason='Для лестницы нужна комната хотя бы 2 × 3 м.';item.room={w,d};}
        }
        return false;
    }
    // Rotation that makes the model's front (+Z) point away from the wall, into the room.
    const faceAway=(axis,side)=>axis==='x'?(side>0?0:Math.PI):(side>0?Math.PI/2:-Math.PI/2);
    function arrange(item,px,pz){
        const kind=kindOf(item.id),size=item.size;
        item.wall=null;item.mount=null;item.px=px;item.pz=pz;
        if(kind==='opening'){
            const near=nearestWall(px,pz,1.2);if(!near){item.x=snap(px);item.z=snap(pz);item.y=floorAt(item.x,item.z);item.valid=false;return;}
            const {w,b}=near,span=furnitureOpenings[item.id].span,along=w.axis==='x';
            let keys=[wallKey(w.x,w.z,w.axis)],cx=b.x,cz=b.z;
            if(span===2){
                const t=along?px-b.x:pz-b.z,dir=t>=0?1:-1;
                const nx=w.x+(along?dir:0),nz=w.z+(along?0:dir);
                keys.push(wallKey(nx,nz,w.axis));if(along)cx+=dir*.5;else cz+=dir*.5;
            }
            item.x=cx;item.z=cz;item.y=w.deck;
            // Ставни висят на улице, даже если окно выбирают из комнаты.
            const floorOn=s=>!!earth.foundationAt(w.x-(along||s>0?0:1),w.z-(along&&s<0?1:0));
            const face=item.id.startsWith('win_shutters')&&floorOn(near.side)&&!floorOn(-near.side)?-near.side:near.side;
            item.rot=faceAway(w.axis,face)+(item.flip?Math.PI:0);item.wall=keys;
            item.valid=keys.every(k=>!earth.walls.get(k)?.gate&&!slice?.walls.has(k)&&Math.abs(earth.walls.get(k)?.deck-w.deck)<.01&&!placed.some(o=>o!==item&&o.wall?.includes(k)));
            return;
        }
        if(kind==='steps'){arrangePorch(item,px,pz);return;}
        if(railingIds.includes(item.id)){railingOnEdge(item,px,pz);return;}
        if(kind==='wallHang'){
            const near=nearestWall(px,pz,1.5);
            if(near){const {w,b,side}=near,along=w.axis==='x',off=wallWidth/2+size.z/2+.005;
                item.rot=faceAway(w.axis,side);
                item.x=along?snap(px):b.x+side*off;item.z=along?b.z+side*off:snap(pz);
                item.x=along?Math.min(b.x+.5,Math.max(b.x-.5,item.x)):item.x;item.z=along?item.z:Math.min(b.z+.5,Math.max(b.z-.5,item.z));
                item.y=w.deck+hangHeight(item);item.mount=near.key;
                if(curtainColors[item.id]){if(along)item.x=b.x;else item.z=b.z;}   // curtains hang from the floor, centred on the section
                item.valid=clearsWalls(item)&&!wallTaken(item);
                return;}
            item.x=snap(px);item.z=snap(pz);item.y=floorAt(item.x,item.z)+1.4;item.valid=false;return;
        }
        item.x=snap(px);item.z=snap(pz);const floor=floorAt(item.x,item.z);item.y=floor;
        if(kind==='wallBack'){
            const near=item.manual?null:nearestWall(px,pz,size.z/2+.5);   // ближе полуметра спинкой — прижимаем
            if(near){const {w,b,side}=near,along=w.axis==='x';item.rot=faceAway(w.axis,side);
                const off=wallWidth/2+size.z/2+.01;
                if(along)item.z=b.z+side*off;else item.x=b.x+side*off;
                item.y=floorAt(item.x,item.z);}
            else item.rot=item.userRot;
        }else item.rot=item.userRot;
        // Лестницу не выталкиваем: ей место в комнате ищет seatStair.
        if(kind!=='ceiling'&&!stairIds.includes(item.id)){pushOut(item);item.y=floorAt(item.x,item.z);}
        if(kind==='ceiling'){
            const slab=earth.foundationAt(item.x,item.z);item.y=(slab?.deck??floor)+(slab?.ceiling??wallHeight)-size.y-.02;
            pushOut(item);
        }
        if(kind==='tabletop'){
            // 19.12.2026 «мебель ставится в другую мебель»: a TV or a lamp stands only on a
            // table, a cupboard or a stove, never on a bed or a sofa (it used to hang on the
            // bed posts) and never inside one. Two small things do not share one spot.
            let top=item.y,under=null;
            for(const o of placed){if(o===item||!o.obj.visible||!surface(o))continue;
                const f=footprint(o),dx=item.x-o.x,dz=item.z-o.z;
                if(Math.abs(dx*f.c-dz*f.s)<f.w&&Math.abs(dx*f.s+dz*f.c)<f.d&&o.y+o.size.y>top){top=o.y+o.size.y;under=o;}}
            item.y=top;
            const me=footprint(item);
            item.valid=clearsWalls(item)&&!placed.some(o=>o!==item&&o!==under&&o.size&&o.obj?.visible!==false&&
                !flat(o)&&(standing(o)||kindOf(o.id)==='tabletop')&&o.y<item.y+item.size.y&&o.y+o.size.y>item.y+.01&&overlaps(me,footprint(o)));
            return;
        }
        // two ceiling lamps do not hang inside each other
        const lampClash=kind==='ceiling'&&placed.some(o=>o!==item&&o.size&&kindOf(o.id)==='ceiling'&&overlaps(footprint(item),footprint(o)));
        if(stairIds.includes(item.id)){item.valid=seatStair(item);return;}
        item.valid=!lampClash&&(kind==='ceiling'?hasCeiling(item):levelFloor(item))&&clearsWalls(item)&&!placed.some(o=>occupied(item,o));
    }
    // Парковка лежит на земле: каждая точка асфальта поднимается или опускается вместе с ней, столбик стоит прямо.
    function drape(item){
        const c=Math.cos(item.rot),s=Math.sin(item.rot),rise=(x,z)=>floorAt(item.x+x*c+z*s,item.z-x*s+z*c)-item.y;
        const pad=item.obj.children[0];
        for(const o of pad.children){
            const x=pad.position.x+o.position.x,z=pad.position.z+o.position.z;
            if(o.geometry.parameters?.depthSegments===undefined||o.geometry.parameters.depthSegments<2&&o.geometry.parameters.widthSegments<2){
                o.position.y=(o.userData.y??=o.position.y)+rise(x,z);continue;
            }
            if(!o.userData.flat){o.userData.flat=o.geometry.attributes.position.array.slice();const p=o.geometry.parameters;o.geometry=o.geometry.clone();o.geometry.parameters=p;}
            const at=o.geometry.attributes.position,flat=o.userData.flat;
            for(let i=0;i<at.count;i++)at.setY(i,flat[i*3+1]+rise(x+flat[i*3],z+flat[i*3+2]));
            at.needsUpdate=true;o.geometry.computeVertexNormals();o.geometry.computeBoundingSphere();o.geometry.computeBoundingBox();
        }
    }
    function pose(item){
        if(parkingIds.includes(item.id))drape(item);
        if(stairIds.includes(item.id))fitIndoor(item);
        if(stepMaterials[item.id])shapeSteps(item.obj.children[0],item);
        item.obj.position.set(item.x,item.y,item.z);item.obj.rotation.set(0,item.rot||0,0);item.obj.scale.y=1;
        item.obj.userData.yard=null;
        if(yard)settle(item);
    }
    // Двор (yard-ground.js): на склоне вещь ложится по земле, мелочь на столе наклоняется вместе с ним.
    // Меняется только показанная модель: в записи о вещи высота прежняя.
    const upright=new THREE.Vector3(0,1,0),lean=new THREE.Quaternion(),spin=new THREE.Quaternion();
    const inYard=o=>!o.wall&&!o.mount&&!!o.size&&['free','wallBack','tabletop'].includes(kindOf(o.id))&&
        !parkingIds.includes(o.id)&&!stairIds.includes(o.id)&&!railingIds.includes(o.id)&&o.id!=='car_lift'&&!earth.foundationAt(o.x,o.z);
    const feet=new Map();
    function footOf(item){
        if(!feet.has(item.id)){
            feet.set(item.id,yard.footOf(THREE,item.obj,item.size));
        }
        return feet.get(item.id);
    }
    function settle(item){
        if(!inYard(item))return;
        const {obj}=item;
        spin.setFromAxisAngle(upright,item.rot||0);
        if(kindOf(item.id)==='tabletop'&&!onFloor(item)){
            const table=[...placed,ghost,dragging?.item].find(o=>{
                if(!o||o===item||!o.obj?.userData.yard||!surface(o)||Math.abs(o.y+o.size.y-item.y)>.06)return false;
                const f=footprint(o),a=item.x-o.x,b=item.z-o.z;
                return Math.abs(a*f.c-b*f.s)<f.w&&Math.abs(a*f.s+b*f.c)<f.d;
            });
            if(!table)return;
            lean.copy(table.obj.userData.yard.lean);
            obj.position.set(item.x-table.x,item.y-table.y,item.z-table.z).applyQuaternion(lean).add(table.obj.position);
            obj.quaternion.multiplyQuaternions(lean,spin);
            return;
        }
        const at=yard.settle({...item,foot:footOf(item)},floorAt,globalThis.WorldWeather?.winter?.055:0);   // зимой вещь стоит на снегу
        if(!Number.isFinite(at.y)||Math.abs(at.mean-item.y)>1.2)return;   // стоит не на этой земле
        lean.setFromUnitVectors(upright,new THREE.Vector3().copy(at.normal));
        obj.position.y=at.y;obj.quaternion.multiplyQuaternions(lean,spin);
        obj.userData.yard={lean:lean.clone(),ground:new THREE.Vector3().copy(at.ground),mean:at.mean};
    }
    // Сначала то, что стоит на земле, потом мелочи на столах.
    function settleAll(area=null){
        if(!yard)return;
        const near=o=>!area||o.x>area.x0-2&&o.x<area.x1+2&&o.z>area.z0-2&&o.z<area.z1+2;
        const list=placed.filter(o=>o.obj&&o!==dragging?.item&&near(o)&&inYard(o));
        for(const small of [false,true])for(const o of list)if((kindOf(o.id)==='tabletop')===small)pose(o);
    }
    // Где под вещами двора не растёт трава. Следит walk.js: изменилось — трава перестраивается.
    let yardChange=null;
    function clearGrass(){
        const box=yard?.setGrass(placed.filter(o=>o.obj&&inYard(o)&&(kindOf(o.id)!=='tabletop'||onFloor(o))).map(o=>({x:o.x,z:o.z,rot:o.rot,size:o.size,foot:footOf(o)})));
        if(!box)return;
        const b=yardChange;
        yardChange=b?{x0:Math.min(b.x0,box.x0),x1:Math.max(b.x1,box.x1),z0:Math.min(b.z0,box.z0),z1:Math.max(b.z1,box.z1)}:box;
    }

    // ---------- мелочи на столе ----------
    // Телевизор, лампа, микроволновка стоят на вещи: двигаем, крутим или продаём стол — они с ним.
    function ridersOf(item){
        if(!item?.size||!surface(item))return [];
        const f=footprint(item),top=item.y+item.size.y;
        return placed.filter(o=>o!==item&&o.size&&kindOf(o.id)==='tabletop'&&Math.abs(o.y-top)<.06).map(o=>{
            const dx=o.x-item.x,dz=o.z-item.z;
            return {o,was:record(o),x:dx*f.c-dz*f.s,z:dx*f.s+dz*f.c,turn:(o.rot||0)-(item.rot||0)};
        }).filter(r=>Math.abs(r.x)<f.w&&Math.abs(r.z)<f.d);
    }
    function carry(item,riders){
        if(!riders?.length)return;
        const c=Math.cos(item.rot),s=Math.sin(item.rot);
        for(const r of riders){
            const o=r.o;
            o.x=item.x+r.x*c+r.z*s;o.z=item.z-r.x*s+r.z*c;o.y=item.y+item.size.y;
            o.rot=o.userRot=item.rot+r.turn;o.px=o.x;o.pz=o.z;pose(o);
        }
    }
    function putBack(riders){for(const r of riders||[]){Object.assign(r.o,r.was);pose(r.o);}}

    // ---------- «Отменить» и «Повторить» для мебели ----------
    // Записи лежат в той же истории, что и стройка (earth.js), поэтому кнопка одна.
    // Запись — пары [было, стало]; null — вещи нет (куплена или продана).
    function record(o){
        const {id,x,y,z,rot,userRot,wall,mount,manual,flip,paid,gift,sy,run,steep,px,pz}=o;
        const keep={id,x,y,z,rot,userRot,wall:wall?[...wall]:null,mount,manual,flip,paid,gift,sy,run,steep,px,pz};
        if(stepMaterials[id])for(const k of ['rise','treads','treadWidth','size','bottoms'])keep[k]=o[k];
        return keep;
    }
    const same=(o,r)=>o.id===r.id&&Math.abs(o.x-r.x)<.01&&Math.abs(o.z-r.z)<.01&&Math.abs(o.y-r.y)<.3;
    const findRecord=r=>placed.find(o=>same(o,r));
    function remember(pairs,cost=0){
        pairs=pairs.filter(([a,b])=>!a||!b||!same(a,b)||a.rot!==b.rot||a.flip!==b.flip);
        if(!pairs.length||!earth.rememberParts)return;
        const ends=redo=>pairs.map(([a,b])=>redo?[a,b]:[b,a]);
        earth.rememberParts([{hook:redo=>replay(ends(redo))}],cost,'furniture',{
            stale:redo=>ends(redo).some(([from])=>from&&!findRecord(from)),
            reason:redo=>blockedReplay(ends(redo)),
        });
        globalThis.syncBuildBar?.();
    }
    function blockedReplay(ends){
        const moving=ends.map(([from])=>from&&findRecord(from)).filter(Boolean);
        const others=placed.filter(o=>!moving.includes(o));
        for(const [from,to] of ends){
            if(!to)continue;
            if(!mineAt(to))return foreign;
            if(to.wall){
                if(to.wall.some(k=>!earth.walls.has(k)||others.some(o=>o.wall?.includes(k))))return 'Там уже нет свободной стены.';
                continue;
            }
            if(to.mount||kindOf(to.id)==='tabletop'||kindOf(to.id)==='ceiling')continue;
            const size=(from&&findRecord(from))?.size||sizes.get(to.id);
            const me=size&&{...to,size};
            if(me&&(kindOf(to.id)!=='steps'&&!clearsWalls(me)||others.some(o=>occupied(me,o))))return 'Там уже стоит другая вещь.';
        }
        return null;
    }
    function replay(ends){
        cancelGhost();selected=null;bar.hidden=true;
        // Сначала находим все вещи: после сдвига одной другую можно перепутать.
        // Две одинаковые вещи на одном месте (бывало до 22.12) — это две вещи, а не одна.
        const taken=new Set(),mine=r=>{const o=placed.find(o=>!taken.has(o)&&same(o,r));taken.add(o);return o;};
        const work=ends.map(([from,to])=>({from,to,item:from&&mine(from)}));
        for(const {item} of work)if(item)closeWall(item);
        for(const {to,item} of work){
            if(item&&to){Object.assign(item,to);pose(item);if(item.wall)openWall(item);}
            else if(item){root.remove(item.obj);releaseSteps(item);placed=placed.filter(o=>o!==item);if(item.gift)globalThis.WalkGifts?.add(item.id);}
            else if(to)instance(to.id).then(obj=>{
                if(placed.filter(o=>same(o,to)).length>=ends.filter(([,t])=>t&&same(t,to)).length||to.gift&&!globalThis.WalkGifts?.take(to.id))return;
                const back={...to,obj,size:obj.userData.size};
                if(stepMaterials[to.id])refitPorch(back);
                pose(back);placed.push(back);root.add(obj);if(back.wall)openWall(back);save();clearHero([back]);
            });
        }
        save();clearHero(work.map(w=>w.to&&w.item));
    }

    // ---------- ghost and selection ----------
    // C3 (20.12.2026): вместо полоски слов внизу — круглые значки прямо над вещью, как в Симс.
    // Новая вещь: ⟳ повернуть, зелёная галочка «купить», красный крестик «не надо».
    // Купленная: ⟳ повернуть, ✥ переставить, копия, монетки «продать» и крестик «готово».
    // Подписи мелкие, понятно и без них. Значки едут за вещью, пока её тянут пальцем.
    const svg=d=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+d+'</svg>';
    const padIcons={
        rotate:svg('<path d="M19 12a7 7 0 1 1-2.05-4.95" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M20.5 3.5v5h-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'),
        place:svg('<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>'),
        close:svg('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>'),
        move:svg('<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>'),
        copy:svg('<rect x="8" y="8" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.3"/><path d="M5 15.5V6a2 2 0 0 1 2-2h8.5" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>'),
        lock:svg('<rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="currentColor"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2.4"/>')};
    const coinArt='../ui/toys/coins.webp';   // страница игры — walk/
    const padButton=(k,label,extra='')=>`<button type="button" data-f="${k}" aria-label="${label}" title="${label}"><i>${k==='remove'?`<img src="${coinArt}" alt="">`:padIcons[k]}${extra}</i><small>${label}</small></button>`;
    const bar=document.createElement('div');bar.id='furn-bar';bar.hidden=true;
    bar.innerHTML='<b id="furn-name"></b><div>'+padButton('rotate','Повернуть')+padButton('place','Купить','<em>'+padIcons.lock+'</em>')+padButton('move','Переставить')+padButton('copy','Копия')+padButton('remove','Продать','<s></s>')+padButton('close','Отказаться')+'</div>';
    document.body.append(bar);
    const css=document.createElement('style');css.textContent=`#furn-bar[hidden],#furn-bar [hidden]{display:none!important}
#furn-bar{position:fixed;left:50%;top:auto;bottom:max(12px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:30;display:flex;flex-direction:column-reverse;gap:3px;align-items:center;
  max-width:96vw;color:#24302a;font:600 11px var(--ui-font,system-ui,sans-serif);pointer-events:none;width:max-content}
#furn-bar.at-item{bottom:auto;transform:translate(-50%,-100%)}
#furn-bar>div{display:flex;gap:8px;justify-content:center;pointer-events:auto}
#furn-bar b{font:600 11px/1.2 var(--ui-font,system-ui);padding:2px 8px;border-radius:999px;background:#fbfaf5e6;box-shadow:0 1px 5px #0002;max-width:70vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#furn-bar b:empty{display:none}
#furn-bar #furn-name.needs-room{display:flex;align-items:center;gap:7px;padding:5px 10px;overflow:visible}#furn-name.needs-room b{padding:0;background:none;box-shadow:none;overflow:visible}
#furn-bar button{display:flex;flex-direction:column;align-items:center;gap:2px;border:0;background:none;padding:0;color:#24302a;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
#furn-bar button i{position:relative;display:grid;place-items:center;width:54px;height:54px;border-radius:50%;background:#fbfaf5;border:2px solid #fff;box-shadow:0 3px 10px #0004;color:#2f4a3a}
#furn-bar button svg{width:28px;height:28px}
#furn-bar button img{width:40px;height:40px;object-fit:contain}
#furn-bar button small{font:700 10px/1.1 var(--ui-font,system-ui);color:#24302a;background:#fbfaf5e6;padding:2px 6px;border-radius:999px;white-space:nowrap}
#furn-bar [data-f=place] i{background:#2f9a55;color:#fff;width:62px;height:62px}
#furn-bar [data-f=place] svg{width:34px;height:34px}
#furn-bar [data-f=close] i{background:#d9433a;color:#fff}
#furn-bar.pad-done [data-f=close] i{background:#2f9a55}
#furn-bar.at-below{bottom:auto;transform:translate(-50%,0)}
/* T3 №1/№8: значки уже стоят у вещи — текстовая плашка внизу не нужна и не лезет под них */
body:has(#furn-bar:not([hidden]):is(.at-item,.at-below)) #hint{display:none!important}
#furn-bar [data-f=place] em{display:none}
#furn-bar [data-f=place]:disabled i{background:#b7bdb4;color:#eef0ea}
#furn-bar [data-f=place].short:disabled em{display:grid;place-items:center;position:absolute;right:-6px;top:-6px;width:26px;height:26px;border-radius:50%;background:#d9433a;color:#fff;border:2px solid #fff}
#furn-bar [data-f=place].short:disabled em svg{width:14px;height:14px}
#furn-bar [data-f=remove] s{position:absolute;right:-4px;bottom:-2px;min-width:22px;height:22px;border-radius:11px;background:#2f9a55;color:#fff;border:2px solid #fff;font:800 11px/18px var(--ui-font,system-ui);text-decoration:none;padding:0 4px}
#furn-bar [data-f=remove] s:empty{display:none}
#furn-bar button:active i{transform:scale(.93)}
#furn-bar button:focus-visible i{outline:3px solid #2f9a55;outline-offset:2px}
@media(max-width:420px){#furn-bar>div{gap:6px}#furn-bar button i{width:50px;height:50px}#furn-bar [data-f=place] i{width:58px;height:58px}}
body:has(#build-bar:not([hidden])) #furn-bar:not(.at-item):not(.at-below){bottom:calc(max(8px,env(safe-area-inset-bottom)) + 54px)}
body:has(#furn-bar:not([hidden]):not(.at-item):not(.at-below)) #hint{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 120px)!important}
/* Пока вещь тянут, значки и кнопки камеры почти прозрачные: видно, куда ставишь */
body.furn-drag #furn-bar,body.furn-drag #build-camera{opacity:.18;pointer-events:none}
body.furn-drag #furn-bar>div{pointer-events:none}
body.furn-drag canvas{cursor:grabbing}
#furn-shelf{display:none!important}.garden-options button[data-furn-shop]::before{display:none}.garden-options button img{width:min(60px,13vw);height:min(60px,13vw);border-radius:8px;object-fit:cover}`;
    document.head.append(css);
    const nameEl=bar.querySelector('#furn-name'),btn=k=>bar.querySelector(`[data-f=${k}]`);
    const tintRed=new THREE.MeshBasicMaterial({color:0xff3b30,transparent:true,opacity:.35,depthWrite:false});
    let redShell=null;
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
        if(it?.market)return 0;   // уже куплено на городском рынке (market.js)
        if(it?.shop)return globalThis.WalkGifts?.has(id)?0:14;   // букет из цветочного: купленный ставится бесплатно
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
        for(const k of previewHole)wallOpenings.set(k,furnitureOpenings[(ghost||dragging?.item)?.id]);
        cottage.refreshWalls?.();
    }
    function refreshGhost(){
        if(!ghost?.obj)return;
        ghost.obj.visible=!hiddenByLevel(ghost);
        if(!ghost.obj.visible)ghost.valid=false;
        if(!mineAt(ghost))ghost.valid=false;   // не свой участок — вещь красная, «Поставить» не нажать
        const short=!ghost.from&&(earth.buildShort?earth.buildShort(priceOf(ghost.id))>0:priceOf(ghost.id)>earth.family.coins);
        pose(ghost);carry(ghost,ghost.riders);btn('place').disabled=!ghost.valid||short;
        // Не хватает монет — серая галочка с красным замком (видно без чтения).
        btn('place').classList?.toggle('short',!!short);
        if(stepMaterials[ghost.id]||stairIds.includes(ghost.id)){
            const note=ghost.valid?ghost.treads+' × '+Math.round(ghost.rise*100/ghost.treads)+' см · '+ghost.run.toFixed(2)+' м':(ghost.reason||'Звільни прохід до сходів');
            nameEl.textContent=note+(ghost.from?'':' · ₵ '+priceOf(ghost.id));
            // Комната мала: картинкой «2 × 2 → 2 × 3», читать не нужно
            if(!ghost.valid&&ghost.room&&ghost.reason&&globalThis.plotBadge){
                const v=plotBadge.view({...ghost.room,bad:true,reason:ghost.reason});
                nameEl.innerHTML=v.html;nameEl.setAttribute('aria-label',v.label);nameEl.classList.add('needs-room');
            }else{nameEl.classList?.remove('needs-room');nameEl.removeAttribute?.('aria-label');}
        }
        if(furnitureOpenings[ghost.id])holePreview(ghost.valid&&ghost.wall?[...ghost.wall]:[]);
        if(redShell){ghost.obj.remove(redShell);redShell=null;}
        if(!ghost.valid){const s=ghost.size;redShell=box(s.x+.04,s.y+.04,s.z+.04,tintRed,0,s.y/2,0);ghost.obj.add(redShell);}
    }
    function caption(k,label){const b=btn(k),t=b?.querySelector?.('small');if(!t)return;b.setAttribute?.('aria-label',label);b.title=label;t.textContent=label;}
    function showBar(mode,label){
        bar.hidden=false;nameEl.textContent=label;
        const id=(ghost||selected)?.id;
        btn('rotate').hidden=!!stepMaterials[id]||railingIds.includes(id)||kindOf(id)==='wallHang';btn('place').hidden=mode!=='ghost';btn('copy').hidden=mode!=='selected';btn('move').hidden=mode!=='selected';btn('remove').hidden=mode!=='selected';
        caption('place',ghost?.from||ghost?.gift?'Поставить':'Купить');
        caption('close',mode==='ghost'?'Отказаться':'Готово');
        // T3 №9: у купленной вещи «Готово» — зелёная галочка, а не красный крестик (красный = «отмена»)
        const done=mode!=='ghost';bar.classList?.toggle('pad-done',done);
        const ci=btn('close')?.querySelector?.('i');if(ci&&ci.dataset?.k!==String(done)){ci.dataset.k=String(done);const keep=ci.querySelector('em,s');ci.innerHTML=done?padIcons.place:padIcons.close;if(keep)ci.append(keep);}
        const sale=btn('remove')?.querySelector?.('s');if(sale)sale.textContent=mode==='selected'&&selected?.paid?'+'+Math.floor(priceOf(selected.id)/2):'';
        followPad();
    }
    // Значки стоят над верхом вещи на экране. Если вещь за краем экрана или за камерой — внизу, как раньше.
    const padTop=new THREE.Vector3(),padBox=new THREE.Box3();
    let padLoop=0;
    function placePad(){
        padLoop=0;
        if(bar.hidden){bar.classList?.remove('at-item');bar.classList?.remove('at-below');return;}
        const item=ghost||selected,o=item?.obj;
        let box=null;
        if(o?.visible&&camera){
            padBox.setFromObject(o);
            if(!padBox.isEmpty())for(let i=0;i<8;i++){
                padTop.set(i&1?padBox.max.x:padBox.min.x,i&2?padBox.max.y:padBox.min.y,i&4?padBox.max.z:padBox.min.z).project(camera);
                if(padTop.z>=1){box=null;break;}
                const x=(padTop.x+1)/2*innerWidth,y=(1-padTop.y)/2*innerHeight;
                box=box?{l:Math.min(box.l,x),r:Math.max(box.r,x),t:Math.min(box.t,y),b:Math.max(box.b,y)}:{l:x,r:x,t:y,b:y};
            }
        }
        const w=bar.offsetWidth||300,h=bar.offsetHeight||80;
        // Снизу держим место под полоску стройки, сверху — под плашку монет.
        const floorY=innerHeight-(document.getElementById?.('build-bar')?.hidden===false?70:20);
        const seen=box&&box.r>0&&box.l<innerWidth&&box.b>0&&box.t<innerHeight;
        let best=null;
        if(seen){
            const cam=document.getElementById?.('build-camera'),cr=cam&&!cam.hidden&&cam.getBoundingClientRect?.();
            // На телефоне кнопки камеры могут стоять рядом во всю ширину сверху — тогда это просто верхний край.
            const row=cr&&cr.width>innerWidth/2,c=cr&&cr.width&&!row&&cr.left>0?cr:null,roofY=row?Math.max(70,cr.bottom+6):70,cx=(box.l+box.r)/2,cy=(box.t+box.b)/2;
            const fit=(v,a,b)=>Math.max(a,Math.min(b,v));
            // Места вокруг вещи: над ней, под ней, сбоку. Берём то, где значки не закрывают
            // саму вещь и не лезут на кнопки камеры справа (22.12.2026, R1 №4).
            const spots=[['at-item',cx-w/2,box.t-h-8,0],['at-below',cx-w/2,box.b+6,30],['at-below',box.l-w-8,cy-h/2,60],['at-below',box.r+8,cy-h/2,60]];
            if(c)for(const p of spots.slice(0,2))spots.push([p[0],c.left-w-8,p[2],p[3]+10]);
            const cover=(x,y,a)=>Math.max(0,Math.min(x+w,a.right)-Math.max(x,a.left))*Math.max(0,Math.min(y+h,a.bottom)-Math.max(y,a.top));
            for(const [kind,x0,y0,cost] of spots){
                const x=fit(x0,6,Math.max(6,innerWidth-w-6)),y=fit(y0,roofY,Math.max(roofY,floorY-h));
                const score=cost+Math.hypot(x-x0,y-y0)+cover(x,y,{left:box.l,right:box.r,top:box.t,bottom:box.b})*.06+(c?cover(x,y,c)*.3:0);
                if(!best||score<best.score)best={kind,x,y,score};
            }
        }
        bar.classList?.toggle('at-item',best?.kind==='at-item');bar.classList?.toggle('at-below',best?.kind==='at-below');
        if(best){
            bar.style.left=best.x+w/2+'px';
            bar.style.top=(best.kind==='at-item'?best.y+h:best.y)+'px';
        }else{bar.style.left='';bar.style.top='';}
        followPad();
    }
    function followPad(){if(!padLoop&&!bar.hidden&&typeof requestAnimationFrame==='function')padLoop=requestAnimationFrame(placePad);}
    async function begin(id,from=null,copy=null,riders=null,gift=false){
        document.dispatchEvent(new CustomEvent('ui-mode',{detail:'furniture'}));cancelGhost();selected=null;editing=true;closeCatalog();
        const info=catalog.find(c=>c.id===id)||{name:id};
        if(info.shop&&!from&&globalThis.WalkGifts?.has(id))gift=true;
        const item={id,rot:from?.rot??0,userRot:from?.rot??0,manual:from?.manual,flip:from?.flip,x:from?.x??0,z:from?.z??0,y:0,from,riders,gift:from?from.gift:gift||undefined};
        if(copy)Object.assign(item,{rot:copy.rot,userRot:copy.rot,manual:copy.manual,flip:copy.flip});
        const price=from||gift?0:priceOf(id),short=earth.buildShort?earth.buildShort(price):price-earth.family.coins;
        ghost=item;showBar('ghost',info.name+(price?' · ₵ '+price:''));btn('place').disabled=true;
        if(short>0)message((earth.buildReason?earth.buildReason(price):'Не хватает ₵ '+short+'.')+' Заработай на огороде или рыбалке.');
        else if(globalThis.kidGuide?.goal===id)message('');
        else if(stepMaterials[id])message('Коснись земли у края дома: ступеньки встанут к фундаменту.');
        else if(railingIds.includes(id))message('Торкнися краю підлоги, щоб поставити поручні.');
        else if(curtainColors[id])message('Коснись стены изнутри, лучше там, где окно.');
        else message(kindOf(id)==='opening'?'Коснись стены, где будет '+(id.startsWith('door')?'дверь':'окно')+'.':kindOf(id)==='wallHang'?'Коснись стены, чтобы повесить.':'Коснись пола, куда поставить. Кнопкой ⟳ поверни.');
        const obj=await instance(id);if(arriving.size)await Promise.all(arriving);if(ghost!==item){return;}
        item.obj=obj;item.size=obj.userData.size;root.add(obj);
        obj.traverse(o=>{if(o.isMesh){o.castShadow=false;}});
        seeThrough(obj,true);
        if(from){
            const start=stepMaterials[id]?porchEdge(from):from;
            arrange(item,start.x,start.z);
        }else{const c=focusPoint(),k=kindOf(id),spot=k==='opening'||k==='wallHang'?openingSpot(item,c):roomSpot(item,c);arrange(item,spot?.x??c.x,spot?.z??c.z);}
        refreshGhost();reveal?.(item);
    }
    // A bundle has the same records, wallet and undo hook as individual purchases.
    // Stage every model off-scene, including the desktop lamp, before charging once.
    let buyingSet=false;
    function setPrice(set){
        return Math.round(set.parts.reduce((sum,[id])=>sum+priceOf(id),0)*.9);
    }
    function setLayout(set,items,whole){
        const hero=focusPoint(),centres=[],doors=[];
        for(const o of placed)if(o.id.startsWith('door'))doors.push(o);
        for(const w of earth.walls.values())if(w.gate)doors.push(wallBounds(w));
        const body={...hero,w:.36,d:.36,c:1,s:0};
        const tabletop=kindOf(items[0].id)==='tabletop';
        function add(x,z,yard=false){
            const dist=Math.hypot(hero.x-x,hero.z-z);
            if(dist<32)centres.push({x,z,dist,yard});
        }
        if(tabletop){
            for(const o of placed)if(surface(o))add(o.x,o.z);
        }else{
            for(const cell of earth.landscape.values())
                if(cell.type==='foundation'&&cell.floor)add(cell.x,cell.z);
            if(set.outdoor){
                for(let x=-5;x<=5;x++)for(let z=-5;z<=5;z++)add(Math.round(hero.x)+x,Math.round(hero.z)+z,true);
            }
        }
        centres.sort((a,b)=>a.dist-b.dist);
        function fits(o,yard){
            if(hiddenByLevel(o)||!mineAt(o)||!clearsWalls(o))return false;
            const f=footprint(o);
            if(overlaps(f,body,0)||doors.some(d=>overlaps(f,{x:d.x,z:d.z,w:1.05,d:1.05,c:1,s:0},0)))return false;
            const base=floorAt(o.x,o.z);
            const w=Math.abs(f.c)*f.w+Math.abs(f.s)*f.d,d=Math.abs(f.s)*f.w+Math.abs(f.c)*f.d;
            // Every occupied floor cell must be owned and supported on the same level.
            for(let x=Math.round(o.x-w+.001);x<=Math.round(o.x+w-.001);x++)
                for(let z=Math.round(o.z-d+.001);z<=Math.round(o.z+d-.001);z++){
                    const slab=earth.foundationAt(x,z);
                    if(!mineAt({x,z})||(yard?slab:!slab?.floor)||Math.abs(floorAt(x,z)-base)>(yard ? .09 : .01))return false;
                    if(slab&&o.y+o.size.y>slab.deck+(slab.ceiling??wallHeight))return false;
                }
            return true;
        }
        // Стіна одразу за спинкою набору: техніка й шафи не стоять посеред великої кімнати.
        function backed({x,z},rot){
            const c=Math.cos(rot),s=Math.sin(rot),axis=Math.abs(c)>.5?'x':'z',deck=floorAt(x,z);
            for(const wall of earth.walls.values()){
                if(wall.axis!==axis||Math.abs(wall.deck-deck)>.1)continue;
                const b=wallBounds(wall),dx=b.x-x,dz=b.z-z,gap=-(dx*s+dz*c)-set.d/2;
                if(gap>-.3&&gap<.8&&Math.abs(dx*c-dz*s)<.6)return true;
            }
            return false;
        }
        function tryAt({x,z,yard},rot,sliding=false){
            const c=Math.cos(rot),s=Math.sin(rot),deck=floorAt(x,z);
            if(whole&&!sliding){
                const room={x,z,w:set.w/2-.22,d:set.d/2-.22,c,s};
                for(const wall of earth.walls.values()){
                    if(Math.abs(wall.deck-deck)>.1)continue;
                    const b=wallBounds(wall);
                    if(overlaps(room,{x:b.x,z:b.z,w:b.width/2,d:b.depth/2,c:1,s:0}))return false;
                }
            }
            for(let i=0;i<items.length;i++){
                const o=items[i],[,dx,dz,q=0]=set.parts[i];
                o.rot=o.userRot=rot+(whole?q*Math.PI/2:0);
                o.x=snap(x+(whole?dx*c+dz*s:0));o.z=snap(z+(whole?dz*c-dx*s:0));
                o.y=floorAt(o.x,o.z);
                if(Math.abs(o.y-deck)>(yard ? .16 : .01))return false;
                if(kindOf(o.id)==='tabletop'){
                    const table=(whole?items.slice(0,i):placed).find(t=>{
                        if(!surface(t))return false;
                        const f=footprint(t),a=o.x-t.x,b=o.z-t.z;
                        return Math.abs(a*f.c-b*f.s)<f.w&&Math.abs(a*f.s+b*f.c)<f.d;
                    });
                    if(!table)return false;
                    o.y=table.y+table.size.y;
                }
                if(!fits(o,yard)||placed.some(p=>occupied(o,p)||kindOf(p.id)==='tabletop'&&
                    o.y<p.y+p.size.y&&o.y+o.size.y>p.y&&overlaps(footprint(o),footprint(p))))return false;
                for(let j=0;j<i;j++)if(occupied(o,items[j]))return false;
            }
            return true;
        }
        const near=centres.slice(0,400);
        if(whole&&!set.outdoor)for(const p of near)for(let i=0;i<4;i++){
            const rot=i*Math.PI/2;
            if(!backed(p,rot)||!tryAt(p,rot))continue;
            // Присуваємо весь набір до стіни, поки кожна річ ще вміщається.
            let step=0;
            const at=n=>({...p,x:p.x-Math.sin(rot)*n*.25,z:p.z-Math.cos(rot)*n*.25});
            while(step<5&&tryAt(at(step+1),rot,true))step++;
            return tryAt(at(step),rot,step>0);
        }
        for(const p of near)for(let i=0;i<4;i++)if(tryAt(p,i*Math.PI/2))return true;
        return false;
    }
    async function buySet(key,single=null,active=()=>true){
        const set=roomSets.find(s=>s.id===key);
        if(!set||buyingSet||ghost||dragging)return false;
        const parts=single===null?set.parts:set.parts.filter(([id])=>id===single);
        if(!parts.length||!parts.every(([id])=>catalog.some(c=>c.id===id)))return false;
        const price=single===null?setPrice(set):priceOf(single);
        const short=()=>earth.buildShort?earth.buildShort(price):price>earth.family.coins;
        if(short()){message('🪙 Потрібно '+price+' ₵');return false;}
        buyingSet=true;
        try{
            const session=reloading;
            let items;
            try{
                items=await Promise.all(parts.map(async([id])=>{
                    const obj=await instance(id);
                    return {id,obj,size:obj.userData.size,manual:true,paid:true};
                }));
            }catch{message('📶 Не вдалося завантажити меблі');return false;}
            if(!active()||session!==reloading||waiting.length||ghost||dragging)return false;
            if(!setLayout(set,items,single===null)){
                message(kindOf(single)==='tabletop'?'🪑 Спочатку постав стіл':'🏠 Немає вільного місця');return false;
            }
            for(const item of items)pose(item);
            if(short()||!(earth.payBuild||earth.pay)(price)){message('🪙 Не вдалося оплатити');return false;}
            for(const item of items){placed.push(item);root.add(item.obj);}
            save();
            remember(items.map(item=>[null,record(item)]),price);
            globalThis.GameAudio?.placement(true);
            document.dispatchEvent(new CustomEvent('furniture-placed',{detail:{id:single||key}}));
            reveal?.(items[0]);
            return true;
        }finally{buyingSet=false;}
    }
    // G2: новая вещь для пола сразу стоит в ближайшей построенной комнате (клетка фундамента с полом),
    // а не у ног жителя в снегу. Нет комнаты рядом или всё занято — как раньше, у жителя.
    function roomSpot(item,c){
        if(stepMaterials[item.id]||railingIds.includes(item.id))return null;
        if(parkingIds.includes(item.id)){
            // Парковка — рядом с домом на улице, а не красная посреди комнаты.
            const keep={x:item.x,z:item.z},dry=(x,z)=>!earth.dirtRoad?.(x,z)&&(!earth.workable||earth.workable(Math.round(x),Math.round(z)));
            for(let r=0;r<=16;r++)for(let i=0;i<(r?16:1);i++){
                const x=c.x+Math.sin(i*Math.PI/8)*r,z=c.z+Math.cos(i*Math.PI/8)*r;
                arrange(item,x,z);
                if(item.valid&&mineAt(item)&&[[0,0],[-1,-2],[1,-2],[-1,2],[1,2]].every(([a,b])=>dry(item.x+a,item.z+b)))return {x,z};
            }
            Object.assign(item,keep);return null;
        }
        // не ставим новую вещь вплотную к двери — иначе диван закрывает вход
        const doors=placed.filter(p=>p.id?.startsWith('door'));
        const atDoor=(x,z)=>doors.some(d=>Math.hypot(d.x-x,d.z-z)<1.6);
        // …и не ставим её прямо на жителя (22.12.2026, R1 №13): он оказывался внутри кресла
        const solid=['free','wallBack'].includes(kindOf(item.id))&&item.size.y>.2;
        const onHero=()=>solid&&overlaps(footprint(item),{x:c.x,z:c.z,w:.35,d:.35,c:1,s:0},0);
        const here=earth.foundationAt?.(c.x,c.z);
        const list=[];
        // во дворе без пола — рядом с жителем
        if(!here?.floor&&solid)for(let i=0;i<8;i++)list.push({x:c.x+Math.sin(i*Math.PI/4)*1.75,z:c.z+Math.cos(i*Math.PI/4)*1.75,d:99,yard:true});
        if(here?.floor){arrange(item,c.x,c.z);if(item.valid&&!atDoor(item.x,item.z)&&!onHero())return {x:c.x,z:c.z};}
        for(const cell of earth.landscape?.values?.()||[]){
            if(cell?.type!=='foundation'||!cell.floor)continue;
            const d=Math.hypot(cell.x+.5-c.x,cell.z+.5-c.z);if(d<40)list.push({x:cell.x+.5,z:cell.z+.5,d});
        }
        list.sort((a,b)=>a.d-b.d);
        const keep={x:item.x,z:item.z};
        for(const p of [...list.filter(p=>!p.yard).slice(0,80),...list.filter(p=>p.yard)]){
            if(atDoor(p.x,p.z))continue;
            arrange(item,p.x,p.z);
            if(item.valid&&!onHero()&&mineAt(item)&&(p.yard||earth.foundationAt(item.x,item.z)?.floor)&&!atDoor(item.x,item.z))return {x:p.x,z:p.z};
        }
        Object.assign(item,keep);
        return null;
    }
    // B5: примерка. Дверь или окно сразу стоит в ближайшей свободной стене своего дома
    // (к стороне, где житель; стены, срезанные камерой, — в последнюю очередь),
    // полупрозрачное, со сквозной дырой — ещё до покупки.
    // Не нашлось стены — как раньше, ждёт касания стены.
    function openingSpot(item,c){
        const list=[];
        for(const [key,w] of earth.walls){
            if(w.gate||slice?.walls.has(key))continue;
            // срезанная камерой стена (ближняя к зрителю) не видна — её берём в последнюю очередь
            // T3 №18: дверь — в стену ближе к жителю (он стоит у дороги), даже если камера эту стену срезала:
            // иначе дверь уходила в дальнюю стену, и герой обходил дом кругом. Окна — как раньше.
            const b=wallBounds(w),d=Math.hypot(b.x-c.x,b.z-c.z)+(!item.id?.startsWith('door')&&globalThis.loweredWalls?.has(key)?100:0);
            if(d<125)list.push({w,b,d});
        }
        list.sort((a,b)=>a.d-b.d);
        const keep={x:item.x,z:item.z};
        for(const {w,b} of list.slice(0,60)){
            const along=w.axis==='x',indoors=s=>!!earth.foundationAt(b.x+(along?0:s*.5),b.z+(along?s*.5:0));
            let side=(along?Math.sign(c.z-b.z):Math.sign(c.x-b.x))||1;
            // Картину вешаем внутри дома, даже если житель стоит во дворе.
            if(kindOf(item.id)==='wallHang'&&!indoors(side)&&indoors(-side))side=-side;
            const px=b.x+(along?0:side*.3),pz=b.z+(along?side*.3:0);
            arrange(item,px,pz);
            if(item.valid&&mineAt(item))return {x:px,z:pz};
        }
        Object.assign(item,keep);item.wall=null;
        return null;
    }
    // B5: двери и окна в меню — группы картинками, узкие сначала. Группа записана у вещи
    // в furniture/catalog.json (поле leaf), ширина — span в furnitureOpenings.
    const leafGroups={
        'Двери':[['single','Одна створка'],['double','Две створки'],['glass','Стеклянные']],
        'Окна':[['narrow','Узкие'],['wide','Широкие']],
    };
    function openingGroups(cat){
        const order=(a,b)=>(furnitureOpenings[a.id]?.span||1)-(furnitureOpenings[b.id]?.span||1)||priceOf(a.id)-priceOf(b.id)||(a.n??0)-(b.n??0);
        const all=catalog.filter(c=>c.cat===cat);
        const groups=(leafGroups[cat]||[]).map(([k,name])=>({k,group:name,items:all.filter(c=>c.leaf===k).sort(order)}));
        const rest=all.filter(c=>!groups.some(g=>g.items.includes(c))).sort(order);
        if(rest.length)groups.push({k:'other',group:cat,items:rest});
        return groups.filter(g=>g.items.length).map(g=>({...g,img:'icons/furniture/'+g.items[0].id+'.webp'}));
    }
    // Примерка (C3): пока вещь не куплена и не поставлена, она полупрозрачная. Материалы копируются,
    // чтобы не задеть такие же вещи в доме; при покупке возвращаются настоящие.
    function seeThrough(obj,on){
        obj.traverse(o=>{
            if(!o.isMesh||o.isInstancedMesh)return;
            if(on){
                if(o.userData.realMaterial)return;
                o.userData.realMaterial=o.material;
                o.material=[].concat(o.material).map(m=>{const c=m.clone();c.transparent=true;c.opacity=Math.min(c.opacity??1,.6);return c;});
                if(!Array.isArray(o.userData.realMaterial))o.material=o.material[0];
            }else if(o.userData.realMaterial){
                for(const m of [].concat(o.material))m.dispose();
                o.material=o.userData.realMaterial;delete o.userData.realMaterial;
            }
        });
    }
    function releaseSteps(item){
        if(stepMaterials[item.id])item.obj.traverse(o=>{if(o.isInstancedMesh)o.dispose();});
    }
    function cancelGhost(){
        if(!ghost)return;
        holePreview([]);
        if(ghost.obj){root.remove(ghost.obj);releaseSteps(ghost);}
        if(ghost.from){restore(ghost.from);putBack(ghost.riders);}
        ghost=null;if(redShell)redShell=null;
    }
    function restore(item){placed.push(item);root.add(item.obj);if(item.wall)openWall(item);}
    function openWall(item){item.obj.userData.inWall=true;for(const k of item.wall)wallOpenings.set(k,furnitureOpenings[item.id]);cottage.refreshWalls?.();}
    function closeWall(item){if(!item.wall)return;for(const k of item.wall)wallOpenings.delete(k);cottage.refreshWalls?.();}
    // Мебель в чужом доме не трогаем: поставить, переставить и убрать можно только на своём участке
    // (homestead.js / land.js). В гостях можно сидеть, спать и пользоваться вещами (object-acts.js).
    const mineAt=item=>globalThis.landFurnitureOk?globalThis.landFurnitureOk(item.x,item.z):!globalThis.landOwns||globalThis.landOwns(Math.round(item.x),Math.round(item.z));
    const foreign='🔒 Это чужой дом. Здесь можно гостить, но вещи переставляет хозяин.';
    // Вещь встала прямо на жителя: он отходит рядом, а не остаётся внутри дивана.
    function clearHero(items){
        const c=focusPoint(),body={x:c.x,z:c.z,w:.2,d:.2,c:1,s:0};
        if(items.some(o=>o?.size&&['free','wallBack'].includes(kindOf(o.id))&&o.size.y>.2&&!stairIds.includes(o.id)&&!parkingIds.includes(o.id)&&overlaps(footprint(o),body,0)))stepAside?.();
    }
    function place(){
        if(!ghost?.obj)return;
        if(stepMaterials[ghost.id]){
            arrange(ghost,ghost.px,ghost.pz);
            refreshGhost();
        }
        if(!ghost.valid||hiddenByLevel(ghost))return;
        if(!mineAt(ghost)){message(foreign);return;}
        if(!ghost.wall&&kindOf(ghost.id)!=='steps'&&!clearsWalls(ghost)){
            ghost.valid=false;refreshGhost();message('Здесь стена. Выбери другое место.');return;
        }
        const before=ghost.from?[record(ghost.from),...(ghost.riders||[]).map(r=>r.was)]:[null];
        const price=ghost.from||ghost.gift?0:priceOf(ghost.id);
        if(!ghost.from&&ghost.gift){
            if(!globalThis.WalkGifts?.take(ghost.id)){finish();return;}
        }else if(!ghost.from){
            if(!(earth.payBuild||earth.pay)(price)){message(earth.buildShort?.(price)||earth.family.coins<price?(earth.buildReason?.(price)||'Не хватает ₵ '+(price-earth.family.coins)+'.'):'Покупка не сохранилась.');return;}
            ghost.paid=true;
        }else{ghost.paid=ghost.from.paid;releaseSteps(ghost.from);}
        holePreview([]);
        const item=ghost;ghost=null;if(redShell){item.obj.remove(redShell);redShell=null;}
        seeThrough(item.obj,false);
        item.obj.traverse(o=>{if(o.isMesh)o.castShadow=o.material!==glass;});delete item.from;
        const riders=item.riders||[];delete item.riders;
        placed.push(item);if(item.wall)openWall(item);
        if(!save()&&!before[0]){
            // Память устройства полна: вещь пропала бы при следующем входе. Не продаём её.
            root.remove(item.obj);releaseSteps(item);closeWall(item);placed=placed.filter(o=>o!==item);save();
            if(item.gift)globalThis.WalkGifts?.add(item.id);else if(price)earth.pay(-price,true);
            finish();message('Покупка не сохранилась.');return;
        }
        remember([item,...riders.map(r=>r.o)].map((o,i)=>[before[i],record(o)]),price);clearHero([item]);
        globalThis.GameAudio?.placement(true);
        selected=null;bar.hidden=true;
        if(!shelfBack())finish();
        // G2: меню стройки сворачивается в полоску (build-menu.js), чтобы ребёнок увидел вещь, которую поставил.
        document.dispatchEvent(new CustomEvent('furniture-placed',{detail:{id:item.id}}));
        if(!globalThis.kidGuide?.active)message('Поставлено. Коснись предмета, чтобы повернуть, переставить или убрать.');
    }
    function finish(){
        cancelGhost();selected=null;bar.hidden=true;
        if(shelfBack())return;
        shopping=false;editing=false;shelf.hidden=true;message('');
    }
    function shelfBack(){if(!shopping)return false;shelf.hidden=false;message('');return true;}
    // Поворот. У купленной вещи, если боком не помещается, пробуем следующий поворот.
    function turn(){
        const target=ghost||selected;if(!target?.obj||dragging)return;
        const kind=kindOf(target.id),wall=kind==='opening',held=target===ghost;
        if(stepMaterials[target.id]||railingIds.includes(target.id)||kind==='wallHang')return;
        const was=record(target),riders=held?target.riders:ridersOf(target);
        const step=kind==='free'&&!stairIds.includes(target.id)?Math.PI/4:Math.PI/2,tries=held||wall?1:Math.round(Math.PI*2/step)-1;
        let ok=false;
        for(let i=1;i<=tries&&!ok;i++){
            if(wall)target.flip=!target.flip;   // turn to face the other side of the wall
            // от того, как вещь стоит сейчас: у стены она могла повернуться сама
            else{target.manual=true;target.userRot=(was.rot||0)+i*step;}
            arrange(target,was.px??was.x,was.pz??was.z);
            ok=held||target.valid&&!hiddenByLevel(target);
        }
        if(held){refreshGhost();return;}
        if(!ok){Object.assign(target,was);message('Для поворота не хватает места.');}
        pose(target);if(ok)carry(target,riders);
        save();if(ok){remember([[was,record(target)],...riders.map(r=>[r.was,record(r.o)])]);clearHero([target]);}
    }
    bar.onclick=e=>{
        const k=e.target.closest('button')?.dataset.f;if(!k)return;
        if(k==='rotate'){
            turn();return;
        }
        if(k==='place')place();
        if(k==='close')finish();
        if(k==='remove'&&selected){
            const s=selected,back=s.paid?Math.floor(priceOf(s.id)/2):0;
            const remove=()=>{
                if(s!==selected||!placed.includes(s))return;
                const riders=ridersOf(s),was=record(s);
                root.remove(s.obj);releaseSteps(s);closeWall(s);placed=placed.filter(o=>o!==s);selected=null;
                if(s.gift)globalThis.WalkGifts?.add(s.id);
                for(const {o} of riders){o.y=floorAt(o.x,o.z);pose(o);}   // лампа со стола опускается на пол
                save();
                if(back)earth.pay(-back,true);
                remember([[was,null],...riders.map(r=>[r.was,record(r.o)])],-back);
                showBar('none',back?'Продано · вернули ₵ '+back:'Убрано');btn('rotate').hidden=true;
            };
            if(globalThis.confirmItem)confirmItem({label:back?'Продать предмет?':'Убрать предмет?',action:back?'Продать':'Убрать',danger:true,
                image:catalog.find(c=>c.id===s.id)?.thumb||'furniture/thumbs/'+s.id+'.jpg',detail:back?'Вернётся ₵ '+back:'Без возврата монет',run:remove});
            else remove();
        }
        if(k==='copy'&&selected){begin(selected.id,null,selected);return;}
        if(k==='move'&&selected){const s=selected,riders=ridersOf(s);root.remove(s.obj);closeWall(s);placed=placed.filter(o=>o!==s);selected=null;begin(s.id,s,null,riders);}
    };
    // Компьютер: вещь в руках — R повернуть, Enter поставить (готово), Delete продать.
    // Слушаем раньше камеры стройки: там R меняет угол.
    document.addEventListener('keydown',e=>{
        if(bar.hidden||!(ghost||selected)||e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
        if(document.querySelector?.('dialog[open]')||e.target?.closest?.('input,textarea,select,button,[contenteditable=true]'))return;
        const k=e.code==='KeyR'?'rotate':e.code==='Enter'||e.code==='NumpadEnter'?(ghost?'place':'close'):e.code==='Delete'&&selected?'remove':null;
        if(!k)return;
        e.preventDefault();e.stopPropagation();
        const b=btn(k);if(b&&!b.hidden&&!b.disabled)b.click();
    });
    let focusPoint=()=>({x:0,z:0});
    // ---------- dragging with a finger or the mouse (17.12.2026) ----------
    // Press on the ghost or on the selected item and pull it: it follows the finger along
    // the same 25 cm grid and the same rules. A placed item dropped where it does not fit
    // goes back to where it stood. A light grid on the floor shows the steps.
    const grid=new THREE.GridHelper(4,16,0xffffff,0xffffff);
    grid.material.transparent=true;grid.material.opacity=.32;grid.material.depthWrite=false;
    grid.visible=false;grid.renderOrder=2;grid.raycast=()=>{};scene.add(grid);
    function showGrid(item){
        grid.visible=!!item?.obj?.visible;
        if(grid.visible)grid.position.set(Math.round(item.x),item.y+.012,Math.round(item.z));
    }
    let dragging=null,dragShell=null;
    // Точка луча на высоте y.
    function atHeight(r,y){
        const t=(y-r.origin.y)/r.direction.y;
        return t>0&&Number.isFinite(t)?r.origin.clone().addScaledVector(r.direction,t):null;
    }
    // Ближайшая стена под пальцем. Считаем по самой стене, а не по её рисунку: в рисунке
    // уже вырезана дыра под дверь, и луч уходил в проём, на землю за домом.
    function wallPoint(r,far=Infinity){
        let best=null,bestT=far;
        for(const [key,w] of earth.walls){
            if(slice?.walls.has(key)||globalThis.loweredWalls?.has(key))continue;
            const p=onWallPlane(r,w);if(!p||p.t>=bestT)continue;
            const b=wallBounds(w);
            if(Math.abs(w.axis==='x'?p.point.x-b.x:p.point.z-b.z)>.5||p.point.y<w.deck||p.point.y>w.deck+(w.ceiling??wallHeight))continue;
            best=p.point;bestT=p.t;
        }
        return best;
    }
    function onWallPlane(r,w){
        const b=wallBounds(w),k=w.axis==='x'?'z':'x';
        const side=Math.sign(r.origin[k]-b[k])||1,t=(b[k]+side*(wallWidth/2+.001)-r.origin[k])/r.direction[k];
        return t>0&&Number.isFinite(t)?{t,point:r.origin.clone().addScaledVector(r.direction,t)}:null;
    }
    // Верх стола или шкафа под пальцем — для телевизора, лампы, микроволновки.
    function topPoint(r,lift,dx,dz,far=Infinity,item=null){
        let best=null;
        for(const o of placed){
            if(o===item||!o.obj?.visible||!surface(o))continue;
            const p=atHeight(r,o.y+o.size.y+lift);if(!p||r.origin.distanceTo(p)>far)continue;
            p.x+=dx;p.z+=dz;
            const f=footprint(o),x=p.x-o.x,z=p.z-o.z;
            if(Math.abs(x*f.c-z*f.s)<f.w&&Math.abs(x*f.s+z*f.c)<f.d&&(!best||p.y>best.y))best=p;
        }
        return best;
    }
    // Куда ставить вещь, чтобы под пальцем осталось то место, за которое её взяли.
    // Раньше брали пол под лучом: высокий шкаф, взятый за верх, отпрыгивал на два метра.
    function heldPoint(ray,groundHit){
        const {item,lift,dx,dz,slide}=dragging,kind=kindOf(item.id),r=ray.ray;
        if(kind==='opening'||kind==='wallHang'){
            const own=earth.walls.get(item.mount||item.wall?.[0]);
            const p=wallPoint(r)||(own&&onWallPlane(r,own)?.point);
            if(!p)return aimPoint(ray,groundHit,item);
            const near=nearestWall(p.x,p.z,.3);
            if(near)p[near.w.axis==='x'?'x':'z']+=slide;
            return p;
        }
        if(lift===null)return aimPoint(ray,groundHit,item);   // ступеньки и перила идут по краю пола
        const put=y=>{const p=atHeight(r,y+lift);if(p){p.x+=dx;p.z+=dz;}return p;};
        if(kind==='ceiling')return put(item.y);
        if(kind==='tabletop'){const top=topPoint(r,lift,dx,dz,Infinity,item);if(top)return top;}
        const y=floorAt(item.x,item.z);
        let p=put(y);if(!p)return null;
        p=keepInside(item,p);   // до проверки высоты: за стеной земля ниже, и вещь убежала бы дальше
        const next=floorAt(p.x,p.z);
        if(Math.abs(next-y)>.05){const q=put(next);if(q&&Math.abs(floorAt(q.x,q.z)-next)<.05)p=q;}
        return keepInside(item,p);
    }
    // Стена держит вещь: палец заехал за неё меньше чем на 80 см — вещь остаётся в комнате
    // вплотную к стене. Дальше — переходит на другую сторону.
    function keepInside(item,p){
        for(const w of earth.walls.values()){
            if(w.deck>=item.y+item.size.y||w.deck+(w.ceiling??wallHeight)<=item.y)continue;
            const b=wallBounds(w),k=w.axis==='x'?'z':'x',a=w.axis==='x'?'x':'z';
            const side=Math.sign(item[k]-b[k])||1,past=(b[k]-p[k])*side;
            if(past<-.12||past>.8||Math.abs(p[a]-b[a])>.5)continue;
            p[k]=b[k]+side*.12;
        }
        return p;
    }
    function aimPoint(ray,groundHit,item){
        const far=groundHit?ray.ray.origin.distanceTo(groundHit)+.05:Infinity,kind=kindOf(item.id);
        if(kind==='tabletop'){const top=topPoint(ray.ray,0,0,0,far);if(top)return top;}
        const onWall=['opening','wallHang'].includes(kind)?wallPoint(ray.ray,far)||cottage.pickWallRecord?.(ray,far)?.point:null;
        return onWall||cottage.pickFoundation?.(ray,far)||groundHit;
    }
    function markPlaced(item){
        if(dragShell){dragShell.parent?.remove(dragShell);dragShell=null;}
        if(item&&!item.valid){const s=item.size;dragShell=box(s.x+.04,s.y+.04,s.z+.04,tintRed,0,s.y/2,0);item.obj.add(dragShell);}
    }
    // Какая вещь под пальцем: сначала та, что в руках или выбрана, потом любая своя.
    // Перила и стулья почти из воздуха, поэтому выбранную ловим по рамке чуть больше неё.
    function under(ray,far){
        const held=ghost||selected;
        root.updateMatrixWorld();
        const hit=ghost?null:hitTest(ray,far);
        if(held?.obj?.visible){
            if(ray.intersectObject(held.obj,true).some(visibleHit))return held;
            const box=new THREE.Box3().setFromObject(held.obj).expandByScalar(.12);
            if(!hit&&ray.ray.intersectsBox(box))return held;
        }
        return hit&&mineAt(hit.item)?hit.item:null;
    }
    function grab(ray,groundHit){
        const wall=cottage.pickWallRecord?.(ray)?.distance??Infinity;
        const item=under(ray,Math.min(wall,groundHit?ray.ray.origin.distanceTo(groundHit):Infinity)+.05);
        if(!item)return false;
        const kind=kindOf(item.id),r=ray.ray,hit=ray.intersectObject(item.obj,true).find(visibleHit)?.point||
            r.intersectBox(new THREE.Box3().setFromObject(item.obj).expandByScalar(.12),new THREE.Vector3())||item.obj.position;
        dragging={item,was:record(item),valid:item===ghost?item.valid:true,lift:null,dx:0,dz:0,slide:0,riders:item===ghost?item.riders:null};
        if(kind==='opening'||kind==='wallHang'){
            const own=earth.walls.get(item.mount||item.wall?.[0]),p=own&&onWallPlane(r,own)?.point,a=own?.axis==='x'?'x':'z';
            // у двойного окна тянем за px/pz: по ним выбирается вторая секция стены
            if(p)dragging.slide=((kind==='opening'?item['p'+a]:null)??item[a])-p[a];
        }else if(!stepMaterials[item.id]&&!railingIds.includes(item.id))
            Object.assign(dragging,{lift:hit.y-item.y,dx:item.x-hit.x,dz:item.z-hit.z});
        return true;
    }
    function lift(){
        // Первое настоящее движение: вещь выбирается сама, отдельное касание не нужно.
        const d=dragging,item=d.item;d.moved=true;
        document.body.classList?.add('furn-drag');
        if(item===ghost)return;
        if(selected!==item)select(item);
        d.riders=ridersOf(item);
        if(item.wall)closeWall(item);
    }
    function dragTo(ray,groundHit){
        if(!dragging)return;
        if(!dragging.moved)lift();
        const item=dragging.item,point=heldPoint(ray,groundHit);
        if(!point)return;
        arrange(item,point.x,point.z);
        if(item===ghost)refreshGhost();
        else{if(hiddenByLevel(item))item.valid=false;pose(item);carry(item,dragging.riders);markPlaced(item);if(item.wall)holePreview(item.valid?[...item.wall]:[]);}
        if(item.valid&&!hiddenByLevel(item)&&mineAt(item))dragging.good=record(item);
        showGrid(item);
    }
    function drop(){
        if(!dragging)return;
        const {item,was,valid,good,moved,riders}=dragging;dragging=null;grid.visible=false;
        document.body.classList?.remove('furn-drag');
        if(!moved)return;
        const ok=item.valid&&!hiddenByLevel(item)&&mineAt(item);
        // Отпустили на занятом месте: вещь встаёт туда, где помещалась последний раз.
        const back=ok?null:good||(valid?was:null);
        if(item===ghost){
            if(back){Object.assign(item,back);arrange(item,back.px??back.x,back.pz??back.z);refreshGhost();}
            reveal?.(item);return;
        }
        holePreview([]);markPlaced(null);
        if(!ok){
            message(item.valid&&!hiddenByLevel(item)?foreign:'Сюда не помещается.');
            Object.assign(item,back);item.valid=true;pose(item);
            if(good)carry(item,riders);else putBack(riders);
        }else message('');
        if(item.wall)openWall(item);
        reveal?.(item);save();
        remember([[was,record(item)],...(riders||[]).map(r=>[r.was,record(r.o)])]);clearHero([item]);
    }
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
            const point=aimPoint(ray,groundHit,ghost);
            if(point&&ghost.obj){arrange(ghost,point.x,point.z);refreshGhost();}
            return true;
        }
        const hit=ray.intersectObject(root,true).find(visibleHit);
        if(hit&&(!groundHit||hit.distance<=ray.ray.origin.distanceTo(groundHit)+.05)){
            let o=hit.object;while(o.parent&&o.parent!==root)o=o.parent;
            const item=placed.find(p=>p.obj===o);
            if(item&&!mineAt(item)){if(editing)message(foreign);return false;}
            if(item){selected=item;editing=true;shelf.hidden=true;showBar('selected',catalog.find(c=>c.id===item.id)?.name||item.id);return true;}
        }
        if(editing&&selected){selected=null;showBar('none','Выбери предмет');btn('rotate').hidden=true;return true;}
        return false;
    }

    // ---------- магазин мебели ----------
    // Вещи выбирают в меню стройки и мебели (build-menu.js, вкладка «Мебель»): оно рисует картинки
    // по комнатам и зовёт furnitureShop.pick. Старой полки с эмодзи и вкладками комнат и видов
    // больше нет (задача A4 гида, 20.12.2026). Остался только невидимый флажок #furn-shelf:
    // «магазин открыт» (по нему build-menu.js, earth.js, walk.js и подсказки знают, что идёт выбор мебели).
    const build={'Двери':1,'Окна':1,'Шторы':1,'Лестницы':1,'Перила':1,'Парковка':1};
    // Вид и комнаты вещи берутся из каталога. Запасной вид — для вещей, добавленных прямо в коде.
    function typeOf(it){return it.type||it.cat;}
    function roomsOf(it){return it.rooms||[it.cat];}
    function byOrder(a,b){return (a.order??1e9)-(b.order??1e9);}
    // Вещи одного раздела (комнаты, «Свет», «Декор», «Питомцы»…) по порядку.
    function inSection(sec){return catalog.filter(c=>!(c.cat in build)&&roomsOf(c).includes(sec)&&(!c.market||globalThis.CityMarket?.owned(c.id))&&(!c.shop||globalThis.WalkGifts?.has(c.id))).sort(byOrder);}
    const shelf=document.createElement('div');shelf.id='furn-shelf';shelf.hidden=true;
    document.body.append(shelf);
    let shopping=false;
    function openShelf(){closeCatalog();document.dispatchEvent(new CustomEvent('ui-mode',{detail:'furniture'}));shopping=true;editing=true;bar.hidden=true;shelf.hidden=false;message('');}
    function hideShelf(){shelf.hidden=true;}
    // Новое меню стройки (build-menu.js) рисует свою полку и зовёт мебель через это.
    globalThis.furnitureShop={roomSets,setPrice,buySet,
        get hasDoor(){return placed.some(o=>o.id.startsWith('door'));},
        get furnished(){return placed.some(standing);},
        get placing(){return ghost?.id;},
        get catalog(){return catalog;},priceOf,typeOf,roomsOf,inSection,types:furnitureTypes,
        open:openShelf,preview:instance,prefetch,warm(id){load(id).catch(()=>{});},
        pick(id){shopping=true;hideShelf();begin(id);},
        // Подарок (gifts.js): ставится бесплатно, магазин при этом не открывается.
        pickGift(id){if(globalThis.WalkGifts?.has(id))begin(id,null,null,null,true);},
        // «Отменить», пока вещь в руках, — просто отказаться от неё.
        cancelHeld(){if(dragging){drop();return true;}if(!ghost)return false;finish();return true;},
        close(){if(!shelf.hidden||shopping){shopping=false;hideShelf();finish();}},
        get shopping(){return shopping&&!shelf.hidden;},openingGroups};
    async function buildMenu(){
        catalog=await (await fetch('furniture/catalog.json')).json();
        catalog.push({id:'stair_open',name:'Открытая на косоуре',cat:'Лестницы',thumb:'furniture/stair-open.svg'});
        // «Мебель» is the last build tab; it opens the furniture shelf
        const entry=document.createElement('button');entry.type='button';entry.dataset.furnShop='1';entry.textContent='Мебель';entry.hidden=true;
        menu.append(entry);   // opened from the «Мебель» tab of the catalog
        menu.addEventListener('click',e=>{if(e.target.closest('[data-furn-shop]')){e.stopPropagation();openShelf();}},true);
    }

    // ---------- saving ----------
    function save(){
        clearGrass();
        try{localStorage.setItem(storage,JSON.stringify([...placed,...waiting].map(({id,x,y,z,rot,wall,manual,flip,paid,gift,sy,run,steep})=>({id,x,y,z,rot,wall,manual,flip,paid,gift,sy,run:stepMaterials[id]||steep?run:undefined}))));return true;}catch{return false;}
    }
    // Вещи, чья модель ещё грузится или не загрузилась (пропала связь): в комнате их пока не видно,
    // но в сохранении они остаются, иначе дом решил бы, что их продали (22.12.2026).
    let waiting=[];
    async function restoreAll(){
        let data=[];try{data=JSON.parse(localStorage.getItem(storage)||'[]');}catch{}
        waiting=data.filter(Boolean);
        for(const d of waiting.slice()){
            const here=()=>{waiting=waiting.filter(w=>w!==d);};
            if(globalThis.landStray?.(d?.x,d?.z)){here();continue;}   // ничья вещь в реке (20.12.2026)
            try{const obj=await instance(d.id);const item={...d,userRot:d.rot,obj,size:obj.userData.size};
                if(item.wall&&!item.wall.every(k=>earth.walls.has(k)))item.wall=null;
                if(furnitureOpenings[item.id]&&!item.wall){here();continue;}
                if(kindOf(item.id)==='wallHang')hangAgain(item);
                if(item.wall||item.mount)alignToWall(item);
                item.obj.visible=!hiddenByLevel(item);
                if(!stepMaterials[item.id])pose(item);
                here();placed.push(item);root.add(obj);if(item.wall)for(const k of item.wall)wallOpenings.set(k,furnitureOpenings[item.id]);}catch{}
        }
        for(const item of placed)if(stepMaterials[item.id]){
            refitPorch(item);pose(item);
        }
        settleAll();clearGrass();
        cottage.refreshWalls?.();
    }
    // На каких метрах стены висит вещь: широкая картина занимает и соседний (31.12.2026).
    function wallsBehind(item){
        const w=earth.walls.get(item.mount);if(!w)return item.mount?[item.mount]:[];
        const along=w.axis==='x',at=along?item.x:item.z,half=Math.max(0,item.size.x/2-.06),keys=[item.mount];
        for(let n=Math.round(at-half);n<=Math.round(at+half);n++){
            const k=along?wallKey(n,w.z,'x'):wallKey(w.x,n,'z');if(k!==item.mount&&earth.walls.has(k))keys.push(k);
        }
        return keys;
    }
    const onWallKey=key=>placed.some(o=>o.wall?.includes(key)||o.mount&&wallsBehind(o).includes(key));
    // Картина, под которой уже нет стены (снесли до 22.12.2026): в воздухе её не видно, а когда
    // ребёнок открывает стройку, за неё возвращаются монеты. Стена могла просто прийти с сервера
    // позже мебели, поэтому сразу ничего не удаляем.
    function hangAgain(item){
        const axis=Math.abs(Math.sin(item.rot))>.5?'z':'x';
        item.mount=nearestWall(item.x,item.z,wallWidth/2+item.size.z/2+.02,axis)?.key;
        return !!item.mount;
    }
    const looseItem=o=>o.obj&&o!==dragging?.item&&kindOf(o.id)==='wallHang'&&!earth.walls.has(o.mount)&&!hangAgain(o);
    function sellLoose(){
        const plots=globalThis.Homestead;
        if(plots&&!plots.loaded)return;
        const items=placed.filter(o=>mineAt(o)&&looseItem(o));if(!items.length)return;
        const back=items.reduce((n,o)=>n+(o.paid?Math.floor(priceOf(o.id)/2):0),0);
        placed=placed.filter(o=>!items.includes(o));
        for(const o of items){root.remove(o.obj);if(o.gift)globalThis.WalkGifts?.add(o.id);}
        if(save()&&back)earth.pay(-back,true);
    }
    // Вещи на этих стенах продаются вместе со стеной: сколько монет вернуть и как снять (и вернуть при отмене).
    function hungOn(keys){
        const on=new Set(keys),items=placed.filter(o=>o.mount&&wallsBehind(o).some(k=>on.has(k))||o.wall?.some(k=>on.has(k)));
        if(!items.length)return null;
        const was=items.map(record);
        return {ids:was.map(o=>o.id),back:was.reduce((n,o)=>n+(o.paid?Math.floor(priceOf(o.id)/2):0),0),
            hook:forward=>replay(was.map(o=>forward?[o,null]:[null,o]))};
    }
    // Перила балкона и террасы (31.12.2026): на картинке они были, а в игре ребёнок получал голый пол.
    // Встают сами по свободным краям, бесплатно, поэтому и при продаже ничего не дают.
    // У балкона открыт только край у дома, у террасы ещё и сторона напротив дома: там выход во двор.
    function rimRails(cells,deck,kind){
        const own=new Set(cells.map(c=>c.x+','+c.z)),sides=[[0,1],[1,0],[0,-1],[-1,0]],same=c=>c&&Math.abs(c.deck-deck)<.42;
        const touch=sides.map(([dx,dz])=>cells.filter(c=>!own.has((c.x+dx)+','+(c.z+dz))&&same(earth.foundationAt(c.x+dx,c.z+dz))).length);
        const house=touch.indexOf(Math.max(...touch)),exit=kind!=='terrace'?-1:touch[house]?(house+2)%4:0;
        const pairs=[],railAt=(x,z)=>placed.find(o=>railingIds.includes(o.id)&&Math.abs(o.x-x)<.01&&Math.abs(o.z-z)<.01&&Math.abs(o.y-deck)<.5);
        for(const c of cells)sides.forEach(([dx,dz],i)=>{
            const nx=c.x+dx,nz=c.z+dz;if(own.has(nx+','+nz))return;
            const x=c.x+dx/2,z=c.z+dz/2,old=railAt(x,z);
            if(earth.foundationAt(nx,nz)){
                // пристроили ещё кусок балкона: бесплатные перила на стыке уходят, проход открыт
                if(old&&!old.paid&&same(earth.foundationAt(nx,nz)))pairs.push([record(old),null]);
                return;
            }
            if(old||i===exit||earth.walls.has(dx?wallKey(c.x+Number(dx>0),c.z,'z'):wallKey(c.x,c.z+Number(dz>0),'x')))return;
            const rail={id:'railing_wood',x,z,y:deck,rot:dx?Math.PI/2:0,userRot:dx?Math.PI/2:0};
            if(placed.some(o=>occupied({...rail,size:new THREE.Vector3(1,.95,.08)},o)))return;
            pairs.push([null,rail]);
        });
        return pairs.length?forward=>replay(pairs.map(([a,b])=>forward?[a,b]:[b,a])):null;
    }
    // Балкон, построенный до 31.12.2026, стоял без перил: один раз ставим их сами, бесплатно.
    // Отметка railed лежит в клетке пола: убрал ребёнок перила — второй раз не вернём.
    // Старую террасу не трогаем: в сохранении она не отличается от пола недостроенной комнаты.
    function railOldBalconies(){
        const old=[...earth.landscape.values()].filter(c=>c.type==='foundation'&&c.balcony&&!c.railed&&mineAt(c));
        if(!old.length)return;
        const at=new Map(old.map(c=>[c.x+','+c.z,c])),pairs=[];
        for(const seed of old){
            if(seed.railed)continue;
            const cells=[seed];seed.railed=true;
            for(const c of cells)for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
                const n=at.get((c.x+dx)+','+(c.z+dz));
                if(n&&!n.railed&&Math.abs(n.deck-c.deck)<.01){n.railed=true;cells.push(n);}
            }
            if(!placed.some(o=>railingIds.includes(o.id)&&onCells(cells,[o])))pairs.push(rimRails(cells,seed.deck,'balcony'));
        }
        for(const hook of pairs)hook?.(true);
        earth.touch();
    }
    // Перила, которые держатся только на этом полу, уходят вместе с ним, как картина со стеной.
    function railsOn(cells){
        // и лестница, которая вела на этот пол
        const own=new Set(cells.map(c=>c.x+','+c.z));
        const leads=o=>{const reach=(o.run||0)/2+.3,x=Math.round(o.x+Math.sin(o.rot)*reach),z=Math.round(o.z+Math.cos(o.rot)*reach);
            return own.has(x+','+z)&&Math.abs(earth.foundationAt(x,z)?.deck-o.y-(o.rise||wallHeight))<.05;};
        const was=placed.filter(o=>railingIds.includes(o.id)&&onCells(cells,[o])||stairIds.includes(o.id)&&leads(o)).map(record);
        return was.length?{back:was.reduce((n,o)=>n+(o.paid?Math.floor(priceOf(o.id)/2):0),0),
            hook:forward=>replay(was.map(o=>forward?[o,null]:[null,o]))}:null;
    }
    // Лестница на новый второй этаж: (x,z) — середина проёма, (dx,dz) — куда подниматься.
    // Стены между этажами ещё стоят (joint), они уйдут вместе с постройкой. null — мешает вещь или дверь.
    function stairTo({x,z,dx,dz,y,joint}){
        const id='stair_wood',at=n=>earth.foundationAt(x-dx*(n+.5),z-dz*(n+.5)),h=at(0)?.ceiling??wallHeight;
        // короткая лестница, если за обычной не останется места подойти
        const steep=!at(4)||Math.abs(at(4).deck-y)>.01||indoorCount(h)*stairDepth>3.4,run=stairRun(h,steep),rot=Math.atan2(dx,dz);
        const keep={id,x:x-dx*run/2,z:z-dz*run/2,y,rot,userRot:rot,paid:true,steep,run};
        const item={...keep,size:new THREE.Vector3(stairWidth+.1,h+.95,run)};
        const skip=new Set(joint),walls=[...earth.walls].filter(([k])=>!skip.has(k)).map(([,w])=>w);
        const free=o=>clearsWalls(o,walls)&&!placed.some(p=>!p.wall&&occupied(o,p));
        // перед первой ступенькой и у дверей должно остаться место пройти
        if(!free(item)||!free({...item,x:x-dx*(run+.35),z:z-dz*(run+.35),size:new THREE.Vector3(.8,1.8,.6)}))return null;
        const me=footprint(item);
        if(placed.some(o=>o.wall&&o.id.startsWith('door')&&Math.abs(o.y-y)<1&&overlaps(me,{x:o.x,z:o.z,c:Math.cos(o.rot),s:Math.sin(o.rot),w:.5,d:.75})))return null;
        return {cost:priceOf(id),item:keep,hook:forward=>replay([forward?[null,keep]:[keep,null]])};
    }
    // Сдвиг стены: двери, окна и картины едут с ней. Мебель, которую стена задевает, отъезжает
    // внутрь комнаты ровно настолько, чтобы встать к стене вплотную; если там занято — на ближайшее
    // свободное место этой же комнаты. Возвращает действие для истории или null, если вещь не помещается.
    // 22.12.2026: раньше всё сдвигалось на полный шаг, и кровать проходила сквозь дальнюю стену на улицу.
    function planShift(run,n,wallEdits,landEdits){
        const {axis,line,from,to}=run,alongX=axis==='x',keyOf=(a,l)=>alongX?wallKey(a,l,'x'):wallKey(l,a,'z');
        const keys=new Map();for(let a=from;a<=to;a++)keys.set(keyOf(a,line),keyOf(a,line+n));
        const walls=new Map(earth.walls),land=new Map(landEdits.map(([k,,v])=>[k,v]));
        for(const [k,,v] of wallEdits)if(v)walls.set(k,v);else walls.delete(k);
        const slab=(x,z)=>{x=Math.round(x);z=Math.round(z);const k=x+','+z;return land.has(k)?land.get(k):earth.foundationAt(x,z);};
        const edge=line-.5,dir=Math.sign(n),far=Math.abs(n),a0=alongX?'z':'x';
        const moves=new Map(),free=[];
        const put=(item,v)=>moves.set(item,{...record(item),...v});
        for(const item of placed){
            if(item.wall?.some(k=>keys.has(k))||item.mount&&keys.has(item.mount)){
                put(item,{[a0]:item[a0]+n,['p'+a0]:item['p'+a0]===undefined?undefined:item['p'+a0]+n,
                    wall:item.wall?item.wall.map(k=>keys.get(k)??k):null,mount:keys.get(item.mount)??item.mount});
                continue;
            }
            if(item.wall||item.mount||!item.size)continue;
            if(stepMaterials[item.id]){
                const e=porchEdge(item);
                if(keys.has(wallKey(Math.round(e.x),Math.round(e.z),e.dx?'z':'x')))put(item,{[a0]:item[a0]+n,['p'+a0]:item['p'+a0]===undefined?undefined:item['p'+a0]+n,steps:true});
                continue;
            }
            if(Math.abs(item.y-run.deck)>wallHeight)continue;
            const f=footprint(item),c=Math.abs(f.c),s=Math.abs(f.s);
            const half=alongX?f.w*s+f.d*c:f.w*c+f.d*s,wide=alongX?f.w*c+f.d*s:f.w*s+f.d*c;
            const along=alongX?item.x:item.z,across=(item[a0]-edge)*dir;
            if(along+wide<from-.5||along-wide>to+.5||kindOf(item.id)==='tabletop'&&!onFloor(item))continue;
            const need=far+wallWidth/2+half+.01-across;
            if(across<0){if(across>=-.9)free.push({item,by:far});}       // стояла у стены с той стороны, откуда она уходит
            else if(across<=.9)free.push({item,by:Math.max(far,need)});
            else if(need>0)free.push({item,by:need});
        }
        const gone=new Set([...moves.keys(),...free.map(f=>f.item)]),set=[];
        const fits=o=>{
            const under=slab(o.x,o.z),was=earth.foundationAt(o.item.x,o.item.z);
            if(!!under!==!!was||under&&Math.abs(under.deck-was.deck)>.05)return false;
            if(!clearsWalls(o,walls.values()))return false;
            if(kindOf(o.id)==='ceiling')return !placed.concat(set).some(b=>b!==o.item&&!(gone.has(b))&&kindOf(b.id)==='ceiling'&&overlaps(footprint(o),footprint(b)));
            return !placed.some(b=>!gone.has(b)&&occupied(o,b))&&!set.some(b=>occupied(o,b));
        };
        // Клетки той же комнаты после сдвига: за новую стену вещь не выкидываем.
        const room=(x,z)=>{
            const seen=new Set([x+','+z]),queue=[[x,z]];
            while(queue.length&&seen.size<400){
                const [cx,cz]=queue.shift();
                for(const [k,nx,nz] of [[wallKey(cx,cz,'x'),cx,cz-1],[wallKey(cx,cz+1,'x'),cx,cz+1],[wallKey(cx,cz,'z'),cx-1,cz],[wallKey(cx+1,cz,'z'),cx+1,cz]])
                    if(!walls.has(k)&&slab(nx,nz)&&!seen.has(nx+','+nz)){seen.add(nx+','+nz);queue.push([nx,nz]);}
            }
            return seen;
        };
        for(const {item,by} of free){
            const o={...record(item),item,size:item.size},ahead=(item[a0]-edge)*dir>=0;
            o[a0]=item[a0]+dir*by;
            // Чужая сторона стены: улица или соседняя комната. Перила ходят со стеной как есть.
            if(!railingIds.includes(o.id)&&!fits(o)){
                const start=alongX?[Math.round(Math.min(to,Math.max(from,item.x))),ahead?line+n-(dir<0?1:0):line+n-(dir>0?1:0)]
                    :[ahead?line+n-(dir<0?1:0):line+n-(dir>0?1:0),Math.round(Math.min(to,Math.max(from,item.z)))];
                if(!slab(...start)){if(!earth.foundationAt(item.x,item.z)&&clearsWalls(o,walls.values())){set.push(o);continue;}return null;}
                const inside=room(...start),spots=[];
                for(const k of inside){
                    const [x,z]=k.split(',').map(Number);
                    for(const dx of [-.25,0,.25,.5])for(const dz of [-.25,0,.25,.5])spots.push([x+dx,z+dz,Math.hypot(x+dx-o.x,z+dz-o.z)]);
                }
                const spot=spots.sort((p,q)=>p[2]-q[2]).find(([x,z])=>inside.has(Math.round(x)+','+Math.round(z))&&fits({...o,x,z}));
                if(!spot)return null;
                [o.x,o.z]=spot;
            }
            o.px=o.x;o.pz=o.z;set.push(o);
        }
        for(const o of set){
            const {item}=o,riders=ridersOf(item);
            put(item,{x:o.x,z:o.z,px:o.px,pz:o.pz});
            for(const {o:r} of riders)put(r,{x:r.x+o.x-item.x,z:r.z+o.z-item.z,px:r.x+o.x-item.x,pz:r.z+o.z-item.z});
        }
        if(!moves.size)return undefined;
        let ends=null;
        return forward=>{
            if(ends){replay(ends.map(([a,b])=>forward?[a,b]:[b,a]));return;}
            const pairs=[...moves].map(([item,to])=>[item,record(item),to]);
            for(const [item] of pairs)closeWall(item);
            for(const [item,,to] of pairs){
                const {steps,...place}=to;Object.assign(item,place);
                if(steps)refitPorch(item);
                pose(item);if(item.wall)openWall(item);
            }
            ends=pairs.map(([item,was])=>[was,record(item)]);
            save();
        };
    }
    // Check the actual supporting tile. Rounding a railing to the outside
    // cell misses two sides of the house. A porch centre can be metres away.
    function onCells(cells,items=placed){
        const keys=new Set(cells.map(c=>c.x+','+c.z));
        const has=(x,z)=>keys.has(Math.round(x)+','+Math.round(z));
        return items.some(o=>{
            if(o.mount||o.wall)return false;   // висит на стене или стоит в ней, а не на полу
            if(stepMaterials[o.id]){
                const e=porchEdge(o);
                return has(e.x+e.dx*.5,e.z+e.dz*.5);
            }
            if(railingIds.includes(o.id)){
                const dx=Math.round(Math.sin(o.rot))*.5,dz=Math.round(Math.cos(o.rot))*.5;
                const supports=[-1,1].map(s=>earth.foundationAt(o.x+dx*s,o.z+dz*s))
                    .filter(c=>c&&Math.abs(c.deck-o.y)<.01);
                return supports.length>0&&supports.every(c=>has(c.x,c.z));
            }
            return has(o.x,o.z);
        });
    }
    globalThis.furnitureOnCells=cells=>onCells(cells,placed.filter(o=>!railingIds.includes(o.id)));
    // Also check the reverse order of construction, e.g. a wall added
    // after a railing, or extending a foundation into an existing flight.
    if(earth.buildingChecks)Object.assign(earth.buildingChecks,{
        onCells:cells=>onCells(cells),hungOn,planShift,rimRails,railsOn,stairTo,
        // Свою дверь или окно можно снести сразу вместе со стеной, не продавая отдельно.
        sellsDoor:key=>placed.some(o=>o.wall?.includes(key)&&mineAt(o)),
        blocksTile(x,z){
            return placed.some(o=>stepMaterials[o.id]&&overlaps(footprint(o),{x,z,w:.5,d:.5,c:1,s:0}));
        },
        blocksWall(w){
            const b=wallBounds(w);
            return placed.some(o=>{
                if(!railingIds.includes(o.id)&&!stepMaterials[o.id]&&!stairIds.includes(o.id))return false;
                if(w.deck>o.y+o.size.y+.01||w.deck+(w.ceiling??wallHeight)<=o.y)return false;
                if(stepMaterials[o.id]&&Math.abs(w.deck-o.y-o.rise)<.01){
                    const e=porchEdge(o);
                    return !w.gate&&e.x===b.x&&e.z===b.z;
                }
                return overlaps(footprint(o),{x:b.x,z:b.z,w:b.width/2,d:b.depth/2,c:1,s:0});
            });
        }
    });
    const ready=buildMenu().then(restoreAll).catch(e=>console.warn('furniture',e));
    function exit(){drop();shopping=false;shelf.hidden=true;cancelGhost();selected=null;editing=false;bar.hidden=true;}
    // Only one bottom panel at a time: another panel opening closes this one.
    document.addEventListener('ui-mode',e=>{if(e.detail==='catalog')sellLoose();});
    document.addEventListener('ui-mode',e=>{if(e.detail!=='furniture'&&(editing||ghost||!shelf.hidden))exit();});
    // Replace every placed item with the saved list (used when another player changes the house).
    // 21.12.2026 «мебель одна на другой»: два обновления мира подряд (вход + сохранение,
    // зашёл друг) запускали две перезагрузки сразу. Обе очищали список, обе добавляли вещи —
    // каждая вещь стояла дважды. Теперь перезагрузки идут строго по очереди.
    let reloading=Promise.resolve();
    function reload(){const run=()=>reloadNow();return reloading=reloading.then(run,run);}
    async function reloadNow(){
        // wait for the first load to finish, or its items would be added on top of the new list
        await ready;
        for(const item of placed){root.remove(item.obj);releaseSteps(item);if(item.wall)for(const k of item.wall)wallOpenings.delete(k);}
        placed=[];selected=null;await restoreAll();
        // 20.12.2026 «душ раздвоился»: если вещь как раз переставляют, а мир обновился (зашёл
        // друг, пришло сохранение), старая копия вернулась бы из памяти и осталась рядом с новой.
        const f=ghost?.from;
        if(f){const twin=placed.find(o=>o.id===f.id&&Math.abs(o.x-f.x)<.01&&Math.abs(o.z-f.z)<.01);
            if(twin){root.remove(twin.obj);releaseSteps(twin);closeWall(twin);placed=placed.filter(o=>o!==twin);}}
    }
    // Что стоит на полу и мешает пройти (для общих столкновений collision.js):
    // мебель и перила. По ступеням и середине лестничного пролёта можно пройти.
    function solids(x0,z0,x1,z1,out){
        for(const o of placed){
            const kind=kindOf(o.id);if((kind!=='free'&&kind!=='wallBack')||!o.size||o.size.y<.2||parkingIds.includes(o.id))continue;
            const half=Math.hypot(o.size.x,o.size.z)/2;if(o.x+half<x0||o.x-half>x1||o.z+half<z0||o.z-half>z1)continue;
            if(o.id==='pet_kennel'){
                // Leave a traversable doorway for the pet, with solid sides and back.
                const rot=o.rot||0,c=Math.cos(rot),s=Math.sin(rot);
                const wall=(x,z,hw,hd)=>out.push({x:o.x+c*x+s*z,z:o.z-s*x+c*z,hw,hd,rot,tag:'furniture'});
                wall(0,-.49,.55,.025);
                for(const side of [-1,1]){
                    wall(side*.55,0,.025,.51);
                    wall(side*.40,.49,.15,.025);
                }
                continue;
            }
            if(stairIds.includes(o.id)){
                // Свободная дорожка по ступеням, отдельные боковые препятствия.
                const rot=o.rot||0;
                for(const side of [-1,1]){
                    const offset=side*(stairWidth/2+.025);
                    out.push({x:o.x+Math.cos(rot)*offset,z:o.z-Math.sin(rot)*offset,
                        hw:.026,hd:o.run/2,rot,tag:'furniture'});
                }
                continue;
            }
            // Подъёмник для машины (garage.js): твёрдые только две стойки, между ними въезжают.
            if(globalThis.carLiftSolids?.(o,out))continue;
            // модель чуть меньше своей рамки (ножки, спинки), поэтому 0.9
            out.push({x:o.x,z:o.z,hw:Math.max(.08,o.size.x*.45),hd:Math.max(.08,o.size.z*.45),rot:o.rot||0,tag:'furniture'});
        }
    }
    // Для меню действий (object-acts.js): какой предмет под пальцем, открыть его перестановку.
    function hitTest(ray,limit=Infinity){
        if(!placed.length)return null;
        const hit=ray.intersectObject(root,true).find(visibleHit);
        if(!hit||hit.distance>limit)return null;
        let o=hit.object;while(o.parent&&o.parent!==root)o=o.parent;
        const item=placed.find(p=>p.obj===o);
        return item?{item,distance:hit.distance}:null;
    }
    function pick(ray,groundHit){
        return hitTest(ray,groundHit?ray.ray.origin.distanceTo(groundHit)+.05:Infinity)?.item||null;
    }
    function select(item){if(!placed.includes(item)||!item.obj.visible)return;if(!mineAt(item)){message(foreign);return;}selected=item;editing=true;shelf.hidden=true;showBar('selected',catalog.find(c=>c.id===item.id)?.name||item.id);}
    const nameOf=id=>catalog.find(c=>c.id===id)?.name||'';
    // Ступеньки у дома: по ним поднимаются (physics.js считает высоту каждой ступени).
    // Опора обеих ног запрашивается много раз в одном кадре. При добавлении
    // меняется длина массива, при удалении и загрузке меняется сам массив.
    let stepSource,stepCount=-1,stairs=[];
    let lastTerrain=earth.terrainRevision,lastTiles=earth.landscape?.size,lastBuild=(earth.landRevision??earth.revision);
    function steps(){
        if(stepSource!==placed||stepCount!==placed.length){
            stepSource=placed;stepCount=placed.length;
            stairs=placed.filter(o=>o.size&&(kindOf(o.id)==='steps'||stairIds.includes(o.id)));
        }
        const revision=earth.terrainRevision,tiles=earth.landscape?.size;
        if(revision!==lastTerrain||tiles!==lastTiles||(earth.landRevision??earth.revision)!==lastBuild){
            const terrainChanged=revision!==lastTerrain||tiles!==lastTiles;
            const area=terrainChanged&&tiles===lastTiles&&placed.length&&earth.machineBoundsSince?.(lastTerrain);
            if(terrainChanged)settleAll(area||null);   // копнули рядом — вещь опускается вместе с землёй
            lastTerrain=revision;lastTiles=tiles;lastBuild=(earth.landRevision??earth.revision);
            for(const o of stairs){
                if(o===dragging?.item)continue;
                if(stepMaterials[o.id]){
                    if(!terrainChanged)continue;
                    if(area){
                        const e=porchEdge(o),reach=maxSteps*.28+1;
                        if(e.x<area.x0-reach||e.x>area.x1+reach||e.z<area.z0-reach||e.z>area.z1+reach)continue;
                    }
                    refitPorch(o);pose(o);
                }else if((earth.foundationAt(o.x,o.z)?.ceiling??wallHeight)!==o.rise)pose(o);
            }
        }
        return stairs;
    }
    let transition=null,fade=null,looseAt,looseList,quiet=0,balconySeen,loaded=false;ready.then(()=>{loaded=true;});
    const motions=new WeakMap();
    // Двери открываются сами, когда житель подходит (из правки ChatGPT 3c5febe).
    function door(item){
        if(!item?.obj?.visible||!item.id.startsWith('door_'))return null;
        if(!motions.has(item.obj))motions.set(item.obj,createDoorMotion(item));
        return motions.get(item.obj);
    }
    return {onWallKey,takeYardChange(){const b=yardChange;yardChange=null;return b;},yardLamps:height=>yard?yard.lights(placed,earth,height):[],
        door,ready,reload,storage,tap,grab,dragTo,drop,get dragging(){return !!dragging;},get ghost(){return ghost;},exit,solids,steps,pick,hitTest,select,nameOf,get items(){return placed;},get active(){return editing||!!ghost;},setFocus(fn){focusPoint=fn;},
        // walls taken away by the builder close their door or window too
        update(dt=0,walker,level=null,next=null,operator=null,pets=null){
            steps();
            // Дом с сервера уже пришёл, ребёнок ничего не держит в руках: самое время для старых балконов.
            if((quiet=editing||ghost||dragging||!loaded||globalThis.Homestead?.loaded===false?0:quiet+dt)>4&&balconySeen!==earth.landscape.size){
                balconySeen=earth.landscape.size;railOldBalconies();
            }
            if(next!==transition){
                fade?.clear();transition=next;
                fade=next?floorFade():null;
                if(next)for(const item of placed){
                    if(item.obj&&hiddenByLevel(item,next.lower)&&!hiddenByLevel(item,next.upper))
                        item.obj.traverse(o=>{if(o.isMesh)fade.add(o);});
                }
            }
            if(next)fade.update(next.alpha);
            const changed=level!==slice;slice=level;
            // Cancel a move before updating visibility so its original is restored on the right floor.
            if(changed&&ghost&&((ghost.from&&hiddenByLevel(ghost.from))||(ghost.obj&&hiddenByLevel(ghost))))exit();
            const low=globalThis.loweredWalls;
            if(looseAt!==(earth.landRevision??earth.revision)||looseList!==placed){
                looseAt=(earth.landRevision??earth.revision);looseList=placed;
                for(const o of placed)if(kindOf(o.id)==='wallHang'&&looseItem(o)){o.loose=true;o.obj.visible=false;}
                    else if(o.loose){o.loose=false;o.obj.visible=true;}
            }
            for(const item of placed)if(item.obj&&!item.loose&&(item.wall||item.mount||slice||changed)){
                if(item.wall||item.mount)alignToWall(item);
                item.obj.visible=!hiddenByLevel(item)&&!(item.mount&&low?.has(item.mount));
                if(!item.obj.visible||!item.wall)continue;
                const lowered=!!low?.size&&item.wall.some(k=>low.has(k)),motion=door(item);
                item.obj.visible=!!motion||!lowered;
                motion?.update(dt,walker,lowered,operator,pets);
            }
            if(selected&&!selected.obj.visible)exit();
            for(const item of [...placed])if(item.wall&&!item.wall.every(k=>earth.walls.has(k))){root.remove(item.obj);closeWall(item);placed=placed.filter(o=>o!==item);save();}}};
}
