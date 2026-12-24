/**
 * UI regression: opens a local 明棋 game, autoplays up to 24 plies preferring
 * attacks, and saves a screenshot of every battle callout. Because setups are
 * random, the number/outcome of battles differs per run; the assertion is
 * only that at least one battle happens and that no console/page errors occur.
 * Requires the dev server and writes screenshots to shots/.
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
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') {
    errors.push(msg.text());
    console.log('[console.error]', msg.text());
  }
});
page.on('pageerror', (err) => {
  errors.push(err.message);
  console.log('[pageerror]', err.message);
});

const shot = async (name) => {
  await page.screenshot({ path: `shots/${name}.png` });
  console.log('shot', name);
};
const txt = async (sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();
const currentStatus = async () => (await page.locator('.topbar__status').innerText()).replace(/\s+/g, ' ').trim();
const waitForStatusChange = async (before, timeout = 8000) => {
  await page.waitForFunction(
    (prev) => {
      if (document.querySelector('.modal--gameover')) return true;
      const s = document.querySelector('.topbar__status')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      return s !== prev && s.length > 0;
    },
    before,
    { timeout },
  );
};

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await page.locator('.mode-card--local').click();
await page.waitForTimeout(300);
await page.locator('.choice-card[data-visibility="open"]').click();
await page.waitForSelector('.game');
await page.waitForTimeout(1300);
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(900);
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1300);

let battlesSeen = 0;
let gameEnded = false;
for (let ply = 0; ply < 24 && !gameEnded; ply++) {
  const status = await currentStatus();
  if (status.includes('对局结束') || (await page.locator('.modal--gameover').count()) > 0) {
    gameEnded = true;
    break;
  }
  const side = status.includes('红方') ? 'red' : 'blue';
  const cells = await page.evaluate(
    (s) => [...document.querySelectorAll(`.piece--face.piece--${s}`)].map((el) => Number(el.getAttribute('data-cell'))),
    side,
  );
  let attackPick = null;
  let quietPick = null;
  for (const cell of cells) {
    await page.locator(`.node[data-cell="${cell}"]`).click();
    await page.waitForTimeout(85);
    if ((await page.locator('.node.is-attack').count()) > 0) {
      attackPick = cell;
      break;
    }
    if ((await page.locator('.node.is-legal').count()) > 0 && quietPick === null) quietPick = cell;
    const selected = await page.locator('.piece--selected').count();
    if (selected > 0) {
      await page.locator(`.node[data-cell="${cell}"]`).click();
      await page.waitForTimeout(55);
    }
  }
  const before = await currentStatus();
  if (attackPick !== null) {
    // attackPick is currently selected; choose the enemy target.
    const attackNode = page.locator('.node.is-attack').first();
    const target = Number(await attackNode.getAttribute('data-cell'));
    const selectedKind = await page.locator('.piece--selected').first().getAttribute('data-kind');
    console.log(`ply ${ply + 1}: ${side} ${selectedKind} attacks cell ${target}`);
    await attackNode.click();
    await page.waitForSelector('.battle-callout', { timeout: 6000 });
    await page.waitForTimeout(340);
    const callout = (await txt('.battle-callout')).replace(/\s+/g, ' ');
    console.log('  callout:', callout);
    await shot(`battle-${String(battlesSeen + 1).padStart(2, '0')}-callout`);
    battlesSeen++;
    // Let the callout disappear / turn change or game over modal appear.
    await waitForStatusChange(before, 9000);
    await page.waitForTimeout(250);
    if ((await page.locator('.modal--gameover').count()) > 0) {
      await page.waitForTimeout(700);
      await shot('battle-gameover');
      console.log('game over:', await txt('.gameover__title'), '|', await txt('.gameover__desc'));
      gameEnded = true;
    }
  } else if (quietPick !== null) {
    await page.locator(`.node[data-cell="${quietPick}"]`).click();
    await page.waitForTimeout(80);
    const empties = await page.evaluate(() =>
      [...document.querySelectorAll('.node.is-legal')].map((el) => Number(el.getAttribute('data-cell'))),
    );
    assert.ok(empties.length > 0);
    // Advance toward the enemy back rank, with a hint of randomness.
    empties.sort((a, b) => {
      const ra = Math.floor(a / 5);
      const rb = Math.floor(b / 5);
      return side === 'red' ? ra - rb : rb - ra;
    });
    const topChoices = empties.slice(0, Math.min(2, empties.length));
    const target = topChoices[Math.floor(Math.random() * topChoices.length)];
    if (ply % 4 === 0) console.log(`ply ${ply + 1}: ${side} advances ${quietPick} -> ${target}`);
    await page.locator(`.node[data-cell="${target}"]`).click();
    await waitForStatusChange(before, 8000);
    await page.waitForTimeout(120);
  } else {
    console.log('no legal move found via DOM; stopping');
    break;
  }
}
console.log('battlesSeen:', battlesSeen, 'gameEnded:', gameEnded, 'plies:', await txt('.gameover__stats').catch(() => 'n/a'));
console.log('final log:', await txt('#log-list').catch(() => '(modal covers)'));
assert.ok(battlesSeen >= 1, 'expected at least one battle during the run');
assert.deepEqual(errors, []);
await browser.close();
console.log('VERIFY-BATTLE passed');
