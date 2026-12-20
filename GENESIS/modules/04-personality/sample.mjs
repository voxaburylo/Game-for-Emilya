// Offline fixture. Load the real, static game catalogues without a browser, network or player store.
import {readFileSync} from 'node:fs'
import {createContext,runInContext} from 'node:vm'
import {pathToFileURL} from 'node:url'
import {adaptTown} from '../../dist/04-personality/town.js'
import {initial} from '../../dist/04-personality/state.js'

export function sources(){
  const ctx=createContext({URL,document:{currentScript:{src:'https://example.invalid/residents.js'}}})
  for (const file of ['city-models','city','clinic-room','city-venues','person-look','residents',
    'town-life','town-stories','town-brain','town-streets']){
    const src=new URL('../../../voxel-field/walk/'+file+'.js',import.meta.url)
    runInContext(readFileSync(src,'utf8'),ctx,{filename:file+'.js'})
  }
  return runInContext(`({town:TownLife.build(cityPlan),life:TownLife,stories:TownStories,
    brain:TownBrain,presets:PersonLook.presets,names:ResidentChoice.names})`,ctx)
}

export function sample(seed=42,count=100){
  const town=adaptTown(sources(),'harbor',seed)
  return town.withPopulation(count).map(profile=>({profile,state:initial(profile)}))
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [seed='42',count='100']=process.argv.slice(2)
  for (const npc of sample(Number(seed),Number(count))) console.log(JSON.stringify(npc))
}
