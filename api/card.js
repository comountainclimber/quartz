import {createCanvas,GlobalFonts,loadImage} from '@napi-rs/canvas'
import {artwork,draw} from '../apps/web/art/posters.js'
import {lookup} from '../preview/catalog.js'
import {invite} from '../preview/invite.js'

GlobalFonts.registerFromPath('node_modules/@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf','Body')
GlobalFonts.registerFromPath('node_modules/@expo-google-fonts/inter/800ExtraBold/Inter_800ExtraBold.ttf','Heading')

function sources(game){
  if(!game.archive)return [artwork(game.imageSource),artwork(game.screenSource)].filter(Boolean)
  const files=[game.art,game.screenArt].filter(file=>/^(?:r2_)?[a-z0-9_-]{1,48}\.(?:png|jpe?g|webp)$/i.test(file))
  if(!files.length && /^[A-Za-z0-9_][A-Za-z0-9_().-]{0,199}$/.test(game.archive)){
    return ['https://archive.org/services/img/'+game.archive]
  }
  return files.map(file=>(file.startsWith('r2_')?'https://gamesdb-images.launchbox-app.com/':'https://images.launchbox-app.com/')+file)
}

// Fetch only catalog artwork, with bounded time and size even for chunked responses.
async function fetchArt(url){
  const signal=AbortSignal.timeout(2400)
  // Archive thumbnails may redirect to a storage host within archive.org.
  for(let hop=0;hop<4;hop++){
    const response=await fetch(url,{redirect:'manual',signal})
    if(response.status<300||response.status>=400)return response
    await response.body?.cancel()
    const next=new URL(response.headers.get('location'),url)
    if(!/^https:\/\/([a-z0-9-]+\.)*archive\.org$/.test(next.origin))break
    url=next.href
  }
  throw Error('Unexpected artwork redirect')
}

async function cover(game){
  if(game.source==='demo')return loadImage(process.cwd()+'/apps/web/art/originals/'+game.slug+'.png')
  if(game.homebrew&&artwork(game.imageSource)?.startsWith('./art/homebrew/')){
    return loadImage(process.cwd()+'/apps/web/'+game.imageSource)
  }
  for(const url of sources(game)){
    try{
      const response=await fetchArt(url)
      const limit=8*1024*1024
      if(!response.ok||!/^image\/(png|jpeg|webp)\b/i.test(response.headers.get('content-type'))||
          Number(response.headers.get('content-length'))>limit){
        await response.body?.cancel()
        continue
      }
      const chunks=[]
      let size=0
      for await(const chunk of response.body){
        size+=chunk.length
        if(size>limit)throw Error('Artwork too large')
        chunks.push(chunk)
      }
      const image=await loadImage(Buffer.concat(chunks))
      if(image.width>=100 && image.height>=80)return image
    }catch{ /* Use the next catalog image, then the same poster as the library. */ }
  }
}

function lines(ctx,text,width,max){
  const rows=[]
  for(const word of text.split(' ')){
    const line=rows.length?rows.at(-1)+' '+word:word
    if(rows.length&&ctx.measureText(line).width<=width)rows[rows.length-1]=line
    else if(rows.length<max)rows.push(word)
    else {
      let tail=rows.pop()
      while(tail.includes(' ') && ctx.measureText(tail+'…').width>width)tail=tail.slice(0,tail.lastIndexOf(' '))
      rows.push(tail.trimEnd()+'…')
      break
    }
  }
  return rows
}

function pill(ctx,x,y,w,h,r){
  ctx.beginPath()
  ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r)
  ctx.closePath()
}

function render(game,image,room){
  const canvas=createCanvas(1200,630)
  const ctx=canvas.getContext('2d')
  const light=ctx.createRadialGradient(270,244,20,270,244,730)
  light.addColorStop(0,'#35416c')
  light.addColorStop(.6,'#171b32')
  light.addColorStop(1,'#0c0e18')
  ctx.fillStyle=light
  ctx.fillRect(0,0,1200,630)
  if(!image){
    image=createCanvas(480,320)
    draw(image,game)
  }
  const scale=Math.min(496/image.width,534/image.height)
  const w=image.width*scale,h=image.height*scale
  ctx.save()
  ctx.shadowBlur=44
  ctx.shadowOffsetY=15
  ctx.shadowColor='#0009'
  ctx.drawImage(image,302-w/2,315-h/2,w,h)
  ctx.restore()

  const x=600,width=548
  let size=68
  let title
  do{
    ctx.font=size+'px Heading'
    title=lines(ctx,game.title,width,3)
    if(title.join(' ')===game.title || size<=44)break
    size-=4
  }while(true)
  ctx.font='36px Body'
  const text=room?(room.from||'A friend')+' invites you. Pick up a controller and play together, live in your browser.':game.description
  const caption=lines(ctx,text,width,room?3:4)
  const code=room?116:0
  let y=(630-72-title.length*size*1.1-25-caption.length*46-code)/2
  ctx.textBaseline='top'
  ctx.fillStyle='#7dffe0'
  ctx.font='30px Heading'
  ctx.fillText('QUARTZ   /   '+(room?'PLAY WITH FRIENDS · '+(game.system||'').toUpperCase():game.details.toUpperCase()),x,y,width)
  y+=72
  ctx.fillStyle='#ffffff'
  ctx.font=size+'px Heading'
  for(const row of title){
    ctx.fillText(row,x,y,width)
    y+=size*1.1
  }
  y+=25
  ctx.font='36px Body'
  ctx.fillStyle='#d1d9ee'
  for(const row of caption){
    ctx.fillText(row,x,y,width)
    y+=46
  }
  if(room){
    // Room code, big enough to read off a chat preview and type in.
    y+=30
    ctx.font='22px Heading'
    ctx.fillStyle='#7dffe0'
    const label='ROOM CODE'
    const labelWidth=ctx.measureText(label).width
    ctx.font='54px Heading'
    const spaced=room.code.split('').join(' ')
    const codeWidth=ctx.measureText(spaced).width
    const w=Math.max(codeWidth,labelWidth)+72,h=86
    pill(ctx,x,y,w,h,20)
    ctx.fillStyle='#7dffe022'
    ctx.fill()
    ctx.strokeStyle='#7dffe0'
    ctx.lineWidth=3
    ctx.stroke()
    ctx.fillStyle='#ffffff'
    ctx.fillText(spaced,x+36,y+22)
    ctx.font='22px Heading'
    ctx.fillStyle='#7dffe0'
    ctx.fillText(label,x+w+22,y+33)
  }
  return canvas.encode('jpeg',90)
}

export async function GET(request){
  const game=lookup(request)
  if(!game)return new Response('Unknown game',{status:404})
  const image=await cover(game)
  const bytes=await render(game,image,invite(request))
  return new Response(bytes,{headers:{
    'Content-Type':'image/jpeg',
    'Cache-Control':'public, max-age=300',
    'Vercel-CDN-Cache-Control':image?'public, s-maxage=86400, stale-while-revalidate=604800':'public, s-maxage=300',
    'X-Quartz-Art':image?'catalog':'poster'
  }})
}
export const HEAD=GET
