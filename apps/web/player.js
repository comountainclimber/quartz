import { pocketIcon, bezel, touchDeck, wireDeck, shell } from './pocket.js'
import { controllerView } from './controller-view.js'
import { controls, assignable, keyLabel, padLabel } from './player-input.js'
import { rewindBuffer } from './player-history.js'
import { configurePad, consumePad, pollPad } from './gamepad.js'
import { dspGames, mupenGames, bindings, consoles, spaceButton } from './systems.js'
import { friendsSection, bindFriends, ports as controllerPorts } from './friends.js'
import init, { Console } from './pkg/quartz.js'
export const ready = init()
export async function validate(bytes,hint,bios) {
  await ready
  try { const machine=new Console(bytes,hint,bios);const system=machine.system();machine.free();return system } catch(e) { throw new Error(String(e)) }
}

let storage
function access(key, data) {
  storage ??= new Promise((resolve,reject)=>{
    const req=indexedDB.open('quartz-saves',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('states')
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>resolve(req.result)
  })
  return storage.then(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction('states',data?'readwrite':'readonly'), store=tx.objectStore('states')
    const req=data?store.put(data,key):store.get(key)
    tx.oncomplete=()=>resolve(req.result)
    tx.onabort=()=>reject(tx.error)
  }))
}

export async function screenshot(id) {
  const blob=await access(id+':preview').catch(()=>null)
  return blob instanceof Blob ? blob : null
}
function capture(canvas) {
  return new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
}

