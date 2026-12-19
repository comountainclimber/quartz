mod error;
mod mappers;

use sha2::{Digest, Sha256};

pub use error::CartridgeError;
use std::io::{Read, Write};
use std::rc::Rc;

use mappers::{Mapper, MapperType, MappingResult};
use save_state::Savable;

#[derive(Debug, PartialEq)]
enum TargetDevice {
    Dmg,
    Color,
}

#[derive(Debug, Clone, Copy, PartialEq, Savable)]
struct CartridgeType {
    mapper_type: MapperType,
    ram: bool,
    battery: bool,
}

impl CartridgeType {
    fn from_byte(byte: u8) -> Option<Self> {
        match byte {
            0 => Some(Self {
                mapper_type: MapperType::NoMapper,
                ram: false,
                battery: false,
            }),
            1 => Some(Self {
                mapper_type: MapperType::Mbc1 { multicart: false },
                ram: false,
                battery: false,
            }),
            2 => Some(Self {
                mapper_type: MapperType::Mbc1 { multicart: false },
                ram: true,
                battery: false,
            }),
            3 => Some(Self {
                mapper_type: MapperType::Mbc1 { multicart: false },
                ram: true,
                battery: true,
            }),
            5 => Some(Self {
                mapper_type: MapperType::Mbc2,
                ram: false,
                battery: false,
            }),
            6 => Some(Self {
                mapper_type: MapperType::Mbc2,
                ram: true,
                battery: true,
            }),
            8 => Some(Self {
                mapper_type: MapperType::NoMapper,
                ram: true,
                battery: false,
            }),
            9 => Some(Self {
                mapper_type: MapperType::NoMapper,
                ram: true,
                battery: true,
            }),
            0xB => Some(Self {
                mapper_type: MapperType::Mmm01,
                ram: false,
                battery: false,
            }),
            0xC => Some(Self {
                mapper_type: MapperType::Mmm01,
                ram: true,
                battery: false,
            }),
            0xD => Some(Self {
                mapper_type: MapperType::Mmm01,
                ram: true,
                battery: true,
            }),
            0xF => Some(Self {
                mapper_type: MapperType::Mbc3 { timer: true },
                ram: false,
                battery: true,
            }),
            0x10 => Some(Self {
                mapper_type: MapperType::Mbc3 { timer: true },
                ram: true,
                battery: true,
            }),
            0x11 => Some(Self {
                mapper_type: MapperType::Mbc3 { timer: false },
                ram: false,
                battery: false,
            }),
            0x12 => Some(Self {
                mapper_type: MapperType::Mbc3 { timer: false },
                ram: true,
                battery: false,
            }),
            0x13 => Some(Self {
                mapper_type: MapperType::Mbc3 { timer: false },
                ram: true,
                battery: true,
            }),
            0x19 => Some(Self {
                mapper_type: MapperType::Mbc5 { rumble: false },
                ram: false,
                battery: false,
            }),
            0x1A => Some(Self {
                mapper_type: MapperType::Mbc5 { rumble: false },
                ram: true,
                battery: false,
            }),
            0x1B => Some(Self {
                mapper_type: MapperType::Mbc5 { rumble: false },
                ram: true,
                battery: true,
            }),
            0x1C => Some(Self {
                mapper_type: MapperType::Mbc5 { rumble: true },
                ram: false,
                battery: false,
            }),
            0x1D => Some(Self {
                mapper_type: MapperType::Mbc5 { rumble: true },
                ram: true,
                battery: false,
            }),
            0x1E => Some(Self {
                mapper_type: MapperType::Mbc5 { rumble: true },
                ram: true,
                battery: true,
            }),
            0x20 => Some(Self {
                mapper_type: MapperType::Mbc6,
                ram: true,
                battery: true,
            }),
            0x22 => Some(Self {
                mapper_type: MapperType::Mbc7,
                ram: true,
                battery: true,
            }),
            _ => None,
        }
    }

