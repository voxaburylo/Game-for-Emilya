'use strict';
// Причёски из прядей: сетки MakeHuman (CC0 и CC BY, авторы в hair/CREDITS.md), заранее
// посаженные на четыре головы игры (tools/hair/build.py). Номер причёски в сохранениях прежний;
// same — номера, у которых теперь та же причёска, в редакторе их второй раз не показываем.
// Если файл не скачался, wardrobe.js рисует прежнюю простую причёску.
const HairStrands=(()=>{
    const styles=['side_short','sweep','afro','tousled','buzz','messy','bob','blunt_bob','retro_wave','layers','slick',
        'waves','ponytail','puffs','long_fringe','braid_bun','braid','side_long','side_part','fringe_bob',
        'afro','buzz','tousled','sweep','updo','side_short','side_part','curls','tousled','messy','messy_bun',
        'shaggy','rows','half_tail','round_bob','long'];
    const same=new Set(styles.flatMap((s,i)=>styles.indexOf(s)<i?[i]:[]));
    const cache=new Map();
    // Сетка и картинка одни на всех, кто носит эту причёску на такой же голове.
    async function fetchBin(file){
        const r=await fetch(await Assets.need(file));
        if(r.ok===false)throw Error('Cannot load '+file);
        return r.arrayBuffer();
    }
    async function make(style,id){
        const [common,fit,img]=await Promise.all([fetchBin('hair/'+style+'.bin'),fetchBin('hair/'+style+'-'+id+'.bin'),
            (async()=>{const i=new Image();i.src=await Assets.need('hair/'+style+'.webp');await i.decode();return i;})()]);
        const [n,count]=new Uint32Array(common,0,2),box=new Float32Array(fit,0,6),packed=new Uint16Array(fit,24,n*3);
        const position=new Float32Array(n*3);
        for(let i=0;i<position.length;i++)position[i]=box[i%3]+packed[i]/65535*box[3+i%3];
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.BufferAttribute(position,3));
        g.setAttribute('uv',new THREE.BufferAttribute(new Uint16Array(common,8,n*2),2,true));
        // Глубина прядей: внутренние слои темнее, как в настоящих волосах.
        g.setAttribute('color',new THREE.BufferAttribute(new Uint8Array(common,8+n*4,n*4),4,true));
        g.setIndex(new THREE.BufferAttribute(new Uint16Array(common,8+n*8,count),1));
        g.computeVertexNormals();
        const map=new THREE.Texture(img);map.colorSpace=THREE.SRGBColorSpace;map.needsUpdate=true;
        return {geometry:g,map};
    }
    // Возвращает причёску «взаймы»: release() вызывают, когда она больше не нужна.
    async function load(index,id){
        const style=styles[index];
        if(!style||!['resident','lina','mark','ilya'].includes(id))return null;
        const key=style+'/'+id;
        let entry=cache.get(key);
        if(!entry){entry={users:0,ready:make(style,id)};cache.set(key,entry);}
        entry.users++;
        let free=false;
        const release=()=>{
            if(free)return;free=true;
            if(--entry.users)return;
            if(cache.get(key)===entry)cache.delete(key);
            entry.ready.then(s=>{s.geometry.dispose();s.map.dispose();},()=>{});
        };
        try{return {...await entry.ready,style,release};}catch(e){release();return null;}
    }
    return {styles,same,load};
})();
