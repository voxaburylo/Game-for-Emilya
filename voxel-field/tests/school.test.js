'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const WALK=path.join(__dirname,'../walk');
const read=f=>fs.readFileSync(path.join(WALK,f),'utf8');
const c=vm.createContext({});
vm.runInContext(['school-lessons.js','road-way.js','family-kids.js'].map(read).join('\n')+
    ';this.L=SchoolLessons;this.way=createRoadWay;this.names=KID_NAMES;this.kids=FAMILY_KIDS',c);
const has=(dir,id)=>fs.existsSync(path.join(WALK,'icons',dir,id+'.webp'));

test('Уроки: у каждого вопроса есть картинки и ровно один верный ответ',()=>{
    for(let i=0;i<300;i++)for(const s of c.L.subjects)for(const level of [0,1]){
        const list=c.L.questions(s.id,5,level);
        assert.equal(list.length,5,s.id);
        for(const q of list){
            if(q.sport)continue;
            const keys=q.options.map(o=>JSON.stringify(o));
            assert.equal(new Set(keys).size,keys.length,'ответы повторяются: '+keys);
            assert.ok(q.options[q.answer]&&q.show.length);
            for(const o of [...q.show,...q.options])if(o.p)assert.ok(has('pics',o.p),'нет картинки '+o.p);
        }
    }
});

test('Счёт: верный ответ совпадает с тем, что нарисовано',()=>{
    for(let i=0;i<500;i++)for(const q of c.L.questions('math',5,0)){
        const drawn=q.show.reduce((n,o)=>n+(o.p?(o.n||1)-(o.x||0):0),0);
        assert.equal(q.options[q.answer].n,drawn);
    }
});

test('Физкультура поднимает навык «Спорт»',()=>{
    assert.deepEqual([...c.L.byId.sport.skills],['sport']);
});

// Река вдоль x=0…6, мост на z=10, дом слева у z=30, школа справа.
const wet=(x,z)=>x>0&&x<6&&Math.abs(z-10)>2;
const line=(ax,az,bx,bz,bridge)=>Array.from({length:11},(_,i)=>({x:ax+(bx-ax)*i/10,z:az+(bz-az)*i/10,bridge:!!bridge}));
const lines=()=>[line(-15,30,-15,10),line(-15,10,-1,10),line(-1,10,7,10,true),line(7,10,70,10),line(70,10,70,-10)];
test('Дальняя дорога идёт по мосту, а не по дну реки',()=>{
    const r=c.way({lines,wet}),from={x:-16,z:32},to={x:72,z:-12};
    assert.ok(!r.dry(from,to),'напрямик — река');
    const path=[from,...r.way(from,to)];
    assert.deepEqual({...path.at(-1)},to);
    for(let i=1;i<path.length;i++){
        assert.ok(r.dry(path[i-1],path[i]),'мокро на отрезке '+i);
        assert.ok(Math.hypot(path[i].x-path[i-1].x,path[i].z-path[i-1].z)<=25,'слишком длинный отрезок для обхода');
    }
});
test('Рядом и посуху дорога не нужна, без моста её нет',()=>{
    const near=c.way({lines,wet});
    assert.equal(near.way({x:-15,z:30},{x:-20,z:25}),null);
    const none=c.way({lines:()=>[line(-15,30,-15,10)],wet});
    assert.equal(none.way({x:-15,z:30},{x:70,z:-12}),null);
});

test('У детей «Детского дома» есть портрет, у имён — картинка',()=>{
    for(const k of c.kids)assert.ok(has('kids',k.id),k.id);
    assert.ok(has('kids','crib'));
    for(const sex of ['f','m'])for(const [name,pic] of c.names[sex])assert.ok(name&&has('pics',pic),pic);
});

test('Второй вход в класс получает новый холст, а сон в игре один',()=>{
    const school=read('school.js'),open=school.slice(school.indexOf('function openView('),school.indexOf('new THREE.WebGLRenderer'));
    assert.match(open,/freshCanvas\(\)/);
    assert.match(school,/old\.replaceWith\(canvas\)/);
    const mood=read('mood.js');
    assert.doesNotMatch(mood,/mood-night|quest-night/);
    assert.match(mood,/care\?\.\('sleep'\)/);
});

test('Second level arithmetic and musical answers agree with the displayed quantities',()=>{
    for(let i=0;i<100;i++){
        for(const q of c.L.questions('math',5,1)){
            const [a,sign,b]=q.show;
            const count=a.big==null?q.show.reduce((n,x)=>n+(x.n||0)-(x.x||0),0)
                :a.big+(sign.s==='+'?1:-1)*b.big;
            assert.equal(q.options[q.answer].n,count);
        }
        for(const q of c.L.questions('music'))if(q.tones){
            if(q.lit)assert.equal(q.tones[q.answer],Math.max(...q.tones));
            else assert.equal(q.options[q.answer].n,q.tones.length);
        }
    }
});

test('Пари з природи та праці, початкові літери й протилежності',()=>{
    const pairs={cow:'milk',hen:'egg',bee:'honey',sheep:'wool',bird:'nest',squirrel:'nut',
        rabbit:'carrot',rain:'umbrella',snowflake:'snowman',caterpillar:'butterfly',seedling:'flower',mouse:'cheese',
        nail:'wrench',log:'chair',thread:'shirt',wheat:'bread',tomato:'salad',brick:'house2',paper:'scissors',
        hands:'soap',door:'key',palette:'brush',egg:'pan'};
    for(const s of ['nature','craft'])for(const q of c.L.questions(s,20))
        assert.equal(q.options[q.answer].p,pairs[q.show[0].p]);
    const opposite={sun:'moon',fire:'snowflake',happy:'sad',elephant:'mouse',rocket:'snail'};
    for(let i=0;i<100;i++)for(const q of c.L.questions('reading',5,1)){
        const a=q.options[q.answer],first=q.show[0];
        if(a.w)assert.equal(a.w[0],first.big);
        if(q.show[1]?.s==='⇄')assert.ok(opposite[first.p]===a.p||opposite[a.p]===first.p);
    }
});
