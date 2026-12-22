'use strict';

// Строим только на площадке. Детали каждого узла собираются в один буфер,
// отдельно движутся сито, лента с породой, затвор и груз в кузове.
function quarryWorks(T,scene,job,block){
    const stone=job.site.id==='stone';
    const ink=0x20323b,dark=0x11242a,steel=0x71858a,zinc=0xb4c3c1,white=0xefe9d6,
        paint=stone?0xb74925:0x117269,trim=stone?0x82331f:0x09473f,
        yellow=0xf5ae29,orange=0xd17416,red=0xc8341c,glass=0x285263,base=0x98938a;
    const pickables=[],nodes=[],v=new T.Vector3(),normal=new T.Vector3(),c=new T.Color();
    // Большой карьер на карте (site.real): краска выгорела, зелёное и синее — серое железо.
    const tone={};
    function weather(c){
        c.getHSL(tone);
        const warm=tone.h<.17||tone.h>.94;
        c.setHSL(warm?tone.h:.1,tone.s*(warm?.62:.12),tone.l*(warm?.86:.8));
    }
    const cube=new T.BoxGeometry(),axis=new T.Vector3(0,1,0);
    const grain=new Uint8Array(64*64*4);
    for(let i=0;i<grain.length;i+=4){
        const a=233+Math.floor(21*Math.sin(i*197.37)**2);
        grain.set([a,a,a,255],i);
    }
    const texture=new T.DataTexture(grain,64,64);
    texture.magFilter=T.LinearFilter;texture.needsUpdate=true;
    const enamel=new T.MeshStandardMaterial({map:texture,vertexColors:true,roughness:.7,metalness:.12});
    if(job.site.real){
        // Пыль снизу и потёки: без отдельной картинки, по месту в мире.
        enamel.metalness=.05;enamel.roughness=.86;
        enamel.onBeforeCompile=s=>{
            s.vertexShader='varying vec3 grimeAt;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ngrimeAt=position;');
            s.fragmentShader='varying vec3 grimeAt;\nfloat grimeHash(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}\n'+
                'float grime(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(grimeHash(i),grimeHash(i+vec3(1,0,0)),f.x),mix(grimeHash(i+vec3(0,1,0)),grimeHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(grimeHash(i+vec3(0,0,1)),grimeHash(i+vec3(1,0,1)),f.x),mix(grimeHash(i+vec3(0,1,1)),grimeHash(i+vec3(1,1,1)),f.x),f.y),f.z);}\n'+
                s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
                float streak=grime(grimeAt*vec3(6.,.7,6.)),patches=grime(grimeAt*1.7),fine=grime(grimeAt*15.);
                diffuseColor.rgb*=.8+.3*patches+.12*fine;
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.115,.066,.035),smoothstep(.56,.8,streak*.6+patches*.4)*.62);
                float dust=smoothstep(1.9,0.,grimeAt.y)*smoothstep(.2,.62,patches);
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.265,.21),dust*.7);`);
        };
    }
    const lit=new T.MeshBasicMaterial({vertexColors:true});
    const obj=new T.Object3D(),matrix=new T.Matrix3();
    let points=[],normals=[],colors=[],indices=[],uv=[];
    function add(g,x,y,z,color,sx,sy,sz,rot){
        obj.position.set(x,y,z);obj.scale.set(sx,sy,sz);
        if(rot?.isQuaternion)obj.quaternion.copy(rot);
        else obj.rotation.set(...(rot||[0,0,0]));
        obj.updateMatrix();matrix.getNormalMatrix(obj.matrix);
        const a=g.attributes,start=points.length/3;
        c.setHex(color);
        if(job.site.real)weather(c);
        for(let i=0;i<a.position.count;i++){
            v.fromBufferAttribute(a.position,i).applyMatrix4(obj.matrix);
            normal.fromBufferAttribute(a.normal,i).applyNormalMatrix(matrix);
            points.push(v.x,v.y,v.z);normals.push(normal.x,normal.y,normal.z);
            const ao=.8+.2*Math.min(1,Math.max(0,v.y*1.2));
            colors.push(c.r*ao,c.g*ao,c.b*ao);uv.push(a.uv.getX(i),a.uv.getY(i));
        }
        for(const idx of g.index.array)indices.push(start+idx);
    }
    const box=(x,y,z,w,h,d,color,rot)=>add(cube,x,y,z,color,w,h,d,rot);
    function tube(x,y,z,r,h,col,rot,top=r,n=12){
        add(new T.CylinderGeometry(top,r,h,n),x,y,z,col,1,1,1,rot);
    }
    function beam(a,b,w,col,round=false){
        const d=new T.Vector3(...b).sub(new T.Vector3(...a)),h=d.length();
        const q=new T.Quaternion().setFromUnitVectors(axis,d.normalize());
        const pos=a.map((x,i)=>(x+b[i])/2);
        if(round)tube(...pos,w/2,h,col,q,w/2,6);
        else box(...pos,w,h,w,col,q);
    }
    function flush(id,material=enamel,interactive=true){
        const g=new T.BufferGeometry();
        for(const [name,data] of Object.entries({position:points,normal:normals,color:colors,uv}))
            g.setAttribute(name,new T.Float32BufferAttribute(data,name==='uv'?2:3));
        g.setIndex(indices);
        const m=new T.Mesh(g,material);
        m.position.y=15;m.castShadow=m.receiveShadow=material===enamel;
        m.userData.station=id;scene.add(m);nodes.push(m);if(interactive)pickables.push(m);
        points=[];normals=[];colors=[];indices=[];uv=[];
        return m;
    }
    function sign(id,text,x,y,z,w,h,bg='#183b42'){
        const canvas=document.createElement('canvas');
        canvas.width=512;canvas.height=128;
        const ctx=canvas.getContext('2d');
        ctx.fillStyle=bg;ctx.fillRect(0,0,512,128);
        ctx.strokeStyle='#f8eacb';ctx.lineWidth=4;ctx.strokeRect(7,7,498,114);
        ctx.fillStyle='#fff6e3';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.font='bold 67px sans-serif';ctx.fillText(text,256,68,467);
        const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
        const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:t}));
        m.position.set(x,15+y,z);m.userData.station=id;scene.add(m);nodes.push(m);pickables.push(m);
    }
    const face=[Math.PI/2,0,0],side=[0,0,Math.PI/2];
    function foot(x,z,h){
        box(x,.14,z,.66,.28,.66,base);box(x,.3,z,.48,.07,.48,steel);
        box(x,h/2+.15,z,.21,h-.3,.21,ink);
        for(const dx of [-.18,.18])tube(x+dx,.36,z+.16,.04,.065,zinc,null,.04,6);
    }
    function rail(a,b){
        for(const p of [a,b])tube(p[0],p[1]+.49,p[2],.033,1,yellow,null,.033,6);
        for(const h of [.51,1])beam([a[0],a[1]+h,a[2]],[b[0],b[1]+h,b[2]],.06,yellow,true);
    }
    function ladder(x,z,from,to){
        for(const d of [-.34,.34])box(x+d,(from+to)/2,z,.055,to-from,.09,steel);
        for(let y=from+.15;y<to;y+=.31)tube(x,y,z,.026,.68,zinc,side,.026,6);
    }
    // Бетонные карты с деформационными швами. Край плиты окрашен у проезда.
    function platform(x,z,w,d){
        box(x,.025,z,w,.055,d,base);
        for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)
            box(x+i*w/3,.056,z+j*d/3,w/3-.042,.062,d/3-.042,(i+j)%2?0xbcb9ae:0xb3ada0);
        for(const side of [-1,1])box(x+side*(w/2-.14),.099,z,.085,.022,d-.2,yellow);
    }
    // Весовая. Бытовка с профилированным фасадом, угловым остеклением и навесом.
    block(-11,-8,5.35,4.4);block(-9.5,-5.4,2.05,1.55);
    platform(-11,-7.8,6.39,5.95);
    box(-11,.15,-8,5.25,.3,4.12,base);
    box(-11,1.68,-8,5,2.8,3.8,white);
    box(-11,.62,-8,5.06,.67,3.86,paint);
    for(let i=0;i<32;i++){
        const x=-13.4+i*.155;
        box(x,1.97,-6.09,.025,2,.04,0xd2cbb6);
        box(x,.61,-6.05,.033,.63,.05,trim);
    }
    for(let i=0;i<24;i++)box(-8.49,1.96,-9.8+i*.157,.05,2,.024,0xd6ccba);
    for(const x of [-13.49,-8.51])for(const z of [-9.91,-6.09])box(x,1.69,z,.14,2.85,.14,trim);
    for(const x of [-12.42,-11.05]){
        box(x,1.77,-6.035,1.34,1.43,.14,ink);
        box(x,1.78,-5.952,1.2,1.27,.04,glass);
        box(x,2.11,-5.924,1.2,.59,.02,0x598095);
        box(x,1.83,-5.895,1.25,.063,.045,white);
        box(x,1.04,-5.95,1.46,.085,.32,zinc);
        box(x,1.79,-5.9,.056,1.34,.052,white);
    }
    for(const z of [-8.81,-7.25]){
        box(-8.45,1.8,z,.14,1.38,1.5,ink);
        box(-8.36,1.8,z,.07,1.24,1.36,glass);
        box(-8.31,2.06,z,.04,.66,1.36,0x567886);
        box(-8.26,1.8,z,.05,1.28,.05,white);
        box(-8.34,1.09,z,.3,.08,1.62,zinc);
    }
    box(-9.5,1.5,-6.025,1.22,2.41,.16,trim);box(-9.5,1.5,-5.93,1.06,2.3,.05,paint);
    box(-9.5,2,-5.89,.78,.88,.04,white);box(-9.5,2,-5.85,.69,.8,.04,glass);
    box(-9.13,1.35,-5.8,.18,.05,.09,zinc);
    for(let i=0;i<2;i++)box(-9.5,.085+i*.165,-5.38-i*.21,1.72,.17,1.28-i*.41,base);
    for(const x of [-10.28,-8.72]){
        tube(x,.66,-4.84,.04,.99,paint);
        beam([x,1.16,-4.84],[x,1.38,-5.93],.075,paint,true);
    }
    box(-11,3.11,-8,5.62,.16,4.36,trim);
    for(const side of [-1,1]){
        const z=-8+side*1.14,rot=[side*.29,0,0];
        box(-11,3.47,z,5.77,.13,2.4,paint,rot);
        for(let i=0;i<24;i++)box(-13.76+i*.24,3.56,z,.039,.046,2.38,trim,rot);
    }
    tube(-11,3.85,-8,.085,5.86,trim,side);
    box(-11,3.02,-5.49,5.65,.12,1.35,paint,[.13,0,0]);
    for(const x of [-13.25,-10.32,-8.72])beam([x,2.43,-6],[x,2.93,-4.96],.09,trim);
    tube(-12.95,4.2,-8.5,.045,3.2,ink);
    for(const y of [5.47,5.72])tube(-12.95,y,-8.5,.028,1.04,steel,side);
    // Закрытые торцы двускатной крыши.
    for(const x of [-13.5,-8.5]){
        for(let i=0;i<11;i++)box(x,3.21+.053*i,-8,.09,.054,4-.35*i,trim);
    }
    box(-11.76,2.97,-4.8,3.13,.55,.09,trim);
    sign(-1,'ДИСПЕТЧЕРСЬКА',-11.76,2.97,-4.74,3.07,.51);
    box(-8.96,1.55,-5.87,.1,.18,.055,ink);
    for(const x of [-13.48,-8.61]){
        tube(x,1.61,-5.87,.05,3.05,steel);
        for(const y of [.5,2.43])tube(x,y,-5.87,.066,.085,zinc);
    }
    box(-12.5,.55,-5.66,1.2,.91,.54,steel);
    for(let i=0;i<7;i++)box(-12.5,.29+i*.09,-5.37,1.07,.045,.04,ink);
    tube(-12.73,.55,-5.32,.39,.085,zinc,face,.39,20);
    tube(-12.73,.55,-5.26,.33,.04,ink,face,.33,20);
    for(let i=0;i<6;i++)box(-12.73,.55,-5.225,.62,.022,.03,steel,[0,0,i*.524]);
    for(const x of [-6.4,6.4]){
        block(x,-11,.65,.65);
        foot(x,-11,5.7);box(x,5.66,-11,1.6,.12,.13,steel);
        for(const d of [-.38,.38])box(x+d,5.9,-11,.69,.42,.21,ink,[-.6,0,0]);
    }
    flush(-1);
    for(const x of [-6.4,6.4])for(const d of [-.38,.38])box(x+d,5.84,-10.9,.61,.33,.04,0xfff6ba,[-.6,0,0]);
    const lenses=flush(-1,lit);
    // На карте новых ламп не добавляем: от них пересобираются все материалы города.
    const flood=job.site.real?new T.Object3D():new T.PointLight(0xffebbc,125,18,1.7);
    flood.position.set(0,20,-7);scene.add(flood);

    // Утопленные секции приёмки, стальные окантовки, стрелки заднего хода.
    box(0,.019,-9.5,10,.044,7,dark);
    for(let i=0;i<35;i++)box(0,.061,-12.9+.2*i,9.85,.05,.124,0x298262);
    for(let x=-4.8;x<5;x+=1.6)box(x,.074,-9.5,.1,.048,7,0x63ad80);
    for(const x of [-4.95,4.95]){
        box(x,.078,-9.5,.18,.084,7.2,0x9deba7);
        for(let i=0;i<18;i++)box(x*1.053,.045,-12.9+i*.4,.31,.065,.4,i%2?yellow:ink);
    }
    for(const x of [-3.55,3.55])for(const z of [-8,-10,-12]){
        for(const d of [-1,1])box(x+d*.26,.113,z,.66,.036,.14,0xb8ffca,[0,-d*.6,0]);
    }
    for(const x of [-5.5,5.5])for(const z of [-9.5,-1]){
        for(let j=0;j<6;j++)tube(x,.16+j*.28,z,.135,.28,j%2?white:z===-1?paint:0x16815b);
        tube(x,1.73,z,.15,.1,steel);
    }
    flush(0);
    // Виброгрохот на отдельной раме с площадкой обслуживания и приводом.
    for(let z=-11;z<=-3;z+=2){
        box(7.9,.49,z,.3,.98,.3,yellow);box(7.9,.74,z,.32,.22,.32,ink);
    }
    flush(0,enamel,false);
    platform(10.95,-8.04,5.66,6.04);
    for(const x of [9.18,12.8])for(const z of [-10,-7]){
        foot(x,z,2.24);
        for(let i=0;i<4;i++)tube(x,2.26+i*.085,z,.16,.054,steel);
    }
    for(const z of [-10,-7]){
        beam([9.18,.37,z],[12.8,2.11,z],.125,steel);
        beam([9.18,2.11,z],[12.8,.37,z],.125,steel);
        box(11,2.11,z,4.45,.21,.19,ink);
    }
    // Шкаф управления под площадкой обслуживания.
    box(9.67,.83,-6.57,.94,1.43,.51,ink);
    box(9.67,.85,-6.294,.86,1.29,.07,steel);
    for(const x of [9.45,9.67,9.89])tube(x,1.11,-6.24,.06,.065,x===9.45?red:x===9.67?yellow:0x2bc996,face);
    for(let i=0;i<5;i++)box(9.67,.4+i*.067,-6.245,.59,.034,.036,ink);
    box(11,2.06,-6.3,4.92,.17,1.13,steel);
    rail([8.6,2.14,-5.78],[10.75,2.14,-5.78]);
    rail([11.6,2.14,-5.78],[13.41,2.14,-5.78]);
    ladder(11.18,-5.69,.12,2.24);
    box(11,.024,-3.05,5.8,.045,3.9,0x13508a);
    for(let i=0;i<18;i++)box(11,.069,-4.94+i*.22,5.72,.058,.095,0x56b9e2);
    for(const x of [8.16,13.84])box(x,.11,-3.05,.11,.13,3.9,white);
    if(!stone){
        for(const x of [9.6,12.4]){
            tube(x,3.55,-10.1,.08,2,0x227298);
            tube(x,4.5,-8.65,.08,3,0x228ec5,face);
            for(const z of [-9.2,-8.4,-7.6])tube(x,4.36,z,.13,.18,0x2780a0,null,.07);
        }
    }
    sign(1,stone?'ДРОБАРКА':'МИЙКА   01',9.61,1.95,-5.68,1.83,.44);
    flush(1);
    const deck=[0,0,-.083];
    box(11,2.79,-8.5,4.35,.58,3.1,orange,deck);
    box(11,3.11,-8.5,4.38,.12,3.12,dark,deck);
    for(let i=0;i<=17;i++)box(8.9+i*.247,3.2+(2.1-.247*i)*.083,-8.5,.092,.105,3.12,steel,deck);
    for(const z of [-10.16,-6.84]){
        box(11,3.06,z,4.68,1.06,.17,yellow,deck);
        box(11,3.61,z,4.78,.093,.23,orange,deck);
        for(let i=-2;i<=2;i++){
            const x=11+i*.96;
            box(x,3.08-.08*i,z,.087,1.09,.22,orange,deck);
            for(const h of [-.32,.32])tube(x,3+h-.08*i,z,.049,.26,steel,face,.049,6);
        }
        tube(11,3.07,z,.45,.45,ink,face,.45,20);
        tube(11,3.07,z,.33,.54,red,face,.33,20);
        tube(11,3.07,z,.17,.63,zinc,face);
    }
    box(8.8,3.69,-8.5,.18,.81,3.41,yellow,[0,0,.24]);
    const sieve=flush(1);
    // Подача наверх. Лента, ролики, ферма с поперечными связями и поручнями.
    const beltX=12.95,beltLen=5.5,angle=Math.atan(.76),rise=t=>3.06+t*.76;
    const length=Math.hypot(beltLen,beltLen*.76);
    const tilt=[0,0,angle];
    for(const z of [-9.21,-7.79]){
        foot(15,z,3.91);
        beam([15,.32,z],[16.55,4.94,z],.125,steel);
        for(const dy of [-.19,-.91])
            box(15.7,rise(2.75)+dy,z,length,.119,.105,ink,tilt);
        for(let i=0;i<10;i++){
            const t=i*.55,dy=i%2?-.91:-.19;
            beam([beltX+t,rise(t)+dy,z],[beltX+t+.55,rise(t+.55)-1.1-dy,z],.077,steel);
        }
        for(let i=0;i<4;i++){
            const t=i*beltLen/4;
            rail([beltX+t,rise(t),z],[beltX+t+1.375,rise(t+1.375),z]);
        }
    }
    beam([15,.32,-9.21],[15,3.9,-7.79],.119,steel);
    for(let i=0;i<=11;i++)tube(beltX+i*.5,rise(i*.5)-.1,-8.5,.135,1.5,orange,face,.135,10);
    box(15.7,rise(2.75)+.065,-8.5,length+.15,.12,1.15,dark,tilt);
    box(15.7,rise(2.75)-.34,-8.5,length,.07,1.13,ink,tilt);
    sign(2,'СТРІЧКА   02',15.08,2.53,-7.64,1.75,.45);
    flush(2);
    // До постройки бункера материал хранится в открытом накопителе.
    for(const x of [17,20])box(x,.87,-8.5,.16,1.74,3.1,base);
    for(const z of [-10,-7])box(18.5,.87,z,3.12,1.74,.16,base);
    const store=flush(2);
    // Цилиндрический бункер с открытым верхом, сужением и дозатором.
    platform(18.46,-8.5,4.68,5.03);
    for(const x of [17,20])for(const z of [-10,-7])foot(x,z,4.71);
    for(const z of [-10,-7]){
        box(18.5,4.52,z,3.5,.32,.27,ink);
        for(const d of [-1,1])beam([18.5+1.5*d,3.26,z],[18.5+.51*d,4.45,z],.16,steel);
    }
    tube(18.5,3.91,-8.5,.41,1.76,trim,null,1.78,32);
    tube(18.5,5.59,-8.5,1.78,1.68,paint,null,1.78,32);
    tube(18.5,6.476,-8.5,1.72,.032,ink,null,1.72,32);
    for(const y of [4.81,5.27,6.16,6.43])tube(18.5,y,-8.5,1.82,.09,y===4.81?ink:white,null,1.82,32);
    for(let i=0;i<16;i++){
        const a=i*Math.PI/8;
        box(18.5+1.78*Math.sin(a),5.59,-8.5+1.78*Math.cos(a),.062,1.58,.08,trim,[0,a,0]);
    }
    tube(18.5,2.95,-8.5,.45,.38,ink);
    tube(18.5,2.84,-8.5,.54,.085,yellow);
    ladder(20.36,-7,.15,7.12);
    for(let i=0;i<6;i++){
        const y=2.31+i*.79;
        add(new T.TorusGeometry(.46,.027,4,12),20.36,y,-6.77,yellow,1,1,1,face);
    }
    for(const x of [20.03,20.69])tube(x,4.31,-6.46,.028,4.14,yellow);
    sign(3,stone?'ЩЕБІНЬ   03':'ПІСОК   03',18.5,5.73,-6.64,2.19,.64);
    // Сменный контейнер под выпускным патрубком.
    box(18.5,.23,-8.5,2.5,.25,3.9,ink);
    for(const x of [17.3,19.7])box(x,.81,-8.5,.13,1.14,3.86,paint);
    for(const z of [-10.4,-6.6]){
        box(18.5,.81,z,2.56,1.14,.11,trim);
        for(let i=-3;i<=3;i++)box(18.5+i*.36,.81,z,.07,1.12,.19,paint);
        box(18.5,1.38,z,2.63,.1,.19,yellow);
    }
    flush(3);
    box(18.5,2.722,-8.5,1.1,.115,1.08,red);
    const gate=flush(3);
    const rock=stone?0x8d9290:0xe0b469;
    const load=new T.Mesh(new T.SphereGeometry(1,18,8),new T.MeshStandardMaterial({color:rock,flatShading:true}));
    load.position.set(18.5,15.78,-8.5);load.scale.set(1.16,.79,1.84);scene.add(load);
    const reserve=load.clone();
    reserve.scale.set(1.44,.83,1.48);
    scene.add(reserve);
    const sprays=stone?null:new T.InstancedMesh(new T.CylinderGeometry(.017,.035,1,5),
        new T.MeshBasicMaterial({color:0xa7eaff,transparent:true,opacity:.78}),36);
    if(sprays){scene.add(sprays);sprays.frustumCulled=false;}
    const grains=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({color:rock,flatShading:true}),76);
    scene.add(grains);grains.frustumCulled=false;
    let stage=-1,time=0,active=0;
    function level(n){
        if(stage===n)return;
        if(stage<1&&n>=1)block(11,-8.3,6,6.5);
        if(stage<2&&n>=2)block(15,-8.5,2,2);
        if(stage<2&&n>=2)block(18.5,-8.5,4.4,4.4);
        stage=n;
        for(const m of nodes)m.visible=m.userData.station<=stage;
        store.visible=stage===2;
    }
    function run(id){active=id;time=0;}
    function update(dt){
        lenses.visible=flood.visible=job.state.lights;
        time=Math.min(3,time+dt);
        if(time>=3)active=0;
        const t=time/3;
        sieve.position.y=15+(active===1?.052*Math.sin(42*time):0);
        gate.position.x=active===3?Math.min(1,t*7,(1-t)*7):0;
        load.visible=active===3&&t>.15;
        load.position.y=15+Math.max(.3,t*1.1);load.scale.y=.24+.54*t;
        reserve.visible=stage>=2&&job.state.line[1]>job.state.line[2]+(job.state.business?.packedSold||0);
        reserve.position.y=15+(stage===2?1.34:5.92)-(active===2?.9*(1-t):0);
        if(sprays){
            sprays.visible=active===1;
            if(sprays.visible){
                for(let i=0;i<36;i++){
                    const t=(time*2+i*.41)%1;
                    obj.position.set((i%2?9.6:12.4)+Math.cos(i*37)*t*.16,19.25-t,-9.2+Math.floor(i/2)%3*.8+Math.sin(19*i)*t*.15);
                    obj.scale.set(1,.26,1);obj.rotation.set(0,0,0);
                    obj.updateMatrix();sprays.setMatrixAt(i,obj.matrix);
                }
                sprays.instanceMatrix.needsUpdate=true;
            }
        }
        grains.visible=!!active;
        if(!active)return;
        for(let i=0;i<grains.count;i++){
            const a=(i*.618+time*(active===3?1.8:.39))%1;
            const cross=Math.sin(21.3*i);
            if(active===1){
                obj.position.set(9+a*3.89,18.5-.32*a+Math.abs(.19*Math.sin(i+26*time)),-8.5+cross*1.29);
            }else if(active===2){
                obj.position.set(beltX+a*beltLen,15.26+rise(a*beltLen),-8.5+cross*.41);
            }else{
                obj.position.set(18.5+cross*a*.54,17.71-a*a*(2.24-t),-8.5+Math.sin(i)*a*.79);
            }
            obj.rotation.set(i,time*4,i+time);obj.scale.setScalar((.05+i%4*.024)*Math.min(1,10*t,7*(1-t)));
            obj.updateMatrix();grains.setMatrixAt(i,obj.matrix);
        }
        grains.instanceMatrix.needsUpdate=true;
    }
    level(job.status().level);update(0);
    const ray=new T.Raycaster();
    function hit(x,y,camera,obstacles){
        ray.setFromCamera({x,y},camera);
        const mesh=ray.intersectObjects(pickables.filter(m=>m.visible),false)[0];
        if(!mesh)return;
        // Касание погрузчика над решёткой не должно открывать приёмку.
        const front=ray.intersectObjects(obstacles,true)[0];
        if(!front||front.distance>=mesh.distance)return mesh.object.userData.station;
    }
    return {level,run,update,hit,get busy(){return active!==0;}};
}
