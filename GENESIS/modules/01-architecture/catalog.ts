import type {Port,Actor,Action,Command,Id,WorldEvent,WorldState,SimulationJob,AutonomousNPC,Memory,Tick,Decision,Experience,Position,Transaction,Business,Inventory,MarketOrder,HumanPlayer,OfflinePlayer,Permission,Relationship} from './contracts.js'

export const dependencies = {
  '01-architecture': [],
  '02-database': ['01-architecture'],
  '03-world-server': ['02-database'],
  '04-personality': ['01-architecture'],
  '05-brain': ['04-personality', '06-memory', '08-navigation'],
  '06-memory': ['02-database'],
  '07-learning': ['05-brain', '06-memory'],
  '08-navigation': ['01-architecture'],
  '09-finance': ['02-database', '03-world-server'],
  '10-business': ['09-finance'],
  '11-logistics': ['08-navigation', '10-business'],
  '12-market': ['09-finance', '10-business', '11-logistics'],
  '13-multiplayer': ['03-world-server'],
  '14-offline': ['03-world-server', '13-multiplayer'],
  '15-social': ['06-memory', '13-multiplayer'],
  '16-ai': ['04-personality', '06-memory'],
  '17-dialogues': ['15-social', '16-ai'],
  '18-graphics': ['13-multiplayer'],
  '19-dashboard': ['03-world-server'],
  '20-history': ['02-database', '03-world-server'],
  '21-laboratory': ['05-brain', '20-history'],
  '22-cinema': ['18-graphics', '20-history'],
  '23-performance': ['03-world-server', '18-graphics'],
  '24-integration': ['03-world-server', '13-multiplayer'],
} as const
export interface Ports {
  '02-database': { commit: Port<{command:Command; event:WorldEvent; revision:number}, WorldEvent> }
  '03-world-server': { advance: Port<{state:WorldState; jobs:SimulationJob[]; until:Tick}, WorldState> }
  '04-personality': { traits: Port<{npc:AutonomousNPC; seed:number}, Record<string,number>> }
  '05-brain': { decide: Port<{actor:AutonomousNPC; options:Action[]; traits:Record<string,number>; memories:Memory[]}, Decision | null> }
  '06-memory': { recall: Port<{actorId:Id; now:Tick; limit:number}, Memory[]> }
  '07-learning': { learn: Port<{experience:Experience; weights:Record<string,number>}, Record<string,number>> }
  '08-navigation': { route: Port<{from:Position; to:Position; revision:number}, Position[] | null> }
  '09-finance': { settle: Port<{command:Command; invoiceId:Id}, Transaction> }
  '10-business': { reserve: Port<{command:Command; business:Business; itemId:Id; quantity:number}, Inventory> }
  '11-logistics': { dispatch: Port<{reservationId:Id; destination:Position; due:Tick}, SimulationJob> }
  '12-market': { match: Port<{order:MarketOrder; command:Command}, Transaction[]> }
  '13-multiplayer': { resume: Port<{actor:HumanPlayer; after:number}, WorldEvent[]> }
  '14-offline': { schedule: Port<{actor:OfflinePlayer; grants:Permission[]; now:Tick}, SimulationJob[]> }
  '15-social': { relate: Port<{current:Relationship; event:WorldEvent}, Relationship> }
  '16-ai': { rank: Port<{actorId:Id; options:Action[]; budget:number}, Id[]> }
  '17-dialogues': { reply: Port<{relationship:Relationship; locale:string; intent:Id}, {phraseId:Id} | null> }
  '18-graphics': { project: Port<{actors:Actor[]; tick:Tick; budget:number}, Position[]> }
  '19-dashboard': { summarize: Port<{worldId:Id; from:Tick; to:Tick}, Record<string,number>> }
  '20-history': { replay: Port<{snapshot:WorldState; events:WorldEvent[]}, WorldState> }
  '21-laboratory': { simulate: Port<{seed:number; state:WorldState; ticks:number}, WorldEvent[]> }
  '22-cinema': { frames: Port<{events:WorldEvent[]; from:Tick; to:Tick}, Position[][]> }
  '23-performance': { measure: Port<{frameMs:number[]; tickMs:number[]; backlog:number}, {p95Frame:number; p95Tick:number; backlog:number}> }
  '24-integration': { connect: Port<{world:WorldState; actor:HumanPlayer}, {cursor:number; connected:boolean}> }
}
export type Key = keyof typeof dependencies
export type Plugin = keyof Ports
export interface Host {
  readonly worldId:Id
  readonly principal:Id
  now():Tick
  authorize(command:Command,resource:Id):Promise<Permission>
}
export const optionalIntegration = ['07-learning', '12-market', '14-offline', '17-dialogues', '19-dashboard', '21-laboratory', '22-cinema', '23-performance'] as const
type RequiredPorts<K extends Plugin> = Pick<Ports, Extract<typeof dependencies[K][number],Plugin>>
type OptionalPorts<K extends Plugin> = K extends '24-integration'
  ? Partial<Pick<Ports,typeof optionalIntegration[number]>> : object
export type Factory<K extends Plugin> = (deps:Readonly<RequiredPorts<K> & OptionalPorts<K>>, host:Host)=>Ports[K]

export const methods = {
  '02-database': 'commit',
  '03-world-server': 'advance',
  '04-personality': 'traits',
  '05-brain': 'decide',
  '06-memory': 'recall',
  '07-learning': 'learn',
  '08-navigation': 'route',
  '09-finance': 'settle',
  '10-business': 'reserve',
  '11-logistics': 'dispatch',
  '12-market': 'match',
  '13-multiplayer': 'resume',
  '14-offline': 'schedule',
  '15-social': 'relate',
  '16-ai': 'rank',
  '17-dialogues': 'reply',
  '18-graphics': 'project',
  '19-dashboard': 'summarize',
  '20-history': 'replay',
  '21-laboratory': 'simulate',
  '22-cinema': 'frames',
  '23-performance': 'measure',
  '24-integration': 'connect',
} as const satisfies { [K in Plugin]: keyof Ports[K] }
