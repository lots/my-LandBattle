/**
 * Bilingual UI verification (EN / 中文):
 * - default is Chinese; the header language button switches instantly
 * - English home, options, setup, battle, manual and AI stack are covered
 * - a move made in English is logged bilingually: switching to Chinese
 *   mid-game re-renders BOTH current UI and the earlier log in Chinese, then
 *   switching back restores English without losing the game
 * - localStorage persists the choice across reload; html[lang]/title follow
 * - a 390×844 mobile pass checks English overflow in home/options/setup/battle
 * Requires the Vite dev server on 127.0.0.1:5173.
 */
import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--mute-audio'],
});

const collectErrors = (page) => {
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
};
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const txt = async (page, sel) => norm(await page.locator(sel).first().innerText());
const assertNoOverflow = async (page, label) => {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  assert.ok(r.sw <= r.iw, `${label}: horizontal overflow ${r.sw} > ${r.iw}`);
  console.log('overflow ok:', label, r);
};
const clickLang = async (page) => {
  const btn = page.locator('[data-action="toggle-language"]').first();
  await btn.click();
  await page.waitForTimeout(220);
};

/* ----------------------------- desktop ----------------------------- */
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
  const page = await context.newPage();
  const errors = collectErrors(page);
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(550);
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'zh-CN');
  assert.ok((await page.title()).includes('陆战军棋'));
  assert.equal(await txt(page, '.lang-btn'), 'EN');
  assert.ok((await txt(page, '.brand__text strong')) === '陆战军棋');

  await clickLang(page);
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  assert.ok((await page.title()).startsWith('Land Battle Chess'));
  assert.equal(await txt(page, '.lang-btn'), '中文');
  assert.equal(await txt(page, '.brand__text strong'), 'Land Battle Chess');
  assert.ok((await txt(page, '.home__nav')).includes('Start a Game'));
  assert.ok((await txt(page, '.hero__lede')).includes('Read the fog'));
  await assertNoOverflow(page, 'desktop home EN');
  await page.screenshot({ path: 'shots/lang-01-home-en.png' });

  // Local options in English, with the ruleset picker.
  await page.locator('.mode-card--local').click();
  await page.waitForTimeout(400);
  const modalText = await txt(page, '.modal');
  assert.ok(modalText.includes('Local Duel'));
  assert.ok(modalText.includes('Classic Rules'));
  assert.ok(modalText.includes('Modern Rules'));
  assert.ok(modalText.includes('Enter deployment'));
  await page.screenshot({ path: 'shots/lang-02-options-en.png' });
  await page.locator('.ruleset-option[data-ruleset="modern"]').click();
  await page.waitForTimeout(200);
  assert.ok((await txt(page, '.modal__footnote')).includes('Modern Rules'));
  await page.locator('.choice-card[data-visibility="open"]').click();
  await page.waitForSelector('.game');
  await page.waitForTimeout(1300);

  // English setup: topbar, hints, legend and the accessible names of the board.
  assert.ok((await txt(page, '.topbar__status')).includes('Deployment'));
  assert.ok((await txt(page, '.under-board')).includes('Red deployment · Modern Rules'));
  assert.ok((await txt(page, '.setup-rule-hint')).includes('Modern Rules'));
  assert.ok((await txt(page, '.legend')).includes('Commander'));
  const commanderCell = await page.locator('.piece--face.piece--red.piece--commander').first().getAttribute('data-cell');
  const aria = await page.locator(`.node[data-cell="${commanderCell}"]`).getAttribute('aria-label');
  assert.ok(aria.includes('Red Commander'), `English aria label expected Red Commander, got ${aria}`);
  assert.ok(aria.includes('health 100%'));
  await page.screenshot({ path: 'shots/lang-03-setup-en.png' });
  await page.locator('[data-action="confirm-setup"]').click();
  await page.waitForTimeout(1000);
  await page.locator('[data-action="confirm-setup"]').click();
  await page.waitForTimeout(1350);
  assert.ok((await txt(page, '.topbar__status')).includes('Red to move'));
  assert.ok((await txt(page, '#log-list')).includes('Battle begins · Red moves first'));
  assert.ok((await txt(page, '#log-list')).includes('Rules: Modern Rules'));
  await page.screenshot({ path: 'shots/lang-04-battle-en.png' });

  // Make one quiet move in English (prefers a non-attack legal destination).
  const redCells = await page.evaluate(() =>
    [...document.querySelectorAll('.piece--face.piece--red')].map((el) => Number(el.getAttribute('data-cell'))),
  );
  let moved = false;
  for (const cell of redCells) {
    await page.locator(`.node[data-cell="${cell}"]`).click();
    await page.waitForTimeout(65);
    if ((await page.locator('.node.is-legal').count()) > 0) {
      const target = await page.locator('.node.is-legal').first().getAttribute('data-cell');
      const before = await txt(page, '.topbar__status');
      await page.locator(`.node.is-legal[data-cell="${target}"]`).click();
      await page.waitForFunction(
        (prev) => document.querySelector('.topbar__status')?.textContent?.replace(/\s+/g, ' ').trim() !== prev,
        before,
        { timeout: 8000 },
      );
      moved = true;
      break;
    }
  }
  assert.ok(moved, 'expected a legal English-mode move');
  await page.waitForTimeout(350);
  const enLog = await txt(page, '#log-list');
  assert.ok(enLog.includes('moved along the road') || enLog.includes('advanced along the railway'), enLog);

  // Switch to Chinese mid-game: UI and earlier history should both re-localize.
  await clickLang(page);
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'zh-CN');
  assert.ok((await page.title()).includes('陆战军棋'));
  assert.ok((await txt(page, '.topbar__status')).includes('蓝方行棋'));
  const zhLog = await txt(page, '#log-list');
  assert.ok(zhLog.includes('战斗开始 · 红方先行'), zhLog);
  assert.ok(zhLog.includes('沿公路线移动') || zhLog.includes('沿铁路线机动'), zhLog);
  assert.ok(!zhLog.includes('Battle begins'), zhLog);
  assert.ok((await txt(page, '.topbar__actions')).includes('手册'));
  await page.screenshot({ path: 'shots/lang-05-battle-switched-zh.png' });
  await clickLang(page);
  assert.ok((await txt(page, '#log-list')).includes('Battle begins · Red moves first'));

  // English field manual (full translated rules + piece guide).
  await page.locator('[data-action="open-rules"]').first().click();
  await page.waitForTimeout(450);
  let rulesText = await txt(page, '.modal--rules');
  assert.ok(rulesText.includes('Field Manual'));
  assert.ok(rulesText.includes('Pieces & Combat · Classic'));
  assert.ok(rulesText.includes('Modern Rules · Health & Camps'));
  assert.ok(rulesText.includes('Corner badge key'));
  assert.ok(rulesText.includes('Supreme commander with the highest battle power.'));
  assert.ok(rulesText.includes('Bombs, mines and flags have no health'));
  await page.screenshot({ path: 'shots/lang-06-rules-en.png' });
  await page.evaluate(() => {
    const m = document.querySelector('.modal--rules');
    if (m) m.scrollTop = m.scrollHeight;
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'shots/lang-07-rules-en-modern.png' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // Persisted preference + English AI stack.
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(550);
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  assert.equal(await page.evaluate(() => localStorage.getItem('luzhanqi-lang')), 'en');
  assert.ok((await txt(page, '.brand__text strong')) === 'Land Battle Chess');
  await page.locator('.mode-card--ai').click();
  await page.waitForTimeout(400);
  const aiText = await txt(page, '.modal');
  assert.ok(aiText.includes('Versus AI'));
  for (const levelName of ['Recruit', 'Veteran', 'Master']) assert.ok(aiText.includes(levelName), levelName);
  assert.ok(aiText.includes('Anticipates your replies'));
  await page.screenshot({ path: 'shots/lang-08-ai-options-en.png' });
  await page.locator('.modal__close').click();
  await page.waitForTimeout(250);
  await clickLang(page);
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'zh-CN');
  assert.equal(await page.evaluate(() => localStorage.getItem('luzhanqi-lang')), 'zh');
  assert.ok((await txt(page, '.brand__text strong')) === '陆战军棋');
  assert.deepEqual(errors, []);
  await context.close();
  console.log('LANGUAGE DESKTOP PASSED');
}

