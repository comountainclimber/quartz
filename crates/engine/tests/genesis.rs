// Diagnostic cartridge only. A 68000 unconditional branch repeats forever.
use quartz_engine::{Engine, System};

#[test]
fn genesis_padded_header_matches_autodetection_and_explicit_loading() {
    let mut rom = vec![0; 65536];
    rom[..8].copy_from_slice(&[0, 0xff, 0xff, 0, 0, 0, 2, 0]);
    rom[0x200..0x202].copy_from_slice(&[0x60, 0xfe]);
    rom[0x1f0] = b'U';
    for header in [b" SEGA GENESIS   ", b" SEGA MEGA DRIVE"] {
        rom[0x100..0x110].copy_from_slice(header);
        assert!(matches!(
            Engine::load(&rom).unwrap().info().system,
            System::Genesis
        ));
        assert!(Engine::load_cartridge(&rom, "md", &[]).is_ok());
    }
    for invalid in [b" SEGA GENESIS  !", b"SEGA 32X        "] {
        rom[0x100..0x110].copy_from_slice(invalid);
        assert!(Engine::load(&rom).is_err());
        assert!(Engine::load_cartridge(&rom, "md", &[]).is_err());
    }
}
