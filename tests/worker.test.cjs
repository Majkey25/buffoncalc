const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../dist/worker.js'), 'utf8');
const blood = fs.readFileSync(path.join(__dirname, '../engine/blood.wasm'));

function worker({ wasm = WebAssembly, random = Math.random } = {}) {
  let result;
  const self = { postMessage: value => { result = structuredClone(value); } };
  vm.runInNewContext(source, {
    self, WebAssembly: wasm, Math: { random, sin: Math.sin, imul: Math.imul, PI: Math.PI, min: Math.min }
  });
  self.onmessage({ data: blood });
  return frame => {
    result = undefined;
    self.onmessage({ data: frame });
    return result;
  };
}

test('grouped Blood samples and visible needles match ungrouped TypeScript', () => {
  const simulate = worker(), fallback = worker({ wasm: null });
  for (const seed of [0, -3, 2147483647, -2147483648]) {
    for (const l of [0.0001, 7, 10, 23, Number.MAX_SAFE_INTEGER]) {
      const frame = { t: 10, l, seed, start: 0, end: 5123, chunk: 500, keep: 250 };
      const { samples, needles } = simulate(frame);
      assert.deepEqual(fallback(frame), { samples, needles });
      const original = fallback({ ...frame, keep: frame.end, chunk: frame.end });
      assert.deepEqual(needles, original.needles.slice(-250));
      let start = 0;
      for (const { count, hits } of samples) {
        const group = original.needles.slice(start, start + count);
        assert.equal(hits, group.filter(needle => needle.intersect).length);
        start += count;
      }
      assert.equal(start, frame.end);
    }
  }
});

test('the previous one-million-throw limit has an exact seeded reference', () => {
  const simulate = worker();
  const result = simulate({ seed: 5, t: 10, l: 7, start: 0, end: 1_000_000, chunk: 1_000_000, keep: 1 });
  assert.deepEqual(result, { samples: [{ count: 1_000_000, hits: 445399 }], needles: [{
    theta: 0.07249556190257217, x: 0.6491654610726982, intersect: false,
    sideRand: 0.11569383088499308, cxRand: 0.16260480973869562
  }] });
});

test('a trap retries the affected sample and disables the counter for later frames', () => {
  let calls = 0;
  const trapped = worker({ wasm: {
    Module: WebAssembly.Module,
    Instance: class {
      constructor(module, imports) {
        const { crossings } = new WebAssembly.Instance(module, imports).exports;
        this.exports = { crossings(...args) {
          if (++calls === 2) throw new WebAssembly.RuntimeError('test trap');
          return crossings(...args);
        } };
      }
    }
  } });
  const simulate = worker();
  for (const start of [49_990_000, 49_995_000]) {
    const frame = { seed: -88, t: 7, l: 10, start, end: start + 5000, chunk: 1000, keep: 250 };
    assert.deepEqual(trapped(frame), simulate(frame));
  }
  assert.equal(calls, 2);
});

test('unseeded frames consume all four draws even for hidden needles', () => {
  let draws = 0;
  const stream = [0, 0, .1, .2, 0, .1, .3, .4];
  const simulate = worker({ random: () => stream[draws++ % stream.length] });
  const frame = { seed: null, t: 10, l: 7, start: 0, end: 250_000, chunk: 250_000, keep: 1 };
  assert.deepEqual(simulate(frame), {
    samples: [{ count: 250_000, hits: 125_000 }],
    needles: [{ theta: 0, x: .5, intersect: false, sideRand: .3, cxRand: .4 }]
  });
  assert.deepEqual(simulate({ ...frame, start: frame.end, end: frame.end + 1 }), {
    samples: [{ count: 1, hits: 1 }],
    needles: [{ theta: 0, x: 0, intersect: true, sideRand: .1, cxRand: .2 }]
  });
  assert.equal(draws, 1_000_004);
});
