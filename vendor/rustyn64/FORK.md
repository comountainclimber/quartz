# Quartz N64 fork

[Public Quartz fork](https://github.com/comountainclimber/quartz-n64/tree/c5932d8dbcb05cbda903463eee7a1bee35b8c1d4) derived from [RustyN64 d43e5c9](https://github.com/doublegate/RustyN64/tree/d43e5c9c5a7b0e86b37af0e618c8d05abb383d16), release 0.8.0. The independent Cargo workspace retains seven software core crates, upstream notices and both original license texts. Quartz uses a path dependency with fast-exec. This source tree excludes the frontend, GPU, online services, examples outside these crates, submodules and private test media.

## Changes

* Parked CPU loops can advance across idle RCP edges up to the next audio sample or video half-line. The differential test compares full serialized state.
* RGBA32 block loads split the two texture memory banks and preserve odd-row ordering.
* Boot reads PI timing and DMEM from the cartridge's canonical image for all three byte orders.
* The PIF remembers the response positions of configured controller reads. Further SI reads refresh the samples without replaying Pak or EEPROM writes. A replacement frame discards the prior positions. This adds state to PIF serialization. Do not import upstream snapshots.
* The GoldenEye serials NGEE, NGEP and NGEJ select 4 kbit EEPROM. Quartz persists 512 bytes by game hash. See the [cartridge record](https://www.nesworld.com/n64list-game.php?gameid=31).
* CI4 and CI8 palette lookups respect the [intensity-alpha palette mode](https://ultra64.ca/files/documentation/online-manuals/man/n64man/gdp/gDPSetTextureLUT.html).
* `Cartridge::pif_set_controllers_connected` exposes the PIF's connected-controller table so Quartz can report four controllers at boot for shared rooms.
* Solid rectangles in one- and two-cycle modes blend against the destination when force blending is enabled.
* Textured rectangles with one or two cycles use the texture sampler, register inputs, combiner, alpha test, forced blending and dithering. Scissor clipping keeps the original texture origin. The separate copy path still supports a subset of formats. Coverage, depth and LOD for rectangles remain incomplete.

## Recheck

From the Quartz root run the following commands. The web probe sends one Joybus setup followed by repeated reads. Private cartridges stay outside the tests and the source tree.

```sh
cargo test --manifest-path vendor/rustyn64/Cargo.toml --locked -p rustyn64-rdp -p rustyn64-cart
cargo test -p quartz-core-n64 --release --locked
./scripts/build.sh
node tests/signal64.cjs
node tests/controller.cjs
```