let active=false
export async function play({bytes,arcade,multiDisc,title,id,system,bios,iso,invite,shareable,onExit}) {
  if(active) throw new Error('A cartridge is already running.')
  active=true
  const retro=system==='N64'&&mupenGames.has(id)||system==='ARCADE'
  const dsp=system==='SNES'&&dspGames.has(id)
  const saveId=id+(retro?':retro':dsp?':dsp':'')
  const threaded=retro||['N64','DC','PS1'].includes(system), analog=system==='N64'||system==='DC'
  const supportsGpu=!retro&&(system==='N64'||system==='PS1')
  let buffered=0,carry=0,queuedN64=null
  const loadStart=performance.now()
  let audio, gain, machine, memory, auto, battery, offline=false
  let swapping=false,cardWrite=Promise.resolve()
  function saveCard(bytes){
    // All discs use the same game ID. Keep the newest write last.
    cardWrite=cardWrite.then(()=>access(saveId+':battery',bytes)).catch(()=>{
      if(!closing)message('Memory card could not be saved in this browser.')
    })
  }
  const slots=[]
  const names=['slot','slot2','slot3']
  try {
    const Context=window.AudioContext || window.webkitAudioContext
    audio=new Context({latencyHint:'interactive'})
    gain=audio.createGain()
    gain.gain.value=.65
    gain.connect(audio.destination)
    audio.resume().catch(()=>{})
  } catch {audio=null}
  try {
    const [module,rom,saves]=await Promise.all([ready,bytes,
      Promise.all(['auto','battery',...names].map(s=>access(saveId+':'+s))).catch(()=>{offline=true;return []})])
    memory=module.memory
    if(retro){
      if(system==='ARCADE'&&!arcade)throw Error('Missing arcade set')
      machine=await (await import('./compat/retro.js')).retroSession(rom,arcade,saves[1])
    }else if(dsp){
      machine=await (await import('./compat/dsp.js')).dspSession(rom)
      memory=machine.memory
    }else machine=threaded ? await (await import('./core-session.js')).coreSession(rom,id,bios,saves[1],iso,saveCard) : new Console(rom,system,bios)
    system=machine.system()
    ;[auto,battery]=saves
    for(const item of saves.slice(2))slots.push(item instanceof Uint8Array ? {state:item} : item)
    if(battery&&!threaded) machine.set_battery(battery)
    if(auto && machine.states()) machine.restore(auto)
  } catch(e) {
    if(machine && auto){auto=null;offline=true}
    else {active=false;machine?.free();audio?.close();throw new Error(String(e))}
  }
  const mapping=bindings(system).filter(([bit])=>bit!==4||!['SMS','GG'].includes(system))
  const [spaceBit,spaceName]=spaceButton(system,id)
  const directions=[[16,'Up'],[64,'Left'],[32,'Down'],[128,'Right']]
  const actions=[...directions,...mapping]
  const inputMask=actions.reduce((mask,[bit])=>mask|bit,0)
  const config=controls(system,actions)
  consumePad()
  let keys={...config.keys(),Space:spaceBit}
  const states=machine.states()
  let slot=0,editing=null,rewindEnabled=states,fast=false,rewinding=false,previousBack=0
  const previews=new Map()
  const stats=window.quartzStats={system,frames:0,presented:0,loadMs:performance.now()-loadStart,fps:0,emulationMs:0,renderMs:0,
    samples:0,underruns:0,dropped:0,audioQueueMs:0,wasmBytes:memory.buffer.byteLength,paused:false}
  const history=rewindBuffer(machine,stats)
  const panel=document.createElement('section')
  panel.id='player'
  shell(panel)
  panel.innerHTML=`
    <div class="p-top"><button data-act="exit" aria-label="Library">${pocketIcon('exit')}<span>‹ &nbsp; Library</span></button><strong></strong><small class="p-console-id">${system}</small>
    <div><button data-act="mute" aria-label="Mute sound">${pocketIcon('mute')}<span>Sound on</span></button><button data-act="full" aria-label="Fullscreen">${pocketIcon('full')}<span>Fullscreen</span></button></div></div>
    ${system==='N64'?`<svg aria-hidden="true" width="0" height="0" style="position:absolute">
      <defs><filter id="quartz-n64-tone" color-interpolation-filters="sRGB" x="0%" y="0%" width="100%" height="100%">
        <feComponentTransfer>
          <feFuncR type="gamma" amplitude="1" exponent="0.78" offset="0"/>
          <feFuncG type="gamma" amplitude="1" exponent="0.78" offset="0"/>
          <feFuncB type="gamma" amplitude="1" exponent="0.78" offset="0"/>
        </feComponentTransfer>
      </filter></defs>
    </svg>`:''}
    <div class="p-housing"><div class="p-screen"><canvas aria-label="${consoles[system]} gameplay"></canvas>
      <div class="p-menu" hidden><section role="dialog" aria-label="Paused" class="p-main" aria-modal="true">
        <small><img src="./brand/monolith.svg" width="24" height="24" alt=""> QUARTZ &nbsp; / &nbsp; ${consoles[system]}</small><h2>Paused</h2>
        <button data-act="resume">Resume</button>
        <button data-act="reset">Restart game</button>
        ${multiDisc?'<label class="p-pref">Game disc<select id="p-disc" aria-label="Game disc"></select></label><button data-act="swap">Change disc</button>':''}
        <div class="p-slots" role="group" aria-label="Save slots">
          ${names.map((_,i)=>'<button data-slot="'+i+'" aria-pressed="false"><img alt="" hidden><b>Slot '+(i+1)+'</b><time>Empty</time></button>').join('')}
        </div>
        <button data-act="save">Save slot</button><button data-act="restore">Load slot</button>
        <button data-act="export">Export state</button><button data-act="import">Import state</button>
        <input type="file" accept=".quartz" hidden>
        <label class="p-jump">Space key
          <select aria-label="Space key for this game">${mapping.filter(([k])=>k!==4&&k!==8).map(([bit,name])=>'<option value="'+bit+'" '+(bit===spaceBit?'selected':'')+'>Button '+name+'</option>').join('')}</select>
        </label>
        <button data-act="controls">Controls</button><button data-act="friends">Play with friends</button>
        <button data-act="rewind">Rewind 1s</button>
        <label class="p-pref">Display<select id="p-filter">${supportsGpu?'<option value="enhanced">Enhanced 3D</option>':''}<option value="sharp">Sharp pixels</option><option value="smooth">Smooth</option><option value="scan">Scanlines</option></select></label>
        <label class="p-pref">Speed<select id="p-speed"><option value="1">1× Normal</option><option value="2">2× Muted</option></select></label>
        <button data-act="exit">Save &amp; exit</button>
      </section>
      <section role="dialog" aria-label="Controls" class="p-controls" aria-modal="true" hidden>
        <small>${consoles[system]}</small><h2>Controls</h2>
        <p>Select a control, then press its new key or gamepad button. Settings apply to this system. Click both sticks together or press Guide to pause.</p>
        <div class="p-grid"><b>Action</b><b>Keyboard</b><b>Gamepad</b>
        ${actions.map(([bit,name])=>'<span>'+name+'</span><button data-kind="key" data-index="'+Math.log2(bit)+'"></button><button data-kind="pad" data-index="'+Math.log2(bit)+'"></button>').join('')}
        </div>
        <p>${analog?'WASD moves the stick. Arrows use the D-pad.':threaded?'Use arrows or WASD to move.':'Hold F for 2× speed.'}${states?' Hold R to rewind.':''} Space follows this game’s shortcut. Esc cancels an assignment.</p>
        <button data-act="defaults">Reset controls</button>
        <button data-act="back">Done</button>
      </section>${friendsSection(system)}</div>
    </div>
    ${bezel}</div>
    <div class="p-bottom">
      <div class="p-bindings"><div class="p-caption">${consoles[system]}</div>
      <span id="pad-hints" hidden></span><span id="key-hints"><span id="p-hints"></span> &nbsp; · &nbsp; Space &nbsp; <b id="space-key">${spaceName}</b>${threaded?'':' &nbsp; · &nbsp; F &nbsp; 2×'}${states?' &nbsp; · &nbsp; R &nbsp; Rewind':''}</span>
      </div>
      <div class="p-pad"></div>
      <div class="p-readout"><div><div class="p-caption">Pressed</div><div class="p-pressed"></div></div>
        <button data-act="pause" aria-label="Pause"><span>Pause &nbsp; Esc</span></button>
      </div>
    </div>
    ${touchDeck(system,actions)}
    <div class="p-boot" hidden role="status"></div>
    <div class="p-speed" hidden></div><output hidden></output>`
  const $=s=>panel.querySelector(s)
  const showInput=controllerView(panel,system,actions)
  showInput()
  let canvas=$('canvas'),ctx,gpu,friends=null
  const fallback=reason=>{
    if(reason)console.warn('Quartz GPU fallback',reason)
    gpu?.close()
    gpu=null
    // A canvas cannot change context type after configuration.
    const replacement=canvas.cloneNode(false)
    canvas.replaceWith(replacement)
    canvas=replacement
    friends?.attachVideo(canvas)
    ctx=canvas.getContext('2d',{alpha:false})
    stats.renderer=panel.dataset.renderer='canvas'
    if(stats.frames)resize()
  }
  if(supportsGpu&&navigator.gpu){
    try{gpu=await (await import('./video-gpu.js')).createDisplay(canvas,fallback)}
    catch(e){fallback(e.message)}
  }
  if(gpu){
    stats.renderer=panel.dataset.renderer='webgpu'
    stats.adapter=gpu.adapter
  }else if(!ctx){
    stats.renderer=panel.dataset.renderer='canvas'
    ctx=canvas.getContext('2d',{alpha:false})
  }
  const menu=$('.p-menu'),out=$('output'), file=$('input'), root=document.querySelector('#quartz')
  const prior=document.activeElement
  root.inert=true
  document.body.classList.add('playing')
  document.body.append(panel)
  $('strong').textContent=title
  const options=$('.p-controls'),main=$('.p-main'),badge=$('.p-speed')
  if(multiDisc){
    const select=$('#p-disc')
    for(let i=0;i<multiDisc.count;i++)select.add(new Option('Disc '+(i+1),String(i)))
    select.selectedIndex=multiDisc.current
    stats.disc=multiDisc.current+1
    $('strong').textContent=title+' · Disc '+stats.disc
  }
  const speed=$('#p-speed'),filter=$('#p-filter')
  const filterKey=supportsGpu?'quartz.filter.'+system:'quartz.filter'
  try{
    const saved=localStorage.getItem(filterKey)
    if([...filter.options].some(option=>option.value===saved))filter.value=saved
  }catch{}
  if(system==='PS1'&&!gpu&&filter.value==='enhanced')filter.value='sharp'
  panel.dataset.filter=filter.value
  if(!states){
    $('.p-slots').hidden=true
    $('[data-act=rewind]').hidden=true
    for(const key of ['save','restore','import','export'])$('[data-act='+key+']').hidden=true
    $('.p-menu [data-act=exit]').textContent='Exit to library'
    if(threaded)speed.closest('label').hidden=true
  }
  function selectSlot(index){
    slot=index
    panel.querySelectorAll('[data-slot]').forEach((el,i)=>{
      const item=slots[i],img=el.querySelector('img')
      el.setAttribute('aria-pressed',String(slot===i))
      el.querySelector('time').textContent=item?.at?new Date(item.at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):item?'Saved':'Empty'
      if(item?.preview&&!previews.has(i)){
        previews.set(i,URL.createObjectURL(item.preview))
        img.src=previews.get(i);img.hidden=false
      }else if(!item?.preview)img.hidden=true
    })
    $('[data-act=restore]').disabled=!slots[slot]
  }
  let padOnline=false
  function refreshControls(){
    configurePad(config.pad,inputMask,system==='N64')
    const label=([bit,name])=>padLabel(config.pad[Math.log2(bit)])+' → '+name
    $('#pad-hints').textContent=['Gamepad',...mapping.slice(0,2).map(label),'L3 + R3 to pause'].join('   ·   ')

    keys={...config.keys(),Space:keys.Space}
    for(const button of options.querySelectorAll('[data-kind]')){
      const {kind,index}=button.dataset
      const action=actions.find(([bit])=>bit===2**Number(index))[1]
      const label=kind==='key'?keyLabel(config.key[index]):padLabel(config.pad[index])
      button.textContent=editing===button?(kind==='key'?'Press key…':'Press pad…'):label
      button.setAttribute('aria-label',action+' '+(kind==='key'?'keyboard':'gamepad')+', '+button.textContent)
      button.setAttribute('aria-pressed',String(editing===button))
    }
    const primary=([bit,name])=>{
      const code=config.key[Math.log2(bit)]
      const alt=({1:'KeyX',2:'KeyZ',256:'KeyC'})[bit]
      const second=alt&&alt!==code&&keys[alt]===bit?'/'+keyLabel(alt):''
      return keyLabel(code)+second+' '+name
    }
    const arrows=directions.every(([bit])=>config.key[Math.log2(bit)].startsWith('Arrow')&&keys[config.key[Math.log2(bit)]]===bit)
    const aliases=keys.KeyW===16&&keys.KeyA===64&&keys.KeyS===32&&keys.KeyD===128
    const move=arrows?'Move ↑ ← ↓ →'+(aliases?' / WASD':''):directions.map(primary).join(' · ')
    $('#p-hints').textContent=analog?'WASD stick · Arrows D-pad · '+mapping.slice(0,4).map(primary).join(' · '):[move,...mapping.map(primary)].join(' · ')
  }
  function changeBinding(value){
    const {kind,index}=editing.dataset
    editing=null
    try{config.assign(kind,Number(index),value)}catch{message('Controls will last for this session.')}
    refreshControls()
  }
  function controlsPage(show){
    editing=null;refreshControls()
    options.hidden=!show;main.hidden=show;menu.scrollTop=0
    if(show)options.querySelector('button').focus()
    else $('[data-act=controls]').focus()
  }
  function friendsPage(show){
    editing=null;refreshControls()
    options.hidden=true;friends.section.hidden=!show;main.hidden=show;menu.scrollTop=0
    if(show)friends.focus()
    else $('[data-act=friends]').focus()
  }
  refreshControls()
  function resize(){
    canvas.width=gpu?1280:machine.width();canvas.height=gpu?960:machine.height()
    const aspect=['A26','SNES','PCE','GENESIS','SMS','N64','PS1','DC'].includes(system)?4/3:canvas.width/canvas.height
    canvas.style.aspectRatio=String(aspect)
    canvas.style.objectFit='fill'
    canvas.style.width='min(100cqw,'+aspect*100+'cqh)'
    image=null
  }
  let period=1000/machine.hz()
  const rate=machine.rate(), pending=new Set(), held=new Set(), touches=new Map()
  let stream,previousAudioTime,secondsPerSample=1/rate
  if(supportsGpu&&audio?.audioWorklet){
    try{
      const n64=system==='N64'
      const processor=n64?'quartz-n64':'quartz-stream'
      await audio.audioWorklet.addModule(new URL(n64?'./n64-audio.js':'./audio-stream.js',import.meta.url))
      stream=new AudioWorkletNode(audio,processor,{numberOfInputs:0,numberOfOutputs:1,
        outputChannelCount:[1],processorOptions:{rate}})
      stream.port.onmessage=({data})=>{if(!stats.paused)Object.assign(stats,data)}
      stream.onprocessorerror=()=>{stream?.disconnect();stream=null;stats.audioEngine='scheduled';delete stats.audioProcessor}
      stream.connect(gain)
      stats.audioEngine='worklet'
      stats.audioProcessor=processor
    }catch(e){stream=null;console.warn('Quartz scheduled audio fallback',e.message)}
  }
  let next=0, raf, last, debt=0, windowStart=performance.now(),frames=0, cpu=0,draw=0, image, timer, closing=false
  resize()
  const events=new AbortController()
  function listen(el,event,fn){el.addEventListener(event,fn,{signal:events.signal})}
  function message(text){out.textContent=text;out.hidden=false;clearTimeout(timer);timer=setTimeout(()=>out.hidden=true,3800)}
  friends=bindFriends({panel,listen,message,game:{id,title,shareable},system,slots:controllerPorts(system,retro||dsp),audio,gain,stats})
  friends.attachVideo(canvas)
  const neutral={b:0,s:0,x:0,y:0}
  function applyPads(pads){
    if(!pads||!machine.set_pad)return
    pads.forEach((p,i)=>machine.set_pad(i+1,p.b,p.x,p.y,p.s))
  }
  function sound(pcm){
    if(!audio || !gain.gain.value || audio.state!=='running')return
    const len=pcm?.length??machine.audio_len()
    if(!len)return
    const now=audio.currentTime
    if(stream&&pcm){
      if(previousAudioTime!==undefined){
        const elapsed=now-previousAudioTime
        if(elapsed>0){
          const measured=Math.min(12/rate,elapsed/len)
          secondsPerSample+=(measured-secondsPerSample)*.22
        }
      }
      previousAudioTime=now
      // Real-time games use the buffer level for clock drift. A long frame
      // can consume several display intervals on the low-level N64 core.
      const speed=Math.min(1,1/(rate*secondsPerSample))
      stats.audioSpeed=speed
      stats.samples+=len
      stream.port.postMessage({pcm,speed},[pcm.buffer])
      return
    }
    if(next && next<now)stats.underruns++
    if(next<now+.005)next=now+(system==='PS1'?0.065:0.045)
    if(next>now+.125)return
    const buffer=audio.createBuffer(1,len,rate)
    buffer.copyToChannel(pcm??new Float32Array(memory.buffer,machine.audio_ptr(),len),0)
    const node=audio.createBufferSource()
    node.buffer=buffer;node.connect(gain)
    pending.add(node);node.onended=()=>pending.delete(node)
    node.start(next);next+=len/rate;stats.samples+=len;stats.audioQueueMs=(next-now)*1000
  }
  function flush(){
    stream?.port.postMessage({flush:true})
    previousAudioTime=undefined;secondsPerSample=1/rate
    for(const node of pending)node.stop();pending.clear();next=0;stats.audioQueueMs=0}
  let playingSince=performance.now(),playtime=0
  function pause(value){
    if(value!==stats.paused){
      if(value)playtime+=performance.now()-playingSince
      else playingSince=performance.now()
    }
    for(const el of panel.querySelectorAll('.p-top,.p-bottom,.p-touch,.p-trim'))el.inert=value
    stats.paused=value;machine.pause(value);menu.hidden=!value
    showInput()
    $('[data-act=pause] span').textContent=value?'Resume   Esc':'Pause   Esc'
    $('[data-act=pause]').setAttribute('aria-label',value?'Resume':'Pause')
    editing=null;options.hidden=true;main.hidden=false;friends.section.hidden=true
    friends.paused(value)
    badge.hidden=true;fast=false;rewinding=false;stats.fastForward=false
    if(value){
      selectSlot(slot)
      $('[data-act=rewind]').disabled=!rewindEnabled||!stats.rewindSteps
      menu.scrollTop=0;$('[data-act=resume]').focus()
    }
    else {consumePad();document.activeElement?.blur();audio?.resume().catch(()=>{})}
    buffered=carry=0;queuedN64=null;held.clear();touches.clear();flush();last=undefined;debt=0
    windowStart=performance.now();frames=cpu=draw=0
  }
  function paint(){
    if(machine.width()!==canvas.width||machine.height()!==canvas.height)resize()
    period=1000/machine.hz()
    const {width,height}=canvas
    const ptr=machine.video_ptr()
    if(!image || image.data.buffer!==memory.buffer || image.data.byteOffset!==ptr)
      image=new ImageData(new Uint8ClampedArray(memory.buffer,ptr,width*height*4),width,height)
    ctx.putImageData(image,0,0)
  }
  const boot=$('.p-boot')
  let bootStarted=performance.now()
  function bootProgress(){
    boot.hidden=false
    boot.textContent='Starting experimental '+consoles[system]+' core…'
    bootStarted=performance.now()
  }
  if(threaded)bootProgress()
  if(retro){
    stats.renderer=arcade?'MAME 2003 Plus':'Mupen64Plus-Next'
    machine.attach(source=>{
      if(closing||stats.paused)return
      if(source.width!==canvas.width||source.height!==canvas.height)resize()
      ctx.drawImage(source,0,0)
      boot.hidden=true
      stats.frames++;stats.presented++;frames++
      counters(performance.now(),memory.buffer.byteLength)
    })
  }
  if(dsp)stats.renderer='Snes9x'
  function submitFrame(request){
    const {count}=request
    request.packed=!!gpu&&system==='N64'&&filter.value==='enhanced'
    request.enhanced=system==='PS1'&&filter.value==='enhanced'
    machine.stepAsync(request).then(frame=>{
      if(!frame||closing||stats.paused)return
      if(!boot.hidden && frame.pixels.some((v,i)=>frame.layout?.[2]===2?(i%2?v>1:v>0):i%4!==3&&v>0))boot.hidden=true
      stats.source=[frame.width,frame.height]
      stats.packed=!!frame.layout
      stats.stepMs=frame.stepMs/count
      stats.transferMs=frame.ms-frame.stepMs
      const start=performance.now()
      if(gpu){
        try{gpu.draw(frame,['enhanced','smooth'].includes(filter.value),system==='N64'&&filter.value==='enhanced')}
        catch(e){fallback(e.message)}
      }else if(!frame.layout){
        if(canvas.width!==frame.width||canvas.height!==frame.height)resize()
        ctx.putImageData(new ImageData(frame.pixels,frame.width,frame.height),0,0)
      }
      draw+=performance.now()-start;cpu+=frame.ms;frames+=count;stats.frames+=count;stats.presented++
      period=1000/machine.hz();sound(frame.pcm)
      counters(performance.now(),frame.bytes)
      if(queuedN64&&!document.hidden){
        const nextFrame=queuedN64
        queuedN64=null
        nextFrame.input|=buffered
        buffered=0
        submitFrame(nextFrame)
      }
    }).catch(e=>{if(!closing){pause(true);message(system+' stopped. '+e.message)}})
  }
  function tick(now){
    if(closing)return
    raf=requestAnimationFrame(tick)
    if(document.hidden||swapping)return
    const {pad,lost,command,capture,input:padBits}=pollPad(now)
    if(padOnline!==!!pad){
      padOnline=!!pad
      $('#pad-hints').hidden=!padOnline
      $('#key-hints').hidden=padOnline
      if(padOnline && stats.frames)message('Controller connected')
    }
    if(lost){
      pause(true)
      message('Controller disconnected · Resume with a controller or keyboard')
      return
    }
    if(command==='menu'){pause(!stats.paused);return}
    if(stats.paused){
      if(editing){
        if(editing.dataset.kind==='pad' && capture!==undefined)changeBinding(capture)
        else if(command==='back'){editing=null;refreshControls()}
      }else if(command){
        const list=[...menu.querySelectorAll('button:enabled,select')].filter(el=>!el.closest('[hidden]'))
        const index=list.indexOf(document.activeElement)
        if(list[index]?.tagName==='SELECT'&&['confirm','left','right'].includes(command)){
          const el=list[index]
          el.selectedIndex=(el.selectedIndex+el.length+(command==='left'?-1:1))%el.length
          el.dispatchEvent(new Event('change'))
        }else if(command==='confirm')list[index]?.click()
        else if(command==='back'){if(!friends.section.hidden)friendsPage(false);else if(!options.hidden)controlsPage(false);else pause(false)}
        else if(['up','down','left','right'].includes(command)){
          const reverse=command==='up'||command==='left'
          list[(index+list.length+(reverse?-1:1))%list.length]?.focus()
        }
      }
      return
    }
    let input=0,stick=0
    for(const code of held){
      const bit=keys[code]||0
      if(analog && /^Key[WASD]$/.test(code) && (bit&0xf0))stick|=bit
      else input|=bit
    }
    for(const bit of touches.values()){
      if(analog && (bit&0xf0))stick|=bit
      else input|=bit
    }
    input|=padBits
    showInput(input,stick,pad?.axes[0],pad?.axes[1])
    // With a room open, every controller port is filled from the slot table.
    let ax=pad?.axes[0]||0,ay=pad?.axes[1]||0,pads=null
    const shared=friends.ports({b:input,s:stick,x:ax,y:ay})
    if(shared){
      const own=shared[0]||neutral
      input=own.b;stick=own.s;ax=own.x;ay=own.y
      pads=shared.slice(1).map(p=>p||neutral)
      stats.ports=shared.map(p=>p?p.b:null)
    }
    if(retro){
      machine.input(input|buffered,stick,ax,ay,pads)
      buffered=0
      return
    }
    if(rewindEnabled&&held.has('KeyR')){
      if(!rewinding){flush();rewinding=true;previousBack=-Infinity}
      if(now-previousBack>=80){
        previousBack=now
        try{
          const ok=history.back()
          if(ok)paint()
          badge.textContent=ok?'‹‹ Rewinding':'Start of history';badge.hidden=false
        }catch(e){disableRewind(e)}
      }
      last=undefined;debt=0;return
    }
    if(rewinding){rewinding=false;badge.hidden=true;fast=stats.fastForward=false}
    const accelerated=!threaded&&(held.has('KeyF')||speed.value==='2')
    if(accelerated!==fast){
      fast=stats.fastForward=accelerated;flush()
      badge.textContent='2×  ·  Muted';badge.hidden=!fast
    }
    debt+=(last===undefined?period:Math.max(0,now-last))*(fast?2:1);last=now
    const due=Math.floor(debt/period)
    if(!due)return
    debt-=due*period
    if(threaded){
      if(!boot.hidden && now-bootStarted>12000)boot.textContent='No picture yet. This game may not boot. Press Esc for options.'
      // Keep the audio clock moving through short presentation stalls. Only
      // PS1 can afford catch-up. Other cores keep one frame in flight.
      const capacity=system==='PS1'?3:1
      const waiting=due+carry
      if(system==='N64'&&machine.busy()){
        // Keep only the latest due sample, retaining short face-button taps.
        // Hand it off on worker completion without waiting for another vsync.
        buffered|=input&~0xf0
        stats.dropped+=due-(queuedN64?0:1)
        queuedN64={input:input|buffered,count:1,keys:stick,x:ax,y:ay,pads}
        return
      }
      if(machine.busy()){
        buffered|=input&~0xf0
        carry=Math.min(capacity-1,waiting)
        stats.dropped+=waiting-carry
        return
      }
      input|=buffered;buffered=carry=0
      const count=Math.min(capacity,waiting)
      stats.dropped+=waiting-count
      submitFrame({input,count,keys:stick,x:ax,y:ay,pads})
      return
    }
    input|=buffered;buffered=0
    stats.dropped+=Math.max(0,due-4)
    try{
      applyPads(pads)
      for(let i=0;i<Math.min(4,due);i++){
        const start=performance.now()
        if(rewindEnabled)try{history.record(input)}catch(e){disableRewind(e)}
        machine.step(input);cpu+=performance.now()-start;frames++;stats.frames++
        if(!fast)sound()
      }
      const start=performance.now();paint();draw+=performance.now()-start
      counters(now,memory.buffer.byteLength)
    }catch(e){pause(true);message('Emulation stopped. '+e)}
  }
  function counters(now,bytes){
    if(now-windowStart<1000)return
    stats.fps=frames*1000/(now-windowStart);stats.emulationMs=cpu/frames;stats.renderMs=draw/frames
    stats.wasmBytes=bytes;windowStart=now;frames=cpu=draw=0
  }
  function disableRewind(e){
    rewindEnabled=false;history.clear();message('Rewind unavailable. '+e)
  }
  function loadState(data){
    machine.restore(data);history.clear();pause(false)
  }
  let previewWrite=Promise.resolve()
  async function persist(){
    const data=machine.states()?machine.save(Date.now()):null,ram=machine.battery()
    // Start state writes immediately. A failed preview must never prevent a save.
    if(stats.frames) {
      gpu?.paint()
      const preview=capture(canvas).catch(()=>null)
      previewWrite=previewWrite.then(()=>preview).then(blob=>blob && access(id+':preview',blob)).catch(()=>{})
    }
    if(system==='PS1')await cardWrite
    await Promise.all([data && access(id+':auto',data),ram.length && access(saveId+':battery',ram),previewWrite])
  }
  async function action(type){
    if(closing||swapping)return
    try {
      switch(type){
        case 'pause':case 'resume':pause(!stats.paused);break
        case 'shell':shell(panel,true);break
        case 'swap':{
          if(!multiDisc||!stats.paused)return
          const select=$('#p-disc'),next=select.selectedIndex
          if(next===multiDisc.current){message('This disc is already inserted.');break}
          swapping=true
          try{
            const disc=await multiDisc.load(next)
            await machine.swap(disc)
            multiDisc.current=next
            stats.disc=next+1
            $('strong').textContent=title+' · Disc '+stats.disc
            multiDisc.remember(next)
            pause(false)
            message('Disc '+stats.disc+' inserted')
          }catch(e){
            select.selectedIndex=multiDisc.current
            message(e.name==='AbortError'?'Disc change canceled':e.message)
          }finally{swapping=false}
          break
        }
        case 'mute':
          if(!audio)return
          if(audio.state!=='running'){await audio.resume();gain.gain.value=.65}
          else gain.gain.value=gain.gain.value?0:.65
          if(retro)machine.volume(gain.gain.value)
          $('[data-act=mute] span').textContent=gain.gain.value?'Sound on':'Muted'
          $('[data-act=mute]').setAttribute('aria-label',gain.gain.value?'Mute sound':'Enable sound')
          $('[data-act=mute]').classList.toggle('muted',!gain.gain.value)
          flush();break
        case 'full':
          if(document.fullscreenElement)await document.exitFullscreen()
          else await panel.requestFullscreen()
          break
        case 'reset':history.clear();machine.reset();if(threaded)bootProgress();pause(false);break
        case 'controls':controlsPage(true);break
        case 'friends':friendsPage(true);break
        case 'back':if(!friends.section.hidden)friendsPage(false);else controlsPage(false);break
        case 'defaults':
          editing=null
          try{config.reset()}catch{message('Controls will last for this session.')}
          refreshControls();break
        case 'rewind':
          if(rewindEnabled&&stats.rewindSteps){
            pause(false)
            try{history.back(Math.round(1000/period/12));paint()}catch(e){disableRewind(e);pause(true)}
          }
          break
        case 'save':{
          const index=slot,at=Date.now(),state=machine.save(at)
          const btn=$('[data-act=save]')
          btn.disabled=true
          try{
            const preview=await capture(canvas).catch(()=>null)
            const record={state,at,preview}
            await access(id+':'+names[index],record)
            if(closing)return
            slots[index]=record
            if(previews.has(index)){URL.revokeObjectURL(previews.get(index));previews.delete(index)}
            selectSlot(slot);message('Saved to slot '+(index+1))
          }finally{btn.disabled=false}
          break
        }
        case 'restore':if(slots[slot])loadState(slots[slot].state);break
        case 'import':file.click();break
        case 'export':{
          const a=document.createElement('a')
          a.download=title+'.quartz'
          a.href=URL.createObjectURL(new Blob([machine.save(Date.now())]))
          a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);break
        }
        case 'exit':
          pause(true);closing=true
          try{await persist()}catch{
            if(!confirm('Could not save on this device. Exit without saving?')){closing=false;raf=requestAnimationFrame(tick);return}
          }
          cancelAnimationFrame(raf);events.abort();clearTimeout(timer)
          if(document.fullscreenElement===panel)await document.exitFullscreen().catch(()=>{})
          for(const url of previews.values())URL.revokeObjectURL(url)
          friends.close();history.clear();gpu?.close();stream?.disconnect();stream?.port.close();audio?.close();machine.free();panel.remove()
          document.body.classList.remove('playing');root.inert=false;active=false;prior?.focus();onExit?.(Math.round(playtime));break
      }
    }catch(e){message(String(e))}
  }
  listen(filter,'change',()=>{
    panel.dataset.filter=filter.value
    try{localStorage.setItem(filterKey,filter.value)}catch{message('Display preference will last for this session.')}
  })
  listen($('.p-jump select'),'change',e=>{
    keys.Space=Number(e.target.value)
    $('#space-key').textContent=mapping.find(([bit])=>bit===keys.Space)[1]
    try{ localStorage.setItem('quartz.space.'+id,String(keys.Space)) }
    catch{message('Space shortcut will last for this session.')}
  })
  listen(file,'change',async()=>{
    const item=file.files[0];file.value=''
    if(!item)return
    try{
      if(item.size>8*1024*1024)throw new Error('State is too large')
      const bytes=new Uint8Array(await item.arrayBuffer())
      if(!closing)loadState(bytes)
    }catch(e){message(String(e))}
  })
  listen(panel,'click',e=>{
    const target=e.target.closest('button')
    if(!target||closing)return
    if(target.hasAttribute('data-slot'))selectSlot(Number(target.dataset.slot))
    else if(target.dataset.kind){editing=editing===target?null:target;refreshControls()}
    else action(target.dataset.act)
  })
  listen(panel,'pointerdown',e=>{
    if(audio?.state==='suspended')audio.resume().catch(()=>{})
  })
  wireDeck(panel,listen,touches,bit=>{buffered|=bit&~0xf0})
  listen(window,'keydown',e=>{
    if(swapping||e.metaKey||e.ctrlKey||e.altKey)return
    if(editing){
      e.preventDefault()
      if(e.code==='Escape'){editing=null;refreshControls()}
      else if(!e.repeat&&editing.dataset.kind==='key'){
        if(assignable(e.code))changeBinding(e.code)
        else message('Use a letter, number or arrow. F, P, R and Space are reserved.')
      }
      return
    }
    if(e.code==='Escape'&&!friends.section.hidden){e.preventDefault();friendsPage(false);return}
    if(e.code==='Escape'&&!options.hidden){e.preventDefault();controlsPage(false);return}
    if(e.code==='Escape'||e.code==='KeyP'){e.preventDefault();if(!e.repeat)action('pause');return}
    if(stats.paused || (!keys[e.code]&&e.code!=='KeyF'&&e.code!=='KeyR'))return
    if((e.code==='Space'||e.code==='Enter') && e.target.matches?.('button:focus-visible'))return
    e.preventDefault();held.add(e.code)
    if(threaded&&!e.repeat)buffered|=keys[e.code]&~0xf0
    if(audio?.state==='suspended')audio.resume().catch(()=>{})
  })
  listen(window,'keyup',e=>held.delete(e.code))
  listen(window,'blur',()=>{if(!closing && !stats.paused)pause(true)})
  listen(document,'visibilitychange',()=>{if(document.hidden && !closing){pause(true);persist().catch(()=>message('Autosave unavailable'))}})
  if(!panel.requestFullscreen)$('[data-act=full]').hidden=true
  if(!audio)$('[data-act=mute]').hidden=true
  if(offline)message(states?'Save unavailable. Use Export state before exiting.':'Browser storage unavailable.')
  else if(auto)message('Resumed your last session')
  raf=requestAnimationFrame(tick)
  if(invite){pause(true);friendsPage(true);friends.open()}
}
