// Run from the checkout being measured. Only load a checkout you trust.
const { readFileSync } = require('node:fs');
const { runInThisContext } = require('node:vm');

// Use the same V8 realm for the engine and Math so calls do not cross a VM boundary.
const source = name => readFileSync(`engine/${name}.js`, 'utf8');
const engines = runInThisContext(`(() => {
  ${source('wasm')}
  ${source('simulation')}
  return [createSimulator(buffonWasm), createSimulator(null)];
})()`);

function measure(batch, params, count, keep) {
  let hits = 0;
  const start = performance.now();
  for (let offset = 0; offset < 250_000; offset += count) {
    hits += batch(params, offset, count, keep).hits;
  }
  return { hits, ms: performance.now() - start };
}

console.log(process.version, 'Median ms for 250,000 throws. Excludes worker messages, startup and charts.');
for (const seed of [null, 5]) {
  const params = { t: 10, l: 7, seed };
  for (const [count, keep] of [[250, 1], [5000, 1], [250000, 1], [250000, 250]]) {
    const timings = engines.map(() => []);
    for (let round = 0; round < 12; round++) {
      let expected;
      for (let step = 0; step < engines.length; step++) {
        const index = (round + step) % engines.length;
        const { hits, ms } = measure(engines[index], params, count, keep);
        if (seed !== null && expected !== undefined && hits !== expected) throw new Error('Different crossing counts');
        expected = hits;
        if (round >= 3) timings[index].push(ms);
      }
    }
    const [selected, js] = timings.map(values => values.sort((a, b) => a - b)[4].toFixed(2));
    console.log({ seed, count, keep, selected, js });
  }
}
