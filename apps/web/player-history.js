// History stays in memory. Restore the checkpoint immediately before the
// recorded input, then run that input once to regenerate the video buffer.
export function rewindBuffer(machine,stats) {
  const limit=24*1024*1024
  const interval=12
  let remaining=0
  const records=[]
  stats.rewindBytes=stats.rewindSteps=0
  function trim(item){stats.rewindBytes-=item.data.byteLength;stats.rewindSteps=records.length}
  return {
    clear(){records.length=0;remaining=stats.rewindBytes=stats.rewindSteps=0},
    record(input){
      if(remaining-->0)return
      remaining=interval-1
      const data=machine.save(Date.now())
      if(data.byteLength>limit)throw new Error('State exceeds rewind budget')
      while(records.length>=50||stats.rewindBytes+data.byteLength>limit)trim(records.shift())
      records.push({data,input})
      stats.rewindBytes+=data.byteLength
      stats.rewindSteps=records.length
    },
    back(count=1){
      if(!records.length)return false
      let item
      do{item=records.pop();trim(item)}while(--count>0&&records.length)
      machine.restore(item.data)
      machine.step(item.input)
      remaining=interval-1
      return true
    }
  }
}
