// node tools/performance-summary.js walk-performance.json [more.json ...]
// Also accepts exported Vercel JSONL records with a "message" field.
const fs=require('node:fs');
const phases=['simulation','vehicle','city','animation','terrain','grass','camera','people','render','wait'];
const modes=['walk','build','drive','fish','indoors','quarry-hand','quarry-jcb','delivery'];
const groups=new Map();
function sample(s){
    if(s.v!==42||!Array.isArray(s.ms)||s.ms.length!==10||!s.ms.every(Number.isFinite))return;
    const cause=s.event?'event-'+s.event+'/script-'+s.script+':'+s.line:phases[s.ms.indexOf(Math.max(...s.ms))];
    const key=[s.quality,modes[s.mode],cause].join(' / ');
    if(!groups.has(key))groups.set(key,{samples:0,frames:0,stalls:0,worstMs:0});
    const row=groups.get(key);
    row.samples++;
    if(!s.event){
        row.frames+=s.count;row.stalls+=s.slow;row.worstMs=Math.max(row.worstMs,s.gap);
    }
}
function read(entry){
    if(Array.isArray(entry))return entry.forEach(read);
    if(entry?.history)return read(entry.history);
    if(typeof entry?.message==='string'&&entry.message.startsWith('walk-perf '))return sample(JSON.parse(entry.message.slice(10)));
    if(entry?.v)sample(entry);
}
for(const path of process.argv.slice(2)){
    const text=fs.readFileSync(path,'utf8');
    let parsed;
    try{parsed=JSON.parse(text);}catch{parsed=text.split(/\r?\n/).filter(Boolean).map(s=>JSON.parse(s));}
    read(parsed);
}
if(!groups.size){console.error('Нет записей walk-perf v42');process.exitCode=1;}
else console.table([...groups].map(([group,row])=>({group,...row})).sort((a,b)=>b.stalls-a.stalls||b.worstMs-a.worstMs));
