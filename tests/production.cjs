const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const fs=require('node:fs')
const app=process.env.QUARTZ_URL||'https://quartz-app.invalid/'
;(async()=>{
  const browser=await chromium.launch({headless:true,channel:'chrome'})
  try{
    const p=await browser.newPage({viewport:{width:1280,height:860},reducedMotion:'reduce'})
    const errors=[]
    p.setDefaultTimeout(22000)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('request',r=>{if(r.method()!=='GET'||r.url().includes('/_local/'))errors.push(r.url())})
    if(!process.env.QUARTZ_URL){
      const files=JSON.parse(fs.readFileSync('production-inventory.json'))
      await p.route(app+'**',r=>{
        const key=new URL(r.request().url()).pathname.slice(1)||'index.html'
        return files[key]?r.fulfill({path:'dist/'+key}):r.abort()
      })
    }
    await p.goto(app,{waitUntil:'domcontentloaded'})
    const hero=p.locator('.spotlight')
    const title=()=>hero.locator('h1').innerText()
    const first=await title()
    const importButton=p.getByRole('button',{name:/import rom/i})
    assert.equal(await p.locator('header #import').count(),0)
    assert.equal(await importButton.count(),0)
    const titles=new Set()
    for(let i=0;i<16;i++){
      const current=await title()
      const dimensions=await hero.locator('.scene').evaluate(img=>[img.naturalWidth,img.naturalHeight,img.src?.includes('Named_Snaps')])
      assert.ok(dimensions[0]>80&&dimensions[1]>80&&dimensions[2],current+JSON.stringify(dimensions))
      titles.add(current)
      for(const width of [1280,375,768,320]){
        await p.setViewportSize({width,height:860})
        const fits=await hero.evaluate(h=>{
          const rect=s=>h.querySelector(s).getBoundingClientRect(),box=h.getBoundingClientRect()
          return rect('.metadata').top>=box.top&&rect('.buttons').top>=rect('p').bottom&&rect('.buttons').bottom<=box.bottom&&document.body.scrollWidth<=innerWidth
        })
        if(!fits)errors.push(current+' layout '+width)
      }
      await hero.locator('[data-step="1"]').click()
      await p.waitForFunction(old=>document.querySelector('.spotlight h1').textContent!==old,current)
    }
    assert.equal(await title(),first)
    assert.equal(titles.size,16)
    console.log('All 16 decoded screenshots, next and wraparound',errors.slice(0,4))
    await p.setViewportSize({width:1280,height:860})
    await hero.locator('[data-info]').click()
    assert.equal(await p.locator('#dialog-title').innerText(),first)
    await p.keyboard.press('Escape')
    await p.locator('article').filter({hasText:'Orbit'}).first().locator('.tile').click()
    await p.locator('dialog [data-play]').click()
    await p.waitForFunction(()=>window.quartzStats?.frames>20&&quartzStats.samples>0)
    console.log('Orbit frames and audio')
    await p.goto(app+'index.html#library?system=N64&q=GoldenEye',{waitUntil:'domcontentloaded'})
    await p.locator('article').filter({hasText:'GoldenEye'}).first().locator('.tile').click()
    const details=await p.locator('dialog').innerText()
    assert.match(details,/Take on missions/)
    assert.match(details,/Players\s+4/i)
    assert.equal(await p.locator('dialog [data-import-title]').count(),0)
    assert.equal(await importButton.count(),0)
    if(!await p.locator('dialog [data-play]').count())assert.match(details,/drop your own copy/i)
    await p.keyboard.press('Escape')
    await p.locator('nav a[href="#classics"]').click()
    await p.locator('.classics .tile').first().waitFor()
    console.log('GoldenEye metadata, no import buttons, Classics',await p.locator('#count').innerText())
    assert.ok(parseInt((await p.locator('#count').innerText()).replaceAll(',',''))>=18905)
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
