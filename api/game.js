import {readFileSync} from 'node:fs'
import {lookup} from '../preview/catalog.js'
import {invite,inviteQuery} from '../preview/invite.js'

const page=readFileSync(process.cwd()+'/apps/web/index.html','utf8')
const escape=value=>value.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))

function meta(tags){
  return Object.entries(tags).map(([key,value])=>
    '<meta '+(key.startsWith('og:')?'property':'name')+'="'+key+'" content="'+escape(value)+'">').join('\n  ')
}

export function GET(request){
  const game=lookup(request)
  const room=invite(request)
  const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=0, must-revalidate'}
  if(!game&&!room)return new Response(page,{headers})
  const origin=new URL(request.url).origin
  let title,description,url,image,alt,pageTitle
  if(room){
    // A "Play with friends" invite: say who is asking and which game.
    const who=room.from||'A friend'
    const what=game?game.title:'Quartz'
    title=who+' invites you to play '+what
    description=game
      ?'Grab a controller in room '+room.code+' and play '+game.title+' ('+game.details+') together, live in your browser. No download, no sign-up.'
      :'Grab a controller in room '+room.code+' and play together, live in your browser. No download, no sign-up.'
    url=origin+'/?'+inviteQuery(room,game?.id)
    image=game?origin+'/api/card?'+inviteQuery(room,game.id):null
    alt=title+' · Room '+room.code
    pageTitle='Join '+what+' · Room '+room.code+' · Quartz'
  }else{
    ({title,description}=game)
    url=origin+'/?game='+game.id
    image=origin+'/api/card?game='+game.id
    alt=title+' · '+game.details+' — '+description
    pageTitle=title+' · Quartz'
  }
  const tags={
    'og:type':'website','og:site_name':'Quartz','og:title':title,'og:description':description,'og:url':url,
    ...(image?{'og:image':image,'og:image:type':'image/jpeg','og:image:width':'1200','og:image:height':'630','og:image:alt':alt}:{}),
    'twitter:card':image?'summary_large_image':'summary',...(image?{'twitter:image':image}:{}),
    'twitter:title':title,'twitter:description':description,
    description
  }
  headers['Vercel-CDN-Cache-Control']='public, s-maxage=3600'
  return new Response(page.replace('<title>Quartz</title>',()=>'<title>'+escape(pageTitle)+'</title>\n  '+meta(tags)),{headers})
}
export const HEAD=GET
