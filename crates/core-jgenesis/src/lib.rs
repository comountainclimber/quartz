//! Cartridge-only SNES, TurboGrafx-16 and GBA sessions. No external files are read here.
use gb_config::GameBoyInputs;
use gb_core::api::{BootRoms, GameBoyEmulator, GameBoyEmulatorConfig};
use gba_config::GbaInputs;
use gba_core::api::{GameBoyAdvanceEmulator, GbaEmulatorConfig};
use jgenesis_common::frontend::EmulatorTrait;
use pce_config::PceInputs;
use pce_core::api::{PcEngineEmulator, PceEmulatorConfig};
use quartz_core_api::{Core, Info, Input, Pixels, System};
use quartz_core_sega::host::{self, Host, Storage};
use snes_core::{
    api::{CoprocessorRoms, SnesEmulator},
    input::{SnesInputDevice, SnesInputs},
};

trait Cartridge: EmulatorTrait + Sized {
    const SYSTEM: System;
    fn create_game(rom: Vec<u8>, bios: &[u8], storage: &mut Storage) -> Result<Self, String>;
    /// `second` is the held state of controller port 2 once a second player exists.
    fn buttons(bits: u16, second: Option<u16>) -> Self::Inputs;
    fn battery(&self) -> bool;
}
macro_rules! pad {
    ($pad:expr,$bits:ident,$($key:ident:$mask:expr),*)=>{
        let p=&mut $pad;
        p.up=$bits&16!=0;p.down=$bits&32!=0;p.left=$bits&64!=0;p.right=$bits&128!=0;
        p.select=$bits&4!=0;
        $(p.$key=$bits&$mask!=0;)*
    };
}
impl Cartridge for SnesEmulator {
    const SYSTEM: System = System::Snes;
    fn create_game(rom: Vec<u8>, bios: &[u8], storage: &mut Storage) -> Result<Self, String> {
        if !(32768..=8389120).contains(&rom.len()) || !matches!(rom.len() % 32768, 0 | 512) {
            return Err("Expected a complete .sfc or .smc cartridge.".into());
        }
        let mut chips = CoprocessorRoms::none();
        if !bios.is_empty() {
            if bios.len() != 8192 {
                return Err("SNES DSP firmware must be 8 KiB.".into());
            }
            // The emulator requests only the variant selected by the cartridge.
            // Supply caller-selected firmware for this one session.
            let bytes = bios.to_vec();
            let firmware = move || Ok(bytes.clone());
            chips.dsp1 = Some(Box::new(firmware.clone()));
            chips.dsp2 = Some(Box::new(firmware.clone()));
            chips.dsp3 = Some(Box::new(firmware.clone()));
            chips.dsp4 = Some(Box::new(firmware));
        }
        Self::create(rom, Default::default(), chips, storage).map_err(|e| e.to_string())
    }
    fn buttons(b: u16, second: Option<u16>) -> SnesInputs {
        let mut input = SnesInputs::default();
        pad!(input.p1,b,a:1,b:2,start:8,x:512,y:1024,l:4096,r:8192);
        if let (Some(b), SnesInputDevice::Controller(p2)) = (second, &mut input.p2) {
            pad!(*p2,b,a:1,b:2,start:8,x:512,y:1024,l:4096,r:8192);
        }
        input
    }
    fn battery(&self) -> bool {
        self.has_sram()
    }
}
impl Cartridge for PcEngineEmulator {
    const SYSTEM: System = System::Pce;
    fn create_game(mut rom: Vec<u8>, _: &[u8], storage: &mut Storage) -> Result<Self, String> {
        if rom.len() % 8192 == 512 {
            rom.drain(..512);
        }
        if !(8192..=2621440).contains(&rom.len()) || !rom.len().is_multiple_of(8192) {
            return Err("Expected a complete .pce HuCard.".into());
        }
        let cfg = PceEmulatorConfig {
            region: Default::default(),
            aspect_ratio: Default::default(),
            palette: Default::default(),
            crop_overscan: true,
            remove_sprite_limits: false,
            audio_resampler: Default::default(),
            input_device: Default::default(),
            turbo_tap_connected: [false; 5],
            allow_opposing_joypad_directions: false,
            allow_simultaneous_run_select: true,
        };
        Ok(Self::create(rom, cfg, storage))
    }
    fn buttons(b: u16, _second: Option<u16>) -> PceInputs {
        let mut input = PceInputs::default();
        pad!(input.p1,b,button1:1,button2:2,run:8);
        input
    }
    fn battery(&self) -> bool {
        false
    }
}
// Used only for the GBC revision that fails to boot in Mizu.
// Reuse the same jgenesis host, input polling, audio and save container.
impl Cartridge for GameBoyEmulator {
    const SYSTEM: System = System::Gbc;
    fn create_game(rom: Vec<u8>, _: &[u8], storage: &mut Storage) -> Result<Self, String> {
        let cfg = GameBoyEmulatorConfig {
            force_dmg_mode: false,
            force_cgb_mode: false,
            pretend_to_be_gba: false,
            aspect_ratio: Default::default(),
            gb_palette: Default::default(),
            gb_custom_palette: [(0, 0, 0); 4],
            gbc_color_correction: Default::default(),
            frame_blending: false,
            audio_resampler: Default::default(),
            audio_60hz_hack: false,
            allow_opposing_joypad_directions: false,
        };
        Self::create(
            rom,
            BootRoms {
                dmg: None,
                cgb: None,
            },
            cfg,
            storage,
        )
        .map_err(|e| e.to_string())
    }
    fn buttons(b: u16, _second: Option<u16>) -> GameBoyInputs {
        let mut input = GameBoyInputs::default();
        pad!(input,b,a:1,b:2,start:8);
        input
    }
    fn battery(&self) -> bool {
        false
    }
}

