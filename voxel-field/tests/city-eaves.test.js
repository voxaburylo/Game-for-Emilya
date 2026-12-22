'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');
const ctx=vm.createContext({});
vm.runInContext(read('city-render.js'),ctx);

const home={w:9,d:8,h:3.5},roof={peak:5.27,eave:.42};
function hidden(o,roof,from,to){
    const ray=new THREE.Ray(from,to.clone().sub(from).normalize()),hit=new THREE.Vector3();
    return ctx.cityFacadeBoxes(THREE,o,roof).some(b=>ray.intersectBox(b,hit)&&hit.distanceTo(from)<to.distanceTo(from));
}
const eye=(z,angle)=>new THREE.Vector3(9.6*Math.sin(angle),7.6,z+9.6*Math.cos(angle));

test('Житель под козырьком у двери: дом не исчезает, если камера смотрит с улицы',()=>{
    // Ближе .36 м к стене житель не подходит, козырёк выступает на .42 м.
    for(const off of [.3,.36,.42,.6,2]){
        const z=home.d/2+off;
        for(let k=-8;k<=8;k++)
            assert.equal(hidden(home,roof,new THREE.Vector3(0,1.15,z),eye(z,k*Math.PI/18)),false,off+' м, '+k*10+'°');
    }
});
test('Дом между камерой и жителем по-прежнему уступает место, крыша тоже заслоняет',()=>{
    for(const off of [.36,1,3]){
        const z=home.d/2+off;
        assert.equal(hidden(home,roof,new THREE.Vector3(0,1.15,z),eye(z,Math.PI)),true);
    }
    // Луч над стенами, но сквозь скат.
    assert.equal(hidden(home,roof,new THREE.Vector3(0,3.6,6),new THREE.Vector3(0,5,-6)),true);
    assert.equal(hidden({w:10,d:9,h:6.4},undefined,new THREE.Vector3(0,1.15,4.9),eye(4.9,Math.PI)),true);
});
test('Город проверяет вид на жителя через эти коробки',()=>{
    assert.match(read('city.js'),/boxes:cityFacadeBoxes\(THREE,o,obj\.userData\.roof\)/);
});
