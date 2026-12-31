'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({performance});
vm.runInContext(fs.readFileSync(path.join(WALK,'grass-blades.js'),'utf8'),ctx);

for(const mobile of [true,false])for(const layer of ['mesh','far']){
    test(`Обновление травы (${layer==='far'?'дальней':'ближней'}) на ${mobile?'телефоне':'ПК'} передаёт только занятые экземпляры`,()=>{
        let density=.9;
        const {[layer]:mesh,update,forget}=ctx.createGrassBlades(THREE,{scene:new THREE.Scene(),mobile,
            ground:()=>0,allow:()=>density,walker:{value:new THREE.Vector3()},budgetMs:Infinity});
        const attrs=[mesh.instanceMatrix,mesh.instanceColor,mesh.geometry.getAttribute('grassReach')];
        const buffers=attrs.map(a=>a.array);
        const versions=()=>attrs.map(a=>a.version);
        const snapshot=()=>attrs.map(a=>a.array.slice(0,mesh.count*a.itemSize));
        function checkRanges(){
            assert.ok(mesh.visible&&mesh.count>0);
            attrs.forEach((a,i)=>{
                assert.equal(a.array,buffers[i]);
                assert.ok(mesh.count<a.count);
                assert.deepEqual(a.updateRanges,[{start:0,count:mesh.count*a.itemSize}]);
            });
        }
        // Three.js allocates the full typed arrays at first use. The pending
        // ranges must also be correct if several layouts precede a draw.
        update(0,0);
        checkRanges();
        const original=snapshot(),firstCount=mesh.count;
        const firstVersions=versions();
        attrs.forEach(a=>a.clearUpdateRanges());
        update(.5,0);
        assert.deepEqual(versions(),firstVersions);
        assert.ok(attrs.every(a=>!a.updateRanges.length));

        update(2,0);
        checkRanges();
        assert.ok(attrs.every((a,i)=>a.version>firstVersions[i]));
        density=.15;forget();update(2,0);
        checkRanges();
        assert.ok(mesh.count<firstCount);

        const pending=versions();
        density=0;forget();update(2,0);
        assert.equal(mesh.count,0);
        assert.equal(mesh.visible,false);
        assert.deepEqual(versions(),pending);
        assert.ok(attrs.every(a=>!a.updateRanges.length));

        density=.9;forget();update(0,0);
        checkRanges();
        assert.ok(attrs.every((a,i)=>a.version>pending[i]));
        assert.deepEqual(snapshot(),original);
    });
}
