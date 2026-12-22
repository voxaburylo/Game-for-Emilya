'use strict';
// Земля падает вертикально. Пересекаем вертикаль под зубьями с плоскостью
// бортов самосвала или прицепа, даже если колёса стоят на разной высоте.
// x и z — в осях кузова, y — высота борта в мире.
function haulBedAt(body,bed,p){
    body.updateWorldMatrix(true,false);
    const m=body.matrixWorld.elements;
    const dx=p.x-m[12]-bed.top*m[4],dz=p.z-m[14]-bed.top*m[6];
    const det=m[0]*m[10]-m[2]*m[8];
    const x=(dx*m[10]-dz*m[8])/det,z=(dz*m[0]-dx*m[2])/det;
    const y=m[13]+m[1]*x+m[5]*bed.top+m[9]*z;
    const inside=Math.abs(x)<=bed.halfWidth+1e-6&&z>=bed.rear-1e-6&&z<=bed.front+1e-6;
    return {x,z,y,inside};
}

function createHaul(THREE,{earth,ground,collision,state,body,save,message}){
    const truck=state.tipper,{bed,hinge,angle,capacity}=tipperSpec;
    truck.soil=Number.isFinite(truck.soil)?Math.max(0,Math.min(capacity,truck.soil)):0;
    let job=null,lift=0;
    function sync(){body.userData.setLoad(truck.soil/capacity,lift);}
    sync();

    // Попадание в проекцию кузова проверяется отдельно от возможности погрузки.
    // Если борт слишком высок или машина полна, грунт должен остаться в ковше.
    function target(p){return !!p&&haulBedAt(body,bed,p).inside;}
    function height(p){return haulBedAt(body,bed,p).y;}
    if(!Number.isFinite(truck.density)||truck.density<1000||truck.density>2300)truck.density=1440;
    function load(p,volume,density=1440){
        if(job||!p||!Number.isFinite(volume)||volume<=0||!Number.isFinite(p.y))return 0;
        const rim=haulBedAt(body,bed,p);
        if(!rim.inside)return 0;
        if(!truck.owned){message('Сначала нажми «Подать самосвал» у заднего ковша JCB.');return 0;}
        if(p.y<rim.y-1e-6){message('Подними ковш выше борта самосвала.');return 0;}
        const amount=Math.min(volume,capacity-truck.soil);
        if(!amount){message('Кузов полон. Отвези грунт на самосвале.');return 0;}
        if(!Number.isFinite(density)||density<1000||density>2300)density=1440;
        truck.density+=(density-truck.density)*amount/(truck.soil+amount);
        truck.soil+=amount;
        sync();save();
        return amount;
    }

    // За задним бортом оставляем место под весь отпечаток насыпи. Водитель
    // не сталкивается со своей машиной, но остальные машины остаются твёрдыми.
    function clear(x,z){
        return Number.isFinite(x)&&Number.isFinite(z)&&earth.bladeFree(x,z)&&Number.isFinite(ground(x,z))&&
            (!collision||collision.free(x,z,bed.halfWidth));
    }
    const start=.8; // к этому моменту кузов наклонён примерно на 34°
    const blocked='Оставь за самосвалом свободное место для разгрузки.';
    function unload(speed){
        if(job||!truck.owned||state.drive!=='tipper')return false;
        if(!Number.isFinite(speed)||Math.abs(speed)>=.3){message('Останови самосвал для разгрузки.','Сначала остановись');return false;}
        if(!truck.soil){message('Кузов пуст. Загрузи его ковшом JCB.','Кузов пуст');return false;}
        const sx=Math.sin(truck.yaw),sz=Math.cos(truck.yaw);
        const x=truck.x-3.6*sx,z=truck.z-3.6*sz;
        if(earth.requestPermit?.(x,z))return false;
        if(!clear(x,z)){message(blocked,'Нет места за кузовом');return false;}
        const portions=Math.ceil(truck.soil/.5);
        job={x,z,sx,sz,fromX:truck.x,fromZ:truck.z,yaw:truck.yaw,total:truck.soil,
            time:0,portions,step:0,period:Math.max(.24,.55/portions),emitted:0,lowering:false};
        return true;
    }
    function pour(){
        // Переносим землю порциями, каждую сразу сохраняем вместе с остатком.
        // Прерывание или перезагрузка в любой момент не требует повторять выгрузку.
        while(job.time>=start+(job.step+1)*job.period){
            const last=++job.step===job.portions;
            if(!clear(job.x,job.z)){job.lowering=true;break;}
            const amount=last?truck.soil:job.total/job.portions;
            const taken=earth.dumpBlade(job.x,job.z,amount,bed.halfWidth*2,truck.density);
            if(!(taken>0)){job.lowering=true;break;}
            truck.soil-=taken;
            earth.bladeCommit(true);save();
            if(last||taken<amount){job.lowering=true;break;}
        }
    }

    // Один вызов отрисовки для потока. После схода с кромки комья падают
    // в мировых координатах до встречи с растущей насыпью.
    const maxClods=96,clods=[],dummy=new THREE.Object3D(),inverse=new THREE.Matrix4();
    let mesh;
    function emit(n){
        if(!mesh){
            mesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),
                new THREE.MeshLambertMaterial({color:0x795638}),maxClods);
            mesh.name='tipper-clods';mesh.frustumCulled=false;mesh.castShadow=true;
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            body.add(mesh);
        }
        const s=Math.sin(angle*lift),c=Math.cos(angle*lift);
        const dy=bed.floor-hinge.y,dz=bed.rear-hinge.z;
        const y=hinge.y+c*dy-s*dz,z=hinge.z+s*dy+c*dz;
        body.updateWorldMatrix(true,false);
        for(let i=0;i<n&&clods.length<maxClods;i++){
            const r=.07+.095*Math.random(),speed=2.3+1.3*Math.random(),side=Math.random()-.5;
            const p=dummy.position.set((bed.halfWidth-r)*side*2,y+r,z-r).applyMatrix4(body.matrixWorld);
            clods.push({x:p.x,y:p.y,z:p.z,r,age:0,spin:5+Math.random()*8,
                vx:-job.sx*speed+job.sz*side,vy:-.5-Math.random(),vz:-job.sz*speed-job.sx*side});
        }
    }
    function fall(dt){
        if(!clods.length)return;
        body.updateWorldMatrix(true,false);
        inverse.copy(body.matrixWorld).invert();
        let n=0;
        for(const c of clods){
            c.age+=dt;c.x+=c.vx*dt;c.z+=c.vz*dt;
            c.y+=dt*(c.vy-4.905*dt);c.vy-=9.81*dt;
            if(c.age>2||c.y<ground(c.x,c.z))continue;
            dummy.position.set(c.x,c.y,c.z).applyMatrix4(inverse);
            dummy.rotation.set(c.age*c.spin,c.spin,c.age*4);
            dummy.scale.set(c.r,c.r*.72,c.r*1.15);
            dummy.updateMatrix();
            clods[n]=c;
            mesh.setMatrixAt(n++,dummy.matrix);
        }
        clods.length=mesh.count=n;mesh.visible=n>0;mesh.instanceMatrix.needsUpdate=true;
    }
    function update(dt){
        if(!(dt>0)||!Number.isFinite(dt))return;
        if(job){
            let lowerTime=dt;
            const interrupted=state.drive!=='tipper'||!truck.owned||truck.x!==job.fromX||truck.z!==job.fromZ||truck.yaw!==job.yaw;
            if(interrupted){
                job.lowering=true;
                job.interrupted=true;
            }
            if(!job.lowering){
                job.time+=dt;
                lift=Math.min(1,job.time/1.22);
                if(job.time>=start){
                    const flow=Math.min(1,(job.time-start)/(job.period*job.portions));
                    const n=Math.ceil(job.total*48*flow);
                    if(n>job.emitted){emit(n-job.emitted);job.emitted=n;}
                    pour();
                    // Остаток длинного кадра после последней порции идёт на опускание.
                    lowerTime=Math.max(0,job.time-start-job.step*job.period);
                }
            }
            if(job.lowering){
                lift=Math.max(0,lift-lowerTime);
                if(!lift){
                    if(!job.interrupted){
                        const dumped='Выгружено '+Math.round(job.total*1000)+' л';
                        message(truck.soil?blocked:'Кузов пуст. '+dumped+'.',truck.soil?'Нет места за кузовом':dumped);
                    }
                    job=null;
                }
            }
            sync();
        }
        fall(dt);
    }
    // At a receiving station the material goes into the buyer's hopper.
    function handOver(amount,credit){
        if(job||state.drive!=='tipper'||!truck.owned||!(amount>0)||truck.soil<amount)return false;
        if(!credit())return false;
        truck.soil-=amount;
        sync();save();
        return true;
    }
    return {target,height,load,unload,handOver,update,capacity,get density(){return truck.density;},get volume(){return truck.soil;},get busy(){return !!job;}};
}
