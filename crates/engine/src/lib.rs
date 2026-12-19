//! Quartz session lifecycle and save container. Time and storage belong to the host.
use quartz_core_api::Core;
pub use quartz_core_api::{Info, Input, System};
use quartz_core_nes::Nes;
use sha2::{Digest, Sha256};

pub struct Engine {
    core: Box<dyn Core>,
    rom_hash: [u8; 32],
    paused: bool,
}
const LIMIT: usize = 8 * 1024 * 1024;
impl Engine {
    pub fn load_disc(
        open: quartz_core_disc::Open,
        iso: bool,
        bios: &[u8],
        rom_hash: [u8; 32],
    ) -> Result<Self, String> {
        Ok(Self {
            core: Box::new(quartz_core_disc::Optical::load(open, iso, bios)?),
            rom_hash,
            paused: false,
        })
    }
    pub fn load(rom: &[u8]) -> Result<Self, String> {
        Self::load_cartridge(rom, "", &[])
    }
    /// Raw cartridges with no reliable signature require a file extension or console hint.
    pub fn load_cartridge(rom: &[u8], hint: &str, bios: &[u8]) -> Result<Self, String> {
        use quartz_core_gb::{GameBoy, check_header};
        use quartz_core_sega::Sega;
        let kind = hint.trim_start_matches('.').to_ascii_lowercase();
        let rom_hash: [u8; 32] = Sha256::digest(rom).into();
        let core: Box<dyn Core> = match kind.as_str() {
            // Gremlins Unleashed hits an invalid instruction at frame 16
            // in Mizu. Only select jgenesis for this exact cartridge.
            "gb" | "gbc" | ""
                if rom_hash
                    == [
                        224, 17, 59, 99, 39, 153, 243, 231, 45, 36, 127, 157, 254, 144, 231, 32,
                        69, 200, 226, 89, 70, 143, 199, 41, 188, 193, 25, 179, 76, 143, 62, 209,
                    ] =>
            {
                quartz_core_jgenesis::load(rom, System::Gbc, bios)?
            }
            "a26" | "atari2600" | "a26-pal" | "a26-paddle" => {
                let mut atari = quartz_core_atari::Atari::load(rom, kind == "a26-pal")?;
                if kind == "a26-paddle" {
                    atari.enable_paddle();
                }
                Box::new(atari)
            }
            "n64" | "v64" | "z64" => Box::new(quartz_core_n64::Nintendo64::load(rom)?),
            // Kid Dracula hangs before the first picture with zero-filled RAM.
            "nes" | ""
                if rom_hash
                    == [
                        218, 57, 129, 86, 39, 33, 219, 152, 219, 179, 6, 204, 185, 210, 43, 73,
                        206, 95, 59, 231, 95, 106, 155, 230, 41, 41, 142, 242, 63, 41, 223, 55,
                    ] =>
            {
                Box::new(Nes::load_with_ram(rom, true)?)
            }
            "nes" => Box::new(Nes::load(rom)?),
            "gb" | "gbc" => Box::new(GameBoy::load(rom)?),
            "md" | "gen" | "genesis" | "bin" => Box::new(Sega::load(rom, System::Genesis)?),
            "sms" => Box::new(Sega::load(rom, System::Sms)?),
            "gg" => Box::new(Sega::load(rom, System::Gg)?),
            "sfc" | "smc" | "snes" => quartz_core_jgenesis::load(rom, System::Snes, bios)?,
            "pce" => quartz_core_jgenesis::load(rom, System::Pce, bios)?,
            "gba" => quartz_core_jgenesis::load(rom, System::Gba, bios)?,
            "" if rom.starts_with(b"NES\x1a") => Box::new(Nes::load(rom)?),
            "" if check_header(rom).is_ok() => Box::new(GameBoy::load(rom)?),
            "" if quartz_core_sega::has_genesis_header(rom) => {
                Box::new(Sega::load(rom, System::Genesis)?)
            }
            _ => return Err("Choose a supported cartridge with its original extension.".into()),
        };
        Ok(Self {
            core,
            rom_hash,
            paused: false,
        })
    }
    pub fn info(&self) -> Info {
        self.core.info()
    }
    pub fn pause(&mut self, paused: bool) {
        self.paused = paused
    }
    pub fn reset(&mut self) {
        self.core.reset()
    }
    pub fn set_stick(&mut self, x: i8, y: i8) {
        self.core.set_stick(x, y)
    }
    pub fn set_pad(&mut self, port: usize, input: Input, stick: [i8; 2]) {
        self.core.set_pad(port, input, stick)
    }
    pub fn step(&mut self, input: Input) -> Result<bool, String> {
        if self.paused {
            return Ok(false);
        }
        self.core.step(input)?;
        Ok(true)
    }
    pub fn packed_video(&self) -> Option<(&[u8], [u32; 8])> {
        self.core.packed_video()
    }
    pub fn enhanced_video(&mut self, enabled: bool) {
        self.core.enhanced_video(enabled)
    }
    pub fn rgba(&mut self) -> &[u8] {
        self.core.rgba()
    }
    pub fn audio(&self) -> &[f32] {
        if self.paused { &[] } else { self.core.audio() }
    }
    pub fn swap_disc(&mut self, open: quartz_core_disc::Open) -> Result<(), String> {
        let core = self.core.as_mut() as &mut dyn std::any::Any;
        core.downcast_mut::<quartz_core_disc::Optical>()
            .ok_or("Expected an optical session.")?
            .swap_disc(open)
    }
    pub fn take_battery_dirty(&mut self) -> bool {
        self.core.take_battery_dirty()
    }
    pub fn battery(&mut self) -> &[u8] {
        self.core.battery()
    }
    pub fn set_battery(&mut self, data: &[u8]) -> Result<(), String> {
        self.core.set_battery(data)
    }
    fn prefix(&self) -> Vec<u8> {
        let i = self.info();
        let mut bytes = format!("QRTZ\x01{:?}\0{}\0{}\0", i.system, i.core, i.version).into_bytes();
        bytes.extend(self.rom_hash);
        bytes
    }
    pub fn save(&self, unix_ms: u64) -> Result<Vec<u8>, String> {
        let mut data = self.prefix();
        data.extend(unix_ms.to_le_bytes());
        data.extend(self.core.snapshot()?);
        if data.len() + 32 > LIMIT {
            return Err("State is too large.".into());
        }
        data.extend(Sha256::digest(&data));
        Ok(data)
    }
    pub fn restore(&mut self, data: &[u8]) -> Result<(), String> {
        let prefix = self.prefix();
        if data.len() <= prefix.len() + 40 || data.len() > LIMIT || !data.starts_with(&prefix) {
            return Err("This state does not match the cartridge, format or core version.".into());
        }
        let (body, hash) = data.split_at(data.len() - 32);
        if &Sha256::digest(body)[..] != hash {
            return Err("State checksum failed.".into());
        }
        self.core.restore(&body[prefix.len() + 8..])
    }
}
