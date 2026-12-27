"""Build the public app from checked-in files. No access to private/ is needed."""
from pathlib import Path
import hashlib, json, re, shutil
from stage_web import ROOT, FILES, WEB

def build():
    src=ROOT/'production'
    target=ROOT/'dist'
    if target.is_symlink():raise ValueError('Linked dist directory')
    target.mkdir(exist_ok=True)
    expected={'public-media.js'}
    def copy(path,key):
        expected.add(key)
        if path.resolve()!=path or not path.is_file():raise ValueError(key)
        output=target/key
        output.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(path,output)
    config=json.loads((src/'objects.json').read_text())
    if (src/'library.json').is_file():
        library=json.loads((src/'library.json').read_text())
        if not set(library['files']) <= set(json.loads((src/'metadata.json').read_text())):
            raise ValueError('Unknown game in release')
        meta=json.loads((src/'metadata.json').read_text())
        # Ship the carousel screenshots with the app. Keep their pinned
        # source links in metadata for attribution and fallback.
        config['spotlight']={}
        for shot in sorted((WEB/'art/spotlight').glob('*.png')):
            if not re.fullmatch('[a-f0-9]{64}',shot.stem) or not meta.get(shot.stem,{}).get('screenSource'):
                raise ValueError('Unknown spotlight screenshot '+shot.name)
            name='art/spotlight/'+shot.name
            copy(shot,name)
            config['spotlight'][shot.stem]='./'+name
        extra=set()
        for key in library['files']:
            if meta[key].get('homebrew'):
                for field,ext in [('imageSource','webp'),('screenSource','png')]:
                    name=meta[key][field]
                    if not re.fullmatch(r'\./art/homebrew/[a-f0-9]{20}\.'+ext,name):
                        raise ValueError('Invalid homebrew media path')
                    copy(WEB/name,name[2:])
            discs=meta[key].get('discs')
            if discs:
                if discs[0]!=key or len(set(discs))!=len(discs) or meta[key]['system']!='PS1':
                    raise ValueError('Invalid public playlist')
                extra.update(discs[1:])
        if extra!=set(library.get('discs',{})) or extra.intersection(library['files']):
            raise ValueError('Unknown or missing secondary discs')
        config['library']=library
    for key in FILES:
        if key in ('Orbit.nes','Pulse.gb','Pulse.gbc','public-media.js') or key.startswith(('pkg/','notices/')):continue
        copy(WEB/key,key)
    for key in ['pkg/quartz.js','pkg/quartz_bg.wasm','404.html','notices/index.txt','notices/option-ext-0.2.0.crate','notices/rust-library.html']:
        copy(src/'runtime'/key,key)
    config['firmware']={}
    for system,size in [('GBA',16384),('PS1',524288)]:
        name='firmware/'+system.lower()
        data=(src/'runtime'/(name+'.bin')).read_bytes()
        if len(data)!=size:raise ValueError('Invalid replacement BIOS')
        config['firmware'][system]=hashlib.sha256(data).hexdigest()
        for suffix in ('.bin','-license.txt'):
            copy(src/'runtime'/(name+suffix),name+suffix)
    for key in ('metadata','classics'):
        data=(src/(key+'.json')).read_bytes()
        rows=json.loads(data)
        if key=='metadata' and len(rows)<1755:raise ValueError('Incomplete catalog')
        if key=='classics' and len(rows['online'])<18905:raise ValueError('Incomplete Classics')
        name=hashlib.sha256(data).hexdigest()+'.json'
        copy(src/(key+'.json'),name)
        config[key]=name
    (target/'public-media.js').write_text('export default '+json.dumps(config)+'\n')
    # Cache only the application, native metadata, and the public demo set.
    offline=sorted(key for key in expected if key.endswith(('.js','.wasm','.css','.webmanifest'))
        or key in ('index.html','brand/monolith.svg','art/orbit.png','art/orbit-word.png',config['metadata'])
        or key.startswith(('icon-','art/originals/','art/spotlight/')))
    offline=[key for key in offline if not key.startswith('compat/')]
    offline.extend(config['origin']+'/'+config['objects'][key] for key in ('Orbit.nes','Pulse.gb','Pulse.gbc','catalog.json'))
    version=hashlib.sha256()
    for key in sorted(expected):
        version.update(key.encode())
        version.update((target/key).read_bytes())
    worker=(WEB/'sw.js').read_text()
    version.update(worker.encode())
    (target/'sw.js').write_text('const revision="'+version.hexdigest()[:16]+'",assets='+json.dumps(offline)+'\n'+worker)
    expected.add('sw.js')
    manifest={}
    for file in target.rglob('*'):
        if not file.is_file():continue
        if file.is_symlink() or file.relative_to(target).as_posix() not in expected:
            raise ValueError('Unexpected file in dist: '+file.name)
        data=file.read_bytes()
        if any(s in data for s in (b'/Users/',b'/Volumes/',b'GoogleDrive-',b'/private/var/',b'@havenly.com')):raise ValueError(file.name)
        if b'@gmail.com' in data and file.parent.name!='notices':raise ValueError(file.name)
        manifest[file.relative_to(target).as_posix()]=hashlib.sha256(data).hexdigest()
    print('Built',len(manifest),'public files')
    (ROOT/'production-inventory.json').write_text(json.dumps(manifest,indent=2))
if __name__=='__main__':build()
