'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

// Three r160 polls a Set of materials. A temporary watering can can be replaced
// by its GLB between two polls. Disposing it clears currentProgram.
test('Замена временной лейки во время подготовки GPU не срывает ожидание остальных материалов',async()=>{
    const jobs=[],can={},plant={};
    const ctx=vm.createContext({performance,document:{},setTimeout:(fn,delay)=>jobs.push({fn,delay})});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/gpu-warm.js'),'utf8'),ctx);
    const props=new Map([[can,{currentProgram:{isReady:()=>false}}],[plant,{currentProgram:{isReady:()=>ready}}]]);
    let ready=false;
    const renderer={
        getContext:()=>({isContextLost:()=>false}),
        properties:{get:mat=>props.get(mat)||{}},
        compile:()=>new Set([can,plant]),
        compileAsync(){
            const pending=this.compile();
            return new Promise(resolve=>{
                const poll=()=>{
                    pending.forEach(m=>{if(this.properties.get(m).currentProgram.isReady())pending.delete(m);});
                    if(pending.size)ctx.setTimeout(poll,10);else resolve();
                };poll();
            });
        }
    };
    const warm=ctx.createGpuWarm({REVISION:'160'},renderer,{traverse(){}},{});
    let complete=false;
    const task=warm.now().then(()=>complete=true);
    // now() сначала по шагам копирует картинки (здесь их нет), потом начинает сборку.
    await new Promise(r=>setImmediate(r));
    props.delete(can);
    async function step(){
        const next=jobs.shift();assert.ok(next&&next.delay<100);
        next.fn();await new Promise(r=>setImmediate(r));
    }
    await step();assert.equal(complete,false);
    ready=true;await step();await task;
    assert.equal(complete,true);assert.equal(jobs.length,0);
});
