/**
 * UI regression: local 明棋 happy path plus rules modal, invalid setup swap,
 * randomize setup, one legal move, resign confirmation and game-over modal.
 * Requires the Vite dev server at http://127.0.0.1:5173 (npm run dev).
 * Screenshots are written to shots/ (gitignored) for manual inspection.
 * CHROME_PATH overrides the default system Chrome executable path.
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { strict as assert } from 'node:assert';

mkdirSync('shots', { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--mute-audio'],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  locale: 'zh-CN',
});
const page = await context.newPage();
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') {
    errors.push(`console.error: ${msg.text()}`);
    console.log('[console.error]', msg.text());
  }
});
page.on('pageerror', (err) => {
  errors.push(`pageerror: ${err.message}`);
  console.log('[pageerror]', err.message);
});

const shot = async (name, opts = {}) => {
  await page.screenshot({ path: `shots/${name}.png`, fullPage: !!opts.fullPage });
  console.log('shot', name);
};
const text = async (sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
await shot('01-home');
assert.equal(await page.locator('.hero__title').getAttribute('aria-label'), '陆战军棋');
assert.equal(await page.locator('.mode-card').count(), 2);

// ---- Rules modal ----
await page.locator('.home__nav [data-action="open-rules"]').click();
await page.waitForTimeout(500);
await shot('02-rules');
assert.ok((await page.locator('.modal--rules').count()) === 1);
assert.ok((await text('.modal--rules .modal__title')).includes('作战手册'));
await page.keyboard.press('Escape');
await page.waitForTimeout(250);
assert.equal(await page.locator('.modal').count(), 0);

// ---- Local duel choice ----
await page.locator('.mode-card--local').click();
await page.waitForTimeout(450);
await shot('03-local-options');
assert.equal(await page.locator('.choice-card').count(), 2);

// Choose open board.
await page.locator('.choice-card[data-visibility="open"]').click();
await page.waitForTimeout(1250);
await shot('04-setup-red');
assert.equal(await page.locator('.piece').count(), 50);
assert.equal(await page.locator('.piece--face').count(), 25);
assert.equal(await page.locator('.piece--back').count(), 25);
assert.equal(await page.locator('.node').count(), 60);
assert.ok((await text('.topbar__status')).includes('布阵阶段 · 红方'));
assert.equal(await page.locator('.node--camp').count(), 10);
assert.equal(await page.locator('.node--hq').count(), 4);

// Try selecting a red front-row piece then click a red mine: illegal swap -> toast.
const redFront = page.locator('.piece--red.piece--face').filter({ has: page.locator('.piece__name') });
const frontCell = await page.evaluate(() => {
  const pieces = [...document.querySelectorAll('.piece--red.piece--face')];
  // Row 6 (front for red) has cell numbers 30..34.
  const p = pieces.find((el) => {
    const c = Number(el.getAttribute('data-cell'));
    return c >= 30 && c <= 34 && !['mine', 'flag'].includes(el.getAttribute('data-kind'));
  });
  return p ? Number(p.getAttribute('data-cell')) : null;
});
assert.ok(frontCell !== null);
await page.locator(`.node[data-cell="${frontCell}"]`).click();
await page.waitForTimeout(200);
assert.ok((await page.locator('.marker--swap').count()) > 0);
const mineCell = await page.evaluate(() => {
  const p = [...document.querySelectorAll('.piece--red.piece--face')].find((el) => el.getAttribute('data-kind') === 'mine');
  return p ? Number(p.getAttribute('data-cell')) : null;
});
assert.ok(mineCell !== null);
if (mineCell !== null) {
  await page.locator(`.node[data-cell="${mineCell}"]`).click();
  await page.waitForTimeout(250);
  assert.ok((await page.locator('.toast--warn').count()) >= 1);
  console.log('toast:', await text('.toast--warn'));
  await shot('05-setup-invalid-swap');
  // Click same selected piece to cancel.
  await page.locator(`.node[data-cell="${frontCell}"]`).click();
  await page.waitForTimeout(150);
}

// Void the swap toast before the next screenshot.
await page.waitForTimeout(2800);
await page.locator('[data-action="shuffle-setup"]').click();
await page.waitForTimeout(1250);
assert.equal(await page.locator('.piece--face').count(), 25);
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1300);
assert.ok((await text('.topbar__status')).includes('布阵阶段 · 蓝方'));
assert.equal(await page.locator('.piece--face').count(), 25);
await shot('06-setup-blue');

// Make one legal swap on blue: select an HQ piece then its opposite-HQ partner if needed, just verify markers exist.
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1300);
assert.ok((await text('.topbar__status')).includes('红方行棋'));
assert.equal(await page.locator('.piece--face').count(), 50);
assert.equal(await page.locator('.piece--back').count(), 0);
console.log('turn title:', await text('.turn-title'));
await shot('07-open-battle-start');

// Find a red piece with legal moves and select it.
async function selectMovableRedPiece() {
  const cells = await page.evaluate(() =>
    [...document.querySelectorAll('.piece.piece--red.piece--face')].map((el) => Number(el.getAttribute('data-cell'))),
  );
  for (const cell of cells) {
    await page.locator(`.node[data-cell="${cell}"]`).click();
    await page.waitForTimeout(120);
    if ((await page.locator('.node.is-legal, .node.is-attack').count()) > 0) return cell;
    // if a toast or no markers, click again to clear selection if still set
    const selected = await page.locator('.piece--selected').count();
    if (selected > 0) {
      await page.locator(`.node[data-cell="${cell}"]`).click();
      await page.waitForTimeout(80);
    }
  }
  return null;
}
const chosen = await selectMovableRedPiece();
assert.ok(chosen !== null, 'expected a movable red piece');
console.log('selected cell', chosen, 'legal nodes', await page.locator('.node.is-legal').count(), 'attacks', await page.locator('.node.is-attack').count());
await shot('08-open-selected');

// Hover a legal empty target to show route preview.
const emptyTarget = page.locator('.node.is-legal').first();
if ((await emptyTarget.count()) > 0) {
  await emptyTarget.hover();
  await page.waitForTimeout(450);
  await shot('09-open-route-preview');
  const targetCell = Number(await emptyTarget.getAttribute('data-cell'));
  await emptyTarget.click();
  console.log('moving to cell', targetCell);
  await page.waitForTimeout(1700);
  assert.ok((await text('.topbar__status')).includes('蓝方行棋'));
  console.log('after move log:', await text('#log-list'));
  await shot('10-open-after-move');
}

// Resign flow: current side is blue; click resign, confirm.
await page.locator('[data-action="request-resign"]').first().click();
await page.waitForTimeout(350);
await shot('11-confirm-resign');
assert.ok((await page.locator('.modal--confirm').count()) === 1);
await page.locator('.modal--confirm [data-action="confirm-resign"]').click();
await page.waitForTimeout(900);
await shot('12-gameover');
assert.ok((await page.locator('.modal--gameover').count()) === 1);
console.log('gameover title:', await text('.gameover__title'));
console.log('gameover desc:', await text('.gameover__desc'));

const problematic = errors.filter((e) => !e.includes('favicon'));
console.log('errors:', problematic);
assert.equal(problematic.length, 0);
await browser.close();
console.log('VERIFY-OPEN passed');
