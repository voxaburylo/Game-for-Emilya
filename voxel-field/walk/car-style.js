'use strict';
// Cosmetic layer for the six passenger cars. Keep the drivetrain, controls,
// purchased race kits and tyre contact radii independent of the bodywork.
(()=>{
const prices={spoke:25,airfoil:50,nose:45,valance:45,hood:40,pipes:35,tint:25,lens:25,
    mats:15,covers:30,finish:30,second:30,decal:15,paint:30,rim:25};
const labels={
    spoke:['Турбіна','Роздвоєні спиці','Сітка','Ралі','Пелюстки','Промені'],
    airfoil:['Низький спойлер','Подвійне крило','Дуга','Спортивне крило'],
    nose:['Передній бампер','Передній бампер з решіткою'],valance:['Задній бампер','Дифузор'],
    hood:['Повітрозабірник'],pipes:['Дві труби','Чотири труби'],
    tint:['Димчасте скло','Синє скло'],lens:['Блакитні фари','Бурштинові фари','Лілові фари','Зелені фари'],
    mats:['Пісочні килимки','Червоні килимки','Сині килимки'],covers:['Медові чохли','Вишневі чохли','Морські чохли'],
    finish:['Матова фарба','Перламутр'],second:['Білий верх','Графітовий верх','Медовий верх','Бірюзовий верх'],
    decal:['Смуги','Полум’я','Зірки','Квіти','Лапки']
};
// Parts that need the same place. A spoiler and a roof rack meet only where the spoiler stands on the roof.
const replaces={nose:['bull','winch'],valance:['rear'],airfoil:['rack']};
const onRoof=model=>{const s=fit[model];return !!s&&!s.bed&&s.deck[1]>s.belt+.3;};
const clash=(k,kit,model)=>!!replaces[k]?.includes(kit)&&(kit!=='rack'||onRoof(model));
// The other way round: a bull bar takes the place of a cosmetic bumper, which stays paid for.
function giveWay(r,kit,model){
    const off=(k,name)=>{r.own=[...new Set([...(r.own||[]),name])];delete r[k];};
    for(const k of Object.keys(replaces))if(r[k]&&clash(k,kit,model))off(k,k+':'+r[k]);
    if(r.wing&&clash('airfoil',kit,model))off('wing','wing:1');
    if(kit==='wing'&&r.rack&&onRoof(model))off('rack','kit:rack');
}
const roofs=[0,0xfaf4e4,0x202731,0xf9af35,0x179b9a],lights=[0,0x39caff,0xffad23,0xbc7aff,0x55fdb3];
const packs=[
    {paint:0xc0221d,rim:0x151515,spoke:2,airfoil:4,nose:2,pipes:2,second:2,decal:1,covers:2},
    {paint:0x2f8a3c,rim:0x151515,spoke:4,nose:1,hood:1,finish:1,lens:2,mats:1},
    {paint:0x2c5fb3,rim:0xb8b8b8,spoke:6,tint:1,finish:2,second:1,covers:1},
    {paint:0x7a3aa0,rim:0xd4a636,spoke:5,airfoil:3,lens:3,second:3,decal:3,mats:2,covers:2}
];
const names=['Гонка','Бездоріжжя','Місто','Свято'];
const keys=Object.keys(prices);
const normalize=values=>Object.fromEntries(keys.map(k=>[k,values[k]||0]));
const choose=(values,random)=>values[Math.floor(random()*values.length)];
function surprise(random=Math.random){
    const [paint,rim,second,lens,covers]=choose([
        [0x2c5fb3,0xf0f0f0,1,1,3],[0xc0221d,0x151515,2,2,2],[0xe86aa8,0xf0f0f0,1,3,2],
        [0x1d1f22,0xd4a636,3,2,1],[0xf2f2ee,0x151515,4,4,3],[0x7a3aa0,0xd4a636,3,3,1],
        [0xe0702a,0x151515,2,2,1],[0x7cc6e6,0xf0f0f0,1,1,3]],random);
    return normalize({paint,rim,second,lens,covers,mats:covers,spoke:choose([1,2,3,4,5,6],random),
        airfoil:choose([0,1,2,3,4],random),finish:choose([1,2],random),decal:choose([1,2,3,4,5],random),
        hood:choose([0,1],random),pipes:choose([0,1,2],random),tint:1});
}
// Calculate on a copy. Only individual parts go in the inventory, never the
// dice button or a pack ID, so a shared component cannot be billed twice.
function plan(r,values,model){
    const own=new Set(r.own||[]),patch={};
    let cost=0;
    for(const [key,value] of Object.entries(values)){
        if(!Object.hasOwn(prices,key)||value===(r[key]??0))continue;
        if(r[key]!=null)own.add(key+':'+r[key]);
        const part=key+':'+value;
        if(value&&!own.has(part)){own.add(part);cost+=prices[key];}
        patch[key]=value;
    }
    return {cost,changed:!!Object.keys(patch).length,apply(out){
        for(const [k,v] of Object.entries(patch)){
            if(v)out[k]=v;else delete out[k];
            // One place, one part. What comes off stays in the inventory (race-garage.js remember).
            if(v)for(const other of replaces[k]||[])if(out[other]&&clash(k,other,model)){own.add('kit:'+other);delete out[other];}
        }
        if(own.size)out.own=[...own];
    }};
}
const sections=[['pack'],['spoke'],['airfoil'],['nose','valance','hood','pipes'],['tint','lens'],['mats','covers'],['finish','second'],['decal']];
const titles=['Набори','Диски','Спойлери','Кузов','Скло та світло','Салон','Фарба','Наклейки'];
const dice='<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="5" width="38" height="38" rx="10" fill="#27684f"/><path stroke="white" stroke-width="6" stroke-linecap="round" d="M15 15h.1M33 15h.1M24 24h.1M15 33h.1M33 33h.1"/></svg>';
const pages=new WeakMap();
function render(body,g){
    const page=pages.get(g.car)||0,r=g.r,img=id=>g.thumb(g.car.model,id);
    const photo=(k,i)=>img(k+'-'+i);
    const tile=(html,on,price,key,label)=>g.big(html,on,price,key).replace('<button ','<button aria-label="'+label+'" ');
    const menu=sections.map(([k],i)=>`<button type="button" data-pick="page:${i}" aria-pressed="${i===page}" aria-label="${titles[i]}">${photo(k,k==='decal'?4:1)}</button>`);
    let html='<div class="style-menu">'+menu.join('')+'</div>';
    if(page===0){
        html+=tile(dice,false,0,'shuffle','Випадковий вигляд');
        packs.forEach((set,i)=>{
            const p=plan(r,normalize(set),g.car.model);
            html+=tile(photo('pack',i+1),!p.changed,p.cost,'pack:'+i,names[i]);
        });
    }else for(const k of sections[page]){
        labels[k].forEach((title,i)=>{
            const n=i+1,on=r[k]===n;
            html+=tile(photo(k,n),on,on?0:plan(r,{[k]:n}).cost,'look:'+k+':'+n,title);
        });
    }
    body.innerHTML=html;
    body.scrollTop=0;
}
function pick(b,k,v,g){
    if(g.car.farm||g.car.netTune)return;
    if(k==='page'){
        if(sections[v]){pages.set(g.car,+v);g.render();}
        return;
    }
    let values;
    if(k==='shuffle')values=surprise();
    else if(k==='pack'&&packs[v])values=normalize(packs[v]);
    else if(k==='look'){
        const n=Number(b.dataset.pick.split(':')[2]);
        if(!Object.hasOwn(labels,v)||!labels[v][n-1])return;
        values={[v]:g.r[v]===n?0:n};
    }else return;
    const p=plan(g.r,values,g.car.model);
    if((p.changed||k==='shuffle')&&g.charge(b,p.cost)){p.apply(g.r);g.apply();}
}
if(typeof document!=='undefined'){
    const sheet=document.createElement('style');
    sheet.textContent=`
#garage-ui .style-menu{display:grid;grid-template-columns:repeat(8,1fr);gap:4px;flex-basis:100%;max-width:570px}
#garage-ui .style-menu button{min-width:0;padding:0;background:#fff;border-radius:10px;border:2px solid #d5dacd;overflow:hidden}
#garage-ui .style-menu button[aria-pressed=true]{border-color:#23704b;box-shadow:0 0 0 1px #23704b}
#garage-ui .style-menu img{width:100%;height:44px;object-fit:cover;display:block}
#garage-ui:has(.style-menu) .gu-tabs{display:flex;flex-wrap:nowrap;overflow-x:auto;padding:4px;min-width:0}
#garage-ui:has(.style-menu) .gu-tabs button{width:46px;height:46px}
#garage-ui:has(.style-menu) .gu-body{max-height:min(46dvh,355px);padding-top:5px}
#garage-ui:has(.style-menu) .gu-big[data-pick=shuffle]{height:80px}
#garage-ui:has(.style-menu):has(.gu-try) .gu-tabs,
#garage-ui:has(.style-menu):has(.gu-try) .style-menu,
#garage-ui:has(.style-menu):has(.gu-try) .gu-big:not(.gu-trying),
#garage-ui:has(.style-menu) .gu-trying small{display:none}
#garage-ui:has(.style-menu):has(.gu-try) .gu-top{justify-content:flex-end}
#garage-ui:has(.style-menu) .gu-try{display:contents}
#garage-ui:has(.style-menu) .gu-try [data-trial=yes]{order:3}
#garage-ui:has(.style-menu) .gu-trying{order:2;outline:none}
#garage-ui:has(.style-menu) .gu-trying:not([data-pick=shuffle]){pointer-events:none}
#garage-ui:has(.style-menu):has(.gu-try) .gu-body{gap:12px;padding:5px 0 23px;min-height:0;align-items:center}
@media(max-height:480px){
 #garage-ui:has(.style-menu):has(.gu-try) .gu-top{position:absolute;right:14px;top:10px}
 #garage-ui:has(.style-menu):has(.gu-try) .gu-body{justify-content:flex-start}
 #garage-ui:has(.style-menu):has(.gu-try) .gu-coins{display:none}
}
`;
    document.head.append(sheet);
}

// Where the parts go on each car. Metres, rest position, forward is positive even for the reversed SUV.
// The table is written by tools/car-fit.cjs from the GLB itself. To add a car:
//   1. put city/cars/<model>.glb in place and add its row to carSpecs (car-physics.js);
//   2. run   node voxel-field/tools/car-fit.cjs <model> --write
//   3. look at the result and correct by hand, if needed, the fields a ray cannot judge — shell:1 (no floor and
//      no seat rails in the model), belt (bottom of
//      the side windows), lamp (headlight: x, y, half width, half
//      height; its depth is measured), seat, stock (factory paint), feet (place of the spoiler: distance behind the origin, half distance). The tool keeps them on the next run;
//   4. run   node --test voxel-field/tests/car-parts.test.js   and shoot the tiles (tools/garage-thumbs.py).
// deck   = distance behind the origin, height, half distance between the spoiler feet, slopes along and across,
//          free panel ahead of it before the rear window
// edge   = rear edge of the roof, boot lid or tailgate from the middle out: x, z, height there and 16 cm ahead
// hood   = 5 x 4 heights under the scoop; bonnet = its middle: z, height, tilt, and its size (a short hood gets a smaller one)
// front, back = lower edge of the bumper, lower edge of a number plate or lamps in it (if any) and four outlines of it (6 cm apart), from the middle to the wheel arch
const fit={
/* car-fit:start */
    hatchback:{deck:[1.215,1.446,.48,.072,-.114,.3],
        edge:[[0,1.33,1.467,1.477],[.074,1.33,1.463,1.473],[.148,1.325,1.459,1.47],[.222,1.325,1.454,1.466],[.296,1.325,1.45,1.461],[.369,1.325,1.445,1.456],[.443,1.32,1.441,1.452],[.517,1.268,1.408,1.422],[.591,1.215,1.375,1.391]],
        bonnet:[1.473,.925,.392,.833],
        hood:[1.006,1.002,.997,.991,.966,.963,.958,.952,.925,.923,.92,.917,.868,.866,.863,.86,.811,.81,.808,.805],
        belt:0.96,
        front:{y:.2,rows:[[0,1.893,.084,1.885,.168,1.878,.251,1.87,.335,1.863,.418,1.852,.501,1.839,.585,1.826,.662,1.801,.721,1.741,.779,1.68,.812,1.603,.835,1.523],[0,1.9,.085,1.892,.171,1.885,.256,1.877,.341,1.87,.426,1.859,.51,1.844,.595,1.829,.674,1.804,.734,1.743,.792,1.681,.828,1.604,.855,1.523],[0,1.907,.087,1.9,.174,1.892,.261,1.885,.347,1.877,.434,1.866,.52,1.85,.605,1.834,.685,1.808,.747,1.745,.806,1.682,.845,1.605,.874,1.523],[0,1.912,.088,1.905,.176,1.897,.264,1.89,.351,1.882,.439,1.871,.525,1.854,.612,1.838,.693,1.809,.755,1.746,.816,1.683,.856,1.606,.887,1.523]]},
        back:{y:.31,rows:[[0,1.842,.075,1.842,.15,1.842,.226,1.842,.301,1.841,.376,1.837,.451,1.832,.526,1.827,.6,1.817,.67,1.79,.736,1.754,.789,1.702,.831,1.639],[0,1.863,.077,1.863,.153,1.863,.23,1.861,.306,1.857,.383,1.852,.459,1.847,.536,1.842,.612,1.836,.68,1.8,.745,1.761,.797,1.705,.836,1.639],[0,1.88,.078,1.88,.156,1.88,.234,1.877,.312,1.872,.389,1.867,.467,1.862,.545,1.857,.622,1.845,.69,1.808,.755,1.765,.806,1.707,.845,1.639],[0,1.897,.079,1.897,.159,1.897,.238,1.893,.317,1.887,.396,1.882,.475,1.877,.554,1.871,.631,1.855,.698,1.814,.764,1.77,.815,1.71,.851,1.639]]},
        lamp:[.69,.705,.055,.045,1.67,-1.075,-.42],
        seat:[.38,.42,.07,.225],
        stock:0x8e1512,
        shell:1},
    Hybrid:{deck:[1.99,1.154,.5,.192,-.037,.11],
        edge:[[0,2.09,1.154,1.186],[.101,2.09,1.15,1.182],[.202,2.09,1.146,1.177],[.303,2.09,1.143,1.173],[.404,2.09,1.139,1.169],[.505,2.09,1.135,1.165],[.606,2.09,1.13,1.145],[.707,2.04,1.116,1.124],[.808,1.99,1.093,1.074]],
        bonnet:[1.677,.895,.293,.983],
        hood:[.975,.973,.969,.965,.935,.933,.93,.927,.895,.893,.89,.887,.849,.846,.843,.84,.785,.783,.78,.776],
        belt:0.94,
        front:{y:.19,rows:[[0,2.202,.086,2.194,.171,2.186,.257,2.177,.342,2.162,.423,2.134,.504,2.105,.585,2.076,.666,2.048,.736,2,.788,1.932,.836,1.861,.878,1.785],[0,2.212,.086,2.204,.171,2.195,.257,2.187,.341,2.173,.422,2.142,.502,2.111,.582,2.08,.662,2.049,.732,2,.784,1.932,.832,1.861,.874,1.785],[0,2.221,.086,2.213,.171,2.205,.257,2.197,.341,2.183,.42,2.149,.499,2.116,.578,2.083,.658,2.049,.725,1.998,.778,1.931,.828,1.861,.869,1.785],[0,2.23,.085,2.222,.171,2.214,.256,2.205,.34,2.191,.418,2.156,.497,2.12,.575,2.085,.653,2.05,.718,1.996,.772,1.929,.823,1.86,.865,1.785]]},
        back:{y:.28,rows:[[0,2.161,.097,2.161,.194,2.161,.291,2.161,.388,2.161,.485,2.161,.582,2.161,.674,2.141,.743,2.074,.813,2.007,.843,1.918,.849,1.821,.854,1.724],[0,2.179,.103,2.179,.205,2.179,.308,2.179,.411,2.179,.513,2.179,.616,2.179,.715,2.157,.809,2.114,.851,2.032,.857,1.929,.863,1.827,.868,1.724],[0,2.198,.105,2.198,.21,2.198,.314,2.198,.419,2.198,.524,2.198,.629,2.198,.73,2.175,.824,2.13,.865,2.038,.871,1.933,.877,1.829,.881,1.724],[0,2.217,.107,2.217,.214,2.217,.321,2.217,.428,2.217,.535,2.217,.642,2.216,.745,2.192,.838,2.142,.879,2.045,.881,1.938,.881,1.831,.882,1.724]]},
        lamp:[.57,.715,.05,.043,2.024,-.52,-.98],
        seat:[.38,.46,.24,.25],
        stock:0xc9cacc},
    suv:{deck:[1.79,1.846,.5,0,-.02,.3],
        edge:[[0,1.925,1.856,1.856],[.108,1.915,1.854,1.854],[.217,1.91,1.851,1.851],[.325,1.905,1.849,1.849],[.433,1.895,1.847,1.847],[.542,1.89,1.845,1.845],[.65,1.885,1.843,1.843],[.758,1.875,1.841,1.841],[.867,1.835,1.838,1.838]],
        bonnet:[1.472,1.309,.187,1],
        hood:[1.353,1.353,1.353,1.353,1.334,1.334,1.334,1.334,1.309,1.31,1.31,1.31,1.278,1.279,1.279,1.279,1.237,1.238,1.238,1.238],
        belt:1.33,
        front:{y:.49,rows:[[0,2.102,.059,2.102,.119,2.102,.178,2.102,.238,2.102,.297,2.101,.357,2.099,.416,2.097,.476,2.095,.535,2.092,.594,2.09,.634,2.051,.644,1.994],[0,2.102,.059,2.102,.119,2.102,.178,2.102,.238,2.102,.297,2.101,.357,2.099,.416,2.097,.476,2.095,.535,2.092,.594,2.09,.634,2.051,.644,1.994],[0,2.138,.065,2.138,.129,2.138,.194,2.138,.259,2.138,.323,2.137,.388,2.134,.453,2.132,.517,2.129,.582,2.127,.642,2.112,.664,2.058,.666,1.994],[0,2.15,.067,2.15,.135,2.15,.202,2.15,.269,2.15,.337,2.147,.404,2.145,.471,2.143,.539,2.14,.606,2.137,.668,2.123,.685,2.061,.686,1.994]]},
        back:{y:.6,plate:.71,rows:[[0,2.039,.085,2.039,.169,2.039,.254,2.039,.338,2.039,.423,2.037,.507,2.035,.592,2.033,.674,2.015,.755,1.991,.835,1.963,.912,1.93,.963,1.869],[0,2.125,.095,2.125,.19,2.125,.284,2.123,.379,2.121,.474,2.119,.569,2.117,.663,2.111,.756,2.094,.85,2.077,.936,2.047,.963,1.963,.964,1.869],[0,2.158,.098,2.158,.196,2.156,.295,2.154,.393,2.151,.491,2.149,.589,2.147,.687,2.14,.784,2.125,.881,2.109,.963,2.065,.963,1.967,.964,1.869],[0,2.158,.098,2.158,.196,2.156,.295,2.154,.393,2.151,.491,2.149,.589,2.147,.687,2.14,.784,2.125,.881,2.109,.963,2.065,.963,1.967,.964,1.869]]},
        lamp:[.605,1.025,.072,.072,2.032,-.088,-.011],
        seat:[.43,.79,.02,.496],
        stock:0xb9bab9,
        shell:1},
    niva:{stock:0x99a286,
        deck:[1.215,1.503,.5,.099,-.131,.3],
        edge:[[0,1.415,1.484,1.517],[.079,1.415,1.483,1.517],[.158,1.415,1.482,1.516],[.236,1.415,1.481,1.514],[.315,1.415,1.478,1.512],[.394,1.4,1.479,1.51],[.473,1.378,1.472,1.503],[.552,1.355,1.473,1.497],[.63,1.355,1.441,1.475]],
        bonnet:[1.105,.982,.097,1],
        hood:[1.01,1.01,1.011,1.007,.996,.996,.995,.994,.982,.981,.981,.98,.967,.966,.966,.965,.948,.948,.947,.946],
        belt:0.99,
        front:{y:.26,rows:[[0,1.665,.069,1.665,.137,1.665,.206,1.665,.274,1.665,.343,1.665,.411,1.663,.479,1.658,.547,1.648,.615,1.636,.679,1.615,.725,1.567,.745,1.501],[0,1.699,.073,1.699,.145,1.699,.218,1.699,.291,1.699,.364,1.698,.436,1.694,.508,1.683,.58,1.673,.652,1.66,.717,1.633,.754,1.572,.77,1.501],[0,1.71,.073,1.71,.147,1.71,.22,1.71,.293,1.71,.367,1.708,.439,1.699,.512,1.686,.584,1.672,.656,1.659,.722,1.633,.761,1.573,.778,1.501],[0,1.714,.074,1.714,.148,1.714,.222,1.714,.296,1.712,.37,1.71,.443,1.701,.516,1.687,.588,1.674,.661,1.66,.728,1.634,.767,1.573,.786,1.501]]},
        back:{y:.29,rows:[[0,1.818,.082,1.819,.163,1.821,.245,1.822,.327,1.823,.408,1.825,.49,1.826,.571,1.814,.65,1.793,.709,1.744,.721,1.664,.729,1.583,.736,1.501],[0,1.874,.088,1.874,.176,1.874,.264,1.874,.352,1.874,.44,1.87,.528,1.858,.615,1.845,.701,1.827,.754,1.764,.765,1.677,.773,1.589,.781,1.501],[0,1.883,.089,1.883,.178,1.883,.267,1.883,.357,1.883,.445,1.876,.534,1.864,.622,1.851,.708,1.831,.763,1.767,.776,1.679,.784,1.59,.792,1.501],[0,1.885,.089,1.885,.179,1.885,.268,1.885,.358,1.884,.447,1.875,.535,1.863,.624,1.851,.711,1.832,.766,1.767,.78,1.679,.79,1.59,.801,1.501]]},
        lamp:[.588,.635,.083,.085,1.58,-.014,.018],
        seat:[.37,.529,-.03,.344]},
    canyon:{bed:1,
        stock:0xadaa9e,
        deck:[2.556,1.327,.83,.05,.044,.3],
        edge:[[0,2.769,1.349,1.349],[.091,2.769,1.348,1.348],[.182,2.767,1.347,1.347],[.273,2.764,1.345,1.345],[.364,2.761,1.342,1.342],[.456,2.756,1.338,1.338],[.547,2.75,1.333,1.333],[.638,2.743,1.327,1.327],[.729,2.735,1.321,1.321]],
        bonnet:[1.757,1.329,.087,1],
        hood:[1.355,1.37,1.368,1.366,1.342,1.358,1.357,1.355,1.329,1.347,1.346,1.343,1.316,1.337,1.334,1.33,1.303,1.318,1.318,1.317],
        belt:1.23,
        front:{y:.41,plate:.46,rows:[[0,2.567,.093,2.567,.186,2.562,.278,2.549,.371,2.536,.463,2.522,.555,2.509,.64,2.477,.718,2.425,.795,2.373,.87,2.318,.922,2.243,.947,2.154],[0,2.567,.093,2.567,.186,2.562,.278,2.549,.371,2.536,.463,2.522,.555,2.509,.64,2.477,.718,2.425,.795,2.373,.87,2.318,.922,2.243,.947,2.154],[0,2.567,.093,2.567,.186,2.562,.278,2.549,.371,2.536,.463,2.522,.555,2.509,.64,2.477,.718,2.425,.795,2.373,.87,2.318,.922,2.243,.947,2.154],[0,2.566,.096,2.566,.191,2.563,.286,2.552,.381,2.542,.476,2.531,.571,2.521,.659,2.492,.736,2.435,.814,2.379,.887,2.318,.943,2.242,.979,2.154]]},
        back:{y:.45,plate:.585,rows:[[0,2.83,.121,2.83,.242,2.83,.363,2.828,.483,2.814,.603,2.8,.723,2.784,.833,2.744,.882,2.634,.908,2.516,.92,2.396,.93,2.275,.941,2.155],[0,2.83,.121,2.83,.242,2.83,.363,2.828,.483,2.814,.603,2.8,.723,2.784,.833,2.744,.882,2.634,.908,2.516,.92,2.396,.93,2.275,.941,2.155],[0,2.83,.123,2.83,.246,2.83,.37,2.83,.493,2.821,.615,2.81,.738,2.797,.849,2.754,.897,2.641,.929,2.522,.943,2.4,.956,2.277,.969,2.155],[0,2.812,.125,2.816,.25,2.821,.375,2.825,.499,2.824,.624,2.817,.749,2.807,.861,2.763,.907,2.647,.939,2.527,.955,2.403,.97,2.279,.984,2.155]]},
        lamp:[.805,.935,.045,.036,2.362,-.64,.019],
        seat:[.43,.84,.31,.59]},
    raptor:{bed:1,
        stock:0x2761a2,
        deck:[2.83,1.467,.87,.007,.023,.3],
        edge:[[0,3.037,1.475,1.475],[.081,3.036,1.475,1.475],[.163,3.034,1.475,1.475],[.244,3.031,1.475,1.475],[.325,3.026,1.475,1.475],[.406,3.02,1.475,1.475],[.488,3.012,1.475,1.475],[.569,3.003,1.474,1.474],[.65,2.993,1.474,1.474]],
        bonnet:[1.917,1.503,.135,1],
        hood:[1.532,1.532,1.532,1.529,1.515,1.514,1.513,1.524,1.503,1.501,1.499,1.497,1.475,1.474,1.473,1.475,1.447,1.448,1.447,1.445],
        belt:1.4,
        front:{y:.54,rows:[[0,2.807,.095,2.804,.189,2.8,.284,2.796,.377,2.785,.471,2.769,.562,2.745,.648,2.706,.724,2.65,.798,2.591,.862,2.522,.923,2.449,.984,2.377],[0,2.807,.095,2.804,.189,2.8,.284,2.796,.377,2.785,.471,2.769,.562,2.745,.648,2.706,.724,2.65,.798,2.591,.862,2.522,.923,2.449,.984,2.377],[0,2.798,.098,2.798,.197,2.798,.295,2.798,.393,2.786,.49,2.771,.583,2.741,.667,2.691,.747,2.633,.824,2.572,.899,2.509,.973,2.444,1.045,2.377],[0,2.8,.098,2.8,.197,2.8,.295,2.8,.392,2.788,.49,2.773,.582,2.74,.665,2.688,.741,2.627,.817,2.564,.893,2.502,.969,2.44,1.045,2.377]]},
        back:{y:.6,plate:.61,rows:[[0,3.078,.134,3.078,.267,3.077,.401,3.073,.533,3.055,.665,3.033,.796,3.012,.922,2.976,.979,2.86,1.011,2.731,1.044,2.601,1.076,2.471,1.108,2.342],[0,3.083,.139,3.083,.277,3.083,.416,3.081,.555,3.073,.693,3.066,.832,3.059,.957,3.013,1.002,2.885,1.031,2.749,1.059,2.613,1.088,2.478,1.116,2.342],[0,3.087,.139,3.087,.279,3.087,.418,3.085,.557,3.076,.696,3.068,.835,3.06,.962,3.016,1.008,2.887,1.036,2.751,1.065,2.615,1.094,2.478,1.122,2.342],[0,2.995,.139,3.001,.277,3.007,.416,3.014,.554,3.02,.693,3.024,.831,3.028,.961,3.013,1.006,2.884,1.035,2.748,1.065,2.613,1.094,2.477,1.124,2.342]]},
        lamp:[.828,1.19,.058,.032,2.447,-.723,-.161],
        seat:[.5,1.012,.28,.693]},
    zhiguli:{stock:0xcecbc0,
        deck:[2.07,.879,.5,.109,-.068,.3],
        edge:[[0,2.175,.881,.9],[.086,2.175,.88,.898],[.172,2.175,.878,.896],[.259,2.175,.876,.893],[.345,2.175,.873,.891],[.431,2.175,.87,.888],[.517,2.17,.864,.883],[.603,2.17,.858,.877],[.69,2.16,.842,.864]],
        bonnet:[1.258,.882,.109,1],
        hood:[.909,.873,.904,.9,.896,.895,.893,.891,.882,.881,.88,.878,.864,.863,.862,.862,.845,.844,.844,.843],
        belt:0.92,
        front:{y:.35,rows:[[0,1.848,.078,1.848,.156,1.847,.235,1.845,.312,1.84,.39,1.833,.468,1.826,.546,1.819,.624,1.812,.699,1.791,.727,1.718,.742,1.642,.745,1.564],[0,1.854,.08,1.854,.16,1.852,.241,1.85,.321,1.847,.401,1.843,.481,1.839,.561,1.835,.641,1.83,.707,1.797,.736,1.723,.749,1.644,.751,1.564],[0,1.832,.08,1.832,.159,1.831,.239,1.83,.319,1.829,.399,1.828,.478,1.827,.558,1.825,.638,1.824,.706,1.795,.733,1.721,.748,1.643,.758,1.564],[0,1.787,.076,1.787,.151,1.787,.227,1.786,.302,1.784,.377,1.773,.452,1.763,.527,1.752,.602,1.742,.677,1.731,.745,1.714,.755,1.639,.762,1.564]]},
        back:{y:.36,rows:[[0,2.251,.113,2.248,.227,2.246,.34,2.243,.453,2.24,.566,2.238,.677,2.229,.721,2.129,.736,2.016,.739,1.903,.74,1.79,.741,1.677,.743,1.564],[0,2.275,.116,2.272,.231,2.27,.347,2.267,.463,2.265,.579,2.262,.692,2.249,.731,2.141,.746,2.026,.75,1.911,.75,1.795,.75,1.679,.75,1.564],[0,2.278,.116,2.276,.232,2.273,.348,2.27,.464,2.268,.58,2.265,.693,2.251,.732,2.142,.745,2.027,.749,1.911,.752,1.795,.755,1.679,.757,1.564],[0,2.19,.109,2.188,.217,2.186,.326,2.184,.435,2.182,.544,2.178,.652,2.173,.719,2.105,.738,1.998,.746,1.889,.753,1.781,.759,1.672,.765,1.564]]},
        lamp:[.53,.65,.15,.068,1.761,-.113,.143],
        seat:[.35,.56,.08,.31]},
    muscle:{stock:0xce4d12,
        deck:[2.305,1.01,.5,.036,-.042,.3],
        edge:[[0,2.485,1.021,1.019],[.094,2.485,1.025,1.018],[.187,2.48,1.026,1.018],[.281,2.475,1.027,1.016],[.374,2.47,1.026,1.014],[.468,2.455,1.025,1.013],[.561,2.44,1.021,1.01],[.655,2.415,1.015,.999],[.749,2.39,.989,1.005]],
        bonnet:[1.082,.99,.007,1],
        hood:[.98,.98,.979,.977,.984,.984,.983,.981,.99,.99,.989,.987,.982,.982,.981,.979,.973,.973,.972,.97],
        belt:1.01,
        front:{y:.18,rows:[[0,2.282,.096,2.282,.193,2.28,.289,2.274,.385,2.265,.481,2.252,.576,2.234,.669,2.212,.748,2.157,.818,2.092,.852,2.002,.884,1.911,.917,1.82],[0,2.279,.097,2.279,.195,2.276,.292,2.271,.389,2.261,.485,2.246,.58,2.226,.674,2.201,.767,2.17,.836,2.105,.859,2.011,.879,1.916,.899,1.82],[0,2.291,.099,2.291,.199,2.288,.298,2.282,.396,2.272,.495,2.26,.592,2.237,.688,2.212,.781,2.179,.85,2.111,.873,2.015,.893,1.918,.912,1.82],[0,2.286,.1,2.286,.201,2.283,.301,2.276,.401,2.269,.501,2.261,.6,2.243,.696,2.214,.791,2.182,.861,2.114,.884,2.017,.903,1.919,.922,1.82]]},
        back:{y:.27,plate:.58,rows:[[0,2.501,.116,2.501,.232,2.501,.349,2.501,.465,2.501,.577,2.486,.677,2.427,.777,2.368,.838,2.277,.86,2.163,.882,2.049,.905,1.935,.927,1.82],[0,2.501,.118,2.501,.236,2.501,.354,2.501,.471,2.501,.586,2.485,.692,2.435,.798,2.382,.851,2.284,.873,2.168,.895,2.052,.916,1.937,.937,1.82],[0,2.47,.118,2.47,.236,2.467,.354,2.462,.472,2.453,.589,2.44,.706,2.421,.817,2.389,.864,2.286,.884,2.17,.905,2.053,.925,1.937,.945,1.82],[0,2.478,.119,2.477,.239,2.475,.358,2.469,.477,2.46,.596,2.449,.714,2.431,.827,2.395,.874,2.292,.894,2.174,.914,2.056,.933,1.938,.953,1.82]]},
        lamp:[.605,.72,.155,.062,2.31,-.2,.052],
        seat:[.36,.525,-.22,.18]},
    coupe:{stock:0x1d614b,
        deck:[1.93,.927,.36,.069,-.187,.3],
        edge:[[0,2.095,.938,.939],[.094,2.09,.937,.939],[.187,2.09,.936,.938],[.281,2.07,.936,.938],[.374,1.99,.921,.93],[.468,1.988,.893,.923],[.561,1.985,.86,.884],[.655,1.95,.856,.877],[.749,1.92,.849,.868]],
        bonnet:[1.185,.767,.235,1],
        hood:[.841,.841,.84,.839,.804,.805,.808,.807,.767,.768,.773,.773,.734,.735,.738,.739,.701,.702,.706,.707],
        belt:0.91,
        front:{y:.18,rows:[[0,2.105,.088,2.103,.175,2.097,.262,2.086,.348,2.068,.433,2.046,.515,2.016,.597,1.983,.674,1.942,.737,1.882,.785,1.809,.808,1.725,.821,1.638],[0,2.098,.088,2.096,.176,2.09,.265,2.084,.353,2.077,.437,2.051,.517,2.014,.596,1.974,.675,1.934,.743,1.88,.786,1.803,.817,1.72,.849,1.638],[0,2.113,.09,2.11,.18,2.105,.27,2.099,.36,2.088,.445,2.061,.526,2.02,.606,1.979,.687,1.939,.757,1.885,.801,1.806,.834,1.722,.866,1.638],[0,2.134,.091,2.132,.182,2.125,.273,2.113,.362,2.093,.448,2.065,.53,2.024,.611,1.982,.692,1.941,.764,1.886,.812,1.809,.845,1.724,.876,1.638]]},
        back:{y:.27,plate:.53,rows:[[0,2.189,.097,2.189,.191,2.173,.281,2.141,.372,2.108,.463,2.076,.554,2.043,.645,2.011,.735,1.976,.805,1.911,.845,1.824,.874,1.732,.898,1.638],[0,2.189,.099,2.189,.196,2.177,.29,2.148,.384,2.118,.478,2.089,.572,2.059,.666,2.028,.757,1.99,.824,1.921,.859,1.829,.886,1.734,.908,1.638],[0,2.152,.1,2.151,.199,2.146,.299,2.136,.397,2.12,.495,2.1,.591,2.074,.686,2.042,.776,2.001,.84,1.926,.87,1.832,.896,1.735,.918,1.638],[0,2.167,.101,2.166,.203,2.161,.304,2.151,.404,2.134,.502,2.111,.6,2.085,.697,2.053,.788,2.01,.85,1.932,.878,1.835,.902,1.737,.927,1.638]]},
        lamp:[.65,.66,.105,.08,1.915,.051,-.257],
        seat:[.34,.48,-.22,.17],
        feet:[1.93,.36]},
    supercar:{stock:0xe5aa12,
        deck:[1.992,.871,.5,.099,-.048,.3],
        edge:[[0,2.127,.866,.885],[.103,2.112,.869,.886],[.207,2.107,.868,.885],[.31,2.112,.865,.882],[.414,2.097,.863,.88],[.517,2.082,.86,.876],[.621,2.072,.855,.872],[.724,2.057,.848,.865],[.827,2.022,.845,.86]],
        bonnet:[1.763,.556,.24,.767],
        hood:[.612,.612,.612,.612,.585,.585,.585,.585,.556,.556,.556,.556,.53,.53,.53,.529,.502,.502,.502,.5],
        belt:0.85,
        front:{y:.18,rows:[[0,2.233,.094,2.228,.187,2.221,.279,2.203,.369,2.179,.457,2.146,.543,2.108,.626,2.067,.706,2.018,.781,1.962,.842,1.892,.893,1.813,.909,1.722],[0,2.231,.091,2.228,.182,2.219,.271,2.197,.354,2.16,.438,2.122,.519,2.081,.599,2.037,.68,1.993,.76,1.949,.825,1.886,.871,1.807,.903,1.722],[0,2.24,.093,2.237,.186,2.227,.277,2.21,.364,2.178,.45,2.143,.536,2.105,.617,2.061,.695,2.009,.77,1.954,.834,1.888,.882,1.808,.917,1.722],[0,2.24,.093,2.238,.186,2.228,.278,2.211,.366,2.179,.454,2.147,.535,2.101,.615,2.053,.695,2.004,.773,1.954,.837,1.886,.887,1.807,.925,1.722]]},
        back:{y:.27,plate:.63,rows:[[0,2.096,.095,2.096,.19,2.096,.285,2.096,.379,2.092,.474,2.087,.569,2.08,.656,2.049,.739,2.003,.822,1.958,.901,1.907,.94,1.822,.957,1.728],[0,2.088,.097,2.088,.193,2.088,.29,2.088,.387,2.088,.483,2.085,.58,2.079,.671,2.05,.76,2.012,.849,1.974,.924,1.916,.951,1.824,.967,1.728],[0,2.096,.098,2.095,.196,2.093,.294,2.087,.392,2.079,.49,2.07,.587,2.062,.684,2.047,.778,2.019,.871,1.986,.938,1.921,.96,1.825,.975,1.728],[0,2.138,.1,2.137,.201,2.135,.301,2.129,.401,2.119,.5,2.104,.599,2.087,.696,2.063,.793,2.036,.886,2,.947,1.926,.966,1.827,.982,1.728]]},
        lamp:[.7,.59,.1,.038,1.781,-.161,-1.111],
        seat:[.34,.395,.07,.14]}
/* car-fit:end */
};
const stickers=new Map();
function sticker(T,id){
    if(stickers.has(id))return stickers.get(id);
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=192;
    const ctx=canvas.getContext('2d');
    function finish(color,line='#292237',width=5){
        ctx.lineJoin='round';ctx.strokeStyle=line;ctx.lineWidth=width;ctx.stroke();
        ctx.fillStyle=color;ctx.fill();
    }
    const circle=(x,y,r,color)=>{
        ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);finish(color);
    };
    if(id===2){
        for(const [scale,color] of [[1,'#c31420'],[.74,'#ff7322'],[.46,'#ffde4e']]){
            ctx.save();ctx.translate(18,96);ctx.scale(scale,scale);
            ctx.beginPath();ctx.moveTo(0,50);ctx.bezierCurveTo(110,102,300,10,475,26);
            ctx.bezierCurveTo(339,-13,193,51,208,9);ctx.bezierCurveTo(226,-24,286,-61,381,-79);
            ctx.bezierCurveTo(191,-63,140,19,112,-23);ctx.quadraticCurveTo(79,-70,0,-51);
            ctx.quadraticCurveTo(32,-12,0,50);finish(color,scale===1?'#fff1ba':color,6);ctx.restore();
        }
    }else for(let i=0;i<3;i++){
        ctx.save();ctx.translate(95+162*i,i===1?79:112);ctx.scale(i===1?1:.78,i===1?1:.78);ctx.rotate((i-1)*.28);
        if(id===3){
            ctx.beginPath();
            for(let j=0;j<10;j++){const a=j*Math.PI/5,r=j%2?36:78;ctx.lineTo(Math.sin(a)*r,-Math.cos(a)*r);}
            ctx.closePath();finish('#ffc842','#fffbe6',10);
        }else if(id===4){
            for(let j=0;j<6;j++){const a=Math.PI*j/3;circle(Math.cos(a)*48,Math.sin(a)*48,28,['#ff96af','#fff2fb','#ec99ff'][i]);}
            circle(0,0,28,'#ffc440');
        }else if(id===5){
            for(let j=0;j<4;j++){const a=(j-1.5)*.69;circle(Math.sin(a)*65,6-Math.cos(a)*56,16,'white');}
            ctx.beginPath();ctx.moveTo(0,52);ctx.bezierCurveTo(-83,98,-39,-15,0,-15);ctx.bezierCurveTo(39,-15,83,98,0,52);finish('white');
        }
        ctx.restore();
    }
    const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;stickers.set(id,t);return t;
}
// Paint in the original material, masked by the car's own atlas. Capture the
// rest matrix before carRig reparents the door, so decals open with the door.
function prepare(T,c,look,bodyNames){
    const spec=fit[c.model];if(!spec)return;
    const u=look.styleUniforms={
        vFinish:{value:0},vSecond:{value:new T.Color()},vRoof:{value:0},vTint:{value:0},vDecal:{value:0},
        vArt:{value:null},vBelt:{value:spec.belt}
    };
    c.mesh.updateMatrixWorld(true);
    const inv=c.mesh.matrixWorld.clone().invert();
    c.mesh.traverse(o=>{
        if(!o.isMesh)return;
        const name=o.material?.name;
        const glass=/^(Windows|windows1|steklo|stecloTon|RaptorM_Glass_WindowFront_Low1|Glass)$/.test(name);
        if(!glass&&!bodyNames.includes(name))return;
        if(glass)o.material=o.material.clone();
        const m=o.material,base=m.onBeforeCompile,cache=m.customProgramCacheKey();
        const local=new T.Matrix4().multiplyMatrices(inv,o.matrixWorld);
        if(carSpec(c).flip)local.premultiply(new T.Matrix4().makeScale(1,1,-1));
        const atlas=['suv','hatchback'].includes(c.model);
        const coord='varying vec3 vPanel;\n';
        m.customProgramCacheKey=()=>cache+'-style-'+(glass?'window':atlas?'atlas':'panel');
        m.onBeforeCompile=sh=>{
            base.call(m,sh);
            Object.assign(sh.uniforms,u,{styleMatrix:{value:local}});
            sh.vertexShader=coord+'uniform mat4 styleMatrix;\n'+sh.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\nvPanel=(styleMatrix*vec4(position,1.)).xyz;');
            const tint=`if(vTint>0. && vPanel.y>vBelt-.065){
                diffuseColor.rgb=mix(diffuseColor.rgb,vTint<1.5?vec3(.009,.018,.032):vec3(.019,.108,.185),.84);
                diffuseColor.a=max(diffuseColor.a,.86);
            }`;
            sh.fragmentShader=coord+'uniform float vFinish,vBelt,vTint,vRoof,vDecal;uniform vec3 vSecond;uniform sampler2D vArt;\n'+sh.fragmentShader;
            if(glass){
                sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n'+tint)
                    .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
                        if(vTint>0.&&vPanel.y>vBelt-.065)metalnessFactor=.14;`);
                return;
            }
            sh.fragmentShader=sh.fragmentShader
                .replace('#include <map_fragment>','float styleMask=0.;\n#include <map_fragment>')
                .replace('// style-paint',`
                    styleMask=k;
                    ${atlas?'if(k<.25){'+tint+'}':''}
                    if(vRoof>.5)diffuseColor.rgb=mix(diffuseColor.rgb,vSecond*(.81+.19*l),k*smoothstep(vBelt-.008,vBelt+.008,vPanel.y));
                    if(vDecal>.5&&k>.01){
                        float a=abs(vPanel.x);
                        float side=smoothstep(.48,.67,a);
                        vec2 uv=vec2(.5-vPanel.z/1.47,(vPanel.y-vBelt+.525)/.51);
                        if(vDecal<1.5){
                            float d=mix(abs(a-.16),abs(vPanel.y-vBelt+.19),side);
                            float stripe=1.-smoothstep(.052,.061,d)+smoothstep(.074,.08,d)*(1.-smoothstep(.09,.096,d));
                            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.97,.95,.89),k*stripe);
                        }else if(min(uv.x,uv.y)>0.&&max(uv.x,uv.y)<1.&&side>.8){
                            vec4 mark=texture2D(vArt,uv);
                            diffuseColor.rgb=mix(diffuseColor.rgb,mark.rgb,k*mark.a);
                        }
                    }
                    `)
                .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
                    if(vFinish>0.)roughnessFactor=mix(roughnessFactor,vFinish<1.5?.94:.23,styleMask);`)
                .replace('skyLight,gloss*','skyLight,(vFinish==1.?gloss*.09:gloss)*')
                .replace('#include <opaque_fragment>',`
                    if(vFinish>1.5){
                        float angle=1.-abs(dot(normalize(vViewPosition),normal));
                        outgoingLight=mix(outgoingLight,outgoingLight.brg*.73+vec3(.12,.08,.23),styleMask*(.15+.71*angle*angle));
                    }
                    #include <opaque_fragment>`);
        };
    });
}

