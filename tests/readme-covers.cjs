// Check every README cover against the release index and exercise direct play.
// Intercept the PlayStation disc request so a test never downloads a full CD.
const {chromium}=require('playwright')
const {readFileSync}=require('node:fs')
const assert=require('node:assert/strict')
const site=process.env.QUARTZ_URL||'http://127.0.0.1:4173/'
const section=readFileSync('README.md','utf8').split('## Ten classics on ten systems')[1].split('## Controller gallery')[0]
const covers=[...section.matchAll(/<a href="https:\/\/quartz-pearl-three\.vercel\.app\/\?game=([a-f0-9]{64})&amp;play=1"><img [^>]*src="([^"]+)"/g)]
const release=require('../production/library.json')
const base=require('../production/preview-catalog.json')
const metadata=require('../production/metadata.json')
assert.equal(covers.length,10)
assert.equal(new Set(covers.map(m=>m[1])).size,10)
;(async()=>{
  const {artwork}=await import('../apps/web/art/posters.js')
  const browser=await chromium.launch({channel:'chrome'})
  try{
    const page=await browser.newPage({serviceWorkers:'block',reducedMotion:'reduce'})
    page.setDefaultTimeout(30000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>r.request().resourceType()==='image'?r.abort():r.continue())
    for(const [,id,src] of covers){
      const game={...base[id],...metadata[id]}
      assert.equal(src,artwork(game.imageSource))
      assert.ok(section.includes('?game='+id+')'))
      const [ext,,parts]=release.files[id]
      const object=release.objects[parts[0][0]]
      if(ext==='chd')await page.route('**/'+object,r=>r.abort())
      const request=page.waitForRequest(r=>r.url().endsWith('/'+object))
      await page.goto(site+'?game='+id+'&play=1',{waitUntil:'domcontentloaded'})
      const [,start,length]=parts[0]
      assert.equal((await request).headers().range,'bytes='+start+'-'+(start+length-1))
      assert.equal(page.url(),site)
      if(ext==='chd'){
        await page.getByRole('heading',{name:'Could not start game'}).waitFor()
        console.log(game.title,'verified first disc request and error recovery')
      }else{
        await page.waitForFunction(()=>window.quartzStats?.frames>10)
        assert.equal(await page.locator('#player .p-top strong').innerText(),game.title)
        assert.equal(await page.evaluate(()=>quartzStats.system),game.system)
        await page.locator('.p-top [data-act=exit]').click()
        await page.locator('#player').waitFor({state:'detached'})
        console.log(game.title,'ran and exited')
      }
    }
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
