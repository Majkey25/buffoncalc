# Seeded simulation engines

Rust and Blood count crossings for hidden throws. Each throw advances
Mulberry32 by four draws, including the two drawing coordinates.
TypeScript reconstructs the last throw or up to 250 visible needles for
the trail. All three paths use the host's `Math.sin` to agree on borderline
crossings. The pure Blood generator has no browser access. Only the
counter imports `host_sin`.

The worker receives one counter per seeded run. Each frame specifies
absolute throw offsets so a pause, a failed worker or a WebAssembly trap
can resume the same seeded sequence. Without a seed, TypeScript calls
`Math.random` four times per throw. Keeping those calls in JavaScript
avoids four WebAssembly round trips per throw.

The two small compiled assets are checked in to allow offline builds
without installing a second compiler. Rebuild them from this directory
with Rust 1.100.1 (wasm32-unknown-unknown target), Blood 0.0.23, a
wasm32-capable Clang and wasm-ld. CI uses the LLVM tools from Android
NDK 28.2.13676358 and sets `BLOOD_CPU=generic`.

```sh
rustc throws.rs --target wasm32-unknown-unknown --edition=2024 --crate-type=cdylib -C opt-level=3 -C panic=abort -C strip=symbols -o rust.wasm
blood check
blood lint
blood test --engine vm
blood test --engine vm --fuzz 256 -k "a batch"
blood build --emit cdylib --target wasm32 --release -o blood.wasm
```

Run `npm test` from the repository root. Commit each source change with
its corresponding compiled module.

## Measure the worker

After `npm run build`, run `node tests/benchmark.cjs` from the repository root.
It times the built worker in Node.js with the trail enabled and 20 chart
samples per message. It reports startup with one batch separately from
the median of five runs of two million throws. Add `--stress` for one run
of 50 million throws per engine. Neither measurement includes canvas or
chart rendering.

On Windows with Node.js 26.15.1, the two-million-throw medians were
112 ms for Rust, 157 ms for Blood and 358 ms for seeded TypeScript.
All three produced 890,451 crossings. The relative times vary with
the host and load, so the existing Rust default remains available
alongside the explicit Blood and TypeScript options.
