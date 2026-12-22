'use strict';
// Почтоматы у «Новой почты»: рядом появляется круглый значок с письмом. Нажал (на значок или
// на сам почтомат) — забрал письма и разносишь их: та же подработка, что на доске и на почте.
// Место берём из планировки города, поэтому значок переезжает вместе с почтоматом.
function createLockers({plan,jobs,message,height}){
    const pin=document.createElement('button');pin.type='button';pin.id='locker-pin';pin.hidden=true;
    document.body.append(pin);
    let near=null,clock=1;
    const all=()=>(plan.layout?.items||[]).filter(o=>o.t==='locker');
    // Попал ли луч касания в шкаф: 2.44 × .68 м, выше двух метров.
    const box=new THREE.Box3(),local=new THREE.Ray(),turn=new THREE.Matrix4(),point=new THREE.Vector3();
    function pick(ray,limit=Infinity){
        for(const o of all()){
            turn.makeRotationY(o.r||0).setPosition(o.x,height(o.x,o.z),o.z);
            box.min.set(-1.22,0,-.34);box.max.set(1.22,2.2,.34);
            local.copy(ray.ray).applyMatrix4(turn.clone().invert());
            if(local.intersectBox(box,point)&&point.distanceTo(local.origin)<=limit+.5)return o;
        }
        return null;
    }
    function use(){
        if(jobs.active)message('Сначала разнеси письма из сумки');
        else jobs.take();
        pin.hidden=true;
    }
    function tap(ray,p,limit){
        const o=pick(ray,limit);
        if(!o||Math.hypot(o.x-p.x,o.z-p.z)>6)return false;
        use();return true;
    }
    function update(p,dt,busy){
        if((clock+=dt)<.25)return;
        clock=0;
        near=busy||jobs.active?null:all().find(o=>Math.hypot(o.x-p.x,o.z-p.z)<4.5)||null;
        pin.hidden=!near;
        if(near)WorldPins.set(pin,{img:'../ui/toys/mail.webp',label:'Почтомат · взять письма',soft:true,
            at:{x:near.x,y:height(near.x,near.z)+2.5,z:near.z}});
    }
    pin.onclick=use;
    return {update,tap,pick};
}
