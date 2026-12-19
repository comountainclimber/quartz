// Run against the public build with a clean profile. Stub the OS share sheet
// and clipboard so the test never sends a message or changes the user's clipboard.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const site=process.env.QUARTZ_URL||'http://127.0.0.1:4336/'
const classic='ddede0136a25cd28db5f690b5f9d54a1a8e39fbe0a40c54c4e89c65ce83a6c02'
const link=id=>site+'?game='+id
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true})
  const errors=[]
  async function page(mobile){
    const p=await browser.newPage({isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce',
      viewport:mobile?{width:375,height:812}:{width:1280,height:860}})
    p.setDefaultTimeout(22000)
    p.on('pageerror',e=>errors.push(e.message))
    await p.addInitScript(touch=>{
      Object.defineProperty(navigator,'share',{value:touch?async data=>{window.shared=data}:undefined})
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}})
    },mobile)
    return p
  }
  try{
    const desktop=await page(false)
    await desktop.goto(site+'?mark=01#library?q=GoldenEye&system=N64',{waitUntil:'domcontentloaded'})
    const tile=desktop.locator('article').filter({hasText:'GoldenEye'}).first().locator('.tile')
    const id=await tile.getAttribute('data-info')
    await tile.click()
    assert.equal(new URL(desktop.url()).searchParams.get('game'),id)
    await desktop.locator('[data-share]').click()
    assert.equal(await desktop.evaluate(()=>window.copied),link(id))
    const title=await desktop.locator('#dialog-title').innerText()
    console.log('Copied',title,link(id))
    await desktop.keyboard.press('Escape')
    await desktop.waitForURL(site+'?mark=01#library')
    await tile.waitFor()
    const phone=await page(true)
    await phone.goto(link(id),{waitUntil:'domcontentloaded'})
    assert.equal(await phone.locator('#dialog-title').innerText(),title)
    assert.equal(await phone.locator('dialog [data-play]').getAttribute('data-play'),id)
    await phone.locator('[data-share]').tap()
    assert.equal(await phone.evaluate(()=>window.shared.url),link(id))
    assert.ok(await phone.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth))
    const related=phone.locator('.related [data-info]').first()
    const next=await related.getAttribute('data-info')
    await related.tap()
    assert.equal(phone.url(),link(next))
    await phone.reload({waitUntil:'domcontentloaded'})
    assert.equal(await phone.locator('dialog [data-fav]').getAttribute('data-fav'),next)
    await phone.locator('dialog .x').tap()
    await phone.waitForURL(site)
    console.log('Mobile share, related game, reload and close passed')
    await phone.goto(link(classic),{waitUntil:'domcontentloaded'})
    assert.equal(await phone.locator('#dialog-title').innerText(),'Out Run')
    await phone.locator('[data-online]').waitFor()
    assert.equal(await phone.locator('dialog iframe').count(),0)
    await phone.locator('[data-share]').tap()
    assert.equal(await phone.evaluate(()=>window.shared.url),link(classic))
    console.log('Online Classic opened without starting the player')
    for(const bad of ['invalid','0'.repeat(64)]){
      await desktop.goto(link(bad),{waitUntil:'domcontentloaded'})
      await desktop.locator('#toast').filter({hasText:'game link is unavailable'}).waitFor()
      assert.equal(desktop.url(),site)
      assert.equal(await desktop.locator('dialog[open]').count(),0)
    }
    console.log('Malformed and unknown links returned to the library')
    // Use a metadata-only fixture in this disposable context. No ROM needed.
    await desktop.evaluate(()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('quartz-library',1)
      req.onsuccess=()=>{
        const db=req.result
        const tx=db.transaction('entries','readwrite')
        const id='a'.repeat(64)
        tx.objectStore('entries').put({id,source:'local',title:'Private fixture',filename:'fixture.nes',system:'NES'},id)
        tx.oncomplete=()=>{db.close();resolve()}
        tx.onabort=()=>reject(tx.error)
      }
      req.onerror=()=>reject(req.error)
    }))
    await desktop.goto(site+'?mark=01#library?q=Private+fixture',{waitUntil:'domcontentloaded'})
    await desktop.locator('article').filter({hasText:'Private fixture'}).first().locator('.tile').click()
    await desktop.locator('dialog[open] .game-detail').waitFor()
    assert.equal(await desktop.locator('[data-share]').count(),0)
    assert.equal(desktop.url(),site+'?mark=01#library')
    console.log('Private imports excluded from sharing')
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
