'use strict';
// Bilberry bushes in the forest: tap a bush with ripe berries, the resident walks up,
// picks them into the backpack, and the bush grows new berries after a while.
// The bush art has two rows in models/wild-plants.webp: with berries and picked.
const wildBerryRegrow=10*60*1000;

function createWildBerries(THREE,{mesh,entries,earth,pickupRoute,message,react}){
    const storage='riverside.walk.berries.v1',hintKey='riverside.walk.berries.hint';
    const keys=entries.map(([x,z])=>x+','+z);
    let picked={};
    try{picked=JSON.parse(localStorage.getItem(storage)||'{}')||{};}catch{}
    const state=new THREE.InstancedBufferAttribute(new Float32Array(entries.length),1);
    mesh.geometry.setAttribute('picked',state);
    let pending=null,picking=null,approach=null,lastCheck=-1,hinted=false;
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
        if(!ripe(i)){message('⏳ Черника ещё зреет · примерно '+minutesLeft(i)+' мин.');return true;}
        go(from,i);
        return true;
    }
    function go(from,i){
        const [bx,bz]=entries[i];
        approach=pickupRoute(from,bx,bz,.59);
        pending=approach?i:null;picking=null;
    }
    // Над ближним спелым кустом — круглый значок с черникой (T4 №12): издалека куст
    // похож на обычный, а так видно, что тут можно собрать. Тот же круг, что у грядок.
    let pin=null,pinAt=-1,last=null;
    const spot=new THREE.Vector3(),pose=new THREE.Matrix4();
    function showPin(p,busy){
        if(typeof document==='undefined'||!globalThis.WorldPins)return;
        let i=-1;
        if(!busy&&pending===null&&!picking){
            let d=9;entries.forEach(([bx,bz],k)=>{const g=Math.hypot(bx-p.x,bz-p.z);if(g<d&&ripe(k)){d=g;i=k;}});
        }
        if(i<0){if(pin)pin.hidden=true;pinAt=-1;return;}
        if(!pin){
            pin=document.createElement('button');pin.type='button';pin.className='berry-pin';
            pin.onclick=()=>{if(pinAt>=0&&last&&ripe(pinAt)){go(last,pinAt);pin.hidden=true;}};
            document.body.append(pin);
        }
        if(pinAt!==i){
            pinAt=i;mesh.getMatrixAt?.(i,pose);spot.setFromMatrixPosition(pose);
            WorldPins.set(pin,{img:'models/harvest-bilberry.png',label:'Черника · собрать',soft:true,
                at:{x:entries[i][0],y:(spot.y||0)+1,z:entries[i][1]}});
        }
        pin.hidden=false;
    }
    function update(p,dt,busy){
        const second=Math.floor(Date.now()/1000);
        last=p;
        if(second!==lastCheck){lastCheck=second;refresh();showPin(p,busy);}
        if(!hinted&&!busy){
            const i=nearest(p.x,p.z,2.2);
            if(i>=0&&ripe(i)){hinted=true;try{localStorage.setItem(hintKey,'1');}catch{}message('Здесь растёт черника. Коснись куста, чтобы собрать ягоды.');}
        }
        if(pending!==null||picking){
            const state=approach(p,busy);
            if(state==='cancel'||pending!==null&&!ripe(pending)){pending=picking=null;}
            else if(pending!==null&&state==='here'){
                const [x,z]=entries[pending];
                picking={i:pending,x,z,phase:0,done:false,yaw:Math.atan2(x-p.x,z-p.z)+Math.PI};
                pending=null;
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
            if(picking.phase>=1){picking=null;showPin(p,busy);}
        }
    }
    return {tap,update,ripeSpots:()=>entries.filter((_,i)=>ripe(i)).map(([x,z])=>({x,z})),cancel(){pending=null;picking=null;},get picking(){return picking;}};
}
