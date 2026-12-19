// Run after python3 scripts/production.py. Set QUARTZ_URL for the public site.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright')
const url=process.env.QUARTZ_URL||'https://quartz.test/'
const games=Object.entries(require('../production/metadata.json')).filter(([,r])=>r.homebrew)
const ids=new Set(games.map(([id])=>id))
const shots=process.env.QUARTZ_SHOTS
;(async()=>{
  assert.equal(ids.size,317)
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
    const shelf=p.locator('main section').filter({has:p.locator('h2',{hasText:/^Homebrew$/})})
    await shelf.first().waitFor()
    console.log('Homepage loaded')
    const titles=await p.locator('main section h2').allTextContents()
    const start=titles.indexOf('Classics')
    assert.deepEqual(titles.slice(start,start+3),['Classics','Quartz Originals','Homebrew'])
    assert.equal(await shelf.locator('.tile').count(),6)
    for(const width of [1440,390,320]){
      await p.setViewportSize({width,height:850})
      await shelf.scrollIntoViewIfNeeded()
      await shelf.locator('img.cover:visible').evaluateAll(images=>Promise.all(images.map(i=>i.decode())))
      assert(await shelf.evaluate(s=>s.scrollWidth<=s.clientWidth&&document.body.scrollWidth<=innerWidth),'overflow '+width)
      if(shots)await shelf.screenshot({path:shots+'/homebrew-'+width+'.png'})
    }
    await shelf.locator('a[href="#homebrew"]').click()
    const all=p.locator('.results .tile')
    await all.first().waitFor()
    const rendered=await all.evaluateAll(a=>a.map(e=>e.dataset.info))
    assert.equal(rendered.length,ids.size)
    assert(rendered.every(id=>ids.has(id))&&new Set(rendered).size===ids.size)
    await p.reload({waitUntil:'domcontentloaded'})
    await all.first().waitFor()
    assert.equal(await all.count(),games.length)
    console.log('Shelf order, mobile layout, deep link and all',ids.size,'IDs passed')
    if(!process.env.QUARTZ_URL){
      for(const [,g] of games){
        assert.ok(g.developer&&g.description&&g.history&&g.historySource&&g.artCredit,g.title)
        assert.ok(g.capture?.frame>0||g.archiveScreen?.startsWith('https://'),g.title)
      }
      await p.evaluate(async paths=>{
        while(paths.length)await Promise.all(paths.splice(0,10).map(async path=>{
          const img=new Image()
          img.src=path
          await img.decode()
          if(!img.naturalWidth)throw Error(path)
        }))
      },games.flatMap(([,g])=>[g.imageSource,g.screenSource]))
      console.log('Decoded all covers and screens')
    }
    await p.setViewportSize({width:1280,height:880})
    const search=p.locator('.search input')
    await search.fill('zzzzzzzz')
    await p.locator('.results .empty button').click()
    assert.equal(await all.count(),games.length)
    await p.locator('[data-field=system]').selectOption('GB')
    assert.equal(await all.count(),games.filter(([,g])=>g.system==='GB').length)
    await search.fill('Tangram')
    assert.equal(await all.count(),2)
    await all.filter({hasText:'Tobu Tobu Girl Deluxe'}).click()
    const modal=p.locator('dialog[open]')
    assert.match(await modal.innerText(),/Tobu Tobu Girl Deluxe/)
    await modal.locator('.history').waitFor()
    await modal.locator('img.game-screen').evaluate(e=>e.decode())
    if(shots)await modal.screenshot({path:shots+'/homebrew-detail.png'})
    await modal.locator('[data-play]').click()
    await p.waitForFunction(()=>window.quartzStats?.frames>30)
    await p.locator('#player .p-top [data-act=exit]').click()
    await p.locator('#player').waitFor({state:'detached'})
    assert.equal(new URL(p.url()).hash,'#homebrew')
    assert.deepEqual(errors,[])
    console.log('Developer search, system filter, game history, launch and exit passed')
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
