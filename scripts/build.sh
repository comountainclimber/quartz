#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
. ./env.sh
sh scripts/build-runtime.sh
if [ ! -f homebrew/Orbit.nes ]; then python3 homebrew/orbit.py; fi
if [ ! -f homebrew/Pulse.gb ] || [ ! -f homebrew/Pulse.gbc ]; then python3 homebrew/pulse.py; fi
cp homebrew/Orbit.nes homebrew/Pulse.gb homebrew/Pulse.gbc apps/web/
if [ "${QUARTZ_AUDIT:-0}" = 1 ]; then
  cargo fetch --locked
  python3 scripts/licenses.py
fi
mkdir -p apps/web/brand
if [ -d design/directions ]; then cp design/directions/*.svg apps/web/brand/; fi
