'use strict';

// Four tiny greyscale masks. U selects the shoe, paw, hoof or narrow tyre.
// The toe points to +V. Alpha and tint vary per imprint and surface.
function softPrintMasks(THREE){
    const n=48,width=4*n,bytes=new Uint8Array(width*n*4);
    for(let v=0;v<n;v++)for(let u=0;u<n;u++){
        const x=(u+.5)*2/n-1,z=(v+.5)*2/n-1;
        const oval=(cx,cz,w,h)=>Math.max(0,Math.min(1,(1-((x-cx)/w)**2-((z-cz)/h)**2)*5));
        const shoe=Math.max(oval(0,.38,.75,.54),oval(0,-.57,.59,.34))*(Math.cos(25*z+Math.abs(x)*2)>.52?.64:1);
        const paw=Math.max(oval(0,-.32,.56,.42),oval(-.63,.23,.19,.26),oval(.63,.23,.19,.26),
            oval(-.21,.52,.19,.29),oval(.21,.52,.19,.29));
        const hoof=Math.max(oval(.36,0,.32,.83),oval(-.36,0,.32,.83));
        const wheel=Math.max(0,Math.min(1,(.88-Math.abs(x))*5))*(Math.abs(x)<.11?.65:1);
        for(const [k,alpha] of [shoe,paw,hoof,wheel].entries()){
            const i=(v*width+k*n+u)*4;
            bytes[i]=bytes[i+1]=bytes[i+2]=255;bytes[i+3]=Math.round(alpha*255);
        }
    }
    const tex=new THREE.DataTexture(bytes,width,n);
    tex.magFilter=tex.minFilter=THREE.LinearFilter;tex.needsUpdate=true;
    return tex;
}

