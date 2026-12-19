use quartz_engine::Input;
use quartz_input::{Command, Controller, DEFAULT, Frame, Sample};
use wasm_bindgen::prelude::*;

/// Allocation-free snapshot for the live controller. Low 16 bits are the
/// console buttons. The upper bytes are signed stick X and Y in game units.
#[wasm_bindgen]
pub fn controller_state(buttons: u16, x: f32, y: f32, digital: u16) -> u32 {
    let [x, y] = quartz_input::analog_stick(x, y, Input(digital));
    u32::from(Input(buttons).sanitized()) | (u32::from(x as u8) << 16) | (u32::from(y as u8) << 24)
}

#[wasm_bindgen]
pub fn default_pad(analog: bool) -> Vec<u8> {
    if analog {
        quartz_input::N64_DEFAULT
    } else {
        DEFAULT
    }
    .to_vec()
}

#[wasm_bindgen]
#[derive(Default)]
pub struct GamepadInput {
    pad: Controller,
    frame: Frame,
}

#[wasm_bindgen]
impl GamepadInput {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self::default()
    }

    pub fn configure(&mut self, keys: &[u8], mask: u16, analog: bool) -> bool {
        self.pad.analog = analog;
        self.pad.configure(keys, mask)
    }

    pub fn consume_held(&mut self) {
        self.pad.consume_held()
    }

    pub fn poll(&mut self, buttons: u32, lx: f32, ly: f32, rx: f32, ry: f32, ms: f64) -> u16 {
        self.frame = self.pad.update(
            Sample {
                buttons,
                left: [lx, ly],
                right: [rx, ry],
            },
            ms,
        );
        self.frame.input.0
    }

    pub fn capture(&self) -> Option<u8> {
        self.frame.capture
    }

    pub fn command(&self) -> Option<String> {
        Some(
            match self.frame.command? {
                Command::Confirm => "confirm",
                Command::Back => "back",
                Command::Favorite => "favorite",
                Command::Previous => "previous",
                Command::Next => "next",
                Command::Menu => "menu",
                Command::Up => "up",
                Command::Down => "down",
                Command::Left => "left",
                Command::Right => "right",
            }
            .into(),
        )
    }
}
