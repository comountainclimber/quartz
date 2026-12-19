// One isolated WASM heap per slow core. A Blob remains on the host. Cache a
// single 256 KiB read window so adjacent sectors don't each enter FileReader.
import init,{Console,inspect_disc,open_disc} from './pkg/quartz.js'
let machine,memory,enhanced=false
function mount(file){
  const reader=new FileReaderSync()
  let start=0,cache=new Uint8Array()
  globalThis.quartzDiscRead=(offset,len)=>{
    if(offset<start||offset+len>start+cache.length){
      cache=new Uint8Array(reader.readAsArrayBuffer(file.slice(offset,offset+Math.max(262144,len))))
      start=offset
    }
    return cache.subarray(offset-start,offset-start+len)
  }
}
self.onmessage=async ({data})=>{
  try{
    if(data.rom){
      memory=(await init()).memory
      const {rom,bios,id}=data
      if(rom instanceof Blob){
        mount(rom)
        const iso=rom.name?.toLowerCase().endsWith('.iso')||data.iso
        if(data.inspect){
          const [system,hash]=inspect_disc(rom.size,!!iso).split(' ')
          self.postMessage({system,id:hash})
          return
        }
        machine=open_disc(rom.size,!!iso,bios||new Uint8Array(),id)
      }else machine=new Console(rom,'n64')
      if(data.battery?.length)machine.set_battery(data.battery)
      self.postMessage({system:machine.system(),hz:machine.hz(),rate:machine.rate(),battery:machine.battery()})
      return
    }
    if(data.swap){
      const old=globalThis.quartzDiscRead
      try{
        mount(data.swap)
        machine.swap_disc(data.swap.size)
        self.postMessage({swapped:true})
      }catch(error){
        globalThis.quartzDiscRead=old
        self.postMessage({swapError:String(error)})
      }
      return
    }
    if(data.reset){machine.reset();enhanced=false;return}
    if(!!(data.enhanced||data.packed)!==enhanced){
      enhanced=!!(data.enhanced||data.packed)
      machine.enhanced_video(enhanced)
    }
    const start=performance.now()
    for(const [i,p] of (data.pads||[]).entries())machine.set_pad(i+1,p.b,p.x,p.y,p.s)
    machine.set_stick(data.x,data.y,data.keys)
    const samples=[]
    for(let i=0;i<(data.count||1);i++){
      machine.step(data.input)
      samples.push(new Float32Array(memory.buffer,machine.audio_ptr(),machine.audio_len()).slice())
    }
    const completed=performance.now()
    const raw=data.packed?machine.packed_video():null
    const layout=raw?.length?raw.slice(2):null
    const ptr=layout?raw[0]:machine.video_ptr()
    const width=layout?layout[0]:machine.width(),height=layout?layout[1]:machine.height()
    const pixels=new Uint8ClampedArray(memory.buffer,ptr,layout?raw[1]:width*height*4).slice()
    const pcm=samples.length===1?samples[0]:new Float32Array(samples.reduce((n,s)=>n+s.length,0))
    if(samples.length>1){
      let offset=0
      for(const part of samples){pcm.set(part,offset);offset+=part.length}
    }
    self.postMessage({width,height,pixels,layout,pcm,stepMs:completed-start,hz:machine.hz(),battery:machine.take_battery_dirty()?machine.battery():undefined,ms:performance.now()-start,bytes:memory.buffer.byteLength},
      [pixels.buffer,pcm.buffer])
  }catch(error){self.postMessage({error:String(error)})}
}
