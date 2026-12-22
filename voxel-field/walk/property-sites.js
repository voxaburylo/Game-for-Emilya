'use strict';

// Свободные площадки за пределами участков жителей и старых торговых мест.
// Места для карты и для столкновений должны иметь одни и те же размеры.
function propertySites(family){
    const sites=[];
    for(const [id,s] of Object.entries(PropertyBook.catalog)){
        if(s.x===undefined)continue;
        const rooms=s.team?Math.min(2,Math.max(0,family.properties?.[id]?.rooms|0)):0;
        sites.push({id,name:s.name,x:s.x,z:s.z,w:5.2+rooms*1.4,d:4,h:4.4,color:s.color,rooms});
    }
    return sites;
}

function apartmentItem(spec,plan){
    if(!spec?.model&&!spec?.addressId)return null;
    return plan.layout.items.find(o=>!o.use&&(spec.model?o.t==='model'&&o.m===spec.model:
        o.t==='building'&&o.s==='house'&&o.id===spec.addressId))||null;
}

function propertyEntrance(spec,city,plan){
    if(spec.door){
        const d=city.doors.find(d=>d.b.s===spec.door);
        return d&&{x:d.x+d.ox*2.1,z:d.z+d.oz*2.1,yaw:Math.atan2(-d.ox,-d.oz)};
    }
    if(spec.model||spec.addressId){
        const o=apartmentItem(spec,plan);
        if(!o)return null;
        const depth=plan.dims(o).d/2+2;
        return {x:o.x+Math.sin(o.r)*depth,z:o.z+Math.cos(o.r)*depth,yaw:o.r+Math.PI};
    }
    return {x:spec.x,z:spec.z+4,yaw:Math.PI};
}

