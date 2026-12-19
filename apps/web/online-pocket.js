import { pocketIcon, bezel, touchDeck, wireDeck, shell } from './pocket.js'

// Emularity uses keyboard controls. Keep them inside the isolated online game,
// and permit per-title overrides for computer and arcade games with custom keys.
const keys={
  Up:['ArrowUp',38],Left:['ArrowLeft',37],Down:['ArrowDown',40],Right:['ArrowRight',39],
  Enter:['Enter',13],Space:['Space',32,' '],Ctrl:['ControlLeft',17,'Control'],
  Alt:['AltLeft',18,'Alt'],Shift:['ShiftLeft',16,'Shift'],Esc:['Escape',27],Tab:['Tab',9],
  Back:['Backspace',8],Del:['Delete',46],Minus:['Minus',189,'-'],Plus:['Equal',187,'='],
  Comma:['Comma',188,','],Period:['Period',190,'.'],Slash:['Slash',191,'/']
}
for(const ch of '1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ'){
  keys[ch]=[(/[0-9]/.test(ch)?'Digit':'Key')+ch,ch.charCodeAt(0),ch.toLowerCase()]
}
for(let i=1;i<=12;i++)keys['F'+i]=['F'+i,111+i]
const keyboard=['1234567890','QWERTYUIOP','ASDFGHJKL','ZXCVBNM'].map(row=>[...row])
keyboard.push(['Esc','Tab','Space','Enter','Back'])
const chooseKeys=Object.keys(keys).map(name=>'<option>'+name+'</option>').join('')
const keyRows=keyboard.map(row=>'<div>'+row.map(name=>'<button data-send="'+name+'">'+name+'</button>').join('')+'</div>').join('')

