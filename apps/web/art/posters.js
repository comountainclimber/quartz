// Procedural screen prints, drawn from the title and content hash. No cartridge art.
const palettes = [
  ['141130','4d3fbb','fb6082','ffdd8f'],['101334','2f71cd','56d0e8','ffcc68'],
  ['111937','246b66','70ca7d','ffdb65'],['2c1321','c03637','ff8838','ffe393'],
  ['1e1643','9f40aa','ff76aa','ffe6ac'],['191c38','397ed2','48dfc1','e5ffce'],
  ['261538','89344d','e9ae4f','fff19a'],['1b1135','3942a7','8c88ee','81ecff']
]
// Restrict artwork to the pinned public repositories cited by this record.
export function artwork(source){
  if(/^\.\/art\/homebrew\/[a-f0-9]{20}\.(?:png|webp)$/.test(source))return source
  if(/^\.\/art\/originals\/(?:orbit|pulse|pulse-color)(?:-screen)?\.png$/.test(source))return source
  const match=/^https:\/\/github\.com\/((?:libretro-thumbnails|gbdev|retrobrews)\/[\w.-]+)\/blob\/([0-9a-f]{40})\/([^?#]+\.(?:png|jpe?g|webp))$/i.exec(source||'')
  return match?'https://raw.githubusercontent.com/'+match[1]+'/'+match[2]+'/'+match[3]:''
}

export function draw(canvas, game) {
  const c=canvas.getContext('2d')
  let seed=parseInt(game.id.slice(0,8),16)
  const rand=n=>Math.floor(((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*n)
  const [ink,mid,hi,lit]=palettes[rand(palettes.length)].map(color=>'#'+color)
  const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x|0,y|0,w|0,h|0)}
  const circle=(x,y,r,color)=>{
    for(let i=0;i<=r;i++){const dx=Math.round(Math.sqrt(r*r-i*i));rect(x-dx,y-i,2*dx+1,2*i+1,color)}
  }
  const title=game.title.toUpperCase().replace(/, THE$/,'')
  const type=title+' '+(game.genre||'').toUpperCase()
  const isSpace=/METAL|SPACE|MEGA MAN|STAR|SHOOT|GRADIUS|METROID|GALAX|GUN|G Y R|TERRA/.test(type)
  const isSports=/RACE|RACING|BIKE|SPORT|BOWL|CUP|WRESTL|FIGHTING/.test(type)
  const isCastle=/DRAGON|CASTLE|GHOST|NINJA|ZELDA|RPG|FANTASY|DRA[C]|SWORD|BATMAN/.test(type)
  const puzzle=/PUZZLE|TETRIS|KRAZY|QIX|PINBALL|BUBBLE/.test(type)
  c.save()
  c.scale(4,4)
  rect(0,0,120,80,mid)
  const x=31+rand(59),y=23+rand(13)
  for(let i=0;i<80;i++)rect(rand(120),rand(55),1,1,rand(3)?hi:lit)
  circle(x,y,18+rand(12),hi)
  circle(x,y,15,lit)
  if(isSpace){
    circle(x-6,y+5,14,hi)
    for(let i=-32;i<=32;i++){
      const v= Math.round(Math.sqrt(1024-i*i)/5)
      rect(x+i,y-i*.32+v,1,2,lit)
    }
    for(let i=0;i<5;i++) {
      let u=rand(110),v=rand(46)
      for(let k=0;k<10;k++) rect(u+k*2,v-k,2,1,k===0?lit:hi)
    }
  } else if(puzzle){
    for(let i=0;i<20;i++){
      const x=rand(15)*8,y=rand(7)*8
      rect(x,y,8,8,ink);rect(x+1,y+1,7,7,[lit,mid,hi][rand(3)]);rect(x+1,y+1,6,1,lit)
    }
  } else if(isSports){
    for(let i=0;i<9;i++){
      const offset=rand(135)
      for(let k=0;k<20;k++)rect(offset-k*2,14+k,9,1,hi)
    }
    for(let u=0;u<15;u++)for(let v=0;v<3;v++)rect(8*u,37+8*v-u,8,8,(u+v)%2?ink:lit)
  } else {
    for(let i=0;i<10;i++){
      const u=rand(120),v=rand(42)
      rect(u,v,6+rand(18),1,lit);rect(u+4,v-1,6,1,lit)
    }
  }
  for(let i=0;i<120;i++){
    const y=(isSpace||puzzle||isSports?53:39)+Math.sin(i*.2)*3+rand(5)
    rect(i,y,1,80,ink)
  }
  if(isCastle){
    const u=x>60?33:87
    for(const offset of [-12,0,12]){
      const t=(offset?26:16)-rand(6)
      rect(u+offset-4,t,9,36,ink)
      for(let n=0;n<7;n++)rect(u+offset-n,t-13+n*2,2*n+1,2,ink)
      for(let n=0;n<3;n++)rect(u+offset-2+n*2,t+4,1,4,lit)
    }
    rect(u-14,34,28,15,ink)
  } else if(!puzzle&&!isSports&&!isSpace){
    const city=rand(2)
    for(let i=0;i<14;i++){
      const u=rand(120),v=rand(19)+17
      if(city){
        rect(u,v,8,32,ink)
        for(let j=0;j<4;j++)rect(u+2,v+rand(18),2,1,hi)
      } else {
        for(let n=0;n<9;n++)rect(u-n,v+n*2,n*2+1,3,ink)
        rect(u-1,v+15,3,20,ink)
      }
    }
  }
  c.restore()
  const lines=[]
  const short=title.split(' - ')[0]
  for (const word of short.split(/\s+/)) {
    if(lines.length&&lines.at(-1).length+word.length<14)lines[lines.length-1]+=' '+word
    else lines.push(word)
  }
  const text=lines.length<=3?lines:[lines[0],lines[1],lines.slice(2).join(' ')]
  c.textAlign='center';c.lineJoin='round'
  const size=text.length>2?50:text.length>1?65:74
  c.font=(rand(2)?'italic ':'')+'900 '+size+'px "Arial Black", "Helvetica Neue",sans-serif'
  const step=size*.94
  text.forEach((t,i)=>{
    const y=272-(text.length-i-1)*step
    c.strokeStyle=ink;c.lineWidth=16
    c.strokeText(t,240,y+6,422)
    c.strokeText(t,240,y,422)
    c.fillStyle=mid;c.fillText(t,240,y+6,422)
    c.fillStyle=i>0?lit:'#fff6de';c.fillText(t,240,y,422)
  })
}
const observer=typeof IntersectionObserver!=='undefined'&&new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries) if(isIntersecting){
    observer.unobserve(target)
    if(target.isConnected)draw(target,target.game)
  }
},{rootMargin:'260px'})
export function posters(container,games){
  if(observer && container.tagName==='MAIN')observer.disconnect()
  for(const canvas of container.querySelectorAll('canvas[data-cover]')){
    canvas.game=games.get(canvas.dataset.cover)
    const path=artwork(canvas.game?.imageSource||canvas.game?.titleSource)
    if(path&&!canvas.game.cover&&!canvas.game.noArt){
      const img=new Image()
      img.className='cover box'
      img.alt=''
      img.loading=canvas.closest('[data-instant]')?'eager':'lazy'
      img.decoding='async'
      img.referrerPolicy='no-referrer'
      img.onerror=()=>{
        canvas.game.noArt=true
        img.replaceWith(canvas)
        draw(canvas,canvas.game)
      }
      img.src=path
      canvas.replaceWith(img)
      continue
    }
    if(observer)observer.observe(canvas)
    else draw(canvas,canvas.game)
  }
}
