// WebRTC signalling mailbox for "Play with friends". A room is a Redis list of
// small JSON envelopes (SDP offers, answers and ICE candidates) that expires an
// hour after its last message. Game video, audio and inputs never pass here.
const CODE=/^[A-HJ-NP-Z2-9]{6}$/
const TTL=3600
const LIMIT=64*1024
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})

// Upstash-compatible REST pipeline. Vercel's marketplace integration injects
// KV_REST_API_*; a direct Upstash database injects UPSTASH_REDIS_REST_*.
export function redisStore(env=process.env){
  const kv=env.KV_REST_API_URL&&env.KV_REST_API_TOKEN
  const url=kv?env.KV_REST_API_URL:env.UPSTASH_REDIS_REST_URL
  const token=kv?env.KV_REST_API_TOKEN:env.UPSTASH_REDIS_REST_TOKEN
  if(!url||!token)return null
  async function pipeline(commands){
    const r=await fetch(url.replace(/\/$/,'')+'/pipeline',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(commands)})
    if(!r.ok)throw Error('Signalling store unavailable')
    const rows=await r.json()
    for(const row of rows)if(row.error)throw Error(row.error)
    return rows.map(row=>row.result)
  }
  return {
    async push(code,message){
      const [length]=await pipeline([['RPUSH','room:'+code,JSON.stringify(message)],['EXPIRE','room:'+code,String(TTL)]])
      return length
    },
    async list(code,after){
      const [rows]=await pipeline([['LRANGE','room:'+code,String(after),String(after+31)],['EXPIRE','room:'+code,String(TTL)]])
      return rows.map(row=>JSON.parse(row))
    }
  }
}

export function memoryStore(){
  const rooms=new Map()
  return {
    async push(code,message){
      const list=rooms.get(code)||[]
      list.push(message);rooms.set(code,list)
      return list.length
    },
    async list(code,after){return (rooms.get(code)||[]).slice(after)}
  }
}

export function createHandler(store){
  async function GET(request){
    const params=new URL(request.url).searchParams
    const code=params.get('code')
    if(!code)return store?json({signalling:'mailbox'}):json({error:'unconfigured'},503)
    if(!store)return json({error:'unconfigured'},503)
    if(!CODE.test(code))return json({error:'Invalid room code'},400)
    const after=Math.max(0,parseInt(params.get('after'))||0)
    try{
      const messages=await store.list(code,after)
      return json({messages,next:after+messages.length})
    }catch{return json({error:'Signalling store unavailable'},502)}
  }
  async function POST(request){
    if(!store)return json({error:'unconfigured'},503)
    let body
    try{
      const text=await request.text()
      if(text.length>LIMIT)return json({error:'Message too large'},413)
      body=JSON.parse(text)
    }catch{return json({error:'Invalid message'},400)}
    const {code,from,to,type,payload}=body||{}
    if(typeof code!=='string'||!CODE.test(code)||typeof from!=='string'||typeof to!=='string'||typeof type!=='string'||from.length>64||to.length>64||type.length>16)
      return json({error:'Invalid message'},400)
    try{
      const length=await store.push(code,{from,to,type,payload,at:Date.now()})
      return json({ok:true,length})
    }catch{return json({error:'Signalling store unavailable'},502)}
  }
  return {GET,POST}
}

const {GET,POST}=createHandler(redisStore())
export {GET,POST}