export function onlinePocket(game,original){
  if(document.getElementById('player'))return
  const arcade=game.system==='Arcade'
  const dos=game.system==='MS-DOS'||game.system==='Windows 3.1'
  const defaults={16:'Up',32:'Down',64:'Left',128:'Right',1:dos?'Space':'Ctrl',2:dos?'Ctrl':'Alt',
    4:arcade?'5':dos?'Esc':'5',8:dos?'Enter':'1',512:dos?'Alt':'Space',1024:'Shift'}
  const mapping={...defaults}
  const storageKey='quartz.online.keys.'+game.archive
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey))
    for(const bit in defaults)if(typeof saved?.[bit]==='string'&&Object.hasOwn(keys,saved[bit]))mapping[bit]=saved[bit]
  }catch{}
  const actions=[[16,'Up'],[32,'Down'],[64,'Left'],[128,'Right'],[1,'A'],[2,'B'],[512,'X'],[1024,'Y'],
    [4,arcade?'Coin':dos?'Esc':'Select'],[8,dos?'Enter':'Start']]
  const root=document.getElementById('quartz')
  const panel=document.createElement('section')
  panel.id='player'
  panel.className='p-online'
  shell(panel)
  panel.innerHTML=`
    <div class="p-top"><button data-act="exit" aria-label="Library">${pocketIcon('exit')}<span>Library</span></button><strong></strong><small class="p-console-id"></small>
      <div><button data-act="mute" aria-label="Mute sound">${pocketIcon('mute')}<span>Sound</span></button><button data-act="full" aria-label="Fullscreen">${pocketIcon('full')}<span>Fullscreen</span></button></div></div>
    <div class="p-housing"><div class="p-screen">
      <iframe sandbox="allow-scripts allow-pointer-lock" allow="autoplay; gamepad" referrerpolicy="no-referrer"></iframe>
      <div class="p-menu" hidden><section role="dialog" aria-label="Online controls" aria-modal="true">
        <small>QUARTZ &nbsp; / &nbsp; INTERNET ARCHIVE</small>
        <h2>Controls</h2>
        <p>Set the keyboard key for each button. This online game can keep running while you adjust controls.</p>
        <button data-act="back">Back to game</button><button data-act="keys">Keyboard</button>
        ${actions.map(([bit,name])=>'<label class="p-pref">'+name+'<select data-map="'+bit+'">'+chooseKeys+'</select></label>').join('')}
        <button data-act="defaults">Reset controls</button><button data-act="reload">Reload game</button>
        <button data-act="original">Use original player</button>
        <button data-act="exit">Exit to library</button>
      </section></div></div>${bezel}</div>
    <div class="p-bottom"><div class="p-readout"><button data-act="pause" aria-label="Game controls"><span>Controls</span></button></div></div>
    ${touchDeck('Archive',actions)}
    <button class="p-type" data-act="keys" aria-label="Toggle keyboard" aria-pressed="false">
      <svg viewBox="0 0 24 18" width="24" height="18" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="1" y="1" width="22" height="16" rx="3"/><path d="M4 6h2m1 0h2m1 0h2m1 0h2m1 0h2m1 0h1M4 9h2m1 0h2m1 0h2m1 0h2m1 0h2m1 0h1M7 13h10"/></svg>
    </button>
    <div class="p-typing" hidden>${keyRows}<button data-act="keys">Back to controller</button></div>
    <output hidden></output>`
  const $=selector=>panel.querySelector(selector)
  const frame=$('iframe'), menu=$('.p-menu'), typing=$('.p-typing')
  const abort=new AbortController()
  const listen=(el,event,fn)=>el.addEventListener(event,fn,{signal:abort.signal})
  const touches=new Map()
  let previous=new Set(), timer, closed=false
  const send=payload=>frame.contentWindow?.postMessage({type:'pocket-input',...payload},'*')
  // Keep a short tap visible to slower emulator polling loops.
  const pending=new Map()
  function key(name,down){
    const prev=pending.get(name)
    if(prev)clearTimeout(prev.timer)
    if(down){
      if(prev)dispatch(name,false)
      pending.set(name,{at:performance.now()})
      dispatch(name,true)
    }else if(prev){
      const up=()=>{pending.delete(name);dispatch(name,false)}
      const delay=55-(performance.now()-prev.at)
      if(delay>0)prev.timer=setTimeout(up,delay)
      else up()
    }
  }
  function dispatch(name,down){
    const [code,keyCode,character]=keys[name]
    send({key:character??code,code,keyCode,down})
  }
  function refresh(){
    let mask=0
    for(const bits of touches.values())mask|=bits
    const next=new Set()
    for(const [bit] of actions){
      const held=!!(mask&bit)
      $('[data-bit="'+bit+'"]').classList.toggle('is-down',held)
      if(held)next.add(mapping[bit])
    }
    for(const name of previous)if(!next.has(name))key(name,false)
    for(const name of next)if(!previous.has(name))key(name,true)
    previous=next
  }
  function release(){touches.clear();refresh()}
  function resetSelects(){
    for(const sel of menu.querySelectorAll('select'))sel.value=mapping[sel.dataset.map]
  }
  function configure(open){
    release()
    menu.hidden=!open
    for(const el of panel.querySelectorAll('.p-top,.p-bottom,.p-touch,.p-trim,.p-type,.p-typing,iframe'))el.inert=open
    if(open){menu.scrollTop=0;$('[data-act=back]').focus({preventScroll:true})}
    else frame.focus({preventScroll:true})
  }
  function toggleKeyboard(){
    if(!menu.hidden)configure(false)
    release()
    typing.hidden=!typing.hidden
    $('.p-touch').hidden=!typing.hidden
    $('.p-type').setAttribute('aria-pressed',String(!typing.hidden))
  }
  function exit(){
    if(closed)return
    closed=true
    release()
    for(const entry of pending.values())clearTimeout(entry.timer)
    pending.clear()
    abort.abort()
    clearTimeout(timer)
    panel.remove()
    root.inert=false
    document.body.classList.remove('playing')
    root.querySelector('[data-info="'+game.id+'"]')?.focus({preventScroll:true})
  }
  function save(){try{localStorage.setItem(storageKey,JSON.stringify(mapping))}catch{}}
  function load(){
    $('output').hidden=true
    panel.dataset.state='loading'
    $('[data-act=mute]').classList.remove('muted')
    $('[data-act=mute]').setAttribute('aria-label','Mute sound')
    frame.src='./archive-frame.html#'+encodeURIComponent(game.archive)
  }
  function failure(){
    const out=$('output')
    out.textContent='Could not load this game. Open Controls to retry or use the original player.'
    out.hidden=false
    clearTimeout(timer)
    timer=setTimeout(()=>{out.hidden=true},7000)
  }
  $('strong').textContent=game.title
  $('.p-console-id').textContent=game.system.length>8?'Online':game.system
  frame.title=game.title+' · Internet Archive'
  if(!panel.requestFullscreen)$('[data-act=full]').hidden=true
  resetSelects()
  listen(window,'message',e=>{
    if(e.source!==frame.contentWindow||e.origin!=='null'||e.data?.type!=='quartz-archive')return
    if(e.data.state==='failed')failure()
    if(e.data.state==='running')panel.dataset.state='running'
  })
  listen(window,'blur',release)
  listen(window,'hashchange',exit)
  listen(document,'visibilitychange',release)
  listen(menu,'change',e=>{if(e.target.dataset.map){mapping[e.target.dataset.map]=e.target.value;save()}})
  listen(panel,'click',async e=>{
    const button=e.target.closest('button')
    if(!button)return
    if(button.dataset.send){
      const name=button.dataset.send
      key(name,true)
      key(name,false)
      return
    }
    switch(button.dataset.act){
      case 'exit':exit();break
      case 'shell':shell(panel,true);break
      case 'pause':configure(true);break
      case 'back':configure(false);break
      case 'keys':toggleKeyboard();break
      case 'defaults':Object.assign(mapping,defaults);save();resetSelects();break
      case 'reload':configure(false);load();break
      case 'original':exit();original();break
      case 'mute':{
        const mute=button.classList.toggle('muted')
        button.setAttribute('aria-label',mute?'Enable sound':'Mute sound')
        send({mute})
        break
      }
      case 'full':
        try{if(document.fullscreenElement)await document.exitFullscreen();else await panel.requestFullscreen()}catch{}
        break
    }
  })
  wireDeck(panel,listen,touches,refresh)
  root.inert=true
  document.body.classList.add('playing')
  document.body.append(panel)
  load()
}
