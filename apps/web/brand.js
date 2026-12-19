const directions=[
 ['Glacier','#101b27','#89efff','#2563aa','#469ed3','#91f5ff','#e3ffff'],
 ['Ember geode','#211719','#ffac74','#a84035','#e66333','#ff9854','#ffe19d'],
 ['Amethyst Q','#1b162a','#c4a6ff','#6c43af','#9c70df','#c196fa','#e9cdff'],
 ['Cartridge','#10221f','#7df5be','#186963','#24bc84','#79ffc5','#d6ffe8'],
 ['Solar wing','#251f15','#ffcf62','#ad452b','#e77820','#ffcc37','#fff7c8']
]
const glacier=[
 ['Frost','#101d2a','#84ecff','#1754ac','#2d89ea','#79eaff','#fff'],
 ['Neon','#130f26','#44fffa','#7131fa','#ff34d8','#00dfff','#53fff7'],
 ['Crown','#0e1732','#91ccff','#1837a8','#375def','#6ecfff','#aeedff'],
 ['Aurora','#0c2028','#7dffe0','#7845ec','#c683ff','#16dad0','#d0fffa'],
 ['Polar','#121a24','#cdf4ff','#153d76','#5091c1','#97dfff','#fff']
]
const query=new URL(location).searchParams
const family=query.get('series')==='glacier'
const group=document.querySelector('#studies')
if(group) {
 if(family){
   document.title='Quartz · Glacier studies'
   document.querySelector('h1 span').textContent='/ Glacier'
   document.querySelector('header > span').textContent='Crystal studies    01A — 01E'
   document.querySelector('link[rel=icon]').href='./brand/monolith.svg'
   document.querySelector('footer span').innerHTML='<a href="./brand.html">← All directions</a> &nbsp; · &nbsp; <a href="./?mark=01#library">Original Glacier ↗</a>'
 }else document.querySelector('footer span').innerHTML='<a href="./brand.html?series=glacier">Explore five Glacier variations ↗</a>'
 group.innerHTML=(family?glacier:directions).map(([name,bg,accent,...colors],i)=>{
  const id=family?'01'+'abcde'[i]:'0'+(i+1), src='./brand/'+id+'.svg'
  return `<article style="--bg:${bg};--accent:${accent}"><div class="label"><span>${id.toUpperCase()}</span>${name}</div>
  <div class="mark"><img src="${src}" alt="${name} crystal"></div>
  <div class="lock"><img src="${src}" alt=""><b class="word d${family?1:i+1}">Quartz</b></div>
  <div class="swatches">${colors.map(c=>'<i style="background:'+c+'"></i>').join('')}</div>
  <div class="actions"><a href="./?mark=${id}#library">Try in library ↗</a><a href="${src}" download="Quartz-${id}.svg">SVG ↓</a></div></article>`
}).join('')
} else{
  const id=query.get('mark')
  const variant=/^01[a-e]$/.test(id)
  if(variant || /^0[1-5]$/.test(id)){
    const brand=document.querySelector('.brand'),src='./brand/'+id+'.svg'
    document.documentElement.style.setProperty('--ice',(variant?glacier[id.charCodeAt(2)-97]:directions[+id-1])[2])
    document.querySelector('link[rel=icon]').href=src
    brand.querySelector('img').src=src
    brand.querySelector('img').style='width:32px;height:32px;image-rendering:pixelated'
    if(id==='01b')brand.querySelector('img').style.filter='drop-shadow(0 0 4px #00e4ff88) drop-shadow(0 0 6px #ff39ef55)'
    if(!variant)brand.style=['','font:italic 850 25px system-ui; text-transform:uppercase','font:600 31px Georgia','font:800 25px monospace;text-transform:uppercase','font:660 19px system-ui;letter-spacing:3px;text-transform:uppercase'][+id-1]
    document.querySelector('footer').insertAdjacentHTML('afterbegin','<a href="./brand.html'+(variant?'?series=glacier':'')+'">Crystal studies ↗</a>')
  }
}
