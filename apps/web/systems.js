import release from './public-media.js'
// Keys are the stable system codes emitted by the Rust adapter.
export const consoles = {
  A26:'Atari 2600', NES:'Nintendo Entertainment System', GB:'Game Boy', GBC:'Game Boy Color',
  GBA:'Game Boy Advance', SNES:'Super Nintendo', N64:'Nintendo 64', PS1:'PlayStation', DC:'Dreamcast', SMS:'Master System',
  GG:'Game Gear', GENESIS:'Genesis', PCE:'TurboGrafx-16'
}
// Match exact cartridge revisions in both the local and public catalog.
const peripherals=new Map([
  ['21363eb5ea5ce8fde85942948212f0ebca62ddd75d9d92238f989ddf8e8de308','paddle'],
  ['1a52cdf8d3426b5872ffb9616dfa5d9e6e35aeb6db32c8a58da972980fe69f71','paddle'],
  ['9baaaa1fda31bfb5a307ed8b8e14ed7972f6f2a01e188edccae65fbf80c0433a','paddle'],
  ['cc1e51048e1cec1c196e823c66435543c7c442272679b0dcc4ea26aae1a6dc9e','paddle'],
  ['6cf412aeb1ec60da1a401019d95dee1e76f0297154a7f06b55fb1657a71ed44f','tilt'],
  ['ee1f05e0dde1ca1c3711cc7efddc40e13418b45edc213f70521284444ff87605','gyro'],
])
export function controllerProfile(game){
  const device=peripherals.get(game.id)
  if(!device || game.source==='catalog')return game
  const controls={
    paddle:'Use Left and Right to turn the paddle. Press Enter to reset and J to fire.',
    tilt:'Use the arrow keys or the D-pad to tilt. Release to level the cartridge.',
    gyro:'Use Left and Right to rotate. Release both during calibration.'
  }
  return {...game,device,controls:controls[device],unavailable:undefined,compatibility:undefined}
}

export function bindings(system) {
  if(system==='PS1')return [[1,'Cross','J'],[2,'Circle','K'],[4,'Select','Shift'],[8,'Start','Enter'],
    [512,'Square','U'],[1024,'Triangle','Y'],[4096,'L1','Q'],[8192,'R1','E'],[2048,'L2','I'],[256,'R2','L']]
  if(system==='DC')return [[1,'A','J'],[2,'B','K'],[8,'Start','Enter'],[512,'X','U'],[1024,'Y','Y'],[2048,'L','I'],[256,'R','L']]
  if(system==='N64')return [[1,'A','J'],[2,'B','K'],[4,'Z','Shift'],[8,'Start','Enter'],
    [256,'C→','L'],[512,'C←','U'],[1024,'C↑','Y'],[2048,'C↓','I'],[4096,'L','Q'],[8192,'R','E']]
  if(system==='A26')return [[1,'Fire','J'],[4,'Select','Shift'],[8,'Reset','Enter']]
  const sega=system==='GENESIS', pce=system==='PCE', sms=system==='SMS', numbered=sms||system==='GG'
  const keys=[[1,pce?'I':numbered?'1':'A','J'],[2,pce?'II':numbered?'2':'B','K'],
    [4,sega?'Mode':'Select','Shift'],[8,pce?'Run':sms?'Pause':'Start','Enter']]
  if(sega)keys.push([256,'C','L'],[2048,'Z','I'])
  if(sega||system==='SNES')keys.push([512,'X','U'],[1024,'Y','Y'])
  if(['GBA','SNES'].includes(system))keys.push([4096,'L','Q'],[8192,'R','E'])
  return keys
}
// Keep firmware local to the page. Prompt only on an explicit launch/import.
const firmware=new Map()
export const hasReplacement=kind=>Boolean(release.firmware?.[kind])
export async function localFirmware(kind,choose=false) {
  if(!choose&&firmware.has(kind))return firmware.get(kind)
  if(!choose&&hasReplacement(kind)){
    const res=await fetch('./firmware/'+kind.toLowerCase()+'.bin',{credentials:'omit'})
    if(!res.ok)throw Error('Could not load the replacement BIOS. Choose a local BIOS in Storage.')
    const bytes=new Uint8Array(await res.arrayBuffer())
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
    if(hash!==release.firmware[kind])throw Error('BIOS verification failed.')
    firmware.set(kind,bytes)
    return bytes
  }
  const gba=kind==='GBA'
  if(!gba && kind!=='PS1' && !/^DSP-[1-4]$/.test(kind))return Promise.reject(Error('Unknown firmware type.'))

  const size=kind==='PS1'?524288:gba?16384:8192
  const label=kind==='PS1'?'PlayStation BIOS':gba?'Game Boy Advance BIOS':'SNES '+kind+' firmware'
  return new Promise((resolve,reject)=>{
    const input=document.createElement('input')
    input.type='file'
    input.accept='.bin,.bios,.rom'
    input.oncancel=()=>reject(Error('Choose a local '+size/1024+' KiB '+label+' file to play.'))
    input.onchange=async()=>{
      try {
        const f=input.files[0]
        if(f?.size!==size)throw Error('Choose a '+size/1024+' KiB '+label+' file.')
        const bytes=new Uint8Array(await f.arrayBuffer())
        firmware.set(kind,bytes)
        resolve(bytes)
      } catch(e){reject(e)}
    }
    input.click()
  })
}

// Space aliases a real pad input. Games can assign different actions to it.
export function spaceButton(system,id){
  const fallback=({GENESIS:256,SNES:2,SMS:2,GG:2})[system]||1
  let custom
  try{custom=Number(localStorage.getItem('quartz.space.'+id))}catch{}
  return bindings(system).find(([bit])=>bit===custom&&bit!==4&&bit!==8)||
    bindings(system).find(([bit])=>bit===fallback)
}
