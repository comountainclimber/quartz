// Compare the public bytes with the exact staged release, without credentials.
const assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const {readFileSync}=require('node:fs')
const [url,manifest]=process.argv.slice(2)
const inventory=JSON.parse(readFileSync(manifest,'utf8'))
const queue=Object.entries(inventory)
async function check(){
  while(queue.length){
    const [file,hash]=queue.pop()
    const res=await fetch(new URL(file==='index.html'?'/':file,url),{signal:AbortSignal.timeout(45000)})
    assert.equal(res.status,200,file)
    if(file.endsWith('.wasm'))assert.match(res.headers.get('content-type'),/application\/wasm/)
    const bytes=await res.arrayBuffer()
    assert.equal(createHash('sha256').update(Buffer.from(bytes)).digest('hex'),hash,file)
  }
}
;(async()=>{
  await Promise.all(Array.from({length:4},check))
  for(const file of ['_local/catalog','_local/classics','private/','quartz.zip']){
    assert.equal((await fetch(new URL(file,url))).status,404,file)
  }
  console.log(url,Object.keys(inventory).length,'live files matched, private routes absent')
})().catch(e=>{console.error(e);process.exitCode=1})
