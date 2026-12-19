// Use the same on-demand range reader, WASM and replacements as production.
// Pass a title to test one title or provide --all to inspect every verified game.
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {controllerProfile} from '../dist/systems.js'
import {remoteGame} from '../dist/remote-game.js'
import release from '../dist/public-media.js'
import {initSync,Console,open_disc} from '../dist/pkg/quartz.js'
import assert from 'node:assert/strict'
const {memory}=initSync({module:fs.readFileSync('dist/pkg/quartz_bg.wasm')})
const firmware=kind=>fs.readFileSync('dist/firmware/'+kind.toLowerCase()+'.bin')
const rows=await (await fetch(release.origin+'/'+release.objects['catalog.json'])).json()
const extra=JSON.parse(fs.readFileSync('production/metadata.json'))
const titles=Object.fromEntries(rows.map(g=>[g.id,g]))
const wanted=process.argv.slice(2)
const games=Object.keys(release.library.files).map(id=>({...titles[id],...extra[id],id})).filter(g=>wanted.includes('--all')||wanted.includes(g.title))
assert.ok(games.length)
for(const name of wanted)if(name!=='--all')assert.ok(games.some(g=>g.title===name),'Missing verified title: '+name)
for(const {id,title,system,device,firmware:chip} of games.map(controllerProfile)){
 const file=await remoteGame(id,AbortSignal.timeout(180000),()=>{})
 let core
 try{
  if(chip){console.log('Firmware needed',chip,title);continue}
  if(system==='PS1'){
    const data=new Uint8Array(await file.arrayBuffer())
    globalThis.quartzDiscRead=(offset,len)=>data.slice(offset,offset+len)
    core=open_disc(data.length,false,firmware('PS1'),id)
  }else core=new Console(file,device==='paddle'?'a26-paddle':system,system==='GBA'?firmware(system):undefined)
  const frames=system==='PS1'||system==='N64'?240:120
  const colors=new Set()
  let samples=0
  for(let i=0;i<frames;i++){
    core.step(i>30&&i<40&&system!=='SMS'?8:device&&i>50?(i<80?64:128):0)
    samples+=core.audio_len()
    if(i%10===0)colors.add(createHash('sha256').update(new Uint8Array(memory.buffer,core.video_ptr(),core.width()*core.height()*4)).digest('hex'))
  }
  console.log(system,title,frames,'frames',colors.size,'different frames',samples,'audio samples')
 }finally{core?.free();delete globalThis.quartzDiscRead}
}
