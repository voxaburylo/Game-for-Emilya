'use strict';
// Указатель к цели задания (E2): светлые стрелки на земле ведут от жителя к цели,
// а над целью висит круглый значок с картинкой (письмо, корзинка…). Читать не нужно.
// Путь — обход домов и заборов: его считает collision.route (тот же, что для ходьбы по касанию),
// без него — прямая. Стрелки из готовой геометрии three.js
// (ShapeGeometry + InstancedMesh), высота земли берётся у игры (ground).
// Пропадают сами, когда цель достигнута (hide) или задание снято.
const GoalTrail=(()=>{
    // Где стоят стрелки: от шага start до цели, через каждые step метров, не больше count.
    // Чистая функция без three.js — её проверяют тесты.
    function points(from,to,{start=1.4,step=1.5,count=14,stop=1.1}={}){
        const dx=to.x-from.x,dz=to.z-from.z,len=Math.hypot(dx,dz);
        if(len<=start+stop*.5)return [];
        const ux=dx/len,uz=dz/len,yaw=Math.atan2(ux,uz),out=[];
        for(let d=start;d<=len-stop&&out.length<count;d+=step)out.push({x:from.x+ux*d,z:from.z+uz*d,yaw,d});
        return out;
    }
    // То же вдоль ломаной: точки обхода path (без самого жителя), стрелка смотрит вдоль своего отрезка.
    function along(from,path,opts={}){
        const {start=1.4,step=1.5,count=14,stop=1.1}=opts,out=[];
        let total=0,a=from;for(const b of path){total+=Math.hypot(b.x-a.x,b.z-a.z);a=b;}
        if(total<=start+stop*.5)return out;
        a=from;let gone=0,next=start;
        for(const b of path){
            const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
            if(len>1e-6){
                const yaw=Math.atan2(dx/len,dz/len);
                while(next<=gone+len&&next<=total-stop&&out.length<count){
                    const k=(next-gone)/len;out.push({x:a.x+dx*k,z:a.z+dz*k,yaw,d:next});next+=step;
                }
            }
            gone+=len;a=b;
        }
        return out;
    }
    // Далёкую цель ведём по частям: ближняя точка на прямой к цели, не дальше reach и не внутри дома.
    function near(from,to,free,reach=26){
        const len=Math.hypot(to.x-from.x,to.z-from.z);
        if(len<=reach+6)return {x:to.x,z:to.z};
        for(let d=reach;d>8;d-=3){
            const q={x:from.x+(to.x-from.x)*d/len,z:from.z+(to.z-from.z)*d/len};
            if(!free||free(q.x,q.z))return q;
        }
        return {x:from.x+(to.x-from.x)*reach/len,z:from.z+(to.z-from.z)*reach/len};
    }
    // Расстояние от точки до ломаной и её остаток впереди: пройденное отбрасываем.
    function rest(p,from,path){
        let best=Infinity,at=0,a=from;
        path.forEach((b,i)=>{
            const dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz;
            const t=l2?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/l2)):1;
            const off=Math.hypot(p.x-a.x-dx*t,p.z-a.z-dz*t);
            if(off<best-1e-9){best=off;at=i;}
            a=b;
        });
        return {off:best,at,path:path.slice(at)};
    }
    return {points,along,near,rest};
})();

