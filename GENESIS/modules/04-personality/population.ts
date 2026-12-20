import type {AutonomousNPC} from '../01-architecture/index.js'
import {natural, requireValid, stream, token, traitsFor, validId} from './traits.js'

export const skills=['craft','gardening','cooking','trade','care','art','sport','study'] as const
export type Skill=typeof skills[number]
export type Levels=Record<Skill,number>
export const interests:Record<Skill,string>={
  craft:'ремонт велосипедов',gardening:'садоводство',cooking:'выпечка',trade:'ярмарки',
  care:'забота о животных',art:'рисование',sport:'велопрогулки',study:'краеведение'
}
const goals:Record<Skill,string>={
  craft:'Восстановить старую лодку',gardening:'Вырастить фруктовый сад',cooking:'Собрать книгу рецептов',
  trade:'Устроить ярмарку мастеров',care:'Помочь приюту для животных',art:'Открыть выставку у реки',
  sport:'Проехать вдоль всего побережья',study:'Составить карту родного края'
}
const occupations:readonly [string,Skill][]=[
  ['Механик','craft'],['Плотник','craft'],['Садовод','gardening'],['Фермер','gardening'],
  ['Повар','cooking'],['Пекарь','cooking'],['Продавец','trade'],['Менеджер','trade'],
  ['Ветеринар','care'],['Врач','care'],['Художник','art'],['Дизайнер','art'],
  ['Тренер','sport'],['Курьер','sport'],['Учитель','study'],['Инженер','study']
]
const names=[
  'Мирон Лев Павел Тимур Максим Семён Данил Егор Борис Тарас Степан Олег Виктор Антон Стас Иван Фёдор Денис Ярослав Кирилл Алексей Никита Роман Андрей'.split(' '),
  'Вера Лада Оксана Мария Инна Кира Катя Лилия Валерия Алиса Юлия Соня Полина Анна Галина Лариса Елена Ирина Дарья Нина Ева Ольга Рита Зоя'.split(' ')
] as const
const surnames='Мельник Коваль Шевченко Руденко Гончар Кравец Литвин Бойко Савчук Гринь Мороз Власенко Романенко Степаненко Козак Зоря Ткачук Петренко Бондаренко Кулик Коваленко Черненко Чумак Яценко Полищук Ткач Бондарь Билык Марченко Вороненко Сидоренко Карпенко Ткаченко Авраменко Онищенко Климчук Дорошенко Гончаренко Шевчук Гнатюк'.split(' ')

export type Identity=Pick<AutonomousNPC,'id'|'worldId'|'profileId'>
export type Appearance = {base:string; preset?:number; overrides?:object; uniform?:string;
  height?:number; hairColor?:string; cloth?:string; shape?:object}
export interface Original {
  id:string; profileId:string; firstName:string; profession:string; appearance:Appearance
  specialty:Skill; age?:number; story:string; dream?:string; character?:string
  source:{kind:'town'|'street'|'cast'; key:string; actorId:string}
}
export type Profile=ReturnType<typeof profile>

