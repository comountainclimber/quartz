// Test the player on staged game bytes. No ROMs or captures leave this process.
const {chromium}=require('playwright')
const fs=require('node:fs'),z=require('node:zlib'),path=require('node:path')
const read=p=>JSON.parse(fs.readFileSync(p))
const root='target/r2-library-v1/',data=read(root+'index.json')
const metadata=read('production/metadata.json')
const app='https://quartz.test/'
const files=read('production-inventory.json')
const targets=process.argv.slice(2)
const games=['SNES','N64'].flatMap(system=>read('private/'+system+'-media.json'))
const blank=new Set(read('target/long-startup.json').filter(g=>g.images===1&&g.system==='N64').map(g=>g.id))
if(process.env.QUARTZ_BATCH){
  for(const [id,g] of Object.entries(read(process.env.QUARTZ_BATCH)))games.push({...g,id,staged:true})
}
async function check(browser,g){
  const {id,title,system,arcade}=g
  let bytes
  if(g.staged)bytes=fs.readFileSync(path.join(path.dirname(process.env.QUARTZ_BATCH),'inputs',id+'.'+g.ext))
  else{
    const [[i,off,n]]=data.files[id][2]
    const file=fs.openSync(root+'objects/'+data.objects[i],'r')
    const packed=Buffer.alloc(n);fs.readSync(file,packed,0,n,off);fs.closeSync(file)
    bytes=z.gunzipSync(packed)
  }
  const page=await browser.newPage()
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('dialog',async dialog=>{errors.push(dialog.message());await dialog.accept()})
  page.on('pageerror',e=>errors.push(e.message.slice(0,150)))
  page.on('console',e=>{if(process.env.DEBUG_LOG&&/error|fail|abort/i.test(e.text()))console.log(e.text().slice(0,160))})
  try{
    await page.route('**/*',r=>{
      const k=new URL(r.request().url()).pathname.slice(1)
      if(!k)return r.fulfill({contentType:'text/html',body:'<!doctype html><link rel="stylesheet" href="/player.css"><div id="quartz"></div>'})
      if(k==='rom')return r.fulfill({body:bytes})
      return files[k]?r.fulfill({path:'dist/'+k}):r.abort()
    })
    await page.goto(app)
    await page.evaluate(async opts=>{
      const {play}=await import('./player.js')
      const bios=opts.system==='GBA'?new Uint8Array(await (await fetch('/firmware/gba.bin')).arrayBuffer()):undefined
      await play({...opts,bios,bytes:new Uint8Array(await (await fetch('/rom')).arrayBuffer()),onExit(){}})
    },{id,title,system,arcade})
    const result=await page.evaluate(async duration=>{
      const copy=document.createElement('canvas');copy.width=80;copy.height=60
      const ctx=copy.getContext('2d',{willReadFrequently:true}),samples=new Set()
      const canvas=document.querySelector('#player canvas')
      const start=performance.now()
      let first,visible=0
      const press=(code,on)=>window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code}))
      while(performance.now()-start<duration){
        await new Promise(r=>setTimeout(r,90))
        const {frames}=quartzStats
        press('ShiftLeft',frames%120<20)
        press('Enter',frames%120>50&&frames%120<70)
        press('KeyJ',frames%120>90)
        ctx.drawImage(canvas,0,0,80,60)
        const pix=ctx.getImageData(0,0,80,60).data
        let sum=0
        for(let i=0;i<pix.length;i+=4)sum+=pix[i]+pix[i+1]+pix[i+2]
        if(sum>500){first??=frames;visible++;samples.add(sum)}
        if(frames>120&&samples.size>=6)break
      }
      const {frames,samples:pcm,renderer}=quartzStats
      return {frames,first,visible,changes:samples.size,pcm,renderer}
    },Number(process.env.TEST_MS||24000))
    await page.evaluate(()=>document.querySelector('[data-act=pause]').click())
    await page.waitForFunction(()=>quartzStats.paused)
    await page.evaluate(()=>document.querySelector('[data-act=resume]').click())
    await page.waitForFunction(n=>quartzStats.frames>n,result.frames)
    await page.evaluate(()=>document.querySelector('[data-act=exit]').click())
    await page.waitForFunction(()=>!document.querySelector('#player,iframe'))
    console.log(JSON.stringify({id,title,...result,errors}))
    if(errors.length||result.changes<2||result.frames<60)process.exitCode=1
  }catch(e){console.log(JSON.stringify({id,title,errors,failed:String(e).slice(0,320)}));process.exitCode=1}
  finally{await page.close()}
}
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
  try{
    const queue=games.filter(g=>targets.length?targets.includes(g.title):process.env.QUARTZ_BATCH?g.staged:blank.has(g.id)||metadata[g.id]?.firmware)
    if(!queue.length)throw Error('No cartridges selected')
    await Promise.all(Array.from({length:Number(process.env.JOBS||1)},async()=>{while(queue.length)await check(browser,queue.shift())}))
  }finally{await browser.close()}
})()
