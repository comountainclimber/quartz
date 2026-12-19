//! Describe the visible packed framebuffer without running the software VI filters.
//! The host borrows only the rows the display can sample. Unusual modes fall
//! back to the core's reference scanout instead of exposing arbitrary memory.
use rustyn64_core::{Bus, vi::*};

pub fn packed(bus: &Bus) -> Option<(&[u8], [u32; 8])> {
    let read = |r| bus.vi.read(r);
    let ctrl = read(VI_CTRL);
    let bpp = match ctrl & 3 {
        2 => 2,
        3 => 4,
        _ => return None,
    };
    let stride = read(VI_WIDTH) & 4095;
    let pal = read(VI_V_TOTAL) & 1023 > VI_PAL_V_TOTAL_THRESHOLD;
    let h = read(VI_H_VIDEO);
    let v = read(VI_V_VIDEO);
    let left = (h >> 16) & 1023;
    let top = (v >> 16) & 1023;
    let start = if pal { 128u32 } else { 108 };
    let skip = start.saturating_sub(left);
    let end = (h & 1023).checked_sub(left + skip)?;
    let room = 640u32.checked_sub(left.saturating_sub(start))?;
    let first = if skip == 0 { 8 } else { 0 };
    let width = (if end > room {
        room
    } else {
        end.checked_sub(7)?
    })
    .checked_sub(first)?;
    let height = (v & 1023).checked_sub(top)? / 2;
    let xs = read(VI_X_SCALE);
    let ys = read(VI_Y_SCALE);
    let dx = xs & 4095;
    let dy = ys & 4095;
    if width == 0 || height == 0 || stride == 0 || stride > 1024 || dx == 0 || dy == 0 {
        return None;
    }
    let x = ((xs >> 16) & 4095) + (first + skip) * dx;
    let y = ((ys >> 16) & 4095) + (if pal { 44u32 } else { 34 }).saturating_sub(top) / 2 * dy;
    let cols = ((x + (width - 1) * dx) >> 10) + 1;
    let rows = ((y + (height - 1) * dy) >> 10) + 1;
    if cols > stride || rows > 625 {
        return None;
    }
    let offset = (read(VI_ORIGIN) & 0x00ff_ffff) as usize;
    let bytes = bus
        .rdram
        .get(offset..offset + (stride * rows * bpp) as usize)?;
    Some((
        bytes,
        [stride, rows, bpp, ctrl, x, y, width * dx, height * dy],
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn crop_clock_and_bounds() {
        let mut m = rustyn64_core::System::new(0);
        assert!(packed(&m.bus).is_none());
        for (r, value) in [
            (VI_CTRL, 2),
            (VI_WIDTH, 320),
            (VI_H_VIDEO, (108 << 16) | 748),
            (VI_V_VIDEO, (34 << 16) | 514),
            (VI_X_SCALE, 512),
            (VI_Y_SCALE, 1024),
        ] {
            m.bus.vi.write(r, value);
        }
        let (bytes, layout) = packed(&m.bus).unwrap();
        assert_eq!(bytes.len(), 320 * 240 * 2);
        assert_eq!(layout, [320, 240, 2, 2, 4096, 0, 625 * 512, 240 * 1024]);
        m.bus.vi.write(VI_ORIGIN, 0x00ff_ff00);
        assert!(packed(&m.bus).is_none());
    }
}
