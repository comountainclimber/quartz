// Run after python3 homebrew/starter.py, against a local Quartz server.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const url=process.env.QUARTZ_URL||'http://127.0.0.1:4173/'
const title=process.argv[2]||'Rush'
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const p=await browser.newPage({serviceWorkers:'block'})
  const errors=[]
  p.on('pageerror',err=>errors.push(err.message))
  await p.goto(url,{waitUntil:'domcontentloaded'})
  await p.locator('section.originals').waitFor()
  for(const system of ['GB','GBC']){
   const name=title+'.'+system.toLowerCase()
   const bytes=fs.readFileSync(path.join('target','cartridges',name))
   await p.evaluate(({name,base64})=>{
    const dt=new DataTransfer()
    dt.items.add(new File([Uint8Array.from(atob(base64),ch=>ch.charCodeAt(0))],name))
    document.body.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}))
   },{name,base64:bytes.toString('base64')})
   await p.locator('#toast').filter({hasText:'Imported 1 game'}).waitFor()
   const id=require('node:crypto').createHash('sha256').update(bytes).digest('hex')
   const tile=p.locator('.tile[data-info="'+id+'"]')
   await tile.click({timeout:10000})
   assert.equal(await p.locator('dialog [data-share]').count(),0)
   await p.locator('dialog [data-play]').click()
   await p.waitForFunction(s=>window.quartzStats?.system===s&&quartzStats.frames>110,system)
   const frame=()=>p.locator('#player canvas').evaluate(c=>c.toDataURL())
   const start=await frame()
   await p.keyboard.press('Enter',{delay:100})
   const frameStart=await p.evaluate(()=>quartzStats.frames)
   await p.waitForFunction(n=>quartzStats.frames>n+88,frameStart)
   const running=await frame()
   assert.notEqual(start,running)
   await p.keyboard.press('ArrowLeft',{delay:70})
   await p.waitForTimeout(200)
   assert.notEqual(running,await frame())
   assert(await p.evaluate(()=>quartzStats.samples>0))
   if(process.env.QUARTZ_SHOTS)await p.locator('#player canvas').screenshot({path:process.env.QUARTZ_SHOTS+'/starter-'+system+'.png'})
   await p.locator('.p-top [data-act=exit]').click()
   await p.locator('#player').waitFor({state:'detached'})
   console.log(name,'import, launch, changing video and audio output passed')
  }
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
