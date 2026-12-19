use super::*;
const DMG: &[u8] = include_bytes!("../../../homebrew/Pulse.gb");
const CGB: &[u8] = include_bytes!("../../../homebrew/Pulse.gbc");

fn play(gb: &mut GameBoy, n: usize, mask: u16) {
    for _ in 0..n {
        gb.step(Input(mask)).unwrap();
    }
}

fn wram(gb: &GameBoy, offset: u16) -> u8 {
    gb.machine.bus.peek_wram0(offset)
}

#[test]
fn pulse_plays_and_restores_both_models() {
    let mut images = Vec::new();
    for (rom, button) in [(DMG, 8), (CGB, 1)] {
        let mut gb = GameBoy::load(rom).unwrap();
        assert_eq!(matches!(gb.info().system, System::Gbc), button == 1);
        play(&mut gb, 14, 0);
        assert_eq!(wram(&gb, 0), 0);
        play(&mut gb, 1, button);
        play(&mut gb, 5, 0);
        assert_eq!(wram(&gb, 0), 1);
        assert!((802..=805).contains(&gb.audio().len()));
        assert!(gb.audio().iter().any(|s| s.abs() > 0.001));
        assert_eq!(gb.rgba().len(), 160 * 144 * 4);
        assert!(gb.rgba().as_chunks::<4>().0.iter().all(|p| p[3] == 255));
        play(&mut gb, 80, 0);
        assert_eq!(wram(&gb, 3), 1); // first safe lane
        let save = gb.snapshot().unwrap();
        let frame = gb.rgba().to_vec();
        play(&mut gb, 80, 0);
        assert_eq!(wram(&gb, 0), 2); // missed the next turn
        assert!(gb.restore(&save[..save.len() - 1]).is_err());
        assert_eq!(wram(&gb, 0), 2);
        gb.restore(&save).unwrap();
        assert!(gb.rgba() == frame);
        assert_eq!(wram(&gb, 0), 1);
        images.push(frame);
        play(&mut gb, 3, 0xc0); // opposites cancel
        assert_eq!(wram(&gb, 1), 1);
        play(&mut gb, 4, 0x80); // move right
        assert_eq!(wram(&gb, 1), 2);
        play(&mut gb, 75, 0);
        assert_eq!(wram(&gb, 3), 2);
        let expected = gb.rgba().to_vec();
        gb.reset();
        play(&mut gb, 14, 0);
        assert_eq!(wram(&gb, 0), 0);
        gb.restore(&save).unwrap();
        play(&mut gb, 3, 0xc0);
        play(&mut gb, 4, 0x80);
        play(&mut gb, 75, 0);
        assert!(gb.rgba() == expected);
    }
    assert!(images[0] != images[1]);
}

fn variant(cart: u8, ram: u8) -> Vec<u8> {
    let mut bytes = DMG.to_vec();
    bytes[0x147] = cart;
    bytes[0x149] = ram;
    bytes[0x14d] = bytes[0x134..=0x14c]
        .iter()
        .fold(0u8, |n, b| n.wrapping_sub(*b).wrapping_sub(1));
    bytes
}

#[test]
fn battery_roundtrips_across_reset_and_load() {
    for (cart, ram, size) in [
        (3, 2, 8192),
        (6, 0, 512),
        (0x22, 0, 256),
        (0x13, 3, 32768),
        (0x1b, 4, 131072),
    ] {
        let bytes = variant(cart, ram);
        let mut gb = GameBoy::load(&bytes).unwrap();
        assert!(gb.info().battery);
        assert_eq!(gb.battery().len(), size);
        let pattern: Vec<_> = (0..size).map(|i| (i % 16) as u8).collect();
        gb.set_battery(&pattern).unwrap();
        gb.reset();
        assert!(gb.battery() == pattern);
        let mut fresh = GameBoy::load(&bytes).unwrap();
        fresh.set_battery(gb.battery()).unwrap();
        assert!(fresh.set_battery(&[0]).is_err());
        assert!(fresh.battery() == pattern);
    }
    let mut gb = GameBoy::load(DMG).unwrap();
    assert!(!gb.info().battery);
    assert!(gb.battery().is_empty());
    assert!(gb.set_battery(&[]).is_err());
}

#[test]
fn rejects_invalid_headers_and_wrong_cart_states() {
    for n in [0, 1, 0x140, DMG.len() - 1] {
        assert!(GameBoy::load(&DMG[..n]).is_err());
    }
    assert!(GameBoy::load(&variant(0xff, 0)).is_err());
    assert!(GameBoy::load(&variant(9, 4)).is_err());
    let mut damaged = DMG.to_vec();
    damaged[0x14d] ^= 1;
    assert!(GameBoy::load(&damaged).is_err());
    let saved = GameBoy::load(DMG).unwrap().snapshot().unwrap();
    assert!(GameBoy::load(CGB).unwrap().restore(&saved).is_err());
}

#[test]
fn mbc7_latch_and_eeprom() {
    let mut gb = GameBoy::load(&variant(0x22, 0)).unwrap();
    gb.step(Input(64 | 32)).unwrap();
    let cart = gb.machine.bus.cartridge_mut();
    assert_eq!(cart.read_ram(0xa020), 0xff);
    cart.write_to_bank_controller(0, 0x0a);
    cart.write_to_bank_controller(0x4000, 0x40);
    cart.write_ram(0xa000, 0x55);
    cart.write_ram(0xa010, 0xaa);
    assert_eq!(cart.read_ram(0xa020), 0x40);
    assert_eq!(cart.read_ram(0xa030), 0x82);
    assert_eq!(cart.read_ram(0xa040), 0x60);
    cart.set_tilt(0, 0);
    cart.write_ram(0xa010, 0xaa);
    assert_eq!(cart.read_ram(0xa020), 0x40);

    let mut send = |command: u16, data: u16| {
        cart.write_ram(0xa080, 0);
        let mut result = 0u16;
        let frame = (1u32 << 26) | (u32::from(command) << 16) | u32::from(data);
        for i in (0..27).rev() {
            let v = 0x80 | (((frame >> i) & 1) as u8) << 1;
            cart.write_ram(0xa080, v);
            cart.write_ram(0xa080, v | 0x40);
            result = (result << 1) | u16::from(cart.read_ram(0xa080) & 1);
        }
        result
    };
    send(0x102, 0x5500);
    assert_eq!(send(0x202, 0), 0xffff);
    send(0xc0, 0);
    send(0x102, 0xabcd);
    assert_eq!(send(0x202, 0), 0xabcd);
    assert_eq!(&gb.battery()[4..6], &[0xab, 0xcd]);
    let snap = gb.snapshot().unwrap();
    gb.restore(&snap).unwrap();
}
