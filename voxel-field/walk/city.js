'use strict';

// Город «Центр» на восточном берегу реки. Дорога выходит от края участка, идёт по мосту
// через реку и становится главной улицей города: площадь с фонтаном, доска объявлений,
// магазин, кафе, офис и больница. Стены из тех же фото-текстур Poly Haven, что и стройка.
// cityPlan — только числа: его читают земля (frontier.js), деревья и карта районов.
// Functional addresses are derived from the current layout. Nothing is written
// to a saved plot, and a custom business always overrides a model's default.
function cityAddress(o){
    const roles={
        shop:['trade','🛒'],bakery:['trade','🥖'],cafe:['trade','☕'],post:['business','📦'],
        office:['business','🏢'],hospital:['help','🚑','лікарня швидка больница скорая 103'],
        police:['help','👮','поліція полиция 102'],fire:['help','🚒','пожежна пожежники пожарная пожарка 101'],
        house:['homes','🏡'],school:['culture','🏫'],culture:['culture','🎭','будинок культури кіно сцена гурток'],
        candy:['trade','🍰','торт цукерня'],toys:['trade','🧸','іграшки'],pets:['trade','🐾','зоомагазин тварини'],
        florist:['trade','💐','квіти букет'],barber:['help','💈','перукарня зачіска стрижка']
    };
    const models={
        stone:['homes','🔑','Квартира на Кам’яній'],red:['homes','🔑','Квартира біля ратуші'],
        tenement:['homes','🔑','Квартира на бульварі'],flowers:['help','🐾','Ветклініка «Лапка»'],
        townhall:['help','🏛️','Ратуша'],hotel:['business','🏨','Готель'],graffiti:['business','🎨','Майстерня художників'],
        'corner-shop':['trade','🛍️','Крамниця на розі'],twin:['trade','☕','Кав’ярня'],narrow:['trade','🛒','Бакалія'],
        arcade:['trade','🛍️','Торгові ряди'],'asia-row':['trade','🛍️','Торгові ряди'],brick:['business','🧵','Ательє'],tiled:['business','🪚','Майстерня'],
        gazebo:['culture','🌿','Альтанка'],pavilion:['culture','🎼','Музичний павільйон'],rotunda:['culture','🏛️','Ротонда'],
        museum:['culture','🏛️','Музей']
    };
    const use=o.use||o.s,vet=!use&&o.m==='flowers';
    const [kind,icon,alias]=roles[use]||models[o.m]||roles.house;
    const east=use==='house'&&/^sin-flat[0-3]$/.test(o.id);
    const title=east?'Квартира на Виконкомівській, '+(Number(o.id.slice(-1))+1):use?o.name:alias;
    const home=east||icon==='🔑';
    const keywords=vet?'ветклиника ветеринар тварини животные':home?'квартиры квартира житло жилье':use?alias:'';
    return {kind,icon:east?'🔑':icon,title,keywords,vet,home};
}

