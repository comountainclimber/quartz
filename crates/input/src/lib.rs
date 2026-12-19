//! Single-player controller state. Hosts provide standard-layout digital buttons,
//! two signed sticks and a monotonic clock. No browser or emulation lifecycle here.
use quartz_core_api::Input;

/// Physical buttons by Quartz input bit: A, B, Select, Start, directions, C/X/Y/Z, L/R.
pub const DEFAULT: [u8; 14] = [0, 1, 8, 9, 12, 13, 14, 15, 7, 2, 3, 6, 4, 5];
pub const N64_DEFAULT: [u8; 14] = [0, 1, 6, 9, 12, 13, 14, 15, 7, 2, 3, 8, 4, 5];
const GUIDE: u32 = 1 << 16;
const STICK_CLICKS: u32 = (1 << 10) | (1 << 11);

#[derive(Default, Clone, Copy)]
pub struct Sample {
    pub buttons: u32,
    pub left: [f32; 2],
    pub right: [f32; 2],
}

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Command {
    Confirm,
    Back,
    Favorite,
    Previous,
    Next,
    Up,
    Down,
    Left,
    Right,
    Menu,
}

#[derive(Default)]
pub struct Frame {
    pub input: Input,
    pub command: Option<Command>,
    /// First newly pressed physical button, independent of console bindings.
    pub capture: Option<u8>,
}

pub struct Controller {
    mapping: [u8; 14],
    enabled: u16,
    previous: u32,
    sticks: [u16; 2],
    direction: Option<Command>,
    repeat_at: f64,
    suppress: u32,
    pub analog: bool,
}

impl Default for Controller {
    fn default() -> Self {
        Self {
            mapping: DEFAULT,
            enabled: 0x3fff,
            previous: 0,
            sticks: [0; 2],
            direction: None,
            repeat_at: 0.,
            suppress: 0,
            analog: false,
        }
    }
}

// A separate release threshold keeps a stick at the boundary from chattering.
fn stick([x, y]: [f32; 2], prior: u16) -> u16 {
    let mut out = 0;
    for (value, bit) in [(-y, 16), (y, 32), (-x, 64), (x, 128)] {
        let threshold = if prior & bit == 0 { 0.45 } else { 0.30 };
        if value.is_finite() && value > threshold {
            out |= bit
        }
    }
    out
}

fn menu(buttons: u32) -> bool {
    buttons & GUIDE != 0 || buttons & STICK_CLICKS == STICK_CLICKS
}

/// Normalize an N64 stick to signed controller units, with keyboard/touch
/// direction overrides and positive Y pointing up.
pub fn analog_stick(x: f32, y: f32, keys: Input) -> [i8; 2] {
    let bits = keys.sanitized();
    let axis = |v: f32, neg: u16, pos: u16| {
        if bits & neg != 0 {
            -80
        } else if bits & pos != 0 {
            80
        } else if !v.is_finite() || v.abs() <= 0.16 {
            0
        } else {
            ((v.abs().min(1.) - 0.16) * v.signum() * (80. / 0.84)).round() as i8
        }
    };
    [axis(x, 64, 128), axis(-y, 32, 16)]
}

impl Controller {
    /// A profile is replaced atomically. Inactive console bits cannot steal bindings.
    pub fn configure(&mut self, mapping: &[u8], enabled: u16) -> bool {
        let Ok(order) = <[u8; 14]>::try_from(mapping) else {
            return false;
        };
        let mut taken = 0_u16;
        for (i, &key) in order.iter().enumerate() {
            if enabled & (1 << i) == 0 {
                continue;
            }
            if key >= 16 || taken & (1 << key) != 0 {
                return false;
            }
            taken |= 1 << key;
        }
        self.mapping = order;
        self.enabled = enabled;
        true
    }

    /// Do not carry the button used to launch or resume into the first game frame.
    pub fn consume_held(&mut self) {
        self.suppress |= self.previous;
    }

