'use strict';
// Аллея между заведениями: витрины у дверей, гирлянды над плиткой, столбик парикмахера,
// зимой — ёлочные венки на дверях, а на своём заведении — золотая звезда.
CityParts.add('biz',({THREE,root,mobile,shared,gltf,ground,tex,P,earth})=>{
    const tau=Math.PI*2,doors=P.layout.items.filter(o=>o.id.startsWith('biz-')&&BizStreet.has(o.s));
    if(!doors.length)return {};
    const details=createCityDetails(THREE,{shared,mobile}),b=details.batch();
    const goods=BizRooms.store(THREE,{tex,shared,mobile,gltf}),q=goods.stock();
    const obstacles=[],stars=[],wreaths=new THREE.Group();root.add(wreaths);
    const leaf=new THREE.IcosahedronGeometry(1,1),ring=new THREE.TorusGeometry(1,.3,8,22);
    const starShape=new THREE.Shape();
    for(let i=0;i<10;i++){const r=i%2?.45:1,a=i*Math.PI/5+Math.PI/2;starShape[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r);}
    const starGeo=new THREE.ExtrudeGeometry(starShape,{depth:.18,bevelEnabled:true,bevelSize:.07,bevelThickness:.07,bevelSegments:2});
    const gold=new THREE.MeshStandardMaterial({color:0xf0b429,roughness:.3,metalness:.55,emissive:0x5a3a00});
    let pole=null,wires=null;

    // Место у двери: u — вдоль фасада, v — от фасада к аллее.
    const at=(o,u,v)=>{const [dx,dz]=P.rot(u,o.d/2+v,o.r||0),x=o.x+dx,z=o.z+dz;return {x,z,y:ground(x,z)+.05,ry:o.r||0};};
    const wall=(p,r)=>obstacles.push({x:p.x,z:p.z,r});
    const shows={
        candy(o){
            // Столик с тортом под стеклянным колпаком-подставкой.
            const p=at(o,2.7,1.15);
            b.can(0x3a3f42,p.x,p.y+.02,p.z,.26,.04,.26);b.can(0x3a3f42,p.x,p.y+.37,p.z,.03,.7,.03);b.can(0xf7ede4,p.x,p.y+.74,p.z,.36,.035,.36);
            b.can(0xffffff,p.x,p.y+.8,p.z,.03,.1,.03);b.can(0xffffff,p.x,p.y+.855,p.z,.24,.015,.24);
            q.put('berrycake',p.x,p.y+.86,p.z,{s:1.5});q.put('croissant',p.x+.24,p.y+.757,p.z+.1,{s:1.1,ry:1});wall(p,.36);
        },
        toys(o){
            const p=at(o,2.75,1.1),k=at(o,-2.75,1.05);
            q.put('stackbear',p.x,p.y,p.z,{h:.95,ry:.2});wall(p,.3);
            q.put('elephant',k.x,k.y,k.z,{h:.8,ry:.35});wall(k,.4);
        },
        pets(o){
            // Миска с водой для собак и каменная кошка.
            const p=at(o,2.7,1),k=at(o,-2.75,1.05);
            q.put('catStatue',k.x,k.y,k.z,{h:.72,ry:-.3});wall(k,.25);
            q.put('bowlGrey',p.x,p.y,p.z,{s:1.4});b.can(0x7fb4c9,p.x,p.y+.06,p.z,.1,.006,.1);
        },
        florist(o){
            // Горка с вёдрами тюльпанов.
            for(const s of [-1,1]){
                const p=at(o,s*2.7,1.1);
                for(const [dv,h] of [[0,.42],[.34,.16]]){
                    const m=at(o,s*2.7,1.1+dv);b.box(0xa87a4e,m.x,m.y+h/2,m.z,1.5,h,.34,m.ry);
                    for(let i=0;i<3;i++){const c=at(o,s*2.7+(i-1)*.48,1.1+dv);BizRooms.bucket(q,c.x,c.y+h,c.z,i+(dv?3:0)+(s>0?2:0),mobile?4:6,i%2?'potRed':'urn',.24);}
                }
                obstacles.push({x:p.x,z:at(o,s*2.7,1.25).z,hw:.78,hd:.36,rot:o.r||0});
            }
        },
        barber(o){
            // Полосатый столбик: крутится, пока открыто.
            const p=at(o,1.42,.24),c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
            if(g){g.fillStyle='#f7f7f4';g.fillRect(0,0,64,64);for(const [k,x] of [['#b4282d',0],['#2458a6',32]]){g.fillStyle=k;for(const d of [-64,0,64]){g.beginPath();g.moveTo(x+d,0);g.lineTo(x+d+14,0);g.lineTo(x+d+78,64);g.lineTo(x+d+64,64);g.fill();}}}
            const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.repeat.set(1,2);
            const stripe=new THREE.Mesh(new THREE.CylinderGeometry(.09,.09,.72,20,1,true),new THREE.MeshStandardMaterial({map,roughness:.35,emissive:0xffffff,emissiveMap:map,emissiveIntensity:.12}));
            const caps=details.batch();pole=new THREE.Group();pole.position.set(p.x,p.y+1.75,p.z);pole.add(stripe);pole.userData.map=map;root.add(pole);
            for(const s of [-1,1]){caps.can(0xd5dadd,0,s*.39,0,.12,.07,.12);caps.bud(0xd5dadd,0,s*.45,0,.08,.07,.08);}
            caps.finish(pole);
        }
    };
    for(const o of doors){
        shows[o.s](o);
        const p=at(o,-1.42,.2);
        // Венок с шишками и бантом — только зимой.
        const w=details.batch();
        for(let i=0;i<26;i++){const a=i*tau/26;w.add(leaf,i%2?0x2f5a34:0x3f7340,Math.cos(a)*.3,Math.sin(a)*.3,.02*Math.sin(i*2.4),.085,.075,.06,0,0,a);}
        for(let i=0;i<9;i++){const a=i*tau/9+.2;w.add(leaf,i%3?0xb3202a:0xd8a83a,Math.cos(a)*.31,Math.sin(a)*.31,.07,.032,.032,.032);}
        for(const s of [-1,1])w.add(ring,0xb3202a,s*.09,-.3,.08,.075,.05,.05,0,0,s*.4);
        const holder=new THREE.Group();holder.position.set(p.x,p.y+1.95,p.z);holder.rotation.y=p.ry;holder.scale.setScalar(.85);wreaths.add(holder);w.finish(holder);
        const s=at(o,-3.55,.3),star=new THREE.Mesh(starGeo,gold);star.scale.setScalar(.3);star.position.set(s.x,s.y+3.35,s.z);star.rotation.y=s.ry;star.visible=false;root.add(star);stars.push([o.s,star]);
    }
    b.finish(root);q.finish(root);

    // Гирлянды зигзагом между фасадами. Лампочки — одна сетка, света в игру не добавляют.
    const north=doors.filter(o=>!(o.r||0)),south=doors.filter(o=>o.r),bulbs=[],line=[];
    if(north.length&&south.length){
        const zn=Math.max(...north.map(o=>o.z+o.d/2))+.12,zs=Math.min(...south.map(o=>o.z-o.d/2))-.12;
        const x0=Math.min(...doors.map(o=>o.x))-3.6,x1=Math.max(...south.map(o=>o.x))+3.6,n=5;
        for(let i=0;i<n;i++){
            const a=x0+(x1-x0)*i/n,c=x0+(x1-x0)*(i+1)/n,flip=i%2,y=ground(a,70)+4.25,steps=mobile?9:14;
            let last=null;
            for(let k=0;k<=steps;k++){
                const t=k/steps,p=new THREE.Vector3(a+(c-a)*t,y-1.9*t*(1-t),flip?zs+(zn-zs)*t:zn+(zs-zn)*t);
                if(last)line.push(last,p);last=p;if(k&&k<steps)bulbs.push(p);
            }
        }
        wires=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(line),new THREE.LineBasicMaterial({color:0x24282a}));root.add(wires);
    }
    const glow=new THREE.MeshBasicMaterial(),lamps=new THREE.InstancedMesh(new THREE.SphereGeometry(.045,12,8),glow,Math.max(1,bulbs.length));
    const m=new THREE.Matrix4(),tints=[0xffd27a,0xff8a6a,0xffd27a,0x8fd0ff,0xffd27a,0xa8e08a].map(c=>new THREE.Color(c));
    bulbs.forEach((p,i)=>{lamps.setMatrixAt(i,m.makeTranslation(p.x,p.y-.07,p.z));lamps.setColorAt(i,tints[i%tints.length]);});
    lamps.count=bulbs.length;lamps.computeBoundingSphere();root.add(lamps);

    let check=0,time=0;
    function update(dt,p,{night=0,winter=false}={}){
        time+=dt;
        // Герой внутри: камера смотрит с аллеи, гирлянда и столбик не висят перед ней.
        const inside=doors.some(o=>Math.abs(p.x-o.x)<o.w/2&&Math.abs(p.z-o.z)<o.d/2);
        wreaths.visible=winter&&!inside;lamps.visible=!inside;if(wires)wires.visible=!inside;
        if(pole){pole.visible=!inside;pole.userData.map.offset.y=(time*.25)%1;}
        glow.color.setScalar(.42+night*(.95+.12*Math.sin(time*2.1)));
        if((check-=dt)<=0){check=2;for(const [s,star] of stars)star.visible=!!earth.family.properties?.[s];}
        for(const [,star] of stars)if(star.visible)star.rotation.z=.07*Math.sin(time*1.4);
    }
    return {update,obstacles,dispose(){details.paint.dispose();shared.delete(details.paint);}};
});
