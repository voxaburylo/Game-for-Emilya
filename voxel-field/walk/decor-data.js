'use strict';

// Interior finishes: wall coverings (paint, wallpaper, plaster, panels, tiles) and
// floor coverings, plus one paint palette shared by both. Photo textures come from
// Poly Haven (CC0) and live in decor/; the patterned wallpapers are drawn here.
// `size` is how many metres one repeat of the texture covers.

const decorPalette=Object.freeze([
    ['Белый','#ffffff'],['Слоновая кость','#f3ead6'],['Бежевый','#e2cfae'],['Персик','#f2c3a5'],
    ['Розовый','#f3c1c8'],['Коралл','#e8907c'],['Терракота','#c4704f'],['Жёлтый','#f1d77c'],
    ['Мята','#bfe0cc'],['Шалфей','#a9bb95'],['Оливка','#8d915c'],['Небесный','#b7d3ea'],
    ['Голубой','#7fa6c9'],['Синий','#47618a'],['Лаванда','#c4b6df'],['Серый','#b8b8b4'],['Графит','#5d6066']
]);

const decorWalls=Object.freeze({
    // painted and plastered
    'paint':{name:'Краска',group:'paint',size:1,pattern:'paint'},
    'white_stucco':{name:'Гладкая штукатурка',group:'paint',size:2},
    'white_plaster_02':{name:'Белая штукатурка',group:'paint',size:1},
    'beige_wall_001':{name:'Бежевая стена',group:'paint',size:3},
    'yellow_plaster':{name:'Охристая штукатурка',group:'paint',size:2},
    'blue_plaster_wall':{name:'Голубая штукатурка',group:'paint',size:2},
    'patterned_plaster_wall':{name:'Фактурная штукатурка',group:'paint',size:1.8},
    // patterned wallpaper
    'wp-stripes':{name:'Широкая полоска',group:'paper',size:.6,pattern:'stripes'},
    'wp-pinstripe':{name:'Тонкая полоска',group:'paper',size:.4,pattern:'pinstripe'},
    'wp-damask':{name:'Дамаск',group:'paper',size:.5,pattern:'damask'},
    'wp-flowers':{name:'Цветочки',group:'paper',size:.4,pattern:'flowers'},
    'wp-dots':{name:'Горошек',group:'paper',size:.3,pattern:'dots'},
    'wp-diamonds':{name:'Ромбы',group:'paper',size:.5,pattern:'diamonds'},
    'wp-stars':{name:'Звёзды',group:'paper',size:.45,pattern:'stars'},
    'wp-chevron':{name:'Ёлочка',group:'paper',size:.4,pattern:'chevron'},
    'wp-check':{name:'Клетка',group:'paper',size:.5,pattern:'check'},
    'floral_jacquard':{name:'Тёмный жаккард',group:'paper',size:.3},
    'gingham_check':{name:'Зелёная клетка',group:'paper',size:.28},
    'wool_boucle':{name:'Шотландка',group:'paper',size:.35},
    // brick, wood and tiles
    'painted_brick':{name:'Крашеный кирпич',group:'solid',size:1.8},
    'castle_brick_02_white':{name:'Старый кирпич',group:'solid',size:2.5},
    'brick_wall_001':{name:'Красный кирпич',group:'solid',size:3},
    'brown_planks_05':{name:'Вагонка светлая',group:'solid',size:1},
    'blue_painted_planks':{name:'Доски крашеные',group:'solid',size:1},
    'bamboo_wall':{name:'Бамбук',group:'solid',size:2},
    'interior_tiles':{name:'Кафель ромбом',group:'solid',size:1.9},
    'square_tiles':{name:'Мелкая плитка',group:'solid',size:2.4},
    'terrazzo_tiles':{name:'Терраццо',group:'solid',size:2},
});
const decorWallGroups=Object.freeze({paint:'Краска и штукатурка',paper:'Обои с узором',solid:'Кирпич, дерево, плитка'});

