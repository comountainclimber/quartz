"""Export presentation metadata only. No file paths, game data or bundled art."""
import json, re
from pathlib import Path
from urllib.parse import urlparse
from stage_web import ROOT
from storage_release import catalog

DEST=ROOT/'production'
PRIVATE=ROOT/'private'
def load(path): return json.loads(path.read_text())
def export(name,data):
    value=json.dumps(data,ensure_ascii=False,separators=(',',':'))
    if re.search(r'(?i)/Users/|/Volumes/|/private/var/|GoogleDrive-|@havenly\.com|@gmail\.com|file://|[?&](?:token|access_token|api_key)=',value):
        raise ValueError('Unexpected private data in '+name)
    (DEST/name).write_text(value+'\n')

def link(s):
    return isinstance(s,str) and s.startswith('https://') and urlparse(s).hostname not in ('localhost','127.0.0.1','archive.org') and not urlparse(s).username

def main():
    existing={row['id']:row for row in catalog()}
    items={}
    for path in [PRIVATE/'catalog.json',PRIVATE/'systems.json',*sorted(PRIVATE.glob('*-media.json')),PRIVATE/'editorial.json']:
        for record in load(path):
            assert re.fullmatch('[a-f0-9]{64}',record['id'])
            items.setdefault(record['id'],{}).update(record)
    genres=load(ROOT/'docs/genres.json')
    fields='title year publisher developer genre system players franchise region history description reference firmware'.split()
    extra={}
    for key,g in items.items():
        base=existing.get(key,{})
        row={k:g[k] for k in fields if g.get(k) and g[k]!=base.get(k)}
        if key not in existing:
            if g['title']!='Nortis':raise ValueError('Review new platform for '+g['title'])
            row['system']='PS1'
        if base.get('system')=='NES' and not g.get('genre'):
            genre=genres.get(Path(g['coverFile']).stem+'.zip')
            if genre:row['genre']=genre
        if g.get('unavailable'):row['compatibility']=g['unavailable']
        row['sources']=[s for s in g.get('sources',[]) if link(s)]
        for k in ['referenceSource','historySource','imageSource','screenSource']:
            if link(g.get(k)):row[k]=g[k]
        # This pinned Git tree contains an alias, which raw GitHub serves as text.
        if g.get('system')=='GENESIS' and g['title']=='Sonic The Hedgehog 2':
            row['screenSource']=row['screenSource'].replace('%20%28Sonic%20Compilation%20~%20Sonic%20Classics%29.png','.png')
        extra[key]=row
    # Direct-play expansions were released separately from the original media lists.
    current=DEST/'metadata.json'
    if current.exists() and (DEST/'library.json').exists():
        live=load(DEST/'library.json')['files']
        for key,row in load(current).items():
            if key in live and row.get('homebrew'):
                # Preserve reviewed editions, artwork and WASM frame selections.
                extra[key]=row
            elif key in live and row.get('title') and row.get('system'):
                extra.setdefault(key,row)
    # Raw GitHub serves symlinks as text. Only substitute the exact pinned
    # URLs whose targets were checked against the same revision's Git tree.
    aliases=load(DEST/'art-aliases.json')
    for row in extra.values():
        for field in ('imageSource','screenSource'):
            if row.get(field) in aliases:
                row[field]=aliases[row[field]]
    export('metadata.json',extra)
    # Server-rendered share pages also need fields normally loaded by the browser from R2.
    export('preview-catalog.json',{key:{k:row[k] for k in ('title','system','year','description') if row.get(k)}
                                   for key,row in existing.items()})
    classic=load(PRIVATE/'classics.json')
    keys='id title year publisher genre release system archive pop art artKind artRegion screenArt developer players rating votes credit description playMode'.split()
    online=[{k:r[k] for k in keys if r.get(k) is not None} for r in classic['online']]
    assert all(re.fullmatch('[a-f0-9]{64}',r['id']) and re.fullmatch('[A-Za-z0-9_][A-Za-z0-9_().-]{0,199}',r['archive']) for r in online)
    export('classics.json',{'local':[k for k in classic['local'] if k in items],'online':online})
    print(len(extra),'library records,',len(online),'Classics')
if __name__=='__main__':main()
