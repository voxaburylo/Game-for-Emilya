'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const THREE=require('../walk/three.min.js');
const {conifers,build}=require('../tools/forest-conifers');
const walk=path.join(__dirname,'../walk');
// Не тяжелее прежних моделей: 762 и 786 вблизи.
const near={pine:762,spruce:786},far={pine:320,spruce:460};

function mesh(data){
    const n=data.readUInt32LE(0),m=data.readUInt32LE(4),rows=[],index=[];
    for(let i=0;i<n;i++)rows.push(Array.from({length:8},(_,k)=>data.readFloatLE(8+i*32+k*4)));
    for(let i=0;i<m;i++)index.push(data.readUInt16LE(8+n*32+i*2));
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(rows.flatMap(r=>r.slice(0,3)),3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(rows.flatMap(r=>r.slice(3,6)),3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(rows.flatMap(r=>r.slice(6)),2));
    g.setIndex(index);g.computeBoundingBox();g.computeBoundingSphere();
    return {rows,index,g};
}
const source=fs.readFileSync(path.join(walk,'frontier.js'),'utf8');
const {distantTree}=vm.runInNewContext(source.slice(source.indexOf('function distantTree'))+';({distantTree})',{Map,Array,Object});

for(const tree of conifers){
    const data=fs.readFileSync(path.join(walk,'forest_'+tree+'.mesh')),{rows,index,g}=mesh(data);
    const bark=i=>rows[i][6]<1/7;
    test(tree+' — модель собирается повторно в тот же файл и не тяжелее прежней',()=>{
        assert.ok(data.equals(build(tree)));
        assert.ok(index.length/3<=near[tree],index.length/3+' треугольников');
        for(const r of rows){
            assert.ok(Math.abs(Math.hypot(r[3],r[4],r[5])-1)<1e-5);
            assert.ok(r[6]>=0&&r[6]<=1&&r[7]>=0&&r[7]<=1);
        }
        for(let i=0;i<index.length;i+=3)assert.equal(bark(index[i]),bark(index[i+2]),'Кора и хвоя в одном треугольнике');
    });
    test(tree+' — ствол твёрдый на высоте удара топором, под кроной можно пройти',()=>{
        const mat=new THREE.MeshBasicMaterial(),trunk=new THREE.BufferGeometry();
        trunk.setAttribute('position',g.attributes.position);
        trunk.setIndex(index.filter((_,i)=>bark(index[i-i%3])));
        const body=new THREE.Mesh(trunk,mat),ray=new THREE.Raycaster(),y=g.boundingBox.min.y+1.08;
        for(let i=0;i<16;i++){
            const a=i*Math.PI/8,dir=new THREE.Vector3(Math.sin(a),0,Math.cos(a));
            ray.set(new THREE.Vector3(0,y,0).addScaledVector(dir,-1.8),dir);
            const hit=ray.intersectObject(body)[0];
            assert.ok(hit&&hit.distance>1.4&&hit.distance<1.75,'Кора в '+hit?.distance);
        }
        // Ветки у самого ствола начинаются выше головы жителя.
        for(const r of rows)if(r[6]>1/7&&Math.hypot(r[0],r[2])<.5)assert.ok(r[1]-g.boundingBox.min.y>1.95,'Хвоя на высоте '+r[1]);
    });
    test(tree+' — вдали деревья вдвое легче, силуэт тот же',()=>{
        const lod=distantTree(THREE,g);
        assert.notEqual(lod,g);
        assert.ok(lod.index.count/3<=far[tree],lod.index.count/3+' треугольников');
        const size=o=>{
            const b=new THREE.Box3(),p=new THREE.Vector3();
            for(const i of o.index.array)b.expandByPoint(p.fromBufferAttribute(o.attributes.position,i));
            return b.getSize(new THREE.Vector3());
        };
        const a=size(g),b=size(lod);
        for(const k of ['x','y','z'])assert.ok(Math.abs(a[k]-b[k])<.35,k+' '+a[k]+' '+b[k]);
    });
}
test('картинки ветвей есть в обоих видах и названы по-новому: новая модель не встретит старую картинку из кэша',()=>{
    const code=fs.readFileSync(path.join(walk,'walk.js'),'utf8');
    for(const tree of conifers){
        for(const ext of ['webp','ktx2'])assert.ok(fs.existsSync(path.join(walk,'models','forest-'+tree+'-bough.'+ext)));
        assert.ok(code.includes("'models/forest-"+tree+"-bough.webp'"));
        assert.ok(!code.includes("'models/forest-"+tree+".webp'"));
    }
});
test('край листа не просвечивает: покрытие не попадает в прозрачность кадра',()=>{
    const code=fs.readFileSync(path.join(walk,'walk.js'),'utf8');
    assert.match(code,/blending:THREE\.CustomBlending,\s*blendSrc:THREE\.OneFactor,blendDst:THREE\.ZeroFactor,blendSrcAlpha:THREE\.ZeroFactor,blendDstAlpha:THREE\.OneFactor/);
});
