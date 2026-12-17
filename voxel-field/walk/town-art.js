'use strict';

// Урок Ники и Светы. Сохраняем только идею текущего дня, изображение
// строится по ней и времени урока и для мольберта, и для разговора.
const TownArt=(()=>{
    function journal(store){
        const key='riverside.town.sketch.v1';
        let saved;
        try{saved=JSON.parse(store.getItem(key));}catch{}
        const valid=id=>id==='dog'||id==='cat';
        function read(town,total){
            const r=town[6],lesson=r.agenda.find(a=>a.lesson);
            const minute=total%TownLife.day,finish=r.agenda[r.agenda.indexOf(lesson)+1].at;
            const progress=(minute-lesson.arrive)/(finish-lesson.arrive);
            const pick=saved?.date===r.date&&valid(saved.id)?saved.id:null;
            return {date:r.date,place:lesson.place,fountain:lesson.where==='square',done:minute>=finish,
                started:minute>=lesson.arrive,subject:pick||(r.date%2?'dog':'cat'),pick,
                stage:Math.min(4,Math.max(0,Math.floor(5*progress)))};
        }
        function choose(town,total,id){
            if(!valid(id)||read(town,total).done)return false;
            saved={date:town[6].date,id};
            try{store.setItem(key,JSON.stringify(saved));}catch{}
            return true;
        }
        return {read,choose};
    }
    function paint(canvas,art,stage=art.stage){
        const c=canvas.getContext('2d');
        canvas.width=480;canvas.height=320;
        function oval(x,y,w,h,color,angle=0){
            c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,angle,0,Math.PI*2);c.fill();
        }
        function line(color,width,...points){
            c.strokeStyle=color;c.lineWidth=width;c.lineJoin='round';c.lineCap='round';c.beginPath();
            for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
            c.stroke();
        }
        c.fillStyle='#fff5d8';c.fillRect(0,0,480,320);
        c.save();c.beginPath();c.rect(13,13,454,294);c.clip();
        c.fillStyle='#90d9ec';c.fillRect(0,0,480,320);
        oval(380,79,39,39,'#ffdb5d');
        for(const x of [72,218])for(const [dx,dy] of [[0,0],[22,-10],[47,2]])oval(x+dx,54+dy,25,14,'#fffbed');
        oval(230,304,390,138,'#86bf67');
        oval(425,312,320,108,'#c0d969');
        if(stage>=1){
            for(const x of [48,427,...(art.fountain?[]:[145,320])]){
                line('#92552c',13,x,200,x+4,94);
                for(const [dx,y,r,color] of [[0,102,52,'#29785c'],[-24,121,34,'#409453'],[21,93,35,'#5ea34b'],[-6,76,31,'#88b948']]){
                    oval(x+dx,y,r,r,color);
                }
            }
            if(art.fountain){
                oval(230,182,132,24,'#728b99');oval(230,174,130,21,'#cbd7d9');
                oval(230,174,110,14,'#54b1e0');line('#8995a4',20,230,172,230,87);
                oval(230,98,66,15,'#ccdbe3');oval(230,93,59,9,'#4daddc');
                for(const dir of [-1,1]){
                    line('#fff',5,230,88,230+dir*10,67,230+dir*23,60,230+dir*32,67,230+dir*36,78);
                    line('#c4ffff',6,230+dir*55,95,230+dir*76,115,230+dir*86,159);
                }
            }
        }
        if(stage>=2){
            const dog=art.subject==='dog',fur=dog?'#997055':'#ed8740',dark='#453332';
            oval(239,277,96,13,'#6f9b4c');
            line(fur,18,274,258,305,258,335,233,336,204);
            oval(239,239,51,46,fur);oval(239,242,31,37,'#ffedca');
            for(const side of [-1,1]){
                oval(239+side*37,272,21,10,'#fff1d8');
                if(!dog)line(fur,25,239+side*46,174,239+side*48,135,239+side*21,152);
            }
            oval(239,181,63,51,fur);
            for(const side of [-1,1]){
                if(dog)oval(239+side*58,171,20,43,'#603c34',-side*.36);
                oval(239+side*24,178,7,9,dark);
                oval(241+side*24,175,2.5,3,'#fff');
                oval(239+side*10,200,15,12,'#fff0dc');
                if(!dog)for(const y of [195,205])line(dark,2,239+side*30,y,239+side*70,y+(y-200));
            }
            oval(239,192,9,6,dark);
            line('#ce4843',7,211,228,239,233,267,228);
        }
        if(stage>=3)for(let i=0;i<15;i++){
            const x=i<8?29+i*19:352+(i-8)*17,y=229+(i*23)%52;
            line('#468951',3,x,y,x+2,y+24);
            for(let k=0;k<5;k++)oval(x+6*Math.cos(k*1.257),y+6*Math.sin(k*1.257),5,5,i%2?'#fffdee':'#f0776a');
            oval(x,y,4,4,'#ffca36');
        }
        if(stage>=4){
            c.fillStyle='#365842';c.font='italic bold 24px cursive';c.fillText('Ника',390,296);
        }
        c.restore();
    }
    return {journal,paint};
})();

