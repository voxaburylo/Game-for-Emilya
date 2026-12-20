// Exercise the compiled factory against the private cluster with libpq's psql client.
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
const {boot}=await import(pathToFileURL(resolve(process.env.GENESIS_DIST,'01-architecture/index.js')))
const props={worldId:'w',ownerId:'a',tick:1,version:1,correlationId:'c'}
const command={...props,kind:'command',id:'c',causationId:null,type:'finance.settle',
  expectedSequence:0,idempotencyKey:'k',resourceId:'bill',payload:{invoiceId:'bill'}}
const event={...props,kind:'event',id:'e',causationId:'c',type:'finance.settled',sequence:1,
  payload:{id:'t',debit:'a',credit:'b',currency:'coin',commandId:'c',amount:10}}
const database={fence:1,async query(sql,values){
  const args=values.flatMap((value,i)=>['-v','v'+(i+1)+'='+value])
  const result=execFileSync('psql',['-XqAt','-U','worker','-d','fixture','-v','ON_ERROR_STOP=1',...args],
    {input:sql.replace(/\$(\d+)/g,":'v$1'")+';\n',encoding:'utf8'})
  return {rows:[{result:JSON.parse(result)}]}
}}
const ports=await boot({'01-architecture':true,'02-database':true},{worldId:'w',principal:'a',now:()=>1,
  authorize:async()=>({worldId:'w',ownerId:'a',expires:10,verb:command.type,resourceId:'bill'}),database})
for(let i=0;i<2;i++)assert.deepEqual(await ports['02-database'].commit({command,event,revision:0}),event)
console.log('compiled module to PostgreSQL fixture and retry OK')
const {recover}=await import(pathToFileURL(resolve(process.env.GENESIS_DIST,"02-database/index.js")))
const page=await recover({worldId:'w',database},0)
assert.deepEqual(page.events,[event])