const cityPlan=(()=>{
    const level=9.3,deckY=9.0;
    const pad={x0:38,x1:92,z0:-15,z1:25,blend:14};
    // The town's entrance from the bridge: level ground for the police station and the fire station.
    const annex={x0:21,x1:38,z0:-10,z1:27,blend:8};
    const sinPad={x0:98,x1:171,z0:1,z1:74,blend:18};
    const south={x0:34,x1:79,z0:21,z1:90,blend:26};
    const north={x0:8,x1:58,z0:-81,z1:1,blend:16};
    const street={z:7,x0:36,x1:92,half:3.5,walk:2.5};
    // Дорога: точки [x,z,высота]. Между B0 и B1 — мост.
    const key=[[-13.5,14.6,9.1],[-8,12.5,deckY],[11,10.5,deckY],[20,8.6,9.1],[30,7.4,9.25],[street.x0,street.z,level],[street.x1,street.z,level]];
    const bridge={a:1,b:2,half:3.8,rail:3.35};
    // Сглаженная линия дороги через каждые ~1 м (мост остаётся прямым).
    const samples=[];
    function push(x,z,y,onBridge){samples.push({x,z,y,bridge:onBridge});}
    const along=(p,q,k)=>[p[0]+(q[0]-p[0])*k,p[1]+(q[1]-p[1])*k];
    for(let i=0;i<key.length-1;i++){
        let p0=key[Math.max(0,i-1)],p3=key[Math.min(key.length-1,i+2)];const p1=key[i],p2=key[i+1];
        const len=Math.hypot(p2[0]-p1[0],p2[1]-p1[1]),n=Math.max(1,Math.ceil(len));
        // Far neighbours would bend the curve past its own ends (a bulge at the town gate):
        // only their direction counts, not their distance.
        const toward=(from,to)=>{const dx=to[0]-from[0],dz=to[1]-from[1],d=Math.hypot(dx,dz);return d>len?[from[0]+dx/d*len,from[1]+dz/d*len]:to;};
        p0=toward(p1,p0);p3=toward(p2,p3);
        const straight=i===bridge.a||i===key.length-2;
        // Next to the bridge the curve leaves and enters along the bridge itself.
        const bl=Math.hypot(key[bridge.b][0]-key[bridge.a][0],key[bridge.b][1]-key[bridge.a][1]);
        if(i===bridge.a-1)p3=along(p1,[p1[0]+key[bridge.b][0]-key[bridge.a][0],p1[1]+key[bridge.b][1]-key[bridge.a][1]],2*len/bl);
        if(i===bridge.a+1)p0=along(p2,[p2[0]-key[bridge.b][0]+key[bridge.a][0],p2[1]-key[bridge.b][1]+key[bridge.a][1]],2*len/bl);
        for(let k=0;k<n;k++){
            const t=k/n;let x,z;
            if(straight){x=p1[0]+(p2[0]-p1[0])*t;z=p1[1]+(p2[1]-p1[1])*t;}
            else{
                const t2=t*t,t3=t2*t,c=(a,b,c,d)=>.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t2+(-a+3*b-3*c+d)*t3);
                x=c(p0[0],p1[0],p2[0],p3[0]);z=c(p0[1],p1[1],p2[1],p3[1]);
            }
            push(x,z,p1[2]+(p2[2]-p1[2])*t,i===bridge.a);
        }
    }
    push(...key[key.length-1],false);
    // Even spacing of about 1 m along the whole road.
    {
        const src=samples.splice(0),out=[src[0]];let carry=0;
        for(let i=0;i<src.length-1;i++){
            const a=src[i],b=src[i+1],l=Math.hypot(b.x-a.x,b.z-a.z);let t=1-carry;
            while(t<=l){const k=t/l;out.push({x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k,y:a.y+(b.y-a.y)*k,bridge:a.bridge&&b.bridge});t+=1;}
            carry=l-(t-1);
        }
        const end=src[src.length-1];if(Math.hypot(end.x-out[out.length-1].x,end.z-out[out.length-1].z)>.3)out.push(end);else out[out.length-1]=end;
        samples.push(...out);
    }
    // Keep the approach tangent to the extended masonry deck, including
    // the metre triangles that straddle its ends.
    for(const p of samples)if(p.x<14)p.y=deckY+(p.y-deckY)*smoothRamp(p.x);
    function smoothRamp(x){const t=Math.max(0,Math.min(1,Math.max(-11-x,x-13)/2.5));return t*t*(3-2*t);}
    const B0=key[bridge.a],B1=key[bridge.b],bx=B1[0]-B0[0],bz=B1[1]-B0[1],blen=Math.hypot(bx,bz);
    const bdir={x:bx/blen,z:bz/blen,len:blen};
    // The bridge into town is a brick bridge with three arches, the big one over the river
    // (built in code, see the «bridge» block). at: its middle, metres from B0;
    // y0: the foot of its brickwork (its top, 10.4*scale above, is the road's bed).
    // half: half width of the brick walls; side: the outer edge of the side arches; abut: end of
    // the brickwork. The ground is cut away under the arches and built up at its ends (viaductGround).
    const viaduct={scale:.72,at:9,half:3.9,side:8.6,abut:11.2,end:11.8};
    viaduct.y0=deckY-.03-10.4*viaduct.scale;
    viaduct.x=B0[0]+bdir.x*viaduct.at;viaduct.z=B0[1]+bdir.z*viaduct.at;
    const viaLocal=(x,z)=>{const ox=x-viaduct.x,oz=z-viaduct.z;return [ox*bdir.x+oz*bdir.z,-ox*bdir.z+oz*bdir.x];};
    const startBuildings=[
        {id:'shop',name:'Магазин',x0:41,x1:51,z0:-8,z1:1,h:6.4,face:1,wall:'painted_brick',wallSize:1.8,trim:0xf3efe6,sign:0x2f6f4f,awning:['#2f6f4f','#f3efe6']},
        {id:'cafe',name:'Кафе',x0:77,x1:87,z0:-7,z1:1,h:4.6,face:1,wall:'yellow_plaster',wallSize:2,trim:0xffffff,sign:0x8a3b2e,awning:['#b5413a','#fbf3e6']},
        {id:'office',name:'Офис',x0:43,x1:53,z0:13,z1:22,h:10.6,face:-1,wall:'castle_brick_02_white',wallSize:2.5,trim:0x50565e,sign:0x2b4f7a},
        {id:'hospital',name:'Больница',x0:70,x1:86,z0:13,z1:23,h:7.8,face:-1,wall:'white_stucco',wallSize:2,trim:0xc8d4dc,sign:0xc0392b,cross:true},
    ];
    const square={x0:54,x1:74,z0:-13,z1:1};
    const fountain={x:64,z:-6,r:3.1};
    const board={x:57.2,z:-0.2,w:2.6,d:.5};
    const center={x:64,z:4};
    const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
    // All roads: the asphalt one and the dirt roads to the districts (city-roads.js).
    const dirt=(typeof cityDirtRoads==='undefined'?[]:cityDirtRoads).map(r=>({
        // 4.8 m wide: a car keeps both wheels on the road and two can pass slowly.
        ...r,kind:'dirt',half:2.4,core:3.65,blend:8,
        samples:r.pts.map(([x,z,y,b])=>({x,z,y,bridge:!!b})),
    }));
    // Заезды от дорог к участкам игроков (plot-drives.js). Они вписаны в готовую землю: см. driveCut.
    const drives=(typeof plotDrives==='undefined'?[]:plotDrives).map(r=>({
        access:true,kind:'dirt',half:2.4,core:3,to:r.to,from:r.from,
        samples:r.pts.map(([x,z,y])=>({x,z,y,bridge:false,wet:0,pool:0})),
    }));
    const roads=[{kind:'asphalt',to:'Центр',half:street.half,core:4.5,blend:7.5,samples},...dirt,...drives];
    // Bridges: the stone one into town and a small wooden one wherever a dirt road meets water.
    const bridges=[{a:B0,b:B1,y:deckY,half:bridge.half,rail:bridge.rail,stone:true}];
    for(const r of dirt){
        const s=r.samples;
        for(let i=0;i<s.length;i++){
            if(!s[i].bridge||s[i-1]?.bridge)continue;
            let e=i;while(s[e+1]?.bridge)e++;
            const a=s[i],b=s[e];
            bridges.push({a:[a.x,a.z],b:[b.x,b.z],y:s[i].y,half:2.6,rail:2.2,stone:false,road:r});
        }
    }
    for(const b of bridges){const dx=b.b[0]-b.a[0],dz=b.b[1]-b.a[1],l=Math.hypot(dx,dz);b.dir={x:dx/l,z:dz/l,len:l};}
    // Round little squares where a dirt road reaches its district: the road never just stops.
    // Дорога к карьеру кончается воротами двора (quarry-world.js): без площадки, вывески и лавок.
    const ends=dirt.filter(r=>r.to!=='Карьер').map(r=>{const p=r.samples[r.samples.length-1];return {x:p.x,z:p.z,y:p.y,r:4.5,name:r.to};});
    // Вывеска района стоит у края площадки там, где не проходит ни одна дорога, лицом к центру.
    function endSign(e){
        let best=null;
        for(let k=0;k<16;k++){
            const a=(k%2?-1:1)*Math.ceil(k/2)*Math.PI/8,x=e.x+Math.cos(a)*(e.r+.6),z=e.z+Math.sin(a)*(e.r+.6);
            const gap=Math.min(...roads.map(r=>lineGap(r.samples,x,z)-r.half));
            if(!best||gap>best.gap)best={x,z,gap,yaw:Math.atan2(-Math.cos(a),-Math.sin(a))};
            if(gap>1.5)break;
        }
        return best;
    }
    // Spatial index of road pieces in 8 m cells so the ground can ask quickly.
    const CELL=8,index=new Map(),reach=12;
    let bx0=Infinity,bx1=-Infinity,bz0=Infinity,bz1=-Infinity;
    function indexRoad(r,ri){
        for(let i=0;i<r.samples.length-1;i++){
            const a=r.samples[i],b=r.samples[i+1];
            const x0=Math.floor((Math.min(a.x,b.x)-reach)/CELL),x1=Math.floor((Math.max(a.x,b.x)+reach)/CELL);
            const z0=Math.floor((Math.min(a.z,b.z)-reach)/CELL),z1=Math.floor((Math.max(a.z,b.z)+reach)/CELL);
            for(let cz=z0;cz<=z1;cz++)for(let cx=x0;cx<=x1;cx++){const k=(cx+32768)*65536+cz+32768;if(!index.has(k))index.set(k,[]);index.get(k).push(ri,i);}
            bx0=Math.min(bx0,a.x);bx1=Math.max(bx1,a.x);bz0=Math.min(bz0,a.z);bz1=Math.max(bz1,a.z);
        }
    }
    roads.forEach(indexRoad);
    const bound={x0:Math.min(bx0,pad.x0)-reach-pad.blend,x1:Math.max(bx1,sinPad.x1,typeof cityEastPads==='undefined'?0:290)+reach+sinPad.blend,z0:Math.min(bz0,pad.z0,north.z0)-reach-pad.blend,z1:Math.max(bz1,pad.z1,south.z1)+reach+south.blend};
    const eastLots=typeof cityLots!=='undefined';   // new quarters (city-east.js)
    const inBound=(x,z)=>x>=bound.x0&&x<=bound.x1&&z>=bound.z0&&z<=bound.z1;
    // Nearest point of each road near (x,z): [{road,d,y,bridge}], closest first.
    function near(x,z){
        // Numeric cell key: this runs for every vertex of the terrain near roads.
        const list=index.get((Math.floor(x/CELL)+32768)*65536+Math.floor(z/CELL)+32768);if(!list)return [];
        const best=new Map();
        for(let n=0;n<list.length;n+=2){
            const r=roads[list[n]],i=list[n+1],a=r.samples[i],b=r.samples[i+1],dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz;
            const t=l2?Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/l2)):0;
            const d=Math.hypot(x-a.x-dx*t,z-a.z-dz*t),o=best.get(r);
            if(!o||d<o.d)best.set(r,{road:r,d,i,t,y:a.y+(b.y-a.y)*t,bridge:a.bridge&&b.bridge||a.bridge&&t<.5||b.bridge&&t>=.5});
        }
        return [...best.values()].sort((p,q)=>p.d-q.d);
    }
    function nearest(x,z){return near(x,z)[0]||{d:Infinity,y:level,bridge:false,road:null};}
    const outsideRect=(x,z,r)=>Math.hypot(Math.max(r.x0-x,0,x-r.x1),Math.max(r.z0-z,0,z-r.z1));
    // The ground round the viaduct: a dry floor just above the river under the side arches,
    // rising to the road at the ends of the brickwork, and banks that meet its walls.
    function viaductGround(x,z,h){
        const V=viaduct,[t,o]=viaLocal(x,z),at=Math.abs(t),a=Math.max(0,Math.abs(o)-V.half-.4);
        if(at>19||a>11)return h;
        const floor=riverLevel+.2,top=deckY-.15;
        // Cut: never deeper than the river, never fills it.
        // Under the deck the floor climbs inside the solid brickwork past the side arches, so the
        // road at the bridge ends never dips; outside the walls the bank climbs more gently.
        const base=floor+(top-floor)*smooth(V.side,Math.min(V.abut+.4,V.side+.7+a*.8),at)+a*.4;
        const wc=(1-smooth(2,11,a))*(1-smooth(V.abut+1,V.abut+5,at));
        if(base<h)h+=(base-h)*wc;
        // Fill: earth heaped against the ends of the brickwork.
        const bank=top-a*.75-Math.max(0,at-V.end-1)*.35;
        const wf=(1-smooth(2,8,a))*smooth(V.abut-.6,V.abut+.2,at)*(1-smooth(V.end+3,V.end+7,at));
        if(bank>h)h+=(bank-h)*wf;
        return h;
    }
    // Shape the terrain: level ground for the town, a gentle bed for every road, flat
    // little squares at the road ends. homeGap is how far the point is from the home plot.
    function shape(x,z,h,homeGap){
        return inBound(x,z)?driveCut(x,z,shapeRoads(x,z,h,homeGap),1):h;
    }
    // Земля под заездами к участкам — одна для всех игроков. keep (0…1) гасит правку у площадок
    // под дом; у построенных домов и на участках в районах (homestead.js driveKeep) её нет совсем.
    function driveCut(x,z,h,keep){
        if(!keep||!drives.length)return h;
        const hits=near(x,z);
        if(!hits.some(r=>r.road.access))return h;
        if(typeof driveKeep==='function')keep*=driveKeep(x,z);
        // Улица с гостиницей под холмом: заезд идёт по склону над ней и её землю не трогает.
        keep*=smooth(0,1.5,outsideRect(x,z,{x0:40,x1:south.x1,z0:south.z0,z1:south.z1}));
        if(typeof cityEastPads!=='undefined'&&x>78&&x<290)for(const p of cityEastPads)keep*=smooth(0,1.5,outsideRect(x,z,p));
        // На самой дороге, от которой отходит заезд, её полотно не меняется.
        for(const r of hits)if(!r.road.access)keep*=smooth(r.road.half,r.road.core+.5,r.d);
        if(keep>0)for(const r of hits.filter(r=>r.road.access).reverse()){
            const blend=Math.max(3.5,Math.min(9,1.8*Math.abs(r.y-h)));
            // Насыпь не сползает к реке: берег остаётся пологим.
            const bank=r.y>h?1-smooth(0,2,r.d-r.road.core)*(1-smooth(riverLevel+.5,riverLevel+4,h)):1;
            h+=(r.y-h)*(1-smooth(0,blend,r.d-r.road.core))*keep*bank;
        }
        return h;
    }
    function shapeRoads(x,z,h,homeGap){
        const fade=smooth(0,6,homeGap);
        const p=outsideRect(x,z,pad);
        if(p<pad.blend)h+=(level-h)*(1-smooth(0,pad.blend,p))*fade;
        if(layout?.sin){
            const gap=outsideRect(x,z,sinPad);
            if(gap<sinPad.blend)h+=(level-h)*(1-smooth(0,sinPad.blend,gap));
        }
        if(layout?.south){
            const gap=outsideRect(x,z,south);
            if(gap<south.blend)h+=(level-h)*(1-smooth(0,south.blend,gap))*fade;
        }
        if(layout?.north){
            const n=outsideRect(x,z,north);
            if(n<north.blend){
                // Leave the riverbed and the walkable strip of beach intact.
                // The park terrace projects a little further towards the bank.
                const west=8.6+4.9*smooth(8,20,Math.abs(z+34));
                const bank=smooth(4+2.5*smooth(26,38,Math.abs(z+34)),west,x);
                h+=(level-h)*(1-smooth(0,north.blend,n))*bank*fade;
            }
        }
        if(layout?.east)h=cityEastGround(x,z,h,level);
        const q=outsideRect(x,z,annex);
        if(q<annex.blend)h+=(level-h)*(1-smooth(0,annex.blend,q))*fade;
        for(const e of ends){
            const d=Math.hypot(x-e.x,z-e.z);
            if(d<e.r+5)h+=(e.y-h)*(1-smooth(e.r,e.r+5,d));
        }
        h=viaductGround(x,z,h);
        // Short street ends beyond the two quarter pads. The adjoining
        // dirt road has the same level at these junctions.
        if(layout?.sin&&x>84&&x<107&&z>32&&z<56)
            h+=(level-h)*(1-smooth(4,9,outsideRect(x,z,{x0:93,x1:98,z0:41,z1:47})));
        if(layout?.east&&x>162&&x<182&&z>-11&&z<19)
            h+=(level-h)*(1-smooth(4,9,outsideRect(x,z,{x0:171,x1:173,z0:-1,z1:10})));
        // Dirt first, asphalt last: where they meet, the asphalt wins.
        const hits=near(x,z).filter(r=>!r.road.access).sort((a,b)=>(a.road.kind==='asphalt')-(b.road.kind==='asphalt')||b.d-a.d);
        for(const r of hits){
            const R=r.road;
            if(r.d>=R.core+R.blend||r.bridge&&h<=r.y)continue;
            // Flat verge, broad shallow drain and a rounded cut/fill tie-in.
            const verge=r.d-R.core,drain=verge>0&&verge<2.35&&hits.length===1&&!town(x,z,3)?
                .15*smooth(0,.95,verge)*(1-smooth(.95,2.35,verge)):0;
            let w=1-smooth(1,R.blend,verge);
            if(layout?.sin&&verge>0)w*=1-(1-smooth(0,5,outsideRect(x,z,sinPad)))*smooth(0,2.7,verge);
            // Never fill the river: bridges carry the roads over the water.
            if(r.y>h)w*=smooth(riverLevel+.05,riverLevel+.45,h)*(1-smooth(.3,2.7,verge)*(1-smooth(riverLevel+1,riverLevel+3,h)));
            h+=(r.y-drain-h)*w*fade;
        }
        // Просёлок «Дальние луга» идёт сразу за Домом культуры: его насыпь не лезет сквозь пол.
        if(layout?.east)h=cityHallGround(x,z,h,level);
        // The bank never pokes up through the sides of a wooden bridge's deck.
        for(const b of bridges){
            if(b.stone)continue;
            const ox=x-b.a[0],oz=z-b.a[1],t=ox*b.dir.x+oz*b.dir.z,s=Math.abs(-ox*b.dir.z+oz*b.dir.x);
            // Support the last terrain triangle under each deck lip.
            if(s<b.half-.45&&Math.min(Math.abs(t),Math.abs(t-b.dir.len))<.8)h=b.y;
            if(t>0&&t<b.dir.len&&s>b.half-1&&s<b.half+.4)h=Math.min(h,b.y-.14);
            else if(t>0&&t<b.dir.len&&s<b.half)h=Math.min(h,b.y-.04);
        }
        return h;
    }
    // The roads start right at the edge of the home valley (its own height grid, which
    // shape() never touches): level that grid under the roads too, or the asphalt lies on a
    // slope there and the grass shows through it. Called after shapeHomePlots.
    function levelHomeRoads(world){
        const W=world.width,west=world.x-.5,north=world.z-.5,h=world.heights,pads=Object.values(world.homePads||{});
        for(let j=0;j<world.depth;j++)for(let i=0;i<W;i++){
            const x=west+i,z=north+j,around=near(x,z),hits=around.filter(r=>!r.road.access);
            let y=.5+.5*h[j*W+i];const y0=y;
            y=viaductGround(x,z,y);
            if(!around.length){if(y!==y0)h[j*W+i]=(y-.5)*2;continue;}
            for(const r of hits.sort((a,b)=>(a.road.kind==='asphalt')-(b.road.kind==='asphalt')||b.d-a.d)){
                const R=r.road,core=R.kind==='asphalt'?R.half+1.2:R.half+.8,blend=R.kind==='asphalt'?4:3;
                if(r.d>=core+blend||r.bridge)continue;
                let w=1-smooth(core,core+blend,r.d);
                if(r.y>y)w*=smooth(riverLevel+.05,riverLevel+.45,y);
                y+=(r.y-y)*w;
            }
            // A house pad of a player keeps its own height.
            let keep=1;
            for(const p of pads){const g=Math.max(Math.abs(x-p.x),Math.abs(z-p.z))-6;if(g<3)y=y0+(y-y0)*smooth(0,3,g);keep*=smooth(1,2.5,g);}
            y=driveCut(x,z,y,keep);
            h[j*W+i]=(y-.5)*2;
        }
        // На заездах к участкам в долине не растут деревья, кусты и трава.
        if(drives.length&&world.turf)world.turf=Array.from(world.turf,(cell,k)=>
            near(world.x+k%W,world.z+Math.floor(k/W)).some(r=>r.road.access&&r.d<r.road.half+.5)?'0':cell).join('');
        if(drives.length&&world.plants)world.plants=world.plants.filter(([x,z,type])=>{
            const r=near(x,z).find(r=>r.road.access);
            return !r||r.d>r.road.half+(/^(forest_|wild_rock)/.test(type)?1.4:.5);
        });
    }
    const onBridge=(b,x,z)=>{const ox=x-b.a[0],oz=z-b.a[1];return [ox*b.dir.x+oz*b.dir.z,-ox*b.dir.z+oz*b.dir.x];};
    // Height of a bridge deck under (x,z), or null when not on one.
    // pad: запас по бокам (карниз и перила), нужен камере.
    function deck(x,z,pad=0){
        if(!inBound(x,z))return null;
        for(const b of bridges){
            if(b.stone){
                // The viaduct's deck runs a little past the road's bridge at both ends.
                const [t,s]=viaLocal(x,z);
                if(Math.abs(t)<=viaduct.end-.2&&Math.abs(s)<=b.half+pad)return b.y;
                continue;
            }
            const [t,s]=onBridge(b,x,z);
            if(t>=-.5&&t<=b.dir.len+.5&&Math.abs(s)<=b.half+pad)return b.y;
        }
        return null;
    }
    // ---------- The town as a list of things (built from it, rebuilt in developer mode) ----------
    // Saved for everyone on the server (city-editor.js); the last copy is kept in the browser,
    // so grass and trees know the town's shape before the server answers.
    // Items: {id,t,x,z,r,...}: lamp, bench, bin, planter, table, crossing, fountain, board,
    // building {s,name,w,d,h,wall}, area {k,w,d}, road {k,pts:[[x,z],…]}.
    const styles={
        shop:{label:'Магазин',name:'Магазин',wall:'painted_brick',wallSize:1.5,trim:0xf3efe6,sign:0x2f6f4f,awning:['#2f6f4f','#f3efe6'],w:10,d:9,h:6.4},
        cafe:{label:'Кафе',name:'Кафе',wall:'yellow_plaster',wallSize:2,trim:0xffffff,sign:0x8a3b2e,awning:['#b5413a','#fbf3e6'],w:10,d:8,h:4.6},
        bakery:{label:'Пекарня',name:'Пекарня',wall:'brick_wall_001',wallSize:1.25,trim:0xf6ead2,sign:0x7a4a26,awning:['#7a4a26','#f6ead2'],w:9,d:8,h:4.8},
        office:{label:'Офис',name:'Офис',wall:'castle_brick_02_white',wallSize:2.5,trim:0x50565e,sign:0x2b4f7a,big:true,w:10,d:9,h:10.6},
        hospital:{label:'Больница',name:'Больница',wall:'white_stucco',wallSize:2,trim:0xc8d4dc,sign:0xc0392b,cross:true,big:true,w:16,d:10,h:7.8},
        police:{label:'Полиция',name:'Полиция',wall:'white_plaster_02',wallSize:2,trim:0x2c3e66,sign:0x1f4e8c,big:true,beacon:0x2f7bff,w:12,d:9,h:7.2},
        fire:{label:'Пожарная часть',name:'Пожарная часть',wall:'brick_wall_001',wallSize:1.25,trim:0xf2efe8,sign:0xb3261e,big:true,garage:true,tower:true,w:17,d:11,h:7.6},
        school:{label:'Школа',name:'Школа',wall:'beige_wall_001',wallSize:2,trim:0xffffff,sign:0x3a6b35,big:true,w:18,d:11,h:7.6},
        // A post office pavilion: white walls, a teal band and a glass front (an invented look, no real company).
        post:{label:'Пошта',name:'Пошта',wall:'white_plaster_02',wallSize:2,trim:0x1f7a8c,sign:0x1f7a8c,vitrine:true,w:8,d:6,h:4.3},
        // Дом культуры (culture-house.js): портик с колоннами, внутри сцена, кино, кружок и игровая.
        culture:{label:'Дом культуры',name:'Дом культуры',wall:'yellow_plaster',wallSize:2,trim:0xf1ede2,sign:0x8f2f2c,big:true,w:18,d:14,h:6.4},
        house:{label:'Жилой дом',name:'',wall:'white_plaster_02',wallSize:2,trim:0x6d5a48,sign:null,w:9,d:8,h:7},
        ...globalThis.BizStreet?.styles,   // улица заведений (biz-street.js)
    };
    const walls=['painted_brick','yellow_plaster','brick_wall_001','castle_brick_02_white','white_stucco','beige_wall_001','white_plaster_02','blue_plaster_wall','patterned_plaster_wall'];
    const roadKinds={asphalt:{label:'Дорога',half:3.5,lift:.05},lane:{label:'Узкая дорога',half:2.2,lift:.05},
        dirt:{label:'Грунтовка',half:1.7,lift:.035},path:{label:'Тротуар',half:1.25,lift:.13},trail:{label:'Тропинка',half:.75,lift:.03}};
    // Nature painted with the brushes of the developer mode: [kind, x, z] in layout.plants.
    // src: the model (the game's own Poly Haven plants and trees, or a Poly Haven mossy rock);
    // space: how close two of the same kind may grow; s: size range; solid: trunk radius.
    const plantKinds={
        grass:{src:'wild_grass',space:.45,s:[.75,1.15]},
        meadow:{src:'wild_heather',space:.5,s:[.75,1.1]},
        flowers:{src:'wild_flowers',space:.5,s:[.8,1.15]},
        fern:{src:'wild_fern',space:.8,s:[.75,1.15]},
        bush:{src:'wild_bush',space:1.7,s:[.8,1.3]},
        oak:{src:'forest_oak',space:4.2,s:[.85,1.12],solid:.42},
        birch:{src:'forest_birch',space:3.4,s:[.85,1.12],solid:.24},
        pine:{src:'forest_pine',space:3.6,s:[.85,1.12],solid:.32},
        spruce:{src:'forest_spruce',space:3.6,s:[.85,1.12],solid:.36},
        stone:{src:'rock',space:1.2,s:[.14,.3],solid:1},
        boulder:{src:'rock',space:3.2,s:[.42,.8],solid:1},
    };
    // Looks of one plant from its place alone: turn, size, which rock.
    function plantLook(p){
        let h=Math.imul(Math.round(p[1]*10)|0,73856093)^Math.imul(Math.round(p[2]*10)|0,19349663);
        h=Math.imul(h^(h>>>13),1274126177);h^=h>>>16;
        const u=(h>>>0)/4294967296,v=((h>>>11)&1023)/1024,K=plantKinds[p[0]];
        return {ry:u*Math.PI*2,s:K.s[0]+(K.s[1]-K.s[0])*v,variant:(h>>>21)%6};
    }
    const areaKinds={cobble:{label:'Брусчатка',lift:.1},pavers:{label:'Плитка',lift:.14},asphalt:{label:'Асфальт',lift:.05}};
    const uid=()=>Math.random().toString(36).slice(2,10);
    const rot=(dx,dz,r)=>[dx*Math.cos(r)+dz*Math.sin(r),-dx*Math.sin(r)+dz*Math.cos(r)];   // local → world offset
    // Smooth line through the points, a sample every ~1 m; far neighbours give only a direction.
    function smoothLine(pts){
        const out=[];if(!pts.length)return out;
        if(pts.length===1)return [{x:pts[0][0],z:pts[0][1]}];
        const dense=[];
        for(let i=0;i<pts.length-1;i++){
            const p1=pts[i],p2=pts[i+1],len=Math.hypot(p2[0]-p1[0],p2[1]-p1[1]);if(len<1e-3)continue;
            const lim=(from,to)=>{const dx=to[0]-from[0],dz=to[1]-from[1],d=Math.hypot(dx,dz);return d>len?[from[0]+dx/d*len,from[1]+dz/d*len]:to;};
            const p0=lim(p1,pts[Math.max(0,i-1)]),p3=lim(p2,pts[Math.min(pts.length-1,i+2)]),n=Math.max(1,Math.ceil(len*2));
            for(let k=0;k<n;k++){
                const t=k/n,t2=t*t,t3=t2*t,c=(a,b,c,d)=>.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t2+(-a+3*b-3*c+d)*t3);
                dense.push([c(p0[0],p1[0],p2[0],p3[0]),c(p0[1],p1[1],p2[1],p3[1])]);
            }
        }
        dense.push(pts[pts.length-1]);
        out.push({x:dense[0][0],z:dense[0][1]});let carry=0;
        for(let i=0;i<dense.length-1;i++){
            const a=dense[i],b=dense[i+1],l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!l)continue;let t=1-carry;
            while(t<=l){out.push({x:a[0]+(b[0]-a[0])*t/l,z:a[1]+(b[1]-a[1])*t/l});t+=1;}
            carry=l-(t-1);
        }
        const e=dense[dense.length-1],last=out[out.length-1];
        if(Math.hypot(e[0]-last.x,e[1]-last.z)>.3)out.push({x:e[0],z:e[1]});else{last.x=e[0];last.z=e[1];}
        return out;
    }
    function defaultLayout(){
        const items=[],S=street,R=(a)=>+a.toFixed(2);
        const add=o=>{items.push({id:uid(),...o});};
        add({t:'road',k:'asphalt',pts:[[S.x0,S.z],[S.x1,S.z]]});
        for(const side of [-1,1])add({t:'area',k:'pavers',x:(S.x0+S.x1)/2,z:S.z+side*(S.half+S.walk/2),r:0,w:S.x1-S.x0,d:S.walk});
        add({t:'area',k:'cobble',x:(square.x0+square.x1)/2,z:(square.z0+square.z1)/2,r:0,w:square.x1-square.x0,d:square.z1-square.z0});
        // Reach the market, square and café directly from the opposite pavement.
        for(const x of [46,center.x,82]){
            add({t:'crossing',x,z:S.z,r:0});
            for(const side of [-1,1])add({t:'sign',k:'crossing',x:x-side*2.65,z:S.z+side*4,r:-side*Math.PI/2});   // справа по ходу, лицом к водителю
        }
        // City services at the entrance: the fire station north of the road, the police south of it.
        add({t:'building',s:'fire',name:'Пожарная часть',x:29.5,z:19,r:Math.PI,w:17,d:11,h:7.6});
        add({t:'area',k:'asphalt',x:29.5,z:12.2,r:0,w:15,d:2.6});   // the engines' driveway
        add({t:'building',s:'police',name:'Полиция',x:27,z:-3,r:0,w:12,d:9,h:7.2});
        add({t:'area',k:'pavers',x:27,z:2.7,r:0,w:4,d:2.4});
        for(const b of startBuildings)add({t:'building',s:b.id,name:b.name,x:(b.x0+b.x1)/2,z:(b.z0+b.z1)/2,r:b.face>0?0:Math.PI,w:b.x1-b.x0,d:b.z1-b.z0,h:b.h});
        // The school (school.js): behind the café, its door facing the square, a paved path to it.
        // (The street is full: fire station and police at the gate, business plots of land.js
        // between the office and the hospital.)
        add({t:'building',s:'school',name:'Школа',x:84,z:-13.25,r:-Math.PI/2,w:10.5,d:9,h:7.6});
        // Append a delivery destination without renumbering the older ones.
        add({t:'building',s:'bakery',name:'Пекарня',x:37,z:-2.5,r:0,w:6.6,d:7,h:4.4});
        add({t:'area',k:'pavers',x:34.5,z:2.25,r:0,w:3,d:2.5});
        // Two side promenades join the market and the terrace to the square.
        for(const x of [52.5,75.5])add({t:'area',k:'pavers',x,z:-4,r:0,w:3,d:10});
        add({t:'area',k:'pavers',x:76.8,z:-12.4,r:0,w:5.8,d:2.6});
        add({t:'fountain',x:fountain.x,z:fountain.z,r:0});
        add({t:'board',x:board.x,z:board.z,r:0});
        // Street lamps stand on the pavement by the kerb, never on the asphalt.
        for(const x of [40,51,60,70,86,91])for(const side of [-1,1])add({t:'lamp',x,z:S.z+side*(S.half+.6),r:side>0?Math.PI:0});
        add({t:'lamp',x:square.x0+.6,z:square.z0+.6,r:Math.PI/4});add({t:'lamp',x:square.x1-.6,z:square.z0+.6,r:-Math.PI/4});
        // On the bridge: on top of the low parapet walls.
        for(const t of [.02,.98])for(const side of [-1,1]){
            const off=bridge.half-.16,x=B0[0]+bdir.x*bdir.len*t-bdir.z*side*off,z=B0[1]+bdir.z*bdir.len*t+bdir.x*side*off;
            add({t:'lamp',x:R(x),z:R(z),r:R(Math.atan2(side*bdir.z,-side*bdir.x))});
        }
        // Along the road between the bridge and the town, on the verge.
        for(let i=0;i<samples.length;i+=9){const p=samples[i];if(p.bridge||p.x>S.x0-2||p.z>17)continue;
            if(bridges.some(b=>Math.hypot(b.a[0]-p.x,b.a[1]-p.z)<5||Math.hypot(b.b[0]-p.x,b.b[1]-p.z)<5))continue;
            const a=samples[Math.min(samples.length-1,i+1)],ang=Math.atan2(a.x-p.x,a.z-p.z),nx=Math.cos(ang),nz=-Math.sin(ang);
            let off=S.half+1.1,x=p.x+nx*off,z=p.z+nz*off;
            const onRoad=()=>near(x,z).some(q=>q.d<q.road.half+.9);
            while(off<S.half+4&&onRoad()){off+=.2;x=p.x+nx*off;z=p.z+nz*off;}
            if(onRoad())continue;
            add({t:'lamp',x:R(x),z:R(z),r:R(Math.atan2(-nx,-nz))});}
        const F=fountain;
        for(const [dx,dz] of [[0,-1],[-1,0],[1,0]])add({t:'bench',x:R(F.x+dx*5.6),z:R(F.z+dz*5.4),r:R(Math.atan2(-dx,-dz))});
        add({t:'bench',x:square.x1-1.6,z:square.z0+1.3,r:0});add({t:'bench',x:square.x0+3.2,z:square.z0+1.3,r:0});
        for(const [x,z] of [[53,2],[75.5,2],[60,12.3],[68,12.3],[S.x0+2.1,12.6]])add({t:'bin',x,z,r:0});
        for(const [x,z,r] of [[51.4,-8,Math.PI/2],[76.6,-8,Math.PI/2],[60,-.3,0],[68,-.3,0]])add({t:'planter',x,z,r:R(r)});
        for(const z of [-5.4,-1.8]){
            add({t:'table',x:75.6,z,r:0});
            add({t:'bench',x:51.6,z,r:Math.PI/2});
        }
        const plants=[];
        // Frame the north end of the square without closing the path to school.
        for(const x of [53.4,59.5,68.5,74.6])plants.push(['oak',x,-14.65]);
        for(const x of [55,57,59,61,67,69,71,73]){
            plants.push(['bush',x,-13.9],['flowers',x+.4,-13.2],['meadow',x-.4,-13.3]);
        }
        for(const x of [55.7,72.3])for(const z of [-8.8,-3.6]){
            plants.push(['birch',x,z],['fern',x-.6,z],['flowers',x+.6,z],['flowers',x,z+.6]);
        }
        // No lamp in front of the service doors and gates.
        const keepOut=[[21,38,10,15],[21,34,0,5]];
        return extendTown({v:1,plants,items:items.filter(o=>o.t!=='lamp'||!keepOut.some(([x0,x1,z0,z1])=>o.x>x0&&o.x<x1&&o.z>z0&&o.z<z1))});
    }
    // Small street details in every quarter: a bin by each bench and along the pavements,
    // manhole covers in the streets, grey utility boxes by side walls, a parcel locker and a
    // bus stop in the Sinelnykove quarter. Spots were picked off the townspeople's routes,
    // doors, crossings and parking. Added once (l.details); later edits are kept.
    function streetDetails(l){
        if(l.details||!l.streets)return l;
        const list=[
            ['bin',65.25,-11.4,0],['bin',58.4,-7.25,0],['bin',69.6,-4.75,0],['bin',72.4,-10.3,0],['bin',58.45,-11.7,0],['bin',51.6,-6.65,0],['bin',51.6,-3.05,0],
            ['bin',32,-57.4,0],['bin',40,-57.4,0],['bin',41,35.75,0],['bin',41,48.75,0],['bin',41,57.75,0],['bin',146.9,39.99,0],['bin',152.42,31.25,0],
            ['bin',157.94,21.82,0],['bin',163.46,12.39,0],['bin',150.4,60.75,0],['bin',158.61,60.49,0],['bin',91.3,12.3,0],['bin',52.3,-33.7,0],
            ['bin',60.08,35.08,0],['bin',61,61.3,0],['busstop',123.4,39.8,1.35],['locker',128,64.4,1.04],['bin',128.03,66.97,0],['bin',133.85,24.05,0],
            ['bin',148.2,34,0],['bin',159.39,19.18,0],['bin',142.83,43.07,0],['manhole',15.4,-8,1.57],['manhole',56.6,-40,1.57],['manhole',65.6,42,-1.57],
            ['manhole',118.95,36.53,-1.81],['manhole',122.32,5.89,-0.23],['manhole',147.8,15.37,-0.24],['manhole',143.78,31.19,-0.22],
            ['manhole',110.07,46.83,-0.22],['manhole',115.69,48.97,-0.21],['manhole',132.31,55.17,0.74],['manhole',147.28,25.65,0.98],
            ['manhole',123.65,65.17,-0.49],['utilitybox',41.3,-39.5,-1.57],['utilitybox2',42.6,-8.3,3.14],['utilitybox',53.38,60.8,0],
            ['utilitybox2',155.2,32.26,2.59]];
        const items=l.items.slice(),taken=items.filter(o=>o.x!=null&&!['area','road','building','model'].includes(o.t));
        let n=0;
        for(const [t,x,z,r] of list){
            if(taken.some(o=>Math.hypot(o.x-x,o.z-z)<.8))continue;
            items.push({id:'dt-'+(n++).toString(36),t,x,z,r});
        }
        return {...l,items,details:1};
    }
    // Street lamps along the residential streets, a covered car in the yards, the second bus stop
    // clear of the shop's door. Added once (l.real); later edits are kept.
    function realStreet(l){
        if(l.real||!l.details||!l.sin)return l;
        const items=l.items.map(o=>o.id==='dt-m'&&o.t==='busstop'&&o.x===123.4&&o.z===39.8?{...o,x:122.6,z:44.95,r:-1.81}:
            // This lamp stood in the roadway at the corner.
            o.id==='south-43'&&o.x===61&&o.z===66?{...o,x:58.6,z:67.7}:
            o.id==='dt-n'&&o.t==='locker'&&o.r===1.04?{...o,r:o.r+Math.PI}:o);
        const taken=items.filter(o=>o.x!=null&&!['area','road','building','model'].includes(o.t));
        let n=0;
        for(const [t,x,z,r] of [
            ['lamp',108.66,7.13,0],['lamp',129.08,11.98,0],['lamp',144.62,15.78,0],['lamp',126.57,22.87,0],['lamp',121.97,42.43,0],
            ['lamp',103.81,26.47,0],['lamp',132.11,33.09,0],['lamp',97.17,49.39,0],['lamp',111.83,52.58,0],['lamp',124.8,68.96,0],['lamp',133.26,56.4,0],
            ['coveredcar',162.9,29.1,-.545]])if(!taken.some(o=>Math.hypot(o.x-x,o.z-z)<1))items.push({id:'rl-'+(n++).toString(36),t,x,z,r});
        return {...l,items,real:1};
    }
    // This bin left 40 cm between itself and the park fountain, and people got stuck there.
    // It stands on the other side of the same bench now. Saved towns get it too.
    function clearWays(l){
        return l.items.some(o=>o.t==='bin'&&o.x===158.61&&o.z===60.49)?
            {...l,items:l.items.map(o=>o.t==='bin'&&o.x===158.61&&o.z===60.49?{...o,x:159.6,z:58.3}:o)}:l;
    }
    // What makes the centre look like a Ukrainian town: the post office with its parcel lockers,
    // a bus stop, a coffee kiosk, green waste containers, the flag and a few more road signs.
    function ukraineStreet(l){
        const add=o=>l.items.push({id:'ua-'+l.items.length.toString(36),r:0,...o});
        const S=street;
        // The post office behind the police station, its door to the lane to the north quarter.
        // Deep enough for a room inside: a counter, parcel shelves along the walls.
        add({t:'building',s:'post',name:'Пошта',x:29.5,z:-10.55,r:Math.PI,w:8,d:6,h:4.3});
        add({t:'area',k:'pavers',x:29.5,z:-14.4,w:8,d:1.8});
        add({t:'locker',x:35.2,z:-11.6,r:Math.PI});
        // A second parcel locker by the office, on the pavement of the main street.
        add({t:'locker',x:44.7,z:12.6,r:Math.PI});
        // The bus stop on the south pavement near the crossing, the sign at the kerb.
        add({t:'busstop',x:56.6,z:13.25,r:Math.PI});
        add({t:'sign',k:'bus',x:54.4,z:11,r:-Math.PI/2});
        // A coffee kiosk in the gap between the fire station and the office, a menu board in front.
        add({t:'kiosk',x:40.5,z:15.2,r:Math.PI});
        add({t:'chalkboard',x:39.2,z:13.1,r:Math.PI+.3});
        add({t:'chair',x:41.8,z:13.4,r:Math.PI-.4});
        // Waste containers on their own asphalt pad behind the shop.
        add({t:'area',k:'asphalt',x:46.2,z:-11.3,w:4.4,d:2.2});
        add({t:'container',x:45.2,z:-11.3,r:Math.PI});add({t:'container',x:46.9,z:-11.3,r:Math.PI+.12});
        add({t:'bin',x:48.9,z:-11.1});
        // The flag of Ukraine at the head of the square, behind the fountain.
        add({t:'flagpole',x:center.x,z:-12.9});
        // Road signs: the speed limit at the town gate and «children» by the school.
        // Right-hand traffic: a sign stands on the driver's right and faces the driver.
        add({t:'sign',k:'speed40',x:S.x0+1.5,z:S.z+S.half+.5,r:-Math.PI/2});
        add({t:'sign',k:'children',x:88.6,z:3,r:Math.PI/2});
        add({t:'sign',k:'parking',x:S.x0+6,z:S.z-4,r:Math.PI/2});
        return l;
    }
    const kinds=['lamp','bench','bin','planter','table','crossing','fountain','board','building','area','road','model','sign',
        'locker','busstop','kiosk','container','flagpole','chair','chalkboard','manhole','utilitybox','utilitybox2','coveredcar'];
    // Road signs (drawn like the real European ones on a grey post).
    const signKinds={stop:'Стоп',giveway:'Уступи дорогу',main:'Главная дорога',noentry:'Въезд запрещён',speed20:'Ограничение 20',speed40:'Ограничение 40',
        crossing:'Пешеходный переход',children:'Осторожно, дети',parking:'Парковка',bus:'Остановка автобуса',oneway:'Одностороннее движение',noparking:'Стоянка запрещена'};
    // Ready-made houses from Sketchfab (city-models.js): footprint from the catalogue.
    const models=new Map((typeof cityModels==='undefined'?[]:cityModels).map(m=>[m.id,m]));
    const dims=o=>o.t==='model'?models.get(o.m):o;
    const num=(v,d=0,lo=-1e4,hi=1e4)=>{v=+v;return Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):d;};
    // 22.12.2026: вывески с названиями настоящих компаний заменены выдуманными. Город, сохранённый
    // редактором раньше, хранит старые названия — при загрузке подменяем и их.
    const oldNames={post:{'Нова пошта':'Пошта'},shop:{'АТБ-Маркет':'Маркет «Кошик»','Аврора':'Усе для дому'}};
    const shownName=(name,style)=>{name=String(name);return oldNames[style]?.[name]||name;};
    function sanitize(l){
        const items=[];
        for(const o of Array.isArray(l?.items)?l.items.slice(0,3000):[]){
            if(!o||!kinds.includes(o.t))continue;
            const it={id:String(o.id||uid()).slice(0,16),t:o.t,x:num(o.x),z:num(o.z),r:num(o.r,0,-20,20)};
            if(o.t==='building'){
                const st=styles[o.s]?o.s:'house',S=styles[st];
                Object.assign(it,{s:st,name:shownName(o.name??S.name,st).replace(/[<>]/g,'').slice(0,24),w:num(o.w,S.w,4,40),d:num(o.d,S.d,4,40),h:num(o.h,S.h,3,30)});
                if(walls.includes(o.wall))it.wall=o.wall;
            }else if(o.t==='area'){
                Object.assign(it,{k:areaKinds[o.k]?o.k:'pavers',w:num(o.w,8,1,120),d:num(o.d,8,1,120)});
            }else if(o.t==='sign'){
                it.k=signKinds[o.k]?o.k:'stop';
            }else if(o.t==='model'){
                if(!models.has(o.m))continue;it.m=o.m;
                // What the house is inside (a shop, the police…): then it has a door to go in.
                if(styles[o.use]){it.use=o.use;it.name=shownName(o.name??styles[o.use].name??'',o.use).replace(/[<>]/g,'').slice(0,24);}
            }else if(o.t==='road'){
                const pts=(Array.isArray(o.pts)?o.pts:[]).slice(0,200).map(p=>[num(p?.[0]),num(p?.[1])]);
                if(pts.length<2)continue;
                Object.assign(it,{k:roadKinds[o.k]?o.k:'asphalt',pts});delete it.x;delete it.z;delete it.r;
            }
            items.push(it);
        }
        const plants=[];
        for(const p of Array.isArray(l?.plants)?l.plants.slice(0,40000):[])
            if(Array.isArray(p)&&plantKinds[p[0]])plants.push([p[0],Math.round(num(p[1])*10)/10,Math.round(num(p[2])*10)/10]);
        const out={v:1,items,plants,north:l?.north===1?1:0,south:l?.south===1?1:0,sin:l?.sin===1?1:0,park:l?.park===1?1:0,streets:l?.streets===1?1:0,details:l?.details===1?1:0,real:l?.real===1?1:0,east:l?.east>0?l.east&15:0,biz:l?.biz===1?1:0};
        const relief=packRelief(unpackRelief(l?.relief));
        if(relief.length)out.relief=relief;
        return out;
    }
    // ---------- Relief sculpted with the brushes of the developer mode ----------
    // Hills, hollows, river beds and road beds outside the home valley: metres added to the
    // wild ground, one number per streamed terrain vertex (x+.5, z+.5). Saved in the layout as
    // [Δkey, centimetres, Δkey, centimetres…] over sorted keys, so the list stays small.
    const RELIEF_MAX=150000;
    const reliefKey=(x,z)=>(Math.floor(z)+4096)*8192+Math.floor(x)+4096;
    const reliefPoint=k=>({x:k%8192-4096+.5,z:Math.floor(k/8192)-4096+.5});
    let relief=new Map(),reliefSign='',reliefRevision=0;
    const reliefWatchers=[];
    function unpackRelief(a){
        const m=new Map();if(!Array.isArray(a))return m;
        let k=0;
        for(let i=0;i+1<a.length&&m.size<RELIEF_MAX;i+=2){
            const dk=a[i],cm=a[i+1];
            if(!Number.isInteger(dk)||dk<0||!Number.isInteger(cm))break;
            k+=dk;if(k>=8192*8192)break;
            if(cm)m.set(k,Math.max(-3000,Math.min(6000,cm))/100);
        }
        return m;
    }
    function packRelief(m){
        const keys=[...m.keys()].filter(k=>Math.round(m.get(k)*100)).sort((a,b)=>a-b),out=[];let prev=0;
        for(const k of keys){out.push(k-prev,Math.round(m.get(k)*100));prev=k;}
        return out;
    }
    const reliefAt=(x,z)=>relief.size?relief.get(reliefKey(x,z))||0:0;
    // The editor changes the map directly while painting, then writes it back to the layout.
    function setRelief(k,metres){
        metres=Math.round(Math.max(-30,Math.min(60,metres))*100)/100;
        if(metres)relief.set(k,metres);else relief.delete(k);
    }
    function storeRelief(){
        const a=packRelief(relief);
        if(a.length)layout.relief=a;else delete layout.relief;
        reliefSign=a.length+':'+a.reduce((h,v)=>(Math.imul(h,31)+v)|0,7);
    }
    function useRelief(a){
        const sign=(a?.length||0)+':'+(a||[]).reduce((h,v)=>(Math.imul(h,31)+v)|0,7);
        if(sign===reliefSign)return;
        relief=unpackRelief(a);reliefSign=sign;reliefRevision++;
        for(const fn of reliefWatchers)try{fn();}catch(err){console.warn(err);}
    }
    // What grass, trees and the map ask about: roads, areas and houses of the current layout.
    const live={roads:[],areas:[],houses:[],corners:[],box:null};
    const buildings=[];   // {id,name,x0,x1,z0,z1,h}: bounding boxes of the houses (map, tests)
    let layout=null,revision=0;
    const corners=(o,w,d)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>{const [dx,dz]=rot(a*w/2,b*d/2,o.r||0);return [o.x+dx,o.z+dz];});
    // Old town behind the market. A loop off the bridge keeps the existing
    // service entrances and delivery addresses on the original avenue.
    function oldTown(l){
        const items=l.items.slice(),plants=l.plants.slice();
        let serial=0;
        const add=o=>items.push({id:'north-'+(++serial),...o});
        const area=(x,z,w,d,k='pavers')=>add({t:'area',x,z,w,d,k,r:0});
        const prop=(t,x,z,r=0)=>add({t,x,z,r});
        const lane=(x,z,u,v)=>add({t:'road',k:'lane',pts:[[x,z],[u,v]]});
        lane(17,9,17,-52);
        lane(17,-18,55,-18);
        lane(55,-18,55,-52);
        lane(17,-52,55,-52);
        // Kerbs stop at each junction. The gap at the market leads to the
        // benches and the arcade on the west side of the fountain.
        for(const z of [-18,-52]){
            for(const side of [-1,1])area(36,z+side*3.35,33.6,2.3);
        }
        for(const x of [17,55]){
            for(const side of [-1,1])area(x+side*3.35,-35,2.3,29.6);
        }
        area(14.1,-5.1,1.4,21.4);
        area(20.1,-5.1,1.8,21.4);
        area(51.5,-11.25,2.4,4.5);
        area(36,-59,9.8,5,'cobble');
        area(11.15,-34,4.7,15,'cobble');
        // Place by the actual facade line, using each GLB's measured depth.
        function house(m,x,front,r=0){
            const M=models.get(m);
            add({t:'model',m,x,z:front-M.d/2*Math.cos(r),r});
        }
        house('stone',27,-22.6);
        house('corner-shop',36.3,-22.6);
        house('twin',45.4,-22.6);
        house('arcade',31.5,-47.4,Math.PI);
        house('twin',45.8,-47.4,Math.PI);
        house('brick',18.6,-56.6);
        house('flowers',26,-56.6);
        house('townhall',36,-61.5);
        house('red',45.9,-56.6);
        house('tiled',54.3,-56.6);
        add({t:'model',m:'pavilion',x:11.35,z:-29,r:Math.PI/2});
        add({t:'model',m:'gazebo',x:11.15,z:-39,r:Math.PI/2});
        for(const x of [22,32.4,41,50]){
            prop('lamp',x,-20.65);prop('lamp',x,-54.65);
        }
        for(const z of [-25,-35,-45]){
            prop('lamp',19.7,z,-Math.PI/2);prop('lamp',52.3,z,Math.PI/2);
        }
        for(const x of [32,40]){
            prop('bench',x,-58.65,x<36?Math.PI/2:-Math.PI/2);
            prop('planter',x,-60.3);
        }
        prop('bench',10,-34,Math.PI/2);prop('bin',10,-32);
        add({t:'sign',k:'giveway',x:14.25,z:4.6,r:Math.PI});
        add({t:'sign',k:'speed20',x:19.75,z:.8,r:0});
        for(const z of [-23,-31,-39,-47]){
            plants.push(['birch',60.2,z],['bush',60.5,z+.9],['flowers',60.1,z+1.7]);
        }
        for(const z of [-24,-43,-49])plants.push(['oak',11,z],['flowers',12,z+.6]);
        for(const x of [24,30,43,49])prop('planter',x,-49.2);
        return {...l,items,plants,north:1};
    }
    // Simplified OSM geometry. Local metre coordinates and licence in SINELNYKOVE.md.
    const sinStreets=[
        ['Музична',[[425,736],[407,821],[387,903],[383,920]]],
        ['Кримська',[[328,713],[425,736],[552,767]]],
        ['Південна',[[307,797],[407,821],[502,842]]],
        ['Садова',[[282,879],[387,903]]],
        ['Садова',[[282,898],[383,920]]],
        ['Виконкомівська',[[394,1009],[417,977],[443,934],[451,932],[502,842],[552,767],[567,743]]],
        ['',[[383,920],[379,935],[376,950],[379,955],[395,965],[417,977]]],
        ['',[[443,934],[438,930],[415,923],[391,917],[384,916]]]
    ];
    const districtPoint=(x,z)=>[118+(x-387)*.23,47+(z-903)*.23];
    // The two eastern walks follow OSM. The western link and piazza are game additions.
    function extendTown(l){
        const town=extendPark(l);
        if(!town.sin||town.streets||!town.items.some(o=>o.id==='sin-avr'))return town;
        // Leave edited parcels untouched. A driveway cuts the pavement on the lot side only.
        const reserved=(x,z,w=0,d=w)=>x+w>=99&&x-w<=165&&z+d>=3&&z-d<=70;
        for(const o of town.items){
            if(o.id.startsWith('urban-'))return town;
            if(/^(sin-|park-|dt-|rl-|east-|apt-|biz-|culture$)/.test(o.id))continue;
            if(o.t==='road'){
                if(smoothLine(o.pts).some(p=>reserved(p.x,p.z,roadKinds[o.k].half)))return town;
            }else if(['building','area','model'].includes(o.t)){
                const {w,d}=dims(o);
                if(reserved(o.x,o.z,Math.hypot(w,d)/2))return town;
            }else if(reserved(o.x,o.z))return town;
        }
        const items=town.items.slice();
        const lots=[
            {id:'urban-west',x:112,z:20.2,w:10.4,d:5.4,r:-.22},
            {id:'urban-east',x:136.2,z:37.2,w:5.2,d:5.4,r:1.04}
        ];
        for(const lot of lots)items.push({...lot,t:'area',k:'asphalt'});
        let serial=0;
        const sign=(k,x,z,r)=>items.push({t:'sign',id:'urban-s'+serial++,k,x,z,r});
        sign('parking',106.4,20.6,-.22);
        sign('parking',136.35,40.65,1.04);
        sign('giveway',124.6,32.2,-.24);
        sign('main',116.3,29.6,-1.81);
        sign('speed20',104,6.8,-Math.PI/2);
        sign('crossing',124.4,58,Math.PI-.54);
        sign('crossing',130.6,61.2,-.54);
        items.push({t:'crossing',id:'urban-zebra',x:127.55,z:59.55,r:1.04});
        sign('giveway',139.4,34.8,-1.8);
        const roads=town.items.filter(o=>o.t==='road'&&/^(sin-|park-)/.test(o.id)).map(o=>({o,line:smoothLine(o.pts)}));
        const blocks=items.filter(o=>['building','model','area'].includes(o.t)).map(o=>({o,...dims(o)}));
        // Clip both ends at junctions and split at existing paved entrances.
        for(const {o} of roads)for(let i=1;i<o.pts.length;i++){
            if(!['sin-road0','sin-road1','sin-road2','sin-road5'].includes(o.id))continue;
            const [x,z]=o.pts[i-1],[u,v]=o.pts[i],length=Math.hypot(u-x,v-z),r=Math.atan2(z-v,u-x);
            if(length<4)continue;
            for(const side of [-1,1]){
                const point=(t,d=3.11)=>{const [dx,dz]=rot(t,side*d,r);return [x+dx,z+dz];};
                let start=null;
                for(let j=0;j<=Math.ceil(length*4);j++){
                    const t=Math.min(j/4,length),[a,b]=point(t);
                    const open=t<length&&!roads.some(q=>lineGap(q.line,a,b)<roadKinds[q.o.k].half+.86)&&
                        !blocks.some(q=>rectGap(q.o,q.w,q.d,a,b)<.81);
                    if(open&&start===null)start=t;
                    if(!open&&start!==null){
                        const w=t-start-.25;
                        if(w>=1){
                            const [cx,cz]=point(start+w/2);
                            items.push({t:'area',id:'urban-p'+serial++,k:'pavers',x:cx,z:cz,w,d:1.54,r});
                        }
                        start=null;
                    }
                }
            }
        }
        return {...town,items,streets:1};
    }
    function parking(o){
        if(o.t!=='area'||o.k!=='asphalt'||!['urban-west','urban-east','east-parking'].includes(o.id)||o.d<5)return [];
        const count=Math.floor(o.w/2.58);
        return Array.from({length:count},(_,i)=>{
            const offset=(i+.5-count/2)*o.w/count,[dx,dz]=rot(offset,0,o.r);
            const model=o.id==='urban-east'||i===2?'Hybrid':i===3?'suv':'hatchback';
            const [hw,hd]=model==='Hybrid'?[.972,2.23]:model==='suv'?[1.12,2.16]:[1.025,1.915];
            return {x:o.x+dx,z:o.z+dz,offset,rot:o.r,hw,hd,model,occupied:i!==1};
        });
    }
    function extendPark(l){
        const town=extendResidential(l);
        if(!town.sin||town.park||!models.has('rotunda')||!town.items.some(o=>o.id==='sin-flat0'))return town;
        const reserved=(x,z,w=0,d=w)=>x+w>=141&&x-w<=181&&z+d>=42&&z-d<=74;
        if(town.items.some(o=>{
            if(o.id.startsWith('park-'))return true;
            if(/^(sin-|dt-|rl-|east-|apt-|biz-|culture$)/.test(o.id))return false;
            if(o.t==='road')return smoothLine(o.pts).some(q=>reserved(q.x,q.z,roadKinds[o.k].half));
            if(!['model','area','building'].includes(o.t))return reserved(o.x,o.z,1);
            const {w,d}=dims(o),c=Math.abs(Math.cos(o.r)),s=Math.abs(Math.sin(o.r));
            return reserved(o.x,o.z,(w*c+d*s)/2,(d*c+w*s)/2);
        })||town.plants.some(([,x,z])=>reserved(x,z)))return town;
        const items=town.items.slice(),plants=town.plants.slice();
        let serial=0;
        const add=(t,x,z,r=0,props={})=>items.push({id:'park-'+(++serial),t,x,z,r,...props});
        const path=(id,pts)=>items.push({id:'park-'+id,t:'road',k:'path',pts});
        const start=districtPoint(646,922);
        // Every walk leads somewhere: the street, the fountain and the alley make one loop.
        path('link',[[131.7,53.5],[148,53.5],[162,53.5],[176.9,53.5]]);
        path('alley',[start,districtPoint(627,987),[171.5,72]]);
        path('south',[[171.5,72],[163,72],[157,71.6],[155,69.6],[155,66.5]]);
        path('square',[[155,53.5],[155,57]]);
        path('east',[[159.8,62],[165,62],[174.5,62]]);
        add('area',155,62,0,{w:11,d:11,k:'cobble'});
        add('fountain',155,62);
        add('area',159,47.5,0,{w:8,d:9.6,k:'pavers'});
        add('model',159,46,0,{m:'rotunda'});
        for(const side of [-1,1]){
            add('bench',155+side*4.6,59.5,-side*Math.PI/2);
            add('planter',155+side*2.3,66.4);
            add('lamp',155+side*4.8,57.5);
            add('table',159+side*2.55,50.4);
            add('planter',159+side*3.6,46.9,Math.PI/2);
        }
        for(const x of [141,150,159,164])add('lamp',x,51.7);
        for(const z of [55,60,70]){
            const x=177.6-(z-51.4)*.285;
            add('lamp',x+2,z);
            add('bench',x-2.7,{55:56,60:59.2,70:68}[z],1.3);
        }
        for(const [x,z] of [[144,49],[151,49],[153.2,45],[165,45],[143,58],[148,65],[143,69],[151,70],[166,68],[181,55],[179,63],[177,71],[170,57]]){
            plants.push([z%2?'birch':'oak',x,z],['bush',x+.8,z+.7],['flowers',x-.7,z+.5],['fern',x+.4,z-1]);
        }
        return {...town,items,plants,park:1};
    }
    function extendResidential(l){
        const town=extendCentre(l);
        if(town.sin||!town.south||!town.items.some(o=>o.id.startsWith('south-')&&o.m==='hotel'))return town;
        const inside=(x,z,a=0,b=a)=>x+a>=98&&x-a<=170&&z+b>=1&&z-b<=74;
        if(town.items.some(o=>{
            if(o.id.startsWith('sin-'))return true;
            if(/^(dt-|rl-|east-|apt-|biz-|culture$)/.test(o.id))return false;
            if(o.t==='road')return smoothLine(o.pts).some(p=>inside(p.x,p.z,roadKinds[o.k].half));
            if(!['building','area','model'].includes(o.t))return inside(o.x,o.z);
            const {w,d}=dims(o),c=Math.abs(Math.cos(o.r)),s=Math.abs(Math.sin(o.r));
            return inside(o.x,o.z,(w*c+d*s)/2,(d*c+w*s)/2);
        })||town.plants.some(([,x,z])=>inside(x,z)))return town;
        const items=town.items.slice(),plants=town.plants.slice();
        const add=(id,o)=>items.push({id:'sin-'+id,...o});
        sinStreets.forEach(([,pts],i)=>add('road'+i,{t:'road',k:'lane',pts:pts.map(p=>districtPoint(...p))}));
        add('link',{t:'road',k:'lane',pts:[[92,7],districtPoint(328,713)]});
        function building(id,s,name,e,n,w,d,h,r,wall){
            const [x,z]=districtPoint(e,n);
            add(id,{t:'building',s,name,x,z,w,d,h,r,wall});
            if(s==='shop'){
                const [dx,dz]=rot(0,d/2+1.1,r);
                add(id+'-walk',{t:'area',k:'pavers',x:x+dx,z:z+dz,w,d:2.2,r});
            }
        }
        // Four long blocks parallel to Vykonkomivska. Doors face the street.
        [[502,893],[526,855],[550,814],[574,773]].forEach(([e,n],i)=>{
            building('flat'+i,'house','Виконкомівська',e+13,n,8,4.6,12,-2.115,i%2?'beige_wall_001':'white_stucco');
        });
        // Выдуманные названия магазинов; ключи atb и avr остались прежними (на них держатся интерьеры и сохранения).
        building('atb','shop','Маркет «Кошик»',457,984,10,8,4.8,-2.1,'white_stucco');
        building('avr','shop','Усе для дому',432,865,8,8,4.6,-1.79,'painted_brick');
        building('fort','shop','Фортуна',453,778,8,8,4.6,-.22,'yellow_plaster');
        for(const [i,[e,n,r]] of [[351,751,-.22],[388,759,-.22],[343,843,2.92],[373,853,2.92],[493,793,-.22],[345,953,2.92]].entries())
            building('home'+i,'house',i<2?'Кримська':i===5?'Садова':'Південна',e,n,5.6,4.5,3.5,r,i%2?'brick_wall_001':'beige_wall_001');
        // A paved pedestrian edge along the main shopping street.
        for(const [i,[e,n]] of [[502,893],[526,855],[550,814],[574,773]].entries()){
            const [x,z]=districtPoint(e+13,n);
            const point=(u,v)=>{const [a,b]=rot(u,v,-2.115);return {x:x+a,z:z+b};};
            add('walk'+i,{t:'area',...point(0,3.45),w:9.6,d:1.9,k:'pavers',r:-2.115});
            add('lamp'+i,{t:'lamp',...point(3,4),r:0});
            add('bench'+i,{t:'bench',...point(-2.5,2.9),r:-2.115});
            const tree=point(-3.7,4);
            plants.push(['birch',Math.round(tree.x*10)/10,Math.round(tree.z*10)/10]);
        }
        return {...town,items,plants,sin:1};
    }
    function streetAt(x,z){
        if(!layout?.sin||x<90||x>183||z<0||z>78)return '';
        let name='',best=7;
        for(const road of live.roads){
            if(road.item.id==='park-alley'&&lineGap(road.samples,x,z)<4)return 'Алея вагонного депо';
            if(!road.item.id.startsWith('sin-road'))continue;
            const gap=lineGap(road.samples,x,z);
            if(gap<best){name=sinStreets[Number(road.item.id.slice(8))]?.[0]||'';best=gap;}
        }
        return name;
    }
    function extendCentre(l){
        const town=extendNorth(l);
        if(!town.north||town.south||!models.has('hotel')||
            !town.items.some(o=>o.id.startsWith('north-')&&o.m==='townhall')||
            !['shop','hospital','office'].every(s=>town.items.some(o=>o.s===s)))return town;
        // Keep custom plots and streets intact, including their rotated extents.
        const reserved=(x,z,w=0,d=0)=>x+w>=34&&x-w<=79&&z+d>=25&&z-d<=91||
            x+w>=61.6&&x-w<=66.4&&z+d>13&&z-d<25;
        if(town.items.some(o=>{
            if(o.id.startsWith('south-'))return true;
            if(/^(dt-|rl-|east-|apt-|biz-|culture$)/.test(o.id))return false;
            if(o.t==='road'){
                const h=roadKinds[o.k].half;
                return smoothLine(o.pts).some(p=>reserved(p.x,p.z,h,h));
            }
            if(!['building','model','area'].includes(o.t))return reserved(o.x,o.z);
            const {w,d}=dims(o),c=Math.abs(Math.cos(o.r)),s=Math.abs(Math.sin(o.r));
            return reserved(o.x,o.z,(w*c+d*s)/2,(d*c+w*s)/2);
        })||town.plants.some(([,x,z])=>reserved(x,z)))return town;
        const items=town.items.slice(),plants=town.plants.slice();
        let serial=0;
        const add=o=>items.push({id:'south-'+(++serial),...o});
        const street=(x,z,u,v)=>add({t:'road',k:'lane',pts:[[x,z],[u,v]]});
        const pave=(x,z,w,d,k='pavers')=>add({t:'area',k,x,z,w,d,r:0});
        const prop=(t,x,z,r=0)=>add({t,x,z,r});
        const front=(m,x,z,r=0)=>{
            const [dx,dz]=rot(0,models.get(m).d/2,r);
            add({t:'model',m,x:x-dx,z:z-dz,r});
        };
        // Break the original pavement at the new junction.
        const edge=items.findIndex(o=>o.t==='area'&&o.x===64&&o.z===11.75&&o.w===56&&o.d===2.5);
        if(edge>=0){
            items[edge]={...items[edge],x:48.9,w:25.8};
            pave(79.1,11.75,25.8,2.5);
        }
        street(64,7,64,65);
        street(64,29,44,29);
        street(44,29,44,65);
        street(44,65,64,65);
        for(const side of [-1,1]){
            for(const z of [29,65])pave(54,z+side*3.35,15.6,2.3);
            for(const x of [44,64])pave(x+side*3.35,47,2.3,31.6);
            pave(64+side*3.35,19.9,2.3,13.8);
        }
        pave(67.35,29,2.3,4.4);
        pave(67.35,65,2.3,4.4);
        pave(59.5,68.35,38,2.3,'cobble');
        front('townhouse',59.4,37.8,Math.PI/2);
        front('narrow',48.6,46,-Math.PI/2);
        front('townhouse',59.4,56.2,Math.PI/2);
        pave(56.7,47,5.4,10,'cobble');
        prop('table',56,44);prop('table',56,48);
        for(const [m,z] of [['narrow',28],['townhouse',36.6],['graffiti',48],['tenement',62]])
            front(m,68.6,z,-Math.PI/2);
        front('hotel',49.5,69.6,Math.PI);
        front('brick',62,69.6,Math.PI);
        front('flowers',70,69.6,Math.PI);
        front('pavilion',77,69.6,Math.PI);
        for(const z of [17,26,36,48,60,66]){
            prop('lamp',61,z);prop('planter',66.6,z===36?33.6:z===48?44.4:z,Math.PI/2);   // along the kerb, clear of the doors
        }
        for(const z of [32,44,56,62]){
            prop('lamp',47,z);
            plants.push(['birch',38.8,z],['flowers',39,z+1]);
        }
        for(const z of [37,50,59])prop('bench',41,z,Math.PI/2);
        for(const x of [49,54,59])prop('planter',x,31.6);
        for(const z of [35.5,39.5,54.5,58.5])
            plants.push(['birch',49.6,z],['flowers',49.1,z+.7]);
        // Behind the benches of the west pavement.
        for(const z of [38,51])plants.push(['birch',38.8,z],['flowers',39,z+1],['bush',38.7,z-1]);
        return {...town,items,plants,south:1};
    }
    function extendNorth(l){
        // Upgrade the standard saved centre once. Leave custom layouts,
        // deliberate deletions and any built-up northern plots untouched.
        if(l.north||!models.has('townhall')||!['shop','hospital','office'].every(s=>l.items.some(o=>o.s===s&&o.t==='building')))return l;
        const reserved=(x,z,rx=0,rz=0)=>
            (x+rx>=7&&x-rx<=62&&z+rz>=-83&&z-rz< -15)||
            (x+rx>=19.2&&x-rx<52.8&&z+rz>=-15&&z-rz< -13.5)||
            (x+rx>=13&&x-rx<21&&z+rz>=-15&&z-rz<=8)||
            (x+rx>=50.3&&x-rx<=52.7&&z+rz>=-13.5&&z-rz< -9);
        if(l.items.some(o=>{
            if(o.id.startsWith('north-'))return true;
            if(/^(dt-|rl-|east-|apt-|biz-|culture$)/.test(o.id))return false;
            if(o.t==='road'){
                const r=roadKinds[o.k].half;
                return smoothLine(o.pts).some(p=>reserved(p.x,p.z,r,r));
            }
            if(['building','area','model'].includes(o.t)){
                const {w,d}=dims(o),c=Math.abs(Math.cos(o.r)),s=Math.abs(Math.sin(o.r));
                return reserved(o.x,o.z,(w*c+d*s)/2,(d*c+w*s)/2);
            }
            return reserved(o.x,o.z);
        })||l.plants.some(([,x,z])=>reserved(x,z)))return l;
        return ukraineStreet(oldTown(l));
    }
    function setLayout(l){
        layout=clearWays(realStreet(streetDetails(extendTown(sanitize(l)))));
        if(eastLots)layout=extendCityEast(layout,{dims,smoothLine,styles,has:id=>typeof CityParts==='undefined'||CityParts.makers.has(id)});
        if(globalThis.BizStreet)layout=BizStreet.extend(layout);
        revision++;
        useRelief(layout.relief);
        live.fountains=layout.items.filter(o=>o.t==='fountain');
        live.roads=[];live.areas=[];live.houses=[];buildings.length=0;
        let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
        const grow=(x,z,m)=>{x0=Math.min(x0,x-m);x1=Math.max(x1,x+m);z0=Math.min(z0,z-m);z1=Math.max(z1,z+m);};
        for(const o of layout.items){
            if(o.t==='road'){
                const K=roadKinds[o.k],s=smoothLine(o.pts);let bx0=Infinity,bx1=-Infinity,bz0=Infinity,bz1=-Infinity;
                for(const p of s){bx0=Math.min(bx0,p.x);bx1=Math.max(bx1,p.x);bz0=Math.min(bz0,p.z);bz1=Math.max(bz1,p.z);grow(p.x,p.z,K.half+3);}
                live.roads.push({item:o,kind:o.k,half:K.half,lift:K.lift,samples:s,box:[bx0-K.half-3,bx1+K.half+3,bz0-K.half-3,bz1+K.half+3]});
            }else if(o.t==='area'||o.t==='building'||o.t==='model'){
                const {w,d}=dims(o),c=corners(o,w,d);for(const [x,z] of c)grow(x,z,2);
                const rec={item:o,lift:o.t==='area'?areaKinds[o.k].lift:0,box:[Math.min(...c.map(p=>p[0])),Math.max(...c.map(p=>p[0])),Math.min(...c.map(p=>p[1])),Math.max(...c.map(p=>p[1]))]};
                if(o.t==='area')live.areas.push(rec);
                else{live.houses.push(rec);const M=models.get(o.m);buildings.push({id:o.id,name:M?M.name:o.name||styles[o.s].label,x0:rec.box[0],x1:rec.box[1],z0:rec.box[2],z1:rec.box[3],h:M?M.h:o.h,item:o});}
            }
        }
        live.box=x0<x1?[x0,x1,z0,z1]:null;
        live.corners=globalThis.CityStreets?CityStreets.findCorners(live,rectGap):[];
        return layout;
    }
    // Distance from (x,z) to a rotated rectangle (0 inside).
    function rectGap(o,w,d,x,z){
        const [lx,lz]=rot(x-o.x,z-o.z,-(o.r||0));
        return Math.hypot(Math.max(Math.abs(lx)-w/2,0),Math.max(Math.abs(lz)-d/2,0));
    }
    function lineGap(s,x,z){
        let best=Infinity;
        for(let i=0;i<s.length-1;i++){
            const a=s[i],b=s[i+1],dx=b.x-a.x,dz=b.z-a.z,l2=dx*dx+dz*dz||1;
            const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/l2));
            best=Math.min(best,Math.hypot(x-a.x-dx*t,z-a.z-dz*t));
        }
        if(s.length===1)best=Math.hypot(x-s[0].x,z-s[0].z);
        return best;
    }
    const inBox=(b,x,z,m=0)=>x>=b[0]-m&&x<=b[1]+m&&z>=b[2]-m&&z<=b[3]+m;
    // What the layout has at (x,z): {road, area, house} with the gaps to each.
    function liveAt(x,z,m){
        if(!live.box||!inBox(live.box,x,z,m))return null;
        let road=null,roadGap=Infinity,area=null,house=null;
        for(const r of live.roads){if(!inBox(r.box,x,z,m))continue;const g=lineGap(r.samples,x,z)-r.half;if(g<roadGap){roadGap=g;road=r;}}
        for(const a of live.areas)if(inBox(a.box,x,z,m)&&rectGap(a.item,a.item.w,a.item.d,x,z)<=m){if(!area||a.lift>area.lift)area=a;}
        for(const h of live.houses){const {w,d}=dims(h.item);if(inBox(h.box,x,z,m)&&rectGap(h.item,w,d,x,z)<=m)house=h;}
        return {road:roadGap<=m?road:null,roadGap,area,house};
    }
    // Height of paving above the ground at (x,z): things stand on top of squares and pavements.
    function lift(x,z){
        const corner=live.corners.length?CityStreets.cornerLift(live.corners,x,z,areaKinds.pavers.lift,roadKinds.lane.lift):0;
        const at=liveAt(x,z,0);if(!at)return corner;
        const f=live.fountains.find(o=>Math.abs(Math.hypot(x-o.x,z-o.z)-FOUNTAIN_RING.middle)<FOUNTAIN_RING.half);
        return Math.max(corner,at.area?.lift||0,at.road?.lift||0,f?FOUNTAIN_RING.lift:0);
    }
    // No wild trees or rocks on the town, the roads, the bridges and the road ends.
    function clear(x,z){
        if(inBound(x,z)){
            if(outsideRect(x,z,pad)<5)return true;
            for(const e of ends)if(Math.hypot(x-e.x,z-e.z)<e.r+3)return true;
            const r=nearest(x,z);
            if(r.d<(r.road?.kind==='asphalt'?7.5:r.road?r.road.half+2.4:0))return true;
        }
        if(layout?.east&&cityLotAt(x,z,1.5))return true;
        return !!liveAt(x,z,2.4)?.road||!!liveAt(x,z,1.5)?.area||!!liveAt(x,z,2)?.house;
    }
    // The town itself: its levelled quarters, squares, houses and paved streets (not the
    // dirt roads and trails out in the country). Wild animals keep out of it (wildlife.js).
    function town(x,z,m=4){
        if(inBound(x,z)){
            if(outsideRect(x,z,pad)<m)return true;
            if(layout?.sin&&outsideRect(x,z,sinPad)<m)return true;
            if(layout?.south&&outsideRect(x,z,south)<m)return true;
            if(layout?.north&&outsideRect(x,z,north)<m)return true;
            if(layout?.east&&cityEastNear(x,z)<m)return true;
        }
        const at=liveAt(x,z,m);
        return !!at&&(!!at.area||!!at.house||!!at.road&&at.road.kind!=='dirt'&&at.road.kind!=='trail'&&at.roadGap<2);
    }
    // Asphalt, paving, dirt, the squares and the houses: no wild grass grows through them.
    function paved(x,z){
        if(layout?.east&&cityLotAt(x,z,0,true))return true;
        if(inBound(x,z)){
            for(const e of ends)if(Math.hypot(x-e.x,z-e.z)<e.r+.6)return true;
            for(const r of near(x,z)){
                if(r.road.kind==='asphalt'){if(x<=street.x0+.5&&r.d<r.road.half+1.2)return true;}
                else if(r.d<r.road.half+.5)return true;
            }
        }
        const at=liveAt(x,z,.6);
        return !!at&&(!!at.road&&at.roadGap<(at.road.kind==='asphalt'||at.road.kind==='lane'?1.2:.5)||!!at.area||!!at.house);
    }
    // Collect water in shallow hollows along the surveyed longitudinal profile.
    // A crest on BOTH sides retains water. Drain steep sections and bridge ramps.
    for(const road of dirt){
        const line=road.samples;
        line.forEach((p,i)=>{
            if(i<4||i>=line.length-4||line.slice(i-2,i+3).some(q=>q.bridge)){p.pool=p.wet=0;return;}
            let left=p.y,right=p.y;
            for(let j=1;j<=4;j++){
                left=Math.max(left,line[i-j].y);
                right=Math.max(right,line[i+j].y);
            }
            const slope=Math.abs(line[i+1].y-line[i-1].y)/Math.max(1,Math.hypot(line[i+1].x-line[i-1].x,line[i+1].z-line[i-1].z));
            const retention=smooth(.004,.095,Math.min(left,right)-p.y);
            // Water can only stand below both drainage sills. This mask is
            // visual only. Keep the tyre softness and rut channels independent.
            p.pool=smooth(.001,.048,Math.min(left,right)-p.y)*(1-smooth(.02,.078,slope));
            const clay=.5+.25*Math.sin(p.x*.38+p.z*.12)+.25*Math.cos(p.z*.57-p.x*.15);
            p.wet=(1-smooth(.025,.105,slope))*Math.min(1,.08+.63*clay+.94*retention);
        });
    }
    // Only wheel traffic may deform district dirt roads. Preserve all other
    // protections for construction, excavation, stone decks and junctions.
    function dirtAt(x,z){
        if(!inBound(x,z))return null;
        const hits=near(x,z),q=hits[0];
        if(!q||q.road.kind!=='dirt'||q.bridge||q.d>q.road.half+.45)return null;
        if(hits.some(h=>(h.bridge||h.road.kind==='asphalt')&&h.d<h.road.half+1.2)||deck(x,z)!=null)return null;
        if(ends.some(e=>Math.hypot(x-e.x,z-e.z)<e.r+.6))return null;
        const other=liveAt(x,z,.6);
        if(other&&(other.house||other.road||other.area))return null;
        const a=q.road.samples[q.i],b=q.road.samples[q.i+1];
        if(a.bridge||b.bridge||q.i<3||q.i>=q.road.samples.length-4)return null;
        const channel=1-smooth(.13,.61,Math.abs(q.d-.74));
        q.wet=(a.wet+(b.wet-a.wet)*q.t)*(.81+.19*channel)*(1-smooth(1.09,1.98,q.d));
        return q;
    }
    // Bridge rails: keep the resident on the deck (houses and the rest are in collision.js).
    // The old position gets 10 cm of slack: exactly on the line, rounding let the next step through.
    function collide(x,z,oldX,oldZ){
        if(!inBound(x,z))return null;
        let moved=false;
        for(const b of bridges){
            if(b.stone){
                // The viaduct's railing runs its whole length, a little past the road's bridge.
                const [t0,s0]=viaLocal(oldX,oldZ),[t1,s1]=viaLocal(x,z);
                if(Math.abs(t1)<viaduct.end-.5&&Math.abs(s0)<=b.rail+.1&&Math.abs(s1)>b.rail){
                    const s=Math.sign(s1)*b.rail;
                    x=viaduct.x+bdir.x*t1-bdir.z*s;z=viaduct.z+bdir.z*t1+bdir.x*s;moved=true;
                }
                continue;
            }
            const [t0,s0]=onBridge(b,oldX,oldZ),[t1,s1]=onBridge(b,x,z);
            if(t1>.3&&t1<b.dir.len-.3&&Math.abs(s0)<=b.rail+.1&&Math.abs(s1)>b.rail){
                const s=Math.sign(s1)*b.rail;
                x=b.a[0]+b.dir.x*t1-b.dir.z*s;z=b.a[1]+b.dir.z*t1+b.dir.x*s;moved=true;
            }
        }
        // The viaduct's brick walls: nobody walks in under the deck from the side (the deck
        // above would lift them onto the road). The river's drift can nudge a swimmer a little
        // past w between steps, so anyone still outside the wall itself (V.half) is held.
        {
            const V=viaduct,[t0,o0]=viaLocal(oldX,oldZ),[t1,o1]=viaLocal(x,z),w=V.half+.3;
            if(Math.abs(t1)<V.side+.4&&Math.abs(o0)>=V.half&&Math.abs(o1)<w){
                const s=Math.sign(o0)*w;x=viaduct.x+bdir.x*t1-bdir.z*s;z=viaduct.z+bdir.z*t1+bdir.x*s;moved=true;
            }
        }
        return moved?{x,z}:null;
    }
    {
        let saved=null;
        try{saved=typeof localStorage!=='undefined'&&JSON.parse(localStorage.getItem('riverside.city.v1')||'null');}catch{}
        setLayout(saved?.layout||defaultLayout());
    }
    return {address:cityAddress,level,deckY,pad,street,key,samples,roads,dirt,drives,driveCut,bridges,ends,endSign,bridge,B0,B1,bdir,viaduct,viaductGround,buildings,square,fountain,board,center,shape,levelHomeRoads,deck,clear,paved,town,dirtAt,collide,nearest,near,inBound,
        styles,walls,signKinds,roadKinds,areaKinds,plantKinds,plantLook,models,dims,uid,rot,smoothLine,streetAt,parking,defaultLayout,sanitize,setLayout,lift,liveAt,rectGap,lineGap,live,
        reliefKey,reliefPoint,reliefAt,setRelief,storeRelief,onRelief:fn=>reliefWatchers.push(fn),get relief(){return relief;},get reliefRevision(){return reliefRevision;},
        get layout(){return layout;},get revision(){return revision;}};
})();

