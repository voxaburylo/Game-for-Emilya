// In-memory PostgreSQL. This runner never opens a network port.
import { createRequire } from 'node:module';
const {PGlite}=createRequire(import.meta.url)('@electric-sql/pglite');
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const pg=new PGlite()
await pg.exec("create role anon;create role authenticated;create role service_role;create schema auth; create table auth.users(id uuid primary key);insert into auth.users values('00000000-0000-4000-8000-000000000001');")
const migration=readFileSync('supabase/account-access.sql','utf8')
await pg.exec(migration)
await pg.exec(migration)
const id='00000000-0000-4000-8000-000000000001',digest='b'.repeat(64)
const rpc=async(op,args={})=>(await pg.query('select public.game_account_access($1,$2::jsonb) as answer',[op,JSON.stringify({id,...args})])).rows[0].answer
for(const role of ['anon','authenticated']){
 await pg.exec('set role '+role)
 await assert.rejects(rpc('read'),/permission denied/)
 await assert.rejects(pg.query('select * from game_access.players'),/permission denied/)
 await pg.exec('reset role')
}
await pg.exec('set role service_role')
const issue=async(kind,extra={})=>await rpc('issue',{kind,digest,generation:(await rpc('read')).generation,...extra})
assert.ok(await rpc('seen'))
const state=await rpc('read')
assert.ok(state.seen_at)
assert.equal(await issue('email'),false)
assert.ok(await issue('link',{destination:'owner@example.test'}))
assert.equal((await rpc('read')).recovery,null)
assert.equal(await rpc('consume',{kind:'reset',digest}),false)
assert.equal(await rpc('consume',{kind:'link',digest}),true)
assert.equal((await rpc('read')).recovery,'owner@example.test')
assert.equal(await issue('support',{generation:state.generation}),false)
assert.ok(await issue('email'))
assert.ok(await issue('support',{digest:'a'.repeat(64)}))
assert.deepEqual(await Promise.all([1,2].map(()=>rpc('consume',{kind:'reset',digest}))),[true,false])
assert.equal(await rpc('consume',{kind:'reset',digest:'a'.repeat(64)}),false)
assert.ok(await issue('support'))
await pg.exec("reset role;update game_access.tickets set expires_at=now()-interval '1 minute';set role service_role")
assert.equal(await rpc('consume',{kind:'reset',digest}),false)
assert.ok(await rpc('unlink'))
assert.equal((await rpc('read')).recovery,null)
for(let i=0;i<4;i++)assert.equal(await rpc('limit',{bucket:'x',seconds:60,max:2}),i<2)
assert.ok(await rpc('audit',{actor:id,event:'inspect'}))
assert.ok(await rpc('invalidate'))
await pg.close()
console.log('PASS: repeat migration, privileges, seen, link, purpose, replay, expiry, invalidation, stale generation, limits, audit')
