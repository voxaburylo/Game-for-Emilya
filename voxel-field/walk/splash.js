// Заставка при загрузке: полоска ползёт сама и прыгает вперёд на этапах загрузки
// (walk.js зовёт splash.step). Когда экран загрузки (#status) прячется — заставка тает.
(function(){
    var root=document.getElementById('splash');
    if(!root)return;
    var fill=root.querySelector('.bar b'),shown=.04,target=.12,done=false;
    window.splash={step:function(t){if(t>target)target=t;}};
    function tick(){
        if(done)return;
        // Пока открыт выбор героя, полоска стоит (её и не видно).
        if(!document.querySelector('dialog[open]')){
            shown+=(target-shown)*.04;
            if(shown<.97)shown+=.0003; // медленно ползёт даже между этапами
            fill.style.transform='scaleX('+Math.min(shown,.97)+')';
        }
        requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    function finish(){
        if(done)return;done=true;
        fill.style.transition='transform .3s ease-out';fill.style.transform='scaleX(1)';
        setTimeout(function(){
            root.classList.add('gone');
            setTimeout(function(){root.remove();},800); // картинки больше не держим в памяти
        },300);
    }
    function watch(){
        var status=document.getElementById('status');
        if(!status)return;
        if(status.hidden)return finish();
        new MutationObserver(function(){if(status.hidden)finish();}).observe(status,{attributes:true,attributeFilter:['hidden']});
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',watch);else watch();
})();
