'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

// После входа в игру новая модель сначала готовится для видеокарты, а потом отдаётся игре.
function load(){
    const calls=[];
    function GLTFLoader(){}
    GLTFLoader.prototype.parse=function(data,p,onLoad){onLoad({scene:{traverse(){}},scenes:[]});};
    const ctx=vm.createContext({performance,document:{},setTimeout,THREE:{GLTFLoader},globalThis:null});
    ctx.globalThis=ctx;
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/gpu-warm.js'),'utf8'),ctx);
    return {ctx,GLTFLoader,calls};
}
test('До входа в игру модель отдаётся сразу',()=>{
    const {GLTFLoader}=load();let got=false;
    new GLTFLoader().parse(null,'',()=>{got=true;});
    assert.equal(got,true);
});
test('После входа модель отдаётся только когда готова для видеокарты',async()=>{
    const {ctx,GLTFLoader}=load();let release,got=false,prepared=null;
    ctx.prepareForScreen=o=>{prepared=o;return new Promise(r=>release=r);};
    new GLTFLoader().parse(null,'',()=>{got=true;});
    await new Promise(r=>setImmediate(r));
    assert.ok(prepared);assert.equal(got,false);
    release();await new Promise(r=>setImmediate(r));
    assert.equal(got,true);
});
test('Ошибка подготовки не теряет модель',async()=>{
    const {ctx,GLTFLoader}=load();let got=false;
    ctx.prepareForScreen=()=>{throw new Error('lost');};
    new GLTFLoader().parse(null,'',()=>{got=true;});
    await new Promise(r=>setImmediate(r));
    assert.equal(got,true);
});
