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

function createPropertySites(THREE,scene,{earth,ground,collision,city,plan,position}){
    const sites=propertySites(earth.family),models=new Map(),solids=new Map(),crews=new Map();
    const gearOf=id=>Math.min(3,Math.max(0,earth.family.properties?.[id]?.gear|0));
    const entrance=id=>propertyEntrance(PropertyBook.catalog[id],city,plan);
    function gap(id){
        const q=entrance(id),p=position();
        return q?Math.hypot(p.x-q.x,p.z-q.z):Infinity;
    }
    const near=id=>gap(id)<3.45;
    collision.add((x0,z0,x1,z1,out)=>{
        for(const s of sites){
            const hw=s.w/2,hd=s.d/2;
            if(x0>s.x+hw+7||x1<s.x-hw-7||z0>s.z+hd+7||z1<s.z-hd-3)continue;
            out.push({x:s.x,z:s.z,hw,hd,rot:0,tag:s.id});
            for(const o of solids.get(s.id)||[])out.push({x:s.x+o.x,z:s.z+o.z,hw:o.hw,hd:o.hd,rot:0,tag:s.id});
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
    const blank=new THREE.MeshLambertMaterial({color:0x8a8177});
    // Материалы и техника общие, поэтому освобождаем только свои сетки дома.
    function drop(mesh){
        scene.remove(mesh);mesh.geometry.dispose();
        for(const o of mesh.children){if(o.name==='property-pad')o.geometry.dispose();if(o.name==='property-goods')for(const g of o.children)g.geometry.dispose();}
        mesh.clear();
    }
    function rebuild(){
        for(const next of propertySites(earth.family)){
            const s=sites.find(x=>x.id===next.id),old=models.get(next.id);
            const gear=gearOf(s.id);
            if(old&&old.userData.gear===gear&&next.rooms===s.rooms)continue;
            if(old)drop(old);
            Object.assign(s,next);
            const {geometry,...parts}=PropertyYard.build(THREE,s,gear);
            const model=new THREE.Mesh(geometry,parts.keys.map(()=>blank));
            model.name='property-'+s.id;model.castShadow=model.receiveShadow=true;
            model.userData={gear,...parts};solids.set(s.id,parts.solids);
            model.visible=false;
            model.position.set(s.x,ground(s.x,s.z+2),s.z);
            models.set(s.id,model);scene.add(model);
        }
        tick();
    }
    // Дома далеко за городом: картинки и вещи двора грузим, когда герой подходит.
    const phone=typeof decorDetail==='function'&&decorDetail().mobile,reach=phone?120:230;
    function tick(){
        const p=position();
        for(const s of sites){
            const m=models.get(s.id);if(!m)continue;
            // Наняли, уволили или расширили: люди во дворе сразу другие.
            const staff=(earth.family.properties?.[s.id]?.staff||[]).filter(w=>w&&w.id>=0),key=s.w+':'+staff.map(w=>w.id);
            if(crews.get(s.id)!==key&&typeof TownBrain!=='undefined'){crews.set(s.id,key);PropertyYard.crew(TownBrain,s,staff);}
            const d=Math.hypot(p.x-s.x,p.z-s.z);
            m.visible=d<reach;
            if(!m.visible||m.userData.dressed||typeof document==='undefined')continue;
            m.userData.dressed=true;PropertyYard.dress(THREE,m,s,ground);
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
    return {plan,ground,position,sites,entrance,near,gap,canExpand,rebuild:rebuildAll,tick,vetNear,homes:city.homes,
        apartment:id=>apartmentItem(PropertyBook.catalog[id],plan)};

}
