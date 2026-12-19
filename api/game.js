import {readFileSync} from 'node:fs'
import {lookup} from '../preview/catalog.js'

const page=readFileSync(process.cwd()+'/apps/web/index.html','utf8')
const escape=value=>value.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))

export function GET(request){
  const game=lookup(request)
  const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=0, must-revalidate'}
  if(!game)return new Response(page,{headers})
  const {id,title,description,details}=game
  const origin=new URL(request.url).origin
  const image=origin+'/api/card?game='+id
  const tags={
    'og:type':'website','og:site_name':'Quartz','og:title':title,'og:description':description,
    'og:url':origin+'/?game='+id,'og:image':image,'og:image:type':'image/jpeg',
    'og:image:width':'1200','og:image:height':'630','og:image:alt':title+' · '+details+' — '+description,
    'twitter:card':'summary_large_image','twitter:image':image,'twitter:title':title,'twitter:description':description,
    description
  }
  const head=Object.entries(tags).map(([key,value])=>
    '<meta '+(key.startsWith('og:')?'property':'name')+'="'+key+'" content="'+escape(value)+'">').join('\n  ')
  headers['Vercel-CDN-Cache-Control']='public, s-maxage=3600'
  return new Response(page.replace('<title>Quartz</title>',()=>'<title>'+escape(title)+' · Quartz</title>\n  '+head),{headers})
}
export const HEAD=GET
