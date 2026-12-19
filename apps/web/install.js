// Register only on the public build. The private library and ROM routes stay outside the cache.
const install=document.getElementById('install')
const standalone=matchMedia('(display-mode: standalone)')
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
let invitation
function visibility(){
  install.hidden=!!(navigator.standalone||standalone.matches||(!invitation&&!matchMedia('(pointer:coarse),(max-width:720px)').matches))
}
window.addEventListener('beforeinstallprompt',e=>{
  e.preventDefault()
  invitation=e
  visibility()
})
window.addEventListener('appinstalled',()=>{invitation=null;install.hidden=true})
standalone.addEventListener?.('change',visibility)
visibility()
export function setupInstallation(dialog,release){
  if(release.library&&isSecureContext&&'serviceWorker' in navigator){
    navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{})
  }
  install.onclick=async()=>{
    if(invitation){
      const request=invitation
      invitation=null
      await request.prompt()
      if((await request.userChoice).outcome==='accepted')install.hidden=true
      return
    }
    const steps=ios?
      'In Safari, tap Share and choose <b>Add to Home Screen</b>. Turn on <b>Open as Web App</b> if shown, then tap <b>Add</b>.':
      'Open your browser menu and choose <b>Add to Home screen</b> or <b>Install app</b>. On iPhone, use Share in Safari.'
    dialog('Install Quartz','<p>'+steps+'</p><p>Open Quartz from your Home Screen. Touch controls appear when a game starts. Cloud games and Internet Archive titles still need a connection.</p><div class="buttons"><button class="primary" data-close>Got it</button></div>')
  }
}
