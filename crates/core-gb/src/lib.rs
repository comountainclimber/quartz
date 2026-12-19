//! DMG and CGB post-boot sessions. The host provides the ROM, inputs and storage.
use mizu_core::{JoypadButton as Button, Machine};
use quartz_core_api::{Core, Info, Input, Pixels, System};
use std::rc::Rc;

const FRAME_CLOCKS: u32 = 456 * 154;
const SAMPLE_RATE: u32 = 48_000;

pub fn check_header(rom: &[u8]) -> Result<(), String> {
    if rom.len() < 0x8000 || rom[0x148] > 8 || rom.len() != 0x8000usize << rom[0x148] {
        return Err("The cartridge size does not match a complete Game Boy ROM.".into());
    }
    let checksum = rom[0x134..=0x14c]
        .iter()
        .fold(0u8, |n, b| n.wrapping_sub(*b).wrapping_sub(1));
    if checksum != rom[0x14d] {
        return Err("Invalid Game Boy header checksum.".into());
    }
    let (max_rom, max_ram) = match rom[0x147] {
        0 | 8 | 9 => (0, 2),
        1..=3 | 0x0f..=0x13 => (6, 3),
        5 | 6 => (3, 0),
        0x19..=0x1e => (8, 5),
        0x22 => (6, 0),
        m => return Err(format!("Unsupported Game Boy cartridge type {m:#04x}.")),
    };
    if rom[0x148] > max_rom || rom[0x149] > max_ram {
        return Err("Unsupported memory layout for this Game Boy mapper.".into());
    }
    Ok(())
}

pub struct GameBoy {
    machine: Box<Machine>,
    system: System,
    video: Vec<u8>,
    samples: Vec<f32>,
    sram: Vec<u8>,
}

impl GameBoy {
    pub fn load(rom: &[u8]) -> Result<Self, String> {
        check_header(rom)?;
        let system = if rom[0x143] & 0x80 != 0 {
            System::Gbc
        } else {
            System::Gb
        };
        let machine = Machine::new(Rc::from(rom)).map_err(|e| e.to_string())?;
        Ok(Self {
            machine: Box::new(machine),
            system,
            video: vec![255; 160 * 144 * 4],
            samples: Vec::with_capacity(810),
            sram: Vec::new(),
        })
    }

    fn render(&mut self) {
        for (p, rgb) in self
            .video
            .as_chunks_mut::<4>()
            .0
            .iter_mut()
            .zip(self.machine.bus.screen_buffer().as_chunks::<3>().0.iter())
        {
            p[..3].copy_from_slice(rgb);
        }
    }
}

impl Core for GameBoy {
    fn info(&self) -> Info {
        Info {
            system: self.system,
            core: "mizu-core",
            version: "1.3.0-quartz.1",
            width: 160,
            height: 144,
            pixels: Pixels::Rgba8,
            hz: 4_194_304.0 / f64::from(FRAME_CLOCKS),
            mono_rate: SAMPLE_RATE,
            battery: self.machine.bus.cartridge().battery_size() > 0,
            states: true,
        }
    }

    fn step(&mut self, input: Input) -> Result<(), String> {
        let keys = input.sanitized();
        let m = &mut self.machine;
        let axis = |pos: u16, neg: u16| match (keys & pos != 0, keys & neg != 0) {
            (true, false) => 0x8240,
            (false, true) => 0x8160,
            _ => 0x81d0,
        };
        m.bus.cartridge_mut().set_tilt(axis(64, 128), axis(16, 32));
        for (i, key) in [
            Button::A,
            Button::B,
            Button::Select,
            Button::Start,
            Button::Up,
            Button::Down,
            Button::Left,
            Button::Right,
        ]
        .into_iter()
        .enumerate()
        {
            if keys & (1 << i) != 0 {
                m.bus.press_joypad(key)
            } else {
                m.bus.release_joypad(key)
            }
        }
        // Carry instruction overshoot into the next frame, including CGB double speed.
        while m.clocks < FRAME_CLOCKS {
            m.cpu
                .next_instruction(&mut m.bus)
                .map_err(|_| "Invalid Game Boy instruction.".to_string())?;
            let delta = m.bus.elapsed_ppu_cycles();
            if delta == 0 {
                return Err("Game Boy CPU stopped advancing.".into());
            }
            m.clocks += delta;
        }
        m.clocks -= FRAME_CLOCKS;
        self.samples.clear();
        self.samples.extend(
            m.bus
                .audio_buffers()
                .all()
                .as_chunks::<2>()
                .0
                .iter()
                .map(|lr| (lr[0] + lr[1]) * 0.5),
        );
        self.render();
        Ok(())
    }
    fn rgba(&mut self) -> &[u8] {
        &self.video
    }
    fn audio(&self) -> &[f32] {
        &self.samples
    }

    fn reset(&mut self) {
        // Reuse the immutable ROM allocation. A hardware reset retains battery RAM.
        let cart = self.machine.bus.cartridge();
        cart.battery(&mut self.sram);
        let mut next = Machine::new(cart.bytes()).expect("previously validated cartridge");
        if !self.sram.is_empty() {
            next.bus.cartridge_mut().set_battery(&self.sram);
        }
        *self.machine = next;
        self.samples.clear();
        self.render();
    }
    fn snapshot(&self) -> Result<Vec<u8>, String> {
        self.machine.encode().map_err(|e| e.to_string())
    }
    fn restore(&mut self, state: &[u8]) -> Result<(), String> {
        if state.is_empty() || state.len() > 1024 * 1024 {
            return Err("Invalid Game Boy state length.".into());
        }
        let mut next =
            Machine::new(self.machine.bus.cartridge().bytes()).map_err(|e| e.to_string())?;
        next.decode(state).map_err(|e| e.to_string())?;
        if next.clocks >= FRAME_CLOCKS {
            return Err("Invalid Game Boy frame phase.".into());
        }
        *self.machine = next;
        self.samples.clear();
        self.render();
        Ok(())
    }
    fn battery(&mut self) -> &[u8] {
        self.machine.bus.cartridge().battery(&mut self.sram);
        &self.sram
    }
    fn set_battery(&mut self, data: &[u8]) -> Result<(), String> {
        if !self.machine.bus.cartridge_mut().set_battery(data) {
            return Err("Wrong size for Game Boy battery data.".into());
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests;
