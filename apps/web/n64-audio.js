// N64 fields can arrive several times slower than the device consumes them.
// Keep one clock for the source and one for output. A phase vocoder advances
// harmonic peaks at the output rate, locking adjacent bins to the same phase
// rotation. At normal speed bypass the spectral transform entirely.
const TAU=2*Math.PI
const N=2048,H=N/4,B=N/2+1
const floats=n=>new Float32Array(n)
const wrap=a=>a-TAU*Math.round(a/TAU)

class Spectrum {
  constructor(){
    this.re=floats(N)
    this.im=floats(N)
    this.cos=floats(N/2)
    this.sin=floats(N/2)
    this.reverse=new Uint16Array(N)
    this.window=floats(N)
    for(let i=0;i<N;i++){
      if(i<N/2){
        this.cos[i]=Math.cos(TAU*i/N)
        this.sin[i]=Math.sin(TAU*i/N)
      }
      this.window[i]=.5-.5*Math.cos(TAU*i/N)
      this.reverse[i]=(this.reverse[i>>1]>>1)|((i&1)*N/2)
    }
    this.phase=floats(B)
    this.last=floats(B)
    this.power=floats(B)
    this.offset=floats(B)
    this.peaks=new Uint16Array(B)
    this.reset()
  }
  reset(){
    this.offset.fill(0)
    this.previous=undefined
  }
  fft(inverse){
    const {re,im,reverse,cos,sin}=this
    for(let i=0;i<N;i++){
      const j=reverse[i]
      if(j<=i)continue
      const x=re[i],y=im[i]
      re[i]=re[j];im[i]=im[j];re[j]=x;im[j]=y
    }
    for(let half=1;half<N;half*=2){
      const stride=N/(half*2)
      for(let base=0;base<N;base+=half*2){
        for(let j=0;j<half;j++){
          const a=base+j,b=a+half
          const c=cos[j*stride],s=inverse?sin[j*stride]:-sin[j*stride]
          const x=c*re[b]-s*im[b],y=c*im[b]+s*re[b]
          re[b]=re[a]-x; im[b]=im[a]-y
          re[a]+=x; im[a]+=y
        }
      }
    }
  }
  stretch(position){
    const {re,im,last,offset,phase,power,peaks}=this
    const step=position-this.previous
    this.previous=position
    im.fill(0)
    this.fft(false)
    let n=0,total=0,flux=0
    for(let k=0;k<B;k++){
      const p=re[k]*re[k]+im[k]*im[k]
      phase[k]=Math.atan2(im[k],re[k])
      total+=p
      flux+=Math.max(0,p-power[k])
      power[k]=p
    }
    // A new attack needs its original phase relationships.
    const attack=flux>total*.76||!(step>0)||total<1e-7
    for(let k=1;k<B-1;k++){
      if(power[k]>power[k-1]&&power[k]>=power[k+1]&&power[k]>total*1e-9)
        peaks[n++]=k
    }
    if(attack||!n){
      offset.fill(0)
    }else{
      let start=1
      for(let i=0;i<n;i++){
        const peak=peaks[i],omega=TAU*peak/N
        const delta=wrap(phase[peak]-last[peak]-step*omega)
        const angle=wrap(offset[peak]+(H-step)*(omega+delta/step))
        const c=Math.cos(angle),s=Math.sin(angle)
        const end=i+1<n?((peak+peaks[i+1])>>1)+1:B-1
        for(let k=start;k<end;k++){
          offset[k]=angle
          const x=re[k],y=im[k]
          re[k]=re[N-k]=x*c-y*s
          im[k]=x*s+y*c;im[N-k]=-im[k]
        }
        start=end
      }
    }
    last.set(phase)
    this.fft(true)
  }
}

class N64Stream extends AudioWorkletProcessor {
  constructor({processorOptions:{rate}}){
    super()
    this.rate=rate
    this.ratio=rate/sampleRate
    this.ring=floats(32768)
    this.mask=this.ring.length-1
    this.spectrum=new Spectrum()
    this.mix=floats(N)
    this.block=floats(H)
    this.underruns=this.dropped=this.played=this.reportAt=this.peak=0
    this.reset()
    this.port.onmessage=({data})=>{
      if(data.flush){this.reset();return}
      this.speed=Math.max(.045,Math.min(1,data.speed||1))
      for(const v of data.pcm)this.ring[this.end++&this.mask]=Number.isFinite(v)?v:0
      if(this.end-this.cursor>this.rate*.24){
        this.dropped++
        this.cursor=this.end-this.rate*.10
        this.spectrum.reset()
      }
    }
  }
  reset(){
    this.end=this.cursor=0
    this.speed=1
    this.pos=H
    this.active=this.stretching=false
    this.block.fill(0)
    this.mix.fill(0)
    this.spectrum.reset()
  }
  refill(){
    const queued=(this.end-this.cursor)/this.rate
    const window=N/sampleRate
    if(!this.active){
      if(queued<window+.052)return false
      this.active=true
    }
    if(queued<window+.001){
      this.active=false
      this.underruns++
      for(let i=0;i<H;i++)this.block[i]=this.mix[i]*(1-i/H)
      this.mix.fill(0)
      this.spectrum.reset()
      this.pos=0
      return true
    }
    const target=window+.026+.036*this.speed
    let tempo=Math.min(1.12,Math.max(.04,this.speed+5*(queued-target)))
    // Hysteresis prevents small packet-timing variations from repeatedly
    // switching processing modes. Consume one input sample per output at 1x.
    if(this.speed>.94&&queued>target-.022&&queued<target+.043)tempo=1
    // When a field takes unusually long, ease off before exhausting the
    // readable samples. The lower bound still drains a stalled stream.
    const reserve=queued-window-.001
    if(reserve<.04)tempo=Math.min(tempo,Math.max(.04,reserve*reserve*625))
    const {spectrum,ratio,mix,ring,mask}=this
    const stretching=tempo!==1
    if(!stretching&&this.stretching)spectrum.reset()
    this.stretching=stretching
    for(let i=0;i<N;i++){
      const p=this.cursor+i*ratio,j=Math.floor(p)
      const a=ring[j&mask]
      spectrum.re[i]=(a+(ring[(j+1)&mask]-a)*(p-j))*spectrum.window[i]
    }
    if(stretching)spectrum.stretch(this.cursor/ratio)
    // Four period-shifted squared Hann windows sum to 1.5.
    const scale=stretching?1/(N*1.5):1/1.5
    for(let i=0;i<N;i++)mix[i]+=spectrum.re[i]*spectrum.window[i]*scale
    for(let i=0;i<H;i++)this.block[i]=Math.max(-1,Math.min(1,mix[i]))
    mix.copyWithin(0,H)
    mix.fill(0,N-H)
    this.cursor+=H*tempo*ratio
    this.pos=0
    return true
  }
  process(_,outputs){
    const out=outputs[0][0]
    for(let i=0;i<out.length;i++){
      if(this.pos===H&&!this.refill())break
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
registerProcessor('quartz-n64',N64Stream)
