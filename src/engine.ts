import rust from '../engine/rust.wasm';
import blood from '../engine/blood.wasm';

type Count = (seed: number, count: number, t: number, l: number) => number;

export function loadCounter(engine: string | null): Count | undefined {
  if (engine === 'ts') return;
  try {
    const bytes = engine === 'blood' ? blood : rust;
    const module = new WebAssembly.Module(bytes);
    const imports = { env: { host_sin: Math.sin } };
    const { crossings } = new WebAssembly.Instance(module, imports).exports;
    if (typeof crossings === 'function') return crossings as Count;
  } catch {
    // Browsers that disable WebAssembly can still run the TypeScript simulator.
  }
}

// Each throw consumes four Mulberry32 draws, including the two drawing coordinates.
export const advanceSeed = (seed: number, throws: number) =>
  (seed + Math.imul(throws, 4 * 0x6d2b79f5)) >>> 0;
