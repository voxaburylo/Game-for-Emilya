// Local test hook, injected into play() after view.js. Skip GPU work between keyframes.
let tick=1200;
const gpos=resident.position;
function advance(n) {
    const orig=renderer.render;
    try {
        renderer.render=()=>{};
        for(let i=0;i<n-1;i++)frame(tick+=50);
    } finally { renderer.render=orig; }
    frame(tick+=50);
}
const events=[];
window.addEventListener('walk:act',ev=>events.push(ev.detail));
window.probe=(kind)=>{
    const y=ground(-17,31);
    const focus=[-16.95,y+1.1,31];
    if(kind==='start'){
        garden.resumeWalk();
        reset();
        gpos.set(-16.25,floor(-16.25,31),31);
        for(let i=0;i<100;i++){wilderness.update(-16,31);grassBlades.update(-16,31);}
        resident.rotation.y=Math.PI/2;
    }
    detailCamera=[-15.25,y+5.25,38.1,...focus];
    if(kind==='near')detailCamera=[-16.55,y+2.1,34.5,-17.8,y+.71,31.45];
    if(kind==='overhead')detailCamera=[-16.95,y+8.5,31.21,-16.95,y,31];
    if(kind==='begin')acts.water([earth.bedAt(-17,31)]);
    if(kind==='pour'||kind==='wet'||kind==='dry')detailCamera=[-16.65,y+1.92,34.22,-16.75,y+.94,31];
    advance(kind==='begin'?3:kind==='start'?4:kind==='pour'?28:kind==='wet'?44:kind==='picked'?120:kind==='regrown'?24:1);
    const gl=renderer.getContext();
    const program=renderer.properties.get(land.material).currentProgram.program;
    const state={linked:gl.getProgramParameter(program,gl.LINK_STATUS),
        mode:document.getElementById('graphics-mode').value,ratio:renderer.getPixelRatio(),
        viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,orientation:camera.quaternion.toArray(),fov:camera.fov,
        ripe:Array.from(earth.beds.values()).filter(b=>b.crop==='raspberry'&&earth.growth(b)>=1).length,
        wait:earth.waterWait(earth.bedAt(-17,31)),
        webgl:gl.getParameter(gl.VERSION),buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],
        pos:gpos.toArray(),camera:camera.position.toArray(),events,beds:earth.beds.size,
        pins:Array.from(document.querySelectorAll('.harvest-pin:not([hidden])'),e=>[e.offsetLeft,e.offsetTop,e.querySelector('img').getAttribute('src')]),
        planted:earth.bedAt(-17,31)?.planted,watered:!!earth.bedAt(-17,31)?.watered,picked:earth.quantity('raspberry'),
        busy:acts.busy,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
        error:gl.getError(),lost:gl.isContextLost(),can:[]};
    scene.traverseVisible(o=>{
        if(o.userData.tip?.isVector3)state.can.push(new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()).toArray())
    });
    return state;
};
window.readyCan=()=>{
    let loaded=false;
    scene.traverse(o=>{if(o.userData.tip?.isVector3&&o.children.some(c=>c.isGroup))loaded=true;});
    return loaded;
};
