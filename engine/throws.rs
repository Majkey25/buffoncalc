#![no_std]

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

// Share the browser's sine implementation to preserve borderline crossings.
#[link(wasm_import_module = "env")]
unsafe extern "C" {
    fn host_sin(theta: f64) -> f64;
}

fn uniform(a: u32) -> f64 {
    let x = (a ^ (a >> 15)).wrapping_mul(a | 1);
    let x = x ^ x.wrapping_add((x ^ (x >> 7)).wrapping_mul(x | 61));
    (x ^ (x >> 14)) as f64 / 4294967296.0
}

#[unsafe(no_mangle)]
pub extern "C" fn crossings(mut seed: u32, count: u32, t: f64, l: f64) -> u32 {
    const STEP: u32 = 0x6d2b79f5;
    let mut hits = 0;
    for _ in 0..count {
        let theta = uniform(seed.wrapping_add(STEP)) * core::f64::consts::FRAC_PI_2;
        let x = uniform(seed.wrapping_add(STEP.wrapping_mul(2))) * (t / 2.0);
        // SAFETY: the module imports only Math.sin, a pure f64 -> f64 function.
        if x <= (l / 2.0) * unsafe { host_sin(theta) } {
            hits += 1;
        }
        // The visualizer consumes two more draws for the side and horizontal offset.
        seed = seed.wrapping_add(STEP.wrapping_mul(4));
    }
    hits
}
