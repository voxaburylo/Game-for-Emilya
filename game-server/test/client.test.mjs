// Настоящий клиент игры (walk/net-live.js) с настоящим сервером на этом компьютере.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import vm from 'node:vm';
import {createRequire} from 'node:module';
import {startServer} from './dev.mjs';
const {createSim}=createRequire(import.meta.url)('../../voxel-field/tools/net-sim.js');
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
const ctx=vm.createContext({console,URLSearchParams,WebSocket,setTimeout,performance});
vm.runInContext(fs.readFileSync(new URL('../../voxel-field/walk/net-live.js',import.meta.url),'utf8'),ctx);

test('Трое: долина → город → обратно через сервер; сервер упал — все вместе на запасном Supabase',{timeout:90000},async()=>{
    const server=await startServer(8796),sim=createSim(),list=[];
    const add=id=>{
        const p={id,x:-20,z:30,see:new Map(),client:sim.client()};
        p.live=ctx.createNetLive({client:p.client,id,hood:'riverside',where:()=>p,server:server.ws,
            on:{pos:m=>p.see.set(m.id,m),drop:pid=>p.see.delete(pid),social(){},shun(){},count(){}}});
        let last=0;p.step=()=>{p.live.update();const t=Date.now(),fresh=p.live.wantLook;if(p.live.ready&&(fresh||t-last>=p.live.period(1))){last=t;
            const m={id,x:p.x,z:p.z,yaw:0,y:0,model:'mark',name:id};if(fresh){m.look={base:id};p.live.lookSent();}p.live.send('pos',m);}};
        list.push(p);return p;
    };
    const run=async ms=>{for(let t=Date.now();Date.now()-t<ms;){for(const p of list)p.step();await sim.run(20);await wait(20);}};
    const [a,b,c]=['a','b','c'].map(add);
    try{
        await run(4000);
        for(const p of list){assert.equal(p.live.name,'live:home:riverside:1');assert.deepEqual([...p.see.keys()].sort(),['a','b','c'].filter(k=>k!==p.id));}
        a.x=b.x=60;a.z=b.z=5;await run(6500);
        assert.equal(a.live.name,'live:city:1');assert.equal(a.see.get('b').x,60);assert.deepEqual([...a.see.keys()],['b']);assert.equal(c.see.size,0);
        await run(4500);a.x=b.x=-20;a.z=b.z=30;await run(6000);
        assert.deepEqual([...c.see.keys()].sort(),['a','b']);assert.equal(c.client.list.length,0,'Supabase зря занят');
        server.stop();await run(12000);
        for(const p of list){assert.equal(p.live.name,'live:home:riverside:1');assert.equal(p.client.list.length,1,'не ушёл на Supabase');assert.equal(p.live.count,3);}
    }finally{for(const p of list)p.live.stop();server.stop();}
});
