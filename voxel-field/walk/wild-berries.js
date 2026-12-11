'use strict';
// Bilberry bushes in the forest: tap a bush with ripe berries, the resident walks up,
// picks them into the backpack, and the bush grows new berries after a while.
// The bush art has two rows in models/wild-plants.webp: with berries and picked.
const wildBerryRegrow=10*60*1000;

function createWildBerries(THREE,{mesh,entries,earth,walkTo,message,react}){
    const storage='riverside.walk.berries.v1',hintKey='riverside.walk.berries.hint';
    const keys=entries.map(([x,z])=>x+','+z);
    let picked={};
    try{picked=JSON.parse(localStorage.getItem(storage)||'{}')||{};}catch{}
    const state=new THREE.InstancedBufferAttribute(new Float32Array(entries.length),1);
    mesh.geometry.setAttribute('picked',state);
    let pending=null,picking=null,lastCheck=-1,hinted=false;
    try{hinted=!!localStorage.getItem(hintKey);}catch{}
    const ripe=i=>!(Date.now()-(picked[keys[i]]||0)<wildBerryRegrow);
    function refresh(){
        let changed=false;
        entries.forEach((_,i)=>{const v=ripe(i)?0:1;if(state.array[i]!==v){state.array[i]=v;changed=true;}});
        if(changed)state.needsUpdate=true;
    }
    refresh();
    function save(){try{localStorage.setItem(storage,JSON.stringify(picked));}catch{}}
    function minutesLeft(i){return Math.max(1,Math.ceil((wildBerryRegrow-(Date.now()-(picked[keys[i]]||0)))/60000));}
    function nearest(x,z,limit){
        let best=-1,d=limit;
        entries.forEach(([bx,bz],i)=>{const g=Math.hypot(bx-x,bz-z);if(g<d){d=g;best=i;}});
        return best;
    }
    // Returns true when the tap was meant for a bush.
    function tap(ray,hit,from){
        let i=-1;
        const direct=ray.intersectObject(mesh,false)[0];
        if(direct&&(!hit||direct.distance<hit.distance+.4))i=direct.instanceId;
        else if(hit)i=nearest(hit.point.x,hit.point.z,.65);
        if(i<0)return false;
        if(!ripe(i)){message('Черника ещё зреет · примерно '+minutesLeft(i)+' мин.');return true;}
        const [bx,bz]=entries[i],dx=from.x-bx,dz=from.z-bz,d=Math.hypot(dx,dz)||1;
        pending=i;picking=null;
        walkTo({x:bx+dx/d*.75,z:bz+dz/d*.75});
        return true;
    }
    function update(p,dt,busy){
        const second=Math.floor(Date.now()/1000);
        if(second!==lastCheck){lastCheck=second;refresh();}
        if(!hinted&&!busy){
            const i=nearest(p.x,p.z,2.2);
            if(i>=0&&ripe(i)){hinted=true;try{localStorage.setItem(hintKey,'1');}catch{}message('Здесь растёт черника. Коснись куста, чтобы собрать ягоды.');}
        }
        if(pending!==null&&!picking){
            const [bx,bz]=entries[pending];
            if(Math.hypot(p.x-bx,p.z-bz)<1.05){
                picking={i:pending,phase:0,done:false,yaw:Math.atan2(bx-p.x,bz-p.z)+Math.PI};
                pending=null;walkTo(null);
            }
        }
        if(picking){
            picking.phase=Math.min(1,picking.phase+dt/2.2);
            if(!picking.done&&picking.phase>.55){
                picking.done=true;
                const n=3+Math.floor(Math.random()*3);
                if(earth.gather('bilberry',n)){
                    picked[keys[picking.i]]=Date.now();save();refresh();
                    message('Черника +'+n+' · в рюкзаке');react('smile');
                }
            }
            if(picking.phase>=1)picking=null;
        }
    }
    return {tap,update,cancel(){pending=null;picking=null;},get picking(){return picking;}};
}
