//! Local cartridge inventory. Load bytes without running the CPU or rendering games.
use quartz_engine::Engine;
use std::io::{Read, stdin};
fn main() {
    let mut input = stdin().lock();
    let mut length = [0; 4];
    while input.read_exact(&mut length).is_ok() {
        let size = u32::from_le_bytes(length);
        assert!(size <= 8 * 1024 * 1024);
        let mut bytes = vec![0; size as usize];
        input.read_exact(&mut bytes).unwrap();
        match Engine::load(&bytes) {
            Ok(session) => println!("OK {}", session.info().hz),
            Err(e) => println!("Unsupported {e}"),
        }
    }
}
