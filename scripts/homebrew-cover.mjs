// Draw a new homebrew jacket from an emulator frame, using the package of the target console.
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const {createCanvas,GlobalFonts}=require('@napi-rs/canvas')
GlobalFonts.registerFromPath(require.resolve('@expo-google-fonts/inter/900Black/Inter_900Black.ttf'),'Jacket')
const palettes=[
 ['#1a2240','#3258b4','#45e7eb','#ffe267'],['#132627','#156666','#9ce282','#ffde76'],
 ['#301536','#a12153','#ff603f','#ffdc68'],['#271e46','#5a48b5','#c792ff','#ffd775'],
 ['#112c49','#2476b0','#e0faf9','#ff6048'],['#291920','#ad3723','#ffae22','#fff1b0'],
 ['#10233b','#264e75','#00cdba','#ff6846'],['#281e48','#745098','#ff839a','#fff091']
]
const names={A26:'2600',NES:'8-BIT',GENESIS:'GENESIS',SMS:'MASTER SYSTEM',GBA:'GAME BOY ADVANCE',GB:'GAME BOY',GBC:'GAME BOY COLOR',PS1:'PLAYSTATION',SNES:'SUPER NES'}
export function jacket(game,screen){
  const {title,system,developer,genre,id,year}=game
  const seed=parseInt(id.slice(0,6),16)
  const [ink,mid,hi,flash]=palettes[seed%palettes.length]
  const black='#111117',white='#fff6e1',red='#db323f'
  const wide=system==='SNES',square=['GB','GBC','GBA','PS1'].includes(system)
  const w=wide?740:560,h=wide?518:square?560:788
  const c=createCanvas(w,h),p=c.getContext('2d')
  function rect(x,y,width,height,color){p.fillStyle=color;p.fillRect(x,y,width,height)}
  function circle(x,y,r,color){p.beginPath();p.arc(x,y,r,0,Math.PI*2);p.fillStyle=color;p.fill()}
  function type(str,x,y,size,color,max,align='center',lean=0){
    p.save();p.translate(x,y);p.transform(1,0,lean,1,0,0)
    p.fillStyle=color;p.font=size+'px Jacket';p.textAlign=align
    p.fillText(str,0,0,max);p.restore()
  }
  const sms=system==='SMS',nes=system==='NES',md=system==='GENESIS',atari=system==='A26'
  const spine=md?72:square?81:0
  const top=wide?70:square?0:88
  const foot=wide?60:square?53:88
  const paper=sms?'#f3eee2':nes||wide?black:ink
  rect(0,0,w,h,paper)
  const sheen=p.createLinearGradient(0,0,spine||w,0)
  for(const [at,color] of [[0,'#727482'],[.11,'#dfdeda'],[.48,'#faf8f3'],[.93,'#a7a7aa'],[1,'#61616b']])sheen.addColorStop(at,color)
  if(sms||md)for(let n=0;n<h;n+=32){
    const rule=sms?'#b3aaa0':'#41404e'
    rect(n,0,1,h,rule);rect(0,n,w,1,rule)
  }
  if(spine){
    const silver=['GB','GBC'].includes(system)
    rect(0,0,spine,h,silver?sheen:md?'#c32330':system==='GBA'?'#39307a':black)
    rect(spine-5,0,5,h,'#0006')
    p.save();p.translate(spine*.72,h/2);p.rotate(-Math.PI/2)
    type(names[system],0,0,system==='GBA'?40:55,silver?'#292871':white,h-48,'center',-.11)
    p.restore()
  }else if(atari){
    rect(0,0,w,top,'#101015')
    type('game program',25,54,29,white,320,'left')
    type('2600',w-22,58,51,hi,160,'right',-.09)
  }else{
    type(names[system],24,wide?49:56,wide?39:41,sms?black:wide?red:white,w*.55,'left',-.12)
    type('HOMEBREW',w-24,wide?45:53,20,sms?black:hi,175,'right')
    if(nes)for(let j=0;j<3;j++)rect(25,69+j*6,w-50,4,[flash,hi,mid][j])
  }
  const x=spine+(square?0:22),y=top+(square?0:8),W=w-x-(square?0:22),H=h-y-foot,m=x+W/2
  p.save();p.beginPath();p.rect(x,y,W,H);p.clip()
  const sky=p.createLinearGradient(0,y,0,y+H)
  sky.addColorStop(0,ink);sky.addColorStop(.7,mid);sky.addColorStop(1,ink)
  rect(x,y,W,H,sky)
  // Printed rays, orbital rings, speed lines and tiled motifs.
  const cy=y+H*.65
  if(/puzzle|card|strategy|maze/i.test(genre)){
    p.save();p.translate(m,cy);p.rotate(-.31)
    for(let i=-11;i<=11;i++)for(let j=-10;j<=10;j++)if((i+j)%2===0)rect(i*46,j*46,44,44,'#ffffff1e')
    p.restore()
  }else if(/shoot|space|star|astro/i.test(genre+' '+title)){
    for(let j=0;j<100;j++)rect(x+(seed+j*71)%W,y+(j*j*11+seed)%H,2+j%4,2+j%4,white)
    for(let i=0;i<5;i++)circle(m,cy,W*(.63-i*.06),[ink,mid,hi,ink,flash][i])
  }else{
    p.save();p.translate(m,cy)
    for(let i=0;i<32;i++){
      p.rotate(Math.PI/16);p.beginPath();p.moveTo(0,0);p.lineTo(950,0);p.lineTo(950,80);p.fillStyle=i%2?'#ffffff22':'#0002';p.fill()
    }
    p.restore()
  }
  p.save();p.translate(m,cy);p.rotate(-.18)
  for(let j=0;j<3;j++)rect(-w,(j-1.4)*H*.125,w*2,H*.111,[flash,hi,mid][j])
  p.restore()
  const ratio=system==='A26'?4/3:screen.width/screen.height
  const width=Math.round(Math.min(W*.81,H*.54*ratio)),height=Math.round(width/ratio)
  const fx=Math.round(m-width/2),fy=Math.round(cy-height/2)
  rect(fx-3,fy+2,width+20,height+20,ink)
  rect(fx-10,fy-10,width+20,height+20,white)
  rect(fx-6,fy-6,width+12,height+12,black)
  p.imageSmoothingEnabled=false
  p.drawImage(screen,fx,fy,width,height)
  const name=title.split(/ — | - |: /)[0].toUpperCase()
  let lines=[name]
  const words=name.split(' ')
  if(words.length>1&&name.length>10&&!wide){
    const n=words.map((_,i)=>[i,Math.abs(words.slice(0,i).join(' ').length-words.slice(i).join(' ').length)]).slice(1).sort((a,b)=>a[1]-b[1])[0][0]
    lines=[words.slice(0,n).join(' '),words.slice(n).join(' ')]
  }
  const size=Math.min(99,H*(lines.length===1?.23:.166))
  p.save();p.translate(m,y+H*.19);p.rotate(wide?0:-.043)
  lines.forEach((line,i)=>{
    const dy=(i-(lines.length-1)*.5)*size*.86+size*.34
    for(const [offset,color] of [[10,black],[6,black],[4,mid],[0,i?flash:white]])
      type(line,0,dy+offset,size,color,W*.91,'center',-.1)
  })
  p.restore();p.restore()
  const accent=sms?black:wide?red:hi
  if(square)rect(spine,h-foot,w-spine,foot,black)
  type(developer.toUpperCase(),x+12,h-foot*.35,wide?26:square?20:24,sms?black:white,W*.65,'left')
  type(String(year||'HOMEBREW'),x+W-12,h-foot*.35,wide?29:23,accent,W*.25,'right',-.09)
  return c
}
