import { machine } from './discovery.js'
import { consoles } from './systems.js'

const shelf=document.getElementById('hardware')
for(const [id,name] of Object.entries(consoles)){
  const specimen=document.createElement('div')
  specimen.innerHTML=machine(id)+'<small>'+(id==='NES'?'NES':name)+'</small>'
  shelf.append(specimen)
}
