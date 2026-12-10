'use strict';
async function editResidentFace(id,name){
    const face=ResidentFace.read(id);
    const tabs=['Брови','Глаза','Нос','Губы','Мимика','Уши','Волосы','Головные уборы','Очки'];
    const names=[
        ['Густые','Прямые','Мягкая дуга','Тёмные','С изломом','Светлые','Каштановые','Рыжие'],
        ['Карие','Ореховые','Голубые','Зелёные','Янтарные','Серые','Тёмно-карие','Оливковые'],
        ['Классический','Узкий','Округлый','Широкий','Короткий','Прямой','Выразительный','Тонкий'],
        ['Мягкий контур','Широкие','Полные','Коралловые','Розовые','Выразительные','Объёмные','С улыбкой']
    ];
    names[2].push(...['Мягкий кончик','Тонкая спинка','Приподнятый','Сглаженный','Широкая спинка','Узкий кончик','Длинная спинка','Округлые крылья','Широкий кончик','Выступающий','Плавная спинка','Мягкие крылья','Широкое основание','Низкая спинка','Полные крылья','Изогнутая спинка','Широкая переносица','Компактная спинка']);
    names[3].push(...['Естественные','Лёгкая улыбка','Широкая улыбка','Асимметричная улыбка','Бархатные','Приоткрытые','Открытый рот','Опущенные уголки','Коралловая улыбка','Зубы в улыбке','Округлый контур','Боковая улыбка','Сомкнутые','Приоткрытая улыбка','Изогнутые','Мягкая улыбка','Тёмный контур','Нежная улыбка']);
    names.push(['Спокойствие','Разговор','Радость','Удивление','Возглас','Вдох','Полуулыбка','Улыбка','Смех','Восторг','Усмешка','Раздумье','Оживление','Приветствие','Ответ','Поцелуй','Восклицание','Широкая улыбка','Шёпот','Кривая улыбка','Нерешительность','Серьёзность','Печаль','Испуг','Напряжение','Покой','Изумление','Довольство'],
        ...['ears','hair','hat','glasses'].map(key=>ResidentWardrobe.labels[key]));
    const dialog=document.createElement('dialog');dialog.className='face-editor';
    dialog.setAttribute('aria-labelledby','face-title');
    dialog.innerHTML='<header><h2 id="face-title"></h2><button type="button" class="face-close" aria-label="Закрыть">×</button></header><div class="face-view"><div class="face-stage" tabindex="0" role="group" aria-label="Ракурс лица. Проведи по лицу или используй клавиши со стрелками."><p role="status">Загружаем лицо…</p></div><i class="item-angle" aria-hidden="true" hidden></i></div><p class="face-gesture">Проведи по лицу, чтобы повернуть</p><select class="face-category" aria-label="Раздел внешности"></select><div class="face-tabs" role="group" aria-label="Черты лица"></div><div class="face-options" role="group"></div><footer><button class="face-reset">Исходная черта</button><button class="face-save">Готово</button></footer>';
    const find=s=>dialog.querySelector(s);
    find('h2').textContent='Внешность · '+name;
    const stage=find('.face-stage'),status=find('[role="status"]');
    let category=0,renderer,portraitScene,model,shape,sheet,camera,target;
    const apply=find('.face-save');apply.disabled=true;
    let yaw=0,pitch=0,drag=null;
    function render(){
        if(!target)return;
        camera.position.copy(target).add(new THREE.Vector3(Math.sin(yaw)*Math.cos(pitch)*.5,Math.sin(pitch)*.5,Math.cos(yaw)*Math.cos(pitch)*.5));
        camera.lookAt(target);renderer.render(portraitScene,camera);
        const key=ResidentFace.keys[category],view=find('.item-angle');
        const row=key==='hat'?({0:0,1:1,18:2,19:3,20:4,21:5})[face.hat]:key==='glasses'?({12:6,13:7})[face.glasses]:undefined;
        view.hidden=row===undefined;
        if(!view.hidden){
            const angle=Math.acos(Math.cos(yaw));
            const col=pitch>.32?4:angle<.34?0:angle<1.13?1:angle<2.35?2:3;
            view.style.backgroundPosition=(col*25)+'% '+row*100/7+'%';
            view.style.transform=yaw<0&&(col===1||col===2)?'scaleX(-1)':'none';
        }
    }
    let pending=0;
    async function update(){
        if(!shape)return;
        const ticket=++pending;
        apply.disabled=true;
        try{
            const images=await ResidentWardrobe.assets(face);
            if(ticket!==pending||!dialog.open)return;
            shape.apply(face,sheet,images);
            const height=face.hat===14?.233:face.hat>=0||face.hair>=0?.180:.151;
            camera.top=height;camera.bottom=-height;camera.left=-height*288/304;camera.right=-camera.left;
            camera.updateProjectionMatrix();render();apply.disabled=false;
        }catch{
            if(ticket===pending)find('.face-gesture').textContent='Не удалось загрузить вариант. Выбери его ещё раз.';
        }
    }
    function drawOptions(){
        const key=ResidentFace.keys[category],box=find('.face-options');
        box.replaceChildren();box.setAttribute('aria-label',tabs[category]);
        for(const [i,label] of names[category].entries()){
            const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);
            b.setAttribute('aria-pressed',String(face[key]===i));const icon=document.createElement('i');
            const extra=category>=4||((category===2||category===3)&&i>=8);
            if(extra){
                const cols={expression:7,ears:5,hair:6,hat:6,glasses:6,nose:6,lips:6}[key];
                const offset=category===2||category===3?8:0,index=i-offset;
                const rows=Math.ceil((names[category].length-offset)/cols);
                icon.style.backgroundImage='url(../ui/wardrobe/'+key+'.webp)';
                icon.style.backgroundSize=(cols*100)+'% '+(rows*100)+'%';
                icon.style.backgroundPosition=(index%cols)*100/(cols-1)+'% '+Math.floor(index/cols)*100/(rows-1)+'%';
                icon.style.aspectRatio='120/92';
            }else icon.style.backgroundPosition=(i*100/7)+'% '+(category*100/3)+'%';
            b.append(icon);b.onclick=()=>{face[key]=i;drawOptions();box.children[i].focus();update();};box.append(b);
        }
        [...find('.face-tabs').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===category)));
        find('.face-reset').disabled=face[key]===-1;
        find('.face-reset').textContent=key==='hat'?'Снять убор':key==='glasses'?'Снять очки':key==='expression'?'Сбросить мимику':'Исходный вариант';
    }
    const categorySelect=find('.face-category');
    function selectCategory(i){
        category=i;categorySelect.value=String(i);drawOptions();
        find('.face-options').scrollTop=0;render();
    }
    categorySelect.onchange=()=>selectCategory(Number(categorySelect.value));
    for(const [i,label] of tabs.entries()){
        const option=document.createElement('option');option.value=String(i);option.textContent=label;categorySelect.append(option);
        const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>selectCategory(i);find('.face-tabs').append(b);
    }
    find('.face-reset').onclick=()=>{face[ResidentFace.keys[category]]=-1;drawOptions();update();};
    drawOptions();
    function orbit(dx,dy){
        yaw=(yaw-dx*.012)%(Math.PI*2);
        pitch=Math.max(-.44,Math.min(.44,pitch+dy*.009));
        render();
    }
    stage.onpointerdown=e=>{
        if(!target||drag||e.button!==0)return;
        drag={id:e.pointerId,x:e.clientX,y:e.clientY};stage.setPointerCapture(e.pointerId);
    };
    stage.onpointermove=e=>{
        if(drag?.id!==e.pointerId)return;
        orbit(e.clientX-drag.x,e.clientY-drag.y);drag.x=e.clientX;drag.y=e.clientY;
    };
    stage.onlostpointercapture=stage.onpointerup=stage.onpointercancel=e=>{if(drag?.id===e.pointerId)drag=null;};
    stage.onkeydown=e=>{
        const steps={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-9],ArrowDown:[0,9]};
        if(e.key==='Home'){e.preventDefault();yaw=pitch=0;render();}
        else if(Object.hasOwn(steps,e.key)){e.preventDefault();orbit(...steps[e.key]);}
    };
    find('.face-close').onclick=()=>dialog.close();
    document.body.append(dialog);dialog.showModal();
    const result=new Promise(resolve=>dialog.addEventListener('close',()=>{
        target=null;shape?.dispose();disposeModel(model);
        renderer?.dispose();renderer?.forceContextLoss();dialog.remove();
        resolve(dialog.returnValue==='save');
    },{once:true}));
    function disposeModel(root){
        const assets=new Set();
        root?.traverse(n=>{if(n.isMesh){assets.add(n.geometry);assets.add(n.material);if(n.material.map)assets.add(n.material.map);}});
        for(const a of assets)a.dispose();
    }
    apply.onclick=()=>{
        if(!shape)return;
        yaw=pitch=0;render();
        let portrait=null;
        try{
            const thumb=document.createElement('canvas');thumb.width=128;thumb.height=144;
            thumb.getContext('2d').drawImage(renderer.domElement,0,0,128,144);
            portrait=thumb.toDataURL('image/jpeg',.85);
        }catch{}
        ResidentFace.save(id,face,portrait);dialog.close('save');
    };
    try{
        renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
        renderer.setSize(288,304,false);
        const gltf=await new THREE.GLTFLoader().loadAsync('models/'+id+'.glb');model=gltf.scene;
        if(!dialog.open){disposeModel(model);return result;}
        sheet=await ResidentFace.artwork();
        if(!dialog.open)return result;
        portraitScene=new THREE.Scene();portraitScene.background=new THREE.Color(0xe8ddc8);
        portraitScene.add(model,new THREE.HemisphereLight(0xfff8e9,0xffe4ce,1.7));
        const light=new THREE.DirectionalLight(0xfff3e1,1.7);light.position.set(-1,2,2);portraitScene.add(light);
        const mixer=new THREE.AnimationMixer(model);
        const idle=gltf.animations.find(clip=>clip.name==='Idle');
        if(idle){mixer.clipAction(idle).play();mixer.update(.001);}
        shape=ResidentFace.prepare(model,id);if(!shape)throw Error('Нет модели лица');
        target=shape.focus();target.y-=.018;target.z-=.075;
        camera=new THREE.OrthographicCamera(-.143,.143,.151,-.151,.01,2);
        stage.replaceChildren(renderer.domElement);await update();
    }catch{
        if(dialog.open)status.textContent='Для просмотра лица нужен WebGL. Закрой редактор, чтобы продолжить игру.';
    }
    return result;
}
