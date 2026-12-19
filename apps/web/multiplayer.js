// Play with friends. The host keeps running the emulator and streams its canvas
// and audio to each guest over WebRTC. Guests send controller samples back.
// Only session descriptions and ICE candidates pass through a signalling
// service; see docs/MULTIPLAYER.md.
const ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const ICE={iceServers:[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}]}
const PEER_SERVER='wss://0.peerjs.com/peerjs?key=peerjs'
export const CODE=/^[A-HJ-NP-Z2-9]{6}$/
const SAMPLE=8

export function roomCode(){
  const bytes=crypto.getRandomValues(new Uint8Array(6))
  return Array.from(bytes,b=>ALPHABET[b%32]).join('')
}
export const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>ALPHABET[b%32]).join('')
export function inviteLink(code,gameId,from){
  const url=new URL('./',location.href)
  if(gameId)url.searchParams.set('game',gameId)
  url.searchParams.set('room',code)
  // The host's name lets the link preview say who is inviting.
  if(from&&from!=='Host')url.searchParams.set('from',from.slice(0,24))
  return url.href
}
// Controller ports per console. Guests beyond these watch.
export function ports(system,retro){
  if(system==='N64')return 4
  if(['NES','SNES','GENESIS','PS1','ARCADE'].includes(system))return retro&&system==='SNES'?1:2
  return 1
}
export function displayName(){
  try{return localStorage.getItem('quartz.name')||''}catch{return ''}
}
export function rememberName(name){try{localStorage.setItem('quartz.name',name)}catch{}}

// Signalling. The mailbox is the project's own serverless function. Without a
// configured store it answers 503 and the public PeerJS server relays instead.
async function mailboxAvailable(){
  try{
    const r=await fetch('./api/room',{cache:'no-store'})
    return r.ok&&(await r.json()).signalling==='mailbox'
  }catch{return false}
}
function mailbox(code,me){
  let after=0,closed=false,timer,interval=300,listener=()=>{},chain=Promise.resolve()
  async function poll(){
    if(closed)return
    try{
      const r=await fetch('./api/room?code='+code+'&after='+after,{cache:'no-store'})
      if(r.ok){
        const {messages,next}=await r.json()
        after=next
        for(const m of messages)if(!closed&&(m.to===me||m.to==='*')&&m.from!==me)listener(m)
      }
    }catch{}
    if(!closed)timer=setTimeout(poll,interval)
  }
  poll()
  return {
    kind:'mailbox',
    send(to,type,payload){
      chain=chain.then(()=>fetch('./api/room',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({code,from:me,to,type,payload})}))
        .then(r=>r.ok,()=>false)
      return chain
    },
    listen(fn){listener=fn},
    idle(value){interval=value?1500:300},
    close(){closed=true;clearTimeout(timer)}
  }
}
function peerRelay(code,me,isHost){
  const id='quartz-'+code+(isHost?'':'-'+me)
  const peer=src=>src==='quartz-'+code?'host':String(src||'').startsWith('quartz-'+code+'-')?src.slice(code.length+8):src
  let listener=()=>{},closed=false,beat
  const ready=new Promise((resolve,reject)=>{
    const ws=new WebSocket(PEER_SERVER+'&id='+id+'&token='+randomId())
    const timeout=setTimeout(()=>reject(Error('Signalling service unavailable')),12000)
    ws.onopen=()=>{beat=setInterval(()=>ws.send(JSON.stringify({type:'HEARTBEAT'})),5000)}
    ws.onerror=()=>reject(Error('Signalling service unavailable'))
    ws.onclose=()=>{clearInterval(beat);if(!closed)listener({type:'lost',from:'*'})}
    ws.onmessage=({data})=>{
      let m
      try{m=JSON.parse(data)}catch{return}
      if(m.type==='OPEN'){clearTimeout(timeout);resolve(ws)}
      else if(m.type==='ID_TAKEN'){clearTimeout(timeout);reject(Error(isHost?'That room code is in use. Try again.':'Could not join'))}
      else if(m.type==='EXPIRE')listener({type:'expire',from:'*'})
      else if(m.type==='ERROR')listener({type:'error',from:'*',payload:m.payload})
      else if(m.payload?.kind==='quartz')listener({from:peer(m.src),to:me,type:m.payload.type,payload:m.payload.payload})
    }
  })
  return {
    kind:'peer',ready,
    async send(to,type,payload){
      if(to==='*')return
      const ws=await ready
      if(closed)return
      ws.send(JSON.stringify({type:'OFFER',dst:to==='host'?'quartz-'+code:'quartz-'+code+'-'+to,payload:{kind:'quartz',type,payload}}))
    },
    listen(fn){listener=fn},
    idle(){},
    close(){closed=true;clearInterval(beat);ready.then(ws=>ws.close(),()=>{})}
  }
}
async function signalling(code,me,isHost){
  if(await mailboxAvailable())return mailbox(code,me)
  const relay=peerRelay(code,me,isHost)
  await relay.ready
  return relay
}

