#!/bin/sh
# Produce the same runtime for the local preview and production.
set -eu
cd -P "$(dirname "$0")/.."
. ./env.sh
export CARGO_ENCODED_RUSTFLAGS="--remap-path-prefix=$PWD=/quartz"
export CARGO_TARGET_DIR="$PWD/target/publish"
cargo build --locked -p quartz-platform-web --target wasm32-unknown-unknown --release
wasm-bindgen --target web --no-typescript --out-dir target/publish/pkg --out-name quartz \
    target/publish/wasm32-unknown-unknown/release/quartz_platform_web.wasm
python3 - <<'PY'
import sys
from pathlib import Path
sys.path.insert(0, 'scripts')
from public_web import notices
stage = Path('target/publish')
files = {'notices/index.txt':notices().encode()}
for name in ['pkg/quartz.js','pkg/quartz_bg.wasm']:
    files[name]=(stage/name).read_bytes()
for name,data in files.items():
    if any(token in data for token in [b'/Users/',b'/Volumes/',b'GoogleDrive-',b'/private/var/']):
        raise ValueError('Private build path in '+name)
for root in [Path('apps/web'),Path('production/runtime')]:
    for name,data in files.items():
        (root/name).parent.mkdir(parents=True,exist_ok=True)
        (root/name).write_bytes(data)
PY
