'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');

function garden(memory=8,rich=true){
    const ctx=vm.createContext({navigator:{deviceMemory:memory}});
    for(const name of ['earth','turned-soil','crop-shapes','garden-plants']){
        const file=path.join(__dirname,'../walk',name+'.js');
        if(fs.existsSync(file))vm.runInContext(fs.readFileSync(file,'utf8'),ctx,{filename:name+'.js'});
    }
    const ids=Object.keys(vm.runInContext('gardenCrops',ctx));
    const scene=new THREE.Scene(),beds=new Map();
    const earth={beds,revision:0,bedAt:(x,z)=>beds.get(x+','+z),growth:b=>b.g};
    const local={...THREE,TextureLoader:class{load(){return new THREE.Texture();}}};
    const ground=(x,z)=>.18*x-.09*z+ctx.soilHeight(earth.bedAt(Math.round(x),Math.round(z)),x,z);
    const plants=ctx.createGardenPlants(local,scene,{width:0,height:0,x:0,z:0},ground,earth,rich);
    function add(crop,x=0,z=0,g=1){
        const b={crop,x,z,g,covered:Date.now()-25000};
        b.relief=ctx.makeSoilField(b);
        beds.set(x+','+z,b);return b;
    }
    function draw(x=0,z=0,action=null){
        earth.revision++;plants.update(x,z,1,action);
        return scene.children.filter(o=>o.isInstancedMesh&&o.visible&&o.count);
    }
    return {ids,beds,add,draw,scene,ground};
}

test('Вблизи у каждой культуры есть объём, корень и ограниченное число треугольников',t=>{
    const {ids,add,draw}=garden();
    for(const id of ids){
        add(id);
        const list=draw();
        assert.equal(list.length,1,id);
        const g=list[0].geometry,attr=g.attributes;
        assert.ok(!attr.cropRow,id+' всё ещё плоская карточка');
        assert.ok(list[0].count>=1&&list[0].count<=7,id);
        g.computeBoundingBox();
        const box=g.boundingBox,d=box.getSize(new THREE.Vector3());
        const faces=g.index.count/3;
        t.diagnostic(id+' '+faces+' faces, '+d.toArray().map(v=>v.toFixed(2)).join(' × ')+' m');
        assert.ok(d.x>.10&&d.y>.10&&d.z>.10&&box.min.y<=.025&&box.max.y<1.38,id);
        assert.ok(faces<=(id==='raspberry'?2600:1950)&&faces*list[0].count<=(id==='strawberry'?4200:3300),id);
        for(const a of [attr.position,attr.normal,attr.color])assert.ok(a.array.every(Number.isFinite),id);
        assert.ok(g.index.array.every(i=>i<attr.position.count),id);
    }
});

test('Томат растёт и меняет окраску на одном стебле, снимается только при сборе',()=>{
    const {add,draw}=garden(),b=add('tomato',0,0,.25),m=new THREE.Matrix4();
    let previous=0,mesh;
    for(const age of [.25,.52,.68,.70,.85,1]){
        b.g=age;
        const [plant]=draw();
        if(mesh)assert.equal(mesh,plant);
        mesh=plant;
        plant.getMatrixAt(0,m);
        const size=m.elements[5];
        assert.ok(size>previous);previous=size;
        const ripe=plant.geometry.attributes.ripeness;
        assert.ok(ripe);
        assert.equal(ripe.getX(0),Math.fround(age));
        assert.ok(m.elements[13]-.15*size<=-.085,'корень оторван от борозды');
    }
    const act={kind:'harvest',crop:b.crop,x:0,z:0,time:.43,duration:1};
    assert.equal(draw(0,0,act).length,1);
    act.time=.45;assert.equal(draw(0,0,act).length,0);
    assert.equal(draw()[0],mesh);
});

test('Большие грядки делят геометрию, на дистанции не теряют растения и не плодят меши',()=>{
    const {add,draw,beds,scene}=garden(4);
    for(let i=0;i<80;i++)add('tomato',i%10-5,Math.floor(i/10)-4);
    const sum=list=>list.reduce((n,m)=>n+m.count,0);
    const near=draw(),n=scene.children.length;
    assert.equal(sum(near),80);
    // Рядом подробные растения, дальше — та же форма, но легче. Плоских картинок больше нет.
    assert.equal(near.length,2);assert.ok(near.every(m=>!m.geometry.attributes.cropRow));
    const faces=m=>m.geometry.index.count/3,[fine,light]=near.sort((a,b)=>faces(b)-faces(a));
    assert.ok(fine.count>0&&fine.count<=24&&faces(light)<faces(fine)*.5);
    for(let i=0;i<3;i++){
        const far=draw(23);
        assert.equal(far.length,1);assert.equal(sum(far),80);assert.equal(far[0],light);
        assert.equal(sum(draw()),80);assert.equal(scene.children.length,n);
    }
    beds.clear();assert.equal(draw().length,0);
});


