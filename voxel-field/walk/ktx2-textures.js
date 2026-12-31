'use strict';
// Wall, floor and shading pictures (decor/), the ground and forest ones, and (22.12) the city,
// roofs, race track, furniture wood, flowers and reeds have KTX2 twins next to them: on the
// GPU they stay compressed, 4-8x smaller than the JPG/WebP. TextureLoader.load
// returns a texture at once as before; it becomes compressed when the twin arrives.
// If the twin is missing or KTX2 is unavailable, the original picture loads instead.
// The twins are stored upside down, because a compressed texture cannot be flipped.
(function(){
    // Ground, forest and plant pictures (18.12) are listed by name: other files in
    // models/ are drawn onto canvases (ground-forest, rock: wildSurfaceAtlas) and must stay ordinary pictures.
    // 22.12: floors and foundations of the yard, paths, water ripples, the rustic fence.
    const models=new Set(['ground-grass','ground-lawn','ground-soil','ground-dirt','ground-gravel',
        'forest-oak','forest-pine-bough','forest-spruce-bough','forest-birch','wild-plants','river-sand','garden-crop-stages',
        'foundation-aged-brick','foundation-brick','foundation-sand','foundation-slab','foundation-stone','foundation-white-brick',
        'laminate-3','laminate-4','laminate-8','marble-1','marble-2','marble-4','marble-6',
        'yard-materials','path-bricks','path-flagstone','path-planks','water-normals','fence-rustic']);
    // 22.12: whole folders whose pictures only ever go through TextureLoader (never onto a canvas):
    // city walls, pavements and their relief, shop interiors, roofs, the race track, furniture wood,
    // garden flowers and reeds, the phone/tablet relief of every wall and floor finish (decor/relief/*-s).
    // Not here: ground.jpg (its pixels are read for the lawn), rock.webp and ground-forest
    // (wildSurfaceAtlas), people (walk/mh, wardrobe), interface pictures and thumbnails;
    // rock-normal (fine noise: block compression loses too much of it); the 1024 px decor relief
    // (computers only: plenty of video memory, and its KTX2 would be five times heavier to download).
    const folders=[
        /^decor\/(?:[\w-]+\.(?:jpg|webp)|relief\/[\w-]+-(?:ao|s)\.webp)$/,
        /^city\/(?:asphalt2|asphalt-street|paving-tile|cobble|concrete|plaster|silicate|green-metal)\.(?:jpg|webp)$/,
        /^city\/relief\/[\w-]+\.webp$/,
        /^city\/fun\/(?:paint|wood|rubber|sand|carousel|carousel-nor)\.webp$/,
        /^city\/inside\/(?:floor-tile|linoleum|prints|wall-tile)\.webp$/,
        /^roof\/[a-z0-9_]+_(?:diff|nor_gl|rough)\.jpg$|^roof\/box_profile_metal_sheet_grey\.webp$/,
        /^race\/(?:asphalt|mud|pad)(?:-nor)?\.webp$/,
        /^furniture\/tex\/[\w-]+\.jpg$/,
        /^models\/(?:flowers|reeds)\/[\w-]+\.webp$/,
        // 31.12: fruit trees and raspberry canes by the house (tools/orchard/leaves.py).
        /^garden\/(?:leaf-(?:apple|pear|raspberry)(?:-bloom)?|bark-(?:apple|pear)(?:-nor)?)\.webp$/];
    // Fine detail that UASTC still changes visibly (PSNR under 36 dB, or petals with thin veins): kept as they are.
    const exact=new Set(['models/flowers/anemone-petal.webp','models/flowers/ranunculus-petal.webp',
        'decor/relief/medieval_blocks_03-s.webp','roof/reed_roof_04_nor_gl.jpg','furniture/tex/bark_brown_02_nor_gl.jpg']);
    const twin=url=>{
        const file=String(url).split('?')[0];
        const m=/^models\/([\w-]+)\.(?:jpg|webp)$/.exec(file);
        if(exact.has(file)||(m?!models.has(m[1]):!folders.some(r=>r.test(file))))return null;
        return file.replace(/\.(?:jpg|webp)$/,'.ktx2');
    };
    THREE.KTX2Twin=twin;   // for tests
    // A texture that turned into a compressed one: same fields as a THREE.CompressedTexture.
    // Copies (clone()) made before or after the twin arrived get the same fields; a compressed
    // picture brings its own mip levels, so generateMipmaps stays off whatever the caller sets.
    const compress=(t,c,update=true)=>{
        t.isCompressedTexture=true;
        t.mipmaps=c.mipmaps;t.format=c.format;t.type=c.type;
        Object.defineProperty(t,'generateMipmaps',{configurable:true,enumerable:true,get:()=>false,set(){}});
        t.flipY=false;
        if(c.mipmaps.length<2&&t.minFilter!==THREE.LinearFilter&&t.minFilter!==THREE.NearestFilter)t.minFilter=THREE.LinearFilter;
        if(update)t.needsUpdate=true;   // a later copy is already marked by copy() (see texture-release.js)
        if(THREE.TextureRelease)THREE.TextureRelease.watch(t);
    };
    const family=(texture,state)=>{
        texture.clone=function(){
            const copy=new THREE.Texture().copy(this);
            family(copy,state);
            if(state.compressed)compress(copy,state.compressed,false);else if(!state.failed)state.copies.push(copy);
            return copy;
        };
    };
    const load=THREE.TextureLoader.prototype.load;
    THREE.TextureLoader.prototype.load=function(url,onLoad,onProgress,onError){
        const file=typeof url==='string'?twin(url):null;
        const ktx2=file&&THREE.GLTFLoader&&THREE.GLTFLoader.sharedKTX2&&THREE.GLTFLoader.sharedKTX2();
        if(!ktx2)return load.apply(this,arguments);
        const texture=new THREE.Texture(),state={compressed:null,copies:[]};
        family(texture,state);
        const fallback=()=>{
            state.failed=true;state.copies.length=0;
            new THREE.ImageLoader(this.manager).setCrossOrigin(this.crossOrigin).setPath(this.path).load(url,image=>{
                texture.image=image;texture.needsUpdate=true;
                if(onLoad)onLoad(texture);
            },onProgress,onError);
        };
        ktx2.load((this.path||'')+file,compressed=>{
            // The caller's colorSpace stays: sRGB colour pictures are decoded as sRGB, relief maps as data.
            texture.image=compressed.image;state.compressed=compressed;
            compress(texture,compressed);
            for(const copy of state.copies.splice(0))compress(copy,compressed);
            if(onLoad)onLoad(texture);
        },undefined,fallback);
        return texture;
    };
})();
