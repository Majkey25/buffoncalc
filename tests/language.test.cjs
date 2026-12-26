// Run with node --test when Playwright and its Chromium browser are available.
const assert = require('node:assert/strict');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

test('switching languages preserves a paused step and the seeded sequence', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ hasTouch: true });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto(new URL('../dist/index.html?N=2&seed=1', pathToFileURL(__filename)).href);
  await page.clock.pauseAt(new Date('2026-01-01T01:00:00Z'));
  // Each jump fires just one animation frame, even in delayed step mode.
  const nextFrame = () => page.clock.fastForward(1000);
  const start = page.locator('#startBtn');
  const pause = page.locator('#pauseBtn');
  const language = page.locator('#langSwitch');
  const step = page.locator('#stepExplain');
  const messages = () => Promise.all([step.textContent(), page.locator('#status').textContent()]);

  await page.locator('#stepModeBtn').tap();
  const idle = await step.textContent();
  await start.tap();
  await nextFrame();
  await pause.tap();
  const first = await step.textContent();
  assert.match(first, /^Krok 1: theta=/);
  await language.tap();
  await nextFrame();
  assert.deepEqual(await messages(), [first.replace('Krok', 'Step'), 'Animation paused.']);
  assert.equal(await pause.textContent(), 'Resume');
  await language.press('Space');
  assert.deepEqual(await messages(), [first, 'Simulace pozastavena.']);
  assert.equal(await pause.textContent(), 'Pokračovat');

  await pause.press('Enter');
  await nextFrame();
  const second = await step.textContent();
  assert.match(second, /^Krok 2: theta=/);
  await language.press('Enter');
  assert.deepEqual(await messages(), [second.replace('Krok', 'Step'), 'Running animated simulation...']);
  await nextFrame();
  assert.deepEqual(await messages(), ['', 'Animated simulation complete.']);
  await language.tap();
  assert.deepEqual(await messages(), ['', 'Simulace dokončena.']);

  // An uninterrupted restart with the same seed must produce the same two throws.
  await start.press('Enter');
  await nextFrame();
  assert.equal(await step.textContent(), first);
  await nextFrame();
  assert.equal(await step.textContent(), second);
  await page.locator('#resetBtn').tap();
  assert.equal(await step.textContent(), idle);
  await language.tap();
  assert.deepEqual(await messages(), ['Step mode: enable button and click Start.', 'State reset.']);
});
