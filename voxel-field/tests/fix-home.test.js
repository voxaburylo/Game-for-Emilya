'use strict';
// Дом и готовка после третьей проверки (22.12): находки Q3 № 7–18.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {context,THREE,noop}=require('../tools/actor-harness');
const root=path.join(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const between=(text,from,to)=>{const a=text.indexOf(from),b=text.indexOf(to,a);assert.ok(a>=0&&b>a,from);return text.slice(a,b);};
const earth=read('walk/earth.js'),acts=read('walk/object-acts.js'),quests=read('walk/quests.js');
const fish=vm.runInNewContext(between(earth,'const fishStock=','\n// Продукты').replace('const ','var ')+';fishStock');

context.performance=performance;context.window={dispatchEvent:noop};context.CustomEvent=class {constructor(type,o){this.type=type;this.detail=o?.detail;}};
context.kitchenRecipes={};context.furnitureKinds={wallBack:[]};context.furnitureSpecial={};
vm.runInContext(read('walk/furniture-extra.js'),context);
vm.runInContext(acts.replace('return {carryPose,schedule','return {options,start:o=>{act=o;},carryPose,schedule'),context);

async function kitchen(others=[]){
    const scene=new THREE.Scene(),person=await context.loadForestActor('resident',1.76,'resident'),resident=person.body;scene.add(resident);
    const item=(id,x,z,h)=>({id,name:id,x,y:0,z,rot:0,obj:new THREE.Mesh(new THREE.BoxGeometry(.6,h,.6),new THREE.MeshStandardMaterial()),size:new THREE.Vector3(.6,h,.6)});
    const stove=item('electric_stove',0,0,.9),items=[stove,...others.map(o=>item(...o))];
    let target=null;
    const api=context.createObjectActs(THREE,{scene,person,resident,furniture:{items},garden:{working:false},inTransit:()=>false,
        earth:{snack:()=>null,quantity:()=>0,satiety:()=>45,useFood:()=>true},hero:()=>'mark',
        walkTo:p=>target=p,currentTarget:()=>target,message:noop,react:noop});
    return {api,stove,items,resident};
}

test('У каждого рецепта своя картинка',()=>{
    const stock=new Proxy({},{get:(t,k)=>t[k]??{sale:1}});
    const box={foodStock:stock,fishStock:fish};
    vm.runInNewContext(between(earth,'const kitchenRecipes=','Object.assign(foodStock,kitchenRecipes)').replace('const kitchenRecipes','var kitchenRecipes'),box);
    const ids=Object.keys(box.kitchenRecipes),css=read('ui/interface.css'),seen=new Map();
    assert.ok(ids.length>=20,'рецептов '+ids.length);
    for(const id of ids){
        const file='walk/icons/dishes/'+id+'.webp';
        assert.ok(fs.existsSync(path.join(root,file)),file);
        const hash=crypto.createHash('md5').update(fs.readFileSync(path.join(root,file))).digest('hex');
        assert.ok(!seen.has(hash),id+' и '+seen.get(hash)+' на одной картинке');seen.set(hash,id);
        assert.ok(css.includes('[data-art="dish-'+id+'"]'),'рюкзак: '+id);
    }
});

test('Сложное блюдо сытнее простого',()=>{
    const line=between(earth,'if(Object.hasOwn(family.cooked,id))return Math.round','\n');
    const eat=level=>vm.runInNewContext('(()=>{'+line+'})()',{family:{cooked:{x:1}},id:'x',kitchenRecipes:{x:{level}}});
    assert.deepEqual([undefined,1,2,3,4].map(eat),[25,25,33,41,49]);
});

test('Рыба из рюкзака готовится на плите',()=>{
    const hud=read('walk/life-hud.js');
    assert.doesNotMatch(hud,/use\(id,'cook'\)/);
    assert.match(hud,/objectActs\.cookHelp\(id\)/);
});

test('«Приготовить» без плиты открывает полку, далеко от плиты — показывает дорогу',async()=>{
    const {api,items,resident}=await kitchen(),sent=[],shelves=[];
    context.dispatchEvent=e=>{sent.push(e);return true;};context.buildMenu={shelf:(...a)=>shelves.push(...a)};
    resident.position.set(50,0,0);
    assert.equal(api.cookHelp('pike'),'guide');assert.equal(sent[0].detail.count,'cooked');
    items.length=0;
    assert.equal(api.cookPlace(),null);assert.equal(api.cookHelp('pike'),'shop');assert.deepEqual(shelves,['kitchen','electric_stove']);
});

test('Сломанная плита предлагает починку картинкой',async()=>{
    const {api,stove}=await kitchen();
    context.Appliances={broken:()=>true,worn:()=>false,repairCost:()=>8,fix:noop};
    const rows=api.options(stove);
    const repair=rows.find(r=>/Починить/.test(r.label));
    assert.ok(repair,'есть починка');assert.match(repair.label,/₵\s8/);
    assert.ok(fs.existsSync(path.join(root,'walk',repair.shot)),repair.shot);
    context.Appliances={broken:()=>false,worn:()=>false,repairCost:()=>8,fix:noop};
    assert.ok(!api.options(stove).some(r=>/Починить/.test(r.label)),'целую не чиним');
    delete context.Appliances;
});

test('Камера готовки встаёт туда, где нет холодильника',async()=>{
    for(const side of [1,-1]){
        const {api,stove}=await kitchen([['fridge_retro',side*1.4,0,1.9]]);
        // Житель у плиты: стоит на z=.55 и смотрит на неё (в сторону −z).
        api.start({recipe:{name:'x'},item:stove,spot:{x:0,z:.55,yaw:0},k:1});
        const yaw=.21,view=api.cookView(yaw,.4),heading=yaw+view.yaw;
        const x=-Math.sin(heading),z=-Math.cos(heading);   // walk.js: камера стоит против взгляда
        assert.ok(x*side<-.5,'холодильник с другой стороны');
        assert.ok(z>0,'камера не за плитой и не в стене');
    }
});

test('Целая плита не показывает вторую кнопку рецептов',()=>{
    const code=read('walk/appliances.js'),rule=between(code,'act.hidden=!near||cooks(near)','\n');
    const hidden=(id,state)=>vm.runInNewContext('const act={};'+rule+';!!act.hidden',
        {near:{id,key:1},cooks:o=>o.id==='electric_stove',stateOf:()=>state,cityBtn:null});
    assert.equal(hidden('electric_stove','ok'),true);
    assert.equal(hidden('electric_stove','broken'),false);
    assert.equal(hidden('washing_machine','ok'),false);
    assert.doesNotMatch(code,/Всё равно включить/);
});

test('Готовый сундук и подарки видны на кнопке и вверху окна',()=>{
    const code=between(quests,"const pic=chestReady?","if(pic&&");
    const badge=(chestReady,presents)=>vm.runInNewContext('const badge={};'+code+';[badge.hidden,pic]',{chestReady,presents,WalkGifts:{picture:id=>id+'.webp'}});
    assert.deepEqual([...badge(true,['toy'])],[false,'../ui/toys/chest.webp']);
    assert.deepEqual([...badge(false,['toy'])],[false,'toy.webp']);
    assert.equal(badge(false,[])[0],true);
    assert.ok(fs.existsSync(path.join(root,'ui/toys/chest.webp')));
    assert.match(quests,/\[giftBox,road,storyBox,dailyBox\]/);
    assert.match(quests,/ready\?\[row,title,list\]:\[title,list,row\]/);
});

test('Задание про готовку только при плите, медаль за рыбу — до всех видов',()=>{
    assert.match(quests,/id:'cook',title:[^\n]*requires:'stove'/);
    const tiers=JSON.parse(quests.match(/id:'fishKinds'[^\n]*tiers:(\[[^\]]+\])/)[1]);
    assert.equal(tiers.at(-1),Object.keys(fish).filter(id=>id!=='fish').length)   // 'fish' — старая рыба без вида;
});

test('Бабочек нет зимой, ночью и в дождь',()=>{
    // Остались только настоящие бабочки (butterflies.js), плоские из ambience.js убраны.
    const rule=between(read('walk/butterflies.js'),'const W=globalThis.walkWeather;','flowerClock-=dt;');
    const seen=(winter,W)=>vm.runInNewContext('(()=>{'+rule+'return true;})()',{dt:.1,started:true,list:[1],models:{sweep(){}},WorldWeather:{winter},walkWeather:{state:{snow:0},...W}})===true;
    assert.equal(seen(false,{}),true);
    for(const [winter,W] of [[true,{}],[false,{night:true}],[false,{raining:true}],[false,{state:{snow:.5}}]])assert.equal(seen(winter,W),false);
});

test('На листках доски города картинки вместо слов, у ёлки прозрачный фон',()=>{
    assert.match(read('walk/city.js'),/WalkSigns\.picture\(g,kind,-36/);
    const webp=fs.readFileSync(path.join(root,'walk/icons/album/fir-tree.webp'));
    const kind=webp.toString('latin1',12,16);
    const alpha=kind==='VP8X'?webp[20]&16:kind==='VP8L'?webp[24]&16:0;
    assert.ok(alpha,'в картинке нет прозрачности');
});
