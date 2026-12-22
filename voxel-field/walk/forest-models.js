'use strict';

// Один буфер на матеріал у межах об’єкта. Дошки, шви, пір’я та камінці
// не додають окремих викликів малювання. Текстури спільні з ринком і лісом.
function forestModels(T,{texture,oak}){
    const materials={},geo={},v=(...a)=>new T.Vector3(...a),up=v(0,1,0);
    for(const [name,path] of Object.entries({cloth:'market/canvas.jpg',wood:'decor/oak_wood_planks.jpg',
        rock:'models/ground-gravel.webp',plume:'forest/plumage.webp',plain:null,lit:null})){
        const M=name==='lit'?T.MeshBasicMaterial:T.MeshLambertMaterial;
        const mat=materials[name]=new M({vertexColors:true,side:name==='cloth'?T.DoubleSide:T.FrontSide});
        if(path)texture(path).then(t=>{mat.map=t;mat.needsUpdate=true;}).catch(()=>{});
    }
    const unit=new T.Object3D(),col=new T.Color(),point=v(),normal=v(),norm=new T.Matrix3();
    let parts;
    function piece(shape,c,x,y,z,w,h,d,m,rotation){
        const a=parts[m]??={p:[],n:[],c:[],uv:[],i:[]},start=a.p.length/3;
        const {position,normal:n,uv}=shape.attributes;
        unit.position.set(x,y,z);unit.scale.set(w,h,d);
        unit.quaternion.identity();if(rotation)unit.quaternion.copy(rotation);
        unit.updateMatrix();norm.getNormalMatrix(unit.matrix);col.set(c);
        for(let i=0;i<position.count;i++){
            point.fromBufferAttribute(position,i).applyMatrix4(unit.matrix).toArray(a.p,a.p.length);
            normal.fromBufferAttribute(n,i).applyNormalMatrix(norm).toArray(a.n,a.n.length);
            col.toArray(a.c,a.c.length);const span=m==='rock'?.19:1;
            a.uv.push(uv.getX(i)*span,uv.getY(i)*span);
        }
        for(const i of shape.index.array)a.i.push(start+i);
    }
    function box(x,y,z,w,h,d,c,m='wood',rot){
        piece(geo.box??=new T.BoxGeometry(),c,x,y,z,w,h,d,m,rot);
    }
    function oval(x,y,z,w,h,d,c,m='plain',rot){
        piece(geo.ball??=new T.SphereGeometry(1,10,7),c,x,y,z,w,h,d,m,rot);
    }
    function rod(a,b,r,c,m='wood',tip=r){
        const diff=v(...b).sub(v(...a)),len=diff.length(),mid=v(...a).lerp(v(...b),.5);
        const k=tip/r;
        piece(geo[k]??=new T.CylinderGeometry(k,1,1,9),c,mid.x,mid.y,mid.z,r,len,r,m,
            new T.Quaternion().setFromUnitVectors(up,diff.normalize()));
    }
    function batch(draw){
        parts={};draw();
        const group=new T.Group();
        for(const [k,a] of Object.entries(parts)){
            const g=new T.BufferGeometry();
            for(const [name,data,n] of [['position',a.p,3],['normal',a.n,3],['uv',a.uv,2],['color',a.c,3]])
                g.setAttribute(name,new T.Float32BufferAttribute(data,n));
            g.setIndex(a.i);
            const mesh=new T.Mesh(g,materials[k]);
            mesh.receiveShadow=true;group.add(mesh);
        }
        return group;
    }
    const tau=2*Math.PI,iron=0x363a35,rope=0xd3b070,pine=0xc99e6b,bark=0x79523b;
    function stones(r,n,y,sz){
        for(let i=0;i<n;i++){
            const a=i*tau/n,s=sz*(1+.18*Math.sin(i*13));
            oval(r*Math.cos(a),y,r*Math.sin(a),s,s*.73,s*.94,i%2?0xb5a691:0xd7cec5,'rock');
        }
    }
    function tent(){
        // Натягнутий тент: секції між дугами провисають, вхід відкритий.
        box(0,.05,0,2.42,.15,2.58,0x2c4140,'cloth');
        const arc=(i,j)=>{
            const t=i*Math.PI/20,z=j/10;
            return [Math.cos(t)*(1.22-.045*Math.sin(Math.PI*z)),.12+Math.sin(t)*(1.74-.11*Math.sin(Math.PI*z)),2.54*z-1.27];
        };
        for(let i=0;i<=20;i+=2){
            const a=arc(i,10),b=arc(20-i,0);
            if(i>0&&i<20)rod(b,[0,.1,-1.27],.02,iron,'cloth');
            if(i<20)for(const j of [0,10])rod(arc(i,j),arc(i+2,j),.028,iron,'cloth');
            if(i===2||i===18)rod(a,[a[0]*1.23,0,1.61],.009,rope,'cloth');
        }
        box(0,.16,0,1.05,.11,2.21,0x254250,'cloth');
        oval(0,.25,-.82,.46,.13,.24,0xecdfba,'cloth');
        for(let i=0;i<9;i++)oval(0,.24,.97-i*.162,.45+i*.009,.124,.126,i%2?0x27888b:0x288387,'cloth');
        const pos=[],uv=[],indices=[];
        for(let j=0;j<=10;j++)for(let i=0;i<=20;i++){
            pos.push(...arc(i,j));uv.push(i/20,j/10);
            const k=i+j*21;
            if(i&&j)indices.push(k-22,k-21,k,k-22,k,k-1);
        }
        // Задня стінка та дві бічні поли біля входу.
        pos.push(0,.12,-1.27);uv.push(.5,0);
        for(let i=0;i<20;i++)indices.push(231,i,i+1);
        for(const side of [-1,1]){
            const k=pos.length/3;
            pos.push(side*.78,.12,1.27);uv.push((1+side*.63)/2,0);
            for(let i=0;i<10;i++){
                const a=side>0?210+i:230-i;
                indices.push(k,a,a+side);
            }
            rod([side*.78,.12,1.27],[0,1.86,1.27],.04,0xf9cb73,'cloth');
        }
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
        g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
        piece(g,0xf19a32,0,0,0,1,1,1,'cloth');
    }
    function pack(){
        oval(0,.42,0,.36,.47,.245,0x375f53,'cloth');
        oval(0,.7,.06,.37,.19,.254,0x568670,'cloth');
        oval(0,.33,.19,.28,.215,.13,0xb05a26,'cloth');
        rod([-.44,.16,0],[.44,.16,0],.153,0xe6a349,'cloth');
        for(const s of [-1,1]){
            const x=s*.195;
            box(x,.42,.298,.047,.54,.034,0x322d23,'cloth');
            box(x,.52,.319,.07,.066,.025,0xbcb6a2,'cloth');
            rod([s*.29,.16,0],[s*.36,.16,0],.16,iron,'cloth');
            oval(s*.149,.46,-.18,.079,.32,.15,0x36453d,'cloth');
        }
    }
    function tower(){
        for(const s of [-1,1])for(const t of [-1,1]){
            const x=1.3*s,z=1.3*t;
            rod([x,-.32,z],[x*.77,6.5,z*.77],.118,pine);
            for(const y of [.45,2.7]){
                const a=1.27-.045*y;
                rod([a*s,y,a*t],[-(a-.1)*s,y+2.27,(a-.1)*t],.058,bark);
            }
            for(const y of [5.58,6.25]){
                box(0,y,t*1.06,2.45,.102,.105,pine);
                box(s*1.06,y,0,.105,.102,2.45,pine);
            }
        }
        box(0,5.12,0,2.74,.2,2.74,0xb9844b);
        for(const s of [-1,1]){
            rod([s*.37,0,1.66],[s*.37,5.27,1.23],.059,pine);
            for(let j=-3;j<=3;j++){
                box(j*.247,5.76,s*1.06,.045,1,.045,bark);
                box(s*1.06,5.76,j*.247,.045,1,.045,bark);
            }
        }
        for(let i=1;i<17;i++)box(0,i*.305,1.66-i*.025,.8,.085,.131,rope);
    }
    function bridge(){
        const h=u=>ForestCamp.bridgeHeight(u)-5.23;
        for(let i=-14;i<=14;i++){
            const u=i*.195;
            box(u,h(u)-.066,0,.19,.132,1.98,i%3?0xdab989:0xc6a478);
        }
        for(const s of [-1,1]){
            for(let i=-2;i<=2;i++){
                const u=i*1.31,z=s*.91;
                rod([u,-1.42,z],[u,h(u)+.85,z],.072,bark);
                if(i===2)continue;
                for(const y of [-.17,.44,.8])rod([u,h(u)+y,z],[u+1.31,h(u+1.31)+y,z],y<0?.122:.045,pine);
            }
        }
    }
    function hut(){
        oval(0,.12,-1.14,2.03,2.12,1.56,0x788d4b,'rock');
        box(0,-.403,0,3.08,.834,.56,0xb5a487,'rock');
        box(0,-.088,.409,1.339,.21,.31,pine);
        box(0,-.318,.633,1.415,.326,.22,0xaa8461);
        for(const side of [-1,1])for(let i=0;i<3;i++){
            oval(side*(1.52+.188*i),.096-i*.09,.085,.41,.496-i*.08,.413,0x808153,'rock');
        }
        for(let i=0;i<13;i++)rod([-1.49,i*.152,.1],[1.49,i*.152,.1],.092,i%2?pine:0xad8655);
        box(0,.89,.222,1.06,1.85,.1,0x563821);
        for(let i=0;i<6;i++)box((i-2.5)*.15,.85,.29,.14,1.73,.08,bark);
        for(const y of [.31,1.43])box(0,y,.35,.94,.09,.072,iron);
        oval(.28,.92,.411,.061,.061,.061,rope,'wood');
        for(const s of [-1,1]){
            rod([s*1.46,-.48,.26],[s*1.46,2,.26],.11,bark);
            box(s*.947,1.19,.26,.51,.61,.084,0xffcd70,'lit');
            box(s*.947,1.19,.32,.516,.052,.072,bark);
            box(s*.947,1.19,.32,.046,.61,.072,bark);
        }
        box(0,2,0,3.49,.19,1.16,bark);
        oval(0,2.04,-.29,1.94,.28,1.06,0x8b9352,'rock');
        rod([-.88,2,-.25],[-.88,2.84,-.25],.15,iron);
        rod([-.88,2.8,-.25],[-.88,2.9,-.25],.21,pine);
    }
    function spring(){
        stones(.62,12,.072,.199);
        oval(0,.175,0,.61,.042,.61,0x497f81);
        for(const s of [-1,0,1])oval(.41*s,.24,-.55,.38,.56-Math.abs(s)*.23,.31,0xa4a886,'rock');
        rod([0,.63,-.54],[0,.6,.07],.083,bark);
        const arc=i=>[0,.602-.0063*i*i,.074+.033*i];
        for(let i=0;i<8;i++)rod(arc(i),arc(i+1),.031-i*.001,0x8eb1b5,'plain');
        for(let i=0;i<9;i++){
            const a=i*tau/9;
            oval(.049*Math.cos(a),.218,.324+.036*Math.sin(a),.022,.014,.029,0xc5d4cc);
        }
    }
    function owl(){
        // Сіра сова. Темний обідок лицевого диска та світлі брови.
        oval(0,.247,0,.144,.218,.132,0xb89165,'plume');
        oval(0,.23,.062,.123,.176,.094,0xffedcc,'plume');
        oval(0,.431,.014,.165,.143,.143,0x9e7958,'plume');
        for(const s of [-1,1]){
            oval(.13*s,.226,-.018,.058,.192,.124,0x846144,'plume');
            oval(.06*s,.43,.114,.092,.111,.051,0x715544,'plume');
            oval(.06*s,.43,.122,.084,.101,.052,0xe8c298,'plume');
            oval(.054*s,.438,.166,.042,.039,.019,0x655244,'plume');
            oval(.053*s,.441,.178,.025,.026,.014,0x413322);
            oval(.053*s,.442,.183,.02,.021,.012,0x191312);
            oval(.053*s-.006,.45,.195,.004,.004,.003,0xfff5da);
            rod([.009*s,.438,.176],[.09*s,.499,.147],.012,0xffefd2,'plume',.005);
            oval(.05*s,.061,.019,.037,.056,.042,0xd4bb91,'plume');
            for(let i=-1;i<=1;i++){
                const x=.05*s+i*.017;
                rod([x,.042,.046],[x,.005,.091],.008,0x967b5a,'plain',.006);
                rod([x,.005,.091],[x,-.019,.092],.006,0x34281c,'plain',.001);
            }
        }
        rod([0,.413,.167],[0,.394,.201],.016,0xd7c092,'plain',.012);
        rod([0,.394,.201],[0,.365,.194],.012,0xad8b61,'plain',.002);
    }
    function nest(){
        rod([0,-.12,0],[0,.96,0],.121,bark);
        rod([-.4,.7,0],[.39,1.12,0],.06,bark);
        for(let i=0;i<34;i++){
            const a=i*tau/11,r=.25+i*.002;
            rod([r*Math.cos(a),.96+i*.006,r*Math.sin(a)],[r*Math.cos(a+.89),.99+i*.006,r*Math.sin(a+.89)],.024,i%3?pine:bark);
        }
        oval(0,1,0,.3,.092,.3,0x6b4722,'wood');
        for(let i=-1;i<=1;i++)oval(i*.123,1.143,i?.06:-.07,.077,.104,.077,0xb4ded4);
    }
    function den(){
        oval(0,.033,0,.66,.464,.568,0x796448,'rock');
        oval(0,.078,.38,.27,.264,.203,0x251d18,'rock');
        for(const s of [-1,1])oval(.403*s,.086,.358,.163,.199,.21,0x868269,'rock');
    }
    function chest(){
        box(0,.18,0,.735,.378,.48,pine);
        for(const s of [-1,1])box(.249*s,.18,0,.066,.4,.503,iron);
        box(0,.314,.254,.086,.122,.037,0xe6b445);
        box(0,.37,0,.64,.022,.409,bark);
        for(let i=0;i<13;i++)oval(.23*Math.sin(i*5),.39+i*.002,.132*Math.cos(i*3),.059,.019,.055,0xffc149,'lit');
    }
    function oakTrunk(){
        for(let i=0;i<11;i++){
            const a=i*tau/11;
            rod([0,1.11,0],[1.48*Math.cos(a),-.03,1.48*Math.sin(a)],.27,bark,'wood',.052);
        }
        rod([0,1.75,0],[.86,1.82,1.75],.126,bark,'wood',.064);
    }
    function fire(){
        stones(.51,13,.074,.15);
        oval(0,.06,0,.48,.067,.48,0x33261d,'rock');
        for(let i=0;i<7;i++){
            const a=i*tau/7;
            rod([.415*Math.sin(a),.137,.415*Math.cos(a)],[0,.292,0],.055,i%2?0x613622:0x372d24);
        }
        for(const s of [-1,1])rod([s*.49,.023,0],[s*.49,.627,0],.026,bark);
        rod([-.64,.601,0],[.68,.601,0],.015,iron);
    }
    function sign(){
        rod([0,-.34,0],[0,1.86,0],.06,bark);
        box(0,1.526,0,.97,.721,.116,pine);
        for(const s of [-1,1]){
            const z=.066*s;
            box(0,1.51,z,.88,.606,.02,0x144a40,'plain');
            for(const a of [-1,1])rod([0,1.754,z],[a*.294,1.291,z],.036,0xffde94,'lit');
            box(0,1.305,z,.58,.043,.031,0xffde94,'lit');
            rod([0,1.481,z],[0,1.309,z],.032,0xffde94,'lit');
        }
    }
    const models={tower,bridge,hut,spring,owl,nest,den,chest,tent,pack,fire,oak:oakTrunk,sign,
        seat:()=>{
            rod([0,.217,-.829],[0,.217,.829],.219,0x694a37);
            for(const s of [-1,1])for(let i=0;i<4;i++){
                const z=(.829+.002*i)*s;
                rod([0,.217,z],[0,.217,z+.002*s],.196-i*.044,i%2?0xd5a476:0xf1c893);
            }
        },
        lid:()=>{box(0,.067,0,.748,.137,.521,pine);for(const s of [-1,1])box(s*.25,.067,0,.066,.151,.533,iron);},
        fungi:()=>{for(let i=-1;i<=1;i++){
            rod([i*.162,-.07,0],[i*.162,.08,0],.024,0xf39847,'plain',.061);
            oval(i*.162,.066,0,.083,.032,.083,0xff9c32);
        }},
        roast:()=>{oval(0,0,0,.237,.086,.083,0xf1a35e);rod([.181,0,0],[.301,0,0],.018,0xbb6326,'plain',.082);},
        flames:()=>{for(let i=0;i<11;i++){
            const a=i*tau/11;
            oval(.31*Math.cos(a),-.045,.31*Math.sin(a),.053,.032,.048,i%2?0xff5916:0xffb424,'lit');
        }},
        prints:()=>{for(let i=0;i<9;i++){
            const x=i%2?.083:-.083,z=i*.402;
            oval(x,0,z,.059,.008,.047,0x472e1a);
            for(let j=-1;j<=1;j++)oval(x+j*.048,0,z-.054-.02*(1-Math.abs(j)),.019,.008,.023,0x472e1a);
        }}
    };
    function build(id){
        const g=batch(models[id]);g.name='forest-'+id;
        if(id==='oak'&&oak){
            const crown=new T.InstancedMesh(oak.geometry,oak.material,1);
            crown.setMatrixAt(0,new T.Matrix4().makeScale(1.65,1.54,1.65));g.add(crown);
        }
        return g;
    }
    return build;
}
