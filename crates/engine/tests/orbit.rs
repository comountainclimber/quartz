//! End-to-end native session checks using only the local CC0 cartridge.
use quartz_engine::{Engine, Input, System};
use sha2::{Digest, Sha256};
use std::{hint::black_box, time::Instant};

const ROM: &[u8] = include_bytes!("../../../homebrew/Orbit.nes");

fn advance(engine: &mut Engine, frames: usize, mask: u16) {
    for _ in 0..frames {
        assert!(engine.step(Input(mask)).unwrap());
    }
}

fn launched() -> Engine {
    let mut engine = Engine::load(ROM).unwrap();
    advance(&mut engine, 19, 0);
    advance(&mut engine, 1, 8);
    advance(&mut engine, 10, 0);
    engine
}

#[test]
fn known_title_and_gameplay_frames_with_live_audio() {
    let mut engine = Engine::load(ROM).unwrap();
    let info = engine.info();
    assert!(matches!(info.system, System::Nes));
    assert_eq!((info.width, info.height, info.mono_rate), (256, 240, 48000));
    assert!((info.hz - 60.0988).abs() < 0.001);
    let mut peak = 0.0_f32;
    let mut samples = 0;
    for frame in 1..=30 {
        advance(&mut engine, 1, if frame == 20 { 8 } else { 0 });
        if frame >= 20 {
            samples += engine.audio().len();
            for &sample in engine.audio() {
                assert!(sample.is_finite());
                peak = peak.max(sample.abs());
            }
        }
        let expected = match frame {
            15 => "88f27470b056fd1e693f9841cfacb1ef57f17c408fa61d077adcfb1ad5184171",
            30 => "695690dcd3f324e002e4d8829903277ff595fbba70c99a509996e2e6800adb3c",
            _ => continue,
        };
        let frame_data = engine.rgba();
        assert_eq!(frame_data.len(), 256 * 240 * 4);
        assert_eq!(
            format!("{:x}", Sha256::digest(frame_data)),
            expected,
            "frame {frame}"
        );
    }
    let expected_samples = 11.0 * f64::from(info.mono_rate) / info.hz;
    assert!((samples as f64 - expected_samples).abs() < 10.0);
    assert!(peak > 0.001);
}

#[test]
fn paused_steps_freeze_output_and_resume_at_the_next_frame() {
    let mut game = launched();
    let mut reference = launched();
    let frame = Sha256::digest(game.rgba());
    game.pause(true);
    for _ in 0..20 {
        assert!(!game.step(Input(0x20)).unwrap());
        assert!(game.audio().is_empty());
    }
    assert_eq!(Sha256::digest(game.rgba()), frame);
    game.pause(false);
    advance(&mut game, 4, 0x80);
    advance(&mut reference, 4, 0x80);
    assert_eq!(
        Sha256::digest(game.rgba()),
        Sha256::digest(reference.rgba())
    );
    assert!(!game.audio().is_empty());
    assert_eq!(game.audio(), reference.audio());
}

#[test]
fn saved_session_replays_the_same_controller_sequence() {
    let mut live = launched();
    let save = live.save(1_700_000_000_000).unwrap();
    let mut loaded = Engine::load(ROM).unwrap();
    loaded.restore(&save).unwrap();
    for mask in [0x10, 0x80, 0x40, 0, 0x20, 0] {
        advance(&mut live, 8, mask);
        advance(&mut loaded, 8, mask);
        assert_eq!(Sha256::digest(live.rgba()), Sha256::digest(loaded.rgba()));
    }
    let previous = Sha256::digest(live.rgba());
    live.reset();
    advance(&mut live, 15, 0);
    assert_ne!(previous, Sha256::digest(live.rgba()));
    live.restore(&save).unwrap();
    for mask in [0x10, 0x80, 0x40, 0, 0x20, 0] {
        advance(&mut live, 8, mask);
    }
    assert_eq!(previous, Sha256::digest(live.rgba()));
}

#[test]
fn incompatible_and_corrupt_envelopes_do_not_mutate_the_session() {
    let mut game = launched();
    let state = game.save(42).unwrap();
    assert!(game.restore(&[]).is_err());
    assert!(game.restore(&state[..state.len() - 1]).is_err());
    assert!(game.restore(&vec![0; 8 * 1024 * 1024 + 1]).is_err());
    for position in [0, 4, state.len() / 2, state.len() - 1] {
        let mut corrupt = state.clone();
        corrupt[position] ^= 1;
        assert!(game.restore(&corrupt).is_err());
    }
    let mut different = ROM.to_vec();
    different[6] ^= 2;
    let other_state = Engine::load(&different).unwrap().save(42).unwrap();
    assert!(game.restore(&other_state).is_err());
    assert_eq!(
        Sha256::digest(game.save(42).unwrap()),
        Sha256::digest(state)
    );
}

// Run with --release -- --nocapture. Report throughput without a machine-dependent
// timing assertion. Includes RGBA output and APU generation, excludes presentation.
#[test]
fn native_throughput() {
    let start = Instant::now();
    let mut engine = Engine::load(ROM).unwrap();
    let load = start.elapsed();
    advance(&mut engine, 19, 0);
    let mut timings = Vec::with_capacity(600);
    let mut samples = 0;
    for i in 0..600 {
        let now = Instant::now();
        advance(&mut engine, 1, if i % 120 == 0 { 8 } else { 0 });
        black_box(engine.rgba());
        samples += black_box(engine.audio()).len();
        timings.push(now.elapsed().as_secs_f64() * 1000.0);
    }
    timings.sort_by(f64::total_cmp);
    let mean = timings.iter().sum::<f64>() / timings.len() as f64;
    println!(
        "Orbit native 600 frames: load {:.3} ms, mean {mean:.3} ms, p95 {:.3} ms, {:.1} fps, {samples} audio samples",
        load.as_secs_f64() * 1000.0,
        timings[569],
        1000.0 / mean
    );
    assert!(samples > 0);
}
