//! Mizu 1.3.0 with Quartz's in-memory host interface. See ../QUARTZ.md.
mod apu;
pub mod cartridge;
pub mod cpu;
mod joypad;
pub mod memory;
mod ppu;
mod serial;
mod timer;

pub use apu::AudioBuffers;
pub use joypad::JoypadButton;
use save_state::Savable;
pub use serial::SerialDevice;

#[derive(Debug, Default, Clone, Copy, Savable)]
pub struct GameBoyConfig {
    pub is_dmg: bool,
}

impl GameBoyConfig {
    pub fn boot_rom_len(&self) -> usize {
        if self.is_dmg {
            0x100
        } else {
            0x900
        }
    }
}

#[derive(Savable)]
pub struct Machine {
    pub cpu: cpu::Cpu,
    pub bus: memory::Bus,
    pub clocks: u32,
}

impl Machine {
    pub fn new(rom: std::rc::Rc<[u8]>) -> Result<Self, cartridge::CartridgeError> {
        let cart = cartridge::Cartridge::from_bytes(rom)?;
        let color = cart.is_cartridge_color();
        let config = GameBoyConfig { is_dmg: !color };
        Ok(Self {
            cpu: cpu::Cpu::new_without_boot_rom(config, color),
            bus: memory::Bus::new_without_boot_rom(cart, config),
            clocks: 0,
        })
    }

    pub fn encode(&self) -> save_state::Result<Vec<u8>> {
        save_state::save_object(self)
    }

    pub fn decode(&mut self, data: &[u8]) -> save_state::Result<()> {
        save_state::load_object(self, data)
    }
}