const decorFloors=Object.freeze({
    'herringbone_parquet':{name:'Паркет ёлочкой',group:'wood',size:3.4},
    'rectangular_parquet':{name:'Паркет квадратами',group:'wood',size:2.25},
    'laminate_floor':{name:'Ламинат дубовый',group:'wood',size:2},
    'laminate_floor_02':{name:'Ламинат светлый',group:'wood',size:1.7},
    'laminate_floor_03':{name:'Ламинат рыжий',group:'wood',size:2.1},
    'oak_wood_planks':{name:'Дубовые доски',group:'wood',size:1.2},
    'old_wooden_floor_01':{name:'Старый паркет',group:'wood',size:2},
    'dark_wooden_planks':{name:'Тёмные доски',group:'wood',size:2},
    'rustic_boards':{name:'Старые серые доски',group:'wood',size:1.6},
    'honey_laminate':{name:'Ламинат медовый',group:'wood',size:1.6},
    'floor_tiles_06':{name:'Шахматная плитка',group:'tile',size:3},
    'floor_tiles_02':{name:'Каменная плитка',group:'tile',size:4},
    'terracotta_floor_tiles':{name:'Терракотовая плитка',group:'tile',size:2.1},
    'terrazzo_tiles':{name:'Терраццо',group:'tile',size:2},
    'square_tiles':{name:'Мозаика',group:'tile',size:2.4},
    'interior_tiles':{name:'Кафель ромбом',group:'tile',size:1.9},
    'marble_01':{name:'Мраморные плиты',group:'tile',size:1.5},
    'slate_floor_03':{name:'Сланец',group:'tile',size:2},
    'wool_boucle':{name:'Ковролин клетка',group:'soft',size:.5},
    'gingham_check':{name:'Ковролин детский',group:'soft',size:.4},
    'white_stucco':{name:'Наливной пол',group:'soft',size:2},
});
const decorFloorGroups=Object.freeze({wood:'Паркет и доски',tile:'Плитка и камень',soft:'Ковролин и наливной'});
// Floor tool ids are prefixed so they never clash with the wall coverings of the same picture.
const decorFloorId=id=>'floor-'+id;

