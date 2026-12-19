// Only offsets in the release index are addressable. No user-supplied URLs.
import release from './public-media.js'

export function remoteEntry(row) {
  const entry=release.library?.files[row.id]
  if(!entry)return null
  const [ext,size]=entry
  return {...row,source:'r2',filename:row.title+'.'+ext,bytes:size,
    tags:row.homebrew?['Cloud library','Homebrew']:['Cloud library'],unavailable:row.compatibility}
}

async function range(key,start,length,signal,progress){
  if(!/^[a-f0-9]{64}\.bin$/.test(key))throw Error('Invalid game package')
  const r=await fetch(release.origin+'/'+key,{
    credentials:'omit',referrerPolicy:'no-referrer',signal,
    headers:{Range:'bytes='+start+'-'+(start+length-1)}
  })
  if(r.status!==206||Number(r.headers.get('Content-Length'))!==length){
    await r.body?.cancel()
    throw Error('This game is unavailable right now. Try again shortly.')
  }
  const reader=r.body.getReader(),bytes=new Uint8Array(length)
  let cursor=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    bytes.set(value,cursor)
    cursor+=value.length
    progress(value.length)
  }
  if(cursor!==length)throw Error('Incomplete game download.')
  return bytes
}

export async function remoteGame(id,signal,onProgress){
  const [ext,size,parts,segmented]=release.library.files[id]||release.library.discs?.[id]
  const total=parts.reduce((n,p)=>n+p[2],0)
  let loaded=0
  const progress=n=>{loaded+=n;onProgress(loaded,total)}
  // Multidisc CHDs are cut into independent, whole R2 objects. Verify
  // each piece before releasing its ArrayBuffer. A File can concatenate
  // the resulting blobs without another 460 MiB allocation for the disc.
  if(ext==='chd'&&segmented){
    const blobs=[]
    for(const [index,start,length] of parts){
      const key=release.library.objects[index]
      const chunk=await range(key,start,length,signal,progress)
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',chunk))
      if(start!==0||Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')+'.bin'!==key)
        throw Error('Disc verification failed. Please try again.')
      blobs.push(new Blob([chunk]))
    }
    signal.throwIfAborted()
    const disc=new File(blobs,id+'.chd')
    if(disc.size!==size)throw Error('Incomplete disc download.')
    return disc
  }
  const unpacked=new Uint8Array(size)
  let offset=0
  for(const [index,start,length] of parts){
    const data=await range(release.library.objects[index],start,length,signal,progress)
    if(ext==='chd'){
      unpacked.set(data,offset)
      offset+=data.length
    }else{
      const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
      for(;;){
        const {value,done}=await reader.read()
        if(done)break
        unpacked.set(value,offset)
        offset+=value.length
      }
    }
  }
  signal.throwIfAborted()
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',unpacked))
  if(offset!==size||Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==id)
    throw Error('Game verification failed. Please try again.')
  signal.throwIfAborted()
  return ext==='chd'?new File([unpacked],id+'.chd'):unpacked
}
