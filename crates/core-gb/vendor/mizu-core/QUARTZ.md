# Quartz integration of Mizu

Source [mizu-core 1.3.0 on crates.io](https://crates.io/crates/mizu-core/1.3.0), [upstream](https://github.com/Amjad50/mizu), MIT. The upstream license is adjacent. The original .crate SHA-256 was `741a2468d6da00b24916084d0423ec93cca793c663dffc57c640d2f5f5d78c00`.

Quartz keeps a source fork because the upstream public constructor requires a filesystem path. Version 1.3.0-quartz.1 retains the CPU, machine bus, PPU, APU, input, timer, serial and NoMapper/MBC1/2/3/5 implementations. The desktop file builder, automatic filesystem writes, Zstandard wrapper, printer, external test suite and boot-logo requirement are omitted. The host supplies cartridge bytes and battery storage. MBC1 multicart detection compares repeated header regions. Boot starts at the CPU’s post-boot state without firmware.

The fork produces stereo samples at 48 kHz. The adapter downmixes to mono. MBC3 clocks run on emulated time only. Paused and closed time does not advance the clock. Battery bytes consist of RAM and any Mizu mapper data, including an RTC trailer on timer cartridges. The adapter preserves these bytes across reset. Rumble, cable and printer peripherals have no frontend adapter.

Quartz saves the CPU, bus, both LCD buffers and fractional frame phase through save_state, inside the host’s versioned envelope. This format differs from upstream compressed state files. Restore validates cartridge identity and loads a fresh machine before committing. Treat imported snapshots as trusted input only. The checksum detects corruption but does not authenticate a file or prove all internal device values are valid.

Run `cargo test --offline -p quartz-core-gb --release` after fetching dependencies. Pulse covers both display models. Mapper tests use in-memory header variants and exercise battery transport, not general compatibility with each mapper’s software library.

Quartz adds MBC7 tilt registers and 256 bytes of serial EEPROM with
save-state support. Sensor values come from the directional controls.
The register protocol follows [Pan Docs](https://gbdev.io/pandocs/MBC7.html).
