// One synchronous call per animation frame. Keep the module local so a saved
// copy also runs via file://, where fetching a sibling .wasm file can fail.
function createSimulator(code) {
  const increment = 0x6D2B79F5;
  let needles;

  function record(theta, x, hit, sideRand, cxRand) {
    needles.push({ theta, x, intersect: Boolean(hit), sideRand, cxRand });
  }

  function load() {
    if (!code) return null;
    try {
      const bytes = Uint8Array.fromBase64?.(code) ?? Uint8Array.from(atob(code), c => c.charCodeAt(0));
      const module = new WebAssembly.Module(bytes);
      const instance = new WebAssembly.Instance(module, {
        env: { sine: Math.sin, random: Math.random, needle: record }
      });
      instance.exports.__wasm_call_ctors?.();
      return instance.exports.simulate;
    } catch {
      // Some browsers and content policies disable WebAssembly.
      return null;
    }
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function rand() {
      a = (a + increment) >>> 0;
      let x = a;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  let simulate = load();
  return function batch({ t, l, seed }, start, count, keep) {
    // Each throw advances Mulberry32 four times. Deriving its starting state
    // from the throw index also lets the fallback resume a paused run.
    const initial = seed === null ? 0 : seed + Math.imul(start * 4, increment);
    needles = [];
    if (simulate) {
      try {
        const hits = simulate(t, l, initial, seed !== null, count, keep);
        return { hits, needles };
      } catch {
        simulate = null;
        needles = [];
      }
    }

    const rand = seed === null ? Math.random : mulberry32(initial);
    let hits = 0;
    for (let i = 0; i < count; i++) {
      const theta = rand() * (Math.PI / 2);
      const x = rand() * (t / 2);
      const hit = x <= (l / 2) * Math.sin(theta);
      if (hit) hits++;
      const side = rand(), center = rand();
      if (count - i <= keep) record(theta, x, hit, side, center);
    }
    return { hits, needles };
  };
}

// The first worker message supplies the same module the page uses. All later
// messages contain a single batch, so file URLs and workers need no fetches.
if (typeof WorkerGlobalScope !== 'undefined') {
  globalThis.onmessage = ({ data: code }) => {
    const batch = createSimulator(code);
    globalThis.onmessage = ({ data: { params, start, count, keep } }) => {
      globalThis.postMessage({ count, ...batch(params, start, count, keep) });
    };
  };
}
