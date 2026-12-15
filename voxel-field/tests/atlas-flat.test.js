'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {WALK}=require('../tools/harness');

function setup(){
    // Exercise the real dialog handlers. The canvas records one labelled frame at a time.
    const frames=[],timers=new Set(),saved=new Map(),text=[],dots=[],painted=[],jump=[];
    let heights=0;
    const draw={
        scale(){},save(){},restore(){},translate(){},rotate(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fill(){},
        strokeText(){},clearRect(){},putImageData(){},drawImage(){text.length=dots.length=painted.length=0;},
        fillText(name,x,y){text.push({name,x,y});},measureText(name){return {width:name.length*5};},
        arc(x,y,r){dots.push({x,y,r});},fillRect(){painted.push(this.fillStyle);},
        createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};}
    };
    const canvas={width:225,height:185,getContext:()=>draw};
    const buttons={children:[],append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;}};
    const close={},local={dataset:{scale:'local'},setAttribute(){}},whole={dataset:{scale:'world'},setAttribute(){}};
    const dialog={
        querySelector:q=>({'canvas':canvas,'.atlas-destinations':buttons,'.atlas-head button':close})[q],
        querySelectorAll:()=>[local,whole],addEventListener(t,f){this[t+'Listener']=f;},
        showModal(){this.open=true;},close(){this.open=false;this.closeListener?.();}
    };
    const open={},ids={'frontier-atlas':dialog,'world-atlas':open,'life-menu':{},'atlas-position':{}};
    const ctx=vm.createContext({
        window:{addEventListener(){}},riverLevel:4,ResidentChoice:{selected:'resident'},
        document:{getElementById:id=>ids[id],createElement:t=>t==='canvas'?{...canvas}:{dataset:{}},addEventListener(){}},
        localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},
        requestAnimationFrame:f=>frames.push(f),performance:{now:()=>0},
        setInterval:f=>{timers.add(f);return f;},clearInterval:f=>timers.delete(f)
    });
    for(const name of ['frontier.js','quarry-jobs.js'])vm.runInContext(fs.readFileSync(path.join(WALK,name),'utf8'),ctx,{filename:name});
    const places=Array.from(vm.runInContext('quarrySites',ctx),site=>({...site,kind:'quarry',site}));
    const atlas={data:{places,parts:[],roads:[]},read(){return this.data;}};
    const field={id:'test',trails:[{f:()=>-90}],limit:4096,within:()=>true,mapHeight(){heights++;return 8;}};
    let p={x:-4,z:36};
    ctx.bindFrontierAtlas({frontier:field},()=>p,(x,z)=>{p={x,z};jump.push(p);},atlas);
    function step(){while(frames.length)frames.shift()();}
    function refresh(){for(const f of timers)f();step();}
    open.onclick();step();
    return {atlas,places,text,dots,painted,buttons,dialog,open,close,whole,jump,timers,step,refresh,heights:()=>heights,saved};
}

test('2D atlas projects the quarry entrances in both scales and reaches the selected site',()=>{
    const a=setup();
    for(const site of a.places){
        assert.ok(a.text.some(t=>t.name===site.name),site.name);
        assert.ok(a.dots.some(d=>Math.abs(d.x-(112.5+(site.x+4)/3))<.01&&Math.abs(d.y-(92.5-(site.z-36)/3))<.01));
    }
    a.whole.onclick();a.step();
    const labels=a.places.map(s=>a.text.find(t=>t.name===s.name));
    assert.ok(labels.every(Boolean));
    const [u,v]=labels;
    assert.ok(Math.abs(u.y-v.y)>10||u.x+5*u.name.length<v.x||v.x+5*v.name.length<u.x);
    const site=a.places[1];
    a.buttons.children.find(b=>b.textContent===site.name).onclick();
    assert.deepEqual(a.jump,[{x:site.x,z:site.z}]);
    assert.equal(a.saved.get('test.position.resident'),JSON.stringify([site.x,site.z]));
    assert.equal(a.dialog.open,false);
    assert.equal(a.timers.size,0);
});

test('2D atlas refreshes added, moved and removed world objects without resampling terrain',()=>{
    const a=setup(),samples=a.heights();
    const house={id:'built',kind:'house',name:'Дом',x:206,z:220};
    const sand={...a.places[0],x:102,z:-33,name:'Новый карьер'};
    a.atlas.data={places:[house,sand],parts:[{...house,w:4,d:6,r:.7,color:'#aa1144'}],roads:[]};
    a.refresh();
    assert.ok(a.text.some(t=>t.name===house.name));
    assert.ok(a.painted.includes('#aa1144'));
    assert.ok(!a.text.some(t=>t.name===a.places[0].name));
    assert.ok(!a.buttons.children.some(b=>b.textContent===a.places[1].name));
    assert.equal(a.heights(),samples);
    a.atlas.data={places:[sand],parts:[],roads:[]};
    a.refresh();
    assert.ok(!a.text.some(t=>t.name===house.name));
    assert.ok(!a.painted.includes('#aa1144'));
    assert.equal(a.heights(),samples);
    a.close.onclick();a.open.onclick();a.step();
    assert.equal(a.timers.size,1);
    assert.equal(a.heights(),samples,'same relief must survive closing and reopening');
    a.buttons.children.find(b=>b.textContent===sand.name).onclick();
    assert.deepEqual(a.jump,[{x:sand.x,z:sand.z}]);
});
