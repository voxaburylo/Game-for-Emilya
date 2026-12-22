'use strict';
// Указатели с картинками на перекрёстках и гирлянды над аллеей новых кварталов.
// Играют дети, которые не читают: на каждой стрелке рисунок места. Нажал на стрелку —
// от героя к этому месту побежала светлая дорожка (guide в walk.js).
const cityWays=Object.freeze({
    // Куда ведут: точка у входа, подпись и рисунок.
    places:{
        season:{x:181.6,z:70,name:'Ковзанка'},
        fun:{x:260,z:71.4,name:'Атракціони'},
        biz:{x:218,z:70,name:'Крамнички'},
        market:{x:92,z:74.6,name:'Ринок'},
        flats:{x:181.4,z:22.4,name:'Новий двір'},
        culture:{x:124.5,z:.6,name:'Будинок культури'},
        park:{x:159.8,z:62,name:'Парк'},
        square:{x:64,z:.6,name:'Площа'},
    },
    // Где стоят столбы: место и список стрелок сверху вниз. Стрелки к местам, которых ещё нет,
    // не вешаем; если нет первого места в списке, столба тоже нет.
    posts:[
        [99,2,['fun','market','culture','square']],
        [128.8,3.1,['flats','culture','park']],
        [170.2,49,['fun','season','flats']],
        [176.4,62,['fun','season','biz','park']],
        [207.8,66.4,['fun','biz','season']],
        [236,66.6,['fun','biz']],
        [80.6,71.6,['market','square']],
    ],
    // Гирлянды: пары точек, между которыми висит провод с лампочками.
    garlands:[[[240,67.4],[248,67.4]],[[248,67.4],[254.2,67.4]],[[217.5,66.9],[226.5,73.1]],[[217.5,73.1],[226.5,66.9]]],
});
// Рисунки 100×100 одним цветом, как на настоящих коричневых туристических знаках.
const cityWayPictures={
    season(g){   // конёк
        g.beginPath();g.moveTo(24,8);g.lineTo(52,8);g.lineTo(54,40);g.quadraticCurveTo(84,44,86,66);g.lineTo(24,66);g.closePath();g.fill();
        g.fillRect(32,66,7,14);g.fillRect(68,66,7,14);
        g.lineWidth=7;g.beginPath();g.moveTo(14,82);g.lineTo(84,82);g.quadraticCurveTo(96,82,94,70);g.stroke();
    },
    fun(g){   // колесо обозрения
        g.lineWidth=6;g.beginPath();g.arc(50,42,32,0,7);g.stroke();
        g.beginPath();for(let i=0;i<4;i++){const a=i*Math.PI/4,c=32*Math.cos(a),s=32*Math.sin(a);g.moveTo(50-c,42-s);g.lineTo(50+c,42+s);}g.lineWidth=3;g.stroke();
        for(let i=0;i<8;i++){const a=i*Math.PI/4;g.beginPath();g.arc(50+34*Math.cos(a),42+34*Math.sin(a),8,0,7);g.fill();}
        g.lineWidth=7;g.beginPath();g.moveTo(50,42);g.lineTo(26,96);g.moveTo(50,42);g.lineTo(74,96);g.stroke();
    },
    biz(g){   // конфета
        g.beginPath();g.arc(50,50,22,0,7);g.fill();
        for(const s of [-1,1]){g.beginPath();g.moveTo(50+s*20,50);g.lineTo(50+s*46,28);g.lineTo(50+s*40,50);g.lineTo(50+s*46,72);g.closePath();g.fill();}
    },
    market(g){   // корзина с яблоками
        for(const [x,y] of [[32,38],[50,32],[68,38]]){g.beginPath();g.arc(x,y,13,0,7);g.fill();}
        g.beginPath();g.moveTo(8,50);g.lineTo(92,50);g.lineTo(80,92);g.lineTo(20,92);g.closePath();g.fill();
        g.lineWidth=5;g.beginPath();g.moveTo(50,20);g.quadraticCurveTo(54,8,64,8);g.stroke();
    },
    flats(g,back){   // многоэтажка
        g.fillRect(22,6,56,90);g.fillStyle=back;
        for(let y=0;y<4;y++)for(let x=0;x<3;x++)g.fillRect(29+x*16,14+y*17,10,10);
        g.fillRect(43,80,14,16);
    },
    culture(g,back){   // две театральные маски в одной: улыбка
        g.beginPath();g.moveTo(12,14);g.quadraticCurveTo(50,26,88,14);g.quadraticCurveTo(94,84,50,96);g.quadraticCurveTo(6,84,12,14);g.fill();
        g.fillStyle=back;for(const x of [33,67]){g.beginPath();g.ellipse(x,42,10,6,0,0,7);g.fill();}
        g.beginPath();g.moveTo(26,60);g.quadraticCurveTo(50,70,74,60);g.quadraticCurveTo(66,86,50,86);g.quadraticCurveTo(34,86,26,60);g.fill();
    },
    park(g){   // дерево и лавочка
        g.beginPath();g.arc(38,32,26,0,7);g.arc(54,42,20,0,7);g.arc(22,44,18,0,7);g.fill();g.fillRect(34,50,8,44);
        g.fillRect(56,66,40,7);g.fillRect(56,78,40,6);g.fillRect(60,66,6,28);g.fillRect(86,66,6,28);
    },
    square(g){   // фонтан
        g.fillRect(10,82,80,12);g.fillRect(45,50,10,34);g.fillRect(28,60,44,8);
        g.lineWidth=6;for(const s of [-1,1])for(const w of [18,36]){g.beginPath();g.moveTo(50,48);g.quadraticCurveTo(50+s*w*.6,-6+w*.4,50+s*w,56);g.stroke();}
    },
};
// Что уже построено: части города, а Дом культуры — здание в раскладке.
const cityWayPosts=(has,layout)=>{
    const open=id=>id==='culture'?layout.items.some(o=>o.id==='culture'):!['season','fun','biz','market'].includes(id)||has(id);
    return cityWays.posts.filter(([,,to])=>open(to[0])).map(([x,z,to])=>[x,z,to.filter(open)]);
};
CityParts.add('ways',({THREE,root,ground,surface,mobile,guide,has,P})=>{
    const {places,garlands}=cityWays,posts=cityWayPosts(has,P.layout),ids=Object.keys(places),brown='#5b3a22',white='#fbf7ec';
    // Один рисунок на все стрелки: строка — место; левая половина смотрит вправо, правая — влево.
    const W=512,H=112,canvas=document.createElement('canvas');canvas.width=W*2;canvas.height=H*ids.length;
    const g=canvas.getContext('2d');
    ids.forEach((id,i)=>{
        for(const side of [0,1]){
            g.save();g.translate(side*W,i*H);
            g.fillStyle=brown;g.fillRect(0,0,W,H);
            const flip=x=>side?W-x:x,line=p=>{g.beginPath();p.forEach(([x,y],n)=>g[n?'lineTo':'moveTo'](flip(x),y));g.closePath();};
            g.strokeStyle=white;g.lineWidth=5;line([[8,8],[W-62,8],[W-12,H/2],[W-62,H-8],[8,H-8]]);g.stroke();
            g.fillStyle=white;line([[W-74,30],[W-32,H/2],[W-74,H-30],[W-62,H/2]]);g.fill();
            g.save();g.translate(flip(62)-40,16);g.scale(.8,.8);g.fillStyle=g.strokeStyle=white;g.lineCap=g.lineJoin='round';
            cityWayPictures[id](g,brown);g.restore();
            g.fillStyle=white;g.textAlign='center';g.textBaseline='middle';g.font='700 44px system-ui,sans-serif';
            g.fillText(places[id].name,flip(270),H/2+3,290);
            g.restore();
        }
    });
    const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
    const blade=new THREE.MeshLambertMaterial({map}),steel=new THREE.MeshLambertMaterial({color:0x83898b}),edge=new THREE.MeshLambertMaterial({color:0x9da2a4});
    // Стрелка: пятиугольник 1.3 м с рисунком с двух сторон.
    const L=1.3,T=.284,tip=L*50/W*1.15,pos=[],uv=[],nor=[],idx=[],pipes=[],rims=[],blades=[],box=[];
    const outline=[[0,-T/2],[L-tip,-T/2],[L,0],[L-tip,T/2],[0,T/2]];
    const seg=mobile?8:14;
    posts.forEach(([x,z,to],n)=>{
        const y=surface(x,z),h=2.34+to.length*.33;
        pipes.push(new THREE.CylinderGeometry(.038,.038,h,seg).translate(x,y+h/2-.05,z),new THREE.SphereGeometry(.05,seg,6).translate(x,y+h-.05,z),
            new THREE.CylinderGeometry(.1,.12,.06,seg).translate(x,y+.02,z));
        box.push({x,z,r:.12});
        to.forEach((id,k)=>{
            const p=places[id],a=Math.atan2(-(p.z-z),p.x-x),row=ids.indexOf(id),cy=y+h-.3-k*.33,c=Math.cos(a),s=Math.sin(a);
            // side 1 смотрит в свою +z, side −1 — обратная сторона.
            for(const side of [1,-1]){
                const base=pos.length/3;
                for(const [u,v] of outline){
                    const lx=u+.03,lz=side*.052;
                    pos.push(x+lx*c+lz*s,cy+v,z-lx*s+lz*c);nor.push(side*s,0,side*c);
                    const t=side>0?u/L*.5:1-u/L*.5;
                    uv.push(t,1-(row+(.5-v/T))/ids.length);
                }
                for(let i=1;i<4;i++)idx.push(base,base+(side>0?i:i+1),base+(side>0?i+1:i));
            }
            const e=new THREE.BoxGeometry(L-tip,T,.098);e.translate((L-tip)/2+.03,0,0);e.rotateY(a);e.translate(x,cy,z);rims.push(e);
            blades.push({id,x:x+c*L/2,y:cy,z:z-s*L/2});
        });
    });
    const add=(geometry,material,shadow)=>{const m=new THREE.Mesh(geometry,material);m.castShadow=!!shadow&&!mobile;m.receiveShadow=true;m.matrixAutoUpdate=false;root.add(m);return m;};
    const face=new THREE.BufferGeometry();face.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    face.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));face.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));face.setIndex(idx);
    add(face,blade);add(cityGeometry(THREE,pipes),steel,true);add(cityGeometry(THREE,rims),edge,true);
    for(const o of [...pipes,...rims])o.dispose();

    // Гирлянды: тёмный провод и тёплые лампочки. Светятся сами, света в игру не добавляют.
    const wire=[],bulbs=[];
    for(const [[ax,az],[bx,bz]] of garlands){
        const ay=ground(ax,az)+3.5,by=ground(bx,bz)+3.5,len=Math.hypot(bx-ax,bz-az),n=Math.round(len/.42);
        const at=t=>[ax+(bx-ax)*t,ay+(by-ay)*t-len*.05*4*t*(1-t),az+(bz-az)*t];
        for(let i=0;i<n;i++){wire.push(...at(i/n),...at((i+1)/n));if(i)bulbs.push(at(i/n));}
    }
    const cord=new THREE.BufferGeometry();cord.setAttribute('position',new THREE.Float32BufferAttribute(wire,3));
    root.add(new THREE.LineSegments(cord,new THREE.LineBasicMaterial({color:0x1d2320})));
    const glow=new THREE.MeshBasicMaterial({color:0xffffff}),lamp=new THREE.SphereGeometry(.045,8,6);lamp.scale(1,1.35,1);
    const lights=new THREE.InstancedMesh(lamp,glow,bulbs.length),m4=new THREE.Matrix4();
    bulbs.forEach(([x,y,z],i)=>lights.setMatrixAt(i,m4.makeTranslation(x,y-.07,z)));root.add(lights);
    lights.computeBoundingSphere();

    // Картинка для значка над целью — та же, что на стрелке.
    const icons=new Map();
    function icon(id){
        if(!icons.has(id)){
            const c=document.createElement('canvas');c.width=c.height=128;const q=c.getContext('2d');
            q.scale(1.28,1.28);q.fillStyle=q.strokeStyle=brown;q.lineCap=q.lineJoin='round';cityWayPictures[id](q,white);icons.set(id,c.toDataURL());
        }
        return icons.get(id);
    }
    const ball=new THREE.Sphere(new THREE.Vector3(),mobile?.5:.4),hit=new THREE.Vector3();
    let shown=-1;
    return {
        obstacles:box,
        update(dt,p,{night}){
            const v=Math.round(night*20)/20;if(v===shown)return;shown=v;
            glow.color.setRGB(.62+.38*v,.55+.33*v,.42+.08*v);
        },
        pick(ray,limit){
            let best=null;
            for(const b of blades){
                ball.center.set(b.x,b.y,b.z);
                if(!ray.ray.intersectSphere(ball,hit))continue;
                const distance=hit.distanceTo(ray.ray.origin);
                if(distance<Math.min(limit,best?.distance??Infinity)&&distance<30)best={distance,tap:()=>guide?.({x:places[b.id].x,z:places[b.id].z},icon(b.id),4)};
            }
            return best;
        },
    };
});
