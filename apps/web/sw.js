// The production builder prepends the exact public shell and small demo URLs.
// Network first keeps launches current. Never intercept range requests, user
// files, private routes, game packages, or any third-party player requests.
const namePrefix='quartz-shell-'
const cacheName=namePrefix+revision
const files=new Set(assets.map(path=>new URL(path,self.registration.scope).href))
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  await cache.addAll(assets.map(url=>new Request(new URL(url,self.registration.scope),{
    credentials:'omit',referrerPolicy:'no-referrer',cache:'reload'
  })))
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(namePrefix)&&key!==cacheName)await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.method!=='GET'||req.headers.has('Range'))return
  const url=new URL(req.url)
  if(req.mode==='navigate'&&url.href.split('?')[0]===self.registration.scope)url.href=self.registration.scope+'index.html'
  if(!files.has(url.href))return
  event.respondWith(fetch(req).catch(async()=>{
    const cached=await (await caches.open(cacheName)).match(url.href)
    return cached||Response.error()
  }))
})
