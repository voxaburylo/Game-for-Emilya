'use strict';
// Задания для уроков в школе (school.js). Играют дети, которые ещё не читают, поэтому
// вопрос и ответы — картинки (walk/icons/pics, Microsoft Fluent Emoji, MIT), цифры с
// точками и буквы. Подпись q короткая, она для взрослого рядом.
//   questions(предмет, сколько, уровень) → [{q, show:[…], options:[…], answer:номер}]
//   кусочек вопроса: {p:'cat', n:3, x:1} — три кота, один зачёркнут; {s:'+'} — знак; {big:'К'} — буква
//   ответ: {p:'cat', w:'Кіт'} — картинка со словом; {n:5} — цифра и пять точек; {t:'К'} — буква
const SchoolLessons=(()=>{
    const subjects=[
        {id:'math',name:'Математика',icon:'🔢',skills:['trade']},
        {id:'reading',name:'Читання',icon:'📖',skills:['social']},
        {id:'nature',name:'Природа',icon:'🌿',skills:['garden','animals']},
        {id:'craft',name:'Праця',icon:'🔨',skills:['build','cooking']},
        {id:'sport',name:'Фізкультура',icon:'⚽',skills:['sport']},
        {id:'music',name:'Музика',icon:'🎵',skills:['social']},
    ];
    const byId=Object.fromEntries(subjects.map(s=>[s.id,s]));
    const rnd=n=>Math.floor(Math.random()*n);
    const pick=a=>a[rnd(a.length)];
    const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
    const ask=(q,show,right,wrong)=>{const options=shuffle([right,...wrong]);return {q,show,options,answer:options.indexOf(right)};};
    // Два неверных числа рядом с верным.
    function numbers(q,show,r){
        const near=shuffle([r-2,r-1,r+1,r+2].filter(n=>n>0)).slice(0,2);
        return ask(q,show,{n:r},near.map(n=>({n})));
    }

    const things=['apple','pear','strawberry','banana','ball','star','egg','fish','balloon','candy'];
    function math(level){
        const p=pick(things),kinds=[count,add,sub];
        if(level>0)kinds.push(groups,digits);
        return pick(kinds)();
        function count(){const n=2+rnd(level?8:5);return numbers('Скільки?',[{p,n}],n);}
        function add(){const a=1+rnd(level?5:3),b=1+rnd(level?5:3);return numbers('Скільки разом?',[{p,n:a},{s:'+'},{p,n:b}],a+b);}
        function sub(){const a=3+rnd(level?6:3),b=1+rnd(a-1);return numbers('Скільки залишилось?',[{p,n:a,x:b}],a-b);}
        function groups(){const n=2+rnd(2),c=2+rnd(3);return numbers('Скільки всього?',Array.from({length:n},()=>({p,n:c,box:true})),n*c);}
        function digits(){const plus=rnd(2),a=plus?2+rnd(8):6+rnd(9),b=plus?2+rnd(8):1+rnd(5);return numbers(plus?'Скільки разом?':'Скільки залишилось?',[{big:a},{s:plus?'+':'−'},{big:b}],plus?a+b:a-b);}
    }

    // Слова украинские: первая буква слова — та же, что на карточке.
    const words={cat:'Кіт',fish:'Риба',sun:'Сонце',apple:'Яблуко',ball:'М’яч',wolf:'Вовк',lion:'Лев',pineapple:'Ананас',
        banana:'Банан',mushroom:'Гриб',frog:'Жаба',star:'Зірка',hedgehog:'Їжак',dog:'Пес',tractor:'Трактор',bread:'Хліб',turtle:'Черепаха',
        carrot:'Морква',cow:'Корова',squirrel:'Білка',snowman:'Сніговик',elephant:'Слон',mouse:'Миша',moon:'Місяць',key:'Ключ',
        school:'Школа',crown:'Корона',bee:'Бджола',egg:'Яйце',nut:'Горіх'};
    const ids=Object.keys(words),first=id=>words[id][0];
    const families=[['cat','dog','cow','horse','lion','wolf','elephant','rabbit','hedgehog'],['apple','pear','banana','strawberry','pineapple'],
        ['car','bus','tractor','bike'],['guitar','drum','violin','trumpet','piano'],['hammer','wrench','scissors','brush']];
    const opposites=[['sun','moon'],['fire','snowflake'],['happy','sad'],['elephant','mouse'],['rocket','snail']];
    function reading(level){
        const kind=rnd(level>0?4:3);
        if(kind===0||kind===3){
            const id=pick(ids),c=first(id);
            if(kind===0){
                const wrong=shuffle(ids.filter(i=>first(i)!==c)).slice(0,2);
                return ask('Що починається з цієї літери?',[{big:c}],{p:id,w:words[id]},wrong.map(i=>({p:i,w:words[i]})));
            }
            const letters=shuffle([...new Set(ids.map(first))].filter(l=>l!==c)).slice(0,2);
            return ask('Якої літери бракує?',[{p:id,n:1},{big:'_'+words[id].slice(1)}],{t:c},letters.map(t=>({t})));
        }
        if(kind===1){
            const [a,b]=shuffle(families);
            return ask('Хто тут зайвий?',[{p:'magnifier',n:1}],{p:pick(b)},shuffle(a).slice(0,3).map(p=>({p})));
        }
        const pair=pick(opposites),[a,b]=shuffle(pair);
        const wrong=shuffle(opposites.filter(o=>o!==pair).flat()).slice(0,2);
        return ask('Що навпаки?',[{p:a,n:1},{s:'⇄'},{s:'?'}],{p:b},wrong.map(p=>({p})));
    }

    // Что к чему подходит: [что, ответ, что ещё могло бы подойти и потому не предлагается].
    const pairs={
        nature:[['cow','milk'],['hen','egg',['nest']],['bee','honey',['flower','tree']],['sheep','wool',['milk']],['bird','nest',['egg','nut','tree','caterpillar']],
            ['squirrel','nut',['nest','tree']],['rabbit','carrot',['flower']],['rain','umbrella',['flower','tree']],['snowflake','snowman'],
            ['caterpillar','butterfly',['flower','tree']],['seedling','flower',['tree','nut','carrot','butterfly']],['mouse','cheese',['nut','milk','egg','carrot','nest']]],
        craft:[['nail','wrench'],['log','chair',['house2','pan']],['thread','shirt',['scissors']],['wheat','bread'],['tomato','salad',['pan','bread']],
            ['brick','house2'],['paper','scissors',['brush']],['hands','soap',['key','scissors','brush','wrench','shirt','bread','salad']],
            ['door','key',['house2','brush','wrench']],['palette','brush'],['egg','pan',['salad','bread']]],
    };
    const match=subject=>([a,b,also=[]])=>{
        const pool=pairs[subject].map(p=>p[1]).filter(p=>p!==b&&p!==a&&!also.includes(p));
        return ask('Що підходить?',[{p:a,n:1},{s:'→'},{s:'?'}],{p:b},shuffle(pool).slice(0,2).map(p=>({p})));
    };

    const notes=[262,294,330,349,392,440,494,523];
    function howMany(){const n=1+rnd(4);return {...numbers('Скільки звуків?',[{p:'ear',n:1}],n),tones:Array(n).fill(pick(notes))};}
    function higher(){
        const a=rnd(notes.length);const b=pick(notes.map((_,i)=>i).filter(i=>Math.abs(i-a)>=2));
        return {q:'Який звук вищий?',show:[{p:'ear',n:1},{p:'up',n:1}],options:[{p:'bell',t:'1'},{p:'bell',t:'2'}],answer:a>b?0:1,tones:[notes[a],notes[b]],lit:true};
    }
    function instrument(){return ask('На чому грають музику?',[{p:'note',n:1}],{p:pick(families[3])},shuffle(['apple','chair','bus','bread','hammer','fish']).slice(0,2).map(p=>({p})));}

    const sport=()=>({q:'Бий, коли м’яч у зеленій зоні!',sport:true,zone:.25+Math.random()*.5,speed:.9+Math.random()*.6});

    function questions(subject,n=5,level=0){
        const many=make=>{
            const out=[],seen=new Set();
            for(let i=0;out.length<n&&i<80;i++){const q=make(level),key=JSON.stringify([q.q,q.show,q.options?.[q.answer]]);if(!seen.has(key)){seen.add(key);out.push(q);}}
            return out;
        };
        if(pairs[subject])return shuffle(pairs[subject]).slice(0,n).map(match(subject));
        if(subject==='music')return [howMany(),higher(),instrument(),howMany(),higher()].slice(0,n);
        if(subject==='sport')return Array.from({length:n},sport);
        return many(subject==='math'?math:reading);
    }
    const gradeOf=(right,total)=>{const k=right/total;return k>=.95?5:k>=.75?4:k>=.5?3:2;};
    return {subjects,byId,questions,gradeOf,shuffle,pick};
})();
