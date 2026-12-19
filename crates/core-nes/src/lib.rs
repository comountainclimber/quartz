use quartz_core_api::{Core, Info, Input, Pixels, System};
use tetanes_core::{input::JoypadBtnState, prelude::*, video::VideoFilter};

pub struct Nes(ControlDeck);
const RATE: u32 = 48000;

/// Restrict the initial adapter to bounded, conventional iNES cartridge layouts.
pub fn check_header(bytes: &[u8]) -> Result<(), String> {
    if bytes.len() < 16 || &bytes[..4] != b"NES\x1a" {
        return Err("Choose an iNES .nes cartridge file.".into());
    }
    let extended = bytes[7] & 0x0c == 8;
    if extended
        && (bytes[9] != 0
            || bytes[8] & 15 != 0
            || bytes[13] != 0
            || bytes[14] != 0
            || bytes[10..12].iter().any(|&x| x & 15 > 12 || x >> 4 > 12))
    {
        return Err("This extended NES 2.0 layout is unsupported.".into());
    }
    if bytes[6] & 4 != 0 || bytes[7] & 3 != 0 {
        return Err("Trainers and arcade boards are not supported.".into());
    }
    let mapper = (bytes[6] >> 4) | (bytes[7] & 0xf0);
    let prg = bytes[4] as usize;
    let chr = bytes[5] as usize;
    if prg == 0 || bytes.len() != 16 + prg * 16384 + chr * 8192 || (!extended && bytes[8] > 16) {
        return Err("Invalid cartridge size or incomplete ROM.".into());
    }
    let valid = match mapper {
        0 => prg <= 2 && chr <= 1,
        1 => prg <= 32 && chr <= 32,
        2 => prg >= 2 && chr <= 1,
        3 => prg <= 2 && chr > 0,
        4 | 5 | 9 | 10 | 18 | 19 | 21 | 22 | 23 | 25 | 32 | 64 | 69 | 71 | 75 | 76 | 79 | 206
        | 210 => prg >= 2,
        7 => prg >= 2 && prg.is_multiple_of(2) && chr == 0,
        _ => {
            return Err(format!("Unsupported NES mapper {mapper}."));
        }
    };
    if !valid {
        return Err("Invalid PRG or CHR layout for this board.".into());
    }
    Ok(())
}
impl Nes {
    pub fn load(rom: &[u8]) -> Result<Self, String> {
        Self::load_with_ram(rom, false)
    }
    pub fn load_with_ram(mut rom: &[u8], high: bool) -> Result<Self, String> {
        check_header(rom)?;
        let mut deck = ControlDeck::with_config(
            Config::default()
                .with_filter(VideoFilter::Pixellate)
                .with_ram_state(if high {
                    RamState::AllOnes
                } else {
                    RamState::AllZeros
                })
                .with_sram_dir(None),
        );
        deck.load_rom("cartridge", &mut rom)
            .map_err(|e| e.to_string())?;
        deck.set_sample_rate(RATE as f32);
        Ok(Self(deck))
    }
}
impl Core for Nes {
    fn info(&self) -> Info {
        Info {
            system: System::Nes,
            core: "tetanes-core",
            version: "1.0.0",
            width: 256,
            height: 240,
            pixels: Pixels::Rgba8,
            hz: if self.0.region().is_ntsc() {
                60.0988139
            } else {
                50.0069789
            },
            mono_rate: RATE,
            battery: self.0.cart_battery_backed() == Some(true),
            states: true,
        }
    }
    fn set_pad(&mut self, port: usize, input: Input, _stick: [i8; 2]) {
        if port == 1 {
            self.0.joypad_mut(Player::Two).buttons =
                JoypadBtnState::from_bits_retain(input.sanitized() & 0xff);
        }
    }
    fn step(&mut self, input: Input) -> Result<(), String> {
        self.0.joypad_mut(Player::One).buttons =
            JoypadBtnState::from_bits_retain(input.sanitized() & 0xff);
        self.0.clock_frame().map(|_| ()).map_err(|e| e.to_string())
    }
    fn rgba(&mut self) -> &[u8] {
        self.0.frame_buffer()
    }
    fn audio(&self) -> &[f32] {
        self.0.audio_samples()
    }
    fn reset(&mut self) {
        self.0.reset(ResetKind::Hard);
        self.0.set_sample_rate(RATE as f32)
    }
    fn snapshot(&self) -> Result<Vec<u8>, String> {
        let mut data = Vec::new();
        self.0
            .serialize_state(&mut data)
            .map_err(|e| e.to_string())?;
        Ok(data)
    }
    fn restore(&mut self, state: &[u8]) -> Result<(), String> {
        self.0.deserialize_state(state).map_err(|e| e.to_string())
    }
    fn battery(&mut self) -> &[u8] {
        self.0.sram()
    }
    fn set_battery(&mut self, data: &[u8]) -> Result<(), String> {
        if data.is_empty() || self.battery().len() != data.len() {
            return Err("Battery size mismatch.".into());
        }
        self.0.set_sram(data);
        Ok(())
    }
}
#[test]
fn rejects_bad_headers() {
    for len in 0..18 {
        assert!(check_header(&vec![0; len]).is_err());
    }
    let mut rom = vec![0; 16 + 16384];
    rom[..5].copy_from_slice(b"NES\x1a\x01");
    assert!(check_header(&rom).is_ok());
    rom[4] = 2;
    assert!(check_header(&rom).is_err());
    rom[4] = 1;
    rom[7] = 8;
    assert!(check_header(&rom).is_ok());
    rom[9] = 1;
    assert!(check_header(&rom).is_err());
}

#[cfg(test)]
mod tests;
