'use strict';
// Подработка без инструментов: на доске объявлений в городе можно взять «Разнести письма».
// Игрок обходит двери всех зданий города, а за последнее письмо сразу получает монеты.
// Так даже с пустым кошельком всегда можно заработать на лопату, удочку или топор.
const oddJobPay=globalThis.GameBalance?.jobs?.letters??40;

function createOddJobs(city,earth,{message,react,trail=null}){
    const storage='riverside.walk.oddjobs.v1';
    const doors=city.doors||[];
    let job=null;
    try{job=JSON.parse(localStorage.getItem(storage)||'null');}catch{}
    if(!job||!Array.isArray(job.left)||job.left.some(i=>!doors[i]))job=null;
    function save(){try{localStorage.setItem(storage,JSON.stringify(job));}catch{}}

    // Светлое кольцо на земле у двери, куда нести следующее письмо.
    const ring=new THREE.Mesh(new THREE.RingGeometry(.55,.72,40),
        new THREE.MeshBasicMaterial({color:0xffe08a,side:THREE.DoubleSide,transparent:true,opacity:.85,depthWrite:false}));
    ring.geometry.rotateX(-Math.PI/2);ring.renderOrder=3;ring.visible=false;
    // И жёлтая стрелка над ним, чтобы дверь было видно издалека.
    const arrow=new THREE.Mesh(new THREE.ConeGeometry(.28,.6,4),new THREE.MeshBasicMaterial({color:0xffd23f}));
    arrow.rotation.x=Math.PI;arrow.visible=false;
    // E2: со стрелками на земле (goal-trail.js) кольцо и значок рисует указатель, свои не нужны.
    if(!trail)city.root.parent?.add(ring,arrow);
    const groundY=typeof cityPlan!=='undefined'?cityPlan.level+.2:0;
    const spot=d=>({x:d.x+(d.ox??0)*1.6,z:d.z+(d.oz??d.s)*1.6});

    // Строка задания вверху доски объявлений.
    const row=document.createElement('div');row.className='cb-job';row.id='odd-job';
    row.innerHTML='<b>📮</b><span>Разнести письма<small></small></span><button type="button"></button>';
    const note=row.querySelector('small'),button=row.querySelector('button');
    button.style.cssText='margin-left:auto;border:0;border-radius:999px;padding:9px 14px;min-height:40px;background:#2f6f4f;color:#fff;font:700 14px system-ui';
    const body=city.board?.querySelector('.cb-body');
    if(body){
        const intro=body.querySelector('p');
        if(intro)intro.textContent='Выбери задание. Инструменты не понадобятся.';
        body.insertBefore(row,intro?intro.nextSibling:body.firstChild);
        const later=document.createElement('p');later.style.margin='6px 0 0';later.textContent='Эти задания появятся позже.';
        body.insertBefore(later,row.nextSibling);
    }
    function nextName(){return job&&doors[job.left[0]]?.b.name||'';}
    function render(){
        if(!job){
            note.textContent='обойди все здания города · ₵ '+oddJobPay;
            button.textContent='Взять';button.disabled=false;
        }else{
            note.textContent='доставлено '+(doors.length-job.left.length)+' из '+doors.length+' · дальше: '+nextName();
            button.textContent='В пути';button.disabled=true;
        }
    }
    button.onclick=()=>{
        if(job||!doors.length)return;
        job={left:doors.map((_,i)=>i)};save();render();
        city.board.close();
        message('Письма в сумке. Отнеси первое: '+nextName()+'. Нужная дверь отмечена жёлтой стрелкой.');
    };
    render();

    function update(p,guiding=false){
        if(!job){ring.visible=arrow.visible=false;if(!guiding&&trail?.target)trail.hide();return;}
        const d=doors[job.left[0]];
        // Город перестроили (режим разработчика): старое задание больше не подходит.
        if(!d||job.left.some(i=>!doors[i])){job=null;save();render();ring.visible=arrow.visible=false;trail?.hide();return;}
        const s=spot(d);
        if(trail&&!guiding){
            const t=trail.target;
            if(!t||t.x!==s.x||t.z!==s.z)trail.show({x:s.x,z:s.z,y:groundY},{picture:'../ui/toys/mail.webp'});
            trail.update(p);
        }else if(!trail){
        ring.visible=arrow.visible=true;ring.position.set(s.x,groundY,s.z);
        arrow.position.set(s.x,groundY+2.0+.2*Math.sin(Date.now()/300),s.z);arrow.rotation.y+=.03;
        ring.material.opacity=.6+.3*Math.sin(Date.now()/250);
        }
        if(Math.hypot(p.x-s.x,p.z-s.z)>1.6)return;
        job.left.shift();
        if(job.left.length){
            save();render();
            message('Письмо доставлено: '+d.b.name+'. Следующее — '+nextName()+'.');
            return;
        }
        if(!earth.pay(-oddJobPay)){job.left.unshift(doors.indexOf(d));return;}
        job=null;save();render();ring.visible=arrow.visible=false;trail?.hide();
        message('Все письма доставлены! Заработано ₵ '+oddJobPay+'. Можно взять ещё на доске объявлений.');
        react?.('smile');
    }
    return {update,get active(){return !!job;},get next(){return job?spot(doors[job.left[0]]):null;}};
}
