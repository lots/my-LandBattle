/**
 * UI verification for Modern Rules camp stacks using only quiet moves:
 * 1. Red moves a healthy piece into an own camp.
 * 2. Blue makes a quiet move; Red moves a second piece into the same camp.
 * 3. UI renders stacked tiles + ×2 badge; clicking the camp selects one piece,
 *    clicking again cycles to another selectable stacked piece.
 * 4. Moving the selected piece out removes it from the stack.
 * Deterministic only in that no battles are involved; setups are random.
 */
import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';

const CAMPS = new Set([11, 13, 17, 21, 23, 36, 38, 42, 46, 48]);
const RED_CAMPS = [36, 38, 42, 46, 48];
const BLUE_CAMPS = [11, 13, 17, 21, 23];

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--mute-audio'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' });
const page = await context.newPage();
const errors = [];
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
const waitStatusChange = async (before, timeout = 8000) => {
  await page.waitForFunction(
    (prev) => {
      const s = document.querySelector('.topbar__status')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      return s !== prev && s.length > 0;
    },
    before,
    { timeout },
  );
};
const ownCells = async (side) =>
  page.evaluate(
    (s) => [...new Set([...document.querySelectorAll(`.piece--face.piece--${s}`)].map((el) => Number(el.getAttribute('data-cell'))))],
    side,
  );

async function makeAnyQuietMove(side) {
  const cells = await ownCells(side);
  for (const cell of cells) {
    // A camp cell may open a selector instead of selecting a single piece; still
    // its legal moves are shown, so the same scan works.
    await page.locator(`.node[data-cell="${cell}"]`).click();
    await page.waitForTimeout(60);
    const targets = await page.evaluate(() =>
      [...document.querySelectorAll('.node.is-legal')].map((el) => Number(el.getAttribute('data-cell'))),
    );
    const nonCamp = targets.find((t) => !CAMPS.has(t));
    if (nonCamp !== undefined) {
      const before = await status();
      await page.locator(`.node.is-legal[data-cell="${nonCamp}"]`).click();
      await waitStatusChange(before);
      await page.waitForTimeout(160);
      return true;
    }
    // If only camp destinations exist, accept one (also legal).
    if (targets.length > 0) {
      const before = await status();
      await page.locator(`.node.is-legal[data-cell="${targets[0]}"]`).click();
      await waitStatusChange(before);
      await page.waitForTimeout(160);
      return true;
    }
  }
  return false;
}

/** Find a quiet move of `side` from a non-camp cell into exactly `targetCamp`. */
async function findMoveIntoTargetCamp(side, targetCamp) {
  const cells = await ownCells(side);
  for (const cell of cells) {
    if (cell === targetCamp) continue;
    await page.locator(`.node[data-cell="${cell}"]`).click();
    await page.waitForTimeout(65);
    if ((await page.locator(`.node.is-legal[data-cell="${targetCamp}"]`).count()) > 0) {
      return cell;
    }
  }
  return null;
}

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await page.locator('.mode-card--local').click();
await page.waitForTimeout(350);
await page.locator('.ruleset-option[data-ruleset="modern"]').click();
await page.waitForTimeout(200);
await page.locator('.choice-card[data-visibility="open"]').click();
await page.waitForSelector('.game');
await page.waitForTimeout(1300);
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1000);
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1300);
assert.ok((await status()).includes('红方行棋'));

// Find the first quiet move by Red into any of Red's own five camps.
const redCells = await ownCells('red');
let firstPick = null;
for (const cell of redCells) {
  await page.locator(`.node[data-cell="${cell}"]`).click();
  await page.waitForTimeout(65);
  const legal = await page.evaluate(() =>
    [...document.querySelectorAll('.node.is-legal')].map((el) => Number(el.getAttribute('data-cell'))),
  );
  const target = legal.find((c) => RED_CAMPS.includes(c));
  if (target !== undefined) {
    firstPick = { from: cell, to: target };
    break;
  }
}
assert.ok(firstPick, 'expected at least one Red piece adjacent to an own camp');
if (!(await page.locator('.piece--selected').count()) || Number(await page.locator('.piece--selected').getAttribute('data-cell')) !== firstPick.from) {
  await page.locator(`.node[data-cell="${firstPick.from}"]`).click();
  await page.waitForTimeout(70);
}
{
  const before = await status();
  await page.locator(`.node.is-legal[data-cell="${firstPick.to}"]`).click();
  await waitStatusChange(before);
  await page.waitForTimeout(220);
}
const campCell = firstPick.to;
console.log('first Red camp entry', firstPick);
assert.equal(await page.locator(`.piece[data-cell="${campCell}"]`).count(), 1);
assert.equal(await page.locator(`.piece--back[data-cell="${campCell}"]`).count(), 0);
await shot('m10-modern-camp-entry');

