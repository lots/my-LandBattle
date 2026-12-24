/**
 * UI smoke test for Modern Rules against the AI Worker:
 * - select Modern in the AI options dialog, pick 老兵
 * - verify modern health bars are limited to face-up ranked pieces
 * - human makes an attack (Math.random()=0 deterministic), sees modern callout
 * - AI thinking appears, Worker returns a move, turn comes back to Red
 * - no console/page errors; screenshots in shots/
 */
import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--mute-audio'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' });
const page = await context.newPage();
await page.addInitScript(() => {
  Math.random = () => 0;
});
const errors = [];
const workers = [];
page.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(m.text());
    console.log('[console.error]', m.text());
  }
});
page.on('pageerror', (e) => {
  errors.push(e.message);
  console.log('[pageerror]', e.message);
});
page.on('worker', (w) => {
  workers.push(w.url());
  console.log('[worker]', w.url());
});
const text = async (sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();
const status = async () => (await page.locator('.topbar__status').innerText()).replace(/\s+/g, ' ').trim();
const clearToasts = () =>
  page.evaluate(() => {
    const root = document.getElementById('toast-root');
    if (root) root.innerHTML = '';
  });
const shot = async (name) => {
  await clearToasts();
  await page.screenshot({ path: `shots/${name}.png` });
  console.log('shot', name);
};

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(550);
await page.locator('.mode-card--ai').click();
await page.waitForTimeout(400);
assert.equal(await page.locator('.ruleset-option').count(), 2);
await page.locator('.ruleset-option[data-ruleset="modern"]').click();
await page.waitForTimeout(200);
assert.equal(await page.locator('.ruleset-option.is-active').getAttribute('data-ruleset'), 'modern');
await shot('m20-modern-ai-options');
await page.locator('.ai-card[data-difficulty="veteran"]').click();
await page.waitForSelector('.game');
await page.waitForTimeout(1300);
assert.ok((await status()).includes('现代'));
assert.ok((await text('.topbar__status')).includes('现代'));
assert.equal(await page.locator('.piece--has-hp').count(), 19, 'setup: only 19 red ranked pieces should be face-up with health');
assert.equal(await page.locator('.piece--back.piece--blue').count(), 25);
assert.equal(await page.locator('.piece--face .piece__glyph--badge').count(), 25, 'all 25 red face-up pieces need a corner badge');
assert.equal(await page.locator('.piece--back .piece__glyph--badge').count(), 0, 'hidden blue backs must not render any badge');
await shot('m21-modern-ai-setup');
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1300);
assert.ok((await status()).includes('红方行棋'));
assert.equal(await page.locator('.piece--has-hp').count(), 19, 'AI mode: blue hidden backs must not expose health bars');
assert.equal(await page.locator('.piece--back.piece--blue').count(), 25);
assert.equal(await page.locator('.piece--face .piece__glyph--badge').count(), 25);
assert.equal(await page.locator('.piece--back .piece__glyph--badge').count(), 0);
await shot('m22-modern-ai-battle-start');

// Find a Red attack at the front line and attack a hidden Blue target.
const redCells = await page.evaluate(() =>
  [...document.querySelectorAll('.piece--face.piece--red')].map((el) => Number(el.getAttribute('data-cell'))),
);
let attacked = false;
for (const cell of redCells) {
  await page.locator(`.node[data-cell="${cell}"]`).click();
  await page.waitForTimeout(70);
  if ((await page.locator('.node.is-attack').count()) > 0) {
    const target = Number(await page.locator('.node.is-attack').first().getAttribute('data-cell'));
    console.log('modern AI human attack', cell, '->', target);
    await page.locator(`.node.is-attack[data-cell="${target}"]`).click();
    attacked = true;
    break;
  }
}
assert.ok(attacked, 'expected a red attack at the front line');
await page.waitForSelector('.battle-callout', { timeout: 7000 });
await page.waitForTimeout(320);
const callout = await text('.battle-callout');
console.log('callout:', callout);
assert.ok(callout.includes('战力'), 'modern human callout must show power comparison');
await shot('m23-modern-ai-callout');
await page.waitForSelector('.thinking-bars', { timeout: 6000 });
await page.waitForTimeout(220);
console.log('thinking title:', await text('.turn-title'));
assert.ok((await text('.turn-title')).includes('蓝方'));
await shot('m24-modern-ai-thinking');
await page.waitForFunction(
  () => {
    const st = document.querySelector('.topbar__status')?.textContent ?? '';
    return (
      document.querySelector('.modal--gameover') !== null ||
      (!document.querySelector('.thinking-bars') && st.includes('红方行棋'))
    );
  },
  null,
  { timeout: 25000 },
);
await page.waitForTimeout(400);
if ((await page.locator('.modal--gameover').count()) === 0) {
  assert.ok((await status()).includes('红方行棋'));
  assert.ok((await text('#log-list')).includes('蓝方'), 'AI move should be logged');
}
assert.ok(workers.length > 0, 'AI worker should have started under Modern Rules');
await shot('m25-modern-ai-after-response');
assert.deepEqual(errors, []);
await browser.close();
console.log('MODERN AI UI CHECKS PASSED');
