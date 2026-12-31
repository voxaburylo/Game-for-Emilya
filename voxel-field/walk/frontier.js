'use strict';

// Version 1. World positions in metres; a chunk starts at (32 * index - .5).
// Integer coordinates identify trees independently of who visits a chunk first.
function slideAround(x,z,oldX,oldZ,cx,cz,radius){
    const ox=x-cx,oz=z-cz,d=Math.hypot(ox,oz);
    if(d>=radius-1e-7)return null;
    // At a head-on contact radial projection alone erases every subsequent step.
    // Use the untravelled part of this short step to slide along the rim.
    const dx=x-oldX,dz=z-oldZ,length=Math.hypot(dx,dz);
    let nx=d>1e-6?ox/d:1,nz=d>1e-6?oz/d:0;
    if(length>1e-6){
        const side=nx*dz-nz*dx;
        const arc=Math.min(length,radius-d)*.82/radius*(side< -1e-8?-1:1);
        const c=Math.cos(arc),s=Math.sin(arc);
        [nx,nz]=[c*nx-s*nz,s*nx+c*nz];
    }
    return {x:cx+nx*radius,z:cz+nz*radius};
}

function createFrontier(world){
    const size=32,limit=4096,types=['forest_oak','forest_birch','forest_pine','forest_spruce','wild_rock'];
    // world.heights may cover a larger box than the valley (a district estate, homestead.js):
    // «home» is the valley plus that estate only; the rest of the box is ordinary wild land.
    const west=world.x-.5,north=world.z-.5;
    const V=world.valley||world,vw=V.x-.5,vn=V.z-.5,ve=vw+V.width-1,vs=vn+V.depth-1,E=world.estate||null;
    const home=(x,z)=>x>=vw&&x<=ve&&z>=vn&&z<=vs||!!E&&x>=E.x0-.5&&x<=E.x1+.5&&z>=E.z0-.5&&z<=E.z1+.5;
    // No trees on the house pads of district plots, whoever lives there (homestead.js).
    const padClear=(x,z)=>reserved(x,z)||typeof estatePadAt==='function'&&estatePadAt(x,z,1);
    const within=(x,z)=>Math.abs(x)<=limit&&Math.abs(z)<=limit;
    const mix=(a,b,t)=>a+(b-a)*t;
    function smooth(a,b,x){const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);}
    // Match the summit lattice and main river of district/wilderness.lua.
    function hash(x,z,n){
        const v=((x*928371+z*52213+x*z*17+n*19391)%65521+65521)%65521;
        return (v*(v+31)+173)%65521;
    }
    // «Грибная гора»: отдельная лесистая гора с мягкими склонами к северу от дома.
    // На склонах под елями растут грибы (mushrooms.js), макушка выше леса — каменистая.
    const mushroomMount={x:-105,z:-222,r:62,top:47};
    function mountLift(x,z){
        const m=mushroomMount,d=Math.hypot(x-m.x,z-m.z)/m.r;
        if(d>=1)return 0;
        const t=1-d*d,rough=1+.05*Math.sin(x*.09+z*.05)+.04*Math.cos(z*.12-x*.07);
        return 8.6+(m.top-8.6)*t*t*rough;
    }
    const summits=[[-42,72,43],[-59,92,47],[32,79,45],[46,105,55],[-37,130,56],[57,47,31],[-85,-82,52],[84,-57,49],[-73,43,38]];
    let lastX,lastZ,peaks=[];
    // Far from the home valley a vertex height depends only on its position and the
    // town plan, yet the ground, grass and trees ask for the same metre vertices
    // again and again (a big share of a tablet's work when walking). Remember them.
    const vertexMemo=new Map();let memoPlan=-1;
    function heightVertex(x,z){
        if(home(x,z))return .5+.5*world.heights[Math.round(z-north)*world.width+Math.round(x-west)];
        const plan=typeof cityPlan==='undefined'?0:cityPlan.revision;
        if(plan!==memoPlan||vertexMemo.size>150000){vertexMemo.clear();memoPlan=plan;}
        // Only half-metre vertices of the streamed ground, and only beyond the rim
        // blend (15 m), where the valley's editable heights play no part.
        const memo=x-Math.floor(x)===.5&&z-Math.floor(z)===.5&&
            Math.hypot(x-Math.max(vw,Math.min(ve,x)),z-Math.max(vn,Math.min(vs,z)))>=15;
        const mk=memo?(z+4096.5)*16384+x+4096.5:0;
        if(memo){const v=vertexMemo.get(mk);if(v!==undefined)return v;}
        const y=shapedVertex(x,z);
        if(memo)vertexMemo.set(mk,y);
        return y;
    }
    // The developer's relief brush changed the ground in a box: drop what was remembered there.
    function forget(x0,z0,x1,z1){
        for(let z=Math.floor(z0)+.5;z<=z1;z++)for(let x=Math.floor(x0)+.5;x<=x1;x++)vertexMemo.delete((z+4096.5)*16384+x+4096.5);
    }
    // Автодром на «Дальних лугах» (race-track.js): луг выровнен, трассы со своим рельефом.
    let pit;
    function shapedVertex(x,z){
        // Inside the designed pit the profile replaces the old hills entirely.
        // Do not regenerate mountains and streams for each blasted vertex.
        const profile=pit&&quarryNear(x,z)&&quarryPolar(x,z).r<57;
        const y=pitElevation(x,z,profile?quarryPlan.level:plainVertex(x,z),pit);
        return typeof raceTrackShape==='function'?raceTrackShape(x,z,y,plainVertex):y;
    }
    function plainVertex(x,z){
        const cx=Math.floor(x/86),cz=Math.floor(z/86);
        if(cx!==lastX||cz!==lastZ){
            lastX=cx;lastZ=cz;peaks=[];
            for(let j=cz-1;j<=cz+1;j++)for(let i=cx-1;i<=cx+1;i++){
                const px=i*86+16+hash(i,j,2)%54,pz=j*86+15+hash(i,j,5)%54;
                if(Math.abs(px)>80||Math.abs(pz)>125)peaks.push([px,pz,33+hash(i,j,9)%28]);
            }
            for(const p of summits)if(Math.abs(p[0]/86-cx)<2&&Math.abs(p[1]/86-cz)<2)peaks.push(p);
        }
        let h=9+1.7*Math.sin(x*.072+z*.032)+1.5*Math.cos(z*.056-x*.022);
        for(const [px,pz,elevation] of peaks){
            const dx=x-px,dz=z-pz;
            h=Math.max(h,elevation-Math.sqrt(.75*dx*dx+.68*dz*dz+1));
        }
        h=Math.max(h,mountLift(x,z));
        h+=.65*Math.sin(x*.11+z*.047)+.36*Math.cos(z*.131-x*.065);
        const channel=riverAxis(z);
        // Repeating tributaries cut side valleys and meet the main channel.
        const side=z-.27*Math.abs(x)-24*Math.sin(x*.014);
        const creek=Math.abs(side-320*Math.round((side-160)/320)-160);
        // Русло и ручьи с пологими берегами (riverBank в river.js); урез воды прежний.
        const keep=bridgeKeep(x,z),steep=keep>0?Math.min(h,1.8+.91*Math.max(0,Math.abs(x-channel)-2.4),2.8+creek*.74):0;
        const cut=riverBank(Math.abs(x-channel)-2.4-(riverLevel-1.8)/.91,x,z,.91,riverLevel-1.8);
        h=Math.min(h,riverSection(x,z,channel,cut),
            riverBank(creek-(riverLevel-2.8)/.74,x,z,.74,riverLevel-2.8));
        if(keep>0)h+=(steep-h)*keep;
        const rimX=Math.max(vw,Math.min(ve,x)),rimZ=Math.max(vn,Math.min(vs,z));
        const gap=Math.hypot(x-rimX,z-rimZ),blend=smooth(0,15,gap);
        const y=mix(.5+.5*world.heights[Math.round(rimZ-north)*world.width+Math.round(rimX-west)],h+.5,blend);
        if(typeof cityPlan==='undefined')return y;
        // Hills, hollows, rivers and road beds sculpted in the developer mode (city.js relief):
        // on top of everything, the town included; it fades out towards the home valley.
        return cityPlan.shape(x,z,y,gap)+cityPlan.reliefAt(x,z)*blend;
    }
    // Keep the pre-existing surface for every buildable lot, including the
    // estates that belong to other districts. Inactive estates also use this
    // generator when they are opened for the first time.
    const estates=typeof homeEstates==='undefined'?[]:homeEstates;
    function drainage(x,z){
        if(typeof slopeGrid==='undefined')return 0;
        const u=(x+300.5)/3,v=(z+300.5)/3;
        if(u<=0||v<=0||u>=200||v>=200)return 0;
        const i=Math.floor(u),j=Math.floor(v),a=slopeGrid[j],b=slopeGrid[j+1];
        const top=mix(a.charCodeAt(i),a.charCodeAt(i+1),u-i);
        const bottom=mix(b.charCodeAt(i),b.charCodeAt(i+1),u-i);
        return (mix(top,bottom,v-j)-98)/12*smooth(0,5,Math.min(u,v,200-u,200-v));
    }
    function mountainVertex(x,z){
        const y=heightVertex(x,z);
        // The highest road is below 23 m. Only sculpt the upper slopes, after
        // the road beds, bridge approaches and tributaries have been carved.
        if(y<=32)return y;
        let buffer=Math.max(vw-x,x-ve,vn-z,z-vs)-9;
        for(const e of estates){
            const d=Math.max(e.x0-x,x-e.x1,e.z0-z,z-e.z1);
            if(d<buffer)buffer=d;
        }
        if(buffer<=3)return y;
        // Mushroom spots are keyed by their coordinates below the 36.5 m
        // tree line. Keep the collecting belt, including its edge vertices.
        const m=mushroomMount;
        const forest=1-smooth(.92,1.16,Math.hypot(x-m.x,z-m.z)/m.r);
        const strength=smooth(32+6.5*forest,46+3*forest,y)*smooth(3,14,buffer)*smooth(2,11,trailDistance(x,z,true));
        if(!strength)return y;

        // Two crossing sets of folded ridges, wider on one axis. Bend their
        // crests over a longer distance to avoid parallel stripes. Use world
        // coordinates throughout, even where two original summits meet.
        const u=.173*x+.086*z+1.37*Math.sin(.076*z-.049*x);
        const v=.201*z-.103*x+1.08*Math.cos(.086*x+.053*z);
        const ridge=4.25*(.63-Math.abs(Math.sin(u)));
        const saddle=2.36*(.57-Math.abs(Math.sin(v)))+1.43*Math.sin(.59*v);
        const ledge=.27*Math.sin(2.4*u+1.72*v)+.11*Math.cos(5.1*u-1.2*v);
        return y+strength*(ridge+saddle+ledge+drainage(x,z)*(1-.94*smooth(39,43,y)*(1-forest)));
    }
    // Streamed terrain has metre vertices at half-integer coordinates. Keep
    // its edits sparse and in world space, independent of loaded chunk IDs.
    const depths=new Map(),pending=new Map(),maxNodes=8192;
    const key=(x,z)=>(Math.floor(z)+limit)*8192+Math.floor(x)+limit;
    const point=k=>({x:k%8192-limit+.5,z:Math.floor(k/8192)-limit+.5});
    let version=0,changed=[],bounds=null;
    // Земля под ковшом хранится отдельно от неглубоких временных колей.
    // Геометрия и коллизии используют те же вершины, в том числе на швах чанков.
    const digs=new Map(),touched=new Set();
    // Когда след/яму тронули (игровые минуты) и до какого времени уже затянули — см. earth.healRuts.
    const rutBorn=new Map(),digBorn=new Map();
    const digAt=(x,z)=>digs.get(key(x,z));
    function grade(x,z,delta,loose){
        const k=key(x,z);
        digs.set(k,{delta,loose});touched.add(k);digBorn.delete(k);
    }
    function liveVertex(x,z){
        const y=mountainVertex(x,z);
        if(home(x,z)||(!depths.size&&!digs.size))return y;
        return y+(digAt(x,z)?.delta||0)-(depths.get(key(x,z))||0);
    }
    function rutAt(x,z){
        const k=key(x,z);
        return pending.get(k)||depths.get(k)||0;
    }
    function press(x,z,d,cap,free){
        const ax=Math.floor(x+.5)-.5,az=Math.floor(z+.5)-.5,u=x-ax,v=z-az;
        let depth=0;
        for(let j=0;j<2;j++)for(let i=0;i<2;i++){
            const a=ax+i,b=az+j,w=(i?u:1-u)*(j?v:1-v);
            if(w<.001||home(a,b)||!within(a,b)||!free(a,b))continue;
            const prev=rutAt(a,b),next=Math.min(cap,prev+d*.5*w*(1-.72*prev/cap));
            if(next>prev+1e-7)pending.set(key(a,b),next);
            depth+=Math.max(prev,next)*w;
        }
        return depth;
    }
    function commit(){
        if(!pending.size&&!touched.size)return false;
        changed=Array.from(touched,point);touched.clear();
        for(const [k,d] of pending){
            depths.delete(k);depths.set(k,d);changed.push(point(k));rutBorn.delete(k);
            if(depths.size>maxNodes){
                const oldest=depths.keys().next().value;
                depths.delete(oldest);changed.push(point(oldest));
            }
        }
        bounds={x0:Infinity,z0:Infinity,x1:-Infinity,z1:-Infinity};
        for(const {x,z} of changed){
            bounds.x0=Math.min(bounds.x0,x-2);bounds.z0=Math.min(bounds.z0,z-2);
            bounds.x1=Math.max(bounds.x1,x+2);bounds.z1=Math.max(bounds.z1,z+2);
        }
        pending.clear();version++;return true;
    }
    // Колеи и ямы за краем долины тоже затягиваются (earth.healRuts): колея — за rutSpan
    // игровых минут, ямы и кучи техники — за digSpan. Глубина уменьшается равномерно.
    function fade(born,k,now,span){
        const b=born.get(k);
        if(!b){born.set(k,[now,now]);return 1;}
        const left=b[0]+span-now,was=b[0]+span-b[1];
        b[1]=now;
        return left<=0||was<=0?0:Math.min(1,left/was);
    }
    function heal(now,rutSpan=1440,digSpan=4320){
        if(!depths.size&&!digs.size)return false;
        changed=[];
        for(const [k,d] of depths){
            if(pending.has(k))continue;
            const r=fade(rutBorn,k,now,rutSpan);
            if(r>=1)continue;
            if(d*r<=.0005){depths.delete(k);rutBorn.delete(k);}else depths.set(k,d*r);
            changed.push(point(k));
        }
        for(const [k,e] of digs){
            const r=fade(digBorn,k,now,digSpan);
            if(r>=1)continue;
            if(r<=0||Math.abs(e.delta)*r<.001&&e.loose*r<.001){digs.delete(k);digBorn.delete(k);}
            else{e.delta*=r;e.loose*=r;}
            changed.push(point(k));
        }
        for(const k of rutBorn.keys())if(!depths.has(k))rutBorn.delete(k);
        if(!changed.length)return false;
        bounds={x0:Infinity,z0:Infinity,x1:-Infinity,z1:-Infinity};
        for(const {x,z} of changed){
            bounds.x0=Math.min(bounds.x0,x-2);bounds.z0=Math.min(bounds.z0,z-2);
            bounds.x1=Math.max(bounds.x1,x+2);bounds.z1=Math.max(bounds.z1,z+2);
        }
        version++;return true;
    }
    function restore(data,edits){
        digs.clear();touched.clear();digBorn.clear();rutBorn.clear();
        if(Array.isArray(edits))for(const r of edits){
            if(!Array.isArray(r))continue;
            const [k,delta,loose,b0,b1]=r;
            if(Number.isInteger(k)&&k>=0&&k<8192**2&&Number.isFinite(delta)&&Number.isFinite(loose)&&
               loose>=0&&delta-loose>=-8.001&&delta-loose<=.001){
                digs.set(k,{delta,loose});
                if(Number.isFinite(b0)&&Number.isFinite(b1)&&b1>=b0)digBorn.set(k,[b0,b1]);
            }
        }
        depths.clear();pending.clear();
        if(Array.isArray(data))for(const r of data.slice(-maxNodes)){
            if(!Array.isArray(r))continue;
            const [k,mm,b0,b1]=r;
            if(Number.isInteger(k)&&k>=0&&k<8192**2&&Number.isInteger(mm)&&mm>0&&mm<=220){
                depths.set(k,mm/1000);
                if(Number.isFinite(b0)&&Number.isFinite(b1)&&b1>=b0)rutBorn.set(k,[b0,b1]);
            }
        }
        version++;changed=[];bounds=null;
    }
    // Use the same two triangles as height(). A tyre folds the grass,
    // while a cut removes the turf across the actual face of the bank.
    function grassWear(x,z){
        if(!digs.size&&!depths.size)return 0;
        const ax=Math.floor(x+.5)-.5,az=Math.floor(z+.5)-.5,u=x-ax,v=z-az;
        const k=key(ax,az);
        function wear(j){
            const edit=digs.get(j);
            return Math.max((depths.get(j)||0)*118,edit?(Math.abs(edit.delta)+edit.loose)*24:0);
        }
        return u+v<=1?wear(k)*(1-u-v)+wear(k+1)*u+wear(k+8192)*v:
            wear(k+8193)*(u+v-1)+wear(k+8192)*(1-u)+wear(k+1)*(1-v);
    }
    const ruts={press,commit,heal,rutAt,restore,digAt,grade,grassWear,
        packDigs:()=>Array.from(digs,([k,d])=>{const b=digBorn.get(k);return b?[k,d.delta,d.loose,+b[0].toFixed(1),+b[1].toFixed(1)]:[k,d.delta,d.loose];}),
        pack:()=>Array.from(depths,([k,d])=>{const mm=Math.max(1,Math.round(d*1000)),b=rutBorn.get(k);return b?[k,mm,+b[0].toFixed(1),+b[1].toFixed(1)]:[k,mm];}),
        get version(){return version;},get changed(){return changed;},get bounds(){return bounds;}};
    function height(x,z,vertex=liveVertex){
        const deck=typeof cityPlan==='undefined'?null:cityPlan.deck(x,z);
        if(deck!==null)return deck;
        const ax=Math.floor(x+.5)-.5,az=Math.floor(z+.5)-.5,u=x-ax,v=z-az;
        const b=vertex(ax+1,az),c=vertex(ax,az+1);
        if(u+v<=1){const a=vertex(ax,az);return a+u*(b-a)+v*(c-a);}
        const d=vertex(ax+1,az+1);return d+(1-u)*(c-d)+(1-v)*(b-d);
    }
    // The dense forest («Густой лес») in the lowland west of the mountains: trees every
    // few metres and footpaths through it. The same numbers drive the ground shader.
    const grove={cx:-176,cz:-92,rx:38,rz:42};
    function groveMask(x,z){
        const d=Math.hypot((x-grove.cx)/grove.rx,(z-grove.cz)/grove.rz)+.10*Math.sin(x*.21+z*.13)+.07*Math.sin(z*.31-x*.17);
        return Math.max(1-smooth(.82,1,d),mountForest(x,z));
    }
    // Склоны «Грибной горы» — тоже густой лес (чуть реже, чем бор), до границы леса.
    function mountForest(x,z){
        const m=mushroomMount,d=Math.hypot(x-m.x,z-m.z)/m.r+.06*Math.sin(x*.23+z*.17);
        return .5*(1-smooth(.74,.96,d));
    }
    // Footpaths: x=f(z) or z=f(x), f(u)=c+a1·sin(u·f1+p1)+a2·sin(u·f2+p2). The first one
    // continues the dirt road that comes to «Сосновый бор» from the home street.
    const trails=[
        {along:'x',from:-218,to:-148,c:-90,a1:6,f1:.08,p1:12,a2:2,f2:.19,p2:0},
        {along:'z',from:-138,to:-48,c:-178,a1:6,f1:.07,p1:1,a2:3,f2:.17,p2:0},
        {along:'x',from:-208,to:-158,c:-112,a1:5,f1:.1,p1:1,a2:0,f2:0,p2:0},
        // Тропа на «Грибную гору»: от площадки у подножия (конец грунтовки) вверх к макушке.
        {along:'x',from:-112,to:-58,c:-202.5,a1:14,f1:.03,p1:2.55,a2:1.5,f2:.17,p2:1}
    ];
    for(const t of trails){
        t.f=u=>t.c+t.a1*Math.sin(u*t.f1+t.p1)+t.a2*Math.sin(u*t.f2+t.p2);
        t.d=u=>t.a1*t.f1*Math.cos(u*t.f1+t.p1)+t.a2*t.f2*Math.cos(u*t.f2+t.p2);
    }
    function trailDistance(x,z,roundEnds=false){
        let best=Infinity;
        for(const t of trails){
            const u=t.along==='z'?z:x,v=t.along==='z'?x:z;
            if(u<t.from||u>t.to){
                // The relief mask must also taper beyond the end of the path.
                const end=u<t.from?t.from:t.to;
                if(roundEnds&&Math.abs(u-end)<11)best=Math.min(best,Math.hypot(u-end,v-t.f(end)));
                continue;
            }
            best=Math.min(best,Math.abs(v-t.f(u))/Math.hypot(1,t.d(u)));
        }
        return best;
    }
    // The two river terraces have different soils. Break up the edge of
    // each stand in world coordinates so that neighbouring chunks agree.
    function habitat(x,z,y){
        if(y>30)return 'rock';
        if(y<riverLevel+1.42)return 'bank';
        if(x>=-53&&x<=-31&&z>=-30&&z<=-12)return 'field';
        const wave=Math.sin(.083*x+.032*z)+Math.cos(.097*z-.051*x);
        if(groveMask(x,z)>.3||y>22+wave)return 'pine';
        const terrace=Math.sin(.033*x+.024*z)+Math.cos(.031*z-.02*x);
        if(terrace+.32*wave>.62)return 'birch';
        if(terrace+.28*wave<-.48&&y<17)return 'meadow';
        return 'mixed';
    }
    function treeKind(zone,r,original){
        if(zone==='pine')return r%7<5?2:3;
        if(zone==='birch')return r%9?1:0;
        return original;
    }
    function reserved(x,z){
        return estates.some(e=>x>=e.x0-.5&&x<=e.x1+.5&&z>=e.z0-.5&&z<=e.z1+.5);
    }
    const groveKinds=[3,3,2,3,2,0,1,3];
    // Extra trees of the dense forest, on a 3 m lattice inside each 8 m cell.
    function extras(gx,gz){
        const list=[];
        if(groveMask(gx*8+4,gz*8+4)<.05)return list;
        const main=prop(gx,gz);
        for(let j=0;j<3;j++)for(let i=0;i<3;i++){
            const r=hash(gx*3+i,gz*3+j,57),x=gx*8+1+3*i+r%2,z=gz*8+1+3*j+Math.floor(r/5)%2;
            if(main&&Math.abs(main.x-x)<2&&Math.abs(main.z-z)<2)continue;
            const m=groveMask(x,z);
            if(m<.3||(r>>3)%100>=96*m||trailDistance(x,z)<2.4||home(x,z)||padClear(x,z)||!within(x,z)||typeof cityPlan!=='undefined'&&cityPlan.clear(x,z)||typeof litterDumpClear==='function'&&litterDumpClear(x,z,3)||pitClear(x,z,3)||typeof raceTrackClear==='function'&&raceTrackClear(x,z,3)||typeof countryFarmClear==='function'&&countryFarmClear(x,z,3)||typeof propertyYardClear==='function'&&propertyYardClear(x,z,1.5))continue;
            const y=height(x,z,heightVertex);
            if(y<riverLevel+1.15||y>38)continue;
            if(typeof fishingPierClear==='function'&&fishingPierClear(x,z,y))continue;
            const patch=Math.sin(x*.05+1.3)+Math.cos(z*.043);
            const kind=treeKind(habitat(x,z,y),r,patch>.9?(r%3===0?1:0):groveKinds[(r>>5)%groveKinds.length]);
            list.push({x,z,y:y>30?height(x,z,mountainVertex):y,kind,type:types[kind],turn:(r>>9)%4,scale:.8+hash(x,z,43)%36*.01,grove:true});
        }
        return list;
    }
    function prop(gx,gz){
        const r=hash(gx,gz,31),x=gx*8+1+r%6,z=gz*8+1+Math.floor(r/9)%6;
        if(home(x,z)||padClear(x,z)||!within(x,z)||typeof cityPlan!=='undefined'&&cityPlan.clear(x,z)||typeof litterDumpClear==='function'&&litterDumpClear(x,z,3)||pitClear(x,z,3)||typeof raceTrackClear==='function'&&raceTrackClear(x,z,3)||typeof countryFarmClear==='function'&&countryFarmClear(x,z,3)||typeof propertyYardClear==='function'&&propertyYardClear(x,z,1.5))return null;
        const y=height(x,z,heightVertex),roll=Math.floor(r/19)%100;
        if(y<riverLevel+.12)return null;
        if(typeof fishingPierClear==='function'&&fishingPierClear(x,z,y))return null;
        const dense=groveMask(x,z);
        if(trailDistance(x,z)<2.4)return null;
        const forest=.5+.26*Math.sin(x*.047+z*.023)+.24*Math.cos(z*.053-x*.011)+dense;
        const tree=y>riverLevel+1.15&&y<37&&roll<24+60*forest;
        if(!tree&&roll%4!==0)return null;
        const zone=habitat(x,z,y);
        if(tree&&zone==='meadow'&&r%5)return null;
        const kind=tree?treeKind(zone,r,y>20||r%7<3?2+r%2:r%2):4;
        // Selection still uses the old elevation thresholds. Only move the
        // root to the new surface, without re-rolling props or collision IDs.
        return {x,z,y:y>30?height(x,z,mountainVertex):y,kind,type:types[kind],turn:r%4,scale:tree ? .69+hash(gx,gz,41)%55*.01:.87+hash(gx,gz,41)%31*.01};
    }
    function propAt(x,z){
        if(home(x,z)||!within(x,z))return null;
        const gx=Math.floor(x/8),gz=Math.floor(z/8),p=prop(gx,gz);
        if(p&&p.x===x&&p.z===z)return p;
        return extras(gx,gz).find(e=>e.x===x&&e.z===z)||null;
    }
    function collide(x,z,felled,oldX=x,oldZ=z,radius=.28){
        const gx=Math.floor(x/8),gz=Math.floor(z/8),p=prop(gx,gz);
        const near=p&&!felled.has(p.x+','+p.z)?[p]:[];
        if(groveMask(x,z)>.02)for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)
            for(const e of extras(gx+i,gz+j))if(!felled.has(e.x+','+e.z)&&Math.abs(e.x-x)<1.5&&Math.abs(e.z-z)<1.5)near.push(e);
        for(const t of near){
            const slide=slideAround(x,z,oldX,oldZ,t.x,t.z,(t.kind===4?.62:.34)*t.scale+radius);
            if(slide){x=slide.x;z=slide.z;}
        }
        return {x,z};
    }
    function chunk(cx,cz){
        const x=cx*size-.5,z=cz*size-.5,props=[];
        const heights=new Float32Array((size+1)**2);
        for(let j=0;j<=size;j++)for(let i=0;i<=size;i++)heights[j*(size+1)+i]=liveVertex(x+i,z+j);
        for(let j=0;j<4;j++)for(let i=0;i<4;i++){const p=prop(cx*4+i,cz*4+j);if(p)props.push(p);props.push(...extras(cx*4+i,cz*4+j));}
        return {cx,cz,x,z,heights,props};
    }
    return {id:'riverside-v1',
        get pit(){return pit;},
        openPit(){return pit=quarryDevelopment(forget);},
        size,limit,within,home,ruts,height,forget,mapHeight:(x,z)=>liveVertex(Math.round(x+.5)-.5,Math.round(z+.5)-.5),chunk,habitat,reserved,prop,extras,propAt,collide,hash,types,grove,mushroomMount,groveMask,trailDistance,trails};
}

