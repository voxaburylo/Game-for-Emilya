import {readFileSync,existsSync} from 'node:fs'
import {boot,plan} from './dist/01-architecture/index.js'
const flags=JSON.parse(readFileSync(existsSync('local.json')?'local.json':'local.example.json','utf8'))
await boot(flags,Object.freeze({worldId:'sandbox',principal:'local',now:()=>0,
  async authorize(){throw Error('Local host denies all permissions')}}))
console.log('Enabled:',plan(flags))
