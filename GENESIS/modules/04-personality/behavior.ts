import type {Action} from '../01-architecture/index.js'
import type {Profile, Skill} from './population.js'
import {mood,type State,validate,practice} from './state.js'
import {clamp,natural,requireValid,validId} from './traits.js'

// Preference signal for an already admitted option. No routes, permissions or decisions here.
export function affinity(p:Profile,s:State,option:Action,context:{hazard?:string;place?:string;scheduled?:string}={}) {
  validate(p,s)
  requireValid(option.actorId===p.id && [option.id,option.targetId,option.verb].every(validId) && natural(option.tick))
  const t=p.traits,n=s.needs,v=option.verb
  const skill:Skill|undefined=v==='work'?p.interests[0]:practice.get(v)
  let value:number
  switch (v) {
    case 'eat': value=1-n.hunger; break
    case 'sleep': value=1-n.sleep; break
    case 'sit': case 'rest': value=1-n.energy; break
    case 'wash': value=1-n.hygiene; break
    case 'doctor': value=1-n.health; break
    case 'shelter': value=1-n.safety+.25*s.emotions.fear; break
    case 'help': value=.36*t.friendliness+.32*t.generosity+.16*n.energy; break
    case 'returnFound': value=.65*t.honesty+.18*t.generosity; break
    case 'talk': case 'phone': value=.32*t.sociability+.18*t.friendliness+.46*(1-n.social); break
    case 'joke': value=.28*t.sociability+.26*t.friendliness+.23*mood(s); break
    case 'wait': value=.68*t.patience+.15*t.emotionalStability; break
    case 'play': case 'fish': value=.62*(1-n.fun)+.19*t.patience+.16*mood(s); break
    case 'learn': case 'read': value=.4*t.curiosity+.17*t.ambition+.26*(1-n.selfRealization); break
    case 'explore': value=.35*t.curiosity+.32*t.riskTaking+.16*t.independence; break
    case 'sell': case 'openShop':
      value=.36*t.entrepreneurship+.2*t.ambition+.16*t.riskTaking+.14*n.financialStability; break
    case 'work':
      value=.28*t.diligence+.19*t.ambition+.32*(1-n.financialStability)+.14*n.energy; break
    case 'walk': value=.2+.3*t.independence+.24*(1-n.fun); break
    default: value=skill ? .25*t.diligence+.18*n.energy+.26*(1-n.selfRealization) : .2
  }
  if (skill) {
    value+=.09*s.levels[skill]+(p.interests.includes(skill) ? 0.07:0)
    if (p.interests[1]===skill) value+=.06*(1-n.selfRealization)
  }
  if (context.place===p.preferences.place) value+=.06
  if (context.scheduled===v) value+=.08+.09*t.diligence
  if (context.hazard) {
    value-=(.22+(p.fears.includes(context.hazard) ? 0.26:0))*(1-.6*t.riskTaking)
  }
  if (['explore','openShop','joke'].includes(v)) value-=s.emotions.fear*(1-t.emotionalStability)*.4
  return clamp(value)
}
