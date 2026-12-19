// By default model both origins offline. QUARTZ_URL checks the actual release
// in an isolated browser with only manifest-listed GETs allowed.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const app=new URL(process.env.QUARTZ_URL||'https://quartz-app.invalid').origin
async function smoke(browser,dir){
  const read=name=>JSON.parse(readFileSync(join(dir,name),'utf8'))
  const inventory=read('inventory.json'), {origin,objects}=read('objects.json')
  const p=await browser.newPage()
  p.setDefaultTimeout(12000)
  const errors=[],requests=[]
  let corrupt=false
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),key=url.pathname.slice(1)||'index.html'
    if(req.method()==='GET'&&!url.search){
      if(url.origin===app && Object.hasOwn(inventory,key))
        return process.env.QUARTZ_URL?route.continue():route.fulfill({path:join(dir,'vercel',key)})
      if(url.origin===origin && Object.values(objects).includes(key)){
        requests.push(key)
        if(req.headers().referer||req.headers().cookie)errors.push('unexpected client metadata')
        if(process.env.QUARTZ_URL&&!corrupt)return route.continue()
        const body=corrupt?Buffer.from('broken'):readFileSync(join(dir,'quartz-retro-public',key))
        return route.fulfill({body,headers:{'access-control-allow-origin':'*'}})
      }
    }
    errors.push(req.method()+' '+url.href)
    return route.abort()
  })
  await p.goto(app+'/')
  await p.locator('#play-game').waitFor()
  assert.equal(await p.locator('header #import').count(),0)
  assert.equal(await p.getByRole('button',{name:/import rom/i}).count(),0)
  assert.deepEqual(requests.slice().sort(),Object.values(objects).sort())
  await p.locator('#play-game').click()
  await p.waitForFunction(()=>window.quartzStats?.system==='NES' && quartzStats.frames>10)
  await p.keyboard.press('j')
  await p.waitForFunction(()=>quartzStats.frames>30 && quartzStats.samples>0)
  console.log(dir,'Orbit ran with audio samples')
  if(objects['catalog.json']){
    await p.goto(app+'/index.html#library')
    await p.locator('#system').selectOption('N64')
    await p.locator('input[type=search]').fill('GoldenEye')
    await p.locator('article').filter({hasText:/GoldenEye/i}).first().locator('.tile').click()
    await p.locator('dialog .unavailable').waitFor()
    assert.equal(await p.locator('dialog [data-import-title]').count(),0)
    assert.equal(await p.getByRole('button',{name:/import rom/i}).count(),0)
    console.log('Catalog search and details passed without import buttons')
  }
  corrupt=true
  const failure=await p.evaluate(async()=>{
    const media=await import('./collection.js')
    return media.demo('Orbit.nes').then(()=>'',e=>e.message)
  })
  assert.match(failure,/checksum failed/)
  assert.deepEqual(errors,[])
  console.log('Only allowlisted GETs, corrupt object rejected')
  await p.close()
}
;(async()=>{
  const dirs=process.argv.slice(2)
  assert.ok(dirs.length,'Pass at least one split release directory')
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{for(const dir of dirs)await smoke(browser,dir)}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
