'use strict';
// Живые окна (22.12.2026): свет в окне горит, только пока в комнате кто-то есть.
// Житель вошёл — включил, вышел или лёг спать — выключил; в окне видно его силуэт.
//
//   горожане TownLife  — по их настоящему расписанию (дома они или на работе), каждый в своём доме;
//   соседи многоэтажек — Apartments; пустая квартира стоит тёмной, пока её не сдали жильцам;
//   остальные дома     — семьи с распорядком от номера дома: он одинаков у всех игроков.
//
// Всё считается только от часов города, без таймеров. Источников света three.js здесь нет:
// у каждого окна номер комнаты (атрибут aLife), а состояние комнат лежит в маленькой картинке,
// которую читает шейдер стекла. Поэтому сотни окон стоят столько же, сколько раньше.
const WindowLife=(()=>{
    const DAY=1440,STEP=20,WALK=1.5;   // минуты города; житель проходит 1,5 м за минуту (она длится 1,5 с)
    function hash(...a){
        let h=2166136261;
        for(const c of a.join('/'))h=Math.imul(h^c.charCodeAt(0),16777619);
        h=Math.imul(h^h>>>15,2246822507);h=Math.imul(h^h>>>13,3266489909);
        return ((h^h>>>16)>>>0)/4294967296;
    }
    const clamp=v=>Math.max(0,Math.min(1,v));

    // ---------- кто живёт в квартире ----------
    function family(id){
        const n=hash(id,'n')<.3?1:hash(id,'n')<.75?2:3,people=[];
        for(let i=0;i<n;i++){
            const child=i===2,old=n<3&&hash(id,'old')<.25,r=k=>hash(id,i,k);
            people.push({id:id+'#'+i,child,wake:375+r('w')*75,
                leave:old?0:465+r('l')*60,back:old?0:(child?840:1020)+r('b')*(child?90:150),
                bed:child?1275+r('s')*45:1330+r('s')*170});
        }
        return {id,people,tv:hash(id,'tv')<.65,cool:hash(id,'cool')<.3};
    }
    // Куда человек идёт в это время суток: k кухня, l гостиная, b спальня, c вторая комната.
    function choose(who,step){
        const m=((step*STEP)%DAY+DAY)%DAY,r=hash(who.id,step);
        if(who.child)return r<.6?'c':r<.8?'l':'k';
        if(m<600)return r<.55?'k':r<.8?'b':'l';
        if(m<1150)return r<.55?'k':r<.85?'l':'c';
        return r<.55?'l':r<.75?'k':r<.88?'b':'c';
    }
    const edge=(who,step)=>(step+hash(who.id,step,'e')*.6)*STEP;
    // Непрерывное пребывание в одной комнате внутри промежутка [a,b], когда человек дома.
    function wander(who,t,a,b){
        let s=Math.floor(t/STEP);
        if(t<edge(who,s))s--;
        const room=choose(who,s);let p=s,q=s;
        while(edge(who,p)>a&&choose(who,p-1)===room)p--;
        while(edge(who,q+1)<b&&choose(who,q+1)===room)q++;
        return {room,from:Math.max(a,edge(who,p)),to:Math.min(b,edge(who,q+1))};
    }
    // Перед сном человек идёт в спальню, а потом гасит свет.
    function evening(who,t,a,b){
        const last=Math.max(a,b-14);
        return t>=last?{room:who.child?'c':'b',from:last,to:b}:wander(who,t,a,last);
    }
    // Где человек сейчас: {room,from,to} или null (спит либо не дома).
    function person(who,t){
        const day=Math.floor(t/DAY);
        for(const d of [day-1,day]){
            const z=d*DAY,m=t-z;
            if(m>=who.wake&&m<who.bed){
                const awake=z+who.wake,bed=z+who.bed;
                if(!who.leave)return evening(who,t,awake,bed);
                if(m<who.leave)return wander(who,t,awake,z+who.leave);
                return m>=who.back?evening(who,t,z+who.back,bed):null;
            }
        }
        // Иногда ночью кто-нибудь идёт на кухню попить воды.
        const at=day*DAY+110+hash(who.id,day,'n')*150;
        return hash(who.id,day,'night')<.18&&t>=at&&t<at+9?{room:'k',from:at,to:at+9}:null;
    }
    // Горожанин города: s — TownBrain.sample('town.N').
    function resident(who,s,t){
        if(!s||s.walk||s.place!=='home')return null;
        const z=Math.floor(t/DAY)*DAY,a=z+Math.min(t-z,s.at.arrive),b=z+(s.next?.at??DAY),what=s.at.action;
        if(what==='Спит')return null;
        const eat=/ужин|завтрак|корм/i.test(what),stay=room=>({room,from:a,to:b});
        if(what==='Просыпается')return stay('b');
        if(what==='Делает уроки')return stay('c');
        if(!eat)return wander(who,t,a,b);
        if(b-a<=60)return stay('k');
        return t<a+45?{room:'k',from:a,to:a+45}:s.next?.action==='Спит'?evening(who,t,a+45,b):wander(who,t,a+45,b);
    }
    // Лампа: вошёл — через секунду щёлкнул выключателем; перед уходом погасил.
    const lamp=(v,t)=>clamp((t-v.from-.6)/.12)*clamp((v.to-.3-t)/.12);
    // Силуэт: вошёл, прошёлся вдоль окон, постоял, сел (не виден); временами снова подходит к окну.
    function figure(who,v,room,t){
        const a=room.min-.55,b=room.max+.55,span=b-a,r=k=>hash(who.id,v.room,Math.round(v.from),k);
        const door=hash(room.key,'door')<.5?a:b,size=who.child?.76:1;
        const spot=k=>a+span*(.25+.5*r(k));
        const go=(from,to,s)=>from+Math.sign(to-from)*Math.min(Math.abs(to-from),s*WALK);
        const first=spot('p'),into=t-v.from,left=v.to-t,out=Math.abs(first-door)/WALK;
        if(left<out+.5)return {x:go(first,door,Math.max(0,out+.5-left)),near:1,size};
        const linger=Math.abs(first-door)/WALK+(v.room==='k'?6:2)+r('t')*4;
        if(into<linger)return {x:go(door,first,into),near:clamp((linger-into)/.8),size};
        const turn=Math.floor(into/9),u=into-turn*9;
        if(turn&&r('v'+turn)<.45&&u<6){
            const to=spot('q'+turn);
            return {x:u<3?go(first,to,u):go(to,first,u-3),near:clamp(u/.8)*clamp((6-u)/.8),size};
        }
        return {x:first,near:left<out+1.3?clamp((out+1.3-left)/.8):0,size};
    }
    // ---------- заведения: [открыто, закрыто], доля комнат с дежурным светом ночью ----------
    const hours={hospital:[0,DAY,1],police:[0,DAY,.6],fire:[0,DAY,.6],school:[455,1050,0],office:[470,1160,.05],
        culture:[540,1330,0],hotel:[0,DAY,.45]};
    const dark={on:0,hue:0,x:0,near:0,size:1};

    // Состояние комнаты в минуту t. hue: 0 тёплая лампа, .5 белая, 1 телевизор.
    function state(room,t,sample){
        if(room.kind==='stairs')return {...dark,on:.42,hue:.35};
        if(room.kind==='work'){
            const [a,b,share]=hours[room.style]||[470,1270,0],m=((t%DAY)+DAY)%DAY+(hash(room.key,'h')-.5)*50*(b-a<DAY);
            const on=b-a>=DAY?hash(room.key,'duty')<share:m>=a&&m<b?hash(room.key,'day')<.85:hash(room.key,'duty')<share;
            return on?{...dark,on:.85,hue:.5}:dark;
        }
        if(room.look)return {...dark,...room.look()};   // дома игроков (home-windows.js)
        if(room.empty?.())return dark;
        const home=room.home;let out=dark;
        for(const who of home.people){
            const v=who.town!=null?resident(who,sample?.('town.'+who.town,t),t):person(who,t);
            if(!v||(room.alias?.[v.room]||v.room)!==room.room)continue;
            const on=lamp(v,t),f=figure(who,v,room,t);
            const m=((t%DAY)+DAY)%DAY,tv=v.room==='l'&&home.tv&&(m>1130||m<120)&&t-v.from>5&&v.to-t>1;
            if(on<out.on)continue;
            const flick=tv?.55+.3*hash(room.key,Math.floor(t*4))+.15*Math.sin(t*3):1;
            out={on:on*flick,hue:tv?1:home.cool&&v.room==='k'?.5:0,...f};
        }
        return out;
    }

    // ---------- окна готовых домов-моделей: стёкла измерены по фасаду, в метрах ----------
    // row: стёкла по высоте, окна [x0,x1], половина переплёта (третье число — окно без него), у каждого окна [семья, комната]. Семья 0 — горожанин.
    const row=(ys,xs,m,rooms)=>({ys,xs,m,rooms});
    const facades={
        stone:{z:6.08,rows:[
            row([[7.36,8.41],[8.54,9.14]],[[-4.41,-3.2],[-2.3,-1.11],[.03,1.26],[2.43,3.6]],.075,['1k','1l','1b','1c']),
            row([[4.57,5.77],[5.91,6.49]],[[-4.41,-3.2],[-2.3,-1.11],[.03,1.26],[2.43,3.6]],.075,['0k','0l','0b','0c'])]},
        flowers:{z:3.44,rows:[
            row([[7.86,8.54]],[[-2.94,-1.86],[-.59,.49],[1.66,2.73]],.085,['1b','1l','1k']),
            row([[4.5,5.57],[5.71,6.17]],[[-2.93,-1.81],[-.64,.46],[1.67,2.76]],.085,['0k','0l','0b'])]},
        brick:{z:6.61,rows:[
            row([[6.84,7.75]],[[-1.97,-1.1],[-.39,.39],[1.1,1.97]],0,['0b','0b','0c']),
            row([[4.01,5.27],[5.39,5.8]],[[-1.67,-.5],[.51,1.66]],.09,['0k','0l'])]},
        tiled:{z:6.85,rows:[
            row([[6.31,6.79]],[[-1.07,.16],[1.04,2.29]],.075,['0b','0c']),
            row([[4.03,5.04],[5.13,5.63]],[[-1.07,.16],[1.04,2.29]],.06,['0k','0l'])]},
        red:{z:7.41,rows:[
            row([[8.34,9.69]],[[-3.17,-2.21],[-1.17,-.24],[.74,1.66],[2.44,3.37]],0,['1b','1k','1l','1l']),
            row([[5.34,6.84],[7,7.46]],[[-3.17,-2.21],[-1.17,-.24],[.76,1.74],[2.48,3.47]],0,['0k','0l','0b','0c'])]},
        twin:{z:4.06,rows:[
            row([[6.56,7.33],[7.44,7.74]],[[-3.47,-2.56],[-1.86,-.96]],.05,['1b','1l']),
            row([[3.76,5.07]],[[-3.47,-2.54],[-1.87,-.93]],.07,['1k','1l']),
            row([[6.59,7.1]],[[.49,1.31],[2.31,3.11]],.05,['0b','0c']),
            row([[4.15,5.23],[5.3,5.74]],[[.46,1.33],[2.3,3.16]],.03,['0l','0l']),
            row([[1.07,2.41],[2.51,3.11]],[[.1,.97],[1.54,2.41]],.02,['0k','0k'])]},
        tenement:{z:3.84,rows:[
            row([[7.06,8.04],[8.17,8.6]],[-5.74,-4.05,-1.92,.15,1.93,4.03,5.72].map(x=>[x-.33,x+.33]),.055,['1b','1k','1l','2l','2l','2k','2b']),
            row([[4.13,5.11],[5.24,5.66]],[-5.74,-4.05,-1.92,-.24,.1,.44,1.93,4.03,5.72].map(x=>Math.abs(x)<1?[x-.12,x+.12,1]:[x-.33,x+.33]),.055,['0b','0k','0l','0c','0c','0c','3l','3k','3b']),
            row([[1.19,2.24],[2.36,2.69]],[-5.93,-3.8,-2.1,1.91,4.04,5.74].map(x=>[x-.33,x+.33]),.055,['4b','4k','4l','5l','5k','5b'])]}
    };
    facades.arcade=facades.tenement;

    // Общая часть шейдера: свет комнаты и тень жителя на занавеске. p.x — метры вдоль стены, p.y — от пола.
    const glsl=`
        uniform highp sampler2D lifeMap;
        varying vec3 vLife;
        vec3 windowLife(vec3 p){
            int i=int(p.z+.5);
            vec4 s=texelFetch(lifeMap,ivec2(i%64,i/64),0);
            float kind=floor(s.a),near=fract(s.a),big=kind>.5?.76:1.;
            vec2 q=vec2(p.x-s.b,p.y/big);q.x/=big;
            float head=length((q-vec2(0.,1.6))*vec2(1.12,.92))-.12;
            float neck=max(abs(q.x)-.055,abs(q.y-1.46)-.08);
            vec2 b=abs(q-vec2(0.,.96))-vec2(.115,.38);
            float body=length(max(b,0.))+min(max(b.x,b.y),0.)-.105;
            float shade=1.-smoothstep(-.012,.03,min(head,min(neck,body)));
            vec3 tint=s.g<.75?mix(vec3(1.),vec3(.9,1.12,1.7),min(1.,s.g*2.)):vec3(.3,.72,2.3);
            return tint*s.r*(1.-.86*shade*near);
        }`;
    const vertex=s=>s.replace('#include <common>','#include <common>\nattribute vec3 aLife;varying vec3 vLife;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvLife=aLife;');

    function create(THREE,{tenant=()=>false,items=()=>[],clock,sample}={}){
        const W=64,H=32,data=new Float32Array(W*H*4),rooms=[null],byKey=new Map(),homes=new Map();
        const map=new THREE.DataTexture(data,W,H,THREE.RGBAFormat,THREE.FloatType);
        map.minFilter=map.magFilter=THREE.NearestFilter;map.needsUpdate=true;
        // Комната по ключу; key один и тот же после перестройки города.
        function room(key,make){
            let r=byKey.get(key);
            if(!r){
                if(rooms.length>=W*H)return null;
                r={key,slot:rooms.length,min:Infinity,max:-Infinity,...make()};
                rooms.push(r);byKey.set(key,r);
            }
            return r;
        }
        const homeOf=(id,town=null)=>{
            if(!homes.has(id)){
                const h=family(id);
                if(town!=null)h.people=[{id:'town'+town,town}];
                homes.set(id,h);
            }
            return homes.get(id);
        };
        // Комната по месту окна в доме: этаж f, face front/back/side, x вдоль стены от середины дома.
        function locate({o,f=0,face='front',x=0,z=1}){
            const at={x:o.x,z:o.z};
            if(o.s!=='house')return room(o.id+'/'+f+face+Math.floor((x+100)/2.6),()=>({kind:'work',style:o.s,...at}));
            const block=/^(sin-flat|apt-)/.test(o.id),wide=block||o.w>9,out=o.w/2-Math.abs(x);
            if(block&&face==='front'&&f>0&&Math.abs(x)<.9)return room(o.id+'/stairs'+f,()=>({kind:'stairs',...at}));
            const side=x<0?'left':'right',flat=o.id+'/'+f+(wide?side:'');
            // У улицы кухня и гостиная, во двор — спальня и вторая комната. Угловая комната светит на обе стороны.
            const street=face==='front'||face==='side'&&z>0,first=wide?out<o.w/4:side==='left';
            const name=first?(street?'k':'b'):(street?'l':'c');
            const apt=o.id.startsWith('apt-')&&typeof Apartments!=='undefined'&&Apartments.block(o.id)?.floors[f]?.[side];
            return room(flat+name,()=>({kind:'home',room:name,home:homeOf(flat),...at,
                empty:typeof apt==='string'?()=>!tenant(o.id.replace('-','')+'f'+(f+1)+side[0]):null}));
        }
        // Пишет в стекло номер комнаты. geo — плоскость w×h; x — вдоль стены, low — высота низа окна от пола.
        function mark(geo,w,h,where){
            const r=where&&locate(where),{x=0,low=.85,face='front'}=where||{},uv=[],pos=geo.attributes.position;
            if(r&&face==='front'){r.min=Math.min(r.min,x-w/2);r.max=Math.max(r.max,x+w/2);}
            for(let i=0;i<pos.count;i++)uv.push(face==='front'?x+pos.getX(i):99,low+h/2+pos.getY(i),r?r.slot:0);
            geo.setAttribute('aLife',new THREE.Float32BufferAttribute(uv,3));
            return geo;
        }
        function apply(material){
            material.onBeforeCompile=s=>{
                s.uniforms.lifeMap={value:map};
                s.vertexShader=vertex(s.vertexShader);
                s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\n'+glsl)
                    .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance*=windowLife(vLife);');
            };
            material.customProgramCacheKey=()=>'window-life';
            return material;
        }
        // Свет поверх окон, нарисованных на фотографии фасада.
        const glow=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,fog:false,
            polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
        const power={value:0};
        glow.onBeforeCompile=s=>{
            s.uniforms.lifeMap={value:map};s.uniforms.lifePower=power;
            s.vertexShader=vertex(s.vertexShader);
            s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform float lifePower;'+glsl)
                .replace('#include <opaque_fragment>',`
                    float fold=.86+.1*sin(vLife.x*41.)+.06*sin(vLife.x*97.);
                    float high=.62+.38*smoothstep(.8,2.,vLife.y);
                    outgoingLight=vec3(.62,.32,.105)*fold*high*windowLife(vLife)*lifePower;
                    #include <opaque_fragment>`);
        };
        glow.customProgramCacheKey=()=>'window-glow';
        const overlays=new Set();
        const townHome=o=>{
            const list=typeof TownLife==='undefined'?[]:TownLife.homes,same=items().filter(q=>q.m===o.m);
            const i=list.findIndex(([m,,n=0])=>same[n]?.id===o.id&&m===o.m);
            return i<0?null:i;
        };
        function facade(o){
            const F=facades[o.m];if(!F)return null;
            const pos=[],life=[],index=[],town=townHome(o);
            const codes=new Set(F.rows.flatMap(r=>r.rooms));
            for(const {ys,xs,m,rooms:names} of F.rows)xs.forEach(([x0,x1,whole],n)=>{
                const id=o.id+'/'+names[n][0],own=names[n][0]==='0'&&town!=null;
                // В маленьком доме нет отдельной комнаты: занятия уходят в соседнюю.
                const alias=codes.has(names[n][0]+'c')?null:{c:'b'};
                const r=room(o.id+'/'+names[n]+(own?town:''),()=>({kind:'home',room:names[n][1],alias,
                    home:homeOf(id+(own?'t'+town:''),own?town:null),x:o.x,z:o.z}));
                if(!r)return;
                r.min=Math.min(r.min,x0);r.max=Math.max(r.max,x1);
                const c=(x0+x1)/2,low=ys[0][0]-.85;
                for(const [y0,y1] of ys)for(const [a,b] of m&&!whole?[[x0,c-m],[c+m,x1]]:[[x0,x1]]){
                    const k=pos.length/3;
                    for(const [x,y] of [[a,y0],[b,y0],[b,y1],[a,y1]]){pos.push(x,y,F.z+.025);life.push(x,y-low,r.slot);}
                    index.push(k,k+1,k+2,k,k+2,k+3);
                }
            });
            const geo=new THREE.BufferGeometry();
            geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
            geo.setAttribute('aLife',new THREE.Float32BufferAttribute(life,3));geo.setIndex(index);
            const mesh=new THREE.Mesh(geo,glow);mesh.visible=power.value>0;mesh.renderOrder=2;
            overlays.add(mesh);
            geo.addEventListener('dispose',()=>overlays.delete(mesh));
            return mesh;
        }
        // Комнаты считаются по очереди, а те, где житель рядом с игроком ходит у окна, — каждый кадр.
        let cursor=1,last=null,known=0;const hot=new Set();
        function write(r,t,night,p){
            const s=state(r,t,sample),i=r.slot*4;
            // Свет включают не все разом: кому-то темно уже в сумерках.
            const on=night>.08+.4*hash(r.home?.id||r.key,'dusk')?s.on:0;
            data[i]=on;data[i+1]=s.hue;data[i+2]=s.x;data[i+3]=(s.size<1?1:0)+Math.min(.99,s.near);
            const close=p&&Math.hypot(r.x-p.x,r.z-p.z)<75;
            if(close&&(r.look||s.near>0||on>0&&(on<1||s.hue===1)))hot.add(r);else hot.delete(r);
        }
        function update(p,night,t=clock()){
            power.value=night>0?.45+.55*night:0;
            for(const m of overlays)m.visible=night>0;
            if(night<=0||rooms.length<2){last=null;return;}
            for(const r of [...hot])write(r,t,night,p);
            // Стемнело, время прыгнуло (сон) или город перестроен — сразу весь город, иначе понемногу.
            const all=last==null||Math.abs(t-last)>3||known!==rooms.length;
            last=t;known=rooms.length;
            for(let k=all?rooms.length-1:Math.min(rooms.length-1,Math.ceil(rooms.length/24));k--;){
                write(rooms[cursor],t,night,p);
                if(++cursor>=rooms.length)cursor=1;
            }
            map.needsUpdate=true;
        }
        return {mark,apply,facade,update,room,rooms,map,glow,get night(){return power.value;}};
    }
    return {create,family,person,resident,state,hash,facades};
})();
globalThis.WindowLife=WindowLife;
