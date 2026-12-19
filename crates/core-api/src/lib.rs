//! Host-independent contracts. Outputs remain valid until the next mutable operation.
#[derive(Clone, Copy, Debug)]
pub enum System {
    Nes,
    Gb,
    Gbc,
    Genesis,
    Sms,
    Gg,
    Snes,
    Gba,
    Pce,
    A26,
    N64,
    PS1,
    DC,
}
#[derive(Clone, Copy, Debug)]
pub enum Pixels {
    Rgba8,
}
#[derive(Clone, Copy, Debug)]
pub struct Info {
    pub system: System,
    pub core: &'static str,
    pub version: &'static str,
    pub width: u32,
    pub height: u32,
    pub pixels: Pixels,
    pub hz: f64,
    pub mono_rate: u32,
    pub battery: bool,
    pub states: bool,
}
/// Low bits: primary, secondary, select, start, up, down, left, right.
#[derive(Default, Copy, Clone)]
/// High bits: C, X, Y, Z, L, R.
pub struct Input(pub u16);
impl Input {
    pub fn sanitized(self) -> u16 {
        let mut x = self.0;
        for pair in [0x30, 0xc0] {
            if x & pair == pair {
                x &= !pair;
            }
        }
        x
    }
}
pub trait Core: std::any::Any {
    fn info(&self) -> Info;
    fn set_stick(&mut self, _x: i8, _y: i8) {}
    /// Held input for an additional controller port. Port 0 is the `step`
    /// input. Cores without that many ports ignore the call.
    fn set_pad(&mut self, _port: usize, _input: Input, _stick: [i8; 2]) {}
    fn step(&mut self, input: Input) -> Result<(), String>;
    /// Optional packed display memory with stride, rows, bytes per pixel,
    /// control register and a fixed-point (10 fractional bits) source window.
    fn packed_video(&self) -> Option<(&[u8], [u32; 8])> {
        None
    }
    fn enhanced_video(&mut self, _enabled: bool) {}
    fn rgba(&mut self) -> &[u8];
    fn audio(&self) -> &[f32];
    fn reset(&mut self);
    fn snapshot(&self) -> Result<Vec<u8>, String>;
    fn restore(&mut self, state: &[u8]) -> Result<(), String>;
    /// The worker can skip transferring a large, unchanged PS1 card.
    fn take_battery_dirty(&mut self) -> bool {
        true
    }
    fn battery(&mut self) -> &[u8];
    fn set_battery(&mut self, data: &[u8]) -> Result<(), String>;
}
#[test]
fn directions() {
    assert_eq!(Input(0xf9).sanitized(), 9);
    assert_eq!(Input(0x59).sanitized(), 0x59);
}
