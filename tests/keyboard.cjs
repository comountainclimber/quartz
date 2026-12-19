// Verify the actual input reaching the WASM boundary using only the original Pulse cartridges.
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1240,height:840}})
  p.setDefaultTimeout(15000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto((process.env.QUARTZ_URL||'http://127.0.0.1:4173/')+'#library')
  await p.locator('#system').waitFor()
  await p.evaluate(async()=>{
   const {Console}=await import('./pkg/quartz.js')
   const step=Console.prototype.step
   window.lastBits=0
   Console.prototype.step=function(b){window.lastBits=b;return step.call(this,b)}
  })
  const press=async(key,bits)=>{
   await p.keyboard.down(key)
   await p.waitForFunction(mask=>window.lastBits===mask,bits)
   await p.keyboard.up(key)
   await p.waitForFunction(()=>window.lastBits===0)
  }
  for(const system of ['GB','GBC']){
   await p.locator('#system').selectOption(system)
   await p.locator('input[type=search]').fill('Pulse')
   await p.locator('article').filter({has:p.getByText(system==='GB'?'Pulse':'Pulse Color',{exact:true})}).locator('.tile').click()
   await p.locator('dialog [data-play]').click()
   await p.waitForFunction(s=>window.quartzStats?.system===s&&quartzStats.frames>12,system)
   const canvas=p.locator('#player canvas')
   const pixels=()=>canvas.evaluate(c=>c.toDataURL())
   assert.equal(await canvas.evaluate(c=>c.width+'x'+c.height),'160x144')
   const title=await pixels()
   await press('Space',1)
   await p.waitForTimeout(180)
   assert.notEqual(await pixels(),title,'Space should launch Pulse')
   for (const [key,bits] of [['ArrowRight',128],['ArrowLeft',64],['ArrowUp',16],['ArrowDown',32],['j',1],['k',2],['x',1],['z',2],['Enter',8],['Shift',4],['a',64]])await press(key,bits)
   await p.keyboard.down('d')
   await p.keyboard.down('j')
   await p.waitForFunction(()=>window.lastBits===129)
   await p.keyboard.up('j')
   await p.keyboard.up('d')
   await p.waitForFunction(()=>quartzStats.frames>90 && quartzStats.samples>0)
   console.log(system,await p.evaluate(()=>({fps:quartzStats.fps,samples:quartzStats.samples})))
   await p.keyboard.press('Escape')
   await p.locator('.p-jump select').selectOption('2')
   if(system==='GB')await p.screenshot({path:'.tools/keyboard-pause.png'})
   await p.locator('[data-act=resume]').click()
   await press('Space',2)
   await p.locator('.p-top [data-act=exit]').click()
   await canvas.waitFor({state:'detached'})
   await p.locator('.tile').filter({hasText:'Pulse'}).first().click()
   await p.locator('dialog [data-play]').click()
   await p.locator('#player output').filter({hasText:'Resumed'}).waitFor()
   await press('Space',2)
   await p.locator('.p-top [data-act=exit]').click()
   await canvas.waitFor({state:'detached'})
  }
  assert.deepEqual(errors,[])
  console.log('PASS: Space, movement, action keys, remap, auto-resume and per-game isolation')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