/* ----------------------------- mobile ------------------------------ */
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN',
  });
  const page = await context.newPage();
  const errors = collectErrors(page);
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await clickLang(page);
  await assertNoOverflow(page, 'mobile home EN');
  await page.screenshot({ path: 'shots/lang-m01-home-en.png' });
  await page.locator('.mode-card--local').click();
  await page.waitForTimeout(400);
  await assertNoOverflow(page, 'mobile options EN');
  await page.screenshot({ path: 'shots/lang-m02-options-en.png' });
  await page.locator('.ruleset-option[data-ruleset="modern"]').click();
  await page.waitForTimeout(200);
  await page.locator('.choice-card[data-visibility="open"]').click();
  await page.waitForSelector('.game');
  await page.waitForTimeout(1300);
  await assertNoOverflow(page, 'mobile setup EN');
  await page.screenshot({ path: 'shots/lang-m03-setup-en.png', fullPage: true });
  await page.locator('[data-action="confirm-setup"]').click();
  await page.waitForTimeout(1000);
  await page.locator('[data-action="confirm-setup"]').click();
  await page.waitForTimeout(1350);
  await assertNoOverflow(page, 'mobile battle EN');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: 'shots/lang-m04-battle-en.png' });
  await page.locator('[data-action="open-rules"]').first().click();
  await page.waitForTimeout(400);
  await assertNoOverflow(page, 'mobile rules EN');
  await page.evaluate(() => {
    const m = document.querySelector('.modal--rules');
    if (m) m.scrollTop = m.scrollHeight;
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'shots/lang-m05-rules-en.png' });
  assert.deepEqual(errors, []);
  await context.close();
  console.log('LANGUAGE MOBILE PASSED');
}

await browser.close();
console.log('LANGUAGE CHECKS PASSED');