// A shared pool, never part of the terrain save. Cultivated beds have their
// own deformable soil in turned-soil.js, so do not stamp over them twice.
function createSoftPrints(THREE,scene,{earth,ground,field,water,sandMargin,homeLawn}){
    const cap=192,g=new THREE.BufferGeometry(),indices=[];
    const attr=(name,size)=>{
        const a=new THREE.BufferAttribute(new Float32Array(cap*4*size),size);
        g.setAttribute(name,a);return a.setUsage(THREE.DynamicDrawUsage);
    };
    const pos=attr('position',3),color=attr('color',4),uv=attr('uv',2);
    for(let k=0;k<cap*4;k+=4)indices.push(k,k+2,k+1,k+1,k+2,k+3);
    g.setIndex(indices);g.setDrawRange(0,0);
    const material=new THREE.MeshBasicMaterial({map:softPrintMasks(THREE),vertexColors:true,transparent:true,
        depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    const mesh=new THREE.Mesh(g,material);
    mesh.name='soft-prints';mesh.frustumCulled=false;mesh.visible=false;
    mesh.userData.skipSunCast=true;scene.add(mesh);
    const slots=Array.from({length:cap},()=>({end:0}));
    const actors=new WeakMap(),point=new THREE.Vector3();
    let clock=0,fadeAt=0,used=0,cursor=0,frame=0,changed=false,revision='',eco=false;

    function surface(x,z,y){
        if(y<=water+.025||earth.stairAt(x,z)||earth.bedAt(x,z)||earth.rutAt(x,z)||
            globalThis.fishingPiers?.deckAt(x,z)!=null)return 0;
        const cell=earth.landscapeAt(x,z);
        if(cell&&(cell.type!=='path'||cell.material!=='dirtPath'))return 0;
        const sand=!cell&&sandMargin(x,z,y)<0;
        const wet=earth.moistureAt?.(x,z)??0;
        // Dry grass is the common case. Skip town and basin lookups there.
        if(!sand&&wet<.28)return 0;
        const kind=globalThis.walkAmbience?.surfaceAt?.(x,z);
        if((kind&&kind!=='grass'&&kind!=='dirt')||(typeof cityPlan!=='undefined'&&cityPlan.deck(x,z)!=null))return 0;
        if(earth.puddleAt?.(x,z)>.25)return 0;
        if(sand&&kind!=='dirt')return 1;
        if(wet<.28)return 0;
        // Tall grass conceals the imprint. Keep moist trails and exposed soil.
        if(!cell&&kind!=='dirt'&&!earth.scraped.has(Math.round(x)+','+Math.round(z))&&
            field.trailDistance(x,z)>1.4&&(!field.home(x,z)||homeLawn(x,z)>.65))return 0;
        return 2+wet;
    }
    function stamp(mask,x,z,angle,width,length){
        const y=ground(x,z),soil=surface(x,z,y);
        if(!soil)return;
        const base=cursor*4,c=Math.cos(angle),s=Math.sin(angle),sand=soil===1;
        const entry=slots[cursor];
        entry.x=x;entry.z=z;entry.y=y;entry.life=(eco?10:22)*(sand?.8:1);entry.end=clock+entry.life;
        entry.strength=sand?.47:.36+(soil-2)*.32;
        for(let i=0;i<4;i++){
            const u=i%2,v=i>>1,l=(u-.5)*width,d=(v-.5)*length;
            const wx=x+c*l+s*d,wz=z-s*l+c*d;
            pos.setXYZ(base+i,wx,ground(wx,wz)+.009,wz);
            uv.setXY(base+i,(mask+.013+.974*u)*.25,v);
            color.setXYZW(base+i,sand?.17:.04,sand?.086:.017,sand?.032:.006,entry.strength);
        }
        cursor=(cursor+1)%cap;used=Math.min(cap,used+1);changed=true;
    }

    // Select the actual feet of all three animal rigs once per actor.
    function tracker(actor,human){
        const feet=[];
        for(const [key,bone] of Object.entries(actor.joints||{})){
            const name=key.replaceAll('.','');
            if(human?/^foot[lr]$/.test(name):/^(FFB?[LR]$|Rig[LR][BF]LegAnkle_|BN_[LR]_Toe_(?:2_)?\d+_\d+$)/.test(name))
                feet.push({bone,down:false,low:Infinity});
        }
        const a={feet,last:-1};
        actors.set(actor,a);return a;
    }
    function follow(actor,type,ride){
        const human=type==='resident',body=actor.body,{x,z}=body.position;
        const a=actors.get(actor)||tracker(actor,human);
        const yaw=body.rotation.y+Math.PI,s=Math.sin(yaw),c=Math.cos(yaw);
        const rear=ride?rideKinds[ride].rear*Math.cos(body.rotation.x):0;
        const wx=x+s*rear,wz=z+c*rear;
        const move=Math.hypot(x-a.x,z-a.z);
        const reset=a.last!==frame-1||a.ride!==ride||move>Math.max(.42,(clock-a.at)*12);
        a.x=x;a.z=z;a.at=clock;a.last=frame;a.ride=ride;
        if(reset||move<.0001){
            a.wx=wx;a.wz=wz;
            for(const f of a.feet)f.down=false;
            return;
        }
        if(ride){
            const dx=wx-a.wx,dz=wz-a.wz,d=Math.hypot(dx,dz);
            if(d<.095)return;
            const steps=Math.ceil(d/.18);
            for(let i=0;i<steps;i++){
                const t=(i+.5)/steps;
                stamp(3,a.wx+dx*t,a.wz+dz*t,Math.atan2(dx,dz),ride==='bike'?.062:.046,d/steps+.009);
            }
            a.wx=wx;a.wz=wz;
            return;
        }
        const hoof=type==='deer'||type==='stag'||type==='horse';
        const size=hoof?.164:type==='fox'?.094:type==='bear'?.22:.14;
        for(const f of a.feet){
            f.bone.getWorldPosition(point);
            const level=point.y-(human?ground(point.x,point.z):body.position.y);
            // GLB feet are ankle joints, not the sole. The fox only lifts
            // its paws 4 cm; use a tighter band than the horse's hooves.
            const small=type==='fox'||type==='husky'||type==='wolf';
            const clearance=human?.105*body.scale.y:small?.042:.16;
            f.low=Math.min(f.low,Math.max(human?.065*body.scale.y:0,level));
            const base=Math.min(clearance,f.low+(human?.007:small?.011:.021));
            if(level>base+(small?.01:.021))f.down=false;
            if(level>base||f.down)continue;
            f.down=true;
            const x0=point.x+(human?s*.06:0),z0=point.z+(human?c*.06:0);
            if(Math.hypot(x0-f.x,z0-f.z)<.12)continue;
            f.x=x0;f.z=z0;
            stamp(human?0:hoof?2:1,x0,z0,yaw,human?.145:size,human?.29:size*1.16);
        }
    }
    function update(dt,person,animals,ride,blocked,economy){
        clock+=dt;frame++;eco=economy;changed=false;
        if(!blocked&&dt>0&&dt<=.25)follow(person,'resident',ride);
        const p=person.body.position;
        if(dt>0&&dt<=.25)for(const a of animals){
            if(!a.actor||a.sleeping||!a.actor.body.visible||a.mood!=='walk'&&a.mood!=='run')continue;
            if((a.x-p.x)**2+(a.z-p.z)**2>(eco?36:144))continue;
            follow(a.actor,a.type,null);
        }
        if(changed){
            pos.needsUpdate=uv.needsUpdate=color.needsUpdate=true;
            mesh.visible=true;g.setDrawRange(0,used*6);
        }
        if(!mesh.visible)return;
        const next=earth.revision+':'+earth.terrainRevision,edited=next!==revision;
        if(clock<fadeAt&&!edited)return;
        fadeAt=clock+(eco?.22:.12);revision=next;
        let alive=false;
        for(let k=0;k<used;k++){
            const e=slots[k];
            if(!e.end)continue;
            if(edited&&(Math.abs(e.y-ground(e.x,e.z))>.012||!surface(e.x,e.z,e.y)))e.end=0;
            const t=Math.min(1,Math.max(0,(e.end-clock)/(e.life*.42)));
            for(let i=0;i<4;i++)color.setW(k*4+i,t*e.strength);
            if(t>0)alive=true;else e.end=0;
        }
        color.needsUpdate=true;mesh.visible=alive;
        if(!alive){used=cursor=0;g.setDrawRange(0,0);}
    }
    return {mesh,update};
}
