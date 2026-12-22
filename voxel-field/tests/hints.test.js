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

test('меню, свёрнутая вкладка и чтение с клавиатуры не съедают время подсказки',()=>{
    let time=0,task,menu=false,focused=false,visible=true;
    const hint={hidden:false,textContent:'Проведи пальцем.',matches:()=>focused};
    const document={hidden:false,body:{classList:{contains:()=>false}},
        getElementById:id=>id==='hint'?hint:null,
        querySelector:s=>menu&&s.includes('#life-menu')?{}:null};
    const ctx={document,MutationObserver:class {observe(){}},
        localStorage:{getItem:()=>null,setItem(){}},
        getComputedStyle:()=>({display:'block',visibility:visible?'visible':'hidden'}),
        setTimeout(fn,ms){task={fn,at:time+ms};return 1;},clearTimeout(){task=null;}};
    function advance(ms){
        const end=time+ms;
        while(task&&task.at<=end){
            const {fn,at}=task;task=null;time=at;fn();
        }
        time=end;
    }
    vm.runInNewContext(source,ctx);
    advance(500);menu=true;advance(12000);
    assert.equal(hint.hidden,false,'меню открыто');
    menu=false;document.hidden=true;advance(12000);
    document.hidden=false;visible=false;advance(12000);
    visible=true;focused=true;advance(12000);
    focused=false;advance(1500);
    assert.equal(hint.hidden,false,'ещё есть время дочитать');
    advance(1000);assert.equal(hint.hidden,true);
    assert.equal(task,null);
});

test('опытному игроку уроки не показываются, обычные сообщения — показываются, нажатие убирает',()=>{
    let check,click;
    const hint={hidden:false,textContent:'Протяни палец по участку.',addEventListener:(t,fn)=>{if(t==='click')click=fn;}};
    const ctx={document:{getElementById:id=>id==='hint'?hint:id==='level'?{textContent:'Рів. 35'}:null,querySelector:()=>null,body:{classList:{contains:()=>false}}},
        localStorage:{getItem:()=>null,setItem(){}},MutationObserver:class{constructor(fn){check=fn;}observe(){}},setTimeout:()=>0,clearTimeout(){}};
    vm.runInNewContext(source,ctx);
    assert.equal(hint.hidden,true,'урок');
    hint.textContent='Не хватает монет.';hint.hidden=false;check();
    assert.equal(hint.hidden,false);
    click();assert.equal(hint.hidden,true);
});