// Reprioritize from the current position, including after fast travel. Never keep
// an old queue or rebuild the whole visible window in one frame.
function streamFrontier(field,radius,load,release){
    const active=new Map();
    let centerX,centerZ,queue=[];
    function update(x,z){
        const cx=Math.floor((x+.5)/field.size),cz=Math.floor((z+.5)/field.size);
        if(cx!==centerX||cz!==centerZ){
            centerX=cx;centerZ=cz;queue=[];
            for(const [key,c] of active)if(Math.max(Math.abs(cx-c.cx),Math.abs(cz-c.cz))>radius){
                release(c);active.delete(key);
            }
            for(let j=-radius;j<=radius;j++)for(let i=-radius;i<=radius;i++){
                const a=cx+i,b=cz+j,k=a+','+b,s=field.size,ox=a*s-.5,oz=b*s-.5;
                if(active.has(k)||(field.home(ox,oz)&&field.home(ox+s,oz+s)))continue;
                queue.push({a,b,k,d:i*i+j*j});
            }
            queue.sort((a,b)=>a.d-b.d);
        }
        const next=queue.shift();
        if(next){
            const c=field.chunk(next.a,next.b);load(c);active.set(next.k,c);
        }
    }
    return {active,update,get ready(){return !queue.length;}};
}

