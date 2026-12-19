const {createHash}=require('node:crypto')
const {readFileSync}=require('node:fs')
const {origin,objects}=JSON.parse(readFileSync(process.argv[2]))
const from=process.argv[3]||'https://quartz-app.invalid'
;(async()=>{
 for (const [name,key] of Object.entries(objects)){
   const r=await fetch(origin+'/'+key,{headers:{Origin:from},redirect:'error',signal:AbortSignal.timeout(18000)})
   const body=Buffer.from(await r.arrayBuffer())
   const cors=r.headers.get('access-control-allow-origin')
   const match=createHash('sha256').update(body).digest('hex')===key.split('.')[0]
   console.log(name,r.status,body.length,cors,match)
   if(!match||r.status!==200||![from,'*'].includes(cors))process.exitCode=1
 }
})().catch(e=>{console.error(e);process.exitCode=1})
