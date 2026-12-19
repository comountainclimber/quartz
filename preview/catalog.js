// Public release data only. Resolve IDs locally, without fetching any game files.
import {readFileSync} from 'node:fs'

const base=JSON.parse(readFileSync(process.cwd()+'/production/preview-catalog.json','utf8'))
const extra=JSON.parse(readFileSync(process.cwd()+'/production/metadata.json','utf8'))
const objects=JSON.parse(readFileSync(process.cwd()+'/production/objects.json','utf8')).objects
const games=new Map()
for(const [id,row] of Object.entries(extra))games.set(id,{...base[id],...row,id})
for(const row of JSON.parse(readFileSync(process.cwd()+'/production/classics.json','utf8')).online){
  if(!games.has(row.id))games.set(row.id,row)
}
for(const [file,system] of [['Orbit.nes','NES'],['Pulse.gb','GB'],['Pulse.gbc','GBC']]){
  const id=objects[file].split('.')[0]
  games.set(id,{id,title:file.split('.')[0],year:2026,system,description:system==='NES'
    ?'Dodge meteors and collect stars in orbit.'
    :'Switch lanes to catch falling diamonds and dodge the spikes.'})
}

export function lookup(request){
  const id=new URL(request.url).searchParams.get('game')
  if(!/^[a-f0-9]{64}$/i.test(id))return
  const game=games.get(id.toLowerCase())
  if(!game)return
  const details=[game.system,game.year].filter(Boolean).join(' · ')
  const description=(game.description || [game.genre,game.publisher,details].filter(Boolean).join(' · ')).replace(/\s+/g,' ').trim()
  const short=description.length<=190?description:description.slice(0,190).replace(/\s+\S*$/,'')+'…'
  return {...game,details,description:short}
}
