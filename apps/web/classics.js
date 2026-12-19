import { onlinePocket } from './online-pocket.js'
// The private index contains metadata only. Fetch art for visible cards and load the player on request.
import { consoles } from './systems.js'
import { posters } from './art/posters.js'

const computers = new Set(['MS-DOS','C64','ZX Spectrum','Atari 8-bit','Amstrad CPC','Amiga','Apple II','Windows 3.1'])
const format = system => system==='Arcade'?'Arcade':computers.has(system)?'Computer':system==='PS1'||system==='DC'?'Disc':'Cartridge'
const label = code => consoles[code] || code
const fold = text => text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'')
const pageSize = 48
const number = n => n.toLocaleString('en-US')
const idPattern = /^[A-Za-z0-9_][A-Za-z0-9_().-]{0,199}$/
const state = {query:'',format:'',system:'',genre:'',access:'',sort:'popular',page:0}
let loading, catalog
export const online = new Map()
export const lookup = (games,id) => games.get(id) || online.get(id)

export async function loadClassics(media,games) {
  if(catalog)return catalog
  loading ||= media.classics().catch(error=>{loading=null;throw error})
  const {local,online:entries} = await loading
  if(catalog)return catalog
  const rows = local.map(id=>games.get(id)).filter(g=>g && (g.source==='r2'||g.source==='catalog'||g.source==='local'||(g.source==='collection'&&!g.unavailable)) && !g.tags?.includes('Homebrew'))
  for(const g of entries){
    if(!/^[a-f0-9]{64}$/.test(g.id) || !idPattern.test(g.archive) || lookup(games,g.id))continue
    online.set(g.id,{...g,genre:g.genre||undefined,source:'archive',region:'Online'})
  }
  rows.push(...online.values())
  catalog=rows.map(g=>({g,kind:format(g.system),terms:fold([g.title,g.publisher,g.developer,g.system,label(g.system),g.genre,g.year].join(' '))}))
  return catalog
}

// Only the image filename and the Archive identifier can vary. Never load arbitrary URLs from catalog text.
function artURL(file){
  if(!/^(?:(?:r2_)?[a-f0-9-]{36}\.(?:png|jpe?g|webp)|[a-z0-9_]{1,32}\.png)$/i.test(file||''))return ''
  return (file.startsWith('r2_')?'https://gamesdb-images.launchbox-app.com/':'https://images.launchbox-app.com/')+file
}
function picture(g,screen=false,onFallback){
  const thumb='https://archive.org/services/img/'+encodeURIComponent(g.archive)
  const choices=screen?[artURL(g.screenArt)].filter(Boolean):[...new Set([artURL(g.art),artURL(g.screenArt),thumb].filter(Boolean))]
  const img=new Image()
  img.className=screen?'classic-snap':'cover box'
  img.alt=screen?g.title+' preview':''
  img.referrerPolicy='no-referrer'
  img.loading='lazy'
  img.decoding='async'
  function next(){
    if(img.hasAttribute('src'))onFallback?.(choices[0])
    if(choices.length){img.src=choices.shift();return}
    if(screen){img.remove();return}
    const fallback=document.createElement('canvas')
    fallback.className='cover'
    fallback.width=480;fallback.height=320;fallback.dataset.cover=g.id
    img.replaceWith(fallback)
    if(fallback.parentElement)posters(fallback.parentElement,online)
  }
  img.onerror=next
  img.onload=()=>{if(img.naturalWidth<30||img.naturalHeight<30)next()}
  next()
  return img
}

export function classicArt(host){
  for(const c of host.querySelectorAll('canvas[data-cover]')){
    const g=online.get(c.dataset.cover)
    if(g)c.replaceWith(picture(g))
  }
}

