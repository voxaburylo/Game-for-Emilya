// Vercel runtime logs only. Never log the raw request, headers, URLs or error text.
const base=['v','event','script','line','fps','p95','slow','count','touch','cores','gap','mode','calls','triangles','textures','geometry','pixels'];
// v43: сколько программ видеокарты всего, сколько собралось и сколько картинок добавилось за худший кадр.
const extra=['programs','built','loaded'];
// v44: секунды с начала игры, мелкие рывки 34–99 мс, долгие задачи вне кадра и их мс,
// и список рывков ≥50 мс: [секунда игры, мс, часть кадра 0–9, новых программ, новых картинок].
const extra44=['up','jank','lt','ltms'];
const hitch=h=>Array.isArray(h)&&h.length===5&&h.every(number)&&h[2]<=9;
// v45: «просвеченный» тяжёлый кадр: [секунда, проходов, команд, [[группа, команд]×до 5]].
const group=g=>Array.isArray(g)&&g.length===2&&typeof g[0]==='string'&&/^[\w\-.~]{1,20}$/.test(g[0])&&number(g[1]);
const heavyOk=list=>Array.isArray(list)&&list.length<=3&&list.every(h=>Array.isArray(h)&&h.length===4&&
    number(h[0])&&number(h[1])&&number(h[2])&&Array.isArray(h[3])&&h[3].length<=5&&h[3].every(group));
const number=n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999;
module.exports=function performanceReport(req,res){
    res.setHeader('Cache-Control','no-store');
    if(req.method!=='POST')return res.status(405).end();
    if(req.headers.origin!=='https://'+req.headers.host)return res.status(403).end();
    if(req.headers['content-type']!=='application/json'||Number(req.headers['content-length'])>3072)return res.status(400).end();
    const s=req.body;
    const v45=s&&s.v===45,v44=s&&(s.v===44||v45);
    const bootOk=b=>Array.isArray(b)&&(b.length===0||b.length===7&&b.every(number));
    const fields=s&&s.v===43?base.concat(extra):v44?base.concat(extra,extra44):base;
    if(!s||Object.keys(s).length!==fields.length+(v45?5:v44?4:2)||v45&&!heavyOk(s.heavy)||v44&&!bootOk(s.boot)||
        v44&&!(Array.isArray(s.hitches)&&s.hitches.length<=24&&s.hitches.every(hitch))||!fields.every(k=>number(s[k]))||
        ![42,43,44,45].includes(s.v)||s.mode>7||s.event>4||s.script>13||s.touch>1||![0,2,4,8,16].includes(s.cores)||
        !(s.mode>=5?s.quality==='fixed':['eco','auto','high','ultra'].includes(s.quality))||!Array.isArray(s.ms)||s.ms.length!==10||
        !s.ms.every(number)||s.slow>s.count||s.p95>500)return res.status(400).end();
    const phase=['simulation','vehicle','city','animation','terrain','grass','camera','people','render','wait'][s.ms.indexOf(Math.max(...s.ms))];
    const receipt=require('node:crypto').randomBytes(4).toString('hex');
    res.setHeader('X-Walk-Report',receipt);
    console.log('walk-perf',JSON.stringify({...s,receipt,phase:s.event?'error':phase}));
    return res.status(204).end();
};
