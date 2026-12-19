// Original bare-metal diagnostics. No external cartridge images or firmware.
use quartz_engine::{Engine, Input, System};

fn check(mut game: Engine) {
    for _ in 0..5 {
        game.step(Input(0)).unwrap();
    }
    let info = game.info();
    assert!(info.hz > 49.0 && info.hz < 61.0);
    assert_eq!(game.rgba().len(), (info.width * info.height * 4) as usize);
    assert!(!game.audio().is_empty());
    let saved = game.save(1000).unwrap();
    game.step(Input(1)).unwrap();
    let expected = game.rgba().to_vec();
    game.reset();
    game.restore(&saved).unwrap();
    game.step(Input(1)).unwrap();
    assert_eq!(
        game.rgba()
            .iter()
            .zip(expected)
            .filter(|(x, y)| **x != *y)
            .count(),
        0
    );
}

#[test]
fn handheld_auto_detection() {
    for bytes in [
        include_bytes!("../../../homebrew/Pulse.gb"),
        include_bytes!("../../../homebrew/Pulse.gbc"),
    ] {
        let game = Engine::load(bytes).unwrap();
        assert!(matches!(game.info().system, System::Gb | System::Gbc));
        check(game);
    }
}
#[test]
fn snes_backdrop() {
    let mut rom = vec![0; 32768];
    // 65816 writes a red backdrop to CGRAM, enables the display and loops.
    let code = [
        0x78, 0x9c, 0x21, 0x21, 0xa9, 31, 0x8d, 0x22, 0x21, 0x9c, 0x22, 0x21, 0xa9, 15, 0x8d, 0,
        0x21, 0x80, 0xfe,
    ];
    rom[..code.len()].copy_from_slice(&code);
    rom[0x7fc0..0x7fd5].fill(32);
    rom[0x7fd5..0x7fda].copy_from_slice(&[0x20, 0, 5, 0, 1]);
    rom[0x7fdc..0x7fde].fill(0xff);
    rom[0x7ffd] = 0x80;
    let mut game = Engine::load_cartridge(&rom, "sfc", &[]).unwrap();
    for _ in 0..3 {
        game.step(Input(0)).unwrap();
    }
    assert!(
        game.rgba()
            .as_chunks::<4>()
            .0
            .iter()
            .any(|p| p[0] > 200 && p[1] < 20)
    );
    check(game);
}
#[test]
fn pce_idle() {
    let mut rom = vec![0; 8192];
    // HuC6280 masks interrupts and loops at the reset vector.
    rom[..3].copy_from_slice(&[0x78, 0x80, 0xfe]);
    rom[8191] = 0xe0;
    check(Engine::load_cartridge(&rom, "pce", &[]).unwrap());
}
#[test]
fn gba_idle() {
    let mut rom = vec![0; 32768];
    // ARM branch to self. This fixture never enters firmware, including on reset.
    rom[..4].copy_from_slice(&0xeaff_fffe_u32.to_le_bytes());
    rom[0xb2] = 0x96;
    assert!(Engine::load_cartridge(&rom, "gba", &[]).is_err());
    check(Engine::load_cartridge(&rom, "gba", &[0; 16384]).unwrap());
}
