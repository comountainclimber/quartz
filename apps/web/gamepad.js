// One input stream follows the player across the library, pause menu and game.
// Browser objects stay here. Quartz Rust owns mappings, stick thresholds,
// held buttons, menu commands and repeat timing.
import { GamepadInput } from './pkg/quartz.js'

let device, decoder
export function connectedPad(){
  try {
    const pads=navigator.getGamepads?.()
    if(!pads)return
    let first
    for(const pad of pads){
      if(!pad?.connected || pad.mapping!=='standard')continue
      if(pad.index===device?.index && pad.id===device?.id)return pad
      first??=pad
    }
    return first
  }catch{return undefined}
}

export function configurePad(order,mask,analog){
  decoder??=new GamepadInput()
  if(!decoder.configure(Uint8Array.from(order),mask,analog))throw Error('Invalid controller profile')
}

export function consumePad(){decoder?.consume_held()}

export function pollPad(now){
  decoder??=new GamepadInput()
  const pad=connectedPad()
  const lost=!!device && (!pad || device.index!==pad.index || device.id!==pad.id)
  if(lost)decoder.poll(0,0,0,0,0,now)
  device=pad
  if(!pad)return {lost,input:0}
  let pressed=0
  for(let i=0;i<Math.min(pad.buttons.length,17);i++){
    if(pad.buttons[i]?.pressed)pressed|=1<<i
  }
  const [lx=0,ly=0,rx=0,ry=0]=pad.axes
  const input=decoder.poll(pressed,lx,ly,rx,ry,now)
  if(lost)consumePad()
  return {lost,pad,input,command:decoder.command(),capture:decoder.capture()}
}