function frontierTint(h,slope){
    const bank=Math.max(0,Math.min(1,(riverLevel+1.6-h)/1.3));
    const stone=Math.min(1,Math.max(0,(h-23)/14+slope*.34));
    const snow=Math.min(1,Math.max(0,(h-44)/9));
    return [106+38*stone+60*snow+77*bank,139+2*stone+66*snow+24*bank,76+59*stone+78*snow+38*bank];
}

// Choose decorative ground cover in world coordinates. Tall plants retreat
// from paths and the tree line. Only the original props participate in physics.
function woodlandPlant(field,x,z,y,grove,seed){
    const trail=field.trailDistance(x,z);
    if(trail<1.18)return null;
    const patch=.5+.27*Math.sin(x*.34+z*.16)+.23*Math.cos(z*.51-x*.14);
    const roll=(seed%101)*.01;
    if(y>24+6*patch){
        if(roll<.09*(y-25))return null;
        return patch>.48?'wild_heather':'wild_grass';
    }
    if(field.reserved?.(x,z))return null;
    if(y<riverLevel+2)return 'wild_grass';
    const zone=field.habitat?.(x,z,y);
    if(zone==='meadow')return patch>.44&&roll<.57?'wild_flowers':'wild_grass';
    if(zone==='birch'&&patch>.52)return roll<.45?'wild_fern':'wild_flowers';
    if(trail>2.3&&roll<(.038+.37*grove)*(.34+1.32*patch))return 'wild_bush';
    if(grove>.32)return patch<.56||seed%4===0?'wild_fern':seed%3?'wild_grass':'wild_heather';
    if(patch>.74)return seed%5?'wild_flowers':'wild_grass';
    if(patch<.28)return y<12?'wild_fern':'wild_heather';
    return seed%4?'wild_grass':'wild_heather';
}

