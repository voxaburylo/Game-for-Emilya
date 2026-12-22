'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../walk/life-hud.js'),'utf8');

function menu(extra={}){
    // Minimal DOM for the real button callbacks. The game runs layout separately.
    const nodes=new Map();
    function element(){
        return {hidden:true,style:{},dataset:{},children:[],classList:{add(){}},
            addEventListener(){},removeEventListener(){},setAttribute(){},focus(){},querySelector:element,
            append(...items){this.children.push(...items);},replaceChildren(){this.children=[];},
            prepend(...items){this.children=[...items,...this.children.filter(b=>!items.includes(b))];}};
    }
    const find=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);};
    const now=Date.now(),beds=new Map(),foreign=new Set(),calls=[];
    const put=(x,z,age=10)=>{
        const b={x,z,crop:age?'tomato':null,planted:now-age*1000,covered:age?now-age*1000:0};
        beds.set(x+','+z,b);return b;
    };
    const earth={beds,workProgress:()=>0,dailyPay:(key,n)=>n,family:{coins:100,tools:{spade:true}},level:()=>3,bedAt:(x,z)=>beds.get(x+','+z),
        pileAt(){},treeAt(){},foundationAt(){},growth:b=>(now-b.planted)/60000,waterWait:b=>b.wait||0,
        fillBeds:items=>calls.push(['fill',...items])};
    const ctx={innerWidth:390,innerHeight:844,harvestImage:crop=>crop,gardenContract:{cells:3,pay:5},document:{getElementById:find,createElement:element,addEventListener(){},
            querySelector:q=>q.includes('data-open')?element():null},
        landOwns:(x,z)=>!foreign.has(x+','+z),ResidentChoice:{selected:'mark',portrait:()=>''},gardenSoundEnabled:false,
        logSale:4,handTools:{},foodStock:{},wildGoods:{},farmGoods:{},fishStock:{},
        gardenCrops:{raspberry:{name:'Малина',price:12},tomato:{name:'Томат',price:5}},cropSeconds:()=>60,
        objectActs:{water:items=>calls.push(['water',...items])}};
    Object.assign(ctx,extra);
    const garden={selectArea:(tool,at)=>calls.push(['area',tool,at&&{x:at.x,z:at.z}]),startAt:(p,tool)=>calls.push(['one',tool])};
    const hud=vm.runInNewContext(source+'\nlifeHud',ctx)(earth,garden,()=>{});
    const buttons=()=>find('action-list').children;
    const button=label=>buttons().find(b=>b.children[0]===label);
    function click(label){
        const b=button(label);
        assert.ok(b&&!b.disabled,label);b.onclick();
    }
    return {update:hud.update,put,foreign,calls,click,button,labels:()=>buttons().map(b=>b.children[0]),find,
        open:b=>hud.open(b,{clientX:180,clientY:450})};
}

test('Меню пустой и спелой грядки — полив одной сухой соседки и выбор участка',()=>{
    const m=menu(),empty=m.put(1,1,0),ripe=m.put(1,2,90),dry=m.put(2,2);
    for(const b of [empty,ripe]){
        m.open(b);m.click('Полить весь огород');assert.deepEqual(m.calls.pop(),['water',dry]);
        m.open(b);m.click('Засыпать');m.click('Засыпать участок');assert.deepEqual(m.calls.pop(),['area','fillBeds',{x:b.x,z:b.z}]);
    }
    m.open(empty);m.click('Собрать участок');assert.deepEqual(m.calls.pop(),['area','harvest',{x:empty.x,z:empty.z}]);
    // У спелой грядки один «Собрать», без второго двойника с той же картинкой (T4 №7).
    m.open(ripe);assert.equal(m.button('Собрать участок'),undefined);assert.ok(m.button('Собрать урожай'));
    m.open(empty);
    // Семена — первыми, «Засыпать» одна и в самом низу (T4 №8).
    assert.equal(m.labels()[0],'Малина');
    assert.equal(m.labels().at(-1),'Засыпать');
    assert.equal(m.labels().filter(l=>l.startsWith('Засыпать')).length,1);
    m.click('Засеять площадь');m.click('Томат');
    // Клетка из меню уходит в стройку: камера летит к огороду, а не к дому.
    assert.deepEqual(m.calls.pop(),['area','tomato',{x:empty.x,z:empty.z}]);
});

