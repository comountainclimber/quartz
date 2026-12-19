import { setupInstallation } from './install.js'
import { originals } from './originals.js'
import release from './public-media.js'
import { remoteGame } from './remote-game.js'
// Quartz library. ROMs imported into this origin never leave it.
import { library_view } from './pkg/quartz.js'
import { play, validate, ready, screenshot } from './player.js'
import { controllerProfile, dspGames, n64Notice, consoles, localFirmware, hasReplacement, spaceButton } from './systems.js'
import { machine, related, franchise } from './discovery.js'
import { connectedPad, pollPad } from './gamepad.js'
import { lineup, spotlight } from './spotlight.js'
import { artwork, posters } from './art/posters.js'
import { classicArt, loadClassics, showClassics, online, onlineDetails, lookup } from './classics.js'
import { joinGame } from './friends.js'
import { CODE as ROOM_CODE } from './multiplayer.js'

const $ = selector => document.querySelector('#quartz ' + selector)
const icon = id => '<svg aria-hidden="true"><use href="#'+id+'"/></svg>'
const esc = text => String(text).replace(/[&<>"']/g, k => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const hash = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2,'0')).join('')
const games = new Map(), preferences = new Map(), transient = new Map()
const demos=new Map(), catalog=new Map()
function registerImport(game) {
  const metadata=catalog.get(game.id)
  if(metadata) {
    const {unavailable,tags,...fields}=metadata
    game={...fields,...game,title:fields.title}
  }
  game.franchise ||= franchise(game.title)
  games.set(game.id,controllerProfile(game))
}
let db, media, busy = false, importRunning = false, timer, view, letters, search = '', selected = {}
const modal = $('dialog'), main = $('main'), toast = $('#toast')
function notify(text) {
  clearTimeout(timer)
  toast.hidden = false
  toast.textContent = text
  timer = setTimeout(() => {toast.hidden = true}, 5500)
}

function openDb() {
  return new Promise((resolve,reject) => {
    const req = indexedDB.open('quartz-library',1)
    req.onupgradeneeded = () => {
      for(const store of ['entries','roms','prefs']) req.result.createObjectStore(store)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = req.onblocked = () => reject(req.error)
  })
}
function txn(stores, mode, run) {
  return new Promise((resolve,reject) => {
    const transaction = db.transaction(stores,mode)
    const result = run(key => transaction.objectStore(key))
    transaction.oncomplete = () => resolve(result?.result)
    transaction.onabort = () => reject(transaction.error)
  })
}
const getAll = name => txn([name],'readonly',store=>store(name).getAll())
const pref = game => preferences.get(game.id) || {id:game.id,played:0,playCount:0,playtime:0,favorite:false}
async function update(game, change) {
  const value = {...pref(game), ...change}
  preferences.set(game.id, value)
  if(db) try {
    await txn(['prefs'],'readwrite',s => s('prefs').put(value,game.id))
  } catch { notify('Could not save your changes. Check browser storage space.') }
}
// Only public catalog IDs belong in URLs. Never expose a private import's fingerprint.
function shareable(game) {
  return game && (catalog.has(game.id) || demos.has(game.id) || online.has(game.id))
}
function setGameParam(id) {
  document.title=id?lookup(games,id).title+' · Quartz':'Quartz'
  const url=new URL(location.href)
  if(!id&&!url.searchParams.has('game'))return
  if(id)url.searchParams.set('game',id)
  else url.searchParams.delete('game')
  if(url.href!==location.href)history.replaceState(history.state,'',url)
}
modal.addEventListener('close',()=>{if(!modal.open)setGameParam(null)})

async function shareGame(button,game) {
  // Leave searches, collections, and other URL parameters on this device.
  const url=new URL('./',location.href)
  url.searchParams.set('game',game.id)
  if(navigator.share)try {
    await navigator.share({title:game.title+' · Quartz',url:url.href})
    return
  } catch(error) {
    if(error.name==='AbortError')return
  }
  try {
    await navigator.clipboard.writeText(url.href)
    const label=button.querySelector('span')
    label.textContent='Copied!'
    setTimeout(()=>{label.textContent=navigator.share?'Share':'Copy link'},2000)
  } catch {
    if(button.isConnected && modal.open)window.prompt('Copy this game link',url.href)
  }
}
function dialog(title, body, game) {
  const link=shareable(game)
  setGameParam(link?game.id:null)
  const share=link?'<button data-share>'+icon('share')+'<span aria-live="polite">'+(navigator.share?'Share':'Copy link')+'</span></button>':''
  $('.inside').innerHTML = '<div class="dialog-heading"><h2 id="dialog-title">'+esc(title)+'</h2>'+share+
    '<button class="icon x" aria-label="Close" data-close>'+icon('close')+'</button></div>'+body
  if(link)$('[data-share]').onclick=e=>shareGame(e.currentTarget,game)
  if(!modal.open) modal.showModal()
  modal.scrollTop=0
  const action=modal.querySelector('[data-play]:enabled')
  if(action && action.getBoundingClientRect().bottom < innerHeight-24) action.focus({preventScroll:true})
  else modal.querySelector('[data-close]').focus({preventScroll:true})
}
async function storage() {
  const pinned = await navigator.storage?.persisted?.().catch(()=>false)
  dialog('Local storage','<p>Imported ROMs, favorites, collections, screenshots and play history stay in this browser on this device. Clearing site data removes them. Keep a copy of your files.</p>'+
    (!db ? '<p>Storage unavailable. Your changes will last only for this session.</p>' :
      pinned ? '<p>Persistent storage is enabled.</p>' : '<p>The browser may clear data to free up space.</p>'+(navigator.storage?.persist?'<button class="primary" id="persist">Request persistent storage</button>':'')))
  if(hasReplacement('PS1')){
    $('.inside').insertAdjacentHTML('beforeend','<h3>Firmware</h3><p>Quartz uses open-source replacements by default. Select a local BIOS for this session if a game has trouble starting.</p><div class="buttons"><button data-bios="GBA">Choose GBA BIOS</button><button data-bios="PS1">Choose PS1 BIOS</button></div><p><a href="./firmware/gba-license.txt" target="_blank" rel="noopener">GBA BIOS license ↗</a> · <a href="./firmware/ps1-license.txt" target="_blank" rel="noopener">OpenBIOS license ↗</a> · <a href="./compat/notices/index.txt" target="_blank" rel="noopener">Compatibility cores and licenses ↗</a></p>')
    for(const button of modal.querySelectorAll('[data-bios]'))button.onclick=async()=>{
      try{await localFirmware(button.dataset.bios,true);button.textContent=button.dataset.bios+' BIOS selected'}
      catch(e){button.textContent=e.message}
    }
  }
  if($('#persist')) $('#persist').onclick = async () => {
    const granted = await navigator.storage.persist().catch(()=>false)
    if(granted) storage()
    else $('#persist').replaceWith('Your browser declined the request.')
  }
}
function controls() {
  const pad=connectedPad()
  const guide='<h3>Controller</h3><p>'+ (pad?'Standard gamepad connected.':'Connect a USB or Bluetooth controller, then press a button to activate it.')+
    ' Use the D-pad or a stick to browse. The bottom face button confirms, the right one goes back and the left toggles favorites. Use the shoulder buttons to switch tabs.</p>'+
    '<p>Click both sticks together or press Guide to pause. Choose Controls in the pause menu to remap buttons for that system.</p>'
  dialog('Controls',guide+'<h3>Keyboard</h3><p>Use WASD with J and K, or the arrow keys with X and Z. Space triggers the main action. Pause to choose a different Space action for each game or open Controls to remap your keyboard and gamepad for the system.</p><dl>'+
    [['Move','← ↑ ↓ → / WASD'],['Jump / action','Space'],['A / Fire','J or X'],['B','K or Z'],['Start','Enter'],['Select','Shift'],['Pause','Esc / P'],['Fast-forward','Hold F'],['Rewind where supported','Hold R'],['C','L or C'],['X / Y / Z','U / Y / I'],['L / R','Q / E']].map(([key,val])=>'<dt>'+key+'</dt><dd><kbd>'+val+'</kbd></dd>').join('')+'</dl>')
}
function heart(game) {
  const on = !!pref(game).favorite
  return '<button class="icon fav" data-fav="'+game.id+'" title="'+(on?'Remove from favorites':'Add to favorites')+'" aria-label="'+(on?'Remove from favorites':'Add to favorites')+'" aria-pressed="'+on+'">'+icon('heart')+'</button>'
}
function playButton(game,primary=false) {
  if(game.source==='catalog')return ''
  if(game.unavailable)return '<button class="primary" disabled title="'+esc(game.unavailable)+'">Unavailable</button>'
  return '<button '+(primary?'id="play-game" ':'')+'class="primary" data-play="'+game.id+'">'+icon('play')+(['N64','DC','PS1'].includes(game.system)?'Try '+game.system:'Play game')+'</button>'
}
function friendsButton(game) {
  if(game.source==='catalog'||game.unavailable)return ''
  return '<button data-friends="'+game.id+'" title="Invite a friend to play this game with you">'+icon('gamepad')+'Play with friends</button>'
}
function cover(game) {
  return '<canvas class="cover" data-cover="'+game.id+'" width="480" height="320" aria-hidden="true"></canvas>'
}
function lastDisc(game){
  try{
    const index=Number(localStorage.getItem('quartz.disc.'+game.id))
    if(Number.isInteger(index)&&game.discs?.[index])return index
  }catch{}
  return 0
}
function details(game) {
  if(game.archive)return onlineDetails(game,{dialog,heart,esc,icon,modal})
  const info = pref(game)
  const fields = [['Released',game.year],['Developer',game.developer],['Publisher',game.publisher],['Genre',game.genre],['Players',game.players],['Cartridge',game.source==='demo'?game.bytes.toLocaleString()+' bytes':null],['Series',game.franchise],['Region',game.region],
    ['Space key','Button '+spaceButton(game.system,game.id)[1]],['Edition',game.tags?.filter(t=>t!==game.region).join(' • ')],['Played',info.played?new Date(info.played).toLocaleDateString()+' · '+info.playCount+' session'+(info.playCount===1?'':'s')+' · '+duration(info.playtime):null]]
  const links=[...(game.sources||[]).filter(url=>url!==game.artSource),game.imageSource,game.titleSource,game.screenSource].filter(url=>url?.startsWith('https://'))
    .map((url,i)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+(game.source==='demo'?'Cartridge source':url===game.imageSource?'Box art':url===game.titleSource?'Title screen':url===game.screenSource?'Screenshot':'Source '+(i+1))+' ↗</a>').join('')
  const art=game.cover
    ? '<img class="cover box" src="./_local/cover/'+game.id+'" alt="'+esc(game.title)+' box cover" data-art="'+game.id+'">'
    : cover(game)
  const description=game.description
  const reference=game.reference?' <small class="attribution">'+(game.referenceSource?.startsWith('https://')?
    '<a href="'+esc(game.referenceSource)+'" target="_blank" rel="noopener noreferrer">Via '+esc(game.reference)+' ↗</a>':'Via '+esc(game.reference))+'</small>':''
  const screenURL=game.screen?'./_local/screen/'+game.id:artwork(game.screenSource)
  const screen=screenURL?'<img class="game-screen" referrerpolicy="no-referrer" src="'+esc(screenURL)+'" alt="'+esc(game.title)+' screenshot">':''
  const collectionAction='<button class="icon" data-organize="'+game.id+'" aria-label="Manage collections" title="Manage collections">'+icon('folder')+'</button>'
  const suggestions=related(game,all())
  const more=suggestions.length?'<section class="related"><h3>More like this</h3><div>'+suggestions.map(g=>
    '<button data-info="'+g.id+'">'+thumbnail(g)+'<span>'+esc(g.title)+'<small>'+esc([g.system,g.year].filter(Boolean).join(' · '))+'</small></span></button>'
  ).join('')+'</div></section>':''
  const context=game.history?'<section class="history"><h3>History</h3><p>'+esc(game.history)+
    (game.historySource?.startsWith('https://')||game.historySource==='./compat/notices/'+game.id+'.txt'?' <a target="_blank" rel="noopener noreferrer" aria-label="History source" href="'+esc(game.historySource)+'">Source ↗</a>':'')+'</p></section>':''
  dialog(game.title,'<div class="game-detail"><div class="detail">'+art+screen+'</div><div class="info">'+
    '<small class="console-label">'+esc(consoles[game.system])+'</small>'+
    (game.system==='N64'?'<p class="bios">'+esc(n64Notice(game.id))+' Save states and rewind are unavailable. Use the left stick to move and the right stick for C buttons.</p>':'')+
    (game.system==='PS1'?'<p class="bios">Experimental PlayStation · '+(game.openBios||hasReplacement('PS1')?'OpenBIOS included.':'Select a local 512 KiB BIOS when prompted.')+' Digital controller. In-game saves stay in this browser on a virtual memory card. Save states are unavailable.</p>':'')+
    (game.discs?'<label class="disc-picker">Start with <select aria-label="Starting disc" id="game-disc">'+game.discs.map((id,i)=>'<option value="'+i+'" '+(i===lastDisc(game)?'selected':'')+'>Disc '+(i+1)+' · '+Math.ceil((release.library.files[id]||release.library.discs[id])[1]/1048576)+' MiB</option>').join('')+'</select></label><p>Only the selected disc downloads. To switch during play, pause and choose Change disc.</p>':'')+
    (game.system==='DC'?'<p class="bios">Experimental Dreamcast · Controller stick or WASD to move. Some games have incomplete graphics or sound. No VMU or save states.</p>':'')+
    (game.system==='GBA'&&!hasReplacement('GBA')?'<p class="bios">Requires a 16 KiB Game Boy Advance BIOS file from your device.</p>':'')+
    (dspGames.has(game.id)?'<p class="bios">Snes9x emulates the cartridge DSP automatically.</p>':game.firmware?'<p class="bios">Requires an 8 KiB '+esc(game.firmware)+' firmware file from your device.</p>':'')+
    (game.controls?'<p class="bios">'+esc(game.controls)+'</p>':'')+
    (game.compatibility?'<p class="bios">'+esc(game.compatibility)+'</p>':'')+
    (game.unavailable?'<p class="unavailable">'+esc(game.unavailable)+'</p>':'')+
    (description?'<p>'+esc(description)+reference+'</p>':'')+
    '<dl>'+fields.filter(([,v])=>v).map(([key,value])=>'<dt>'+key+'</dt><dd>'+esc(value)+'</dd>').join('')+'</dl>'+
    '<div class="buttons">'+playButton(game)+friendsButton(game)+heart(game)+collectionAction+(game.source==='local'?'<button class="remove">Remove</button>':'')+'</div>'+context+'</div></div>'+
    '<details><summary>Edition &amp; sources</summary><p>'+esc(game.filename)+'</p>'+
    (game.homebrew?'<p>'+(game.artSource?'<a target="_blank" rel="noopener noreferrer" href="'+esc(game.artSource)+'">'+esc(game.artCredit)+' ↗</a>':esc(game.artCredit))+' · '+(game.capture?'Captured in Quartz at frame '+game.capture.frame:'Image from the RetroBrews archive')+'</p>':'')+
    (game.source==='demo'||game.homebrew?'<div class="references"><a href="'+esc(artwork(game.imageSource))+'" target="_blank" rel="noopener">Box art ↗</a><a href="'+esc(artwork(game.screenSource))+'" target="_blank" rel="noopener">Screenshot ↗</a></div>':'')+
    (game.readme?'<p><a href="./compat/notices/'+game.id+'.txt" target="_blank" rel="noopener">Original author documentation ↗</a></p>':'')+
    (game.license?'<p>'+esc(game.license)+'</p>':'')+(game.notice?'<details><summary>Author notes and license</summary><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(game.notice)+'</p></details>':'')+
    (game.note?'<p>'+esc(game.note)+'</p>':'')+(links?'<div class="references">'+links+'</div>':'')+'</details>'+more,game)
  if($('.game-screen')) $('.game-screen').onerror=e=>e.target.remove()
  posters(modal,games)
  if($('.remove')) $('.remove').onclick = () => {
    dialog('Remove game?', '<p>Remove '+esc(game.title)+' from the library on this device? Your original file will stay intact.</p><div class="buttons"><button data-close>Cancel</button><button class="remove">Remove game</button></div>')
    $('.remove').onclick = async () => {
      try {
        if(db) await txn(['entries','roms','prefs'],'readwrite',store=>{for(const name of ['entries','roms','prefs'])store(name).delete(game.id)})
        transient.delete(game.id); preferences.delete(game.id); games.delete(game.id)
        if(catalog.has(game.id))games.set(game.id,catalog.get(game.id))
        modal.close(); render(); notify('Game removed')
      } catch { dialog('Could not remove game','<p>Check access to browser storage.</p>') }
    }
  }
}
const importExtensions=new Set(['nes','gb','gbc','gba','sfc','smc','md','gen','bin','sms','gg','pce','a26','z64','n64','v64','iso','chd'])
async function importGames(files) {
  if(importRunning || !files.length) return
  importRunning = true
  let added = 0, duplicates = 0, session = 0, skipped = 0, error
  for(const file of files) {
    try {
      const ext=file.name.split('.').pop().toLowerCase()
      if(!importExtensions.has(ext))throw Error('Choose a cartridge, PS1 ISO or supported CHD.')
      const bios=ext==='gba'?await localFirmware('GBA'):undefined
      const disc=['iso','chd'].includes(ext)
      const limit=disc?1536:['z64','n64','v64'].includes(ext)?64:32
      if(file.size>limit*1024*1024) throw Error('Maximum file size is '+limit+' MiB.')
      if(disc)notify('Checking disc · '+file.name)
      const bytes = disc?file:new Uint8Array(await file.arrayBuffer())
      const checked=disc?await (await import('./core-session.js')).inspectDisc(file):null
      const id = checked?.id??await hash(bytes)
      if(games.has(id)&&games.get(id).source!=='catalog'){ duplicates++;continue }
      let system,firmware
      try{system=checked?.system??await validate(bytes,ext,bios)}
      catch(error){
        const chip=/Cannot load (DSP-[1-4]) cartridge/.exec(error.message)?.[1]
        if(!chip||!['smc','sfc'].includes(ext))throw error
        system='SNES'
        firmware=chip
      }
      const title = file.name.slice(0,-ext.length-1).replace(/_/g,' ').trim() || 'Untitled'
      const game = {id,title,system,firmware,filename:file.name,source:'local',added:Date.now(),region:file.name.match(/\((USA|Japan|Europe|World)\)/i)?.[1]}
      try {
        await txn(['entries','roms'],'readwrite',s=>{s('entries').put(game,id);s('roms').put(bytes,id)})
      } catch {
        if(session>=16) throw Error('Browser storage full. Import fewer games or free up space.')
        transient.set(id,bytes);session++
      }
      registerImport(game);added++
    } catch(e){ skipped++;error=e.message }
  }
  importRunning=false
  if(added){ reset();selected.sort='added';if(view!=='library')location.hash='library';else render() }
  notify([added&&('Imported '+added+' game'+(added===1?'':'s')),session&&(session+' available this session only'),duplicates&&(duplicates+' duplicate'+(duplicates===1?'':'s')+' skipped'),skipped&&(skipped+' skipped. '+error)].filter(Boolean).join(' · '))
}
function downloadGame(game){
  const controller=new AbortController()
  const panel=document.createElement('dialog')
  panel.className='game-download'
  panel.setAttribute('aria-label','Loading '+game.title)
  panel.innerHTML='<h2></h2><progress max="1" value="0"></progress><p></p><button type="button">Cancel</button>'
  panel.querySelector('h2').textContent=game.title
  const progress=panel.querySelector('progress'),status=panel.querySelector('p')
  status.textContent='Connecting to Quartz…'
  panel.oncancel=()=>controller.abort()
  panel.querySelector('button').onclick=()=>controller.abort()
  const host=document.getElementById('player')||document.getElementById('quartz')
  host.append(panel)
  panel.showModal()
  const timeout=setTimeout(()=>controller.abort(new Error('Game download timed out. Please try again.')),600000)
  return remoteGame(game.id,controller.signal,(loaded,total)=>{
    progress.value=loaded/total
    status.textContent=loaded===total?'Verifying game…':'Loading game · '+Math.floor(100*loaded/total)+'%'
  }).finally(()=>{
    clearTimeout(timeout)
    panel.close()
    panel.remove()
  })
}
async function launch(game,invite=false) {
  if(busy) return
  if(game.archive){details(game);modal.querySelector('[data-online]').click();return}
  if(game.unavailable){details(game);return}
  const multiDisc=game.source==='r2'&&game.discs?{
    count:game.discs.length,
    current:modal.querySelector('#game-disc')?.selectedIndex??lastDisc(game),
    load(index){return downloadGame({id:game.discs[index],title:game.title+' · Disc '+(index+1)})},
    remember(index){try{localStorage.setItem('quartz.disc.'+game.id,String(index))}catch{}}
  }:null
  busy=true;modal.close()
  // Closing a dialog restores focus to its tile. Enter during a slow load
  // must not activate that tile a second time over the new player.
  document.activeElement?.blur()
  try {
    const kind=['GBA','PS1'].includes(game.system)?game.system:dspGames.has(game.id)?undefined:game.firmware
    const bios=game.openBios?await media.cartridge(game.openBios):kind?await localFirmware(kind):undefined
    const bytes = multiDisc?multiDisc.load(multiDisc.current):game.source==='r2'?downloadGame(game):game.source==='demo'?demos.get(game.id):game.source==='collection'?media.cartridge(game.id).then(data=>game.system==='PS1'?new File([data],game.filename):data):transient.get(game.id)??txn(['roms'],'readonly',s=>s('roms').get(game.id))
    await play({bytes,multiDisc,arcade:game.arcade,iso:/\.iso$/i.test(game.filename),system:game.device==="paddle"?"a26-paddle":game.system,bios,title:game.title,id:game.id,invite,shareable:shareable(game),onExit(activeMs) {
      busy=false
      const p=pref(game)
      update(game,{played:Date.now(), playCount:p.playCount+1,playtime:(p.playtime||0)+activeMs})
      render()
      main.querySelector('[data-info="'+game.id+'"]')?.focus({preventScroll:true})
    }})
    multiDisc?.remember(multiDisc.current)
  } catch(e) {
    busy=false
    if(String(e.message).includes('AbortError'))return
    dialog('Could not start game','<p>'+esc(e.message)+'</p>')
  }
}
const all=()=>view==='homebrew'?[...games.values()].filter(g=>g.homebrew):view==='favorites'?[...games.values(),...[...online.values()].filter(g=>pref(g).favorite)]:[...games.values()]
const recent=()=>all().filter(g=>pref(g).played).sort((a,b)=>pref(b).played-pref(a).played)
function grid(items,query) {
  const data=items.map(({sources,note,imageSource,screenSource,history,historySource,description,...g})=>({...g,...pref(g)}))
  return JSON.parse(library_view(JSON.stringify(data),JSON.stringify(query)))
}
const previews=new Set()
const collections=()=>[...new Set(all().flatMap(game=>pref(game).lists||[]))].sort((a,b)=>a.localeCompare(b))
const shuffleButton=()=>'<button data-shuffle aria-label="Surprise me">'+icon('shuffle')+'Surprise me</button>'
const countLabel=n=>n+' game'+(n===1?'':'s')
function duration(ms) {
  const m=Math.floor(ms/60000)
  return m>59? Math.floor(m/60)+'h '+m%60+'m' : m?m+' min':Math.floor(ms/1000)+' sec'
}
function thumbnail(game) {
  return game.cover?'<img class="cover box" alt="" data-art="'+game.id+'" src="./_local/cover/'+game.id+'">':cover(game)
}
function resumeShelf(items) {
  return '<section><div class="row"><h2>Continue playing</h2><a href="#recent">View all '+icon('arrow')+'</a></div><div class="tracks">'+
    items.slice(0,6).map(g=>'<button class="resume" data-play="'+g.id+'"><span class="frame" data-preview="'+g.id+'">'+thumbnail(g)+'</span>'+
      '<span>'+esc(g.title)+'<small>'+esc(g.system)+' · '+duration(pref(g).playtime)+' played</small></span>'+icon('play')+'</button>').join('')+'</div></section>'
}
async function restorePreview(frame) {
  const blob=await screenshot(frame.dataset.preview)
  if(!blob || !frame.isConnected)return
  const image=new Image()
  image.alt=''
  image.src=URL.createObjectURL(blob)
  previews.add(image.src)
  image.onload=()=>frame.replaceChildren(image)
}
function systemShelf(){
  const counts=new Map()
  for(const game of games.values())counts.set(game.system,(counts.get(game.system)||0)+1)
  const systems=Object.keys(consoles).filter(s=>counts.has(s))
  if(!systems.length)return ''
  return '<section><div class="row"><h2>Browse by system</h2><a href="#library">All games '+icon('arrow')+'</a></div><div class="machines">'+
    systems.map(s=>'<button data-browse="system" data-value="'+s+'">'+machine(s)+'<span>'+(s==='NES'?'NES':consoles[s])+'<small>'+countLabel(counts.get(s))+'</small></span></button>').join('')+'</div></section>'
}
function personalShelf(){
  const groups=collections()
  if(!groups.length)return ''
  return '<section><div class="row"><h2>My collections</h2></div><div class="groups">'+groups.map(name=>
    '<button data-browse="list" data-value="'+esc(name)+'">'+icon('folder')+esc(name)+'</button>').join('')+'</div></section>'
}
function organize(game){
  const groups=collections(), current=pref(game).lists||[]
  dialog('My collections','<p>Choose where to keep '+esc(game.title)+'. Collections stay on this device.</p>'+
    '<form id="memberships">'+groups.map(name=>'<label><input type="checkbox" name="list" value="'+esc(name)+'" '+(current.includes(name)?'checked':'')+'>'+esc(name)+'</label>').join('')+
    '<label>New collection<input name="create" placeholder="Weekend games" maxlength="40" autocomplete="off"></label>'+
    '<div class="buttons"><button class="primary">Save</button><button type="button" data-info="'+game.id+'">Cancel</button></div></form>')
  const form=$('#memberships')
  form.querySelector('input').focus()
  form.onsubmit=async e=>{
    e.preventDefault()
    const data=new FormData(form)
    const lists=data.getAll('list')
    const name=data.get('create').trim()
    if(name)lists.push(groups.find(n=>n.toLowerCase()===name.toLowerCase())||name)
    await update(game,{lists:[...new Set(lists)]})
    render()
    if(modal.open && form.isConnected) {
      details(game)
      modal.addEventListener('close',()=>main.querySelector('[data-info="'+game.id+'"]')?.focus({preventScroll:true}),{once:true})
    }
  }
}
function shortcuts(){
  return '<div class="quick">'+[['console','All games',games.size+(games.size===1?' game':' games'),'library'],['recent','Recently played',recent().length+(recent().length===1?' game':' games'),'recent'],['controls','Controls','Keyboard & gamepad','controls']].map(([img,name,sub,to])=>'<button data-go="'+to+'"><img src="./art/'+img+'.svg" alt=""><span>'+name+'<small>'+sub+'</small></span>'+icon('arrow')+'</button>').join('')+'</div>'
}
function row(title,items,href,instant=false){
  return '<section'+(instant?' data-instant':'')+'><div class="row"><h2>'+title+'</h2>'+shuffleButton()+'<a href="#'+href+'">View all '+icon('arrow')+'</a></div><div class="grid shelf">'+grid(items,{view:'shelf'})[2]+'</div></section>'
}
// Leave the scrolling rail native for touch, trackpads and keyboard navigation.
// Mouse controls appear only when the rail is wider than its viewport.
let rails
function railControls(){
  const sync=rail=>{
    const left=rail.scrollLeft, max=rail.scrollWidth-rail.clientWidth
    const controls=rail.previousElementSibling.querySelector('.rail-controls')
    controls.hidden=max<=1
    controls.firstElementChild.disabled=left<=1
    controls.lastElementChild.disabled=left+1>=max
  }
  rails=new ResizeObserver(entries=>entries.forEach(({target})=>sync(target)))
  for(const rail of main.querySelectorAll('.machines,.tracks,.groups')){
    const controls=document.createElement('span')
    controls.className='rail-controls'
    controls.innerHTML=['Previous','Next'].map(label=>'<button class="icon" aria-label="'+label+' '+rail.previousElementSibling.querySelector('h2').textContent.toLowerCase()+'">'+icon('arrow')+'</button>').join('')
    rail.previousElementSibling.append(controls)
    controls.onclick=e=>{
      const button=e.target.closest('button')
      if(!button)return
      const direction=button===controls.firstElementChild?-1:1
      const behavior=matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'
      rail.scrollBy({left:(rail.clientWidth-80)*direction,behavior})
    }
    rail.onscroll=()=>sync(rail)
    sync(rail)
    rails.observe(rail)
  }
}
function originalShelf(){
  const games=all().filter(game=>game.source==='demo')
  if(!games.length)return ''
  return `<section class="originals" aria-labelledby="originals-title">
    <div class="row"><h2 id="originals-title"><img src="./brand/monolith.svg" alt="">Quartz Originals</h2>
      <a href="https://github.com/comountainclimber/quartz/blob/main/homebrew/MAKE.md" target="_blank" rel="noopener noreferrer">Make a cartridge ↗</a>
    </div>
    <div class="original-list">${games.map(g=>`
      <article class="original original-${g.slug}">
        <button class="jacket" data-info="${g.id}" aria-label="${esc(g.title)} details"><img src="${g.imageSource}" width="${g.system==='NES'?560:700}" height="${g.system==='NES'?800:700}" alt=""></button>
        <div><small>${g.system==='NES'?'NES':esc(consoles[g.system])}</small>
          <h3>${esc(g.title)}</h3><p>${esc(g.pitch)}</p>
          <div class="buttons"><button class="primary" data-play="${g.id}" aria-label="Play ${esc(g.title)}">${icon('play')}Play</button>
            <button class="icon" data-info="${g.id}" aria-label="About ${esc(g.title)}">${icon('info')}</button>
          </div>
        </div>
      </article>`).join('')}</div>
  </section>`
}
let stopSpotlight
function homebrewShelf(){
  const titles=['Tobu Tobu Girl Deluxe','Nova The Squirrel','Waternet','Old Towers','Petris','Europa rescue!']
  const games=all().filter(g=>g.homebrew && !g.unavailable)
  const picks=titles.map(t=>games.find(g=>g.title===t)).filter(Boolean)
  const selection=[...new Set([...picks,...games])].slice(0,6)
  return selection.length?row('Homebrew',selection,'homebrew'):''
}
function home() {
  const picks=lineup(all())
  const game=all().find(g=>g.source==='demo' && g.filename==='Orbit.nes')
  const items=all().filter(g=>!picks.some(p=>p.game===g) && g.source!=='demo')
  const latest=recent()
  const featured=[],titles=new Set(),genres=new Set()
  const pool=items.sort((a,b)=>a.id.localeCompare(b.id))
  for(const varied of [true,false]){
    for(const candidate of pool){
      if(featured.length===6)break
      if(titles.has(candidate.title)||(varied&&genres.has(candidate.genre)))continue
      featured.push(candidate);titles.add(candidate.title);genres.add(candidate.genre)
    }
  }
  const actions=g=>(g.source==='catalog'?'<button class="primary" data-info="'+g.id+'">'+icon('info')+'Game details</button>':playButton(g,true))+heart(g)+(g.source==='catalog'?'':'<button class="icon" aria-label="Game details" title="Game details" data-info="'+g.id+'">'+icon('info')+'</button>')
  // Lead with small cartridges and give each console a turn before repeating.
  const eligible=all().filter(g=>g.source==='r2'&&!g.demoOnly&&!g.archiveScreen&&!g.unavailable&&!g.firmware&&!g.noArt&&
    g.title&&g.system&&g.year&&g.genre&&(g.developer||g.publisher)&&g.description?.trim()&&artwork(g.imageSource))
    .sort((a,b)=>a.bytes-b.bytes)
  const first=new Map()
  for(const g of eligible)if(!first.has(g.system))first.set(g.system,g)
  const instant=[...first.values(),...eligible.filter(g=>g!==first.get(g.system))].slice(0,18)
  const carousel='<div class="banner spotlight" role="region" aria-label="Classic games" aria-roledescription="carousel">'+
    '<div class="feature" aria-atomic="true"></div><div class="reel">'+
    '<button data-rotate>'+icon('pause')+'</button><button data-step="-1" aria-label="Previous classic">'+icon('arrow')+'</button>'+
    '<output aria-live="off"></output><button data-step="1" aria-label="Next classic">'+icon('arrow')+'</button></div></div>'
  main.innerHTML=(picks.length?carousel:game?'<div class="banner"><div class="headline"><div class="metadata">'+icon('cart')+'NES <b></b> ARCADE <b></b> HOMEBREW</div>'+
    '<h1><img src="./art/orbit-word.png" alt="Orbit"></h1><p>Dodge meteors and collect stars in a high-speed flight through deep space.</p>'+
    '<div class="buttons">'+actions(game)+'</div></div></div>':'')+
    (latest.length?resumeShelf(latest):'')+systemShelf()+personalShelf()+
    (picks.length&&media?.hasClassics?row('Classics',picks.slice(0,6).map(p=>p.game),'classics'):'')+
    originalShelf()+homebrewShelf()+
    (instant.length?row('Play instantly',instant.splice(0,6),'library?tags=Cloud%20library',true):'')+
    (featured.length?row('Explore games',featured,'library'):'')+
    '<section><h2>Quick access</h2>'+shortcuts()+'</section>'
  if(picks.length)stopSpotlight=spotlight($('.spotlight'),picks,actions,()=>busy||modal.open)
  // If an image host returns an error, replace just that game, preserving the
  // position of the other cards and the current carousel slide.
  const shelf=main.querySelector('[data-instant]')
  shelf?.addEventListener('error',event=>{
    const article=event.target.closest('article')
    if(!article||!event.target.matches('img.cover'))return
    const game=games.get(article.querySelector('.tile').dataset.info)
    game.noArt=true
    event.target.onerror=null
    const next=instant.shift()
    if(next){
      article.insertAdjacentHTML('afterend',grid([next],{view:'shelf'})[2])
      posters(article.nextElementSibling,games)
    }
    article.remove()
    if(!shelf.querySelector('article'))shelf.remove()
  },true)
  posters(main,games)
  for(const frame of main.querySelectorAll('[data-preview]')) restorePreview(frame)
  if(window.ResizeObserver)railControls()
}
function reset() {search='';selected={};letters=''}
function filter(name,label,values) {
  return '<select '+(name==='system'?'id="system" ':'')+'aria-label="'+label+'" data-field="'+name+'"><option value="">'+label+'</option>'+values.map(val=>'<option value="'+esc(val)+'" '+(selected[name]===val?'selected':'')+'>'+esc(name==='system'?(val==='NES'?'NES':consoles[val]):name==='decade'?val+'s':val)+'</option>').join('')+'</select>'
}
function library() {
  const opts = key=>[...new Set(all().flatMap(g=>g[key]).filter(Boolean))].sort()
  const genres=opts('genre'),regions=opts('region'),tags=opts('tags').filter(t=>!regions.includes(t))
  const groups = collections()
  if(!groups.includes(selected.list)) delete selected.list
  const decades=[...new Set(opts('year').map(y=>String(Math.floor(y/10)*10)))].sort()
  const groupsPerSeries=new Map()
  for(const {franchise,title} of all()){
    if(!franchise)continue
    if(!groupsPerSeries.has(franchise))groupsPerSeries.set(franchise,new Set())
    groupsPerSeries.get(franchise).add(title)
  }
  const series=[...groupsPerSeries.keys()].filter(f=>groupsPerSeries.get(f).size>1).sort()
  if(!series.includes(selected.franchise)) delete selected.franchise
  main.innerHTML='<div class="row top"><h1>'+({favorites:'Favorites',homebrew:'Homebrew',library:'Library',recent:'Recently played'})[view]+' <small id="count" role="status"></small></h1>'+
    shuffleButton()+'<label class="search">'+icon('search')+'<input type="search" aria-label="Search games" placeholder="Game, studio or year" value="'+esc(search)+'"></label></div>'+
    '<div class="filters">'+filter('system','All systems',opts('system'))+(genres.length?filter('genre','All genres',genres):'')+
    (decades.length?filter('decade','All decades',decades):'')+(series.length?filter('franchise','All series',series):'')+
    (groups.length?filter('list','All collections',groups):'')+(regions.length?filter('region','All regions',regions):'')+(tags.length?filter('tags','All editions',tags):'')+
    '<select aria-label="Sort games" data-field="sort">'+Object.entries({title:'Title A–Z',reverse:'Title Z–A',newest:'Newest release',oldest:'Oldest release',recent:'Recently played',count:'Most sessions',playtime:'Most time played',added:'Recently imported'}).map(([val,name])=>'<option value="'+val+'" '+((selected.sort||(view==='recent'?'recent':'title'))===val?'selected':'')+'>'+name+'</option>').join('')+'</select></div>'+
    '<div class="letters" role="group" aria-label="Filter by first letter"></div><div class="results"></div>'
  $('.search input').oninput=e=>{search=e.target.value;letters='';results()}
  $('.filters').onchange=e=>{selected[e.target.dataset.field]=e.target.value;letters='';results()}
  results()
}
function results() {
  const sort=selected.sort||(view==='recent'?'recent':'title')
  const items=selected.list?all().filter(g=>pref(g).lists?.includes(selected.list)):all()
  const [count,alphabet,html]=grid(items,{...selected,view:view==='homebrew'?'library':view,search,letters,sort})
  const active=new Set(alphabet)
  $('.letters').innerHTML=['All',...'#ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c=>'<button data-letter="'+c+'" aria-pressed="'+(c===(letters||'All'))+'" '+(c!=='All'&&!active.has(c)?'disabled':'')+'>'+c+'</button>').join('')
  $('#count').textContent=count
  $('[data-shuffle]').disabled=!count
  $('.results').innerHTML=count?'<div class="grid">'+html+'</div>':
    '<div class="empty"><h2>'+(view==='favorites'&&!all().some(g=>pref(g).favorite)?'Tap a heart to save a favorite':view==='recent'&&!recent().length?'Your play history will appear here':'No games found')+'</h2><button data-go="'+(view==='homebrew'?'homebrew':'library')+'">'+(search||letters||Object.values(selected).some(Boolean)?'Clear filters':'Browse library')+'</button></div>'
  if(view==='favorites')classicArt(main)
  posters(main,{get:id=>lookup(games,id)})
}
let refreshClassics, classicParams, renderId=0
function render() {
  const id=++renderId
  refreshClassics=null
  stopSpotlight?.()
  stopSpotlight=undefined
  rails?.disconnect()
  for(const url of previews)URL.revokeObjectURL(url)
  previews.clear()
  document.querySelectorAll('#quartz nav a').forEach(a=>a.setAttribute('aria-current',a.hash==='#'+(view==='recent'||view==='homebrew'?'library':view)?'page':'false'))
  if(view==='classics'){
    main.innerHTML='<div class="empty">Loading classics…</div>'
    loadClassics(media,games).then(rows=>{
      if(id!==renderId)return
      refreshClassics=showClassics({main,rows,games,grid,esc,icon,params:classicParams,pref,details})
      classicParams=null
    }).catch(()=>{if(id===renderId)main.innerHTML='<div class="empty">Could not load Classics. Please try again.</div>'})
  }else if(view==='home') home();else library()
}
function route() {
  const [page,query]=location.hash.slice(1).split('?')
  if(page==='homebrew'||(view==='homebrew'&&page==='library'&&!query))reset()
  view=page
  if(view==='classics' && media?.hasClassics){
    classicParams=query?new URLSearchParams(query):null
    modal.close();render();window.scrollTo(0,0);return
  }
  if(view==='library' && query){
    reset()
    const params=new URLSearchParams(query)
    search=(params.get("q")||"").slice(0,120)
    const system=params.get('system'),tag=params.get('tags')
    if(system && all().some(g=>g.system===system))selected.system=system
    if(tag && all().some(g=>g.tags?.includes(tag)))selected.tags=tag
    history.replaceState(history.state,'',location.search+'#library')
  }
  if(!['library','favorites','recent','homebrew'].includes(view))view='home'
  modal.close();render();window.scrollTo(0,0)
}
function find() {
  if(view==='classics'){$('.search input')?.focus();return}
  if(view!=='library'&&view!=='homebrew'){reset();history.pushState(null,'','#library');route()}
  $('.search input').focus();$('.search input').select()
}
function bind() {
  document.getElementById('quartz').addEventListener('error',e=>{
    const img=e.target
    if(!img.matches?.('img[data-art]'))return
    const game=games.get(img.dataset.art)
    if(!game)return
    game.cover=false
    const canvas=document.createElement('canvas')
    canvas.className='cover'
    canvas.width=480;canvas.height=320;canvas.dataset.cover=game.id
    img.replaceWith(canvas)
    posters(canvas.parentElement,games)
  },true)
  document.addEventListener('pointerdown',()=>document.getElementById('quartz').classList.remove('pad'))
  $('#find').onclick=find
  $('#storage').onclick=storage
  $('#controller').onclick=controls
  modal.onclick=e=>{if(e.target===modal)modal.close()}
  document.getElementById('quartz').addEventListener('click',e=>{
    if(busy){e.preventDefault();return}
    const target=e.target.closest('button,a')
    if(!target)return
    const action=target.dataset
    if(action.close!==undefined)modal.close()
    if(action.organize)organize(games.get(action.organize))
    if(action.shuffle!==undefined){
      const shelf=target.closest('section')?.querySelector('.shelf')
      const pool=shelf?[...shelf.querySelectorAll('.tile')].map(tile=>games.get(tile.dataset.info)):view==='home'?all():[...main.querySelectorAll('.results .tile')].map(tile=>lookup(games,tile.dataset.info))
      const playable=pool.filter(g=>!g.unavailable)
      const choices=playable.length?playable:pool
      if(choices.length)details(choices[Math.floor(Math.random()*choices.length)])
    }
    if(action.browse){
      reset()
      selected[action.browse]=action.value
      if(view==='library')route();else location.hash='library'
    }
    if(action.fav){
      const game=lookup(games,action.fav)
      update(game,{favorite:!pref(game).favorite,...(game.archive?{online:true}:{})})
      refreshClassics?.()
      if(view==='favorites'){
        const index=[...main.querySelectorAll('.tile')].indexOf(target.closest('article')?.querySelector('.tile')||main.querySelector('[data-info="'+game.id+'"]'))
        results()
        const tiles=main.querySelectorAll('.tile')
        const focus=()=> (tiles[Math.min(index,tiles.length-1)]||$('.search input'))?.focus({preventScroll:true})
        if(modal.open)modal.addEventListener('close',focus,{once:true})
        else focus()
      }
      document.querySelectorAll('[data-fav="'+game.id+'"]').forEach(el=>{
        const state=!!pref(game).favorite
        el.setAttribute('aria-pressed',state)
        el.title=state?'Remove from favorites':'Add to favorites'
        el.setAttribute('aria-label',el.title)
      })
    }
    if(action.play){
      const game=lookup(games,action.play)
      if(['N64','DC','PS1'].includes(game.system)&&!modal.open)details(game)
      else launch(game)
    }
    if(action.friends)launch(lookup(games,action.friends),true)
    if(action.info)details(lookup(games,action.info))
    if(action.letter){
      letters=action.letter==='All'?'':action.letter;results()
      $('.letters [aria-pressed=true]').focus()
    }
    if(action.go==='controls')controls()
    else if(action.go || target.hash?.startsWith('#')){
      const to=action.go||target.hash.slice(1)
      reset()
      if(view===to) route();else location.hash=to
    }
  })
  window.addEventListener('hashchange',route)
  window.addEventListener('keydown',e=>{
    if(busy||document.body.classList.contains('playing')||e.metaKey||e.altKey||e.ctrlKey||e.target.matches('input,select,textarea'))return
    if(!modal.open&&e.key==='/'){e.preventDefault();find()}
    const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
    if(dir){e.preventDefault();move(...dir)}
  })
  window.addEventListener('dragover',e=>{
    if(!e.dataTransfer.types.includes('Files'))return
    e.preventDefault()
    if(!busy&&!modal.open)$('.drop-zone').hidden=false
  })
  window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('.drop-zone').hidden=true})
  window.addEventListener('drop',e=>{
    e.preventDefault();$('.drop-zone').hidden=true
    if(!busy&&!modal.open)importGames([...e.dataTransfer.files])
  })
  if(navigator.getGamepads) {
    gamepad()
    setInterval(gamepad,32)
  }
}
async function init() {
  // Wait for navigation before loading any game in a speculative browser prerender.
  if(document.prerendering)await new Promise(resolve=>document.addEventListener('prerenderingchange',resolve,{once:true}))
  setupInstallation(dialog,release)
  try {
    await ready
    if(!crypto.subtle) throw new Error('A secure context is required.')
  } catch {
    main.innerHTML='<div class="empty"><h2>Quartz could not start</h2><p>Use localhost or HTTPS and a browser with WebAssembly support.</p></div>'
    return
  }
  const issues=[]
  media=await import('./collection.js')
  const loads=await Promise.allSettled([...originals.map(({filename})=>media.demo(filename)),media.collection()])
  const library=loads.pop()
  for(const [i,{filename}] of originals.entries())try {
    if(loads[i].status==='rejected')throw loads[i].reason
    const bytes=loads[i].value,id=await hash(bytes)
    demos.set(id,bytes)
    games.set(id,{...originals[i],id,bytes:bytes.length})
  } catch {issues.push('Could not load '+filename+'.')}
  if(library.status==='rejected')issues.push('Collection unavailable.')
  else for(const g of library.value) if(/^[a-f0-9]{64}$/.test(g.id)&&!games.has(g.id)){
    const game=controllerProfile({system:"NES",...g})
    games.set(game.id,game)
    if(game.source==='catalog'||game.source==='r2')catalog.set(game.id,game)
  }
  try {
    db=await openDb()
    for(const game of await getAll('entries')) if(!games.has(game.id)||catalog.has(game.id))registerImport({system:"NES",...game})
    for(const p of await getAll('prefs')) preferences.set(p.id,p)
  } catch {db=null;issues.push('Storage unavailable. Changes last for this session.')}
  const url=new URL(location.href)
  const requested=url.searchParams.get('game')
  const direct=url.searchParams.get('play')==='1'
  if(direct){
    // Consume the launch request once. Reloading must not repeat a disc download.
    url.searchParams.delete('play')
    history.replaceState(history.state,'',url)
  }
  const id=/^[a-f0-9]{64}$/i.test(requested)?requested.toLowerCase():null
  if(media?.hasClassics){
    $('nav a[href="#library"]').insertAdjacentHTML('afterend','<a href="#classics">'+icon('cart')+'Classics</a>')
    if((id&&!games.has(id)) || [...preferences.values()].some(p=>p.online&&p.favorite)){
      try{await loadClassics(media,games)}catch{issues.push('Could not load Classics. Check your connection and try again.')}
    }
  }
  for(const game of games.values())game.franchise ||= franchise(game.title)
  bind();route()
  const invite=new URLSearchParams(location.search).get('room')
  if(invite!==null){
    const code=String(invite).toUpperCase()
    const url=new URL(location.href);url.searchParams.delete('room');url.searchParams.delete('from');history.replaceState(history.state,'',url)
    const game=id?lookup(games,id):null
    if(ROOM_CODE.test(code))joinGame({code,game:shareable(game)?game:null,dialog,modal,esc,notify,onPlaying(start){busy=start;return ()=>{busy=false;render()}}})
    else issues.unshift('This invite link is not valid.')
  }else if(requested!==null){
    const game=lookup(games,id)
    if(direct && window.top===window && game?.source==='r2' && !game.unavailable &&
        (!game.firmware||dspGames.has(id)) && (!['GBA','PS1'].includes(game.system)||hasReplacement(game.system))){
      setGameParam(null)
      launch(game)
    }else if(shareable(game))details(game)
    else {
      setGameParam(null)
      issues.unshift('This game link is unavailable.')
    }
  }
  if(issues.length)notify(issues.join(' '))
}
init()

// Shared spatial navigation, with native editing left to form controls.
function move(dx,dy) {
  const host=modal.open?modal:document.getElementById('quartz')
  const current=document.activeElement
  if(!host.contains(current)){
    host.querySelector('[data-play]:not(.launch),.tile,.primary,button[aria-pressed=true]')?.focus()
    return
  }
  const from=current.getBoundingClientRect()
  let best,score=Infinity
  for(const el of host.querySelectorAll('button:enabled,a[href],summary,select,input:not([hidden])')){
    if(el===current||el.matches('article .icon'))continue
    const r=el.getBoundingClientRect()
    if(!r.width||!r.height)continue
    const x=r.left+r.width/2-from.left-from.width/2, y=r.top+r.height/2-from.top-from.height/2
    const forward=x*dx+y*dy
    const lateral=Math.abs(dx*y-dy*x)
    if(forward<4 || (dx&&lateral>Math.max(from.height,r.height)/2))continue
    const cost=forward+2*lateral
    if(cost<score){best=el;score=cost}
  }
  best?.focus({preventScroll:true})
  best?.scrollIntoView({block:'nearest',inline:'nearest'})
}

let padOnline
function gamepad(){
  if(document.hidden||busy||document.body.classList.contains('playing'))return
  const {pad,command}=pollPad(performance.now())
  if(padOnline!==!!pad){
    if(padOnline!==undefined)notify(pad?'Gamepad connected':'Gamepad disconnected · Keyboard available')
    padOnline=!!pad
    $('#controller').innerHTML=pad?icon('gamepad')+'Gamepad':icon('keys')+'Keyboard'
    $('#controller').title=pad?'Gamepad connected · View controls':'View keyboard and controller controls'
    if(!pad)document.getElementById('quartz').classList.remove('pad')
  }
  if(!command)return
  document.getElementById('quartz').classList.add('pad')
  const target=document.activeElement
  const dir=({up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]})[command]
  if(dir)move(...dir)
  else if(command==='confirm'){
    if(target.tagName==='SELECT'){
      target.selectedIndex=(target.selectedIndex+1)%target.options.length
      target.dispatchEvent(new Event('change',{bubbles:true}))
    } else if(target===document.body)move(0,1)
    else target.click()
  } else if(command==='back'){
    if(modal.open)modal.close()
    else if(view!=='home')location.hash='home'
  } else if(command==='favorite'){
    if(modal.open)modal.querySelector('.fav')?.click()
    else if(target.matches('.tile'))target.closest('article').querySelector('.fav').click()
    else if(view==='home')$('.banner .fav')?.click()
  } else if((command==='previous'||command==='next')&&!modal.open){
    const tabs=media?.hasClassics?['home','library','classics','favorites']:['home','library','favorites']
    reset()
    location.hash=tabs[(tabs.indexOf(view)+(command==='previous'?2:1))%3]
  }
}
