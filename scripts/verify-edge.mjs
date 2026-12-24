/**
 * UI edge-case regression:
 * (C) local 暗棋 battle reveals the attacker/defender appropriately and hidden
 * pieces carry no kind in the DOM; (D) resigning while the AI is thinking must
 * not be overwritten by the late Worker reply, and rematch starts a new setup.
 * Requires the dev server at http://127.0.0.1:5173.
 */
import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--mute-audio'],
});

async function makePage() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  return { context, page, errors };
}
const txt = async (page, sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();
const shot = async (page, name) => {
  await page.screenshot({ path: `shots/${name}.png` });
  console.log('shot', name);
};

// ==========================================================================
// Hidden-mode battle: after the clash the opponent should see revealed pieces.
// ==========================================================================
{
  console.log('\n=== C. DARK BATTLE ===');
  const { context, page, errors } = await makePage();
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.locator('.mode-card--local').click();
  await page.waitForTimeout(300);
  await page.locator('.choice-card[data-visibility="hidden"]').click();
  await page.waitForSelector('.game');
  await page.waitForTimeout(1300);
  await page.locator('[data-action="confirm-setup"]').click();
  await page.waitForSelector('.curtain');
  await page.locator('[data-action="dismiss-curtain"]').click();
  await page.waitForTimeout(1300);
  await page.locator('[data-action="confirm-setup"]').click();
  await page.waitForSelector('.curtain');
  await page.locator('[data-action="dismiss-curtain"]').click();
  await page.waitForTimeout(1300);
  assert.equal(await page.locator('.piece--face.piece--blue').count(), 0);

  const redCells = await page.evaluate(() =>
    [...document.querySelectorAll('.piece--face.piece--red')].map((el) => Number(el.getAttribute('data-cell'))),
  );
  let picked = null;
  let attackerKind = null;
  for (const cell of redCells) {
    await page.locator(`.node[data-cell="${cell}"]`).click();
    await page.waitForTimeout(90);
    if ((await page.locator('.node.is-attack').count()) > 0) {
      picked = cell;
      attackerKind = await page.locator('.piece--selected').first().getAttribute('data-kind');
      break;
    }
    if ((await page.locator('.piece--selected').count()) > 0) {
      await page.locator(`.node[data-cell="${cell}"]`).click();
      await page.waitForTimeout(50);
    }
  }
  assert.ok(picked !== null, 'red should have an attack at the front line');
  const targetBack = page.locator('.node.is-attack').first();
  const targetCell = Number(await targetBack.getAttribute('data-cell'));
  assert.equal(await page.locator(`.piece--back[data-cell="${targetCell}"]`).count(), 1);
  assert.equal(await page.locator(`.piece[data-cell="${targetCell}"][data-kind]`).count(), 0, 'hidden defender must not expose data-kind');
  await targetBack.click();
  await page.waitForSelector('.battle-callout', { timeout: 6000 });
  await page.waitForTimeout(350);
  const callout = await txt(page, '.battle-callout');
  console.log('dark clash:', attackerKind, '→', callout);
  await shot(page, '25-dark-battle-callout');
  // Let the mover's view rest for a moment, then the curtain must appear.
  await page.waitForSelector('.curtain', { timeout: 7000 });
  await page.waitForTimeout(500);
  assert.ok((await txt(page, '.curtain__title')).includes('蓝方'));
  await shot(page, '26-dark-curtain-after-battle');
  await page.locator('[data-action="dismiss-curtain"]').click();
  await page.waitForTimeout(1100);
  const blueFaces = await page.locator('.piece--face.piece--blue').count();
  const redFaces = await page.locator('.piece--face.piece--red').count();
  const redBacks = await page.locator('.piece--back.piece--red').count();
  console.log('blue view after clash:', { blueFaces, redFaces, redBacks, log: await txt(page, '#log-list') });
  await shot(page, '27-dark-blue-after-battle');
  // The moving red attacker was exposed by the fight. If it survived it must
  // now be face-up for blue; if red won, at least one red face must be visible.
  if (/红方.*击败/.test(callout)) {
    assert.ok(redFaces >= 1, 'revealed red attacker should be visible to blue');
  }
  const leak = await page.evaluate(() =>
    [...document.querySelectorAll('.piece--back')].some((el) => el.hasAttribute('data-kind') || el.hasAttribute('data-side-kind')),
  );
  assert.equal(leak, false);
  assert.deepEqual(errors, []);
  await context.close();
  console.log('DARK-BATTLE passed');
}

// ==========================================================================
// Resigning while the AI is thinking must win cleanly, then rematch.
// ==========================================================================
{
  console.log('\n=== D. RESIGN DURING AI THINKING + REMATCH ===');
  const { context, page, errors } = await makePage();
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.locator('.mode-card--ai').click();
  await page.waitForTimeout(300);
  await page.locator('.ai-card[data-difficulty="veteran"]').click();
  await page.waitForSelector('.game');
  await page.waitForTimeout(1300);
  await page.locator('[data-action="confirm-setup"]').click();
  await page.waitForTimeout(1200);
  // Find a red piece with an empty legal target and move.
  const redCells = await page.evaluate(() =>
    [...document.querySelectorAll('.piece--face.piece--red')].map((el) => Number(el.getAttribute('data-cell'))),
  );
  let moved = false;
  for (const cell of redCells) {
    await page.locator(`.node[data-cell="${cell}"]`).click();
    await page.waitForTimeout(80);
    if ((await page.locator('.node.is-legal').count()) > 0) {
      await page.locator('.node.is-legal').first().click();
      moved = true;
      break;
    }
    if ((await page.locator('.piece--selected').count()) > 0) {
      await page.locator(`.node[data-cell="${cell}"]`).click();
      await page.waitForTimeout(40);
    }
  }
  assert.ok(moved);
  await page.waitForSelector('.thinking-bars', { timeout: 5000 });
  console.log('AI thinking; resigning now');
  await page.locator('[data-action="request-resign"]').first().click();
  await page.waitForSelector('.modal--confirm');
  await page.locator('[data-action="confirm-resign"]').click();
  await page.waitForTimeout(2700);
  assert.equal(await page.locator('.modal--gameover').count(), 1, 'game over modal must still be open after the AI worker resolves');
  assert.ok((await txt(page, '.gameover__title')).includes('惜败'));
  assert.equal(await page.locator('.thinking-bars').count(), 0);
  console.log('after resign:', await txt(page, '.topbar__status'), '|', await txt(page, '.gameover__title'));
  await shot(page, '28-ai-resigned-while-thinking');
  // Rematch should start a fresh setup with the same mode and difficulty.
  await page.locator('[data-action="rematch"]').click();
  await page.waitForTimeout(1300);
  assert.equal(await page.locator('.modal').count(), 0);
  assert.ok((await txt(page, '.topbar__status')).includes('布阵阶段 · 红方'));
  assert.equal(await page.locator('.piece--face.piece--red').count(), 25);
  await shot(page, '29-rematch-setup');
  assert.deepEqual(errors, []);
  await context.close();
  console.log('RESIGN-RACE + REMATCH passed');
}

await browser.close();
console.log('\nEDGE CHECKS PASSED');