test('Восемь доступных атрибутов — те же плоды и рост без дополнительной разметки листьев',()=>{
    const draw=rich=>{
        const plot=garden(4,rich);plot.add('tomato');
        const [mesh]=plot.draw();
        const shader={uniforms:{},vertexShader:THREE.ShaderLib.lambert.vertexShader,
            fragmentShader:THREE.ShaderLib.lambert.fragmentShader};
        mesh.material.onBeforeCompile(shader);
        assert.equal(!!mesh.geometry.attributes.uv,rich);
        assert.equal(shader.vertexShader.includes('vCrop=vec3(uv,bud.w)'),rich);
        assert.equal(shader.fragmentShader.includes('vCrop.y'),rich);
        assert.equal(Object.keys(mesh.geometry.attributes).length+4,rich?10:8);
        assert.ok(mesh.geometry.attributes.ripeness);
        return mesh.geometry.attributes.position.array;
    };
    assert.deepEqual(draw(false),draw(true));
});

test('Подсолнух вдалеке и в плотных рядах сохраняет объём без белой каймы атласа',()=>{
    const {add,draw}=garden(4);
    add('sunflower');
    const [near]=draw(),[far]=draw(14);
    const geom=far.geometry,pose=new THREE.Matrix4();
    assert.ok(!geom.attributes.cropRow,'возвращается картинка с белой каймой');
    assert.ok(geom.index.count/3<=160);
    geom.computeBoundingBox();near.geometry.computeBoundingBox();
    assert.ok(Math.abs(geom.boundingBox.max.y-near.geometry.boundingBox.max.y)<.04);
    far.getMatrixAt(0,pose);
    assert.equal(draw()[0],near);
    const original=new THREE.Matrix4();
    near.getMatrixAt(0,original);
    assert.deepEqual(pose.elements,original.elements);
    for(let i=1;i<=89;i++)add('sunflower',i%10,Math.floor(i/10));
    const rows=draw(4,4);
    assert.equal(rows.length,2);
    assert.equal(near.count+far.count,90);
    assert.ok(near.count<=24&&far.count>=66);
    for(const mesh of rows)assert.ok(mesh.count<=mesh.instanceMatrix.count&&mesh.count<=mesh.geometry.attributes.ripeness.count);
    assert.equal(draw(22).length,1);
    assert.equal(far.count,90);
});

test('Корені на схилі торкаються землі від сходів до врожаю',()=>{
    const {ids,add,draw,ground}=garden(2),matrix=new THREE.Matrix4(),v=new THREE.Vector3(),errors=[];
    for(const id of ids)for(const age of [.09,.28,.45,.7,.91,1]){
        add(id,0,0,age);
        const list=draw();
        assert.equal(list.length,1,id+' '+age);
        const mesh=list[0],pos=mesh.geometry.attributes.position;
        mesh.getMatrixAt(0,matrix);
        let low=Infinity,high=-Infinity;
        for(let i=0;i<pos.count;i++){
            v.fromBufferAttribute(pos,i).applyMatrix4(matrix);
            const y=v.y-ground(v.x,v.z);
            low=Math.min(low,y);high=Math.max(high,y);
        }
        if(low>.012||high<.01)errors.push([id,age,low.toFixed(3),high.toFixed(3)]);
    }
    assert.deepEqual(errors,[]);
});

test('Мелкие культуры растут рядами: растения стоят на своей грядке и не налезают на соседнюю',()=>{
    const {add,draw}=garden(),m=new THREE.Matrix4();
    for(const [id,least] of [['carrot',5],['lettuce',5],['wheat',5],['strawberry',3],['tomato',1]]){
        const bed=add(id);bed.furrowAngle=.4;
        const [mesh]=draw();assert.ok(mesh.count>=least,id);
        const seen=[];
        for(let i=0;i<mesh.count;i++){
            mesh.getMatrixAt(i,m);const x=m.elements[12],z=m.elements[14];
            assert.ok(Math.abs(x)<.5&&Math.abs(z)<.5,id);
            assert.ok(seen.every(([a,b])=>Math.hypot(a-x,b-z)>.15),id+': два растения в одной точке');
            seen.push([x,z]);
        }
        assert.ok(Math.hypot(...seen[0])<1e-6,'первое растение под рукой жителя');
        draw(0,0,null);assert.equal(mesh.count,seen.length);
    }
});

test('Плоды завязываются после цветов, а увядание хранится у каждого растения отдельно',()=>{
    const {add,draw}=garden();
    for(const id of ['tomato','pepper','eggplant','cucumber','pumpkin','watermelon','zucchini','corn','strawberry','peas']){
        add(id);const {bud}=draw()[0].geometry.attributes,kinds=new Set();
        for(let i=0;i<bud.count;i++)kinds.add(bud.getW(i));
        assert.ok(kinds.has(0)&&kinds.has(1)&&kinds.has(2),id+': нет разметки плодов и цветов');
    }
    const dry=add('tomato',0,0,.7),ok=add('tomato',1,0,.7);dry.health=.1;
    const [mesh]=draw(),ripe=mesh.geometry.attributes.ripeness;
    assert.equal(mesh.count,2);
    assert.ok(ripe.getY(0)>.5);assert.equal(ripe.getY(1),0);
    dry.health=1;draw();assert.equal(ripe.getY(0),0);
    assert.ok(ok);
});
