// Each runtime has its own FS, WebGL canvas, events and audio context. Discard
// the entire realm on exit, even when initialization fails halfway through.
export async function retroSession(rom,arcade,battery){
  if(arcade&&!/^[a-z0-9_]{1,24}$/.test(arcade))throw Error('Unknown arcade set')
  const frame=document.createElement('iframe')
  frame.setAttribute('aria-hidden','true')
  frame.tabIndex=-1
  frame.style.cssText='position:fixed;inset:0;width:1px;height:1px;pointer-events:none;opacity:0'
  frame.src=new URL(arcade?'arcade.html':'n64.html',import.meta.url)
  let mod,display,paused=false,volume=.65
  const sources=()=>mod?.AL?.currentCtx?.sources||[]
  function free(){
    display=null
    mod?.pauseMainLoop()
    const contexts=new Set()
    sources().forEach(s=>contexts.add(s.gain.context))
    for(const ctx of contexts)ctx.close().catch(()=>{})
    frame.remove()
  }
  function syncAudio(){
    sources().forEach(({gain})=>{
      const level=paused?0:volume
      if(gain.gain.value!==level)gain.gain.value=level
      if(level&&gain.context.state==='suspended'&&navigator.userActivation.isActive)
        gain.context.resume().catch(()=>{})
    })
  }
  try{
    await new Promise((resolve,reject)=>{
      frame.onload=resolve
      frame.onerror=()=>reject(Error('Could not load compatibility player'))
      document.body.append(frame)
    })
    const win=frame.contentWindow,canvas=win.document.querySelector('canvas')
    if(!win.EJS_Runtime)throw Error('Compatibility runtime unavailable')
    mod=await win.EJS_Runtime({
      noInitialRun:true,canvas,parent:win.document.body,callbacks:{},getSavExt:()=>'.srm',
      postMainLoop(){if(display&&!paused){syncAudio();display(canvas)}}
    })
    const fs=mod.FS
    const write=(path,data)=>{
      fs.mkdirTree(path.slice(0,path.lastIndexOf('/'))||'/')
      fs.writeFile(path,typeof data==='string'?data:new win.Uint8Array(data))
    }
    const path=arcade?'/'+arcade+'.zip':'/game.z64'
    write(path,rom)
    fs.mkdirTree('/data/saves')
    const save='/data/saves/Mupen64Plus-Next/game.srm'
    if(!arcade&&battery)write(save,battery)
    write('/home/web_user/.config/retroarch/retroarch.cfg',[
      'video_vsync = true','video_smooth = false','audio_latency = 80',
      'savefile_directory = "/data/saves"','input_overlay_enable = false',''
    ].join('\n'))
    mod.callbacks.setupCoreSettingFile=file=>write(file,'')
    mod.callMain([path])
    mod.resumeMainLoop()
    const previous=new Int32Array(24*4)
    function set(port,index,value){
      if(previous[port*24+index]===value)return
      mod._simulate_input(port,index,value)
      previous[port*24+index]=value
    }
    const buttons=arcade?[0,1,2,3,4,5,6,7,null,9,8,null,10,11]:[0,1,12,3,4,5,6,7,20,21,23,22,10,11]
    function apply(port,bits,stick,x,y){
      buttons.forEach((index,i)=>{
        if(index!==null)set(port,index,bits&(1<<i)?(index>=16?32767:1):0)
      })
      if(arcade)return
      const horizontal=stick&64?-1:stick&128?1:x
      const vertical=stick&16?-1:stick&32?1:y
      ;[horizontal,-horizontal,vertical,-vertical].forEach((v,i)=>set(port,i+16,v>.15?Math.round(32767*Math.min(1,v)):0))
    }
    return {
      system:()=>arcade?'ARCADE':'N64',states:()=>false,hz:()=>60,rate:()=>48000,
      width:()=>canvas.width,height:()=>canvas.height,
      attach(callback){display=callback},
      input(bits,stick,x=0,y=0,pads){
        apply(0,bits,stick,x,y)
        pads?.forEach((p,i)=>{if(i<3)apply(i+1,p.b,p.s,p.x,p.y)})
      },
      volume(level){volume=level;syncAudio()},
      pause(value){
        if(paused===value)return
        paused=value
        if(paused)mod.pauseMainLoop()
        else mod.resumeMainLoop()
        syncAudio()
      },
      battery(){
        if(!arcade){
          mod._cmd_savefiles()
          if(fs.analyzePath(save).exists)return new Uint8Array(fs.readFile(save))
        }
        return new Uint8Array()
      },
      reset(){mod._system_restart()},free
    }
  }catch(e){free();throw e}
}
