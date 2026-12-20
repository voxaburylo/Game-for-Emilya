import {decode, type WorldEvent} from '../01-architecture/index.js'
import {skills,type Profile,type Levels,type Skill} from './population.js'
import {clamp,exact,natural,requireValid,validId} from './traits.js'

// All needs measure satisfaction (1 = full, including satiety for hunger).
export const needs=['sleep','energy','hunger','health','hygiene','fun','social','safety',
  'financialStability','selfRealization'] as const
const emotions=['joy','sadness','anger','fear','pride'] as const
type Need=typeof needs[number]
type Emotion=typeof emotions[number]
export interface State {
  version:1; id:string; worldId:string; profileId:string; profileKey:string
  cursor:number; sequence:number; minutes:number; levels:Levels
  needs:Record<Need,number>; emotions:Record<Emotion,number>
}

export function initial(p:Profile):State {
  return {version:1,id:p.id,worldId:p.worldId,profileId:p.profileId,profileKey:p.profileKey,cursor:0,sequence:0,minutes:0,
    levels:{...p.initial},needs:{sleep:.9,energy:.85,hunger:.8,health:.93,hygiene:.86,fun:.65,
      social:.6,safety:.82,financialStability:.65,selfRealization:.48},
    emotions:{joy:.18,sadness:0,anger:0,fear:0,pride:0}}
}

export function validate(p:Profile,s:State) {
  exact(s,['version','id','worldId','profileId','profileKey','cursor','sequence','minutes','levels','needs','emotions'])
  requireValid(s.version===1 && s.worldId===p.worldId && s.id===p.id && s.profileId===p.profileId && s.profileKey===p.profileKey &&
    natural(s.cursor) && natural(s.sequence) && natural(s.minutes))
  for (const [map,keys] of [[s.levels,skills],[s.needs,needs],[s.emotions,emotions]] as const) {
    exact(map,keys)
    for (const v of Object.values(map)) requireValid(Number.isFinite(v) && v>=0 && v<=1)
  }
}
export function restore(p:Profile,raw:string):State {
  requireValid(typeof raw==='string' && raw.length<=4096)
  const state=JSON.parse(raw)
  validate(p,state)
  return state
}

export function mood(s:State) {
  const {joy,pride,fear,sadness,anger}=s.emotions
  const wellbeing=needs.reduce((sum,k)=>sum+s.needs[k],0)/needs.length
  return clamp(.58*wellbeing+.18+.26*joy+.16*pride-.28*fear-.24*sadness-.18*anger)
}

export const practice=new Map<string,Skill>([
  ['repair','craft'],['farm','gardening'],['water','gardening'],['cook','cooking'],['sell','trade'],
  ['sweep','care'],['heal','care'],['help','care'],['draw','art'],['jog','sport'],['deliver','sport'],
  ['read','study'],['learn','study'],['teach','study']
])
const work=new Set(['repair','farm','water','cook','sell','sweep','heal','teach','deliver','work'])
const activities=new Set([...practice.keys(),'sleep','eat','rest','wash','talk','walk','fish','play',
  'work','drink','idle','drive','phone','sit','wait','buy','feed','stretch','pick','computer'])
const outcomes=['joke','thanks','insult','injury','recovery','danger','shelter','income','expense','success','failure','trust','distrust'] as const
type Outcome=typeof outcomes[number]
export type Observation={worldId:string;actorId:string;cursor:number} & (
  {kind:'activity';verb:string;minutes:number} |
  {kind:'outcome';outcome:Outcome;intensity:number}
)

function stepMinute(p:Profile,s:State,verb:string) {
  const h=1/60, n=s.needs, t=p.traits
  const sleeping=verb==='sleep', working=work.has(verb)
  const exertion=verb==='jog'?1.7:working?1.15:1
  const decay=Math.exp(-h*(.25+.5*t.emotionalStability))
  for (const key of emotions) s.emotions[key]*=decay
  s.minutes++
  n.sleep+=h*(sleeping ? 0.115:-.052)
  n.energy+=h*(sleeping ? 0.14:verb==='rest'||verb==='sit' ? 0.12:-.046*exertion)
  n.hunger+=h*(verb==='eat'?1.6:sleeping?-.029:-.085*exertion)
  n.hygiene+=h*(verb==='wash'?2:sleeping?-.01:-.035*exertion)
  n.fun+=h*(['play','fish','read','draw','jog'].includes(verb) ? 0.23:working?-.045:-.014)
  n.social+=h*(['talk','phone','help'].includes(verb) ? 0.34:-.024*(.65+t.sociability))
  n.health+=h*(sleeping ? 0.012:verb==='jog' ? 0.022:-.002)
  if (Math.min(n.hunger,n.sleep,n.energy)<.1) n.health-=h*.035
  const skill=verb==='work'?p.interests[0]:practice.get(verb)
  n.selfRealization+=h*(skill ? 0.075:-.012)
  if (skill) {
    // Proficiency from time actually spent, separate from 07's policy weights.
    const rate=p.learningRate*(p.talents.includes(skill)?1.35:1)*(p.interests.includes(skill)?1.2:1)
    const gain=1-Math.exp(-.025*h*rate*(.75+.5*t.diligence))
    s.levels[skill]+=(1-s.levels[skill])*gain
    s.emotions.pride+=gain*(.5+t.ambition)
  }
  if (verb==='talk') s.emotions.joy+=h*.18*t.sociability
  if (verb==='help') s.emotions.joy+=h*.2*t.generosity
  if (n.energy<.2 || n.hunger<.2) s.emotions.anger+=h*.085*(1-t.patience)
  if (n.social<.2) s.emotions.sadness+=h*.11*t.sociability
}

