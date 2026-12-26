'use strict';
// Гоночная линия на асфальте и грунте (26.12.2026), как в автосимуляторах: стрелки впереди машины показывают,
// где ехать, а цвет — что делать: зелёная — газ, жёлтая — отпусти, красная — тормози. Ребёнку читать не нужно.
// raceLinePath(t) — путь по трассе: срезает повороты в пределах дороги. raceLineSpeeds(path,side,brake) — с какой
// скоростью можно быть в каждой точке: по кривизне и по тормозному пути до поворота (side, brake — м/с²).
function raceLinePath(t){
    const L=t.line,n=L.length,room=Math.max(.5,(t.half||4)-1.9),off=new Float32Array(n),step=Math.max(1,Math.round(9/(t.length/n)));
    const at=(i,k=0)=>{const p=L[(i+n*2)%n],o=off[(i+n*2)%n]+k;return [p.x-p.tz*o,p.z+p.tx*o];};
    // Линия натягивается, как резинка между соседями, и упирается в края дороги.
    for(let q=0;q<160;q++)for(let i=0;i<n;i++){
        const a=at(i-step),b=at(i+step),p=L[i],mid=-((a[0]+b[0])/2-p.x)*p.tz+((a[1]+b[1])/2-p.z)*p.tx;
        off[i]+=(Math.max(-room,Math.min(room,mid))-off[i])*.6;
    }
    const path=L.map((p,i)=>{const [x,z]=at(i);return {x,z,bend:0};});
    for(let i=0;i<n;i++){
        const a=path[(i-step+n)%n],b=path[i],c=path[(i+step)%n],ux=b.x-a.x,uz=b.z-a.z,vx=c.x-b.x,vz=c.z-b.z;
        const turn=Math.atan2(ux*vz-uz*vx,ux*vx+uz*vz);
        b.bend=Math.abs(turn)/((Math.hypot(ux,uz)+Math.hypot(vx,vz))/2||1);
        b.gap=Math.hypot(path[(i+1)%n].x-b.x,path[(i+1)%n].z-b.z);
    }
    return path;
}
function raceLineSpeeds(path,side,brake){
    const n=path.length,v=Float32Array.from(path,p=>Math.min(45,Math.sqrt(side/Math.max(p.bend,1e-3))));
    for(let q=0;q<2;q++)for(let i=n-1;i>=0;i--)v[i]=Math.min(v[i],Math.sqrt(v[(i+1)%n]**2+2*brake*path[i].gap));
    return v;
}
// 0 — газ, 1 — отпусти, 2 — тормози.
const raceLineHint=(v,safe)=>v>safe+1.6?2:v>safe-.4?1:0;
function createRaceLine(T,root,ground,near){
    const count=22,paths=new Map();let mesh=null,speeds=null,key='';
    const tint=[0x3dff86,0xffd23a,0xff3226].map(c=>new T.Color(c)),m=new T.Matrix4(),x=new T.Vector3(),y=new T.Vector3(),z=new T.Vector3();
    function build(){
        const s=new T.Shape();
        s.moveTo(-.75,-.7);s.lineTo(0,.05);s.lineTo(.75,-.7);s.lineTo(.75,.05);s.lineTo(0,.8);s.lineTo(-.75,.05);
        const g=new T.ShapeGeometry(s);
        mesh=new T.InstancedMesh(g,new T.MeshBasicMaterial({transparent:true,opacity:.72,depthWrite:false,side:T.DoubleSide,
            polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6}),count);
        mesh.name='race-line';mesh.frustumCulled=false;mesh.renderOrder=2;root.add(mesh);
        for(let i=0;i<count;i++)mesh.setColorAt(i,tint[0]);
    }
    // t — трасса или null (спрятать), car — своя машина.
    function update(t,car){
        const n=t&&car?near(car.x,car.z,t.route||t.id):null;
        if(!n){if(mesh)mesh.visible=false;return;}
        if(!mesh)build();
        if(!paths.has(t.id))paths.set(t.id,raceLinePath(t));
        const path=paths.get(t.id),spec=typeof carSpec==='function'?carSpec(car):{},grip=(spec.grip||1)*(car.roadGrip??1),id=t.id+grip.toFixed(1);
        if(id!==key){key=id;speeds=raceLineSpeeds(path,(t.kind==='dirt'?7.4:8.4)*grip,5.2*grip);}
        const N=path.length,v=Math.max(0,car.v||0);let i=n.i,gone=0,want=5+v*.25,k=0;
        while(k<count&&gone<95){
            gone+=path[i%N].gap;i++;
            if(gone<want)continue;
            want=gone+2.7;
            const p=path[i%N],q=path[(i+2)%N],h=ground(p.x,p.z);
            z.set(q.x-p.x,ground(q.x,q.z)-h,q.z-p.z).normalize();
            x.set(z.z,0,-z.x).normalize();x.y=(ground(p.x+x.x,p.z+x.z)-ground(p.x-x.x,p.z-x.z))/2;x.normalize();
            y.crossVectors(z,x).normalize();
            m.makeBasis(x,z,y).setPosition(p.x,h+.12,p.z);
            mesh.setMatrixAt(k,m);mesh.setColorAt(k,tint[raceLineHint(v,speeds[i%N])]);k++;
        }
        mesh.count=k;mesh.visible=k>0;mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
    }
    return {update,get mesh(){return mesh;}};
}
Object.assign(globalThis,{createRaceLine,raceLinePath,raceLineSpeeds,raceLineHint});
if(typeof module!=='undefined')module.exports={raceLinePath,raceLineSpeeds,raceLineHint};