function packSample(seq,b,s,x,y){
  const view=new DataView(new ArrayBuffer(SAMPLE))
  view.setUint16(0,seq&65535);view.setUint16(2,b&65535);view.setUint16(4,s&65535)
  view.setInt8(6,Math.round(Math.max(-1,Math.min(1,x||0))*127));view.setInt8(7,Math.round(Math.max(-1,Math.min(1,y||0))*127))
  return view.buffer
}
function unpackSample(buffer){
  const view=new DataView(buffer)
  return {seq:view.getUint16(0),b:view.getUint16(2),s:view.getUint16(4),x:view.getInt8(6)/127,y:view.getInt8(7)/127}
}
const after=(a,b)=>((a-b)&65535)<32768&&a!==b

// The host side. `slots` is the number of controller ports on this console.
export async function hostRoom({game,system,slots,name}){
  const code=roomCode()
  const guests=new Map()
  let hostSlot=1,paused=false,closed=false,canvas=null,stream=null,audioTrack=null,listener=()=>{}
  const signal=await signalling(code,'host',true)
  const state=()=>({code,kind:signal.kind,slots,players:[{id:'host',name,slot:hostSlot,host:true},
    ...[...guests.values()].filter(g=>g.ready).map(g=>({id:g.id,name:g.name,slot:g.slot,ping:g.ping}))]})
  const notify=detail=>listener(state(),detail)
  const send=(guest,message)=>{if(guest.control?.readyState==='open')guest.control.send(JSON.stringify(message))}
  const broadcast=message=>{for(const guest of guests.values())send(guest,message)}
  const roster=()=>{const players=state().players;broadcast({t:'roster',players,paused});notify()}
  const freeSlot=()=>{
    const taken=new Set([hostSlot,...[...guests.values()].map(g=>g.slot)])
    for(let i=1;i<=slots;i++)if(!taken.has(i))return i
    return null
  }
  function tracks(){
    if(!canvas)return []
    if(!stream||stream.getVideoTracks()[0]?.readyState==='ended'||stream.canvas!==canvas){
      stream?.getVideoTracks().forEach(t=>t.stop())
      stream=canvas.captureStream(60)
      stream.canvas=canvas
      for(const track of stream.getVideoTracks())track.contentHint='motion'
    }
    const list=[...stream.getVideoTracks()]
    if(audioTrack)list.push(audioTrack)
    return list
  }
  async function attach(pc){
    for(const track of tracks()){
      const transceiver=pc.getTransceivers().find(t=>t.receiver.track?.kind===track.kind)
      if(!transceiver)continue
      transceiver.direction='sendonly'
      await transceiver.sender.replaceTrack(track)
      if(track.kind==='video'){
        try{
          const params=transceiver.sender.getParameters()
          params.degradationPreference='maintain-framerate'
          if(params.encodings?.length)params.encodings[0].maxBitrate=6_000_000
          await transceiver.sender.setParameters(params)
        }catch{}
      }
    }
  }
  function drop(id,reason){
    const guest=guests.get(id)
    if(!guest)return
    guests.delete(id)
    if(reason)send(guest,{t:'end',reason})
    setTimeout(()=>guest.pc.close(),200)
    roster()
  }
  async function offer(from,sdp){
    guests.get(from)?.pc.close()
    const guest={id:from,name:'Friend',slot:null,ready:false,latest:{b:0,s:0,x:0,y:0},seq:-1,ping:null,queue:[],pc:new RTCPeerConnection(ICE),pinged:0}
    guests.set(from,guest)
    const {pc}=guest
    pc.onicecandidate=({candidate})=>{if(candidate)signal.send(from,'ice',candidate.toJSON())}
    pc.onconnectionstatechange=()=>{
      console.debug('Quartz room guest',from,pc.connectionState,pc.iceConnectionState)
      if(['failed','closed','disconnected'].includes(pc.connectionState)&&guests.get(from)===guest)drop(from)
    }
    pc.oniceconnectionstatechange=()=>console.debug('Quartz room ice',from,pc.iceConnectionState)
    pc.ondatachannel=({channel})=>{
      if(channel.label==='input'){
        channel.binaryType='arraybuffer'
        channel.onmessage=({data})=>{
          if(!(data instanceof ArrayBuffer)||data.byteLength<SAMPLE)return
          const sample=unpackSample(data)
          if(guest.seq>=0&&!after(sample.seq,guest.seq))return
          guest.seq=sample.seq;guest.latest=sample
        }
      }else if(channel.label==='control'){
        guest.control=channel
        channel.onmessage=({data})=>{
          let m
          try{m=JSON.parse(data)}catch{return}
          if(m.t==='hello'){
            guest.name=String(m.name||'Friend').slice(0,24)||'Friend'
            guest.slot=freeSlot();guest.ready=true
            send(guest,{t:'welcome',you:from,game,system,slots,paused})
            roster()
          }else if(m.t==='name'){guest.name=String(m.name||'Friend').slice(0,24)||'Friend';roster()}
          else if(m.t==='ping')send(guest,{t:'pong',at:m.at})
          else if(m.t==='pong'){guest.ping=Math.round(performance.now()-m.at);notify('ping')}
        }
        channel.onclose=()=>{if(guests.get(from)===guest)drop(from)}
      }
    }
    try{
      await pc.setRemoteDescription({type:'offer',sdp})
      for(const candidate of guest.queue)await pc.addIceCandidate(candidate).catch(()=>{})
      guest.queue=null
      await attach(pc)
      const answer=await pc.createAnswer()
      await pc.setLocalDescription(answer)
      signal.send(from,'answer',answer.sdp)
    }catch(e){console.warn('Quartz room offer failed',e);drop(from)}
  }
  signal.listen(m=>{
    if(closed)return
    if(m.type==='offer')offer(m.from,m.payload)
    else if(m.type==='ice'){
      const guest=guests.get(m.from)
      if(!guest)return
      if(guest.queue)guest.queue.push(m.payload)
      else guest.pc.addIceCandidate(m.payload).catch(()=>{})
    }else if(m.type==='lost'){listener({...state(),error:'Signalling connection lost. New friends cannot join.'})}
  })
  if(await signal.send('*','open',{game,system})===false){
    signal.close()
    throw Error('The room service is unavailable. Try again shortly.')
  }
  console.debug('Quartz room signalling',signal.kind)
  const pinger=setInterval(()=>{
    for(const guest of guests.values())send(guest,{t:'ping',at:performance.now()})
    signal.idle(true)
  },3000)
  return {
    code,kind:signal.kind,state,
    get players(){return state().players},
    link(){return inviteLink(code,game?.shareable?game.id:null,name)},
    onchange(fn){listener=fn;notify()},
    // Controller ports for this frame: the host's own sample lands in its slot.
    ports(local){
      const out=Array.from({length:Math.max(1,slots)},()=>null)
      if(hostSlot)out[hostSlot-1]=local
      for(const guest of guests.values())if(guest.slot&&guest.ready)out[guest.slot-1]=guest.latest
      return out
    },
    guestCount(){return [...guests.values()].filter(g=>g.ready).length},
    assign(id,slot){
      slot=slot?Number(slot):null
      if(slot!==null&&(slot<1||slot>slots))return
      for(const guest of guests.values())if(guest.slot===slot&&slot!==null&&guest.id!==id)guest.slot=null
      if(id==='host'){if(slot!==null&&hostSlot===slot)return;hostSlot=slot}
      else{
        if(slot!==null&&hostSlot===slot)hostSlot=null
        const guest=guests.get(id)
        if(guest)guest.slot=slot
      }
      roster()
    },
    kick(id){drop(id,'removed')},
    rename(value){name=String(value||'Host').slice(0,24)||'Host';rememberName(name);roster()},
    setPaused(value){paused=value;broadcast({t:'paused',value})},
    // Capture lazily so a canvas replaced by a renderer fallback is re-captured.
    attachVideo(element){
      canvas=element
      for(const guest of guests.values())if(guest.pc.connectionState==='connected')attach(guest.pc)
    },
    attachAudio(context,gain){
      if(!context||audioTrack)return
      try{
        const destination=context.createMediaStreamDestination()
        gain.connect(destination)
        audioTrack=destination.stream.getAudioTracks()[0]
      }catch{}
    },
    close(){
      if(closed)return
      closed=true;clearInterval(pinger)
      for(const guest of guests.values()){send(guest,{t:'end',reason:'closed'});setTimeout(()=>guest.pc.close(),200)}
      guests.clear()
      signal.send('*','closed',{}).finally(()=>signal.close())
      stream?.getTracks().forEach(t=>t.stop())
    }
  }
}

