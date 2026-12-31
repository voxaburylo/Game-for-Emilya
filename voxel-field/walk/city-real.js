'use strict';

// The everyday side of a Ukrainian town like Synelnykove: concrete street poles with LED lamps
// and sagging wires, profiled-sheet fences round the private houses and the waste containers.
// Everything is derived from the layout: move a house or a lamp in the editor and it follows.

// How a lamp of the layout looks. Beside a street it is a concrete pole with the arm over the
// road; on the square, in the park and on the bridge it stays a cast-iron one.
// head: the point where the light is (weather.js puts the night glow there).
function cityLampPose(P,o){
    let best=null;
    if(!o.id?.startsWith('park-'))for(const road of P.live.roads){
        if(!['asphalt','lane'].includes(road.item.k))continue;
        road.samples.forEach((p,i)=>{
            const d=Math.hypot(p.x-o.x,p.z-o.z);
            const edge=d-road.half;
            if(edge<3.2&&(!best||edge<best.edge))best={edge,d,i,p,road};
        });
    }
    if(!best)return {pole:false,r:o.r||0,head:{x:o.x,y:3.3,z:o.z}};
    const {p,i,road,d}=best,dx=(p.x-o.x)/(d||1),dz=(p.z-o.z)/(d||1);
    const a=road.samples[Math.max(0,i-1)],b=road.samples[Math.min(road.samples.length-1,i+1)];
    const side=Math.sign((b.x-a.x)*(o.z-p.z)-(b.z-a.z)*(o.x-p.x))||1;
    return {pole:true,r:Math.atan2(dx,dz),street:road.item.id+(side>0?'+':'-'),along:i,
        head:{x:o.x+dx*1.62,y:7.02,z:o.z+dz*1.62}};
}
// Neighbouring poles of one side of a street: the pairs that carry a wire.
function cityWireSpans(P,items){
    const streets=new Map(),spans=[];
    for(const o of items){
        if(o.t!=='lamp')continue;
        const pose=cityLampPose(P,o);if(!pose.pole)continue;
        if(!streets.has(pose.street))streets.set(pose.street,[]);
        streets.get(pose.street).push({o,pose});
    }
    for(const list of streets.values()){
        list.sort((a,b)=>a.pose.along-b.pose.along);
        for(let i=1;i<list.length;i++){
            const [a,b]=[list[i-1],list[i]];
            if(Math.hypot(a.o.x-b.o.x,a.o.z-b.o.z)<30)spans.push([a,b]);
        }
    }
    return spans;
}
// Fence panels: {x,z,r,w,h,tint}. A yard has an open gate in front of the door; a panel that would
// stand on a road, a pavement, a neighbour's house, a tree or a street thing is left out.
function cityFences(P,items,plants=[]){
    const out=[],small=items.filter(o=>o.x!=null&&!['area','building','model','road'].includes(o.t));
    const line=(o,x0,z0,x1,z1,h,tint,gate=0,own=null)=>{
        const length=Math.hypot(x1-x0,z1-z0),n=Math.max(1,Math.round(length/1.6)),w=length/n,r=Math.atan2(z0-z1,x1-x0);
        for(let i=0;i<n;i++){
            const t=(i+.5)/n,lx=x0+(x1-x0)*t,lz=z0+(z1-z0)*t;
            if(gate&&Math.abs(lx)<gate+w/2-.01)continue;
            const [dx,dz]=P.rot(lx,lz,o.r),x=o.x+dx,z=o.z+dz,yaw=o.r+r;
            const blocked=[-.5,0,.5].some(k=>{
                const [u,v]=P.rot(k*w,0,yaw),at=P.liveAt(x+u,z+v,.3);
                return at&&(at.road||at.house||at.area&&at.area.item.id!==own);
            })||small.some(s=>Math.hypot(s.x-x,s.z-z)<(s.t==='container'?.75:1.35))||plants.some(p=>P.plantKinds[p[0]]?.solid&&Math.hypot(p[1]-x,p[2]-z)<1.1);
            if(!blocked)out.push({x,z,r:yaw,w,h,tint});
        }
    };
    const tints=[0x9fb39c,0xb9a08c,0x9aa9b5,0xb5afa2];
    let k=0;
    for(const o of items){
        if(o.t!=='building'||!o.id.startsWith('sin-home'))continue;
        const X=o.w/2+2.1,F=o.d/2+2.7,B=-o.d/2-2.1,tint=tints[k++%tints.length];
        line(o,-X,F,X,F,1.35,tint,1.05);
        line(o,-X,B,-X,F,1.6,tint);line(o,X,B,X,F,1.6,tint);line(o,-X,B,X,B,1.6,tint);
    }
    // Waste containers stand in a three-sided enclosure, its open side where the lids are reached from.
    for(const o of items){
        if(o.t!=='area'||o.k!=='asphalt'||!items.some(c=>c.t==='container'&&P.rectGap(o,o.w,o.d,c.x,c.z)<.01))continue;
        const X=o.w/2-.08,Z=o.d/2-.08;
        line(o,-X,Z,X,Z,1.7,0x8fa196,0,o.id);
        for(const s of [-1,1])line(o,s*X,-Z,s*X,Z,1.7,0x8fa196,0,o.id);
    }
    return out;
}

