# Seeded simulation engines

Each module counts crossings for a batch. It consumes four Mulberry32
values per throw, including the two drawing coordinates. The browser
draws the last throw in TypeScript. With the trail enabled, the browser
keeps all drawing coordinates and uses the TypeScript path throughout.
Rust imports the browser's Math.sin. The experimental Blood variant
uses its own sine implementation, so borderline floating-point decisions
can differ across engines.

The two small compiled assets are checked in to allow offline builds
without installing a second compiler. Rebuild them from this directory
with Rust 1.100.1 (wasm32-unknown-unknown target), Blood 0.0.23, a
wasm32-capable Clang and wasm-ld.

```sh
rustc throws.rs --target wasm32-unknown-unknown --edition=2024 --crate-type=cdylib -C opt-level=3 -C panic=abort -C strip=symbols -o rust.wasm
blood build --emit cdylib --target wasm32 --release -o blood.wasm
```

Run `npm test` from the repository root. Commit each source change with
its corresponding compiled module.
