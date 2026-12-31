'use strict';
const vegetableShape=(()=>{
// Dimensions are metres. The same small indexed mesh is shared by all plants of
// a species. Only the instance transform and degree of ripeness change over time.
// coarse: the same plant with far fewer triangles for beds over ten metres away.
function vegetableShape(id,g,coarse=false){
    const {vertex,tri,quad}=g,grow=g.grow||(()=>{}),pi=Math.PI,tau=2*pi;
    const cos=Math.cos,sin=Math.sin;
    function blend(c,d,t){
        const channel=n=>Math.round(((c>>n)&255)*(1-t)+((d>>n)&255)*t);
        return (channel(16)<<16)|(channel(8)<<8)|channel(0);
    }
    function join(a,b){
        for(let i=0;i<a.length;i++){
            const j=(i+1)%a.length;
            quad(a[i],b[i],b[j],a[j]);
        }
    }
    function tube(p,q,r0,r1,c0,c1=c0,sides=5){
        if(coarse)sides=3;
        const x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2],h=Math.hypot(x,z);
        const length=Math.hypot(h,y);
        if(length<.00001)return;
        const a=h?x/h:1,b=h?z/h:0;
        const from=[],to=[];
        for(let i=0;i<sides;i++){
            const u=cos(i*tau/sides),v=sin(i*tau/sides)/length;
            const dx=b*u+a*y*v,dy=-h*v,dz=-a*u+b*y*v;
            from.push(vertex(p[0]+r0*dx,p[1]+r0*dy,p[2]+r0*dz,c0));
            to.push(vertex(q[0]+r1*dx,q[1]+r1*dy,q[2]+r1*dz,c1));
        }
        join(from,to);
    }

    // Blades follow the arch of the midrib. The two halves fold independently
    // and roll around it, which also makes them visible from a low camera.
    const widths={
        oval:[.48,.91,1,.81,.43],blade:[.68,.98,1,.78,.43],
        heart:[1,.98,.77,.54,.29],lobed:[.91,.67,1,.52,.57],
        serrated:[.71,.94,.74,.89,.37]
    };
    function leaf(p,a,length,width,rise,arch,base,edge,vein,shape='oval',roll=0){
        const dx=cos(a),dz=sin(a),bend=sin(a*5.37)*.087,profile=widths[shape];
        const start=vertex(...p,base,0,0);
        let prev;
        for(let i=coarse?2:0;i<(coarse?3:5);i++){
            const t=(i+1)/6,w=width*profile[i],y=p[1]+rise*t+arch*sin(pi*t);
            const row=[];
            for(const j of [-1,0,1]){
                const s=w*j*cos(roll)+length*bend*t*t;
                const d=length*t-(shape==='heart'&&i===0&&j?.19*length:0);
                const fold=j?w*(j*sin(roll)-.21+.075*sin(1.7*i+a+j)):.04*w;
                row.push(vertex(p[0]+d*dx-s*dz,y+fold,p[2]+d*dz+s*dx,
                    j?blend(base,edge,.28+.68*t):blend(base,vein,.40+.38*t),j,t));
            }
            if(prev){
                quad(prev[0],row[0],row[1],prev[1]);
                quad(prev[1],row[1],row[2],prev[2]);
            }else{tri(start,row[0],row[1]);tri(start,row[1],row[2]);}
            prev=row;
        }
        const tip=vertex(p[0]+length*(dx-bend*dz),p[1]+rise,p[2]+length*(dz+bend*dx),edge,0,1);
        tri(prev[0],tip,prev[1]);tri(prev[1],tip,prev[2]);
    }
    function turn(p,yaw,tilt,surface=-1){
        const a=cos(yaw),b=sin(yaw),c=cos(tilt),s=sin(tilt);
        return (x,y,z,color)=>vertex(p[0]+a*(c*x+s*y)-b*z,p[1]+c*y-s*x,p[2]+b*(c*x+s*y)+a*z,color,0,surface);
    }
    function bulb(p,rx,ry,rz,dark,light,{sides=8,rings=5,tilt=0,yaw=0,lobes=0,depth=0,taper=0,stripe=null}={}){
        if(coarse){sides=stripe!==null&&lobes>5?32:6;rings=4;}
        const v=turn(p,yaw,tilt,id==='sunflower'||id==='corn'?-1:-2),base=v(0,-ry,0,dark),tip=v(0,ry,0,light);
        let prev;
        for(let j=1;j<rings;j++){
            const t=j*pi/rings,y=-cos(t),r=sin(t)*(1+taper*y);
            const row=[],color=blend(dark,light,.5+.5*y);
            for(let i=0;i<sides;i++){
                const a=i*tau/sides,lobe=cos(lobes*a),w=r*(1+depth*lobe);
                row.push(v(rx*w*cos(a),ry*y,rz*w*sin(a),stripe!==null&&lobe<-.5?stripe:color));
            }
            if(prev)join(prev,row);
            for(let i=0;i<sides;i++){
                const k=(i+1)%sides;
                if(!prev)tri(base,row[i],row[k]);
                if(j===rings-1)tri(tip,row[k],row[i]);
            }
            prev=row;
        }
    }
    function flower(p,r,petal,heart,n=5,yaw=0,tilt=0){
        const v=turn(p,yaw,tilt),core=v(0,.28*r,0,heart);
        const at=(a,k,h,c)=>v(r*k*cos(a),r*h,r*k*sin(a),c);
        for(let i=0;i<n;i++){
            const a=tau*i/n,b=pi/n;
            const left=at(a-b,.36,.1,heart),right=at(a+b,.36,.1,heart);
            tri(core,left,right);
            quad(left,at(a-.75*b,1,.42,petal),at(a+.75*b,1,.42,petal),right);
        }
    }
    const parts={vertex,quad,tri,tube,leaf,bulb,flower,grow,coarse};
    // Extend a buried stem into the central furrow below the leaf rosette.
    tube([0,-.15,0],[0,.04,0],.014,.012,0x62361e,0x486428);
    if(['tomato','pepper','eggplant','peas'].includes(id))bushCrop(parts,id);
    else if(['pumpkin','cucumber','zucchini','watermelon'].includes(id))vineCrop(parts,id);
    else if(id==='sunflower'||id==='corn')tallCrop(parts,id,coarse&&id==='sunflower');
    else if(id==='strawberry')strawberry(parts);
    else rosette(parts,id);
    return g.finish();
}

function bushCrop(g,id){
    const {tube,leaf,bulb,flower,vertex,tri,quad,grow,coarse}=g;
    const root=[0,-.018,0],tau=2*Math.PI;
    const side=([x,y,z],a,d,h)=>[x+d*Math.cos(a),y+h,z+d*Math.sin(a)];
    const along=(p,q,t)=>p.map((x,i)=>x+t*(q[i]-x));

    // The climbing stems share one root and wind around a pair of hazel sticks.
    if(id==='peas'){
        const cane=0x618932;
        function pod(p,a,n){
            // A pointed, curved shell with alternating raised peas and seams.
            const len=.153+.009*n;
            let last;
            for(let j=0;j<=10;j+=coarse?5:1){
                const t=j/10,w=Math.sin(Math.PI*t),b=.002+w**.47*(j%2?.033:.026);
                const mid=side(p,a,.073*t+.032*w,-len*t);
                const ring=[];
                for(let k=0;k<6;k++){
                    const u=k*tau/6,pt=side(side(mid,a,b*Math.cos(u),0),a+1.57,.74*b*Math.sin(u),0);
                    ring.push(vertex(...pt,k===0?0xb3cb50:j%2?0x7caf32:0x478322));
                }
                if(last)for(let k=0;k<6;k++)quad(last[k],last[(k+1)%6],ring[(k+1)%6],ring[k]);
                last=ring;
            }
        }
        for(const s of [-1,1]){
            tube([.14*s,-.023,0],[.041*s,.861,0],.013,.009,0x78522c,0xb08956);
            let p=root;
            for(let i=0;i<5;i++){
                const a=(s<0?Math.PI:0)+.87*Math.cos(i*2.7+s);
                const q=[s*(.125-.019*i),.153+.15*i+.023*s,(i%2?.025:-.025)*s];
                const end=side(q,a,.121-.008*i,.038);
                tube(p,q,.009,.007,0x417130,cane,4);
                tube(q,end,.005,.003,cane,cane,3);
                const w=.095-.006*i;
                for(const k of [-1,1])leaf(along(q,end,.58),a+k*1.22,w,w*.52,.023,.019,
                    0x315d33,i>2?0x679843:0x4c8038,0x95b957,'oval',k*.29);
                if(i===1||i===2||(i===3&&s>0)){
                    const tip=side(end,a,.024,.008);
                    tube(end,tip,.004,.003,cane,cane,3);
                    grow(tip,1);pod(tip,a,2*i+s);grow();
                }else if(i===4){
                    grow(end,2);flower(end,.033,0xffe3ed,0xae4e88,5,a,1);grow();
                    let curl=end;
                    for(let k=1;k<=(coarse?0:7);k++){
                        const point=side(end,a,.027*Math.sin(k*.78),.026*(1-Math.cos(k*.78)));
                        tube(curl,point,.003,.002,0x8db648,0xa3c457,3);
                        curl=point;
                    }
                }
                p=q;
            }
        }
        tube([-.12,.61,0],[.12,.61,0],.007,.007,0x825b32,0xb18151,4);
        return;
    }

    // A collar of sepals covers the joint of each fruit and its little stalk.
    function calyx(p,a,r,drop){
        for(let i=0;i<5;i++){
            const u=a+i*tau/5;
            tri(vertex(...side(p,u-.88,.34*r,-.001),0x446821),
                vertex(...side(p,u+.88,.34*r,-.001),0x526c28),
                vertex(...side(p,u,r,-drop),0x547426));
        }
    }
    if(id==='tomato'){
        let p=root;
        for(let i=0;i<8;i++){
            const t=i/7,a=i*2.4+.19*Math.cos(i),q=[.028*Math.sin(i),.14+.081*i,.023*Math.cos(1.4*i)];
            const end=side(q,a,.192-.058*t,.085*t-.028);
            tube(p,q,.014-.008*t,.013-.008*t,0x43682a,0x6e9336);
            tube(q,end,.006,.003,0x497a36,0x729639,4);
            // Compound leaves narrow towards the growing tip.
            for(const k of [-2,-1,0,1,2]){
                const base=along(q,end,1-.32*Math.abs(k)),w=(.159-.046*t)*(k===0?1:.81);
                leaf(base,a+Math.sign(k)*(.71+.28*Math.abs(k)),w,.41*w,.08*t-.067+.024*Math.sin(i+k),
                    .033,0x294c26,i<4?0x386c2a:0x548135,0x7f9f39,'serrated',k*.24);
            }
            if(i===2||i===4||i===6){
                const yaw=i*1.047+.23,stem=side(q,yaw,.108,.043);
                tube(q,stem,.008,.005,0x497730,0x759137);
                for(const k of [-1,0,1]){
                    const tip=side(stem,yaw+k*1.11,k===0?.159:.136,k===0?-.059:k*.026-.004);
                    const green=k===1&&i===6;
                    const r=(k===0?.071:k===1?.057:.063)*(1-.024*i),h=.94*r;
                    tube(stem,tip,.004,.003,0x597b32,0x6b892b,3);
                    grow(tip,1);
                    bulb(side(tip,0,0,-h),r,h,r,green?0x688324:0x871708,
                        green?0xc5ce54:k===1?0xff8926:0xf53b12,{sides:8,rings:5,lobes:4,depth:.068});
                    calyx(tip,yaw,r*.89,h*.36);
                    grow();
                }
            }
            if(i>=6){grow(end,2);flower(end,.024,0xffcd30,0xe88618,5,a,.85);grow();}
            p=q;
        }
        return;
    }

    // Split woody stems, narrow pointed pepper leaves and broad aubergine leaves.
    const egg=id==='eggplant',joint=[.008,.14,.014],bark=egg?0x624134:0x3f6824;
    tube(root,joint,.018,.015,0x68452d,bark);
    for(let i=0;i<3;i++){
        const a=i*tau/3+.17*Math.cos(i);
        const fork=side(joint,a,.127,.23+.036*i),top=side(fork,a+2.19,.101,(egg?.298:.231)-.014*i);
        tube(joint,fork,.013,.009,bark,0x597432);
        tube(fork,top,.009,.005,bark,0x749439);
        for(let j=0;j<7;j++){
            const base=j<3?along(joint,fork,.29+.26*j):along(fork,top,.13+.29*(j-3));
            const length=(egg?.211:.179)*(1-.066*j);
            const yaw=a+(j%2?1:-1)*(j===6?.32:1.12+.23*Math.cos(j+i));
            leaf(base,yaw,length,length*(egg?.47:.29),.021*j-.079,.06,
                egg?0x2c4a2c:0x224828,egg?0x4a7238:0x387331,egg?0x86985c:0x6d9a43,egg?'lobed':'oval',(j%2?.4:-.42));
        }
        for(let j=0;j<2;j++){
            if(j&&i===1)continue;
            const base=j?along(fork,top,.77):fork;
            const yaw=a+(j?-.87:.18),tip=side(base,yaw,.096,.025);
            tube(base,tip,.006,.004,bark,0x729139);
            const r=(egg?.064:.068)*(j?.79:1),h=r*(egg?1.89:1.22),tilt=.19+.11*i;
            const centre=side(tip,yaw,h*Math.sin(tilt),-h*Math.cos(tilt));
            const dark=egg?0x240d35:j?(i?0x43701a:0xbf490b):0x93190c;
            const light=egg?0x813d92:j?(i?0x94bd2e:0xffb729):0xff4818;
            grow(tip,1);
            bulb(centre,r,h,r,dark,light,{sides:egg?9:12,rings:6,yaw,tilt:-tilt,
                taper:egg?-.37:.19,lobes:egg?0:4,depth:egg?0:.17});
            calyx(tip,yaw,r*(egg?.75:.61),h*(egg?.37:.19));
            grow();
        }
        grow(top,2);flower(top,.033,egg?0xc692e2:0xfff9d9,0xfccd2c,5,a,.75);grow();
    }
}

function vineCrop(g,id){
    const {tube,leaf,bulb,flower,vertex,tri,quad,grow,coarse}=g;
    const pi=Math.PI,root=[0,-.02,0],stalk=0x52712b,tip=0x7d953b;
    const reach=(p,a,d,h)=>[p[0]+d*Math.cos(a),p[1]+h,p[2]+d*Math.sin(a)];
    function foliage(p,a,l,rise,roll){
        const melon=id==='watermelon',heart=id==='cucumber';
        leaf(p,a,l,l*(melon?.37:.49),rise,l*.28,0x254127,
            melon?0x4c773e:heart?0x467530:0x3c6b2e,melon?0x8aa260:0x78a345,
            heart?'heart':'lobed',roll);
    }
    function curl(p,a){
        if(coarse)return;
        const start=p;
        for(let i=1;i<=9;i++){
            const t=i*.86,w=.038-i*.0029;
            const q=reach(start,a,.022+w*Math.sin(t),.037-w*Math.cos(t));
            tube(p,q,.0026,.0023,tip,tip,3);p=q;
        }
    }
    // Five fluted petals widening from a deep orange throat.
    function trumpet(p,a,r){
        grow(p,2);
        const throat=vertex(...p,0xb74b06);
        const mid=reach(p,a,.43*r,r*.75);
        const rim=(s,w,h,c)=>vertex(...reach(reach(mid,a+s,w*r,0),a,-.43*h*r,h*r),c);
        for(let i=0;i<5;i++){
            const s=i*pi*.4;
            const u=rim(s-.63,.58,0,0xe4850d),v=rim(s+.63,.58,0,0xe4850d);
            const l=rim(s-.32,.95,.26,0xffba22),t=rim(s,1.14,.44,0xffd74d);
            const b=rim(s+.32,.95,.26,0xffba22);
            tri(throat,u,v);quad(u,l,t,v);tri(t,b,v);
        }
        grow();
    }
    if(id==='cucumber'){
        // The distant cucumber is trained on two rails. Keep that silhouette up close.
        for(const side of [-1,1])tube([side*.23,-.04,-.06],[side*.263,.82,-.1],.021,.015,0x664126,0xb58b57,6);
        for(const h of [.32,.728]){
            const z=-.047-h*.046;
            tube([-.314,h,z],[.316,h,z],.014,.014,0x895c35,0xb68852);
        }
        for(const side of [-1,1]){
            let prev=root;
            for(let i=0;i<6;i++){
                const h=.105+.135*i+(side>0?.028:0);
                const p=[side*(.12+.066*Math.sin(2.3*i+side)),h,-.036+.024*Math.cos(2*i)];
                tube(prev,p,.009,.007,stalk,tip);prev=p;
                if(i===5)curl(p,side*1.14);
                const a=(side>0?0:pi)+side*(i%2?.78:-.59);
                const petiole=reach(p,a,.062,.05);
                tube(p,petiole,.005,.003,stalk,tip,4);
                foliage(petiole,a,.18-.009*i,-.066+.016*i,side*.36);
                if(i%2===1){
                    const from=reach(p,pi*.5,.111,.009);
                    tube(p,from,.004,.003,stalk,tip,4);
                    grow(from,2);flower(from,.038,0xffc329,0xe3800b,5,1.5+side*.4,1);grow();
                }else if(i){
                    const a=pi*.5+side*.25;
                    const top=reach(p,a,.102,-.028),length=i===2?.246:.204;
                    tube(p,top,.008,.006,stalk,tip);
                    const down=reach(top,a,length*.19,-length*.98);
                    grow(top,1);
                    bulb(reach(top,a,length*.095,-length*.49),.036,length/2,.037,
                        0x4b862a,0x234a16,{sides:10,rings:6,tilt:.19,yaw:a+pi,taper:.08,lobes:5,depth:.024,stripe:0x3d711e});
                    flower(down,.011,0xcf9a39,0x815822,5,a,2.75);grow();
                }
            }
        }
        return;
    }

    if(id==='zucchini'){
        // Upright rosette with thick, grooved fruit radiating below its leaves.
        for(let i=0;i<14;i++){
            const a=i*2.4,h=i<9?.17+.065*Math.sin(i*4):.28+.034*Math.sin(i);
            const p=reach(root,a,i<9?.184:.092,h+.024);
            tube(root,p,.013,.006,0x405d24,0x80a147);
            foliage(p,a,i<9?.228:.191,i<9?-.067:.074,.42*Math.cos(3*i));
            if(i<9&&i%2===0){
                for(const side of [-1,1])leaf(p,a+side*.96,.124,.043,-.044,.036,
                    0x264728,0x42733a,0x91a969,'lobed',side*.35);
            }
            if(i%4===0){
                const q=reach(root,a+.54,.148,.275+.036*Math.cos(i));
                tube(root,q,.008,.005,stalk,tip);trumpet(q,a+.54,.063);
            }
        }
        for(const a of [.45,2.13,4.5]){
            const l=a>4?.255:.309;
            const start=reach(root,a,.067,.138);
            tube(root,start,.023,.014,0x436121,tip);
            grow(start,1);
            bulb(reach(start,a,.49*l,-.074*l),.059,l*.5,.057,0x1a4223,0x4d7f32,
                {sides:12,rings:7,tilt:pi*.5+.15,yaw:a,lobes:6,depth:.042,taper:.24,stripe:0x35632a});
            flower(reach(start,a,.988*l,-.149*l),.021,0xd6902d,0x986325,5,a,1.6);grow();
        }
        return;
    }

    // Leave a gap facing the largest fruit. Upper leaves rise behind it,
    // lower runners fork into smaller leaves and flowers at soil level.
    const pumpkin=id==='pumpkin';
    for(const a of [.26,2.87,3.87,4.78,5.65]){
        let prev=root;
        for(let i=0;i<3;i++){
            const angle=a+.18*Math.sin(i*3+a),p=reach(root,angle,.042+.103*i,.061);
            tube(prev,p,.009,.006,stalk,tip,4);prev=p;
            const dir=a+(i===1?.62:-.31);
            const leafBase=reach(p,dir,.036,[.223,.133,.087][i]+(.071-.018*i)*Math.cos(3*a));
            tube(p,leafBase,.007,.004,stalk,tip,4);
            foliage(leafBase,dir,(pumpkin?.206:.176)-i*.022,i===0?.071:-.042,Math.cos(2*a+i)*.44);
            if(!pumpkin)foliage(leafBase,dir+1,.116,-.022,-.41);
        }
        if(a<3)curl(prev,a);
        if(a<3||a>5){
            const b=a<1?1.48:a<3?1.7:5.32;
            const q=reach(prev,b,.091,.108);
            tube(prev,q,.006,.004,stalk,tip,4);
            if(pumpkin)trumpet(q,b,.061);
            else{grow(q,2);flower(q,.045,0xf4c034,0xe07b0a,5,b,.52);grow();}
        }
    }
    if(!pumpkin){
        const p=[0,.175,.164];
        grow([-.03,.012,.11],1);
        bulb(p,.165,.208,.164,0x2c5222,0x67913a,
            {sides:32,rings:9,tilt:1.49,yaw:.32,lobes:8,depth:.015,stripe:0x1c4825});
        const n=[-.19,.159,.101];
        tube(root,[-.192,.075,.01],.011,.007,stalk,tip);
        tube([-.192,.075,.01],n,.007,.005,tip,stalk);
        grow();
        return;
    }

    // Nine plump ribs enclosing the sunken stem socket. Darken the seams.
    grow([0,.012,.12],1);
    const ribs=coarse?2:1;
    let prev;
    for(const [h,r,skin,groove] of [
        [.026,.059,0x84330d,0x622810],[.034,.125,0xa53a04,0x87370d],
        [.089,.184,0xdb5406,0xa33804],[.17,.197,0xf37308,0xbc4606],
        [.246,.17,0xed790d,0xc64f04],[.298,.103,0xf18a13,0xcc5804],
        [.282,.036,0xb4530b,0x8b3f09]]){
        const ring=[];
        for(let i=0;i<36;i+=ribs){
            const a=i*pi/18+.13*h;
            const w=r*(i%4===0?.89:i%4===2?1:.974);
            ring.push(vertex(w*Math.cos(a),h,.171+w*Math.sin(a),i%4===0?groove:skin));
        }
        if(prev)for(let i=0;i<ring.length;i++){
            const j=(i+1)%ring.length;
            quad(prev[i],ring[i],ring[j],prev[j]);
        }
        else{
            const base=vertex(0,.031,.171,0x6d3511);
            for(let i=0;i<ring.length;i++)tri(base,ring[i],ring[(i+1)%ring.length]);
        }
        prev=ring;
    }
    const core=vertex(0,.263,.171,0x70330b);
    for(let i=0;i<prev.length;i++)tri(prev[i],core,prev[(i+1)%prev.length]);
    let node=[0,.269,.171];
    for(const q of [[.012,.353,.15],[-.018,.366,.08],[-.012,.307,-.062],root]){
        tube(node,q,node[1]<.28?.025:.011,.011,0x7a6325,0x67802d,7);
        node=q;
    }
    grow();
}

function tallCrop(g,id,simpleSun){
    const {tube,leaf,bulb,vertex,tri,quad,grow,coarse}=g,pi=Math.PI;
    const sun=id==='sunflower',h=sun?1.02:1.14;
    const axis=t=>[.049*t*t,t*h,.034*t*t];
    // At a distance keep the same axis, leaf positions and tilted flower.
    // A folded blade takes just six triangles instead of a full leaf grid.
    if(simpleSun){
        tube(axis(0),axis(.5),.023,.019,0x416529,0x658033,4);
        tube(axis(.5),axis(1),.019,.016,0x658033,0x749339,4);
        for(let i=0;i<10;i++){
            const a=i*2.4,t=.12+i*.081,l=.433-.085*t+.039*Math.sin(i);
            const [x,y,z]=axis(t),c=Math.cos(a),s=Math.sin(a);
            const base=vertex(x,y,z,0x244c20);
            const rise=-.135+.19*t;
            const mid=vertex(x+l*c*.56,y+.13+.46*rise,z+l*s*.56,0x89ad48);
            const tip=vertex(x+l*c,y+.046+rise,z+l*s,0x467429);
            for(const side of [-1,1]){
                const edge=(u,v,dy)=>vertex(x+l*(u*c-v*s*side),y+dy,z+l*(u*s+v*c*side),0x477b2a);
                const shoulder=edge(.23,.30,.069+.18*rise+.037*side*Math.cos(i));
                const rim=edge(.62,.23,.093+.55*rise+.029*side*Math.cos(i));
                if(side>0){tri(base,shoulder,mid);tri(mid,shoulder,rim);tri(mid,rim,tip);}
                else{tri(base,mid,shoulder);tri(mid,rim,shoulder);tri(mid,tip,rim);}
            }
        }
    }else{
        for(let j=0;j<4;j++)tube(axis(j/4),axis((j+1)/4),.022-j*.002,.02-j*.002,0x416529,0x749339,7);
        for(let i=0;i<10;i++){
            const a=i*2.4,t=.12+i*.081,l=.36-.085*t+.039*Math.sin(i);
            const p=axis(t),s=sun?.073:0;
            const q=[p[0]+s*Math.cos(a),p[1]+s*.63,p[2]+s*Math.sin(a)];
            if(sun)tube(p,q,.008,.005,0x426829,0x759438);
            leaf(q,a,l,sun?l*.421:.068,sun?-.135+.19*t:.21*t-.045,sun?.079:.186,
                0x244c20,sun?0x477b2a:0x638e31,0x8fb94a,sun?'heart':'blade',.33*Math.cos(i));
        }
    }
    if(!sun){
        for(const k of [-1,1]){
            const p=axis(k<0?.39:.55),a=k<0?-.26:2.75;
            const c=[p[0]+.068*Math.cos(a),p[1]+.125,p[2]+.068*Math.sin(a)];
            grow(p,1);
            bulb(c,.050,.152,.050,0x9a5a17,0xffde4e,{yaw:a,tilt:.48,sides:14,rings:8,lobes:7,depth:.051});
            for(const d of [-.8,0,.8])leaf(p,a+d,.092,.049,d?.231:.143,.023,0x39672a,0x89a83b,0xb5c559,'blade');
            for(let i=-2;i<=(coarse?-3:2);i++){
                const tip=[c[0]+.063*Math.cos(a),c[1]+.127,c[2]+.063*Math.sin(a)];
                tube(tip,[tip[0]+.033,tip[1]+.04+.018*Math.cos(i),tip[2]+.016*i],.004,.001,0xb37d29,0xe5bf48,3);
            }
            grow();
        }
        grow(axis(.89),2);
        for(let i=0;i<7;i++)tube(axis(.89),[.05+.081*Math.cos(i*2.4),1.21-.011*i,.038+.082*Math.sin(i*2.4)],
            .005,.002,0x989034,0xd5ae45,4);
        grow();
        return;
    }
    // The seed disc leans towards the sun. Two offset rows of petals curve
    // forward from the darker base around a domed centre.
    const [x,y,z]=axis(1);
    grow([x,y,z],5);
    const dot=(a,r,d,c)=>vertex(x+r*Math.cos(a),y+r*Math.sin(a)*.94+d*.34,z+d*.94-r*Math.sin(a)*.34,c);
    if(simpleSun){
        const centre=dot(0,0,.062,0x50220d),back=dot(0,0,-.05,0x3a5e1e);
        for(let i=0;i<18;i++){
            const a=i*pi/9,b=a+pi/9;
            const left=dot(a,.111,.018,0x98440a),right=dot(b,.111,.018,0x98440a);
            tri(centre,left,right);tri(back,right,left);
            const root=dot(a,.111,.018,0xec8706),end=dot(b,.111,.018,0xec8706);
            const tip=dot(a+pi/18,.209+.013*Math.cos(i*2.1),.04,0xffda20);
            const waist=dot(b,.158,.027,0xffb30a);
            tri(root,waist,tip);tri(root,end,waist);
        }
        return;
    }
    bulb([x,y,z],.119,.052,.119,0x455724,0x642e12,{yaw:pi/2,tilt:1.225,sides:18,rings:5});
    for(let i=0;i<34;i++){
        const a=i*2.39996,r=.199+.028*Math.cos(i*2.1),v=i%2?.041:.008;
        const b=dot(a,.087,.012,0xca5907),w=dot(a,.15,v+.026,0xffb60c);
        const lo=dot(a-.174,.15,v,0xf29104),hi=dot(a+.174,.15,v,0xf4a408);
        const tip=dot(a,r,v+.012,0xffe54c);
        tri(b,lo,w);tri(b,w,hi);tri(lo,tip,w);tri(w,tip,hi);
    }
    let prev;
    for(let j=0;j<6;j++){
        const row=[];
        for(let i=0;i<30;i++)row.push(dot((i+.44*j)*pi/15,.005+.019*j,
            .063-.0014*j*j+.003*(i%2),j===5?0xcd7105:(i+j)%3?0x592110:0x8c4515));
        if(prev)for(let i=0;i<30;i++)quad(prev[i],row[i],row[(i+1)%30],prev[(i+1)%30]);
        prev=row;
    }
}

function strawberry(g){
    const {tube,leaf,bulb,flower,tri,vertex,grow,coarse}=g;
    for(let i=0;i<9;i++){
        const a=i*2.4,r=.108+.045*Math.cos(i*3.7);
        const p=[r*Math.cos(a),.13+.067*Math.sin(i*2)+.4*r,r*Math.sin(a)];
        tube([0,-.025,0],p,.007,.004,0x405122,0x558c3a,4);
        for(const k of [-1,0,1])leaf(p,a+.97*k,k?.102:.138,.049,.028,.035,
            0x254625,0x426f27,0x77ab37,'serrated',k*.23);
        const q=[.223*Math.cos(a+.67),.157+.051*Math.cos(i),.223*Math.sin(a+.67)];
        if(i%3===0)q[1]=.238;
        tube(p,q,.004,.003,0x62892a,0x76a536,4);
        if(i%3===0){grow(q,2);flower(q,.045,0xfff9e9,0xffbf0a,5,a,.55);grow();continue;}
        const c=[q[0],q[1]-.048,q[2]];
        grow(q,1);
        bulb(c,.046,.059,.046,0x7c0e19,0xef2c1d,{taper:.45,sides:9,rings:6});
        for(let k=0;k<5;k++){
            const s=1.2566*k;
            tri(vertex(...q,0x51772c),vertex(q[0]+.042*Math.cos(s),q[1]-.014,q[2]+.042*Math.sin(s),0x427027),
                vertex(q[0]+.029*Math.cos(s+.68),q[1]+.002,q[2]+.029*Math.sin(s+.68),0x729b34));
        }
        for(let k=0;k<(coarse?0:12);k++){
            const s=k*2.4,t=(k-5.5)/9,r=.046*Math.sqrt(1-t*t)*(1+.45*t);
            const seed=(u,v)=>vertex(c[0]+r*Math.cos(s+u),c[1]+.059*t+v,c[2]+r*Math.sin(s+u),0xf9c668);
            tri(seed(-.071,.003),seed(.071,.003),seed(0,-.004));
        }
        grow();
    }
}

function rosette(g,id){
    const {leaf,tube,bulb,grow,coarse}=g;
    if(id==='cabbage'){
        grow([0,.05,0],4);
        bulb([0,.198,0],.182,.173,.183,0x335336,0xbdd88a,{sides:14,rings:9,lobes:5,depth:.037});
        grow();
        for(let i=0;i<23;i++){
            const a=i*2.4,t=i/22;
            const reach=.345-.126*t;
            leaf([0,.027,0],a,reach,.135-.047*t,.071+.22*t,.051+.019*t,
                0x1c4324,i<11?0x406e46:0x699943,0x98bc75,'heart',.26*Math.sin(i));
        }
        // Curled overlapping leaves wrap the core. Roll each edge into the
        // neighbouring leaf so it reads as a head from above as well as below.
        grow([0,.05,0],4);
        for(let i=0;i<12;i++){
            const a=i*2.4,reach=i<7?1.01:1.62;
            let last;
            for(let j=0;j<=6;j+=coarse?3:1){
                const t=j/6,b=t*reach-.49+.58*(i>=7);
                const row=[];
                for(let k=-2;k<=2;k+=coarse?2:1){
                    const s=k/2,u=a+s*(.66-.39*t**4)+.34*t;
                    const r=.193+.008*Math.cos(i)+.009*Math.abs(s)+.009*Math.sin(i+j+k);
                    const v=b-.16*s*s*t;
                    const color=k===0?0xc0d786:Math.abs(k)===2?0x86b960:i<7?0x649646:0x99bf68;
                    row.push(g.vertex(r*Math.cos(v)*Math.cos(u),.198+r*Math.sin(v),
                        r*Math.cos(v)*Math.sin(u),color,s,t));
                }
                if(last)for(let k=0;k<row.length-1;k++)g.quad(last[k],row[k],row[k+1],last[k+1]);
                last=row;
            }
        }
        grow();
        return;
    }
    const beet=id==='beet';
    grow([0,-.02,0],4);
    bulb([0,0,0],.097,.102,.09,beet?0x3a0f22:0x9c7a68,beet?0x7d2643:0xe6d9c4,
        {sides:21,rings:7,lobes:beet?3:7,depth:beet?.05:.14});
    grow([0,0,0],beet?3:0);
    for(let i=0;i<12;i++){
        const a=i*2.4,t=i/12;
        const p=[.064*Math.cos(a),.138+.041*t,.064*Math.sin(a)];
        tube([0,.056,0],p,.012,.008,beet?0x6a1a2c:0x94bb4d,beet?0x94304a:0x668b4c,5);
        leaf(p,a,.252-.167*t,beet?.094:.021,-.025+.253*t,beet?.062:.148,
            beet?0x3a4a28:0x355a31,beet?0x3d6a2c:0x457842,beet?0x5d6a33:0x82ad61,beet?'serrated':'blade',.39*Math.cos(i));
    }
    grow();
}
return vegetableShape;
})();

