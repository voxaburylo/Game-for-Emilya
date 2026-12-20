'use strict';
// Указатель к цели задания (E2): светлые стрелки на земле ведут от жителя к цели,
// а над целью висит круглый значок с картинкой (письмо, корзинка…). Читать не нужно.
// Путь — прямая к цели, без своих расчётов дороги: стрелки из готовой геометрии three.js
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
    return {points};
})();

function createGoalTrail(THREE,scene,ground,{count=14}={}){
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
    let picture='',image=null;
    function paint(){
        const g=canvas.getContext('2d');g.clearRect(0,0,128,128);
        g.fillStyle='#ffffff';g.beginPath();g.arc(64,64,62,0,Math.PI*2);g.fill();
        g.fillStyle='#2f7a52';g.beginPath();g.arc(64,64,55,0,Math.PI*2);g.fill();
        g.fillStyle='#fbfaf3';g.beginPath();g.arc(64,64,47,0,Math.PI*2);g.fill();
        if(image?.complete&&image.naturalWidth)g.drawImage(image,24,24,80,80);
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
    function show(t,{picture:src='../ui/toys/mail.webp'}={}){
        target=t?{x:t.x,z:t.z,y:t.y}:null;
        if(!target)return hide();
        setPicture(src);
    }
    function hide(){target=null;arrows.count=0;pin.visible=ring.visible=false;}
    const m=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),pos=new THREE.Vector3(),one=new THREE.Vector3(1,1,1);
    function update(p,time=performance.now()){
        if(!target){if(arrows.count)hide();return;}
        const y=Number.isFinite(target.y)?target.y:ground(target.x,target.z);
        ring.visible=pin.visible=true;
        ring.position.set(target.x,y+.06,target.z);
        ring.material.opacity=.6+.3*Math.sin(time/250);
        pin.position.set(target.x,y+2.3+.18*Math.sin(time/320),target.z);
        const list=GoalTrail.points(p,target,{count});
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
    return {show,hide,update,get target(){return target;},arrows,pin,ring};
}
