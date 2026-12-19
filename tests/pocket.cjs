// Smoke the full web build over localhost or production HTTPS with a fresh profile.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const site=process.env.QUARTZ_URL||'http://127.0.0.1:4320/'
const mode=process.argv[2]||'native'
;(async()=>{
  const context=await chromium.launchPersistentContext('',{channel:'chrome',headless:true,hasTouch:true,isMobile:true,
    viewport:{width:390,height:844},reducedMotion:'reduce',
    userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'})
  const p=context.pages()[0]
  const errors=[]
  const $=s=>p.locator(s)
  const snap=name=>p.screenshot({path:'target/'+mode+'-'+name+'.png'})
  const wait=ms=>p.waitForTimeout(ms)
  p.setDefaultTimeout(26000)
  p.on('pageerror',e=>{console.log('pageerror',e.message.slice(0,140));errors.push(e.message)})
  try{
    await p.goto(site,{waitUntil:'domcontentloaded'})
    await $('.spotlight h1').waitFor()
    await snap('home')
    if(mode==='native'){
      // Match every native input to exactly one live touch target.
      const systems=await p.evaluate(async()=>{
        const {consoles,bindings}=await import('./systems.js')
        const {touchDeck}=await import('./pocket.js')
        for(const system of Object.keys(consoles)){
          const actions=[[16,'Up'],[32,'Down'],[64,'Left'],[128,'Right'],
            ...bindings(system).filter(([bit])=>bit!==4||!['SMS','GG'].includes(system))]
          const deck=document.createElement('div')
          deck.innerHTML=touchDeck(system,actions)
          const actual=[...deck.querySelectorAll('button')].map(b=>Number(b.dataset.bit)).sort()
          if(actual.join()!==actions.map(([bit])=>bit).sort().join())throw Error('Invalid deck '+system)
        }
        return Object.keys(consoles)
      })
      console.log('Native control layouts',systems.join(', '))
      const cd=await context.newCDPSession(p)
      await p.waitForFunction(()=>navigator.serviceWorker?.controller)
      const report=await cd.send('Page.getInstallabilityErrors')
      assert.deepEqual(report.installabilityErrors,[])
      const manifest=await cd.send('Page.getAppManifest')
      assert.equal(JSON.parse(manifest.data).display,'standalone')
      console.log('Standalone manifest, worker and installation checks passed')
      await $('#install').waitFor()
      await $('#find').tap()
      const id=await p.evaluate(async()=>{
        const {default:release}=await import('./public-media.js')
        return Object.entries(release.library.files).find(([,g])=>g[0]==='nes')[0]
      })
      const card=$('.tile[data-info="'+id+'"]')
      console.log('Cloud game',await card.innerText())
      await card.tap()
      await $('dialog [data-play]').tap()
      await p.waitForFunction(()=>window.quartzStats?.frames>45)
      await snap('game')
      await p.setViewportSize({width:844,height:390})
      await snap('horizontal')
      await $('[data-act=pause]').tap()
      await $('[data-act=resume]').tap()
      await $('.p-top [data-act=exit]').tap()
      await $('#player').waitFor({state:'detached'})
      console.log('Cloud game, pause, resume and exit passed')
      await p.setViewportSize({width:390,height:844})
      await context.setOffline(true)
      await p.goto(site,{waitUntil:'domcontentloaded'})
      await $('nav a[href="#library"]').tap()
      await $('input[type=search]').fill('Orbit')
      await $('article').filter({hasText:'Orbit'}).filter({hasText:'Homebrew'}).first().locator('.tile').tap()
      await $('dialog [data-play]').tap()
      await p.waitForFunction(()=>window.quartzStats?.frames>35)
      await snap('offline')
      console.log('Offline Orbit',await p.evaluate(()=>quartzStats.frames))
    }else{
      await $('nav a[href="#classics"]').tap()
      await $('.classics .tile').first().waitFor()
      console.log(await $('#count').innerText())
      await $('.search input').fill('Out Run')
      await $('[data-classic=system]').selectOption('Arcade')
      await $('.tile').filter({hasText:'Out Run'}).first().tap()
      await $('dialog [data-online]').tap()
      await $('iframe').waitFor()
      assert.doesNotMatch(await $('iframe').getAttribute('sandbox'),/allow-same-origin/)
      await p.frameLocator('iframe').locator('#start').tap()
      await $('#player[data-state=running]').waitFor({timeout:55000})
      await wait(5600)
      const hold=async bit=>{
        const rect=await $('[data-bit="'+bit+'"]').boundingBox()
        await p.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2)
        await p.mouse.down();await wait(240);await p.mouse.up();await wait(320)
      }
      await hold(4);await hold(8)
      await wait(600)
      await snap('game')
      await $('.p-type').tap()
      await snap('keyboard')
      await $('.p-typing [data-act=keys]').tap()
      await $('[data-act=pause]').tap()
      await $('[data-map="1"]').selectOption('Space')
      await $('[data-act=back]').tap()
      await p.setViewportSize({width:844,height:390})
      await snap('horizontal')
      await $('.p-top [data-act=exit]').tap()
      assert.equal(await $('iframe').count(),0)
      console.log('Online controls, keyboard, mapping and exit passed')
    }
    assert.deepEqual(errors,[])
  }catch(e){await snap('failure');throw e}
  finally{await context.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
