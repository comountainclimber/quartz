// Controller layout is keyed to emulator bits, independent of keyboard bindings.
const icons={
  exit:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  mute:'<path d="M3 9h4l5-5v16l-5-5H3z"/><path class="waves" d="M16 8q4 4 0 8m3-11q7 7 0 14"/><path class="silent" d="m16 9 6 6m0-6-6 6"/>',
  full:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
}
export const pocketIcon=key=>'<svg class="p-icon" viewBox="0 0 24 24" aria-hidden="true">'+icons[key]+'</svg>'
export const bezel=`<div class="p-trim">
  <span class="p-led">Power</span>
  <span class="p-logo"><img src="./brand/monolith.svg" alt="">Quartz <i>POCKET</i></span>
  <button data-act="shell" aria-label="Change console color" title="Change console color"><i></i><i></i><i></i></button>
</div>`

export function touchDeck(system,actions){
  const names=new Map(actions)
  const glyph=system==='PS1'?{1:'×',2:'○',512:'□',1024:'△'}:{}
  const key=bit=>names.has(bit)?'<button type="button" data-bit="'+bit+'" aria-label="'+names.get(bit)+'"><span>'+(glyph[bit]||names.get(bit))+'</span></button>':''
  const keys=bits=>bits.map(key).join('')
  const six=system==='GENESIS'||system==='N64'
  const faces=six?(system==='N64'?[512,1024,256,2,2048,1]:[512,1024,2048,1,2,256]):
    system==='SNES'?[512,1,1024,2]:names.has(512)?[1024,2,512,1]:system==='GG'||system==='SMS'?[1,2]:[2,1]
  const shoulders=keys([4096,...(['PS1','DC'].includes(system)?[2048,256]:[]),8192])
  return `<div class="p-touch">
    <div class="p-shoulders">${shoulders}</div>
    <div class="p-cross" role="group" aria-label="Directional pad">
      <div class="p-rocker"><i></i></div>${keys([16,64,32,128])}
    </div>
    <div class="p-face ${six?'six':names.has(512)?'four':names.has(2)?'two':'one'}">${keys(faces)}</div>
    <div class="p-system">${keys([4,8])}</div>
    <div class="p-grille" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
  </div>`
}

const shells=['iris','frost','graphite']
export function shell(panel,cycle=false){
  let index=0
  try{index=Math.max(0,shells.indexOf(localStorage.getItem('quartz.shell')))}catch{}
  const name=shells[cycle?(shells.indexOf(panel.dataset.shell)+1)%shells.length:index]
  panel.dataset.shell=name
  if(cycle)try{localStorage.setItem('quartz.shell',name)}catch{}
}

// A finger owns its initial control. The cross is one continuous thumb surface,
// with a neutral center and diagonal sectors between the four cardinal directions.
export function wireDeck(panel,listen,touches,latch){
  const pad=panel.querySelector('.p-cross')
  const fingers=new Set()
  const set=(id,bit)=>{
    if(bit===touches.get(id))return
    touches.set(id,bit)
    latch(bit)
  }
  function direction(e){
    const {left,top,width,height}=pad.getBoundingClientRect()
    const x=(e.clientX-left)/width-.5,y=(e.clientY-top)/height-.5
    const r=Math.hypot(x,y)
    const bits=r<.085||r>.74?0:
      (Math.abs(x)>r*.4?(x<0?64:128):0)|(Math.abs(y)>r*.4?(y<0?16:32):0)
    set(e.pointerId,bits)
  }
  listen(panel.querySelector('.p-touch'),'contextmenu',e=>e.preventDefault())
  listen(panel.querySelector('.p-touch'),'pointerdown',e=>{
    if(e.button!==0)return
    const cross=pad.contains(e.target)
    const el=cross?pad:e.target.closest('[data-bit]')
    if(!el)return
    el.setPointerCapture(e.pointerId)
    if(cross){fingers.add(e.pointerId);direction(e)}
    else set(e.pointerId,Number(el.dataset.bit))
    if(e.pointerType==='touch')navigator.vibrate?.(8)
  })
  listen(pad,'pointermove',e=>{
    if(fingers.has(e.pointerId)&&touches.has(e.pointerId))direction(e)
  })
  for(const event of ['pointerup','pointercancel','lostpointercapture'])listen(panel,event,e=>{
    fingers.delete(e.pointerId)
    if(touches.delete(e.pointerId))latch(0)
  })
}
