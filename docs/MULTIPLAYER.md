# Multiplayer

Quartz runs every emulator in the player's browser. "Play with friends" lets a
second browser join a running game, see and hear it, and hold one of the
console's controllers. This document records the design and the reasons for it.

## Session model: one host, streamed to guests

The browser that started the game is the **host**. It keeps running the
emulator exactly as before. Each **guest** connects to the host directly with
WebRTC, receives the host's canvas and audio as a media stream, and sends the
state of its controller back over a data channel. The host merges local and
remote controllers into the ports of the emulated console on every frame.

Why not netplay with input synchronisation? Lockstep or rollback netplay needs a
deterministic core, cheap save states and the same game bytes on both sides.
Only the cartridge cores (`states()` is true) satisfy the first two, the worker
cores for N64, PlayStation and Dreamcast satisfy neither, and the libretro
compatibility cores run inside a separate runtime. Streaming works for all of
them with one code path, the guest never downloads the game, and the host's
save states, memory cards and rewind history stay the single source of truth.
Rollback for the deterministic cartridge cores remains possible later as an
optimisation on top of the same transport; the room, invite and controller-slot
UI would not change.

### Controller slots

Each system exposes a fixed number of ports: NES, SNES, Genesis, PlayStation and
arcade sets have two, Nintendo 64 has four, everything else one. The Rust
`Core` trait gained `set_pad(port, input, stick)` for ports beyond the first;
`Console.set_pad` exposes it to the page, the worker forwards a `pads` array for
threaded cores, and the libretro shim calls `_simulate_input` for extra ports.
Nintendo 64 reports four plugged-in controllers at boot because games enumerate
the ports once with `osContInit`. PlayStation marks port 2 connected at load.

The host owns the slot table. The host holds slot 1 by default, the first guest
takes slot 2 and later guests take the next free slot or **Watch**. The host can
move anyone, including itself, to any slot, or hand slot 1 to a friend on a
single-controller console. A kicked guest's slot frees immediately.

## Transport: WebRTC peer to peer, signalled through Vercel

Video, audio and input never touch a server. Each guest opens one
`RTCPeerConnection` to the host with:

- a `video` and an `audio` transceiver (`recvonly` on the guest), fed on the host
  by `canvas.captureStream()` and a `MediaStreamAudioDestinationNode` on the
  existing gain node, with `contentHint = 'motion'` and
  `degradationPreference = 'maintain-framerate'` so the frame rate survives on
  slow links;
- a reliable, ordered `control` data channel for the join handshake, roster,
  slot changes, pause state, kicks and latency pings;
- an unreliable, unordered `input` data channel (`maxRetransmits: 0`) carrying
  eight-byte controller samples with a sequence number. The guest sends a sample
  whenever its buttons or stick change and repeats the last one every 100 ms, so
  a lost packet costs at most one repeat interval.

Only the SDP offer, answer and ICE candidates need a rendezvous. Two signalling
paths exist behind one interface in `apps/web/multiplayer.js`:

1. **Mailbox on the existing serverless setup** (`api/room.js`). Each room is a
   Redis list keyed by a six-character code; `POST` appends a message, `GET`
   returns everything after a cursor. Clients poll every 300 ms while
   connecting and the host keeps polling slowly while the room is open so late
   guests can still join. The store is any Upstash-compatible Redis REST
   endpoint, configured by `KV_REST_API_URL` and `KV_REST_API_TOKEN` (what the
   Vercel marketplace integration injects) or `UPSTASH_REDIS_REST_URL` and
   `UPSTASH_REDIS_REST_TOKEN`. Rooms expire after an hour of inactivity.
2. **Hosted fallback**. When the deployment has no store configured, the
   endpoint answers 503 and the client uses the public PeerJS signalling server
   at `0.peerjs.com` over a WebSocket, speaking its small relay protocol
   directly without the PeerJS library. The host registers as
   `quartz-<code>`; a guest registers a random id and the server relays our
   signalling envelopes between them.

The mailbox is the chosen primary because it keeps every byte on infrastructure
the project already deploys and configures, it is a few dozen lines with no
dependency, and it costs one function invocation per poll rather than a
long-lived connection, which Vercel functions cannot hold. Websocket signalling
services are better engineered for this, but they add an account, a secret and
an outage surface. The fallback exists so the feature works on the very first
deploy before any store is provisioned; it carries only session descriptions,
never game data.

ICE uses Google's public STUN servers. There is no TURN relay, so two guests
behind symmetric NATs will fail to connect; the join dialog reports the timeout.
Adding a TURN server is a one-line change to the ICE configuration.

## Latency

Input latency for a guest is one network hop plus the time to the next emulated
frame on the host. Video latency is encode plus one hop plus decode, typically
one to three frames in the same region. There is no prediction or rollback: the
host is authoritative and a guest always sees the host's picture. For the
host, nothing changes; local input is applied the same frame as before.

## Fit with the static site and Vercel

- `apps/web/multiplayer.js` holds the session logic and `apps/web/friends.js`
  the UI. Both are plain modules staged like the rest of the player.
- `api/room.js` follows `api/game.js`: a web-standard `GET`/`POST` function.
  Without a store it is a stub that reports `unconfigured`.
- No build step, bundle or framework changes. The service worker caches the two
  new modules with the application.
- Invite links are `./?room=<code>` with `&game=<id>` appended when the game is a
  public release, so the existing `?game=` route still produces the game's Open
  Graph preview when the link is shared.

## Testing

`tests/multiplayer.cjs` serves `dist/` through Playwright route interception,
exactly like `tests/production.cjs`, runs the real `api/room.js` handler against
an in-memory store for signalling, opens the host and guest in two browser
contexts, and asserts the roster on both sides, a decoding video on the guest
and a guest button press arriving at the host's second controller port.

Both peers run in one headless browser, so ICE has to connect a machine to
itself. That works on CI runners and on a plain laptop, but not behind a VPN
that owns the default route (Cloudflare WARP, for example): Chrome then only
offers the tunnel address as a host candidate, and the tunnel never delivers
packets back to that address locally. On such a machine run the test in the
Playwright container, which has its own network namespace:

```bash
docker run --rm -v "$PWD":/work -w /work -e NODE_PATH=/work/node_modules mcr.microsoft.com/playwright:v1.49.1-jammy node tests/multiplayer.cjs
```

The test prefers Google Chrome, like `tests/production.cjs`, and falls back to
Playwright's bundled Chromium when Chrome is not installed.
