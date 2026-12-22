// Касание мира (питомец, стежка, мебель…) открывает окно, когда палец отпустили.
// Сразу после этого телефон досылает click того же касания, и он попадал в новое окно:
// меню похода тут же закрывалось, а в окне питомца сама нажималась кнопка под пальцем.
// Такой «призрачный» click глотаем: окно ждёт нового касания. Мышь и клавиатура не задеты.
// Проверка: tests/ghost-tap.test.js.
function guardGhostTap(canvas,win=window,{now=()=>performance.now(),ms=600}={}){
    let until=0;
    canvas.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')until=now()+ms;});
    win.addEventListener('pointerdown',()=>{until=0;},true);    // новое касание — обычный click
    win.addEventListener('click',e=>{
        if(!e.detail||e.target===canvas||now()>=until)return;
        until=0;e.preventDefault();e.stopImmediatePropagation();
    },true);
}
if(typeof module!=='undefined')module.exports={guardGhostTap};