    /// Checks if the cartridge is MBC1 multicart and update the `mapper` value
    fn update_mbc1_multicart(&mut self, data: &[u8]) {
        if let MapperType::Mbc1 { ref mut multicart } = self.mapper_type {
            // Must be 8 MegaBits
            if data.len() == 0x100000 {
                for i in 1..=3 {
                    let bank_start = i << 18;

                    if data[(bank_start + 0x104)..=(bank_start + 0x133)] != data[0x104..=0x133]
                        || data[0x104..=0x133].iter().all(|&b| b == 0)
                    {
                        // Not multicart
                        return;
                    }
                }
                // If all checks pass
                *multicart = true;
            }
        }
    }

    fn get_mapper(&self) -> Option<Box<dyn Mapper>> {
        let mapper: Box<dyn Mapper> = match self.mapper_type {
            MapperType::NoMapper => Box::<mappers::NoMapper>::default(),
            MapperType::Mbc1 { multicart } => Box::new(mappers::Mbc1::new(multicart)),
            MapperType::Mbc7 => Box::<mappers::Mbc7>::default(),
            MapperType::Mbc2 => Box::<mappers::Mbc2>::default(),
            MapperType::Mbc3 { timer } => Box::new(mappers::Mbc3::new(timer)),
            MapperType::Mbc5 { rumble } => Box::new(mappers::Mbc5::new(rumble)),
            _ => return None,
        };

        Some(mapper)
    }
}

pub struct Cartridge {
    cartridge_type: CartridgeType,
    target_device: TargetDevice,
    mapper: Box<dyn Mapper>,
    hash: [u8; 32],
    rom: Rc<[u8]>,
    ram: Vec<u8>,
}

impl Cartridge {
    pub fn set_tilt(&mut self, x: u16, y: u16) {
        self.mapper.set_tilt(x,y);
    }
    pub fn from_bytes(data: Rc<[u8]>) -> Result<Self, CartridgeError> {
        if data.len() < 0x8000 {
            return Err(CartridgeError::InvalidRomSize(0x8000));
        }
        let hash: [u8; 32] = Sha256::digest(&data).into();
        let target_device = if data[0x143] & 0x80 != 0 {
            TargetDevice::Color
        } else {
            TargetDevice::Dmg
        };

        let mut cartridge_type =
            CartridgeType::from_byte(data[0x147]).ok_or(CartridgeError::InvalidCartridgeType)?;

        // checks if its mbc1 multicart and update the mapper type
        cartridge_type.update_mbc1_multicart(&data);

        let num_rom_banks = data[0x148];
        if num_rom_banks > 8 {
            return Err(CartridgeError::InvalidRomSizeIndex(data[0x148]));
        }

        let rom_size = 0x8000usize << num_rom_banks;
        if rom_size != data.len() {
            return Err(CartridgeError::InvalidRomSize(rom_size));
        }
        let ram_size = match data[0x149] {
            0 => 0,
            1 => 0x800,
            2 => 0x2000,
            3 => 0x8000,
            4 => 0x20000,
            5 => 0x10000,
            _ => {
                return Err(CartridgeError::InvalidRamSizeIndex(data[0x149]));
            }
        };

        if !cartridge_type.ram && ram_size != 0 {
            return Err(CartridgeError::NotNeededRamPresentError);
        }
        let ram = vec![0; ram_size];
        let mut checksum = 0u8;
        for &i in data[0x134..=0x14c].iter() {
            checksum = checksum.wrapping_sub(i).wrapping_sub(1);
        }

        if checksum != data[0x14d] {
            return Err(CartridgeError::InvalidChecksum {
                got: checksum,
                expected: data[0x14d],
            });
        }

        let mut mapper =
            cartridge_type
                .get_mapper()
                .ok_or(CartridgeError::MapperNotImplemented(
                    cartridge_type.mapper_type,
                ))?;

        mapper.init((rom_size / 0x4000) as u16, ram_size);

        Ok(Self {
            cartridge_type,
            target_device,
            mapper,
            hash,
            rom: data,
            ram,
        })
    }