// По одному сеточному объекту на здание. Плинтус уходит в склон. Фасад,
// пристройки, оборудование и крыша рисуются за один вызов без новых текстур.
function propertyBuilding(T,site,gear){
    const {id,w,color,rooms}=site,half=w/2;
    const barn=id==='farm',cottage=id==='cottage',mill=id==='mill',auto=id==='garage'||id==='service';
    const wall=new T.Color(color),trim=0xffedc7,wood=0x895536,dark=0x423a36;
    const roof=cottage?0x537568:barn?0x593d37:0x3e535b;
    const positions=[],normals=[],colors=[],point=new T.Vector3(),normal=new T.Vector3(),rotation=new T.Euler();
    const cube=new T.BoxGeometry(),round=new T.CylinderGeometry(.5,.5,1,14);
    function part(g,x,y,z,a,b,c,tint,rx=0,rz=0){
        const col=new T.Color(tint);
        rotation.set(rx,0,rz);
        const p=g.attributes.position,n=g.attributes.normal;
        for(const i of g.index.array){
            point.fromBufferAttribute(p,i);point.set(point.x*a,point.y*b,point.z*c).applyEuler(rotation);
            normal.fromBufferAttribute(n,i).applyEuler(rotation);
            positions.push(x+point.x,y+point.y,z+point.z);
            normals.push(normal.x,normal.y,normal.z);colors.push(col.r,col.g,col.b);
        }
    }
    const box=(...args)=>part(cube,...args);
    const peak=auto ? .52 : 1.26,slope=Math.atan2(peak,half);
    box(0,-.38,0,w+.08,1.04,4.07,0x857967);
    box(0,1.53,0,w,2.8,4,wall);
    for(let i=0;i<11;i++)box(0,2.93+peak*(i+.5)/11,0,w*(1-i/11),peak/11+.003,4,wall);
    const length=Math.hypot(half,peak)+.34;
    for(const s of [-1,1]){
        const side=(half+.23)*.5*s;
        for(let i=0;i<13;i++){
            box(side,2.93+peak*.5,-2.15+i*.358,length,.16,.37,i%2?roof:new T.Color(roof).multiplyScalar(.91),0,-s*slope);
        }
        box(side,2.87+peak*.5,2.32,length,.16,.12,trim,0,-s*slope);
        for(const z of [-1.96,1.96])box(s*(half-.05),1.53,z,.16,2.86,.19,trim);
        for(const z of [-.96,.96]){
            box(s*half,1.76,z,.09,1.28,1.08,trim);
            box(s*(half+.06),1.76,z,.06,1.1,.88,0x3e666a);
            box(s*(half+.1),1.76,z,.04,.055,.92,trim);
        }
    }
    box(0,2.99+peak,0,.22,.16,4.7,roof);
    box(0,2.85,2,w,.13,.14,trim);
    // Передняя стена с воротами или дверью и оконными переплётами.
    const span=cottage?1.04:auto?2.9:2.14;
    box(0,1.22,2.03,span+.2,2.4,.12,trim);
    box(0,1.2,2.11,span,2.28,.1,cottage?0x285e51:auto?0xa4b5b0:wood);
    if(auto)for(let i=0;i<7;i++)box(0,.31+i*.295,2.18,span,.036,.04,0x667879);
    else if(cottage){
        box(0,1.78,2.19,.68,.64,.04,0xa3c9c3);
        box(.36,1.11,2.21,.09,.12,.08,0xffc149);
        box(-1.28,3.72,-.6,.48,1.28,.56,wood);box(-1.28,4.36,-.6,.62,.16,.7,dark);
    }else for(const s of [-1,1]){
        box(0,1.22,2.18,.07,2.26,.06,trim);
        box(s*.5,1.17,2.19,.1,2.34,.05,trim,0,s*.404);
    }
    for(const s of [-1,1]){
        const x=(half+span/2)*s/2;
        const a=Math.min(1.15,half-span/2-.35);
        box(x,1.67,2.04,a,1.17,.09,trim);
        box(x,1.67,2.1,a-.14,1,.05,0x3c5a63);
        box(x,1.88,2.14,a-.14,.05,.04,trim);
        box(x,1.67,2.15,.05,1,.04,trim);
        if(cottage||barn){
            box(x,1.05,2.18,a+.08,.19,.32,wood);
            for(let i=-1;i<=1;i++)box(x+i*.28,1.23,2.21,.21,.21,.23,i?0x63863f:0xe6ac3c);
        }
    }
    if(mill)for(let i=0;i<5;i++){
        const x=-half+.95+(i%3+(i>2 ? .5 : 0))*.38,y=i<3 ? .32 : .67;
        part(round,x,y,2.31,.38,1.22,.38,wood,Math.PI/2);
        part(round,x,y,2.93,.31,.04,.31,0xe6c28c,Math.PI/2);
    }
    if(barn||mill)for(let i=0;i<gear;i++){
        const x=half-.56-i*.84;
        part(round,x,3.01,-1.25,.7,1.76,.7,0x9daaa0);
        part(round,x,3.91,-1.25,.8,.13,.8,roof);
    }
    if(auto)for(let i=0;i<(id==='garage'?1:gear+1);i++){
        const x=half-.48;
        part(round,x,.24+i*.25,2.42,.68,.24,.68,dark);
        part(round,x,.37+i*.25,2.42,.38,.015,.38,0x1a1b1c);
    }
    if(rooms)for(let i=0;i<rooms;i++)box((i?1:-1)*(half-.4),2.48,2.12,.48,.17,.2,0xffc261);
    cube.dispose();round.dispose();
    const g=new T.BufferGeometry();
    for(const [name,data] of [['position',positions],['normal',normals],['color',colors]])
        g.setAttribute(name,new T.Float32BufferAttribute(data,3));
    const mesh=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true}));
    mesh.name='property-'+id;mesh.castShadow=mesh.receiveShadow=true;
    return mesh;
}

