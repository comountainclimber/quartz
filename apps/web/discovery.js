// Group only titles with an identifiable series. Catalog curation takes priority.
const series = [
  ['The Legend of Zelda', /\b(zelda|link.s awakening)\b/i],
  ['Super Mario', /\bsuper mario\b/i],
  ['Sonic', /\bsonic (the hedgehog|&|blast|spinball|chaos|drift|labyrinth|3d|advance|battle|pinball|shuffle|triple)/i],
  ['Mega Man', /\b(mega ?man|rockman)\b/i],
  ['Dragon Quest', /\bdragon (warrior|quest)\b/i],
  ['Teenage Mutant Ninja Turtles', /\b(tmnt|teenage mutant (ninja|hero) turtles)\b/i],
  ['Bonk', /\bbonk['’]?s? (adventure|revenge|big)|\bbonk [23]\b/i],
  ...['Adventure Island','Bomberman','Bubble Bobble','Castlevania','Contra','Donkey Kong',
    'Double Dragon','Dragon Ball','Final Fantasy','Fire Emblem','Gradius','Harvest Moon',
    'Kirby','Lemmings','Madden','Metroid','Mortal Kombat','Ninja Gaiden','Pac-Man','Phantasy Star',
    'Shinobi','Shining Force','Space Invaders','Star Wars','Street Fighter','Streets of Rage',
    'Tetris','Thunder Force','Wario Land','Wonder Boy','Yu-Gi-Oh','Ys'].map(name=>[name,new RegExp('\\b'+name+'\\b','i')])
]
export const franchise = title => series.find(([,pattern])=>pattern.test(title))?.[0] || ''

// Require at least one shared creative credit, genre or series before ranking.
export function related(game, games) {
  const titles = new Set([game.title.toLowerCase()])
  const matches = []
  for(const other of games) {
    const same = key => game[key] && game[key]===other[key]
    let score = (same('franchise')?15:0)+(same('genre')?6:0)+(same('developer')?4:0)
    if(!score || other.id===game.id) continue
    if(same('publisher')) score++
    if(same('system')) score++
    if(Math.abs(game.year-other.year)<=2) score++
    matches.push({other, score})
  }
  return matches.sort((a,b)=>b.score-a.score || a.other.title.localeCompare(b.other.title))
    .filter(({other})=>{
      const key=other.title.toLowerCase()
      if(titles.has(key))return false
      titles.add(key)
      return true
    }).slice(0,3).map(m=>m.other)
}

// Original miniature hardware studies. All coordinates fall on a 56 × 40 grid.
const ink='171735', shadow='454666', chalk='e8e8f5', grey='a4a6c4', mint='7dffe0', rose='ff5481', lilac='bda2ff'
const rect=(x,y,w,h,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="#'+c+'"/>'
const bevel=(x,y,w,h,c)=>rect(x+1,y,w-2,h,c)+rect(x,y+1,w,h-2,c)
const vents=(x,y,n,h,c)=>Array.from({length:n},(_,i)=>rect(x+i*2,y,1,h,c)).join('')
const cross=(x,y)=>rect(x,y+2,7,3,ink)+rect(x+2,y,3,7,ink)+rect(x+2,y,3,1,shadow)
function pocket(color){
  const shell=color?'9259d7':chalk
  return bevel(16,2,24,36,color?'57378e':grey)+bevel(16,2,23,34,shell)+rect(18,2,19,1,'ffffff')+
    bevel(18,5,19,15,color?ink:shadow)+rect(21,7,13,10,color?mint:'93b754')+rect(21,7,13,1,color?'3dbbbe':'799933')+
    rect(22,8,5,1,color?'cdfff9':'c6d974')+rect(22,9,2,1,color?'cdfff9':'c6d974')+rect(19,11,1,1,rose)+
    cross(19,23)+bevel(29,26,4,4,color?ink:rose)+bevel(34,23,4,4,color?ink:rose)+rect(24,32,3,1,shadow)+rect(28,32,3,1,shadow)+vents(33,32,3,3,grey)
}
function portable(sega){
  const shell=sega?'4c506c':'8e76ec'
  return bevel(3,10,50,23,sega?ink:'5646b1')+bevel(3,8,50,23,shell)+
    bevel(1,11,54,17,shell)+rect(6,8,44,1,sega?grey:lilac)+bevel(13,7,30,25,sega?shadow:'7c65de')+
    bevel(14,8,28,22,ink)+rect(17,11,22,15,sega?'68cdff':mint)+rect(17,11,22,1,'3da8bf')+
    rect(18,12,8,1,'bcfff7')+rect(18,13,4,1,'bcfff7')+cross(4,15)+bevel(44,19,4,4,sega?'86b1ff':chalk)+
    bevel(49,16,4,4,sega?'86b1ff':chalk)+rect(44,12,4,1,rose)+rect(8,25,3,1,grey)+vents(45,25,3,3,shadow)
}
const machines={
  ARCADE:()=>bevel(13,1,30,38,shadow)+rect(15,2,26,6,rose)+rect(16,10,24,16,ink)+
    rect(18,12,20,12,'484793')+rect(24,18,8,2,mint)+rect(21,20,3,2,mint)+
    bevel(10,27,36,7,grey)+rect(17,24,2,6,ink)+rect(16,23,4,3,rose)+
    rect(30,29,4,2,rose)+rect(37,29,4,2,mint)+rect(26,35,5,2,ink),
  PS1:()=>bevel(5,7,46,28,shadow)+bevel(5,5,46,23,grey)+bevel(15,5,26,22,chalk)+
    bevel(8,18,5,5,mint)+bevel(43,18,5,5,chalk)+rect(26,12,4,5,rose)+[11,31].map(x=>bevel(x,29,14,5,ink)).join(''),
  DC:()=>bevel(9,6,38,30,grey)+bevel(9,4,38,24,chalk)+bevel(15,6,26,19,'c5c3de')+
    bevel(17,7,22,17,chalk)+bevel(24,12,8,6,'ff774e')+[12,21,30,39].map(x=>bevel(x,29,6,5,ink)).join(''),
  N64:()=>bevel(4,12,48,22,ink)+bevel(5,9,46,20,shadow)+bevel(10,6,36,14,'363757')+
    bevel(15,5,26,11,ink)+rect(17,8,22,2,'696889')+rect(6,21,44,8,'252744')+
    rect(9,16,6,3,grey)+rect(41,16,6,3,grey)+rect(25,15,6,5,'497bdd')+rect(27,15,2,5,mint)+
    [10,20,30,40].map(x=>bevel(x,22,6,6,grey)+rect(x+1,24,4,2,ink)).join('')+rect(12,31,3,1,rose),
  NES:()=>bevel(6,6,44,29,shadow)+bevel(6,5,44,20,chalk)+rect(6,25,44,2,grey)+
    rect(10,12,24,9,grey)+rect(10,12,23,8,'cfd0e1')+rect(14,15,14,2,rose)+rect(36,5,9,30,ink)+vents(36,6,5,7,shadow)+
    rect(38,27,5,2,grey)+rect(38,31,5,2,grey)+rect(10,29,2,2,rose)+rect(14,29,6,3,grey)+rect(21,29,6,3,grey),
  SNES:()=>bevel(7,7,42,29,grey)+bevel(7,5,42,24,chalk)+bevel(11,6,34,16,'c5c3de')+rect(13,9,30,4,grey)+
    rect(15,10,26,2,shadow)+rect(13,20,7,7,'9165ea')+rect(36,20,7,7,'9165ea')+rect(13,20,7,2,lilac)+rect(36,20,7,2,lilac)+
    rect(23,20,10,6,grey)+rect(24,20,8,2,'bbbbd1')+bevel(12,30,13,5,shadow)+bevel(31,30,13,5,shadow),
  GENESIS:()=>bevel(5,8,46,26,ink)+bevel(5,6,46,24,shadow)+bevel(9,7,38,22,ink)+bevel(16,4,24,25,ink)+
    bevel(13,7,30,19,ink)+bevel(16,8,24,14,'353656')+rect(17,12,22,3,ink)+rect(24,18,8,2,'eecb7c')+
    rect(8,22,3,4,grey)+rect(12,22,2,2,rose)+rect(35,30,6,2,shadow)+rect(43,30,6,2,shadow),
  SMS:()=>bevel(4,8,48,26,ink)+bevel(4,7,48,19,shadow)+rect(5,10,46,10,ink)+rect(4,20,48,3,rose)+
    vents(8,11,8,8,shadow)+rect(27,13,22,3,shadow)+rect(29,14,18,1,ink)+rect(9,28,7,2,chalk)+rect(20,28,4,2,rose)+rect(33,27,14,4,shadow),
  PCE:()=>bevel(10,5,36,31,grey)+bevel(10,4,36,26,chalk)+rect(12,6,32,10,'c1c2dc')+vents(14,7,14,8,grey)+
    rect(13,24,30,5,shadow)+rect(18,26,20,9,'7d7fa3')+rect(19,26,18,8,ink)+rect(21,27,13,4,'ff8655')+
    rect(14,18,11,2,rose)+rect(37,18,5,2,grey),
  A26:()=>bevel(3,8,50,26,ink)+bevel(3,7,50,20,shadow)+rect(4,8,48,10,ink)+
    vents(6,8,23,9,shadow)+rect(4,18,48,1,'eca967')+rect(5,20,46,6,ink)+rect(17,20,22,5,shadow)+
    rect(19,21,18,2,ink)+[7,12,43,48].map(x=>rect(x,20,2,4,chalk)).join('')+
    rect(3,27,50,5,'aa5639')+rect(3,27,50,1,'edaa67')+rect(6,30,16,1,'cb7948')+rect(33,29,9,1,'cb7948'),
  GBA:()=>portable(false), GG:()=>portable(true), GB:()=>pocket(false), GBC:()=>pocket(true)
}
export function machine(system){
  return '<svg class="machine" viewBox="0 0 56 40" shape-rendering="crispEdges" aria-hidden="true">'+(machines[system]?.()||machines.NES())+'</svg>'
}
