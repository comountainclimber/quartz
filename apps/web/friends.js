// "Play with friends": the room panel in the host's pause menu, the join dialog
// behind an invite link, and the guest player that shows the host's stream.
import { hostRoom, joinRoom, displayName, rememberName, ports } from './multiplayer.js'
import { pocketIcon, bezel, touchDeck, wireDeck, shell } from './pocket.js'
import { controllerView } from './controller-view.js'
import { controls } from './player-input.js'
import { configurePad, consumePad, pollPad } from './gamepad.js'
import { bindings, consoles } from './systems.js'

const esc=text=>String(text??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const slotName=(slot,slots)=>slot?(slots>1?'Player '+slot:'Controller'):'Watching'

export function friendsSection(system){
  return `<section role="dialog" aria-label="Play with friends" class="p-friends" aria-modal="true" hidden>
    <small><img src="./brand/monolith.svg" width="24" height="24" alt=""> QUARTZ &nbsp; / &nbsp; ${esc(consoles[system])}</small><h2>Play with friends</h2>
    <p>Friends open your link, see and hear this game from your browser, and hold one of its controllers. Nothing is uploaded.</p>
    <div class="p-room-start">
      <label class="p-pref">Your name<input class="p-name" maxlength="24" autocomplete="nickname" placeholder="Host"></label>
      <button data-act="open-room">Create room</button>
    </div>
    <div class="p-room-live" hidden>
      <div class="p-invite"><div class="p-caption">Room code</div><div class="p-code" aria-live="polite"></div>
        <div class="p-link-row"><input class="p-link" readonly aria-label="Invite link"><button data-act="copy-link">Copy link</button><button data-act="share-link" hidden>Share</button></div>
      </div>
      <div class="p-caption">Players</div><ul class="p-players" aria-label="Players"></ul>
      <p class="p-room-status" role="status"></p>
      <button data-act="close-room">End room</button>
    </div>
    <button data-act="back">Done</button>
  </section>`
}

// Host side. Returns the hooks the player loop and menu use.
export function bindFriends({panel,listen,message,game,system,slots,audio,gain,stats}){
  const section=panel.querySelector('.p-friends')
  const $=s=>section.querySelector(s)
  const name=$('.p-name')
  name.value=displayName()
  let room=null,canvas=null,opening=false
  const caption=panel.querySelector('.p-bindings .p-caption')
  function status(text){$('.p-room-status').textContent=text}
  function renderPlayers(state){
    const list=$('.p-players')
    list.innerHTML=state.players.map(p=>`<li data-player="${esc(p.id)}"><span class="p-who"><b>${esc(p.name)}</b>${p.host?' <i>You</i>':''}</span>
      <select aria-label="Controller for ${esc(p.name)}">${['',...Array.from({length:slots},(_,i)=>i+1)].map(s=>`<option value="${s}" ${(s||null)===(p.slot||null)?'selected':''}>${slotName(s,slots)}</option>`).join('')}</select>
      <span class="p-ping">${p.host?'':p.ping!=null?p.ping+' ms':'…'}</span>
      ${p.host?'<span></span>':`<button data-kick="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">Remove</button>`}</li>`).join('')
    const guests=state.players.length-1
    status(guests?guests+(guests===1?' friend connected':' friends connected')+'. Assign controllers above.':'Room is live. Waiting for friends to join.')
    caption.textContent=consoles[system]+' · Room '+state.code+' · '+state.players.length+(state.players.length===1?' player':' players')
    if(stats)stats.players=state.players.length
  }
  function renderPing(state){
    for(const p of state.players){
      const cell=$(`[data-player="${CSS.escape(p.id)}"] .p-ping`)
      if(cell&&!p.host)cell.textContent=p.ping!=null?p.ping+' ms':'…'
    }
  }
  async function open(){
    if(room||opening)return
    opening=true
    const button=$('[data-act=open-room]')
    button.disabled=true;button.textContent='Creating room…'
    const who=name.value.trim()||'Host'
    rememberName(who)
    try{
      room=await hostRoom({game:{id:game.id,title:game.title,shareable:game.shareable},system,slots,name:who})
      room.attachVideo(canvas)
      room.attachAudio(audio,gain)
      room.onchange((state,detail)=>{
        if(state.error)return status(state.error)
        if(detail==='ping')renderPing(state)
        else renderPlayers(state)
      })
      $('.p-code').textContent=room.code
      $('.p-link').value=room.link()
      $('[data-act=share-link]').hidden=!navigator.share
      $('.p-room-start').hidden=true
      $('.p-room-live').hidden=false
      $('[data-act=copy-link]').focus()
      if(stats)stats.room=room.code
    }catch(e){
      message('Could not create a room. '+(e.message||e))
      button.disabled=false;button.textContent='Create room'
    }
    opening=false
  }
  async function copy(){
    const link=$('.p-link').value,button=$('[data-act=copy-link]')
    try{await navigator.clipboard.writeText(link);button.textContent='Copied!'}
    catch{$('.p-link').select();button.textContent='Select and copy'}
    setTimeout(()=>button.textContent='Copy link',2000)
  }
  async function share(){
    try{await navigator.share({title:game.title+' · Quartz',text:'Join my game on Quartz. Room '+room.code,url:$('.p-link').value})}catch{}
  }
  function close(){
    if(!room)return
    room.close();room=null
    $('.p-room-start').hidden=false;$('.p-room-live').hidden=true
    $('[data-act=open-room]').disabled=false;$('[data-act=open-room]').textContent='Create room'
    $('.p-players').innerHTML='';status('')
    caption.textContent=consoles[system]
    if(stats){delete stats.room;stats.players=1}
  }
  listen(section,'click',e=>{
    const target=e.target.closest('button')
    if(!target)return
    if(target.dataset.act==='open-room')open()
    else if(target.dataset.act==='copy-link')copy()
    else if(target.dataset.act==='share-link')share()
    else if(target.dataset.act==='close-room'){close();message('Room closed')}
    else if(target.dataset.kick)room?.kick(target.dataset.kick)
  })
  listen(section,'change',e=>{
    const row=e.target.closest('[data-player]')
    if(row&&e.target.tagName==='SELECT')room?.assign(row.dataset.player,e.target.value)
  })
  listen(name,'change',()=>{if(room){room.rename(name.value.trim()||'Host');$('.p-link').value=room.link()}})
  listen(section,'keydown',e=>{if(e.target.tagName==='INPUT'&&e.code!=='Escape')e.stopPropagation()})
  return {
    section,
    open,
    focus(){(room?$('[data-act=copy-link]'):name).focus()},
    active(){return !!room},
    ports(local){return room?room.ports(local):null},
    paused(value){room?.setPaused(value)},
    attachVideo(element){canvas=element;room?.attachVideo(element)},
    close
  }
}

// Guest side, opened from an invite link in the library.
export function joinGame({code,game,dialog,modal,esc:escape,notify,onPlaying}){
  const title=game?.title
  dialog(title?'Join '+title:'Join a game',`<div class="join-room"><p class="console-label">Room ${code}</p>
    <p>${title?'Your friend is playing '+escape(title)+(game.system?' on '+escape(consoles[game.system]||game.system):'')+'.':'A friend invited you to their game.'} It streams from their browser, and you hold one of its controllers.</p>
    <label>Your name<input id="guest-name" maxlength="24" autocomplete="nickname" placeholder="Friend" value="${escape(displayName())}"></label>
    <div class="buttons"><button class="primary" id="join-room">Join game</button><button data-close>Not now</button></div>
    <p class="join-status" role="status"></p></div>`)
  const button=modal.querySelector('#join-room'),input=modal.querySelector('#guest-name'),status=modal.querySelector('.join-status')
  const go=async()=>{
    const name=input.value.trim()||'Friend'
    rememberName(name)
    button.disabled=true;status.textContent='Connecting to your friend…'
    let player
    try{
      const session=await joinRoom({code,name,
        onState:state=>player?.update(state),
        onStream:stream=>player?.video(stream),
        onEnd:reason=>{player?.exit();notify(reason)}})
      modal.close()
      player=guestPlayer(session,{name,onExit:onPlaying(true)})
      player.update(session.state);player.video(session.stream)
    }catch(e){
      button.disabled=false
      status.textContent=e.message||String(e)
    }
  }
  button.onclick=go
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();go()}}
  input.focus();input.select()
}

