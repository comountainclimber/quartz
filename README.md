<p align="center">
  <a href="https://quartz-pearl-three.vercel.app/"><img src="docs/quartz-title.svg" width="100%" alt="Quartz — Press Start to open the arcade"></a>
</p>

<h1 align="center">Quartz</h1>
<p align="center"><strong>13 systems &nbsp; ✦ &nbsp; 2,087 releases &nbsp; ✦ &nbsp; One browser tab</strong></p>
<p align="center">
  <a href="https://quartz-pearl-three.vercel.app/"><strong>▶ Play Quartz</strong></a> &nbsp; · &nbsp;
  <a href="https://quartz-pearl-three.vercel.app/#library">Browse the library</a> &nbsp; · &nbsp;
  <a href="#run-locally">Run locally</a> &nbsp; · &nbsp;
  <a href="https://github.com/comountainclimber/quartz/issues/new">Report a bug</a>
</p>

Quartz is a retro game library and player built with Rust and WebAssembly. Pick a game by its cover, plug in a controller and play in your browser. Your device runs the emulator and keeps your saves.

## First flight

[**Launch Orbit**](https://quartz-pearl-three.vercel.app/?game=0190b3eec53269dcf73587162f91e0a0fe89ec1ac023c8d0c8030cd739f4be41), an original NES game made for Quartz. Press <kbd>Enter</kbd> to launch your ship. Collect four stars and the meteors speed up. Get to ten and they speed up again.

[![Orbit running in Quartz with the right direction lit up on the NES controller](docs/orbit-player.png)](https://quartz-pearl-three.vercel.app/?game=0190b3eec53269dcf73587162f91e0a0fe89ec1ac023c8d0c8030cd739f4be41)

Want to see how a 24 KB cartridge works? [Read the source for Orbit](homebrew/orbit.py) or try [Pulse on Game Boy and Game Boy Color](homebrew/Pulse.md).

## Make your own Quartz cartridge

<table>
  <tr>
    <td align="center"><a href="https://quartz-pearl-three.vercel.app/?game=0190b3eec53269dcf73587162f91e0a0fe89ec1ac023c8d0c8030cd739f4be41"><img height="156" src="apps/web/art/originals/orbit.png" alt="Play Orbit on NES"></a></td>
    <td align="center"><a href="https://quartz-pearl-three.vercel.app/?game=5619535d61f81a824e8665b1bed1c325fb5fdf3a4a4ca692ad0916964f5dd27d"><img height="156" src="apps/web/art/originals/pulse.png" alt="Play Pulse on Game Boy"></a></td>
    <td align="center"><a href="https://quartz-pearl-three.vercel.app/?game=16d39c6ed03693a4a25eb619105223c600530d61f0da09887cf4f8987202eb22"><img height="156" src="apps/web/art/originals/pulse-color.png" alt="Play Pulse Color on Game Boy Color"></a></td>
  </tr>
  <tr>
    <td align="center"><a href="homebrew/orbit.py">Orbit · NES</a></td>
    <td align="center"><a href="homebrew/pulse.py">Pulse · GB</a></td>
    <td align="center"><a href="homebrew/Pulse.md">Pulse Color · GBC</a></td>
  </tr>
</table>

Try **Rush**, a playable remix of Pulse. From the root of a [local checkout](#run-locally), run this command with Python 3.9+ and the standard library.

```sh
python3 homebrew/starter.py
```

Drag `target/cartridges/Rush.gbc` onto the [Quartz library](https://quartz-pearl-three.vercel.app/#library) in a desktop browser. Choose **Rush → Play game**, press <kbd>Enter</kbd> and catch the first diamond in the center. Tap left for the second. Your import stays in this browser.

Change the lane sequence, title or colors in [starter.py](homebrew/starter.py) and rebuild. The [cartridge guide](homebrew/MAKE.md) includes a second course, source maps and tests. Working with a coding agent? Start with [AGENTS.md](homebrew/AGENTS.md) and the [builder](homebrew/agents/builder.md) and [playtester](homebrew/agents/playtester.md) briefs.

## Pick a system

| | Systems |
| --- | --- |
| **Console** | Atari 2600 · NES · Master System · PC Engine · Genesis · SNES |
| **Handheld** | Game Boy · Game Gear · Game Boy Color · Game Boy Advance |
| **3D** | Nintendo 64 · PlayStation |
| **Arcade** | Arcade games via MAME 2003 Plus |

Press <kbd>/</kbd> to search by title, studio or year. Filter by system and decade, save favorites or send a friend a link to an exact release. The separate **Classics** collection opens external games.

### Controls

| Action | Default keys |
| --- | --- |
| Move | Arrow keys or <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> |
| Primary buttons | <kbd>J</kbd> and <kbd>K</kbd> |
| Start and Select | <kbd>Enter</kbd> and <kbd>Shift</kbd> |
| Pause or resume | <kbd>Esc</kbd> or <kbd>P</kbd> |

The controller below the screen lights up as you play. Check it for each system’s button layout, or remap controls in the pause menu. Quartz also supports gamepads and touch controls.

### Keep your progress

Save in-game before closing the tab. Saves live in the current browser profile. Clearing site data removes them. Some systems also support save states and rewind.

For a multi-disc PlayStation game, wait for the game to request the next disc. Open **Pause → Game disc**, select the next disc and choose **Change disc**. Quartz keeps the console running and shares one virtual memory card across the set.

## Run locally

With Git and Python 3.9+ installed, build a static copy using the checked-in WebAssembly runtime.

```sh
git clone https://github.com/comountainclimber/quartz.git
cd quartz
python3 scripts/production.py
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open [localhost:4173](http://localhost:4173/). The static build fetches the public catalog, artwork and game data over the network. Game files and personal saves stay outside Git. The hosted site also runs [share previews](api/) on Vercel.

## Inside Quartz

| Component | What it does |
| --- | --- |
| [Engine](crates/engine) · [Core API](crates/core-api) | Routes games to Rust emulator cores and coordinates input, video, audio and saves. |
| [WebAssembly bindings](crates/platform-web) · [Web player](apps/web/player.js) | Connect the emulator to the browser. [Workers](apps/web/core-worker.js) run demanding systems off the main thread. |
| [Renderer](apps/web/video-gpu.js) | Uses WebGPU on supported browsers for Nintendo 64 and PlayStation, with a canvas fallback. |
| [Library](apps/web/library.js) · [Game loader](apps/web/remote-game.js) | Fetch the selected game from Cloudflare R2 using byte ranges and verify its data before launch. |

The player loads additional WebAssembly cores for arcade games and selected Nintendo 64 and SNES releases. Compatibility varies by title, especially on 3D systems. When [reporting an issue](https://github.com/comountainclimber/quartz/issues/new), include the game link, your device and browser, and the steps that reproduce it.

### Credits

Quartz is a noncommercial project. See the [Rust dependency notices](production/runtime/notices/index.txt), [compatibility core notices](apps/web/compat/notices/index.txt) and [firmware credits](production/runtime/firmware/). The original [Orbit](homebrew/README.md) and [Pulse](homebrew/Pulse.md) demos are dedicated to the public domain under CC0.

<p align="center">
  <a href="https://quartz-pearl-three.vercel.app/"><img src="apps/web/brand/monolith.svg" width="48" alt="Return to Quartz"></a>
</p>