// Patterned wallpapers are drawn light grey on white: the chosen paint colour then
// tints the paper and its pattern together, so every pattern comes in every colour.
function drawDecorPattern(kind,canvas){
    const s=canvas.width,c=canvas.getContext('2d');
    c.fillStyle='#ffffff';c.fillRect(0,0,s,s);
    const ink='#bdb9b2',soft='#e2dfd9';
    if(kind==='paint'){
        // a faint roller texture so a painted wall does not look like plastic
        const img=c.getImageData(0,0,s,s),d=img.data;
        for(let i=0;i<d.length;i+=4){const n=247+Math.random()*8;d[i]=d[i+1]=d[i+2]=n;}
        c.putImageData(img,0,0);return;
    }
    if(kind==='stripes'){c.fillStyle=soft;c.fillRect(0,0,s/2,s);c.fillStyle=ink;c.fillRect(s/2-3,0,6,s);c.fillRect(s-3,0,6,s);}
    if(kind==='pinstripe'){c.fillStyle=ink;for(let x=0;x<s;x+=s/8)c.fillRect(x,0,3,s);}
    if(kind==='dots'){c.fillStyle=ink;for(const [x,y] of [[.25,.25],[.75,.75]]){c.beginPath();c.arc(x*s,y*s,s*.07,0,7);c.fill();}}
    if(kind==='diamonds'){
        c.fillStyle=soft;c.beginPath();c.moveTo(s/2,0);c.lineTo(s,s/2);c.lineTo(s/2,s);c.lineTo(0,s/2);c.closePath();c.fill();
        c.strokeStyle=ink;c.lineWidth=3;c.stroke();
    }
    if(kind==='check'){c.fillStyle=soft;c.fillRect(0,0,s/2,s);c.fillRect(0,0,s,s/2);c.fillStyle=ink;c.globalAlpha=.5;c.fillRect(0,0,s/2,s/2);c.globalAlpha=1;}
    if(kind==='chevron'){
        c.strokeStyle=ink;c.lineWidth=s*.06;
        for(let y=-s/4;y<=s*1.25;y+=s/2){c.beginPath();c.moveTo(0,y+s/4);c.lineTo(s/2,y);c.lineTo(s,y+s/4);c.stroke();}
    }
    const star=(x,y,r)=>{c.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,q=i%2?r*.45:r;c.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q);}c.closePath();c.fill();};
    if(kind==='stars'){c.fillStyle=ink;star(s*.25,s*.3,s*.1);star(s*.75,s*.78,s*.1);c.fillStyle=soft;star(s*.78,s*.22,s*.05);star(s*.22,s*.8,s*.05);}
    const flower=(x,y,r,fill)=>{
        c.fillStyle=fill;for(let i=0;i<5;i++){const a=i*Math.PI*2/5;c.beginPath();c.ellipse(x+Math.cos(a)*r*.55,y+Math.sin(a)*r*.55,r*.42,r*.26,a,0,7);c.fill();}
        c.fillStyle='#b4b0a8';c.beginPath();c.arc(x,y,r*.2,0,7);c.fill();
    };
    if(kind==='flowers'){
        for(const [x,y,r] of [[.25,.25,.12],[.75,.75,.12],[.75,.25,.06],[.25,.75,.06],[0,0,.06],[1,0,.06],[0,1,.06],[1,1,.06]])flower(x*s,y*s,r*s,r>.1?ink:soft);
        c.strokeStyle=soft;c.lineWidth=3;c.beginPath();c.moveTo(s*.32,s*.33);c.quadraticCurveTo(s*.5,s*.5,s*.68,s*.68);c.stroke();
    }
    if(kind==='damask'){
        // a mirrored ornament on a half-drop repeat
        const motif=(x,y,k)=>{
            c.save();c.translate(x,y);c.scale(k,k);c.fillStyle=ink;
            for(const m of [1,-1]){
                c.save();c.scale(m,1);c.beginPath();
                c.moveTo(0,-90);c.bezierCurveTo(30,-70,55,-40,30,-10);c.bezierCurveTo(60,-20,70,20,40,30);
                c.bezierCurveTo(55,50,30,80,0,95);c.lineTo(0,60);c.bezierCurveTo(18,45,22,30,8,22);
                c.bezierCurveTo(26,8,20,-20,0,-30);c.closePath();c.fill();
                c.beginPath();c.ellipse(52,-52,9,16,-.6,0,7);c.fill();c.restore();
            }
            c.beginPath();c.arc(0,-2,10,0,7);c.fillStyle='#ffffff';c.fill();c.restore();
        };
        const k=s/512*1.25;for(const [x,y] of [[.25,.25],[.75,.75],[.75,-.25],[.25,1.25],[-.25,.75],[1.25,.25]])motif(x*s,y*s,k);
    }
}
const decorTextures=new Map();
function decorTexture(THREE,id,kind){
    const key=kind+':'+id;
    if(decorTextures.has(key))return decorTextures.get(key);
    const info=kind==='floor'?decorFloors[id]:decorWalls[id];let texture;
    if(info?.pattern){
        const canvas=document.createElement('canvas');canvas.width=canvas.height=512;drawDecorPattern(info.pattern,canvas);
        texture=new THREE.CanvasTexture(canvas);
    }else texture=new THREE.TextureLoader().load('decor/'+id+'.jpg');
    texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=4;
    decorTextures.set(key,texture);return texture;
}
function decorThumb(id){
    const info=decorWalls[id];
    if(!info?.pattern)return 'decor/thumb-'+id+'.jpg';
    const canvas=document.createElement('canvas');canvas.width=canvas.height=160;drawDecorPattern(info.pattern,canvas);return canvas.toDataURL('image/png');
}
