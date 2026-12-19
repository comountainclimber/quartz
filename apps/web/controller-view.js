// Coordinates describe the controls on the console, independent of the keys
// or physical gamepad buttons currently mapped to them.
import { controller_state } from './pkg/quartz.js'
import { consoles } from './systems.js'

const dark='#29293a', red='#dc3051', blue='#3863c9', purple='#673daf'
const at=(x,y,art,scale=1)=>`<g transform="translate(${x} ${y}) scale(${scale})">${art}</g>`
const circle=(x,y,r,color)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`
const rect=(x,y,w,h,r,color)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${color}"/>`
const shell=(d,color)=>`<path d="${d}" fill="${color}" stroke="#131320" stroke-width="4" transform="translate(0 3)"/>
  <path d="${d}" fill="${color}" stroke="#fff" stroke-opacity=".42" stroke-width="1.5"/>
  <path d="${d}" fill="url(#pad-gloss)"/>`
const slab=(x,y,w,h,r,color)=>shell(`M${x+r} ${y}h${w-2*r}q${r} 0 ${r} ${r}v${h-2*r}q0 ${r} -${r} ${r}h-${w-2*r}q-${r} 0 -${r} -${r}v-${h-2*r}q0 -${r} ${r} -${r}Z`,color)
const button=(bit,x,y,shape,label='',size=13,ink='white')=>at(x,y,
  `<g data-control="${bit}"><g class="pad-cap">${shape}</g><text y=".35em" font-size="${size}" fill="${ink}">${label}</text></g>`)
const key=(bit,x,y,label,color=dark,r=11,ink)=>button(bit,x,y,circle(0,0,r,color),label,r*1.22,ink)
const bar=(bit,x,y,label,w=34)=>button(bit,x,y,rect(-w/2,-7,w,14,6,dark),label,10)
const pair=(x,y,start='START')=>bar(4,x-20,y,'SEL')+bar(8,x+20,y,start,39)
const shoulders=(y,l='L',r='R',left=4096,right=8192)=>bar(left,51,y,l,44)+bar(right,189,y,r,44)
const cross=(x,y,s=1)=>at(x,y,circle(0,0,29,'#0e102355')+
  rect(-9,-26,18,52,3,dark)+rect(-26,-9,52,18,3,dark)+
  [16,128,32,64].map((bit,i)=>`<g transform="rotate(${90*i})">${button(bit,0,-17,
    rect(-8.5,-9,17,18,3,dark)+'<path d="M-5 2L0 -4L5 2Z" fill="#babed2"/>')}</g>`).join('')+
  circle(0,0,5,'#161623'),s)
const stick=(x,y)=>at(x,y,circle(0,0,19,'#242537')+circle(0,0,16,'#111223')+
  '<g class="pad-stick"><g class="pad-cap">'+circle(0,0,12,'#757790')+
  '</g><circle r="8" fill="none" stroke="#10132277" stroke-width="2"/></g>')
const joystick=at(117,51,circle(0,0,31,'#10111e')+
  [16,128,32,64].map((bit,i)=>`<g transform="rotate(${90*i})">${button(bit,0,-25,
    '<path d="M-6 3L0 -4L6 3Z" fill="#b0b4c2"/>')}</g>`).join('')+
  '<g class="pad-joystick">'+circle(0,0,16,'#090918')+circle(0,-2,14,'#535365')+circle(0,-4,12,'#272733')+'</g>')
const screen=(x,y,w,h)=>rect(x,y,w,h,6,'#101222')+rect(x+5,y+4,w-10,h-8,3,'#282745')+
  `<image href="./brand/monolith.svg" x="${x+w/2-12}" y="${y+h/2-12}" width="24" height="24"/>`
const diamond=(x,y,top,right,bottom,left)=>key(1024,x,y-21,...top)+key(2,x+21,y,...right)+
  key(1,x,y+21,...bottom)+key(512,x-21,y,...left)

