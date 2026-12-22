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

    // Big pictures for shop signs (E1): children who cannot read find the shop by its picture.
    // Drawn in a 100×100 box in one colour (ink) on a light disc, like real street signs.
    // Kinds follow the town building styles (walk/city.js styles); unknown kinds draw nothing.
    const PICTURES={
        shop(g,ink){   // shopping basket
            g.lineWidth=8;g.strokeStyle=ink;g.lineCap=g.lineJoin='round';
            g.beginPath();g.moveTo(30,42);g.lineTo(44,14);g.moveTo(70,42);g.lineTo(56,14);g.stroke();
            g.fillStyle=ink;g.beginPath();g.moveTo(10,40);g.lineTo(90,40);g.lineTo(80,88);g.lineTo(20,88);g.closePath();g.fill();
            g.fillStyle='#fff';for(const x of [33,50,67])g.fillRect(x-3.5,50,7,30);
        },
        cafe(g,ink){   // a cup on a saucer with steam
            g.fillStyle=ink;g.strokeStyle=ink;g.lineCap='round';
            g.beginPath();g.moveTo(16,44);g.lineTo(72,44);g.lineTo(66,80);g.quadraticCurveTo(44,88,22,80);g.closePath();g.fill();
            g.lineWidth=7;g.beginPath();g.arc(76,57,10,-Math.PI/2,Math.PI/2);g.stroke();
            g.fillRect(8,86,78,7);
            g.lineWidth=5;for(const x of [32,48]){g.beginPath();g.moveTo(x,36);g.bezierCurveTo(x-8,26,x+8,20,x,8);g.stroke();}
        },
        bakery(g,ink){   // a loaf with cuts
            g.fillStyle=ink;g.beginPath();g.ellipse(50,58,42,26,0,0,Math.PI*2);g.fill();
            g.strokeStyle='#fff';g.lineWidth=6;g.lineCap='round';
            for(const x of [32,50,68]){g.beginPath();g.moveTo(x-6,44);g.lineTo(x+6,70);g.stroke();}
        },
        hospital(g,ink){   // a red cross
            g.fillStyle=ink;g.fillRect(36,10,28,80);g.fillRect(10,36,80,28);
        },
        police(g,ink){   // a shield with a star
            g.fillStyle=ink;g.beginPath();g.moveTo(50,6);g.lineTo(88,18);g.lineTo(84,56);g.quadraticCurveTo(74,82,50,94);
            g.quadraticCurveTo(26,82,16,56);g.lineTo(12,18);g.closePath();g.fill();
            g.fillStyle='#fff';g.beginPath();
            for(let i=0;i<10;i++){const r=i%2?9:22,a=-Math.PI/2+i*Math.PI/5;g.lineTo(50+r*Math.cos(a),48+r*Math.sin(a));}
            g.closePath();g.fill();
        },
        fire(g,ink){   // a flame
            g.fillStyle=ink;g.beginPath();g.moveTo(50,4);g.bezierCurveTo(70,30,90,44,84,66);g.bezierCurveTo(80,86,64,96,50,96);
            g.bezierCurveTo(30,96,16,84,16,64);g.bezierCurveTo(16,48,28,40,34,26);g.bezierCurveTo(38,40,44,44,48,46);
            g.bezierCurveTo(46,30,48,16,50,4);g.fill();
            g.fillStyle='#fff';g.beginPath();g.moveTo(50,52);g.bezierCurveTo(62,64,66,74,60,84);g.bezierCurveTo(56,90,44,90,40,84);
            g.bezierCurveTo(34,74,42,64,50,52);g.fill();
        },
        school(g,ink){   // an open exercise book
            g.fillStyle=ink;g.beginPath();g.moveTo(6,22);g.quadraticCurveTo(28,14,48,24);g.lineTo(48,88);g.quadraticCurveTo(28,78,6,86);g.closePath();g.fill();
            g.beginPath();g.moveTo(94,22);g.quadraticCurveTo(72,14,52,24);g.lineTo(52,88);g.quadraticCurveTo(72,78,94,86);g.closePath();g.fill();
            g.strokeStyle='#fff';g.lineWidth=4;
            for(const y of [38,52,66]){g.beginPath();g.moveTo(14,y);g.lineTo(40,y+2);g.moveTo(60,y+2);g.lineTo(86,y);g.stroke();}
        },
        culture(g,ink){   // two theatre masks
            const mask=(x,y,a,happy,c)=>{
                g.save();g.translate(x,y);g.rotate(a);g.fillStyle=c;g.strokeStyle='#fff';g.lineWidth=4;
                g.beginPath();g.moveTo(-25,-27);g.quadraticCurveTo(0,-17,25,-27);g.bezierCurveTo(28,12,16,29,0,31);g.bezierCurveTo(-16,29,-28,12,-25,-27);g.fill();g.stroke();
                g.fillStyle='#fff';for(const k of [-1,1]){g.beginPath();g.ellipse(k*11,-6,6,4,k*.3,0,7);g.fill();}
                g.lineCap='round';g.beginPath();happy?g.arc(0,5,13,.35,Math.PI-.35):g.arc(0,24,12,Math.PI+.45,-.45);g.stroke();g.restore();
            };
            mask(66,58,.22,false,'#c98f2e');mask(36,42,-.2,true,ink);
        },
        post(g,ink){   // a parcel tied with tape
            g.fillStyle=ink;g.beginPath();g.moveTo(10,32);g.lineTo(50,16);g.lineTo(90,32);g.lineTo(90,76);g.lineTo(50,94);g.lineTo(10,76);g.closePath();g.fill();
            g.strokeStyle='#fff';g.lineWidth=5;g.lineJoin='round';
            g.beginPath();g.moveTo(10,32);g.lineTo(50,48);g.lineTo(90,32);g.moveTo(50,48);g.lineTo(50,94);g.stroke();
            g.lineWidth=7;g.beginPath();g.moveTo(30,24);g.lineTo(70,40);g.lineTo(70,58);g.stroke();
        },
        office(g,ink){   // a briefcase
            g.strokeStyle=ink;g.lineWidth=8;g.strokeRect(36,16,28,16);
            g.fillStyle=ink;g.fillRect(8,30,84,60);
            g.fillStyle='#fff';g.fillRect(8,54,84,6);g.fillRect(44,48,12,16);
        },
        garage(g,ink){   // a spanner
            g.save();g.translate(50,50);g.rotate(-Math.PI/4);g.fillStyle=ink;
            g.fillRect(-8,-30,16,62);
            g.beginPath();g.arc(0,-34,20,0,Math.PI*2);g.arc(0,40,16,0,Math.PI*2);g.fill();
            g.fillStyle='#fff';g.fillRect(-7,-58,14,26);g.beginPath();g.arc(0,40,7,0,Math.PI*2);g.fill();
            g.restore();
        },
        candy(g,ink){   // a cake with a cherry
            g.fillStyle=ink;g.fillRect(14,50,72,38);g.fillRect(6,86,88,7);
            g.beginPath();g.arc(50,20,11,0,Math.PI*2);g.fill();
            g.beginPath();g.moveTo(14,54);g.quadraticCurveTo(16,32,50,32);g.quadraticCurveTo(84,32,86,54);g.closePath();g.fill();
            g.fillStyle='#fff';g.beginPath();g.moveTo(14,54);
            for(let i=0;i<4;i++)g.quadraticCurveTo(23+i*18,i%2?82:72,32+i*18,54);
            g.closePath();g.fill();
        },
        toys(g,ink){   // a teddy bear
            const dot=(x,y,r,c=ink)=>{g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();};
            dot(26,24,15);dot(74,24,15);dot(50,46,36);dot(50,60,16,'#fff');dot(50,54,6);dot(35,40,5,'#fff');dot(65,40,5,'#fff');
            g.strokeStyle=ink;g.lineWidth=4;g.lineCap='round';g.beginPath();g.arc(50,60,8,.3,Math.PI-.3);g.stroke();
            g.fillStyle=ink;g.beginPath();g.ellipse(50,94,30,12,0,Math.PI,0);g.fill();
        },
        pets(g,ink){   // a paw
            g.fillStyle=ink;for(const [x,y,r] of [[17,46,-.4],[38,22,-.12],[62,22,.12],[83,46,.4]]){g.beginPath();g.ellipse(x,y,10,15,r,0,Math.PI*2);g.fill();}
            g.beginPath();g.moveTo(50,44);g.bezierCurveTo(72,46,84,74,72,86);g.bezierCurveTo(62,94,56,84,50,84);g.bezierCurveTo(44,84,38,94,28,86);g.bezierCurveTo(16,74,28,46,50,44);g.fill();
        },
        florist(g,ink){   // a flower with two leaves
            g.strokeStyle=ink;g.fillStyle=ink;g.lineWidth=7;g.lineCap='round';g.beginPath();g.moveTo(50,46);g.lineTo(50,94);g.stroke();
            for(const s of [-1,1]){g.beginPath();g.moveTo(50,88);g.quadraticCurveTo(50+s*14,60,50+s*38,62);g.quadraticCurveTo(50+s*32,86,50,88);g.fill();}
            for(let i=0;i<6;i++){const a=i*Math.PI/3;g.beginPath();g.ellipse(50+17*Math.cos(a),30+17*Math.sin(a),12,9.5,a,0,Math.PI*2);g.fill();}
            g.fillStyle='#fff';g.beginPath();g.arc(50,30,8.5,0,Math.PI*2);g.fill();
        },
        barber(g,ink){   // scissors and a comb
            g.strokeStyle=ink;g.lineCap='round';g.lineWidth=8;
            g.beginPath();g.moveTo(16,10);g.lineTo(52,66);g.moveTo(60,10);g.lineTo(24,66);g.stroke();
            g.lineWidth=7;for(const x of [18,58]){g.beginPath();g.arc(x,78,12,0,Math.PI*2);g.stroke();}
            g.fillStyle=ink;g.fillRect(84,8,9,84);for(let y=10;y<90;y+=9)g.fillRect(72,y,14,4.5);
        },
        tractor(g,ink){ symbol(g,'tractor',0,0,100); },
        board(g){   // the notice board: a wooden board with three notes
            g.fillStyle='#7a4a26';g.fillRect(6,10,88,62);g.fillRect(18,70,8,26);g.fillRect(74,70,8,26);
            g.fillStyle='#e9d3a6';g.fillRect(13,17,74,48);
            for(const [x,y,c] of [[18,22,'#ffffff'],[42,26,'#fff3a8'],[64,21,'#cfe8ff']]){g.fillStyle=c;g.fillRect(x,y,18,22);g.fillStyle='#d9534f';g.fillRect(x+7,y-2,4,4);}
        },
    };
    // Which picture a town building shows: its style, and for shops by their name.
    function pictureFor(style,name=''){
        if(style==='shop'&&/кафе|кава|кофе/i.test(name))return 'cafe';
        if(/гараж|сервис|сервіс|сто\b/i.test(name))return 'garage';
        return PICTURES[style]?style:'';
    }
    function picture(g,kind,x,y,size,ink){
        const draw=PICTURES[kind];if(!draw)return false;
        if(kind==='hospital')ink='#d22f27';   // the cross is always red: children know it
        g.save();g.translate(x,y);g.scale(size/100,size/100);draw(g,ink);g.restore();return true;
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
    return {board,text,anchor,picture,pictureFor,pictures:Object.keys(PICTURES)};
})();
