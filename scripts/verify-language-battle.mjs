/**
 * English dynamic battle copy verification:
 * 1. Classic open local game: an attack shows an English callout and English
 *    battle-log entries with no Chinese leftovers.
 * 2. Modern Rules vs AI in English: a human attack shows the "Power a : b"
 *    callout, then "Blue is thinking…" and the AI reply arrives; log stays English.
 * Math.random()=0 makes human Modern battles deterministic (all rolls 1).
 */
import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--mute-audio'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
const page = await context.newPage();
await page.addInitScript(() => {
  Math.random = () => 0;
});
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(e.message));
const txt = async (sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();
const status = async () => txt('.topbar__status');
const hasCJK = (s) => /[\u4e00-\u9fff]/.test(s);
const enableEnglish = async () => {
  assert.equal(await txt('.lang-btn'), 'EN');
  await page.locator('[data-action="toggle-language"]').first().click();
  await page.waitForTimeout(220);
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
};
const waitStatusChange = async (before) => {
  await page.waitForFunction(
    (prev) => {
      if (document.querySelector('.modal--gameover')) return true;
      const s = document.querySelector('.topbar__status')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      return s !== prev && s.length > 0;
    },
    before,
    { timeout: 12000 },
  );
};
const findAndClickAttack = async (side = 'red') => {
  const cells = await page.evaluate(
    (s) => [...document.querySelectorAll(`.piece--face.piece--${s}`)].map((el) => Number(el.getAttribute('data-cell'))),
    side,
  );
  for (const cell of cells) {
    await page.locator(`.node[data-cell="${cell}"]`).click();
    await page.waitForTimeout(70);
    if ((await page.locator('.node.is-attack').count()) > 0) {
      await page.locator('.node.is-attack').first().click();
      return cell;
    }
  }
  return null;
};

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await enableEnglish();

/* ------------------------- classic open battle ------------------------ */
await page.locator('.mode-card--local').click();
await page.waitForTimeout(350);
await page.locator('.choice-card[data-visibility="open"]').click();
await page.waitForSelector('.game');
await page.waitForTimeout(1250);
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1000);
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1300);
assert.ok((await status()).includes('Red to move'));
const beforeClassic = await status();
const attacked = await findAndClickAttack('red');
assert.ok(attacked !== null, 'expected a classic attack');
await page.waitForSelector('.battle-callout', { timeout: 6000 });
await page.waitForTimeout(300);
const classicCallout = await txt('.battle-callout');
console.log('classic EN callout:', classicCallout);
assert.ok(!hasCJK(classicCallout), `English callout must not contain Chinese: ${classicCallout}`);
assert.ok(
  /defeated|repelled|destroyed each other|captured the .* flag|clears the mine|takes the position|holds the position/.test(classicCallout),
  classicCallout,
);
await page.screenshot({ path: 'shots/lang-battle-classic-callout-en.png' });
await waitStatusChange(beforeClassic);
await page.waitForTimeout(200);
const classicLog = await txt('#log-list');
assert.ok(!hasCJK(classicLog), `English classic log must not contain Chinese: ${classicLog}`);
assert.ok(classicLog.includes('Battle begins · Red moves first'));

/* --------------------- modern AI in English -------------------------- */
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(550);
assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
await page.locator('.mode-card--ai').click();
await page.waitForTimeout(400);
await page.locator('.ruleset-option[data-ruleset="modern"]').click();
await page.waitForTimeout(200);
await page.locator('.ai-card[data-difficulty="veteran"]').click();
await page.waitForSelector('.game');
await page.waitForTimeout(1300);
assert.ok((await status()).includes('Deployment'));
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1300);
assert.ok((await status()).includes('Red to move'));
const beforeModern = await status();
const modernAttacked = await findAndClickAttack('red');
assert.ok(modernAttacked !== null, 'expected a modern attack');
await page.waitForSelector('.battle-callout', { timeout: 7000 });
await page.waitForTimeout(320);
const modernCallout = await txt('.battle-callout');
console.log('modern EN callout:', modernCallout);
assert.ok(modernCallout.includes('Power'), modernCallout);
assert.ok(!hasCJK(modernCallout), `English modern callout must not contain Chinese: ${modernCallout}`);
assert.ok(
  modernCallout.includes('health') || modernCallout.includes('Health') || modernCallout.includes('retreats to camp'),
  modernCallout,
);
await page.screenshot({ path: 'shots/lang-battle-modern-callout-en.png' });
await page.waitForSelector('.thinking-bars', { timeout: 7000 });
assert.ok((await txt('.turn-title')).includes('Blue is thinking'), await txt('.turn-title'));
await page.waitForTimeout(200);
await page.screenshot({ path: 'shots/lang-battle-modern-thinking-en.png' });
await page.waitForFunction(
  () => {
    const st = document.querySelector('.topbar__status')?.textContent ?? '';
    return document.querySelector('.modal--gameover') !== null || (!document.querySelector('.thinking-bars') && st.includes('Red to move'));
  },
  null,
  { timeout: 25000 },
);
await page.waitForTimeout(300);
assert.ok(!hasCJK(await txt('#log-list')), `English modern log must not contain Chinese: ${await txt('#log-list')}`);
await page.screenshot({ path: 'shots/lang-battle-modern-ai-en.png' });
assert.deepEqual(errors, []);
await browser.close();
console.log('LANGUAGE BATTLE COPY CHECKS PASSED');
