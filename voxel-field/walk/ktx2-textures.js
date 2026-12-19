'use strict';
// Wall, floor and shading pictures (decor/) and the ground and forest ones have KTX2 twins next to them: on the
// GPU they stay compressed, 4-8x smaller than the JPG/WebP. TextureLoader.load
// returns a texture at once as before; it becomes compressed when the twin arrives.
// If the twin is missing or KTX2 is unavailable, the original picture loads instead.
// The twins are stored upside down, because a compressed texture cannot be flipped.
(function(){
    // Ground, forest and plant pictures (18.12) are listed by name: other files in
    // models/ are drawn onto canvases (ground-forest, rock: wildSurfaceAtlas) and must stay ordinary pictures.
    const models=new Set(['ground-grass','ground-soil','ground-dirt','ground-gravel',
        'forest-oak','forest-pine','forest-spruce','forest-birch','wild-plants','river-sand','garden-crop-stages']);
    const twin=url=>{
        const m=/^(decor\/(?:[\w-]+|relief\/[\w-]+-ao)|models\/([\w-]+))\.(?:jpg|webp)(?:\?.*)?$/.exec(url);
        if(!m||m[2]&&!models.has(m[2]))return null;
        return m[1]+'.ktx2';
    };
    const load=THREE.TextureLoader.prototype.load;
    THREE.TextureLoader.prototype.load=function(url,onLoad,onProgress,onError){
        const file=typeof url==='string'?twin(url):null;
        const ktx2=file&&THREE.GLTFLoader&&THREE.GLTFLoader.sharedKTX2&&THREE.GLTFLoader.sharedKTX2();
        if(!ktx2)return load.apply(this,arguments);
        const texture=new THREE.Texture();
        const fallback=()=>{
            new THREE.ImageLoader(this.manager).setCrossOrigin(this.crossOrigin).setPath(this.path).load(url,image=>{
                texture.image=image;texture.needsUpdate=true;
                if(onLoad)onLoad(texture);
            },onProgress,onError);
        };
        ktx2.load((this.path||'')+file,compressed=>{
            texture.isCompressedTexture=true;
            texture.image=compressed.image;texture.mipmaps=compressed.mipmaps;
            texture.format=compressed.format;texture.type=compressed.type;
            texture.generateMipmaps=false;texture.flipY=false;
            if(compressed.mipmaps.length<2&&texture.minFilter!==THREE.LinearFilter&&texture.minFilter!==THREE.NearestFilter)texture.minFilter=THREE.LinearFilter;
            texture.needsUpdate=true;
            if(THREE.TextureRelease)THREE.TextureRelease.watch(texture);
            if(onLoad)onLoad(texture);
        },undefined,fallback);
        return texture;
    };
})();
