'use strict';
async function editResidentFace(id,name){
    const face=ResidentFace.read(id);
    const tabs=['Брови','Глаза','Нос','Рот','Уши','Волосы','Головные уборы','Очки','Одежда','Брюки','Сумки'];
    const names=[
        ['Густые','Прямые','Мягкая дуга','Тёмные','С изломом','Светлые','Каштановые','Рыжие'],
        ['Карие','Ореховые','Голубые','Зелёные','Янтарные','Серые','Тёмно-карие','Оливковые'],
        ['Классический','Узкий','Округлый','Широкий','Короткий','Прямой','Выразительный','Тонкий'],
        ['Мягкий контур','Тонкие','Полные','Коралловые','Розовые','Тёмные','Объёмные','С чётким контуром']
    ];
    names[2].push(...['Мягкий кончик','Тонкая спинка','Приподнятый','Сглаженный','Широкая спинка','Узкий кончик','Длинная спинка','Округлые крылья','Широкий кончик','Выступающий','Плавная спинка','Мягкие крылья','Широкое основание','Низкая спинка','Полные крылья','Изогнутая спинка','Широкая переносица','Компактная спинка']);
    names.push(...['ears','hair','hat','glasses','outfit','bottom','bag'].map(key=>ResidentWardrobe.labels[key]));
    const dialog=document.createElement('dialog');dialog.className='face-editor';
    dialog.setAttribute('aria-labelledby','face-title');
    dialog.innerHTML='<header><h2 id="face-title"></h2><button type="button" class="face-close" aria-label="Закрыть">×</button></header><div class="face-view"><div class="face-stage" tabindex="0" role="group" aria-label="Ракурс лица. Проведи по лицу или используй клавиши со стрелками."><p role="status">Загружаем лицо…</p></div><i class="item-angle" aria-hidden="true" hidden></i></div><p class="face-gesture">Проведи по лицу, чтобы повернуть</p><nav class="feature-grid" aria-label="Выбери черту лица или аксессуар"></nav><section class="feature-detail" hidden><div class="feature-bar"><button type="button" class="feature-back" aria-label="Назад к выбору черты">‹ Назад</button><h3></h3><button class="face-reset">Сбросить</button></div><div class="face-options" role="group"></div></section><footer><button class="face-save">Готово</button></footer>';
    const find=s=>dialog.querySelector(s);
    find('h2').textContent='Внешность · '+name;
    const stage=find('.face-stage'),status=find('[role="status"]');
    let category=-1,renderer,portraitScene,model,shape,sheet,camera,target;
    const apply=find('.face-save');apply.disabled=true;
    let yaw=0,pitch=0,drag=null;
    function render(){
        if(!target)return;
        const key=ResidentFace.keys[category],bodyView=Object.hasOwn(ResidentClothing.items,key);
        const height=bodyView?target.y*.61:face.hat===14?.233:face.hat>=0||face.hair>=0?.180:.151;
        camera.top=height;camera.bottom=-height;camera.left=-height*288/304;camera.right=-camera.left;
        camera.updateProjectionMatrix();
        const center=target.clone();
        if(bodyView){center.y=target.y*.55;center.z=0;}
        const radius=bodyView?1.6:.5;
        camera.position.copy(center).add(new THREE.Vector3(Math.sin(yaw)*Math.cos(pitch)*radius,Math.sin(pitch)*radius,Math.cos(yaw)*Math.cos(pitch)*radius));
        camera.lookAt(center);renderer.render(portraitScene,camera);
        const view=find('.item-angle');
        const garment=ResidentClothing.items[key]?.[face[key]];
        view.style.backgroundImage='';view.style.backgroundSize='';
        if(garment){
            const angle=Math.acos(Math.cos(yaw)),bag=key==='bag';
            const column=bag&&pitch>.32?4:angle<.34?0:angle<1.13?1:angle<2.35?2:3;
            view.hidden=false;view.style.backgroundImage='url(../ui/wardrobe/clothes/'+garment+'-views.webp)';
            view.style.backgroundSize=(bag?500:400)+'% 100%';view.style.backgroundPosition=column*100/(bag?4:3)+'% 0';
            view.style.transform=yaw<0&&(column===1||column===2)?'scaleX(-1)':'none';return;
        }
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
            const images=await ResidentWardrobe.assets(face,id);
            if(ticket!==pending||!dialog.open)return;
            shape.apply(face,sheet,images);
            render();apply.disabled=false;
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
            preview(icon,key,i,category);
            b.append(icon);b.onclick=()=>{
                face[key]=i;
                if(key==='outfit'&&ResidentClothing.full(i))face.bottom=-1;
                if(key==='bottom'&&ResidentClothing.full(face.outfit))face.outfit=-1;
                if(key==='hat'&&ResidentClothing.hood(face.outfit))face.outfit=-1;
                if(key==='outfit'&&ResidentClothing.hood(i))face.hat=-1;
                drawOptions();box.children[i].focus();update();};box.append(b);
        }
        find('.face-reset').disabled=face[key]===-1;
        find('.face-reset').textContent=['hat','glasses','outfit','bottom','bag'].includes(key)?'Снять':'Сбросить';
    }
    function preview(icon,key,index,tab){
        const garment=ResidentClothing.items[key]?.[index];
        if(garment){
            icon.style.backgroundImage='url(../ui/wardrobe/clothes/'+garment+'-views.webp)';
            icon.style.backgroundSize=(key==='bag'?500:400)+'% 100%';
            icon.style.backgroundPosition='0 0';icon.style.aspectRatio='128/144';icon.style.maxHeight='62px';return;
        }
        const grids={ears:[5,3],hair:[6,6],hat:[6,4],glasses:[6,3],lips:[4,2]};
        if(key==='nose'&&index>=8)grids.nose=[6,3];
        let col=index,row=tab,cols=8,rows=4;
        if(grids[key]){
            [cols,rows]=grids[key];
            const cell=key==='nose'?index-8:index;
            col=cell%cols;row=Math.floor(cell/cols);
            icon.style.backgroundImage='url(../ui/wardrobe/'+(key==='lips'?'lip-shapes':key)+'.webp)';
            icon.style.aspectRatio=key==='lips'?'120/72':'120/92';
        }
        icon.style.backgroundSize=cols*100+'% '+rows*100+'%';
        icon.style.backgroundPosition=col*100/(cols-1)+'% '+row*100/(rows-1)+'%';
    }
    const grid=find('.feature-grid'),detail=find('.feature-detail');
    function selectCategory(i){
        category=i;grid.hidden=true;detail.hidden=false;
        find('.face-gesture').textContent=Object.hasOwn(ResidentClothing.items,ResidentFace.keys[i])?'Проведи по персонажу, чтобы повернуть':'Проведи по лицу, чтобы повернуть';
        find('.feature-bar h3').textContent=tabs[i];drawOptions();
        find('.face-options').scrollTop=0;find('.feature-back').focus();render();
    }
    function categories(){
        find('.face-gesture').textContent='Проведи по лицу, чтобы повернуть';
        const last=category;category=-1;detail.hidden=true;grid.hidden=false;
        grid.replaceChildren();
        for(const [i,label] of tabs.entries()){
            const key=ResidentFace.keys[i],b=document.createElement('button');
            b.type='button';b.setAttribute('aria-label',label);
            const icon=document.createElement('i'),caption=document.createElement('span');
            icon.setAttribute('aria-hidden','true');caption.textContent=label;
            preview(icon,key,face[key]>=0?face[key]:0,i);b.append(icon,caption);
            b.onclick=()=>selectCategory(i);grid.append(b);
        }
        if(last>=0)grid.children[last].focus();render();
    }
    find('.feature-back').onclick=categories;
    find('.face-reset').onclick=()=>{face[ResidentFace.keys[category]]=-1;drawOptions();update();};
    categories();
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
    dialog.addEventListener('cancel',e=>{if(category>=0){e.preventDefault();categories();}});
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
        category=-1;yaw=pitch=0;render();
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
        enableLegacySkinning(THREE,renderer);
        renderer.setPixelRatio(Math.min(limitedGraphicsDevice()?1.5:2,window.devicePixelRatio||1));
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
        refineResident(model);
        shape=ResidentFace.prepare(model,id);if(!shape)throw Error('Нет модели лица');
        residentEyes(model);
        target=shape.focus();target.y-=.018;target.z-=.075;
        camera=new THREE.OrthographicCamera(-.143,.143,.151,-.151,.01,4);
        stage.replaceChildren(renderer.domElement);await update();
    }catch{
        if(dialog.open)status.textContent='Для просмотра лица нужен WebGL. Закрой редактор, чтобы продолжить игру.';
    }
    return result;
}
