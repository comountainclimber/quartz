// Browser integration test using the user's staged CHDs as local R2 responses.
const {chromium}=require('playwright')
const fs=require('node:fs'),assert=require('node:assert/strict')
const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex')
const read=file=>JSON.parse(fs.readFileSync(file))
const dir='target/r2-ff7-v1/',site='https://quartz.test/'
const files=read('production-inventory.json')
const meta=read(dir+'metadata.json'),ids=read(dir+'playlist.json'),index=read(dir+'index.json')
const config=JSON.parse(fs.readFileSync('dist/public-media.js','utf8').replace(/^export default /,''))
const catalog=Buffer.from(JSON.stringify({...read('production/metadata.json'),...meta}))
config.metadata=hash(catalog)+'.json'
const offsets={}
config.library.discs??={}
for(const [number,id] of ids.entries()){
  const [ext,size,parts]=index.files[id]
  let offset=0
  const segments=parts.map(([i,start,length])=>{
    const key=index.objects[i]
    offsets[config.origin+'/'+key]=[number,offset,length]
    offset+=length
    return [config.library.objects.push(key)-1,start,length]
  })
  ;(number===0?config.library.files:config.library.discs)[id]=[ext,size,segments,true]
}
;(async()=>{
  const browser=await chromium.launch({channel:'chrome'})
  try{
    const page=await browser.newPage({serviceWorkers:'block'})
    page.setDefaultTimeout(65000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('dialog',async d=>{errors.push(d.message());await d.accept()})
    await page.route(site+'**',r=>{
      const name=new URL(r.request().url()).pathname.slice(1)||'index.html'
      if(name==='public-media.js')return r.fulfill({contentType:'text/javascript',body:'export default '+JSON.stringify(config)})
      if(name===config.metadata)return r.fulfill({contentType:'application/json',body:catalog})
      return files[name]?r.fulfill({path:'dist/'+name}):r.abort()
    })
    await page.addInitScript(map=>{
      const orig=window.fetch
      window.fetch=async(url,opts)=>{
        const segment=map[url]
        if(!segment)return orig(url,opts)
        const [i,start,len]=segment
        if(opts.headers.Range!=='bytes=0-'+(len-1))throw Error('Invalid range')
        const blob=document.querySelector('#fixtures').files[i].slice(start,start+len)
        return new Response(blob,{status:206,headers:{'Content-Length':String(len)}})
      }
    },offsets)
    await page.goto(site+'?game='+ids[0],{waitUntil:'domcontentloaded'})
    await page.evaluate(()=>{
      const files=document.createElement('input')
      Object.assign(files,{type:'file',multiple:true,hidden:true,id:'fixtures'})
      document.body.append(files)
    })
    await page.locator('#fixtures').setInputFiles([1,2,3].map(n=>dir+'disc'+n+'.chd'))
    const picker=page.locator('#game-disc')
    await picker.waitFor()
    assert.equal(await picker.locator('option').count(),3)
    assert.equal(await picker.inputValue(),'0')
    await page.locator('dialog [data-play]').click()
    await page.waitForFunction(()=>window.quartzStats?.frames>60)
    for(const disc of [2,3]){
      await page.locator('#player [data-act=pause]').click()
      await page.locator('#p-disc').selectOption(String(disc-1))
      await page.locator('[data-act=swap]').click()
      await page.waitForFunction(d=>quartzStats.disc===d&&!quartzStats.paused,disc)
      console.log('Swapped',disc,'at frame',await page.evaluate(()=>quartzStats.frames))
    }
    await page.locator('#player .p-top [data-act=exit]').click()
    await page.locator('#player').waitFor({state:'detached'})
    const bytes=await page.evaluate(id=>new Promise((resolve,reject)=>{
      const r=indexedDB.open('quartz-saves')
      r.onsuccess=()=>{
        const state=r.result.transaction('states').objectStore('states').get(id+':battery')
        state.onsuccess=()=>resolve(state.result?.length)
        state.onerror=reject
      }
    }),ids[0])
    assert.equal(bytes,131072)
    await page.goto(site+'?game='+ids[0],{waitUntil:'domcontentloaded'})
    assert.equal(await picker.inputValue(),'2')
    console.log('Memory card stored under Disc 1, Disc 3 remembered',errors)
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
