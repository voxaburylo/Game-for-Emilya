'use strict';
// Имена с картинкой (ребёнок, который не читает, выбирает имя по картинке)
// и дети, которые ждут семью в «Детском доме». Их портреты сняты с жителей
// самой игры: icons/kids/<id>.webp, картинки имён: icons/pics (Fluent Emoji, MIT).
const KID_NAMES={
    f:[['Роза','rose'],['Зоряна','star'],['Сніжана','snowflake'],['Лілія','tulip'],['Злата','crown'],['Соня','sun']],
    m:[['Лев','lion'],['Мишко','bear'],['Вовчик','wolf'],['Богдан','gift'],['Ясен','leaf'],['Марко','wave']]
};
// Детское лицо: круглее, щёки больше, нос меньше, глаза крупнее. Без этого у ребёнка
// было лицо взрослого жителя, только маленькое.
const KID_FACE={face_fat:.45,face_long:-.45,cheeks:.5,cheekbones:-.3,jaw:-.5,nose_size:-.4,nose_tip:.4,eyes_size:.7,mouth_corners:.4,mouth_width:-.2};
const FAMILY_KIDS=(()=>{
    const wear=(top,tint,bottom,shoes)=>({top,bottom,shoes,tint:{[top]:tint}});
    const girl=(top,tint,bottom='punkduck_female_tight_jeans')=>wear(top,tint,bottom,'punkduck_tennis_shoes');
    const boy=(top,tint,bottom='punkduck_male_classic_jeans')=>wear(top,tint,bottom,'punkduck_comfortable_sneakers');
    const knit1='mindfront_knitted_sweater_01',fisher='toigo_fisherman_sweater',polo='namuhekam_male_polo_shirt';
    return [
        {id:'mila',name:'Міла',sex:'f',stage:'child',trait:'musical',base:'lina',skin:'#f1d3bf',hairColor:'#d8bd84',hairStyle:6,outfit:girl(knit1,'#e7a9b6')},
        {id:'danylko',name:'Данилко',sex:'m',stage:'child',trait:'active',base:'mark',skin:null,hairColor:'#4a3020',hairStyle:1,outfit:boy(polo,'#9fc3e6')},
        {id:'zlatka',name:'Златка',sex:'f',stage:'child',trait:'nature',base:'resident',skin:'#d7a785',hairColor:'#8c3b1e',hairStyle:19,outfit:girl(knit1,'#a8d5a2','elvs_jeans_straight_leg')},
        {id:'orest',name:'Орест',sex:'m',stage:'child',trait:'smart',base:'ilya',skin:'#f1d3bf',hairColor:'#b08850',hairStyle:18,outfit:boy(fisher,'#f2d27a','cortu_cargo_pants')},
        {id:'polinka',name:'Полінка',sex:'f',stage:'toddler',trait:'cheerful',base:'resident',skin:'#f1d3bf',hairColor:'#7a5432',hairStyle:13,outfit:girl(knit1,'#f2d27a')},
        {id:'tymko',name:'Тимко',sex:'m',stage:'toddler',trait:'curious',base:'mark',skin:null,hairColor:'#2b1d14',hairStyle:0,outfit:boy(polo,'#a8d5a2')},
        {id:'aminka',name:'Амінка',sex:'f',stage:'toddler',trait:'creative',base:'lina',skin:'#8d5a3b',hairColor:'#2b1d14',hairStyle:16,outfit:girl(fisher,'#f0a774')},
        {id:'zahar',name:'Захарко',sex:'m',stage:'toddler',trait:'calm',base:'ilya',skin:'#b98563',hairColor:'#2b1d14',hairStyle:3,outfit:boy(polo,'#c9b4e3')},
    ];
})();
