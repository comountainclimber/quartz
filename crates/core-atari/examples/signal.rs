//! CC0-1.0. Quartz Signal, an original 6507 input, sync and audio probe.
//! cargo run -p quartz-core-atari --example signal --offline -- .tools/signal.a26
pub fn cartridge(pal: bool) -> Vec<u8> {
    let mut rom = vec![0xea; 4096];
    #[rustfmt::skip]
    let program = [
        0x78,0xd8,0xa2,0xff,0x9a,  // SEI, CLD, LDX #$ff, TXS
        // Frame boundary. Assert VSYNC and VBLANK, wait three lines,
        // drop VSYNC, wait one more for the TIA's frame counter to wrap.
        0xa9,2,0x85,0,0x85,1,0x85,2,0x85,2,0x85,2,
        0xa9,0,0x85,0,0x85,2,
        0x85,1,                   // Clear VBLANK
        0xa9,4,0x85,0x15,         // Pure tone on channel 0
        0xa9,8,0x85,0x17,         // Divider
        0xa9,9,0x85,0x19,         // Volume
        0xad,0x80,2,0x49,0xff,0x85,0x80, // SWCHA -> hue
        0xad,0x82,2,0x29,3,0x0a,0x49,6, // SWCHB -> luminance
        0x45,0x80,0x49,0x1c,
        0x24,0x0c,0x30,2,0x49,8,  // INPT4 fire toggles luminance bit 3
        0x85,9,                   // COLUBK
        0xa2,if pal {154} else {129},0x85,2,0xca,0xd0,0xfb, // WSYNC, DEX, BNE
        0x49,0x30,0x85,9,         // Second color band
        0xa2,if pal {154} else {129},0x85,2,0xca,0xd0,0xfb,
        0x4c,5,0xf0,              // JMP to next frame
    ];
    rom[..program.len()].copy_from_slice(&program);
    rom[0xffc..].copy_from_slice(&[0, 0xf0, 0, 0xf0]);
    rom
}

#[allow(dead_code)]
fn main() -> std::io::Result<()> {
    let path = std::env::args_os().nth(1).expect("Pass an output path");
    std::fs::write(
        path,
        cartridge(std::env::args().nth(2).as_deref() == Some("pal")),
    )
}
