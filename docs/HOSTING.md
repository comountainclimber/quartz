# Quartz hosting and usage

The hosting target is the personal Vercel project `quartz`. Its $3 usage
budget sends alerts at 50%, 75% and 100% and pauses production at 100%.
[Vercel checks periodically](https://vercel.com/docs/spend-management),
so usage can exceed the threshold. Pausing Vercel leaves public R2 URLs
reachable. A $10 combined monthly ceiling cannot be enforced by this check.

## Estimating costs for Quartz only

Use the [bucket metrics](https://developers.cloudflare.com/r2/platform/metrics-analytics/)
for `quartz-retro-public` over the current R2 billing cycle. Enter this
bucket's peak stored bytes and cumulative Class A and Class B requests.
Replace the example zeros with the values observed. Use the personal Vercel
CLI login, with `vercel` on PATH.

```sh
echo '{"bucket":"quartz-retro-public","peak_bytes":0,"class_a":0,"class_b":0}' | python3 scripts/quartz_cost.py -
```

The script reads the current Vercel project spend, validates the active
pause settings, and exits with an error at either the $3 hosting or $7 R2
threshold. It runs on demand and changes no settings. The two providers may
have different billing dates. Vercel's team subscription and other projects
are excluded.

The estimate uses [Standard R2 pricing](https://developers.cloudflare.com/r2/pricing/).
It assumes no shared credits, reserves the higher announced $0.0185 per
GB-month for the full month at peak storage, and shows both proportional
operation charges and a reserve rounded up to whole billing units. Cloudflare
applies rounding and credits across shared usage. The reserve may exceed the
actual incremental invoice amount. No other bucket's activity enters either
calculation.

## Production and local playback

A push or merge to main builds the static site with `python3 scripts/production.py`.
Vercel serves only `dist/`. Preview branches are disabled. The public library
uses anonymous byte ranges from the Quartz R2 bucket. The local preview reads
the same titles from the loopback server. Both paths use the same player.

After Rust changes, install the wasm32-unknown-unknown target and the
wasm-bindgen CLI version pinned by Cargo.lock. Fetch the locked dependencies
and run `sh scripts/build-runtime.sh`. This updates both the local preview and
the checked-in release WASM and bindings. Commit the runtime and notices with
the Rust changes. Vercel copies those files without invoking Cargo.
On a fresh checkout, run `sh scripts/build.sh` before native unit tests.
It also generates the three original test cartridges from Python source.

With the staged packages available locally, refresh the index of verified
objects and exercise startup before publishing.

```sh
python3 scripts/release_games.py target/r2-library-v1 target/r2-small-v1 --write
python3 scripts/production.py
FRAMES=120 EXTEND_STATIC=720 node tests/boot-staged.mjs target/r2-library-v1 target/r2-small-v1
```

After deployment, compare the public files with the release inventory using
`node tests/release.cjs https://quartz-pearl-three.vercel.app/ production-inventory.json`.
Verify controls and gameplay separately. The browser uses GBA and PlayStation
replacement firmware by default. The SNES core accepts a user-selected
8 KiB DSP file for each requested chip.

## Testing the demo-only split release without publishing

From the Quartz root, with Playwright and Chrome available, run

```sh
base=$(sh scripts/build-public.sh)
split=$(python3 scripts/storage_release.py "$base" https://quartz-storage.invalid)
node tests/storage-release.cjs "$split"
python3 tests/quartz_cost_test.py
```

The placeholder origin is intercepted in the test. For a real release,
rebuild with the selected public HTTPS object origin. The default object
set contains only the three Quartz demos. The optional `--catalog` flag
includes title metadata, game hashes and selected editorial content. Review
that file before making it public. The browser verifies each object against
the digest in its filename and uses anonymous GET requests without a referrer.
Use a public read origin that allows cross-origin GETs from the app.

Only the files directly under `$split/quartz-retro-public/` are R2 objects.
Only `$split/vercel/` is the Vercel deployment root. Keep the manifests
and checkout outside both uploads. Verify the deployed files using
`node tests/release.cjs "$SITE_URL" "$split/inventory.json"` and test an
anonymous session. Browser imports and saves are specific to the site origin.
