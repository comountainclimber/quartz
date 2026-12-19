pub mod host;
use genesis_components::cartridge::external::ExternalMemory;
use genesis_core::{GenesisButton, GenesisEmulator, GenesisInputs, GenesisJoypadState};
use genesis_config::GenesisController;
use host::{Host, RATE};
use jgenesis_common::{
    frontend::{EmulatorTrait, MappableInputs},
    input::Player,
};
use quartz_core_api::{Core, Info, Input, Pixels, System};
use smsgg_config::{SmsGgButton, SmsGgInputs};
use smsgg_core::{SmsGgEmulator, SmsGgEmulatorConfig, SmsGgHardware};
use std::num::NonZeroU32;

enum Machine {
    Genesis(Box<GenesisEmulator>),
    Eight(Box<SmsGgEmulator>),
}
pub struct Sega {
    machine: Machine,
    system: System,
    host: Host,
    /// Second controller port, present once a second player has pressed anything.
    pad2: Option<u16>,
    // Upstream accepts battery data during cartridge construction.
    battery_rom: Option<Vec<u8>>,
}

/// Most Genesis cartridges start their console field with SEGA. Early
/// releases also used exactly these space-padded 16-byte signatures.
pub fn has_genesis_header(rom: &[u8]) -> bool {
    rom.get(0x100..0x110).is_some_and(|header| {
        (header.starts_with(b"SEGA") && !header.starts_with(b"SEGA 32X"))
            || header == b" SEGA MEGA DRIVE"
            || header == b" SEGA GENESIS   "
    })
}

fn genesis_battery(rom: &[u8]) -> Result<Vec<u8>, String> {
    if !(1024..=16 * 1024 * 1024).contains(&rom.len())
        // Translations can extend the ROM beyond a bank boundary.
        || !rom.len().is_multiple_of(2)
        || !has_genesis_header(rom)
    {
        return Err("Expected a big-endian Genesis cartridge with a SEGA header.".into());
    }
    let offset = if &rom[0x180..0x18b] == b"GM MK-1563 " && rom.len() > 0x200000 {
        if rom.len() < 0x2001bc {
            return Err("Truncated lock-on cartridge".into());
        }
        0x200000
    } else {
        0
    };
    let header = &rom[offset + 0x1b0..offset + 0x1bc];
    // Bound allocations from user-provided SRAM address ranges before upstream parses them.
    if &header[..2] == b"RA" && header[3] == 0x20 {
        let start = u32::from_be_bytes(header[4..8].try_into().unwrap());
        let end = u32::from_be_bytes(header[8..].try_into().unwrap());
        if end < start || end >= 0x1000000 || end - start >= 1024 * 1024 {
            return Err("Invalid cartridge RAM range.".into());
        }
    }
    let checksum = crc::Crc::<u32>::new(&crc::CRC_32_ISO_HDLC).checksum(rom);
    let memory = ExternalMemory::from_rom(rom, checksum, None);
    Ok(if memory.is_persistent() {
        memory.get_memory().to_vec()
    } else {
        vec![]
    })
}

fn genesis_inputs(input: Input, second: Option<u16>) -> GenesisInputs {
    use GenesisButton::*;
    let mut pad = GenesisInputs::default();
    if second.is_some() {
        pad.p2 = GenesisController::SixButton(GenesisJoypadState::default());
    }
    for (i, b) in [A, B, Mode, Start, Up, Down, Left, Right, C, X, Y, Z]
        .into_iter()
        .enumerate()
    {
        pad.set_field(b, Player::One, input.sanitized() & (1 << i) != 0);
        if let Some(bits) = second {
            pad.set_field(b, Player::Two, Input(bits).sanitized() & (1 << i) != 0);
        }
    }
    pad
}

fn sms_inputs(input: Input) -> SmsGgInputs {
    use SmsGgButton::*;
    let mut pad = SmsGgInputs::default();
    for (mask, button) in [
        (1, Button1),
        (2, Button2),
        (8, Pause),
        (16, Up),
        (32, Down),
        (64, Left),
        (128, Right),
    ] {
        pad.set_field(button, Player::One, input.sanitized() & mask != 0);
    }
    pad
}

