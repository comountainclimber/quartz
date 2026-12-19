import { remoteEntry } from './remote-game.js'
import release from './public-media.js'

// Imported game filenames and IDs never become remote object requests.
// Only the named public objects from the release manifest are addressable.
export async function publicObject(name) {
  const supplemental=name==='metadata'||name==='classics'
  const key=supplemental?release[name]:release.objects[name]
  if(!release.origin||!key||!/^[a-f0-9]{64}\.(json|nes|gbc?)$/.test(key))throw Error('Missing public object')
  const url=supplemental?'./'+key:release.origin+'/'+key
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),12000)
  try{
    const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal})
    if(!response.ok)throw Error('Media unavailable')
    const bytes=new Uint8Array(await response.arrayBuffer())
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
    if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==key.split('.')[0])
      throw Error('Public media checksum failed')
    return bytes
  }finally{clearTimeout(timer)}
}

export async function demo(filename){
  if(release.origin)return publicObject(filename)
  const response=await fetch('./'+filename)
  if(!response.ok)throw Error('Demo unavailable')
  return new Uint8Array(await response.arrayBuffer())
}

const local = ['localhost', '127.0.0.1'].includes(location.hostname)
const read = name => fetch('./_local/' + name, {headers:{'X-Quartz':'1'}, mode:'same-origin', cache:'no-store'})
const readJSON=async name=>JSON.parse(new TextDecoder().decode(await publicObject(name)))
export let hasClassics = !!release.classics
export async function classics() {
  if(release.classics)return readJSON('classics')
  if (!local || !hasClassics) throw Error('Classics unavailable')
  const response = await read('classics')
  if (!response.ok) throw Error('Classics unavailable')
  return response.json()
}
export async function collection() {
  if(release.objects['catalog.json']){
    const [rows,extra]=await Promise.all([readJSON('catalog.json'),release.metadata?readJSON('metadata'):{}])
    const ids=new Set(rows.map(r=>r.id))
    for(const [id,fields] of Object.entries(extra)){
      if(!ids.has(id)&&fields.title&&fields.system)rows.push({id})
    }
    for(const row of rows)Object.assign(row,extra[row.id])
    return rows.map(row=>remoteEntry(row)||({...row,filename:'Local copy required',source:'catalog',
      tags:['Local copy required'],unavailable:'To play, close this window and drop your own copy onto the library. Your file stays on this device.'}))
  }
  if (release.origin || !local) return []
  const response = await read('catalog')
  hasClassics = response.ok && response.headers.get('X-Quartz-Classics')==='1'
  return response.ok && response.headers.get('content-type')?.includes('application/json') ? response.json() : []
}
export async function cartridge(id) {
  if (!local || !/^[a-f0-9]{64}$/.test(id)) throw new Error('Private cartridge unavailable')
  const response = await read(id)
  if (!response.ok) throw new Error('Reconnect your local collection.')
  const data = new Uint8Array(await response.arrayBuffer())
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',data))
  if (Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==id) throw new Error('Cartridge checksum failed')
  return data
}
