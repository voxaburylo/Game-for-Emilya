// One background job per shared primitive. No simplification on the render thread.
importScripts('vendor/meshopt-simplifier.js?v=1.3.0');
onmessage=async({data:{id,index,position}})=>{
    let small;
    try{
        await MeshoptSimplifier.ready;
        const target=Math.max(90,Math.floor(index.length*.21/3)*3);
        [small]=MeshoptSimplifier.simplify(index,position,3,target,.016,['Permissive']);
        if(!small.length||small.length>index.length*.85)small=null;
    }catch{small=null;}
    postMessage({id,small},small?[small.buffer]:[]);
};
