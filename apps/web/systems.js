import release from './public-media.js'
// Keys are the stable system codes emitted by the Rust adapter.
export const consoles = {
  ARCADE:'Arcade', A26:'Atari 2600', NES:'Nintendo Entertainment System', GB:'Game Boy', GBC:'Game Boy Color',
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

// The 720-frame WASM check found no picture on these revisions.
// Keep the launcher available. Repeat the check when updating RustyN64.
export const mupenGames=new Set([
  '5e9d7168e5786ba1bd4b643431ba7100ff3d7a09e558acae15438d426c0f34df', // 1080 Snowboarding
  '60f0117bd8e48f8049a72f5b8bd0957f08282f2b687f0a1fea71f4597dfd4c4a', // Bakuretsu Muteki Bangaioh
  '9ec37fba6890362eba86fb855697a9cff1519275531b172083a1a6a045483583', // Banjo-Tooie
  'c5b7cf3523de025e3f18e2c8df2deb0eced5613e7c46cb8c6c5a4f22644ead3f', // BattleTanx
  '88268ce770ff39f2ca839848b842c87866df6c5ddaf775f180b2522c18ff6221', // BattleTanx - Global Assault
  '7de1a8fb2a9558cfc3d9ad4497df698c1e89cf7095ac1531557df2af40ba8bcf', // Diddy Kong Racing
  'b6347d9f1f75d38a88d829b4f80b1acf0d93344170a5fbe9546c484dae416ce3', // Donkey Kong 64
  '2bbfe0cfc6aff7b623ae53673b8f91e9008cc5749fe07920712e0d0f9abe3fc5', // Duck Dodgers Starring Daffy Duck
  '6e127e592f098a28c92d2032d71c56af1412e5dd189fe792d9238b12a0928c59', // Indiana Jones and the Infernal Machine
  '159dde164c475976a3e527fbb20978431d4765f2c63019b3530c3aa8772595aa', // Jet Force Gemini
  'f80cae340efadf5725cd0f75441addb9186be9860267595be2b4a2d317b05f8a', // Killer Instinct Gold
  'a08cbd6a4f40d15cbd8bcdee644f80cdfb843e06d569d1334bcd49f23262855a', // Mario Party 3
  '32e3056e854bda2e1d79ce5d050548ffcdef51003aacb0a0fd0328c70eff31b2', // Pilotwings 64
  '83c4964d513718e99cd3569bc33108308cee983eb24bf057c25b366a9160f92c', // San Francisco Rush 2049
  'da1a8af84f16ff385271704ca31673b0aa2343f40bc9cd95eac0bdf20676ca27', // Shadow Man
  '4813551d01d3a3474df3a51f84c31059cd2a9d1eeae7885dda51a88ee6b9f88d', // Star Wars - Rogue Squadron
  '8d6f85683b630e25385619af37197d48279366f6609bb6edc1201ff24c08b757', // Star Wars Episode I - Racer
  '5dfbae59e4a3860b740ccbb28f33aad624315e30bfca6d60abd62d12a89e0089', // Turok - Rage Wars
  'cb62df8e8085fc1828b943723b2cd164aeabbe53b2940314189d4133233dfb86', // Turok 2 - Seeds of Evil
  '9ac5a8049d6c0dce16fd0ac2898fb42fec42455ca8497d3244de215df1e6e096', // Turok 3 - Shadow of Oblivion
  'fc561fce443010b114cc8ea41226772b7b2a2d33055be163fad91ac9c3b096cb', // WWF No Mercy
])
export const dspGames=new Set([
  '03d0127f5de3237e22ad00de0c20763274da7b71142dde693240ac96d10983a3',
  '2ada8919688087be60a6a48cace8f877add60c45d2e5d09e2442faa55be62a49',
  '6be49983976564f1fd9eff2f14f5bb41d3a0ff48573e39318088ecce286aca62',
])
export function n64Notice(id){
  return mupenGames.has(id)
    ? 'Runs with Mupen64Plus-Next. WebGL 2 required.'
    : 'Experimental N64 core. Games may run slowly or stop during boot.'
}

export function bindings(system) {
  if(system==='PS1')return [[1,'Cross','J'],[2,'Circle','K'],[4,'Select','Shift'],[8,'Start','Enter'],
    [512,'Square','U'],[1024,'Triangle','Y'],[4096,'L1','Q'],[8192,'R1','E'],[2048,'L2','I'],[256,'R2','L']]
  if(system==='DC')return [[1,'A','J'],[2,'B','K'],[8,'Start','Enter'],[512,'X','U'],[1024,'Y','Y'],[2048,'L','I'],[256,'R','L']]
  if(system==='N64')return [[1,'A','J'],[2,'B','K'],[4,'Z','Shift'],[8,'Start','Enter'],
    [256,'C→','L'],[512,'C←','U'],[1024,'C↑','Y'],[2048,'C↓','I'],[4096,'L','Q'],[8192,'R','E']]
  if(system==='ARCADE')return [[1,'A','J'],[2,'B','K'],[4,'Coin','Shift'],[8,'Start','Enter'],[512,'X','U'],[1024,'Y','Y'],[4096,'L','Q'],[8192,'R','E']]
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
