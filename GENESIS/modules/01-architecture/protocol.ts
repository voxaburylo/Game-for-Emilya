import type {Command,WorldEvent,Permission,Json} from './contracts.js'

const id = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/
const validId = (v:unknown)=> typeof v==='string' && id.test(v)
const natural = (v:unknown)=>typeof v==='number' && Number.isSafeInteger(v) && v>=0
function check(value:unknown):asserts value {
  if(!value) throw new Error('Invalid envelope')
}
// Accept wire JSON only, never executable objects or custom prototypes.
export function decode(raw:string):Command|WorldEvent {
  check(typeof raw==='string' && raw.length<=16384)
  const v=JSON.parse(raw)
  check(v && typeof v==='object' && v.version===1 && natural(v.tick))
  check([v.id,v.worldId,v.ownerId,v.correlationId].every(validId))
  check(v.causationId===null || validId(v.causationId))
  check(validId(v.type) && /^[a-z][a-z-]*\.[a-z][a-z-]*$/.test(v.type))
  check(v.id!==v.causationId)
  const keys=['kind','id','worldId','ownerId','type','version','tick','correlationId','causationId','payload']
  if(v.kind==='command'){
    check(validId(v.resourceId) && validId(v.idempotencyKey) && natural(v.expectedSequence))
    check(v.causationId!==null || v.correlationId===v.id)
    keys.push('resourceId','idempotencyKey','expectedSequence')
  }else {
    keys.push('sequence')
    check(v.kind==='event' && natural(v.sequence) && v.sequence>0 && v.causationId!==null)
  }
  check(keys.every(k=>Object.hasOwn(v,k)) && Object.keys(v).length===keys.length)
  function visit(x:Json,depth:number){
    check(depth<=16 && (typeof x!=='number'||Number.isFinite(x)))
    if(x && typeof x==='object') for(const [k,y] of Object.entries(x)){
      check(!['__proto__','prototype','constructor'].includes(k))
      visit(y,depth+1)
    }
  }
  visit(v.payload,0)
  return v
}
// Local reference for a single writer. Production must transact via 02.
export class Journal {
  private streams=new Map<string,WorldEvent[]>()
  private receipts=new Map<string,{raw:string,event:WorldEvent}>()
  private ids=new Set<string>()
  read(world:string,after=0):WorldEvent[]{
    return (this.streams.get(world)??[]).slice(after).map(e=>decode(JSON.stringify(e)) as WorldEvent)
  }
  append(raw:string,grant:Permission,resource:string,now:number,result:{id:string,type:string,payload:Json}):WorldEvent {
    const cmd=decode(raw)
    if(cmd.kind!=='command'||!natural(now)||!natural(grant.expires)||grant.expires<=now||
       !validId(resource)||cmd.resourceId!==resource||grant.resourceId!==resource||grant.worldId!==cmd.worldId||
       grant.ownerId!==cmd.ownerId||grant.verb!==cmd.type) throw new Error('Forbidden')
    const key=JSON.stringify([cmd.worldId,cmd.ownerId,cmd.idempotencyKey])
    const prior=this.receipts.get(key)
    if(prior){
      if(prior.raw!==raw) throw new Error('Key reused')
      return decode(JSON.stringify(prior.event)) as WorldEvent
    }
    const stream=this.streams.get(cmd.worldId)??[]
    if(cmd.expectedSequence!==stream.length||cmd.tick>now||now<(stream.at(-1)?.tick??0))
      throw new Error('Stale sequence or time')
    const event=decode(JSON.stringify({id:result.id,type:result.type,payload:result.payload,kind:'event',
      worldId:cmd.worldId,ownerId:cmd.ownerId,version:1,tick:now,sequence:stream.length+1,
      correlationId:cmd.correlationId,causationId:cmd.id}))
    if(event.kind!=='event'||this.ids.has(event.id)||this.ids.has(cmd.id)||cmd.id===event.id)
      throw new Error('Duplicate ID')
    this.ids.add(event.id);this.ids.add(cmd.id)
    stream.push(event);this.streams.set(cmd.worldId,stream)
    this.receipts.set(key,{raw,event})
    return decode(JSON.stringify(event)) as WorldEvent
  }
}