    /// 0x0000-0x3FFF
    pub fn read_rom0(&self, addr: u16) -> u8 {
        let addr = self.mapper.map_read_rom0(addr);

        self.rom[addr]
    }

    // TODO: implement mapper
    /// 0x4000-0x7FFF
    pub fn read_romx(&self, addr: u16) -> u8 {
        let addr = self.mapper.map_read_romx(addr);

        self.rom[addr]
    }

    /// 0x0000-0x7FFF
    pub fn write_to_bank_controller(&mut self, addr: u16, data: u8) {
        self.mapper.write_bank_controller_register(addr, data);
    }

    /// 0xA000-0xBFFF
    pub fn read_ram(&mut self, addr: u16) -> u8 {
        match self.mapper.map_ram_read(addr) {
            MappingResult::Addr(addr) => self.ram[addr],
            MappingResult::Value(value) => value,
            MappingResult::NotMapped => 0xFF,
        }
    }

    /// 0xA000-0xBFFF
    pub fn write_ram(&mut self, addr: u16, data: u8) {
        match self.mapper.map_ram_write(addr, data) {
            MappingResult::Addr(addr) => self.ram[addr] = data,
            MappingResult::NotMapped | MappingResult::Value(_) => {}
        }
    }

    /// A way to sync bus/emulator to the mapper, main purpose is to sync
    /// MBC3's RTC clock, the number of clocks for one second is 4194304 / 2
    ///
    /// The bus should clock this in 4194304 / 2 clocks per second regardless
    /// of the CPU clock speed (double or normal)
    pub fn clock_mapper(&mut self) {
        self.mapper.clock();
    }

    pub fn is_cartridge_color(&self) -> bool {
        self.target_device == TargetDevice::Color
    }

    pub fn bytes(&self) -> Rc<[u8]> {
        self.rom.clone()
    }

    pub fn battery_size(&self) -> usize {
        if self.cartridge_type.battery {
            self.ram.len() + self.mapper.save_battery_size()
        } else {
            0
        }
    }

    pub fn battery(&self, scratch: &mut Vec<u8>) {
        scratch.clear();
        if self.cartridge_type.battery {
            scratch.extend_from_slice(&self.ram);
            scratch.extend_from_slice(&self.mapper.save_battery());
        }
    }

    pub fn set_battery(&mut self, data: &[u8]) -> bool {
        if data.is_empty() || data.len() != self.battery_size() {
            return false;
        }
        let (ram, extra) = data.split_at(self.ram.len());
        self.ram.copy_from_slice(ram);
        self.mapper.load_battery(extra);
        true
    }
}

impl Savable for Cartridge {
    fn save<W: Write>(&self, mut writer: &mut W) -> save_state::Result<()> {
        self.hash.save(&mut writer)?;
        self.cartridge_type.save(&mut writer)?;
        let data = self.mapper.save_state()?;
        writer.write_all(&data)?;
        writer.write_all(&self.ram)?;

        Ok(())
    }

    fn load<R: Read>(&mut self, mut reader: &mut R) -> save_state::Result<()> {
        // this check should be done at the beginning, here is another check
        let mut hash = [0u8; 32];
        hash.load(&mut reader)?;
        if hash != self.hash {
            return Err(std::io::Error::from(std::io::ErrorKind::InvalidData).into());
        }

        // make a copy here, so we can fill it without changing the original one
        let mut cartridge_type = self.cartridge_type;
        cartridge_type.load(&mut reader)?;
        if self.cartridge_type != cartridge_type {
            return Err(std::io::Error::from(std::io::ErrorKind::InvalidData).into());
        }

        let size = self.mapper.save_state_size()? as usize;
        let mut data = vec![0; size];
        reader.read_exact(&mut data)?;
        self.mapper.load_state(&data)?;
        reader.read_exact(&mut self.ram)?;

        Ok(())
    }
}
