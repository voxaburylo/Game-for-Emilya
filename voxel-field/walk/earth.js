'use strict';
// Half-metre soil cells. Heights and transported volumes are measured in metres and m³.
function forestEarth(world){
    const cols=2*(world.width-1)+1,rows=2*(world.depth-1)+1;
    const left=world.x-.5,top=world.z-.5,delta=new Float32Array(cols*rows);
    const changed=new Set(),beds=new Map(),storage='riverside.walk.earth.v1';
    const water=riverLevel+.17;
    let pending=null,revision=0;
    function coords(i){return {x:left+(i%cols)*.5,z:top+Math.floor(i/cols)*.5};}
    function offset(x,z){
        const u=clamp((x-left)*2,0,cols-1.0001),v=clamp((z-top)*2,0,rows-1.0001);
        const i=Math.floor(u),j=Math.floor(v),k=j*cols+i,a=u-i,b=v-j;
        return a+b<=1?delta[k]*(1-a-b)+delta[k+1]*a+delta[k+cols]*b:
            delta[k+cols+1]*(a+b-1)+delta[k+1]*(1-b)+delta[k+cols]*(1-a);
    }
    function save(){
        try{localStorage.setItem(storage,JSON.stringify({beds:[...beds.values()],cells:Array.from(changed,k=>[k,delta[k]]),pending}));}catch{}
    }
    function alter(k,amount){delta[k]+=amount;changed.add(k);}
    function brush(x,z,radius){
        const points=[];
        for(let j=Math.max(1,Math.floor((z-top-radius)*2));j<=Math.min(rows-2,Math.ceil((z-top+radius)*2));j++){
            for(let i=Math.max(1,Math.floor((x-left-radius)*2));i<=Math.min(cols-2,Math.ceil((x-left+radius)*2));i++){
                const r=Math.hypot(left+i*.5-x,top+j*.5-z)/radius;
                if(r<1)points.push([j*cols+i,(1-r*r)**2]);
            }
        }
        return points;
    }
    function workable(x,z){
        if(x<left+3||z<top+3||x>left+(cols-1)*.5-3||z>top+(rows-1)*.5-3)return false;
        if(surveyHeight(world,x,z)<water||offset(x,z)<-.88)return false;
        return !world.plants.some(([px,pz,type])=>(type.startsWith('forest_')||type==='wild_rock')&&Math.hypot(px-x,pz-z)<1);
    }
    function scoop(x,z,pile){
        if(pending||!workable(x,z))return 0;
        let amount=0;
        for(const [k,w] of brush(x,z,.64)){
            const d=Math.min(.23*w,Math.max(0,.98+delta[k]));
            alter(k,-d);amount+=d;
        }
        if(amount<.00001)return 0;
        beds.set(x+","+z,{x,z,crop:null,planted:0});
        pending={x:pile.x,z:pile.z,amount};revision++;save();return amount*.25;
    }
    function deposit(){
        if(!pending)return;
        const {x,z,amount}=pending,area=brush(x,z,.59),sum=area.reduce((s,p)=>s+p[1],0);
        for(const [k,w] of area)alter(k,amount*w/sum);
        // Loose fill tumbles downhill until the face is close to its angle of repose.
        let mobile=new Set(area.map(p=>p[0]));
        for(let n=0;n<12 && mobile.size;n++){
            const next=new Set();
            for(const k of mobile){
                if(delta[k]<=.0001)continue;
                const p=coords(k),height=surveyHeight(world,p.x,p.z);
                let low=k,drop=.34;
                for(const d of [-1,1,-cols,cols]){
                    const dest=k+d,q=coords(dest);
                    if(q.x<=left+.5||q.z<=top+.5||q.x>=left+(cols-2)*.5||q.z>=top+(rows-2)*.5)continue;
                    const diff=height-surveyHeight(world,q.x,q.z);
                    if(diff>drop){drop=diff;low=dest;}
                }
                if(low!==k){
                    const transfer=Math.min(delta[k],(drop-.34)*.5);
                    alter(k,-transfer);alter(low,transfer);next.add(k);next.add(low);
                }
            }
            mobile=next;
        }
        pending=null;revision++;save();
    }
    world.earth={offset};
    try{
        const data=JSON.parse(localStorage.getItem(storage));
        for(const [k,v] of data?.cells||[]){
            if(Number.isInteger(k)&&k>=0&&k<delta.length&&Number.isFinite(v)&&v>=-1&&v<100){delta[k]=v;changed.add(k);}
        }
        for(const bed of data?.beds||[]){
            if(Number.isInteger(bed.x)&&Number.isInteger(bed.z)&&brush(bed.x,bed.z,.59).length){
                if(!['carrot','lettuce','wheat'].includes(bed.crop)||!Number.isFinite(bed.planted)){bed.crop=null;bed.planted=0;}
                beds.set(bed.x+','+bed.z,bed);
            }
        }
        const p=data?.pending;
        if(p&&[p.x,p.z,p.amount].every(Number.isFinite)&&p.amount>0&&p.amount<5&&brush(p.x,p.z,.59).length){pending=p;deposit();}
    }catch{}
    function bedAt(x,z){return beds.get(Math.round(x)+','+Math.round(z));}
    function sow(cells,crop){
        let n=0;
        for(const {x,z} of cells){
            const bed=bedAt(x,z);if(!bed||bed.crop)continue;
            bed.crop=crop;bed.planted=Date.now();n++;
        }
        if(n){revision++;save();}return n;
    }
    function growth(bed,now=Date.now()){
        return bed.crop?clamp((now-bed.planted)/({carrot:240000,lettuce:180000,wheat:360000}[bed.crop]),0,1):0;
    }
    return {cols,rows,beds,bedAt,sow,growth,changed,coords,delta,offset,workable,scoop,deposit,get revision(){return revision;}};
}

