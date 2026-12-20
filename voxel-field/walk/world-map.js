'use strict';

// Оба атласа читают мир целиком, включая места за пределами загруженных 3D-чанков.
// В сохранении отдельной копии карты нет. read() вызывается только у открытой карты.
function createWorldAtlas(sources){
    const {plan,earth,sites=[],estate,farm,orchard,furniture}=sources;
    let stamp,previous;
    function read(){
        const business=estate?.lots().business.filter(l=>l.shop)||[];
        // Для объектов без счётчика версии важны перемещения и замены при прежнем размере.
        // Не сериализуем модели Three.js, остатки товаров и прочее состояние симуляции.
        const next=JSON.stringify([plan?.revision,earth?.revision,earth?.terrainRevision,earth?.wildRevision,
            earth?.landscape.size,earth?.walls.size,earth?.felled.size,earth?.beds.size,
            sites.map(s=>[s.id,s.name,s.place,s.x,s.z]),
            sources.landmarks?.map(p=>[p.id,p.name,p.x,p.z,p.w,p.d,p.h,p.r,p.color]),
            sources.piers?.map(p=>[p.x0,p.x1,p.z,p.deck]),
            business.map(l=>[l.id,l.x,l.z,l.yaw,l.shop.kind]),
            farm?.coops.map(c=>[c.x,c.z,c.yaw]),
            farm&&Array.from(farm.fences.values(),f=>[f.x,f.z,f.axis,f.gate,f.style]),
            orchard?.trees.map(t=>[t.x,t.z,t.kind]),
            furniture?.items.map(i=>[i.id,i.x,i.z,i.rot,i.y])]);
        if(previous&&next===stamp)return previous;
        previous=worldMapData(sources,business);
        stamp=next;
        return previous;
    }
    return {read};
}

