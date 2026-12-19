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
player.js controller-view.js video-gpu.js audio-stream.js n64-audio.js core-session.js core-worker.js gamepad.js player-input.js player-history.js player.css systems.js collection.js public-media.js remote-game.js multiplayer.js friends.js
compat/arcade.html
compat/dsp.js
compat/mame2003_plus_libretro.js
compat/mame2003_plus_libretro.wasm
compat/mupen64plus_next_libretro.js
compat/mupen64plus_next_libretro.wasm
compat/n64.html
compat/notices/index.txt
compat/notices/9cb14bcb9101f118314d1dedb3a2f368e33eba9cb964de29919cfa09e3a54b00.txt
compat/notices/c50e1d3923c9f36d20c0dc57f412064a9a570b060544fefdedce1e1fc084eb4c.txt
compat/notices/50e1eeb76832b084b491e2aa79c9623b293977b13ec03fe08cd1b3fb7cddcd01.txt
compat/notices/447503b850a89c4fb894f5482c4eba7989fcabb9eee9edb87e85bdee87587f68.txt
compat/notices/7ce5f05b2b5ab233d2fc1015c16b5e41ea11555f59b2e9d1aaae4695bd478f51.txt
compat/notices/24058f76988987da15c29187298ebd34749ec2d83851f3d30f68f00af6bc25d2.txt
compat/notices/95de1607ce4b06b337d67fe28b00f27492c553dcacda71872f55d4a9f232e0ee.txt
compat/notices/mame.txt
compat/notices/mupen.txt
compat/notices/snes9x.txt
compat/retro.js
compat/snes9x.js
compat/snes9x.wasm
brand.html brand.js pkg/quartz.js pkg/quartz_bg.wasm
art/orbit-word.png art/orbit.png art/recent.svg art/controls.svg art/quartz.svg
originals.js art/originals/orbit.png art/originals/pulse.png art/originals/pulse-color.png
art/originals/orbit-screen.png art/originals/pulse-screen.png art/originals/pulse-color-screen.png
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
