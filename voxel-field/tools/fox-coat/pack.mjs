// Реалистичная лиса из неподвижной модели, на костях и с движениями прежней лисы (Quaternius, CC0).
// old.glb — прежняя лиса: git show 34ad55e:voxel-field/walk/models/fox.glb > old.glb
//   node pack.mjs dump  old.glb fox.json              разобрать старую модель
//   node pack.mjs light scene.gltf light.json 6000    упростить новую (meshoptimizer)
//   python3 fit.py fox.json light.json out 1024       кости, развёртка, цвет, шерсть
//   node pack.mjs build old.glb out new.glb           собрать
//   tools/ktx2-compress.sh new.glb && node tools/meshopt-compress.mjs new.glb
// Нужны: @gltf-transform/{core,extensions,functions}@4 meshoptimizer sharp, ktx (KTX-Software 4.4) в PATH.
import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {dequantize,prune} from '@gltf-transform/functions';import {MeshoptDecoder,MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {execFileSync} from 'node:child_process';
await MeshoptDecoder.ready;await MeshoptSimplifier.ready;
const [,,cmd,a,b,c]=process.argv,json=f=>JSON.parse(fs.readFileSync(f)),save=(f,o)=>fs.writeFileSync(f,JSON.stringify(o));
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
async function open(f){const d=await io.read(f);await d.transform(dequantize());return d;}
if(cmd==='dump'){
    const d=await open(a),r=d.getRoot(),p=r.listMeshes()[0].listPrimitives()[0],s=r.listSkins()[0];
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fox-'));fs.writeFileSync(dir+'/p.ktx2',r.listTextures()[0].getImage());
    execFileSync('ktx',['extract','--transcode','rgba8',dir+'/p.ktx2',dir+'/p.png']);
    const {data,info}=await sharp(dir+'/p.png').removeAlpha().raw().toBuffer({resolveWithObject:true});
    const col=[],W=[],J=[],uv=p.getAttribute('TEXCOORD_0');
    for(let i=0;i<uv.getCount();i++){
        const [u,v]=uv.getElement(i,[]),o=(Math.min(info.height-1,v*info.height|0)*info.width+Math.min(info.width-1,u*info.width|0))*3;
        col.push(...data.subarray(o,o+3));W.push(...p.getAttribute('WEIGHTS_0').getElement(i,[]));J.push(...p.getAttribute('JOINTS_0').getElement(i,[]));
    }
    save(b,{pos:[...p.getAttribute('POSITION').getArray()],idx:[...p.getIndices().getArray()],col,W,J,joints:s.listJoints().map(j=>j.getName()),ibm:[...s.getInverseBindMatrices().getArray()]});
}else if(cmd==='light'){
    // Подробная модель целиком (для переноса цвета) и её облегчённая форма.
    const d=await open(a),pos=[],nor=[],uv=[],idx=[],key=new Map(),weld=[];
    for(const n of d.getRoot().listNodes()){
        if(!n.getMesh())continue;const m=n.getWorldMatrix();
        const at=(v,w)=>[0,1,2].map(i=>m[i]*v[0]+m[4+i]*v[1]+m[8+i]*v[2]+w*m[12+i]);
        for(const p of n.getMesh().listPrimitives()){
            const o=pos.length/3,P=p.getAttribute('POSITION'),N=p.getAttribute('NORMAL'),U=p.getAttribute('TEXCOORD_0');
            for(let i=0;i<P.getCount();i++){const v=at(P.getElement(i,[]),1);pos.push(...v);nor.push(...at(N.getElement(i,[]),0));uv.push(...U.getElement(i,[]));
                const k=v.map(q=>Math.round(q*1e5)).join();if(!key.has(k))key.set(k,o+i);weld.push(key.get(k));}
            for(const i of p.getIndices().getArray())idx.push(o+i);
        }
    }
    const flat=idx.map(i=>weld[i]),keep=[];
    for(let i=0;i<flat.length;i+=3)if(flat[i]!==flat[i+1]&&flat[i+1]!==flat[i+2]&&flat[i]!==flat[i+2])keep.push(flat[i],flat[i+1],flat[i+2]);
    const [light,err]=MeshoptSimplifier.simplify(new Uint32Array(keep),new Float32Array(pos),3,c*3,.02,['Permissive']);
    console.log(light.length/3,'треугольников, ошибка',err);
    const image=path.join(path.dirname(path.resolve(b)),'fox-color.png');fs.writeFileSync(image,d.getRoot().listTextures()[0].getImage());
    save(b,{pos,idx:[...light],hpos:pos,hidx:idx,hnor:nor,huv:uv,image,eye:[.058,.327,.873]});
}else if(cmd==='build'){
    const d=await open(a),r=d.getRoot(),p=r.listMeshes()[0].listPrimitives()[0],m=json(b+'/mesh.json'),buf=r.listBuffers()[0];
    const set=(k,type,arr)=>p.setAttribute(k,d.createAccessor().setType(type).setArray(arr).setBuffer(buf));
    set('POSITION','VEC3',new Float32Array(m.pos));set('NORMAL','VEC3',new Float32Array(m.nor));set('TEXCOORD_0','VEC2',new Float32Array(m.uv));
    set('JOINTS_0','VEC4',new Uint8Array(m.J));set('WEIGHTS_0','VEC4',new Float32Array(m.W));
    p.setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint16Array(m.idx)).setBuffer(buf));
    const tex=n=>d.createTexture(n).setImage(fs.readFileSync(b+'/'+n+'.png')).setMimeType('image/png');
    p.setMaterial(d.createMaterial('FoxFur').setBaseColorTexture(tex('color')).setNormalTexture(tex('normal')).setRoughnessFactor(.82).setMetallicFactor(0));
    for(const e of r.listExtensionsUsed())if(e.extensionName!=='KHR_mesh_quantization')e.dispose();
    await d.transform(prune());await io.write(c,d);
}
