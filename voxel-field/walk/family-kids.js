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

// Детское тело. Жители игры — взрослые, и уменьшенный взрослый выглядел взрослым:
// длинные ноги и руки, широкие плечи. Здесь кости укорачиваются так, как у детей:
// чем младше, тем короче ноги и руки, меньше корпус, крупнее голова.
// Масштаб у каждой кости одинаковый по всем осям: наклон ноги или руки ничего не перекашивает.
const KID_BODY={
    baby:{leg:.66,arm:.84,shoulder:.9,torso:.88,hip:.84,neck:.8,foot:1.08,head:1.6},
    toddler:{leg:.7,arm:.88,shoulder:.9,torso:.88,hip:.84,neck:.8,foot:1.08,head:1.5},
    child:{leg:.82,arm:.93,shoulder:.9,torso:.9,hip:.85,neck:.82,foot:1.04,head:1.28},
    teen:{leg:.95,arm:.97,shoulder:.94,torso:.95,hip:.93,neck:.91,foot:1,head:1.08}
};
// Взрослой груди и мышц у детей нет, у кого бы из родителей ни было тело.
const KID_FLAT={baby:{bust:-1,muscle:-.6},toddler:{bust:-1,muscle:-.6},child:{bust:-1,muscle:-.6},teen:{bust:-.5,muscle:-.3}};
const kidShape=(look,stage)=>look?{...look,shape:{...look.shape,...(KID_FLAT[stage]||KID_FLAT.child)}}:look;
function kidProportions(actor,stage){
    const j=actor.joints,k=KID_BODY[stage]||KID_BODY.child;
    const set=(name,v)=>j[name]?.scale.setScalar(v);
    set('hips',k.hip);set('spine',k.torso/k.hip);
    set('neck',k.neck/k.torso);set('head',k.head/k.neck);
    for(const s of ['l','r']){
        set('thigh'+s,k.leg/k.hip);set('foot'+s,k.foot);
        set('shoulder'+s,k.shoulder/k.torso);set('upperarm'+s,k.arm/k.shoulder);
    }
    return k.head/k.neck;
}
// Детская фигура нужного роста: стойка, пропорции, ноги на полу. Меняется только модель
// внутри body, само body остаётся на месте. Возвращает масштаб головы.
function kidFigure(THREE,actor,height,stage){
    const model=actor.body.children[0],was={scale:model.scale.y,y:model.position.y};
    for(let i=0;i<4;i++)actor.play('idle',24,.033);
    const measure=()=>{
        // SkinnedMesh обновляет привязку к скелету только в updateMatrixWorld.
        actor.body.updateWorldMatrix(true,false);actor.body.updateMatrixWorld(true);
        return new THREE.Box3().setFromObject(actor.body,true);
    };
    const head=kidProportions(actor,stage),box=measure(),tall=box.max.y-box.min.y;
    if(tall>.05&&Number.isFinite(tall)){
        const s=height/tall,base=actor.body.getWorldPosition(new THREE.Vector3()).y;
        model.position.y=(model.position.y-(box.min.y-base))*s;model.scale.multiplyScalar(s);
    }
    actor.body.updateMatrixWorld(true);
    actor.kid={was};
    return head;
}
// Ноги у ребёнка короче, и сидя таз оказывается ниже: на сколько поднять его, чтобы он сидел на стуле, как раньше.
function kidSeat(actor){
    if(!actor.kid)return 0;
    for(let i=0;i<12;i++)actor.play('sit',24,.1);
    const model=actor.body.children[0],{was}=actor.kid,y=actor.joints.hips.position.y;
    return was.scale*y+was.y-(model.scale.y*y+model.position.y);
}
