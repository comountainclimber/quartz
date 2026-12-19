# Make a Quartz cartridge

A Quartz cartridge is a game file for a console Quartz emulates. Python builds the examples into machine code and graphics. The player runs those bytes through a WebAssembly emulator. You can also use your own toolchain and drop a supported game file into Quartz.

## Build Rush

Use Python 3.9+ in a [Quartz checkout](../README.md#run-locally). These commands run from the repository root. The Python builds need only the standard library.

```sh
python3 homebrew/starter.py
python3 tests/cartridges.py
```

The builder writes two 32,768-byte files in `target/cartridges/` and prints their SHA-256 IDs. Use `Rush.gb` for monochrome and `Rush.gbc` for color.

1. Open [Quartz](https://quartz-pearl-three.vercel.app/#library) in a desktop browser. Close any running game or dialog.
2. Drag one **uncompressed file** onto the library. Pick **Rush → Play game**. Press **Enter** or **J**.
3. Stay in the center for the first diamond. Wait for the score to reach 01. Tap **←** once. After 02, tap **→** once to return to the center.
4. Miss a diamond to see the retry prompt. Release the controls and press **Enter** to retry. Try the second edition too.

Quartz stores the import locally. A byte-identical file is a duplicate, even if you rename it. A changed build gets a different ID and separate saves. For easy comparison, give each experiment a new title. Local imports do not appear in other people's libraries.

## Make it yours

Open [starter.py](starter.py). Its three settings control both builds.

| Setting | What changes |
| --- | --- |
| `TITLE` | The on-screen name, cartridge header and output filenames. Use 1–9 uppercase ASCII letters or digits. |
| `COURSE` | Exactly 32 safe lanes, read in order and repeated. Use `L` for left, `C` for center and `R` for right. Each tap moves one lane. |
| `INK` | Four groups of four six-digit RGB values for the background, ship, spikes and diamond. Only the Color edition uses these palettes. The builder converts each channel to five bits. |

Try a second course. Replace the title and course at the top of the starter with these lines.

```python
TITLE = 'SWITCH'
COURSE = (
    'CCLLCCRR',
    'CCRRCCLL',
    'CLCRCLCR',
    'CRCLCRCL',
)
```

Run the builder again. Drop `Switch.gbc` into Quartz. You should now score twice without moving. For a harder variation, replace a pair of adjacent center lanes with opposite edges. That requires two taps, with a release between them. Play through the speed increases at four and ten points before deciding the pattern is fair.

## Read the original cartridges

| Example | Build command | What to inspect |
| --- | --- | --- |
| [Orbit](README.md) · NES | `python3 homebrew/orbit.py` | [orbit.py](orbit.py) builds 8×8 tiles, a star field, sprites, sound and a 6502 program in an iNES file. |
| [Pulse and Pulse Color](Pulse.md) · GB and GBC | `python3 homebrew/pulse.py` | [pulse.py](pulse.py) builds the tile map, joypad edge detection, falling waves, score, sound and cartridge checksums. |
| [Rush](starter.py) · GB and GBC | `python3 homebrew/starter.py` | A small remix that calls the Pulse builder with new gameplay data. |

Orbit and Pulse write their outputs beside their source files. The original releases already exist in Quartz, so importing an unchanged build will report a duplicate. The handheld examples target emulators with post-boot initialization. They omit the vendor boot logo. Original hardware compatibility is unverified.

## Test and share

The Python tests compare all three original builds with the published IDs, check both starter headers and checksums, and exercise invalid course, palette and title inputs.

For an automated desktop smoke test, first [serve the static site](../README.md#run-locally). In a second terminal, with Node.js, npm and Chrome installed, run the following from the repository root.

```sh
npm install --prefix target/browser-tests playwright
NODE_PATH="$PWD/target/browser-tests/node_modules" node tests/starter.cjs Rush
```

Use `Switch` instead of `Rush` for the alternate example. The [test](../tests/starter.cjs) imports both files in a temporary browser profile and checks launch, changing frames and audio output. Also play a round yourself to check timing, contrast and sound.

For collaboration, give an agent [the project instructions](AGENTS.md) and either the [builder brief](agents/builder.md) or the [playtester brief](agents/playtester.md). Share your source, build command, controls, credits and intended license. The examples use CC0. Building or importing an example does not publish it.

### Optional catalog integration

The public Originals shelf is curated separately. [The shared records](../apps/web/originals.js) provide titles, controls, history, artwork and filenames for the browser and link previews. A public release also needs a verified media object, an entry in the release manifest, staged artwork, offline cache coverage and launch tests. Keep experiments in `target/cartridges/` until you want to ship a release.