function react(p:Profile,s:State,outcome:Outcome,a:number) {
  const e=s.emotions,n=s.needs,t=p.traits
  const stress=a*(1-.65*t.emotionalStability)
  switch(outcome) {
    case 'trust': n.social+=a*.15; e.joy+=a*.17; break
    case 'distrust': n.social-=a*.1; e.sadness+=stress*.15; break
    case 'joke': e.joy+=a*(.35+.42*t.friendliness); n.fun+=a*.26; n.social+=a*.18; break
    case 'thanks': e.joy+=a*.38; e.pride+=a*.23; n.social+=a*.2; break
    case 'insult': e.anger+=stress*(1-.6*t.patience); e.sadness+=stress*.5; n.social-=a*.18; break
    case 'injury': n.health-=a*.45; e.fear+=stress*.6; e.sadness+=stress*.34; break
    case 'recovery': n.health+=a*.36; e.joy+=a*.25; e.fear-=a*.25; break
    case 'danger': n.safety-=a*.55; e.fear+=stress*(1-.38*t.riskTaking); break
    case 'shelter': n.safety+=a*.42; e.fear-=a*.5; break
    case 'income': n.financialStability+=a*.24; e.joy+=a*.16; break
    case 'expense': n.financialStability-=a*.21; e.fear+=stress*.18; break
    case 'success': e.pride+=a*(.4+.45*t.ambition); n.selfRealization+=a*.27; break
    case 'failure': e.sadness+=stress*.66; n.selfRealization-=a*.12; break
  }
}

// The caller supplies a contiguous per-actor cursor after filtering the world journal.
// A cursor is never derived from render frames, a client command or an AI suggestion.
export function apply(p:Profile,previous:State,event:Observation):State {
  validate(p,previous)
  requireValid(event && event.worldId===p.worldId && event.actorId===p.id &&
    natural(event.cursor) && event.cursor>0)
  const s={...previous,needs:{...previous.needs},levels:{...previous.levels},emotions:{...previous.emotions}}
  if (event.kind==='activity') {
    exact(event,['kind','worldId','actorId','cursor','verb','minutes'])
    requireValid(activities.has(event.verb) && natural(event.minutes) && event.minutes>0 && event.minutes<=1440)
  } else {
    exact(event,['kind','worldId','actorId','cursor','outcome','intensity'])
    requireValid(event.kind==='outcome' && outcomes.includes(event.outcome) &&
      Number.isFinite(event.intensity) && event.intensity>0 && event.intensity<=1)
  }
  if (event.cursor<=s.cursor) return s
  requireValid(event.cursor===s.cursor+1)
  s.cursor=event.cursor
  // One fixed minute step keeps clamping and threshold crossings invariant to batching.
  const steps=event.kind==='activity'?event.minutes:1
  for (let i=0;i<steps;i++) {
    if (event.kind==='activity') stepMinute(p,s,event.verb)
    else react(p,s,event.outcome,event.intensity)
    for (const key of needs) s.needs[key]=clamp(s.needs[key])
    for (const key of emotions) s.emotions[key]=clamp(s.emotions[key])
  }
  validate(p,s)
  return s
}

// Accept only committed facts supplied by a trusted projector. No wallet or relationship writes.
function observation(p:Profile,e:WorldEvent,cursor:number):Observation|null {
  const ref={worldId:p.worldId,actorId:p.id,cursor,kind:'outcome' as const}
  const data=e.payload
  if (e.type==='finance.settled') {
    exact(data,['id','debit','credit','amount','currency','commandId'])
    const tx=data as Record<string,unknown>
    requireValid([tx.id,tx.debit,tx.credit,tx.commandId].every(validId) && tx.debit!==tx.credit &&
      tx.currency==='coin' && typeof tx.amount==='number' && natural(tx.amount) && tx.amount>0)
    if (p.id!==tx.credit && p.id!==tx.debit) return null
    return {...ref,outcome:p.id===tx.credit?'income':'expense',intensity:Math.min(1,tx.amount/100)}
  }
  if (e.type==='social.related') {
    exact(data,['from','to','trust','blocked'])
    const pair=data as Record<string,unknown>
    requireValid(validId(pair.from) && validId(pair.to) && pair.from!==pair.to &&
      typeof pair.trust==='number' && Number.isFinite(pair.trust) && pair.trust>=0 && pair.trust<=1 &&
      typeof pair.blocked==='boolean')
    if (pair.from!==p.id && pair.to!==p.id) return null
    if (pair.blocked || pair.trust===.5) return null
    return {...ref,outcome:pair.trust>.5?'trust':'distrust',intensity:Math.abs(pair.trust-.5)*2}
  }
  return null
}

// Replay an unfiltered, ordered journal on a synthetic snapshot. Unrelated facts still move
// its watermark. The host supplies verified events and persists the cursor with the state.
export function applyFact(p:Profile,s:State,event:WorldEvent):State {
  validate(p,s)
  const e=decode(JSON.stringify(event))
  requireValid(e.kind==='event' && e.worldId===p.worldId)
  if (e.sequence<=s.sequence) return s
  requireValid(e.sequence===s.sequence+1)
  const projected=observation(p,e,s.cursor+1)
  const next=projected ? apply(p,s,projected) : s
  return {...next,sequence:e.sequence}
}
