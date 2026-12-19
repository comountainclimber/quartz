// Visit public deep links, download game bytes through the real player, and
// observe the outer Quartz canvas, including any compatibility iframe.
const {chromium}=require('playwright')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const read=name=>JSON.parse(fs.readFileSync('production/'+name+'.json'))
const games=read('metadata'),base=read('preview-catalog'),files=read('library').files
const site=process.env.QUARTZ_URL||'https://quartz.test/'
const inventory=JSON.parse(fs.readFileSync('production-inventory.json'))
async function test(browser,title){
  const [system,name]=title.includes('::')?title.split('::'):[null,title]
  const matches=Object.keys(files).filter(k=>(games[k]?.title||base[k]?.title)===name&&
    (!system||(games[k]?.system||base[k]?.system)===system))
  assert.ok(matches.length<=1,'Ambiguous title. Supply SYSTEM::Title or a release ID for '+title)
  const id=files[title]?title:matches[0]
  assert.ok(id,'Missing '+title)
  // This test opens a fresh context for each title. Avoid downloading an
  // entire offline cache per cartridge. pocket.cjs covers worker installation.
  const page=await browser.newPage({serviceWorkers:'block'})
  page.setDefaultTimeout(files[id][0]==='chd'?600000:80000)
  const errors=[]
  const ranges=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()===206)ranges.push(r.url())})
  page.on('dialog',async d=>{errors.push(d.message());await d.accept()})
  try{
    if(!process.env.QUARTZ_URL)await page.route(site+'**',route=>{
      const path=new URL(route.request().url()).pathname.slice(1)||'index.html'
      return inventory[path]?route.fulfill({path:'dist/'+path}):route.abort()
    })
    await page.goto(site+'?game='+id,{waitUntil:'domcontentloaded'})
    await page.locator('dialog [data-play]').click()
    await page.waitForFunction(()=>window.quartzStats?.frames>30||document.querySelector('dialog[open] #dialog-title')?.textContent==='Could not start game')
    if(!await page.locator('#player').count())throw Error(await page.locator('dialog').innerText())
    const result=await page.evaluate(async()=>{
      const canvas=document.querySelector('#player canvas')
      const out=document.createElement('canvas')
      out.width=80;out.height=60
      const ctx=out.getContext('2d',{willReadFrequently:true})
      const seen=new Set()
      const start=performance.now()
      while(performance.now()-start<20000&&seen.size<3){
        const n=window.quartzStats.frames
        for(const [code,down] of [['ShiftLeft',n%100<20],['Enter',n%100>60]])
          window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
        await new Promise(r=>setTimeout(r,100))
        ctx.drawImage(canvas,0,0,80,60)
        const data=ctx.getImageData(0,0,80,60).data
        let sum=0
        for(let i=0;i<data.length;i+=4)sum+=data[i]+data[i+1]+data[i+2]
        if(sum>500)seen.add(sum)
      }
      const {renderer,frames,samples}=window.quartzStats
      return {renderer,frames,samples,changes:seen.size}
    })
    await page.locator('#player [data-act=pause]').click()
    await page.locator('#player [data-act=resume]').click()
    await page.locator('#player .p-top [data-act=exit]').click()
    await page.locator('#player').waitFor({state:'detached'})
    console.log(title,id.slice(0,8),ranges.length,JSON.stringify(result),errors)
    assert.ok(ranges.length&&result.changes>=2&&!errors.length)
  }finally{await page.close()}
}
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
  try{
    const titles=process.argv.slice(2)
    if(!titles.length)titles.push('ARCADE::Space Invaders','NES::Lawn Mower','SNES::Super Mario Kart','SNES::Top Gear 3000','SNES::Pilotwings','N64::Diddy Kong Racing')
    async function next(){
      while(titles.length){
        const title=titles.shift()
        try{await test(browser,title)}
        catch(e){console.error(title,String(e).slice(0,320));process.exitCode=1}
      }
    }
    await Promise.all([next(),next()])
  }finally{await browser.close()}
})()
