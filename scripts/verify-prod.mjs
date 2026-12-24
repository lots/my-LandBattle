/**
 * Production smoke test. Run `npm run build` and `npm run preview -- --port
 * 4173` first, then `node scripts/verify-prod.mjs`. Opens the built site in
 * Chrome, starts a Classic recruit AI game and confirms that the hashed
 * assets/aiWorker-*.js chunk loads and returns a move with no console errors.
 * It then reloads and does a short Modern Rules vs AI check (选项 → 现代 → 老兵,
 * human attack with 战力 callout, Worker reply) against the production bundle,
 * then toggles the built UI to English and checks the home/dialog copy + lang.
 * Override URLs/paths with PROD_URL and CHROME_PATH.
 */
import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';

const base = process.env.PROD_URL ?? 'http://127.0.0.1:4173/';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--mute-audio'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
const page = await context.newPage();
const errors = [];
const workers = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(e.message));
page.on('worker', (w) => {
  workers.push(w.url());
  console.log('[worker]', w.url());
});
const txt = async (sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();

await page.goto(base, { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
assert.equal(await page.title(), '陆战军棋 · 方寸沙场');
assert.equal(await page.locator('.mode-card').count(), 2);
await page.locator('.mode-card--ai').click();
await page.waitForTimeout(350);
await page.locator('.ai-card[data-difficulty="recruit"]').click();
await page.waitForSelector('.game');
await page.waitForTimeout(1300);
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1200);
assert.ok((await txt('.topbar__status')).includes('红方行棋'));

// Find a red piece that can move to an empty target.
const redCells = await page.evaluate(() =>
  [...document.querySelectorAll('.piece--face.piece--red')].map((el) => Number(el.getAttribute('data-cell'))),
);
let moved = false;
for (const cell of redCells) {
  await page.locator(`.node[data-cell="${cell}"]`).click();
  await page.waitForTimeout(80);
  if ((await page.locator('.node.is-legal').count()) > 0) {
    const target = await page.locator('.node.is-legal').first().getAttribute('data-cell');
    console.log('prod move', cell, '->', target);
    await page.locator(`.node[data-cell="${target}"]`).click();
    moved = true;
    break;
  }
  if ((await page.locator('.piece--selected').count()) > 0) {
    await page.locator(`.node[data-cell="${cell}"]`).click();
    await page.waitForTimeout(50);
  }
}
assert.ok(moved, 'expected a legal human move');
await page.waitForSelector('.thinking-bars', { timeout: 6000 });
await page.waitForFunction(
  () => {
    const st = document.querySelector('.topbar__status')?.textContent ?? '';
    return !document.querySelector('.thinking-bars') && st.includes('红方行棋');
  },
  null,
  { timeout: 15000 },
);
await page.waitForTimeout(300);
assert.ok((await txt('#log-list')).includes('蓝方'));
assert.ok(workers.length > 0, 'AI worker must load from the production build');
assert.ok(workers[0].includes('/assets/aiWorker-'), 'worker URL should be hashed production asset: ' + workers[0]);
await page.screenshot({ path: 'shots/prod-ai-after-response.png' });
assert.deepEqual(errors, []);

// Modern Rules in the production bundle (same hashed Worker, new state fields).
await page.goto(base, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.locator('.mode-card--ai').click();
await page.waitForTimeout(350);
await page.locator('.ruleset-option[data-ruleset="modern"]').click();
await page.waitForTimeout(200);
assert.equal(await page.locator('.ruleset-option.is-active').getAttribute('data-ruleset'), 'modern');
await page.locator('.ai-card[data-difficulty="veteran"]').click();
await page.waitForSelector('.game');
await page.waitForTimeout(1250);
assert.ok((await txt('.topbar__status')).includes('现代'));
assert.equal(await page.locator('.piece--has-hp').count(), 19);
assert.equal(await page.locator('.piece--face .piece__glyph--badge').count(), 25);
assert.equal(await page.locator('.piece--back .piece__glyph--badge').count(), 0);
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1200);
assert.ok((await txt('.topbar__status')).includes('红方行棋'));
const modernRedCells = await page.evaluate(() =>
  [...document.querySelectorAll('.piece--face.piece--red')].map((el) => Number(el.getAttribute('data-cell'))),
);
let modernAttacked = false;
for (const cell of modernRedCells) {
  await page.locator(`.node[data-cell="${cell}"]`).click();
  await page.waitForTimeout(70);
  if ((await page.locator('.node.is-attack').count()) > 0) {
    const target = await page.locator('.node.is-attack').first().getAttribute('data-cell');
    console.log('prod modern human attack', cell, '->', target);
    await page.locator(`.node.is-attack[data-cell="${target}"]`).click();
    modernAttacked = true;
    break;
  }
}
assert.ok(modernAttacked, 'expected a modern red attack in production');
await page.waitForSelector('.battle-callout', { timeout: 7000 });
assert.ok((await txt('.battle-callout')).includes('战力'), 'production Modern callout must show 战力');
await page.waitForSelector('.thinking-bars', { timeout: 6000 });
await page.waitForFunction(
  () => {
    const st = document.querySelector('.topbar__status')?.textContent ?? '';
    return document.querySelector('.modal--gameover') !== null || (!document.querySelector('.thinking-bars') && st.includes('红方行棋'));
  },
  null,
  { timeout: 25000 },
);
await page.waitForTimeout(300);
assert.ok(workers.length >= 2, 'modern production AI should use the hashed Worker');
assert.ok(workers.some((url) => url.includes('/assets/aiWorker-')), 'modern worker should be a hashed production asset');
await page.screenshot({ path: 'shots/prod-modern-ai.png' });

// Bilingual bundle smoke: built i18n dictionary/title/lang switch.
await page.goto(base, { waitUntil: 'networkidle' });
await page.waitForTimeout(550);
await page.locator('[data-action="toggle-language"]').first().click();
await page.waitForTimeout(250);
assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
assert.ok((await page.title()).startsWith('Land Battle Chess'));
assert.equal(await txt('.brand__text strong'), 'Land Battle Chess');
await page.locator('.mode-card--local').click();
await page.waitForTimeout(350);
const prodOptions = await txt('.modal');
assert.ok(prodOptions.includes('Local Duel'));
assert.ok(prodOptions.includes('Classic Rules'));
assert.ok(prodOptions.includes('Modern Rules'));
await page.screenshot({ path: 'shots/prod-language-en.png' });
await page.locator('.modal__close').click();
await page.waitForTimeout(200);
await page.locator('[data-action="toggle-language"]').first().click();
await page.waitForTimeout(200);
assert.equal(await page.evaluate(() => document.documentElement.lang), 'zh-CN');
assert.ok((await page.title()).includes('陆战军棋'));
assert.deepEqual(errors, []);
console.log('PRODUCTION BUILD VERIFIED');
await browser.close();
