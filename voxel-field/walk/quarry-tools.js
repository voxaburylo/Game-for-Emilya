'use strict';

// The retaining walls end at the gate. The driveable surface of the yard runs
// through the opening, followed by a strip of road into the treeline.
function quarryExit(T,scene,block){
    block(-21.5,0,5,50);block(21.5,0,5,50);block(0,21.5,50,5);
    for(const side of [-1,1])block(12*side,-22,14,6);
    const batches=new Map(),cube=new T.BoxGeometry(),tree=new T.ConeGeometry(1,1,7);
    const dummy=new T.Object3D(),color=new T.Color();
    function part(g,x,y,z,w,h,d,hex,angle=0){
        dummy.position.set(x,y+15,z);dummy.rotation.set(0,angle,0);dummy.scale.set(w,h,d);dummy.updateMatrix();
        if(!batches.has(g))batches.set(g,[]);
        batches.get(g).push([dummy.matrix.clone(),hex]);
    }
    const box=(...p)=>part(cube,...p);
    box(0,-.24,-49,64,.38,50,0x749751);
    box(0,-.049,-39,9.65,.13,51,0x706b60);
    for(const side of [-1,1]){
        box(side*4.24,.023,-39,.1,.012,51,0xffeecc);
        box(side*4.75,2.92,-19.5,.33,5.9,.33,0x154c46);
        for(let j=0;j<6;j++)box(side*4.75,.18+j*.34,-19.5,.38,.33,.38,j%2?0x263036:0xffae23);
        for(let j=0;j<16;j++){
            const z=-20-j*2.15;
            box(side*4.62,.43,z,.13,.86,.13,0x67757b);
            box(side*4.62,.65,z+.05,.17,.2,.15,0xffc35b);
            const h=3.2+Math.sin(j*91+side)*1.25;
            for(let l=0;l<2;l++)part(tree,side*(6+j%4),h*(.45+l*.4),z-19,h*(.51-l*.1),h,h*(.51-l*.1),l?0x467955:0x285b49);
        }
        box(side*4.62,.58,-36,.12,.21,34,0xabb5b2);
    }
    box(0,5.54,-19.5,9.8,1.32,.28,0x194639);
    for(let j=0;j<10;j++)box(0,.026,-23-j*4,.13,.012,2,0xffe4ab);
    for(const z of [-14.8,-17.7]){
        box(0,.036,z,.32,.025,1.68,0xffdc57);
        for(const side of [-1,1])box(side*.47,.036,z-.35,.29,.027,1.5,0xffdc57,side*.8);
    }
    for(const [geometry,items] of batches){
        const mesh=new T.InstancedMesh(geometry,new T.MeshStandardMaterial(),items.length);
        items.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,color.setHex(c));});
        mesh.receiveShadow=true;scene.add(mesh);
    }
    const c=document.createElement('canvas');c.width=768;c.height=128;
    const g=c.getContext('2d');
    g.fillStyle='#165440';g.fillRect(0,0,768,128);
    g.strokeStyle=g.fillStyle='#fffbed';g.lineWidth=4;g.strokeRect(6,6,756,116);
    g.font='bold 82px system-ui';g.textAlign='center';g.fillText('↑   ВИЇЗД   ↑',384,93);
    const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
    const sign=new T.Mesh(new T.PlaneGeometry(7.5,1.24),new T.MeshBasicMaterial({map:texture}));
    sign.position.set(0,20.54,-19.34);scene.add(sign);
    return sign;
}

