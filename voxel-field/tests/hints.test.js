'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../walk/hint-calm.js'),'utf8');
test('первые два показа подсказки при повреждённом счётчике',()=>{
    for(const initial of ['true','[]','{"Коснись экрана":"3"}']){
        let saved=initial,check;
        const hint={hidden:true,textContent:'Коснись экрана'};
        const ctx={
            document:{
                getElementById:id=>id==='hint'?hint:null,
                querySelector:()=>null,body:{classList:{contains:()=>false}}
            },
            localStorage:{getItem:()=>saved,setItem:(_,v)=>{saved=v;}},
            MutationObserver:class {constructor(fn){check=fn;} observe(){}},
            setTimeout:()=>0,clearTimeout(){}
        };
        vm.runInNewContext(source,ctx);
        for(let i=1;i<=3;i++){
            hint.hidden=false;check();
            assert.equal(hint.hidden,i===3);
            hint.hidden=true;check();
        }
        assert.equal(JSON.parse(saved)[hint.textContent],2);
    }
});
