use quartz_engine::{Engine, Input};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct Console(Engine);

#[wasm_bindgen]
impl Console {
    #[wasm_bindgen(constructor)]
    pub fn new(
        bytes: &[u8],
        hint: Option<String>,
        bios: Option<Vec<u8>>,
    ) -> Result<Console, String> {
        Engine::load_cartridge(
            bytes,
            hint.as_deref().unwrap_or_default(),
            bios.as_deref().unwrap_or_default(),
        )
        .map(Console)
    }
    pub fn system(&self) -> String {
        format!("{:?}", self.0.info().system).to_uppercase()
    }
    pub fn states(&self) -> bool {
        self.0.info().states
    }
    pub fn hz(&self) -> f64 {
        self.0.info().hz
    }
    pub fn rate(&self) -> u32 {
        self.0.info().mono_rate
    }
    pub fn width(&self) -> u32 {
        self.0.info().width
    }
    pub fn height(&self) -> u32 {
        self.0.info().height
    }
    pub fn set_stick(&mut self, x: f32, y: f32, digital: u16) {
        let [x, y] = quartz_input::analog_stick(x, y, Input(digital));
        self.0.set_stick(x, y)
    }
    /// Additional controller ports for local or remote players. Port 1 is
    /// the second controller.
    pub fn set_pad(&mut self, port: u8, buttons: u16, x: f32, y: f32, digital: u16) {
        let stick = quartz_input::analog_stick(x, y, Input(digital));
        self.0.set_pad(port as usize, Input(buttons), stick)
    }
    pub fn step(&mut self, buttons: u16) -> Result<bool, String> {
        self.0.step(Input(buttons))
    }
    pub fn pause(&mut self, paused: bool) {
        self.0.pause(paused)
    }
    pub fn reset(&mut self) {
        self.0.reset()
    }
    pub fn enhanced_video(&mut self, enabled: bool) {
        self.0.enhanced_video(enabled)
    }
    /// The worker copies this borrow before making another call into WASM.
    pub fn packed_video(&self) -> Vec<u32> {
        let Some((data, layout)) = self.0.packed_video() else {
            return Vec::new();
        };
        let mut result = vec![data.as_ptr() as u32, data.len() as u32];
        result.extend(layout);
        result
    }
    pub fn video_ptr(&mut self) -> *const u8 {
        self.0.rgba().as_ptr()
    }
    pub fn audio_ptr(&self) -> *const f32 {
        self.0.audio().as_ptr()
    }
    pub fn audio_len(&self) -> usize {
        self.0.audio().len()
    }
    pub fn save(&self, ms: f64) -> Result<Vec<u8>, String> {
        self.0.save(ms as u64)
    }
    pub fn restore(&mut self, data: &[u8]) -> Result<(), String> {
        self.0.restore(data)
    }
    pub fn battery(&mut self) -> Vec<u8> {
        self.0.battery().to_vec()
    }
    pub fn set_battery(&mut self, data: &[u8]) -> Result<(), String> {
        self.0.set_battery(data)
    }
}
mod controller;
mod library;
mod optical;
