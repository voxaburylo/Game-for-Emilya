'use strict';
async function editResidentFace(id,name){
    const face=ResidentFace.read(id);
    const tabs=['Брови','Глаза','Нос','Губы'];
    const names=[
        ['Густые','Прямые','Мягкая дуга','Тёмные','С изломом','Светлые','Каштановые','Рыжие'],
        ['Карие','Ореховые','Голубые','Зелёные','Янтарные','Серые','Тёмно-карие','Оливковые'],
        ['Классический','Узкий','Округлый','Широкий','Короткий','Прямой','Выразительный','Тонкий'],
        ['Мягкий контур','Широкие','Полные','Коралловые','Розовые','Выразительные','Объёмные','С улыбкой']
    ];
    const dialog=document.createElement('dialog');dialog.className='face-editor';
    dialog.setAttribute('aria-labelledby','face-title');
    dialog.innerHTML='<header><h2 id="face-title"></h2><button type="button" class="face-close" aria-label="Закрыть">×</button></header><div class="face-stage" tabindex="0" role="group" aria-label="Ракурс лица. Проведи по лицу или используй клавиши со стрелками."><p role="status">Загружаем лицо…</p></div><p class="face-gesture">Проведи по лицу, чтобы повернуть</p><div class="face-tabs" role="group" aria-label="Черты лица"></div><div class="face-options" role="group"></div><footer><button class="face-reset">Исходная черта</button><button class="face-save">Готово</button></footer>';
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
    }
    function update(){
        shape?.apply(face,sheet);render();
    }
    function drawOptions(){
        const key=ResidentFace.keys[category],box=find('.face-options');
        box.replaceChildren();box.setAttribute('aria-label',tabs[category]);
        for(const [i,label] of names[category].entries()){
            const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);
            b.setAttribute('aria-pressed',String(face[key]===i));const icon=document.createElement('i');
            icon.style.backgroundPosition=(i*100/7)+'% '+(category*100/3)+'%';
            b.append(icon);b.onclick=()=>{face[key]=i;drawOptions();box.children[i].focus();update();};box.append(b);
        }
        [...find('.face-tabs').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===category)));
        find('.face-reset').disabled=face[key]===-1;
    }
    for(const [i,label] of tabs.entries()){
        const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>{category=i;drawOptions();};find('.face-tabs').append(b);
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
        stage.replaceChildren(renderer.domElement);apply.disabled=false;update();
    }catch{
        if(dialog.open)status.textContent='Для просмотра лица нужен WebGL. Закрой редактор, чтобы продолжить игру.';
    }
    return result;
}