// A single attribute distinguishes folded leaves (v >= 0), waxy fruit (-2)
// and ordinary stems. Eight-attribute devices keep the same geometry unpatterned.
function vegetableSurface(shader){
    shader.vertexShader='varying vec3 vCrop;\n'+shader.vertexShader.replace(
        '#include <color_vertex>','#include <color_vertex>\n vCrop=vec3(uv,bud.w);');
    shader.fragmentShader='varying vec3 vCrop;\n'+shader.fragmentShader.replace(
        '#include <color_fragment>',`#include <color_fragment>
        float detail=1.-smoothstep(2.,5.4,vViewPosition.z);
        if(vCrop.y>=0. && detail>0.){
            float flank=abs(vCrop.x);
            float vein=abs(fract(5.*vCrop.y-.87*flank+.5)-.5);
            float lines=(1.-smoothstep(.01,.106,vein))*(1.-flank);
            float mid=1.-smoothstep(.012,.079,flank);
            float beetVein=step(2.5,vCrop.z)*step(vCrop.z,3.5);   // red ribs of a beet leaf
            diffuseColor.rgb*=1.+detail*(1.-beetVein)*(.42*lines+.57*mid-.14);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.012,.045),beetVein*detail*min(1.,.45*lines+.9*mid));
        }`).replace('#include <opaque_fragment>',`
        #if NUM_DIR_LIGHTS > 0
        if(vCrop.y < -1.5 && detail>0.){
            vec3 halfVector=normalize(normalize(vViewPosition)+directionalLights[0].direction);
            float gloss=pow(max(dot(halfVector,normal),0.),34.);
            outgoingLight+=directionalLights[0].color*(.092*gloss*detail);
        }
        #endif
        #include <opaque_fragment>`);
}
