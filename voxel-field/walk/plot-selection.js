'use strict';

let gardenSoundEnabled=true;
try{gardenSoundEnabled=localStorage.getItem('riverside.garden.sound')!=='false';}catch{}
// Cell boundaries remain aligned to half-metres while the outer marquee catches
// up with the finger. This overlay samples the ground in its existing draw call.
function createPlotSelection(){
    const bounds=new Float32Array(4),goal=new Float32Array(4);
    const uniforms={plotRect:{value:bounds},plotAlpha:{value:0},plotFlash:{value:0},plotHeight:{value:720}};
    const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let anchor=null,last=null,state='off',age=0,fadeStart=0,context=null,lastTick=-1;
    let brush=null,brushVersion=0;
    function showBrush(next){brush=next;brushVersion++;}
    let previewDeck=null,blocked=false,wall=null,handles=null,handleVersion=0;
    // One ghost wall, or a list of them (the outline of a planned room).
    function previewWall(line){wall=Array.isArray(line)?(line.length?line:null):line;}
    // Double arrows in the middle of walls that can be moved («Комната» tool).
    function showHandles(list){handles=list&&list.length?list:null;handleVersion++;}
    function previewFoundation(y,invalid){previewDeck=y;blocked=invalid;}
    // Одна точка на доступную клетку, значок смещён с центра ростка.
    // Запас больше всей домашней карты. Для нештатного размера не показываем
    // обманчивый частичный список. Рамка остаётся видна как обычно.
    const maxMarks=16384,offset=.19,icons=[];
    let cells=null,markKind=0,markVersion=0;
    function previewCells(items,destructive=false){
        cells=state==='active'&&items?.length&&items.length<=maxMarks?items:null;
        markKind=destructive?1:0;markVersion++;
    }
    function icon(){
        if(icons[markKind])return icons[markKind];
        const image=document.createElement('canvas');image.width=image.height=64;
        const pen=image.getContext('2d');
        pen.beginPath();pen.arc(32,32,29,0,Math.PI*2);
        pen.fillStyle=markKind?'#b95724':'#177458';pen.fill();
        pen.lineWidth=4;pen.strokeStyle=markKind?'#ffe1aa':'#bff8d9';pen.stroke();
        pen.beginPath();pen.lineWidth=8;pen.lineCap=pen.lineJoin='round';pen.strokeStyle='#ffffff';
        if(markKind){pen.moveTo(18,32);pen.lineTo(46,32);}
        else{pen.moveTo(17,33);pen.lineTo(28,43);pen.lineTo(47,21);}
        pen.stroke();icons[markKind]=image;return image;
    }
    function rectangle(x,z){
        goal[0]=Math.min(anchor.x,x)-.5;goal[1]=Math.min(anchor.z,z)-.5;
        goal[2]=Math.max(anchor.x,x)+.5;goal[3]=Math.max(anchor.z,z)+.5;
    }
    function unlock(){
        const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
        if(!Audio)return;
        try{
            if(!context||context.state==='closed')context=new Audio();
            if(context.state==='suspended')context.resume().catch(()=>{});
        }catch{context=null;}
    }
    function note(hz,delay,length,gain,type='sine'){
        if(!gardenSoundEnabled||!context||context.state==='closed')return;
        const t=context.currentTime+delay;
        const oscillator=context.createOscillator(),level=context.createGain();
        oscillator.type=type;oscillator.frequency.value=hz;
        level.gain.setValueAtTime(.00001,t);
        level.gain.exponentialRampToValueAtTime(gain,t+.008);
        level.gain.exponentialRampToValueAtTime(.00001,t+length);
        oscillator.connect(level);level.connect(context.destination);
        oscillator.onended=()=>{oscillator.disconnect();level.disconnect();};
        oscillator.start(t);oscillator.stop(t+length+.01);
    }
    function begin(p){
        if(!p)return;
        cells=null;
        anchor={x:Math.round(p.x),z:Math.round(p.z)};last={...anchor};
        rectangle(last.x,last.z);bounds.set(goal);
        age=0;state='active';uniforms.plotAlpha.value=reduced?1:.30;uniforms.plotFlash.value=0;
        unlock();note(523.25,.002,.085,.026,'triangle');lastTick=context?.currentTime??0;
    }
    function drag(p){
        if(!p||state!=='active')return;
        const x=Math.round(p.x),z=Math.round(p.z);
        if(x===last.x&&z===last.z)return;
        last={x,z};rectangle(x,z);
        if(context&&context.currentTime-lastTick>.07){
            const tones=[523.25,587.33,659.25,783.99];
            note(tones[(Math.abs(x-anchor.x)+Math.abs(z-anchor.z))%4],.003,.060,.018);
            lastTick=context.currentTime;
        }
    }
    function finish(){
        previewDeck=null;cells=null;
        if(state!=='active')return;
        age=0;fadeStart=uniforms.plotAlpha.value=Math.max(.78,uniforms.plotAlpha.value);
        state='confirmed';
        note(392,.003,.18,.023);note(493.88,.024,.19,.022);note(659.25,.052,.24,.022);
    }
    function cancel(){
        previewDeck=null;cells=null;
        if(state==='off'||state==='cancelled')return;
        age=0;fadeStart=uniforms.plotAlpha.value;state='cancelled';uniforms.plotFlash.value=0;
    }
    function smooth(t){const s=Math.max(0,Math.min(1,t));return s*s*(3-2*s);}
    function update(dt){
        if(state==='off')return;
        age+=Math.max(0,dt);
        const follow=reduced?1:1-Math.exp(-42*Math.max(0,dt));
        for(let i=0;i<4;i++)bounds[i]+=(goal[i]-bounds[i])*follow;
        uniforms.plotHeight.value=Math.max(1,globalThis.innerHeight||720);
        if(state==='active'){
            uniforms.plotAlpha.value=reduced?1:.30+.70*smooth(age/.12);return;
        }
        const confirm=state==='confirmed',hold=confirm&&!reduced?.10:0;
        const fade=reduced?.10:confirm?.32:.13;
        uniforms.plotFlash.value=confirm&&!reduced?Math.sin(Math.PI*Math.min(1,age/.22)):0;
        uniforms.plotAlpha.value=fadeStart*(1-smooth((age-hold)/fade));
        if(age>=hold+fade){state='off';uniforms.plotAlpha.value=0;uniforms.plotFlash.value=0;}
    }
    function applyShader(shader){
        Object.assign(shader.uniforms,uniforms);
        shader.fragmentShader=`
            uniform vec4 plotRect;
            uniform float plotAlpha,plotFlash,plotHeight;
            float plotDistance(vec2 p){
                vec2 d=abs(p-.5*(plotRect.xy+plotRect.zw))-.5*(plotRect.zw-plotRect.xy);
                return length(max(d,0.))+min(max(d.x,d.y),0.);
            }
        `+shader.fragmentShader.replace('#include <opaque_fragment>',`
            if(plotAlpha>.001){
                float edge=plotDistance(soilXZ);
                if(edge<.37){
                    // Perspective pixel footprint derived from clip-space w; no
                    // shader derivatives or extra textures are needed on mobile.
                    float aa=clamp(1./(max(.012,gl_FragCoord.w)*plotHeight),.006,.095);
                    float border=max(.027,aa*1.12)+plotFlash*.018;
                    float inside=1.-smoothstep(-aa,aa,edge);
                    float outline=1.-smoothstep(border,border+aa,abs(edge));
                    float soft=1.-smoothstep(.022,.095+aa,abs(plotDistance(soilXZ-vec2(.036,-.060))));
                    vec2 local=fract(soilXZ+.5);
                    vec2 d=min(local,1.-local);
                    float grid=1.-smoothstep(0.,max(.014,.72*aa)+aa,min(d.x,d.y));
                    outgoingLight*=1.-plotAlpha*(.30*soft+.15*(1.-smoothstep(border,border+.045+aa,abs(edge))));
                    outgoingLight=mix(outgoingLight,vec3(.91,.96,.91),plotAlpha*inside*(.088+.12*plotFlash));
                    outgoingLight=mix(outgoingLight,vec3(.93,.97,.95),plotAlpha*.62*grid*inside);
                    outgoingLight=mix(outgoingLight,vec3(1.,1.,.98),plotAlpha*outline*.98);
                }
            }
            #include <opaque_fragment>
        `);
    }
    // The terrain shader is hidden by built surfaces. Trace their selected
    // cell edges on top as well, including where borders cross a slope.
    function builtGrid(scene,earth,ground){
        const material=new THREE.LineBasicMaterial({color:0xf5fff8,transparent:true,depthTest:false,depthWrite:false});
        const lines=new THREE.LineSegments(new THREE.BufferGeometry(),material);
        lines.renderOrder=20;lines.frustumCulled=false;lines.visible=false;scene.add(lines);
        const cursor=new THREE.LineSegments(new THREE.BufferGeometry(),material.clone());
        cursor.frustumCulled=false;cursor.renderOrder=21;cursor.visible=false;scene.add(cursor);
        const ghost=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({
            transparent:true,opacity:.32,depthWrite:false
        }));
        ghost.visible=false;ghost.renderOrder=19;scene.add(ghost);
        const wallGhosts=[];
        function wallGhost(i){
            while(wallGhosts.length<=i){
                const m=new THREE.Mesh(ghost.geometry,ghost.material.clone());
                m.visible=false;m.renderOrder=19;scene.add(m);wallGhosts.push(m);
            }
            return wallGhosts[i];
        }
        // A flat double arrow, drawn over everything so it shows through walls.
        const arrowShape=new THREE.Shape(
            [[-.62,0],[-.3,-.24],[-.3,-.09],[.3,-.09],[.3,-.24],[.62,0],[.3,.24],[.3,.09],[-.3,.09],[-.3,.24]].map(([x,y])=>new THREE.Vector2(x,y)));
        const arrowGeometry=new THREE.ShapeGeometry(arrowShape);arrowGeometry.rotateX(Math.PI/2);
        const arrowMaterial=new THREE.MeshBasicMaterial({color:0xffb347,side:THREE.DoubleSide,transparent:true,opacity:.95,depthTest:false,depthWrite:false});
        const arrows=[];let arrowVersion=-1;
        function updateHandles(){
            if(arrowVersion===handleVersion&&!globalThis.loweredWalls?.size)return;
            arrowVersion=handleVersion;
            const list=handles||[];
            while(arrows.length<list.length){const m=new THREE.Mesh(arrowGeometry,arrowMaterial);m.renderOrder=22;m.frustumCulled=false;scene.add(m);arrows.push(m);}
            arrows.forEach((m,i)=>{
                const h=list[i];m.visible=!!h;if(!h)return;
                const low=globalThis.loweredWalls?.has(h.key);
                m.position.set(h.x,h.deck+(low?.6:1.35),h.z);
                m.rotation.y=h.axis==='x'?Math.PI/2:0;
            });
        }
        let lastBrush=-1;
        function updateBrush(){
            cursor.visible=!!brush;
            if(!brush||lastBrush===brushVersion)return;
            lastBrush=brushVersion;
            const points=[],path=brush.points,end=path[path.length-1];
            const add=(x,z)=>points.push(x,ground(x,z)+.09,z);
            for(let i=0;i<48;i++){
                for(const n of [i,i+1]){
                    const a=n*Math.PI/24;
                    add(end.x+brush.radius*Math.cos(a),end.z+brush.radius*Math.sin(a));
                }
            }
            for(let i=1;i<path.length;i++){
                const a=path[i-1],b=path[i];add(a.x,a.z);add(b.x,b.z);
            }
            cursor.geometry.dispose();cursor.geometry=new THREE.BufferGeometry();
            cursor.geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
        }
        // Один пакет точек в экранной плоскости. Высоты пересчитываем при
        // смене выбора или рельефа, а не при каждом движении камеры.
        let marks,lastMarks=-1,lastTerrain;
        const textures=[];
        function updateMarks(){
            if(!cells){if(marks)marks.visible=false;return;}
            if(!marks){
                const g=new THREE.BufferGeometry();
                g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(maxMarks*3),3).setUsage(THREE.DynamicDrawUsage));
                marks=new THREE.Points(g,new THREE.PointsMaterial({
                    size:.64,transparent:true,depthWrite:false,depthTest:false,fog:false,toneMapped:false
                }));
                marks.frustumCulled=false;marks.renderOrder=23;scene.add(marks);
            }
            marks.visible=true;
            if(lastMarks===markVersion&&lastTerrain===earth.terrainRevision)return;
            lastMarks=markVersion;lastTerrain=earth.terrainRevision;
            const texture=textures[markKind]??=new THREE.CanvasTexture(icon());
            texture.colorSpace=THREE.SRGBColorSpace;marks.material.map=texture;
            const points=marks.geometry.attributes.position;
            for(let i=0;i<cells.length;i++){
                const x=cells[i].x+offset,z=cells[i].z+offset;
                points.setXYZ(i,x,ground(x,z)+.06,z);
            }
            points.clearUpdateRanges();points.addUpdateRange(0,3*cells.length);points.needsUpdate=true;
            marks.geometry.setDrawRange(0,cells.length);
        }
        let previous='';
        return ()=>{
            const wallList=Array.isArray(wall)?wall:wall?[wall]:[];
            ghost.visible=previewDeck!==null;
            wallList.forEach((w,i)=>{
                const g=wallGhost(i);g.visible=true;
                g.scale.set(w.width+.012,wallHeight+.012,w.depth+.012);
                g.position.set(w.x,w.deck+wallHeight/2,w.z);
                g.material.color.setHex(w.invalid||w.remove?0xd7614e:0xa5ddb6);
            });
            for(let i=wallList.length;i<wallGhosts.length;i++)wallGhosts[i].visible=false;
            updateHandles();
            if(ghost.visible){
                ghost.scale.set(goal[2]-goal[0],1,goal[3]-goal[1]);
                ghost.position.set((goal[2]+goal[0])/2,previewDeck-.49,(goal[3]+goal[1])/2);
                ghost.material.color.setHex(blocked?0xc44736:0xa5ddb6);
            }
            updateBrush();updateMarks();
            const alpha=uniforms.plotAlpha.value;
            if(alpha<=.001){lines.visible=false;return;}
            const key=goal.join(',')+'/'+earth.revision;
            if(previous!==key){
                previous=key;
                const points=[];
                for(const tile of earth.landscape.values()){
                    const {x,z}=tile;
                    if(x<goal[0]||x>goal[2]||z<goal[1]||z>goal[3])continue;
                    const rim=[[x-.5,z-.5],[x+.5,z-.5],[x+.5,z+.5],[x-.5,z+.5]];
                    for(let i=0;i<4;i++){
                        const [ax,az]=rim[i],[bx,bz]=rim[(i+1)%4];
                        points.push(ax,(tile.deck??ground(ax,az))+.04,az,bx,(tile.deck??ground(bx,bz))+.04,bz);
                    }
                }
                lines.geometry.dispose();lines.geometry=new THREE.BufferGeometry();
                lines.geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
            }
            lines.visible=lines.geometry.attributes.position.count>0;material.opacity=.88*alpha;
        };
    }
    function drawMap(ctx){
        for(const w of Array.isArray(wall)?wall:wall?[wall]:[]){
            ctx.fillStyle=w.invalid||w.remove?'#da6651':'#9ce9b6';
            ctx.fillRect(w.x-w.width/2,w.z-w.depth/2,w.width,w.depth);
        }
        if(brush){
            const path=brush.points,end=path[path.length-1];
            ctx.save();ctx.lineWidth=.12;ctx.strokeStyle='#f7fff4';ctx.fillStyle='rgba(230,254,220,.17)';
            ctx.beginPath();ctx.arc(end.x,end.z,brush.radius,0,Math.PI*2);ctx.fill();ctx.stroke();
            ctx.beginPath();ctx.moveTo(path[0].x,path[0].z);
            for(const p of path)ctx.lineTo(p.x,p.z);
            ctx.stroke();ctx.restore();
        }
        if(previewDeck!==null){
            ctx.save();ctx.fillStyle=blocked?'rgba(195,67,50,.38)':'rgba(126,192,141,.32)';
            ctx.fillRect(goal[0],goal[1],goal[2]-goal[0],goal[3]-goal[1]);ctx.restore();
        }
        const alpha=uniforms.plotAlpha.value;if(alpha<.001)return;
        const [x,z,r,t]=bounds,w=r-x,h=t-z,flash=uniforms.plotFlash.value;
        ctx.save();ctx.globalAlpha*=alpha;ctx.lineJoin='round';
        ctx.strokeStyle='rgba(24,35,27,.13)';
        for(const [offset,width] of [[.075,.30],[.05,.21],[.027,.13]]){
            ctx.lineWidth=width;ctx.strokeRect(x+offset,z-offset,w,h);
        }
        ctx.fillStyle='rgba(241,251,241,'+(.10+flash*.12)+')';ctx.fillRect(x,z,w,h);
        ctx.save();ctx.beginPath();ctx.rect(x,z,w,h);ctx.clip();
        ctx.lineWidth=.075;ctx.strokeStyle='rgba(250,255,249,.70)';ctx.beginPath();
        for(let u=Math.ceil(x-.5)+.5;u<r;u++){ctx.moveTo(u,z);ctx.lineTo(u,t);}
        for(let v=Math.ceil(z-.5)+.5;v<t;v++){ctx.moveTo(x,v);ctx.lineTo(r,v);}
        ctx.stroke();ctx.restore();
        ctx.strokeStyle='rgba(255,255,252,.97)';ctx.lineWidth=.155+.055*flash;ctx.strokeRect(x,z,w,h);ctx.restore();
        if(cells){
            // Штамп остаётся вертикальным и на повёрнутой карте.
            const m=ctx.getTransform(),scale=Math.hypot(m.a,m.b),image=icon();
            const size=Math.min(.58*scale,Math.max(8,.31*scale));
            ctx.save();ctx.resetTransform();
            for(const cell of cells){
                const u=cell.x+offset,v=cell.z+offset;
                const px=m.a*u+m.c*v+m.e-size/2,py=m.b*u+m.d*v+m.f-size/2;
                if(px+size>0&&py+size>0&&px<ctx.canvas.width&&py<ctx.canvas.height)
                    ctx.drawImage(image,px,py,size,size);
            }
            ctx.restore();
        }
    }
    return {showBrush,previewCells,previewWall,showHandles,previewFoundation,begin,drag,finish,cancel,update,applyShader,drawMap,builtGrid};
}
