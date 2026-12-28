type Count = (seed: number, count: number, t: number, l: number) => number;
export type Needle = { theta: number; x: number; intersect: boolean; sideRand: number; cxRand: number };
export type Frame = {
  t: number; l: number; seed: number | null;
  start: number; end: number; chunk: number; keep: number;
};

function loadCounter(bytes: Uint8Array<ArrayBuffer>): Count | undefined {
  try {
    const module = new WebAssembly.Module(bytes);
    const imports = { env: { host_sin: Math.sin } };
    const { crossings } = new WebAssembly.Instance(module, imports).exports;
    if (typeof crossings === 'function') return crossings as Count;
  } catch {
    // Browsers that disable WebAssembly can still run the TypeScript simulator.
  }
}

// Each seeded throw owns four positions, including the two drawing coordinates.
const STEP = 0x6d2b79f5;
const advanceSeed = (seed: number, throws: number) =>
  (seed + Math.imul(throws, 4 * STEP)) >>> 0;

function mulberry32(a: number) {
  let x = Math.imul(a ^ (a >>> 15), a | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}

export function createSimulator(bytes?: Uint8Array<ArrayBuffer>) {
  let counter: Count | undefined;
  return function simulate({ t, l, seed, start, end, chunk, keep }: Frame) {
    const samples = [];
    const needles: Needle[] = [];
    const visible = end - keep;
    // Keep every chart sample, but reconstruct only the needles visible at paint time.
    for (let from = start; from < end; from += chunk) {
      const limit = Math.min(end, from + chunk);
      let i = from;
      let hits = 0;
      if (seed !== null && i < visible) {
        if (bytes) {
          counter = loadCounter(bytes);
          bytes = undefined;
        }
        if (counter) {
          const next = Math.min(limit, visible);
          try {
            hits = counter(advanceSeed(seed, i), next - i, t, l);
            i = next;
          } catch {
            // A trap has no side effects. Retry this sample from its original seed.
            counter = undefined;
          }
        }
      }
      for (; i < limit; i++) {
        const base = seed === null ? 0 : advanceSeed(seed, i);
        const theta = (seed === null ? Math.random() : mulberry32(base + STEP)) * (Math.PI / 2);
        const x = (seed === null ? Math.random() : mulberry32(base + 2 * STEP)) * (t / 2);
        const intersect = x <= (l / 2) * Math.sin(theta);
        if (intersect) hits++;
        // Math.random is stateful. Only the seeded generator can skip hidden coordinates.
        if (seed !== null && i < visible) continue;
        const sideRand = seed === null ? Math.random() : mulberry32(base + 3 * STEP);
        const cxRand = seed === null ? Math.random() : mulberry32(base + 4 * STEP);
        if (i >= visible) needles.push({ theta, x, intersect, sideRand, cxRand });
      }
      samples.push({ count: limit - from, hits });
    }
    return { samples, needles };
  };
}

export type FrameResult = ReturnType<ReturnType<typeof createSimulator>>;
