// Read a NUL-delimited git diff. Renames must be supplied as delete + add.
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

export function checkPaths(branch,names){
  const id=branch?.match(/^genesis\/(\d\d-[a-z-]+)$/)?.[1]
  if(!id||!names.length||!readFileSync('modules/01-architecture/catalog.ts','utf8').includes("'"+id+"': ["))
    throw Error('Unknown Genesis branch')
  const shared=id==='01-architecture'
  for(const name of names){
    if(name.includes('..')||(/\.sql$/i.test(name)&&id!=='02-database'))throw Error('Invalid path')
    if(name.startsWith('GENESIS/modules/'+id+'/')||name==='GENESIS/reports/'+id+'.md')continue
    // Only the initial handoff may seed the task pointers, never plugin source.
    if(shared && /^GENESIS\/modules\/\d\d-[a-z-]+\/README\.md$/.test(name))continue
    if(shared && (name==='AGENTS.md'||name==='.github/workflows/genesis.yml'||
      (name.startsWith('GENESIS/')&&!name.startsWith('GENESIS/modules/')&&!name.startsWith('GENESIS/reports/'))))continue
    throw Error('Path outside module: '+JSON.stringify(name))
  }
}
if(pathToFileURL(process.argv[1]).href===import.meta.url)checkPaths(process.argv[2],readFileSync(0,'utf8').split('\0').filter(Boolean))
