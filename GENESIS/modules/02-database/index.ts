import { decode, type Factory, type Host, type WorldEvent } from '../01-architecture/index.js'

/** Request-scoped server capability. Inject a parameterized PostgreSQL transport. */
export interface DatabaseHost extends Host {
  readonly database: {
    readonly fence: number
    query(sql: string, values: unknown[]): Promise<{rows: {result: unknown}[]}>
  }
}

const safe = (n:number) => Number.isSafeInteger(n) && n >= 0
const statement = 'select genesis.commit_event($1::text,$2::jsonb,$3::bigint,$4::bigint) as result'

// Reject silent JSON coercions, including non-finite values becoming null.
function wire(value:unknown):string {
  return JSON.stringify(value, (_,v:unknown) => {
    if(typeof v==='undefined' || typeof v==='function' || typeof v==='symbol' ||
       (typeof v==='number' && !Number.isFinite(v))) throw Error('Invalid JSON')
    return v
  })
}

export const create: Factory<'02-database'> = (_,host) => {
  const db=(host as Partial<DatabaseHost>).database
  if(!db || typeof db.query!=='function' || !safe(db.fence))throw Error('Missing database capability')
  const fence=db.fence
  return {
    async commit({command,event,revision}):Promise<WorldEvent>{
      const raw=wire(command)
      const c=decode(raw)
      const encoded=wire(event)
      const e=decode(encoded)
      if(c.kind!=='command'||e.kind!=='event'||c.ownerId!==host.principal||
        c.worldId!==host.worldId||e.worldId!==c.worldId||e.ownerId!==c.ownerId||
        c.id!==e.causationId||e.correlationId!==c.correlationId||
        e.type.split('.')[0]!==c.type.split('.')[0]||!safe(revision)||
        e.tick<c.tick||e.sequence!==c.expectedSequence+1)throw Error('Invalid commit')
      // A separate decoded copy prevents the policy callback mutating the checked request.
      const policyInput=decode(raw)
      if(policyInput.kind!=='command')throw Error('Invalid command')
      const grant=await host.authorize(policyInput,c.resourceId)
      const now=host.now()
      if(!safe(now)||e.tick>now||!safe(grant.expires)||grant.expires<=now||
        grant.ownerId!==c.ownerId||grant.worldId!==c.worldId||grant.verb!==c.type||
        grant.resourceId!==c.resourceId)throw Error('Forbidden')
      const {rows}=await db.query(statement,[raw,encoded,revision,fence])
      if(rows.length!==1)throw Error('Expected one receipt')
      const result=decode(wire(rows[0]!.result))
      if(result.kind!=='event'||result.worldId!==c.worldId||result.ownerId!==c.ownerId||
        result.causationId!==c.id||result.correlationId!==c.correlationId||
        result.sequence!==e.sequence||result.type!==e.type)throw Error('Invalid receipt')
      return result
    }
  }
}

/** Internal worker only. Use null for the latest snapshot, 0 for the complete journal. */
export async function recover(host:DatabaseHost,after:number|null=null,limit=128) {
  if((after!==null&&!safe(after))||!safe(limit)||limit<1||limit>256)throw Error('Invalid cursor')
  const {rows}=await host.database.query(
    'select genesis.recover($1::text,$2::bigint,$3::int) as result',[host.worldId,after,limit])
  const data=rows[0]?.result
  if(!data||typeof data!=='object'||!('head' in data)||!('after' in data)||
     !('snapshot' in data)||!('events' in data)||!Array.isArray(data.events)||
     typeof data.head!=='number'||!safe(data.head)||typeof data.after!=='number'||!safe(data.after)||
     data.after>data.head||(after!==null&&data.after!==after)||
     data.events.length!==Math.min(limit,data.head-data.after))throw Error('Invalid page')
  const start=data.after
  if(data.snapshot!==null){
    const snap=data.snapshot
    if(after!==null||!snap||typeof snap!=='object'||!('id' in snap)||snap.id!==host.worldId||
       !('sequence' in snap)||snap.sequence!==start)throw Error('Invalid snapshot')
  }else if(after===null&&start!==0)throw Error('Missing snapshot')
  const events=data.events.map((row:unknown,i:number)=>{
    const e=decode(wire(row))
    if(e.kind!=='event'||e.worldId!==host.worldId||e.sequence!==start+i+1)throw Error('Invalid history')
    return e
  })
  return {head:data.head,snapshot:data.snapshot,events,cursor:start+events.length}
}
