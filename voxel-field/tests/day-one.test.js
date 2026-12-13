'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const source=name=>fs.readFileSync(path.join(WALK,name+'.js'),'utf8');

function fixture(){
    const records=new Map(),nodes=new Map(),opened=[];
    const el=()=>({
        hidden:true,children:[],dataset:{},style:{},attributes:{},
        setAttribute(k,v){this.attributes[k]=v;},
        append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;},
        querySelector:()=>null,closest:()=>null,focus(){},showModal(){this.open=true;},close(){this.open=false;}
    });
    function find(id){
        if(!nodes.has(id))nodes.set(id,el());
        return nodes.get(id);
    }
    const ctx=vm.createContext({console,Math:Object.assign(Object.create(Math),{random:()=>0}),
        document:{getElementById:find,addEventListener(){},querySelector:find,createElement:el},
        ResidentChoice:{selected:'resident',portrait:()=>''},gardenSoundEnabled:false,
        localStorage:{getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v),
            get length(){return records.size;},key:i=>[...records.keys()][i]},
        clamp:(x,a,b)=>Math.min(b,Math.max(x,a))});
    for(const file of ['river','home-save','turned-soil','earth','wild-berries','life-hud'])
        vm.runInContext(source(file),ctx,{filename:file});
    const world={x:-10,z:-10,width:22,depth:22,plants:[[6,6,'forest_birch']],heights:Array(484).fill(15)};
    const reload=()=>ctx.forestEarth(world),earth=reload();
    const hud=e=>ctx.lifeHud(e,{showPage:id=>opened.push(id),closeCatalog(){}},()=>{});
    const ui=hud(earth);
    const frame=()=>ui.update(0,{x:0,z:0},()=>null,null);
    return {ctx,find,earth,reload,opened,frame,hud};
}
test('Пустой кошелёк после покупки топора. Ягоды, продажа и первый оплаченный заказ',()=>{
    const {ctx,find,earth:e,reload,opened,frame}=fixture();
    assert.ok(e.buyTool('axe'));
    assert.ok(e.pay(e.family.coins));
    const job=find('garden-job-action');
    frame();job.onclick();
    assert.match(find('hint').textContent,/куста/);
    assert.equal(e.family.workStart,null);
    assert.equal(e.family.coins,0);
    const mesh={geometry:new THREE.BufferGeometry()};
    let target;
    const berries=ctx.createWildBerries(THREE,{mesh,entries:[[1,1]],earth:e,walkTo:p=>target=p,message(){},react(){}});
    assert.ok(berries.tap({intersectObject:()=>[{instanceId:0}]},null,{x:0,z:1}));
    const at=target;
    for(let i=0;i<140;i++)berries.update(at,1/60,false);
    assert.equal(e.quantity('bilberry'),3);
    frame();job.onclick();assert.equal(find('sale-phone').open,true);
    const sell=()=>find('sale-stock').children.find(b=>b.attributes['data-sale']==='bilberry');
    assert.ok(sell());
    for(let i=0;i<3;i++)sell().onclick();
    assert.equal(e.family.coins,15);assert.equal(e.quantity('bilberry'),0);
    find('phone-close').onclick();frame();job.onclick();
    assert.deepEqual(opened,['tools']);assert.equal(e.family.workStart,null);
    assert.ok(e.buyTool('spade'));frame();job.onclick();
    assert.equal(e.family.coins,3);assert.equal(e.family.workStart,0);
    for(let i=0;i<3;i++){
        assert.ok(e.scoop(i,0,{x:1,z:0})>0);
        e.deposit();
    }
    frame();job.onclick();assert.equal(e.family.coins,27);
    assert.equal(e.collectPay(),false);
    const next=reload();
    assert.equal(next.family.coins,27);
    assert.equal(next.quantity('axe'),1);assert.equal(next.quantity('spade'),1);
    assert.equal(next.family.workStart,null);
});
test('Завершённый заказ в сохранении без лопаты оплачивается один раз',()=>{
    const {earth:e,find,reload,hud,opened}=fixture();
    assert.ok(e.buyTool('rod'));
    const before=e.family.coins;
    // Old versions allowed a contract before buying the spade.
    assert.ok(e.takeWork());
    e.family.dug=3;e.touch();
    const restored=reload();
    assert.equal(restored.family.coins,before);
    assert.equal(restored.quantity('rod'),1);
    assert.equal(restored.quantity('spade'),0);
    assert.equal(restored.workProgress(),3);
    hud(restored);
    const job=find('garden-job-action');
    job.onclick();
    assert.equal(restored.family.coins,before+24);assert.deepEqual(opened,[]);
    job.onclick();
    assert.deepEqual(opened,['tools']);
    const next=reload();
    assert.equal(next.family.coins,before+24);
    assert.equal(next.family.workStart,null);
});
test('Урок под загрузкой, в окне и в фоне не расходует лимит показов',()=>{
    const hint={hidden:false,textContent:'Коснись экрана'},status={hidden:false};
    let saved='',tick,changed;
    const doc={getElementById:k=>k==='hint'?hint:status,body:{classList:{contains:()=>false}},querySelector:()=>true};
    vm.runInNewContext(source('hint-calm'),{
        document:doc,localStorage:{getItem:()=>null,setItem:(_,v)=>saved=v},
        setTimeout(fn){tick=fn;},clearTimeout(){},MutationObserver:class{constructor(fn){changed=fn;}observe(){}}
    });
    assert.equal(saved,'');status.hidden=true;tick();assert.equal(saved,'');
    doc.querySelector=()=>null;doc.hidden=true;tick();assert.equal(saved,'');
    hint.textContent='Нажми здесь';changed();doc.hidden=false;tick();
    assert.deepEqual(JSON.parse(saved),{'Нажми здесь':1});
    tick();assert.ok(hint.hidden);
});
test('Карточки посадок, урожая, дорожек и бордюров ссылаются на файлы игры',()=>{
    const {ctx}=fixture();
    const css=fs.readFileSync(path.join(WALK,'../ui/interface.css'),'utf8')+source('shelf-menu');
    const ids=vm.runInContext('[...pathMaterials,...borderMaterials].map(k=>"yard-"+k).concat(Object.keys({...gardenCrops,...wildGoods}).map(k=>"harvest-"+k))',ctx);
    for(const id of [...ids,'menu-garden','menu-bag','menu-paths','menu-borders']){
        const asset=css.match(new RegExp('\\[data-art="'+id+'"\\]\\{--sheet:url\\(([^)]+)\\)'));
        assert.ok(asset,id);
        assert.ok(fs.existsSync(path.resolve(WALK,asset[1])),id);
    }
});