function layout(system){
  switch(system){
    case 'NES':
      return slab(7,12,226,90,7,'#d4d5dc')+rect(13,27,214,69,4,'#30303c')+
        [31,43,55,86].map(y=>rect(76,y,80,8,4,'#666777')).join('')+
        cross(45,62,.95)+pair(116,74)+rect(162,53,61,33,5,'#d6d6dd')+
        key(2,178,69,'B',red,13)+key(1,207,69,'A',red,13)
    case 'ARCADE':
    case 'SNES':
      return shell('M49 16H191A45 45 0 1 1 157 90Q120 76 83 90A45 45 0 1 1 49 16Z','#c9c8d7')+
        shoulders(15)+cross(48,61)+at(116,66,pair(0,0),.94)+circle(191,61,36,'#838096')+
        key(512,191,39,'X',blue)+key(1,213,61,'A',red)+key(2,191,83,'B','#f5bc3a',11,dark)+key(1024,169,61,'Y','#11816b')
    case 'N64':
      return shell('M16 33Q22 10 52 16Q120 27 188 16Q218 10 224 33Q241 100 221 103Q209 106 193 72L151 69Q141 112 120 110Q99 112 89 69L47 72Q31 106 19 103Q-1 100 16 33Z','#acaec4')+
        shoulders(13)+cross(47,46,.84)+bar(4,120,12,'Z',33)+key(8,120,37,'▶',red,10)+stick(120,77)+
        key(2,153,41,'B','#128864')+key(1,169,62,'A',blue)+
        [1024,256,2048,512].map((b,i)=>key(b,[197,214,197,180][i],[28,45,62,45][i],['▲','▶','▼','◀'][i],'#ffce49',9,dark)).join('')
    case 'PS1':
      return shell('M18 48Q27 16 60 26H180Q213 16 222 48L234 91Q234 118 211 103L184 81H56L29 103Q6 118 6 91Z','#acb0c1')+
        shoulders(10,'L2','R2',2048,256)+shoulders(26,'L1','R1')+
        cross(48,62)+at(115,58,pair(0,0),.91)+circle(189,62,34,'#8a8d9d')+
        diamond(189,62,['△',dark,11,'#61efd6'],['○',dark,11,'#ff798b'],['×',dark,11,'#92c1ff'],['□',dark,11,'#ffa0e4'])
    case 'DC':
      return shell('M18 25Q35 9 69 18H171Q205 9 222 25Q247 85 215 107Q201 117 185 84L78 94L55 84Q39 117 25 107Q-7 85 18 25Z','#eceaf4')+
        shoulders(13,'L','R',2048,256)+stick(51,41)+cross(67,74,.66)+screen(95,24,50,41)+bar(8,120,78,'START',40)+
        diamond(186,55,['Y','#f4c346',11,dark],['B',blue],['A',red],['X','#188153'])
    case 'GENESIS':
      return shell('M12 49Q25 12 73 21Q120 30 167 21Q215 12 228 49Q247 106 217 105Q203 105 175 82Q120 70 65 82Q37 105 23 105Q-7 106 12 49Z','#313140')+
        cross(49,58)+bar(4,116,21,'MODE',43)+bar(8,113,55,'START',44)+
        [512,1024,2048,1,2,256].map((bit,i)=>key(bit,156+i%3*26,48-i%3*7+(i>=3?25:0),'XYZABC'[i],i<3?'#626279':'#171725',i<3?10:12)).join('')
    case 'SMS':
    case 'PCE': {
      const sms=system==='SMS'
      return slab(8,15,224,86,8,sms?'#3e3f4e':'#333140')+rect(15,25,210,4,2,sms?'#cb3842':'#f89538')+
        rect(21,35,56,56,10,'#131324')+cross(49,63,.93)+
        (sms?bar(8,117,62,'PAUSE',46):pair(119,68,'RUN'))+
        key(sms?1:2,176,66,sms?'1':'II',sms?dark:'#b32975',14)+key(sms?2:1,209,55,sms?'2':'I',sms?dark:'#b32975',14)
    }
    case 'GB':
    case 'GBC':
      return shell('M81 4H159Q165 4 165 10V87Q165 110 142 110H81Q75 110 75 104V10Q75 4 81 4Z',system==='GB'?'#d5d5c9':purple)+
        screen(83,10,74,42)+cross(96,72,.62)+key(2,130,75,'B','#ab225a',10)+key(1,152,66,'A','#ab225a',10)+
        at(117,97,pair(0,0),.88)
    case 'GBA':
    case 'GG': {
      const gba=system==='GBA'
      return shell('M11 39Q12 17 42 17H198Q228 17 229 39V73Q229 92 198 93Q120 110 42 93Q11 92 11 73Z',gba?'#5745ae':'#43475c')+
        screen(73,24,94,52)+cross(42,56,.9)+(gba?shoulders(14)+pair(120,89):bar(8,120,89,'START',41))+
        key(gba?2:1,185,62,gba?'B':'1',dark,12)+key(gba?1:2,212,50,gba?'A':'2',dark,12)
    }
    case 'A26':
      return slab(44,18,152,85,10,'#323341')+rect(50,85,140,11,3,'#a1633c')+joystick+
        key(1,69,40,'F',red,14)+bar(4,170,39,'SEL')+bar(8,170,64,'RESET',42)
  }
}

