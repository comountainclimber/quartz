"""Write only fully verified R2 game records to the Vercel build input."""
import argparse
import json
import re
from pathlib import Path
from stage_web import ROOT

def compile_index(batches):
    known=json.loads((ROOT/'production/metadata.json').read_text())
    export={'objects':[],'files':{}}
    for folder in batches:
        data=json.loads((folder/'index.json').read_text())
        verified=set(json.loads((folder/'verified.json').read_text()))
        for game_id,(ext,size,ranges) in data['files'].items():
            if not all(data['objects'][i] in verified for i,_,_ in ranges):
                continue
            if not re.fullmatch('[0-9a-f]{64}',game_id) or game_id not in known:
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
            export['files'][game_id]=[ext,size,chunks]
    return export
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('batches',type=Path,nargs='+')
    p.add_argument('--write',action='store_true')
    args=p.parse_args()
    data=compile_index(args.batches)
    print('Verified release:',len(data['files']),'titles from',len(data['objects']),'objects')
    if args.write:
        dest=ROOT/'production/library.json'
        existing=set(json.loads(dest.read_text())['files']) if dest.exists() else set()
        if not data['files'] or not existing.issubset(data['files']):
            raise ValueError('Would remove live games')
        dest.write_text(json.dumps(data,separators=(',',':'))+'\n')
