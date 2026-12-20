// Read tracked sources at the selected revision. No credentials or stored values in output.
import {readFileSync,statSync} from 'node:fs'
import {extname} from 'node:path'
const files=readFileSync(0,"utf8").split('\0')
  .filter(f=>f&&!f.startsWith('GENESIS/')&&!f.startsWith('.github/'))
const tests={storage:/\b(?:localStorage|sessionStorage|indexedDB)\b/,network:/\b(?:fetch|WebSocket|supabase|XMLHttpRequest)\b/,
  rpc:/\.rpc\(/,clock:/\bDate\.now\(/,frame:/requestAnimationFrame\(/,rls:/row level security/i,definer:/security definer/i}
const hits=Object.fromEntries(Object.keys(tests).map(k=>[k,[]]))
let sources=0,bytes=0
for(const path of files){
  bytes+=statSync('../'+path).size
  if(!['.sql','.js','.ts','.mjs','.html','.json','.toml','.md','.py','.css'].includes(extname(path)))continue
  sources++
  const content=readFileSync('../'+path,'utf8')
  for(const [k,re] of Object.entries(tests))if(re.test(content))hits[k].push(path)
}
console.log({files:files.length,bytes,sources})
for(const [key,list] of Object.entries(hits))console.log(key,list.length,process.argv.includes('--paths')?list.join(' '):'')
