//! Experimental, single-player Nintendo 64 adapter. Only the cartridge supplies
//! boot code. Byte ordering is handled by the cartridge bus.
use quartz_core_api::{Core, Info, Input, Pixels, System};
use rustyn64_core::{MASTER_HZ, System as Machine, audio::Region, boot::hle_boot, cart::RomFormat};

mod scanout;
pub struct Nintendo64 {
    machine: Machine,
    video: Vec<u8>,
    size: (u32, u32),
    audio: Vec<f32>,
    stick: [i8; 2],
    /// Controller ports 2 to 4 in joybus word form.
    extra: [u32; 3],
    hz: u64,
    position: f64,
    last_sample: f32,
    dirty: bool,
    defer_scanout: bool,
}

fn validate(raw: &[u8]) -> Result<(), String> {
    if !(4096..=64 * 1024 * 1024).contains(&raw.len()) || !raw.len().is_multiple_of(4) {
        return Err("N64 cartridges must contain 4 KiB to 64 MiB of complete words.".into());
    }
    RomFormat::detect(raw).ok_or("Unrecognized Nintendo 64 cartridge header.")?;
    Ok(())
}

fn port(input: Input, stick: [i8; 2]) -> u32 {
    // A B Z Start, D-pad, C-right/left/up/down, L R in Quartz bit order.
    let buttons = input.sanitized();
    let mut word = 0u16;
    for (i, shift) in [15, 14, 13, 12, 11, 10, 9, 8, 0, 1, 3, 2, 5, 4]
        .into_iter()
        .enumerate()
    {
        if buttons & (1 << i) != 0 {
            word |= 1 << shift
        }
    }
    let [a, b] = word.to_be_bytes();
    u32::from_be_bytes([a, b, stick[0] as u8, stick[1] as u8])
}

impl Nintendo64 {
    pub fn load(raw: &[u8]) -> Result<Self, String> {
        validate(raw)?;
        let mut machine = Machine::new(0);
        machine.reset();
        hle_boot(&mut machine, raw).map_err(|e| format!("N64 boot failed: {e:?}"))?;
        // Games enumerate controllers once at boot. Report four ports so
        // friends can join a running game.
        machine
            .bus
            .cart
            .pif_set_controllers_connected([true; 4]);
        let hz = match Region::from_destination_code(machine.bus.cart.rom_image()[0x3e]) {
            Region::Ntsc => 60,
            Region::Pal => 50,
        };
        Ok(Self {
            machine,
            hz,
            video: vec![0; 640 * 625 * 4],
            size: (320, 240),
            audio: Vec::new(),
            stick: [0; 2],
            extra: [0; 3],
            position: 0.0,
            last_sample: 0.0,
            dirty: false,
            defer_scanout: false,
        })
    }
    fn drain(&mut self) {
        self.audio.clear();
        let rate = self.machine.bus.audio.sample_rate();
        let data = self.machine.bus.drain_audio_samples();
        if data.is_empty() || rate == 0 {
            return;
        }
        let step = f64::from(rate) / 48000.0;
        // Interpolate across packet boundaries and carry fractional phase.
        for s in data {
            let sample = (f32::from(s.left) + f32::from(s.right)) / 65536.;
            while self.position < 1.0 {
                self.audio
                    .push(self.last_sample + (sample - self.last_sample) * self.position as f32);
                self.position += step;
            }
            self.position -= 1.0;
            self.last_sample = sample;
        }
    }
}

