const create=()=>new Worker(new URL('./core-worker.js',import.meta.url),{type:'module'})
export async function inspectDisc(rom){
  const worker=create()
  try{
    return await new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      worker.onerror=e=>reject(Error(e.message||'Disc inspection failed'))
      worker.postMessage({rom,inspect:true})
    })
  }finally{worker.terminate()}
}
export async function coreSession(rom,id,bios,battery,iso,onCardWrite){
  const worker=create()
  let pending,paused=false,revision=0,width=320,height=240,hz,rate,system,failed
  worker.onmessage=({data})=>{
    const task=pending
    pending=null
    if(data.battery){
      battery=data.battery
      if(system==='PS1')onCardWrite?.(battery)
    }
    if(data.swapError){task?.reject(Error(data.swapError));return}
    if(data.swapped){task?.resolve(data);return}
    if(data.error){failed=Error(data.error);task?.reject(failed);return}
    if(!task)return
    if(task.revision!==revision||paused)task.resolve(null)
    else {
      if(data.width){width=data.width;height=data.height;hz=data.hz}
      task.resolve(data)
    }
  }
  worker.onerror=e=>{failed=Error(e.message||'Emulator worker failed');pending?.reject(failed);pending=null}
  const send=message=>new Promise((resolve,reject)=>{
    if(failed)return reject(failed)
    pending={resolve,reject,revision}
    worker.postMessage(message)
  })
  try{({hz,rate,system}=await send({rom,id,bios,battery,iso}))}catch(e){worker.terminate();throw e}
  return {
    system:()=>system,states:()=>false,rate:()=>rate,hz:()=>hz,width:()=>width,height:()=>height,
    battery:()=>battery||new Uint8Array(),busy:()=>!!pending,
    stepAsync:send,
    async swap(file){
      if(!paused||system!=='PS1'||!(file instanceof Blob))throw Error('Pause the PlayStation before changing discs.')
      if(pending)throw Error('The disc is still busy. Try again.')
      await send({swap:file})
      revision++
    },
    reset(){revision++;worker.postMessage({reset:true})},
    pause(value){paused=value;revision++},
    free(){worker.terminate();pending?.resolve(null);pending=null}
  }
}
