'use strict';
// Ввод водителя (26.12.2026): клавиши, палец и геймпад → плавный руль и педали с силой нажатия.
// Физика (car-physics.js) получает уже готовые доли: steer −1…1, gas и brake 0…1.
// Скорость руля, зависящая от скорости машины и лёгкие касания клавиш, — приём из Advanced Gamepad Assist,
// https://github.com/adam10603/AC-Advanced-Gamepad-Assist, MIT © 2023 Adam D. (vendor/LICENSE-gamepad-assist.txt)
//   kind: 'keys' — стрелка только «да/нет», поэтому руль крутится сам и на скорости медленнее;
//         'touch' — палец задаёт угол, сглаживаем лишь рывок; 'pad' — стик геймпада, почти без задержки.
const carInputRates={
    keys:{turn:5,back:5.5,fast:.62},    // turn — оборотов руля «от центра до упора» в секунду, back — возврат, fast — доля на 70 км/ч
    touch:{turn:6.5,back:7.5,fast:.75},
    pad:{turn:9,back:9,fast:.8}};
function createCarInput(){
    let steer=0,hold=0,gas=0,brake=0;
    function update(dt,{turn=0,gas:g=0,back=0,kind='keys'},car={}){
        const R=carInputRates[kind]||carInputRates.keys,fast=Math.min(1,Math.max(0,Math.abs(car.v||0)-5)/14.5);
        turn=Math.max(-1,Math.min(1,turn));
        const home=!turn||turn*steer<0||Math.abs(turn)<Math.abs(steer);
        // Клавиша: первые мгновения руль трогается мягко, поэтому короткое касание — маленькая поправка.
        hold=turn&&!home?hold+dt:0;
        const ease=kind==='keys'?Math.min(1,.6+hold*4):1;
        const rate=(home?R.back:R.turn*ease)*(1-(1-R.fast)*fast*(home?.4:1));
        steer+=Math.max(-rate*dt,Math.min(rate*dt,turn-steer));
        // Нога давит на педаль не мгновенно, но отпускает сразу.
        gas=g<gas?g:Math.min(g,gas+dt*7);
        brake=back<brake?back:Math.min(back,brake+dt*6);
        return {steer,gas,brake};
    }
    return {update,reset(){steer=hold=gas=brake=0;}};
}
// Геймпад со стандартной раскладкой: левый стик — руль, RT — газ, LT — тормоз и назад, A — ручник, Y — вид.
function readCarPad(list){
    for(const p of list||[]){
        if(!p?.connected||p.mapping!=='standard')continue;
        const x=p.axes[0]||0,b=i=>p.buttons[i]?.value??0,dead=.1;
        const turn=Math.abs(x)<dead?0:Math.sign(x)*((Math.abs(x)-dead)/(1-dead))**1.35;
        const press=i=>b(i)<.04?0:Math.min(1,b(i)*1.05);
        return {pad:p,turn,gas:press(7),back:press(6),hand:b(0)>.5,view:b(3)>.5,used:!!(turn||press(7)||press(6)||b(0)>.5||b(3)>.5)};
    }
    return null;
}
// Дрожь в руках, когда шины скользят или машина ударилась: геймпад — плавно, телефон (Android) — короткими толчками.
function createCarRumble(){
    let clock=0;
    return (dt,car,pad)=>{
        clock-=dt;
        if(clock>0||!car)return;
        const skid=Math.min(1,Math.max(0,(car.skid||0)-.25)*1.3),rough=(car.offroad||car.soft>.3)&&Math.abs(car.v)>3?.18:0;
        clock=.14;
        if(pad?.vibrationActuator&&(skid||rough))
            pad.vibrationActuator.playEffect?.('dual-rumble',{duration:160,strongMagnitude:rough+skid*.25,weakMagnitude:skid*.8}).catch(()=>{});
        else if(!pad&&skid>.45){clock=.3;try{navigator.vibrate?.(12);}catch{}}
    };
}
Object.assign(globalThis,{createCarInput,readCarPad,createCarRumble});
if(typeof module!=='undefined')module.exports={createCarInput,readCarPad,createCarRumble};