// Shallow flakes of scree embedded in the slope, in small irregular fans.
// Stay inside the chunk so that terrain edits can invalidate a whole fan locally.
function slopeStones(field,c){
    const stones=[];
    for(let j=0;j<4;j++)for(let i=0;i<4;i++){
        const seed=field.hash(4*c.cx+i,4*c.cz+j,86);
        const x=c.x+i*8+2+seed%41*.1,z=c.z+j*8+2+(seed>>6)%41*.1;
        const y=field.height(x,z);
        if(y<22+seed%10||y>45)continue;
        const dx=field.height(x-.5,z)-field.height(x+.5,z);
        const dz=field.height(x,z-.5)-field.height(x,z+.5);
        if(Math.hypot(dx,dz)<.35)continue;
        for(let k=0;k<4;k++){
            const r=field.hash(seed,k,84),angle=r*.037;
            const px=x+Math.cos(angle)*k*.45,pz=z+Math.sin(angle)*k*.45;
            if(field.home(px,pz)||field.trailDistance(px,pz)<1.8||
                typeof cityPlan!=='undefined'&&cityPlan.paved(px,pz)||typeof townShipClear==='function'&&townShipClear(px,pz,1))continue;
            const width=(.42+r%21*.01)/(1+k*.62);
            stones.push({x:px,z:pz,y:field.height(px,pz),dx,dz,width,seed:r});
        }
    }
    return stones;
}

// Ribs and gullies of a mountainside. They only turn the light on the metre vertices (and with
// it the border of turf and rock in the shader, walk.js): the ground under the feet, trees and
// saved holes keep their heights, and the video card has nothing more to do.
function ribNormal(normal,x,z,y,dx,dz){
    const slope=Math.hypot(dx,dz);let k=Math.min(1,Math.max(0,(slope-.42)/.4))*Math.min(1,Math.max(0,(y-13)/8));
    if(k>0){
        // Derivatives of .95|sin u|+.6|sin v| with bent crests: sharp ribs, wide hollows.
        const wa=.11*z-.07*x,wb=.13*x+.05*z;
        const u=.34*x+.15*z+2.1*Math.sin(wa),v=.45*z-.22*x+1.7*Math.sin(wb);
        k*=.72+.28*Math.sin(.043*x-.061*z);
        const du=.95*Math.cos(u)*Math.sign(Math.sin(u))*k,dv=.6*Math.cos(v)*Math.sign(Math.sin(v))*k;
        const ca=2.1*Math.cos(wa),cb=1.7*Math.cos(wb);
        dx+=du*(.34-.07*ca)+dv*(.13*cb-.22);
        dz+=du*(.15+.11*ca)+dv*(.45+.05*cb);
    }
    return normal.set(-dx,1,-dz).normalize();
}

