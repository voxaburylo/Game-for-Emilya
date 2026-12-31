'use strict';

// Light from the whole sky, a soft tone curve and a fill light for rooms.
//
// Sky light: the diffuse light of a real sky photo (Poly Haven HDRI
// "kloofendal_48d_partly_cloudy", CC0) packed into 9 numbers per colour
// (spherical harmonics). The sun disc is cut out because the game has its own
// sun, and the panorama is turned so its bright side matches the game sun.
// It replaces the flat two-colour hemisphere light: walls facing away from the
// sun now get blue light from the sky above and warm light bounced off the
// ground. It costs nothing to download and almost nothing to draw, so phones
// get it too. (No sky reflections: making them with PMREMGenerator here
// switched off the sun's shadows.)
const skyLightSH=[
    [2.0627,2.1269,2.734],[.6615,1.1055,1.997],[.1969,.3441,.5964],[-.3732,-.526,-.8184],
    [-.6496,-.7145,-.936],[.5427,.5816,.7589],[-.3089,-.2769,-.3026],[-.3146,-.3467,-.4751],[-.2217,-.1164,-.0853]
];

// Khronos "PBR Neutral" tone curve: colours stay as painted up to bright
// highlights, so white walls stay white instead of turning grey (as ACES does).
THREE.ShaderChunk.tonemapping_pars_fragment=THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    /vec3 CustomToneMapping\( vec3 color \) \{[^}]*\}/,
    `vec3 CustomToneMapping( vec3 color ) {
        const float startCompression = 0.8 - 0.04;
        const float desaturation = 0.15;
        color *= toneMappingExposure;
        // Natural greens: grass and leaves in the textures are «acid» green next to
        // a photo sky. Where green clearly leads, move a third of the way to grey.
        float luma = dot( color, vec3( .2126, .7152, .0722 ) );
        float lead = clamp( ( color.g - max( color.r, color.b ) ) / ( color.g + 1e-4 ), 0., 1. );
        color = mix( vec3( luma ), color, 1. - .35 * lead );
        float x = min( color.r, min( color.g, color.b ) );
        float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
        // Ночью (weather.js поднимает экспозицию до 1.35) тёмное не проваливается в чёрное и
        // не становится «кислотным»: глаз в темноте видит цвета слабее, но различает предметы.
        float night = clamp( ( toneMappingExposure - 1. ) / .35, 0., 1. );
        offset *= 1. - .75 * night;
        float dim = night * ( 1. - smoothstep( .02, .3, luma ) );
        color = mix( color, vec3( luma ) * vec3( .72, .95, 1.45 ), .3 * dim );
        color -= offset;
        float peak = max( color.r, max( color.g, color.b ) );
        if ( peak < startCompression ) return color;
        float d = 1. - startCompression;
        float newPeak = 1. - d * d / ( peak + d - startCompression );
        color *= newPeak / peak;
        float g = 1. - 1. / ( desaturation * ( peak - newPeak ) + 1. );
        return mix( color, vec3( newPeak ), g );
    }`);

// Sky-coloured haze. Far hills fade into the colour of the sky behind them, not
// into one flat grey: pale at the horizon, bluer higher up (the same gradient as
// the sky photo, see walk/sky/). Only the height of the view ray is needed, so
// this is one extra number per vertex and a few operations per pixel.
THREE.ShaderChunk.fog_pars_vertex=THREE.ShaderChunk.fog_pars_vertex.replace('varying float vFogDepth;',
    'varying float vFogDepth;\n\tvarying vec2 vFogRay;');
THREE.ShaderChunk.fog_vertex=THREE.ShaderChunk.fog_vertex.replace('vFogDepth = - mvPosition.z;',
    'vFogDepth = - mvPosition.z;\n\tvFogRay = vec2( dot( viewMatrix[ 1 ].xyz, mvPosition.xyz ), length( mvPosition.xyz ) );');
THREE.ShaderChunk.fog_pars_fragment=THREE.ShaderChunk.fog_pars_fragment.replace('varying float vFogDepth;',
    'varying float vFogDepth;\n\tvarying vec2 vFogRay;');