function worldMapData({plan,earth,sites=[],farm,orchard,furniture,shops,piers=[],landmarks=[]},business=[]){
    const places=[],parts=[],roads=[];
    const place=(id,kind,name,x,z,h=0,site)=>places.push({id,kind,name,x,z,h,site});
    function part(kind,o,w,d,h,color,y,shape='box'){
        parts.push({kind,x:o.x,z:o.z,r:o.r||0,w,d,h,color,y,shape});
    }
    for(const s of sites)place('quarry:'+s.id,'quarry',s.name,s.x,s.z,0,s);
    if(plan){
        for(const r of [...plan.roads,...plan.live.roads]){
            const color=r.kind==='dirt'||r.kind==='trail'?'#be9765':'#62696b';
            // За мостом улица принадлежит редактору. Не оставлять под ней
            // старый асфальт, если улицу перенесли или удалили.
            const samples=r.samples===plan.samples?r.samples.filter(p=>p.x<=plan.street.x0+.01):r.samples;
            roads.push({samples,width:r.half*2,color});
        }
        for(const b of plan.buildings){
            const o=b.item,{w,d}=plan.dims(o);
            const address=plan.address?.(o);
            const hue={help:'#f3a694',business:'#94b9ce',homes:'#eacb91',trade:'#90caaa',culture:'#c6accd'};
            part('building',o,w,d,b.h,hue[address?.kind]||'#f4e4c8');
            place('city:'+o.id,'building',address?.title||o.name||b.name,o.x,o.z,b.h);
            if(address)places[places.length-1].address=address;
            places[places.length-1].footprint={w,d,r:o.r||0};
            parts[parts.length-1].placeId='city:'+o.id;
        }
        const sizes={lamp:[.3,.3,3.8],bench:[2,.65,.85],bin:[.6,.6,1],planter:[1,1,.7],
            table:[1.4,1.4,1],crossing:[3,7,.1],sign:[.4,.4,2],board:[2.6,.5,2.2]};
        for(const o of plan.layout.items){
            if(o.t==='road'||o.t==='model'||o.t==='building')continue;
            if(o.t==='area')part('area',o,o.w,o.d,.24,'#d6c6aa');
            else if(o.t==='fountain'){
                part(o.t,o,6,6,1,'#60bcd4',undefined,'round');
                place('city:'+o.id,'landmark','Фонтан',o.x,o.z,1);
            }else{
                part(o.t,o,...(sizes[o.t]||[o.w||1,o.d||1,o.h||1]),o.t==='crossing'?'#fff4de':'#966943');
                const name=o.name||(o.t==='board'?'Доска объявлений':'');
                if(name)place('city:'+o.id,'landmark',name,o.x,o.z,2);
            }
        }
        for(const [kind,x,z] of plan.layout.plants){
            const spec=plan.plantKinds[kind],rock=spec.src==='rock',large=!!spec.solid;
            const w=large?rock?1.5:3:.85;
            part('plant',{x,z},w,w,large?rock?1:5:.55,rock?'#979088':'#428346',undefined,'crown');
        }
    }
    for(const l of business){
        const shop=shops?.[l.shop.kind];
        part('shop',{...l,r:l.yaw},4,3,3,shop?.awning?.[0]||'#bd6736');
        place('shop:'+l.id,'shop',shop?.name||'Лавка',l.x,l.z,3);
    }
    for(const p of landmarks){
        part('landmark',p,p.w,p.d,p.h,p.color);
        place('landmark:'+p.id,'landmark',p.name,p.x,p.z,p.h);
    }
    for(const p of piers){
        const x=(p.x0+p.x1)/2;
        part('pier',{x,z:p.z},Math.abs(p.x1-p.x0),2.5,.36,'#cd9359',p.deck-.12);
        place('pier:'+p.z,'landmark','Мостки для рыбалки',x,p.z);
    }
    for(const c of farm?.coops||[]){
        const x=c.x+.5,z=c.z+.5;
        part('coop',{x,z,r:c.yaw*Math.PI/2},2,2,2,'#bc6942');
        place('coop:'+x+','+z,'coop','Курятник',x,z,2);
    }
    for(const f of farm?.fences.values()||[]){
        const b=wallBounds(f);
        part('fence',b,b.width,b.depth,1.3,f.gate?'#e4bf7a':'#845731');
    }
    for(const t of orchard?.trees||[])part('tree',t,3,3,4,'#77a23d',undefined,'crown');
    for(const i of furniture?.items||[]){
        if(i.size)part('item',{x:i.x,z:i.z,r:i.rot},i.size.x,i.size.z,i.size.y,'#be9773',i.y);
    }
    if(earth){
        const foundations=new Map(),edged=new Set();
        for(const b of earth.beds.values())part('bed',b,1,1,.28,b.crop?'#639336':'#885e3b');
        for(const cell of earth.landscape.values()){
            if(cell.type==='foundation'){
                foundations.set(cell.x+','+cell.z,cell);
                part('foundation',cell,1,1,.5,'#f2c28b',cell.deck-.4);
            }else if(cell.type==='willow')part('tree',cell,3,3,5,'#70a14b',undefined,'crown');
            else part('garden',cell,1,1,.28,/path/i.test(cell.type)?'#c09a70':'#89b557');
        }
        for(const w of earth.walls.values()){
            const b=wallBounds(w);
            part('wall',b,b.width,b.depth,wallHeight,'#d46641',w.deck);
            edged.add(w.x+','+w.z);
            edged.add((w.x-(w.axis==='z'?1:0))+','+(w.z-(w.axis==='x'?1:0)));
        }
        // Соседние клетки одного дома получают одну подпись. Сам контур, в том
        // числе дворы, пристройки и Г-образные комнаты, остаётся поклеточным.
        for(const [key,seed] of foundations){
            const cells=[seed];foundations.delete(key);
            let x=0,z=0,walled=false;
            for(let i=0;i<cells.length;i++){
                const c=cells[i];x+=c.x;z+=c.z;
                if(edged.has(c.x+','+c.z))walled=true;
                for(const k of [(c.x-1)+','+c.z,(c.x+1)+','+c.z,c.x+','+(c.z-1),c.x+','+(c.z+1)]){
                    const n=foundations.get(k);
                    if(n){foundations.delete(k);cells.push(n);}
                }
            }
            place('house:'+key,'house',walled?'Дом':'Фундамент',x/cells.length,z/cells.length,walled?wallHeight:0);
        }
    }
    return {places,parts,roads,cityRevision:plan?.revision,terrainRevision:earth?.terrainRevision,
        wildRevision:earth?.wildRevision,felled:earth?.felled};
}

