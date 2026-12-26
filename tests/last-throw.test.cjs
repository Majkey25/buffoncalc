// Run with node --test when Playwright and its Chromium browser are available.
const assert = require('node:assert/strict');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

test('a completed run keeps the recorded throw instead of drawing the preview', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  // Seed 1 produces a hit, but its single-throw preview misses.
  await page.goto(new URL('../dist/index.html?t=10&l=7&N=1&seed=1', pathToFileURL(__filename)).href);
  const canvas = page.locator('#throwCanvas');
  await canvas.evaluate(element => {
    const ctx = element.getContext('2d');
    const fillText = ctx.fillText.bind(ctx);
    ctx.fillText = (text, ...args) => {
      element.dataset.caption = text;
      fillText(text, ...args);
    };
  });
  const crossesLine = () => canvas.evaluate(element => {
    const ctx = element.getContext('2d');
    const row = ctx.getImageData(0, Math.floor(element.height / 2), element.width, 1);
    // The center line has a uniform color unless the needle crosses it.
    return new Set(new Uint32Array(row.data.buffer)).size > 1;
  });

  assert.equal(await crossesLine(), false);
  const start = page.locator('#startBtn:enabled');
  await start.click();
  await start.waitFor();
  assert.equal(await page.locator('#outK').textContent(), '1');
  assert.equal(await canvas.getAttribute('data-caption'), 'Poslední hod: průsečík');
  assert.equal(await crossesLine(), true);
  await page.locator('#langSwitch').click();
  assert.equal(await canvas.getAttribute('data-caption'), 'Last throw: intersection');
  await page.locator('#previewToggle').uncheck();
  assert.equal(await crossesLine(), true);
  await page.locator('#resetBtn').click();
  assert.equal(await crossesLine(), false);
});
