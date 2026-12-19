"""Compare anonymous R2 bytes to the release index before exposing Play."""
import concurrent.futures as futures, gzip, hashlib, json, sys, time, urllib.request, urllib.error
from pathlib import Path
from stage_web import ROOT

base=Path(sys.argv[1])
data=json.loads((base/'index.json').read_text())
url=json.loads((ROOT/'production/objects.json').read_text())['origin']
progress=base/'verified.json'
done=set(json.loads(progress.read_text()) if progress.exists() else [])
def read(key,headers,method='GET'):
    req=urllib.request.Request(url+'/'+key,headers={'User-Agent':'Quartz/1.0 (+https://quartz-pearl-three.vercel.app)','Origin':'https://quartz-pearl-three.vercel.app',**headers},method=method)
    return urllib.request.urlopen(req,timeout=90)
def verify(key):
    path=base/'objects'/key
    size=path.stat().st_size
    try:
        with read(key,{},'HEAD') as res:
            if int(res.headers['Content-Length'])!=size:raise ValueError('R2 size mismatch')
        with read(key,{'Range':'bytes=12-139'}) as res:
            if res.status!=206 or res.headers.get('Access-Control-Allow-Origin')!='*':raise ValueError('Range or CORS failure')
            with path.open('rb') as f:
                f.seek(12)
                if res.read(129)!=f.read(128):raise ValueError('Incorrect range')
        with read(key,{}) as res:
            h=hashlib.sha256()
            while True:
                b=res.read(2**20)
                if not b:break
                h.update(b)
            if h.hexdigest()!=key.split('.')[0]:raise ValueError('SHA mismatch')
        return key
    except urllib.error.HTTPError as e:
        if e.code!=404:print(key[:7],e.code)
    except Exception as e:print(key[:7],str(e)[:100])
def count():
    return sum(all(data['objects'][i] in done for i,_,_ in chunks) for ext,size,chunks in data['files'].values())
def check_index():
    for key,(ext,size,chunks) in data['files'].items():
        h=hashlib.sha256()
        total=0
        for i,start,length in chunks:
            with (base/'objects'/data['objects'][i]).open('rb') as f:
                f.seek(start)
                raw=f.read(length)
                if ext!='chd':raw=gzip.decompress(raw)
                h.update(raw)
                total+=len(raw)
        if total!=size or h.hexdigest()!=key:raise ValueError('Bad game range '+key)
    print('Local ranges valid',len(data['files']))
if __name__=='__main__':
    check_index()
    with futures.ThreadPoolExecutor(3) as pool:
        for cycle in range(90):
            pending=[k for k in data['objects'] if k not in done]
            for task in futures.as_completed([pool.submit(verify,k) for k in pending]):
                key=task.result()
                if key:
                    done.add(key)
                    progress.with_suffix('.tmp').write_text(json.dumps(sorted(done)))
                    progress.with_suffix('.tmp').replace(progress)
                    print(time.strftime('%H:%M:%S'),key[:8],len(done),'verified objects;',count(),'games')
            if count()==len(data['files']):sys.exit(0)
            print(time.strftime('%H:%M:%S'),'pending',len(data['objects'])-len(done))
            time.sleep(150)
        sys.exit(1)
