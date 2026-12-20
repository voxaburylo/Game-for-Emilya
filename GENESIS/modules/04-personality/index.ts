import type {Command, Factory} from '../01-architecture/index.js'
import {exact, natural, requireValid, token, traitsFor, validId} from './traits.js'

// The server authorizes this read. Only its numeric result can become personality.profiled v1.
export const create: Factory<'04-personality'> = (_deps,host) => ({
  async traits(input) {
    exact(input,['npc','seed'])
    const {npc,seed} = input
    exact(npc,['id','kind','profileId','worldId','revision','position'])
    exact(npc.position,['x','y','z','regionId'])
    const {x,y,z,regionId} = npc.position
    const {id,profileId,revision,worldId} = npc
    const ownerId=host.principal, tick=host.now()
    requireValid(npc.kind==='npc' && worldId===host.worldId && natural(tick) && natural(revision) &&
      [ownerId,worldId,id,profileId,regionId].every(validId) && [x,y,z].every(Number.isFinite) &&
      Number.isSafeInteger(seed))
    const key='p04-'+token(worldId,ownerId,id,profileId,revision,seed,tick)
    const type='personality.traits'
    const command:Command = {kind:'command',version:1,id:key,correlationId:key,causationId:null,
      worldId,ownerId,resourceId:id,type,tick,idempotencyKey:key,expectedSequence:0,
      payload:{npc:{id,worldId,kind:'npc',profileId,revision,position:{x,y,z,regionId}},seed}}
    const grant=await host.authorize(command,id)
    const now=host.now()
    if (!grant || grant.ownerId!==ownerId || grant.resourceId!==id || grant.verb!==type ||
        grant.worldId!==worldId || !natural(grant.expires) || !natural(now) || now<tick ||
        grant.expires<=now || host.worldId!==worldId || host.principal!==ownerId) throw Error('Forbidden')
    return traitsFor({worldId,id,profileId},seed)
  }
})
