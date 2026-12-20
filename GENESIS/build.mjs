import {existsSync, readdirSync, rmSync} from 'node:fs'
import ts from 'typescript'

rmSync('dist',{recursive:true,force:true})
const config=ts.readConfigFile('tsconfig.json',ts.sys.readFile)
const parsed=ts.parseJsonConfigFileContent(config.config,ts.sys,'.')
const host=ts.createCompilerHost(parsed.options)
const file='modules/__ports.ts'
const entries=readdirSync('modules').filter(k=>k!=='01-architecture')
const checks=["import type {Factory} from './01-architecture/index.js'"]
for(const key of entries){
  if(!/^\d\d-[a-z-]+$/.test(key))throw Error('Invalid module: '+key)
  if(!existsSync('modules/'+key+'/index.ts'))continue
  checks.push("import {create as module"+key.slice(0,2)+"} from './"+key+"/index.js'")
  checks.push("const check"+key.slice(0,2)+": Factory<'"+key+"'> = module"+key.slice(0,2))
}
// Compile a virtual assignment for each installed module without changing its source.
const get=host.getSourceFile.bind(host)
host.getSourceFile=(path,...args)=>path===file
  ?ts.createSourceFile(path,checks.join('\n'),ts.ScriptTarget.ES2022)
  :get(path,...args)
const program=ts.createProgram([...parsed.fileNames,file],parsed.options,host)
const diagnostics=[...(config.error?[config.error]:[]),...parsed.errors,...ts.getPreEmitDiagnostics(program)]
if(!diagnostics.length){
  const result=program.emit(undefined,(path,text)=>{
    if(!path.endsWith('/__ports.js')&&!path.endsWith('/__ports.d.ts'))host.writeFile(path,text,false)
  })
  diagnostics.push(...result.diagnostics)
}
if(diagnostics.length){
  console.error(ts.formatDiagnostics(diagnostics,host))
  process.exitCode=1
}