function frontierScene(field,scene,mobile,templates,atlas,groundMat,earth,treeMeshes,treeSlots,waterMat,landscape){
    const radius=mobile?2:3,lands=[];
    const shallow=new THREE.Color(riverShallow),deep=new THREE.Color(riverDeep),waterTint=new THREE.Color();
    const leafMat=new THREE.MeshLambertMaterial({map:atlas,alphaTest:.42,side:THREE.DoubleSide});
    const place=new THREE.Object3D();
    let playerX=0,playerZ=0;
    function churn(x,z){
        // Values through 1 are soil disturbance. Higher values select exposed
        // quarry rock, leaving the loading apron and spiral as compacted dirt.
        if(pitClear(x,z))return quarrySoil(x,z);
        const edit=field.ruts.digAt(x,z);
        return edit?Math.min(1,(Math.abs(edit.delta)+edit.loose)*16):0;
    }
    function surface(c){
        const pos=[],uv=[],soil=[],idx=[],wet=[],n=field.size,stride=n+1;
        for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
            const k=j*stride+i,y=c.heights[k],x=c.x+i,z=c.z+j;
            pos.push(x,y,z);uv.push(x/4,z/4);soil.push(churn(x,z));
            if(i===n||j===n||field.home(x+.5,z+.5))continue;
            idx.push(k,k+stride,k+1,k+1,k+stride,k+stride+1);
            // Keep the small sump indexed while dry. When excavation reaches
            // the water table, only its depth/colour attributes will change.
            const pond=field.pit&&quarryPlan.pond;
            const sump=pond&&Math.abs(x-pond.x)<pond.r+4&&Math.abs(z-pond.z)<pond.r+4;
            if(sump||Math.min(y,c.heights[k+1],c.heights[k+stride],c.heights[k+stride+1])<riverLevel+.12){
                wet.push(k,k+stride,k+1,k+1,k+stride,k+stride+1);
            }
        }
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
        g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        g.setAttribute('dug',new THREE.Float32BufferAttribute(soil,1));
        g.setIndex(idx);
        // Both tiles at a seam use the same slope: beyond the edge the heights are asked for.
        const normals=new Float32Array(pos.length),normal=new THREE.Vector3(),H=c.heights;
        const high=(i,j)=>i<0||j<0||i>n||j>n?field.mapHeight(c.x+i,c.z+j):H[j*stride+i];
        for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
            const k=j*stride+i;
            ribNormal(normal,c.x+i,c.z+j,H[k],(high(i+1,j)-high(i-1,j))/2,(high(i,j+1)-high(i,j-1))/2).toArray(normals,3*k);
        }
        g.setAttribute('normal',new THREE.BufferAttribute(normals,3));
        c.land=new THREE.Mesh(g,groundMat);
        c.land.receiveShadow=true;scene.add(c.land);lands.push(c.land);
        if(wet.length){
            const points=[],tints=[],clearance=[];
            for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
                const depthHere=riverLevel-c.heights[j*stride+i];
                clearance.push(depthHere);
                const depth=Math.min(1,Math.max(0,depthHere/2.3));
                waterTint.copy(shallow).lerp(deep,Math.sqrt(depth));
                points.push(c.x+i,-c.z-j,0);tints.push(waterTint.r,waterTint.g,waterTint.b,riverAlpha(depth));
            }
            const wg=new THREE.BufferGeometry();wg.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
            wg.setAttribute('riverBed',new THREE.Float32BufferAttribute(clearance,1));
            wg.setAttribute('color',new THREE.Float32BufferAttribute(tints,4));
            // A single index allocation holds both distances. No seam vertices are removed.
            const far=riverFarIndices(wet,n,clearance);
            wg.setIndex(far.length<wet.length?wet.concat(far):wet);
            wg.setDrawRange(0,wet.length);
            wg.userData.nearCount=wet.length;
            const box=new THREE.Box3(),point=new THREE.Vector3();
            for(const i of wet)box.expandByPoint(point.fromBufferAttribute(wg.attributes.position,i));
            wg.boundingSphere=box.expandByScalar(1.25).getBoundingSphere(new THREE.Sphere());
            // Both levels are flat in local XY. Avoid accumulating normals twice.
            const up=new Float32Array(points.length);
            for(let i=2;i<up.length;i+=3)up[i]=1;
            wg.setAttribute('normal',new THREE.BufferAttribute(up,3));
            if(waterMat.transparent)riverFlowMap(THREE,wg,0,0);
            c.water=new THREE.Mesh(wg,waterMat);c.water.rotation.x=-Math.PI/2;c.water.position.y=riverLevel;
            trimLandscapeRows(THREE,c.water,1.25);
            scene.add(c.water);
        }
    }
    function detail(c){
        const dx=Math.max(c.x-playerX,playerX-c.x-field.size,0),dz=Math.max(c.z-playerZ,playerZ-c.z-field.size,0);
        return Math.hypot(dx,dz)<(c.near?38:30);
    }
    // Share geometry and the boulder texture across all nearby chunks.
    let scree,screeProbe=null;
    function screeModel(){
        if(!scree){scree={geometry:new THREE.IcosahedronGeometry(1,0),
            material:new THREE.MeshLambertMaterial({map:templates.get('wild_rock').material.map,color:0xe8e5dc})};
            globalThis.WorldWeather?.patchSnow?.(scree.material);}
        return scree;
    }
    // Осыпь появлялась только на склонах вдали от дома: её программа собиралась в кадре
    // первого переноса (стенд 22.12, город и луга). Спрятанная «пачка» из одного камня
    // лежит в сцене с самого начала, и экран загрузки собирает программу вместе со всем
    // миром (renderer.compile проходит и спрятанные вещи). Уходит с первой настоящей осыпью.
    if(templates.get('wild_rock')){
        screeProbe=new THREE.InstancedMesh(screeModel().geometry,scree.material,1);
        screeProbe.visible=false;screeProbe.name='scree-probe';scene.add(screeProbe);
    }
    const up=new THREE.Vector3(0,1,0),slope=new THREE.Vector3();
    function setPlant(mesh,type,p,i){
        const {x,y,z,seed}=p;
        if(type==='scree'){
            place.quaternion.setFromUnitVectors(up,slope.set(p.dx,1,p.dz).normalize());
            place.rotateY(seed*.12);
            place.scale.set(p.width,p.width*.24,p.width*(.46+seed%7*.05));
            place.position.set(x,y-.018,z);
        }else{
            const size=type==='wild_bush'?.8+(seed%53)*.012:(.72+(seed%61)*.01)*(type==='wild_grass'?.5:1);
            const lift=1-.52*Math.max(0,Math.min(1,(y-19)/14));
            if(type==='wild_bush'){
                // Wide sprays follow the slope, or their lower side hangs in the air.
                const dx=field.height(x-.6,z)-field.height(x+.6,z),dz=field.height(x,z-.6)-field.height(x,z+.6);
                place.quaternion.setFromUnitVectors(up,slope.set(dx*.75,1.2,dz*.75).normalize());
                place.rotateY(seed*.1);
            }else place.rotation.set(0,seed*.1,0);
            if(type==='wild_bush')place.scale.set(size*(1+seed%7*.07),size*(.67+seed%5*.07)*lift,size*(.9+seed%11*.03));
            else place.scale.set(size,size*lift,size);
            place.position.set(x,y-mesh.geometry.boundingBox.min.y*place.scale.y-.05,z);
        }
        place.updateMatrix();
        mesh.setMatrixAt(i,place.matrix);
    }
    function syncCover(mesh,box,initial=false){
        const {plants,type}=mesh.userData;
        let changed=false;
        for(let i=0;i<plants.length;i++){
            const p=plants[i],{x,z}=p;
            if(box&&(x<box.x0||x>box.x1||z<box.z0||z>box.z1))continue;
            const ax=Math.floor(x+.5)-.5,az=Math.floor(z+.5)-.5;
            // На полу гаража/дома (фундамент) трава и цветы не растут.
            let cleared=!!earth.foundationAt?.(x,z);
            for(let j=0;j<2;j++)for(let k=0;k<2;k++){
                if(churn(ax+k,az+j)>.02||field.ruts.rutAt(ax+k,az+j)>.025)cleared=true;
            }
            if(cleared)mesh.setMatrixAt(i,hiddenPlant.setPosition(x,p.y,z));
            else{
                if(!initial)p.y=field.height(x,z);
                setPlant(mesh,type,p,i);
            }
            changed=true;
        }
        if(changed){mesh.instanceMatrix.needsUpdate=true;mesh.boundingSphere=null;}
    }
    const hiddenPlant=new THREE.Matrix4().makeScale(0,0,0);
    // На склоне ствол сажаем по самой низкой точке земли под его краем:
    // с нижней стороны он уходит в грунт, а не висит над ним.
    const trunkRadius={forest_oak:.42,forest_birch:.24,forest_pine:.32,forest_spruce:.36};
    function rootSeat(p,type){
        const r=(trunkRadius[type]||0)*p.scale;
        let y=p.y;
        if(r)for(let k=0;k<8;k++)y=Math.min(y,field.height(p.x+r*Math.cos(k*Math.PI/4),p.z+r*Math.sin(k*Math.PI/4)));
        return y;
    }
    const distant=new Map();
    function populate(c){
        c.near=detail(c);c.models=[];c.keys=[];
        if(c.water){
            const g=c.water.geometry,n=g.userData.nearCount;
            if(c.near||g.index.count===n)g.setDrawRange(0,n);
            else g.setDrawRange(n,g.index.count-n);
        }
        const pos=[],uv=[];
        for(const [kind,type] of field.types.entries()){
            // Far away the dense forest keeps one tree in three (none extra on phones): the
            // crowns still close up at that distance and the phone draws far fewer leaves.
            const props=c.props.filter(p=>p.kind===kind&&!earth.felled.has(p.x+','+p.z)&&(!p.grove||c.near||!mobile&&(p.x+p.z)%3===0));
            if(!props.length)continue;
            if(true){   // every tree is a real 3D model, near or far, as in the district
                const template=templates.get(type);
                let g=template.geometry;
                if(!c.near&&kind!==4){
                    if(!distant.has(type))distant.set(type,distantTree(THREE,g));
                    g=distant.get(type);
                }
                const mesh=new THREE.InstancedMesh(g,template.material,props.length);
                mesh.castShadow=(!mobile||!!globalThis.phoneSunShadow)&&c.near;mesh.receiveShadow=true;   // телефон: карта рисуется редко (phone-shadows.js)
                const trunks=[];
                for(let i=0;i<props.length;i++){
                    const p=props[i];
                    const lean=kind===4?0:(field.hash(p.x,p.z,77)%101-50)*.0013;
                    place.rotation.set(lean,p.turn*Math.PI/2+(kind===4?0:field.hash(p.x,p.z,83)*.000023),lean*.42,'YXZ');
                    place.scale.setScalar(p.scale);place.position.set(p.x,rootSeat(p,type)-template.geometry.boundingBox.min.y*p.scale-.05,p.z);place.updateMatrix();
                    mesh.setMatrixAt(i,place.matrix);
                    if(kind!==4){
                        const key=p.x+','+p.z;c.keys.push(key);trunks.push([p.x,p.z]);
                        treeSlots.set(key,{mesh,i,base:place.matrix.clone()});
                    }
                }
                if(kind!==4){mesh.userData.trunks=trunks;treeMeshes.push(mesh);}
                landscape.track(mesh,type);
                c.models.push(mesh);scene.add(mesh);
            }else for(const p of props){
                const h=7.6*p.scale,w=h*.43,v0=(kind+.005)/14,v1=(kind+.995)/14;
                for(const [dx,dz] of [[w,0],[0,w]]){
                    const x=p.x,z=p.z,y=p.y-.15;
                    pos.push(x-dx,y,z-dz,x+dx,y,z+dz,x-dx,y+h,z-dz,x+dx,y,z+dz,x+dx,y+h,z+dz,x-dx,y+h,z-dz);
                    uv.push(v0,0,v1,0,v0,1,v1,0,v1,1,v0,1);
                }
            }
        }
        if(c.near){
            const patches=new Map();
            // The dense forest has a thicker undergrowth of ferns and grass, kept off the paths.
            const groveChunk=field.groveMask(c.x+16,c.z+16)>.05||field.groveMask(c.x,c.z)>.05||field.groveMask(c.x+32,c.z+32)>.05||field.groveMask(c.x+32,c.z)>.05||field.groveMask(c.x,c.z+32)>.05;
            const n=groveChunk?(mobile?20:24):14;
            for(let j=0;j<n;j++)for(let i=0;i<n;i++){
                const seed=field.hash(c.cx*n+i,c.cz*n+j,76);
                const x=c.x+(i+.12+(seed%73)/100)*field.size/n;
                const z=c.z+(j+.12+(Math.floor(seed/73)%73)/100)*field.size/n;
                if(field.home(x,z)||typeof cityPlan!=='undefined'&&cityPlan.paved(x,z)||typeof litterDumpClear==='function'&&litterDumpClear(x,z)||pitClear(x,z,3)||typeof raceTrackClear==='function'&&raceTrackClear(x,z)||typeof countryFarmClear==='function'&&countryFarmClear(x,z)||typeof propertyYardClear==='function'&&propertyYardClear(x,z)||typeof townBuildClear==='function'&&townBuildClear(x,z,.4))continue;
                const y=field.height(x,z);
                if(y<riverLevel+.35||y>35)continue;
                if(y<riverLevel+3.2&&sandMargin(x,z,y)<.05+(seed%19)*.018)continue;
                const grove=groveChunk?field.groveMask(x,z):0;
                if(!grove&&n>14&&seed%3)continue;
                const type=woodlandPlant(field,x,z,y,grove,seed);
                if(type&&globalThis.ForestCamp?.clearing(x,z))continue;
                if(!type)continue;
                if(!patches.has(type))patches.set(type,[]);
                patches.get(type).push({x,y,z,seed});
            }
            const stones=slopeStones(field,c);
            if(stones.length){
                screeModel();
                if(screeProbe){scene.remove(screeProbe);screeProbe=null;}
                patches.set('scree',stones);
            }
            for(const [type,plants] of patches){
                const model=type==='scree'?scree:templates.get(type);
                if(!model)continue;
                const mesh=new THREE.InstancedMesh(model.geometry,model.material,plants.length);
                mesh.receiveShadow=true;
                mesh.userData={type,plants};
                syncCover(mesh,null,true);
                landscape.track(mesh,type);
                c.models.push(mesh);scene.add(mesh);
            }
        }
        if(pos.length){
            const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
            g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();
            c.crowns=new THREE.Mesh(g,leafMat);scene.add(c.crowns);
        }
    }
    function clearProps(c){
        for(const key of c.keys)treeSlots.delete(key);
        for(const mesh of c.models){
            const i=treeMeshes.indexOf(mesh);if(i>=0)treeMeshes.splice(i,1);
            scene.remove(mesh);mesh.dispose();
        }
        if(c.crowns){scene.remove(c.crowns);c.crowns.geometry.dispose();c.crowns=null;}
    }
    const stream=streamFrontier(field,radius,c=>{surface(c);populate(c);},c=>{
        clearProps(c);lands.splice(lands.indexOf(c.land),1);
        for(const mesh of [c.land,c.water])if(mesh){scene.remove(mesh);mesh.geometry.dispose();}
    });
    let rutVersion=field.ruts.version;
    function syncRuts(){
        if(rutVersion===field.ruts.version)return;
        const changes=field.ruts.changed,full=rutVersion+1!==field.ruts.version||!changes.length;
        rutVersion=field.ruts.version;
        const n=field.size,stride=n+1;
        for(const c of stream.active.values()){
            const box=field.ruts.bounds;
            if(!full&&box&&(c.x+n<box.x0||c.z+n<box.z0||c.x>box.x1||c.z>box.z1))continue;
            const g=c.land.geometry,pos=g.attributes.position;
            let dirty=false;
            function move(x,z){
                if(x<c.x||x>c.x+n||z<c.z||z>c.z+n)return;
                const k=(z-c.z)*stride+x-c.x,y=field.mapHeight(x,z);
                if(c.heights[k]===Math.fround(y))return;
                c.heights[k]=y;pos.setY(k,y);g.attributes.dug.setX(k,churn(x,z));dirty=true;
            }
            // Shared edge nodes must change in both neighbouring chunks.
            if(full)for(let j=0;j<=n;j++)for(let i=0;i<=n;i++)move(c.x+i,c.z+j);
            else for(const p of changes)move(p.x,p.z);
            if(dirty){
                pos.needsUpdate=true;g.attributes.dug.needsUpdate=true;g.computeBoundingSphere();
                // Central differences also sample across the shared chunk edge.
                const normal=new THREE.Vector3(),normals=g.attributes.normal;
                for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
                    const x=c.x+i,z=c.z+j;
                    if(!full&&box&&(x<box.x0||z<box.z0||x>box.x1||z>box.z1))continue;
                    ribNormal(normal,x,z,c.heights[j*stride+i],(field.mapHeight(x+1,z)-field.mapHeight(x-1,z))/2,
                        (field.mapHeight(x,z+1)-field.mapHeight(x,z-1))/2);
                    normals.setXYZ(j*stride+i,normal.x,normal.y,normal.z);
                }
                normals.needsUpdate=true;
                // Do not leave shrubs and scree hanging over excavations.
                if(c.near)for(const mesh of c.models)if(mesh.userData.plants)syncCover(mesh,full?null:box);
            }
        }
    }
    let builtRevision=(earth.landRevision??earth.revision);
    // Relief brush of the developer mode (city-editor.js). While painting only the ground's
    // vertices move; when the stroke ends (or another player's relief arrives) the chunks are
    // built again, one a frame: water in new hollows, trees and grass on the new slopes.
    // The same idea as TerraBrush (github.com/spimort/TerraBrush, MIT): sculpt, then
    // updateObjectsHeight at the end of the stroke.
    const remake=new Set();
    function reshape(box,full,mining=false){
        const n=field.size,stride=n+1;
        if(box&&!mining)field.forget(box.x0-1,box.z0-1,box.x1+1,box.z1+1);
        for(const c of stream.active.values()){
            if(box&&(c.x+n<box.x0-1||c.z+n<box.z0-1||c.x>box.x1+1||c.z>box.z1+1))continue;
            if(full||!box){remake.add(c);continue;}
            const g=c.land.geometry,pos=g.attributes.position,normals=g.attributes.normal,normal=new THREE.Vector3();
            const i0=Math.max(0,Math.floor(box.x0-c.x)),i1=Math.min(n,Math.ceil(box.x1-c.x)),j0=Math.max(0,Math.floor(box.z0-c.z)),j1=Math.min(n,Math.ceil(box.z1-c.z));
            let dirty=false;
            for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
                const k=j*stride+i,y=field.mapHeight(c.x+i,c.z+j);
                if(c.heights[k]===Math.fround(y))continue;
                c.heights[k]=y;pos.setY(k,y);dirty=true;
            }
            // A changed neighbour can affect this chunk's boundary normals
            // even when all the vertices on this side kept their heights.
            if(!dirty&&!mining)continue;
            if(mining&&dirty&&c.water){
                const {riverBed,color}=c.water.geometry.attributes;
                for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
                    const k=j*stride+i,d=riverLevel-c.heights[k],t=Math.max(0,Math.min(1,d/2.3));
                    waterTint.copy(shallow).lerp(deep,Math.sqrt(t));
                    riverBed.setX(k,d);color.setXYZW(k,waterTint.r,waterTint.g,waterTint.b,riverAlpha(t));
                }
                riverBed.needsUpdate=color.needsUpdate=true;
            }
            for(let j=Math.max(0,j0-1);j<=Math.min(n,j1+1);j++)for(let i=Math.max(0,i0-1);i<=Math.min(n,i1+1);i++){
                const x=c.x+i,z=c.z+j;
                ribNormal(normal,x,z,c.heights[j*stride+i],(field.mapHeight(x+1,z)-field.mapHeight(x-1,z))/2,(field.mapHeight(x,z+1)-field.mapHeight(x,z-1))/2);
                normals.setXYZ(j*stride+i,normal.x,normal.y,normal.z);
            }
            if(dirty){pos.needsUpdate=true;g.computeBoundingSphere();}
            normals.needsUpdate=true;
        }
    }
    function remakeOne(){
        for(const c of remake){
            remake.delete(c);
            if(![...stream.active.values()].includes(c))continue;
            clearProps(c);lands.splice(lands.indexOf(c.land),1);
            for(const mesh of [c.land,c.water])if(mesh){scene.remove(mesh);mesh.geometry.dispose();}
            c.water=null;
            const fresh=field.chunk(c.cx,c.cz);c.heights=fresh.heights;c.props=fresh.props;
            surface(c);populate(c);
            return;
        }
    }
    function update(x,z){
        syncRuts();remakeOne();
        // Построили или снесли фундамент — спрятать/вернуть траву и цветы рядом.
        if(builtRevision!==(earth.landRevision??earth.revision)){
            builtRevision=(earth.landRevision??earth.revision);
            for(const c of stream.active.values())if(c.near)for(const mesh of c.models)if(mesh.userData.plants)syncCover(mesh,null);
        }
        playerX=x;playerZ=z;stream.update(x,z);
        for(const c of stream.active.values())if(c.near!==detail(c)){clearProps(c);populate(c);break;}
    }
    field.pit?.onChange(box=>reshape(box,false,true));
    return {update,reshape,lands,chunks:stream.active,get ready(){return stream.ready;}};
}

