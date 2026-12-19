const {chromium}=require('playwright')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const path='target/r2-ff7-v1/'
const ids=Object.keys(JSON.parse(fs.readFileSync(path+'index.json')).files)
const inventory=JSON.parse(fs.readFileSync('production-inventory.json'))
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
 const page=await browser.newPage({serviceWorkers:'block'})
 page.on('pageerror',e=>console.error(String(e)))
 page.on('console',m=>console.log(m.text().slice(0,240)))
 await page.route('https://test.invalid/**',r=>{
   const k=new URL(r.request().url()).pathname.slice(1)
   if(!k)return r.fulfill({contentType:'text/html',body:'<input type=file multiple><div id="quartz"></div>'})
   if(inventory[k])return r.fulfill({path:'dist/'+k})
   return r.abort()
 })
 await page.goto('https://test.invalid/')
 await page.locator('input').setInputFiles([1,2,3].map(n=>path+'disc'+n+'.chd'))
 const result=await page.evaluate(async ids=>{
   const files=document.querySelector('input').files
   const {coreSession}=await import('./core-session.js')
   const bios=new Uint8Array(await (await fetch('/firmware/ps1.bin')).arrayBuffer())
   let session=await coreSession(files[0],ids[0],bios)
   const card=session.battery()
   console.log('Card',card.length,card[0],card[1])
   if(card.length!==131072||card[0]!==77||card[1]!==67)throw Error('Invalid formatted card')
   session.free()
   card[131000]=73
   session=await coreSession(files[0],ids[0],bios,card)
   if(session.battery()[131000]!==73)throw Error('Card reload failed')
   const seen=new Set()
   function sample(frame){
    let sum=0
    for(let i=0;i<frame.pixels.length;i+=68)sum+=frame.pixels[i]+frame.pixels[i+1]+frame.pixels[i+2]
    return sum
   }
   let audio=0,nonSilent=0
   // Skip credits with Circle, move up from Continue, then confirm New Game.
   for(let i=0;i<4600;i+=10){
     const input=i>=1800&&i<1830?2:i>=2300&&i<2320?16:i>=2400&&i<2430?2:0
     const frame=await session.stepAsync({input,keys:0,count:10})
     const sum=sample(frame)
     audio+=frame.pcm.length
     if(frame.pcm.some(s=>Math.abs(s)>.002))nonSilent++
     if(i>3000&&sum>1000)seen.add(sum)
     if(i%200===0)console.log('frames',i+10,'brightness',sum,'unique',seen.size,'pcm',nonSilent,frame.width,frame.height)
   }
   for(const n of [1,2,0]){
     session.pause(true)
     if(n===1){
       let rejected=false
       try{await session.swap(new Blob(['invalid']))}catch{rejected=true}
       if(!rejected)throw Error('Invalid disc accepted')
     }
     await session.swap(files[n])
     session.pause(false)
     const frame=await session.stepAsync({input:0,keys:0,count:24})
     if(session.battery()[131000]!==73)throw Error('Lost memory card')
     console.log('Switched to disc',n+1,frame.width,frame.height,sample(frame))
   }
   session.free()
   return {changes:seen.size,audio,nonSilent}
 },ids)
 console.log(result)
 assert.ok(result.changes>=50&&result.nonSilent>100)
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