impl Core for Nintendo64 {
    fn info(&self) -> Info {
        Info {
            system: System::N64,
            core: "RustyN64",
            version: "0.8.0-quartz.1",
            width: self.size.0,
            height: self.size.1,
            pixels: Pixels::Rgba8,
            hz: self.hz as f64,
            mono_rate: 48000,
            battery: !self.machine.bus.cart.save().is_empty(),
            states: false,
        }
    }
    fn set_stick(&mut self, x: i8, y: i8) {
        self.stick = [x, y]
    }
    fn set_pad(&mut self, index: usize, input: Input, stick: [i8; 2]) {
        if (1..4).contains(&index) {
            self.extra[index - 1] = port(input, stick);
        }
    }
    fn step(&mut self, input: Input) -> Result<(), String> {
        self.machine.bus.controllers[0] = port(input, self.stick);
        self.machine.bus.controllers[1..].copy_from_slice(&self.extra);
        let end = self
            .machine
            .master_ticks()
            .saturating_add(MASTER_HZ / self.hz);
        let _ = self.machine.run_until_exec(end);
        self.dirty = true;
        if !self.defer_scanout {
            self.rgba();
        }
        self.drain();
        Ok(())
    }
    fn enhanced_video(&mut self, enabled: bool) {
        self.defer_scanout = enabled;
    }
    fn packed_video(&self) -> Option<(&[u8], [u32; 8])> {
        scanout::packed(&self.machine.bus)
    }
    fn rgba(&mut self) -> &[u8] {
        if self.dirty {
            self.dirty = false;
            let (w, h) = self.machine.bus.scanout_scaled(&mut self.video);
            if w > 0 && h > 0 {
                self.size = (w, h)
            } else {
                self.video.fill(0)
            }
        }
        &self.video[..(self.size.0 * self.size.1 * 4) as usize]
    }
    fn audio(&self) -> &[f32] {
        &self.audio
    }
    fn reset(&mut self) {
        if let Ok(mut fresh) = Self::load(self.machine.bus.cart.rom_image()) {
            let _ = fresh.set_battery(self.machine.bus.cart.save());
            *self = fresh;
        }
    }
    fn snapshot(&self) -> Result<Vec<u8>, String> {
        Err("N64 save states are unavailable.".into())
    }
    fn restore(&mut self, _: &[u8]) -> Result<(), String> {
        Err("N64 save states are unavailable.".into())
    }
    fn battery(&mut self) -> &[u8] {
        self.machine.bus.cart.save()
    }
    fn set_battery(&mut self, src: &[u8]) -> Result<(), String> {
        match self.machine.bus.cart.save_device_mut() {
            rustyn64_core::cart::save::SaveDevice::Eeprom(dst) if dst.len() == src.len() => {
                dst.copy_from_slice(src);
                Ok(())
            }
            _ => Err("Incompatible N64 cartridge save.".into()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn byte_orders_and_bad_headers() {
        let mut rom = vec![0; 4096];
        rom[..4].copy_from_slice(&[0x80, 0x37, 0x12, 0x40]);
        rom[65] = 97;
        for width in [1, 2, 4] {
            let mut v = rom.clone();
            for chunk in v.chunks_exact_mut(width) {
                chunk.reverse()
            }
            let core = Nintendo64::load(&v).unwrap();
            assert_eq!(core.machine.bus.cart.rom_image(), rom);
            assert_eq!(core.machine.bus.rsp.dmem[65], 97);
        }
        assert!(validate(&rom[..400]).is_err());
        assert!(validate(&[0; 4096]).is_err());
    }
    #[test]
    fn eeprom_survives_reset() {
        let mut rom = vec![0; 4096];
        rom[..4].copy_from_slice(&[0x80, 0x37, 0x12, 0x40]);
        rom[59..63].copy_from_slice(b"NGEE");
        let mut core = Nintendo64::load(&rom).unwrap();
        assert!(core.set_battery(&[1; 511]).is_err());
        core.set_battery(&[42; 512]).unwrap();
        core.reset();
        assert_eq!(core.battery(), &[42; 512]);
    }
    #[test]
    fn port_layout() {
        assert_eq!(
            port(Input(1 | 4 | 8 | 32 | 512 | 4096), [-80, 80]),
            0xb422b050
        );
        assert_eq!(port(Input(0x3fff), [0; 2]), 0xf03f0000);
    }
}
