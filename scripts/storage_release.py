"""Separate a Vercel release from public, content-addressed Quartz R2 objects."""
import argparse
from pathlib import Path
import hashlib
import json
import re
import tempfile
from stage_web import ROOT, FILES

BUCKET = 'quartz-retro-public'
DEMOS = ('Orbit.nes', 'Pulse.gb', 'Pulse.gbc')
FIELDS = ('id', 'title', 'system', 'year', 'genre', 'publisher', 'developer', 'franchise', 'players')
def catalog():
    # Build from positive field and file lists. Never walk the collection,
    # include file paths, or copy third-party images or descriptions.
    directory = ROOT/'private'
    by_id = {}
    for filename in ('catalog.json','systems.json','A26-media.json','GBA-media.json',
                     'GBC-media.json','GENESIS-media.json','SNES-media.json','N64-media.json',
                     'ps1-discs-media.json','retrobrews-media.json','handheld-media.json','editorial.json'):
        for item in json.loads((directory/filename).read_text()):
            if not re.fullmatch('[0-9a-f]{64}',item['id']):
                raise ValueError('Invalid catalog key')
            row = by_id.setdefault(item['id'],{})
            for field in FIELDS:
                value = item.get(field)
                if field=='year':
                    if isinstance(value,int) and 1900<=value<2100:
                        row[field]=value
                elif isinstance(value,str) and value:
                    row[field]=value
            if filename=='editorial.json':
                for field in ('history','description'):
                    if item.get(field):
                        row[field]=item[field]
                if item.get('historySource','').startswith('https://'):
                    row['historySource']=item['historySource']
    for row in by_id.values():
        row.setdefault('system','NES')
        if not row.get('title'):
            raise ValueError('Missing title')
    return list(by_id.values())

def split(release, endpoint, include_catalog=False):
    if not re.fullmatch(r'https://[a-z0-9.-]+',endpoint):
        raise ValueError('Expected an HTTPS media origin')
    inventory = json.loads((release/'inventory.json').read_text())
    if set(inventory) != set(FILES)|{'404.html'}:
        raise ValueError('Unexpected release contents')
    out=Path(tempfile.mkdtemp(prefix='quartz-split-',dir=ROOT/'target'))
    storage=out/BUCKET
    site=out/'vercel'
    storage.mkdir()
    objects={}
    def put(name,data):
        if any(v in data for v in (b'/Users/',b'GoogleDrive-',b'@havenly.com',b'@gmail.com',b'file://')):
            raise ValueError('Unexpected private data')
        digest=hashlib.sha256(data).hexdigest()
        key=digest+Path(name).suffix
        (storage/key).write_bytes(data)
        objects[name]=key
    for name,expected in inventory.items():
        data=(release/'assets'/name).read_bytes()
        if hashlib.sha256(data).hexdigest()!=expected:
            raise ValueError('Release drift '+name)
        if name in DEMOS:
            if data!=(ROOT/'homebrew'/name).read_bytes():
                raise ValueError('Unknown demo')
            put(name,data)
        else:
            dest=site/name
            dest.parent.mkdir(exist_ok=True,parents=True)
            dest.write_bytes(data)
    if include_catalog:
        put('catalog.json',json.dumps(catalog(),ensure_ascii=False,separators=(',',':')).encode())
    config={'origin':endpoint,'objects':objects}
    (site/'public-media.js').write_text('export default '+json.dumps(config)+'\n')
    (out/'inventory.json').write_text(json.dumps({
        str(f.relative_to(site)):hashlib.sha256(f.read_bytes()).hexdigest()
        for f in sorted(site.rglob('*')) if f.is_file()},indent=2))
    (out/'objects.json').write_text(json.dumps(config,indent=2))
    print(out)

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('release',type=Path)
    p.add_argument('origin')
    p.add_argument('--catalog',action='store_true')
    args=p.parse_args()
    split(args.release,args.origin,args.catalog)
