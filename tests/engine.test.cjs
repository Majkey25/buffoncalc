const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

for (const name of ['rust', 'blood']) {
  test(name + ' batches preserve seeded counts, including the two drawing coordinates', () => {
    const bytes = fs.readFileSync(path.join(__dirname, '../engine', name + '.wasm'));
    const { crossings } = new WebAssembly.Instance(new WebAssembly.Module(bytes), {
      env: { host_sin: Math.sin },
    }).exports;
    // Values captured with the original JavaScript simulation.
    assert.equal(crossings(42, 50000, 10, 7), 22241);
    assert.equal(crossings(42, 1000000, 10, 7), 446613);
    assert.equal(crossings(5, 2, 10, 5), 0);
    assert.equal(crossings(5, 4, 10, 5), 2);
    assert.equal(crossings(0, 0, 10, 7), 0);
    // At this boundary Blood's standalone sine used to miss the first crossing.
    assert.equal(crossings(10, 1, 10, 12.93481261134047), 1);
  });
}

test('fast mode preserves charts, counts, last throw and fallback without WebAssembly', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const url = pathToFileURL(path.resolve(__dirname, '../dist/index.html'));
  async function run(engine, fast, length, trail) {
    await page.goto(url.href + '?N=3001&t=10&l=' + length + '&seed=-21&engine=' + engine + '&fast=' + fast);
    if (trail) await page.check('#keepNeedlesSwitch');
    await page.click('#startBtn');
    await page.waitForSelector('#startBtn:enabled');
    return page.evaluate(() => ({
      hits: document.querySelector('#outK').textContent,
      results: document.querySelector('.results-section').innerText,
      canvas: document.querySelector('#throwCanvas').toDataURL(),
      charts: Object.values(Chart.instances).map(chart => chart.data.datasets[0].data),
    }));
  }
  for (const [length, trail] of [[7, false], [14, false], [3, true]]) {
    const expected = await run('ts', 0, length, trail);
    assert.ok(Number(expected.hits) > 0);
    for (const engine of ['rust', 'blood', 'ts']) {
      assert.deepEqual(await run(engine, 1, length, trail), expected);
    }
  }
  const expected = await run('ts', 1, 7, false);
  await page.addInitScript(() => { window.WebAssembly = undefined; });
  assert.deepEqual(await run('rust', 1, 7, false), expected);
  assert.deepEqual(await run('blood', 1, 7, false), expected);
});

test('a hosted Blood run ignores an in-flight reply on pause and resumes at the same seed', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const dist = path.resolve(__dirname, '../dist');
  await page.context().route('https://buffon.test/**', route => {
    const file = path.resolve(dist, '.' + new URL(route.request().url()).pathname);
    if (!file.startsWith(dist + path.sep)) return route.abort();
    return route.fulfill({ path: file });
  });
  await page.addInitScript(() => {
    window.replies = 0;
    window.stops = 0;
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args);
        // Pause before the app processes the first reply.
        this.addEventListener('message', () => {
          if (++window.replies === 1) document.querySelector('#pauseBtn').click();
        });
      }
      terminate() { window.stops++; super.terminate(); }
    };
  });
  await page.goto('https://buffon.test/index.html?N=2000000&t=10&l=7&seed=5&engine=blood&fast=1');
  await page.check('#keepNeedlesSwitch');
  await page.click('#startBtn');
  await page.waitForFunction(() => window.stops === 1);
  assert.equal(await page.textContent('#outK'), '0');
  await page.click('#pauseBtn');
  await page.waitForSelector('#startBtn:enabled');
  assert.equal(await page.textContent('#outK'), '890451');
  assert.deepEqual(await page.evaluate(() => [window.replies, window.stops]), [11, 2]);
});
