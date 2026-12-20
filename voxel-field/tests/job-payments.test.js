'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
function shift(name,family={coins:0}){
    let enabled=false,paid=0,dialog,board;
    const city={doors:[{id:'door',x:0,z:0,ox:0,oz:1,b:{s:'police',name:'Отделение'}}]};
    const services={city,onCall(){},boardRow(...args){board=args.at(-1);},show(title,body,actions){dialog={title,actions};}};
    const canvas={getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})};
    const ctx=vm.createContext({Math,THREE,performance,console,cityPlan:{level:0},document:{
        createElement:t=>t==='canvas'?canvas:{style:{},addEventListener(){}},getElementById(){},body:{append(){}},head:{append(){}}},
        localStorage:{getItem:k=>k.endsWith('police.v1')?JSON.stringify({stage:'bring',name:'Аня',at:1700000000000}):null,setItem(){}}
    });
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+name+'.js'),'utf8'),ctx);
    const earth={family,pay(n){if(!enabled)return false;paid-=n;return true;}};
    const game=ctx['create'+name[0].toUpperCase()+name.slice(1)](services,{scene:new THREE.Scene(),city,earth,message(){}});
    return {game,enable:()=>enabled=true,board:()=>board(),get paid(){return paid},get modal(){return dialog}};
}
test('Клиника: повтор после отказа хранилища оплачивает три приёма ровно один раз',()=>{
    const t=shift('clinic');t.game.shift();
    for(let i=0;i<3;i++){t.modal.actions[0][1]();t.modal.actions[0][1]();}
    assert.equal(t.paid,0);assert.doesNotMatch(t.modal.title,/окончена/);
    const retry=t.modal.actions[0][1];t.enable();retry();retry();assert.equal(t.paid,36);
});
for(const [name,reward] of [['police',15],['appliances',36]]){
    test(name+': неоплаченное задание остаётся доступным, повтор не дублирует оплату',()=>{
        const t=shift(name);if(name==='appliances')t.board();
        const enter=()=>t.game.update(.1,{x:0,y:0,z:1.6});
        enter();assert.equal(t.paid,0);assert.ok(!t.modal);
        t.enable();t.game.update(.1,{x:15,y:0,z:10});enter();enter();assert.equal(t.paid,reward);
    });
}

test('Отдельная запись полиции осталась старой после оплаты и повторного входа',()=>{
    const family={coins:0};
    const first=shift('police',family),station={x:0,y:0,z:1.6};
    first.enable();first.game.update(.1,station);assert.equal(first.paid,15);
    const next=shift('police',JSON.parse(JSON.stringify(family)));
    next.enable();next.game.update(.1,station);assert.equal(next.paid,0);
    assert.equal(next.game.quest,null);
});