    pub fn update(&mut self, sample: Sample, now_ms: f64) -> Frame {
        let raw = sample.buttons;
        let pressed = raw & !self.previous;
        let toggle = menu(raw) && !menu(self.previous);
        self.previous = raw;
        self.suppress &= raw;
        if menu(raw) {
            self.suppress |= raw & STICK_CLICKS;
        }
        let buttons = raw & !self.suppress;
        self.sticks = [
            stick(sample.left, self.sticks[0]),
            stick(sample.right, self.sticks[1]),
        ];
        let mut bits = if self.analog {
            // The right stick mirrors C-up, down, left, right. The physical D-pad
            // remains independent of the left analog stick on this console.
            let d = self.sticks[1];
            ((d & 48) << 6) | ((d & 64) << 3) | ((d & 128) << 1)
        } else {
            self.sticks[0]
        };
        for (i, &key) in self.mapping.iter().enumerate() {
            if self.enabled & (1 << i) != 0 && buttons & (1 << key) != 0 {
                bits |= 1 << i
            }
        }
        let input = Input(Input(bits & self.enabled).sanitized());

        // UI directions always follow the physical D-pad or either stick, even
        // when the game uses a custom profile. Only directions auto-repeat.
        let nav = Input((buttons >> 8) as u16 & 0xf0 | self.sticks[0] | self.sticks[1]).sanitized();
        let direction = [
            (16, Command::Up),
            (32, Command::Down),
            (64, Command::Left),
            (128, Command::Right),
        ]
        .into_iter()
        .find_map(|(bit, cmd)| (nav & bit != 0).then_some(cmd));
        let changed = direction != self.direction;
        self.direction = direction;
        let movement = if changed || now_ms >= self.repeat_at {
            self.repeat_at = now_ms + if changed { 380. } else { 135. };
            direction
        } else {
            None
        };
        let command = if toggle {
            Some(Command::Menu)
        } else if menu(raw) {
            None
        } else {
            [
                (0, Command::Confirm),
                (1, Command::Back),
                (2, Command::Favorite),
                (4, Command::Previous),
                (5, Command::Next),
            ]
            .into_iter()
            .find_map(|(key, cmd)| (pressed & (1 << key) != 0).then_some(cmd))
            .or(movement)
        };
        let capture = (!menu(raw) && pressed & 0xffff != 0).then(|| pressed.trailing_zeros() as u8);
        Frame {
            input,
            command,
            capture,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn pad(buttons: u32) -> Sample {
        Sample {
            buttons,
            ..Sample::default()
        }
    }

    #[test]
    fn every_default_and_console_mask() {
        let mut c = Controller::default();
        for (i, key) in DEFAULT.into_iter().enumerate() {
            assert_eq!(c.update(pad(1 << key), 0.).input.0, 1 << i);
        }
        assert!(c.configure(&DEFAULT, 0xff));
        assert_eq!(
            c.update(pad(1 | 1 << 6 | 1 << 7 | 1 << 15), 1.).input.0,
            129
        );
        assert_eq!(c.update(pad(3 << 14), 2.).input.0, 0);
    }
    #[test]
    fn analog_and_repeat() {
        let mut c = Controller::default();
        let left = |x| Sample {
            left: [x, 0.],
            ..pad(0)
        };
        assert_eq!(c.update(left(0.39), 1.).input.0, 0);
        assert_eq!(c.update(left(0.6), 2.).command, Some(Command::Right));
        assert_eq!(c.update(left(0.35), 3.).input.0, 128);
        assert_eq!(c.update(left(0.5), 380.).command, None);
        assert_eq!(c.update(left(0.5), 382.).command, Some(Command::Right));
        assert_eq!(c.update(left(0.2), 400.).input.0, 0);
        let f = c.update(
            Sample {
                right: [0., -1.],
                ..left(f32::NAN)
            },
            410.,
        );
        assert_eq!((f.command, f.input.0), (Some(Command::Up), 0));
        assert_eq!(
            c.update(
                Sample {
                    left: [-1., 1.],
                    ..pad(1)
                },
                420.
            )
            .input
            .0,
            97
        );
    }
    #[test]
    fn remapping_preserves_navigation_and_rejects_bad_profiles() {
        let mut c = Controller::default();
        let mut map = DEFAULT;
        map[0] = 3;
        assert!(c.configure(&map, 255));
        map[1] = 3;
        assert!(!c.configure(&map, 255));
        map[1] = 255;
        assert!(!c.configure(&map, 255));
        assert!(!c.configure(&[], 255));
        assert_eq!(c.update(pad(8), 0.).input.0, 1);
        let f = c.update(pad(9), 1.);
        assert_eq!((f.command, f.capture), (Some(Command::Confirm), Some(0)));
        c.consume_held();
        assert_eq!(c.update(pad(9), 2.).input.0, 0);
        c.update(pad(0), 3.);
        assert_eq!(c.update(pad(8), 4.).input.0, 1);
    }
    #[test]
    fn analog_and_c_buttons() {
        let mut c = Controller {
            analog: true,
            ..Controller::default()
        };
        assert!(c.configure(&N64_DEFAULT, 0x3fff));
        let f = c.update(
            Sample {
                left: [-1., 0.5],
                right: [1., -0.8],
                ..pad(1 << 6)
            },
            0.,
        );
        assert_eq!(f.input.0, 4 | 256 | 1024);
        assert_eq!(analog_stick(0.15, -1., Input(0)), [0, 80]);
        assert_eq!(analog_stick(-0.58, 0.3, Input(32)), [-40, -80]);
    }
    #[test]
    fn menu_is_edge_triggered() {
        let mut c = Controller::default();
        for keys in [GUIDE, STICK_CLICKS] {
            let f = c.update(pad(keys), 0.);
            assert_eq!((f.command, f.capture), (Some(Command::Menu), None));
            assert_eq!(c.update(pad(keys), 700.).command, None);
            c.update(pad(0), 800.);
        }
    }
}
