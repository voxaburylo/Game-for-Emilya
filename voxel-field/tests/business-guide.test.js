'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {createLadder}=require('../walk/biz-ladder');
function block(file,start,end){
    const src=fs.readFileSync(require.resolve('../walk/'+file+'.js'),'utf8');
    const a=src.indexOf(start),b=src.indexOf(end,a);
    assert.ok(a>=0&&b>a);
    return src.slice(a,b);
}
const land=block('land','function businessSpot(','function createLand(')+block('land','function showBizLot(','const ladderQ=');
test('20 продаж → ближайшая свободная вывеска, затем своя, вблизи открывается лавка',()=>{
    const spot=(id,x,type='biz')=>({lot:{id},type,x,z:0,r:3});
    const a=spot('a',25),b=spot('b',12),basket=spot('basket',1,'shop');
    basket.lot.basket=true;
    const L=createLadder({steps:[{id:'stall',need:20}]});
    const ctx={BizLadder:L,player:{x:0,z:0},owned:new Set(),interactables:[spot('other',1,'visit'),basket,a,b],
        basket:{open:()=>1},guide:s=>ctx.dest=s,show:s=>s,message:()=>{}};
    vm.runInNewContext(land,ctx);
    L.addSold(19);assert.equal(ctx.showBizLot(),1);
    L.addSold();ctx.showBizLot();assert.equal(ctx.dest,b);
    ctx.owned.add('a');ctx.showBizLot();assert.equal(ctx.dest,a);
    a.type='shop';ctx.player.x=24;assert.equal(ctx.showBizLot(),a);
    ctx.interactables=[basket];assert.equal(ctx.showBizLot(),false);
});
test('стрелки обновляются до прибытия, затем гаснут',()=>{
    let frames=0;
    const goalTrail={show(t){this.target=t;},update(){frames++;},hide(){this.target=null;}};
    const ctx={goalTrail,questTarget:{},wayGuide:{active:false}};
    vm.runInNewContext(block('walk','let guided=null;', '// Где выполняется шаг задания'),ctx);
    ctx.guide({x:10,z:0},'market',2);
    ctx.updateGuide({x:3,z:1});assert.equal(frames,1);
    ctx.updateGuide({x:9,z:1});assert.equal(goalTrail.target,null);
    // Дорога, выбранная на карте, главнее: чужая подсказка её не перебивает.
    ctx.wayGuide.active=true;ctx.guide({x:10,z:0},'market',2);assert.equal(goalTrail.target,null);
});
test('техника без покупки ведёт к дилеру, самоскид вызывается из купленного JCB',()=>{
    const ctx={};
    vm.runInNewContext(block('profession-panel','function workVehicle(','function createProfessionPanel('),ctx);
    const dealer={x:-25,z:11},state={tractor:{},tipper:{},jcb:{}};
    const vehicle=id=>ctx.workVehicle(id,{state,rules:{dealer}});
    for(const id of ['farmer','driver']){
        assert.equal(vehicle(id).owned,false);
        assert.equal(vehicle(id).spot,dealer);
    }
    state.jcb.owned=true;
    assert.equal(vehicle('driver').spot,state.jcb);
    assert.equal(vehicle('driver').owned,false);
    state.tractor.owned=state.tipper.owned=true;
    assert.ok(vehicle('farmer').owned&&vehicle('driver').owned);
});
test('міські справи показують фактичний прогрес і знімають замок за правилами книги',()=>{
    const src=block('property-menu','if(!p&&s.team&&book.cityLock(key))','shelves(key).append(tile);');
    const nodes=[];
    const ctx={p:null,s:{team:true,name:'Кафе'},key:'cafe',book:{cityLock:()=>true},
        BizLadder:{sold:20,need:id=>id==='city'?250:0},
        el:(tag,cls,text)=>({tag,text,style:{}}),
        tile:{append:(...els)=>nodes.push(...els),setAttribute(){}}};
    vm.runInNewContext(src,ctx);
    assert.match(nodes[0].text,/🔒 20 \/ 250/);
    assert.equal(nodes[1].max,250);assert.equal(nodes[1].value,20);
    nodes.length=0;ctx.book.cityLock=()=>false;
    vm.runInNewContext(src,ctx);assert.equal(nodes.length,0);
});
test('свято відкривається у верхньому шарі та прибирається таймером',()=>{
    let shown=false,cleanup;
    const el=()=>({append(){},showPopover(){shown=this.popover==='manual';},remove(){shown=false;}});
    const ctx={el,art:el,document:{getElementById(){},body:el()},ladder:{list:[{}]},setTimeout:fn=>cleanup=fn};
    vm.runInNewContext(block('biz-ladder','function cheer(n)','function addTile('),ctx);
    ctx.cheer(1);assert.ok(shown);
    cleanup();assert.ok(!shown);
});
