"""Prepare a content-addressed expansion from reviewed files and player results."""
import gzip, io, hashlib, json, re, sys
from pathlib import Path
from stage_web import ROOT

def read(path):
    return json.loads(path.read_text())

def pack(manifest, report, folder):
    passed = {g['id'] for g in map(json.loads, report.read_text().splitlines())
              if not g.get('errors') and not g.get('failed') and g.get('changes',0)>=2 and g['frames']>=60}
    existing = read(ROOT/'production/metadata.json')
    index = {'objects':[], 'files':{}}
    records = {}
    chunks = bytearray()
    objects = folder/'objects'
    objects.mkdir(parents=True, exist_ok=True)

    def flush():
        if chunks:
            name = hashlib.sha256(chunks).hexdigest()+'.bin'
            (objects/name).write_bytes(chunks)
            index['objects'].append(name)
            chunks.clear()

    for key,g in sorted(read(manifest).items(),key=lambda item:item[1]['bytes']):
        if key in existing or key not in passed:
            continue
        ext = g['ext']
        if not re.fullmatch('[a-f0-9]{64}',key) or ext not in ('nes','gb','gbc','gba','sms','sfc','zip'):
            raise ValueError('Unexpected game filename')
        if ext=='zip' and (g['system']!='ARCADE' or not re.fullmatch('[a-z0-9_]{1,24}',g['arcade'])):
            raise ValueError('Invalid arcade set name')
        data = (manifest.parent/'inputs'/(key+'.'+ext)).read_bytes()
        if hashlib.sha256(data).hexdigest()!=key or len(data)!=g['bytes']:
            raise ValueError('Cartridge changed after test')
        buf = io.BytesIO()
        with gzip.GzipFile(fileobj=buf,mode='wb',mtime=0) as file:
            file.write(data)
        payload = buf.getvalue()
        if len(chunks)+len(payload)>16*1024*1024:
            flush()
        index['files'][key]=[ext,len(data),[[len(index['objects']),len(chunks),len(payload)]]]
        chunks.extend(payload)
        records[key]={k:v for k,v in g.items() if k in
            'title system year developer genre arcade controls sources description license notice'.split() and v}
    flush()
    if not records:
        raise ValueError('No new games passed')
    (folder/'index.json').write_text(json.dumps(index,separators=(',',':')))
    (folder/'metadata.json').write_text(json.dumps(records,ensure_ascii=False,separators=(',',':')))
    print(len(records),'games in',len(index['objects']),'packages')

if __name__=='__main__':
    pack(*map(Path,sys.argv[1:]))