// The same action drives the skinned 3D model and the illustrated fallback.
function gardenWork(world,earth,poses,position,walkTo,interruptFishing){
    const button=document.querySelector('#spade'),hint=document.querySelector('#hint');
    const seed=document.querySelector('#seeds');
    let mode='walk',job=null,flying=null,queue=[],selection=null,done=0,skipped=0;
    const duration=2.8,impact=.49,release=.75;
    function message(s){hint.textContent=s;hint.hidden=false;}
    function cancel(){
        if(job?.volume&&!flying)earth.deposit();
        job=null;queue=[];selection=null;done=skipped=0;
    }
    function selectMode(value){
        cancel();interruptFishing();walkTo(null);mode=value;
        button.setAttribute('aria-pressed',String(value==='dig'));
        seed.value=['carrot','lettuce','wheat'].includes(value)?value:'';
        message(value==='walk'?'Коснись тропы, чтобы идти, или воды, чтобы рыбачить.':
            value==='dig'?'Коснись клетки или протяни палец, чтобы вскопать грядку.':'Выдели вскопанные клетки для посева.');
    }
    button.onclick=()=>selectMode(mode==='dig'?'walk':'dig');
    seed.onchange=()=>selectMode(seed.value||'walk');
    function cell(p){return {x:Math.round(p.x),z:Math.round(p.z)};}
    function begin(p){
        if(mode==='walk'||!p)return false;
        cancel();walkTo(null);interruptFishing();selection={a:cell(p),b:cell(p)};message('1 × 1');return true;
    }
    function drag(p){
        if(!selection||!p)return;
        const b=cell(p);
        if(b.x===selection.b.x&&b.z===selection.b.z)return;
        selection.b=b;
        message((Math.abs(b.x-selection.a.x)+1)+' × '+(Math.abs(b.z-selection.a.z)+1));
    }
    function cells(){
        if(!selection)return [];
        const {a,b}=selection,out=[];
        const dx=b.x>=a.x?1:-1,dz=b.z>=a.z?1:-1;
        for(let z=a.z;dz*(z-b.z)<=0;z+=dz){
            const even=Math.abs(z-a.z)%2===0;
            for(let i=0;i<=Math.abs(b.x-a.x);i++)out.push({x:even?a.x+i*dx:b.x-i*dx,z});
        }
        return out;
    }
    function finish(p){
        if(!selection)return;
        drag(p);const list=cells();selection=null;
        if(mode!=='dig'){
            const count=earth.sow(list,mode);
            message(count?'Засеяно клеток: '+count:'Для посева нужны пустые вскопанные клетки.');return;
        }
        queue=list.filter(v=>!earth.bedAt(v.x,v.z)&&earth.workable(v.x,v.z));
        skipped=list.length-queue.length;
        if(!queue.length){skipped=0;message('Выбери свободную землю вдали от воды, камней и стволов.');}
    }
    function choose(x,z){
        const toe=poses.digImpact.toe,p=position();
        const approach=Math.atan2(x-p.x,z-p.z),toeAngle=Math.atan2(toe[0],toe[2]);
        const reach=Math.hypot(toe[0],toe[2]);
        for(const side of [0,.55,-.55,1.15,-1.15,2.3,-2.3,Math.PI]){
            const angle=approach+side,yaw=angle-toeAngle;
            const stand={x:x-Math.sin(angle)*reach,z:z-Math.cos(angle)*reach};
            if(!earth.workable(stand.x,stand.z))continue;
            const dy=surveyHeight(world,x,z)-surveyHeight(world,stand.x,stand.z);
            if(Math.abs(dy)>.32)continue;
            const right={x:Math.cos(angle),z:-Math.sin(angle)};
            const pile={x:x+right.x*.95,z:z+right.z*.95};
            if(!earth.workable(pile.x,pile.z))continue;
            job={x,z,yaw,stand,pile,time:0,started:false,volume:0,pitch:Math.atan2(dy,reach)};
            walkTo(stand);hint.hidden=true;return true;
        }
        return false;
    }
    function update(dt){
        if(flying){flying.t+=dt;if(flying.t>=flying.duration){earth.deposit();flying=null;}}
        if(!job && !flying){
            while(queue.length&&!job){
                const v=queue.shift();if(!choose(v.x,v.z))skipped++;
            }
            if(!job&&(done||skipped)){
                message('Вскопано клеток: '+done+(skipped?' · Пропущено: '+skipped:''));
                done=skipped=0;
            }
        }
        if(!job)return;
        const p=position();
        if(!job.started){
            if(Math.hypot(p.x-job.stand.x,p.z-job.stand.z)>.05)return;
            walkTo(null);job.started=true;
            return;
        }
        const prev=job.time/duration;
        job.time=Math.min(duration,job.time+dt);const phase=job.time/duration;
        if(prev<impact&&phase>=impact)job.volume=earth.scoop(job.x,job.z,job.pile);
        if(prev<release&&phase>=release&&job.volume){
            flying={t:0,duration:.43,from:null,to:job.pile,volume:job.volume};
        }
        if(phase>=1){if(job.volume)done++;else skipped++;job=null;}
    }
    return {begin,drag,finish,cells,update,cancel,get selection(){return selection;},get enabled(){return mode!=='walk';},get action(){return job?.started?job:null;},get flying(){return flying;}};
}