function frontierMap(field,atlas){
    function paint(c){
        const n=field.size,tile=document.createElement('canvas');tile.width=tile.height=n;
        const ctx=tile.getContext('2d'),pixels=ctx.createImageData(n,n);
        for(let z=0;z<n;z++)for(let x=0;x<n;x++){
            const k=z*(n+1)+x,h=c.heights[k],dx=c.heights[k+1]-h,dz=c.heights[k+n+1]-h;
            const shade=Math.max(.65,Math.min(1.2,1-.28*dx+.18*dz));
            const rgb=h<riverLevel?[59,135,142]:frontierTint(h,Math.hypot(dx,dz));
            const i=4*(z*n+x);for(let v=0;v<3;v++)pixels.data[i+v]=shade*rgb[v];
            pixels.data[i+3]=255;
        }
        ctx.putImageData(pixels,0,0);
        const painted=document.createElement('canvas');
        painted.width=painted.height=n*8;
        const brush=painted.getContext('2d');
        brush.drawImage(tile,0,0,painted.width,painted.height);
        const image=atlas();
        brush.globalCompositeOperation='soft-light';
        brush.drawImage(image,16,16,350,330,0,0,painted.width,painted.height);
        c.tile=painted;
    }
    const stream=streamFrontier(field,3,paint,c=>{c.tile.width=c.tile.height=0;});
    function draw(ctx,x,z,w,h){
        stream.update(x,z);
        for(const c of stream.active.values())if(Math.abs(c.x+16-x)<w/2+16&&Math.abs(c.z+16-z)<h/2+16)
            ctx.drawImage(c.tile,c.x,c.z,field.size,field.size);
    }
    function objects(ctx,visible,earth,x,z,w,h){
        for(const c of stream.active.values())for(const p of c.props){
            if(Math.abs(p.x-x)>w/2+4||Math.abs(p.z-z)>h/2+6)continue;
            if(p.kind!==4){if(!earth.felled.has(p.x+','+p.z))visible.push([p.x,p.z,p.kind,7.4*p.scale]);}
            else{
                ctx.fillStyle='#747465';ctx.beginPath();ctx.ellipse(p.x,p.z,.66*p.scale,.46*p.scale,p.turn,0,Math.PI*2);ctx.fill();
            }
        }
    }
    return {draw,objects};
}

