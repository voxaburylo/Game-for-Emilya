'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f+'.js'),'utf8');
function room(axis='x'){
    const source=read('furniture'),earth=read('earth');
    const ctx=vm.createContext({earth:{walls:new Map([['wall',{axis,x:0,z:0,deck:0}]]),foundationAt:()=>({deck:0})},floorAt:()=>0,placed:[],slice:null});
    vm.runInContext(earth.slice(0,earth.indexOf('const foundationFinishes'))+
        source.slice(0,source.indexOf('globalThis.wallOpenings'))+
        source.slice(source.indexOf('    const kindOf='),source.indexOf('    const storage='))+
        source.slice(source.indexOf('    const snap='),source.indexOf('    function pose(item)')),ctx);
    return (id,x,z,w,d,angle=0)=>{
        const item={id,userRot:angle,size:{x:w,y:.6,z:d}};
        ctx.arrange(item,x,z);
        return item;
    };
}
test('Повёрнутая на 45 градусов вещь отходит от стены на свой угол',()=>{
    const place=room();
    // 22.12.2026: раньше краснела, теперь сама встаёт вплотную (угол .4·√2 от стены)
    const near=place('chair',0,0,.8,.8,Math.PI/4);
    assert.equal(near.valid,true);
    assert.ok(Math.abs(near.z+.5-(.08+.4*Math.SQRT2+.01))<.01,String(near.z));
    assert.equal(place('chair',0,.25,.8,.8,Math.PI/4).valid,true);
    assert.equal(place('chair',.95,0,.8,.8,Math.PI/4).valid,true);
});
test('У боковой стены шкафы и кровати прилегают спинкой с обеих сторон',()=>{
    for(const [w,d] of [[.8,2],[2,.8]])for(const side of [-1,1]){
        const item=room('z')('GothicBed_01',-.5+side*.2,0,w,d);
        assert.ok(item.valid);
        assert.ok(Math.abs((item.x+.5)*side-d/2-.09)<1e-6);
    }
});
test('Стена отодвигает настольные и подвесные предметы к себе вплотную, но допускает картину',()=>{
    const place=room();
    for(const id of ['vintage_microwave','Chandelier_01']){
        const it=place(id,0,-.5,.4,.4);
        assert.equal(it.valid,true);assert.ok(Math.abs(it.z+.5)>=.28,'не в стене');
        assert.equal(place(id,0,0,.4,.4).valid,true);
    }
    assert.equal(place('wall_clock',0,-.4,.3,.05).valid,true);
});
