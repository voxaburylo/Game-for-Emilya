'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const ctx={console};
vm.runInNewContext(fs.readFileSync(require.resolve('../walk/collision.js'),'utf8'),ctx);
function scene(...shapes){
    const collision=ctx.createCollision();
    collision.add((x0,z0,x1,z1,out)=>out.push(...shapes));
    return collision;
}
const wall={x:0,z:0,hw:1.5,hd:.08};

test('Точка у самой стены даёт конечный маршрут даже в стартовой клетке',()=>{
    const c=scene(wall);
    assert.equal(c.route(0,-.34,0,-.30).at(-1).z,-.34);
    for(const sign of [-1,1])for(const d of [.34,.38,.45,.6,1,3]){
        const points=c.route(0,d*sign,0,.2*sign);
        assert.ok(points.length,'start='+d*sign);
        const last=points.at(-1);
        assert.ok(Math.abs(last.x)<.001);
        assert.ok(last.z*sign>=.34-1e-6&&last.z*sign<=.38,'z='+last.z);
    }
});
test('При касании ствола путь заканчивается со стороны подхода',()=>{
    const c=scene({x:1,z:1,r:.45});
    for(const side of [1,-1]){
        const end=c.route(1+side*2,1,1,1).at(-1);
        assert.ok(end&&c.free(end.x,end.z));
        assert.ok((end.x-1)*side>=.71-1e-6&&(end.x-1)*side<.75);
    }
});
test('В узкую щель маршрут не ведёт, в открытый проём можно пройти в обе стороны',()=>{
    const gap=width=>scene(...[-1,1].map(s=>({x:s*(.5+width/2),z:0,hw:.5,hd:.08})));
    for(const sign of [-1,1]){
        const closed=gap(.5),open=gap(1);
        assert.equal(closed.free(0,0),false);
        assert.ok(closed.route(0,-sign,0,sign).length>1);
        assert.equal(open.route(0,-sign,0,sign).length,1);
        assert.equal(closed.route(0,-sign,0,sign,.18).length,1);
    }
});
test('Цель в свободной части комнаты сохраняет координаты после обхода',()=>{
    const c=scene(wall);
    const points=c.route(-1,-1,.46,1.07);
    assert.ok(points.length>1);
    assert.equal(points.at(-1).x,.46);
    assert.equal(points.at(-1).z,1.07);
});