// The overview samples a small fixed raster when opened. It does not visit or
// generate render chunks. Destinations use the same coordinates in either view.
function bindFrontierAtlas(world,position,travel,atlas){
    const field=world.frontier;
    const key=field.id+'.position.'+ResidentChoice.selected;
    let previous='';
    function checkpoint(){
        const {x,z}=position(),next=JSON.stringify([Math.round(x*10)/10,Math.round(z*10)/10]);
        if(next!==previous)try{localStorage.setItem(key,next);previous=next;}catch{}
    }
    try{
        const saved=JSON.parse(localStorage.getItem(key));
        if(Array.isArray(saved)&&saved.length===2&&saved.every(Number.isFinite)&&field.within(...saved))travel(...saved);
    }catch{}
    window.addEventListener('pagehide',checkpoint);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint();});
    if(!atlas)return; // The 3D game uses only the checkpoint, with its own district map.
    const dialog=document.getElementById('frontier-atlas'),canvas=dialog.querySelector('canvas'),ctx=canvas.getContext('2d');
    const backgrounds=[document.createElement('canvas'),document.createElement('canvas')];
    const w=canvas.width,h=canvas.height;
    // Keep the cheap relief raster but render labels and small buildings more sharply.
    canvas.width=w*2;canvas.height=h*2;ctx.scale(2,2);
    const destinations=[['Участок',-4,36],['Сосновый бор',-170,Math.round(field.trails[0].f(-170))],['Горный перевал',63,-55],['Грибная гора',-60,-192],['Берег притока',-128,168]];
    const here=document.getElementById('atlas-position');
    dialog.querySelector('.atlas-head button').onclick=()=>dialog.close();
    let buttonKey='';
    function links(quarries){
        const sites=quarries.map(({name,x,z})=>[name,x,z]),key=JSON.stringify(sites);
        if(key===buttonKey)return;
        buttonKey=key;
        const buttons=[...sites,...destinations].map(([name,x,z])=>{
            const button=document.createElement('button');button.type='button';button.textContent=name;
            button.onclick=()=>{dialog.close();travel(x,z);checkpoint();};
            return button;
        });
        dialog.querySelector('.atlas-destinations').replaceChildren(...buttons);
    }
    let overview=false,paintId=0,timer;
    for(const button of dialog.querySelectorAll('[data-scale]'))button.onclick=()=>{
        overview=button.dataset.scale==='world';paint();
    };
    function paint(){
        clearInterval(timer);
        const p=position(),metres=overview?field.limit*2/Math.min(w,h):3;
        const cx=overview?0:Math.round(p.x),cz=overview?0:Math.round(p.z);
        const X=x=>w/2+(x-cx)/metres,Y=z=>h/2-(z-cz)/metres;
        for(const button of dialog.querySelectorAll('[data-scale]'))
            button.setAttribute('aria-pressed',String((button.dataset.scale==='world')===overview));
        const id=++paintId,data=atlas.read(),terrain=backgrounds[overview?1:0],base=terrain.getContext('2d');
        const key=[cx,cz,metres,data.terrainRevision,data.wildRevision,data.cityRevision].join('/');
        let last,ready=terrain.key===key;
        // Put the controls and markers on screen immediately. Refine relief in the
        // background; neither selecting a sign nor updating the city waits on it.
        refresh();timer=setInterval(refresh,900);
        if(!ready)sample(5);
        function sample(step){
            const cols=Math.ceil(w/step),rows=Math.ceil(h/step),pixels=base.createImageData(cols,rows);
            let row=0;
            function drawRows(){
                if(!dialog.open||id!==paintId)return;
                const until=performance.now()+5;
                do{
                    let previous=0;
                    for(let i=0;i<cols;i++){
                        const x=cx+(i-cols/2)*metres*step,z=cz+(rows/2-row)*metres*step;
                        const y=field.mapHeight(x,z),slope=i?(y-previous)/(metres*step):0;previous=y;
                        const shade=Math.min(1.16,Math.max(.69,1-.31*slope));
                        const rgb=!field.within(x,z)?[189,199,181]:y<riverLevel?[58,128,148]:frontierTint(y,Math.abs(slope));
                        const k=4*(row*cols+i);
                        for(let v=0;v<3;v++)pixels.data[k+v]=shade*rgb[v];
                        pixels.data[k+3]=255;
                    }
                    row++;
                }while(row<rows&&performance.now()<until);
                if(row<rows)return requestAnimationFrame(drawRows);
                terrain.width=cols;terrain.height=rows;base.putImageData(pixels,0,0);
                terrain.key=step===1?key:'';
                ready=true;last=null;refresh();
                if(step>1)sample(1);
            }
            requestAnimationFrame(drawRows);
        }
        function refresh(){
            if(!dialog.open||id!==paintId)return;
            const data=atlas.read();
            if(data===last)return;
            last=data;
            const sites=data.places.filter(o=>o.kind==='quarry');
            links(sites);
            if(ready)ctx.drawImage(terrain,0,0,w,h);
            else ctx.clearRect(0,0,w,h);
            for(const road of data.roads){
                ctx.beginPath();
                for(const s of road.samples)ctx.lineTo(X(s.x),Y(s.z));
                ctx.lineWidth=Math.max(.6,road.width/metres);ctx.strokeStyle=road.color;ctx.stroke();
            }
            for(const o of data.parts){
                const x=X(o.x),y=Y(o.z),a=Math.max(.5,o.w/metres),b=Math.max(.5,o.d/metres),pad=(a+b)/2;
                if(x<-pad||y<-pad||x>w+pad||y>h+pad)continue;
                ctx.fillStyle=o.color;
                if(o.r){
                    ctx.save();ctx.translate(x,y);ctx.rotate(o.r);ctx.fillRect(-a/2,-b/2,a,b);ctx.restore();
                }else ctx.fillRect(x-a/2,y-b/2,a,b);
            }
            markers(data.places,sites);
        }
        function markers(places,sites){
            const taken=[],people=window.riversidePeople?.()||[];
            const visible=(x,y)=>x>=0&&y>=0&&x<w&&y<h;
            ctx.font='bold 9px system-ui';ctx.lineWidth=2;ctx.strokeStyle='#213a35';ctx.lineJoin='round';
            function dot(o,r,color){
                const x=X(o.x),y=Y(o.z);
                if(!visible(x,y))return;
                ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();
                taken.push({x:x-r-1,y:y-r-1,w:2*r+2,h:2*r+2});
            }
            function label(name,x,z,color){
                const px=X(x),py=Y(z);
                if(!name||!visible(px,py)||taken.length>36)return;
                const width=ctx.measureText(name).width;
                if(width>w-6)return;
                for(const dy of [-8,16,-22,30]){
                    const tx=Math.max(3,Math.min(w-width-3,px-width/2)),ty=py+dy;
                    if(ty<11||ty>h-4)continue;
                    const box={x:tx-2,y:ty-10,w:width+4,h:13};
                    if(taken.some(b=>b.x<box.x+box.w&&box.x<b.x+b.w&&b.y<box.y+box.h&&box.y<b.y+b.h))continue;
                    taken.push(box);ctx.strokeText(name,tx,ty);ctx.fillStyle=color;ctx.fillText(name,tx,ty);break;
                }
            }
            for(const o of places)if(o.kind!=='quarry'){
                ctx.fillStyle='#fff3d9';ctx.fillRect(X(o.x)-.8,Y(o.z)-.8,1.6,1.6);
            }
            if(!overview)for(const [,x,z] of destinations){
                ctx.fillStyle='#fae3a1';ctx.fillRect(X(x)-1.5,Y(z)-1.5,3,3);
            }
            for(const site of sites)dot(site,3.5,'#ffc13d');
            dot(position(),overview?1.7:2.7,'#fff');
            for(const site of sites)label(site.name,site.x,site.z,'#ffe492');
            for(const o of people){
                dot(o,3,o.friend?'#2fa35a':'#d9534f');
                if(!overview||o.friend)label(o.name,o.x,o.z,'#fff');
            }
            if(overview)return;
            const personal=o=>o.kind==='house'||o.kind==='coop'||o.kind==='shop';
            for(const o of places)if(personal(o))label(o.name,o.x,o.z,'#fff');
            for(const [name,x,z] of destinations){
                if(sites.some(o=>o.x===x&&o.z===z))continue;
                label(name,x,z,'#fae3a1');
            }
            for(const o of places)if(o.kind!=='quarry'&&!personal(o))label(o.name,o.x,o.z,'#fff');
        }
        here.textContent='Вы здесь · X '+Math.round(p.x)+' · Z '+Math.round(p.z)+'   |   '+(overview?'8,2 × 8,2 км':'Ширина карты '+w*metres+' м');
    }
    dialog.addEventListener('close',()=>{if(!dialog.open){clearInterval(timer);paintId++;}});
    document.getElementById('world-atlas').onclick=()=>{
        document.getElementById('life-menu').open=false;overview=false;dialog.showModal();paint();
    };
}