// Batch the machined pieces into one draw per wheel, one for the body and
// one for upholstery. The wheel geometry is shared across all four hubs.
const finishes=new Map();
function batch(T,metal=true){
    const p=[],n=[],rgb=[],v=new T.Vector3(),color=new T.Color();
    function add(geo,paint,x,y,z,rx=0,ry=0,rz=0){
        geo.rotateX(rx);geo.rotateY(ry);geo.rotateZ(rz);geo.translate(x,y,z);
        const {position,normal}=geo.attributes;
        color.setHex(paint);
        for(let i=0;i<(geo.index?.count||position.count);i++){
            const j=geo.index?geo.index.getX(i):i;
            v.fromBufferAttribute(position,j);p.push(v.x,v.y,v.z);
            v.fromBufferAttribute(normal,j);n.push(v.x,v.y,v.z);
            rgb.push(color.r,color.g,color.b);
        }
        geo.dispose();
    }
    function bar(a,b,w,h,paint){
        const from=new T.Vector3(...a),to=new T.Vector3(...b);
        const d=to.clone().sub(from),mid=from.lerp(to,.5);
        const geo=new T.BoxGeometry(d.length()+.002,h,w);
        geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(1,0,0),d.normalize()));
        add(geo,paint,mid.x,mid.y,mid.z);
    }
    function box(w,h,d,paint,...at){add(new T.BoxGeometry(w,h,d),paint,...at);}
    function mesh(name){
        if(!p.length)return;
        const geo=new T.BufferGeometry();
        for(const [key,array] of [['position',p],['normal',n],['color',rgb]])geo.setAttribute(key,new T.Float32BufferAttribute(array,3));
        if(!finishes.has(metal))finishes.set(metal,new T.MeshStandardMaterial({vertexColors:true,metalness:metal?.36:0,roughness:metal?.39:.85,side:T.DoubleSide}));
        const obj=new T.Mesh(geo,finishes.get(metal));obj.name=name;obj.userData.kit=name;
        obj.castShadow=true;obj.receiveShadow=true;return obj;
    }
    return {add,box,bar,mesh};
}
const carbon=0x222832,black=0x101319;
// ---------- ready parts: city/tuning/parts.glb (tools/tuning-parts.py, authors in CREDITS.txt) ----------
// Loaded once, the first time a car wears or tries on such a part. Until then the car keeps what it has.
const partsUrl='city/tuning/parts.glb?v=1';
const solid=['spoke','airfoil','nose','valance','hood','pipes','wing'];
let parts=null,loading=null;
const waiting=new Map();
function load(T){
    if(parts||loading)return loading;
    if(!T.GLTFLoader)return null;
    return loading=new T.GLTFLoader().loadAsync(partsUrl).then(({scene})=>{
        parts=new Map();
        for(const node of [...scene.children]){
            const list=[];node.updateMatrixWorld(true);
            node.traverse(o=>{if(o.isMesh)list.push({name:o.material.name,geo:o.geometry.applyMatrix4(o.matrixWorld)});});
            parts.set(node.name,{list,foot:node.userData.foot});
        }
        const cars=[...waiting.values()];waiting.clear();
        // One odd car must not leave the others without their parts.
        for(const [c,look,r] of cars)if(!look.gone)try{dress(c,look,r,T);}catch(e){console.warn('тюнинг: машина без деталей',c.model,e);}
    }).catch(e=>{loading=null;waiting.clear();console.warn('тюнинг: деталі не завантажились',e);});
}
// Finishes of the parts by material name in the GLB: colour (or whose paint it takes), metalness, roughness, carbon weave.
const finish={
    body:['paint',.10,.36],rim:['rim',.72,.27],wall:['rim',.72,.42,0,.5],cap:['rim',.5,.4,0,.32],
    disc:[0x9b9fa3,.8,.36],nut:[0xc4c8cc,.85,.24],chrome:[0xdfe2e5,.92,.13],caliper:[0xc4202a,.2,.42],
    carbon:[0x1d2024,.05,.33,1],black:[0x15171a,.12,.55],dark:[0x07080a,0,.9],soot:[0x1d1a18,.1,.85],rubber:[0x0e0f10,0,.95],
    tyre:[0x18191a,0,.93],red:[0xb3151a,.1,.2]
};
// One material for every part of every car. Metalness, roughness and weave are vertex data, so a car needs a single
// draw call for its body kit. Metal mirrors the sky panorama that the car paint already uses, no extra texture.
let metal=null;
function kitMaterial(T){
    if(metal)return metal;
    const m=metal=new T.MeshStandardMaterial({vertexColors:true,metalness:1,roughness:1,side:T.DoubleSide});
    const u=m.userData.sky={partSky:{value:null},partHasSky:{value:0},partDay:{value:1}};
    m.onBeforeCompile=sh=>{
        Object.assign(sh.uniforms,u);
        sh.vertexShader='attribute vec3 fx;varying vec3 vFx,vAt;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFx=fx;vAt=position;');
        sh.fragmentShader='varying vec3 vFx,vAt;uniform samplerCube partSky;uniform float partHasSky,partDay;\n'+sh.fragmentShader
            .replace('#include <color_fragment>',`#include <color_fragment>
                if(vFx.z>.5){
                    // 2x2 twill, 9 mm strands; fades out before it could shimmer
                    vec2 q=vec2(vAt.x+vAt.z*.35,vAt.y+vAt.z)*110.;
                    float wide=max(fwidth(q.x),fwidth(q.y));
                    float twill=step(.5,fract((floor(q.x)+floor(q.y))*.25));
                    vec2 e=abs(fract(q)-.5);
                    float strand=(twill>.5?1.-e.x*1.1:1.-e.y*1.1)*mix(.62,1.32,twill);
                    diffuseColor.rgb*=mix(strand,1.,smoothstep(.25,.8,wide));
                }`)
            .replace('#include <metalnessmap_fragment>','float metalnessFactor=vFx.x;')
            .replace('#include <roughnessmap_fragment>','float roughnessFactor=vFx.y;')
            .replace('#include <opaque_fragment>',`
                vec3 eyeDir=normalize(vViewPosition);
                vec3 ray=inverseTransformDirection(reflect(-eyeDir,normal),viewMatrix);
                vec3 dome=mix(vec3(.19,.18,.17),mix(vec3(.80,.84,.88),vec3(.44,.55,.68),smoothstep(.1,.9,ray.y)),smoothstep(-.18,.12,ray.y))*partDay;
                if(partHasSky>.5)dome=mix(dome,textureCube(partSky,vec3(-ray.x,ray.yz)).rgb*partDay,smoothstep(-.12,.2,ray.y)*(1.-.6*vFx.y));
                float shine=1.-vFx.y,graze=pow(1.-clamp(dot(eyeDir,normal),0.,1.),4.);
                vec3 tone=mix(vec3(.04+.26*graze)*shine,diffuseColor.rgb*(1.-.35*vFx.y),vFx.x);
                outgoingLight+=dome*tone*mix(shine,1.,vFx.x*.45);
                if(vFx.z<-.5)outgoingLight=mix(outgoingLight,diffuseColor.rgb*1.25,.55);
                #include <opaque_fragment>`);
    };
    m.customProgramCacheKey=()=>'car-parts';
    return m;
}
function skyFor(_,scene){
    const u=metal.userData.sky,sky=scene.background;
    u.partHasSky.value=sky?.isCubeTexture?1:0;u.partSky.value=sky?.isCubeTexture?sky:null;
    u.partDay.value=globalThis.WorldWeather?.uniforms?.wxDay?.value??1;
}
// Collects parts into one geometry. `bend` maps a point of the part to the car; normals follow it exactly.
function assembly(T,colors){
    const p=[],n=[],rgb=[],fx=[],ix=[],tint=new T.Color();
    function paint(name,fallback){
        const [c,m,r,weave=0,dim=1]=finish[name]||[fallback??0x888888,.2,.5];
        tint.setHex(typeof c==='number'?c:colors[c]);
        const flat=name==='body'&&colors.matte;
        return [tint.r*dim,tint.g*dim,tint.b*dim,flat?.05:m,flat?.94:r,weave];
    }
    function add(id,bend){
        const e=1e-3;
        for(const {name,geo} of parts.get(id).list){
            const pos=geo.attributes.position,nor=geo.attributes.normal,base=p.length/3,q=paint(name);
            let turned=0;
            for(let i=0;i<pos.count;i++){
                const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),a=bend(x,y,z);
                const [ux,uy,uz]=bend(x+e,y,z),[vx,vy,vz]=bend(x,y+e,z),[wx,wy,wz]=bend(x,y,z+e);
                const A=[ux-a[0],uy-a[1],uz-a[2]],B=[vx-a[0],vy-a[1],vz-a[2]],C=[wx-a[0],wy-a[1],wz-a[2]];
                const bc=cross(B,C),ca=cross(C,A),ab=cross(A,B),det=A[0]*bc[0]+A[1]*bc[1]+A[2]*bc[2],s=det<0?-1:1;turned+=s;
                const N=[0,1,2].map(k=>(nor.getX(i)*bc[k]+nor.getY(i)*ca[k]+nor.getZ(i)*ab[k])*s),l=Math.hypot(...N)||1;
                p.push(...a);n.push(N[0]/l,N[1]/l,N[2]/l);rgb.push(q[0],q[1],q[2]);fx.push(q[3],q[4],q[5]);
            }
            const list=geo.index,count=list?list.count:pos.count,at=i=>base+(list?list.getX(i):i);
            for(let i=0;i<count;i+=3)turned<0?ix.push(at(i),at(i+2),at(i+1)):ix.push(at(i),at(i+1),at(i+2));
        }
    }
    // A plain surface given as a grid of points (the headlight film).
    function sheet(rows,color,glow){
        const base=p.length/3,w=rows[0].length;tint.setHex(color);
        rows.forEach((row,j)=>row.forEach((a,i)=>{
            const u=row[Math.min(i+1,w-1)],v=row[Math.max(i-1,0)],s=rows[Math.min(j+1,rows.length-1)][i],t=rows[Math.max(j-1,0)][i];
            const N=cross([0,1,2].map(k=>u[k]-v[k]),[0,1,2].map(k=>s[k]-t[k])),l=(Math.hypot(...N)||1)*(N[2]<0?-1:1);
            p.push(...a);n.push(N[0]/l,N[1]/l,N[2]/l);rgb.push(tint.r,tint.g,tint.b);fx.push(.05,.12,glow?-1:0);
        }));
        for(let j=0;j<rows.length-1;j++)for(let i=0;i<w-1;i++){const o=base+j*w+i;ix.push(o,o+1,o+w,o+1,o+w+1,o+w);}
    }
    function geometry(){
        if(!ix.length)return null;
        const g=new T.BufferGeometry();
        for(const [key,array] of [['position',p],['normal',n],['color',rgb],['fx',fx]])g.setAttribute(key,new T.Float32BufferAttribute(array,3));
        g.setIndex(ix);return g;
    }
    function mesh(name){
        const g=geometry();if(!g)return;
        const o=new T.Mesh(g,kitMaterial(T));o.name=name;o.userData.kit=name;o.onBeforeRender=skyFor;
        o.castShadow=o.receiveShadow=true;return o;
    }
    return {add,sheet,mesh};
}
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const mix=(a,b,t)=>a+(b-a)*t,clamp01=v=>Math.min(1,Math.max(0,v));

