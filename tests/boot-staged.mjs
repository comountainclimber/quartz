// Verify all local release candidates with the production WASM, before upload.
// Usage: node tests/boot-staged.mjs target/r2-library-v1 target/r2-small-v1
import fs from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {controllerProfile} from '../dist/systems.js'
import {initSync,Console,open_disc} from '../dist/pkg/quartz.js'
const {memory}=initSync({module:fs.readFileSync('dist/pkg/quartz_bg.wasm')})
const bios=sys=>fs.readFileSync('dist/firmware/'+sys.toLowerCase()+'.bin')
const json=path=>JSON.parse(fs.readFileSync(path))
const metadata=json('production/metadata.json')
const digest=data=>createHash('sha256').update(data).digest('hex')
const report=[]
const formats=process.env.FORMATS?.split(',')
const extra=Number(process.env.EXTEND_STATIC||0)
for(const dir of process.argv.slice(2)){
  const {objects,files}=json(join(dir,'index.json'))
  const fd=objects.map(name=>fs.openSync(join(dir,'objects',name),'r'))
  for(const [id,[ext,size,parts]] of Object.entries(files)){
    if(formats&&!formats.includes(ext))continue
    const {device,firmware}=controllerProfile({id,...metadata[id]})
    const item={id,ext,device,firmware}
    report.push(item)
    if(firmware){console.log('Firmware required',id.slice(0,8),firmware);continue}
    let core
    try{
      const bytes=Buffer.concat(parts.map(([index,start,len])=>{
        const chunk=Buffer.alloc(len)
        if(fs.readSync(fd[index],chunk,0,len,start)!==len)throw Error('Short read')
        return ext==='chd'?chunk:gunzipSync(chunk)
      }))
      if(bytes.length!==size||digest(bytes)!==id)throw Error('Content mismatch')
      if(ext==='chd'){
        globalThis.quartzDiscRead=(start,len)=>new Uint8Array(bytes.subarray(start,start+len))
        core=open_disc(size,false,bios('ps1'),id)
      }else core=new Console(bytes,device==='paddle'?'a26-paddle':ext,ext==='gba'?bios('gba'):undefined)
      item.system=core.system()
      const frames=Number(process.env.FRAMES||3)
      item.frames=0
      item.samples=0
      const outputs=new Set()
      // Give long boot sequences a chance to reach the first visible change.
      for(let i=0;i<frames || (i<extra&&outputs.size<2);i++){
        // Start doubles as Pause on Master System. Leave it released at boot.
        const start=i===10||i>200&&i<210
        core.step(start && item.system!=='SMS'?8:i>360&&i<370?1:0)
        item.frames++
        item.samples+=core.audio_len()
        if(i%10===0)outputs.add(digest(new Uint8Array(memory.buffer,core.video_ptr(),core.width()*core.height()*4)))
      }
      item.images=outputs.size
      if(outputs.size<2 && frames>10){
        item.colors=new Set(new Uint32Array(memory.buffer,core.video_ptr(),core.width()*core.height())).size
        console.log('Static image',id.slice(0,8),item.system,item.frames,'frames',item.colors,'colors')
      }
    }catch(e){
      item.error=String(e)
      console.error(id.slice(0,8),ext,item.error)
      if(e instanceof WebAssembly.RuntimeError)throw e
    }finally{core?.free();delete globalThis.quartzDiscRead}
    if(report.length%100===0)console.log('Checked',report.length)
  }
  fd.forEach(n=>fs.closeSync(n))
}
const out=formats?'target/boot-report-'+formats.join('-')+'.json':'target/boot-report.json'
fs.writeFileSync(out,JSON.stringify(report))
const failures=report.filter(r=>r.error).length,requires=report.filter(r=>r.firmware).length
console.log(report.length,'total,',report.length-failures-requires,'started,',requires,'need firmware,',failures,'failures')
if(failures)process.exitCode=1
