'use strict';
// A local shower is opt-in and cosmetic outside the editable height field.
// Water is transient. Neither elapsed time nor a wet save can change plot heights.
function soilWeather(earth,ground,water,hard,home){
    let moisture=0,rain=false,mode='auto';
    const clamp=v=>Math.min(1,Math.max(0,v));
    function set(value){
        mode=['rain','clear','after'].includes(value)?value:'auto';
        rain=mode==='rain';
        if(mode==='after')moisture=1;
    }
    function step(dt){
        if(dt>0)moisture=clamp(moisture+dt*(rain?1/18:-1/95));
    }
    function eligible(x,z){
        const c=earth.landscapeAt(x,z);
        return home(x,z)&&!earth.stairAt(x,z)&&!earth.bedAt(x,z)&&!hard(x,z)&&
            (!c||c.type==='path'&&['dirtPath','gravelPath'].includes(c.material));
    }
    // Compare the basin to the lowest spill point along each axis.
    // A trough can hold water even if it is open along the tyre direction.
    function basin(x,z){
        if(!eligible(x,z))return 0;
        const y=ground(x,z);
        if(y<water+.09||y>36)return 0;
        const a=ground(x-.64,z),b=ground(x+.64,z),c=ground(x,z-.64),d=ground(x,z+.64);
        const slope=Math.hypot(a-b,c-d)/1.28;
        const hollow=Math.max(0,Math.min(a,b,c,d)-y);
        const rut=earth.rutAt(x,z);
        const bank=Math.max(0,Math.max(Math.min(a,b),Math.min(c,d))-y);
        return clamp((.145-slope)/.092)*clamp(hollow*38+Math.min(rut*24,.35+bank*24));
    }
    function puddleAt(x,z){
        return moisture>.3?clamp((basin(x,z)*moisture-.30)*2.6):0;
    }
    return {set,step,basin,puddleAt,moistureAt:(x,z)=>moisture&&eligible(x,z)?moisture:0,
        get rain(){return rain;},get wet(){return moisture;},get mode(){return mode;}};
}