// ---------- rims ----------
// The tyre of a detailed model stays; a wheel that is one painted drum (or whose tyre has no hole) is hidden and gets
// a modelled tyre. bore = inner radius of the tyre, face = where the outer face of the rim sits.
function socket(T,w){
    if(w.socket)return w.socket;
    const R=w.baseR,side=Math.sign(w.pivot.position.x)||1,box=partBox(T,w.m),half=(box.max.x-box.min.x)/2;
    const v=new T.Vector3(),keep=[];let bore=.68,face=half*.95;
    if(!w.m.isMesh)for(const o of w.m.children){
        if(!o.isMesh)continue;
        const a=o.geometry.attributes.position;let lo=9,hi=0,out=0;
        o.updateMatrix();
        for(let i=0;i<a.count;i++){
            v.fromBufferAttribute(a,i).applyMatrix4(o.matrix).add(w.m.position);
            const r=Math.hypot(v.y,v.z)/R;hi=Math.max(hi,r);
            if(v.x*side>0){lo=Math.min(lo,r);if(r<.66)out=Math.max(out,v.x*side);}
        }
        if(hi>.93&&lo>.4&&lo<.8){keep.push(o);bore=lo;face=out||face;}
    }
    return w.socket={R,half,side,keep,bore,face};
}
const rimDepth=k=>Math.min(k.bore*1.03*k.R,(k.half*2-.02)/1.12);   // the barrel ends inside the tyre
function wheels(T,c,look,r){
    const at=c.rig.wheels,ready=r.spoke&&parts;
    const kind=r.race?'slick':r.tyre===2||at[0].baseR>.36?'mud':'road';
    const code=ready?[r.spoke,r.rim,kind].join('/'):'';
    const fresh=look.wheelStyle!==code;
    if(fresh){
        look.wheelStyle=code;
        for(const g of look.faces||[])g.dispose();look.faces=[];
    }
    const made=new Map();
    for(const w of at){
        const k=socket(T,w);
        // garage.js shows the factory wheel or its racing wheel on every dress; ours replaces both.
        if(ready){
            if(!k.keep.length)w.m.visible=false;else for(const o of w.m.children)if(o.isMesh)o.visible=k.keep.includes(o);
            if(w.sport)w.sport.visible=false;
        }else if(w.face){
            if(!w.m.isMesh){w.m.visible=true;for(const o of w.m.children)o.visible=true;}
            else w.m.visible=!r.race;
        }
        const lugs=w.pivot.getObjectByName('lugs');if(lugs)lugs.visible=!(ready&&!k.keep.length&&kind==='mud');
        if(!fresh)continue;
        w.face?.removeFromParent();w.face=null;
        if(!ready)continue;
        const now=[k.R,k.half,k.bore,k.face,k.keep.length];
        // Left and right wheels of a model may differ by a fraction of a millimetre: they share one mesh.
        const size=[...made.keys()].find(q=>q.every((v,i)=>Math.abs(v-now[i])<.002))||now;
        if(!made.has(size)){
            const a=assembly(T,{rim:r.rim??0xbec4cb,paint:0}),q=k.bore*1.03*k.R,deep=rimDepth(k);
            a.add('rim-'+r.spoke,(x,y,z)=>[x*deep,y*q,z*q]);
            if(!k.keep.length)a.add('tyre-'+kind,(x,y,z)=>[x*k.half-k.face,y*k.R,z*k.R]);
            made.set(size,a.mesh('style-wheel'));look.faces.push(made.get(size).geometry);
        }
        const o=w.face=made.get(size).clone();o.onBeforeRender=skyFor;
        o.position.x=k.side*k.face;if(k.side<0)o.rotation.y=Math.PI;
        w.pivot.add(o);
    }
    if(ready)for(const w of at)caliper(T,w,r);
}
// Behind open spokes the brake shows, so the painted box of garage.js gives way to a real caliper. The disc is part of the rim.
const caliperColors=[null,0xc4202a,0xe2a51e],calipers=new Map();
function caliper(T,w,r){
    const b=w.brake;if(!b||b.userData.real)return;
    b.userData.real=true;
    for(const o of [...b.children]){b.remove(o);o.geometry.dispose();}
    if(!r.brake)return;
    if(!calipers.has(r.brake)){
        const old=finish.caliper;finish.caliper=[caliperColors[r.brake],.2,.4];
        const a=assembly(T,{});a.add('caliper',(x,y,z)=>[x,y,z]);calipers.set(r.brake,a.mesh('style-brake'));finish.caliper=old;
    }
    const k=w.socket,o=calipers.get(r.brake).clone();o.onBeforeRender=skyFor;
    o.scale.set(rimDepth(k),k.bore*k.R,k.bore*k.R);
    if(k.side<0)o.rotation.y=Math.PI;
    o.position.x=k.side*k.face;b.add(o);
}