// Update only the changed parts of the illustration. Poll at display speed
// so input feedback never waits for a busy emulator worker.
export function controllerView(panel,system,actions){
  const view=panel.querySelector('.p-pad')
  const label=panel.querySelector('.p-pressed')
  const name=consoles[system]
  view.innerHTML=`<svg role="img" aria-label="${name} controller" viewBox="0 0 240 116">
    <defs><linearGradient id="pad-gloss" x2=".2" y2="1">
      <stop stop-color="#fff" stop-opacity=".24"/><stop offset=".32" stop-color="#fff" stop-opacity=".06"/>
      <stop offset="1" stop-color="#090833" stop-opacity=".2"/>
    </linearGradient></defs>${layout(system)}</svg>`
  const stick=view.querySelector('.pad-stick')
  const lever=view.querySelector('.pad-joystick')
  const controls=actions.map(([bit,title])=>{
    const node=view.querySelector(`[data-control="${bit}"]`)
    const touch=panel.querySelector(`.p-touch [data-bit="${bit}"]`)
    return {bit,title,node,touch}
  })
  let previous
  return (buttons=0,digital=0,x=0,y=0)=>{
    const state=controller_state(buttons,stick?x:0,stick?y:0,digital)
    if(previous===state)return
    const bits=state&65535
    const dx=(state<<8)>>24,dy=state>>24
    if(lever){
      const x=bits&128?7:bits&64?-7:0,y=bits&32?7:bits&16?-7:0
      lever.setAttribute('transform',`translate(${x} ${y})`)
    }
    if(stick){
      stick.setAttribute('transform',`translate(${dx/10} ${-dy/10})`)
      stick.classList.toggle('is-down',!!(dx||dy))
    }
    const active=[]
    for(const {bit,title,node,touch} of controls){
      const down=!!(bits&bit)
      if(down)active.push(title)
      if(previous===undefined||((previous^state)&bit)){
        node.classList.toggle('is-down',down)
        touch?.classList.toggle('is-down',down)
      }
    }
    if(dx||dy)active.unshift('Stick '+(dy>0?'↑':dy<0?'↓':'')+(dx>0?'→':dx<0?'←':''))
    const text=active.join(' + ')||'—'
    if(label.textContent!==text){
      label.textContent=text
      label.classList.toggle('is-down',!!state)
      label.title=text
      view.firstChild.setAttribute('aria-label',name+' controller'+(state?', pressed '+text:''))
    }
    previous=state
  }
}
