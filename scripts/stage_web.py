"""Prepare a local static-only Workers bundle in a fresh, private-free directory."""
import hashlib
import json
import shutil
import tempfile
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
WEB=ROOT/'apps/web'
FILES="""
install.js manifest.webmanifest icon-180.png icon-192.png icon-512.png
archive-frame.html online-pocket.js
index.html pocket.js pocket.css style.css controls.css library.js classics.js spotlight.js discovery.js discovery-guide.js system.html
player.js controller-view.js video-gpu.js audio-stream.js n64-audio.js core-session.js core-worker.js gamepad.js player-input.js player-history.js player.css systems.js collection.js public-media.js remote-game.js
compat/arcade.html
compat/dsp.js
compat/mame2003_plus_libretro.js
compat/mame2003_plus_libretro.wasm
compat/mupen64plus_next_libretro.js
compat/mupen64plus_next_libretro.wasm
compat/n64.html
compat/notices/index.txt
compat/notices/mame.txt
compat/notices/mupen.txt
compat/notices/snes9x.txt
compat/retro.js
compat/snes9x.js
compat/snes9x.wasm
brand.html brand.js pkg/quartz.js pkg/quartz_bg.wasm
art/orbit-word.png art/orbit.png art/recent.svg art/controls.svg art/quartz.svg
art/console.svg art/posters.js Orbit.nes Pulse.gb Pulse.gbc
""".split()
FILES+=['brand/'+key+'.svg' for key in ['01','01a','01b','01c','01d','01e','02','03','04','05','monolith']]
FILES+=['notices/'+n for n in ['index.txt','option-ext-0.2.0.crate','rust-library.html'] if (WEB/'notices'/n).is_file()]

def stage():
    output=ROOT/'target'
    output.mkdir(exist_ok=True)
    base=Path(tempfile.mkdtemp(prefix='quartz-web-',dir=output))
    assets=base/'assets'
    hashes={}
    for name in FILES:
        src=WEB/name
        if not src.is_file() or src.resolve()!=src:
            raise ValueError('Missing or linked asset '+name)
        if src.suffix in {'.nes','.gb','.gbc'} and src.read_bytes()!=(ROOT/'homebrew'/name).read_bytes():
            raise ValueError('Bundled cartridge differs from original homebrew')
        dest=assets/name
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(src,dest)
        hashes[name]=hashlib.sha256(dest.read_bytes()).hexdigest()
    (base/'wrangler.jsonc').write_text(json.dumps(dict(name='quartz',compatibility_date='2025-06-01',
        assets=dict(directory='./assets'),workers_dev=False,preview_urls=False),indent=2))
    (base/'inventory.json').write_text(json.dumps(hashes,indent=2))
    return base

if __name__=='__main__':print(stage())
