// Bounded mono queue. Normal playback uses linear sample-rate conversion.
// When the emulator falls behind, overlap adjacent, phase-matched windows
// rather than lowering the pitch or restarting an AudioBuffer every field.
class QuartzStream extends AudioWorkletProcessor {
  constructor({processorOptions:{rate}}){
    super()
    this.rate=rate
    this.ratio=rate/sampleRate
    this.ring=new Float32Array(32768)
    this.mask=this.ring.length-1
    this.hop=Math.round(sampleRate*.010)
    this.tail=new Float32Array(this.hop)
    this.block=new Float32Array(this.hop)
    this.underruns=this.dropped=this.played=this.reportAt=this.peak=0
    this.reset()
    this.port.onmessage=({data})=>{
      if(data.flush){this.reset();return}
      this.speed=data.speed
      for(const v of data.pcm)this.ring[this.end++&this.mask]=Number.isFinite(v)?Math.max(-1,Math.min(1,v)):0
      if(this.end-this.cursor>this.rate*.24){
        this.dropped++
        this.cursor=this.end-this.rate*.10
      }
    }
  }
  reset(){
    this.end=this.cursor=this.speed=0
    this.pos=this.hop
    this.active=false
    this.tail.fill(0)
    this.block.fill(0)
  }
  at(index){
    const i=Math.floor(index)
    const a=this.ring[i&this.mask]
    return a+(this.ring[(i+1)&this.mask]-a)*(index-i)
  }
  refill(){
    const queued=(this.end-this.cursor)/this.rate
    if(!this.active){
      if(queued<.080)return false
      this.active=true
    }
    if(queued<.021){
      this.active=false
      this.underruns++
      // Decay the previous overlap before waiting for a fresh prebuffer.
      for(let i=0;i<this.hop;i++)this.block[i]=this.tail[i]*(1-i/this.hop)
      this.tail.fill(0)
      this.pos=0
      return true
    }
    const hop=this.hop*this.ratio
    // Limit wall-clock lag when each 16 ms of PCM takes much longer
    // to arrive. Keep at least a window and one packet in reserve.
    const target=.048+.037*this.speed
    const tempo=Math.min(1.08,Math.max(.06,this.speed+(queued-target)*4))
    const straight=Math.abs(tempo-1)<.12&&queued>.055&&queued<.13
    let start=this.cursor
    if(!straight){
      // Find a short segment similar to the outgoing tail. Bound both the
      // search and the work per audio quantum. Never advance beyond input.
      const radius=Math.floor(this.rate*.005)
      const low=Math.max(0,Math.floor(start-radius))
      const high=Math.min(this.end-Math.ceil(hop*2)-2,Math.floor(start+radius))
      let best=Infinity
      for(let s=low;s<=high;s+=3){
        let error=0
        for(let i=0;i<this.hop;i+=12){
          const d=this.tail[i]-this.ring[Math.floor(s+i*this.ratio)&this.mask]
          error+=d*d
          if(error>=best)break
        }
        if(error<best){best=error;start=s}
      }
    }
    for(let i=0;i<this.hop;i++){
      const pos=start+i*this.ratio
      const f=i/this.hop
      this.block[i]=this.tail[i]*(1-f)+this.at(pos)*f
      this.tail[i]=this.at(pos+hop)
    }
    this.pos=0
    this.cursor+=hop*(straight?1:tempo)
    return true
  }
  process(_,outputs){
    const out=outputs[0][0]
    for(let i=0;i<out.length;i++){
      if(this.pos===this.hop&&!this.refill())break
      out[i]=this.block[this.pos++]
      this.peak=Math.max(this.peak,Math.abs(out[i]))
      this.played++
    }
    this.reportAt+=out.length
    if(this.reportAt>=sampleRate/4){
      this.port.postMessage({audioQueueMs:(this.end-this.cursor)*1000/this.rate,
        underruns:this.underruns,audioTrims:this.dropped,audioPlayed:this.played,audioPeak:this.peak})
      this.reportAt=this.peak=0
    }
    return true
  }
}
registerProcessor('quartz-stream',QuartzStream)
