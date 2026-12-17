// Гра українською. Код і далі пише російські рядки, а цей файл на льоту
// підміняє їх українськими зі словника ui/uk-dict.js: у тексті сторінки,
// підказках (title, placeholder, aria-label, alt), на малюнках canvas,
// у вікнах alert/confirm/prompt і в голосі підказок.
// Підключати першим скриптом сторінки, одразу після uk-dict.js.
(()=>{
    const D=globalThis.UK_DICT||{};
    const RU=/[А-Яа-яЁё]/;
    const isL=c=>!!c&&/[\p{L}\p{M}']/u.test(c);
    const norm=s=>s.replace(/\s+/g,' ').trim();
    // Усе, що вже українською, не чіпаємо: інакше «город» (укр.) став би «місто».
    const UK=new Set(Object.values(D));
    const ukWords=new Set();
    for(const v of UK)for(const w of v.split(/[^\p{L}'’]+/u))if(w)ukWords.add(w);
    // Частини речень: шукаємо від найдовшої. Слово, яке трапляється в українському
    // перекладі (ми, уже, дня, город…), замінюємо тільки коли весь рядок — це воно.
    const BY=new Map();
    for(const k of Object.keys(D)){
        if(/^[\p{L}'-]+$/u.test(k)&&ukWords.has(k))continue;
        if(!/[\p{L}]/u.test(k))continue;
        const c=k[0];if(!BY.has(c))BY.set(c,[]);BY.get(c).push(k);
    }
    for(const list of BY.values())list.sort((a,b)=>b.length-a.length);
    function pieces(s){
        let out='',i=0,changed=false;
        while(i<s.length){
            const c=s[i],list=BY.get(c);let hit=null;
            if(list&&!(isL(c)&&isL(s[i-1])))
                for(const k of list){
                    if(!s.startsWith(k,i))continue;
                    if(isL(k[k.length-1])&&isL(s[i+k.length]))continue;
                    hit=k;break;
                }
            if(hit){out+=D[hit];i+=hit.length;changed=true;}else{out+=c;i++;}
        }
        return changed?out:s;
    }
    const cache=new Map();
    function tr(s){
        if(typeof s!=='string'||!RU.test(s))return s;
        let r=cache.get(s);if(r!==undefined)return r;
        const n=norm(s);
        if(UK.has(n))r=s;
        else if(D[n]!==undefined){const m=s.match(/^\s*/)[0],e=s.match(/\s*$/)[0];r=m+D[n]+e;}
        else r=pieces(s);
        if(cache.size>8000)cache.clear();
        cache.set(s,r);return r;
    }
    globalThis.ukTr=tr;

    // ---------- сторінка ----------
    const ATTRS=['title','placeholder','aria-label','alt','data-tip','data-label'];
    const SKIP=new Set(['SCRIPT','STYLE','TEXTAREA','CODE']);
    const done=new WeakMap();
    function textNode(n){
        const v=n.nodeValue;if(!v||done.get(n)===v)return;
        const p=n.parentNode;if(p&&(SKIP.has(p.nodeName)||p.isContentEditable))return;
        const t=tr(v);done.set(n,t);if(t!==v)n.nodeValue=t;
    }
    function attrs(el){
        for(const a of ATTRS){const v=el.getAttribute?.(a);if(v&&RU.test(v)){const t=tr(v);if(t!==v)el.setAttribute(a,t);}}
        if(el.nodeName==='INPUT'&&/^(button|submit|reset)$/i.test(el.type)&&RU.test(el.value))el.value=tr(el.value);
    }
    function walk(root){
        if(root.nodeType===3){textNode(root);return;}
        if(root.nodeType!==1&&root.nodeType!==9&&root.nodeType!==11)return;
        if(SKIP.has(root.nodeName))return;
        if(root.nodeType===1)attrs(root);
        const it=document.createTreeWalker(root,5);let n;
        while((n=it.nextNode())){if(n.nodeType===3)textNode(n);else if(SKIP.has(n.nodeName))continue;else attrs(n);}
    }
    if(typeof document!=='undefined'&&typeof MutationObserver!=='undefined'){
    const mo=new MutationObserver(list=>{
        for(const m of list){
            if(m.type==='characterData')textNode(m.target);
            else if(m.type==='attributes')attrs(m.target);
            else for(const n of m.addedNodes)walk(n);
        }
    });
    function start(){if(!document.documentElement)return;walk(document.documentElement);mo.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATTRS});}
    start();
    const lang=()=>{document.documentElement.lang='uk';};lang();
    document.addEventListener('DOMContentLoaded',()=>{lang();walk(document.documentElement);});
    }

    // ---------- малюнки (вивіски, таблички, підписи в 3D) ----------
    for(const C of [globalThis.CanvasRenderingContext2D,globalThis.OffscreenCanvasRenderingContext2D]){
        if(!C)continue;const P=C.prototype;
        for(const f of ['fillText','strokeText','measureText']){
            const orig=P[f];if(!orig)continue;
            P[f]=function(text,...rest){return orig.call(this,tr(String(text)),...rest);};
        }
    }
    // ---------- вікна браузера ----------
    for(const f of ['alert','confirm','prompt']){
        const orig=globalThis[f];if(typeof orig!=='function')continue;
        globalThis[f]=function(msg,...rest){return orig.call(this,tr(msg),...rest.map(tr));};
    }
    // ---------- голос ----------
    const U=globalThis.SpeechSynthesisUtterance;
    if(U){
        const W=function(text){const u=new U(tr(text));u.lang='uk-UA';return u;};
        W.prototype=U.prototype;
        try{const d=Object.getOwnPropertyDescriptor(U.prototype,'text');
            if(d&&d.set)Object.defineProperty(U.prototype,'text',{...d,set(v){d.set.call(this,tr(v));}});}catch{}
        globalThis.SpeechSynthesisUtterance=W;
    }
    // Числа й дати — за українськими правилами.
    for(const [O,fs] of [[Number,['toLocaleString']],[Date,['toLocaleString','toLocaleDateString','toLocaleTimeString']]]){
        for(const f of fs){const orig=O.prototype[f];O.prototype[f]=function(loc,...rest){return orig.call(this,loc==='ru-RU'||loc==='ru'?'uk-UA':loc,...rest);};}
    }
})();
