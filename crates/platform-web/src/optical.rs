//! In a dedicated worker the host can synchronously read slices of one local Blob.
use super::*;
use sha2::{Digest, Sha256};
use std::io::{self, Read, Seek, SeekFrom};

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(catch,js_namespace=globalThis,js_name=quartzDiscRead)]
    fn read_range(offset: u32, length: u32) -> Result<Vec<u8>, JsValue>;
}
struct LocalDisc {
    pos: u64,
    len: u64,
}
impl Read for LocalDisc {
    fn read(&mut self, dst: &mut [u8]) -> io::Result<usize> {
        let n = dst.len().min(self.len.saturating_sub(self.pos) as usize);
        if n == 0 {
            return Ok(0);
        }
        let data = read_range(self.pos as u32, n as u32)
            .map_err(|_| io::Error::other("Could not read disc."))?;
        if data.len() != n {
            return Err(io::ErrorKind::UnexpectedEof.into());
        }
        dst[..n].copy_from_slice(&data);
        self.pos += n as u64;
        Ok(n)
    }
}
impl Seek for LocalDisc {
    fn seek(&mut self, pos: SeekFrom) -> io::Result<u64> {
        self.pos = match pos {
            SeekFrom::Start(p) => Some(p),
            SeekFrom::Current(n) => self.pos.checked_add_signed(n),
            SeekFrom::End(n) => self.len.checked_add_signed(n),
        }
        .filter(|p| *p <= self.len)
        .ok_or(io::ErrorKind::InvalidInput)?;
        Ok(self.pos)
    }
}
fn reader(size: u32) -> quartz_core_disc::Open {
    std::rc::Rc::new(move || {
        Box::new(LocalDisc {
            len: size.into(),
            pos: 0,
        })
    })
}
#[wasm_bindgen]
impl Console {
    pub fn swap_disc(&mut self, size: u32) -> Result<(), String> {
        self.0.swap_disc(reader(size))
    }
    pub fn take_battery_dirty(&mut self) -> bool {
        self.0.take_battery_dirty()
    }
}

#[wasm_bindgen]
pub fn inspect_disc(size: u32, iso: bool) -> Result<String, String> {
    let open = reader(size);
    let system = quartz_core_disc::identify(open(), iso)?;
    quartz_core_disc::validate(open(), iso, system)?;
    let mut h = Sha256::new();
    let mut disc = open();
    let mut buf = vec![0; 1024 * 1024];
    loop {
        let n = disc.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(format!("{system:?} {:x}", h.finalize()))
}
#[wasm_bindgen]
pub fn open_disc(size: u32, iso: bool, bios: &[u8], id: &str) -> Result<Console, String> {
    if id.len() != 64 || !id.is_ascii() {
        return Err("Invalid disc ID.".into());
    }
    let mut hash = [0; 32];
    for (i, b) in hash.iter_mut().enumerate() {
        *b = u8::from_str_radix(&id[2 * i..2 * i + 2], 16).map_err(|e| e.to_string())?
    }
    Engine::load_disc(reader(size), iso, bios, hash).map(Console)
}
