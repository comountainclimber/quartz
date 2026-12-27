import release from './public-media.js'
import { artwork, draw } from './art/posters.js'
// Exact editions, in an order that alternates systems. Only show matches from
// the connected catalog. Reading the spotlight never requests a cartridge.
const classics = [
  ['SNES','Super Mario World','Take flight with the cape and find the secret exits hidden across Dinosaur Land.'],
  ['GENESIS','Sonic The Hedgehog 2','Spin through Emerald Hill with Tails and race to stop Robotnik’s Death Egg.'],
  ['NES','The Legend of Zelda','Take a sword into the wilds of Hyrule and reunite the eight pieces of the Triforce.'],
  ['SNES','Chrono Trigger','A mishap at the Millennial Fair sends Crono on a journey through time.'],
  ['GENESIS','Streets of Rage 2','Fight through neon streets to rescue Adam from Mr. X and his syndicate.'],
  ['NES','Super Mario Bros. 3','Grab a Super Leaf and take to the skies across eight kingdoms.'],
  ['SNES','Mega Man X','Dash up walls and turn each defeated Maverick’s weapon against the next.'],
  ['GB','Tetris','Fit seven shapes into a narrow well. Leave just enough room for the long piece.'],
  ['PCE',"Bonk's Adventure",'Headbutt dinosaurs and spin through the air on a prehistoric rescue mission.'],
  ['SNES','Street Fighter II Turbo','Pick a fighter, learn their special moves and take on the world at turbo speed.'],
  ['GENESIS','OutRun','Race the clock along the coast and choose a new route at every fork.'],
  ['SNES','Donkey Kong Country','Swap between Donkey and Diddy to recover a stolen banana hoard.'],
  ['NES','Castlevania','Crack the Vampire Killer whip and climb the towers of Dracula’s castle.'],
  ['GBC',"The Legend of Zelda - Link's Awakening DX",'Stranded on Koholint Island, collect eight instruments to wake the Wind Fish.'],
  ['SNES','Super Metroid','Track the last Metroid into the depths of Zebes and unlock new paths with every upgrade.'],
  ['NES','Contra','Grab the spread gun and blast your way from the jungle to the alien lair.']
]

let current
let paused=matchMedia('(prefers-reduced-motion: reduce)').matches
export function lineup(games){
  const picks=[]
  for(const [system,title,hook] of classics){
    const game=games.find(g=>g.system===system && g.title===title && ((g.source==='collection' && g.screen && !g.firmware && !g.unavailable)||
      g.source==='r2'||g.source==='catalog'||(g.source==='local'&&g.screenSource)))
    if(game)picks.push({game,hook})
  }
  if(!picks.length)return []
  if(!picks.some(p=>p.game.id===current)){
    let last
    try{last=sessionStorage.getItem('quartz.spotlight')}catch{}
    const choices=picks.filter(p=>p.game.id!==last)
    current=(choices[Math.floor(Math.random()*choices.length)]||picks[0]).game.id
  }
  return picks
}

export function spotlight(root,picks,actions,blocked){
  let index=picks.findIndex(p=>p.game.id===current)
  const frame=root.querySelector('.feature')
  const nav=root.querySelector('.reel')
  const toggle=nav.querySelector('[data-rotate]')
  const two=n=>String(n).padStart(2,'0')
  // Decode each public image once, beginning with the first visible slide.
  // During a fast skip retain the previous slide until the requested one is ready.
  function prepare({game}){
    const img=new Image()
    img.referrerPolicy='no-referrer'
    img.alt=''
    img.className='scene'
    if(game.title==='Super Mario World')img.style.objectPosition='50% 30%'
    if(game.title==='OutRun')img.style.objectPosition='50% 85%'
    if(game.screen){
      img.onerror=()=>{img.onerror=null;img.src='./_local/cover/'+game.id;img.classList.add('jacket')}
      img.src='./_local/screen/'+game.id
      return img
    }
    img.fetchPriority=game.id===current?'high':'low'
    const picture=async()=>{
      const cover=artwork(game.imageSource)
      for(const url of [release.spotlight?.[game.id],artwork(game.screenSource),cover]){
        if(!url)continue
        img.src=url
        try{
          await img.decode()
          if(url===cover)img.classList.add('jacket')
          return img
        }catch{}
      }
      const canvas=document.createElement('canvas')
      canvas.width=480;canvas.height=320;canvas.className='scene'
      canvas.setAttribute('aria-hidden','true')
      draw(canvas,game)
      return canvas
    }
    return picture()
  }
  const images=[]
  for(let i=0;i<picks.length;i++){
    const n=(index+i)%picks.length
    images[n]=prepare(picks[n])
  }
  let revision=0
  function show(delta){
    index=(index+delta+picks.length)%picks.length
    const ticket=++revision
    const shot=images[index]
    if(shot instanceof Promise){
      if(!frame.firstElementChild)frame.setAttribute('aria-busy','true')
      shot.then(img=>{
        if(ticket===revision&&root.isConnected)paint(img)
      })
    }else paint(shot)
  }
  function paint(shot){
    frame.removeAttribute('aria-busy')
    const {game,hook}=picks[index]
    current=game.id
    try{sessionStorage.setItem('quartz.spotlight',current)}catch{}
    frame.innerHTML='<div class="headline"><div class="metadata"><span>Classic pick</span><b></b><strong></strong></div>'+
      '<h1></h1><p></p><div class="buttons">'+actions(game)+'</div></div>'
    frame.prepend(shot)
    frame.querySelector('strong').textContent=[game.system,game.year].filter(Boolean).join('  /  ')
    const heading=frame.querySelector('h1')
    heading.textContent=game.title
    heading.classList.toggle('long',game.title.length>25)
    frame.querySelector('p').textContent=hook
    nav.querySelector('output').textContent=two(index+1)+' / '+two(picks.length)
  }
  show(0)
  if(picks.length===1){nav.hidden=true;return}
  let timer
  const stop=()=>clearInterval(timer)
  function schedule(){
    stop()
    if(paused)return
    timer=setInterval(()=>{
      if(document.hidden || blocked() || frame.contains(document.activeElement) ||
         frame.querySelector('.buttons:hover') || root.getBoundingClientRect().bottom<=0)return
      show(1)
    },9000)
  }
  function sync(){
    const label=paused?'Start rotation':'Pause rotation'
    toggle.setAttribute('aria-label',label)
    toggle.title=label
    toggle.querySelector('use').setAttribute('href',paused?'#play':'#pause')
    frame.setAttribute('aria-live',paused?'polite':'off')
    schedule()
  }
  toggle.onclick=()=>{paused=!paused;sync()}
  for(const b of nav.querySelectorAll('[data-step]')){
    b.onclick=()=>{show(Number(b.dataset.step));schedule()}
  }
  sync()
  return ()=>{revision++;stop()}
}
