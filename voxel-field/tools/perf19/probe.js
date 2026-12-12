// Loaded after render-quality.js by the local benchmark only.
(() => {
    const report=window.perf19={frames:[],longTasks:[]};
    new PerformanceObserver(list=>{
        for(const task of list.getEntries())report.longTasks.push([task.startTime, task.duration]);
    }).observe({type:'longtask', buffered:true});
    const create=createWorldRenderer;
    createWorldRenderer=function(three, renderer, scene, camera, sun){
        const gl=renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
        report.graphics={
            three:three.REVISION, webgl:gl.getParameter(gl.VERSION),
            renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
            msaa:gl.getContextAttributes().antialias,threads:navigator.hardwareConcurrency
        };
        const draw=create(three,renderer,scene,camera,sun);
        const render=renderer.render;
        let renderMs=0;
        renderer.render=function(...args){
            const start=performance.now();
            render.apply(this,args);
            renderMs=performance.now()-start;
        };
        return function(){
            const start=performance.now();
            draw();
            const end=performance.now();
            const {render,memory}=renderer.info;
            report.frames.push({end,worldMs:end-start,renderMs,calls:render.calls,triangles:render.triangles,
                textures:memory.textures,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,
                camera:camera.position.toArray()});
        };
    };
})();
