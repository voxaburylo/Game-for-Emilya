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
    'plastered_wall_04':{name:'Светлая штукатурка',group:'paint',size:3.2},
    'plastered_wall_02':{name:'Кремовая штукатурка',group:'paint',size:2.2},
    'white_stucco_02':{name:'Серая шуба',group:'paint',size:1.8},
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
    'quatrefoil_jacquard_fabric':{name:'Красный жаккард',group:'paper',size:.28},
    // brick, wood and tiles
    'painted_brick':{name:'Крашеный кирпич',group:'solid',size:1.8},
    'castle_brick_02_white':{name:'Старый кирпич',group:'solid',size:2.5},
    'brick_wall_001':{name:'Красный кирпич',group:'solid',size:3},
    'large_red_bricks':{name:'Яркий кирпич',group:'solid',size:2},
    'yellow_brick':{name:'Жёлтый кирпич',group:'solid',size:2},
    'brick_wall_003':{name:'Песочный кирпич',group:'solid',size:4},
    'brown_brick_02':{name:'Бутовый камень',group:'solid',size:1},
    'sandstone_blocks_08':{name:'Песчаник',group:'solid',size:3},
    'medieval_blocks_03':{name:'Серый камень',group:'solid',size:2},
    'brown_planks_07':{name:'Доски внахлёст',group:'solid',size:1},
    'brown_planks_03':{name:'Серые доски',group:'solid',size:1},
    'brown_planks_05':{name:'Вагонка светлая',group:'solid',size:1},
    'blue_painted_planks':{name:'Доски крашеные',group:'solid',size:1},
    'bamboo_wall':{name:'Бамбук',group:'solid',size:2},
    'interior_tiles':{name:'Кафель ромбом',group:'solid',size:1.9},
    'square_tiles':{name:'Мелкая плитка',group:'solid',size:2.4},
    'terrazzo_tiles':{name:'Терраццо',group:'solid',size:2},
    'floor_tiles_04':{name:'Бежевая плитка',group:'solid',size:4},
    'rectangular_facade_tiles':{name:'Тёмная плитка',group:'solid',size:2},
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
    'wood_floor':{name:'Ореховые доски',group:'wood',size:1.7},
    'wooden_floor_01':{name:'Светлый паркет',group:'wood',size:2},
    'plank_flooring_04':{name:'Венге',group:'wood',size:2},
    'old_wooden_floor_03':{name:'Старые доски',group:'wood',size:1.2},
    'diagonal_parquet':{name:'Паркет по диагонали',group:'wood',size:2.36},
    'floor_tiles_06':{name:'Шахматная плитка',group:'tile',size:3},
    'floor_tiles_02':{name:'Каменная плитка',group:'tile',size:4},
    'terracotta_floor_tiles':{name:'Терракотовая плитка',group:'tile',size:2.1},
    'terrazzo_tiles':{name:'Терраццо',group:'tile',size:2},
    'square_tiles':{name:'Мозаика',group:'tile',size:2.4},
    'interior_tiles':{name:'Кафель ромбом',group:'tile',size:1.9},
    'marble_01':{name:'Мраморные плиты',group:'tile',size:1.5},
    'slate_floor_03':{name:'Сланец',group:'tile',size:2},
    'floor_tiles_04':{name:'Бежевая плитка',group:'tile',size:4},
    'floor_tiles_08':{name:'Серо-бежевая плитка',group:'tile',size:1.5},
    'patio_tiles':{name:'Песочная плитка',group:'tile',size:2.15},
    'tiled_floor_001':{name:'Коричневая плитка',group:'tile',size:1.5},
    'checkered_pavement_tiles':{name:'Шашечки',group:'tile',size:2},
    'square_floor':{name:'Графитовая плитка',group:'tile',size:2},
    'granite_tile_03':{name:'Гранит',group:'tile',size:1.8},
    'wool_boucle':{name:'Ковролин клетка',group:'soft',size:.5},
    'gingham_check':{name:'Ковролин детский',group:'soft',size:.4},
    'poly_wool_herringbone':{name:'Серый ковролин',group:'soft',size:.28},
    'quatrefoil_jacquard_fabric':{name:'Красный ковёр',group:'soft',size:.28},
    'white_stucco':{name:'Наливной пол',group:'soft',size:2},
});
const decorFloorGroups=Object.freeze({wood:'Паркет и доски',tile:'Плитка и камень',soft:'Ковролин и наливной'});
// Floor tool ids are prefixed so they never clash with the wall coverings of the same picture.
const decorFloorId=id=>'floor-'+id;

