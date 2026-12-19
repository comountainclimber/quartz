//! Sample the interpreter and VI scanout for a local cartridge.
//! Pass a cartridge path or `-` for standard input, optionally followed by a field count.
#[cfg(feature = "fast-exec")]
fn main() -> Result<(), Box<dyn std::error::Error>> {
    use rustyn64_core::{MASTER_HZ, System, audio::Region, boot::hle_boot};
    use std::{io::Read, time::Instant};

    let mut args = std::env::args().skip(1);
    let path = args.next().ok_or("Pass a cartridge path, or - for stdin")?;
    let count = args.next().map_or(Ok(360), |n| n.parse::<u32>())?;
    if !(1..=36_000).contains(&count) {
        return Err("Choose between 1 and 36000 fields".into());
    }
    let reader: Box<dyn Read> = if path == "-" {
        Box::new(std::io::stdin())
    } else {
        Box::new(std::fs::File::open(path)?)
    };
    let mut bytes = Vec::new();
    let limit = 64 * 1024 * 1024;
    reader.take(limit + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > limit || !bytes.len().is_multiple_of(4) {
        return Err("Expected a word-aligned cartridge up to 64 MiB".into());
    }
    let mut machine = System::new(0);
    machine.reset();
    hle_boot(&mut machine, &bytes).map_err(|e| format!("Boot failed: {e:?}"))?;
    let hz = match Region::from_destination_code(machine.bus.cart.rom_image()[0x3e]) {
        Region::Ntsc => 60,
        Region::Pal => 50,
    };
    let mut video = vec![0; 640 * 625 * 4];
    let mut first = None;
    let mut visible = 0;
    let mut costs = Vec::new();
    let start = Instant::now();
    for field in 1..=count {
        let before = Instant::now();
        let _ = machine.run_until_exec(machine.master_ticks() + MASTER_HZ / hz);
        let (w, h) = machine.bus.scanout_scaled(&mut video);
        drop(machine.bus.drain_audio_samples());
        costs.push(before.elapsed());
        let len = usize::try_from(w * h * 4)?;
        if video[..len]
            .as_chunks::<4>()
            .0
            .iter()
            .any(|p| p[..3] != [0, 0, 0])
        {
            first.get_or_insert(field);
            visible += 1;
        }
    }
    let rate = f64::from(count) / start.elapsed().as_secs_f64();
    costs.sort_unstable();
    let p95 = costs[(costs.len() * 95).div_ceil(100) - 1];
    println!(
        "target={hz} fields={count} first_rgb={first:?} visible={visible} fields/s={rate:.2} p95={p95:.2?}"
    );
    Ok(())
}

#[cfg(not(feature = "fast-exec"))]
fn main() {
    eprintln!("Enable the fast-exec feature for this probe.");
}
