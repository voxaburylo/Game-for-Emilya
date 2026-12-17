'use strict';
// Paint directly into the existing sign texture. No asynchronous assets, new
// materials or changes to the dimensions of collision geometry.
globalThis.WalkSigns=(()=>{
    function text(g,t,size,x,y,width,color='#193e33'){
        g.fillStyle=color;g.textAlign='center';g.textBaseline='middle';
        g.font='800 '+size+'px system-ui,sans-serif';
        const fit=Math.min(size,Math.floor(size*width/Math.max(1,g.measureText(t).width)));
        g.font='800 '+Math.max(18,fit)+'px system-ui,sans-serif';
        g.fillText(t,x,y,width);
    }
    function symbol(g,kind,x,y,size){
        g.save();g.translate(x,y);g.scale(size/100,size/100);
        const yellow='#ffc445',white='#fffaf0',green='#175742';
        const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h);};
        function circle(x,y,r,c){g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,7);g.fill();}
        switch(kind){
            case 'bin':
                rect(21,31,58,58,white);rect(13,17,74,10,yellow);rect(36,6,28,8,yellow);
                for(const n of [32,47,62])rect(n,41,6,36,green);
                break;
            case 'tractor':
                rect(14,15,39,49,white);rect(24,23,21,22,green);rect(8,9,51,10,yellow);
                rect(66,25,8,20,white);rect(28,40,59,28,yellow);
                for(const [x,r] of [[26,22],[76,16]]){
                    circle(x,91-r,r+4,green);circle(x,91-r,r,white);circle(x,91-r,r*.55,yellow);
                }
                break;
            case 'market':
                rect(15,30,70,57,white);rect(25,37,50,30,green);
                for(let i=0;i<5;i++){
                    const c=i%2?white:yellow;
                    rect(5+i*18,12,18,21,c);circle(14+i*18,33,9,c);
                }
                break;
            case 'school':
                rect(9,26,82,58,yellow);rect(47,25,6,62,green);
                for(const n of [15,53])rect(n,15,32,58,white);
                break;
            default:
                rect(19,44,62,44,white);rect(40,57,20,32,green);
                g.fillStyle=yellow;g.beginPath();g.moveTo(3,46);g.lineTo(50,7);g.lineTo(97,46);g.fill();
        }
        g.restore();
    }
    function board(g,kind,title,rows){
        const {width:w,height:h}=g.canvas;
        const ink=kind==='market'?'#784225':'#175742',top=rows.length>1?96:118;
        g.fillStyle=ink;g.fillRect(0,0,w,h);
        g.fillStyle='#fffae9';g.fillRect(9,top,w-18,h-top-9);
        g.fillStyle='#ffc445';g.fillRect(9,top,w-18,6);
        symbol(g,kind,16,12,top-24);
        text(g,title,top*.63,(w+top-8)/2,top*.51,w-top-25,'#fffdf2');
        const step=(h-top-14)/rows.length;
        rows.forEach((s,i)=>text(g,s,Math.min(56,step*.72),w/2,top+5+step*(i+.5),w-48));
    }
    // Keep the board level and extend each post down to its own footing.
    function anchor(group,ground,earth,postMaterial){
        const posts=group.children.filter(o=>o.material===postMaterial)
            .map(o=>({o,h:o.geometry.parameters.height,center:o.position.y}));
        let local,wild,placed=false;
        function refresh(){
            if(placed&&local===earth?.terrainRevision&&wild===earth?.wildRevision)return;
            placed=true;local=earth?.terrainRevision;wild=earth?.wildRevision;
            const {x,z}=group.position,c=Math.cos(group.rotation.y),s=Math.sin(group.rotation.y);
            let top=ground(x,z);
            for(const post of posts){
                const p=post.o.position;
                post.y=ground(x+c*p.x+s*p.z,z-s*p.x+c*p.z);
                top=Math.max(top,post.y);
            }
            group.position.y=top;
            for(const {o,h,center,y} of posts){
                o.scale.y=1+(top-y)/h;
                o.position.y=center-(top-y)/2;
            }
        }
        refresh();return refresh;
    }
    return {board,text,anchor};
})();