// forest-branches.js ends the oak and birch with 45 double-sided leaf cards.
// Share the position, normal and UV buffers. Beyond 30 m, keep all sprays
// and the main stem, but use a triangle instead of a pentagon for twigs.
// Unknown topology (including winter variants) retains the source geometry.
function distantTree(THREE,g){
    const src=g.index?.array,count=g.attributes.position.count;
    if(src&&g.attributes.uv)for(let i=0;i<src.length;i+=3){
        // Spruce and pine (tools/forest-conifers.js): sheets of 3 x 3 points, 48 indices each.
        const a=src[i];
        if(g.attributes.uv.getX(a)<1/7)continue;
        if(src[i+5]!==a+3||src[i+11]!==a||(i+48<src.length&&src[i+48]!==a+9&&g.attributes.uv.getX(src[i+48])>1/7))break;
        return distantConifer(THREE,g,i);
    }
    if(!src||count<1000||src[src.length-12]!==count-4)return g;
    const end=src.length-540,out=[];
    let i=0;
    while(i<end){
        const start=i;
        while(i<end&&src[i]===src[start])i+=3;
        const sides=(i-start)/3+2;
        if(![5,6,8].includes(sides))return g;
        const keep=sides===8?[0,1,2,3,4,5,6,7]:sides===6?[0,2,4]:[0,2,3];
        while(i<end&&src[i]===src[i+3]){
            for(let j=0;j<keep.length;j++){
                const a=i+6*keep[j],b=i+6*keep[(j+1)%keep.length];
                out.push(src[a],src[b],src[b+5],src[a],src[b+5],src[a+5]);
            }
            i+=6*sides;
        }
        for(let j=0;j<keep.length;j++)
            out.push(src[i+3*keep[j]],src[i+3*keep[(j+1)%keep.length]],src[i+2]);
        i+=3*sides;
    }
    if(i!==end)return g;
    const lod=new THREE.BufferGeometry();
    for(const [name,a] of Object.entries(g.attributes))lod.setAttribute(name,a);
    lod.setIndex(out.concat(Array.from(src.subarray(end))));
    lod.boundingBox=g.boundingBox;lod.boundingSphere=g.boundingSphere;
    return lod;
}
// The trunk, then a bough as two folded halves without the bend, no twigs inside the crown.
function distantConifer(THREE,g,first){
    const src=g.index.array,uv=g.attributes.uv,out=Array.from(src.subarray(0,first));
    for(let i=first;i<src.length&&uv.getX(src[i])>1/7;i+=48)for(const col of [0,1]){
        const a=src[i]+col,b=a+1,c=a+7,d=a+6;
        out.push(a,b,c,a,c,d,c,b,a,d,c,a);
    }
    const lod=new THREE.BufferGeometry();
    for(const [name,a] of Object.entries(g.attributes))lod.setAttribute(name,a);
    lod.setIndex(out);
    lod.boundingBox=g.boundingBox;lod.boundingSphere=g.boundingSphere;
    return lod;
}
