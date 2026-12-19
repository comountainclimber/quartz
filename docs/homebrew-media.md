# Homebrew media

[Browse the collection](https://quartz-pearl-three.vercel.app/#homebrew)

The public catalog uses the SHA-256 cartridge ID to attach credits, histories, artwork and screenshots to a specific edition. The homebrew flag distinguishes community releases from the built-in Quartz Originals. A development demo can have its own entry. Keep it out of Play instantly with `demoOnly`.

## Recapture released frames

Install the pinned Node dependencies with `npm ci` and build the public site with `python3 scripts/production.py`. The capture script reads the same generated JavaScript and WASM as the browser. It accepts local Quartz packs containing an index.json and the corresponding objects directory. Never commit these packs.

```sh
node scripts/capture-homebrew.mjs /path/to/pack /path/to/another-pack
```

For each selected cartridge, the script checks the byte length and SHA-256 digest, plays back the recorded input profile and saves the chosen frame to `target/hb/frames/<id>.png`. Set `QUARTZ_IDS` to a JSON file listing a subset of cartridge IDs. Use a separate process for each shard by setting `SHARDS` and the zero-based `SHARD` number.

## Review a new entry

```sh
QUARTZ_IDS=target/review.json PROFILE=5 FRAMES=120,1780,2800,3350,4200 \
  node scripts/capture-homebrew.mjs --sample /path/to/pack
```

Sample names include the profile and frame. Choose a clear frame that shows the game in motion when possible. Check for flashing transitions, blank output and splash screens. A sampled image alone cannot establish playability. For a game that produced no usable image, link an archived still in `archiveScreen` and omit `capture`. Preserve the attribution.

Use original artwork where available and record the creator page in `artSource`. For a replacement, pass the metadata including its cartridge ID and the decoded screenshot to `jacket` from [homebrew-cover.mjs](../scripts/homebrew-cover.mjs). Encode the returned canvas as WebP at quality 92. Mark the result as a Quartz cover design. Include a history source and preserve the original release notes and licenses. Leave unverified release years blank.

Save reviewed images in `apps/web/art/homebrew/` using the first 20 hexadecimal characters of the file's SHA-256 digest. Reference the PNG in `screenSource` and WebP in `imageSource` in `production/metadata.json`. The release builder only copies files referenced by published records. Verify the clean build with `node tests/homebrew.cjs` using Playwright and Chrome. The test exercises browsing, image decoding and launching the selected cartridge.
