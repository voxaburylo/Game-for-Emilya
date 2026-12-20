import {fromOriginal,population,type Profile,type Skill} from './population.js'
import {natural,requireValid,validId,type Axis} from './traits.js'

interface Citizen { i:number; name:string; trait:string; job:string; look:number; line:string; work:string }
interface Role {
  id:string; name:string; uniform?:string; look:{from:number; [key:string]:unknown}
  lines?:string[]; agenda:[number,string,string,...unknown[]][]
}
interface TownSources {
  town:Citizen[]
  presets:{base:string}[]
  brain:{roles():Role[];sample(id:string,total:number):{job:string;walk:boolean}|null}
  life:{sample(town:Citizen[],r:Citizen,total:number):{
    action:string;walk:boolean;at:{where:string;anim:string};meeting:boolean
  }}
  stories:{reply(r:Citizen,state:object,entry:object,topic:number):string}
}

const qualities=new Map<string,Axis>([
  ['Заботливый','friendliness'],['Терпеливая','patience'],['Щедрый','generosity'],
  ['Общительная','sociability'],['Внимательная','diligence'],['Решительный','independence'],
  ['Любознательная','curiosity'],['Энергичный','ambition']
])
const professions=new Map<string,[string,Skill,Axis]>([
  ['sweep',['Дворник','care','diligence']],['water',['Садовод','gardening','patience']],
  ['jog',['Спортсмен','sport','ambition']],['deliver',['Почтальон','sport','diligence']],
  ['sell',['Продавец','trade','sociability']],['repair',['Механик','craft','independence']]
])
const fields=new Map<string,Skill>([['hospital','care'],['school','study'],['bakery','cooking'],
  ['cafe','cooking'],['shop','trade'],['fire','care'],['office','sport']])

// References to the shipped presets, not copies of models or player editor data.
export function adaptTown(s:TownSources, worldId:string,seed:number) {
  const residents:Profile[]=[]
  const schedules=new Map<string,(minute:number)=>string>()
  for (const r of s.town) {
    const id='town-'+r.i, base=s.presets[r.look]?.base, focus=qualities.get(r.trait)
    requireValid(natural(r.i) && base && !schedules.has(id))
    const child=r.job==='Школьница'
    residents.push(fromOriginal(worldId,seed,{
      id,profileId:focus?'town.v1.'+focus:'town.v1',firstName:r.name,profession:r.job,
      character:r.trait,specialty:fields.get(r.work)??'study',story:r.line,
      dream:s.stories.reply(r,{},{},2),appearance:{base,preset:r.look,...(child?{height:1.4}:{})},
      source:{kind:'town',key:String(r.i),actorId:id},...(child?{age:11}:{})
    }))
    schedules.set(id,minute=>{
      const sample=s.life.sample(s.town,r,minute)
      if (sample.walk) return 'walk'
      if (sample.action==='Спит') return 'sleep'
      if (sample.meeting) return 'talk'
      if (sample.at.anim!=='idle') return sample.at.anim
      return sample.at.where===r.work ? (child?'learn':'work') : 'rest'
    })
  }
  for (const r of s.brain.roles()) {
    const {from,...overrides}=r.look
    const base=s.presets[from]?.base
    requireValid(base && validId(r.id) && !schedules.has(r.id))
    const entry=r.agenda.find(([, ,verb])=>professions.has(verb))
    const role=entry && professions.get(entry[2])
    residents.push(fromOriginal(worldId,seed,{
      id:r.id,profileId:role?'town.v1.'+role[2]:'town.v1',firstName:r.name,
      profession:role?.[0]??'Житель',specialty:role?.[1]??'study',
      story:r.lines?.[0] || 'Живёт в прибрежном районе.',
      appearance:{base,preset:from,overrides:JSON.parse(JSON.stringify(overrides)),...(r.uniform?{uniform:r.uniform}:{})},
      source:{kind:'street',key:r.id,actorId:'crowd-'+r.id}
    }))
    schedules.set(r.id,minute=>{
      const sample=s.brain.sample(r.id,minute)
      requireValid(sample)
      return sample.walk?'walk':sample.job
    })
  }
  return {
    residents,
    activity(id:string,minute:number) {
      const sample=schedules.get(id)
      requireValid(sample && Number.isFinite(minute) && minute>=0)
      return sample(minute)
    },
    withPopulation(total=100) {
      requireValid(natural(total) && total>=residents.length && total<=10000)
      return residents.concat(population(worldId,seed,total-residents.length))
    }
  }
}

// Optional static model cards. These are templates, not the current player or an offline session.
export function castTemplates(names:Readonly<Record<string,string>>,worldId:string,seed:number) {
  return Object.entries(names).map(([base,firstName])=>{
    requireValid(validId(base))
    const child=base==='elina'||base==='girl'
    return fromOriginal(worldId,seed,{
      id:'cast-'+base,profileId:'town.v1',firstName,appearance:{base},
      story:'Родной город — Прибрежный район.',profession:child?'Учёба в школе':'Житель',
      specialty:child?'study':'art',source:{kind:'cast',key:base,actorId:base},...(child?{age:9}:{})
    })
  })
}
