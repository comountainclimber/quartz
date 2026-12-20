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

## The Rust emulators behind Quartz

The [Quartz engine](crates/engine/src/lib.rs) picks an emulator for each cartridge or disc. We built Rust adapters around seven projects so the [browser player](apps/web/player.js) can send controller input and receive video and audio through [one interface](crates/core-api/src/lib.rs).

| Rust emulator | What it runs in Quartz |
| --- | --- |
| [emu198x](crates/core-atari) | Atari 2600, including paddle games |
| [TetaNES](crates/core-nes) | Nintendo Entertainment System |
| [Mizu](crates/core-gb) | Game Boy and Game Boy Color |
| [jgenesis](crates/core-jgenesis) | SNES, PC Engine (TurboGrafx-16), Game Boy Advance and [Master System, Game Gear and Genesis](crates/core-sega) |
| [RustyN64](crates/core-n64) | Nintendo 64, with separate analog stick and D-pad inputs |
| [RS1](crates/core-disc) | PlayStation, with memory cards and mid-game disc changes |
| [Orange](crates/core-disc) | Dreamcast (experimental, local disc images only) |

Quartz also loads [MAME 2003 Plus, Mupen64Plus-Next and Snes9x](apps/web/compat/notices/index.txt) as separate WebAssembly cores for arcade games and selected Nintendo 64 and SNES releases.

## Ten classics on ten systems

**Click a cover to play** or the title below it for game details and disc options. Final Fantasy VII downloads one disc at a time (up to 460 MiB).

