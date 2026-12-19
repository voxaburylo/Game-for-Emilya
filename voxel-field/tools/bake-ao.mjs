// Запекание мягких теней (ambient occlusion) в цвет вершин COLOR_0 мебели и моделей.
// Нужны: npm i three@0.160 three-mesh-bvh@0.7 @gltf-transform/core@4 @gltf-transform/extensions@4
// Запуск: node tools/bake-ao.mjs in.gltf out.gltf [лучей=48]. Модель с COLOR_0 уже запечена — пропускать.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import * as THREE from 'three';
import {MeshBVH} from 'three-mesh-bvh';
const [,, inp, out, raysArg]=process.argv;const RAYS=+raysArg||64;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc=await io.read(inp);const root=doc.getRoot();
const prims=[];
for(const scene of root.listScenes())scene.traverse(node=>{const mesh=node.getMesh();if(!mesh)return;
  const m=new THREE.Matrix4().fromArray(node.getWorldMatrix());
  for(const p of mesh.listPrimitives())if(p.getMode()===4)prims.push({p,m});});
// world triangle soup
const tri=[];const box=new THREE.Box3();const v=new THREE.Vector3();
for(const {p,m} of prims){const pos=p.getAttribute('POSITION');const idx=p.getIndices();const n=idx?idx.getCount():pos.getCount();
  const get=i=>{const a=pos.getElement(i,[]);return v.set(a[0],a[1],a[2]).applyMatrix4(m).clone();};
  for(let i=0;i<n;i+=3){for(let k=0;k<3;k++){const q=get(idx?idx.getScalar(i+k):i+k);tri.push(q.x,q.y,q.z);box.expandByPoint(q);}}}
const size=box.getSize(new THREE.Vector3());const diag=size.length();
// floor under the model: occludes legs and bottoms like the real floor
const F=diag*2,y0=box.min.y-.002;tri.push(-F,y0,-F, F,y0,F, F,y0,-F, -F,y0,-F, -F,y0,F, F,y0,F);
const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(tri,3));
const bvh=new MeshBVH(g);const ray=new THREE.Ray();const reach=Math.max(.25,Math.min(1.2,diag*.35));
const dirs=[];for(let i=0;i<RAYS;i++){const u=(i+.5)/RAYS,phi=i*2.399963;const r=Math.sqrt(u);dirs.push([r*Math.cos(phi),r*Math.sin(phi),Math.sqrt(1-u)]);}
const nrm=new THREE.Matrix3(),N=new THREE.Vector3(),T=new THREE.Vector3(),B=new THREE.Vector3(),d=new THREE.Vector3(),o=new THREE.Vector3();
let total=0,count=0;
for(const {p,m} of prims){const pos=p.getAttribute('POSITION'),nor=p.getAttribute('NORMAL');if(!nor)continue;nrm.getNormalMatrix(m);
  const n=pos.getCount(),ao=new Uint8Array(n*4);
  for(let i=0;i<n;i++){const a=pos.getElement(i,[]),b=nor.getElement(i,[]);o.set(a[0],a[1],a[2]).applyMatrix4(m);N.set(b[0],b[1],b[2]).applyMatrix3(nrm).normalize();
    T.set(Math.abs(N.y)<.9?0:1,Math.abs(N.y)<.9?1:0,0).cross(N).normalize();B.crossVectors(N,T);
    let occ=0;for(const [x,y,z] of dirs){d.copy(T).multiplyScalar(x).addScaledVector(B,y).addScaledVector(N,z).normalize();
      ray.origin.copy(o).addScaledVector(N,diag*.002);ray.direction.copy(d);const hit=bvh.raycastFirst(ray,THREE.DoubleSide);
      if(hit&&hit.distance<reach)occ+=1-hit.distance/reach*.5;}
    const k=Math.max(.5,1-.7*occ/RAYS);total+=k;count++;
    const c=p.getAttribute('COLOR_0');let base=[1,1,1,1];if(c){base=c.getElement(i,[]);if(base.length===3)base.push(1);}
    ao.set([base[0]*k,base[1]*k,base[2]*k,base[3]].map(x=>Math.round(Math.max(0,Math.min(1,x))*255)),i*4);}
  const acc=doc.createAccessor().setType('VEC4').setArray(ao).setNormalized(true).setBuffer(root.listBuffers()[0]);
  p.setAttribute('COLOR_0',acc);}
await io.write(out,doc);console.log('baked',inp,'verts',count,'avg',(total/count).toFixed(3));
