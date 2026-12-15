'use strict';
// Offline bake: CHROMIUM=/usr/bin/chromium node voxel-field/tools/build-raspberry.js
// Requires Playwright at build time only. Omit CHROMIUM to use its own browser.
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');

function render(){
    const T=THREE,scene=new T.Scene(),berry=new T.Group();
    scene.add(berry);
    berry.rotation.set(.39,0,-.32,'ZXY');
    const camera=new T.OrthographicCamera(-1.06,1.06,1.06,-1.06,.1,10);
    camera.position.set(-.012,.059,4);
    function part(geometry,material){
        const mesh=new T.Mesh(geometry,material);
        mesh.castShadow=mesh.receiveShadow=true;
        berry.add(mesh);
        return mesh;
    }
    // Overlapping rings of drupelets narrow at the tip. Offset each row to
    // nest in the previous one and deepen the colour towards the receptacle.
    const rings=[
        [.41,.39,8,0],[.165,.555,11,.28],[-.114,.56,11,0],
        [-.358,.462,10,.34],[-.569,.32,7,.05],[-.69,.15,3,.52]
    ];
    const skin=new T.MeshPhongMaterial({vertexColors:true,specular:0xcba49b,shininess:25});
    const random=()=>T.MathUtils.seededRandom()-.5;
    T.MathUtils.seededRandom(149);
    for(const [y,r,count,offset] of rings)for(let i=0;i<count;i++){
        const a=i*Math.PI*2/count+offset+random()*.09;
        const geo=new T.SphereGeometry(1,32,24),norm=geo.attributes.normal,colors=[];
        const out=new T.Vector3(Math.sin(a)*r,y+.09,Math.cos(a)*r).normalize();
        const blush=new T.Color(0xff3750).lerp(new T.Color(0xf00037),random()+.5);
        for(let j=0;j<norm.count;j++){
            const n=new T.Vector3().fromBufferAttribute(norm,j);
            const k=T.MathUtils.smoothstep(out.dot(n),.15,1);
            const color=new T.Color(0x97012c).lerp(blush,k);
            colors.push(color.r,color.g,color.b);
        }
        geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
        const bead=part(geo,skin),size=.202+.042*random();
        bead.position.set(r*Math.sin(a),y+.055*random(),r*Math.cos(a));
        bead.scale.set(size,size*1.04,size);
    }
    // Fold each sepal along its midrib and curl its tip over the fruit.
    const leaf=new T.MeshPhongMaterial({side:T.DoubleSide,vertexColors:true,specular:0x496035});
    for(let i=0;i<6;i++){
        const a=i*Math.PI/3+.24;
        const geo=new T.PlaneGeometry(1,1,12,24),{position,uv}=geo.attributes,colors=[];
        const length=.636+.16*random(),rise=.02-.12*Math.cos(a)+.23*random();
        for(let j=0;j<position.count;j++){
            const s=uv.getX(j)*2-1,t=uv.getY(j),arc=Math.sin(Math.PI*t);
            const w=.167*arc**.91,slope=Math.abs(s);
            position.setXYZ(j,w*s+.04*t*t,.609+rise*t*t+.139*arc-w*slope*.56,length*t);
            const color=new T.Color(0x256529).lerp(new T.Color(0xa3ec2f),.23+.46*t+.25*(1-slope));
            if(slope<.08)color.multiplyScalar(1.7);
            colors.push(color.r,color.g,color.b);
        }
        geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
        geo.computeVertexNormals();
        part(geo,leaf).rotation.y=a;
    }
    const stem=new T.QuadraticBezierCurve3(new T.Vector3(0,.54,0),
        new T.Vector3(-.04,.896,.078),new T.Vector3(.155,1.118,.074));
    part(new T.TubeGeometry(stem,18,.046,12),new T.MeshPhongMaterial({color:0x729739}));
    const cut=part(new T.CircleGeometry(.046,12),new T.MeshLambertMaterial({color:0xb5cb5b}));
    cut.position.copy(stem.getPoint(1));
    cut.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),stem.getTangent(1));

    scene.add(new T.HemisphereLight(0xffefef,0xffb6c1,1.35));
    const key=new T.DirectionalLight(0xfff3e8,2.25);
    key.position.set(-3,5,4);
    key.castShadow=true;
    Object.assign(key.shadow.camera,{left:-1,right:1,top:1,bottom:-1});
    key.shadow.normalBias=.007;
    key.shadow.radius=5;
    scene.add(key);
    const rim=new T.DirectionalLight(0xffd5bc,1.83);
    rim.position.set(4,1,-2);
    scene.add(rim);
    const renderer=new T.WebGLRenderer({alpha:true});
    renderer.shadowMap.enabled=true;
    renderer.setSize(768,768);
    renderer.render(scene,camera);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(renderer.domElement,0,0,128,128);
    if(renderer.getContext().isContextLost())throw Error('WebGL context lost during bake');
    return canvas.toDataURL().split(',')[1];
}

async function bake(){
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--enable-unsafe-swiftshader']});
    try{
        const context=await browser.newContext({offline:true,serviceWorkers:'block'});
        await context.route('**/*',route=>route.abort());
        const page=await context.newPage();
        const errors=[];
        page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
        await page.addScriptTag({path:path.join(__dirname,'../walk/three.min.js')});
        const image=await page.evaluate(render);
        if(errors.length)throw Error(errors.join('\n'));
        const file=path.join(__dirname,'../walk/models/harvest-raspberry.png');
        fs.writeFileSync(file,Buffer.from(image,'base64'));
    }finally{await browser.close();}
}
bake();