<table>
  <tr>
    <td align="center" colspan="2" width="33%"><a href="https://quartz-pearl-three.vercel.app/?game=e7eea30acadb72c9bb9b33ef80f6bd516eb7689994ac695648fcaec1438e78ec&amp;play=1"><img height="156" src="https://raw.githubusercontent.com/libretro-thumbnails/MAME/98a416763471b2325914712aec42b9fe7cf5d37b/Named_Boxarts/Pac-Man%20%28Midway%29.png" alt="Play Pac-Man on Arcade"></a></td>
    <td align="center" colspan="2" width="33%"><a href="https://quartz-pearl-three.vercel.app/?game=1ddc4b429490e298c05fa70389034107c0cb50f671c7c1baaa3f228224afc2e9&amp;play=1"><img height="156" src="https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Nintendo_Entertainment_System/29607117d7dd3a0d42273dc5599ad5982cf5eb91/Named_Boxarts/Super%20Mario%20Bros.%203%20%28USA%29%20%28Rev%201%29.png" alt="Play Super Mario Bros. 3 on NES"></a></td>
    <td align="center" colspan="2" width="33%"><a href="https://quartz-pearl-three.vercel.app/?game=568e5e9557c4c1ef67305fcda429ce503149144e80de6f9aba80e709a8fcde66&amp;play=1"><img height="156" src="https://raw.githubusercontent.com/libretro-thumbnails/Sega_-_Mega_Drive_-_Genesis/cdae3026b7499b36c0162b394a1ec2ef28b82705/Named_Boxarts/Sonic%20The%20Hedgehog%202%20%28World%29%20%28Rev%20B%29.png" alt="Play Sonic the Hedgehog 2 on Genesis"></a></td>
  </tr>
  <tr>
    <td align="center" colspan="2" width="33%"><a href="https://quartz-pearl-three.vercel.app/?game=e7eea30acadb72c9bb9b33ef80f6bd516eb7689994ac695648fcaec1438e78ec">Pac-Man · Arcade</a></td>
    <td align="center" colspan="2" width="33%"><a href="https://quartz-pearl-three.vercel.app/?game=1ddc4b429490e298c05fa70389034107c0cb50f671c7c1baaa3f228224afc2e9">Super Mario Bros. 3 · NES</a></td>
    <td align="center" colspan="2" width="33%"><a href="https://quartz-pearl-three.vercel.app/?game=568e5e9557c4c1ef67305fcda429ce503149144e80de6f9aba80e709a8fcde66">Sonic the Hedgehog 2 · Genesis</a></td>
  </tr>
  <tr>
    <td align="center" colspan="3" width="50%"><a href="https://quartz-pearl-three.vercel.app/?game=0838e531fe22c077528febe14cb3ff7c492f1f5fa8de354192bdff7137c27f5b&amp;play=1"><img height="156" src="https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Super_Nintendo_Entertainment_System/3298e21ecddfba90a589180f81ea242d2a90d7bb/Named_Boxarts/Super%20Mario%20World%20%28USA%29.png" alt="Play Super Mario World on SNES"></a></td>
    <td align="center" colspan="3" width="50%"><a href="https://quartz-pearl-three.vercel.app/?game=2cdcec8a9f0cb6e36337f3ee39d8ad105dc8afa6ba1c02d466e8f5b771f9a162&amp;play=1"><img height="156" src="https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Nintendo_64/ff0badea277f2d2d15e9008b04f1a0fd6abc40a3/Named_Boxarts/GoldenEye%20007%20%28USA%29.png" alt="Play GoldenEye 007 on Nintendo 64"></a></td>
  </tr>
  <tr>
    <td align="center" colspan="3" width="50%"><a href="https://quartz-pearl-three.vercel.app/?game=0838e531fe22c077528febe14cb3ff7c492f1f5fa8de354192bdff7137c27f5b">Super Mario World · SNES</a></td>
    <td align="center" colspan="3" width="50%"><a href="https://quartz-pearl-three.vercel.app/?game=2cdcec8a9f0cb6e36337f3ee39d8ad105dc8afa6ba1c02d466e8f5b771f9a162">GoldenEye 007 · N64</a></td>
  </tr>
  <tr>
    <td align="center" colspan="2" width="33%"><a href="https://quartz-pearl-three.vercel.app/?game=0d6535aef23969c7e5af2b077acaddb4a445b3d0df7bf34c8acef07b51b015c3&amp;play=1"><img height="156" src="https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Game_Boy/f033af49af2d9761d6821aff479bb0ba5feea5e3/Named_Boxarts/Tetris%20%28World%29%20%28Rev%201%29.png" alt="Play Tetris on Game Boy"></a></td>
    <td align="center" colspan="2" width="33%"><a href="https://quartz-pearl-three.vercel.app/?game=457a14f5de9f22f23bab3d1b0e811d21c77e3617c164087271f952e6b2f8d110&amp;play=1"><img height="156" src="https://raw.githubusercontent.com/libretro-thumbnails/NEC_-_PC_Engine_-_TurboGrafx_16/33cbdb64bd99347ea47a5390584214f18d772b1f/Named_Boxarts/Bonk%27s%20Adventure%20%28USA%29.png" alt="Play Bonk's Adventure on TurboGrafx-16"></a></td>
    <td align="center" colspan="2" width="33%"><a href="https://quartz-pearl-three.vercel.app/?game=5dee5816ed9b46cfc4a2d94f275e555dd3c5080eca00ded975a41a881a6d4c06&amp;play=1"><img height="156" src="https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Game_Boy_Color/6703a6c4eb38eb9f225abc3c09a012929ebf468f/Named_Boxarts/Legend%20of%20Zelda%2C%20The%20-%20Link%27s%20Awakening%20DX%20%28USA%2C%20Europe%29%20%28Rev%202%29%20%28SGB%20Enhanced%29%20%28GB%20Compatible%29.png" alt="Play The Legend of Zelda: Link’s Awakening DX on Game Boy Color"></a></td>
  </tr>
  <tr>
    <td align="center" colspan="2" width="33%"><a href="https://quartz-pearl-three.vercel.app/?game=0d6535aef23969c7e5af2b077acaddb4a445b3d0df7bf34c8acef07b51b015c3">Tetris · GB</a></td>
    <td align="center" colspan="2" width="33%"><a href="https://quartz-pearl-three.vercel.app/?game=457a14f5de9f22f23bab3d1b0e811d21c77e3617c164087271f952e6b2f8d110">Bonk's Adventure · TG-16</a></td>
    <td align="center" colspan="2" width="33%"><a href="https://quartz-pearl-three.vercel.app/?game=5dee5816ed9b46cfc4a2d94f275e555dd3c5080eca00ded975a41a881a6d4c06">Link’s Awakening DX · GBC</a></td>
  </tr>
  <tr>
    <td align="center" colspan="3" width="50%"><a href="https://quartz-pearl-three.vercel.app/?game=5b528a3d562d64e21fff7138e583c8ae33a93667e29f7e91a8defba5e173740e&amp;play=1"><img height="156" src="https://raw.githubusercontent.com/libretro-thumbnails/Sony_-_PlayStation/884cb73f9df889413c97366484ccfc84dade9875/Named_Boxarts/Final%20Fantasy%20VII%20%28USA%29%20%28Disc%201%29.png" alt="Play Final Fantasy VII on PlayStation"></a></td>
    <td align="center" colspan="3" width="50%"><a href="https://quartz-pearl-three.vercel.app/?game=a56ce3d7f8f3f4f4d0468d421fff5dd3ee3aec99a58244377e43aae769dc3fe8&amp;play=1"><img height="156" src="https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Game_Boy_Advance/23b8665408e767fd3220bfb83fd5ad8dfe1a9aa1/Named_Boxarts/Metroid%20Fusion%20%28USA%29.png" alt="Play Metroid Fusion on Game Boy Advance"></a></td>
  </tr>
  <tr>
    <td align="center" colspan="3" width="50%"><a href="https://quartz-pearl-three.vercel.app/?game=5b528a3d562d64e21fff7138e583c8ae33a93667e29f7e91a8defba5e173740e">Final Fantasy VII · PS1</a></td>
    <td align="center" colspan="3" width="50%"><a href="https://quartz-pearl-three.vercel.app/?game=a56ce3d7f8f3f4f4d0468d421fff5dd3ee3aec99a58244377e43aae769dc3fe8">Metroid Fusion · GBA</a></td>
  </tr>