function choose<T>(random:()=>number,items:readonly T[]):T {
  return items[Math.floor(random()*items.length)]!
}
function ageAt(random:()=>number) {
  const band=random()
  if (band<.16) return 7+Math.floor(random()*11)
  if (band>.85) return 65+Math.floor(random()*21)
  return 18+Math.floor(random()*47)
}
function profile(identity:Identity,seed:number,original?:Original,nameIndex=0) {
  const {id,worldId}=identity
  const traits=traitsFor(identity,seed)
  const rand=stream('life.v1',worldId,id,seed)
  const age=original ? (original.age ?? 22+Math.floor(rand()*39)) : ageAt(rand)
  const minor=age<18
  const female=nameIndex%2===1
  const firstName=original?.firstName ?? names[Number(female)]![Math.floor(nameIndex/2)%names[0].length]!
  const surname=original ? choose(rand,surnames) : surnames[Math.floor(nameIndex/(2*names[0].length))]!
  const family=minor?'с родными':rand()<(age<24 ? 0.15:age<35 ? 0.45:.64)?'в браке':
    age>65 && rand()<.42?'вдовство':rand()<.35?'в отношениях':'без пары'
  const [job,field]=choose(rand,occupations)
  const specialty=original?.specialty ?? (minor?'study':field)
  const profession=original?.profession ?? (minor?'Учёба в школе':age>=65?'На пенсии':job)
  const hobby=choose(rand,skills.filter(s=>s!==specialty))
  const talent=choose(rand,skills)
  const talents:Skill[]=[talent,choose(rand,skills.filter(s=>s!==talent))]
  const interestsList=[specialty,hobby]
  const objectives=[original?.dream || goals[specialty],goals[hobby]]
  const roots=choose(rand,['у старой пристани','на окраине у леса','в центре города','рядом с парком','у реки','на ферме'])
  const history=choose(rand,['В семье любили рыбалку','В доме всегда звучала музыка','По выходным все вместе готовили пироги',
    'Соседи научили ухаживать за садом','В школе запомнились походы за город','Любимым местом была библиотека'])
  const biography=original?.story || ('Детство '+roots+'. '+history+'. Сейчас главное занятие — '+profession.toLowerCase()+
    '. В свободное время — '+interests[hobby]+'. '+objectives[1]+' — давняя мечта.')
  const preferences={food:choose(rand,['груши','пироги','борщ','каша','яблоки','вареники']),
    place:choose(rand,['park','pier','square','garden','library','cafe']),company:traits.sociability>.5?'company':'quiet'}
  const fears=[choose(rand,['storm','dark','heights','deepWater','fire']),choose(rand,['failure','isolation','conflict','loss'])]
  const look=stream('look.v1',worldId,id,seed)
  const appearance:Appearance=original?.appearance ?? {
    base:female && age<13 ? 'elina' : choose(look,female?['resident','lina']:['mark','ilya']),
    height:Math.round(100*(minor?1.12+(age-7)*.056+look()*.08:1.51+(look()+look())*.21))/100,
    cloth:choose(look,['#578fb9','#d37b51','#548b69','#e4bf6d','#485276','#923a55','#705881','#acd3ca']),
    hairColor:choose(look,age>62?['#b7b5b3','#ddd7d2','#67483a']:['#291f1c','#603925','#aa603d','#d2af6b','#734c36']),
    shape:{weight:look()-.5,nose_tip:look()-.5,cheeks:look()-.5,eyes_size:look()-.5}
  }
  const learningRate=.65+.55*rand()+.35*traits.curiosity
  const initial={} as Levels
  for (const skill of skills) {
    initial[skill]=.03+.13*rand()+(talents.includes(skill) ? 0.08:0)+
      (skill===specialty ? .16+Math.min(.42,Math.max(0,age-16)*.012) : 0)
  }
  return {...identity,profileKey:token('profile.v1',worldId,id,identity.profileId,seed),firstName,surname,age,family,biography,appearance,profession,
    source:original?.source ?? null,character:original?.character ?? null,
    goals:objectives,fears,preferences,interests:interestsList,talents,learningRate,initial,traits}
}

// Only static game definitions may be passed here. Never pass an account, nickname or save.
export function fromOriginal(worldId:string,seed:number,original:Original) {
  requireValid(original.firstName.length>0 && original.profession.length>0 && skills.includes(original.specialty))
  return profile({worldId,id:original.id,profileId:original.profileId},seed,original)
}

export function population(worldId:string,seed:number,count=100,offset=0):Profile[] {
  requireValid(validId(worldId) && Number.isSafeInteger(seed) && natural(count) && count<=10000 &&
    natural(offset) && natural(offset+count))
  // A coprime stride traverses all 1920 name pairs before any repeat.
  const pairs=2*names[0].length*surnames.length
  const first=Math.floor(stream('names',worldId,seed)()*pairs)
  const prefix='npc-'+token('generation.v1',worldId,seed)+'-'
  return Array.from({length:count},(_,i)=>profile({
    worldId,id:prefix+(i+offset).toString(36),profileId:'generated.v1'
  },seed,undefined,(first+197*((offset+i)%pairs))%pairs))
}