impl Sega {
    pub fn load(rom: &[u8], system: System) -> Result<Self, String> {
        Self::create(rom, system, None)
    }
    fn create(rom: &[u8], system: System, save: Option<&[u8]>) -> Result<Self, String> {
        // Psy-O-Blade T-26013 declares a reversed, out-of-range address pair.
        // Only repair the known bad header in the emulation copy. Preserve the
        // source bytes for archive identity and save-state checks.
        // Memory map reference: https://github.com/ekeeke/Genesis-Plus-GX/blob/master/core/cart_hw/sram.c#L98-L103
        let mut corrected;
        let rom = if matches!(system, System::Genesis)
            && rom.get(0x180..0x18b) == Some(b"GM T-26013 ")
            && rom.get(0x1b0..0x1bc) == Some(&[82, 65, 248, 32, 32, 0, 0, 32, 0, 1, 0, 32])
        {
            corrected = rom.to_vec();
            corrected[0x1b4..0x1b8].copy_from_slice(&0x0020_0001_u32.to_be_bytes());
            corrected[0x1b8..0x1bc].copy_from_slice(&0x0020_3fff_u32.to_be_bytes());
            &corrected[..]
        } else {
            rom
        };
        let mut host = Host::default();
        let machine = match system {
            System::Genesis => {
                let initial = genesis_battery(rom)?;
                host.storage.data = save.map_or(initial, <[u8]>::to_vec);
                let mut emu = Box::new(GenesisEmulator::create(
                    rom.to_vec(),
                    Default::default(),
                    &mut host.storage,
                ));
                emu.update_audio_output_frequency(RATE.into());
                host.render(&mut *emu)?;
                Machine::Genesis(emu)
            }
            System::Sms | System::Gg => {
                if !(8192..=4 * 1024 * 1024).contains(&rom.len())
                    || !rom.len().is_multiple_of(8192)
                    || ![0x7ff0, 0x3ff0, 0x1ff0]
                        .iter()
                        .any(|&off| rom.get(off..off + 8) == Some(b"TMR SEGA"))
                {
                    return Err(
                        "Expected a Master System or Game Gear cartridge with a TMR SEGA header."
                            .into(),
                    );
                }
                if let Some(data) = save {
                    host.storage.data = data.to_vec()
                }
                let hw = if matches!(system, System::Gg) {
                    SmsGgHardware::GameGear
                } else {
                    SmsGgHardware::MasterSystem
                };
                let config = SmsGgEmulatorConfig {
                    // California Games II (European release) needs the 50 Hz VDP.
                    sms_timing_mode: if matches!(system, System::Sms)
                        && rom.get(0x7ffa..0x8000) == Some(&[0xcd, 0x82, 0x05, 0x71, 0x00, 0x40])
                    {
                        jgenesis_common::frontend::TimingMode::Pal
                    } else {
                        Default::default()
                    },
                    sms_model: Default::default(),
                    forced_psg_version: None,
                    sms_aspect_ratio: Default::default(),
                    gg_aspect_ratio: Default::default(),
                    remove_sprite_limit: false,
                    forced_region: None,
                    sms_crop_vertical_border: true,
                    sms_crop_left_border: false,
                    gg_frame_blending: false,
                    gg_use_sms_resolution: false,
                    fm_sound_unit_enabled: false,
                    z80_divider: NonZeroU32::new(smsgg_core::NATIVE_Z80_DIVIDER).unwrap(),
                    allow_opposing_joypad_directions: false,
                    cheat_codes: vec![],
                };
                let mut emu = Box::new(SmsGgEmulator::create(
                    Some(rom.to_vec()),
                    None,
                    hw,
                    config,
                    &mut host.storage,
                ));
                if emu.has_sram() {
                    host.storage.data.resize(32768, 0);
                }
                emu.update_audio_output_frequency(RATE.into());
                host.render(&mut *emu)?;
                Machine::Eight(emu)
            }
            _ => return Err("Unexpected Sega system.".into()),
        };
        let battery_rom = (!host.storage.data.is_empty()).then(|| rom.to_vec());
        Ok(Self {
            machine,
            system,
            host,
            battery_rom,
            pad2: None,
        })
    }
}
impl Core for Sega {
    fn info(&self) -> Info {
        Info {
            system: self.system,
            core: if matches!(self.system, System::Genesis) {
                "genesis-core"
            } else {
                "smsgg-core"
            },
            version: if matches!(self.system, System::Sms) && self.host.hz < 55.0 {
                "0.13.1-017516c-pal"
            } else {
                "0.13.1-017516c"
            },
            width: self.host.width,
            height: self.host.height,
            pixels: Pixels::Rgba8,
            hz: self.host.hz,
            mono_rate: RATE,
            battery: self.battery_rom.is_some(),
            states: true,
        }
    }
    fn set_pad(&mut self, port: usize, input: Input, _stick: [i8; 2]) {
        if port == 1 {
            self.pad2 = Some(input.0);
        }
    }
    fn step(&mut self, input: Input) -> Result<(), String> {
        match &mut self.machine {
            Machine::Genesis(e) => self
                .host
                .frame(&mut **e, &genesis_inputs(input, self.pad2)),
            Machine::Eight(e) => self.host.frame(&mut **e, &sms_inputs(input)),
        }
    }
    fn rgba(&mut self) -> &[u8] {
        &self.host.rgba
    }
    fn audio(&self) -> &[f32] {
        &self.host.samples
    }
    fn reset(&mut self) {
        fn reset<E: EmulatorTrait>(e: &mut E, h: &mut Host) {
            e.hard_reset(&mut h.storage);
            e.update_audio_output_frequency(RATE.into());
            let _ = h.render(e);
        }
        match &mut self.machine {
            Machine::Genesis(e) => reset(&mut **e, &mut self.host),
            Machine::Eight(e) => reset(&mut **e, &mut self.host),
        }
    }
    fn snapshot(&self) -> Result<Vec<u8>, String> {
        let ram = &self.host.storage.data;
        match &self.machine {
            Machine::Genesis(e) => host::encode((ram, e.to_save_state())),
            Machine::Eight(e) => host::encode((ram, e.to_save_state())),
        }
    }
    fn restore(&mut self, state: &[u8]) -> Result<(), String> {
        fn load<E: EmulatorTrait>(e: &mut E, h: &mut Host, bytes: &[u8]) -> Result<(), String> {
            let (ram, state): (Vec<u8>, E::SaveState) = host::decode(bytes)?;
            if ram.len() != h.storage.data.len() {
                return Err("Incompatible save memory".into());
            }
            h.storage.data = ram;
            e.load_state(state);
            h.render(e)
        }
        match &mut self.machine {
            Machine::Genesis(e) => load(&mut **e, &mut self.host, state),
            Machine::Eight(e) => load(&mut **e, &mut self.host, state),
        }
    }
    fn battery(&mut self) -> &[u8] {
        &self.host.storage.data
    }
    fn set_battery(&mut self, data: &[u8]) -> Result<(), String> {
        let rom = self
            .battery_rom
            .as_ref()
            .ok_or("Cartridge has no battery-backed memory.")?;
        if data.len() != self.host.storage.data.len() {
            return Err("Battery size mismatch.".into());
        }
        *self = Self::create(rom, self.system, Some(data))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests;