// Простая объёмная модель в масштабе карты. Стоимость отрисовки зависит от числа
// типов геометрии, а не от количества клеток, заборов и предметов на участках.
function mapStructures(T,data,height){
    const group=new T.Group(),dummy=new T.Object3D(),color=new T.Color();
    const batches={box:[],crown:[],round:[],roof:[]};
    for(const p of data.parts){
        const y=p.y??height(p.x,p.z);
        batches[p.shape].push({...p,y});
        if(p.kind==='building'||p.kind==='coop'||p.kind==='shop'){
            // Facade details use the box batch. All pitched roofs share one closed prism.
            const c=Math.cos(p.r),s=Math.sin(p.r);
            const piece=(dx,dz,base,w,d,h,color)=>batches.box.push({
                placeId:p.placeId,x:p.x+c*dx+s*dz,z:p.z+c*dz-s*dx,r:p.r,y:y+base,w,d,h,color
            });
            const shade=['#a75339','#495e6b','#bd6d47','#687785'][Math.abs(Math.round(p.x*3+p.z))%4];
            const h=p.h;
            piece(0,0,h,p.w+.32,p.d+.32,.32,'#f3dbad');
            if(h<11&&p.d<17){
                const half=p.d/2+.32,rise=Math.min(2,half*.44);
                batches.roof.push({...p,w:p.w+.65,d:half*2,y:y+h+.3,h:rise,color:shade});
                piece(0,0,h+.2,p.w+.65,half*2,.13,shade);
                if(p.w>5)piece(-p.w*.3,0,h+.22,.72,.75,rise+.65,'#84604c');
            }else{
                piece(0,0,h+.32,p.w+.24,p.d+.24,.26,'#687b80');
                piece(p.w*.18,0,h+.58,p.w*.38,p.d*.45,.7,'#b2bcb4');
            }
            if(p.kind==='building'){
                const floors=Math.max(1,Math.round(h/3.5));
                for(let level=0;level<floors;level++){
                    const base=h*(level+.39)/floors;
                    for(const side of [-1,1])piece(side*p.w*.28,p.d/2,base,p.w*.27,.12,1.05,'#477183');
                    piece(0,-p.d/2,base,p.w*.76,.12,1.05,'#547683');
                    for(const side of [-1,1])piece(side*p.w/2,0,base,.12,p.d*.57,1.05,'#57798a');
                }
                piece(0,p.d/2,0,1.35,.18,2.25,'#724635');
                piece(0,p.d/2+.45,2.35,2.35,1.12,.23,shade);
            }
        }
    }
    // Turn samples into narrow strips, preserving the height of bridges over water.
    for(const road of data.roads){
        let a=road.samples[0];
        if(!a)continue;
        const level=p=>p.bridge?p.y:height(p.x,p.z);
        let y=level(a);
        for(let i=1;i<road.samples.length;i++){
            const b=road.samples[i],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
            if(len<1.9&&i<road.samples.length-1)continue;
            const end=level(b);
            if(len>0)batches.box.push({x:(a.x+b.x)/2,z:(a.z+b.z)/2,y:(y+end)/2-.15,
                r:Math.atan2(dx,dz),slope:Math.atan2(y-end,len),w:road.width,d:Math.hypot(len,end-y)+.18,h:.55,color:road.color});
            if(a.bridge&&b.bridge&&len>0){
                for(const side of [-1,1]){
                    const offset=side*(road.width/2-.28)/len;
                    batches.box.push({x:(a.x+b.x)/2+dz*offset,z:(a.z+b.z)/2-dx*offset,
                        r:Math.atan2(dx,dz),y:(y+end)/2+.38,w:.19,d:len+.05,h:.65,color:'#d6bc8e'});
                }
            }
            a=b;y=end;
        }
    }
    function gable(){
        const geo=new T.BufferGeometry();
        geo.setAttribute('position',new T.Float32BufferAttribute([
            -.5,-.5,-.5, .5,-.5,-.5, .5,-.5,.5, -.5,-.5,.5, -.5,.5,0, .5,.5,0
        ],3));
        geo.setIndex([0,1,2,0,2,3, 3,2,5,3,5,4, 1,0,4,1,4,5, 0,3,4,2,1,5]);
        const flat=geo.toNonIndexed();flat.computeVertexNormals();
        return flat;
    }
    for(const [shape,parts] of Object.entries(batches)){
        if(!parts.length)continue;
        const geo=shape==='crown'?new T.IcosahedronGeometry(.5,0):
            shape==='round'?new T.CylinderGeometry(.5,.5,1,16):shape==='roof'?gable():new T.BoxGeometry();
        const mesh=new T.InstancedMesh(geo,new T.MeshStandardMaterial({roughness:.95}),parts.length);
        mesh.castShadow=mesh.receiveShadow=true;
        if(parts.some(p=>p.placeId))mesh.userData.placeIds=parts.map(p=>p.placeId);
        parts.forEach((p,i)=>{
            dummy.position.set(p.x,p.y+p.h/2,p.z);
            dummy.rotation.set(p.slope||0,p.r,0,'YXZ');dummy.scale.set(p.w,p.h,p.d);
            dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,color.set(p.color));
        });
        group.add(mesh);
    }
    // Individual labels only fit at close range. These small points stay
    // anchored to the actual objects in a single draw call at overview scale.
    const points=[];
    for(const p of data.places){
        if(!p.site)points.push(p.x,height(p.x,p.z)+p.h+1,p.z);
    }
    if(points.length){
        const geo=new T.BufferGeometry();
        geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
        const dots=new T.Points(geo,new T.PointsMaterial({size:4,sizeAttenuation:false,
            color:0xffdd8d,toneMapped:false,depthTest:false,depthWrite:false}));
        dots.renderOrder=1;dots.name='Atlas locations';group.add(dots);
    }
    return group;
}

// На карте шаг сетки 4 м, а клетки дома по 1 м. Выровнять только вершины
// под плитами и вернуть исходные высоты при сносе. Игровую землю не меняем.
function fitMapGround(geometry,underHouse,parts){
    const {width,widthSegments:n}=geometry.parameters,pos=geometry.attributes.position;
    const step=width/n,index=x=>(x+width/2)/step;
    let changed=underHouse.size>0;
    for(const [i,y] of underHouse)pos.setY(i,y);
    underHouse.clear();
    for(const p of parts){
        if(p.kind!=='foundation')continue;
        const x0=Math.max(0,Math.floor(index(p.x-.5))),x1=Math.min(n,Math.ceil(index(p.x+.5)));
        const z0=Math.max(0,Math.floor(index(p.z-.5))),z1=Math.min(n,Math.ceil(index(p.z+.5)));
        for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
            const i=z*(n+1)+x,y=pos.getY(i),limit=p.y+p.h-.2;
            if(y<=limit)continue;
            if(!underHouse.has(i))underHouse.set(i,y);
            pos.setY(i,limit);changed=true;
        }
    }
    if(changed){pos.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingSphere();}
}
