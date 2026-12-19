//! The zero-page layout belongs to our CC0 test game. See homebrew/README.md.
use super::{Core, Input, Nes};

const ORBIT: &[u8] = include_bytes!("../../../homebrew/Orbit.nes");

fn advance(nes: &mut Nes, frames: usize, buttons: u16) {
    for _ in 0..frames {
        nes.step(Input(buttons)).unwrap();
    }
}

#[test]
fn orbit_scores_collides_retries_and_evades() {
    let mut nes = Nes::load(ORBIT).unwrap();
    advance(&mut nes, 19, 0);
    assert_eq!(nes.0.wram()[0], 0); // title
    advance(&mut nes, 1, 8); // start
    assert_eq!(&nes.0.wram()[..7], &[1, 40, 120, 0, 0, 0, 0]);
    advance(&mut nes, 38, 0);
    assert_eq!(nes.0.wram()[3], 0);
    advance(&mut nes, 1, 0);
    assert_eq!(&nes.0.wram()[..7], &[1, 40, 120, 1, 0, 1, 0]);
    advance(&mut nes, 60, 0);
    assert_eq!(nes.0.wram()[0], 1);
    advance(&mut nes, 1, 0);
    assert_eq!(nes.0.wram()[0], 2); // second meteor
    advance(&mut nes, 1, 1); // A retries and preserves best
    assert_eq!(&nes.0.wram()[..7], &[1, 40, 120, 0, 0, 1, 0]);
    advance(&mut nes, 39, 0);
    advance(&mut nes, 12, 0x20); // dodge below
    advance(&mut nes, 60, 0);
    assert_eq!(&nes.0.wram()[..7], &[1, 40, 144, 1, 0, 1, 0]);
    nes.reset();
    advance(&mut nes, 19, 0);
    assert_eq!(nes.0.wram()[0], 0);
    assert_eq!(&nes.0.wram()[3..7], &[0; 4]);
}

#[test]
fn input_is_latched_in_nes_order_and_opposites_cancel() {
    let mut nes = Nes::load(ORBIT).unwrap();
    advance(&mut nes, 19, 0);
    advance(&mut nes, 1, 1);
    for (mask, x, y, latched) in [
        (0x10, 40, 118, 8),    // up
        (0x20, 40, 120, 4),    // down
        (0x40, 38, 120, 2),    // left
        (0x80, 40, 120, 1),    // right
        (0x50, 38, 118, 10),   // diagonal
        (0xff, 38, 118, 0xf0), // only A, B, Select, Start survive
    ] {
        advance(&mut nes, 1, mask);
        assert_eq!(&nes.0.wram()[1..3], &[x, y]);
        assert_eq!(nes.0.wram()[8], latched);
    }
}

#[test]
fn battery_storage_follows_the_cartridge_header() {
    let mut original = Nes::load(ORBIT).unwrap();
    assert!(!original.info().battery);
    assert!(original.battery().is_empty());
    assert!(original.set_battery(&[]).is_err());
    assert!(original.set_battery(&[0]).is_err());

    // Flip only the iNES battery flag in memory. Orbit itself has no SRAM saves.
    let mut variant = ORBIT.to_vec();
    variant[6] |= 2;
    let mut backed = Nes::load(&variant).unwrap();
    assert!(backed.info().battery);
    let bytes = backed.battery().len();
    assert!(bytes > 0);
    let pattern: Vec<_> = (0..bytes).map(|n| n as u8).collect();
    backed.set_battery(&pattern).unwrap();
    assert!(backed.set_battery(&pattern[1..]).is_err());
    let mut fresh = Nes::load(&variant).unwrap();
    fresh.set_battery(backed.battery()).unwrap();
    assert_eq!(fresh.battery(), pattern);
}
