# Orbit

An original one-player arcade cartridge for Quartz. Press **A** or **Start** to launch. Fly with the D-pad, collect gold stars, and dodge red meteors. At four and ten stars the field moves faster. After a crash, release and press A or Start to retry. The best score survives retries and clears when the cartridge resets. Both counters cap at 99.

## Source and redistribution

The program, bitmaps, type, music and generated cartridge were created for this project. All are dedicated under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). There are no imported game assets or firmware. Run `python3 orbit.py` from this directory to reproduce `Orbit.nes` with the Python standard library alone. The file is 24,592 bytes and has SHA-256 `0190b3eec53269dcf73587162f91e0a0fe89ec1ac023c8d0c8030cd739f4be41`.

## Test contract

The [iNES](https://www.nesdev.org/wiki/INES) file uses [NROM-128](https://www.nesdev.org/wiki/Programming_NROM), 16 KiB PRG, 8 KiB CHR, vertical mirroring and no battery-backed RAM. The 6502 program advances once per vblank NMI, about 60.10 updates per second on NTSC. The PPU renders a 256 × 240 image. The two pulse channels play an arpeggio and event sounds. Input and simulation run after the OAM transfer, so display changes trail CPU values by a frame.

| CPU RAM | Meaning |
| --- | --- |
| $00 | Mode 0 title, 1 play, 2 defeat |
| $01, $02 | Player X, Y in pixels |
| $03, $04 | Star count units, tens |
| $05, $06 | Best count units, tens |
| $07 | NMI counter modulo 256 |
| $08 | Pad 1, A in bit 7 through Right in bit 0 |
| $0A | Hazard speed in pixels per update |
| $10–$12, $14–$16 | Star and two meteors, X then Y |

Allow 20 frames for boot. Press Start for one update and use the first update in mode 1 as frame zero. The ship starts at (40, 120). With the pad released, the first star is collected at +39 and the second meteor collides at +100. Press A to retry. Holding Down for 12 updates beginning at +40 moves the ship to (40, 144) and avoids that collision. This exercises input, motion, scoring and game state. Other mappers, SRAM, PAL timing and hardware accuracy require separate test cases.
