'use strict';
// Съёмный прицеп старого трактора. Размеры внутри бортов trailer.glb после
// поворота и масштабирования в tractor.js. Дышло смотрит вперёд (+Z).
function createSoilTrailer(THREE,{earth,collision,state,trailer,save,message}){
    const width=1.28,length=2.17,center=-.504,floor=.716,rim=1.044;
    const capacity=1.2; // м³ с горкой, до кромки бортов помещается 0,91 м³
    const bed=state.trailer;
    bed.soil=bed.owned&&!state.load.length&&Number.isFinite(bed.soil)?Math.max(0,Math.min(capacity,bed.soil)):0;

    const bounds={halfWidth:width/2,rear:center-length/2,front:center+length/2,top:rim};
    const height=p=>haulBedAt(trailer,bounds,p).y;
    const target=p=>!!p&&haulBedAt(trailer,bounds,p).inside;

    // Маленькая куча растёт во все стороны. Когда она достигает бортов,
    // следующий ковш поднимает её целиком. Один меш на все загрузки.
    let pile,profile;
    function makePile(){
        const map=new THREE.TextureLoader().load('models/ground-soil.webp');
        map.wrapS=map.wrapT=THREE.RepeatWrapping;map.repeat.set(1,1.7);
        map.anisotropy=4;map.colorSpace=THREE.SRGBColorSpace;
        const g=new THREE.BoxGeometry(width,1,length,16,1,28),p=g.attributes.position;
        profile=new Float32Array(p.count);
        for(let i=0;i<p.count;i++){
            if(p.getY(i)<0){p.setY(i,0);profile[i]=-1;continue;}
            const x=p.getX(i)*2/width,z=p.getZ(i)*2/length;
            const rough=.04*Math.sin(8*x+13*z)*Math.cos(17*x-5*z)+.018*Math.sin(23*x+24*z);
            profile[i]=Math.max(0,(.30+rough)*(1-x*x)*(1-z*z));
        }
        pile=new THREE.Mesh(g,new THREE.MeshStandardMaterial({map,color:0x9a8a78,roughness:1}));
        pile.name='trailer-soil';pile.position.set(0,floor,center);
        pile.castShadow=pile.receiveShadow=true;
        trailer.add(pile);
    }
    function sync(){
        if(!bed.soil){if(pile)pile.visible=false;return;}
        if(!pile)makePile();
        const area=width*length,heap=area*.30*4/9; // средняя высота (1−x²)(1−z²) равна 4/9
        pile.visible=true;pile.scale.setScalar(Math.min(1,Math.cbrt(bed.soil/heap)));
        const depth=Math.max(0,(bed.soil-heap)/area),g=pile.geometry,p=g.attributes.position;
        for(let i=0;i<p.count;i++)if(profile[i]>=0)p.setY(i,depth+profile[i]);
        p.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere();
    }
    sync();

    function blocked(text,short){message(text,short);return 0;}
    if(!Number.isFinite(bed.density)||bed.density<1000||bed.density>2300)bed.density=1440;
    function load(p,volume,density=1440){
        if(!(volume>0&&Number.isFinite(volume))||!target(p))return 0;
        if(!bed.owned)return blocked('Сначала купи прицеп в «Сельхозтехнике».');
        if(state.load.length)return blocked('В прицепе мусор. Сначала отвези его на свалку.');
        if(!(p.y>=height(p)-1e-6))return blocked('Подними ковш выше борта прицепа.');
        const placed=Math.min(volume,capacity-bed.soil);
        if(!placed)return blocked('Прицеп полон. Отвези землю на тракторе.');
        if(!Number.isFinite(density)||density<1000||density>2300)density=1440;
        bed.density+=(density-bed.density)*placed/(bed.soil+placed);
        bed.soil+=placed;
        sync();save();
        return placed;
    }
    function unload(speed){
        if(!bed.soil||!bed.hitched||state.drive!=='tractor')return 0;
        if(!(Math.abs(speed)<.3))return blocked('Останови трактор, чтобы разгрузить прицеп.','Сначала остановись');
        // Центр насыпи на метр позади заднего борта. dumpBlade проверит
        // каждую клетку насыпи и вернёт объём, который приняла земля.
        const x=bed.x-2.7*Math.sin(bed.yaw),z=bed.z-2.7*Math.cos(bed.yaw);
        if(earth.requestPermit?.(x,z))return 0;
        const clear=earth.bladeFree(x,z)&&(!collision||collision.free(x,z,1));
        const placed=clear?earth.dumpBlade(x,z,bed.soil,2,bed.density):0;
        if(!placed)return blocked('Здесь нельзя высыпать землю. Оставь за прицепом свободное место.','Нет места за прицепом');
        bed.soil-=placed;
        earth.bladeCommit(true);sync();save();
        message('Из прицепа высыпано '+placed.toFixed(2).replace('.',',')+' м³ земли.','Выгружено '+Math.round(placed*1000)+' л');
        return placed;
    }
    return {target,height,load,unload,capacity,center,rim,get density(){return bed.density;},get volume(){return bed.soil;}};
}
