#[path = "../../core-atari/examples/signal.rs"]
mod signal;
use quartz_engine::{Engine, Input, System};
use sha2::{Digest, Sha256};

#[test]
fn signal_on_both_tv_standards() {
    for (hint, pal, lines, height, hz) in [
        (".A26", false, 262, 240, 60),
        ("a26-pal", true, 312, 288, 50),
    ] {
        let rom = signal::cartridge(pal);
        let mut core = Engine::load_cartridge(&rom, hint, &[]).unwrap();
        let info = core.info();
        assert!(matches!(info.system, System::A26));
        assert_eq!(
            (info.width, info.height, info.mono_rate, info.hz),
            (160, height, lines * 2 * hz, hz as f64)
        );
        assert!(info.states && !info.battery);
        assert!(core.battery().is_empty());
        assert!(core.set_battery(&[1]).is_err());
        for _ in 0..4 {
            core.step(Input(0)).unwrap();
        }
        let idle = core.rgba().to_vec();
        assert_eq!(idle.len(), (height * 160 * 4) as usize);
        assert_eq!(
            &idle[..4],
            if pal {
                &[220, 220, 220, 255]
            } else {
                &[212, 212, 120, 255]
            }
        );
        assert_ne!(&idle[..4], &idle[idle.len() - 4..]);
        assert_eq!(core.audio().len(), (lines * 2) as usize);
        assert!(core.audio().iter().all(|s| s.is_finite() && s.abs() <= 1.));
        assert!(core.audio().windows(2).any(|p| p[0] != p[1]));
        println!("{hint}: {:x}", Sha256::digest(&idle));
        for button in [1, 4, 8, 16, 32, 64, 128] {
            core.step(Input(button)).unwrap();
            assert_ne!(core.rgba(), &idle, "button {button}");
        }
        core.step(Input(0xf0)).unwrap();
        assert_eq!(core.rgba(), &idle);
        let state = core.save(123).unwrap();
        core.step(Input(1)).unwrap();
        let (video, audio) = (core.rgba().to_vec(), core.audio().to_vec());
        core.reset();
        assert!(core.audio().is_empty());
        core.restore(&state).unwrap();
        assert_eq!(core.rgba(), &idle);
        core.step(Input(1)).unwrap();
        assert_eq!(core.audio(), &audio);
        assert_eq!(core.rgba(), &video);
        let other = if pal { "a26" } else { "a26-pal" };
        assert!(
            Engine::load_cartridge(&rom, other, &[])
                .unwrap()
                .restore(&state)
                .is_err()
        );
    }
}

#[test]
fn requires_hint_and_rejects_bad_cartridges() {
    let rom = signal::cartridge(false);
    assert!(Engine::load(&rom).is_err());
    assert!(Engine::load_cartridge(&rom, "atari2600", &[]).is_ok());
    for invalid in [&[][..], &rom[..1024], &rom[..4095], &[0xff; 2048]] {
        assert!(Engine::load_cartridge(invalid, "a26", &[]).is_err());
    }
    let mut stalled = rom;
    stalled[..3].copy_from_slice(&[0x4c, 0, 0xf0]);
    let mut core = Engine::load_cartridge(&stalled, "a26", &[]).unwrap();
    assert!(core.step(Input(0)).is_err());
}