function guestPlayer(session,{onExit}){
  const {system,game,slots}=session.state
  const code=session.code
  const analog=system==='N64'||system==='DC'
  const mapping=bindings(system).filter(([bit])=>bit!==4||!['SMS','GG'].includes(system))
  const directions=[[16,'Up'],[64,'Left'],[32,'Down'],[128,'Right']]
  const actions=[...directions,...mapping]
  const inputMask=actions.reduce((mask,[bit])=>mask|bit,0)
  const config=controls(system,actions)
  const keys=config.keys()
  const panel=document.createElement('section')
  panel.id='player'
  panel.dataset.guest='true'
  shell(panel)
  panel.innerHTML=`
    <div class="p-top"><button data-act="exit" aria-label="Leave game">${pocketIcon('exit')}<span>‹ &nbsp; Leave</span></button><strong></strong><small class="p-console-id">${esc(system)}</small>
    <div><button data-act="mute" aria-label="Mute sound">${pocketIcon('mute')}<span>Sound on</span></button><button data-act="full" aria-label="Fullscreen">${pocketIcon('full')}<span>Fullscreen</span></button></div></div>
    <div class="p-housing"><div class="p-screen"><video autoplay playsinline aria-label="${esc(consoles[system])} gameplay from your friend"></video>
      <div class="p-menu" hidden><section role="dialog" aria-label="Room" class="p-main" aria-modal="true">
        <small><img src="./brand/monolith.svg" width="24" height="24" alt=""> QUARTZ &nbsp; / &nbsp; ${esc(consoles[system])}</small><h2>Room ${esc(code)}</h2>
        <p class="p-room-status" role="status"></p>
        <ul class="p-players" aria-label="Players"></ul>
        <button data-act="resume">Back to game</button>
        <button data-act="exit">Leave game</button>
      </section></div>
      <div class="p-boot" role="status">Waiting for your friend’s picture…</div>
    </div>${bezel}</div>
    <div class="p-bottom">
      <div class="p-bindings"><div class="p-caption"></div><span id="p-hints"></span></div>
      <div class="p-pad"></div>
      <div class="p-readout"><div><div class="p-caption">Pressed</div><div class="p-pressed"></div></div>
        <button data-act="pause" aria-label="Room"><span>Room &nbsp; Esc</span></button>
      </div>
    </div>
    ${touchDeck(system,actions)}<output hidden></output>`
  const $=s=>panel.querySelector(s)
  const root=document.querySelector('#quartz'),prior=document.activeElement
  root.inert=true
  document.body.classList.add('playing')
  document.body.append(panel)
  $('strong').textContent=game?.title||'Friend’s game'
  const video=$('video'),menu=$('.p-menu'),boot=$('.p-boot'),out=$('output')
  const showInput=controllerView(panel,system,actions)
  showInput()
  const label=([bit,name])=>config.key[Math.log2(bit)].replace(/^Key|^Digit/,'').replace(/^Arrow/,'')+' '+name
  $('#p-hints').textContent=(analog?'WASD stick · Arrows D-pad · ':'Move ↑ ← ↓ → / WASD · ')+mapping.slice(0,4).map(label).join(' · ')
  configurePad(config.pad,inputMask,analog)
  consumePad()
  const held=new Set(),touches=new Map()
  let raf,closing=false,menuOpen=false,timer,muted=false,previous
  const events=new AbortController()
  const listen=(el,event,fn)=>el.addEventListener(event,fn,{signal:events.signal})
  const message=text=>{out.textContent=text;out.hidden=false;clearTimeout(timer);timer=setTimeout(()=>out.hidden=true,3800)}
  function update(state){
    const me=state.players.find(p=>p.id===state.me)
    const slot=me?.slot??null
    $('.p-caption').textContent=consoles[system]+' · '+slotName(slot,slots)
    $('.p-players').innerHTML=state.players.map(p=>`<li><span class="p-who"><b>${esc(p.name)}</b>${p.host?' <i>Host</i>':p.id===state.me?' <i>You</i>':''}</span><span>${slotName(p.slot,slots)}</span></li>`).join('')
    $('.p-room-status').textContent=slot?'You hold '+slotName(slot,slots)+'.':'You are watching. Ask the host for a controller.'
    panel.dataset.slot=slot||''
    if(state.paused){boot.textContent='Paused by the host';boot.hidden=false}
    else if(video.videoWidth)boot.hidden=true
  }
  function toggleMenu(value){
    menuOpen=value
    menu.hidden=!value
    for(const el of panel.querySelectorAll('.p-top,.p-bottom,.p-touch,.p-trim'))el.inert=value
    if(value)$('[data-act=resume]').focus()
    else document.activeElement?.blur()
    held.clear();touches.clear()
  }
  async function action(type){
    if(closing)return
    try{
      switch(type){
        case 'pause':case 'resume':toggleMenu(!menuOpen);break
        case 'shell':shell(panel,true);break
        case 'mute':
          muted=!muted;video.muted=muted
          $('[data-act=mute] span').textContent=muted?'Muted':'Sound on'
          $('[data-act=mute]').classList.toggle('muted',muted)
          break
        case 'full':
          if(document.fullscreenElement)await document.exitFullscreen()
          else await panel.requestFullscreen()
          break
        case 'exit':exit();break
      }
    }catch(e){message(String(e))}
  }
  function exit(){
    if(closing)return
    closing=true
    cancelAnimationFrame(raf);events.abort();clearTimeout(timer)
    session.leave()
    if(document.fullscreenElement===panel)document.exitFullscreen().catch(()=>{})
    video.srcObject=null
    panel.remove()
    document.body.classList.remove('playing');root.inert=false;prior?.focus()
    onExit?.()
  }
  function tick(now){
    if(closing)return
    raf=requestAnimationFrame(tick)
    const {pad,command,input:padBits}=pollPad(now)
    if(command==='menu'){toggleMenu(!menuOpen);return}
    if(menuOpen){
      if(command==='back')toggleMenu(false)
      return
    }
    let input=0,stick=0
    for(const code of held){
      const bit=keys[code]||0
      if(analog&&/^Key[WASD]$/.test(code)&&(bit&0xf0))stick|=bit
      else input|=bit
    }
    for(const bit of touches.values()){
      if(analog&&(bit&0xf0))stick|=bit
      else input|=bit
    }
    input|=padBits
    const x=pad?.axes[0]||0,y=pad?.axes[1]||0
    showInput(input,stick,x,y)
    const sample=input+','+stick+','+x.toFixed(2)+','+y.toFixed(2)
    if(sample!==previous){previous=sample;session.sendInput(input,stick,x,y)}
  }
  listen(panel,'click',e=>{
    const target=e.target.closest('button')
    if(target&&!closing)action(target.dataset.act)
  })
  wireDeck(panel,listen,touches,()=>{})
  listen(window,'keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return
    if(e.code==='Escape'||e.code==='KeyP'){e.preventDefault();if(!e.repeat)toggleMenu(!menuOpen);return}
    if(menuOpen||!keys[e.code])return
    if((e.code==='Space'||e.code==='Enter')&&e.target.matches?.('button:focus-visible'))return
    e.preventDefault();held.add(e.code)
  })
  listen(window,'keyup',e=>held.delete(e.code))
  listen(window,'blur',()=>held.clear())
  listen(video,'playing',()=>{if(!session.state.paused)boot.hidden=true})
  listen(video,'resize',()=>{if(video.videoWidth&&!session.state.paused)boot.hidden=true})
  if(!panel.requestFullscreen)$('[data-act=full]').hidden=true
  raf=requestAnimationFrame(tick)
  return {
    update,
    video(stream){
      if(video.srcObject!==stream)video.srcObject=stream
      video.play().catch(()=>{})
    },
    exit
  }
}

export { ports }
