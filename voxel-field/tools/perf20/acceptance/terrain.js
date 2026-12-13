// Injected into the local test context only. Track linked programs that
// reached an actual GL draw, not just materials constructed at startup.
(() => {
    if(!localStorage.getItem('riverside.nick')){
        localStorage.setItem('riverside.nick','Terrain');
        localStorage.setItem('riverside.resident','resident');
        localStorage.setItem('riverside.hero.chosen','1');
        localStorage.setItem('riverside.walk.homeplot.v1','{"mine":["home-2-0"],"home":"home-2-0"}');
        localStorage.setItem('riverside.graphics.v1','eco');
    }
    if(scenario==='legacy'){
        const context=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(kind,...args){
            return kind==='webgl2'?null:context.call(this,kind,...args);
        };
    }
    const shaders=new WeakMap(),programs=new WeakMap(),active=new WeakMap();
    window.draws={plot:0,world:0};
    window.samplers={};
    window.variants={};
    window.rejected=0;
    for(const gl of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype]){
        const {getParameter,shaderSource,attachShader,useProgram,drawElements}=gl;
        gl.getParameter=function(k){
            if(k===this.MAX_TEXTURE_IMAGE_UNITS)return ['legacy','8'].includes(scenario)?8:16;
            return getParameter.call(this,k);
        };
        gl.shaderSource=function(shader,src){
            if(src.includes('vec3 riverSand(')){
                const variant=src.includes('terrainShape')?'compact':'full';
                const part=src.includes('sampler2D bedMap')?'plot':'world';
                shaders.set(shader,{part,variant});
                if(scenario==='double'||(scenario==='reject'&&variant==='full')){
                    src+='\n#error terrain_test\n';
                    rejected++;
                }
            }
            shaderSource.call(this,shader,src);
        };
        gl.attachShader=function(p,s){
            if(shaders.has(s))programs.set(p,shaders.get(s));
            attachShader.call(this,p,s);
        };
        gl.useProgram=function(p){
            const info=programs.get(p);
            const linked=info&&this.getProgramParameter(p,this.LINK_STATUS);
            if(linked&&info.units===undefined){
                info.units=0;
                for(let i=0;i<this.getProgramParameter(p,this.ACTIVE_UNIFORMS);i++){
                    const u=this.getActiveUniform(p,i);
                    if([this.SAMPLER_2D,this.SAMPLER_CUBE,this.SAMPLER_2D_SHADOW].includes(u.type))info.units+=u.size;
                }
            }
            active.set(this,linked?info:null);
            useProgram.call(this,p);
        };
        gl.drawElements=function(...args){
            const info=active.get(this);
            if(info&&args[1]>0){
                window.terrainGL=this;
                draws[info.part]++;
                variants[info.part]=info.variant;
                samplers[info.part]=info.units;
            }
            return drawElements.apply(this,args);
        };
    }
})();