export function showClassics({main,rows,games,grid,esc,icon,params,pref,details}){
  if(params){
    state.query=params.get('q')?.slice(0,120)||''
    for(const key of ['format','system','genre','access'])state[key]=params.get(key)||''
    state.page=0
  }
  const systems=[...new Set(rows.map(({g})=>g.system))].sort((a,b)=>label(a).localeCompare(label(b)))
  const genres=[...new Set(rows.map(({g})=>g.genre).filter(Boolean))].sort()
  function select(key,title,choices){
    if(!choices.some(([v])=>v===state[key]))state[key]=choices[0][0]
    return '<select aria-label="'+title+'" data-classic="'+key+'">'+choices.map(([v,name])=>
      '<option value="'+esc(v)+'" '+(state[key]===v?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select>'
  }
  main.innerHTML='<section class="classics"><div class="row top"><h1>Classics <small id="count" role="status"></small></h1>'+
    '<button class="pick">'+icon('shuffle')+'Surprise me</button><label class="search">'+icon('search')+'<input type="search" maxlength="120" aria-label="Search classics" placeholder="Game, publisher or year" value="'+esc(state.query)+'"></label></div>'+
    '<div class="filters">'+select('format','Game format',[['','All formats'],['Cartridge','Cartridges'],['Arcade','Arcade'],['Computer','Computers'],['Disc','Discs']])+
    select('system','System',[['','All systems'],...systems.map(k=>[k,label(k)])])+
    select('genre','Genre',[['','All genres'],...genres.map(k=>[k,k])])+
    select('access','Availability',[['','All sources'],['local','Quartz library'],['online','Online'],['favorites','Favorites']])+
    select('sort','Sort classics',[['popular','Popular online'],['title','Title A–Z'],['old','Oldest first'],['new','Newest first']])+'</div>'+
    '<div class="classic-intro"><small>Online games run here through Internet Archive. Availability and controls vary by game.</small><button class="clear">Clear filters</button></div>'+
    '<div class="results"></div><div class="pages"><button class="prev">Previous</button><span></span><button class="next">Next</button></div></section>'
  const root=main.firstElementChild
  const $=q=>root.querySelector(q)
  let matches
  function paint(){
    const pages=Math.ceil(matches.length/pageSize)
    state.page=Math.max(0,Math.min(state.page,pages-1))
    const start=state.page*pageSize
    const batch=matches.slice(start,start+pageSize).map(r=>r.g)
    $('#count').textContent=number(matches.length)+(matches.length===1?' release':' releases')
    $('.pick').disabled=!batch.length
    $('.results').innerHTML=batch.length?'<div class="grid">'+grid(batch,{view:'shelf'})[2]+'</div>':'<div class="empty">No games match these filters.</div>'
    $('.pages').hidden=pages<=1
    $('.pages span').textContent='Page '+(state.page+1)+' of '+number(pages)
    $('.prev').disabled=state.page===0
    $('.next').disabled=state.page+1>=pages
    classicArt(main)
    posters(main,{get:id=>lookup(games,id)})
  }
  function filter(reset=true){
    if(reset)state.page=0
    const tokens=state.query.split(/\s+/).map(fold).filter(Boolean)
    matches=rows.filter(({g,terms,kind})=>
      (!state.format||state.format===kind)&&(!state.system||state.system===g.system)&&(!state.genre||state.genre===g.genre)&&
      (!state.access||(state.access==='favorites'?pref(g).favorite:(state.access==='online')===!!g.archive))&&tokens.every(t=>terms.includes(t)))
    if(state.sort==='title')matches.sort((a,b)=>a.g.title.localeCompare(b.g.title))
    else if(state.sort==='old'||state.sort==='new')matches.sort((a,b)=>(a.g.year-b.g.year)*(state.sort==='old'?1:-1))
    else matches.sort((a,b)=>(b.g.pop||0)-(a.g.pop||0))
    paint()
  }
  $('.search input').oninput=e=>{state.query=e.target.value;filter()}
  $('.filters').onchange=e=>{
    const key=e.target.dataset.classic
    state[key]=e.target.value
    if(key==='format')state.system=$('[data-classic=system]').value=''
    if(key==='system'&&state.system&&format(state.system)!==state.format)state.format=$('[data-classic=format]').value=''
    filter()
  }
  $('.clear').onclick=()=>{
    $('.search input').value=state.query=''
    for(const el of root.querySelectorAll('select')){el.selectedIndex=0;state[el.dataset.classic]=el.value}
    filter()
  }
  $('.pick').onclick=()=>{if(matches.length)details(matches[Math.floor(Math.random()*matches.length)].g)}
  function turn(delta){
    state.page+=delta;paint()
    root.scrollIntoView()
    $('.tile')?.focus({preventScroll:true})
  }
  $('.prev').onclick=()=>turn(-1)
  $('.next').onclick=()=>turn(1)
  filter(false)
  return ()=>{if(state.access==='favorites')filter(false)}
}

export function onlineDetails(game,ui,original=false){
  const {dialog,heart,esc,icon,modal}=ui
  const handheld=()=>!original&&matchMedia('(pointer:coarse),(max-width:720px),(max-width:980px) and (max-height:540px)').matches
  if(!idPattern.test(game.archive))return
  const controls=handheld()?'Tap the screen to begin. Open the menu to change button assignments or use the keyboard.':game.system==='Arcade'?'Click the game, then try 5 for a coin, 1 to start, arrows to move and Ctrl or Alt for action.':
    'Click inside the game to send keys. Use the player controls to check the keyboard layout.'
  const meta=[label(game.system),game.year,game.publisher,game.genre].filter(Boolean).join(' · ')
  const facts=[['Developer',game.developer],['Publisher',game.publisher],['Players',game.players||game.playMode],
    ['Rating',game.rating?game.rating+' / 5 · '+number(game.votes)+' LaunchBox votes':''],['Artwork',game.artKind?[game.artKind,game.artRegion].filter(Boolean).join(' · '):game.screenArt?'Screenshot':'Internet Archive thumbnail']]
  const source='https://archive.org/details/'+encodeURIComponent(game.archive)
  const database=/^\d+$/.test(game.release)?'https://gamesdb.launchbox-app.com/games/dbid/'+game.release:null
  const description=game.description?'<p>'+esc(game.description)+' <small>Via '+esc(game.credit)+'</small></p>':
    '<p>'+esc(game.publisher)+' released '+esc(game.title)+' for '+esc(label(game.system))+' in '+esc(game.year)+'.</p>'
  dialog(game.title,'<div class="classic-player"><small>'+esc(meta)+'</small><div class="classic-info"><div class="classic-media"></div><div>'+description+
    '<dl>'+facts.filter(([,v])=>v).map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>'+
    '<div class="references"><a target="_blank" rel="noopener noreferrer" href="'+source+'">Internet Archive ↗</a>'+
    (database?'<a target="_blank" rel="noopener noreferrer" href="'+database+'">LaunchBox ↗</a>':'')+'</div></div></div>'+
    '<div class="classic-stage"><button class="primary" data-online>'+icon('play')+'Start online</button></div>'+
    '<div class="buttons">'+heart(game)+'<button class="restart" hidden>Reload game</button><button data-close>Close game</button></div>'+
    '<p>'+controls+'</p><small>Internet Archive loads the game when you start. Quartz save states and key mappings apply only to local games.</small></div>',game)
  const media=modal.querySelector('.classic-media')
  media.append(picture(game,false,src=>{
    media.querySelector('.classic-snap')?.remove()
    media.parentElement.querySelector('dd:last-child').textContent=!src?'Quartz poster':src===artURL(game.screenArt)?'Screenshot':'Internet Archive thumbnail'
  }))
  if(game.art&&game.screenArt)media.append(picture(game,true))
  const stage=modal.querySelector('.classic-stage')
  const retry=modal.querySelector('.restart')
  function start(){
    if(handheld()){
      modal.close()
      onlinePocket(game,()=>onlineDetails(game,ui,true))
      return
    }
    modal.querySelector('.classic-info').hidden=true
    modal.scrollTop=0
    const frame=document.createElement('iframe')
    frame.title=game.title+' · Internet Archive'
    frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-pointer-lock')
    frame.setAttribute('allow','autoplay; fullscreen; gamepad')
    frame.referrerPolicy='no-referrer'
    frame.src='https://archive.org/embed/'+encodeURIComponent(game.archive)
    stage.classList.add('started')
    stage.replaceChildren(frame)
    retry.hidden=false
  }
  retry.onclick=start
  modal.querySelector('[data-online]').onclick=start
  if(original)start()
  else if(modal.querySelector('[data-online]').getBoundingClientRect().bottom<innerHeight)modal.querySelector('[data-online]').focus({preventScroll:true})
  modal.addEventListener('close',()=>stage.replaceChildren(),{once:true})
}
