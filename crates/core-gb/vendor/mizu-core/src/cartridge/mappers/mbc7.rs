//! MBC7 register layout and serial protocol from https://gbdev.io/pandocs/MBC7.html
use super::{Mapper, MappingResult};
use save_state::Savable;

#[derive(Savable)]
pub struct Mbc7 {
    banks: u16,
    bank: u8,
    enabled: bool,
    unlocked: bool,
    armed: bool,
    tilt: [u16; 2],
    sample: [u16; 2],
    eeprom: [u8; 256],
    writable: bool,
    pins: u8,
    count: u8,
    command: u16,
    word: u16,
}

impl Default for Mbc7 {
    fn default() -> Self {
        Self {
            banks: 1,
            bank: 1,
            enabled: false,
            unlocked: false,
            armed: false,
            tilt: [0x81d0; 2],
            sample: [0x8000; 2],
            eeprom: [0xff; 256],
            writable: false,
            pins: 1,
            count: 0,
            command: 0,
            word: 0,
        }
    }
}

impl Mbc7 {
    fn serial(&mut self, value: u8) {
        let rising = value & 0x40 != 0 && self.pins & 0x40 == 0;
        self.pins = (value & 0xc2) | (self.pins & 1);
        if value & 0x80 == 0 {
            self.count = 0;
            self.command = 0;
            self.pins |= 1;
            return;
        }
        if !rising {
            return;
        }
        let bit = u16::from((value >> 1) & 1);
        // Wait for the start bit, followed by two opcode and eight address bits.
        if self.count == 0 {
            self.count = bit as u8;
            return;
        }
        if self.count < 11 {
            self.command = (self.command << 1) | bit;
            self.count += 1;
            if self.count < 11 {
                return;
            }
            self.word = 0;
            let i = (self.command as usize & 127) * 2;
            match self.command >> 6 {
                0 => self.writable = false,
                2 if self.writable => self.eeprom.fill(0xff),
                3 => self.writable = true,
                8..=11 => {
                    self.word = u16::from_be_bytes([self.eeprom[i], self.eeprom[i + 1]]);
                    self.pins &= !1;
                }
                12..=15 if self.writable => self.eeprom[i..i + 2].fill(0xff),
                _ => {}
            }
            return;
        }
        if self.count >= 27 {
            self.pins |= 1;
            return;
        }
        self.count += 1;
        if self.command >> 8 == 2 {
            self.pins = (self.pins & !1) | (self.word >> 15) as u8;
            self.word <<= 1;
        } else {
            self.word = (self.word << 1) | bit;
            if self.count == 27 && self.writable {
                let i = (self.command as usize & 127) * 2;
                let data = self.word.to_be_bytes();
                match self.command >> 6 {
                    1 => {
                        for pair in self.eeprom.chunks_exact_mut(2) {
                            pair.copy_from_slice(&data)
                        }
                    }
                    4..=7 => self.eeprom[i..i + 2].copy_from_slice(&data),
                    _ => {}
                }
            }
        }
    }
}
impl Mapper for Mbc7 {
    fn init(&mut self, banks: u16, _: usize) {
        self.banks = banks;
    }
    fn map_read_rom0(&self, addr: u16) -> usize {
        addr as usize
    }
    fn map_read_romx(&self, addr: u16) -> usize {
        usize::from(u16::from(self.bank) % self.banks.max(1)) * 0x4000 + usize::from(addr & 0x3fff)
    }
    fn set_tilt(&mut self, x: u16, y: u16) {
        self.tilt = [x, y];
    }
    fn write_bank_controller_register(&mut self, addr: u16, value: u8) {
        match addr {
            0..=0x1fff => self.enabled = value & 15 == 10,
            0x2000..=0x3fff => self.bank = value & 127,
            0x4000..=0x5fff => self.unlocked = value == 0x40,
            _ => {}
        }
    }
    fn map_ram_read(&mut self, addr: u16) -> MappingResult {
        if !self.enabled || !self.unlocked || addr >= 0xb000 {
            return MappingResult::NotMapped;
        }
        MappingResult::Value(match addr & 0xf0 {
            0x20 => self.sample[0] as u8,
            0x30 => (self.sample[0] >> 8) as u8,
            0x40 => self.sample[1] as u8,
            0x50 => (self.sample[1] >> 8) as u8,
            0x60 => 0,
            0x80 => self.pins,
            _ => 0xff,
        })
    }
    fn map_ram_write(&mut self, addr: u16, value: u8) -> MappingResult {
        if self.enabled && self.unlocked && addr < 0xb000 {
            match (addr & 0xf0, value) {
                (0, 0x55) => {
                    self.sample = [0x8000; 2];
                    self.armed = true;
                }
                (0x10, 0xaa) if self.armed => {
                    self.sample = self.tilt;
                    self.armed = false;
                }
                (0x80, _) => self.serial(value),
                _ => {}
            }
        }
        MappingResult::NotMapped
    }
    fn save_battery_size(&self) -> usize {
        self.eeprom.len()
    }
    fn save_battery(&self) -> Vec<u8> {
        self.eeprom.to_vec()
    }
    fn load_battery(&mut self, data: &[u8]) {
        self.eeprom.copy_from_slice(data)
    }
    save_state_fns!();
}
