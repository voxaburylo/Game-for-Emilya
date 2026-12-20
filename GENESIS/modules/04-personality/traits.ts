import type {AutonomousNPC} from '../01-architecture/index.js'

export function requireValid(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid personality data')
}
export const validId = (x: unknown): x is string =>
  typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(x)
export const natural = (n:number) => Number.isSafeInteger(n) && n >= 0
export const clamp = (x:number) => Math.min(1, Math.max(0, x))
export function exact(value:unknown, keys:readonly string[]) {
  requireValid(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value,k)))
}

// Independent streams per world, resident and purpose. Adding a colour cannot shift traits.
export function stream(...parts:(string|number)[]) {
  let state = 2166136261, step = 5381
  for (const c of JSON.stringify(parts)) {
    state = Math.imul(state ^ c.charCodeAt(0), 16777619)
    step = Math.imul(step,33) ^ c.charCodeAt(0)
  }
  return () => {
    state = (state + (step | 1)) | 0
    let z = Math.imul(state ^ (state >>> 16), 0x21f0aaad)
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97)
    return ((z ^ (z >>> 15)) >>> 0) / 4294967296
  }
}
export function token(...parts:(string|number)[]) {
  return [0,1,2].map(i => Math.floor(stream(i,...parts)()*4294967296).toString(36)).join('-')
}

export const axes = ['friendliness','honesty','ambition','patience','curiosity','riskTaking',
  'diligence','sociability','generosity','entrepreneurship','emotionalStability','independence'] as const
export type Axis = typeof axes[number]
export type Traits = Record<Axis,number>

export function traitsFor(npc:Pick<AutonomousNPC,'id'|'worldId'|'profileId'>, seed:number):Traits {
  const {id,worldId,profileId} = npc
  requireValid(validId(id) && validId(worldId) && validId(profileId) && Number.isSafeInteger(seed))
  const focus = axes.find(key => profileId === 'town.v1.'+key)
  const known = focus || profileId === 'generated.v1' || profileId === 'town.v1'
  const random = stream('traits.v1',worldId,id,profileId,seed)
  // Four uniforms have a bell-shaped sum, without a pile-up at either boundary.
  const normal = () => (random()+random()+random()+random())/4
  const warmth = normal(), initiative = normal()
  const values = {} as Traits
  for (const axis of axes) {
    if (!known) { values[axis]=.5; continue }
    let v = normal()
    if (['sociability','generosity','friendliness'].includes(axis)) v=.8*v+.2*warmth
    if (['ambition','entrepreneurship','independence'].includes(axis)) v=.8*v+.2*initiative
    values[axis] = Math.round(10000*(axis===focus ? .65+.35*v : v))/10000
  }
  return values
}
