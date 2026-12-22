// Касание мира (питомец, стежка, мебель…) открывает окно, когда палец отпустили.
// Сразу после этого телефон досылает click того же касания, и он попадал в новое окно:
// меню похода тут же закрывалось, а в окне питомца сама нажималась кнопка под пальцем.
// Такой «призрачный» click глотаем: окно ждёт нового касания. Без предела по времени:
// на подвисшем планшете click приходит и через секунду. Защиту снимает следующее нажатие
// (pointerdown); мышь и клавиатура (click без касания, detail 0) не задеты.
// Проверка: tests/ghost-tap.test.js.
function guardGhostTap(canvas,win=window){
    let armed=false;
    canvas.addEventListener('pointerup',e=>{armed=e.pointerType!=='mouse';});
    win.addEventListener('pointerdown',()=>{armed=false;},true);    // новое касание — обычный click
    win.addEventListener('click',e=>{
        if(!armed||!e.detail)return;
        armed=false;
        if(e.target===canvas)return;
        e.preventDefault();e.stopImmediatePropagation();
    },true);
}
if(typeof module!=='undefined')module.exports={guardGhostTap};
