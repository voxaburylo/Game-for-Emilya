'use strict';
// Мелочи школьного класса (school.js): плакаты, цветы на подоконниках, батареи, шкафчик с
// книгами и игрушками, тетради и рюкзаки у парт. Модели и плакаты — общие с магазинами
// города (venue-goods.js), мелкие формы склеены в одну сетку (city-details.js).
let schoolDecorKit=null;
function dressClassroom(THREE,scene,{W,D,H,rows,cols,mobile,tex}){
    if(typeof createVenueGoods!=='function'||typeof createCityDetails!=='function')return;
    if(!schoolDecorKit){
        const shared=new Set();
        schoolDecorKit={details:createCityDetails(THREE,{shared,mobile,sky:null}),
            goods:createVenueGoods(THREE,{tex:url=>tex(url,1,1),shared,mobile,gltf:THREE.GLTFLoader&&new THREE.GLTFLoader()})};
    }
    const {details,goods}=schoolDecorKit,b=details.batch(),st=goods.stock();
    const ball=new THREE.SphereGeometry(1,14,10),white=0xf2f2ee,oak=0xc39a68,dark=0x33383c;
    // Posters: beside the board, along the left wall.
    function poster(name,x,y,z,w,ry){
        const s=Math.sin(ry),c=Math.cos(ry);
        b.box(0xc9cdce,x+s*.012,y,z+c*.012,w+.05,w*1.5+.05,.018,ry);st.print(name,x+s*.03,y,z+c*.03,w,w*1.5,ry);
    }
    poster('ukraine',-3.05,1.95,-D/2,.68,0);poster('lights',2.95,1.95,-D/2,.68,0);
    ['town','hands','vitamins','safety'].forEach((n,i)=>poster(n,-W/2,1.95,-2.5+i*1.05,.66,Math.PI/2));
    // Blue and yellow flags over the board.
    for(let i=0;i<26;i++){
        const x=-2.6+i*.208,y=3.12-.12*Math.sin(Math.PI*((i%13)+.5)/13);
        b.face(i%2?0x2a62b8:0xf2c62e,[x-.075,y,-D/2+.05],[x,y-.17,-D/2+.05],[x+.075,y,-D/2+.05]);
    }
    // Radiators and flower pots under and on the window sills.
    for(const [k,z] of [-2.2,0,2.2].entries()){
        for(let i=0;i<11;i++)b.box(white,W/2-.09,.62,z-.6+i*.12,.09,.56,.095);
        b.box(white,W/2-.05,.12,z,.03,.24,.03);
        st.put('succulent',W/2-.12,1.145,z-.45,{s:1});if(k!==1)st.put('succulent',W/2-.12,1.145,z+.4,{s:.85,ry:2});
    }
    // A low cabinet by the left wall: books, a globe, toys.
    const cx=-W/2+.24,cz=-1.35,L=2.3,h=.92;
    b.box(oak,cx,h,cz,.44,.035,L);b.box(oak,cx,.04,cz,.42,.08,L);b.box(0xe9dcc4,cx-.19,h/2,cz,.02,h,L);
    for(let i=0;i<=4;i++)b.box(oak,cx,h/2,cz-L/2+i*L/4,.42,h,.03);
    b.box(oak,cx,.48,cz,.42,.025,L);
    const colors=[0x2b4f7a,0xa8372e,0x3d7a4a,0xd9a93a,0x6a4a8a,0xe8e4da];
    for(let i=0;i<4;i++)for(const y of [.095,.5]){
        let z=cz-L/2+i*L/4+.05,k=i*3+(y>.3?1:0);
        while(z<cz-L/2+(i+1)*L/4-.09){const t=.025+.015*(k%3),bh=.24+.03*(k*5%4);b.box(colors[k%6],cx+.03,y+bh/2,z+t/2,.24,bh,t);z+=t+.004;k++;}
    }
    b.can(dark,cx,h+.03,cz-.8,.1,.03,.1);b.can(dark,cx,h+.09,cz-.8,.012,.12,.012);
    b.add(ball,0x3a86c0,cx,h+.28,cz-.8,.15,.15,.15);
    for(const [a,y,s] of [[.4,.05,.09],[1.7,-.03,.08],[2.9,.06,.07],[4.4,0,.1]])b.bud(0x6aa84f,cx+.115*Math.sin(a),h+.28+y,cz-.8+.115*Math.cos(a),s*.62,s,s*.62);
    st.put('duck',cx,h+.02,cz-.35,{s:.7,ry:1.6});st.put('football',cx,h+.02,cz+.1,{s:1});
    st.pack('blocks',cx,h+.02,cz+.5,.2,.22,.1,Math.PI/2);st.pack('paints',cx,h+.02,cz+.82,.2,.17,.06,Math.PI/2);
    // The teacher's desk.
    const y=.765,tx=-2.7,tz=-2.45;
    st.put('stationery',tx+.45,y,tz,{s:.9});st.put('apple',tx-.5,y,tz+.1,{s:1});st.put('binder',tx-.15,y,tz+.08,{ry:.2});st.put('notepads',tx+.05,y,tz-.18,{s:.3});
    // Exercise books on the desks and school bags beside them.
    const bags=[0xc8433a,0x2f6ab0,0x3f8a54,0xd99a2a,0x8a4a9a];
    const bag=new THREE.Shape();bag.moveTo(-.13,0);bag.lineTo(.13,0);bag.lineTo(.135,.26);bag.quadraticCurveTo(.13,.39,0,.395);bag.quadraticCurveTo(-.13,.39,-.135,.26);bag.closePath();
    const bagBody=new THREE.ExtrudeGeometry(bag,{depth:.1,bevelEnabled:true,bevelThickness:.035,bevelSize:.018,bevelSegments:mobile?2:4,curveSegments:mobile?4:8});
    bagBody.translate(0,0,-.05).rotateY(Math.PI/2);
    const loop=new THREE.TorusGeometry(1,.16,5,12);
    let n=0;
    for(const z of rows)for(const x of cols){
        const k=n++;
        b.box(colors[(k*2+1)%6],x-.14,.79,z+.02,.17,.008,.22,.12);b.box(white,x+.1,.79,z+.02,.17,.006,.22,-.08);
        b.box(0xe0a030,x+.24,.792,z+.02,.008,.008,.16,.3);
        if(k%2===0||!mobile){
            const c=bags[k%5],bx=x+.5,bz=z+.42;
            // A school bag: rounded body, front pocket, zips, a loop on top.
            b.add(bagBody,c,bx,.02,bz,1,1,1);b.add(bagBody,c,bx+.085,.03,bz,.62,.52,.78);
            b.box(0x2c3034,bx,.012,bz,.17,.024,.27);b.box(0xe9e4d6,bx+.148,.115,bz,.006,.012,.15);b.box(0x2c3034,bx+.088,.3,bz,.006,.012,.2);
            b.add(loop,0x2c3034,bx,.415,bz,.035,.035,.035,Math.PI/2);
        }
    }
    st.put('plant',W/2-.55,.3,-D/2+.55,{s:1.15});b.can(0xe8e0d2,W/2-.55,.2,-D/2+.55,.2,.4,.2);
    const mesh=b.finish(scene);if(mesh)mesh.castShadow=!mobile;
    return st.finish(scene);
}