function createCityReal(THREE,{P,root,shared,mobile,ground,lambert,concrete,profiled}){
    const steel=lambert({color:0x9a9fa1}),dark=lambert({color:0x3a3e40}),china=lambert({color:0xe8e6df}),
        glow=new THREE.MeshBasicMaterial({color:0xfdf6e2});
    for(const m of [steel,dark,china,glow])shared.add(m);
    function gather(){
        const parts=[],m4=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),v=new THREE.Vector3(),one=new THREE.Vector3(1,1,1);
        return {
            add(g,x=0,y=0,z=0,ry=0,rx=0,rz=0){parts.push(g.applyMatrix4(m4.compose(v.set(x,y,z),q.setFromEuler(e.set(rx,ry,rz,'YXZ')),one)));return this;},
            box(w,h,d,x,y,z,ry=0,rx=0,rz=0){return this.add(new THREE.BoxGeometry(w,h,d),x,y,z,ry,rx,rz);},
            part(material){const geometry=cityGeometry(THREE,parts);for(const g of parts)g.dispose();return {geometry,material,matrix:new THREE.Matrix4()};}
        };
    }
    // The usual tapered reinforced-concrete pole. +z looks at the road.
    function pole(){
        const seg=mobile?7:10;
        const shaft=new THREE.CylinderGeometry(.085,.15,7.4,seg),uv=shaft.attributes.uv;
        for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*.8,uv.getY(i)*6);
        const iron=gather(),caps=gather(),black=gather(),led=gather();
        // The bent pipe of the lamp and its clamps.
        const arm=new THREE.CatmullRomCurve3([[0,6.35,.1],[0,6.72,.28],[0,6.98,.7],[0,7.08,1.36]].map(p=>new THREE.Vector3(...p)));
        iron.add(new THREE.TubeGeometry(arm,mobile?6:10,.028,5,false));
        for(const y of [6.35,6.55])iron.add(new THREE.CylinderGeometry(.106,.11,.05,seg),0,y,0);
        // The crossarm with three insulators.
        iron.box(.06,.07,1.1,.1,7.02,0);
        for(const z of [-.48,0,.48]){
            iron.add(new THREE.CylinderGeometry(.012,.012,.12,5),.1,7.1,z);
            caps.add(new THREE.CylinderGeometry(.03,.05,.1,8),.1,7.2,z);
        }
        black.box(.2,.075,.62,0,7.09,1.62,0,-.06);
        led.box(.15,.012,.46,0,7.045,1.63,0,-.06);
        // An old notice glued at eye level, as on every pole.
        const paper=new THREE.PlaneGeometry(.17,.24);caps.add(paper,0,1.55,.141,0,-.0095);
        // A low concrete collar: the pole is set into the pavement, not stood on top of it.
        const collar=new THREE.CylinderGeometry(.19,.23,.09,seg);
        return [gather().add(shaft,0,3.7,0).add(collar,0,.165,0).part(concrete),iron.part(steel),caps.part(china),black.part(dark),led.part(glow)];
    }
    const group=new THREE.Group();group.name='city-real';root.add(group);
    const wire=new THREE.LineBasicMaterial({color:0x23272a,transparent:true,opacity:.7});shared.add(wire);
    let sig='',fences=[];
    function apply(layout){
        const next=JSON.stringify(layout.items.filter(o=>o.t!=='sign'))+(layout.plants?.length||0);
        if(next===sig)return;sig=next;
        for(const o of [...group.children]){group.remove(o);o.geometry.dispose();}
        const pos=[],steps=8;
        for(const [a,b] of cityWireSpans(P,layout.items))for(const z of [-.48,0,.48]){
            const end=({o,pose})=>{const [dx,dz]=P.rot(.1,z,pose.r);return [o.x+dx,ground(o.x,o.z)+7.25,o.z+dz];};
            const p=end(a),q=end(b),sag=Math.hypot(p[0]-q[0],p[2]-q[2])*.022;
            const at=t=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t-4*sag*t*(1-t),p[2]+(q[2]-p[2])*t];
            for(let i=0;i<steps;i++)pos.push(...at(i/steps),...at((i+1)/steps));
        }
        if(pos.length){
            const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
            const lines=new THREE.LineSegments(g,wire);lines.matrixAutoUpdate=false;group.add(lines);
        }
        fences=cityFences(P,layout.items,layout.plants);
        if(!fences.length)return;
        const sheets=[],posts=gather(),c=new THREE.Color();
        for(const f of fences){
            const [ex,ez]=P.rot(f.w/2,0,f.r),y0=ground(f.x-ex,f.z-ez),y1=ground(f.x+ex,f.z+ez);
            const g=new THREE.BoxGeometry(f.w,f.h,.035),p=g.attributes.position,uv=g.attributes.uv,col=[];
            c.set(f.tint);
            for(let i=0;i<p.count;i++){
                uv.setXY(i,(p.getX(i)+f.w/2)/1.6,p.getY(i)/1.6);
                p.setY(i,p.getY(i)+f.h/2+.07+(p.getX(i)<0?y0:y1));
                col.push(c.r,c.g,c.b);
            }
            g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
            g.rotateY(f.r).translate(f.x,0,f.z);sheets.push(g);
            for(const [k,y] of [[-1,y0],[1,y1]])posts.box(.06,f.h+.16,.06,f.x+k*ex,y+f.h/2+.08,f.z+k*ez,f.r);
        }
        const sheet=new THREE.Mesh(cityGeometry(THREE,sheets),profiled);
        sheet.geometry.setAttribute('color',new THREE.Float32BufferAttribute(sheets.flatMap(g=>[...g.attributes.color.array]),3));
        const frame=posts.part(dark);
        for(const m of [sheet,new THREE.Mesh(frame.geometry,dark)]){
            m.matrixAutoUpdate=false;m.receiveShadow=true;m.castShadow=!mobile&&m===sheet;group.add(m);
        }
        for(const g of sheets)g.dispose();
    }
    return {pole,apply,obstacles:()=>fences.map(f=>({x:f.x,z:f.z,hw:f.w/2,hd:.06,rot:f.r}))};
}
