"""Stage a static release. Never upload a checkout or local preview directory."""
from pathlib import Path
import hashlib
import json
import shutil
import subprocess
import zipfile

from stage_web import ROOT, stage

def notices():
    raw = subprocess.check_output(['cargo','metadata','--offline','--locked','--format-version','1',
                                   '--filter-platform','wasm32-unknown-unknown'], cwd=ROOT)
    packages = json.loads(raw)['packages']
    blocks = ['Quartz web build · dependency notices', 'See rust-library.html and option-ext-0.2.0.crate in this directory.']
    files = set((ROOT/'docs/licenses').glob('*.txt'))
    files.update(ROOT/'vendor/rustyn64'/n for n in ('LICENSE-APACHE','LICENSE-MIT','NOTICE'))
    for pkg in packages:
        name, version = pkg['name'], pkg['version']
        if name.startswith('quartz-'):
            continue
        src = pkg['source'] or ''
        directory = Path(pkg['manifest_path']).parent
        url = pkg['repository'] or ''
        license_id = pkg['license']
        if src.startswith('registry+'):
            url = f'https://crates.io/crates/{name}/{version}'
        if src.startswith('git+'):
            url = src[4:].split('?')[0].split('.git')[0]+'/tree/'+src.split('#')[-1]
            if 'jsgroth/jgenesis' in src:
                license_id = 'GPL-3.0'
                files.add(next(d/'LICENSE' for d in directory.parents if (d/'LICENSE').is_file()))
            elif name=='ps1-core':
                license_id = 'MIT'
        if not license_id:
            raise ValueError('Unknown dependency license '+name)
        blocks.append(f'{name} {version} · {license_id} · {url}')
        files.update(p for p in directory.iterdir() if p.is_file() and
                     p.name.upper().startswith(('COPYING','LICENSE','COPYRIGHT','NOTICE','AUTHORS')))
    seen = set()
    for p in sorted(files):
        item = p.read_text().strip()
        if item in seen:
            continue
        seen.add(item)
        blocks.append(f'\n===== {p.parent.name} / {p.name} =====\n{item}')
    return '\n'.join(blocks)+'\n'

def release():
    base = stage()
    assets = base/'assets'
    for name in ['quartz.js','quartz_bg.wasm']:
        shutil.copyfile(ROOT/'target/publish/pkg'/name,assets/'pkg'/name)
    (assets/'notices/index.txt').write_text(notices())
    (assets/'404.html').write_text('<!doctype html><title>Quartz</title><a href="/">Return to Quartz</a>')
    hashes = {}
    with zipfile.ZipFile(base/'quartz.zip','w',zipfile.ZIP_DEFLATED) as archive:
        for file in sorted(assets.rglob('*')):
            if not file.is_file():
                continue
            data = file.read_bytes()
            name = file.relative_to(assets).as_posix()
            if file.is_symlink() or any(s in data for s in (b'/Users/', b'GoogleDrive-', b'@havenly.com', b'/private/var/')):
                raise ValueError('Private build path or identifier in '+name)
            hashes[name] = hashlib.sha256(data).hexdigest()
            archive.writestr(name,data)
    (base/'inventory.json').write_text(json.dumps(hashes,indent=2))
    return base

if __name__=='__main__':
    print(release())