// A hand shovel and a wheelbarrow beside the selected patch. The shovel tip
// follows the actual terrain, the load is the volume removed by backhoeCut.
function quarryHands(T,scene,ground,job,business){
    const group=new T.Group(),cart=new T.Group(),tool=new T.Group(),target=new T.Group();
    scene.add(group);group.add(cart,target);target.add(tool);
    const cube=new T.BoxGeometry(),pole=new T.CylinderGeometry(1,1,1,12),mats=new Map();
    function part(parent,g,color,x,y,z,w,h,d){
        if(!mats.has(color))mats.set(color,new T.MeshStandardMaterial({color,roughness:.78}));
        const m=new T.Mesh(g,mats.get(color));m.position.set(x,y,z);m.scale.set(w,h,d);
        m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
    }
    const ink=0x20343a,iron=0x7b9299,frame=0xd06b24,tub=0x2e8175,wood=0xd79a51;
    const ore=job.site.id==='sand'?0xf1bc67:0x97a3a5;
    const box=(...a)=>part(a[0],cube,...a.slice(1));
    const wheel=part(cart,pole,ink,-.58,.218,0,.22,.17,.22);wheel.rotation.z=Math.PI/2;
    for(const side of [-1,1]){
        const rim=part(cart,pole,frame,-.58,.218,side*.089,.128,.018,.128);rim.rotation.z=Math.PI/2;
        const hub=part(cart,pole,iron,-.58,.218,side*.115,.058,.045,.058);hub.rotation.z=Math.PI/2;
        box(cart,frame,.28,.38,side*.2,1.9,.054,.054).rotation.z=.177;
        box(cart,ink,1.19,.54,side*.2,.36,.073,.073).rotation.z=.177;
        box(cart,iron,.47,.23,side*.22,.047,.45,.053).rotation.z=.15;
        box(cart,tub,.02,.59,side*.34,1.19,.36,.04).rotation.x=side*.34;
        box(cart,0x5da997,.02,.77,side*.4,1.26,.047,.055);
        box(cart,tub,.02+side*.53,.59,0,.04,.37,.69).rotation.z=-side*.47;
    }
    box(cart,tub,.02,.42,0,.96,.045,.61);
    const fill=part(cart,new T.SphereGeometry(1,14,8),ore,.02,.54,0,.54,.25,.33);
    part(tool,pole,wood,0,.87,0,.032,1.06,.032);
    part(tool,pole,iron,0,.36,0,.044,.28,.044);
    for(const s of [-1,1]){
        box(tool,frame,s*.076,1.42,0,.046,.21,.052).rotation.z=-s*.54;
        box(tool,iron,s*.139,.156,.019,.019,.29,.055).rotation.y=-s*.36;
    }
    box(tool,ink,0,1.51,0,.27,.049,.066);
    box(tool,0xa8babc,0,.16,0,.27,.31,.041);
    box(tool,ink,0,.02,0,.283,.049,.05);
    const load=part(tool,new T.DodecahedronGeometry(1),ore,0,.156,.056,.145,.145,.077);
    const ring=new T.Mesh(new T.RingGeometry(.35,.389,40),new T.MeshBasicMaterial({color:0xfff2a2,side:T.DoubleSide,depthTest:false}));
    ring.rotation.x=-Math.PI/2;ring.renderOrder=3;target.add(ring);
    let progress=0,working=false,held=false,dug=false,x=0,z=3.5;
    // Work in shallow passes around the chosen patch, without dragging the
    // camera or the wheelbarrow into the hole on every stroke.
    const patches=[[0,0],[.44,0],[.44,-.5],[0,-.5],[-.44,-.5],[-.44,0],[-.44,.5],[0,.5],[.44,.5]];
    let patch=0,strokes=0;
    const ray=new T.Raycaster();
    function select(e,camera,land){
        if(working)return;
        ray.setFromCamera({x:e.clientX/innerWidth*2-1,y:1-2*e.clientY/innerHeight},camera);
        const point=ray.intersectObject(land)[0]?.point;
        if(!point||!job.workable(point.x,point.z))return;
        x=clamp(point.x,-10,10);z=clamp(point.z,1,12);
        patch=strokes=0;start();
    }
    function start(){if(!working){working=true;progress=0;dug=false;}}
    function update(camera,dt,onCut){
        const [dx,dz]=patches[patch],px=x+dx,pz=z+dz;
        const h=ground(px,pz),cx=x-1.42,cz=z+.42;
        cart.position.set(cx,ground(cx,cz),cz);cart.rotation.y=-.33;
        target.position.set(px,h+.04,pz);
        const level=Math.min(1,business.rawML()/1e5);
        fill.visible=level>0;fill.scale.y=.08+.26*level;fill.position.y=.49+.095*level;
        if(held)start();
        let t=0;
        if(working){
            t=progress=Math.min(1,progress+dt/.72);
            if(!dug&&t>=.36){
                dug=true;
                const volume=business.dig(px,pz,h);
                if(volume<=0)held=false;
                onCut(volume);
            }
            if(t===1){
                working=false;
                if(++strokes%3===0)patch=(patch+1)%patches.length;
            }
        }
        const swing=Math.sin(Math.PI*clamp((t-.34)/.66,0,1));
        const depth=Math.sin(Math.PI*clamp(t/.62,0,1));
        tool.position.set(swing*(cx-px),.05-depth*.17+swing*(cart.position.y-h+1.1),swing*(cz-pz));
        tool.rotation.set(.21+swing*.7,.18,-.35+.42*depth-swing*.72);
        load.visible=t>.36&&t<.68;
        const wide=camera.aspect>1;
        const dist=wide?3.6:Math.max(5.25,3.74/camera.aspect);
        const aim=cart.position.y;
        camera.position.set(x+(wide?1.1:-.88),aim+(wide?2.1:2.8),z+dist);
        camera.lookAt(x-.61,aim+(wide?.74:1.08),z+.17);
    }
    return {group,select,update,set held(v){held=v;if(v)start();},stop(){working=held=dug=false;progress=0;}};
}
