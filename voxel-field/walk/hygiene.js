'use strict';
// Как выглядит гигиена героя (логика — в mood.js, Mood.hygiene):
//   • давно не мылся или «авария» → над героем поднимаются зелёные волны запаха
//     и кружат мухи;
//   • описался → под ногами лужица, она высыхает сама;
//   • душ или ванна — и всё пропадает.
// Всё картинками, без надписей: играют дети, которые ещё не читают.
// walk.js: Hygiene.attach(scene) один раз и Hygiene.update(dt,elapsed,p) каждый кадр.
const Hygiene=(()=>{
    let scene=null,group=null,waves=[],flies=[],puddles=[],strength=0;
    // Волнистая линия на прозрачном фоне, нарисованная один раз.
    function waveTexture(){
        const c=document.createElement('canvas');c.width=64;c.height=160;
        const g=c.getContext('2d');
        g.lineCap='round';
        for(const [w,a] of [[18,.22],[10,.45],[5,1]]){
            g.strokeStyle='rgba(255,255,255,'+a+')';g.lineWidth=w;g.beginPath();
            for(let y=8;y<=152;y+=2){const x=32+Math.sin(y/22)*14;y===8?g.moveTo(x,y):g.lineTo(x,y);}
            g.stroke();
        }
        const t=new THREE.CanvasTexture(c);
        if('colorSpace' in t)t.colorSpace=THREE.SRGBColorSpace;
        return t;
    }
    function build(){
        group=new THREE.Group();group.name='hygiene';scene.add(group);
        const tex=waveTexture();
        for(let i=0;i<4;i++){
            const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,color:0x7fd24a,transparent:true,opacity:0,depthWrite:false}));
            s.scale.set(.42,.95,1);s.userData.phase=i/4;s.userData.side=(i%2?1:-1)*(.6+.4*(i>>1));s.renderOrder=3;
            group.add(s);waves.push(s);
        }
        const body=new THREE.SphereGeometry(.014,6,4),wing=new THREE.PlaneGeometry(.026,.012);
        const bodyMat=new THREE.MeshStandardMaterial({color:0x141414,roughness:.4,metalness:.2});
        const wingMat=new THREE.MeshBasicMaterial({color:0xdde6ee,transparent:true,opacity:.45,side:THREE.DoubleSide,depthWrite:false});
        for(let i=0;i<5;i++){
            const f=new THREE.Group();
            const b=new THREE.Mesh(body,bodyMat);b.scale.set(1,.8,1.5);f.add(b);
            for(const side of [-1,1]){const w=new THREE.Mesh(wing,wingMat);w.position.x=side*.015;w.userData.side=side;f.add(w);}
            f.userData={a:i*1.3,r:.3+.06*i,speed:2.2+i*.37,h:.15*(i%3)};f.visible=false;
            group.add(f);flies.push(f);
        }
    }
    function attach(s){scene=s;}
    // Лужица неровной формы, мокрая (почти без шероховатости), светло-жёлтая и полупрозрачная.
    function puddle(p){
        if(!scene)return;
        if(!group)build();
        const shape=new THREE.Shape(),n=14;
        for(let i=0;i<=n;i++){
            const a=i/n*Math.PI*2,r=.34*(1+.18*Math.sin(a*3+1.7)+.1*Math.sin(a*5));
            const x=Math.cos(a)*r*1.2,y=Math.sin(a)*r;i?shape.lineTo(x,y):shape.moveTo(x,y);
        }
        const m=new THREE.Mesh(new THREE.ShapeGeometry(shape),new THREE.MeshStandardMaterial({
            color:0xd9c766,roughness:.06,metalness:0,transparent:true,opacity:.5,depthWrite:false,
            polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
        m.rotation.x=-Math.PI/2;m.rotation.z=Math.random()*Math.PI;
        m.position.set(p.x,p.y+.018,p.z);m.scale.setScalar(.15);m.userData.age=0;m.renderOrder=2;
        group.add(m);puddles.push(m);
        while(puddles.length>3)drop(puddles[0]);
    }
    function drop(m){group.remove(m);m.geometry.dispose();m.material.dispose();puddles.splice(puddles.indexOf(m),1);}
    let pending=null;
    addEventListener('riverside:accident',e=>{if(e.detail?.kind==='pee')pending=true;});
    function update(dt,elapsed,p){
        if(!scene||!p)return;
        const h=globalThis.Mood?.hygiene;
        if(pending){pending=null;puddle(p);}
        // Плавно включаем и выключаем запах: «авария» пахнет сильнее, чем просто давно не мылся.
        const want=h?.smelly?(h.soiled?1:.7):0;
        strength+=(want-strength)*Math.min(1,dt*1.5);
        if(!group){if(want)build();else return;}
        const on=strength>.02;
        for(const s of waves){
            s.visible=on;if(!on)continue;
            const k=(elapsed*.35+s.userData.phase)%1;
            s.position.set(p.x+s.userData.side*.22+Math.sin(elapsed*1.3+s.userData.phase*6)*.05,p.y+.9+k*1.2,p.z+s.userData.side*.08);
            s.material.opacity=Math.sin(k*Math.PI)*.95*strength;
            s.material.rotation=Math.sin(elapsed*.9+s.userData.phase*4)*.15;
        }
        const count=strength>.85?5:strength>.4?3:0;
        flies.forEach((f,i)=>{
            f.visible=on&&i<count;if(!f.visible)return;
            const u=f.userData;u.a+=dt*u.speed*(i%2?1:-1);
            const r=u.r+Math.sin(elapsed*3.1+i)*.08;
            f.position.set(p.x+Math.cos(u.a)*r,p.y+1.25+u.h+Math.sin(elapsed*4.3+i*2)*.12,p.z+Math.sin(u.a)*r);
            f.rotation.y=-u.a+(i%2?0:Math.PI);
            for(const w of f.children)if(w.userData.side)w.rotation.x=Math.sin(elapsed*70+i)*.9*w.userData.side;
        });
        for(const m of [...puddles]){
            const a=m.userData.age+=dt;
            m.scale.setScalar(Math.min(1,.15+a*.6));
            // Через минуту лужица начинает подсыхать и за полминуты исчезает.
            m.material.opacity=.5*Math.max(0,Math.min(1,(90-a)/30));
            if(a>=90)drop(m);
        }
    }
    return {attach,update,puddle,get strength(){return strength;}};
})();
globalThis.Hygiene=Hygiene;
