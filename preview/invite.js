// Invite links add ?room=CODE and, optionally, ?from=Name to a game link.
// Parse them defensively: both are untrusted query text.
const CODE=/^[A-HJ-NP-Z2-9]{6}$/

export function invite(request){
  const params=new URL(request.url).searchParams
  const code=String(params.get('room')||'').toUpperCase()
  if(!CODE.test(code))return
  const from=String(params.get('from')||'').replace(/[^\p{L}\p{N} '’._-]/gu,'').replace(/\s+/g,' ').trim().slice(0,24)
  return {code,from}
}

export function inviteQuery({code,from},gameId){
  const params=new URLSearchParams()
  if(gameId)params.set('game',gameId)
  params.set('room',code)
  if(from)params.set('from',from)
  return params.toString()
}
