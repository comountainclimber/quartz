//! Reusable, synchronous, in-memory jgenesis presentation and persistence adapters.
use bincode::{Decode, Encode};
use jgenesis_common::frontend::{
    AudioOutput, Color, ConstantInputPoller, EmulatorTrait, FrameSize, RenderFrameOptions,
    Renderer, SaveWriter, TickEffect,
};

pub const RATE: u32 = 48_000;
const STATE_LIMIT: usize = 8 * 1024 * 1024;

#[derive(Default)]
pub struct Storage {
    pub data: Vec<u8>,
    pub rtc: Vec<u8>,
}
impl SaveWriter for Storage {
    type Err = String;
    fn load_bytes(&mut self, ext: &str) -> Result<Vec<u8>, String> {
        if ext != "sav" || self.data.is_empty() {
            return Err("No battery save".into());
        }
        Ok(self.data.clone())
    }
    fn persist_bytes(&mut self, ext: &str, data: &[u8]) -> Result<(), String> {
        if ext != "sav" {
            return Err(format!("Unexpected save type {ext}"));
        }
        self.data.clear();
        self.data.extend_from_slice(data);
        Ok(())
    }
    fn load_serialized<D: Decode<()>>(&mut self, ext: &str) -> Result<D, String> {
        if ext != "rtc" {
            return Err("Unsupported auxiliary save".into());
        }
        decode(&self.rtc)
    }
    fn persist_serialized<E: Encode>(&mut self, ext: &str, value: E) -> Result<(), String> {
        if ext != "rtc" {
            return Err("Unsupported auxiliary save".into());
        }
        self.rtc = encode(value)?;
        Ok(())
    }
}

pub fn encode<E: Encode>(value: E) -> Result<Vec<u8>, String> {
    bincode::encode_to_vec(value, bincode::config::standard()).map_err(|e| e.to_string())
}
pub fn decode<D: Decode<()>>(data: &[u8]) -> Result<D, String> {
    if data.len() > STATE_LIMIT {
        return Err("Oversize save state".into());
    }
    let (value, n) = bincode::decode_from_slice(
        data,
        bincode::config::standard().with_limit::<STATE_LIMIT>(),
    )
    .map_err(|e| e.to_string())?;
    if n != data.len() {
        return Err("Unexpected trailing bytes".into());
    }
    Ok(value)
}

#[derive(Default)]
pub struct Host {
    pub rgba: Vec<u8>,
    pub width: u32,
    pub height: u32,
    pub hz: f64,
    pub samples: Vec<f32>,
    pub storage: Storage,
}

struct Screen<'a> {
    rgba: &'a mut Vec<u8>,
    width: &'a mut u32,
    height: &'a mut u32,
    hz: &'a mut f64,
}
impl Renderer for Screen<'_> {
    type Err = String;
    fn render_frame(
        &mut self,
        colors: &[Color],
        size: FrameSize,
        hz: f64,
        _options: RenderFrameOptions,
    ) -> Result<(), String> {
        if !(1..=2048).contains(&size.width)
            || !(1..=1024).contains(&size.height)
            || colors.len() < size.len() as usize
            || !hz.is_finite()
            || hz <= 0.0
        {
            return Err("Invalid display mode".into());
        }
        *self.width = size.width;
        *self.height = size.height;
        *self.hz = hz;
        self.rgba.clear();
        self.rgba
            .extend_from_slice(bytemuck::cast_slice(&colors[..size.len() as usize]));
        Ok(())
    }
}
struct Audio<'a>(&'a mut Vec<f32>);
impl AudioOutput for Audio<'_> {
    type Err = String;
    fn push_sample(&mut self, left: f64, right: f64) -> Result<(), String> {
        self.0.push(((left + right) * 0.5).clamp(-1.0, 1.0) as f32);
        Ok(())
    }
}
impl Host {
    fn parts(&mut self) -> (Screen<'_>, Audio<'_>, &mut Storage) {
        self.samples.clear();
        (
            Screen {
                rgba: &mut self.rgba,
                width: &mut self.width,
                height: &mut self.height,
                hz: &mut self.hz,
            },
            Audio(&mut self.samples),
            &mut self.storage,
        )
    }
    pub fn frame<E: EmulatorTrait>(
        &mut self,
        emu: &mut E,
        inputs: &E::Inputs,
    ) -> Result<(), String> {
        let (mut screen, mut audio, storage) = self.parts();
        let mut pad = ConstantInputPoller(inputs);
        for _ in 0..1_000_000 {
            if emu
                .tick(&mut screen, &mut audio, &mut pad, storage)
                .map_err(|e| e.to_string())?
                == TickEffect::FrameRendered
            {
                return Ok(());
            }
        }
        Err("No video frame in one million core ticks.".into())
    }
    pub fn render<E: EmulatorTrait>(&mut self, emu: &mut E) -> Result<(), String> {
        emu.force_render(&mut self.parts().0)
    }
}