// ---------- body kit ----------
// Point of a bumper outline: s = -1..1 along it, dy above its lower edge, out = distance from the bodywork.
function outline(line,s,dy,out){
    const a=Math.min(1,Math.abs(s)),side=s<0?-1:1,h=clamp01(dy/.18)*3,j=Math.min(2,Math.floor(h));
    const at=t=>{          // t may cross the middle: the other half is a mirror image
        const m=t<0?-1:1,q=Math.min(1,Math.abs(t))*12,i=Math.min(11,Math.floor(q)),f=q-i;
        const row=k=>[mix(line.rows[k][i*2],line.rows[k][i*2+2],f),mix(line.rows[k][i*2+1],line.rows[k][i*2+3],f)];
        const lo=row(j),hi=row(j+1);return [m*mix(lo[0],hi[0],h-j),mix(lo[1],hi[1],h-j)];
    };
    const p=at(a),u=at(a-.07),v=at(Math.min(1,a+.07)),l=Math.hypot(v[0]-u[0],v[1]-u[1])||1;
    const nx=-(v[1]-u[1])/l,nz=(v[0]-u[0])/l;
    return [side*(p[0]+nx*out),line.y+dy,p[1]+nz*out];
}
function exterior(T,s,r,look){
    const a=assembly(T,{paint:r.paint??s.stock??0x8a9096,rim:r.rim??0xced2d6,matte:r.finish===1});
    const tall=Math.min(1.3,Math.max(1,look.wheelR/.31)),[dz,dy,dx,along,across,room]=s.deck;
    // Both a rack and a spoiler in an old save: the low lip fits under the rack.
    const wanted=r.airfoil||(r.wing?5:0),wing=wanted&&r.rack&&onRoof(look.model)?1:wanted,edge=(x,k)=>{
        const e=s.edge,q=Math.min(e.length-1.001,Math.abs(x)/e[e.length-1][0]*(e.length-1)),i=Math.floor(q);return mix(e[i][k],e[i+1][k],q-i);};
    if(wing===1)a.add('air-1',(x,y,z)=>{
        const e=x*s.edge[s.edge.length-1][0],near=clamp01(-z/.16);
        return [e,mix(edge(e,2),edge(e,3),near)+y*tall,-edge(e,1)-z];
    });
    else if(wing){
        // Between the feet the blade is stretched, the feet keep their size, the ends stay within the body.
        const id='air-'+wing,f=parts.get(id).foot,flat=.055,end=wing===2?.64:wing===3?.665:wing===4?.671:.636;
        const free=Math.max(.02,look.halfWidth*.985-dx-flat),tip=Math.min(1.15,free/Math.max(.001,end-f-flat));
        const short=wing===2?Math.min(1,room/.265):1;          // the long base stops before the rear window
        const crown=x=>s.bed?0:edge(Math.min(x,dx),3)-edge(dx,3);
        a.add(id,(x,y,z)=>{
            const m=Math.abs(x),X=m<f-flat?m*(dx-flat)/(f-flat):m<f+flat?m-f+dx:dx+flat+(m-f-flat)*tip;
            const low=clamp01(1-y/.14);        // near the deck the part takes the shape of the panel
            return [Math.sign(x)*X,dy+y+low*(-along*z+(X>dx-flat?across*Math.min(X-dx,.06):0)+crown(X)),-dz-(z<0?z*short:z)];
        });
    }
    if(r.hood){
        const k=s.bonnet[3],h=(x,z)=>{
            const u=Math.min(2.999,Math.abs(x)/.09),v=Math.min(3.999,Math.max(0,(z+.30)/.15)),i=Math.floor(u),j=Math.floor(v);
            const at=(b,c)=>s.hood[b*4+c];return mix(mix(at(j,i),at(j,i+1),u-i),mix(at(j+1,i),at(j+1,i+1),u-i),v-j);
        };
        // The joint follows every crease of the hood, the hump above it stays smooth.
        const even=z=>(h(0,z)+h(.09,z)*2+h(.18,z)*2)/5;
        a.add('scoop',(x,y,z)=>[x*k,mix(h(x,z),even(z),clamp01(y/.05))+y*k,s.bonnet[0]+z*k]);
    }
    // Bull bar, winch and the steel rear bumper take the same place: they are shown instead (see plan()).
    const nose=r.bull||r.winch?0:r.nose,valance=r.rear?0:r.valance;
    // Never over the number plate: there the part moves down and hangs under it like a lip, and its top edge
    // reaches 16 cm back to the bodywork, which is hollow at that height.
    const back=(x,z,low,to)=>low<0&&z<0&&Math.abs(x)<to?Math.max(z*4,-.16):r.tyre===2&&Math.abs(x)>.8?Math.max(z,-.05):z;
    const wide=low=>r.tyre===2?low<0?.9:.94:1;    // mud tyres are wider and taller: the ends stop 5-9 cm earlier
    const lower=(line,top)=>line.plate?Math.min(0,line.plate-line.y-top*tall):0;
    const under=lower(s.front,nose===1?.112:.180),drop=lower(s.back,valance===1?.15:.128);
    if(nose)a.add('nose-'+nose,(x,y,z)=>outline(s.front,x*wide(under),y*tall+under,back(x,z,under,.95)*tall));
    if(valance)a.add('back-'+valance,(x,y,z)=>{const p=outline(s.back,x*wide(drop),y*tall+drop,back(x,z,drop,.65)*tall);return [p[0],p[1],-p[2]];});
    if(r.pipes)for(const side of [-1,1])for(let i=0;i<r.pipes;i++){
        const u=side*(r.pipes===1?.62:.56+i*.115/(s.back.rows[0][24]+.35)),q=outline(s.back,u,0,0);
        const y=s.back.y+(valance?drop:0)-(valance===2?.030:.052)*tall,z=q[2]+(valance===2?.045:valance?.012:0)*tall;
        a.add('tip',(x,h,d)=>[q[0]+x*tall,y+h*tall,-z-d*tall]);
    }
    if(r.lens){
        // A glowing halo in a dark bezel around the headlight; the lamp itself stays open.
        const [x,y,w,h,z,zx,zy]=s.lamp;
        for(const sign of [-1,1]){
            const loop=(k,o)=>Array.from({length:33},(_,i)=>{const t=i/16*Math.PI,X=Math.cos(t)*w*k,Y=Math.sin(t)*h*k;return [sign*(x+X),y+Y,z+zx*X+zy*Y+o];});
            a.sheet([loop(1.20,-.012),loop(1.17,.006),loop(1.04,.009)],carbon,false);
            a.sheet([loop(1.04,.009),loop(.97,.016),loop(.84,.016),loop(.77,.004)],lights[r.lens],true);
        }
    }
    return a.mesh('style-body');
}