assert.ok((await status()).includes('蓝方行棋'));
assert.ok(await makeAnyQuietMove('blue'));
assert.ok((await status()).includes('红方行棋'));

// Try to add a second Red piece into the SAME camp.
const secondFrom = await findMoveIntoTargetCamp('red', campCell);
let stacked = false;
if (secondFrom !== null) {
  const currentSelected = await page.locator('.piece--selected').first().getAttribute('data-cell').catch(() => null);
  if (currentSelected !== String(secondFrom)) {
    await page.locator(`.node[data-cell="${secondFrom}"]`).click();
    await page.waitForTimeout(70);
  }
  const before = await status();
  await page.locator(`.node.is-legal[data-cell="${campCell}"]`).click();
  await waitStatusChange(before);
  await page.waitForTimeout(220);
  assert.ok((await status()).includes('蓝方行棋'));
  assert.ok(await makeAnyQuietMove('blue'));
  assert.ok((await status()).includes('红方行棋'));
  assert.equal(await page.locator(`.piece[data-cell="${campCell}"]`).count(), 2);
  assert.equal(await page.locator(`.stack-badge[data-cell="${campCell}"]`).innerText(), '×2');
  assert.equal(await page.locator(`.piece--stacked[data-cell="${campCell}"]`).count(), 2);
  stacked = true;
  console.log('stack of 2 built in camp', campCell, 'via cells', firstPick.from, secondFrom);
  await shot('m11-modern-camp-stack-two');

  // First camp click selects one piece; second click cycles to the other one.
  await page.locator(`.node[data-cell="${campCell}"]`).click();
  await page.waitForTimeout(180);
  const sel1 = await page.locator('.piece--selected').first().getAttribute('data-piece-id');
  assert.ok(sel1);
  const chip1 = await text('.selection-chip');
  assert.ok(chip1.includes('%'), 'selection chip should show current health');
  console.log('camp selection 1:', sel1, '|', chip1);
  await shot('m12-modern-camp-selected-first');
  await page.locator(`.node[data-cell="${campCell}"]`).click();
  await page.waitForTimeout(180);
  const sel2 = await page.locator('.piece--selected').first().getAttribute('data-piece-id');
  assert.ok(sel2);
  assert.notEqual(sel1, sel2, 'clicking the camp again should cycle to the next selectable stacked piece');
  console.log('camp selection 2:', sel2);
  await shot('m13-modern-camp-selected-next');

  // Move the currently selected stacked piece out to a non-camp empty target.
  const exitTargets = await page.evaluate(() =>
    [...document.querySelectorAll('.node.is-legal')].map((el) => Number(el.getAttribute('data-cell'))),
  );
  const exit = exitTargets.find((t) => !CAMPS.has(t));
  assert.ok(exit !== undefined, 'expected a non-camp exit move from the selected camp piece');
  {
    const before = await status();
    await page.locator(`.node.is-legal[data-cell="${exit}"]`).click();
    await waitStatusChange(before);
    await page.waitForTimeout(220);
  }
  assert.equal(await page.locator(`.piece[data-cell="${campCell}"]`).count(), 1);
  assert.equal(await page.locator(`.stack-badge[data-cell="${campCell}"]`).count(), 0);
  assert.equal(await page.locator(`.piece[data-cell="${exit}"]`).count(), 1);
  console.log('stacked piece exited camp to', exit);
  await shot('m14-modern-camp-after-exit');
}

console.log('stacked test executed:', stacked);
assert.deepEqual(errors, []);
await browser.close();
console.log('MODERN CAMP UI CHECKS PASSED');