// Ornaments of the drawn wallpapers: glyph outlines of Noto Sans Symbols 2 (SIL Open Font License 1.1).
// x,y: middle of the outline, r: half of its longer side.
const decorOrnaments=Object.freeze({
    swirl:{x:527,y:350,r:476,d:'M163 33Q145 33 118 35Q92 37 72 44Q51 51 51 66Q51 78 60 82Q68 86 80 88Q91 90 102 94Q113 98 118 109Q122 118 122 137Q122 147 122 158Q121 168 121 179Q121 203 126 230Q130 256 150 279Q167 299 186 310Q206 320 229 330Q252 341 281 359Q263 356 245 356Q191 356 149 376Q107 396 84 431Q60 466 60 510Q60 566 88 601Q115 636 156 652Q196 668 236 668Q277 668 306 657Q336 646 358 629L343 591Q327 597 299 597Q259 597 229 571Q199 545 199 489Q199 446 222 422Q245 399 282 399Q310 399 328 416Q346 433 366 460Q387 488 421 517Q462 552 523 578Q584 603 665 603Q760 603 836 569Q913 535 958 472Q1003 408 1003 318Q1003 275 987 232Q971 190 936 156Q901 121 846 100Q791 80 713 80V117Q759 122 788 142Q816 162 831 190Q846 218 852 246Q857 274 857 294Q857 377 826 432Q795 487 746 514Q696 542 640 542Q592 542 542 526Q491 511 454 479Q429 457 412 432Q395 406 395 374Q395 343 416 323Q436 303 465 303Q494 303 507 320Q520 337 520 356Q520 365 518 375Q517 385 512 395L539 408Q563 390 580 365Q596 340 596 304Q596 270 573 240Q550 211 500 211Q451 211 417 244Q383 277 369 327Q371 296 372 272Q374 247 374 227Q374 131 318 82Q263 33 163 33ZM144 64H153Q226 64 265 88Q304 112 320 154Q335 197 335 250Q335 276 334 296Q334 317 333 334Q315 319 301 303Q287 287 274 266Q264 248 260 224Q255 199 250 172Q246 146 236 123Q227 100 206 86Q190 76 174 71Q158 66 144 64Z'},
    bloom:{x:443,y:314,r:392,d:'M443 -78Q391 -78 361 -52Q331 -25 331 26Q331 32 332 38Q332 44 333 48Q317 26 294 12Q271 -2 247 -2Q219 -2 192 16Q164 34 146 62Q127 89 127 118Q127 142 140 165Q154 188 177 204Q173 203 167 202Q161 202 155 202Q104 202 78 232Q51 262 51 314Q51 352 66 377Q82 402 106 414Q130 427 155 425L171 424H177Q154 441 140 464Q127 487 127 511Q127 543 143 569Q159 595 186 611Q214 627 247 627Q270 627 294 614Q317 601 333 580Q332 585 332 590Q331 596 331 602Q331 653 361 680Q391 706 443 706Q496 706 526 680Q555 653 555 602Q555 596 554 590Q554 585 553 580Q592 627 639 627Q672 627 699 611Q726 595 742 569Q759 543 759 511Q759 463 709 424Q714 425 720 426Q725 426 731 426Q782 426 808 396Q835 367 835 314Q835 262 808 232Q782 202 731 202Q725 202 720 202Q714 203 709 204Q732 187 746 164Q759 141 759 118Q759 89 740 62Q722 34 694 16Q667 -2 639 -2Q615 -2 592 12Q570 25 553 48Q554 44 554 38Q555 32 555 26Q555 -25 526 -52Q496 -78 443 -78ZM403 436 417 440 403 496Q389 546 389 574Q389 603 404 622Q420 640 443 640Q466 640 482 622Q497 603 497 574Q497 552 490 522Q484 492 477 468Q470 444 469 440L483 436L509 498Q518 519 524 546Q531 574 531 590Q531 631 508 656Q484 680 443 680Q402 680 378 656Q355 632 355 590Q355 574 362 547Q368 520 377 498ZM557 372 621 396Q665 413 698 444Q731 475 731 512Q731 549 704 574Q677 600 643 600Q573 600 527 490L501 428L515 422L543 472Q551 488 566 508Q580 528 599 543Q618 558 638 558Q659 558 673 544Q687 530 687 509Q687 489 671 470Q655 450 632 434Q609 417 586 404Q564 392 551 384ZM327 372 335 384 285 414Q238 443 218 464Q197 484 197 509Q197 531 211 544Q225 557 246 558Q269 558 288 543Q307 528 321 508Q335 488 343 472L371 422L383 428L359 490Q349 516 332 542Q314 567 292 584Q269 600 243 600Q209 600 182 574Q155 548 155 512Q155 487 171 464Q187 442 212 424Q238 407 265 396ZM443 212Q486 212 516 242Q545 271 545 314Q545 357 516 386Q486 416 443 416Q400 416 370 386Q341 357 341 314Q341 271 370 242Q400 212 443 212ZM167 224Q184 224 210 230Q237 237 259 246L321 272L317 286L261 270Q239 263 220 260Q200 258 183 258Q155 258 136 274Q117 289 117 312Q117 335 136 350Q155 366 183 366Q210 366 247 356L317 338L321 352L259 378Q238 387 211 394Q184 400 167 400Q127 400 102 376Q77 353 77 312Q77 271 101 248Q125 224 167 224ZM719 224Q761 224 785 248Q809 272 809 312Q809 353 784 376Q760 400 719 400Q702 400 674 394Q646 387 625 378L563 352L567 338L638 356Q658 361 674 364Q690 366 703 366Q731 366 750 350Q769 335 769 312Q769 288 750 273Q731 258 703 258Q681 258 651 264Q621 271 597 278Q573 285 567 286L563 272L625 246Q646 237 674 230Q702 224 719 224ZM641 26Q662 26 682 40Q703 53 716 73Q729 93 729 114Q729 151 698 182Q666 212 619 230L557 254L549 242L599 212Q625 197 644 184Q662 172 670 161Q687 139 687 117Q687 96 673 82Q659 68 638 68Q616 68 597 83Q578 98 564 118Q550 139 541 154L513 206L501 198L525 136Q542 93 573 60Q604 26 641 26ZM245 26Q276 26 304 49Q332 72 359 136L385 198L373 206L343 154Q335 138 320 118Q306 98 288 83Q269 68 248 68Q226 68 212 82Q199 96 199 117Q199 137 215 156Q231 176 254 192Q278 209 300 222Q323 235 335 242L329 254L267 230Q219 211 188 181Q156 151 156 116Q156 95 170 74Q183 53 204 40Q224 26 245 26ZM443 -52Q484 -52 508 -28Q531 -3 531 38Q531 55 524 82Q518 108 509 130L483 192L469 188L485 132Q492 110 494 90Q497 71 497 54Q497 26 482 7Q466 -12 443 -12Q419 -12 404 7Q389 26 389 54Q389 81 399 118L417 188L403 192L377 130Q368 109 362 82Q355 55 355 38Q355 -4 379 -28Q403 -52 443 -52Z'},
    blossom:{x:453,y:341,r:402,d:'M290 -48Q255 -48 223 -28Q191 -9 171 22Q151 53 151 86Q151 126 173 162Q195 199 228 226Q262 252 295 264Q261 254 225 254Q179 254 139 271Q99 288 75 320Q51 351 51 394Q51 437 70 470Q88 502 119 520Q150 538 187 538Q231 538 278 512Q324 487 355 448Q338 473 326 510Q313 546 313 586Q313 626 330 658Q348 691 380 710Q411 730 453 730Q515 730 553 688Q591 647 591 586Q591 549 580 512Q569 476 549 448L553 453Q585 493 628 516Q672 538 719 538Q755 538 786 520Q817 503 836 471Q855 439 855 395Q855 351 830 319Q804 287 764 270Q724 254 680 254Q657 255 639 258Q621 260 609 264Q644 252 678 226Q711 199 733 163Q755 127 755 84Q755 54 736 24Q716 -7 684 -28Q652 -48 615 -48Q566 -48 530 -18Q493 13 473 64Q463 90 458 112Q453 133 453 150Q442 58 400 5Q357 -48 290 -48ZM397 432 429 444Q434 455 436 465Q437 475 437 482Q437 492 433 508Q429 523 429 530Q429 544 435 554Q441 564 453 564Q465 564 471 554Q477 544 477 530Q477 520 472 506Q467 492 467 482Q467 465 475 444L507 432Q527 452 539 486Q551 519 551 554Q551 601 524 630Q497 658 453 658Q410 658 382 630Q353 601 353 554Q353 519 365 486Q377 452 397 432ZM251 278Q292 278 321 294V328Q316 336 301 342Q286 348 261 350Q212 355 212 380Q212 391 220 396Q227 401 236 401Q242 401 252 398Q263 394 276 386Q302 370 331 370H335L355 398Q345 419 323 438Q301 458 273 471Q245 484 215 484Q173 484 146 454Q120 424 120 382Q120 337 156 308Q193 278 251 278ZM654 278Q713 278 750 308Q786 337 786 382Q786 426 758 455Q731 484 690 484Q660 484 631 471Q602 458 580 438Q559 418 549 398L571 370H575L583 371Q595 373 607 376Q619 379 631 386Q655 401 668 401Q692 401 692 379Q692 354 653 352Q613 350 585 328L583 294Q612 278 654 278ZM306 16Q340 16 366 41Q393 66 408 102Q424 137 424 168V178L423 186L391 196Q356 175 347 141Q338 107 314 107Q305 107 298 114Q292 122 292 130Q292 150 318 168Q344 186 353 222L335 250Q309 245 278 226Q247 207 226 178Q204 149 204 114Q204 88 219 66Q234 43 258 30Q281 16 306 16ZM594 16Q620 16 644 30Q667 44 682 66Q696 89 696 114Q696 149 674 178Q653 206 622 225Q592 244 565 250L547 222Q551 205 560 192Q568 179 581 168Q607 147 607 128Q607 120 600 114Q594 107 586 107Q564 107 552 141Q541 172 509 196L477 186L476 178V168Q476 150 484 126Q491 101 504 78Q518 54 536 39Q564 16 594 16Z'}
});
// Patterned wallpapers are drawn light grey on white: the chosen paint colour then
// tints the paper and its pattern together, so every pattern comes in every colour.
function drawDecorPattern(kind,canvas){
    const s=canvas.width,c=canvas.getContext('2d');
    c.fillStyle='#ffffff';c.fillRect(0,0,s,s);
    // tone on tone, as printed paper: strong ink looked like stickers on the wall (31.12.2026)
    const ink='#b9b1a2',soft='#dfdad0',deep='#a0978a';
    if(kind==='paint'){
        // a faint roller texture so a painted wall does not look like plastic
        const img=c.getImageData(0,0,s,s),d=img.data;
        for(let i=0;i<d.length;i+=4){const n=247+Math.random()*8;d[i]=d[i+1]=d[i+2]=n;}
        c.putImageData(img,0,0);return;
    }
    // Every motif is drawn with its copies over the edges, so the picture repeats without a seam.
    const around=(x,y,draw)=>{for(const i of [-1,0,1])for(const j of [-1,0,1]){c.save();c.translate((x+i)*s,(y+j)*s);draw();c.restore();}};
    const ornament=(id,size,fill,turn=0,mirror=1)=>{
        const o=decorOrnaments[id],k=size*s/o.r;
        c.save();c.scale(mirror,1);c.rotate(turn);c.scale(k,-k);c.translate(-o.x,-o.y);c.fillStyle=fill;c.fill(new Path2D(o.d));c.restore();
    };
    const disc=(x,y,r,fill)=>{c.fillStyle=fill;c.beginPath();c.arc(x*s,y*s,r*s,0,7);c.fill();};
    if(kind==='stripes'){
        c.fillStyle=soft;c.fillRect(0,0,s/2,s);
        c.fillStyle=ink;for(const x of [0,.5]){c.fillRect(x*s+s*.012,0,s*.006,s);c.fillRect((x+.5)*s-s*.018,0,s*.006,s);}
    }
    if(kind==='pinstripe')for(let i=0;i<8;i++){c.fillStyle=i%2?ink:deep;c.fillRect((i+.5)*s/8-s*.006,0,s*(i%2?.006:.012),s);}
    if(kind==='dots')for(const [x,y] of [[.25,.25],[.75,.75]])disc(x,y,.07,ink);
    if(kind==='diamonds'){
        c.fillStyle=soft;c.beginPath();c.moveTo(s/2,0);c.lineTo(s,s/2);c.lineTo(s/2,s);c.lineTo(0,s/2);c.closePath();c.fill();
        c.strokeStyle=ink;c.lineWidth=s*.008;c.stroke();
        for(const [x,y] of [[.5,.5],[0,0]])around(x,y,()=>ornament('blossom',.06,ink));
    }
    if(kind==='check'){
        c.fillStyle=ink;c.globalAlpha=.42;c.fillRect(0,0,s/2,s);c.fillRect(0,0,s,s/2);
        // woven threads at the edge of every stripe
        c.globalAlpha=.6;for(const q of [.04,.44,.54,.94]){c.fillRect(q*s,0,s*.012,s);c.fillRect(0,q*s,s,s*.012);}
        c.globalAlpha=1;
    }
    if(kind==='chevron'){
        // parquet-like zigzag bands: a wide pale one with a thin line beside it
        for(const [shift,width,color] of [[0,.13,soft],[.115,.018,ink],[-.115,.018,ink]]){
            c.strokeStyle=color;c.lineWidth=s*width;c.lineJoin='miter';
            for(let y=-.5;y<=1.5;y+=.5){c.beginPath();for(let i=-1;i<=5;i++)c.lineTo(i*s/4,(y+shift+(i%2?.125:-.125))*s);c.stroke();}
        }
    }
    const star=(x,y,r,fill)=>around(x,y,()=>{
        c.fillStyle=c.strokeStyle=fill;c.lineJoin='round';c.lineWidth=r*s*.28;c.beginPath();
        for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,q=(i%2?r*.5:r)*s;c.lineTo(Math.cos(a)*q,Math.sin(a)*q);}
        c.closePath();c.fill();c.stroke();
    });
    if(kind==='stars'){
        star(.25,.28,.085,ink);star(.75,.78,.085,ink);star(.72,.24,.045,soft);star(.22,.76,.045,soft);
        for(const [x,y] of [[.5,.08],[.02,.52],[.5,.55],[.95,.02]])around(x,y,()=>disc(0,0,.012,ink));
    }
    if(kind==='flowers'){
        // scattered blossoms with leafy sprigs, two sizes, turned at random-looking angles
        const sprig=(x,y,turn,m)=>around(x,y,()=>ornament('swirl',.115,soft,turn,m));
        sprig(.41,.2,.5,1);sprig(.09,.36,2.2,-1);sprig(.91,.7,3.6,1);sprig(.58,.86,5.3,-1);sprig(.62,.45,1.1,-1);sprig(.18,.62,4.2,1);
        for(const [x,y,r,a] of [[.25,.24,.14,0],[.75,.74,.14,.6]])around(x,y,()=>ornament('bloom',r,ink,a));
        for(const [x,y,r,a] of [[.76,.2,.06,.3],[.27,.78,.06,1],[.49,.55,.045,.2],[.99,.47,.045,.9],[.5,.02,.035,0],[.03,.02,.035,.5]])around(x,y,()=>ornament('blossom',r,ink,a));
    }
    if(kind==='damask'){
        // classic half-drop damask: four mirrored vines around a rosette, joined by a small bloom
        const motif=(x,y)=>around(x,y,()=>{
            for(const m of [1,-1])for(const up of [1,-1]){
                c.save();c.scale(m,up);
                c.save();c.translate(.088*s,-.118*s);ornament('swirl',.1,ink,-Math.PI/2);c.restore();
                c.save();c.translate(.058*s,-.03*s);ornament('swirl',.055,ink,.15);c.restore();
                c.restore();
            }
            ornament('bloom',.048,deep);
            for(const up of [1,-1]){c.save();c.translate(0,.225*s*up);ornament('blossom',.034,ink);c.restore();}
        });
        // faint lattice that ties the motifs together
        c.strokeStyle=soft;c.lineWidth=s*.012;
        for(const [x,y] of [[.25,.25],[.75,.75]])around(x,y,()=>{c.beginPath();c.moveTo(0,-.5*s);c.bezierCurveTo(.3*s,-.3*s,.2*s,-.1*s,.25*s,0);c.bezierCurveTo(.2*s,.1*s,.3*s,.3*s,0,.5*s);
            c.bezierCurveTo(-.3*s,.3*s,-.2*s,.1*s,-.25*s,0);c.bezierCurveTo(-.2*s,-.1*s,-.3*s,-.3*s,0,-.5*s);c.stroke();});
        motif(.25,.25);motif(.75,.75);
    }
}
// Some plasters named white or light are photographed in deep shade and came out dirty grey
// on the wall. Linear-light multipliers (red, green, blue) bring them to the named colour.
const decorLights=Object.freeze({
    white_plaster_02:[2.75,2.95,3.3],beige_wall_001:[2.05,2.25,2.35],plastered_wall_04:[2.35,2.4,2.4],
    plastered_wall_02:[1.45,1.45,1.5],castle_brick_02_white:[1.3,1.3,1.3]
});
const decorLight=(THREE,id)=>new THREE.Color(...(decorLights[id]||[1,1,1]));
const decorTextures=new Map();
function decorTexture(THREE,id,kind){
    const key=kind+':'+id;
    if(decorTextures.has(key))return decorTextures.get(key);
    const info=kind==='floor'?decorFloors[id]:decorWalls[id];let texture;
    if(info?.pattern){
        const canvas=document.createElement('canvas');canvas.width=canvas.height=512;drawDecorPattern(info.pattern,canvas);
        texture=new THREE.CanvasTexture(canvas);
    }else texture=new THREE.TextureLoader().load('decor/'+id+'.jpg');
    texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=decorDetail().anisotropy;
    decorTextures.set(key,texture);return texture;
}
// Relief (17.12.2026): every photo finish has a Poly Haven normal map in decor/relief/,
// the drawn wallpapers get an embossed one from their own drawing. A computer loads
// the 1024 px map; a phone or tablet the 512 px one (…-s.webp), four times lighter.
const decorReliefs=new Map();
function decorDetail(){
    const mobile=typeof mobileGraphics==='function'?mobileGraphics():/Android|iPad|iPhone|iPod|Mobile/.test(navigator.userAgent);
    let ultra=false;try{ultra=!mobile&&typeof savedGraphicsMode==='function'&&savedGraphicsMode()==='ultra';}catch{}
    return {mobile,anisotropy:mobile?4:ultra?16:8};
}
function decorReliefFile(THREE,file){
    if(decorReliefs.has(file))return decorReliefs.get(file);
    const {mobile,anisotropy}=decorDetail();
    const t=new THREE.TextureLoader().load('decor/relief/'+file+(mobile?'-s':'')+'.webp');
    t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=anisotropy;
    decorReliefs.set(file,t);return t;
}
function embossDecor(canvas,size){
    // a normal map from the drawing: dark ink is pressed into the paper
    const src=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height),out=document.createElement('canvas');
    out.width=out.height=size;const k=canvas.width/size,c=out.getContext('2d'),img=c.createImageData(size,size),d=img.data;
    const h=(x,y)=>src.data[((((y+size)%size)*k|0)*canvas.width+(((x+size)%size)*k|0))*4]/255;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const dx=(h(x+1,y)-h(x-1,y))*2.2,dy=(h(x,y+1)-h(x,y-1))*2.2,l=Math.hypot(dx,dy,1),i=(y*size+x)*4;
        d[i]=(-dx/l*.5+.5)*255;d[i+1]=(dy/l*.5+.5)*255;d[i+2]=(1/l*.5+.5)*255;d[i+3]=255;
    }
    c.putImageData(img,0,0);return out;
}
// Shade in the gaps (17.12.2026, part 2): Poly Haven ambient-occlusion maps darken mortar,
// tile joints and board gaps in the soft sky light, where a normal map alone shows
// almost nothing. 512 px for every device: shading needs no fine detail.
const decorAOIds=new Set('bamboo_wall beige_wall_001 blue_painted_planks blue_plaster_wall brick_wall_001 brick_wall_003 brown_brick_02 brown_planks_03 brown_planks_05 brown_planks_07 castle_brick_02_white checkered_pavement_tiles dark_wooden_planks diagonal_parquet floor_tiles_02 floor_tiles_04 floor_tiles_06 floor_tiles_08 floral_jacquard gingham_check granite_tile_03 herringbone_parquet interior_tiles laminate_floor_02 laminate_floor_03 laminate_floor large_red_bricks marble_01 medieval_blocks_03 oak_wood_planks old_wooden_floor_01 old_wooden_floor_03 painted_brick patio_tiles patterned_plaster_wall plank_flooring_04 plastered_wall_02 plastered_wall_04 poly_wool_herringbone rectangular_facade_tiles rectangular_parquet sandstone_blocks_08 slate_floor_03 square_floor square_tiles terracotta_floor_tiles terrazzo_tiles tiled_floor_001 white_plaster_02 white_stucco_02 white_stucco wood_floor wooden_floor_01 wool_boucle yellow_brick yellow_plaster'.split(' '));
function decorAO(THREE,id){
    if(!decorAOIds.has(id))return null;
    const key='ao:'+id;
    if(decorReliefs.has(key))return decorReliefs.get(key);
    const t=new THREE.TextureLoader().load('decor/relief/'+id+'-ao.webp');
    t.wrapS=t.wrapT=THREE.RepeatWrapping;decorReliefs.set(key,t);return t;
}
// Everything a finish material needs for its relief, ready for Object.assign.
function decorSurface(THREE,id,kind){
    const normalMap=decorRelief(THREE,id,kind),aoMap=decorAO(THREE,id);
    return {normalMap,normalScale:new THREE.Vector2(1.5,1.5),aoMap,aoMapIntensity:aoMap?.75:1};
}
function decorRelief(THREE,id,kind){
    const info=kind==='floor'?decorFloors[id]:decorWalls[id];
    if(!info)return null;
    if(!info.pattern)return decorReliefFile(THREE,id);
    const key='pattern:'+info.pattern;
    if(decorReliefs.has(key))return decorReliefs.get(key);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=512;drawDecorPattern(info.pattern,canvas);
    const t=new THREE.CanvasTexture(embossDecor(canvas,decorDetail().mobile?128:256));
    t.wrapS=t.wrapT=THREE.RepeatWrapping;decorReliefs.set(key,t);return t;
}
function decorThumb(id){
    const info=decorWalls[id];
    if(!info?.pattern)return 'decor/thumb-'+id+'.jpg';
    const canvas=document.createElement('canvas');canvas.width=canvas.height=160;drawDecorPattern(info.pattern,canvas);return canvas.toDataURL('image/png');
}