// Keep the surveyed drainage and vary the depressions across the road.
// Evaluated once per ribbon vertex, independent of the camera and animation.
function roadPoolStrength(x,z,wet){
    if(!wet)return 0;
    const hollows=.52*Math.sin(x*1.43+z*.29)+.33*Math.sin(z*2.03-x*.65)+.15*Math.cos(x*3.13+z*1.86);
    return Math.min(1,wet*(.89+.33*hollows+.09*Math.sin(x*2.6-z*1.25)));
}

// Ripple sources travel with alternating feet. Exclude discontinuities (teleport,
// mounting and falls). The road shader clips each ring to the local water film.
function roadFootfalls(plan,splash){
    let x,z,travel=0,side=1;
    return (p,grounded)=>{
        if(!grounded){x=undefined;travel=0;return;}
        const dx=p.x-x,dz=p.z-z;
        x=p.x;z=p.z;
        const d=Math.sqrt(dx*dx+dz*dz);
        if(!Number.isFinite(d)||d>.9){travel=0;return;}
        travel+=d;
        if(travel<.61)return;
        travel%=.61;
        const px=x+side*.106*dz/d,pz=z-side*.106*dx/d;
        side=-side;
        const patch=plan.dirtAt(px,pz);
        if(patch&&patch.wet>.45)splash(px,pz,.84,patch.wet);
    };
}

function roadTerrainUpdater(earth,roadSections,ground){
    // The ribbons are split into short stretches. Only resample stretches
    // touched since the last terrain commit, even on a very long road.
    let roadRevision=earth?.wildRevision,localRevision=earth?.terrainRevision;
    return function followRuts(){
        if(!earth||roadRevision===earth.wildRevision&&localRevision===earth.terrainRevision)return;
        // На границе долины передняя и задняя оси могут попасть на разные сетки.
        const local=localRevision!==earth.terrainRevision;
        let box=local?earth.machineBoundsSince?.(localRevision):null;
        if(roadRevision!==earth.wildRevision){
            const wild=roadRevision+1===earth.wildRevision?earth.wildBounds:null;
            if(!local)box=wild;
            else if(!wild||!box)box=null;
            else box={x0:Math.min(box.x0,wild.x0),x1:Math.max(box.x1,wild.x1),
                z0:Math.min(box.z0,wild.z0),z1:Math.max(box.z1,wild.z1)};
        }
        roadRevision=earth.wildRevision;localRevision=earth.terrainRevision;
        for(const g of roadSections){
            const {min,max}=g.boundingBox;
            if(box&&(min.x>box.x1||max.x<box.x0||min.z>box.z1||max.z<box.z0))continue;
            const {position,roadProfile}=g.attributes;
            let changed=false;
            for(let i=0;i<position.count;i++){
                const x=position.getX(i),z=position.getZ(i);
                if(box&&(x<box.x0||x>box.x1||z<box.z0||z>box.z1))continue;
                const y=Math.fround(ground(x,z)+.035),depth=Math.fround(earth.rutAt(x,z));
                if(position.getY(i)===y&&roadProfile.getW(i)===depth)continue;
                position.setY(i,y);roadProfile.setW(i,depth);changed=true;
            }
            if(changed){
                position.needsUpdate=roadProfile.needsUpdate=true;
                g.computeVertexNormals();g.computeBoundingSphere();
            }
        }
    };
}