impl Cartridge for GameBoyAdvanceEmulator {
    const SYSTEM: System = System::Gba;
    fn create_game(rom: Vec<u8>, bios: &[u8], storage: &mut Storage) -> Result<Self, String> {
        if rom.len() < 192 || rom.len() > 32 * 1024 * 1024 || rom[0xb2] != 0x96 {
            return Err("Invalid .gba cartridge header.".into());
        }
        if bios.len() != 16384 {
            return Err("Choose a 16 KiB Game Boy Advance BIOS to start this game.".into());
        }
        let cfg = GbaEmulatorConfig {
            skip_bios_animation: true,
            aspect_ratio: Default::default(),
            color_correction: Default::default(),
            frame_blending: false,
            forced_save_memory_type: None,
            allow_opposing_joypad_directions: false,
            audio: Default::default(),
        };
        Self::create(rom, bios.to_vec(), cfg, storage).map_err(|e| e.to_string())
    }
    fn buttons(b: u16, _second: Option<u16>) -> GbaInputs {
        let mut input = GbaInputs::default();
        pad!(input.joypad,b,a:1,b:2,start:8,l:4096,r:8192);
        input
    }
    fn battery(&self) -> bool {
        self.has_save_memory()
    }
}

struct Session<E> {
    emulator: Box<E>,
    host: Host,
    pad2: Option<u16>,
    rom: Vec<u8>,
    bios: Vec<u8>,
}
impl<E: Cartridge> Session<E> {
    fn new(rom: &[u8], bios: &[u8], storage: Storage) -> Result<Self, String> {
        let mut host = Host {
            storage,
            ..Host::default()
        };
        let mut emulator = Box::new(E::create_game(rom.to_vec(), bios, &mut host.storage)?);
        emulator.update_audio_output_frequency(host::RATE.into());
        host.render(&mut *emulator)?;
        Ok(Self {
            emulator,
            host,
            pad2: None,
            rom: rom.to_vec(),
            bios: bios.to_vec(),
        })
    }
}
impl<E: Cartridge> Core for Session<E> {
    fn info(&self) -> Info {
        Info {
            system: E::SYSTEM,
            core: "jgenesis",
            version: "017516c-quartz.1",
            width: self.host.width,
            height: self.host.height,
            pixels: Pixels::Rgba8,
            hz: self.emulator.target_fps(),
            mono_rate: host::RATE,
            battery: self.emulator.battery() || !self.host.storage.data.is_empty(),
            states: true,
        }
    }
    fn set_pad(&mut self, port: usize, input: Input, _stick: [i8; 2]) {
        if port == 1 {
            self.pad2 = Some(input.sanitized());
        }
    }
    fn step(&mut self, input: Input) -> Result<(), String> {
        self.host.frame(
            &mut *self.emulator,
            &E::buttons(input.sanitized(), self.pad2),
        )
    }
    fn rgba(&mut self) -> &[u8] {
        &self.host.rgba
    }
    fn audio(&self) -> &[f32] {
        &self.host.samples
    }
    fn reset(&mut self) {
        self.emulator.hard_reset(&mut self.host.storage);
        self.emulator
            .update_audio_output_frequency(host::RATE.into());
    }
    fn snapshot(&self) -> Result<Vec<u8>, String> {
        host::encode((
            self.emulator.to_save_state(),
            &self.host.storage.data,
            &self.host.storage.rtc,
        ))
    }
    fn restore(&mut self, state: &[u8]) -> Result<(), String> {
        let (inner, data, rtc) = host::decode(state)?;
        self.emulator.load_state(inner);
        self.host.storage = Storage { data, rtc };
        self.host.render(&mut *self.emulator)
    }
    fn battery(&mut self) -> &[u8] {
        &self.host.storage.data
    }
    fn set_battery(&mut self, data: &[u8]) -> Result<(), String> {
        if data.is_empty() || data.len() > 1024 * 1024 {
            return Err("Invalid cartridge save size".into());
        }
        *self = Self::new(
            &self.rom,
            &self.bios,
            Storage {
                data: data.to_vec(),
                ..Default::default()
            },
        )?;
        Ok(())
    }
}
pub fn load(rom: &[u8], system: System, bios: &[u8]) -> Result<Box<dyn Core>, String> {
    match system {
        System::Snes => Ok(Box::new(Session::<SnesEmulator>::new(
            rom,
            bios,
            Storage::default(),
        )?)),
        System::Pce => Ok(Box::new(Session::<PcEngineEmulator>::new(
            rom,
            &[],
            Storage::default(),
        )?)),
        System::Gbc => Ok(Box::new(Session::<GameBoyEmulator>::new(
            rom,
            &[],
            Storage::default(),
        )?)),
        System::Gba => Ok(Box::new(Session::<GameBoyAdvanceEmulator>::new(
            rom,
            bios,
            Storage::default(),
        )?)),
        _ => Err("Expected a SNES, TurboGrafx-16 or Game Boy Advance cartridge.".into()),
    }
}
