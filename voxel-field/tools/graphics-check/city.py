"""Repeatable offline city views. Use --views shop old-town avenue outside --prime --rotate."""
import capture
import sys

capture.VIEWS.update({
    'shop': [46, -2, 3.14, .38, .68, [46, 14.1, 4.2, 46, 10.65, -4.5]],
    'old-town': [36, -45, 3.14, .24, .65, [36, 13.9, -37, 36, 13.2, -66]],
    'avenue': [55, 6, -1.57, .38, .8, [63, 16, 7, 35, 11.4, 5]],
    'outside': [78, 10.8, 0, .38, .68, [78, 14.5, 2, 78, 12, 14]],
})
original = capture.instrument
original_validate = capture.validate


# Only in the instrumented checkout. Both renders use the same simulation
# step, shader uniforms, decoded assets, camera and shadow casters.
CONTROL = """
let cityFiltering=true;
const staticFilter=cityStaticView;
cityStaticView=(...args)=>{
    const select=staticFilter(...args);
    return (frustum,mask,shadow)=>select(cityFiltering?frustum:null,mask,shadow);
};
"""

PIXEL_CHECK = """
window.compareCity=()=>{
    const gl=renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const drawCall=renderer.renderBufferDirect;
    function draw(filtered){
        cityFiltering=filtered;
        const colour=[],shadows=[];
        renderer.renderBufferDirect=function(cam,s,g,m,obj,group){
            (cam===camera?colour:shadows).push([obj.id,g.id,g.drawRange.start,g.drawRange.count,obj.count]);
            return drawCall.apply(this,arguments);
        };
        city.updateView(resident.position,sun);
        landscape.begin(camera);
        try{
            renderer.shadowMap.needsUpdate=true;
            renderer.render(scene,camera);
            const data=new Uint8Array(w*h*4);
            gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
            return {rgba:new Uint32Array(data.buffer),calls:renderer.info.render.calls,colour,shadows};
        }finally{landscape.end();renderer.renderBufferDirect=drawCall;}
    }
    function differences(a,b,samples){
        let count=0;
        for(let i=0;i<a.rgba.length;i++)if(a.rgba[i]!==b.rgba[i]){
            if(samples.length<6)samples.push([i%w,h-1-Math.floor(i/w),a.rgba[i].toString(16),b.rgba[i].toString(16)]);
            count++;
        }
        return count;
    }
    // Resident LOD selects its index range in the colour pass, after the
    // shadows. Let both passes see the same range after a camera jump.
    let a=draw(false);
    const samples=[],warmup=[],warmupChanged=[];
    if(renderer.shadowMap.enabled){
        // Establish repeatability *before* enabling culling. Keep the actual
        // comparison one-shot and exact, including when the control is noisy.
        for(let i=0;i<4;i++){
            const next=draw(false);
            const delta=differences(a,next,warmup);
            warmupChanged.push(delta);
            a=next;
            if(!delta)break;
        }
    }
    const b=draw(true);
    const result={full:a.calls,filtered:b.calls,changed:differences(a,b,samples),
        warmupChanged,glError:gl.getError()};
    if(result.changed){
        result.samples=samples;result.warmup=warmup;
        result.sameColour=JSON.stringify(a.colour)===JSON.stringify(b.colour);
        result.sameShadow=JSON.stringify(a.shadows)===JSON.stringify(b.shadows);
        const again=draw(true);
        result.repeat=[];result.repeatChanged=differences(b,again,result.repeat);
    }
    return result;
};
"""
original_primed = capture.primed_view
check_pixels = '--check-city' in sys.argv


def compare_city(page, view):
    state = original_primed(page, view)
    pair = state['cityPixels'] = page.evaluate('compareCity()')
    print('City filters', pair, flush=True)
    if pair['warmupChanged'] and pair['warmupChanged'][-1]:
        raise RuntimeError(f'Unstable control frames before culling {pair}')
    if pair['changed'] or pair['glError'] or pair['filtered'] > pair['full']:
        raise RuntimeError(f'Unexpected city comparison {pair}')
    return state


def instrument(root):
    source = original(root)
    if check_pixels:
        source = source.replace('window.captureView =', PIXEL_CHECK + 'window.captureView =')
        source = "'use strict';" + CONTROL + source
    return source.replace('window.captureView =', """
    const buildings = new Map(cityPlan.layout.items.map(o=>[o.id,o.s||o.m||o.t]));
    const draws = {};
    const draw = renderer.renderBufferDirect;
    renderer.renderBufferDirect = function(cam,s,g,m,obj) {
        if (cam === camera) {
            let node = obj;
            while (node && !node.userData.cityItem) node=node.parent;
            if (node) {
                const key=buildings.get(node.userData.cityItem);
                draws[key]=(draws[key]||0)+1;
            }
        }
        return draw.apply(this,arguments);
    };
    window.captureView = """).replace('detailCamera = detail;', """
        for(const key of Object.keys(draws)) delete draws[key];
        detailCamera = detail;
    """).replace('mobile, terrain, grass,', """
        mobile, terrain, grass, draws, textures:renderer.info.memory.textures,
        programs:renderer.info.programs.length, rooms:city.doors.filter(d=>d.room).map(d=>d.b.s),
    """)


def validate(state, viewport, device, args, name):
    original_validate(state, viewport, device, args, name)
    # A stalled queue or a missing asset must not appear as a rendering gain.
    if args.prime and state['player'][::2] == capture.VIEWS['shop'][:2]:
        assets = state['assets']
        if not any(path.endswith('/wooden_display_shelves_01.gltf') for path in assets['models']):
            state['errors'].append('Missing market shelves')
        if len(assets['art']) < 2:
            state['errors'].append('Missing gallery textures')


if __name__ == '__main__':
    if check_pixels:
        sys.argv.remove('--check-city')
        if '--prime' not in sys.argv:
            sys.argv.append('--prime')
        capture.primed_view = compare_city
    capture.instrument = instrument
    capture.validate = validate
    capture.main()