function createCity(THREE,scene,{ground,mobile,plants:plantModels,light,earth,sky,camera,walkTo,hero,furniture}){
    const P=cityPlan,root=new THREE.Group();root.name='city';scene.add(root);
    // Roads and squares of the layout can be anywhere, so they never hide with the town.
    const lanes=new THREE.Group();lanes.name='city-lanes';scene.add(lanes);
    // Дороги и тротуары рисуются склеенными по материалу (static-merge.js): меньше вызовов отрисовки.
    // Части домов и площадей (их отсечение ведёт cityStaticView) склеиваются так же (static-merge.js).
    const viewPart=o=>!!globalThis.cityViewParts?.has(o);
    const lanesMerge=typeof StaticMerge!=='undefined'?StaticMerge.create(THREE,lanes,{scene,managed:viewPart}):null;
    const rootMerge=typeof StaticMerge!=='undefined'?StaticMerge.create(THREE,root,{scene,name:'city-merged',accept:o=>viewPart(o)||!!o.userData.mergeStatic,managed:viewPart}):null;
    const loader=new THREE.TextureLoader(),texCache=new Map();
    function tex(url){
        if(texCache.has(url))return texCache.get(url);
        const t=loader.load(url);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;
        texCache.set(url,t);return t;
    }
    // Relief maps (normal maps): Poly Haven ones for the walls, the paving's made from its own photo.
    function texN(url){
        if(texCache.has(url))return texCache.get(url);
        const t=loader.load(url);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;texCache.set(url,t);return t;
    }
    const relief=(name,k=1)=>({normalMap:texN('city/relief/'+name+'_nor.webp'),normalScale:new THREE.Vector2(k,k)});
    const lambert=(o)=>new THREE.MeshLambertMaterial(o);
    // Свой шейдер, не зависящий от системы координат куска: такой материал можно склеивать (static-merge.js).
    const mergeShader=(m,kind)=>{globalThis.StaticMerge?.shader?.(m,kind);return m;};
    // Одинаковые простые материалы домов — один объект на весь город (не удаляется с домом):
    // тогда склейка рисует, например, все карнизы одного цвета в клетке одним вызовом.
    const plainMats=new Map();
    function plain(key,make){
        let m=plainMats.get(key);
        if(!m){m=make();plainMats.set(key,m);shared.add(m);}
        return m;
    }
    const paint=color=>plain('lambert:'+new THREE.Color(color).getHexString(),()=>lambert({color}));
    // Asphalt photo (Poly Haven asphalt_02) without a visible repeat: the photo is mixed with a
    // turned, larger copy of itself, and big soft patches (old repairs, wear) darken or lighten it.
    // Road paint is a little worn: grey speckles and rubbed-off patches where wheels run.
    function wornPaint(m){
        m.onBeforeCompile=sh=>{
            sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vPaintXZ;')
                .replace('#include <begin_vertex>','#include <begin_vertex>\nvPaintXZ=(modelMatrix*vec4(transformed,1.)).xz;');
            sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
                varying vec2 vPaintXZ;
                float pHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
                float pNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
                    return mix(mix(pHash(i),pHash(i+vec2(1,0)),f.x),mix(pHash(i+vec2(0,1)),pHash(i+vec2(1,1)),f.x),f.y);}`)
            .replace('#include <color_fragment>',`#include <color_fragment>
                float grain=pNoise(vPaintXZ*38.)*.5+pNoise(vPaintXZ*9.)*.5;
                float rub=smoothstep(.55,.85,pNoise(vPaintXZ*1.7)*.7+pNoise(vPaintXZ*6.)*.3);
                diffuseColor.rgb*=.8+.2*grain;
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.13,.125),clamp(rub*.6+smoothstep(.62,.8,grain)*.55,0.,.85));`);
        };
        m.customProgramCacheKey=()=>'road-paint-worn';mergeShader(m,'world');   // мировые xz: склейке (static-merge.js) можно
        return m;
    }
    // Ленты на земле поднимаются вместе со снегом (weather.js liftOverSnow), иначе снег проступает пятнами.
    const overSnow=m=>globalThis.WorldWeather?.liftOverSnow?.(m)||m;
    const streets=globalThis.CityStreets,mergeOk=globalThis.StaticMerge?.shader;
    function noTiling(m){
        m.onBeforeCompile=sh=>{
            sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
                float aHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
                float aNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
                    return mix(mix(aHash(i),aHash(i+vec2(1,0)),f.x),mix(aHash(i+vec2(0,1)),aHash(i+vec2(1,1)),f.x),f.y);}`)
            .replace('#include <map_fragment>',`
                vec4 sampledDiffuseColor=texture2D(map,vMapUv);
                vec3 second=texture2D(map,mat2(.8,-.6,.6,.8)*vMapUv*.43+vec2(.31,.17)).rgb;
                float n=aNoise(vMapUv*1.3);
                sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,second,smoothstep(.3,.7,n)*.6);
                float wear=aNoise(vMapUv*.35+7.)*.65+n*.35;
                sampledDiffuseColor.rgb*=.84+.3*smoothstep(.25,.75,wear);
                diffuseColor*=sampledDiffuseColor;
                ${streets?.ROAD_WEAR||''}
                vec2 patches=wxWet+wxSnow>.01?roadPatch(vRoadXZ):vec2(0.);
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.53,.58),wxSnow*(.12+.7*patches.y)*(.75+.25*aNoise(vRoadXZ*3.1)));`)
            // Мокрый асфальт после дождя (weather.js, wxWet): темнее, в лужах отражается небо. Зимой — пятна укатанного снега.
            // Место луж и снега — roadPatch (road-grip.js), то же, что чувствуют колёса.
            // Одно чтение неба на пиксель и только пока асфальт мокрый — телефону не тяжело.
            .replace('#include <opaque_fragment>',`
                if(wxWet>.01){
                    float puddle=patches.x*(1.-wxSnow);
                    float wet=wxWet*(.55+.45*puddle);
                    vec3 viewDir=normalize(vViewPosition);
                    float fres=pow(1.-clamp(dot(viewDir,normal),0.,1.),4.);
                    vec3 ray=inverseTransformDirection(reflect(-viewDir,normal),viewMatrix);
                    vec3 sky=textureCube(wxSky,vec3(-ray.x,abs(ray.y),ray.z)).rgb*wxDay;
                    outgoingLight*=1.-.42*wet;
                    // Standing water shows the sky even from above; plain wet asphalt only at a grazing angle.
                    outgoingLight=mix(outgoingLight,sky,wet*((.06+.55*fres)*(.35+.65*puddle)+.15*puddle*(.25+.75*wxDay)));
                    // wx-puddle
                }
                #include <opaque_fragment>`)
            .replace('#include <common>','#include <common>\nvarying vec2 vRoadXZ;varying float vRoadEdge;uniform float wxWet,wxDay,wxSnow;uniform samplerCube wxSky;'+roadPatchGLSL);
            sh.vertexShader='varying vec2 vRoadXZ;attribute float roadEdge;varying float vRoadEdge;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRoadEdge=roadEdge;vRoadXZ=(modelMatrix*vec4(transformed,1.)).xz;');
            const U=globalThis.WorldWeather?.uniforms;
            sh.uniforms.wxWet=U?.wxWet||{value:0};sh.uniforms.wxSnow=U?.wxSnow||{value:0};sh.uniforms.wxDay=U?.wxDay||{value:1};sh.uniforms.wxSky={value:sky};
            globalThis.WorldWeather?.patchPuddle?.(sh,true);
        };
        m.customProgramCacheKey=()=>'asphalt-no-tiling-wet';mergeShader(m,'world');
        return m;
    }
    // Old town walls: darker and dirtier near the ground (splashes, damp), streaks of rain
    // further up and big soft patches, so one picture never looks printed over the whole house.
    function weathered(m,base,patina=false){
        const uBase={value:base};
        m.onBeforeCompile=sh=>{
            sh.uniforms.uBase=uBase;
            sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWallPos;')
                .replace('#include <project_vertex>','#include <project_vertex>\nvWallPos=(modelMatrix*vec4(transformed,1.)).xyz;');
            sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
                varying vec3 vWallPos;uniform float uBase;
                float wHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
                float wNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
                    return mix(mix(wHash(i),wHash(i+vec2(1,0)),f.x),mix(wHash(i+vec2(0,1)),wHash(i+vec2(1,1)),f.x),f.y);}`)
            .replace('#include <map_fragment>',`#include <map_fragment>
                float hY=vWallPos.y-uBase,along=vWallPos.x+vWallPos.z;
                float splash=1.-smoothstep(.05,1.5+.5*wNoise(vec2(along*.7,3.)),hY);
                float streak=wNoise(vec2(along*2.3,hY*.12))*wNoise(vec2(along*.4,7.));
                float blot=wNoise(vec2(along*.18,hY*.22)+5.);
                ${patina?'diffuseColor.rgb*=1.-vec3(.21,.24,.26)*smoothstep(.29,.71,streak)*(1.-smoothstep(.4,2.8,hY));':''}
                diffuseColor.rgb*=(1.-.3*splash)*(1.-.16*smoothstep(.4,.85,streak))*(.88+.16*blot);`);
        };
        m.customProgramCacheKey=()=>patina?'weathered-porch':'weathered-wall';mergeShader(m,'world');
        return m;
    }
    const streetWear=(kind,m)=>streets?streets[kind](m,mergeOk):m;
    const mat={
        asphalt:overSnow(noTiling(lambert({map:tex('city/asphalt-street.webp'),...relief('asphalt-street',1),color:new THREE.Color(1.1,1.09,1.07),polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}))),
        paint:overSnow(wornPaint(lambert({color:0xe4e4dc,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}))),
        // Poly Haven concrete_pavers: the grey interlocking slabs of every Ukrainian pavement.
        pavers:overSnow(streetWear('pavers',lambert({map:tex('city/paving-tile.webp'),...relief('paving-tile',1.1),color:new THREE.Color(1.24,1.21,1.14),polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}))),
        cobble:overSnow(lambert({map:tex('city/cobble.jpg'),...relief('cobble',1.5),color:0xd0c8bc,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})),
        // The same offset as the paving beside it: without it the slabs, a couple of centimetres
        // lower, won over the kerb at a distance, and the kerb flickered.
        curb:overSnow(streetWear('kerb',lambert({map:tex('city/concrete.webp'),...relief('concrete',.8),color:0xf2eee6,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}))),
        verge:overSnow(streetWear('verge',lambert({map:tex('models/ground-dirt.webp'),color:new THREE.Color(1.75,1.6,1.4),polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))),
        concrete:lambert({map:tex('city/concrete.webp'),...relief('concrete',1),color:0xf4f0e8}),
        stone:lambert({map:tex('decor/castle_brick_02_white.jpg'),...relief('castle_brick_02_white'),color:0xcfc6b8,side:THREE.DoubleSide}),
        iron:lambert({color:0x2e3a36}),
        wood:lambert({map:tex('furniture/tex/oak_veneer_01_Diffuse.jpg'),color:0xb08560}),
        glass:new THREE.MeshPhongMaterial({color:0x4b5f68,specular:0xb4c8d2,shininess:110,envMap:sky,reflectivity:.55}),
        roof:lambert({map:tex('city/relief/tarred_gravel.webp'),...relief('tarred_gravel',1.2),color:0xd6d6d6}),
        bulb:new THREE.MeshBasicMaterial({color:0xfff0c4}),
        bin:lambert({color:0x355a45}),
        // White plastic windows and sills, as on most Ukrainian houses; a grey stone plinth.
        pvc:lambert({color:0xf1f1ec}),
        window:new THREE.MeshPhongMaterial({color:0xffffff,specular:0x7d8a94,shininess:120,envMap:sky,reflectivity:.22,side:THREE.DoubleSide}),
        plinth:lambert({map:tex('city/concrete.webp'),...relief('concrete',1.2),color:0xc9c4ba}),
    };
    const dirtMat=lambert({map:tex('models/ground-dirt.webp'),color:0xf2e6d0,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    // Distance to the verge and to the centreline travel with the road mesh.
    // The texture stays in world space where two runs meet or turn into a square.
    const roadClock={value:0},roadSections=[];
    const wakes=Array.from({length:4},()=>new THREE.Vector4(0,0,-1,0));
    let nextWake=0;
    function roadSplash(x,z,speed,mud){
        if(mud<.1||Math.abs(speed)<.25)return;
        for(const w of wakes)if(roadClock.value-w.z<.24&&(x-w.x)**2+(z-w.y)**2<.64)return;
        wakes[nextWake].set(x,z,roadClock.value,Math.min(1,mud*Math.abs(speed)));
        nextWake=(nextWake+1)%wakes.length;
    }
    const followRuts=roadTerrainUpdater(earth,roadSections,ground);
    dirtMat.onBeforeCompile=shader=>{
        shader.uniforms.roadClock=roadClock;
        shader.uniforms.roadWakes={value:wakes};
        shader.uniforms.roadSky={value:sky};
        shader.vertexShader='attribute vec4 roadProfile; varying vec4 roadAcross;\n'+shader.vertexShader.replace(
            '#include <begin_vertex>','#include <begin_vertex>\nroadAcross=roadProfile;');
        shader.fragmentShader='uniform float roadClock; uniform vec4 roadWakes[4]; uniform samplerCube roadSky; varying vec4 roadAcross;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
            #include <map_fragment>
            vec3 dust=texture2D(map,vMapUv.yx*.34+.13).rgb;
            float grit=dot(diffuseColor.rgb,vec3(.37,.52,.11));
            float dustMix=clamp(dot(dust,vec3(1.2,1.8,.4)),0.,1.);
            float verge=roadAcross.x+clamp((grit-.09)*.7+(dustMix-.35)*.32,-.2,.2);
            if(verge<.014)discard;
            vec2 roadPoint=vMapUv*3.;
            float variation=sin(roadPoint.x*2.71+roadPoint.y*.8)+sin(roadPoint.y*3.23-roadPoint.x*1.55);
            float warp=(dustMix-.42)*.18+.045*variation;
            float rut=abs(abs(roadAcross.y+warp)-.74);
            float tracks=1.-smoothstep(.09,.38,rut);
            float shoulder=1.-smoothstep(.03,.54,verge);
            float churn=smoothstep(.003,.11,roadAcross.w);
            float saturation=roadAcross.z*(.86+.14*tracks)*(1.-shoulder);
            // Broad hollows fill first. Break up their muddy rim with the same
            // grit as the road, while leaving the centre of the pool connected.
            float basin=roadAcross.z*(.85+.15*tracks+.14*churn)
                +.091*variation+.115*(dustMix-.4)+.061*(grit-.14);
            float fill=smoothstep(.50,.77,saturation)*(1.-shoulder);
            float waterFilm=smoothstep(.761,.803,basin)*fill;
            float poolRim=smoothstep(.65,.76,basin)*fill;
            vec3 packedSoil=diffuseColor.rgb*.71+vec3(.112,.077,.046)*(.68+dustMix*.65);
            float trackRim=1.-smoothstep(.025,.115,abs(rut-.34));
            packedSoil*=1.-.20*tracks+.11*trackRim-.22*churn;
            vec3 wetClay=vec3(.078,.046,.025)*(.56+grit*2.5+dustMix*.54);
            packedSoil=mix(packedSoil,wetClay,smoothstep(.21,.88,saturation+.12*churn));
            packedSoil*=1.-.27*poolRim;
            vec3 moss=vec3(.136,.202,.048)*(.58+grit*2.1+dustMix*.64);
            // Existing grain and low-frequency dust break up gravel and
            // grass between the lanes, without a new texture or draw call.
            float chipped=smoothstep(.17,.28,grit+.041*variation);
            float aggregate=smoothstep(.23,.63,dustMix)*chipped*(1.-tracks*.63);
            packedSoil=mix(packedSoil,vec3(.32,.28,.22),aggregate*.51*(1.-saturation));
            float median=1.-smoothstep(.06,.41,abs(roadAcross.y+warp*.64));
            float growth=median*smoothstep(.22,.55,dustMix+.09*variation)*(1.-churn)*(1.-saturation);
            diffuseColor.rgb=mix(packedSoil,moss,max(shoulder*.84,growth*.87));
        `).replace('#include <opaque_fragment>',`
            if(waterFilm>.001){
                vec3 eye=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
                float breeze=sin(dot(roadPoint,vec2(5.,19.))+roadClock*1.7+variation);
                vec2 waves=vec2(breeze,sin(dot(roadPoint,vec2(-12.,27.))-roadClock*2.2+variation))*.014;
                float crest=0.;
                for(int i=0;i<4;i++){
                    vec4 wake=roadWakes[i];
                    float age=roadClock-wake.z;
                    if(age>=0.&&age<.94){
                        vec2 delta=roadPoint-wake.xy;
                        float distanceToWake=length(delta);
                        float ring=distanceToWake-age*1.35;
                        float envelope=wake.w*(1.-age)*exp(-24.*ring*ring);
                        waves+=delta/max(distanceToWake,.02)*(.18*envelope*sin(39.*ring));
                        crest+=envelope*(1.-smoothstep(.012,.05,abs(ring)));
                    }
                }
                vec3 surface=normalize(vec3(waves.x,1.,waves.y));
                float glint=pow(1.-clamp(dot(eye,surface),0.,1.),3.);
                vec3 reflected=reflect(-eye,surface);
                vec3 sky=textureCube(roadSky,vec3(-reflected.x,abs(reflected.y),reflected.z)).rgb;
                sky=mix(vec3(.25,.34,.39),sky,.64);
                float depth=smoothstep(.76,.99,basin);
                vec3 pool=mix(outgoingLight,vec3(.064,.054,.034),depth*.65);
                pool=mix(pool,sky,.075+.17*depth+.53*glint);
                outgoingLight=mix(outgoingLight,pool+vec3(.21,.23,.20)*crest,waterFilm);
            }
            #include <opaque_fragment>
        `);
    };
    light?.applyTerrain(dirtMat);mergeShader(dirtMat,'world');overSnow(dirtMat);
    const plankMat=lambert({map:tex('furniture/tex/rough_pine_door_Diffuse.jpg'),color:0xb79b78});
    globalThis.WorldWeather?.patchSurface?.(mat.roof);mergeShader(mat.roof,'world');
    const shared=new Set(Object.values(mat).concat(dirtMat,plankMat));
    // Один общий материал бокового бордюра на все площадки: их куски склеиваются в одну отрисовку.
    let curbWallMat=null;
    function kerbWall(){
        if(!curbWallMat){curbWallMat=overSnow(streetWear('kerb',mat.curb.clone()));curbWallMat.side=THREE.DoubleSide;shared.add(curbWallMat);}
        return curbWallMat;
    }
    // Обочина: полоса земли между камнем или асфальтом и травой.
    const VERGE=.42,VERGE_LIFT=.028;
    const details=createCityDetails(THREE,{shared,mobile,sky});
    // Repeat a texture by real size: UVs of each box face scaled to metres/size.
    function boxGeo(w,h,d,size){
        const g=new THREE.BoxGeometry(w,h,d);
        if(size){
            const uv=g.attributes.uv,dims=[[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]];
            for(let f=0;f<6;f++)for(let k=0;k<4;k++){const i=f*4+k;uv.setXY(i,uv.getX(i)*dims[f][0]/size,uv.getY(i)*dims[f][1]/size);}
        }
        return g;
    }
    // Many small parts with one material become one geometry (one draw call).
    function merger(){
        const parts=[];
        return {
            add(geo,x=0,y=0,z=0,ry=0,rx=0,rz=0){
                const m=new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz,'YXZ')),new THREE.Vector3(1,1,1));
                const g=geo.clone().applyMatrix4(m);parts.push(g);return this;
            },
            box(w,h,d,x,y,z,ry=0,size=0){return this.add(boxGeo(w,h,d,size),x,y,z,ry);},
            geometry(){
                if(!parts.length)return null;
                const geo=cityGeometry(THREE,parts);
                for(const g of parts)g.dispose();
                return geo;
            },
            mesh(material,parent=root){
                const geo=this.geometry();if(!geo)return null;
                const mesh=new THREE.Mesh(geo,material);mesh.matrixAutoUpdate=false;parent.add(mesh);return mesh;
            }
        };
    }
    const L=P.level;
    const surface=(x,z)=>ground(x,z)+P.lift(x,z);

    // ---------- road ribbons (draped on the ground, over the deck on a bridge) ----------
    // worldUV: the texture is laid by world position, so two roads that meet join without a seam.
    // The ribbon has a row of vertices every ~0.6 m across and every ~0.5 m along, each on the
    // ground: with only two edges a wide road hung over bumps and the grass showed through it.
    // While the dirt roads are built: how far to sink a dirt vertex that lies under asphalt,
    // paving or the road it branches off, so the dirt never shows on top of them.
    let dirtTuck=null;
    const S=P.street;
    const baseRoad=P.samples.filter(p=>p.x<=S.x0+.01);
    // How far each vertex of asphalt is from the nearest kerb line, +10 (city-streets.js draws
    // the wheel tracks and the silt with it). Joined roads count as one surface.
    function roadEdges(g){
        if(!streets)return;
        const p=g.attributes.position,out=new Float32Array(p.count);
        const gap=streets.roadIndex(P.live.roads),yards=P.live.areas.filter(a=>a.item.k==='asphalt');
        for(let i=0;i<p.count;i++){
            const x=p.getX(i),z=p.getZ(i);let e=0;
            const box=b=>x>b[0]&&x<b[1]&&z>b[2]&&z<b[3];
            e=Math.max(e,-gap.asphalt(x,z));
            if(x<S.x0+S.half)e=Math.max(e,S.half-P.lineGap(baseRoad,x,z));
            for(const {item:a,box:b} of yards)if(box(b)){
                const [u,v]=P.rot(x-a.x,z-a.z,-(a.r||0));
                e=Math.max(e,Math.min(a.w/2-Math.abs(u),a.d/2-Math.abs(v)));
            }
            for(const c of P.live.corners)if(box(c.box)){const q=c.parts(x,z);if(q)e=Math.max(e,CityStreets.WALK-q.edge);}
            out[i]=10+e;
        }
        g.setAttribute('roadEdge',new THREE.BufferAttribute(out,1));
    }
    function ribbon(points,half,lift,material,uScale,vScale,from=-half,to=half,parent=root,worldUV=false){
        const dense=[];
        for(let i=0;i<points.length;i++){
            const p=points[i],q=points[i+1];dense.push(p);
            if(!q)break;
            const n=Math.floor(Math.hypot(q.x-p.x,q.z-p.z)/.5);
            for(let k=1;k<n;k++)dense.push({x:p.x+(q.x-p.x)*k/n,z:p.z+(q.z-p.z)*k/n,pool:(p.pool||0)+((q.pool||0)-(p.pool||0))*k/n});
        }
        points=dense;
        const across=Math.max(1,Math.ceil((to-from)/.6)),row=across+1;
        const pos=[],uv=[],idx=[],profile=[];let run=0;
        for(let i=0;i<points.length;i++){
            const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
            let tx=b.x-a.x,tz=b.z-a.z;const tl=Math.hypot(tx,tz)||1;tx/=tl;tz/=tl;
            if(i)run+=Math.hypot(points[i].x-points[i-1].x,points[i].z-points[i-1].z);
            for(let c=0;c<=across;c++){
                const s=from+(to-from)*c/across,x=points[i].x-tz*s,z=points[i].z+tx*s;
                pos.push(x,ground(x,z)+lift-(material===dirtMat&&dirtTuck?dirtTuck(x,z):0),z);
                if(material===dirtMat)profile.push(Math.min(s-from,to-s),s,roadPoolStrength(x,z,points[i].pool),earth?.rutAt(x,z)||0);
                if(worldUV)uv.push(x/uScale,z/uScale);else uv.push((s-from)/uScale,run/vScale);
            }
            if(i)for(let c=0;c<across;c++){const k=i*row+c,p=k-row;idx.push(p,p+1,k,p+1,k+1,k);}
        }
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        if(material===dirtMat)g.setAttribute('roadProfile',new THREE.Float32BufferAttribute(profile,4));
        g.setIndex(idx);g.computeVertexNormals();
        if(material===dirtMat&&worldUV&&lift===.035){g.computeBoundingBox();roadSections.push(g);}
        if(material===mat.asphalt)roadEdges(g);
        const m=new THREE.Mesh(g,material);m.matrixAutoUpdate=false;m.receiveShadow=true;parent.add(m);
        if(roadSections.includes(g))m.userData.noMerge=true;   // колея меняет вершины (followRuts): не склеивать
        return m;
    }
    // A round patch on the ground (rings every ~0.6 m so it follows the bumps): a half circle
    // for a road end (arc from a0 to a1 around direction p-q), a whole one for a road's square.
    function groundFan(p,ux,uz,radius,lift,material,uScale,parent,a0,a1){
        const nx=-uz,nz=ux,rings=Math.max(1,Math.ceil(radius/.6)),n=Math.max(12,Math.ceil((a1-a0)*radius/.6));
        const pos=[p.x,ground(p.x,p.z)+lift,p.z],uv=[p.x/uScale,p.z/uScale],idx=[];
        const profile=[radius,0,0,0];
        for(let r=1;r<=rings;r++)for(let k=0;k<=n;k++){
            const a=a0+(a1-a0)*k/n,c=Math.cos(a),s=Math.sin(a),R=radius*r/rings;
            const x=p.x+(nx*c+ux*s)*R,z=p.z+(nz*c+uz*s)*R;
            pos.push(x,ground(x,z)+lift-(material===dirtMat&&dirtTuck?dirtTuck(x,z):0),z);uv.push(x/uScale,z/uScale);
            if(material===dirtMat)profile.push(radius-R,0,0,0);
        }
        const at=(r,k)=>r?1+(r-1)*(n+1)+k:0;
        for(let k=0;k<n;k++)idx.push(0,at(1,k+1),at(1,k));
        for(let r=1;r<rings;r++)for(let k=0;k<n;k++)idx.push(at(r,k),at(r,k+1),at(r+1,k),at(r,k+1),at(r+1,k+1),at(r+1,k));
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        if(material===dirtMat)g.setAttribute('roadProfile',new THREE.Float32BufferAttribute(profile,4));
        g.setIndex(idx);g.computeVertexNormals();
        // Wind the fan to face up whichever way the road runs.
        if(g.attributes.normal.getY(0)<0){
            for(let i=0;i<idx.length;i+=3)[idx[i+1],idx[i+2]]=[idx[i+2],idx[i+1]];
            g.setIndex(idx);g.computeVertexNormals();
        }
        if(material===mat.asphalt)roadEdges(g);
        const m=new THREE.Mesh(g,material);m.matrixAutoUpdate=false;m.receiveShadow=true;parent.add(m);
        if(roadSections.includes(g))m.userData.noMerge=true;   // колея меняет вершины (followRuts): не склеивать
        return m;
    }
    // Paving that meets paving: signed gap to the edge of each neighbour (below zero inside it).
    function pavingNear(o){
        const index=streets?.roadIndex(P.live.roads);
        const own=[...P.live.roads,...P.live.areas].find(q=>q.item.id===o.id),out=[];
        if(!own)return out;
        const touch=b=>b[0]<=own.box[1]&&b[1]>=own.box[0]&&b[2]<=own.box[3]&&b[3]>=own.box[2];
        for(const q of P.live.roads)if(q.item.id!==o.id&&['asphalt','lane','path'].includes(q.kind)&&touch(q.box))
            out.push({kind:q.kind,item:q.item,box:q.box,gap:index?(x,z)=>index.gap(q,x,z):(x,z)=>P.lineGap(q.samples,x,z)-q.half});
        for(const {item:a,box} of P.live.areas)if(a.id!==o.id&&touch(box))
            out.push({kind:'area',item:a,box,gap:(x,z)=>{const [u,v]=P.rot(x-a.x,z-a.z,-(a.r||0));return Math.max(Math.abs(u)-a.w/2,Math.abs(v)-a.d/2);}});
        for(const c of P.live.corners)if(touch(c.box))out.push({kind:'corner',item:{id:'corner',x:c.x,z:c.z},box:c.box,gap:(x,z)=>c.gap(x,z)});
        return out;
    }
    // Cut away the part of a paving mesh that lies on its neighbours, so nothing is laid twice.
    function trimPaving(mesh,near){
        // Neighbours that don't reach this mesh change nothing: most of them, checked by its points alone.
        const pts=mesh.geometry.attributes.position;
        near=near.filter(q=>{
            const b=q.box;
            for(let i=0;i<pts.count;i++){
                const x=pts.getX(i),z=pts.getZ(i);
                if((!b||x>=b[0]&&x<=b[1]&&z>=b[2]&&z<=b[3])&&q.gap(x,z)<0)return true;
            }
            return false;
        });
        if(!near.length)return;
        const old=mesh.geometry,flat=old.index?old.toNonIndexed():old,names=Object.keys(flat.attributes);
        const size=names.map(n=>flat.attributes[n].itemSize),out=names.map(()=>[]);
        const vertex=i=>names.map((n,k)=>Array.from(flat.attributes[n].array.subarray(i*size[k],(i+1)*size[k])));
        let tris=[];
        for(let i=0;i<flat.attributes.position.count;i+=3)tris.push([vertex(i),vertex(i+1),vertex(i+2)]);
        const at=names.indexOf('position');
        for(const q of near){
            const next=[];
            const b=q.box,far=(t,k,lo,hi)=>t[0][at][k]<lo&&t[1][at][k]<lo&&t[2][at][k]<lo||t[0][at][k]>hi&&t[1][at][k]>hi&&t[2][at][k]>hi;
            for(const t of tris){
                if(b&&(far(t,0,b[0],b[1])||far(t,2,b[2],b[3]))){next.push(t);continue;}
                const d=t.map(v=>q.gap(v[at][0],v[at][2]));
                if(d.every(v=>v>=0)){next.push(t);continue;}
                const poly=[];
                for(let i=0;i<3;i++){
                    const j=(i+1)%3,a=t[i],b=t[j];
                    if(d[i]>=0)poly.push(a);
                    if(d[i]>=0!==d[j]>=0){const f=d[i]/(d[i]-d[j]);poly.push(a.map((l,k)=>l.map((v,m)=>v+(b[k][m]-v)*f)));}
                }
                for(let i=2;i<poly.length;i++)next.push([poly[0],poly[i-1],poly[i]]);
            }
            tris=next;
        }
        for(const t of tris)for(const v of t)v.forEach((l,k)=>out[k].push(...l));
        const g=new THREE.BufferGeometry();
        names.forEach((n,k)=>g.setAttribute(n,new THREE.Float32BufferAttribute(out[k],size[k])));
        mesh.geometry=g;old.dispose();
        if(!tris.length)mesh.visible=false;
    }
    // A rounded end: the road never stops with a square cut where another road begins.
    function roundEnd(p,q,half,lift,material,uScale,parent){
        const dx=p.x-q.x,dz=p.z-q.z,l=Math.hypot(dx,dz)||1;
        return groundFan(p,dx/l,dz/l,half,lift,material,uScale,parent,0,Math.PI);
    }
    // Paint on asphalt, but not where another road crosses or joins it.
    function markings(points,half,parent,others,edges=true){
        const marks=merger();let run=0;
        const zebras=P.layout.items.filter(o=>o.t==='crossing');
        const crossing=(x,z)=>others.some(o=>o.gap(x,z)<o.half+.6)||zebras.some(o=>Math.hypot(o.x-x,o.z-z)<2.6);
        for(let i=1;i<points.length;i++){
            const a=points[i-1],b=points[i],l=Math.hypot(b.x-a.x,b.z-a.z),ang=Math.atan2(b.x-a.x,b.z-a.z);
            const mx=(a.x+b.x)/2,mz=(a.z+b.z)/2,nx=Math.cos(ang),nz=-Math.sin(ang);
            run+=l;if(crossing(mx,mz))continue;
            if(Math.floor(run/3)%2===0)marks.box(.14,.004,l+.02,mx,ground(mx,mz)+.078,mz,ang);
            if(edges)for(const s of [-1,1]){const ex=mx+nx*s*(half-.3),ez=mz+nz*s*(half-.3);if(!crossing(ex,ez))marks.box(.12,.004,l+.02,ex,ground(ex,ez)+.078,ez,ang);}
        }
        return marks.mesh(mat.paint,parent);
    }
    // The asphalt road from the plot over the bridge up to the town gate (always there).
    {
        const g=new THREE.Group();g.name='home-road';lanes.add(g);
        ribbon(baseRoad,S.half,.055,mat.asphalt,7,7,-S.half,S.half,g,true);
        roundEnd(baseRoad[0],baseRoad[1],S.half,.055,mat.asphalt,7,g);
        roundEnd(baseRoad[baseRoad.length-1],baseRoad[baseRoad.length-2],S.half,.055,mat.asphalt,7,g);
        const trimmed=baseRoad.filter((p,i)=>i>2&&i<baseRoad.length-2);
        markings(trimmed,S.half,g,[]);
    }

    // ---------- buildings ----------
    // The name sign over the door. picture: a WalkSigns picture kind (or true for the red cross):
    // a big picture on a light square at the left, so a child finds the shop without reading.
    function shopfrontSign(text,color,picture){
        const kind=picture===true?'hospital':picture||'',hex='#'+color.toString(16).padStart(6,'0');
        const c=document.createElement('canvas');c.width=512;c.height=96;const g=c.getContext('2d');
        g.fillStyle=hex;g.fillRect(0,0,512,96);
        // A lit acrylic box: brighter in the middle, a thin aluminium edge.
        const lit=g.createLinearGradient(0,0,0,96);lit.addColorStop(0,'#ffffff14');lit.addColorStop(.45,'#ffffff30');lit.addColorStop(1,'#00000030');
        g.fillStyle=lit;g.fillRect(0,0,512,96);g.strokeStyle='#c9cdd0';g.lineWidth=4;g.strokeRect(2,2,508,92);
        let left=32,width=448;
        if(kind&&globalThis.WalkSigns?.picture){
            g.fillStyle='#ffffff';g.beginPath();g.roundRect?g.roundRect(14,10,76,76,8):g.rect(14,10,76,76);g.fill();
            WalkSigns.picture(g,kind,20,16,64,hex);
            left=100;width=388;
        }
        g.fillStyle='#ffffff';g.font='800 52px Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';
        const size=Math.max(18,Math.min(52,Math.floor(52*width/Math.max(1,g.measureText(text).width))));
        g.font='800 '+size+'px Arial,sans-serif';
        g.fillText(text,left+width/2,51,width);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
    }
    // A round blade sign that sticks out of the wall: the same picture, seen from along the street.
    const bladeFaces=new Map();
    function bladeFace(kind,color){
        const key=kind+color;
        if(bladeFaces.has(key))return bladeFaces.get(key);
        const hex='#'+color.toString(16).padStart(6,'0');
        const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
        g.fillStyle=hex;g.beginPath();g.arc(128,128,127,0,Math.PI*2);g.fill();
        g.fillStyle='#ffffff';g.beginPath();g.arc(128,128,112,0,Math.PI*2);g.fill();
        WalkSigns.picture(g,kind,58,58,140,hex);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
        const m=lambert({map:t});shared.add(m);bladeFaces.set(key,m);return m;
    }
    const bladeDisc=new THREE.CircleGeometry(.52,32),bladeRim=new THREE.CylinderGeometry(.53,.53,.05,32,1,true);
    bladeRim.rotateZ(Math.PI/2);
    function bladeSign(kind,color,x,y,z,parent){
        const g=new THREE.Group();g.position.set(x,y,z);g.name='blade-sign';
        const face=bladeFace(kind,color);
        for(const s of [-1,1]){const d=new THREE.Mesh(bladeDisc,face);d.rotation.y=s*Math.PI/2;d.position.x=s*.026;g.add(d);}
        const rim=new THREE.Mesh(bladeRim,mat.iron);g.add(rim);
        const arm=new THREE.Mesh(new THREE.BoxGeometry(.05,.05,.62),mat.iron);arm.position.set(0,.57,-.24);g.add(arm);
        g.userData.picture=kind;parent.add(g);return g;
    }
    function awningTexture(a,b){
        const c=document.createElement('canvas');c.width=128;c.height=16;const g=c.getContext('2d');
        for(let i=0;i<8;i++){g.fillStyle=i%2?b:a;g.fillRect(i*16,0,16,16);}
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
    }
    let shutterTex=null;
    function shutterTexture(){
        // A red sectional garage gate: panels, a row of small windows, a handle.
        if(shutterTex)return shutterTex;
        const c=document.createElement('canvas');c.width=256;c.height=256;const g=c.getContext('2d');
        g.fillStyle='#a8231c';g.fillRect(0,0,256,256);
        for(let i=0;i<6;i++){const y=i*256/6;const v=g.createLinearGradient(0,y,0,y+256/6);v.addColorStop(0,'#c0372c');v.addColorStop(.85,'#9b2018');v.addColorStop(1,'#6e140f');g.fillStyle=v;g.fillRect(0,y,256,256/6);}
        g.fillStyle='#2b3a42';for(let k=0;k<5;k++)g.fillRect(14+k*48,52,36,22);
        g.fillStyle='#d8d8d8';g.fillRect(118,214,20,6);
        shutterTex=new THREE.CanvasTexture(c);shutterTex.colorSpace=THREE.SRGBColorSpace;shutterTex.anisotropy=4;return shutterTex;
    }
    // What one sees through a window: a dim room and what people hang there (tulle, curtains,
    // blinds, a lamp on). 8 pictures in one canvas; every window takes one of them at random.
    let windowTex=null;
    function windowAtlas(){
        if(windowTex)return windowTex;
        const W=128,H=128,c=document.createElement('canvas');c.width=W*4;c.height=H*2;const g=c.getContext('2d');
        const rnd=seeded('windows');
        const drapes=['#94685c','#79816a','#8a7a66','#667a88','#a08c66','#847182','#8b8f92','#ab957f'];
        for(let k=0;k<8;k++){
            const x0=(k%4)*W,y0=Math.floor(k/4)*H,lit=k===4||k===7;
            // The room: darker at the top, a lighter back wall, the floor's line.
            const room=g.createLinearGradient(0,y0,0,y0+H);
            room.addColorStop(0,lit?'#6d5a3e':'#1d2326');room.addColorStop(.6,lit?'#b89768':'#3a3f41');room.addColorStop(1,lit?'#7c6446':'#26292a');
            g.fillStyle=room;g.fillRect(x0,y0,W,H);
            g.fillStyle=lit?'rgba(255,236,190,.35)':'rgba(120,120,110,.18)';g.fillRect(x0+W*(.15+rnd()*.3),y0+H*.35,W*(.25+rnd()*.2),H*.4);
            if(lit){const r=g.createRadialGradient(x0+W*.5,y0+H*.22,2,x0+W*.5,y0+H*.22,W*.6);r.addColorStop(0,'rgba(255,240,200,.9)');r.addColorStop(1,'rgba(255,240,200,0)');g.fillStyle=r;g.fillRect(x0,y0,W,H);}
            if(k===3){for(let y=0;y<H*.75;y+=6){g.fillStyle='rgba(215,215,205,.92)';g.fillRect(x0,y0+y,W,4);}}
            else if(k===6){g.fillStyle='#d8c9a8';g.fillRect(x0,y0,W,H*.45);g.fillStyle='#b9a98a';g.fillRect(x0,y0+H*.45-3,W,3);}
            else if(k!==0&&k!==5){
                // Tulle: white, half see-through, in soft vertical folds.
                for(let x=0;x<W;x+=4){g.fillStyle=`rgba(240,240,234,${.3+.14*Math.sin(x*.4+k)})`;g.fillRect(x0+x,y0,4,H);}
            }
            if(k===2||k===4||k===7||k===1&&rnd()<.5){
                const d=drapes[Math.floor(rnd()*drapes.length)],cw=W*(.16+rnd()*.08);
                for(const side of [0,1]){const x=side?x0+W-cw:x0;
                    const f=g.createLinearGradient(x,0,x+cw,0);f.addColorStop(0,d);f.addColorStop(.5,'#00000033');f.addColorStop(1,d);
                    g.fillStyle=d;g.fillRect(x,y0,cw,H);g.fillStyle=f;g.globalAlpha=.4;g.fillRect(x,y0,cw,H);g.globalAlpha=1;}
            }
            if(k===5){g.fillStyle='#2e4a2a';for(let i=0;i<7;i++){g.beginPath();g.ellipse(x0+W*.7+Math.cos(i)*12,y0+H*.78-i*3,9,5,i,0,7);g.fill();}g.fillStyle='#8a4a2c';g.fillRect(x0+W*.62,y0+H*.82,W*.17,H*.18);}
            // The sky's light on the glass, brighter at the top.
            const sky=g.createLinearGradient(x0,y0,x0+W*.6,y0+H);sky.addColorStop(0,'rgba(200,215,230,.32)');sky.addColorStop(.5,'rgba(200,215,230,.08)');sky.addColorStop(1,'rgba(200,215,230,.02)');
            g.fillStyle=sky;g.fillRect(x0,y0,W,H);
        }
        windowTex=new THREE.CanvasTexture(c);windowTex.colorSpace=THREE.SRGBColorSpace;windowTex.anisotropy=4;
        // Вечерняя картинка: та же комната поверх сияния лампы. Где свет горит, решает window-life.js.
        const n=document.createElement('canvas');n.width=c.width;n.height=c.height;const q=n.getContext('2d');
        q.fillStyle='#000';q.fillRect(0,0,n.width,n.height);
        for(let k=0;k<8;k++){
            const x=(k%4)*W,y=Math.floor(k/4)*H,r=q.createRadialGradient(x+W*.5,y+H*.3,4,x+W*.5,y+H*.3,W*.85);
            r.addColorStop(0,'#ffdf9e');r.addColorStop(.5,'#e8a657');r.addColorStop(1,'#8a5526');
            q.fillStyle=r;q.fillRect(x,y,W,H);
            q.globalAlpha=.38;q.drawImage(c,x,y,W,H,x,y,W,H);q.globalAlpha=1;
        }
        const night=new THREE.CanvasTexture(n);night.colorSpace=THREE.SRGBColorSpace;
        Object.assign(mat.window,{emissiveMap:night,emissiveIntensity:windowLight});mat.window.emissive.setHex(0xffffff);
        return windowTex;
    }
    // Кто в какой комнате и где горит свет (window-life.js).
    const windowLife=WindowLife.create(THREE,{items:()=>P.layout.items,tenant:key=>!!earth?.family?.properties?.[key]?.letOut,
        clock:()=>TownBrain.now(),sample:(id,t)=>TownBrain.sample(id,t)});
    windowLife.apply(mat.window);shared.add(windowLife.glow);
    // Свет в окнах: 0 днём, 1 ночью.
    let windowLight=0;
    function lightWindows(k){if(Math.abs(k-windowLight)<.01&&k!==0&&k!==1)return;windowLight=k;if(mat.window.emissiveMap)mat.window.emissiveIntensity=k>0?.4+.55*k:0;}
    // One pane facing +z, taking a random picture of the atlas.
    function windowPane(w,h,rnd,where=null){
        if(!mat.window.map){mat.window.map=windowAtlas();mat.window.needsUpdate=true;}
        const geo=new THREE.PlaneGeometry(w,h),uv=geo.attributes.uv,k=Math.floor(rnd()*8),u0=(k%4)/4,v0=k<4?.5:0;
        for(let i=0;i<uv.count;i++)uv.setXY(i,u0+.004+uv.getX(i)*(.25-.008),v0+.004+uv.getY(i)*(.5-.008));
        return windowLife.mark(geo,w,h,where);
    }
    let hallTex=null;
    function hallTexture(){
        if(hallTex)return hallTex;
        const c=document.createElement('canvas');c.width=64;c.height=128;const g=c.getContext('2d');
        const v=g.createLinearGradient(0,0,0,128);v.addColorStop(0,'#6b4a2c');v.addColorStop(.55,'#e8c58c');v.addColorStop(.72,'#b98d58');v.addColorStop(1,'#5a3f27');
        g.fillStyle=v;g.fillRect(0,0,64,128);
        const r=g.createRadialGradient(32,40,2,32,40,40);r.addColorStop(0,'#fff3d0cc');r.addColorStop(1,'#fff3d000');g.fillStyle=r;g.fillRect(0,0,64,128);
        hallTex=new THREE.CanvasTexture(c);hallTex.colorSpace=THREE.SRGBColorSpace;return hallTex;
    }
    const doors=[];
    const doorGlass=new THREE.MeshPhongMaterial({color:0x5d7a86,specular:0xb8d0da,shininess:90,transparent:true,opacity:.55});
    const handleMat=lambert({color:0x9a9a9a}),steelDoor=lambert({color:0x5a3c30});shared.add(doorGlass).add(handleMat).add(steelDoor);
    // Where a house stands: on the lowest corner, so it never floats above a slope.
    function baseOf(o,w,d){
        let y=ground(o.x,o.z);
        for(const [x,z] of [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>{const [dx,dz]=P.rot(a*w/2,b*d/2,o.r);return [o.x+dx,o.z+dz];}))y=Math.min(y,ground(x,z));
        return y;
    }
    // Roof cover of the small private houses: profiled metal sheet or grey wavy sheets,
    // Poly Haven photos (the same ones as the players' roofs, walk/roof/).
    const roofCovers=new Map(),roofPictures=new Map();
    function roofCover(name,size,tint=0xffffff){
        const key=name+tint;
        if(!roofCovers.has(key)){
            const load=(file,srgb)=>{
                const id=name+file;if(roofPictures.has(id))return roofPictures.get(id);
                const t=loader.load('roof/'+name+'_'+file+'.jpg');t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1/size,1/size);t.anisotropy=8;if(srgb)t.colorSpace=THREE.SRGBColorSpace;roofPictures.set(id,t);return t;};
            const m=lambert({map:load('diff',true),...(mobile?{}:{normalMap:load('nor_gl')}),color:tint,side:THREE.DoubleSide});
            globalThis.WorldWeather?.patchSurface?.(m);mergeShader(m,'world');
            shared.add(m);roofCovers.set(key,m);
        }
        return roofCovers.get(key);
    }
    // One mesh of flat faces with UVs in metres: u along the first edge, v up the slope.
    function sheet(faces){
        const pos=[],uv=[],idx=[],A=new THREE.Vector3(),B=new THREE.Vector3(),P=new THREE.Vector3(),E=new THREE.Vector3(),N=new THREE.Vector3(),U=new THREE.Vector3();
        for(const f of faces){
            A.fromArray(f[0]);B.fromArray(f[1]);E.subVectors(B,A).normalize();
            N.subVectors(B,A).cross(P.fromArray(f[2]).sub(A)).normalize();U.crossVectors(N,E);
            const base=pos.length/3;
            for(const v of f){P.fromArray(v).sub(A);pos.push(...v);uv.push(P.dot(E),P.dot(U));}
            idx.push(base,base+1,base+2);if(f.length===4)idx.push(base,base+2,base+3);
        }
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        g.setIndex(idx);g.computeVertexNormals();return g;
    }
    const seeded=id=>{let h=2166136261;for(const c of String(id))h=Math.imul(h^c.charCodeAt(0),16777619);return ()=>((h=Math.imul(h^h>>>15,2246822507)+1013904223>>>0)/4294967296);};
    // What stands on a Soviet-built flat roof: brick vent stacks, the hatch, TV aerials, a dish or two.
    function roofKit(extra,w,d,top,id,flats,skip){
        const rnd=seeded(id),spot=(m=1.3)=>{
            for(let k=0;k<12;k++){const x=(rnd()-.5)*(w-2*m),z=(rnd()-.5)*(d-2*m);if(!skip||Math.abs(x-skip.x)>skip.r||Math.abs(z-skip.z)>skip.r)return [x,z];}
            return null;};
        const stacks=flats?3:w*d>110?2:1;
        for(let k=0;k<stacks;k++){const p=spot();if(!p)continue;const [x,z]=p,hh=.7+rnd()*.5;
            extra.box(0x8a5a47,x,top+hh/2,z,.64,hh,.52);extra.box(0x5f5c58,x,top+hh+.04,z,.78,.08,.66);}
        {const p=spot(1.6);if(p){extra.box(0x8d9092,p[0],top+.27,p[1],.95,.54,.95);extra.box(0x6a6f72,p[0],top+.57,p[1],1.06,.06,1.06);}}
        const masts=flats?3:1+Math.floor(rnd()*2);
        for(let k=0;k<masts;k++){const p=spot(.8);if(!p)continue;const [x,z]=p,mh=1.8+rnd()*1.2,a=rnd()*Math.PI;
            extra.can(0x5a5e60,x,top+mh/2,z,.028,mh,.028);
            for(let j=0;j<4;j++)extra.box(0x5a5e60,x,top+mh-.12-j*.22,z,1.15-j*.2,.022,.022,a);}
        const dishes=flats?2:rnd()<.5?1:0;
        for(let k=0;k<dishes;k++){const p=spot(.9);if(!p)continue;const [x,z]=p,a=rnd()*Math.PI*2;
            extra.can(0x6b6f71,x,top+.35,z,.03,.7,.03);
            extra.can(0xe4e3dd,x+Math.sin(a)*.08,top+.78,z+Math.cos(a)*.08,.36,.04,.36,a,1.1);}
    }
    // Real roofs for the shops and offices: a mesh of profiled metal, and what stands on a flat roof.
    details.roof={kit:roofKit,cover(faces,color,parent){
        const m=new THREE.Mesh(sheet(faces),roofCover('corrugated_iron',1.12,color));
        m.castShadow=m.receiveShadow=true;parent.add(m);return m;}};
    // A clump of the game's own flowers in every window box (walk.js plant templates).
    function flowerRow(parent,spots){
        const t=plantModels?.get?.('wild_flowers');if(!t||!spots.length)return;
        if(!t.geometry.boundingBox)t.geometry.computeBoundingBox();
        const box=t.geometry.boundingBox,im=new THREE.InstancedMesh(t.geometry,t.material,spots.length);
        spots.forEach(([x,y,z,sc],i)=>im.setMatrixAt(i,at(x,y-box.min.y*sc,z,i*2.4,sc)));
        im.computeBoundingSphere();im.userData.sharedGeo=true;im.receiveShadow=true;shared.add(t.material);parent.add(im);
    }
    // Plaster photos that come out as dark brown in the sun get their real light colour back.
    // The ochre plaster is a dark olive photo: more blue than red brings back the pale yellow of old Ukrainian houses.
    // Real courses are about 8 cm high: how many metres one brick picture covers.
    const wallTile=(wall,size)=>({brick_wall_001:1.25,painted_brick:1.5})[wall]||size;
    const brighten={beige_wall_001:[1.55,1.5,1.4],yellow_plaster:[2.5,2.45,3.3],white_plaster_02:[1.95,1.9,1.75],castle_brick_02_white:[1.35,1.33,1.3],
        painted_brick:[1.3,1.12,1.05]};
    brighten.brick_wall_001=[1.4,1.3,1.25];
    for(const k in brighten)brighten[k]=new THREE.Color(...brighten[k]);
    function makeBuilding(o){
        const room=cityVenuePlan(o,P);
        if(room){
            const made=venues.make(o,room),spots=[];
            for(const {x,w} of room.boxes)for(let k=0,n=Math.max(3,Math.round(w/.2));k<n;k++)spots.push([x+w*((k+.5)/n-.5)*.94,.5,o.d/2+.18+.05*Math.sin(k*4),.95+.2*Math.sin(k*7)]);
            flowerRow(made.front||made.obj,spots);
            return made;
        }
        const st=P.styles[o.s]||P.styles.house,b={...st,s:o.s,id:o.id,name:o.name||st.label,h:o.h,wall:o.wall||st.wall};
        const w=o.w,d=o.d,base=baseOf(o,w,d)+.05,big=!!st.big;
        const g=new THREE.Group();g.position.set(o.x,base,o.z);g.rotation.y=o.r;
        // In the group, the front is +z, width along x.
        const tm=merger();
        // The five-storey blocks: white silicate brick, or painted panels with dark seams.
        const block=/^(sin-flat|apt-)/.test(o.id||''),panels=block&&Number(o.id.slice(-1))%2===1;
        b.wallSize=block?panels?3:2.2:wallTile(b.wall,b.wallSize);
        const front=details.houseFront(o);
        const wallMat=weathered(lambert(block?{map:tex(panels?'city/plaster.webp':'city/silicate.webp'),...relief(panels?'plaster':'silicate',1),
            color:panels?new THREE.Color(1.12,1.04,.86):new THREE.Color(1.02,1,.94)}:
            {map:tex('decor/'+b.wall+'.jpg'),...relief(b.wall,1.4),color:brighten[b.wall]||0xffffff}),base,!!front);
        if(front)wallMat.color.multiply(new THREE.Color(front.tint));
        const walls=new THREE.Mesh(boxGeo(w,b.h,d,b.wallSize),wallMat);walls.position.y=b.h/2;walls.castShadow=walls.receiveShadow=true;g.add(walls);
        // A parapet round the flat roof, in the wall's own stone, standing on the cornice.
        const pm=merger(),pw=.25,ph=.7,py=b.h+.225+ph/2;
        const low=o.s==='house'&&Math.round(b.h/3.4)<=1&&w>4.8;
        if(!low){
        for(const s of [-1,1]){pm.box(w+.4,ph,pw,0,py,s*(d/2+.2-pw/2),0,b.wallSize);pm.box(pw,ph,d+.4-2*pw,s*(w/2+.2-pw/2),py,0,0,b.wallSize);}
        tm.box(w+.5,.08,pw+.1,0,py+ph/2+.04,d/2+.2-pw/2);tm.box(w+.5,.08,pw+.1,0,py+ph/2+.04,-(d/2+.2-pw/2));
        tm.box(pw+.1,.08,d+.4,w/2+.2-pw/2,py+ph/2+.04,0);tm.box(pw+.1,.08,d+.4,-(w/2+.2-pw/2),py+ph/2+.04,0);
        }
        {const pmesh=pm.mesh(wallMat,g);if(pmesh){pmesh.matrixAutoUpdate=true;pmesh.castShadow=true;}}
        const trim=paint(block?0xb9b5ab:low?0xd8d4ca:b.trim),gm=merger(),rm=merger(),wm={box:(w2,h2,d2,x,y,z,ry=0)=>extra.box(0xf1f1ec,x,y,z,w2,h2,d2,ry)};
        if(!low)tm.box(w+.4,.35,d+.4,0,b.h+.05,0);
        rm.box(w-.2,.2,d-.2,0,b.h+.3,0,0,3);
        const floors=Math.max(1,Math.round(b.h/3.4)),fh=b.h/floors,fz=d/2;
        const residential=o.s==='house',cottage=low;
        const extra=details.batch();
        const paneRnd=seeded(o.id||o.s);
        // У каждого стекла своя комната: этаж, стена дома, место вдоль стены.
        const paneAt=(hh,x,y,z,ry,floor=Math.max(0,Math.min(floors-1,Math.floor(y/fh))))=>({o,f:floor,x,z,low:Math.max(.5,y-hh/2-floor*fh),
            face:ry?'side':z<0?'back':'front'});
        const glassBox=(ww,hh,x,y,z,ry=0)=>{gm.add(windowPane(ww,hh,paneRnd,paneAt(hh,x,y,z,ry)),x,y,z,ry);};
        const frame=(ww,hh,x,y,z,ry=0)=>{
            const s=Math.sin(ry),c=Math.cos(ry),off=(dx,dz)=>[x+dx*c+dz*s,z-dx*s+dz*c];
            const t=.08;let p;
            if(ww<=1.3){
                wm.box(.06,hh,.085,x,y,z,ry);
                wm.box(ww,.06,.09,x,y+hh*.2,z,ry);
            }
            p=off(0,0);wm.box(ww+2*t,t,.12,p[0],y+hh/2+t/2,p[1],ry);wm.box(ww+2*t,t,.12,p[0],y-hh/2-t/2,p[1],ry);
            p=off(-ww/2-t/2,0);wm.box(t,hh,.12,p[0],y,p[1],ry);p=off(ww/2+t/2,0);wm.box(t,hh,.12,p[0],y,p[1],ry);
            // A metal sill under the window, sticking out of the wall.
            if(front&&hh<2.2){
                front.windows.push([ww,hh,x,y,z,ry]);
            }else if(hh<2.2){p=off(0,.1);wm.box(ww+.26,.045,.24,p[0],y-hh/2-t-.02,p[1],ry);}
        };
        const doorW=big?1.96:1.4,doorH=2.4;
        const shopW=(w-doorW-2.4)/2;
        if(b.garage){
            // Two wide gates for the fire engines, either side of the people's door.
            frame(doorW,doorH,0,doorH/2+.1,fz+.05);
            const gw=Math.min(4.2,(w/2-doorW/2-1.4)),gh=Math.min(4,b.h/2+.2);
            for(const s of [-1,1]){const x=s*(doorW/2+.8+gw/2);
                const gate=new THREE.Mesh(new THREE.PlaneGeometry(gw,gh),lambert({map:shutterTexture()}));gate.position.set(x,gh/2+.1,fz+.03);g.add(gate);
                tm.box(gw+.36,.28,.3,x,gh+.24,fz+.1);tm.box(.18,gh,.3,x-gw/2-.09,gh/2+.1,fz+.1);tm.box(.18,gh,.3,x+gw/2+.09,gh/2+.1,fz+.1);
                tm.box(gw,.05,.9,x,.03,fz+.45);}
        }else if((big||!b.awning)&&!b.vitrine){
            frame(doorW,doorH,0,doorH/2+.1,fz+.05);
            for(const s of [-1,1])for(let k=1;k<=Math.floor((w/2-1.6)/2.2);k++){const x=s*(front&&block?w*.31:1.2+k*2.1);glassBox(1.2,1.5,x,1.55,fz+.02);frame(1.2,1.5,x,1.55,fz+.05);}
        }else{
            frame(doorW,doorH,0,doorH/2+.1,fz+.05);
            if(shopW>.6)for(const s of [-1,1]){const x=s*(doorW/2+.5+shopW/2);glassBox(shopW,2.1,x,1.55,fz+.02);frame(shopW,2.1,x,1.55,fz+.05);}
        }
        // A stone plinth round the foot of the walls; on the front it stops at the door.
        const pl=merger(),foot=front?.18:0,plH=.58+foot,po=.07;
        pl.box(w+2*po,plH,po*2,0,plH/2-foot,-fz,0,1.6);
        for(const s of [-1,1])pl.box(po*2,plH,d+2*po,s*w/2,plH/2-foot,0,0,1.6);
        if(!b.garage){const seg=w/2+po-(doorW/2+.14);for(const s of [-1,1])pl.box(seg,plH,po*2,s*(w/2+po-seg/2),plH/2-foot,fz,0,1.6);}
        // A thin cornice between the floors, in the trim's colour.
        if((big||residential)&&!block)for(let f=1;f<floors;f++)tm.box(w+.14,.13,d+.14,0,f*fh-.12,0);
        for(let f=1;f<floors;f++){
            const y=f*fh+fh*.5,n=Math.max(2,Math.floor(w/2.4));
            for(let k=0;k<n;k++){const x=-w/2+(k+.5)*w/n;glassBox(1.1,1.4,x,y,fz+.02);frame(1.1,1.4,x,y,fz+.05);}
        }
        if(block){
            if(panels){
                // Seams between the wall panels, smeared with dark sealant.
                for(let f=1;f<floors;f++)extra.box(0x6d6a64,0,f*fh-.1,0,w+.02,.045,d+.02);
                for(const s of [-1,1]){
                    for(const x of [-w/6,w/6])extra.box(0x6d6a64,x,b.h/2,s*(d/2),.04,b.h,.02);
                    extra.box(0x6d6a64,s*w/2,b.h/2,0,.02,b.h,.04);
                }
            }
            // The entrance: concrete porch step, intercom, a lamp under the canopy.
            if(!front)extra.box(0x9a978f,0,.05,fz+.7,2.5,.14,1.35);
            extra.box(0x2d3134,doorW/2+.3,1.45,fz+(front?.035:.05),.16,.3,front?.09:.06);extra.box(0x7fb0c4,doorW/2+.3,1.52,fz+.085,.1,.08,front?.018:.01);
            extra.can(0xf3efe2,0,2.58,fz+.55,.13,front?.1:.07,.13);
            // Balcony slabs and railings share the existing facade batches.
            const rnd=seeded(o.id);
            for(let f=1;f<floors;f++){
                const y=f*fh+.1;
                for(const x of [-w/3,w/3]){
                    tm.box(2,.14,.84,x,y,fz+.39);
                    if(rnd()<.55){
                        // Glazed by the owners, each in their own way: a panel below, white frames above.
                        const panel=[0xe9e4d8,0xc9c2b2,0xdcd3c3,0xb8b9b4][Math.floor(rnd()*4)];
                        extra.box(panel,x,y+.5,fz+.8,2,.86,.06);
                        for(const side of [-1,1])extra.box(panel,x+side*.98,y+.5,fz+.4,.06,.86,.8);
                        extra.box(0xd9d9d4,x,y+fh-.16,fz+.42,2.08,.1,.9);
                        glassBox(1.96,fh-1.2,x,y+.93+(fh-1.2)/2,fz+.795);
                        for(let k=0;k<=4;k++)wm.box(.06,fh-1.2,.07,x-.96+k*.48,y+.93+(fh-1.2)/2,fz+.81);
                        for(const yy of [y+.93,y+fh-.27])wm.box(2,.07,.08,x,yy,fz+.81);
                        for(const side of [-1,1]){glassBox(.74,fh-1.2,x+side*.98,y+.93+(fh-1.2)/2,fz+.42,Math.PI/2);wm.box(.07,.07,.8,x+side*.98,y+fh-.27,fz+.42);}
                        continue;
                    }
                    tm.box(2,.08,.09,x,y+.92,fz+.79);
                    for(let k=-3;k<=3;k++)tm.box(.045,.86,.045,x+k*.31,y+.47,fz+.79);
                    for(const side of [-1,1])tm.box(.08,.08,.8,x+side*.96,y+.92,fz+.4);
                }
            }
            tm.box(2.3,.16,1.35,0,2.7,fz+.64);
        }
        for(let f=0;f<floors;f++){
            const y=f*fh+fh*.55,n=Math.max(1,Math.floor(d/3));
            for(let k=0;k<n;k++){const z=-d/2+(k+.5)*d/n;
                for(const s of [-1,1]){glassBox(1.1,1.3,s*(w/2+.02),y,z,Math.PI/2);frame(1.1,1.3,s*(w/2+.05),y,z,Math.PI/2);}
            }
            if(f>0||big||!b.awning){const n2=Math.max(2,Math.floor(w/3));for(let k=0;k<n2;k++){const x=-w/2+(k+.5)*w/n2;glassBox(1.1,1.3,x,y,-fz-.02);frame(1.1,1.3,x,y,-fz-.05);}}
        }
        const slate=o.wall==='brick_wall_001'?0x5d6466:0x6a3a32;
        if(cottage){
            const top=b.h+.02,peak=top+1.75,W=w/2+.42,D=fz+.42;
            g.userData.roof={peak,eave:.42};   // скатная крыша тоже заслоняет жителя (facades)
            const faces=[];
            for(const side of [-1,1]){
                faces.push(side>0?[[-W,top,D],[W,top,D],[W-1.5,peak,0],[-W+1.5,peak,0]]:[[W,top,-D],[-W,top,-D],[-W+1.5,peak,0],[W-1.5,peak,0]]);
                faces.push(side>0?[[W,top,D],[W,top,-D],[W-1.5,peak,0]]:[[-W,top,-D],[-W,top,D],[-W+1.5,peak,0]]);
                extra.box(0xe4e1d8,0,top-.03,side*(D-.03),W*2,.16,.05);extra.box(0xe4e1d8,side*(W-.03),top-.03,0,.05,.16,D*2);
                extra.box(0x6d6a66,0,top+.03,side*(D+.05),W*2+.1,.1,.11);
                if(side>0)extra.box(0xcfccc3,0,top-.09,0,W*2-.1,.05,D*2-.1);
                extra.box(0x3c3936,0,peak+.04,0,2*(W-1.5)+.2,.1,.22);
            }
            // Brown profiled sheet on brick houses, grey wavy sheets (like old slate) on the others.
            const cover=o.wall==='brick_wall_001'?roofCover('corrugated_iron',1.12,0xa4a7a3):roofCover('box_profile_metal_sheet',2,0x9c9690);
            const roofMesh=new THREE.Mesh(sheet(faces),cover);roofMesh.castShadow=roofMesh.receiveShadow=true;g.add(roofMesh);
            extra.box(0x904c36,w*.25,peak-.04,-.6,.55,1.55,.57);
            extra.box(0x514543,w*.25,peak+.76,-.6,.7,.15,.72);
            if(!front)extra.box(slate,0,2.74,fz+.46,2.2,.15,1.05,0,.17);
            for(const s of [-1,1]){
                const x=s*w*.31;
                glassBox(1,1.35,x,1.57,fz+.025);frame(1,1.35,x,1.57,fz+.05);
                extra.box(0x855539,x,.81,fz+.17,1.15,.2,.3);
                flowerRow(g,[-.44,-.26,-.09,.09,.26,.44].map((u,i)=>[x+u,.89,fz+.18,.72+.1*(i%3)]));
            }
        }
        if(!front)for(const side of [-1,1]){
            extra.can(0x657073,side*(w/2-.17),b.h/2,fz+.16,.058,b.h,.058);
            for(let y=.55;y<b.h;y+=2.9)extra.box(0x404544,side*(w/2-.17),y,fz+.16,.15,.065,.19);
        }
        if(residential&&!cottage){
            for(let floor=1;floor<floors;floor++){
                const x=(floor%2?1:-1)*w*.18,y=fh*(floor+.4);
                extra.box(0xd2d2c8,x,y,fz+(front?.18:.2),.81,.49,front?.38:.34);
                extra.can(0x606d71,x+.115,y,fz+.38,.185,.045,.185,0,Math.PI/2);
                for(let k=-2;k<=2;k++)extra.box(0x394344,x+.115,y+k*.058,fz+(front?.404:.41),.33,.014,.012);
            }
        }
        const shaped=b.tower||o.s==='school'||block;
        if(!cottage)roofKit(extra,w,d,b.h+.4,o.id||o.s,block,b.tower?{x:w/2-1.7,z:-d/2+1.7,r:2}:null);
        if(b.tower){
            // The tall drying tower for the hoses, at the back corner.
            const tw=2.8,th=b.h+4.2,tx=w/2-tw/2-.3,tz=-d/2+tw/2+.3;
            const tower=new THREE.Mesh(boxGeo(tw,th,tw,b.wallSize),walls.material);tower.position.set(tx,th/2,tz);g.add(tower);
            tm.box(tw+.4,.35,tw+.4,tx,th+.05,tz);rm.box(tw-.1,.2,tw-.1,tx,th+.3,tz);
            glassBox(.7,1.1,tx,th-1.2,tz+tw/2+.02);frame(.7,1.1,tx,th-1.2,tz+tw/2+.05);
        }
        if(front)front.porch(extra,(x,z)=>{
            const [dx,dz]=P.rot(x,fz+z,o.r);
            return surface(o.x+dx,o.z+dz)-base;
        });
        const ornament=extra.finish(g);
        // Do not draw all the small facade details again into the mobile shadow map.
        if(ornament&&shaped&&!mobile)ornament.castShadow=true;
        if(b.beacon){
            // A blue lamp over the door, as police stations have.
            const lamp=new THREE.Mesh(new THREE.BoxGeometry(.5,.32,.22),new THREE.MeshBasicMaterial({color:b.beacon}));
            lamp.position.set(0,doorH+1.72,fz+.16);g.add(lamp);tm.box(.62,.08,.3,0,doorH+1.54,fz+.14);
        }
        for(const [m,material] of [[tm,trim],[gm,mat.window],[rm,mat.roof],[pl,mat.plinth]]){const mesh=m.mesh(material,g);if(mesh)mesh.matrixAutoUpdate=true;}
        // The door: a warm lit hall behind it and a glass leaf that swings inwards.
        const hall=new THREE.Mesh(new THREE.PlaneGeometry(doorW,doorH),plain('hall',()=>new THREE.MeshBasicMaterial({map:hallTexture()})));
        hall.position.set(0,doorH/2+.1,fz+.015);g.add(hall);
        const hinge=new THREE.Group();hinge.position.set(-doorW/2,doorH/2+.1,fz+.04);g.add(hinge);
        let facadeLOD;
        if(front)facadeLOD=front.lod(ornament,front.leaf(hinge,doorW,doorH));
        else{
            const edge=.09;
            const pane=new THREE.Mesh(new THREE.BoxGeometry(doorW-2*edge,doorH-2*edge,.03),residential?steelDoor:doorGlass);pane.position.x=doorW/2;hinge.add(pane);
            const rails=merger();
            for(const [w2,h2,x2,y2] of [[doorW,edge,doorW/2,doorH/2-edge/2],[doorW,edge,doorW/2,-doorH/2+edge/2],[edge,doorH,edge/2,0],[edge,doorH,doorW-edge/2,0]]){
                rails.box(w2,h2,.06,x2,y2,0);
            }
            rails.mesh(residential?steelDoor:trim,hinge);
            if(residential){
                // Two stamped panels, a peephole and a lock: a plain brown slab did not look like a door.
                const b=details.batch();
                for(const y of [-.55,.55]){b.box(0x2f1f19,doorW/2,y,.018,doorW-.42,.96,.012);b.box(0x6d4b3d,doorW/2,y,.03,doorW-.5,.88,.012);}
                b.can(0xb9b4a6,doorW/2,.36,.045,.03,.02,.03,0,Math.PI/2);b.box(0xb9b4a6,doorW-.2,-.36,.04,.09,.16,.03);
                b.finish(hinge);
            }
            const handle=new THREE.Mesh(new THREE.BoxGeometry(.05,.5,.1),handleMat);handle.position.set(doorW-.2,0,.05);hinge.add(handle);
        }
        // Дверь двигается редко: склейка (static-merge.js) рисует её вместе с другими, а пока створка
        // открывается, кусок не совпадает с запомненным местом и рисуется сам.
        hinge.traverse(m=>{if(m.isMesh)m.userData.mergeStatic=true;});
        const ox=Math.sin(o.r),oz=Math.cos(o.r);
        const door={b,hinge,x:o.x+ox*fz,z:o.z+oz*fz,ox,oz,s:oz>=0?1:-1,open:0,id:o.id};
        // Name sign above the ground floor.
        if(b.sign!=null&&b.name){
            // At the fire station the sign fits between the two gates and covers neither.
            const signW=b.garage?3.05:Math.min(w-1,b.cross?6.2:4.6);
            const picture=globalThis.WalkSigns?.pictureFor?.(b.s,b.name)||(b.cross?'hospital':'');
            const sign=new THREE.Mesh(new THREE.PlaneGeometry(signW,signW*96/512),lambert({map:shopfrontSign(b.name.toUpperCase(),b.sign,picture)}));
            sign.position.set(0,big?doorH+.95:3.45,fz+.12);g.add(sign);sign.userData.picture=picture;
            if(picture)bladeSign(picture,b.sign,b.garage?w/2-1.2:Math.min(w/2-.3,signW/2+1.4),sign.position.y,fz+.62,g);
        }
        if(b.awning&&!big){
            const aw=new THREE.Mesh(boxGeo(w-.8,.06,1.6),lambert({map:awningTexture(...b.awning)}));
            aw.geometry.attributes.uv.array.forEach((v,i,a)=>{if(i%2===0)a[i]=v*(w-.8)/2;});
            aw.position.set(0,2.7,fz+.8);aw.rotation.x=.28;g.add(aw);
        }
        g.userData.cityItem=o.id;
        return {obj:g,door,facadeLOD};
    }

    // ---------- fountain ----------
    function makeFountain(o){
        const fountain=new THREE.Group();fountain.position.set(o.x,surface(o.x,o.z)-.05,o.z);fountain.rotation.y=o.r;
        details.fountain(fountain,merger,ground(o.x,o.z)+FOUNTAIN_RING.lift-fountain.position.y);
        fountain.userData.cityItem=o.id;
        return {obj:fountain};
    }

    // ---------- notice board ----------
    const BD={w:2.6,d:.5};
    let boardTex=null;
    function boardTexture(){
        if(boardTex)return boardTex;
        const boardCanvas=document.createElement('canvas');boardCanvas.width=512;boardCanvas.height=288;
        const g=boardCanvas.getContext('2d');
        g.fillStyle='#b98c5a';g.fillRect(0,0,512,288);g.fillStyle='#a27748';for(let i=0;i<40;i++)g.fillRect(Math.random()*512,Math.random()*288,3,3);
        g.fillStyle='#3d2a18';g.fillRect(0,0,512,54);
        g.fillStyle='#fff6df';g.font='700 34px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';WalkSigns.text(g,'Доска объявлений',40,256,28,476,'#fff6df');
        // На листках картинки, а не слова: доску читают и те, кто ещё не умеет читать.
        const notes=[['#fffbe8','post','#8a5a2b',-4],['#e9f6ff','hospital','#d23b3b',3],['#fff0f3','police','#2c5aa0',-2],['#f1ffe9','fire','#d9622b',5]];
        notes.forEach(([c,kind,ink,a],i)=>{
            g.save();g.translate(70+i*124,170);g.rotate(a*Math.PI/180);g.fillStyle='#0003';g.fillRect(-46,-62,100,128);
            g.fillStyle=c;g.fillRect(-50,-66,100,128);g.fillStyle='#d23b3b';g.beginPath();g.arc(0,-56,6,0,7);g.fill();
            WalkSigns.picture(g,kind,-36,-42,72,ink);
            g.fillStyle='#283a3355';for(let k=0;k<3;k++)g.fillRect(-36,38+k*9,72,3);g.restore();
        });
        boardTex=new THREE.CanvasTexture(boardCanvas);boardTex.colorSpace=THREE.SRGBColorSpace;boardTex.anisotropy=4;return boardTex;
    }
    function makeBoard(o){
        const boardG=new THREE.Group();boardG.position.set(o.x,surface(o.x,o.z)-.05,o.z);boardG.rotation.y=o.r;
        const bm=merger();
        for(const s of [-1,1])bm.box(.14,2.5,.14,s*(BD.w/2-.1),1.25,0);
        bm.box(BD.w+.3,.08,.7,0,2.6,0);bm.box(BD.w,.1,.12,0,.95,.05);
        bm.mesh(mat.wood,boardG).matrixAutoUpdate=true;
        const face=lambert({map:boardTexture()});shared.add(face);
        const panel=new THREE.Mesh(boxGeo(BD.w,1.45,.08),[mat.wood,mat.wood,mat.wood,mat.wood,face,mat.wood]);
        panel.position.set(0,1.75,0);boardG.add(panel);
        boardG.userData.cityItem=o.id;
        return {obj:boardG};
    }

    // ---------- road signs ----------
    const signFaces=new Map();
    function signFace(k){
        if(signFaces.has(k))return signFaces.get(k);
        const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
        const red='#c8202a',blue='#1f5fae',W='#ffffff',K='#1b1b1b',Y='#f4c21b';
        const poly=(pts,fill,stroke,lw)=>{g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();if(fill){g.fillStyle=fill;g.fill();}if(stroke){g.lineWidth=lw;g.strokeStyle=stroke;g.stroke();}};
        const circle=(r,fill)=>{g.beginPath();g.arc(128,128,r,0,7);g.fillStyle=fill;g.fill();};
        const text=(t,size,color,y=128)=>{g.fillStyle=color;g.font=`800 ${size}px Arial,sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillText(t,128,y);};
        const square=fill=>{g.fillStyle=W;g.beginPath();g.roundRect(14,14,228,228,22);g.fill();g.fillStyle=fill;g.beginPath();g.roundRect(24,24,208,208,16);g.fill();};
        const walker=(x,y,s,color)=>{g.save();g.translate(x,y);g.scale(s,s);g.fillStyle=g.strokeStyle=color;g.lineCap='round';g.lineWidth=9;
            g.beginPath();g.arc(4,-42,10,0,7);g.fill();g.beginPath();g.moveTo(2,-28);g.lineTo(-4,6);g.moveTo(-4,6);g.lineTo(-20,40);g.moveTo(-4,6);g.lineTo(14,38);
            g.moveTo(0,-20);g.lineTo(-20,-2);g.moveTo(0,-20);g.lineTo(20,-6);g.stroke();g.restore();};
        if(k==='stop'){const p=[];for(let i=0;i<8;i++){const a=Math.PI/8+i*Math.PI/4;p.push([128+118*Math.cos(a),128+118*Math.sin(a)]);}poly(p,W);
            const q=[];for(let i=0;i<8;i++){const a=Math.PI/8+i*Math.PI/4;q.push([128+108*Math.cos(a),128+108*Math.sin(a)]);}poly(q,red);text('STOP',66,W);}
        else if(k==='giveway'){poly([[12,30],[244,30],[128,236]],red);poly([[48,50],[208,50],[128,190]],W);}
        else if(k==='main'){poly([[128,6],[250,128],[128,250],[6,128]],W);poly([[128,40],[216,128],[128,216],[40,128]],Y);}
        else if(k==='noentry'){circle(120,W);circle(110,red);g.fillStyle=W;g.fillRect(48,110,160,36);}
        else if(k==='speed20'||k==='speed40'){circle(120,W);circle(112,red);circle(86,W);text(k.slice(5),104,K,134);}
        else if(k==='crossing'){square(blue);poly([[128,42],[222,206],[34,206]],W);g.fillStyle=K;for(let i=0;i<4;i++)g.fillRect(70+i*32,186,18,10);walker(128,140,.95,K);}
        else if(k==='children'){poly([[128,10],[248,222],[8,222]],red);poly([[128,46],[214,200],[42,200]],W);walker(104,150,.8,K);walker(150,158,.62,K);}
        else if(k==='parking'){square(blue);text('P',170,W,138);}
        else if(k==='bus'){square(blue);g.fillStyle=W;g.beginPath();g.roundRect(64,70,128,92,14);g.fill();g.fillStyle=blue;g.fillRect(76,82,104,40);g.fillStyle=W;g.fillRect(126,82,4,40);
            g.beginPath();g.arc(88,170,13,0,7);g.arc(168,170,13,0,7);g.fill();text('A',40,W,206);}
        else if(k==='oneway'){square(blue);poly([[128,46],[188,112],[150,112],[150,210],[106,210],[106,112],[68,112]],W);}
        else if(k==='noparking'){circle(120,red);circle(104,blue);g.save();g.translate(128,128);g.rotate(Math.PI/4);g.fillStyle=red;g.fillRect(-106,-13,212,26);g.restore();}
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
        const m=new THREE.MeshLambertMaterial({map:t,transparent:true,alphaTest:.5});shared.add(m);
        signFaces.set(k,m);return m;
    }
    // The back of a sign: bare galvanised metal of the same shape.
    const signBacks=new Map();
    function signBackFace(k){
        if(signBacks.has(k))return signBacks.get(k);
        const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
        g.drawImage(signFace(k).map.image,0,0);g.globalCompositeOperation='source-in';g.fillStyle='#9da2a4';g.fillRect(0,0,256,256);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
        const m=new THREE.MeshLambertMaterial({map:t,transparent:true,alphaTest:.5});shared.add(m);signBacks.set(k,m);return m;
    }
    const signPost=lambert({color:0x8d9396});shared.add(signPost);
    const signPostGeo=new THREE.CylinderGeometry(.04,.04,2.6,10);
    function makeSign(o){
        const g=new THREE.Group();g.position.set(o.x,surface(o.x,o.z)-.03,o.z);g.rotation.y=o.r;
        const post=new THREE.Mesh(signPostGeo,signPost);post.position.y=1.3;post.userData.sharedGeo=true;post.userData.mergeStatic=true;post.castShadow=true;g.add(post);
        const face=new THREE.Mesh(new THREE.PlaneGeometry(.72,.72),signFace(o.k));face.position.set(0,2.32,.055);g.add(face);
        // The back: a grey plate of the same shape (the face texture, darkened).
        const back=new THREE.Mesh(new THREE.PlaneGeometry(.72,.72),signBackFace(o.k));
        back.position.set(0,2.32,.045);back.rotation.y=Math.PI;g.add(back);
        g.userData.cityItem=o.id;
        const foot=g.position;   // сколько места знак занимает: внутри дома он не должен закрывать комнату
        return {obj:g,at:new THREE.Box3(new THREE.Vector3(foot.x-.4,foot.y,foot.z-.4),new THREE.Vector3(foot.x+.4,foot.y+2.7,foot.z+.4))};
    }

    // ---------- ready-made houses (Sketchfab, city-models.js) ----------
    const modelLoads=new Map(),modelParts=new WeakMap();   // id → сцена дома; сцена → материалы из её файла
    // The bought houses were made to be seen from the front: their side and back walls are
    // big bare faces with a stretched or blank picture. Those faces get a real wall instead
    // (Poly Haven brick or plaster, in metres), the front and all the small parts stay as they were.
    // Big bare side faces; on twin/tiled only those whose picture is stretched thinner than `px` pixels a metre (checked by eye, 19.12).
    // gablesOnly: these models' front faces are wound backwards, so only the side walls are taken.
    // The last number tints the picture, so neighbours are not built of one and the same brick.
    const cladding={red:['brick_wall_001',1e9,true],brick:['brick_wall_001',1e9,true,0xffe2cc],twin:['brick_wall_001',16,false,0xf6e6d8],tiled:['brick_wall_001',16],
        flowers:['white_plaster_02',1e9,true],'corner-shop':['white_plaster_02',1e9,true,0xffecc8],hotel:['white_plaster_02',1e9,true,0xffe0b4]};
    const claddingMats=new Map();
    function cladSides(scene,id){
        const [name,px,gablesOnly,tint=0xffffff]=cladding[id]||[];if(!name)return 0;
        const key=name+tint,tile=wallTile(name,2.2),behind=-P.models.get(id).d*.2;
        if(!claddingMats.has(key)){const m=weathered(lambert({map:tex('decor/'+name+'.jpg'),...relief(name,1.2),color:new THREE.Color(tint).multiply(brighten[name]||new THREE.Color(1,1,1)),side:THREE.DoubleSide}),L);shared.add(m);claddingMats.set(key,m);}
        const material=claddingMats.get(key),meshes=[],a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),n=new THREE.Vector3(),e=new THREE.Vector3();
        scene.updateMatrixWorld(true);scene.traverse(o=>{if(o.isMesh&&!o.isSkinnedMesh&&!o.geometry.groups.length&&o.material.map)meshes.push(o);});
        let total=0;
        for(const mesh of meshes){
            const g=mesh.geometry,pos=g.attributes.position,tc=g.attributes.uv,count=g.index?g.index.count:pos.count,at=i=>g.index?g.index.getX(i):i;
            const img=mesh.material.map?.image,texels=img&&tc?(img.width||1024)*(img.height||1024):0;
            let keep=[],out=[],uv=[];
            // Once a picture turns out to be a bare wall, its narrow strips (the parapet, the corners) go too.
            for(const least of [2.2,.4]){if(least<1&&!out.length)break;keep=[];out=[];uv=[];let taken=0;
            for(let i=0;i<count;i+=3){
                a.fromBufferAttribute(pos,at(i)).applyMatrix4(mesh.matrixWorld);b.fromBufferAttribute(pos,at(i+1)).applyMatrix4(mesh.matrixWorld);c.fromBufferAttribute(pos,at(i+2)).applyMatrix4(mesh.matrixWorld);
                n.subVectors(b,a).cross(e.subVectors(c,a));const area=n.length()/2;n.normalize();
                let density=0;
                if(texels){const i0=at(i),i1=at(i+1),i2=at(i+2);
                    density=Math.sqrt(Math.abs((tc.getX(i1)-tc.getX(i0))*(tc.getY(i2)-tc.getY(i0))-(tc.getX(i2)-tc.getX(i0))*(tc.getY(i1)-tc.getY(i0)))/2*texels/area);}
                if(area>least&&Math.abs(n.y)<.15&&(gablesOnly?Math.abs(n.x)>.7||(a.z+b.z+c.z)/3<behind:n.z<.5)&&density<px){
                    for(const v of [a,b,c]){out.push(v.x,v.y,v.z);uv.push((Math.abs(n.x)>Math.abs(n.z)?v.z:v.x)/tile,v.y/tile);}
                    taken+=area;
                }else keep.push(at(i),at(i+1),at(i+2));
            }
            if(least<1)total+=taken;}
            if(!out.length)continue;
            g.setIndex(keep);
            const geo=new THREE.BufferGeometry();
            geo.setAttribute('position',new THREE.Float32BufferAttribute(out,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
            geo.computeVertexNormals();
            const wall=new THREE.Mesh(geo,material);wall.userData.sharedGeo=wall.userData.mergeStatic=true;wall.castShadow=wall.receiveShadow=true;
            scene.add(wall);
        }
        return total;
    }
    // The photo of this house has an almost black shop window for a ground floor. A plastered
    // one is built in front of it: two wide plastic windows, a steel door and a cornice.
    function groundFloor(scene,M){
        const Z=M.d/2+.03,W=9.9,H=4.75,wall=merger(),frames=merger(),glass=merger(),door=merger(),base=merger(),rnd=seeded('stone');
        wall.box(W,H-2.95,.14,0,(H+2.95)/2,Z);
        for(const s of [-1,1]){
            wall.box(.55,2.95,.14,s*(W/2-.275),1.475,Z).box(.6,2.95,.14,s*1.05,1.475,Z).box(W/2-1.9,.85,.14,s*(W/2+.8)/2,.425,Z);
            const x=s*2.875,w=3.05;
            glass.add(windowPane(w/2,2.1,rnd),x-w/4,1.9,Z+.01).add(windowPane(w/2,2.1,rnd),x+w/4,1.9,Z+.01);
            for(const k of [-1,0,1])frames.box(.08,2.1,.12,x+k*(w/2-.04),1.9,Z+.04);
            for(const y of [.89,2.35,2.91])frames.box(w,.08,.12,x,y,Z+.04);
            frames.box(w+.2,.05,.26,x,.83,Z+.1);
            base.box(W/2-.75,.5,.2,s*(W/2+.75)/2,.25,Z+.02,0,1.6);
            frames.box(.08,2.95,.14,s*.74,1.475,Z+.03);
        }
        frames.box(1.4,.08,.14,0,2.45,Z+.03).box(W+.1,.16,.34,0,H,Z+.06);
        glass.add(windowPane(1.4,.45,rnd),0,2.71,Z+.01);
        door.box(1.4,2.4,.08,0,1.2,Z);
        for(const [m,material] of [[wall,groundWall],[frames,mat.pvc],[glass,mat.window],[door,steelDoor],[base,mat.plinth]]){
            const mesh=m.mesh(material,scene);mesh.userData.sharedGeo=mesh.userData.mergeStatic=true;mesh.receiveShadow=true;
        }
    }
    const groundWall=weathered(lambert({map:tex('city/plaster.webp'),...relief('plaster'),color:0xe9dfc9}),L);shared.add(groundWall);
    const glowProbe=new THREE.PlaneGeometry(.01,.01);
    function modelScene(id){
        if(!modelLoads.has(id))modelLoads.set(id,new Promise(ok=>{
            if(!gltf)return ok(null);
            loading++;const ready=ok;ok=v=>{loading--;ready(v);};
            gltf.load('city/houses/'+(P.models.get(id)?.file||id)+'.glb',g=>{
                const own=new Set();modelParts.set(g.scene,own);
                g.scene.traverse(o=>{if(o.isMesh){o.userData.sharedGeo=true;for(const m of [].concat(o.material)){shared.add(m);own.add(m);}o.castShadow=o.receiveShadow=true;}});
                // The bought houses get the same dirt and rain streaks as the town's own.
                const aged=new Set();
                g.scene.traverse(o=>{if(o.isMesh&&P.models.get(id)?.solid&&P.models.get(id).h>5)for(const m of [].concat(o.material))if(m.map&&!m.transparent&&!m.customProgramCacheKey?.().length)aged.add(m);});
                for(const m of aged)weathered(m,L);
                cladSides(g.scene,id);
                if(id==='stone')groundFloor(g.scene,P.models.get(id));
                globalThis.cityModelFacades?.(THREE,g.scene,P.models.get(id)?.file||id,{details,merger,pane:windowPane,mat,rnd:seeded(id)});
                // Дом встаёт в город, когда видеокарта уже собрала его программы
                // (gpu-warm.js): иначе планшет замирает на секунды при входе в город.
                // Вместе с домом готовим и вечерний свет его окон (windowLife.facade, ставится
                // рядом с домом в makeModel): раньше его программа собиралась в кадре, когда дом
                // появлялся вечером (стенд 22.12: «window-glow» при возвращении домой ночью).
                const glow=new THREE.Mesh(glowProbe,windowLife.glow);g.scene.add(glow);
                Promise.resolve(globalThis.prepareForScreen?.(g.scene)).catch(()=>{}).then(()=>{g.scene.remove(glow);ok(g.scene);});
            },undefined,()=>ok(null));
        }));
        return modelLoads.get(id);
    }
    // Герой ушёл из города: купленные дома не держим и в обычной памяти, при входе они прочитаются снова.
    // Стены и витрины из кода (cladSides, groundFloor) общие с дорогами и остальным городом — их картинки остаются.
    function dropModels(){
        for(const wait of modelLoads.values())wait.then(scene=>{
            if(!scene)return;
            scene.traverse(o=>o.geometry?.dispose());
            for(const m of modelParts.get(scene)||[]){
                shared.delete(m);
                for(const v of Object.values(m))if(v?.isTexture&&!v.isCubeTexture)v.dispose();
            }
        });
        modelLoads.clear();
    }
    // Clay flower pots (Poly Haven planter_pot_clay, CC0) with a clump of flowers.
    let potModel=null;
    function clayPots(parent,spots){
        if(!spots.length||!gltf)return;
        potModel||=new Promise(ok=>gltf.load('city/ua/pot.glb',g=>{
            g.scene.updateMatrixWorld(true);let part=null;
            g.scene.traverse(m=>{if(m.isMesh){shared.add(m.material);part={geometry:m.geometry.clone().applyMatrix4(m.matrixWorld),material:m.material};}});ok(part);
        },undefined,()=>ok(null)));
        potModel.then(part=>{
            if(!part||!parent.parent)return;
            const im=new THREE.InstancedMesh(part.geometry,part.material,spots.length);
            spots.forEach(([x,y,z],i)=>im.setMatrixAt(i,at(x,y,z,i*2,2.3)));
            im.computeBoundingSphere();im.userData.sharedGeo=true;im.castShadow=!mobile;im.receiveShadow=true;parent.add(im);
            flowerRow(parent,spots.flatMap(([x,y,z])=>[0,1,2,3].map(k=>[x+.1*Math.sin(k*1.6),y+.42,z+.1*Math.cos(k*1.6),1.1+.1*k])));
        });
    }
    // Several different GLBs on the boulevard use exactly the same photographed
    // plaster. Tint only that material on this instance, never the shared windows,
    // shop signs, geometry or texture. dispose() releases the clone on removal.
    const boulevard={
        'south-19':[1.42,1.28,1.04], 'south-20':[.81,1.04,1.19],
        'south-21':[1.38,.89,.75],  'south-25':[1.32,1.42,1.23],
        'south-26':[1.56,1.16,.82], 'south-27':[.81,1.09,1.13],
        'south-28':[1.32,1.19,1.18]
    };
    function makeModel(o){
        const M=P.models.get(o.m),g=new THREE.Group();
        g.position.set(o.x,baseOf(o,M.w,M.d),o.z);g.rotation.y=o.r;g.userData.cityItem=o.id;
        let filter;
        const load=()=>modelScene(o.m).then(s=>{
            if(!s||!g.parent)return;
            const house=s.clone();g.add(house);
            const tint=boulevard[o.id];
            if(tint)house.traverse(part=>{
                const m=part.material;
                if(m?.name!=='BuildingsHouseOld0202_L')return;
                const plaster=m.clone();
                plaster.onBeforeCompile=m.onBeforeCompile;
                plaster.customProgramCacheKey=m.customProgramCacheKey;
                plaster.color.multiply(new THREE.Color(...tint));
                part.material=plaster;
            });
            const lit=windowLife.facade(o);if(lit)g.add(lit);
            // Freestanding planters at the ends of wide, paved frontages.
            if(M.solid&&M.w>=6&&M.h>5){
                const b=details.batch(),pots=[];
                for(const side of [-1,1]){
                    const x=side*(M.w/2-.67),z=M.d/2+.35;
                    const [dx,dz]=P.rot(x,z,o.r),u=o.x+dx,v=o.z+dz;
                    if(!P.liveAt(u,v,0)?.area||P.liveAt(u,v,.32)?.road)continue;
                    const y=surface(u,v)-g.position.y;
                    pots.push([x,y,z]);
                }
                clayPots(house,pots);
                const address=cityAddress(o);
                if(address.vet||address.home){
                    // Round, enamelled projecting signs above the entrance.
                    const z=M.d/2+.38,y=3.18,shade=address.vet?0x176556:0x235079;
                    b.box(0x3c3430,0,y+.53,z-.28,.08,.09,1.35);
                    b.can(0xcf9d46,0,y,z,.615,.18,.615,0,Math.PI/2);
                    b.can(shade,0,y,z+.055,.55,.12,.55,0,Math.PI/2);
                    if(address.vet){
                        b.bud(0xffffec,0,y-.12,z+.13,.31,.235,.065);
                        for(const k of [-2,-1,1,2])b.bud(0xffffec,k*.165,y+(Math.abs(k)===1?.22:.075),z+.13,.102,.136,.047);
                        for(const k of [-1,1]){
                            b.box(shade,k*1.32,2.81,z,.7,.7,.15);
                            b.box(0xffffed,k*1.32,2.81,z+.09,.53,.165,.04);
                            b.box(0xffffed,k*1.32,2.81,z+.09,.165,.53,.04);
                        }
                    }else{
                        b.can(0xffd474,-.19,y+.075,z+.13,.195,.07,.195,0,Math.PI/2);
                        b.can(shade,-.19,y+.075,z+.17,.098,.045,.098,0,Math.PI/2);
                        b.box(0xffd474,.16,y+.07,z+.14,.46,.105,.05);
                        for(const x of [.18,.33])b.box(0xffd474,x,y-.035,z+.14,.082,.2,.045);
                    }
                }
                b.finish(house);
            }
            filter=cityStaticView(THREE,house);rootMerge?.later(300);
        });
        const select=(frustum,mask,shadow)=>filter?.(frustum,mask,shadow);
        if(!o.use&&M.solid)return {obj:g,load,select};
        load();
        if(!o.use)return {obj:g,select};
        // A door in the middle of the front: no leaf of its own (the model draws its door),
        // the same way in as the town's other houses (shops, police, school…).
        const st=P.styles[o.use],[ox,oz]=P.rot(0,1,o.r),fz=M.d/2;
        const hinge=new THREE.Group();g.add(hinge);
        const door={b:{...st,s:o.use,id:o.id,name:o.name||st.name||st.label},hinge,x:o.x+ox*fz,z:o.z+oz*fz,ox,oz,s:oz>=0?1:-1,open:0,id:o.id};
        return {obj:g,door,select};
    }
    // A look at one thing of the catalogue, for the pictures on the developer mode's buttons.
    function preview(k){
        const item={id:'preview',x:0,z:0,r:0};
        const centre=obj=>{obj.position.set(0,0,0);obj.rotation.set(0,0,0);return obj;};
        if(k.startsWith('building:')){const s=k.slice(9),st=P.styles[s];return Promise.resolve(centre(makeBuilding({...item,t:'building',s,name:st.name,w:st.w,d:st.d,h:st.h}).obj));}
        if(k.startsWith('model:'))return modelScene(k.slice(6)).then(s=>s?s.clone():null);
        if(k==='fountain')return Promise.resolve(centre(makeFountain(item).obj));
        if(k==='board')return Promise.resolve(centre(makeBoard(item).obj));
        if(k.startsWith('sign:'))return Promise.resolve(centre(makeSign({...item,k:k.slice(5)}).obj));
        const K=smallKinds[k];if(!K)return Promise.resolve(null);
        const fromParts=parts=>{const g=new THREE.Group();for(const p of parts){const m=new THREE.Mesh(p.geometry,p.material);m.applyMatrix4(p.matrix);m.userData.sharedGeo=true;g.add(m);}g.scale.setScalar(K.scale||1);return g;};
        const extra=()=>K.extra?K.extra():[];
        if(!K.url||!gltf)return Promise.resolve(fromParts([...K.stand(),...extra()]));
        return new Promise(ok=>gltf.load(K.url,gl=>{gl.scene.updateMatrixWorld(true);const parts=[];gl.scene.traverse(o=>{if(o.isMesh)parts.push({geometry:o.geometry,material:o.material,matrix:o.matrixWorld.clone()});});ok(fromParts([...parts,...extra()]));},undefined,()=>ok(fromParts([...K.stand(),...extra()]))));
    }

    // ---------- roads and squares of the layout ----------
    const roadLook={asphalt:[mat.asphalt,7],lane:[mat.asphalt,7],dirt:[dirtMat,3],path:[mat.pavers,1.5],trail:[dirtMat,3]};
    function makeRoad(o,others,index){
        const K=P.roadKinds[o.k],[material,uv]=roadLook[o.k],s=P.smoothLine(o.pts),g=new THREE.Group();
        const lift=K.lift+(index%6)*.003;
        if(s.length>1){
            // A lane's asphalt reaches the kerb: the pavement stands 14 cm away from the edge of the lane.
            const half=K.half+(streets&&o.k==='lane'?CityStreets.WALK+.02:0);
            ribbon(s,half,lift,material,uv,uv,-half,half,g,true);
            roundEnd(s[0],s[1],half,lift,material,uv,g);
            roundEnd(s[s.length-1],s[s.length-2],half,lift,material,uv,g);
            // In town only the wide street is painted, and only down the middle.
            if(o.k==='asphalt')markings(s,K.half,g,others,false);
            // A walk stops at the edge of a street or a square. Its kerb also opens where walks meet.
            if(o.k==='path'){
                const near=pavingNear(o),solid=near.filter(q=>q.kind!=='path'&&q.kind!=='corner');
                for(const m of g.children)trimPaving(m,solid);
                for(const side of [-1,1]){
                    const edge=ribbon(s,K.half,lift+.015,mat.curb,1,1,side>0?K.half-.13:-K.half,side>0?K.half:.13-K.half,g),uv=edge.geometry.attributes.uv;
                    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getY(i),.35+uv.getX(i));   // метры вдоль: швы бордюра
                    trimPaving(edge,near);
                }
            }
        }
        if(streets&&s.length>1&&['asphalt','lane','path'].includes(o.k)){
            const near=pavingNear(o),half=K.half+(o.k==='lane'?CityStreets.WALK+.02:0);
            for(const side of [-1,1]){
                const strip=ribbon(s,half,VERGE_LIFT,mat.verge,1,1,side>0?half-.02:-half-VERGE,side>0?half+VERGE:.02-half,g),uv=strip.geometry.attributes.uv;
                for(let i=0;i<uv.count;i++)uv.setX(i,(side>0?uv.getX(i):VERGE+.02-uv.getX(i))/VERGE);
                trimPaving(strip,near);
            }
        }
        g.userData.cityItem=o.id;
        return {obj:g};
    }
    // The turn of the pavement round a street corner (city-streets.js finds the corners).
    let cornersSig='';const cornerMeshes=new THREE.Group();cornerMeshes.name='street-corners';lanes.add(cornerMeshes);
    function buildCorners(sig){
        if(sig===cornersSig)return;cornersSig=sig;
        for(const o of [...cornerMeshes.children])dispose(o);
        const flat=(tris,lift,material,uvOf)=>{
            if(!tris.length)return;
            const pos=[],uv=[];
            for(const t of tris)for(const [x,z] of t){pos.push(x,ground(x,z)+lift,z);uv.push(...uvOf(x,z));}
            const g=new THREE.BufferGeometry();
            g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
            g.computeVertexNormals();if(material===mat.asphalt)roadEdges(g);
            const m=new THREE.Mesh(g,material);m.matrixAutoUpdate=false;m.receiveShadow=true;cornerMeshes.add(m);
        };
        const lift=P.areaKinds.pavers.lift;
        for(const c of P.live.corners){
            const shape=CityStreets.cornerShape(c,CityStreets.cornerRects(P,c));
            // Метры вдоль закругления. Ноль на его середине: скачок угла остаётся за спиной тротуара.
            const round=(x,z)=>{const a=Math.atan2(z-c.turn.z,x-c.turn.x)-c.face;return [Math.atan2(Math.sin(a),Math.cos(a))*1.36+20.5,.35+Math.hypot(z-c.turn.z,x-c.turn.x)%1];};
            flat(shape.asphalt,P.roadKinds.lane.lift+.002,mat.asphalt,(x,z)=>[x/7,z/7]);
            flat(shape.tile,lift,mat.pavers,(x,z)=>[x/1.5,z/1.5]);
            flat(shape.kerb,lift+.02,mat.curb,round);
            const pos=[],uv=[];
            for(const [a,b] of shape.wall){
                const A=[a[0],ground(...a),a[1]],B=[b[0],ground(...b),b[1]],ua=round(...a)[0],ub=round(...b)[0];
                for(const [p,h,u,v] of [[A,lift+.02,ua,.2],[A,-.08,ua,0],[B,lift+.02,ub,.2],[B,lift+.02,ub,.2],[A,-.08,ua,0],[B,-.08,ub,0]]){pos.push(p[0],p[1]+h,p[2]);uv.push(u,v);}
            }
            if(!pos.length)continue;
            const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();
            const m=new THREE.Mesh(g,kerbWall());m.matrixAutoUpdate=false;cornerMeshes.add(m);
        }
    }
    // Load only on approach. An unloaded car has no invisible collision box.
    const carAssets=new Map();
    function showCars(entry){
        for(const slot of entry.slots){
            if(!carAssets.has(slot.model)){
                carAssets.set(slot.model,new Promise(resolve=>{
                    const done=asset=>{
                        const scene=asset.scene.clone(true);
                        scene.traverse(m=>{
                            if(!m.isMesh)return;
                            m.userData.sharedGeo=true;
                            shared.add(m.material);
                            m.castShadow=!m.material.transparent;
                            m.receiveShadow=true;
                        });
                        resolve(scene);
                    };
                    // Машины города, проката, трафика, гонок и чужие по сети — одна общая загрузка.
                    (THREE.GLTFLoader.shared?THREE.GLTFLoader.shared('city/cars/'+slot.model+'.glb'):new Promise((ok,no)=>gltf.load('city/cars/'+slot.model+'.glb',ok,undefined,no)))
                        .then(done,()=>{carAssets.delete(slot.model);resolve(null);});
                }));
            }
            carAssets.get(slot.model).then(source=>{
                if(!source||built.get(entry.obj.userData.cityItem)!==entry)return;
                const car=source.clone();slot.mesh=car;
                car.position.set(slot.x,ground(slot.x,slot.z)+P.areaKinds.asphalt.lift,slot.z);
                car.rotation.y=slot.rot;
                entry.obj.add(car);
                entry.cars.push(slot);
                globalThis.carGarage?.dress(slot);   // купленная машина: цвет, диски, спойлер (garage.js)
                obstacles.push(slot);
            });
        }
    }
    function parkingDetail(g,o,slots){
        const b=details.batch();
        const step=o.w/slots.length;
        // Flush concrete apron between the kerb and the asphalt edge.
        b.box(0x99958a,0,-.018,o.d/2+.18,o.w,.044,.4);
        for(let i=0;i<=slots.length;i++)b.box(0xeee9ce,i*step-o.w/2,.012,0,.075,.018,o.d-.24);
        for(const slot of slots){
            const X=slot.offset;
            b.box(0xc1b9a6,X,.085,-2.32,1.62,.17,.18);
        }
        const mesh=b.finish(g);
        mesh.matrixAutoUpdate=true;mesh.castShadow=true;
        mesh.position.set(o.x,ground(o.x,o.z)+P.areaKinds[o.k].lift,o.z);
        mesh.rotation.y=o.r;
    }
    function makeArea(o){
        const K=P.areaKinds[o.k],material=o.k==='cobble'?mat.cobble:o.k==='asphalt'?mat.asphalt:mat.pavers,size=o.k==='cobble'?4:o.k==='asphalt'?7:1.5;
        const nx=Math.max(1,Math.ceil(o.w/2)),nz=Math.max(1,Math.ceil(o.d/2)),pos=[],uv=[],idx=[];
        const at=(i,j)=>{const [dx,dz]=P.rot(-o.w/2+o.w*i/nx,-o.d/2+o.d*j/nz,o.r);return [o.x+dx,o.z+dz];};
        for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const [x,z]=at(i,j);pos.push(x,ground(x,z)+K.lift,z);uv.push(x/size,z/size);}
        for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i,b=a+1,c=a+nx+1,d=c+1;idx.push(a,c,b,b,c,d);}
        const geo=new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        geo.setIndex(idx);geo.computeVertexNormals();
        if(geo.attributes.normal.getY(0)<0){idx.reverse();geo.setIndex(idx);geo.computeVertexNormals();}
        if(material===mat.asphalt)roadEdges(geo);
        const g=new THREE.Group(),top=new THREE.Mesh(geo,material);top.receiveShadow=true;g.add(top);
        // Kerb: a little side all around, from the paving down into the ground.
        if(K.lift>.06){
            const ring=[];for(let i=0;i<nx;i++)ring.push(at(i,0));for(let j=0;j<nz;j++)ring.push(at(nx,j));for(let i=nx;i>0;i--)ring.push(at(i,nz));for(let j=nz;j>0;j--)ring.push(at(0,j));
            const cp=[],cu=[],ci=[];let run=0;
            [...ring,ring[0]].forEach(([x,z],k)=>{const y=ground(x,z);cp.push(x,y+K.lift+.02,z,x,y-.08,z);const q=ring[(k+1)%ring.length];const u=run;run+=Math.hypot(q[0]-x,q[1]-z);cu.push(u,.2,u,0);if(k===ring.length)return;const a=k*2,b=a+2;ci.push(a,a+1,b,b,a+1,b+1);});
            const cg=new THREE.BufferGeometry();cg.setAttribute('position',new THREE.Float32BufferAttribute(cp,3));cg.setAttribute('uv',new THREE.Float32BufferAttribute(cu,2));cg.setIndex(ci);cg.computeVertexNormals();
            const wall=new THREE.Mesh(cg,kerbWall());g.add(wall);
            // A stone border along the edge, a little above the paving: the kerb's top.
            const bp=[],bu=[],bi=[],inset=.15;let along=0;
            const loc=[];for(let i=0;i<nx;i++)loc.push([-o.w/2+o.w*i/nx,-o.d/2]);for(let j=0;j<nz;j++)loc.push([o.w/2,-o.d/2+o.d*j/nz]);
            for(let i=nx;i>0;i--)loc.push([-o.w/2+o.w*i/nx,o.d/2]);for(let j=nz;j>0;j--)loc.push([-o.w/2,-o.d/2+o.d*j/nz]);
            const cl=(v,m)=>Math.max(-m,Math.min(m,v));
            [...loc,loc[0]].forEach(([lx,lz],k)=>{
                const [ax,az]=P.rot(lx,lz,o.r),[bx,bz]=P.rot(cl(lx,o.w/2-inset),cl(lz,o.d/2-inset),o.r);
                const x1=o.x+ax,z1=o.z+az,x2=o.x+bx,z2=o.z+bz;
                bp.push(x1,ground(x1,z1)+K.lift+.02,z1,x2,ground(x2,z2)+K.lift+.02,z2);{const q=loc[(k+1)%loc.length];bu.push(along,.35,along,.5);along+=Math.hypot(q[0]-lx,q[1]-lz);}
                if(k===loc.length)return;
                const a=k*2,b=a+2;bi.push(a,b,a+1,a+1,b,b+1);
            });
            const bg=new THREE.BufferGeometry();bg.setAttribute('position',new THREE.Float32BufferAttribute(bp,3));bg.setAttribute('uv',new THREE.Float32BufferAttribute(bu,2));bg.setIndex(bi);bg.computeVertexNormals();
            if(bg.attributes.normal.getY(0)<0){bi.reverse();bg.setIndex(bi);bg.computeVertexNormals();}
            const edge=new THREE.Mesh(bg,mat.curb);edge.receiveShadow=true;g.add(edge);
            // No kerb across a neighbouring pavement, or across a walk of the same tiles.
            const near=pavingNear(o).filter(q=>q.kind==='corner'&&o.k==='pavers'||q.kind==='area'&&P.areaKinds[q.item.k].lift>.06||q.kind==='path'&&o.k==='pavers');
            trimPaving(wall,near);trimPaving(edge,near);
        }
        if(streets){
            const ring=[],pos=[],uv=[],idx=[];
            for(let i=0;i<nx*2;i++)ring.push([-1+i/nx,-1]);for(let j=0;j<nz*2;j++)ring.push([1,-1+j/nz]);
            for(let i=nx*2;i>0;i--)ring.push([-1+i/nx,1]);for(let j=nz*2;j>0;j--)ring.push([-1,-1+j/nz]);
            [...ring,ring[0]].forEach(([u,v],k)=>{
                const cu=Math.abs(u)>.999?Math.sign(u):0,cv=Math.abs(v)>.999?Math.sign(v):0;
                for(const far of [-.02,VERGE]){
                    const [dx,dz]=P.rot(u*o.w/2+cu*far,v*o.d/2+cv*far,o.r),x=o.x+dx,z=o.z+dz;
                    pos.push(x,ground(x,z)+VERGE_LIFT,z);uv.push(far>0?1:0,0);
                }
                if(k<ring.length){const a=k*2;idx.push(a,a+2,a+1,a+1,a+2,a+3);}
            });
            const vg=new THREE.BufferGeometry();vg.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));vg.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));vg.setIndex(idx);vg.computeVertexNormals();
            if(vg.attributes.normal.getY(0)<0){idx.reverse();vg.setIndex(idx);vg.computeVertexNormals();}
            const strip=new THREE.Mesh(vg,mat.verge);strip.receiveShadow=true;g.add(strip);
            trimPaving(strip,pavingNear(o));
        }
        const slots=P.parking(o);
        if(slots.length)parkingDetail(g,o,slots);
        slots.forEach((s,i)=>{
            s.key=o.id+'-'+i;
            s.rot+=s.offset>0?Math.PI:0;
            const parked=earth.family?.cars?.[s.key];
            if(parked)Object.assign(s,{x:parked.x,z:parked.z,rot:parked.rot});
        });
        g.userData.cityItem=o.id;
        return {obj:g,slots:slots.filter(s=>s.occupied),cars:[]};
    }

    // ---------- small things: drawn as instances, one draw call per part however many ----------
    const gltf=THREE.GLTFLoader?new THREE.GLTFLoader():null;
    const at=(x,y,z,ry=0,sc=1)=>new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),ry),new THREE.Vector3(sc,sc,sc));
    const geoParts=(m,material)=>{const geo=m.geometry();shared.add(material);return {geometry:geo,material,matrix:new THREE.Matrix4()};};
    // Simple stand-ins show at once; the real Poly Haven models (CC0) replace them when loaded.
    const detailParts=new Map();
    function detailPart(create){
        if(!detailParts.has(create))detailParts.set(create,{geometry:create(),material:details.paint,matrix:new THREE.Matrix4()});
        return detailParts.get(create);
    }
    const smallKinds={
        lamp:{url:'city/street-lamp.glb',stand:()=>{
            const m=merger();m.add(new THREE.CylinderGeometry(.06,.09,4.4,mobile?6:8),0,2.2,0);m.box(.09,.09,1.0,0,4.3,.45);m.box(.34,.16,.55,0,4.25,.95);
            return [geoParts(m,mat.iron)];},solid:{r:.14},y:'ground'},
        // The same lamps beside a street: concrete poles (city-real.js), turned to the road.
        pole:{stand:()=>real.pole(),y:'ground'},
        bench:{url:'city/ua/seat.glb',scale:.92,stand:()=>{const m=merger();m.box(1.6,.08,.45,0,.45,0);m.box(1.6,.4,.06,0,.7,-.2);return [geoParts(m,mat.wood)];},solid:{hw:.88,hd:.32}},
        bin:{url:'city/bin.glb',stand:()=>{const m=merger();m.add(new THREE.CylinderGeometry(.27,.24,.85,14,1),0,.43,0);m.add(new THREE.TorusGeometry(.27,.03,6,16),0,.86,0,0,Math.PI/2);return [geoParts(m,mat.bin)];},solid:{r:.3}},
        planter:{url:'city/planter.glb',scale:1.5,stand:()=>[
            geoParts(merger().box(.97,.425,.39,0,.212,0),mat.wood)
        ],extra:()=>plantParts('wild_flowers',[[-.33,.38,.04,.95],[-.12,.38,-.06,1.1],[.12,.38,.06,1],[.33,.38,-.03,.9]]),solid:{hw:.75,hd:.32,rot:true}},
        table:{url:'city/cafe-table.glb',stand:()=>{
            const m=merger().add(new THREE.CylinderGeometry(.4,.4,.05,16),-.08,.7,.07);
            m.box(.12,.69,.12,-.08,.345,.07);
            for(const dir of [-1,1]){
                m.box(.41,.06,.39,-.08,.43,dir*.62).box(.41,.78,.06,-.08,.39,dir*.8);
                for(const k of [-1,1])m.box(.05,.4,.05,-.08+k*.17,.2,dir*.46);
            }
            return [geoParts(m,mat.wood)];
        },extra:()=>[detailPart(details.terrace)],solid:{hw:.46,hd:.84,rot:true}},
        crossing:{stand:()=>{const m=merger();for(let k=-3;k<=3;k++)m.box(3.4,.004,.44,0,.026,k*.88);return [geoParts(m,mat.paint)];},y:'ground+'},
    };
    // The game's own plants as parts of a street thing: [x,y,z,scale] in its local metres.
    function plantParts(kind,spots){
        const t=plantModels?.get?.(kind);if(!t)return [];
        shared.add(t.material);
        if(!t.geometry.boundingBox)t.geometry.computeBoundingBox();
        return spots.map(([x,y,z,s],i)=>({geometry:t.geometry,material:t.material,matrix:at(x,y-t.geometry.boundingBox.min.y*s,z,i*2.1,s)}));
    }
    const profiled=lambert({map:tex('roof/box_profile_metal_sheet_grey.webp'),vertexColors:true});shared.add(profiled);
    const real=createCityReal(THREE,{P,root,shared,mobile,ground,lambert,concrete:mat.concrete,profiled});
    // Ukrainian street furniture and wall details (city-ukraine.js).
    const ukraine=typeof createCityUkraine==='function'?createCityUkraine(THREE,{root,gltf,shared,mobile,ground,P,tex}):null;
    if(ukraine)Object.assign(smallKinds,ukraine.streetKinds);
    const modelCache=new Map();
    function loadModel(kind){
        const K=smallKinds[kind];
        if(!K.parts)K.parts=[...K.stand(),...(K.extra?K.extra():[])];
        if(!K.url||!gltf||modelCache.has(kind))return;
        modelCache.set(kind,true);
        gltf.load(K.url,g=>{
            g.scene.updateMatrixWorld(true);const parts=[];
            g.scene.traverse(o=>{if(o.isMesh){shared.add(o.material);seatArms(o.material);parts.push({geometry:o.geometry,material:o.material,matrix:o.matrixWorld.clone()});}});
            // Фонари, урны, скамейки рисуются «пачкой» (InstancedMesh): видеокарте для
            // этого нужна своя программа. Готовим её до показа, а не в первом кадре.
            const probe=new THREE.Group(),shadow=kind==='table'||kind==='bench'||kind==='planter';
            for(const p of parts){const im=new THREE.InstancedMesh(p.geometry,p.material,1);im.receiveShadow=shadow;im.castShadow=shadow&&!mobile;probe.add(im);}
            Promise.resolve(globalThis.prepareForScreen?.(probe)).catch(()=>{}).then(()=>{
                K.parts=[...parts,...(K.extra?K.extra():[])];
                smallSig[kind]=null;if(current)apply(current);
            });
        },undefined,()=>{});
    }
    const smallMeshes={},smallSig={},filters=new Map();
    const viewProjection=new THREE.Matrix4(),frustum=new THREE.Frustum(),closeFrustum=new THREE.Frustum();
    function buildSmall(kind,list){
        const K=smallKinds[kind];if(list.length)loadModel(kind);
        for(const im of smallMeshes[kind]||[])im.parent?.remove(im),im.dispose();
        filters.delete(kind);
        smallMeshes[kind]=[];if(!list.length)return;
        const select=[];
        filters.set(kind,select);
        const sc=K.scale||1;
        const mats=list.map(o=>{
            const y=K.y==='ground'?ground(o.x,o.z):K.y==='ground+'?surface(o.x,o.z)+.01:surface(o.x,o.z);
            return at(o.x,y,o.z,kind==='pole'?cityLampPose(P,o).r:o.r,o.id==='urban-zebra'?.62:sc);
        });
        const whole=list.map(()=>new THREE.Box3()),bit=new THREE.Box3();
        for(const part of K.parts){
            if(!part.geometry.boundingBox)part.geometry.computeBoundingBox();
            mats.forEach((m,i)=>whole[i].union(bit.copy(part.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(m,part.matrix))));
        }
        for(const part of K.parts){
            const im=new THREE.InstancedMesh(part.geometry,part.material,list.length);
            mats.forEach((m,i)=>im.setMatrixAt(i,new THREE.Matrix4().multiplyMatrices(m,part.matrix)));
            im.computeBoundingSphere();im.userData.cityKind=kind;im.userData.ids=list.map(o=>o.id);
            if(kind==='table'||kind==='bench'||kind==='planter'){im.receiveShadow=true;im.castShadow=!mobile;}
            select.push(cityInstanceFilter(THREE,im,undefined,whole));
            root.add(im);smallMeshes[kind].push(im);
        }
    }

    // ---------- nature painted with the brushes: grass, flowers, bushes, trees, rocks ----------
    // The game's own plants (walk.js templates, with their wind) and Poly Haven mossy rocks
    // (city/rocks.glb, CC0). Grouped by kind and by 24 m square: a stroke rebuilds only
    // the squares it touched, and squares out of view are not drawn.
    const nature=new THREE.Group();nature.name='city-nature';scene.add(nature);
    const rocks=[];let rocksLoading=false;
    function loadRocks(){
        if(rocksLoading||!gltf)return;rocksLoading=true;
        gltf.load('city/rocks.glb',g=>{
            g.scene.updateMatrixWorld(true);
            g.scene.traverse(o=>{
                if(!o.isMesh)return;
                const geo=o.geometry.clone().applyMatrix4(o.matrixWorld);geo.computeBoundingBox();
                const b=geo.boundingBox;geo.translate(-(b.min.x+b.max.x)/2,0,-(b.min.z+b.max.z)/2);geo.computeBoundingBox();geo.computeBoundingSphere();
                shared.add(o.material);rocks.push({geometry:geo,material:o.material});
            });
            plantSig.clear();if(current)apply(current);
        },undefined,()=>{});
    }
    const plantSig=new Map(),plantMeshes=new Map(),CELL=24;
    function plantModel(kind,variant){
        const src=P.plantKinds[kind].src;
        if(src==='rock'){loadRocks();return rocks.length?rocks[variant%rocks.length]:null;}
        const t=plantModels?.get?.(src);if(!t)return null;
        if(!t.geometry.boundingBox)t.geometry.computeBoundingBox();
        return t;
    }
    function buildPlants(list){
        const buckets=new Map();
        for(const p of list){
            const L=P.plantLook(p),src=P.plantKinds[p[0]].src,v=src==='rock'?L.variant%Math.max(1,rocks.length):0;
            const key=src+'|'+v+'|'+Math.floor(p[1]/CELL)+','+Math.floor(p[2]/CELL);
            if(!buckets.has(key))buckets.set(key,{src,v,list:[]});
            buckets.get(key).list.push(p);
        }
        for(const [key,b] of buckets){
            const sig=b.list.map(p=>p.join(',')).join(';');
            if(plantSig.get(key)===sig)continue;
            plantSig.set(key,sig);
            const old=plantMeshes.get(key);if(old){nature.remove(old);old.dispose();plantMeshes.delete(key);}
            const M=plantModel(b.list[0][0],b.v);if(!M)continue;
            const im=new THREE.InstancedMesh(M.geometry,M.material,b.list.length),bottom=M.geometry.boundingBox.min.y;
            const tree=b.src.startsWith('forest_'),rock=b.src==='rock';
            b.list.forEach((p,i)=>{
                const L=P.plantLook(p),x=p[1],z=p[2];
                const y=rock?ground(x,z)-.02:ground(x,z)-bottom*L.s-(tree?.045:.018);
                im.setMatrixAt(i,at(x,y,z,L.ry,L.s));
            });
            im.computeBoundingSphere();im.castShadow=tree||rock||b.src==='wild_bush';im.receiveShadow=true;
            nature.add(im);plantMeshes.set(key,im);
        }
        for(const [key,im] of plantMeshes)if(!buckets.has(key)){nature.remove(im);im.dispose();plantMeshes.delete(key);plantSig.delete(key);}
    }

    // ---------- apply a layout: build what is new or changed, drop what is gone ----------
    const built=new Map();   // id → {sig,obj,door}
    // Дома, площадь, фонари и прочее стоят, только пока герой в городе (zones.js). Дороги и стоянки — всегда.
    let opened=false,loading=0;
    // Дверь закрытого города: к ней ведут задания, но открывать нечего.
    function doorOf(o){
        const plan=o.t==='building'&&cityVenuePlan(o,P),ox=Math.sin(o.r),oz=Math.cos(o.r);
        const door={hinge:new THREE.Object3D(),ox,oz,s:oz>=0?1:-1,open:0,id:o.id};
        if(o.t==='building'){
            const st=P.styles[o.s]||P.styles.house,b={...st,s:o.s,id:o.id,name:o.name||(plan?st.name:st.label),h:o.h,wall:o.wall||st.wall};
            return plan?{...door,b,...plan.threshold}:{...door,b,x:o.x+ox*o.d/2,z:o.z+oz*o.d/2};
        }
        if(o.t!=='model'||!o.use)return;
        const st=P.styles[o.use],fz=P.models.get(o.m).d/2;
        return {...door,b:{...st,s:o.use,id:o.id,name:o.name||st.name||st.label},x:o.x+ox*fz,z:o.z+oz*fz};
    }
    let current=null,obstacles=[],boards=[],facades=[];
    const extraCars=[];   // машины вне городских стоянок (площадка внедорожников, street-cars.js)
    // Keep the sightline to the resident clear when the camera passes through
    // an adjacent building. Work in building coordinates, including rotated plots.
    const sight=new THREE.Ray(),hit=new THREE.Vector3();
    const wallMask=cityWallMask(THREE);
    const homes=createCityHomes(THREE,{P,root,ground,details,tex,furniture,camera,earth});
    // Комнаты карьера за городом: контора, столовая, мастерская (quarry-world.js).
    let pitDoors=[];
    const pitFloor=(x,z)=>pitDoors.find(d=>d.room.plan.contains(x,z))?.room.base;
    function addPitRoom(o,plan,parent){
        const {obj,door}=venues.make(o,plan);
        parent.add(obj);pitDoors.push(door);
        venues.reset([...doors,...pitDoors]);
    }
    function updateView(p,sun){
        if(pitDoors.length&&Math.abs(p.x-325)<70&&Math.abs(p.z-84)<70){
            frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
            for(const d of pitDoors)d.room.view(frustum);
        }
        // Машины — и когда город спрятан: купленная может стоять у дома.
        for(const entry of built.values()){
            if(gltf&&entry.slots?.length&&!entry.requested){
                const near=entry.slots.some(s=>Math.hypot(camera.position.x-s.x,camera.position.z-s.z)<(scene.fog?.far??100)+35);
                if(showAll||near){
                    entry.requested=true;
                    showCars(entry);
                }
            }
        }
        if(!root.visible)return;
        frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        // На телефоне дымка к 63 м уже сплошная: лавочки, люки и вещи в витринах за ней не рисуем.
        // Дома остаются силуэтами вдали, поэтому у мелочей свой обзор.
        const close=mobile&&scene.fog?cityFogFrustum(closeFrustum.copy(frustum),camera,scene.fog.far+12):frustum;
        const room=showAll?null:venues.active,inWay=room&&cityFrontCut(P,room.item,room.base,camera.position);
        for(const group of filters.values())for(const select of group)select(showAll?null:close,inWay);
        for(const list of [built.values(),posts])for(const e of list)if(e.t==='sign'&&e.at)e.obj.visible=!inWay?.(e.at);
        homes.view(p);
        const unseen=venues.active?[venues.active.item.id]:[];   // дома, спрятанные в этом кадре
        for(const facade of facades){
            const {o,obj,boxes,room}=facade;
            facade.entry.facadeLOD?.(camera.position);
            // Fetch decorative GLBs on approach. Copies reuse the same model
            // and textures. Allow a generous lead beyond the fog boundary.
            if(facade.entry.load&&(showAll||Math.hypot(camera.position.x-o.x,camera.position.z-o.z)<(scene.fog?.far??100)+35)){
                facade.entry.load();facade.entry.load=null;
            }
            if(homes.active?.o.id===o.id){obj.visible=false;unseen.push(o.id);continue;}
            room?.view(close);
            obj.visible=true;
            if(showAll||visit||room&&room===venues.active)continue;
            const cam=camera.position;
            if(Math.abs(o.x-p.x)>o.w+o.d+Math.abs(cam.x-p.x)||Math.abs(o.z-p.z)>o.w+o.d+Math.abs(cam.z-p.z))continue;
            const [u,v]=P.rot(p.x-o.x,p.z-o.z,-o.r),[x,z]=P.rot(cam.x-o.x,cam.z-o.z,-o.r);
            sight.origin.set(u,p.y+1.15-obj.position.y,v);
            sight.direction.set(x,cam.y-obj.position.y,z).sub(sight.origin);
            const length=sight.direction.lengthSq();
            sight.direction.normalize();
            if(boxes.some(box=>sight.intersectBox(box,hit)&&hit.distanceToSquared(sight.origin)<length)){obj.visible=false;unseen.push(o.id);}
        }
        ukraine?.conceal(unseen);
        wallMask.update(camera,venues.active);
        // Three uses mesh.visible in both passes. Keep casters inside the
        // *current* sun volume, even behind the wall or outside the camera.
        let shadow=null;
        // Phones draw the sun's map only now and then (phone-shadows.js): between
        // those frames nothing behind the camera has to stay shown for it.
        if(!showAll&&sun?.castShadow&&!sun.userData.shadowIdle){
            sun.updateMatrixWorld();sun.target.updateMatrixWorld();
            sun.shadow.updateMatrices(sun);
            shadow=sun.shadow.getFrustum();
        }
        for(const entry of built.values()){
            entry.select?.(showAll?null:frustum,wallMask,shadow);
        }
    }
    function dispose(obj){
        obj.parent?.remove(obj);
        obj.traverse(o=>{
            if(!o.isMesh)return;
            if(o.isInstancedMesh)o.dispose();
            if(!o.userData.sharedGeo)o.geometry?.dispose();
            for(const m of [].concat(o.material)){if(!m||shared.has(m))continue;if(m.map?.isCanvasTexture&&m.map!==boardTex)m.map.dispose();m.dispose();}
        });
    }
    const venues=createCityVenues(THREE,{P,details,sky,mat,tex,merger,lambert,paint,relief,gltf,shared,shopfrontSign,bladeSign,awningTexture,
        ground,camera,walkTo,earth,hero,mobile,windowPane,seeded,weathered,brighten});
    function apply(layout){
        current=layout;
        const items=layout.items,seen=new Set();
        const roads=items.filter(o=>o.t==='road'),areasSig=JSON.stringify(items.filter(o=>o.t==='area'));
        const roadsSig=JSON.stringify([roads,items.filter(o=>o.t==='crossing')]);
        const lines=P.live.roads.map(r=>({id:r.item.id,half:r.half,gap:(x,z)=>P.lineGap(r.samples,x,z)}));
        const baseLine={id:'base',half:S.half,gap:(x,z)=>P.lineGap(baseRoad,x,z)};
        let ri=0;
        for(const o of items){
            if(!['building','fountain','board','road','area','model','sign'].includes(o.t))continue;
            seen.add(o.id);
            // Город закрыт (героя в нём нет): от дома остаётся запись — где он, что в нём, где дверь.
            const closed=!opened&&o.t!=='road'&&o.t!=='area';
            const sig=(closed?'closed':'')+JSON.stringify(o)+(o.t==='road'?roadsSig+(o.k==='path'?JSON.stringify(pavingNear(o).map(q=>q.item)):''):o.t==='area'?JSON.stringify(pavingNear(o).map(q=>q.item)):areasSig);
            const old=built.get(o.id);
            if(old&&old.sig===sig){if(o.t==='road')ri++;continue;}
            if(old){old.dispose?.();dispose(old.obj);}
            let made;
            if(closed)made={obj:new THREE.Group(),door:doorOf(o)};
            else if(o.t==='building')made=makeBuilding(o);
            else if(o.t==='sign')made=makeSign(o);
            else if(o.t==='fountain')made=makeFountain(o);
            else if(o.t==='board')made=makeBoard(o);
            else if(o.t==='model')made=makeModel(o);
            else if(o.t==='road')made=makeRoad(o,[baseLine,...lines.filter(l=>l.id!==o.id)],ri++);
            else made=makeArea(o);
            if(!closed)(o.t==='road'||o.t==='area'?lanes:root).add(made.obj);
            if(!closed&&(o.t==='area'||o.t==='building')){
                made.select=cityStaticView(THREE,made.obj,made.door?.hinge);
            }
            built.set(o.id,{sig,...made,t:o.t});
        }
        for(const [id,b] of built)if(!seen.has(id)){b.dispose?.();dispose(b.obj);built.delete(id);}
        if(streets)buildCorners(roadsSig+areasSig+P.live.corners.length);
        // Doors: the same array object (odd jobs keep it), refilled.
        doors.length=0;
        for(const o of items){const b=built.get(o.id);if(!b)continue;if(b.door)doors.push(b.door);}
        venues.reset([...doors,...pitDoors]);
        facades=!opened?[]:items.filter(item=>item.t==='building'||item.t==='model'&&P.dims(item).solid).map(item=>{
            const o=item.t==='model'?{...P.dims(item),...item}:item;
            const entry=built.get(o.id),{obj,door}=entry;
            return {o,obj,room:door?.room,boxes:cityFacadeBoxes(THREE,o,obj.userData.roof),entry};
        });
        const groups={lamp:[],pole:[],bench:[],bin:[],planter:[],table:[],crossing:[]};
        if(ukraine)for(const k of Object.keys(ukraine.streetKinds))groups[k]=[];
        for(const o of items)if(groups[o.t])groups[o.t==='lamp'&&cityLampPose(P,o).pole?'pole':o.t].push(o);
        for(const kind of Object.keys(groups)){
            if(!opened)groups[kind]=[];
            const sig=JSON.stringify(groups[kind])+areasSig+roadsSig;
            if(smallSig[kind]!==sig){smallSig[kind]=sig;buildSmall(kind,groups[kind]);}
        }
        boards=items.filter(o=>o.t==='board');
        ukraine?.apply(opened?items:[]);
        real.apply(opened?layout:{...layout,items:[],plants:[]});
        buildPlants(layout.plants||[]);
        // Solid things for collision.js.
        obstacles=[...extraCars,...real.obstacles()];
        for(const o of items){
            if(o.t==="area")obstacles.push(...built.get(o.id).cars);
            const K=smallKinds[o.t];
            if(K?.solid){const s=K.solid,[ox,oz]=s.dz?P.rot(0,s.dz,o.r||0):[0,0];obstacles.push(s.r?{x:o.x,z:o.z,r:s.r}:{x:o.x+ox,z:o.z+oz,hw:s.hw,hd:s.hd,rot:o.r});}
            else if(o.t==='building'&&built.get(o.id).door?.room)obstacles.push(...built.get(o.id).door.room.plan.obstacles);
            else if(o.t==='building')obstacles.push({x:o.x,z:o.z,hw:o.w/2+.06,hd:o.d/2+.06,rot:o.r,id:o.id});
            else if(o.t==='model'){const M=P.models.get(o.m);if(M.solid)obstacles.push({x:o.x,z:o.z,hw:M.w/2*.92,hd:M.d/2*.92,rot:o.r,id:o.id});}
            else if(o.t==='fountain')obstacles.push({x:o.x,z:o.z,r:3.14});
            else if(o.t==='board')obstacles.push({x:o.x,z:o.z,hw:BD.w/2+.06,hd:BD.d/2+.06,rot:o.r});
            else if(o.t==='sign')obstacles.push({x:o.x,z:o.z,r:.12});
        }
        for(const p of layout.plants||[]){const K=P.plantKinds[p[0]];if(K.solid)obstacles.push({x:p[1],z:p[2],r:K.src==='rock'?1.1*P.plantLook(p).s:K.solid});}
        lanesMerge?.later(0);rootMerge?.later(0);
    }
    // Parks, the market and the new street, each built when the resident comes near (city-parts.js).
    const parts=typeof createCityParts==='function'?createCityParts(THREE,{scene,mobile,shared,gltf,ground,surface,tex,P,earth,hero,walkTo,camera,plants:plantModels}):null;
    // The school's yard, classroom and lessons (school.js), if it is loaded.
    const school=typeof createSchool==='function'?createSchool(THREE,{root,ground,surface,mobile,gltf,
        find:()=>{const o=current?.items.find(i=>i.t==='building'&&i.s==='school');return o&&{item:o,door:built.get(o.id)?.door};}}):null;
    function setLayout(layout){P.setLayout(layout);apply(P.layout);school?.relayout();}
    apply(P.layout);school?.relayout();
    // Lift of each piece above everything around it is recomputed when the layout changes.

    // ---------- bridge ----------
    {
        const {B0,bdir,bridge,deckY}=P,len=bdir.len+1,ang=Math.atan2(bdir.x,bdir.z);
        const g=new THREE.Group();g.position.set(B0[0]+bdir.x*bdir.len/2,0,B0[1]+bdir.z*bdir.len/2);g.rotation.y=ang;lanes.add(g);
        // The brick bridge into town: three arches built here in code (drawn for the game), the big
        // one over the river. Its size is plan.viaduct: half width V.half, side arches out to V.side,
        // brickwork to V.end; its top is the road's bed.
        const V=P.viaduct,top=deckY-.03,bottom=V.y0,dt=V.at-bdir.len/2;
        const arches=[[0,3.6,top-4.9],[6.65,1.95,top-3.95],[-6.65,1.95,top-3.95]].sort((p,q)=>q[0]-p[0]);
        const wall=new THREE.Shape();
        wall.moveTo(-V.end,bottom);wall.lineTo(-V.end,top);wall.lineTo(V.end,top);wall.lineTo(V.end,bottom);
        for(const [c,r,spring] of arches){
            wall.lineTo(c+r,bottom);wall.lineTo(c+r,spring);wall.absarc(c,spring,r,0,Math.PI,false);wall.lineTo(c-r,bottom);
        }
        wall.closePath();
        // One repeat of the brick photo (12 courses) is BRICK metres.
        const BRICK=1.5,parts=[];
        const wallGeo=new THREE.ExtrudeGeometry(wall,{depth:V.half*2,bevelEnabled:false,curveSegments:12});
        wallGeo.translate(0,0,-V.half);
        {const uv=wallGeo.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/BRICK,uv.getY(i)/BRICK);}
        parts.push(wallGeo);
        // A ring of upright bricks round every arch, 4 cm proud of the wall; it lines the vault too.
        for(const [c,r,spring] of arches){
            const ring=new THREE.Shape(),out=r+.42,inn=r-.03,deep=V.half+.04;
            ring.absarc(0,0,out,0,Math.PI,false);ring.lineTo(-inn,0);ring.absarc(0,0,inn,Math.PI,0,true);ring.closePath();
            const geo=new THREE.ExtrudeGeometry(ring,{depth:deep*2,bevelEnabled:false,curveSegments:16});
            geo.translate(0,0,-deep);
            const at=geo.attributes.position,n=geo.attributes.normal,uv=geo.attributes.uv;
            for(let i=0;i<at.count;i++){
                const x=at.getX(i),y=at.getY(i),face=Math.abs(n.getZ(i))>.5;
                uv.setXY(i,(face?Math.hypot(x,y)-inn:at.getZ(i))/BRICK,Math.atan2(Math.max(0,y),x)*r/BRICK);
            }
            geo.translate(c,spring,0);parts.push(geo);
        }
        const brickGeo=new THREE.BufferGeometry();
        for(const [name,size] of [['position',3],['normal',3],['uv',2]]){
            const all=new Float32Array(parts.reduce((k,q)=>k+q.attributes[name].array.length,0));let k=0;
            for(const q of parts){all.set(q.attributes[name].array,k);k+=q.attributes[name].array.length;}
            brickGeo.setAttribute(name,new THREE.BufferAttribute(all,size));
        }
        for(const q of parts)q.dispose();
        brickGeo.rotateY(-Math.PI/2);brickGeo.translate(0,0,dt);
        // Пока фото кирпича не скачалось, мост одноцветный, а не чёрный (так же, как дома в skyline.js).
        const photo=lambert({map:tex('decor/large_red_bricks.jpg'),color:0xb4b0b2,side:THREE.DoubleSide});
        const brick=new THREE.Mesh(brickGeo,lambert({color:0x7d4a3c,side:THREE.DoubleSide}));
        brick.onBeforeRender=()=>{if(photo.map.version>0){brick.material.dispose();brick.material=photo;brick.onBeforeRender=()=>{};}};
        brick.name='town-bridge';brick.castShadow=brick.receiveShadow=true;brick.matrixAutoUpdate=true;g.add(brick);
        // A pale stone band under the road and a low stone kerb along both edges.
        const stone=merger(),rail=merger(),L=V.end*2-.6,off=V.half-.22;
        stone.box(V.half*2+.36,.28,V.end*2+.2,0,top-.5,dt,0,2.5);
        for(const s of [-1,1])stone.box(.36,.22,V.end*2,s*(V.half-.18),top+.1,dt,0,2.5);
        stone.mesh(mat.stone,g).matrixAutoUpdate=true;
        for(const s of [-1,1]){
            rail.box(.07,.07,L,s*off,deckY+1.05,dt);rail.box(.05,.05,L,s*off,deckY+.55,dt);
            for(let z=-L/2;z<=L/2+.01;z+=L/Math.round(L/1.6))rail.box(.06,1.08,.06,s*off,deckY+.54,dt+z);
        }
        rail.mesh(mat.iron,g).matrixAutoUpdate=true;
    }

    // ---------- signs: «Центр →» at the edge of the plot, a welcome sign at the town ----------
    function signTexture(lines,bg='#2f5d46'){
        const c=document.createElement('canvas');c.width=512;c.height=180;const g=c.getContext('2d');
        g.fillStyle=bg;g.fillRect(0,0,512,180);g.strokeStyle='#fff';g.lineWidth=8;g.strokeRect(10,10,492,160);
        g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';
        lines.forEach(([t,size],k)=>{g.font=`700 ${size}px system-ui,sans-serif`;WalkSigns.text(g,t,size,256,(k+.5)*180/lines.length+4,460,'#fff');});
        const tx=new THREE.CanvasTexture(c);tx.colorSpace=THREE.SRGBColorSpace;tx.anisotropy=4;return tx;
    }
    const posts=[];   // столбы с табличками: уходят из кадра, когда заслоняют комнату (updateView)
    function signpost(x,z,ry,texture,w=1.6,parent=root){
        const g=new THREE.Group();g.position.set(x,ground(x,z),z);g.rotation.y=ry;parent.add(g);
        const pole=new THREE.Mesh(new THREE.CylinderGeometry(.05,.05,2.4,6),mat.iron);pole.position.y=1.2;
        const face=lambert({map:texture});
        const plate=new THREE.Mesh(new THREE.BoxGeometry(w,w*180/512,.05),[mat.iron,mat.iron,mat.iron,mat.iron,face,face]);plate.position.y=2.1;
        g.add(pole,plate);
        if(parent===root)posts.push({t:'sign',obj:g,at:new THREE.Box3(new THREE.Vector3(x-.4,g.position.y,z-.4),new THREE.Vector3(x+.4,g.position.y+2.4,z+.4))});
        return g;
    }
    // На обочине у выезда на мост: раньше столб стоял посреди асфальта (23.12.2026).
    signpost(-10.8,18.5,Math.PI*.15,signTexture([['ЦЕНТР  →',64],['город, площадь, работа',30]]),1.6,lanes);
    signpost(S.x0-1,S.z-S.half-1.2,Math.PI/2,signTexture([['Добро пожаловать',38],['в город ЦЕНТР',52]],'#7a3b4a'),2.4);

    // ---------- dirt roads to every district ----------
    // Always shown (each piece is culled on its own), unlike the town, which hides far away.
    const trails=new THREE.Group();trails.name='city-trails';scene.add(trails);
    const hard=['asphalt','lane','path'],boxOf=(pts,m)=>[Math.min(...pts.map(p=>p.x))-m,Math.max(...pts.map(p=>p.x))+m,Math.min(...pts.map(p=>p.z))-m,Math.max(...pts.map(p=>p.z))+m];
    const within=(b,x,z)=>!!b&&b[0]<=x&&x<=b[1]&&b[2]<=z&&z<=b[3],mainBox=boxOf(P.roads[0].samples,P.roads[0].half);
    for(const r of [...P.dirt,...P.drives]){
        const s=r.samples;let run=[];
        // Under asphalt, paving and the parent dirt road (at least 35 cm in from their edge) the
        // dirt is sunk 30 cm below the ground: they cover it, and the dirt starts at their kerb.
        const parent=P.dirt.find(q=>q.to===r.from)||P.drives.find(q=>q!==r&&q.to===r.from);
        const parentBox=parent&&boxOf(parent.samples,parent.half);
        dirtTuck=(x,z)=>{
            const m=-.35;
            if(within(mainBox,x,z)&&P.lineGap(P.roads[0].samples,x,z)-P.roads[0].half<m)return .3;
            if(within(parentBox,x,z)&&P.lineGap(parent.samples,x,z)-parent.half<m)return .3;
            if(!within(P.live.box,x,z))return 0;
            for(const L of P.live.roads)if(hard.includes(L.kind)&&within(L.box,x,z)&&P.lineGap(L.samples,x,z)-L.half<m)return .3;
            for(const a of P.live.areas){const o=a.item;if(within(a.box,x,z)&&P.rectGap(o,o.w+2*m,o.d+2*m,x,z)<=0)return .3;}
            return 0;
        };
        const flush=()=>{for(let k=0;k<run.length-1;k+=40)ribbon(run.slice(k,k+41),r.half,.035,dirtMat,3,3,-r.half,r.half,trails,true);run=[];};
        // Next to a bridge the road goes on up to the planks (the ground there is the deck),
        // so no strip of grass is left between the road and the bridge.
        const toward=(p,b)=>{const dx=b.x-p.x,dz=b.z-p.z,l=Math.hypot(dx,dz)||1,k=Math.max(0,l-.05)/l;return {x:p.x+dx*k,z:p.z+dz*k};};
        s.forEach((p,i)=>{
            if(p.bridge){if(run.length)run.push(toward(run[run.length-1],p));flush();return;}
            if(i&&s[i-1].bridge)run.push(toward(p,s[i-1]));
            run.push(p);
        });
        flush();
        // A road leaving the asphalt starts at its kerb; one leaving a dirt road gets a small
        // rounded flare there, so the corners are not cut square.
        if(s.length>1&&parent){
            const ux=s[1].x-s[0].x,uz=s[1].z-s[0].z,ul=Math.hypot(ux,uz)||1;
            groundFan(s[0],ux/ul,uz/ul,r.half*1.25,.035,dirtMat,3,trails,0,Math.PI);
        }
        if(r.access){   // заезд к участку кончается полукругом, без указателя
            const e=s.at(-1),q=s.at(-2),l=Math.hypot(e.x-q.x,e.z-q.z)||1;
            groundFan(e,(e.x-q.x)/l,(e.z-q.z)/l,r.half,.035,dirtMat,3,trails,0,Math.PI);
            dirtTuck=null;continue;
        }
        const a=s[Math.min(4,s.length-1)],b=s[Math.min(6,s.length-1)],ang=Math.atan2(b.x-a.x,b.z-a.z);
        const nx=Math.cos(ang),nz=-Math.sin(ang);
        signpost(a.x+nx*(r.half+.9),a.z+nz*(r.half+.9),ang+Math.PI/2,signTexture([['→ '+r.to,r.to.length>13?44:54]],'#5a4632'),1.7,trails);
        dirtTuck=null;
    }
    // Wooden bridges where a dirt road crosses a stream.
    for(const b of P.bridges){
        if(b.stone)continue;
        const len=b.dir.len+1.2,g=new THREE.Group();
        g.position.set((b.a[0]+b.b[0])/2,0,(b.a[1]+b.b[1])/2);g.rotation.y=Math.atan2(b.dir.x,b.dir.z);trails.add(g);
        const wood=merger();
        for(let z=-len/2;z<len/2;z+=.5)wood.box(b.half*2,.12,.46,0,b.y-.06,z+.25,0,1);
        for(const sd of [-1,1]){
            wood.box(.12,.12,len,sd*(b.half-.1),b.y+.95,0,0,1);
            wood.box(.18,.22,len,sd*(b.half-.15),b.y-.2,0,0,1);
            for(let z=-len/2+.3;z<=len/2-.2;z+=1.6){
                wood.box(.12,1.0,.12,sd*(b.half-.1),b.y+.45,z,0,1);
                const legH=b.y-riverLevel+1.6;wood.box(.2,legH,.2,sd*(b.half-.35),b.y-.2-legH/2,z,0,1);
            }
        }
        wood.mesh(plankMat,g).matrixAutoUpdate=true;
    }
    // Every dirt road ends on a little round square with the district's sign.
    for(const e of P.ends){
        groundFan(e,1,0,e.r,.04,dirtMat,3,trails,0,Math.PI*2);
        const s=P.endSign(e);signpost(s.x,s.z,s.yaw,signTexture([[e.name,e.name.length>13?46:58]],'#2f5d46'),1.9,trails);
    }

    // ---------- the notice board button and window ----------
    const css=document.createElement('style');css.textContent=`
#city-act{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 84px);z-index:6;
 border:0;border-radius:999px;padding:10px 18px;min-height:44px;background:#fbfaf3;color:#24302a;font:700 15px system-ui;box-shadow:0 3px 12px #0004}
#city-board{border:0;border-radius:16px;padding:0;width:min(440px,94vw);max-height:90dvh;background:#fbfaf3;color:#24302a;overflow:auto}
#city-board::backdrop{background:#14231bcc}
#city-board header{position:static!important;display:flex;align-items:center;gap:8px;padding:12px 12px 6px 16px;background:none!important;box-shadow:none!important}
#city-board h2{margin:0;font-size:19px;flex:1}
#city-board header button{width:40px;height:40px;padding:0;border-radius:50%;font-size:22px;background:#eef1e8}
#city-board .cb-body{padding:4px 16px 16px;display:flex;flex-direction:column;gap:8px;font-size:15px}
#city-board .cb-job{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#fff;border:1px solid #dfe3d6}
#city-board .cb-job b{font-size:22px}#city-board .cb-job small{display:block;color:#6b776d}
#city-board .cb-job i{margin-left:auto;font-style:normal;font-size:12px;font-weight:700;color:#8a6d1f;background:#fbefc8;border-radius:999px;padding:3px 9px}
#city-fade{position:fixed;inset:0;background:#120d08;opacity:0;pointer-events:none;z-index:7}
#city-fade.clinic{background:radial-gradient(ellipse at 25% 8%,#f9ffef,#bcdeda 46%,#608b8a)}
#city-fade.clinic::before{content:"+";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font:bold 105vmin/1 system-ui;color:#fff4}
#city-inside{border:0;border-radius:16px;padding:18px 18px 16px;width:min(380px,90vw);background:#fbfaf3;color:#24302a;text-align:center}
#city-inside::backdrop{background:transparent}
#city-inside h2{margin:0 0 8px;font-size:21px}#city-inside p{margin:0 0 14px;font-size:15px;line-height:1.4}
#city-inside button{border:0;border-radius:999px;padding:11px 20px;min-height:44px;background:#2f6f4f;color:#fff;font:700 15px system-ui}
body:has(#landscape-menu:not([hidden])) #city-act,body:has(#build-bar:not([hidden])) #city-act{display:none}`;
    document.head.append(css);
    const act=document.createElement('button');act.type='button';act.id='city-act';act.hidden=true;act.textContent='📋 Доска объявлений';document.body.append(act);
    const dlg=document.createElement('dialog');dlg.id='city-board';dlg.setAttribute('aria-label','Доска объявлений');
    dlg.innerHTML=`<header><h2>Доска объявлений</h2><button type="button" aria-label="Закрыть">×</button></header>
<div class="cb-body"></div>`;
    document.body.append(dlg);
    // The service and delivery jobs are attached by their own modules later.
    new MutationObserver(()=>{
        if(!dlg.open||!globalThis.WalkPanels)return;
        const list=dlg.querySelector('.cb-body');
        const groups=[
            ['mail','Помощь',[list.querySelector('#odd-job'),list.querySelector('#litter-job')]],
            ['ambulance','Службы',[list.querySelector('.cb-services')]]
        ];
        if(groups[1][2][0])WalkPanels.pages(dlg,dlg.querySelector('header'),groups);
        dlg.scrollTop=0;
    }).observe(dlg,{attributes:true,attributeFilter:['open']});
    dlg.querySelector('header button').onclick=()=>dlg.close();
    dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});


    // ---------- going into a building ----------
    const fade=document.createElement('div');fade.id='city-fade';document.body.append(fade);
    const inside=document.createElement('dialog');inside.id='city-inside';document.body.append(inside);
    const blurbs={shop:['🛒','Внутри полки с продуктами. Скоро здесь можно будет работать продавцом и покупать товары.'],
        cafe:['☕','Пахнет кофе и булочками. Скоро здесь можно будет работать официантом.'],
        bakery:['🥐','Пахнет свежим хлебом. Скоро здесь можно будет покупать булочки и работать пекарем.'],
        office:['🗂️','Столы, компьютеры и шкафы с папками. Скоро здесь появится офисная работа.'],
        hospital:['🏥','Чистый светлый холл и стойка регистрации. Скоро здесь можно будет помогать врачам.'],
        police:['🚓','Дежурный полицейский за стойкой улыбается: «Здравствуй! Если потерялся питомец или нужна помощь — звони 102».'],
        fire:['🚒','Блестящие красные машины, шлемы и рукава на стене. Пожарные всегда наготове. Телефон пожарных — 101.'],
        school:['🎒','Светлые классы и доска с мелом. Скоро здесь можно будет учиться.'],
        post:['📦','Отделение почты: окошки, весы и полки с посылками. Здесь можно получить и отправить посылку.']};
    let visit=null,goal=null,doorNear=null;
    // Жилые дома: в квартиры входят через свой подъезд (apartment-life.js), а частный дом заперт.
    // Значок «войти» у него вёл в пустое окно с одной кнопкой «выйти».
    const opens=d=>d.room||d.b.s!=='house';
    const ease=t=>t<.5?2*t*t:1-2*(1-t)*(1-t);
    const spotAt=(d,k)=>({x:d.x+d.ox*k,z:d.z+d.oz*k});
    function enter(d){fade.classList.toggle('clinic',d.b.s==='hospital');visit={d,step:'approach',t:0};goal=spotAt(d,1.35);act.hidden=true;}
    function leave(){
        if(visit?.step!=='inside')return;
        inside.oncancel=null;
        inside.close();
        visit.step='exit';visit.t=0;visit.jump=true;
    }
    act.onclick=()=>{
        if(doorNear?.room)walkTo(spotAt(doorNear,-1.6));
        else if(doorNear)enter(doorNear);
        else dlg.showModal();
    };
    function turnTo(body,yaw,dt){if(!body)return;const d=yaw-body.rotation.y;body.rotation.y+=Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,dt*8);}
    function runScene(dt,p,body){
        const S=visit,d=S.d;S.t+=dt;
        const inward=Math.atan2(-d.ox,-d.oz)+Math.PI,outward=Math.atan2(d.ox,d.oz)+Math.PI;
        if(S.step==='approach'){
            if(Math.hypot(p.x-goal.x,p.z-goal.z)<.12||S.t>8){S.step='open';S.t=0;goal=null;}
        }else if(S.step==='open'){
            turnTo(body,inward,dt);
            d.open=ease(Math.min(1,S.t/.7));
            if(S.t>.75){S.step='in';S.t=0;goal=spotAt(d,-1.6);}
        }else if(S.step==='in'){
            const depth=-((p.x-d.x)*d.ox+(p.z-d.z)*d.oz);
            fade.style.opacity=Math.max(0,Math.min(1,(depth+.6)/1.4));
            if(depth>.95||S.t>4){
                fade.style.opacity=1;S.step='inside';S.t=0;goal=null;d.open=0;entered(d.b.s);
                if(d.b.s==='school'&&school){school.enter(leave);return;}
                const [e,text]=blurbs[d.b.s]||['🚪',''];
                // City services (clinic.js, police.js, appliances.js…) can show their own room.
                inside.classList.remove('tiles');
                if(!globalThis.cityInside?.[d.b.s]?.(inside,leave,d.b)){
                    inside.innerHTML=`<h2>${e} ${d.b.name}</h2><p>${text}</p><button type="button">🚪 Выйти на улицу</button>`;
                    inside.querySelector('button').onclick=leave;
                }
                inside.oncancel=ev=>{ev.preventDefault();leave();};
                inside.showModal();
            }
        }else if(S.step==='inside'){
            fade.style.opacity=1;
        }else if(S.step==='exit'){
            if(S.jump){S.jump=false;const q=spotAt(d,-.7);p.x=q.x;p.z=q.z;if(body)body.rotation.y=outward;}
            d.open=ease(Math.min(1,S.t/.6));
            fade.style.opacity=Math.max(0,1-S.t/.6);
            if(S.t>.6){S.step='out';S.t=0;goal=spotAt(d,2.2);}
        }else if(S.step==='out'){
            fade.style.opacity=0;
            if(Math.hypot(p.x-goal.x,p.z-goal.z)<.12||S.t>5){S.step='close';S.t=0;goal=null;}
        }else if(S.step==='close'){
            d.open=1-ease(Math.min(1,S.t/.6));
            if(S.t>.6){d.open=0;visit=null;}
        }
    }

    // Задания (quests.js) узнают, что житель вошёл в здание: в комнату ногами или в окно службы.
    const entered=kind=>dispatchEvent(new CustomEvent('city-enter',{detail:{kind}}));
    let time=0,showAll=false,lastRoom=null,away=false;
    function update(dt,p,body){
        homes.update(p,dt);
        lightWindows(Math.max(0,Math.min(1,(.75-(globalThis.WorldWeather?.uniforms.wxDay.value??1))/.5)));
        if(!away)windowLife.update(p,windowLight);
        if(current?.east)parts?.update(dt,p);   // без кварталов в раскладке и частей нет
        if(visit)runScene(dt,p,body);
        school?.update(dt,p);
        for(const d of doors)if(!d.room)d.hinge.rotation.y=d.open*1.65;
        venues.update(dt,p,showAll||!!visit);
        if(venues.active!==lastRoom){lastRoom=venues.active;if(lastRoom)entered(lastRoom.item.s);}
        time+=dt;roadClock.value=time;followRuts();
        const far=!showAll&&Math.hypot(p.x-Math.max(40,Math.min(250,p.x)),p.z-8)>240;root.visible=!far&&(!away||showAll);
        if(far||showAll){act.hidden=true;doorNear=null;if(far)return;}
        details.clock.value=time;
        if(showAll||venues.active||homes.active){act.hidden=true;doorNear=null;return;}
        // The board button shows in front of any notice board.
        const near=boards.some(o=>{const fx=o.x+Math.sin(o.r)*1.2,fz=o.z+Math.cos(o.r)*1.2;return Math.hypot(p.x-fx,p.z-fz)<3.6;});
        doorNear=null;
        if(!near&&!visit)for(const d of doors){
            const out=(p.x-d.x)*d.ox+(p.z-d.z)*d.oz,side=Math.abs(-(p.x-d.x)*d.oz+(p.z-d.z)*d.ox);
            if(out>-.2&&out<3.2&&side<2.2&&opens(d)){doorNear=d;break;}
        }
        const label=doorNear?'🚪 Войти: '+doorNear.b.name:'📋 Доска объявлений';
        const show=!visit&&(near||!!doorNear);
        if(globalThis.WorldPins&&show){
            // E3: круглый значок у самой двери (с картинкой вывески) или у доски, а не кнопка вверху.
            const board=!doorNear&&boards.find(o=>Math.hypot(p.x-o.x-Math.sin(o.r)*1.2,p.z-o.z-Math.cos(o.r)*1.2)<3.6);
            const kind=doorNear&&globalThis.WalkSigns?.pictureFor?.(doorNear.b.s,doorNear.b.name);
            const img=doorNear?(kind&&WorldPins.signPicture(kind,'#'+(doorNear.b.sign??0x2f6f4f).toString(16).padStart(6,'0'))):WorldPins.signPicture('board');
            const at=doorNear?{x:doorNear.x+doorNear.ox*.4,y:ground(doorNear.x,doorNear.z)+1.7,z:doorNear.z+doorNear.oz*.4}:board?{x:board.x,y:ground(board.x,board.z)+2.4,z:board.z}:null;
            WorldPins.set(act,{icon:img?'':'door',img:img||'',label,soft:true,at});
        }else if(!globalThis.WorldPins&&act.textContent!==label)act.textContent=label;

        if(act.hidden===show)act.hidden=!show;
    }
    // Picking for the developer mode: which item a ray hits (houses, fountains, small things).
    function pickRay(ray){
        const hits=ray.intersectObjects([...root.children,...lanes.children],true);
        for(const h of hits){
            let o=h.object;
            if(o.isInstancedMesh&&o.userData.ids)return o.userData.ids[h.instanceId];
            while(o&&!o.userData.cityItem)o=o.parent;
            if(o&&o.userData.cityItem){const item=current.items.find(i=>i.id===o.userData.cityItem);if(item&&item.t!=='road'&&item.t!=='area')return item.id;}
        }
        return null;
    }
    // Герой на другой территории (zones.js): дома города не рисуются и отдают память видеокарты.
    // Стены дома для вида издали (skyline.js): то же фото и цвет, что у makeBuilding.
    function wallLook(o){
        const st=P.styles[o.s]||P.styles.house,wall=o.wall||st.wall;
        if(!/^(sin-flat|apt-)/.test(o.id||''))return {key:wall,map:tex('decor/'+wall+'.jpg'),color:brighten[wall]||0xffffff,size:wallTile(wall,st.wallSize||2)};
        const panels=Number(o.id.slice(-1))%2===1;
        return panels?{key:'panels',map:tex('city/plaster.webp'),color:new THREE.Color(1.12,1.04,.86),size:3}:
            {key:'silicate',map:tex('city/silicate.webp'),color:new THREE.Color(1.02,1,.94),size:2.2};
    }
    const skylineRoofs=()=>({flat:tex('roof/grey_roof_01_diff.jpg'),tile:tex('roof/clay_roof_tiles_02_diff.jpg')});
    function setAway(on){
        away=on;root.userData.zoneAway=on;root.visible=!on;
        if(opened===on){opened=!on;if(on){homes.close();globalThis.farMemory?.leave(root);}apply(current);if(on){dropModels();venues.drop();globalThis.walkBirds?.forget();}}
    }
    return {setAway,get ready(){return !loading;},wallLook,skylineRoofs,addPitRoom,updateView,merges:{root:rootMerge,lanes:lanesMerge},setClinic:venues.setClinic,get room(){return venues.active;},get boards(){return boards;},pickVenue:venues.pick,homes,parts,
        floorAt:(x,z)=>homes.floorAt(x,z)??venues.floorAt(x,z)??globalThis.CityBuild?.floorAt(x,z)??pitFloor(x,z),
        // Where the evening lamp of the building you are inside hangs (sky-light.js).
        get venueLight(){
            const a=venues.active;
            return a?a.light??={x:a.item.x,z:a.item.z,deck:venues.floorAt(a.item.x,a.item.z)??0,high:3,power:1.2,size:Math.hypot(a.item.w,a.item.d)/2+1}:null;
        },
        // Днём лампы горят слабее, но горят: без них стены в тени были серыми.
        get venueDaylight(){
            const a=venues.active,light=a&&this.venueLight;
            return light?a.daylight??={...light,power:.75}:null;
        },
        windowLife,get venue(){return homes.active?{s:'apartment'}:venues.active?.item;},root,lanes,update,roadSplash,collide:P.collide,board:dlg,doors,setLayout,pickRay,surface,school,preview,disposePreview:dispose,
        // While going in or out of a house, its own walls let the resident through the door.
        get cars(){return obstacles.filter(o=>o.mesh&&o.model);},
        addCar(slot){extraCars.push(slot);obstacles.push(slot);},
        get obstacles(){
            const room=homes.active;
            const list=room?obstacles.filter(o=>o.id!==room.o.id).concat(room.plan.obstacles):
                visit&&visit.step!=='approach'?obstacles.filter(o=>o.id!==visit.d.id):obstacles;
            const all=school?list.concat(school.obstacles):list;
            return parts?.live.size?all.concat(parts.obstacles):all;
        },
        set showAll(v){showAll=!!v;},get showAll(){return showAll;},
        get busy(){return !!visit;},get goal(){return goal;}};
}
