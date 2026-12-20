export type Id = string
export type Tick = number
export interface Position { x:number; y:number; z:number; regionId:Id }
export interface Region { id:Id; revision:number; neighbors:readonly Id[] }
export interface WorldClock { tick:Tick; epochMs:number; tickMs:number }
export interface WorldState { id:Id; clock:WorldClock; regions:readonly Region[]; sequence:number }
interface Identity { id:Id; worldId:Id; position:Position; revision:number }
export interface HumanPlayer extends Identity { kind:'human'; sessionId:Id }
export interface AutonomousNPC extends Identity { kind:'npc'; profileId:Id }
export interface OfflinePlayer extends Identity { kind:'offline'; policyId:Id; expires:Tick }
export type Actor = HumanPlayer | AutonomousNPC | OfflinePlayer
export interface Action { id:Id; actorId:Id; verb:string; targetId:Id; tick:Tick }
export interface Decision { action:Action; score:number; reasonCode:string }
export interface Memory { id:Id; actorId:Id; eventId:Id; salience:number; expires:Tick }
export interface Experience { actorId:Id; actionId:Id; reward:number; tick:Tick }
export interface Relationship { from:Id; to:Id; trust:number; blocked:boolean }
export interface Business { id:Id; ownerId:Id; regionId:Id; revision:number }
export interface Inventory { ownerId:Id; items:Readonly<Record<Id,number>>; revision:number }
export interface Transaction { id:Id; debit:Id; credit:Id; amount:number; currency:'coin'; commandId:Id }
export interface MarketOrder { id:Id; ownerId:Id; itemId:Id; quantity:number; unitPrice:number; side:'buy'|'sell' }
export interface SimulationJob { id:Id; worldId:Id; regionId:Id; due:Tick; attempt:number }
export interface Permission { ownerId:Id; worldId:Id; verb:string; resourceId:Id; expires:Tick }
export type Json = null | boolean | number | string | readonly Json[] | {readonly [key:string]:Json}
interface Envelope<T> {
  readonly id:Id
  readonly worldId:Id
  readonly ownerId:Id
  readonly type:string
  readonly version:1
  readonly tick:Tick
  readonly correlationId:Id
  readonly causationId:Id|null
  readonly payload:T
}
export interface Command<T=Json> extends Envelope<T> {
  readonly kind:'command'
  readonly resourceId:Id
  readonly idempotencyKey:Id
  readonly expectedSequence:number
}
export interface WorldEvent<T=Json> extends Envelope<T> {
  readonly kind:'event'
  readonly sequence:number
}
export type Port<I,O> = (input:Readonly<I>)=>Promise<O>
