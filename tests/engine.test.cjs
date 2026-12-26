const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.join(__dirname, '..', 'engine', name), 'utf8');

function engine({ blocked = false, random = Math.random, trap = false } = {}) {
  let calls = 0, loads = 0;
  const context = vm.createContext({
    atob,
    Math: { sin: Math.sin, PI: Math.PI, imul: Math.imul, random },
    WebAssembly: blocked ? undefined : {
      Module: WebAssembly.Module,
      Instance: class {
        constructor(module, imports) {
          loads++;
          const wasm = new WebAssembly.Instance(module, imports).exports;
          this.exports = { ...wasm, simulate_seeded(...args) {
            calls++;
            const result = wasm.simulate_seeded(...args);
            if (trap) throw new WebAssembly.RuntimeError('test trap');
            return result;
          } };
        }
      }
    }
  });
  vm.runInContext(source('wasm.js'), context);
  const run = vm.runInContext(source('simulation.js') + '\ncreateSimulator(buffonWasm)', context);
  return { batch: (...args) => structuredClone(run(...args)), calls: () => calls, loads: () => loads };
}

test('Blood matches the original JS sequence including negative seeds and trail draws', () => {
  const blood = engine(), js = engine({ blocked: true });
  for (const seed of [0, 1, -3, 2147483647, -2147483648]) {
    for (const l of [0.0001, 7, 10, 23, Number.MAX_SAFE_INTEGER]) {
      const params = { t: 10, l, seed };
      const all = js.batch(params, 0, 5123, 5123);
      let start = 0, hits = 0;
      for (const count of [1, 5, 130, 4977, 10]) {
        const batch = blood.batch(params, start, count, 250);
        hits += batch.hits;
        const end = start + count;
        assert.deepEqual(batch.needles, all.needles.slice(Math.max(start, end - 250), end));
        start = end;
      }
      assert.equal(hits, all.hits);
    }
  }
  assert.equal(blood.calls(), 125);
});

test('the previous one-million-throw limit has an exact seeded reference', () => {
  const blood = engine();
  const result = blood.batch({ t: 10, l: 7, seed: 5 }, 0, 1_000_000, 1);
  assert.deepEqual(result, { hits: 445399, needles: [{
    theta: 0.07249556190257217, x: 0.6491654610726982, intersect: false,
    sideRand: 0.11569383088499308, cxRand: 0.16260480973869562
  }] });
  assert.equal(blood.calls(), 1);
});

test('unseeded trials call Math.random four times per throw and include equality', () => {
  const draws = [0, 0, .1, .2, 0, .01, .3, .4];
  const simulator = engine({ random: () => draws.shift() });
  assert.deepEqual(simulator.batch({ t: 10, l: 10, seed: null }, 0, 2, 1), { hits: 1, needles: [{
    theta: 0, x: .05, intersect: false, sideRand: .3, cxRand: .4
  }] });
  assert.equal(draws.length, 0);
  assert.equal(simulator.loads(), 0);
  simulator.batch({ t: 10, l: 10, seed: 0 }, 0, 1, 1);
  assert.equal(simulator.calls(), 1);
});

test('a trap discards partial output and resumes the seeded sequence in JS', () => {
  const trapped = engine({ trap: true }), blood = engine();
  for (const start of [49_500_000, 49_750_000]) {
    const args = [{ t: 7, l: 10, seed: -88 }, start, 250_000, 250];
    assert.deepEqual(trapped.batch(...args), blood.batch(...args));
  }
  assert.equal(trapped.calls(), 1);
  assert.equal(blood.calls(), 2);
});

test('large runs keep the same results across worker and JS batch sizes', () => {
  const context = vm.createContext({ atob, WorkerGlobalScope: class {}, postMessage: reply => replies.push(reply) });
  const replies = [];
  vm.runInContext(source('simulation.js'), context);
  const code = vm.runInContext(source('wasm.js') + '\nbuffonWasm', context);
  context.onmessage({ data: code });
  const params = { t: 10, l: 5, seed: 5 };
  for (let start = 0; start < 2_000_000; start += 250_000) {
    context.onmessage({ data: { params, start, count: 250_000, keep: 1 } });
  }
  assert.equal(replies.length, 8);
  const js = engine({ blocked: true }).batch(params, 0, 2_000_000, 1);
  assert.equal(js.hits, 636019);
  assert.equal(replies.reduce((sum, reply) => sum + reply.hits, 0), js.hits);
  assert.deepEqual(structuredClone(replies.at(-1).needles), js.needles);
});

test('the unseeded worker consumes all four draws even for hidden needles', () => {
  const replies = [];
  const context = vm.createContext({ WorkerGlobalScope: class {}, postMessage: reply => replies.push(reply) });
  vm.runInContext(`
    let draws = 0;
    const stream = [0, 0, .1, .2, 0, .1, .3, .4];
    Math.random = () => stream[draws++ % stream.length];
  `, context);
  vm.runInContext(source('simulation.js'), context);
  context.onmessage({ data: null });
  const params = { t: 10, l: 7, seed: null };
  for (const [start, count] of [[0, 250_000], [250_000, 1]]) {
    context.onmessage({ data: { params, start, count, keep: 1 } });
  }
  assert.equal(vm.runInContext('draws', context), 1_000_004);
  assert.deepEqual(structuredClone(replies), [
    { count: 250_000, hits: 125_000, needles: [{ theta: 0, x: .5, intersect: false, sideRand: .3, cxRand: .4 }] },
    { count: 1, hits: 1, needles: [{ theta: 0, x: 0, intersect: true, sideRand: .1, cxRand: .2 }] }
  ]);
});