function interior(T,s,r){
    if(!r.covers&&!r.mats)return;
    const b=batch(T,false),[x,y,z,floor]=s.seat;
    const colors=[carbon,0xcd9053,0x9c2436,0x247494];
    function pad(w,h,d,c,x,y,z,lean=0){
        const shape=new T.Shape(),a=w/2,bh=h/2,l=Math.min(.038,bh*.6);
        shape.moveTo(-a+l,-bh);shape.lineTo(a-l,-bh);shape.quadraticCurveTo(a,-bh,a,-bh+l);
        shape.lineTo(a,bh-l);shape.quadraticCurveTo(a,bh,a-l,bh);shape.lineTo(-a+l,bh);
        shape.quadraticCurveTo(-a,bh,-a,bh-l);shape.lineTo(-a,-bh+l);shape.quadraticCurveTo(-a,-bh,-a+l,-bh);
        const geo=new T.ExtrudeGeometry(shape,{depth:d,bevelThickness:.01,bevelSize:.012,bevelSegments:2,curveSegments:3});
        b.add(geo.translate(0,0,-d/2),c,x,y,z,lean);
    }
    for(const side of [-1,1]){
        const cx=x*side;
        // Shell-only cars also need floor pans and rails under the seats.
        // Build them only on the two closed shells without an interior.
        if(s.shell){
            b.box(.602,.046,1.16,carbon,cx,floor-.022,z+.19);
            if(r.covers)for(const dx of [-.155,.155])
                b.box(.048,y-floor-.045,.423,black,cx+dx,(y+floor-.045)/2,z);
        }
        if(r.covers){
            const c=colors[r.covers],lean=-.155;
            pad(.433,.42,.082,c,cx,y-.015,z,Math.PI/2);
            pad(.42,.505,.093,c,cx,y+.256,z-.185,lean);
            pad(.253,.146,.108,carbon,cx,y+.568,z-.226,lean);
            pad(.248,.39,.02,carbon,cx,y+.27,z-.131,lean);
            for(let i=-3;i<=3;i++)b.box(.006,.36,.004,c,cx+i*.034,y+.27,z-.109,lean);
            for(const dx of [-.17,.17])pad(.063,.397,.056,c,cx+dx,y+.274,z-.121,lean);
        }
        if(r.mats){
            const c=colors[r.mats];
            pad(.413,.464,.015,c,cx,floor+.016,z+.485,Math.PI/2);
            pad(.365,.412,.009,carbon,cx,floor+.031,z+.485,Math.PI/2);
            for(let i=-4;i<=4;i++)b.box(.324,.008,.015,c,cx,floor+.054,z+.485+i*.041);
        }
    }
    return b.mesh('style-cabin');
}
function dress(c,look,r,T){
    const s=fit[c.model],u=look.styleUniforms;
    if(!s||!u||!c.rig?.wheels.length)return;
    u.vTint.value=r.tint||0;
    u.vFinish.value=r.finish||0;
    u.vRoof.value=r.second||0;
    u.vSecond.value.setHex(roofs[r.second]||0);
    u.vDecal.value=r.decal||0;
    u.vArt.value=r.decal>1?sticker(T,r.decal):null;
    look.headlight=lights[r.lens];
    if(c.rig.beam)c.rig.beam.color.setHex(look.headlight??0xffefcb);
    look.wheelR=c.rig.wheels[0].baseR??c.rig.wheels[0].radius;look.halfWidth=c.hw||.95;look.model=c.model;
    // A spoiler, scoop or exhaust the car came with steps aside for the chosen one.
    for(const o of c.mesh.children){
        const k=/^factory(Airfoil|Hood|Pipes)$/.exec(o.name)?.[1];
        if(k)o.visible=!(parts&&(k==='Airfoil'?r.airfoil||r.wing:r[k.toLowerCase()]));
    }
    if(!parts&&solid.some(k=>r[k])){waiting.set(c,[c,look,r]);load(T);}
    wheels(T,c,look,r);
    function update(key,fields,build){
        const tag=fields.map(k=>+r[k]||0).join('/');
        if(look[key+'Code']===tag)return;
        look[key+'Code']=tag;
        const old=look[key];
        if(old){old.removeFromParent();old.geometry.dispose();}
        const obj=look[key]=build(T,s,r,look);
        if(!obj)return;
        if(carSpec(c).flip)obj.rotation.y=Math.PI;
        obj.position.y=look.rise||0;
        c.mesh.add(obj);
    }
    if(parts||!solid.some(k=>r[k]))update('styleBody',['paint','rim','airfoil','nose','valance','hood','pipes','lens','wing','bull','winch','rear','rack','tyre','finish'],exterior);
    update('styleCabin',['mats','covers'],interior);
}
// The car is gone (another player left): free what belonged to it alone.
function release(look){
    if(!look)return;
    look.gone=true;
    for(const g of look.faces||[])g.dispose();
    look.styleBody?.geometry.dispose();look.styleCabin?.geometry.dispose();
}
globalThis.CarStyle={fit,labels,normalize,packs,plan,surprise,prepare,release,yield:giveWay,socket,outline,load,pending:()=>!!loading&&!parts,ready:()=>loading||Promise.resolve(),part:id=>parts?.get(id),partsUrl,finish};
(globalThis.garagePlugins??=[]).push({
    tabs:{looks:{icon:dice,name:'Стиль автомобіля',explicit:true,render}},
    handles:k=>['page','look','pack','shuffle'].includes(k),pick,dress
});
})();
