import { default_pad } from './pkg/quartz.js'
const keyOrder=['KeyJ','KeyK','ShiftLeft','Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',
                'KeyL','KeyU','KeyY','KeyI','KeyQ','KeyE']
const aliases={1:'KeyX',2:'KeyZ',256:'KeyC',4:'ShiftRight',16:'KeyW',32:'KeyS',64:'KeyA',128:'KeyD'}
const padNames=['South','East','West','North','LB','RB','LT','RT','Back','Start','L3','R3','D-pad ↑','D-pad ↓','D-pad ←','D-pad →']
export function padLabel(index) {return padNames[index] || 'Button '+index}
export function keyLabel(code){
  return code.replace(/^Key|^Digit/,'').replace(/^Arrow/,'').replace(/Shift(Left|Right)/,'Shift')
}
export function assignable(code){
  return /^(Key[A-Z]|Digit[0-9]|Arrow(Left|Right|Up|Down)|Shift(Left|Right)|Enter|Backspace|Comma|Period|Slash|Semicolon|Quote|Minus|Equal|BracketLeft|BracketRight|Numpad[0-9])$/.test(code) &&
    !['KeyF','KeyP','KeyR'].includes(code)
}
// Keep a single owner for a primary binding. Swapping assignments leaves
// the displaced action playable. Arrow keys have secondary WASD aliases.
export function controls(system,actions){
  const padOrder=Array.from(default_pad(system==='N64'))
  const cache='quartz.controls.v1.'+system
  const indices=actions.map(([bit])=>Math.log2(bit))
  let key=keyOrder.slice(),pad=padOrder.slice()
  try{
    const saved=JSON.parse(localStorage.getItem(cache))
    const valid=(array,ok)=>Array.isArray(array)&&array.length===padOrder.length&&
      indices.every(i=>ok(array[i]))&&new Set(indices.map(i=>array[i])).size===indices.length
    if(valid(saved.key,assignable))key=saved.key
    if(valid(saved.pad,i=>Number.isInteger(i)&&i>=0&&i<16))pad=saved.pad
  }catch{}
  return {
    get pad(){return pad},
    get key(){return key},
    keys(){
      const map=Object.create(null)
      for(const [bit] of actions){
        if(aliases[bit])map[aliases[bit]]=bit
        // Keep existing saved profiles usable with either hand arrangement.
        const index=Math.log2(bit)
        if([1,2,256].includes(bit)&&key[index]===aliases[bit])map[keyOrder[index]]=bit
      }
      for(const [bit] of actions)map[key[Math.log2(bit)]]=bit
      return map
    },
    assign(kind,index,value){
      const bank=kind==='key'?key:pad
      const existing=indices.find(i=>bank[i]===value)
      if(existing!==undefined)bank[existing]=bank[index]
      bank[index]=value
      this.save()
    },
    reset(){
      key=keyOrder.slice();pad=padOrder.slice()
      this.save()
    },
    save(){localStorage.setItem(cache,JSON.stringify({key,pad}))}
  }
}