THREE.ShaderChunk.fog_fragment=THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',
    `float fogRise = clamp( vFogRay.x / max( vFogRay.y, 1e-3 ), 0., 1. );
	float fogLow = clamp( ( .30 - fogRise ) / .32, 0., 1. );
	fogLow = max( .85 * pow( fogLow * fogLow * ( 3. - 2. * fogLow ), 1.6 ), clamp( ( .02 - fogRise ) / .04, 0., 1. ) );
	// Выше по лучу дымка синеет, как небо на фото: доля от fogColor, поэтому ночью и на закате
	// она темнеет вместе с ним. Серая и тёплая дымка (тучи, закат) в синий не уходит.
	// Туман считается уже после перевода цвета в экранный, доли переводятся туда же.
	float fogBlue = clamp( ( ( fogColor.b - fogColor.r ) / max( fogColor.b, 1e-4 ) - .06 ) / .05, 0., 1. );
	vec3 fogTop = linearToOutputTexel( vec4( mix( vec3( .8 ), vec3( .339, .459, .714 ), fogBlue ), 1. ) ).rgb;
	vec3 fogSky = mix( fogColor * linearToOutputTexel( vec4( vec3( .87 ), 1. ) ).r, fogColor * fogTop, smoothstep( .05, .38, fogRise ) );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( fogSky, fogColor, fogLow ), fogFactor );`);

function createSkyLight(THREE,scene,renderer,{sky,sun,earth,mobile=false}={}){
    renderer.toneMapping=THREE.CustomToneMapping;
    renderer.toneMappingExposure=1;

    // Sky light. The side-to-side part is softened a little so no wall is left dull.
    const probe=new THREE.LightProbe();
    probe.sh.coefficients.forEach((c,i)=>{
        const k=i===0?1:i===1?.9:.7;
        c.fromArray(skyLightSH[i]).multiplyScalar(k);
    });
    probe.intensity=.75;
    scene.add(probe);
    const hemisphere=scene.children.find(light=>light.isHemisphereLight);
    if(hemisphere)hemisphere.intensity=.3;   // a little green from the grass under eaves
    // Sun a bit stronger so sunlit walls are near white and shadows keep their shape.
    if(sun)sun.intensity=3;

    // «White» covers and bricks are dark in their photos: bring them up to a real white.
    const brighter={'wall-cover:white_plaster_02':1.5,'wall-cover:castle_brick_02_white':1.3,'wall-cover:beige_wall_001':1.2,'wall-white-brick':1.12};
    const seen=new WeakSet();
    function tune(){
        scene.traverse(o=>{
            if(!o.isMesh)return;
            const lift=brighter[o.name];
            // A fading storey shows [original, translucent copy]; the copy is cloned from the lifted original.
            const m=Array.isArray(o.material)?o.material[0]:o.material;
            if(lift&&!seen.has(m)){seen.add(m);m.color.multiplyScalar(lift);}
        });
    }

    // Room light: a soft lamp under the ceiling of the house you are in, or of the
    // house you look into with the walls lowered. It switches on and off smoothly.
    const lamp=new THREE.PointLight(0xfff0dc,0,8,1.4);
    lamp.castShadow=false;scene.add(lamp);
    let level=0,scan=0,house=null,houseCell='';
    function findHouse(x,z){
        const start=earth?.foundationAt(Math.round(x),Math.round(z));
        if(!start)return null;
        const key=start.x+','+start.z+':'+earth.revision;
        if(key===houseCell)return house;
        houseCell=key;
        // The floor cells joined to this one make the house; keep it small for speed.
        const queue=[start],seenCells=new Set([start.x+','+start.z]);
        let x0=start.x,x1=start.x,z0=start.z,z1=start.z;
        while(queue.length&&seenCells.size<160){
            const c=queue.pop();
            x0=Math.min(x0,c.x);x1=Math.max(x1,c.x);z0=Math.min(z0,c.z);z1=Math.max(z1,c.z);
            for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
                const n=earth.foundationAt(c.x+dx,c.z+dz),k=(c.x+dx)+','+(c.z+dz);
                if(n&&!seenCells.has(k)&&n.deck===start.deck){seenCells.add(k);queue.push(n);}
            }
        }
        house={x:(x0+x1)/2,z:(z0+z1)/2,deck:start.deck,size:Math.hypot(x1-x0+1,z1-z0+1)/2};
        return house;
    }
    // room: the city building you are inside, {x,z,y,size}; its lamps are on in the evening.
    function update(dt,focus,room=null){
        scan-=dt;
        if(scan<=0){scan=2;tune();}
        let want=room?1:0;
        if(room&&house!==room){house=room;houseCell='';}
        const lowered=globalThis.loweredWalls?.size>0;
        if(!room&&earth?.walls.size){
            const h=findHouse(focus.x,focus.z);
            if(h)want=1;
            else if(lowered&&house&&Math.hypot(focus.x-house.x,focus.z-house.z)<house.size+6)want=1;
        }
        level+=(want-level)*Math.min(1,dt*3);
        if(level<.01||!house){lamp.intensity=0;return;}
        lamp.position.set(house.x,house.deck+(house.high||2.25),house.z);
        lamp.distance=house.size+2.5;
        lamp.intensity=level*(5+house.size*1.5)*(house.power||1);
    }
    return {update,probe,lamp};
}