</table>

<details>
<summary>First challenges for all ten games</summary>

| Game | System | First challenge |
| --- | --- | --- |
| [Pac-Man](https://quartz-pearl-three.vercel.app/?game=e7eea30acadb72c9bb9b33ef80f6bd516eb7689994ac695648fcaec1438e78ec) | Arcade | Eat all four ghosts on a single power pellet. |
| [Super Mario Bros. 3](https://quartz-pearl-three.vercel.app/?game=1ddc4b429490e298c05fa70389034107c0cb50f671c7c1baaa3f228224afc2e9) | NES | Find the hidden warp whistle in World 1-3. |
| [Sonic the Hedgehog 2](https://quartz-pearl-three.vercel.app/?game=568e5e9557c4c1ef67305fcda429ce503149144e80de6f9aba80e709a8fcde66) | Genesis | Finish Emerald Hill Zone Act 1 in under a minute. |
| [Super Mario World](https://quartz-pearl-three.vercel.app/?game=0838e531fe22c077528febe14cb3ff7c492f1f5fa8de354192bdff7137c27f5b) | SNES | Find the secret exit in Donut Plains 1. |
| [GoldenEye 007](https://quartz-pearl-three.vercel.app/?game=2cdcec8a9f0cb6e36337f3ee39d8ad105dc8afa6ba1c02d466e8f5b771f9a162) | Nintendo 64 | Reach the bungee jump at the end of the Dam. |
| [Tetris](https://quartz-pearl-three.vercel.app/?game=0d6535aef23969c7e5af2b077acaddb4a445b3d0df7bf34c8acef07b51b015c3) | Game Boy | Clear four lines with one long piece. |
| [Bonk's Adventure](https://quartz-pearl-three.vercel.app/?game=457a14f5de9f22f23bab3d1b0e811d21c77e3617c164087271f952e6b2f8d110) | TurboGrafx-16 | Bounce off a dinosaur with a diving headbutt. |
| [The Legend of Zelda: Link’s Awakening DX](https://quartz-pearl-three.vercel.app/?game=5dee5816ed9b46cfc4a2d94f275e555dd3c5080eca00ded975a41a881a6d4c06) | Game Boy Color | Find the sword on Toronbo Shores. |
| [Final Fantasy VII](https://quartz-pearl-three.vercel.app/?game=5b528a3d562d64e21fff7138e583c8ae33a93667e29f7e91a8defba5e173740e) | PlayStation | Escape the first reactor before the timer runs out. |
| [Metroid Fusion](https://quartz-pearl-three.vercel.app/?game=a56ce3d7f8f3f4f4d0468d421fff5dd3ee3aec99a58244377e43aae769dc3fe8) | Game Boy Advance | Defeat Arachnus and recover the Morph Ball. |

</details>

## Controller gallery

The [controller illustrations](apps/web/controller-view.js) light up as you play. In a Nintendo 64 game, move the stick and press the D-pad together to see both inputs. Arcade games share the SNES layout.

[![All 13 Quartz controller designs with active buttons highlighted, from the Atari 2600 joystick to the Dreamcast pad](docs/controllers.png)](docs/controllers.png)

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

Compatibility varies by title, especially on 3D systems. When [reporting an issue](https://github.com/comountainclimber/quartz/issues/new), include the game link, your device and browser, and the steps that reproduce it.

### Credits

Quartz is a noncommercial project. See the [Rust dependency notices](production/runtime/notices/index.txt), [compatibility core notices](apps/web/compat/notices/index.txt) and [firmware credits](production/runtime/firmware/). The original [Orbit](homebrew/README.md) and [Pulse](homebrew/Pulse.md) demos are dedicated to the public domain under CC0.

<p align="center">
  <a href="https://quartz-pearl-three.vercel.app/"><img src="apps/web/brand/monolith.svg" width="48" alt="Return to Quartz"></a>
</p>
