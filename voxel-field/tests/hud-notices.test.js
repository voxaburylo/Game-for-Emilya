'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../walk/life-hud.js'),'utf8');

// Отсчёт времени здесь детерминирован. Реальные размеры и видимость проверяет tools/hud-check.
function app(){
    let time=0,id=0,card,resize,visibility;
    const timers=new Map(),host={
        shown:true,getClientRects(){return this.shown?[{}]:[];},
        append(el){card=el;}
    };
    const document={
        hidden:false,getElementById:key=>key==='hud-activity'?host:null,
        createElement:()=>({append(first,last){this.firstChild=first;this.lastChild=last;},setAttribute(){}}),
        addEventListener(type,fn){if(type==='visibilitychange')visibility=fn;}
    };
    const notice=vm.runInNewContext(source+'\nwalkNotice',{
        document,Date:{now:()=>time},ResizeObserver:class{constructor(fn){resize=fn;} observe(){}},
        setTimeout(fn,ms){timers.set(++id,{fn,at:time+ms});return id;},clearTimeout:n=>timers.delete(n)
    });
    return {
        notice,panel(open){host.shown=!open;resize();},background(hidden){document.hidden=hidden;visibility();},
        title:()=>card.hidden?null:card.firstChild.textContent,
        advance(ms){
            const until=time+ms;
            for(const [key,{fn,at}] of timers){
                if(at>until)break;
                timers.delete(key);time=at;fn();
            }
            time=until;
        }
    };
}

test('За открытой панелью и в фоне время награды не расходуется',()=>{
    const a=app();
    a.notice('Первое','',1000);
    a.notice('Второе','',500);
    a.advance(800);
    a.panel(true);
    a.advance(5000);
    assert.equal(a.title(),null);
    a.background(true);
    a.panel(false);
    a.advance(5000);
    assert.equal(a.title(),null);
    a.background(false);
    a.advance(199);
    assert.equal(a.title(),'Первое');
    a.advance(1);
    assert.equal(a.title(),null);
    a.panel(true);
    a.advance(9999);
    a.panel(false);
    assert.equal(a.title(),'Второе');
    a.advance(500);
    assert.equal(a.title(),null);
});

test('Накопившиеся новости не идут цепочкой: повторы отброшены, остаются две последние',()=>{
    const a=app(),seen=[];
    a.notice('1','',1000);
    for(const t of ['2','2','3','4','5'])a.notice(t,'',1000);
    for(let i=0;i<8;i++){if(a.title()&&a.title()!==seen.at(-1))seen.push(a.title());a.advance(600);}
    assert.deepEqual(seen,['1','4','5']);
});