function restTool(tool,body,pose){
    const y=new THREE.Vector3().fromArray(pose.axis),x=new THREE.Vector3().fromArray(pose.right);
    tool.position.fromArray(pose.origin);body.localToWorld(tool.position);
    tool.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,new THREE.Vector3().crossVectors(x,y)));
    tool.quaternion.premultiply(body.quaternion);
}

function gardenSoilVisuals(scene,earth,land,pixels,texture,world,ground,undergrowth){
    const lines=new THREE.LineSegments(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xffe49b,depthTest:false}));
    lines.renderOrder=4;scene.add(lines);
    const chunks=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshLambertMaterial({color:0x795030}),8);
    chunks.frustumCulled=false;chunks.visible=false;scene.add(chunks);
    const toolPoint=new THREE.Vector3(),pose=new THREE.Object3D();
    let revision=-1,outline='';
    function refresh(){
        const vertices=land.geometry.getAttribute('position');
        for(const k of earth.changed){
            const p=earth.coords(k);vertices.setY(k,ground(p.x,p.z));
        }
        const removed=new THREE.Matrix4().makeScale(0,0,0);
        for(const [key,b] of earth.beds){
            pixels[4*((b.z-world.z)*world.width+b.x-world.x)]=255;
            for(const [mesh,index] of undergrowth.get(key)||[]){mesh.setMatrixAt(index,removed);mesh.instanceMatrix.needsUpdate=true;}
            undergrowth.delete(key);
        }
        // Only disturbed terrain needs half-metre triangles. Undisturbed meadow
        // keeps its coarse mesh, with a shared midpoint at each refined edge.
        const fine=new Set(),w=world.width-1,h=world.depth-1,stride=earth.cols;
        for(const k of earth.changed){
            const i=Math.floor(k%stride/2),j=Math.floor(Math.floor(k/stride)/2);
            for(let z=Math.max(0,j-1);z<=Math.min(h-1,j+1);z++)
                for(let x=Math.max(0,i-1);x<=Math.min(w-1,i+1);x++)fine.add(z*w+x);
        }
        if(fine.size){
            const indices=[];
            for(let j=0;j<h;j++)for(let i=0;i<w;i++){
                const cell=j*w+i,k=(j*stride+i)*2,sw=k+2*stride,se=sw+2,ne=k+2;
                const full=fine.has(cell);
                const west=full||(i>0&&fine.has(cell-1)),east=full||(i+1<w&&fine.has(cell+1));
                const north=full||fine.has(cell-w),south=full||fine.has(cell+w);
                if(!west&&!east&&!north&&!south){indices.push(k,sw,ne,ne,sw,se);continue;}
                const edge=[k];if(west)edge.push(k+stride);edge.push(sw);if(south)edge.push(sw+1);
                edge.push(se);if(east)edge.push(ne+stride);edge.push(ne);if(north)edge.push(k+1);
                for(let n=0;n<edge.length;n++)indices.push(k+stride+1,edge[n],edge[(n+1)%edge.length]);
            }
            land.geometry.setIndex(indices);
        }
        vertices.needsUpdate=true;land.geometry.computeVertexNormals();
        land.geometry.computeBoundingSphere();land.geometry.computeBoundingBox();texture.needsUpdate=true;
    }
    function grid(selection){
        const key=selection?[selection.a.x,selection.a.z,selection.b.x,selection.b.z].join('/'):'';
        if(key===outline)return;outline=key;lines.visible=!!selection;if(!selection)return;
        const x0=Math.min(selection.a.x,selection.b.x)-.5,x1=Math.max(selection.a.x,selection.b.x)+.5;
        const z0=Math.min(selection.a.z,selection.b.z)-.5,z1=Math.max(selection.a.z,selection.b.z)+.5;
        const points=[];
        function edge(x,z,u,v){points.push(x,ground(x,z)+.04,z,u,ground(u,v)+.04,v);}
        for(let x=x0;x<=x1;x++)for(let z=z0;z<z1;z+=.5)edge(x,z,x,z+.5);
        for(let z=z0;z<=z1;z++)for(let x=x0;x<x1;x+=.5)edge(x,z,x+.5,z);
        lines.geometry.dispose();lines.geometry=new THREE.BufferGeometry();
        lines.geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    }
    return {update(garden,spade){
        if(revision!==earth.revision){refresh();revision=earth.revision;}
        grid(garden.selection);
        const f=garden.flying,d=garden.action;
        chunks.visible=!!(f||d?.volume&&d.time/2.8<.75);
        if(!chunks.visible)return;
        const start=spade.localToWorld(toolPoint.set(0,.91,.035));
        if(f&&!f.from)f.from=start.clone();
        for(let i=0;i<chunks.count;i++){
            const a=i*2.399,r=.085*Math.sqrt(i/chunks.count),dx=Math.cos(a)*r,dz=Math.sin(a)*r;
            pose.position.copy(f?f.from:start);
            let tilt=.5*a;
            if(f){
                const t=f.t/f.duration,x=f.to.x+dx*2,z=f.to.z+dz*2;
                const y=ground(x,z)+.035;
                pose.position.x+=(x-pose.position.x)*t;pose.position.z+=(z-pose.position.z)*t;
                pose.position.y+=(y-pose.position.y)*t+.5*9.81*f.duration*f.duration*t*(1-t);
                tilt+=t*3;
            }
            pose.position.x+=dx;pose.position.z+=dz;pose.rotation.set(a,tilt,tilt*.6);
            pose.scale.set(.056+i*.004,.047+i*.003,.051+i*.003);pose.updateMatrix();chunks.setMatrixAt(i,pose.matrix);
        }
        chunks.instanceMatrix.needsUpdate=true;
    }};
}
