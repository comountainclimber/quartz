import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadImage} from '@napi-rs/canvas'
import {GET as html} from '../api/game.js'
import {GET as image} from '../api/card.js'
import {lookup} from '../preview/catalog.js'

const site=process.env.QUARTZ_URL||'https://quartz-pearl-three.vercel.app/'
const get=(url,handler)=>process.env.QUARTZ_URL?fetch(url):handler(new Request(url))
const read=name=>JSON.parse(readFileSync('production/'+name+'.json','utf8'))
const ids=new Set([...Object.keys(read('metadata')), ...read('classics').online.map(row=>row.id),
  ...Object.values(read('objects').objects).filter(key=>!key.endsWith('.json')).map(key=>key.split('.')[0])])
for(const id of ids){
  const game=lookup({url:site+'?game='+id})
  assert.ok(game.title && game.description && game.system,id)
}
console.log(ids.size,'public preview records')
const samples=[
  [Object.entries(read('metadata')).find(([,g])=>g.homebrew&&g.title==='Tobu Tobu Girl Deluxe')[0],'Tobu Tobu Girl Deluxe','catalog'],
  ['2cdcec8a9f0cb6e36337f3ee39d8ad105dc8afa6ba1c02d466e8f5b771f9a162','GoldenEye 007','catalog'],
  ['ddede0136a25cd28db5f690b5f9d54a1a8e39fbe0a40c54c4e89c65ce83a6c02','Out Run','catalog'],
  [read('objects').objects['Orbit.nes'].split('.')[0],'Orbit','catalog'],
  [read('objects').objects['Pulse.gb'].split('.')[0],'Pulse','catalog'],
  [read('objects').objects['Pulse.gbc'].split('.')[0],'Pulse Color','catalog']
]
for(const [id,title,art] of samples){
  const url=site+'?game='+id
  const response=await get(url,html)
  assert.equal(response.status,200)
  const body=await response.text()
  assert.ok(body.includes('src="./library.js"'))
  const meta=key=>body.match(new RegExp('<meta property="og:'+key+'" content="([^"]+)"'))?.[1]
  assert.equal(meta('title'),title)
  assert.equal(meta('url'),url)
  assert.ok(meta('description').length>10)
  assert.equal(meta('image'),site+'api/card?game='+id)
  const card=await get(meta('image'),image)
  assert.equal(card.status,200)
  assert.equal(card.headers.get('content-type'),'image/jpeg')
  const bytes=Buffer.from(await card.arrayBuffer())
  assert.ok(bytes.length<1000000)
  const bitmap=await loadImage(bytes)
  assert.deepEqual([bitmap.width,bitmap.height],[1200,630])
  assert.equal(card.headers.get('x-quartz-art'),art)
  console.log(title,art,bytes.length,'bytes')
}
const missing='0'.repeat(64)
const base=readFileSync('apps/web/index.html','utf8')
assert.equal(await (await get(site+'?game='+missing,html)).text(),base)
assert.equal((await get(site+'api/card?game='+missing,image)).status,404)
const special=read('classics').online.find(g=>g.title.includes('&'))
const raw=await (await get(site+'?game='+special.id,html)).text()
assert.ok(raw.includes(special.title.replaceAll('&','&amp;').replaceAll('"','&quot;')))
console.log('Unknown links and escaping passed')
