"""Write only fully verified R2 game records to the Vercel build input."""
import argparse
import json
import re
from pathlib import Path
from stage_web import ROOT

def compile_index(batches, additions=None):
    known=json.loads((ROOT/'production/metadata.json').read_text())
    export={'objects':[],'files':{}}
    for folder in batches:
        data=json.loads((folder/'index.json').read_text())
        rows=folder/'metadata.json'
        records=json.loads(rows.read_text()) if rows.is_file() else {}
        verified=set(json.loads((folder/'verified.json').read_text()))
        # A playlist is one release. Its secondary files never get their own
        # library cards, and no disc is published until the set is complete.
        playlist=folder/'playlist.json'
        discs=json.loads(playlist.read_text()) if playlist.exists() else []
        if discs:
            if len(discs)!=len(set(discs)) or set(discs)!=set(data['files']):
                raise ValueError('Invalid disc playlist')
            if not set(data['objects']).issubset(verified):
                raise ValueError('Incomplete disc upload')
            if records.get(discs[0],{}).get('discs')!=discs:
                raise ValueError('Disc metadata mismatch')
        for game_id,(ext,size,ranges) in data['files'].items():
            if not all(data['objects'][i] in verified for i,_,_ in ranges):
                continue
            if game_id not in known and game_id in records and additions is not None:
                record=records[game_id]
                expected={'nes':'NES','gb':'GB','gbc':'GBC','gba':'GBA','sms':'SMS','sfc':'SNES','zip':'ARCADE','chd':'PS1'}
                if not record.get('title') or record.get('system')!=expected.get(ext):
                    raise ValueError('Incorrect title or platform')
                if ext=='zip' and not re.fullmatch('[a-z0-9_]{1,24}',record.get('arcade','')):
                    raise ValueError('Unknown arcade driver')
                if any(not url.startswith('https://') for url in record.get('sources',[])):
                    raise ValueError('Unexpected source URL')
                # A few homebrew releases require the original documentation
                # to travel with the cartridge. Serve those notes as plain text.
                if 'https://archive.org/details/retro-pie-homebrew-collection' in record.get('sources',[]):
                    doc=ROOT/'apps/web/compat/notices'/(game_id+'.txt')
                    if not re.fullmatch('[a-f0-9]{64}',game_id) or doc.read_text()!=record.pop('notice').replace('\r\n','\n').replace('\r','\n'):
                        raise ValueError('Missing or changed author documentation')
                    record['readme']=True
                additions[game_id]=record
                known[game_id]=record
            if not re.fullmatch('[0-9a-f]{64}',game_id) or (game_id not in known and game_id not in discs[1:]):
                raise ValueError('Unknown catalog record')
            if not re.fullmatch('nes|a26|gb|gbc|gba|gg|sms|gen|md|sfc|smc|pce|z64|v64|n64|chd|zip',ext):
                raise ValueError('Unrecognized game format')
            chunks=[]
            for i,offset,length in ranges:
                key=data['objects'][i]
                if not re.fullmatch('[0-9a-f]{64}\\.bin',key):raise ValueError('Unexpected object key')
                if offset<0 or length<=0 or offset+length>(folder/'objects'/key).stat().st_size:
                    raise ValueError('Invalid game range')
                if key not in export['objects']:export['objects'].append(key)
                chunks.append([export['objects'].index(key),offset,length])
            if not chunks or game_id in export['files']:raise ValueError('Invalid file record')
            if discs:
                if ext!='chd' or sum(x[2] for x in chunks)!=size or any(
                    start!=0 or length!=(folder/'objects'/export['objects'][i]).stat().st_size for i,start,length in chunks
                ):
                    raise ValueError('Expected complete, independently verified CHD segments')
                dest=export['files'] if game_id==discs[0] else export.setdefault('discs',{})
                dest[game_id]=[ext,size,chunks,True]
            else:
                export['files'][game_id]=[ext,size,chunks]
    return export
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('batches',type=Path,nargs='+')
    p.add_argument('--write',action='store_true')
    args=p.parse_args()
    additions={}
    data=compile_index(args.batches,additions)
    print('Verified release:',len(data['files']),'titles from',len(data['objects']),'objects')
    if args.write:
        dest=ROOT/'production/library.json'
        existing=set(json.loads(dest.read_text())['files']) if dest.exists() else set()
        if not data['files'] or not existing.issubset(data['files']):
            raise ValueError('Would remove live games')
        if additions:
            from production_metadata import export
            metadata=json.loads((ROOT/'production/metadata.json').read_text())
            metadata.update(additions)
            export('metadata.json',metadata)
        dest.write_text(json.dumps(data,separators=(',',':'))+'\n')