function createPropertySites(THREE,scene,{earth,ground,collision,city,plan,position}){
    const sites=propertySites(earth.family),models=new Map();
    const entrance=id=>propertyEntrance(PropertyBook.catalog[id],city,plan);
    function near(id){
        const q=entrance(id),p=position();
        return !!q&&Math.hypot(p.x-q.x,p.z-q.z)<3.45;
    }
    collision.add((x0,z0,x1,z1,out)=>{
        for(const s of sites){
            const hw=s.w/2,hd=s.d/2;
            if(x0>s.x+hw||x1<s.x-hw||z0>s.z+hd+1||z1<s.z-hd)continue;
            out.push({x:s.x,z:s.z,hw,hd,rot:0,tag:s.id});
            if(s.id==='mill')out.push({x:s.x-hw+1.33,z:s.z+2.47,hw:.58,hd:.48,tag:s.id});
            if(s.id==='garage'||s.id==='service')out.push({x:s.x+hw-.48,z:s.z+2.42,r:.34,tag:s.id});
        }
    });
    // Пристройки выступают на 70 см по бокам. Не окружать стеной героя
    // или припаркованную машину, если покупка совершается из кошелька.
    function canExpand(id){
        const s=sites.find(site=>site.id===id);
        if(!s)return true;
        const p=position();
        if(Math.abs(p.x-s.x)<s.w/2+.7+collision.body&&Math.abs(p.z-s.z)<s.d/2+collision.body)return false;
        for(const side of [-1,1]){
            const x=s.x+side*(s.w/2+.35);
            for(let i=-4;i<=4;i++)if(!collision.free(x,s.z+i*.46,.349))return false;
        }
        return true;
    }
    function rebuild(){
        for(const next of propertySites(earth.family)){
            const s=sites.find(x=>x.id===next.id),old=models.get(next.id);
            const gear=Math.min(2,Math.max(0,earth.family.properties?.[s.id]?.gear|0));
            if(old&&old.userData.gear===gear&&next.rooms===s.rooms)continue;
            if(old){scene.remove(old);old.geometry.dispose();old.material.dispose();}
            Object.assign(s,next);
            const model=propertyBuilding(THREE,s,gear);
            model.userData.gear=gear;
            model.position.set(s.x,ground(s.x,s.z+2),s.z);
            models.set(s.id,model);scene.add(model);
        }
    }
    // Ступенька 6 лестницы бизнеса: вывеска с ником над входом своей компании.
    let sign=null;
    function companySign(){
        const id=PropertyBook.keys.find(k=>earth.family.properties?.[k]?.company===true)||null;
        const nick=String((typeof ResidentChoice!=='undefined'&&ResidentChoice.nick)||'').slice(0,18);
        const key=id&&id+'|'+nick;
        if(sign?.userData.key===key)return;
        if(sign){scene.remove(sign);sign.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();});sign=null;}
        if(!id)return;
        const spec=PropertyBook.catalog[id];
        let x,z,y,yaw;
        // Отдельная стойка-вывеска на тротуаре сбоку от входа: над дверью
        // её закрывают навесы и старые вывески зданий.
        let ox,oz,dx,dz;
        if(spec.door){
            const d=city.doors.find(d=>d.b.s===spec.door);
            if(!d)return;
            ox=d.ox;oz=d.oz;dx=d.x;dz=d.z;
        }else if(spec.x!==undefined){ox=0;oz=1;dx=spec.x;dz=spec.z+2;}
        else return;
        x=dx+ox*1.5-oz*3.4;z=dz+oz*1.5+ox*3.4;y=ground(x,z);yaw=Math.atan2(ox,oz);
        const c=document.createElement('canvas');c.width=512;c.height=128;
        const g=c.getContext('2d');
        g.fillStyle='#1f2a30';g.fillRect(0,0,512,128);
        g.strokeStyle='#c9a650';g.lineWidth=8;g.strokeRect(8,8,496,112);
        g.fillStyle='#f3d27a';g.textAlign='center';g.textBaseline='middle';
        const text='★ '+(nick||spec.name)+' ★';
        let size=64;g.font='800 '+size+'px Rubik, system-ui, sans-serif';
        while(size>28&&g.measureText(text).width>470){size-=4;g.font='800 '+size+'px Rubik, system-ui, sans-serif';}
        g.fillText(text,256,68);
        const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
        sign=new THREE.Group();sign.name='company-sign';sign.userData.key=key;
        const board=new THREE.Mesh(new THREE.BoxGeometry(2.4,.6,.08),[
            ...Array(4).fill(0).map(()=>new THREE.MeshStandardMaterial({color:0x2b2f31,roughness:.6,metalness:.5})),
            new THREE.MeshStandardMaterial({map,roughness:.55,metalness:.15}),
            new THREE.MeshStandardMaterial({color:0x2b2f31,roughness:.6,metalness:.5})]);
        board.position.y=2.35;board.castShadow=true;sign.add(board);
        const metal=new THREE.MeshStandardMaterial({color:0x3a3f42,roughness:.5,metalness:.6});
        for(const side of [-1,1]){
            const post=new THREE.Mesh(new THREE.CylinderGeometry(.05,.06,2.7,10),metal);
            post.position.set(side*1.05,1.3,-.06);post.castShadow=true;sign.add(post);
        }
        sign.position.set(x,y,z);sign.rotation.y=yaw;scene.add(sign);
    }
    const rebuildBuildings=rebuild;
    function rebuildAll(){rebuildBuildings();companySign();}
    rebuild();companySign();
    // Ник приходит после входа в аккаунт — вывеску обновляем потом сами.
    globalThis.setTimeout?.(companySign,4000);globalThis.setTimeout?.(companySign,15000);
    function vetNear(){
        const p=position();
        return plan.buildings.some(({item:o})=>{
            if(o.m!=='flowers'||o.use)return false;
            const [u,v]=plan.rot(p.x-o.x,p.z-o.z,-o.r),out=v-plan.dims(o).d/2;
            return Math.abs(u)<2.7&&out>=-.2&&out<3.7;
        });
    }
    return {plan,ground,position,sites,entrance,near,canExpand,rebuild:rebuildAll,vetNear,homes:city.homes,
        apartment:id=>apartmentItem(PropertyBook.catalog[id],plan)};

}
