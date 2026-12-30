// One background job per shared primitive. No simplification on the render thread.
importScripts('vendor/meshopt-simplifier.js?v=1.3.0');
onmessage=async({data:{id,index,position,uv}})=>{
    let small;
    try{
        await MeshoptSimplifier.ready;
        const target=Math.max(90,Math.floor(index.length*.21/3)*3);
        // The paint is an atlas: moving a vertex across its seams smears one
        // panel over another. Those edges stay, plain ones may still collapse.
        [small]=uv
            ?MeshoptSimplifier.simplifyWithAttributes(index,position,3,uv,2,[1.5,1.5],null,target,.02)
            :MeshoptSimplifier.simplify(index,position,3,target,.016,['Permissive']);
        if(!small.length||small.length>index.length*.85)small=null;
    }catch{small=null;}
    postMessage({id,small},small?[small.buffer]:[]);
};
