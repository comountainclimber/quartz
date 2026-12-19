//! Atari 2600 cartridges. The caller chooses a TV standard because raw .a26
//! images have no region header. Display the 160-pixel scanlines at 4:3.
use emu198x_common_atari_2600::{Atari2600Region as Region, Atari2600State as Machine};
use quartz_core_api::{Core, Info, Input, Pixels, System};
use serde_json::Value;

pub struct Atari {
    machine: Machine,
    paddle: Option<u8>,
    video: Vec<u8>,
    audio: Vec<f32>,
}

impl Atari {
    pub fn load(rom: &[u8], pal: bool) -> Result<Self, String> {
        // Avoid truncated images (the underlying core accepts even a single
        // byte as a mirrored cartridge). Tape loads are not cartridges.
        if !(2048..=524288).contains(&rom.len())
            || !(rom.len().is_multiple_of(2048) || (10240..=10496).contains(&rom.len()))
            || rom.len().is_multiple_of(8448)
            || rom.iter().all(|b| *b == rom[0])
        {
            return Err("Expected a complete Atari 2600 .a26 cartridge.".into());
        }
        let region = if pal { Region::Pal } else { Region::Ntsc };
        let machine = Machine::new(rom.to_vec(), region)?;
        let pixels = machine.visible_framebuffer_width() * machine.visible_framebuffer_height();
        let mut core = Self {
            machine,
            paddle: None,
            video: vec![0; pixels as usize * 4],
            audio: Vec::new(),
        };
        core.render();
        Ok(core)
    }

    pub fn enable_paddle(&mut self) {
        self.paddle = Some(128);
    }

    fn render(&mut self) {
        let machine = &self.machine;
        let left = machine.hblank_clocks() as usize;
        let width = machine.visible_framebuffer_width() as usize;
        let rows = machine
            .framebuffer()
            .chunks_exact(machine.framebuffer_width() as usize)
            .skip(machine.visible_first_line() as usize);
        for (row, dest) in rows.zip(self.video.chunks_exact_mut(width * 4)) {
            for (&argb, pixel) in row[left..left + width]
                .iter()
                .zip(dest.as_chunks_mut::<4>().0)
            {
                let [_, r, g, b] = argb.to_be_bytes();
                *pixel = [r, g, b, 255];
            }
        }
    }
}

impl Core for Atari {
    fn info(&self) -> Info {
        let pal = self.machine.region() == Region::Pal;
        Info {
            system: System::A26,
            core: "emu198x-common-atari-2600",
            version: if pal {
                "0.53.3-quartz.1-pal"
            } else {
                "0.53.3-quartz.1-ntsc"
            },
            width: self.machine.visible_framebuffer_width(),
            height: self.machine.visible_framebuffer_height(),
            pixels: Pixels::Rgba8,
            hz: if pal { 50.0 } else { 60.0 },
            mono_rate: self.machine.audio_sample_rate(),
            battery: false,
            states: true,
        }
    }

    fn step(&mut self, input: Input) -> Result<(), String> {
        let bits = input.sanitized() as u8;
        // SWCHA upper nibble is port 1 UDLR, active low. SWCHB bits 0/1
        // are Reset/Select. Keep color on, both difficulty switches at B.
        if let Some(pos) = &mut self.paddle {
            // Increasing the paddle resistance moves left. The first
            // paddle trigger shares port 1's active-low right pin.
            *pos = match bits & 0xc0 {
                0x40 => pos.saturating_add(5),
                0x80 => pos.saturating_sub(5),
                _ => *pos,
            };
            self.machine.set_paddle(0, *pos);
            self.machine.set_joystick_input(!((bits & 1) << 7));
        } else {
            self.machine.set_joystick_input(!(bits & 0xf0));
        }
        self.machine
            .set_switch_input(0x3f ^ ((bits & 8) >> 3) ^ ((bits & 4) >> 1));
        self.machine
            .set_fire(1, self.paddle.is_none() && bits & 1 != 0);
        // Let the cartridge control VSYNC. The upstream loop is bounded
        // even for a guest which fails to generate a field.
        let (_, synced) = self.machine.run_native_frame();
        self.audio = self.machine.take_audio_samples();
        if !synced {
            self.audio.clear();
            // Frogs and Flies waits for RESET to be released without issuing
            // VSYNC. Keep the last complete picture while the switch is down.
            if bits & 8 != 0 {
                return Ok(());
            }
            return Err("Atari cartridge did not produce a video sync signal.".into());
        }
        self.render();
        Ok(())
    }

    fn rgba(&mut self) -> &[u8] {
        &self.video
    }
    fn audio(&self) -> &[f32] {
        &self.audio
    }
    fn reset(&mut self) {
        self.paddle = self.paddle.map(|_| 128);
        self.machine = self.machine.cold_boot(self.machine.region());
        self.audio.clear();
        self.render();
    }

    fn snapshot(&self) -> Result<Vec<u8>, String> {
        // Upstream serializes the whole cartridge. Strip its immutable bytes
        // so that exported states contain only the mutable emulation state.
        let mut state = serde_json::to_value(&self.machine).map_err(|e| e.to_string())?;
        let rom = state
            .pointer_mut("/cart/rom")
            .ok_or("Missing cartridge state.")?;
        *rom = Value::Null;
        serde_json::to_vec(&state).map_err(|e| e.to_string())
    }
    fn restore(&mut self, data: &[u8]) -> Result<(), String> {
        if data.len() > 1024 * 1024 {
            return Err("Oversized Atari state.".into());
        }
        let mut state: Value = serde_json::from_slice(data).map_err(|e| e.to_string())?;
        // Use the installed cartridge, including any layout normalization
        // applied by the emulator. Validate dimensions before replacing it.
        let mut current = serde_json::to_value(&self.machine).map_err(|e| e.to_string())?;
        for key in [
            "/region",
            "/clocks_per_frame",
            "/tia/region",
            "/tia/max_lines",
            "/cart/scheme",
            "/cart/bank_size",
            "/cart/superchip",
            "/cart/supercharger",
        ] {
            if state.pointer(key) != current.pointer(key) {
                return Err("Mismatched Atari configuration.".into());
            }
        }
        for key in ["/tia/framebuffer", "/cart/ram"] {
            if state.pointer(key).and_then(Value::as_array).map(Vec::len)
                != current.pointer(key).and_then(Value::as_array).map(Vec::len)
            {
                return Err("Invalid Atari memory layout.".into());
            }
        }
        state["cart"]["rom"] = current["cart"]["rom"].take();
        let state_pos = state
            .pointer("/tia/paddle_pos/0")
            .and_then(Value::as_u64)
            .unwrap_or(128) as u8;
        let next: Machine = serde_json::from_value(state).map_err(|e| e.to_string())?;
        if self.paddle.is_some() {
            self.paddle = Some(state_pos);
        }
        self.machine = next;
        self.audio.clear();
        self.render();
        Ok(())
    }
    fn battery(&mut self) -> &[u8] {
        &[]
    }
    fn set_battery(&mut self, data: &[u8]) -> Result<(), String> {
        if data.is_empty() {
            Ok(())
        } else {
            Err("Atari 2600 cartridges have no battery save.".into())
        }
    }
}
