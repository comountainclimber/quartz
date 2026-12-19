// Run after building dist. Accept verified local pack directories as arguments.
// With --sample, capture candidates for review instead of reproducing the selected frames.
import {readFileSync,writeFileSync,openSync,closeSync,readSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {createRequire} from 'node:module'
import {controllerProfile} from '../dist/systems.js'
import {initSync,Console,open_disc} from '../dist/pkg/quartz.js'
const {createCanvas,ImageData}=createRequire(import.meta.url)('@napi-rs/canvas')
const {memory}=initSync({module:readFileSync('dist/pkg/quartz_bg.wasm')})
const bios=sys=>readFileSync('dist/firmware/'+sys.toLowerCase()+'.bin')
const read=file=>JSON.parse(readFileSync(file))
const meta=read('production/metadata.json')
const sample=process.argv.includes('--sample')
const selection=process.env.QUARTZ_IDS?read(process.env.QUARTZ_IDS):Object.keys(meta).filter(k=>meta[k].homebrew&&(sample||meta[k].capture))
const dest='target/hb/frames'
mkdirSync(dest,{recursive:true})
const jobs=new Set(selection.filter((_,i)=>i%Number(process.env.SHARDS||1)===Number(process.env.SHARD||0)))
function input(system,frame,profile){
  const cycle=frame%245
  const start=system==='SMS'?1:system==='A26'?4:system==='PS1'?2:8
  if(profile===5){
    const phase=frame%133
    if(frame<3000&&phase<8)return [8,1,1,8,1,2][Math.floor(frame/133)%6]
    return frame>2000&&phase>80?128:0
  }
  if(profile===4){
    if(frame<25)return 0
    const phase=frame%208
    if(phase<12&&frame<1710)return frame%416<20?8:system==='SMS'?1:system==='PS1'?2:1
    if(frame<300)return 0
    return (frame%95<18?1:frame%337<21?2:0)|(frame>1650&&phase>130?128:0)
  }
  if(profile===1)return frame>500&&frame<509?start:0
  if(profile===2)return 0
  if(profile===3){
    if([295,590,910,1280,1660,2150].some(t=>frame>=t&&frame<t+6))return frame<600?start:1
    return 0
  }
  if(cycle>=94&&cycle<102&&frame<870)return frame<150||frame>520?start:1
  if(frame<235)return 0
  const face=frame%63<13?1:frame%110<17?2:0
  const direction=frame%280<54?128:frame%280>220?16:0
  return direction|face
}
for(const dir of process.argv.slice(2).filter(x=>x!=='--sample')){
  const pack=read(join(dir,'index.json'))
  for(const [id,[ext,size,parts]] of Object.entries(pack.files)){
    if(!jobs.has(id))continue
    const bytes=Buffer.concat(parts.map(([index,start,len])=>{
      const f=openSync(join(dir,'objects',pack.objects[index]),'r')
      const part=Buffer.alloc(len)
      try{if(readSync(f,part,0,len,start)!==len)throw Error('Truncated pack')}finally{closeSync(f)}
      return ext==='chd'?part:gunzipSync(part)
    }))
    if(bytes.length!==size||createHash('sha256').update(bytes).digest('hex')!==id)throw Error(id)
    let core
    try{
      if(ext==='chd'){
        globalThis.quartzDiscRead=(start,len)=>new Uint8Array(bytes.subarray(start,start+len))
        core=open_disc(size,false,bios('ps1'),id)
      }else core=new Console(bytes,controllerProfile({id,...meta[id]}).device==='paddle'?'a26-paddle':ext,ext==='gba'?bios('gba'):undefined)
      const sys=core.system()
      const {frame,profile=0}=meta[id].capture||{}
      const plan=sample?{frames:(process.env.FRAMES||'175,310,470,640,820,1090').split(',').map(Number),profile:Number(process.env.PROFILE||0)}:{frames:[frame],profile}
      if(!plan.frames.every(x=>Number.isInteger(x)&&x>0))throw Error('No selected frame for '+id)
      for(let i=1;i<=Math.max(...plan.frames);i++){
        core.step(input(sys,i,plan.profile))
        if(!plan.frames.includes(i))continue
        const w=core.width(),h=core.height()
        const ptr=core.video_ptr()
        const pixels=new Uint8ClampedArray(memory.buffer,ptr,w*h*4).slice()
        // Match the player's opaque canvas. Genesis uses alpha for priority.
        for(let p=3;p<pixels.length;p+=4)pixels[p]=255
        const canvas=createCanvas(w,h)
        canvas.getContext('2d').putImageData(new ImageData(pixels,w,h),0,0)
        const filename=sample?id+'-'+plan.profile+'-'+i:id
        writeFileSync(join(dest,filename+'.png'),canvas.toBuffer('image/png'))
      }
      console.log(id.slice(0,10),sys)
      jobs.delete(id)
    }catch(e){console.error(id,String(e));if(e instanceof WebAssembly.RuntimeError){core=null;throw e}}
    finally{core?.free();delete globalThis.quartzDiscRead}
  }
}
if(jobs.size)throw Error(jobs.size+' captures missing')