test('Чужая грядка не служит мостом к другой части огорода, диагональ не считается',()=>{
    const m=menu(),a=m.put(0,0),b=m.put(0,1);
    m.put(0,2);m.put(0,3);m.put(1,-1);m.foreign.add('0,2');
    // Сухих две — одна строка «Полить весь огород», без второй лейки рядом (T4 №7).
    m.open(a);assert.equal(m.button('Полить'),undefined);
    m.click('Полить весь огород');assert.deepEqual(m.calls.pop(),['water',a,b]);
    m.open(a);m.click('Засыпать');m.click('Засыпать весь огород');m.click('Оставить');
    assert.ok(!m.find('cell-actions').hidden);
    m.click('Засыпать');m.click('Засыпать весь огород');m.click('Да, засыпать');assert.deepEqual(m.calls.pop(),['fill',a,b]);
    m.open({x:0,z:2});assert.equal(m.button('Полить'),undefined);
});

test('Смена прав или посадки отменяет старое подтверждение без потери урожая',()=>{
    const m=menu(),a=m.put(0,0),b=m.put(1,0,0);
    m.open(a);m.click('Засыпать');m.click('Засыпать весь огород');b.crop='tomato';b.planted++;b.covered=b.planted;
    m.click('Да, засыпать');assert.equal(m.calls.length,0);assert.match(m.find('hint').textContent,/изменил/);
    m.open(a);m.click('Засыпать');m.click('Засыпать весь огород');m.foreign.add('1,0');
    m.click('Да, засыпать');assert.equal(m.calls.length,0);
    m.open(a);m.foreign.add('0,0');m.click('Полить');assert.equal(m.calls.length,0);
});

test('После остановки полива показываются только оставшиеся сухие грядки',()=>{
    const m=menu(),a=m.put(-17,29,16),b=m.put(-17,30,16),c=m.put(-17,31,16);
    m.open(a);m.click('Полить весь огород');assert.deepEqual(m.calls.pop(),['water',a,b,c]);
    a.wait=30000;
    m.open(a);assert.equal(m.button('Полито'),undefined);
    m.click('Полить весь огород');assert.deepEqual(m.calls.pop(),['water',b,c]);
    b.wait=c.wait=30000;
    m.open(a);assert.equal(m.button('Полить весь огород'),undefined);assert.equal(m.button('Полито').disabled,true);
    m.click('Засыпать');m.click('Засыпать весь огород');m.click('Оставить');assert.equal(m.calls.length,0);
    m.click('Засыпать');m.click('Засыпать грядку');m.click('Да, засыпать');assert.deepEqual(m.calls.pop(),['fill',a]);
});

test('Соседние значки сбора не меняются местами при шаге через середину ряда',()=>{
    const m=menu(),a=m.put(0,2,100),b=m.put(1,2,100);
    a.crop=b.crop='raspberry';
    const project=bed=>({x:100+bed.x*34,y:150});
    for(const [i,x] of [.4,.6,1,.35].entries()){
        m.update(i*1500,{x,z:0},project);
        const visible=m.find('harvest-pins').children.filter(e=>!e.hidden);
        assert.equal(visible.length,1);
        assert.equal(visible[0].style.left,'100px');
    }
    m.find('harvest-pins').children.find(e=>!e.hidden).onclick();
    assert.deepEqual(m.calls.pop(),['one','harvest']);
});

test('Если над огородом есть 3D-корзина, плоского кружка-двойника нет (T4 №2)',()=>{
    const m=menu({gardenCare:{}}),a=m.put(0,2,100);
    a.crop='raspberry';
    m.update(0,{x:0,z:0},bed=>({x:100+bed.x*34,y:150}));
    assert.equal(m.find('harvest-pins').children.length,0);
});

test('На сусідній засохлій грядці немає пропозиції збирати урожай',()=>{
    const m=menu(),empty=m.put(0,0,0),dead=m.put(0,1,120);dead.dead=true;
    m.open(empty);assert.equal(m.button('Собрать участок'),undefined);
});
