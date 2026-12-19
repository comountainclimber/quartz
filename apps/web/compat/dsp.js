import createModule from './snes9x.js'

// Snes9x models the DSP in software. Reuse Quartz scheduling, input and audio.
export async function dspSession(rom){
  const m=await createModule({locateFile:file=>new URL(file,import.meta.url).href})
  if(!m._s9xwasm_setup(48000,0,2))throw Error('SNES initialization failed')
  m._s9xwasm_set_multitap(0)
  const ptr=m._malloc(rom.length)
  m.HEAPU8.set(rom,ptr)
  const loaded=m._s9xwasm_load_rom(ptr,rom.length)
  m._free(ptr)
  if(!loaded)throw Error('Could not read SNES cartridge')
  m._s9xwasm_reset()
  const audio=m._malloc(4096*4)
  let length=0
  const sram=()=>new Uint8Array(m.HEAPU8.buffer,m._s9xwasm_sram_ptr(),m._s9xwasm_sram_size())
  return {
    memory:{get buffer(){return m.HEAPU8.buffer}},
    system:()=>'SNES',hz:()=>m._s9xwasm_framerate_micro()/1e6,rate:()=>48000,
    width:()=>m._s9xwasm_frame_width()||256,height:()=>m._s9xwasm_frame_height()||224,
    video_ptr:()=>m._s9xwasm_frame_rgba(),audio_ptr:()=>audio,audio_len:()=>length,
    step(bits){
      // B Y Select Start Up Down Left Right A X L R
      const buttons=(bits&252)|((bits&2)>>1)|((bits&1024)>>9)|((bits&1)<<8)|(bits&512)|((bits&12288)>>2)
      m._s9xwasm_input(0,buttons)
      length=m._s9xwasm_exec()>>1
      if(length<0||length>4096)throw Error('Invalid audio sample count')
      const offset=m._s9xwasm_audio_ptr()>>1
      const mono=new Float32Array(m.HEAPU8.buffer,audio,length)
      for(let i=0;i<length;i++)mono[i]=(m.HEAP16[offset+i*2]+m.HEAP16[offset+i*2+1])/65536
    },
    states:()=>false,pause(){},reset:()=>m._s9xwasm_reset(),
    battery:()=>sram().slice(),
    set_battery(data){if(data.length===sram().length)sram().set(data)},
    free(){m._free(audio)}
  }
}
