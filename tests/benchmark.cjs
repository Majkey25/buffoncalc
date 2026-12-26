// Run after npm run build. Time the shipped worker including messages and the trail.
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { Worker, isMainThread, parentPort } = require('node:worker_threads');

if (isMainThread) {
  benchmark().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  global.self = { postMessage: reply => parentPort.postMessage(reply) };
  require('../dist/worker.js');
  parentPort.on('message', data => self.onmessage({ data }));
}

async function benchmark() {
  const stress = process.argv.includes('--stress');
  const n = stress ? 50_000_000 : 2_000_000;
  const chunk = n / 200;
  console.log(process.version, n, 'throws, 20 samples per frame, 250 visible needles');
  for (const name of ['rust', 'blood', 'ts', 'unseeded']) {
    const seed = name === 'unseeded' ? null : 5;
    const bytes = name === 'rust' || name === 'blood' ? readFileSync('engine/' + name + '.wasm') : undefined;
    const startTime = performance.now();
    const worker = new Worker(__filename);
    async function frame(start, end) {
      worker.postMessage({ seed, t: 10, l: 7, start, end, chunk, keep: 250 });
      const [result] = await once(worker, 'message');
      return result;
    }
    try {
      worker.postMessage(bytes);
      await frame(0, chunk);
      const setup = performance.now() - startTime;
      const times = [];
      for (let i = 0; i < (stress ? 1 : 5); i++) {
        let hits = 0;
        const start = performance.now();
        for (let offset = 0; offset < n; offset += chunk * 20) {
          const { samples, needles } = await frame(offset, offset + chunk * 20);
          assert.equal(samples.length, 20);
          assert.equal(needles.length, 250);
          for (const sample of samples) hits += sample.hits;
        }
        times.push(performance.now() - start);
        if (seed !== null) assert.equal(hits, stress ? 22_281_855 : 890_451);
      }
      const median = times.sort((a, b) => a - b)[times.length >> 1];
      console.log(name, 'setup + first batch', setup.toFixed(2), 'ms, run', median.toFixed(2), 'ms');
    } finally {
      await worker.terminate();
    }
  }
}
