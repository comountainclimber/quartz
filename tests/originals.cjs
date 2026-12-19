// Run after scripts/production.py. Set QUARTZ_URL to test a deployed build.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright')
const url=process.env.QUARTZ_URL||'https://quartz.test/'
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const p=await browser.newPage({reducedMotion:'reduce',serviceWorkers:'block'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  if(!process.env.QUARTZ_URL){
   const files=JSON.parse(fs.readFileSync('production-inventory.json'))
   await p.route(url+'**',r=>{
    const file=new URL(r.request().url()).pathname.slice(1)||'index.html'
    return files[file]?r.fulfill({path:'dist/'+file}):r.abort()
   })
  }
  await p.goto(url,{waitUntil:'domcontentloaded'})
  const section=p.locator('section.originals')
  await section.waitFor()
  assert.deepEqual(await section.locator('h3').allTextContents(),['Orbit','Pulse','Pulse Color'])
  const decode=locator=>locator.evaluateAll(images=>Promise.all(images.map(i=>i.decode())))
  await decode(section.locator('img'))
  for(const width of [1440,1081,820,721,390,320]){
   await p.setViewportSize({width,height:860})
   assert(await section.evaluate(s=>s.scrollWidth<=s.clientWidth&&Array.from(s.querySelectorAll('article')).every(a=>a.scrollWidth<=a.clientWidth)))
   if(process.env.QUARTZ_SHOTS)await section.screenshot({path:process.env.QUARTZ_SHOTS+'/originals-'+width+'.png'})
  }
  for(const [index,system] of ['NES','GB','GBC'].entries()){
   const card=section.locator('article').nth(index)
   await card.locator('.jacket').click()
   const dialog=p.locator('dialog[open]')
   assert.equal(await dialog.locator('#dialog-title').innerText(),await card.locator('h3').innerText())
   assert.match(await dialog.innerText(),/Quartz Originals/)
   assert.match(await dialog.innerText(),/History/)
   const images=dialog.locator('.detail img')
   assert.equal(await images.count(),2)
   await decode(images)
   assert.equal(await images.first().getAttribute('src'),await card.locator('img').getAttribute('src'))
   assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth))
   if(process.env.QUARTZ_SHOTS)await dialog.screenshot({path:process.env.QUARTZ_SHOTS+'/details-'+system+'.png'})
   await p.keyboard.press('Escape')
   await card.locator('[data-play]').click()
   await p.waitForFunction(s=>window.quartzStats?.system===s&&quartzStats.frames>100,system)
   await p.keyboard.press('Enter',{delay:100})
   await p.waitForFunction(()=>quartzStats.frames>140&&quartzStats.samples>0)
   await p.locator('#player .p-top [data-act=exit]').click()
   await p.locator('#player').waitFor({state:'detached'})
   console.log(system,'details, cover, screenshot and launch passed')
  }
  await p.goto(url+'#library?tags=Quartz%20Originals')
  const covers=p.locator('.results img[src*="art/originals/"]')
  await covers.first().waitFor()
  assert.equal(await covers.count(),3)
  await decode(covers)
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
