// Original diagnostics, assembled here to keep all external ROMs out of the tests.
use super::*;

// Z80 program sets a PSG tone and changes the backdrop from blue to red on pad 1.
fn z80(gg: bool) -> Vec<u8> {
    let mut rom = vec![0; 32768];
    rom[0x7ff0..0x7ff8].copy_from_slice(b"TMR SEGA");
    rom[0x7fff] = if gg { 0x6c } else { 0x4c };
    let mut p = vec![0xf3]; // DI
    let out = |p: &mut Vec<u8>, port, u| p.extend([0x3e, u, 0xd3, port]);
    for v in [0x80, 0x10, 0x92] {
        out(&mut p, 0x7f, v);
    }
    for v in [0x04, 0x80, 0x00, 0x81, 0x00, 0x87] {
        out(&mut p, 0xbf, v);
    }
    let start = p.len();
    out(&mut p, 0xbf, if gg { 32 } else { 16 });
    out(&mut p, 0xbf, 0xc0);
    p.extend([
        0xdb, 0xdc, 0xe6, 0x10, 0x28, 4, 0x3e, 0x30, 0x18, 2, 0x3e, 3, 0xd3, 0xbe,
    ]);
    if gg {
        out(&mut p, 0xbe, 0x0f)
    }
    p.extend([0xc3, start as u8, 0]);
    rom[..p.len()].copy_from_slice(&p);
    rom
}

// M68000 program enables mode 5, sets the backdrop, starts a tone and writes SRAM.
fn m68k() -> Vec<u8> {
    let mut rom = vec![0; 65536];
    rom[..8].copy_from_slice(&[0, 0xff, 0xff, 0, 0, 0, 2, 0]);
    rom[0x100..0x110].copy_from_slice(b"SEGA GENESIS    ");
    rom[0x1f0] = b'U';
    rom[0x1b0..0x1bc]
        .copy_from_slice(&[b'R', b'A', 0xf8, 0x20, 0, 0x20, 0, 1, 0, 0x20, 0x1f, 0xff]);
    let mut p = vec![];
    for v in [0x8144, 0x8700, 0xc000, 0] {
        p.extend([0x33fc, v, 0x00c0, 0x0004]); // MOVE.W #v,$c00004
    }
    p.extend([0x33fc, 0x000e, 0x00c0, 0x0000]);
    for v in [0x80, 0x10, 0x92] {
        p.extend([0x13fc, v, 0x00c0, 0x0011]);
    }
    p.extend([0x13fc, 0x00ab, 0x0020, 0x0001, 0x60fe]);
    for (dest, word) in rom[0x200..].as_chunks_mut::<2>().0.iter_mut().zip(p) {
        dest.copy_from_slice(&u16::to_be_bytes(word));
    }
    rom
}

fn exercise(mut sega: Sega) -> Sega {
    for _ in 0..6 {
        sega.step(Input(0)).unwrap();
    }
    let info = sega.info();
    assert!(info.hz > 59.0 && info.hz < 61.0);
    assert_eq!(sega.rgba().len(), (info.width * info.height * 4) as usize);
    assert!(
        sega.rgba()
            .as_chunks::<4>()
            .0
            .iter()
            .any(|px| px[0] != 0 || px[2] != 0)
    );
    assert!((780..825).contains(&sega.audio().len()));
    assert!(
        sega.audio()
            .windows(2)
            .any(|p| (p[0] - p[1]).abs() > 0.00001)
    );
    let snapshot = sega.snapshot().unwrap();
    assert!(sega.restore(&snapshot[..10]).is_err());
    sega.step(Input(0)).unwrap();
    let expected = sega.rgba().to_vec();
    let audio = sega.audio().to_vec();
    sega.reset();
    sega.restore(&snapshot).unwrap();
    sega.step(Input(0)).unwrap();
    assert_eq!(expected.as_slice(), sega.rgba());
    assert_eq!(audio.as_slice(), sega.audio());
    sega
}

#[test]
fn genesis_video_audio_and_ram() {
    let mut sega = exercise(Sega::load(&m68k(), System::Genesis).unwrap());
    assert_eq!(sega.battery()[0], 0xab);
    assert!(sega.set_battery(&[0; 2]).is_err());
    sega.set_battery(&[1; 4096]).unwrap();
    assert_eq!(sega.battery()[0], 1);
}

#[test]
fn both_z80_video_modes_read_pad_and_restore_audio() {
    for system in [System::Sms, System::Gg] {
        let gg = matches!(system, System::Gg);
        let mut sega = exercise(Sega::load(&z80(gg), system).unwrap());
        assert_eq!(sega.info().width, if gg { 160 } else { 256 });
        let first = sega.rgba().to_vec();
        for _ in 0..4 {
            sega.step(Input(1)).unwrap();
        }
        assert!(sega.rgba() != first);
    }
}

#[test]
fn reject_invalid_cartridges() {
    let mut rom = m68k();
    rom[0x1b8] = 0xff;
    assert!(Sega::load(&rom, System::Genesis).is_err());
    assert!(Sega::load(&[0; 8192], System::Sms).is_err());
    assert!(Sega::load(&[], System::Gg).is_err());
}

#[test]
fn accepts_space_padded_console_and_word_aligned_translation() {
    let mut rom = m68k();
    rom[256..272].copy_from_slice(b" SEGA GENESIS   ");
    assert!(genesis_battery(&rom).is_ok());
    rom[271] = b'!';
    assert!(genesis_battery(&rom).is_err());
    rom[256..272].copy_from_slice(b" SEGA MEGA DRIVE");
    assert!(genesis_battery(&rom).is_ok());
    rom[256..272].copy_from_slice(b"SEGA MEGA DRIVE ");
    rom.extend([0, 0]);
    assert!(genesis_battery(&rom).is_ok());
    rom.push(0);
    assert!(genesis_battery(&rom).is_err());
}

#[test]
fn known_invalid_sram_requires_both_product_and_header_match() {
    let mut rom = m68k();
    rom[0x1b0..0x1bc].copy_from_slice(&[82, 65, 248, 32, 32, 0, 0, 32, 0, 1, 0, 32]);
    assert!(Sega::load(&rom, System::Genesis).is_err());
    rom[0x180..0x18b].copy_from_slice(b"GM T-26013 ");
    let mut sega = Sega::load(&rom, System::Genesis).unwrap();
    assert_eq!(sega.battery().len(), 8192);
    assert_eq!(rom[0x1b4], 32);
}
