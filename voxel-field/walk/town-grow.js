'use strict';
// Общее для больших строек города (замок, канатная дорога, домик на дереве, обсерватория):
//   townPlan    — сколько шагов по 50 ₵ занимает каждая часть;
//   townGrower  — части склеены по материалам и растут снизу вверх, треугольник за треугольником;
//   townLevels  — препятствия на разной высоте: под воротами одни, на стене над ними другие;
//   townRide    — посадить героя на горку, в кабинку, качели.
// Рисунок стоит дёшево: одна сетка на материал, рост — простое число «сколько нарисовать».
function townPlan(list){
    const out={};let n=0;
    for(const [name,count] of list){out[name]=[n+1,n+count];n+=count;}
    out.total=n;return Object.freeze(out);
}
// Готова ли часть целиком, когда сделано step шагов.
const townDone=(plan,name,step)=>step>=plan[name][1];

function townGrower(kit,tools,plan){
    const {THREE}=kit,layers=new Map(),buckets=new Map(),spots=[],queue=[];
    const m4=new THREE.Matrix4(),m3=new THREE.Matrix3(),v=new THREE.Vector3(),UP=new THREE.Vector3(0,1,0),low=new THREE.Vector3(),high=new THREE.Vector3();
    let now=-1;
    const smooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
    // Слой — то, что прячется целиком: стена перед камерой, крыша над героем.
    function layer(name){
        if(!layers.has(name)){
            const group=new THREE.Group();group.name='grow-'+name;kit.root.add(group);
            layers.set(name,{group,see:{value:1},boxes:[],materials:new Map()});
        }
        return layers.get(name);
    }
    // Свой материал слоя: точки пропадают через одну, как у деревьев перед камерой.
    function dress(l,material){
        if(!l.boxes.length&&!l.fades)return material;
        if(l.materials.has(material))return l.materials.get(material);
        const m=material.clone(),before=material.onBeforeCompile;
        m.onBeforeCompile=(shader,renderer)=>{
            before.call(material,shader,renderer);shader.uniforms.growSee=l.see;
            shader.fragmentShader='uniform float growSee;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
                if(growSee<.99&&fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>growSee)discard;`);
        };
        m.customProgramCacheKey=()=>'grow-see:'+(material.customProgramCacheKey?.()||'');
        l.materials.set(material,m);return m;
    }
    // Доля [from,to] части name: в эти шаги вещь поднимается от своей нижней точки до верхней.
    function add(geometry,material,matrix,{part,layer:where='',from=0,to=1,own=true}){
        const [a,b]=plan[part],size=b-a+1,l=layer(where),key=where+'|'+material.uuid;
        if(!buckets.has(key))buckets.set(key,{l,material,items:[]});
        buckets.get(key).items.push({geometry,matrix:matrix.clone(),start:a-1+size*from,span:size*(to-from),own});
        return api;
    }
    const spot=(matrix,{part,from=0,to=1})=>{
        const [a,b]=plan[part],size=b-a+1,e=matrix.elements;spots.push({x:e[12],z:e[14],from:a-1+size*from,to:a-1+size*to});return api;
    };
    // Готовые модели: имя в .glb и места.
    function put(name,matrices,options){
        const list=[matrices].flat(),n=list.length,{from=0,to=1,together=false}=options;
        const share=i=>together?{...options}:{...options,from:from+(to-from)*i/n,to:from+(to-from)*(i+1)/n};
        list.forEach((m,i)=>spot(m,share(i)));
        tools.model(name,parts=>{for(const p of parts||[])list.forEach((m,i)=>add(p.geometry,p.glass&&options.glass||options.material||p.material,m,{...share(i),own:false}));});
        return api;
    }
    // Свои детали: build(gather) заполняет склейку досок; at — точка [x,y,z] или матрица места.
    function make(material,at,options,build){
        const b=tools.gather();build(b);const mesh=b.mesh(material),m=at.isMatrix4?at:new THREE.Matrix4().makeTranslation(...at);
        spot(m,options);return add(mesh.geometry,material,m,options);
    }
    function merge({l,material,items}){
        let vertices=0,triangles=0;
        for(const {geometry:g} of items){vertices+=g.attributes.position.count;triangles+=(g.index?.count??g.attributes.position.count)/3;}
        const pos=new Float32Array(vertices*3),nor=new Float32Array(vertices*3),uv=new Float32Array(vertices*2),index=new Uint32Array(triangles*3),born=new Float32Array(triangles);
        let base=0,t=0;
        for(const {geometry:g,matrix,start,span,own} of items){
            const {position:P,normal:N,uv:U}=g.attributes;m3.getNormalMatrix(matrix);let y0=Infinity,y1=-Infinity;
            for(let i=0;i<P.count;i++){
                v.fromBufferAttribute(P,i).applyMatrix4(matrix).toArray(pos,(base+i)*3);y0=Math.min(y0,v.y);y1=Math.max(y1,v.y);
                v.fromBufferAttribute(N,i).applyMatrix3(m3).normalize().toArray(nor,(base+i)*3);
                if(U){uv[(base+i)*2]=U.getX(i);uv[(base+i)*2+1]=U.getY(i);}
            }
            const count=(g.index?.count??P.count)/3,flip=matrix.determinant()<0,tall=Math.max(.01,y1-y0);
            for(let i=0;i<count;i++){
                const q=[0,1,2].map(j=>base+(g.index?g.index.getX(i*3+j):i*3+j));if(flip)q.reverse();
                index.set(q,t*3);
                const top=Math.max(pos[q[0]*3+1],pos[q[1]*3+1],pos[q[2]*3+1]);
                born[t++]=start+span*Math.max(.02,(top-y0)/tall);
            }
            base+=P.count;if(own)g.dispose();
        }
        const order=Uint32Array.from(born.keys()).sort((a,b)=>born[a]-born[b]),sorted=new (vertices<65536?Uint16Array:Uint32Array)(index.length),ends=new Float32Array(triangles);
        order.forEach((from,to)=>{for(let j=0;j<3;j++)sorted[to*3+j]=index[from*3+j];ends[to]=born[from];});
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('normal',new THREE.BufferAttribute(nor,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
        g.setIndex(new THREE.BufferAttribute(sorted,1));g.computeBoundingSphere();
        const mesh=new THREE.Mesh(g,dress(l,material));mesh.castShadow=!kit.mobile&&!material.transparent;mesh.receiveShadow=true;
        mesh.userData.ends=ends;mesh.visible=false;l.group.add(mesh);draw(mesh);
    }
    function draw(mesh){
        const ends=mesh.userData.ends;let a=0,b=ends.length;
        while(a<b){const m=a+b>>1;if(ends[m]<=now+1e-4)a=m+1;else b=m;}
        mesh.visible=a>0;mesh.geometry.setDrawRange(0,a*3);
    }
    // Всё описано: склеить, когда придут модели (по одному материалу за кадр, без рывка).
    function seal(){
        const take=()=>{for(const [key,b] of buckets){queue.push(b);buckets.delete(key);}};
        // Ждём модели: иначе крыши и флаги повисли бы в воздухе. Не пришли — показать хотя бы своё.
        tools.model('~',take);setTimeout(take,15000);return api;
    }
    // Стена или крыша между камерой и героем становится прозрачной целиком.
    // boxes — [x0,y0,z0,x1,y1,z1]; hide — своё правило: (герой, камера) → убрать.
    function fade(name,boxes,hide=null){
        const l=layer(name);l.boxes=boxes.map(b=>new THREE.Box3(new THREE.Vector3(...b.slice(0,3)),new THREE.Vector3(...b.slice(3))));l.hide=hide;l.fades=true;return api;
    }
    const ray=new THREE.Ray(),hit=new THREE.Vector3();
    function update(dt,shown,p){
        if(queue.length)merge(queue.shift());
        if(now!==shown){
            // Первый показ — сразу; дальше стройка прибавляется на глазах.
            now=now<0||!dt?shown:now<shown?Math.min(shown,now+dt*Math.max(1.6,(shown-now)*.6)):shown;
            for(const l of layers.values())for(const m of l.group.children)if(m.userData.ends)draw(m);
        }
        const eye=kit.camera?.position;if(!p||!eye)return;
        v.set(p.x,p.y+1.25,p.z).sub(eye);const far=v.length()-.45;if(far<=0)return;
        ray.origin.copy(eye);ray.direction.copy(v).normalize();
        for(const l of layers.values()){
            if(!l.fades)continue;
            const blocked=l.hide?.(p,eye)||l.boxes.some(b=>b.containsPoint(eye)||ray.intersectBox(b,hit)&&hit.distanceTo(eye)<far);
            l.see.value+=((blocked?.0:1)-l.see.value)*-Math.expm1(-dt*9);if(l.see.value>.985)l.see.value=1;
            l.group.visible=l.see.value>.03;
        }
    }
    // Шаги для townSite: пустые, рост ведёт update; камера смотрит на вещь, которая сейчас поднимается.
    // extra — {номер шага: построить(группа, x, z)} для подвижных вещей.
    function steps(extra={}){
        return Array.from({length:plan.total},(_,i)=>{
            const s=spots.find(q=>i+1>q.from+1e-6&&i<q.to-1e-6)||spots.at(-1);
            return [s.x,s.z,extra[i+1]||(()=>{})];
        });
    }
    // Лента вдоль линии: профиль [[вбок,вверх],…], точки [[x,y,z],…].
    function sweep(profile,points,size=1.5){
        const pos=[],uv=[],index=[],k=profile.length,side=new THREE.Vector3(),up=new THREE.Vector3();let run=0;
        points.forEach((p,i)=>{
            const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];v.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
            side.crossVectors(v,UP).normalize();up.crossVectors(side,v);
            if(i)run+=Math.hypot(p[0]-a[0],p[1]-a[1],p[2]-a[2]);
            let across=0;
            profile.forEach(([s,h],j)=>{
                if(j)across+=Math.hypot(s-profile[j-1][0],h-profile[j-1][1]);
                pos.push(p[0]+side.x*s+up.x*h,p[1]+side.y*s+up.y*h,p[2]+side.z*s+up.z*h);uv.push(across/size,run/size);
                if(i&&j){const q=i*k+j;index.push(q-k-1,q-1,q-k,q-k,q-1,q);}
            });
        });
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();return g;
    }
    // Брус между двумя точками.
    const beam=(b,p,q,w=.08,h=w)=>{const d=[0,1,2].map(i=>q[i]-p[i]),l=Math.hypot(...d);return b.box(w,h,l,(p[0]+q[0])/2,(p[1]+q[1])/2,(p[2]+q[2])/2,Math.atan2(d[0],d[2]),-Math.asin(d[1]/l));};
    const api={add,put,make,seal,fade,update,steps,sweep,beam,layer,spot,smooth,get now(){return now;},
        see:name=>layers.get(name)?.see.value??1};
    return api;
}

// Препятствия с высотой: {…,y0,y1} — от и до над землёй участка; без них мешают на любой высоте.
// Герой на стене замка не упирается в то, что стоит внизу, и наоборот.
function townLevels(all,y){return all.filter(o=>o.y0===undefined||y+1.5>o.y0&&y+.3<o.y1);}
// Высота ног героя над площадкой: по ней выбирают этаж.
const townHeroY=(base=cityPlan.level)=>(globalThis.walkResident?.position.y??base)-base;
// Из нескольких полов под точкой — самый высокий, до которого можно дотянуться ногой.
function townPick(floors,y,step=.5){
    let best=null;for(const f of floors)if(f!==null&&f<=y+step&&(best===null||f>best))best=f;
    return best;
}

// Катание героя. ride: {label, start:{x,z,yaw}, wait(t)→true пока ждём, seat(t,dt)→{x,y,z,yaw,pitch?,clip?,lift?,done?}, exit()→{x,y,z,yaw}, end()}
// yaw — куда герой смотрит (0 — на юг, +z).
function townRide(kit){
    const {THREE}=kit,P=new THREE.Vector3(),A=new THREE.Vector3(),B=new THREE.Vector3(),Q=new THREE.Quaternion(),from=new THREE.Vector3(),fromQ=new THREE.Quaternion(),E=new THREE.Euler(),UP=new THREE.Vector3(0,1,0);
    const smooth=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t)),turn=yaw=>yaw+Math.PI;   // житель модели смотрит в −z
    let run=null;
    function place(person,dt,s){
        const body=person.body,j=person.joints||{},k=(person.height||1.7)/1.76;
        person.play(s.clip||'sit',24,dt,undefined,true);
        body.rotation.order='YXZ';body.quaternion.setFromEuler(E.set(-(s.pitch||0),turn(s.yaw),0,'YXZ'));body.position.set(s.x,s.y,s.z);body.updateMatrixWorld(true);
        if((s.clip||'sit').startsWith('sit')&&j.thighl&&j.thighr){
            j.thighl.getWorldPosition(A);j.thighr.getWorldPosition(B);
            body.position.add(P.set(s.x,s.y+(s.lift??.1)*k,s.z)).sub(A.add(B).multiplyScalar(.5));body.updateMatrixWorld(true);
        }
    }
    function start(ride){
        const acts=globalThis.objectActs;if(!acts||run||acts.busy)return false;
        const m={ride,t:0,on:0,waited:0},s=ride.start;
        m.pose=(person,act,dt)=>pose(m,person,act,dt);
        acts.perform('ride',{label:ride.label,approach:{x:s.x,z:s.z},spot:{x:s.x,z:s.z,yaw:turn(s.yaw),pose:'stand'},pose:m.pose});
        return true;
    }
    function pose(m,person,act,dt){
        const body=person.body,{ride}=m;
        if(run!==m){run=m;m.y=body.position.y;from.copy(body.position);fromQ.copy(body.quaternion);act.spot.pose='sit';ride.begin?.();}
        if(!act.leaving){
            if(!m.go&&ride.wait?.(m.waited+=dt)){
                person.play('idle',24,dt);body.position.copy(from);
                Q.setFromAxisAngle(UP,turn(ride.start.yaw));body.quaternion.slerp(Q,-Math.expm1(-dt*6));fromQ.copy(body.quaternion);
            }else{
                m.go=true;m.on=Math.min(1,m.on+dt/.75);if(m.on>=1)m.t+=dt;
                const s=ride.seat(m.t,dt);place(person,dt,s);
                if(m.on<1){const e=smooth(m.on);P.copy(body.position);Q.copy(body.quaternion);body.position.lerpVectors(from,P,e);body.position.y+=.25*Math.sin(Math.PI*e);body.quaternion.copy(fromQ).slerp(Q,e);body.updateMatrixWorld(true);}
                if(m.t>1&&!m.smile){m.smile=true;person.react?.('smile');}
                if(s.done&&!m.finished){m.finished=true;globalThis.Mood?.happen?.('fun',1,'Весело!');ride.done?.();globalThis.objectActs?.wake?.();}
            }
            m.last=body.position.clone();m.lastQ=body.quaternion.clone();
        }else{
            m.out||=m.go?ride.exit():{x:from.x,y:from.y,z:from.z,yaw:ride.start.yaw};
            const e=Math.abs(m.last.y-m.out.y)>1.6?0:smooth(act.k);
            person.play(e>.55?'sit':'idle',24,dt);
            body.position.set(m.out.x,m.out.y,m.out.z).lerp(m.last,e);
            body.quaternion.setFromAxisAngle(UP,turn(m.out.yaw)).slerp(m.lastQ,e);body.updateMatrixWorld(true);
        }
        act.spot.x=body.position.x;act.spot.z=body.position.z;
        return true;
    }
    // Каждый кадр: катание кончилось или его прервали джойстиком — герой стоит у выхода.
    function update(){
        const m=run;if(!m||globalThis.objectActs?.interaction===m.pose)return;
        run=null;m.ride.end?.();
        const body=globalThis.walkResident;
        if(body&&!m.out&&m.go){const o=m.ride.exit();body.position.set(o.x,o.y,o.z);body.rotation.set(0,turn(o.yaw),0,'XYZ');}
    }
    return {start,update,get riding(){return run?.ride||null;}};
}

// Круглый значок у вещи (ui/world-pins.js): появляется рядом, касание — действие.
function townPins(kit){
    const list=[];
    const add=(img,label,at,radius,tap)=>{
        const el=document.createElement('button');el.type='button';el.className='world-pin';el.hidden=true;el.onclick=e=>{e.stopPropagation?.();tap();};document.body.append(el);
        list.push({el,img,label,at,radius,tap});
    };
    return {add,
        update(p,allowed=true){
            for(const o of list){
                const at=typeof o.at==='function'?o.at():o.at,show=allowed&&!!p&&!!at&&Math.hypot(p.x-at.x,p.z-at.z)<o.radius&&Math.abs(p.y-at.y)<3.2&&!globalThis.objectActs?.acting;
                if(show)globalThis.WorldPins?.set(o.el,{img:o.img,label:o.label,soft:true,at});
                if(o.el.hidden===show)o.el.hidden=!show;
            }
        },
        dispose(){for(const o of list){globalThis.WorldPins?.set(o.el,{at:null});o.el.remove();}list.length=0;}};
}
// Флаг из двух полос, полощется на ветру: wave(время).
function townFlag({THREE},w,h,top,bottom){
    const cloth=new THREE.PlaneGeometry(w,h,10,2).toNonIndexed(),p=cloth.attributes.position,c=[];
    for(let i=0;i<p.count;i+=3){const q=new THREE.Color((p.getY(i)+p.getY(i+1)+p.getY(i+2))>0?top:bottom);for(let j=0;j<3;j++)c.push(q.r,q.g,q.b);}
    cloth.setAttribute('color',new THREE.Float32BufferAttribute(c,3));cloth.translate(w/2,0,0);
    const flag=new THREE.Mesh(cloth,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide})),rest=p.array.slice();
    flag.wave=time=>{
        for(let i=0;i<p.count;i++){const x=rest[i*3];p.setZ(i,Math.sin(x*4.2/w*1.5-time*5)*.09*x);p.setY(i,rest[i*3+1]-.05*x*x/w);}
        p.needsUpdate=true;
    };
    return flag;
}
// Разноцветный залп: конфетти летит из точки at по направлению dir.
function townBurst({THREE,root}){
    const n=90,g=new THREE.BufferGeometry(),pos=new Float32Array(n*3),col=new Float32Array(n*3),speed=new Float32Array(n*3),c=new THREE.Color();let t=9;
    g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('color',new THREE.BufferAttribute(col,3));
    const m=new THREE.Points(g,new THREE.PointsMaterial({size:.13,vertexColors:true,transparent:true,depthWrite:false}));m.frustumCulled=false;m.visible=false;root.add(m);
    return {
        fire(at,dir,power=8){
            t=0;m.visible=true;
            for(let i=0;i<n;i++)for(let j=0;j<3;j++){
                pos[i*3+j]=at[j];speed[i*3+j]=dir[j]*power*(.45+.55*Math.random())+(Math.random()-.5)*power*.45;
                if(!j)c.set([0xe0483c,0xf2bd35,0x3f86d6,0x58ab55,0xf0ece2,0xd86bb0][i%6]).toArray(col,i*3);
            }
            g.attributes.color.needsUpdate=true;
        },
        update(dt){
            if(t>3)return;t+=dt;
            for(let i=0;i<n;i++){for(let j=0;j<3;j++){speed[i*3+j]*=Math.exp(-dt*1.5);pos[i*3+j]+=speed[i*3+j]*dt;}speed[i*3+1]-=3.2*dt;}
            g.attributes.position.needsUpdate=true;m.material.opacity=Math.min(1,(3-t)*1.2);if(t>3)m.visible=false;
        }
    };
}
if(typeof module!=='undefined')module.exports={townPlan,townDone,townGrower,townLevels,townPick,townRide,townPins,townFlag,townBurst};
