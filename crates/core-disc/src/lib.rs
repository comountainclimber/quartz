//! On-demand optical media. Readers can be opened again for a cold reset.
use orange_core::{
    Dreamcast,
    disc::{ReadSeek, chd as gd},
    maple,
};
use ps1_core::{
    System as Psx,
    disc::{Disc, SectorFormat, SectorSource},
};
use quartz_core_api::{Core, Info, Input, Pixels, System};
use std::io::{BufReader, SeekFrom};

pub type Source = Box<dyn ReadSeek>;
pub type Open = std::rc::Rc<dyn Fn() -> Source>;
enum Machine {
    Ps(Box<Psx>),
    Dc(Box<Dreamcast>),
}
pub struct Optical {
    machine: Machine,
    open: Open,
    bios: Vec<u8>,
    iso: bool,
    video: Vec<u8>,
    size: (u32, u32),
    audio: Vec<f32>,
    stick: [i8; 2],
    pad2: Option<u16>,
}
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
pub fn identify(source: Source, iso: bool) -> Result<System, String> {
    if iso {
        check_iso(source)?;
        return Ok(System::PS1);
    }
    if gd::is_gdrom(source, "disc.chd").map_err(err)? {
        Ok(System::DC)
    } else {
        Ok(System::PS1)
    }
}
struct Iso(Source, u64);
fn check_iso(mut source: Source) -> Result<Iso, String> {
    let len = source.seek(SeekFrom::End(0)).map_err(err)?;
    let mut magic = [0; 5];
    source.seek(SeekFrom::Start(16 * 2048 + 1)).map_err(err)?;
    source.read_exact(&mut magic).map_err(err)?;
    if !len.is_multiple_of(2048) || &magic != b"CD001" || len > 900 * 1024 * 1024 {
        return Err("Expected a single-track PS1 ISO.".into());
    }
    Ok(Iso(source, len))
}
impl SectorSource for Iso {
    fn len(&self) -> u64 {
        self.1
    }
    fn read_at(&mut self, pos: u64, out: &mut [u8]) -> bool {
        self.0.seek(SeekFrom::Start(pos)).is_ok() && self.0.read_exact(out).is_ok()
    }
}
// Keep just the current decoded CHD hunk. PS1 raw CD reads omit the subchannel.
struct Cd {
    reader: chd::Chd<BufReader<Source>>,
    frames: u32,
    data: Vec<u8>,
    scratch: Vec<u8>,
    cached: Option<u32>,
}
impl SectorSource for Cd {
    fn len(&self) -> u64 {
        u64::from(self.frames) * 2352
    }
    fn read_at(&mut self, pos: u64, out: &mut [u8]) -> bool {
        if !pos.is_multiple_of(2352) || pos >= self.len() || out.len() != 2352 {
            return false;
        }
        let frame = (pos / 2352) as u32;
        let per = (self.data.len() / 2448) as u32;
        let h = frame / per;
        if self.cached != Some(h) {
            self.cached = None;
            let Ok(mut chunk) = self.reader.hunk(h) else {
                return false;
            };
            if chunk
                .read_hunk_in(&mut self.scratch, &mut self.data)
                .is_err()
            {
                return false;
            }
            self.cached = Some(h);
        }
        let start = (frame % per) as usize * 2448;
        out.copy_from_slice(&self.data[start..start + 2352]);
        true
    }
}
fn ps_disc(mut source: Source, iso: bool) -> Result<Disc, String> {
    if iso {
        return Disc::single_track(Box::new(check_iso(source)?), SectorFormat::Cooked2048)
            .map_err(err);
    }
    if !gd::within_caps(&mut *source).map_err(err)? {
        return Err("Invalid CHD header".into());
    }
    let mut reader = chd::Chd::open(BufReader::new(source), None).map_err(err)?;
    let len = reader.header().hunk_size() as usize;
    if reader.header().unit_bytes() != 2448 || len == 0 || !len.is_multiple_of(2448) {
        return Err("Expected a CD-ROM CHD.".into());
    }
    use chd::metadata::MetadataTag;
    let mut tracks: Vec<_> = reader
        .metadata_refs()
        .take(100)
        .filter(|r| matches!(&r.metatag().to_be_bytes(), b"CHTR" | b"CHT2"))
        .collect();
    if tracks.len() != 1 {
        return Err(
            "Use a single-track PlayStation CHD. Multi-track audio discs are unsupported.".into(),
        );
    }
    let meta = tracks.remove(0).read(reader.inner()).map_err(err)?;
    let info = String::from_utf8_lossy(&meta.value);
    if !info.contains("TYPE:MODE2_RAW ") && !info.contains("TYPE:MODE1_RAW ") {
        return Err("Use a raw 2352-byte PS1 CHD.".into());
    }
    let frames = info
        .trim_end_matches('\0')
        .split_whitespace()
        .find_map(|v| v.strip_prefix("FRAMES:")?.parse::<u32>().ok())
        .filter(|f| *f > 0 && u64::from(*f) * 2448 <= reader.header().logical_bytes())
        .ok_or("Invalid CD track length.")?;
    Disc::single_track(
        Box::new(Cd {
            reader,
            frames,
            data: vec![0; len],
            scratch: vec![],
            cached: None,
        }),
        SectorFormat::Raw2352,
    )
    .map_err(err)
}
fn buttons(input: Input, bits: [u16; 14]) -> u16 {
    let mask = input.sanitized();
    bits.iter().enumerate().fold(
        0,
        |out, (i, bit)| if mask & (1 << i) != 0 { out | bit } else { out },
    )
}
fn pad(input: Input, stick: [i8; 2]) -> maple::Pad {
    use maple::*;
    let b = input.0;
    let axis = |i: i8| (128 + i as i16 * 127 / 80).clamp(0, 255) as u8;
    Pad {
        connected: true,
        buttons: buttons(
            input,
            [
                BUTTON_A,
                BUTTON_B,
                0,
                BUTTON_START,
                BUTTON_UP,
                BUTTON_DOWN,
                BUTTON_LEFT,
                BUTTON_RIGHT,
                0,
                BUTTON_X,
                BUTTON_Y,
                0,
                0,
                0,
            ],
        ),
        joyx: axis(stick[0]),
        joyy: axis(stick[1].saturating_neg()),
        ltrigger: if b & 2048 != 0 { 255 } else { 0 },
        rtrigger: if b & 256 != 0 { 255 } else { 0 },
    }
}
fn digital(input: Input) -> u16 {
    buttons(
        input,
        [
            0x4000, 0x2000, 1, 8, 16, 64, 128, 32, 512, 0x8000, 0x1000, 256, 1024, 2048,
        ],
    )
}
impl Optical {
    /// Validate the new track first. RS1 simulates the tray event without
    /// resetting CPU, RAM, or the inserted memory card.
    pub fn swap_disc(&mut self, open: Open) -> Result<(), String> {
        let Machine::Ps(ps) = &mut self.machine else {
            return Err("This console cannot change discs.".into());
        };
        let disc = ps_disc(open(), false)?;
        ps.swap_disc_image(disc);
        self.open = open;
        self.iso = false;
        Ok(())
    }