// The guest side. Resolves once the control channel is open and the host has
// answered the hello, so the caller can show the room before video arrives.
export async function joinRoom({code,name,onState,onStream,onEnd}){
  code=String(code||'').toUpperCase()
  if(!CODE.test(code))throw Error('Enter a six-character room code.')
  const me=randomId()
  const signal=await signalling(code,me,false)
  console.debug('Quartz join signalling',signal.kind)
  const pc=new RTCPeerConnection(ICE)
  const control=pc.createDataChannel('control',{ordered:true})
  const input=pc.createDataChannel('input',{ordered:false,maxRetransmits:0})
  input.binaryType='arraybuffer'
  pc.addTransceiver('video',{direction:'recvonly'})
  pc.addTransceiver('audio',{direction:'recvonly'})
  const stream=new MediaStream()
  pc.ontrack=({track})=>{stream.addTrack(track);onStream?.(stream)}
  let seq=0,last=null,keepalive,ended=false,welcomed=false,failJoin=()=>{},state={players:[],paused:false,slot:null}
  const finish=reason=>{
    if(ended)return
    ended=true;clearInterval(keepalive);signal.close();pc.close()
    if(!welcomed)failJoin(Error(reason||'Could not connect to the host.'))
    else if(reason)onEnd?.(reason)
  }
  pc.onconnectionstatechange=()=>{
    console.debug('Quartz join',pc.connectionState,pc.iceConnectionState)
    if(pc.connectionState==='failed'&&!welcomed)finish('Could not reach the host. Both of you may be behind strict firewalls; try another network.')
    else if(['failed','closed','disconnected'].includes(pc.connectionState))finish('The connection to the host was lost.')
  }
  pc.oniceconnectionstatechange=()=>console.debug('Quartz join ice',pc.iceConnectionState,pc.signalingState)
  const queue=[]
  let found=false
  signal.listen(async m=>{
    try{
      if(m.type==='open')found=true
      else if(m.type==='answer'){
        await pc.setRemoteDescription({type:'answer',sdp:m.payload})
        for(const c of queue)await pc.addIceCandidate(c).catch(()=>{})
        queue.length=0
      }else if(m.type==='ice'){
        if(pc.remoteDescription)await pc.addIceCandidate(m.payload).catch(()=>{})
        else queue.push(m.payload)
      }else if(m.type==='closed'&&found)finish('The host ended the game.')
      else if(m.type==='expire'||m.type==='error')finish('Nobody is hosting room '+code+'.')
    }catch(e){console.warn('Quartz join signalling',e)}
  })
  pc.onicecandidate=({candidate})=>{if(candidate)signal.send('host','ice',candidate.toJSON())}
  const offer=await pc.createOffer()
  await pc.setLocalDescription(offer)
  signal.send('host','offer',offer.sdp)
  const sendInput=(b,s,x,y)=>{
    if(input.readyState!=='open')return
    last=packSample(++seq,b,s,x,y)
    input.send(last)
  }
  const welcome=new Promise((resolve,reject)=>{
    failJoin=e=>{clearTimeout(timeout);reject(e)}
    const timeout=setTimeout(()=>{
      finish(found||signal.kind!=='mailbox'?'Nobody answered in room '+code+'. Ask the host to keep the game open and try again.':'Room '+code+' was not found. Check the code with your host.')
    },25000)
    control.onopen=()=>{
      control.send(JSON.stringify({t:'hello',name}))
      keepalive=setInterval(()=>{if(last&&input.readyState==='open')input.send(last)},100)
    }
    control.onclose=()=>finish('The host left the game.')
    control.onmessage=({data})=>{
      let m
      try{m=JSON.parse(data)}catch{return}
      if(m.t==='welcome'){
        clearTimeout(timeout);welcomed=true
        state={...state,game:m.game,system:m.system,slots:m.slots,paused:m.paused,me:m.you}
        // Candidates have been exchanged once the data channel is open.
        signal.close()
        resolve()
      }else if(m.t==='roster'){
        state={...state,players:m.players,paused:m.paused,slot:m.players.find(p=>p.id===state.me)?.slot??null}
        onState?.(state)
      }else if(m.t==='paused'){state={...state,paused:m.value};onState?.(state)}
      else if(m.t==='ping')control.send(JSON.stringify({t:'pong',at:m.at}))
      else if(m.t==='end')finish(m.reason==='removed'?'The host removed you from the game.':'The host ended the game.')
    }
  })
  await welcome
  return {
    code,stream,
    get state(){return state},
    sendInput,
    rename(value){name=value;if(control.readyState==='open')control.send(JSON.stringify({t:'name',name}))},
    leave(){finish()}
  }
}