// Один комплект на город. Мольберт стоит на земле, лист и кисть
// остаются в координатах мира, руки подводятся к точкам хвата.
function townStudio(THREE,scene){
    const easel=new THREE.Group(),pencil=new THREE.Group(),canvas=document.createElement('canvas');
    const texture=new THREE.CanvasTexture(canvas);
    texture.colorSpace=THREE.SRGBColorSpace;
    const paper=new THREE.Mesh(new THREE.PlaneGeometry(.84,.56),
        new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide,toneMapped:false}));
    const wood=new THREE.MeshLambertMaterial({color:0xb7733e});
    function bar(x,y,z,w,h,d){
        const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),wood);
        mesh.position.set(x,y,z);easel.add(mesh);return mesh;
    }
    for(const side of [-1,1])bar(.19*side,.71,-.055,.045,1.46,.05).rotation.z=side*.21;
    bar(0,.69,-.26,.055,1.45,.05).rotation.x=.3;
    bar(0,.65,0,.94,.055,.13);bar(0,1.23,-.03,.48,.05,.06);
    bar(0,.96,-.025,.88,.59,.04);
    function part(y,h,r,tip,color){
        const mesh=new THREE.Mesh(new THREE.CylinderGeometry(tip,r,h,8),new THREE.MeshLambertMaterial({color}));
        mesh.position.y=y;pencil.add(mesh);
    }
    part(-.03,.21,.014,.014,0xdb4837);part(.09,.03,.014,.004,0xffc782);
    part(.11,.01,.005,.001,0x363345);
    easel.name='town-easel';paper.name='town-picture';pencil.name='town-pencil';
    scene.add(easel,paper,pencil);
    const up=new THREE.Vector3(0,1,0),tip=new THREE.Vector3(),hand=new THREE.Vector3(),
        pole=new THREE.Vector3(),axis=new THREE.Vector3(),approach=new THREE.Vector3();
    let last;
    function hide(){easel.visible=paper.visible=pencil.visible=false;}
    function draw(actor,s,art,painting){
        const body=actor.body,showing=!s.at.lesson;
        const stage=showing?4:art.stage,key=stage+art.subject+art.fountain;
        if(last!==key){TownArt.paint(canvas,art,stage);texture.needsUpdate=true;last=key;}
        paper.visible=true;
        if(showing){
            const side=s.yaw>0?-1:1;
            paper.position.copy(body.position);paper.position.x+=actor.height*.19*side;paper.position.z+=.11;
            paper.position.y+=actor.height*.665;
            paper.rotation.y=side*1.08;paper.scale.setScalar(actor.height*.32);
            for(const dir of [-1,1]){
                const grip=dir>0?actor.grip.l:actor.grip.r;
                hand.set(dir*.403,-.13,0);paper.localToWorld(hand);
                pole.set(-.2*side,-1,-dir*side);
                grip.reach(hand,up,approach.set(side,.2,0),pole);
                grip.close(.48,true);
            }
            return;
        }
        easel.visible=true;easel.position.copy(body.position);
        easel.position.x-=.55;easel.position.z-=.1;easel.rotation.y=.69;
        paper.position.set(0,.96,0);easel.localToWorld(paper.position);
        paper.rotation.y=easel.rotation.y;paper.scale.setScalar(1);
        if(!painting)return;
        const t=s.minute*1.5;
        tip.set(.14+.097*Math.sin(t*2.3),.02+.084*Math.sin(t*3.6),.008);
        paper.localToWorld(tip);
        axis.set(-.56,.27,-.78).normalize();
        hand.copy(tip).addScaledVector(axis,-.115);
        actor.grip.r.reach(hand,axis,approach.set(-1,.3,-.1),pole.set(.2,-1,-.7));
        actor.grip.r.close(.84,true);
        pencil.visible=true;
        actor.grip.r.point(pencil.position);
        axis.subVectors(tip,pencil.position);
        pencil.scale.y=Math.min(1.28,axis.length()/.115);
        pencil.quaternion.setFromUnitVectors(up,axis.normalize());
    }
    hide();
    return {hide,draw};
}
