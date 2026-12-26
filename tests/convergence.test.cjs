// Run with node --test when Playwright and its Chromium browser are available.
const assert = require('node:assert/strict');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

test('only defined π estimates contribute to the π charts and convergence slope', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  // Seed 5 gives two misses followed by two hits. With 2l/t = 1, π_hat = N/K.
  await page.goto(new URL('../dist/index.html?t=10&l=5&N=2&seed=5', pathToFileURL(__filename)).href);
  const start = page.locator('#startBtn:enabled');
  await start.click();
  await start.waitFor();
  assert.equal(await page.locator('#outK').textContent(), '0');
  assert.match(await page.locator('#piChartTitle').textContent(), /^P_hat/);
  assert.deepEqual(await page.evaluate(() => Chart.getChart('piChart').data.datasets[0].data),
    [{ x: 1, y: 0 }, { x: 2, y: 0 }]);

  await page.locator('#nInput').fill('4');
  await start.click();
  await start.waitFor();
  assert.match(await page.locator('#piChartTitle').textContent(), /^π_hat/);
  const [estimates, errors, differences, convergence] = await page.evaluate(() =>
    ['piChart', 'errorChart', 'pDiffChart', 'convChart'].map(id => Chart.getChart(id).data.datasets[0].data));
  assert.deepEqual(estimates, [{ x: 3, y: 3 }, { x: 4, y: 2 }]);
  assert.deepEqual(errors, [{ x: 3, y: Math.PI - 3 }, { x: 4, y: Math.PI - 2 }]);
  assert.deepEqual(differences.map(point => point.x), [1, 2, 3, 4]);
  assert.equal(convergence.length, 2);
  const slope = Math.log((Math.PI - 2) / (Math.PI - 3)) / Math.log(4 / 3);
  assert.equal((await page.locator('#slopeText').textContent()).split(': ').at(-1), slope.toFixed(3));
});
