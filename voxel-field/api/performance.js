// Vercel runtime logs only. Never log the raw request, headers, URLs or error text.
const base=['v','event','script','line','fps','p95','slow','count','touch','cores','gap','mode','calls','triangles','textures','geometry','pixels'];
// v43: сколько программ видеокарты всего, сколько собралось и сколько картинок добавилось за худший кадр.
const extra=['programs','built','loaded'];
const number=n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999;
module.exports=function performanceReport(req,res){
    res.setHeader('Cache-Control','no-store');
    if(req.method!=='POST')return res.status(405).end();
    if(req.headers.origin!=='https://'+req.headers.host)return res.status(403).end();
    if(req.headers['content-type']!=='application/json'||Number(req.headers['content-length'])>1024)return res.status(400).end();
    const s=req.body;
    const fields=s&&s.v===43?base.concat(extra):base;
    if(!s||Object.keys(s).length!==fields.length+2||!fields.every(k=>number(s[k]))||
        ![42,43].includes(s.v)||s.mode>7||s.event>4||s.script>13||s.touch>1||![0,2,4,8,16].includes(s.cores)||
        !(s.mode>=5?s.quality==='fixed':['eco','auto','high','ultra'].includes(s.quality))||!Array.isArray(s.ms)||s.ms.length!==10||
        !s.ms.every(number)||s.slow>s.count||s.p95>500)return res.status(400).end();
    const phase=['simulation','vehicle','city','animation','terrain','grass','camera','people','render','wait'][s.ms.indexOf(Math.max(...s.ms))];
    const receipt=require('node:crypto').randomBytes(4).toString('hex');
    res.setHeader('X-Walk-Report',receipt);
    console.log('walk-perf',JSON.stringify({...s,receipt,phase:s.event?'error':phase}));
    return res.status(204).end();
};
