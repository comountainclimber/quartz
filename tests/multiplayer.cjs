// Two browsers share one game: the host creates a room from the pause menu,
// the guest joins through the invite link, sees the stream and holds player 2.
// Signalling runs through the real api/room.js handler on an in-memory store.
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const fs=require('node:fs')
const app='https://quartz-app.invalid/'
// Both peers live in one headless browser: let ICE use the loopback interface.
// Behind a VPN that owns the default route (Cloudflare WARP) Chrome offers only
// the tunnel address and cannot reach itself; run the test in the Playwright
// Docker image then (see docs/MULTIPLAYER.md, Testing).
const LOOPBACK=['--allow-loopback-in-peer-connection','--disable-features=WebRtcHideLocalIpsWithMdns']
;(async()=>{
  const {createHandler,memoryStore}=await import('../api/room.js')
  const api=createHandler(memoryStore())
  const files=JSON.parse(fs.readFileSync('production-inventory.json'))
  // Google Chrome when it is installed (the production test uses it too); otherwise
  // Playwright's own Chromium, which is what CI and the Docker image provide.
  const browser=await chromium.launch({headless:true,channel:'chrome',args:LOOPBACK}).catch(()=>chromium.launch({headless:true,args:LOOPBACK}))
  const errors=[],signalling=new Set()
  async function open(name){
    const context=await browser.newContext({viewport:{width:1280,height:860},reducedMotion:'reduce'})
    const p=await context.newPage()
    p.setDefaultTimeout(30000)
    p.on('console',msg=>{
      if(msg.text()==='Quartz '+(name==='host'?'room':'join')+' signalling mailbox')signalling.add(name)
    })
    p.on('pageerror',e=>errors.push(name+': '+e.message))
    await p.route(app+'**',async r=>{
      const url=new URL(r.request().url())
      if(url.pathname==='/api/room'){
        const method=r.request().method()
        const request=new Request(url.href,{method,body:method==='POST'?r.request().postData():undefined,headers:{'Content-Type':'application/json'}})
        const response=await (method==='POST'?api.POST(request):api.GET(request))
        return r.fulfill({status:response.status,contentType:'application/json',body:await response.text()})
      }
      const key=url.pathname.slice(1)||'index.html'
      return files[key]?r.fulfill({path:'dist/'+key}):r.abort()
    })
    return p
  }
  try{
    const host=await open('host')
    await host.goto(app+'index.html#library?system=NES&q=Orbit',{waitUntil:'domcontentloaded'})
    await host.locator('article').filter({hasText:'Orbit'}).filter({hasText:'Homebrew'}).first().locator('.tile').click()
    const friends=host.locator('dialog [data-friends]')
    assert.equal(await friends.count(),1,'game page offers Play with friends')
    await friends.click()
    const code=await host.locator('#player .p-code').filter({hasText:/^[A-HJ-NP-Z2-9]{6}$/}).innerText()
    const link=await host.locator('#player .p-link').inputValue()
    assert.ok(link.includes('room='+code)&&link.includes('game='),link)
    assert.match(await host.locator('#player .p-room-status').innerText(),/waiting for friends/i)
    assert.equal(await host.locator('#player .p-friends [data-player="host"] select').inputValue(),'1')
    console.log('Room',code,'created from the game page')

    const guest=await open('guest')
    await guest.goto(link.replace(/^https:\/\/[^/]+\//,app),{waitUntil:'domcontentloaded'})
    assert.match(await guest.locator('#dialog-title').innerText(),/Join Orbit/)
    await guest.fill('#guest-name','Guest')
    await guest.click('#join-room')
    await guest.locator('#player[data-guest]').waitFor()
    // The guest lands straight in the game; its menu holds the roster.
    await guest.keyboard.press('Escape')
    await guest.locator('#player .p-players li').filter({hasText:'Guest'}).waitFor()
    assert.match(await guest.locator('#player .p-players').textContent(),/Host.*Player 1.*Guest.*Player 2/s)
    assert.match(await guest.locator('#player .p-room-status').textContent(),/You hold Player 2/)
    await guest.keyboard.press('Escape')
    await guest.locator('#player .p-menu[hidden]').waitFor({state:'attached'})
    const row=host.locator('#player .p-friends [data-player]').filter({hasText:'Guest'})
    await row.waitFor()
    assert.equal(await row.locator('select').inputValue(),'2')
    assert.match(await host.locator('#player .p-room-status').innerText(),/1 friend connected/)
    assert.deepEqual(signalling,new Set(['host','guest']))
    console.log('Both sides list Host as player 1 and Guest as player 2')

    // Leave the room page and resume so the canvas streams frames again.
    await host.keyboard.press('Escape')
    await host.locator('#player .p-main:not([hidden])').waitFor()
    await host.keyboard.press('Escape')
    await host.waitForFunction(()=>window.quartzStats?.paused===false&&quartzStats.players===2)
    await guest.waitForFunction(()=>{
      const v=document.querySelector('#player video')
      return v&&v.videoWidth>0&&v.getVideoPlaybackQuality().totalVideoFrames>5
    })
    const size=await guest.evaluate(()=>{const v=document.querySelector('#player video');return [v.videoWidth,v.videoHeight,document.querySelector('#player .p-boot').hidden]})
    assert.deepEqual(size,[256,240,true])
    console.log('Guest decodes the host picture at',size.slice(0,2).join('x'))

    await guest.keyboard.down('KeyJ')
    await host.waitForFunction(()=>window.quartzStats?.ports?.[1]===1)
    assert.match(await guest.locator('#player .p-pressed').innerText(),/A/)
    await guest.keyboard.up('KeyJ')
    await host.waitForFunction(()=>window.quartzStats?.ports?.[1]===0)
    assert.equal(await host.evaluate(()=>quartzStats.ports[0]),0,'host keeps its own controller')
    console.log('Guest A button reached controller port 2 on the host')

    await host.keyboard.press('Escape')
    await host.locator('#player [data-act=friends]').click()
    await row.locator('select').selectOption('1')
    await host.waitForFunction(()=>window.quartzStats?.paused===true)
    assert.equal(await host.locator('#player .p-friends [data-player="host"] select').inputValue(),'')
    await guest.waitForFunction(()=>document.querySelector('#player .p-room-status').textContent.includes('Player 1'))
    await row.locator('select').selectOption('2')
    await host.locator('#player .p-friends [data-player="host"] select').selectOption('1')
    console.log('Host reassigned controller slots')

    await row.locator('[data-kick]').click()
    await guest.locator('#player').waitFor({state:'detached'})
    assert.match(await guest.locator('#toast').innerText(),/removed you/)
    await host.locator('#player .p-friends [data-player]').filter({hasText:'Guest'}).waitFor({state:'detached'})
    console.log('Kicked guest returned to the library')

    await host.locator('#player [data-act=close-room]').click()
    assert.equal(await host.locator('#player .p-room-live').isVisible(),false)
    await host.locator('#player .p-friends [data-act=back]').click()
    await host.locator('#player .p-main [data-act=exit]').click()
    await host.locator('#player').waitFor({state:'detached'})
    assert.deepEqual(errors,[])
    console.log('Room closed, host exited cleanly')
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