function createGoalTrail(THREE,scene,ground,{count=14,collision=null}={}){
    // Плоская стрелка-«галочка» шириной 0,7 м, остриём вперёд (по +z).
    const shape=new THREE.Shape();
    shape.moveTo(0,.32);shape.lineTo(.36,-.06);shape.lineTo(.2,-.2);shape.lineTo(0,.02);
    shape.lineTo(-.2,-.2);shape.lineTo(-.36,-.06);shape.closePath();
    const geo=new THREE.ShapeGeometry(shape);geo.rotateX(-Math.PI/2);geo.rotateY(Math.PI);
    // rotateX кладёт фигуру на землю остриём к -z; поворот на π возвращает остриё к +z.
    // Непрозрачные и пишут глубину: иначе «зебра» и плитка, нарисованные позже, закрывают стрелки.
    const mat=new THREE.MeshBasicMaterial({color:0xffffff,
        polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,fog:false});
    const arrows=new THREE.InstancedMesh(geo,mat,count);
    arrows.name='goal-trail';arrows.renderOrder=3;arrows.frustumCulled=false;arrows.count=0;
    arrows.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(count*3),3);
    arrows.userData.skipSunCast=true;
    scene.add(arrows);

    // Значок над целью: круг как у кнопок у вещей (.tractor-pin), внутри картинка задания.
    const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
    const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
    const pin=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthTest:false,transparent:true,fog:false}));
    pin.scale.set(1.1,1.1,1);pin.renderOrder=9;pin.visible=false;pin.name='goal-pin';scene.add(pin);
    const ring=new THREE.Mesh(new THREE.RingGeometry(.55,.72,40),
        new THREE.MeshBasicMaterial({color:0xffe08a,side:THREE.DoubleSide,transparent:true,opacity:.85,depthWrite:false,fog:false}));
    ring.geometry.rotateX(-Math.PI/2);ring.renderOrder=3;ring.visible=false;scene.add(ring);
    let picture='',image=null,badge=0;
    function paint(){
        const g=canvas.getContext('2d');g.clearRect(0,0,128,128);
        g.fillStyle='#ffffff';g.beginPath();g.arc(64,64,62,0,Math.PI*2);g.fill();
        g.fillStyle='#2f7a52';g.beginPath();g.arc(64,64,55,0,Math.PI*2);g.fill();
        g.fillStyle='#fbfaf3';g.beginPath();g.arc(64,64,47,0,Math.PI*2);g.fill();
        if(image?.complete&&image.naturalWidth)g.drawImage(image,24,24,80,80);
        // Сколько ещё осталось (писем): красный кружок с цифрой в углу значка.
        if(badge>1){
            g.fillStyle='#ffffff';g.beginPath();g.arc(100,28,28,0,Math.PI*2);g.fill();
            g.fillStyle='#d8432f';g.beginPath();g.arc(100,28,24,0,Math.PI*2);g.fill();
            g.fillStyle='#ffffff';g.font='900 36px system-ui';g.textAlign='center';g.textBaseline='middle';g.fillText(String(badge),100,30);
        }
        tex.needsUpdate=true;
    }
    function setPicture(src){
        if(src===picture)return;
        picture=src;image=null;paint();
        if(!src)return;
        const im=new Image();im.onload=()=>{if(picture===src){image=im;paint();}};im.src=src;image=im;
    }

    let target=null;
    const colour=new THREE.Color();
    function show(t,{picture:src='../ui/toys/mail.webp',count:left=0}={}){
        // Та же цель каждый кадр (стройка города): найденный путь остаётся.
        if(!t||!target||target.x!==t.x||target.z!==t.z)way=null;
        target=t?{x:t.x,z:t.z,y:t.y}:null;
        if(!target)return hide();
        const redraw=badge!==left;badge=left;
        if(redraw&&src===picture)paint();
        setPicture(src);
    }
    // Обход считаем редко: новая цель, сошёл с пути, прошёл большую часть — и не чаще раза в 0,6 с.
    let way=null,wayTime=-1e9;
    // Житель стоит на месте — путь тот же: в городе поиск занимает 20–30 мс, раз в 0,6 с это заметный рывок.
    function route(p,time){
        if(!collision?.route)return GoalTrail.points(p,target,{count});
        const cut=way&&GoalTrail.rest(p,way.from,way.path);
        const left=cut?cut.path.reduce((s,b,i)=>s+Math.hypot(b.x-(i?cut.path[i-1].x:p.x),b.z-(i?cut.path[i-1].z:p.z)),0):0;
        const still=way&&Math.hypot(p.x-way.from.x,p.z-way.from.z)<.5;
        if(!way||time-wayTime>(still?5000:600)&&(cut.off>1.8||!way.whole&&left<14)){
            const goal=GoalTrail.near(p,target,collision.free);
            way={from:{x:p.x,z:p.z},path:collision.route(p.x,p.z,goal.x,goal.z),whole:goal.x===target.x&&goal.z===target.z};
            wayTime=time;
            return GoalTrail.along(p,way.path,{count});
        }
        return GoalTrail.along(p,cut.path,{count});
    }
    function hide(){target=way=null;arrows.count=0;pin.visible=ring.visible=false;}
    const m=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),pos=new THREE.Vector3(),one=new THREE.Vector3(1,1,1);
    // lane — готовый путь по дорогам (way-guide.js); за рулём стрелки крупнее, реже и дальше.
    // Внутри магазина, подъезда или квартиры стрелки по улице не рисуем; цель помним (indoors).
    let indoors=false;
    function setIndoors(on){indoors=!!on;if(indoors){arrows.count=0;pin.visible=ring.visible=false;}}
    function update(p,time=performance.now(),lane=null){
        if(!target){if(arrows.count)hide();return;}
        if(indoors)return;
        const y=Number.isFinite(target.y)?target.y:ground(target.x,target.z);
        ring.visible=pin.visible=true;
        ring.position.set(target.x,y+.06,target.z);
        ring.material.opacity=.6+.3*Math.sin(time/250);
        pin.position.set(target.x,y+2.3+.18*Math.sin(time/320),target.z);
        const list=lane?GoalTrail.along(p,lane.path,lane.drive?{count,start:7,step:4}:{count:Math.min(count,9),step:2}):route(p,time);
        one.setScalar(lane?.drive?2.2:1);
        // Волна света бежит от жителя к цели: видно, куда идти.
        list.forEach((a,i)=>{
            q.setFromAxisAngle(up,a.yaw);
            pos.set(a.x,ground(a.x,a.z)+.02,a.z);
            m.compose(pos,q,one);arrows.setMatrixAt(i,m);
            const wave=.5+.5*Math.sin(time/180-a.d*1.4);
            colour.setRGB(1,.86+.14*wave,.45+.5*wave);arrows.setColorAt(i,colour);
        });
        arrows.count=list.length;
        arrows.instanceMatrix.needsUpdate=true;arrows.instanceColor.needsUpdate=true;
    }
    return {show,hide,update,setIndoors,get target(){return target;},arrows,pin,ring};
}