function attachSoilWeather(THREE,scene,earth,field,ground,water,world,pixels,bedMap,sun){
    const weather=soilWeather(earth,ground,water,
        (x,z)=>cityPlan.paved(x,z)||cityPlan.deck(x,z)!=null||globalThis.fishingPiers?.deckAt(x,z)!=null,
        field.home);
    const select=document.getElementById('soil-weather');
    select.closest('label').hidden=false;
    function change(){weather.set(select.value);}
    select.addEventListener('change',change);change();
    earth.moistureAt=weather.moistureAt;earth.puddleAt=weather.puddleAt;
    earth.skyWeather=()=>weather.mode==='auto'?undefined:weather.rain?'rain':'sunny';
    const amount={value:0},storm={value:0},clock={value:0},focus={value:new THREE.Vector3()};
    earth.waterCapacity=weather.basin;
    earth.soilWet=amount;
    const drySun=sun.intensity,dryFog=scene.fog.color.clone(),overcast=new THREE.Color(0x99afbd);
    // Write only the spare alpha channel of the existing bed texture. Evaluate
    // the local mask in small batches and refresh when levelling or digging.
    let key='',pending=[],seen=new Set(),version='',drops=null;
    const wetPixels=new Set();
    function refresh(x,z,eco){
        const u=Math.round(x/4)*4,v=Math.round(z/4)*4,next=u+','+v,rev=earth.terrainRevision+':'+earth.revision;
        let dirty=false;
        if(key!==next){
            // Evict only the live alpha values; an old neighbourhood must not
            // flash wet while rebuilding after a teleport or levelling edit.
            for(const k of wetPixels){
                const slot=(k-3)/4;
                const i=world.x+slot%world.width,j=world.z+Math.floor(slot/world.width);
                if(Math.abs(i-u)<=13&&Math.abs(j-v)<=13)continue;
                pixels[k]=0;wetPixels.delete(k);dirty=true;
            }
        }
        if(key!==next||version!==rev){
            const previous=version===rev?seen:new Set();
            key=next;version=rev;seen=new Set();pending=[];
            for(let j=v-13;j<=v+13;j++)for(let i=u-13;i<=u+13;i++){
                const a=i-world.x,b=j-world.z;
                if(a<0||b<0||a>=world.width||b>=world.depth)continue;
                const k=4*(b*world.width+a)+3;
                if(previous.has(k)){seen.add(k);continue;}
                pending.push({i,j,k,d:(i-x)**2+(j-z)**2});
            }
            pending.sort((a,b)=>b.d-a.d);
        }
        for(let n=eco?36:72;n>0&&pending.length;n--){
            const {i,j,k}=pending.pop(),value=Math.round(255*weather.basin(i,j));
            seen.add(k);
            if(pixels[k]!==value){
                if(value)wetPixels.add(k);else wetPixels.delete(k);
                pixels[k]=value;dirty=true;
            }
        }
        if(dirty)bedMap.needsUpdate=true;
    }
    function rainLines(){
        const g=new THREE.BufferGeometry(),a=[];
        for(let i=1;i<=510;i++){
            const x=(i*.754877666%1-.5)*19,z=(i*.569840291%1-.5)*19,y=i*.618033989%1;
            a.push(x,y,z,x,y+1,z);
        }
        g.setAttribute('position',new THREE.Float32BufferAttribute(a,3));
        const m=new THREE.ShaderMaterial({uniforms:{focus,clock},transparent:true,depthWrite:false,
            vertexShader:`uniform vec3 focus;uniform float clock;
                void main(){float h=fract(fract(position.y)-clock*1.12)*10.;
                vec3 p=focus+vec3(position.x-.09*h,h+floor(position.y)*.22,position.z);
                gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
            fragmentShader:'void main(){gl_FragColor=vec4(.78,.87,.96,.32);}'});
        const lines=new THREE.LineSegments(g,m);
        lines.userData.skipSunCast=true;lines.frustumCulled=false;scene.add(lines);
        return lines;
    }
    function update(dt,p,eco,inside){
        weather.step(dt);
        if(weather.mode==='after'&&weather.wet===0){select.value='clear';change();}
        amount.value=weather.wet;
        storm.value+=(Number(weather.rain)-storm.value)*(-Math.expm1(-dt*1.7));
        clock.value=(clock.value+dt)%250;
        focus.value.copy(p);
        if(weather.rain&&!drops)drops=rainLines();
        if(drops){
            drops.visible=weather.rain&&!inside&&!earth.foundationAt(p.x,p.z);
            drops.geometry.setDrawRange(0,eco?384:1020);
            sun.intensity=drySun*(1-storm.value*.35);
            scene.fog.color.copy(dryFog).lerp(overcast,storm.value);
        }
        if(weather.wet>.01)refresh(p.x,p.z,eco);
    }
    function apply(shader,valley){
        Object.assign(shader.uniforms,{rainWet:amount,rainFocus:focus,rainTime:clock,rainStorm:storm});
        shader.fragmentShader='uniform float rainWet,rainTime,rainStorm; uniform vec3 rainFocus;\n'+shader.fragmentShader.replace(
            '#include <color_fragment>',`#include <color_fragment>
            if(rainWet>.001){
                float soilWet=rainWet*(.92+.08*sin(soilXZ.x*.8+soilXZ.y*.71));
                diffuseColor.rgb*=mix(vec3(1.),vec3(.55,.60,.66),soilWet);
                ${valley?`
                float rainRange=distance(soilXZ,rainFocus.xz);
                if(rainRange<10. && !working && bedData.r<.5 && landIncline<.018){
                    vec2 ij=floor(cell-.5)+.5,f=fract(cell-.5),q=vec2(${world.width}.0,${world.depth}.0);
                    float basin=mix(mix(texture2D(bedMap,ij/q).a,texture2D(bedMap,(ij+vec2(1.,0.))/q).a,f.x),
                                    mix(texture2D(bedMap,(ij+vec2(0.,1.))/q).a,texture2D(bedMap,(ij+1.)/q).a,f.x),f.y);
                    float pool=smoothstep(.29,.58,rainWet*basin+grit*.14+micro*.06)*(1.-smoothstep(7.,10.,rainRange));
                    vec3 viewDir=normalize(cameraPosition-vec3(soilXZ.x,landY,soilXZ.y));
                    float gloss=pow(1.-abs(viewDir.y),3.);
                    float wave=.04*sin(soilXZ.x*18.+soilXZ.y*23.+rainTime*4.)*rainStorm;
                    vec3 skyTint=mix(vec3(.22,.32,.38),vec3(.54,.68,.80),gloss)+wave;
                    diffuseColor.rgb=mix(diffuseColor.rgb,skyTint,pool*(.52+.32*gloss));
                }`:''}
            }`);
    }
    return {update,apply,weather,focus};
}
