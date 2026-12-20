'use strict';
// Уличные работники города (20.12.2026): у каждого свои дела по часам в общем мозге TownBrain.
// Рисует их town-crowd.js. Координаты — тротуары «Центра» (главная улица z≈1,5 и z≈11,8,
// площадь с фонтаном x 57–72, z −12…−1) и «Синельникове» (стоянка у urban-west, аллея парка).
// Главное правило: работники ходят только по тротуарам, дорогу переходят по зебрам (x 46, 64, 82).
(()=>{
    if(typeof TownBrain==='undefined')return;
    const B=TownBrain,P=Math.PI;
    const line=(x0,x1,z,step,yaw)=>{
        const out=[],n=Math.max(1,Math.round(Math.abs(x1-x0)/step));
        for(let i=0;i<=n;i++)out.push([x0+(x1-x0)*i/n,z,yaw]);
        return out;
    };
    // ---------- места ----------
    B.place('home-sweeper',{x:24.5,z:1.3,indoor:true});
    B.place('home-gardener',{x:90.5,z:1.4,indoor:true});
    B.place('home-runner',{x:51,z:12.4,indoor:true});
    B.place('home-post',{x:31.5,z:1.3,indoor:true});
    B.place('home-kiosk',{x:36.5,z:13.2,indoor:true});
    // Подметает тротуар главной улицы, лицом вдоль улицы (метла впереди).
    B.place('sweep-main',{loop:line(38,90,1.5,4.4,-P/2),stay:9});
    B.place('sweep-south',{loop:line(38.5,62,11.8,4.4,-P/2),stay:9});
    // Площадь: северный край, между вазонами и фонтаном (у восточного края растут деревья).
    B.place('sweep-square',{loop:line(56.8,71,-1.2,3.6,-P/2),stay:9});
    B.place('tea-square',{x:57.4,z:-3.6,yaw:-P/2});
    // Вазоны площади и южной улицы: садовница стоит перед вазоном лицом к нему.
    B.place('planters-square',{loop:[[53.6,-8,P/2],[60,-1.5,P],[68,-1.5,P],[74.4,-8,-P/2]],stay:12});
    B.place('planters-south',{loop:[[66.2,17,-P/2],[66.2,26,-P/2],[66.2,36,-P/2],[66.2,48,-P/2]],stay:12});
    B.place('read-square',{x:73.8,z:-1.2,yaw:0});
    B.place('lunch-cafe',{x:75.6,z:-3.7,yaw:P});
    // Пробежка вокруг квартала: по тротуарам и по двум зебрам.
    B.place('jog-block',{loop:[[46,1.6],[82,1.6],[82,11.8],[46,11.8]],stay:0,closed:true});
    // Почта: двери вдоль улицы, на каждой остановке — письмо в ящик.
    B.place('post-round',{loop:[[30,1.3,P],[37,1.3,P],[42.5,1.3,P],[48,1.3,P],[46,4.2],[46,11.8,0],[48,12.9,0],[56.6,12.6,0],[78,12.9,0],[82,11.8],[82,4.2],[82,1.3,P],[64,1.3,P],[54,1.3,P]],stay:5,closed:true});
    B.place('kiosk',{x:40.5,z:13.6,yaw:0});
    B.place('kiosk-break',{x:58.6,z:12.4,yaw:P/2});
    // Синельникове: стоянка у urban-west (машины там стоят всегда), аллея парка.
    B.place('home-mechanic',{x:106.5,z:17.4,indoor:true});
    B.place('garage-sin',{x:112,z:17.6,yaw:0});
    B.place('home-sin-sweeper',{x:131.5,z:51.8,indoor:true});
    B.place('sweep-park',{loop:line(133,166,53.5,4.5,-P/2),stay:9});
    // ---------- жители ----------
    // look: from — номер готового жителя (PersonLook.presets), остальное поверх него.
    B.role('street-sweeper',{name:'Петрович',show:true,uniform:'builder',
        look:{from:5,hairColor:'#c9c9c9',cloth:'#c46a1d',outfit:{suit:'male_worksuit01',shoes:'shoes01',tint:{}}},speed:1.15,
        lines:['Подметаю, чтобы улица была чистой!','Листики и фантики — в совок!','Чистый город — весёлый город.'],
        agenda:[[0,'home-sweeper','sleep'],[450,'sweep-main','sweep'],[680,'tea-square','drink',{label:'Пьёт чай'}],
            [705,'sweep-square','sweep'],[830,'sweep-south','sweep'],[990,'home-sweeper','rest']],
        via:{'sweep-main>tea-square':[[55,1.5],[55,-1.2]],'tea-square>sweep-square':[],'sweep-square>sweep-south':[[64,-0.6],[64,1.6],[64,11.8]],
            'sweep-south>home-sweeper':[[46,11.8],[46,1.5]]}});
    B.role('street-gardener',{name:'Галина',show:true,uniform:'farmer',
        look:{from:1,hairColor:'#8a5a3a',cloth:'#5f8f4a'},speed:1.2,
        lines:['Цветам нужна вода, как и нам.','Полью — и они вырастут большие!','Смотри, какие красивые вазоны.'],
        agenda:[[0,'home-gardener','sleep'],[480,'planters-square','water'],[700,'lunch-cafe','eat'],
            [745,'planters-south','water'],[960,'home-gardener','rest']],
        via:{'home-gardener>planters-square':[[75.5,1.4],[74.4,-1.5]],'planters-square>lunch-cafe':[[74.4,-4]],
            'lunch-cafe>planters-south':[[73.8,-1.3],[65.4,1.6],[65.4,11.8]],'planters-south>home-gardener':[[65.4,11.8],[65.4,1.6]]}});
    B.role('street-runner',{name:'Оля',show:true,run:2.8,
        look:{from:6,hairColor:'#1d1612',cloth:'#d23a5a'},
        lines:['Бегаю каждое утро — так весело!','Давай наперегонки!','Раз-два, раз-два!'],
        agenda:[[0,'home-runner','sleep'],[425,'jog-block','jog'],[520,'home-runner','rest'],[600,'read-square','read',{label:'Читает книжку'}],
            [900,'home-runner','rest'],[1065,'jog-block','jog'],[1160,'home-runner','rest']],
        via:{'home-runner>jog-block':[[50,11.8],[46,11.8]],'jog-block>home-runner':[[50,11.8]],
            'home-runner>read-square':[[50,11.8],[46,11.8],[46,1.6],[73.6,1.6]],'read-square>home-runner':[[73.6,1.6],[64,1.6],[64,11.8]]}});
    B.role('street-post',{name:'Люба',show:true,uniform:'driver',
        look:{from:4,cloth:'#2c5f9e'},speed:1.3,
        lines:['Несу письма и открытки.','Тебе тоже скоро придёт письмо!','Почта — это радость в каждом доме.'],
        agenda:[[0,'home-post','sleep'],[500,'post-round','deliver'],[800,'home-post','rest']]});
    B.role('street-kiosk',{name:'Тётя Валя',show:true,
        look:{from:1,hairColor:'#e0d8cc',cloth:'#7a3a5a'},speed:1.05,
        lines:['Свежие газеты и журналы!','Заходи, у меня есть раскраски.','Хорошего дня!'],
        agenda:[[0,'home-kiosk','sleep'],[465,'kiosk','sell'],[760,'kiosk-break','drink',{label:'Пьёт чай'}],[790,'kiosk','sell'],[1060,'home-kiosk','rest']],
        via:{'kiosk>kiosk-break':[[41,11.8],[57.5,11.8]],'kiosk-break>kiosk':[[57.5,11.8],[41,11.8]]}});
    B.role('sin-mechanic',{name:'Саша',show:true,uniform:'driver',car:true,
        look:{from:3,hairColor:'#2a1a12',cloth:'#33519d',outfit:{suit:'male_worksuit01',shoes:'shoes01',tint:{}}},
        lines:['Подкручу гайку — и машина поедет!','У мотора тоже бывает насморк.','Подай мне ключ, пожалуйста!'],
        agenda:[[0,'home-mechanic','sleep'],[470,'garage-sin','repair'],[720,'garage-sin','drink',{label:'Пьёт чай'}],[750,'garage-sin','repair'],[1050,'home-mechanic','rest']]});
    B.role('sin-sweeper',{name:'Маша',show:true,uniform:'builder',
        look:{from:0,hairColor:'#c08a3a',cloth:'#c46a1d'},speed:1.15,
        lines:['В парке должно быть чисто!','Помогаешь — значит, друг!'],
        agenda:[[0,'home-sin-sweeper','sleep'],[495,'sweep-park','sweep'],[1000,'home-sin-sweeper','rest']]});
})();
