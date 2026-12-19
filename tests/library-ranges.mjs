// Offline exercise of the exact browser reader against staged range packages.
import assert from 'node:assert/strict'
import {openSync,closeSync,readFileSync,readSync} from 'node:fs'
import {join} from 'node:path'
import {remoteGame,remoteEntry} from '../dist/remote-game.js'
import release from '../dist/public-media.js'
const base=process.argv[2]
release.library=JSON.parse(readFileSync(join(base,'index.json')))
const ids=Object.keys(release.library.files)
let broken=false,calls=0
globalThis.fetch=async (url,options)=>{
  const u=new URL(url),key=u.pathname.slice(1)
  assert.equal(options.credentials,'omit')
  assert.equal(options.referrerPolicy,'no-referrer')
  assert.equal(u.origin,release.origin)
  assert.ok(release.library.objects.includes(key))
  const [,a,b]=options.headers.Range.match(/^bytes=(\d+)-(\d+)$/)
  const len=Number(b)-Number(a)+1
  calls++
  if(broken)return new Response('Invalid content',{status:200})
  const fd=openSync(join(base,'objects',key),'r')
  const buf=new Uint8Array(len)
  try{assert.equal(readSync(fd,buf,0,len,Number(a)),len)}finally{closeSync(fd)}
  return new Response(buf,{status:206,headers:{'Content-Length':String(len)}})
}
assert.equal(remoteEntry({id:'unknown'}),null)
const controller=new AbortController()
broken=true
await assert.rejects(remoteGame(ids[0],controller.signal,()=>{}),/unavailable/)
broken=false
for(const [i,id] of ids.entries()){
  const entry=remoteEntry({id,title:'Test'})
  let completed=0
  const result=await remoteGame(id,controller.signal,(loaded,total)=>{completed=loaded/total})
  assert.equal(completed,1)
  assert.equal(entry.source,'r2')
  assert.equal(result.size??result.length,entry.bytes)
  if((i+1)%250===0)console.log('verified',i+1)
}
console.log(ids.length,'verified staged games,',calls,'range requests including invalid-response test')
