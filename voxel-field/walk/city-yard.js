'use strict';
// Детская площадка во дворе новых многоэтажек, какие стоят в каждом дворе Синельниково:
// крашеные качели на цепях, железная горка, песочница с «грибком» и клумбы из старых шин.
CityParts.add('yard',({THREE,root,ground,mobile,tex,shared})=>{
    const seg=mobile?8:14,colour=new THREE.Color(),painted=[],tints=[],wood=[],sand=[];
    const picture=url=>{const t=tex(url);shared.add(t);return t;};
    // Крашеное железо и резина — одна сетка с цветом в вершинах.
    const paint=(g,c,x=0,y=0,z=0)=>{g.translate(x,y,z);painted.push(g);tints.push([g.attributes.position.count,c]);};
    const v=(...p)=>new THREE.Vector3(...p);
    function pipe(a,b,r,c){
        const d=b.clone().sub(a),g=new THREE.CylinderGeometry(r,r,d.length(),seg);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0,1,0),d.normalize()));
        const m=a.clone().add(b).multiplyScalar(.5);paint(g,c,m.x,m.y,m.z);
    }
    const plank=(w,h,d,x,y,z,ry=0,rx=0)=>{
        const g=new THREE.BoxGeometry(w,h,d),uv=g.attributes.uv,long=Math.max(w,d);
        for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*long/1.4,uv.getY(i)*.16);
        g.rotateX(rx).rotateY(ry).translate(x,y,z);wood.push(g);return g;
    };
    const blue=0x4a6d87,yellow=0xb9985a,red=0x8a4238,green=0x55755a,rubber=0x26282a;

    // Качели: две опоры «домиком» и балка вдоль z.
    const S={x:191,z:29.2},sy=ground(S.x,S.z),top=sy+2.35;
    for(const s of [-1,1]){
        for(const k of [-1,1])pipe(v(S.x+k*.75,sy-.1,S.z+s*1.75),v(S.x,top,S.z+s*1.6),.036,blue);
        pipe(v(S.x-.45,sy+.95,S.z+s*1.69),v(S.x+.45,sy+.95,S.z+s*1.69),.024,yellow);
    }
    pipe(v(S.x,top,S.z-1.68),v(S.x,top,S.z+1.68),.042,yellow);

    // Горка: лесенка с севера, площадка с перилами, жёлоб из листа к югу.
    const G={x:187.3,z:28.4},gy=ground(G.x,G.z),deck=gy+1.5;
    for(const s of [-1,1]){
        const x=G.x+s*.3;
        pipe(v(x,gy-.1,G.z-1.35),v(x,deck+.75,G.z-.42),.026,green);
        pipe(v(x,gy-.1,G.z+.3),v(x,deck+.7,G.z+.3),.03,green);
        pipe(v(x,deck+.72,G.z-.44),v(x,deck+.7,G.z+.3),.024,red);
        pipe(v(x,deck+.7,G.z+.3),v(x,deck+.16,G.z+.75),.022,red);
    }
    for(let i=0;i<5;i++){const t=(i+.6)/5*.66;pipe(v(G.x-.3,gy+.05+t*2.2,G.z-1.3+t*.93),v(G.x+.3,gy+.05+t*2.2,G.z-1.3+t*.93),.017,yellow);}
    plank(.6,.05,.72,G.x,deck,G.z-.06);
    const run=[[.3,1.5],[.8,1.28],[1.4,.86],[2,.46],[2.5,.24],[3,.2]],chute=[];
    for(let i=0;i<run.length-1;i++){
        const [z0,y0]=run[i],[z1,y1]=run[i+1],len=Math.hypot(z1-z0,y1-y0)+.03,rx=Math.atan2(y0-y1,z1-z0);
        const at=(g,x,y)=>{g.translate(x,y,0).rotateX(rx).translate(G.x,gy+(y0+y1)/2,G.z+(z0+z1)/2);return g;};
        chute.push(at(new THREE.BoxGeometry(.52,.02,len),0,0));
        for(const s of [-1,1]){const side=at(new THREE.BoxGeometry(.03,.16,len),s*.27,.07);painted.push(side);tints.push([side.attributes.position.count,red]);}
    }
    for(const s of [-1,1])pipe(v(G.x+s*.22,gy-.1,G.z+2.6),v(G.x+s*.22,gy+.2,G.z+2.6),.024,green);

    // Песочница и «грибок» над ней.
    const B={x:184.2,z:29},by=ground(B.x,B.z);
    for(const s of [-1,1]){plank(2.5,.2,.12,B.x,by+.09,B.z+s*1.2);plank(.12,.2,2.5,B.x+s*1.2,by+.09,B.z);
        for(const k of [-1,1])plank(.42,.045,.42,B.x+s*1.08,by+.21,B.z+k*1.08,Math.PI/4);}
    const heap=new THREE.PlaneGeometry(2.3,2.3,14,14).rotateX(-Math.PI/2),hp=heap.attributes.position;
    for(let i=0;i<hp.count;i++){const x=hp.getX(i),z=hp.getZ(i);hp.setY(i,.13+.2*Math.exp(-((x-.35)**2+(z+.3)**2)*3.2)+.018*Math.sin(x*7+z*5)+.014*Math.cos(z*9-x*4));}
    heap.computeVertexNormals();sand.push(heap.translate(B.x,by,B.z));
    pipe(v(B.x-.75,by-.1,B.z+.6),v(B.x-.75,by+2.05,B.z+.6),.05,0xd8d2c2);
    paint(new THREE.ConeGeometry(1.2,.5,mobile?14:22,1),red,B.x-.75,by+2.25,B.z+.6);
    for(let i=0;i<7;i++){const a=i*2.4,r=.35+(i%3)*.27,d=new THREE.CylinderGeometry(.1,.1,.012,10);
        d.rotateZ(-Math.atan2(.5,1.2)).rotateY(-a);paint(d,0xe9e4d6,B.x-.75+Math.cos(a)*r,by+2.5-r*.5/1.2+.006,B.z+.6+Math.sin(a)*r);}

    // Старые шины, до половины вкопанные вдоль стоянки: каждая своего цвета, как красят в каждом дворе.
    const tyres=[];
    [0xd8d2c2,blue,yellow,green].forEach((c,i)=>{
        const x=180.9,z=27.3+i*1.12,y=ground(x,z);
        paint(new THREE.TorusGeometry(.3,.095,mobile?6:9,mobile?14:20).rotateY(Math.PI/2),i%2?c:rubber,x,y,z);
        paint(new THREE.TorusGeometry(.215,.022,5,mobile?14:20).rotateY(Math.PI/2),i%2?rubber:c,x-.085,y,z);
        tyres.push({x,z,r:.32});
    });

    const mesh=(parts,material,cast=true)=>{
        const m=new THREE.Mesh(cityGeometry(THREE,parts),material);for(const g of parts)g.dispose();
        m.castShadow=cast&&!mobile;m.receiveShadow=true;m.matrixAutoUpdate=false;root.add(m);return m;
    };
    const iron=mesh(painted,new THREE.MeshLambertMaterial({vertexColors:true,color:new THREE.Color(2.1,2.1,2.1),map:picture('decor/plastered_wall_04.jpg')})),col=[];
    // Краска выгорела и облезла (фото штукатурки поверх цвета), у земли темнее от грязи.
    let at=0;const p=iron.geometry.attributes.position,base=ground(187,29);
    for(const [n,c] of tints){
        for(let i=0;i<n;i++,at++){const h=Math.min(1,Math.max(0,(p.getY(at)-base)/.5));colour.set(c).multiplyScalar(.62+.38*h);col.push(colour.r,colour.g,colour.b);}
    }
    iron.geometry.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    const planks=new THREE.MeshLambertMaterial({map:picture('decor/brown_planks_03.jpg')});
    mesh(wood,planks);
    mesh(chute,new THREE.MeshLambertMaterial({color:0xaab0b2}));
    const pit=mesh(sand,new THREE.MeshLambertMaterial({map:picture('models/foundation-sand.webp')}),false);
    pit.name='sandbox';

    // Сиденья на цепях качаются от ветра, а от касания — высоко.
    const chainMat=new THREE.MeshLambertMaterial({color:0x6f7577}),seats=[];
    for(const s of [-1,1]){
        const seat=new THREE.Group(),chains=[];seat.position.set(S.x,top,S.z+s*.75);
        for(const k of [-1,1]){chains.push(new THREE.CylinderGeometry(.009,.009,1.82,5).translate(0,-.91,k*.23));}
        const c=new THREE.Mesh(cityGeometry(THREE,chains),chainMat),b=new THREE.Mesh(new THREE.BoxGeometry(.2,.035,.54).translate(0,-1.83,0),planks);
        for(const g of chains)g.dispose();
        c.castShadow=b.castShadow=!mobile;seat.add(c,b);root.add(seat);seats.push({seat,push:.05,phase:s});
    }
    const ball=new THREE.Sphere(new THREE.Vector3(),.75),hit=new THREE.Vector3();
    const acts=()=>globalThis.objectActs,joy=()=>globalThis.Mood?.happen?.('fun',1,'Весело!');

    // Песочница: герой садится у горки песка, и на ней вырастают куличики.
    const wet=pit.material.clone();wet.color.set(0xc9a36c);   // мокрый песок темнее сухого
    const cakes=new THREE.Group();cakes.visible=false;root.add(cakes);
    for(const [x,z,r] of [[.1,.2,.17],[-.28,-.02,.14],[.42,.42,.13]]){
        const m=new THREE.Mesh(new THREE.CylinderGeometry(r*.72,r,r*1.3,14).translate(0,r*.65,0),wet);
        m.position.set(B.x+x,by+.13,B.z+z);m.castShadow=!mobile;cakes.add(m);
    }
    let cakesLeft=0;
    function digSand(){
        const a=acts();if(!a||a.busy)return;
        const spot={x:B.x+.15,z:B.z+.85,y:ground(B.x+.15,B.z+.85),yaw:0,pose:'stand'};
        a.perform('pick',{spot,approach:spot,seconds:5,as:'sandbox',label:'Ліпить пасочки',done(){cakes.visible=true;cakesLeft=90;joy();}});
    }
    // Горка: по лесенке наверх, сел, съехал, встал внизу. s — секунды от начала.
    const T={climb:2.4,sit:.8,ride:1.7},total=T.climb+T.sit+T.ride,ease=k=>k*k*(3-2*k);
    const chuteY=z=>{
        for(let i=1;i<run.length;i++){const [z0,y0]=run[i-1],[z1,y1]=run[i];if(z<=z1)return y0+(y1-y0)*Math.max(0,(z-z0)/(z1-z0));}
        return run[run.length-1][1];
    };
    function slideAt(s){
        if(s<T.climb){const k=s/T.climb;return {z:-1.95+1.85*k,y:1.53*Math.min(1,Math.max(0,(k-.2)/.75)),sit:0};}
        s-=T.climb;
        if(s<T.sit){const k=ease(s/T.sit);return {z:-.1+.4*k,y:1.53,sit:k};}
        const k=Math.min(1,(s-T.sit)/T.ride),z=.3+2.6*k*k*(1.6-.6*k);
        return {z,y:chuteY(z),sit:1};
    }
    const foot=v(),knee=v(),was=v(),exit={x:G.x,z:G.z+3.55};
    let sliding=null;
    function slidePose(m,person,act,dt){
        sliding=m;
        const body=person.body,j=person.joints,k=(person.height||1.7)/1.76;
        body.rotation.set(0,Math.PI,0,'YXZ');
        if(act.leaving||m.t>=total){
            const e=act.leaving?ease(act.k):1;
            person.play(e>.5?'sit':'idle',24,dt,undefined,true);
            const low=slideAt(total);
            body.position.set(exit.x,ground(exit.x,exit.z),G.z+low.z+(exit.z-G.z-low.z)*(1-e));
            if(!m.done){m.done=true;joy();acts()?.wake?.();}
        }else{
            m.t+=dt;
            const q=slideAt(m.t),y=gy+q.y;
            person.play(q.sit>.4?'sit':'walk',24*.75,dt,undefined,true);
            body.position.set(G.x,y,G.z+q.z);body.updateMatrixWorld(true);
            if(q.sit>.4&&j?.thighl){
                // Бёдра на лотке, ноги вытянуты вперёд по спуску.
                body.position.y+=y+.12*k-j.thighl.getWorldPosition(was).y;body.updateMatrixWorld(true);
                if(typeof fitLimb==='function'&&j.footl)for(const [n,side] of [['l',-1],['r',1]]){
                    const z=q.z+.8*k;
                    foot.set(G.x-side*.11,gy+chuteY(z)+.1*k,G.z+z).sub(j['foot'+n].getWorldPosition(was));
                    fitLimb(j['thigh'+n],j['shin'+n],j['foot'+n],foot,knee.set(0,1,.4));
                }
            }
        }
        body.updateMatrixWorld(true);
        act.spot.x=body.position.x;act.spot.z=body.position.z;
        return true;
    }
    function slide(){
        const a=acts();if(!a||a.busy)return;
        const m={t:0,done:false},at={x:G.x,z:G.z-1.95};
        m.pose=(person,act,dt)=>slidePose(m,person,act,dt);
        a.perform('ride',{label:'Гірка',approach:at,spot:{...at,y:gy,yaw:Math.PI,pose:'stand'},pose:m.pose});
    }
    // Джойстик прервал спуск: герой не остаётся в воздухе, а стоит внизу горки.
    function release(){
        const m=sliding;if(!m||acts()?.interaction===m.pose)return;
        sliding=null;
        const body=globalThis.walkResident;if(!body)return;
        if(!m.done){body.position.set(exit.x,ground(exit.x,exit.z),exit.z);body.rotation.set(0,Math.PI,0,'XYZ');}
    }
    const slideBox=new THREE.Box3(v(G.x-.45,gy-.1,G.z-1.5),v(G.x+.45,gy+2.3,G.z+3.05)),sandBox=new THREE.Box3(v(B.x-1.3,by-.1,B.z-1.3),v(B.x+1.3,by+.5,B.z+1.3));
    return {
        obstacles:[{x:S.x,z:S.z,hw:.5,hd:1.8,rot:0},{x:G.x,z:G.z+.75,hw:.36,hd:2.2,rot:0},{x:B.x-.75,z:B.z+.6,r:.16},...tyres],
        update(dt){
            release();
            if(cakesLeft>0&&(cakesLeft-=dt)<=0)cakes.visible=false;
            for(const s of seats){
                s.phase+=Math.min(dt,.1)*2.3;s.push+=(.05-s.push)*Math.min(1,dt*.16);
                s.seat.rotation.z=Math.sin(s.phase)*s.push;
            }
        },
        pick(ray,limit){
            let best=null;
            for(const s of seats){
                ball.center.set(S.x,top-1.5,s.seat.position.z);
                if(!ray.ray.intersectSphere(ball,hit))continue;
                const distance=hit.distanceTo(ray.ray.origin);
                if(distance<Math.min(limit,best?.distance??Infinity)&&distance<20)best={distance,tap(){s.push=.75;}};
            }
            for(const [box,tap] of [[slideBox,slide],[sandBox,digSand]]){
                if(!ray.ray.intersectBox(box,hit))continue;
                const distance=hit.distanceTo(ray.ray.origin);
                if(distance<Math.min(limit,best?.distance??Infinity)&&distance<20)best={distance,tap};
            }
            return best;
        },
    };
});
