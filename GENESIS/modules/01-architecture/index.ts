export * from './catalog.js'
export * from './contracts.js'
export * from './protocol.js'
import { dependencies, methods, optionalIntegration, type Key, type Plugin, type Ports, type Host } from './catalog.js'

export function plan(config:unknown,graph:Readonly<Record<string,readonly string[]>>=dependencies):string[]{
  if(!config || typeof config!=='object'||Array.isArray(config))throw Error('Invalid flags')
  const flags=new Map(Object.entries(config))
  const active=new Set<string>(),done=new Set<string>()
  function visit(key:string){
    if(done.has(key))return
    if(active.has(key))throw Error('Dependency cycle: '+key)
    if(!Object.hasOwn(graph,key)||flags.get(key)!==true)throw Error('Missing dependency: '+key)
    active.add(key)
    for(const dep of graph[key]!)visit(dep)
    active.delete(key)
    done.add(key)
  }
  for(const [key,on] of flags){
    if(!Object.hasOwn(graph,key)||typeof on!=='boolean')throw Error('Invalid flag: '+key)
    if(on)visit(key)
  }
  return [...done]
}

export async function boot(flags:Partial<Record<Key,boolean>>,host:Host,
  load:(key:Plugin)=>Promise<unknown> = key=>import('../'+key+'/index.js')
):Promise<Readonly<Partial<Ports>>>{
  const ports:Record<string,unknown>=Object.create(null)
  const order=plan(flags) as Key[]
  // Instantiate the composition root last, even if listed first in local.json.
  if(order.includes('24-integration'))order.push(...order.splice(order.indexOf('24-integration'),1))
  for(const key of order){
    if(key==='01-architecture')continue
    const mod=await load(key)
    if(!mod||typeof mod!=='object'||!('create' in mod)||typeof mod.create!=='function')
      throw Error('Missing factory: '+key)
    const deps=Object.fromEntries(dependencies[key].filter(k=>k!=='01-architecture').map(k=>[k,ports[k]]))
    if(key==='24-integration'){
      for(const k of optionalIntegration)if(ports[k])deps[k]=ports[k]
    }
    const port=mod.create(Object.freeze(deps),host)
    if(!port||typeof port[methods[key]]!=='function')throw Error('Invalid port: '+key)
    ports[key]=Object.freeze(port)
  }
  return Object.freeze(ports)
}