    pub fn load(open: Open, iso: bool, bios: &[u8]) -> Result<Self, String> {
        let machine = match identify(open(), iso)? {
            System::DC => {
                let disc = gd::open_reader(open(), "disc.chd").map_err(err)?;
                let mut dc = Box::new(Dreamcast::with_disc(disc).map_err(err)?);
                orange_sw::set_texturing(true);
                dc.render_hook = Some(Box::new(orange_sw::render_job));
                Machine::Dc(dc)
            }
            _ => {
                if bios.len() != 512 * 1024 {
                    return Err("Provide your own 512 KiB PlayStation BIOS.".into());
                }
                let mut ps = Box::new(Psx::new());
                ps.load_bios(bios).map_err(err)?;
                ps.insert_disc_image(ps_disc(open(), iso)?);
                ps.reset().map_err(err)?;
                ps.insert_formatted_memory_card(0);
                ps.bus.controllers.set_connected(1, true);
                Machine::Ps(ps)
            }
        };
        Ok(Self {
            machine,
            open,
            iso,
            bios: bios.into(),
            audio: vec![],
            size: (320, 240),
            stick: [0; 2],
            pad2: None,
            video: vec![0; 320 * 240 * 4],
        })
    }
}
impl Core for Optical {
    fn info(&self) -> Info {
        let (system, core, version, mono_rate, hz) = match &self.machine {
            Machine::Ps(ps) => (
                System::PS1,
                "RS1",
                "4ff29f9",
                44100,
                if ps.bus.gpu.is_pal() { 50.0 } else { 60.0 },
            ),
            Machine::Dc(_) => (System::DC, "Orange", "8c90b00", 48000, 60.0),
        };
        Info {
            system,
            core,
            version,
            width: self.size.0,
            height: self.size.1,
            pixels: Pixels::Rgba8,
            hz,
            mono_rate,
            battery: matches!(system, System::PS1),
            states: false,
        }
    }
    fn enhanced_video(&mut self, enabled: bool) {
        use ps1_core::gpu::{RenderSettings, TextureFilter};
        if let Machine::Ps(ps) = &mut self.machine {
            ps.set_render_settings(if enabled {
                RenderSettings {
                    scale: 2,
                    true_color: true,
                    pgxp: true,
                    pgxp_textures: true,
                    texture_filter: TextureFilter::Bilinear,
                    ..Default::default()
                }
            } else {
                RenderSettings::default()
            });
        }
    }
    fn step(&mut self, input: Input) -> Result<(), String> {
        self.audio.clear();
        let (w, h, rgba) = match &mut self.machine {
            Machine::Dc(dc) => {
                dc.bus.maple.pads[0] = pad(input, self.stick);
                dc.run_field();
                let f = dc.bus.pvr.scan_out(&dc.bus.vram);
                self.audio.extend(
                    dc.bus
                        .aica
                        .out
                        .as_chunks::<2>()
                        .0
                        .iter()
                        .map(|s| (s[0] as f32 + s[1] as f32) / 65536.),
                );
                dc.bus.aica.out.clear();
                (f.width, f.height, f.rgba)
            }
            Machine::Ps(ps) => {
                ps.set_input(0, digital(input), 0, 0, 0, 0);
                if let Some(second) = self.pad2 {
                    ps.set_input(1, digital(Input(second)), 0, 0, 0, 0);
                }
                ps.run_frame().map_err(err)?;
                self.audio.extend(
                    ps.bus
                        .spu
                        .output_buffer
                        .as_chunks::<2>()
                        .0
                        .iter()
                        .map(|s| (s[0] + s[1]) * 0.5),
                );
                ps.bus.spu.output_buffer.clear();
                ps.scaled_framebuffer()
            }
        };
        if w > 0 && h > 0 && w <= 2048 && h <= 1024 && rgba.len() == w * h * 4 {
            self.size = (w as u32, h as u32);
            self.video = rgba
        } else {
            self.video.fill(0)
        }
        Ok(())
    }
    fn set_stick(&mut self, x: i8, y: i8) {
        self.stick = [x, y]
    }
    fn set_pad(&mut self, port: usize, input: Input, _stick: [i8; 2]) {
        if port == 1 && matches!(self.machine, Machine::Ps(_)) {
            self.pad2 = Some(input.0);
        }
    }
    fn reset(&mut self) {
        if let Ok(mut fresh) = Self::load(self.open.clone(), self.iso, &self.bios) {
            if let (Machine::Ps(ps), Machine::Ps(next)) = (&self.machine, &mut fresh.machine) {
                if let Some(card) = ps.memory_card_data(0) {
                    if next.insert_memory_card(0, card).is_err() {
                        return;
                    }
                }
            }
            *self = fresh;
        }
    }
    fn rgba(&mut self) -> &[u8] {
        &self.video
    }
    fn audio(&self) -> &[f32] {
        &self.audio
    }
    fn take_battery_dirty(&mut self) -> bool {
        if let Machine::Ps(ps) = &mut self.machine {
            if ps.memory_card_dirty(0) {
                ps.clear_memory_card_dirty(0);
                return true;
            }
        }
        false
    }
    fn battery(&mut self) -> &[u8] {
        match &self.machine {
            Machine::Ps(ps) => ps.bus.controllers.memory_card(0).map_or(&[], |c| c.data()),
            Machine::Dc(_) => &[],
        }
    }
    fn set_battery(&mut self, data: &[u8]) -> Result<(), String> {
        let Machine::Ps(ps) = &mut self.machine else {
            return Err("Memory cards unavailable.".into());
        };
        if data.len() != 128 * 1024 {
            return Err("Expected a 128 KiB PlayStation memory card.".into());
        }
        ps.insert_memory_card(0, data.to_vec()).map_err(err)
    }
    fn snapshot(&self) -> Result<Vec<u8>, String> {
        Err("Disc states unavailable.".into())
    }
    fn restore(&mut self, _: &[u8]) -> Result<(), String> {
        Err("Disc states unavailable.".into())
    }
}
pub fn validate(source: Source, iso: bool, system: System) -> Result<(), String> {
    match system {
        System::DC => {
            gd::open_reader(source, "disc.chd").map_err(err)?;
        }
        System::PS1 => {
            ps_disc(source, iso)?;
        }
        _ => return Err("Expected optical media.".into()),
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn controls() {
        assert_eq!(digital(Input(1 | 2 | 4 | 8 | 32 | 64 | 512)), 0xe0c9);
        assert_eq!(digital(Input(0x3fff)), 0xff09);
        let p = pad(Input(1 | 8 | 512 | 256), [80, 80]);
        assert_eq!(
            (p.buttons, p.joyx, p.joyy, p.rtrigger, p.ltrigger),
            (0x40c, 255, 1, 255, 0)
        );
    }
    #[test]
    fn invalid_disc() {
        let open: Open = std::rc::Rc::new(|| Box::new(std::io::Cursor::new(vec![0; 4096])));
        for iso in [false, true] {
            assert!(identify(open(), iso).is_err())
        }
    }
}

#[cfg(test)]
mod sectors {
    use super::*;
    #[test]
    fn chd_preserves_raw_sectors_across_hunks() {
        // Original uncompressed CHD v5 with four CD frames and subcode.
        const HUNK: usize = 2448 * 2;
        let mut image = vec![0u8; 3 * HUNK];
        image[..8].copy_from_slice(b"MComprHD");
        let metadata=b"TRACK:1 TYPE:MODE2_RAW SUBTYPE:NONE FRAMES:4 PREGAP:0 PGTYPE:MODE1 PGSUB:NONE POSTGAP:0\0";
        for (pos, word) in [
            (8, 124u32),
            (12, 5),
            (36, 4 * 2448),
            (44, 124),
            (52, 132),
            (56, HUNK as u32),
            (60, 2448),
            (124, 1),
            (128, 2),
            (136, metadata.len() as u32),
        ] {
            image[pos..pos + 4].copy_from_slice(&word.to_be_bytes());
        }
        image[132..136].copy_from_slice(b"CHT2");
        image[148..148 + metadata.len()].copy_from_slice(metadata);
        for (i, frame) in image[HUNK..]
            .as_chunks_mut::<2448>()
            .0
            .iter_mut()
            .enumerate()
        {
            frame[..2352].fill(i as u8 + 1);
            frame[2352..].fill(0xee);
        }
        let mut disc = ps_disc(Box::new(std::io::Cursor::new(image)), false).unwrap();
        let mut out = [0; 2352];
        for lba in [0, 1, 3, 2, 0] {
            assert!(disc.read_raw_sector(lba, &mut out));
            assert_eq!(out, [lba as u8 + 1; 2352]);
        }
        assert!(!disc.read_raw_sector(4, &mut out));
    }
}
