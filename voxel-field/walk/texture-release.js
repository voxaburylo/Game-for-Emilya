// Free the RAM copy of KTX2 pictures once the video card has them.
// A KTX2 picture is unpacked (transcoded) into mip levels that three.js sends
// to the GPU; afterwards the unpacked copy just sits in memory (on phones and
// tablets RAM and video memory are the same chips). We drop the unpacked levels a
// few seconds after upload and remember only where the packed picture is: its
// address, or a Blob (kept by the browser outside the page's memory) when it came
// from inside a .glb. The packed copies themselves took ~46 MB in the city.
// If three.js ever needs to send the picture again (a model loaded anew after
// being thrown away, another wrap/filter setting, a lost GPU context) the
// picture is unpacked again from there and re-sent; until then that
// one upload gets blank levels of the right size, so nothing errors.
// Nothing in the game reads KTX2 pixels on the CPU, so the picture always looks
// the same. localStorage 'tex-release' = 'off' turns this off.
(function(){
    if(typeof THREE==='undefined'||!THREE.KTX2Loader||typeof WeakRef==='undefined')return;
    try{if(localStorage.getItem('tex-release')==='off')return;}catch(e){}
    const RELEASE_AFTER=5000,TAIL=64;
    const groups=new WeakMap();                 // mip level object -> group
    const stats={kept:0,freed:0,restored:0,shapes:0};
    const recent=[];                            // a few groups, for checks from the console

    function levelBytes(mips){let n=0;for(const m of mips)n+=m.data?m.data.byteLength:0;return n;}
    function uploaded(texture){
        const g=groups.get(texture.mipmaps&&texture.mipmaps[0]);
        if(g&&g.small&&THREE.TextureRelease.onSmallUpload)THREE.TextureRelease.onSmallUpload(texture,g);
        if(!g||g.freed||g.timer)return;
        g.timer=setTimeout(()=>release(g),RELEASE_AFTER);
    }
    function watch(texture){
        const g=groups.get(texture.mipmaps&&texture.mipmaps[0]);
        if(!g)return texture;
        g.textures.add(new WeakRef(texture));
        if(!texture.onUpdate)texture.onUpdate=uploaded;
        return texture;
    }
    function release(g){
        g.timer=0;
        if(g.freed||g.restoring)return;
        const bytes=levelBytes(g.mips);
        // Мелкие уровни (до 64 точек, несколько КБ) остаются: их хватает вещи за дымкой (far-memory.js).
        if(!g.tail){
            const from=g.mips.findIndex(m=>Math.max(m.width,m.height)<=TAIL);
            if(from>0){
                g.tail=g.mips.slice(from).map(m=>({data:m.data.slice(),width:m.width,height:m.height}));
                for(const m of g.tail)groups.set(m,g);
            }
        }
        for(const mip of g.mips){
            const len=mip.data.byteLength,Kind=mip.data.constructor;
            Object.defineProperty(mip,'data',{configurable:true,enumerable:true,
                get(){restore(g);return g.blank(Kind,len);},
                set(value){Object.defineProperty(mip,'data',{value,writable:true,configurable:true,enumerable:true});}});
        }
        g.freed=true;stats.freed+=bytes;
    }
    // Все копии картинки переходят на другой набор уровней; видеокарта выделит под него новую память.
    function use(g,mips){
        for(const ref of g.textures){
            const t=ref.deref();if(!t){g.textures.delete(ref);continue;}
            t.dispose();
            t.mipmaps=mips.slice();t.image={width:mips[0].width,height:mips[0].height};
        }
    }
    function shrink(g){
        if(!g.freed||g.restoring||g.small||!g.tail)return false;
        g.small=true;use(g,g.tail);return true;
    }
    // Сначала распаковать, потом менять: на экране до последнего остаётся мелкая, а не пустая картинка.
    function grow(g){
        if(!g.small)return Promise.resolve();
        return g.growing||(g.growing=g.packed().then(buffer=>create.call(g.loader,buffer)).then(fresh=>{
            g.mips.forEach((mip,i)=>{mip.data=fresh.mipmaps[i].data;});
            fresh.dispose();
            g.freed=false;g.small=false;stats.freed-=levelBytes(g.mips);use(g,g.mips);
            // Если картинка так и не понадобится, копия всё равно не залежится.
            g.timer=setTimeout(()=>release(g),RELEASE_AFTER);
        }).finally(()=>{g.growing=null;}));
    }
    function restore(g){
        if(g.restoring)return;
        g.restoring=g.packed().then(buffer=>create.call(g.loader,buffer)).then(fresh=>{
            g.mips.forEach((mip,i)=>{mip.data=fresh.mipmaps[i].data;});
            fresh.dispose();
            g.freed=false;g.restoring=null;stats.restored++;stats.freed-=levelBytes(g.mips);
            for(const ref of g.textures){
                const t=ref.deref();
                if(t)t.needsUpdate=true;else g.textures.delete(ref);
            }
            g.failed=0;
        }).catch(()=>{
            // No connection right now: try a few more times, less and less often.
            const again=++g.failed;
            if(again>5){g.restoring=null;return;}
            setTimeout(()=>{g.restoring=null;restore(g);},2000*again);
        });
    }
    // Where to take the packed picture from if it is ever needed again.
    let address='';
    function source(buffer,url){
        if(url&&!/^(blob|data):/.test(url))return ()=>fetch(url).then(r=>{if(!r.ok)throw new Error('ktx2 '+r.status);return r.arrayBuffer();});
        const blob=new Blob([buffer]);
        return ()=>blob.arrayBuffer();
    }
    const unpacking=new WeakMap();
    // Same as the loader's own load(), but the address reaches _createTexture.
    THREE.KTX2Loader.prototype.load=function(url,onLoad,onProgress,onError){
        const file=new THREE.FileLoader(this.manager);
        file.setPath(this.path);file.setCrossOrigin(this.crossOrigin);
        file.setResponseType('arraybuffer');file.setWithCredentials(this.withCredentials);
        file.load(url,buffer=>{
            // Two requests for one file at the same time get the same buffer, and it can
            // be handed to a worker only once.
            let made=unpacking.get(buffer);
            if(!made){
                address=(this.path||'')+url;
                try{made=this._createTexture(buffer);}finally{address='';}
                unpacking.set(buffer,made);
            }
            made.then(texture=>onLoad?onLoad(texture):null).catch(onError);
        },onProgress,onError);
    };
    const create=THREE.KTX2Loader.prototype._createTexture;
    THREE.KTX2Loader.prototype._createTexture=function(buffer,config){
        // The unpacking hands the buffer to a worker, so note the source first.
        const packed=buffer instanceof ArrayBuffer?source(buffer,address):null;
        const loader=this,size=packed?buffer.byteLength:0;
        return create.apply(this,arguments).then(texture=>{
            const mips=texture.mipmaps;
            if(packed&&mips&&mips.length&&mips.every(m=>m&&ArrayBuffer.isView(m.data))&&!groups.has(mips[0])){
                const g={packed,loader,mips:mips.slice(),textures:new Set(),freed:false,restoring:null,failed:0,timer:0,
                    blank(Kind,len){return new Kind(len/(Kind.BYTES_PER_ELEMENT||1));}};
                for(const m of mips)groups.set(m,g);
                stats.kept+=size;
                if(recent.length<64)recent.push(new WeakRef(g));
                watch(texture);
            }
            return texture;
        });
    };
    // Copies (texture.clone(), every resident's own material) share the levels.
    // Texture.copy() also marks the shared picture (Source) as changed. When its levels
    // are already freed, three.js then re-sent the picture that the video card already
    // holds, with blank levels, to every model that shares it: a city bin painted
    // a few seconds after another model with the same picture turned pitch black
    // (21.12). The picture has not changed, so a copy made after the release leaves
    // the Source as it was; the copy itself still binds the card's existing picture.
    const copy=THREE.Texture.prototype.copy;
    THREE.Texture.prototype.copy=function(source){
        const before=source&&source.source?source.source.version:0;
        const result=copy.apply(this,arguments);
        if(this.mipmaps&&this.mipmaps.length){
            watch(this);
            const g=groups.get(this.mipmaps[0]);
            if(g&&g.freed&&this.source===source.source&&this.source.version===before+1)this.source.version=before;
        }
        return result;
    };
    // A texture whose levels are freed now, to check that re-sending works.
    function sample(){
        for(const ref of recent){
            const g=ref.deref();if(!g||!g.freed)continue;
            for(const t of g.textures){const texture=t.deref();if(texture)return texture;}
        }
        return null;
    }
    // Shapes of a face (blinks, smiles) go to the video card as a float picture that
    // three.js makes itself. Its copy in memory is never read again: a changed face gets
    // a new picture, and after a lost context the game reloads.
    if(THREE.DataArrayTexture)Object.defineProperty(THREE.DataArrayTexture.prototype,'onUpdate',{configurable:true,
        get(){return this.__sent||(this.type===THREE.FloatType?dropData:null);},
        set(fn){this.__sent=fn;}});
    function dropData(texture){
        const image=texture.image;
        if(image&&image.data){stats.shapes+=image.data.byteLength;image.data=null;}
    }
    // Before showing a picture that nobody has shown for a while: its levels are back.
    async function ready(texture){
        const g=groups.get(texture.mipmaps&&texture.mipmaps[0]);
        if(!g)return;
        if(g.small)return grow(g);          // far-memory.js left only its small levels
        if(!g.freed)return;
        restore(g);await g.restoring;
    }
    // A second load of a model gets a copy whose levels are freed. If the card no longer
    // holds that picture, sending it now would send blank levels and then the real ones.
    function blank(texture,inCard){
        const g=groups.get(texture.mipmaps&&texture.mipmaps[0]);
        if(!g||!g.freed||g.small)return false;
        for(const ref of g.textures){const t=ref.deref();if(t&&t.source===texture.source&&inCard(t))return false;}
        return true;
    }
    THREE.TextureRelease={watch,ready,blank,sample,shrink,grow,small:g=>!!g.small,is:g=>!!(g&&g.packed),
        group:t=>groups.get(t.mipmaps&&t.mipmaps[0]),onSmallUpload:null,stats:()=>({...stats})};
})();
