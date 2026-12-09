'use strict';
const riverLevel = 4.38;

function surveyHeight(world, x, z) {
    const u = clamp(x - world.x + .5, 0, world.width - 1.001);
    const v = clamp(z - world.z + .5, 0, world.depth - 1.001);
    const i = Math.floor(u), j = Math.floor(v), k = j * world.width + i;
    const a = u - i, b = v - j, h = world.heights, stride = world.width;
    return .5 + .5 * ((1-b)*((1-a)*h[k]+a*h[k+1]) + b*((1-a)*h[k+stride]+a*h[k+stride+1]));
}

// Each renderer supplies the same resident position and its tap-to-walk command.
function fishingTrip(world, position, walkTo) {
    const button=document.querySelector('#fish'), label=document.querySelector('#catch');
    let phase='ready', cast=null, bank=null, bite=0, missed=0, fish=0;
    try { fish=Math.max(0,parseInt(localStorage.getItem('riverside.walk.catch'),10)||0); } catch {}
    function show(text){label.textContent=text;label.hidden=!text;}
    function reset(){
        phase='ready'; cast=bank=null;
        button.textContent='Рыбалка';show(fish?'Улов · '+fish:'');
    }
    function spot(){
        const p=position();
        let nearest=null, best=Infinity;
        for(let j=3;j<world.depth-3;j++) for(let i=3;i<world.width-3;i++){
            const x=world.x+i,z=world.z+j, y=surveyHeight(world,x,z);
            if(y<riverLevel+.06 || y>riverLevel+.95)continue;
            const distance=(x-p.x)**2+(z-p.z)**2;
            if(distance>=best)continue;
            for(const [dx,dz] of [[2.7,0],[-2.7,0],[0,2.7],[0,-2.7]]){
                if(surveyHeight(world,x+dx,z+dz)>riverLevel-.25)continue;
                nearest={x,z,float:{x:x+dx,z:z+dz}};best=distance;break;
            }
        }
        return nearest;
    }
    function start(now){
        const p=position(); cast={...bank.float,origin:{x:p.x,z:p.z},time:now};
        walkTo(null);phase='waiting';bite=now+2.5+Math.random()*3;missed=bite+3;
        button.textContent='Смотать';show('Следи за поплавком');
    }
    button.onclick=()=>{
        const now=performance.now()/1000;
        if(phase==='approach'){walkTo(null);reset();return;}
        if(phase==='waiting'||phase==='bite'){
            const caught=now>=bite&&now<=missed;
            reset();
            if(caught){
                fish++;try{localStorage.setItem('riverside.walk.catch',String(fish));}catch{}
                show((Math.random()<.65?'Пойман окунь':'Поймана форель')+' · Улов '+fish);
            }else show('Рыба ушла. Можно забросить ещё раз.');
            return;
        }
        bank=spot();
        if(!bank){show('Здесь нет места для заброса.');return;}
        const p=position();
        if(Math.hypot(bank.x-p.x,bank.z-p.z)<1.2){start(now);return;}
        walkTo(bank);phase='approach';button.textContent='Отмена';show('Идём к месту ловли');
    };
    function update(now){
        const p=position();
        if(phase==='approach'&&Math.hypot(bank.x-p.x,bank.z-p.z)<.4)start(now);
        if(!cast)return;
        if(Math.hypot(p.x-cast.origin.x,p.z-cast.origin.z)>1){reset();return;}
        if(now>missed){reset();show('Рыба ушла. Попробуй ещё.');return;}
        if(now>=bite&&phase==='waiting'){phase='bite';button.textContent='Подсечь!';show('Клюёт!');}
    }
    reset();button.hidden=false;
    return {reset,update,interrupt(){if(phase!=='ready')reset();},get cast(){return cast;},get biting(){return phase==='bite';}};
}
