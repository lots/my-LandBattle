/**
 * UI regression: (A) local 暗棋 pass-and-play with curtain handoffs and
 * hidden-info checks; (B) human-vs-AI flow through the real Web Worker.
 * Requires the Vite dev server at http://127.0.0.1:5173 (npm run dev).
 * Screenshots go to shots/; CHROME_PATH overrides the Chrome executable path.
 */
import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--mute-audio'],
});

async function newPage(viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'zh-CN' });
  const page = await context.newPage();
  const errors = [];
  const workers = [];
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
  page.on('worker', (worker) => {
    workers.push(worker.url());
    console.log('[worker]', worker.url());
  });
  return { context, page, errors, workers };
}

async function shot(page, name) {
  await page.screenshot({ path: `shots/${name}.png`, fullPage: false });
  console.log('shot', name);
}
const txt = async (page, sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();
const status = async (page) => (await page.locator('.topbar__status').innerText()).replace(/\s+/g, ' ').trim();

async function openSetup(page, mode, choiceSel) {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.locator(mode === 'local' ? '.mode-card--local' : '.mode-card--ai').click();
  await page.waitForTimeout(400);
  await page.locator(choiceSel).click();
  await page.waitForSelector('.game');
  await page.waitForTimeout(1300);
}

async function selectAnyMovable(page, side, prefer = 'any') {
  const cells = await page.evaluate(
    (s) =>
      [...document.querySelectorAll(`.piece--face.piece--${s}`)].map((el) => Number(el.getAttribute('data-cell'))),
    side,
  );
  let quietPick = null;
  for (const cell of cells) {
    await page.locator(`.node[data-cell="${cell}"]`).click();
    await page.waitForTimeout(110);
    const attacks = await page.locator('.node.is-attack').count();
    const empties = await page.locator('.node.is-legal').count();
    if (attacks > 0 && (prefer === 'attack' || prefer === 'any')) {
      if (prefer !== 'attack') {
        // Keep looking for an attack only if requested; for 'any' just return the first movable.
      }
      return { cell, hasAttack: true };
    }
    if (empties > 0 && !quietPick) {
      quietPick = { cell, hasAttack: false };
      if (prefer === 'any') return quietPick;
    }
    if (quietPick || prefer === 'attack') {
      const selected = await page.locator('.piece--selected').count();
      if (selected > 0) {
        await page.locator(`.node[data-cell="${cell}"]`).click();
        await page.waitForTimeout(70);
      }
      if (prefer === 'any') return quietPick;
    } else {
      const selected = await page.locator('.piece--selected').count();
      if (selected > 0) {
        await page.locator(`.node[data-cell="${cell}"]`).click();
        await page.waitForTimeout(70);
      }
    }
  }
  return quietPick;
}

async function pickAdvancingTarget(page, side) {
  const cells = await page.evaluate(() => [...document.querySelectorAll('.node.is-legal')].map((el) => Number(el.getAttribute('data-cell'))));
  if (cells.length === 0) return null;
  cells.sort((a, b) => {
    const ra = Math.floor(a / 5);
    const rb = Math.floor(b / 5);
    return side === 'red' ? ra - rb : rb - ra;
  });
  return cells[0];
}

// ==========================================================================
// A. Local hidden pass-and-play
// ==========================================================================
{
  const { context, page, errors } = await newPage();
  console.log('\n=== A. LOCAL HIDDEN ===');
  await openSetup(page, 'local', '.choice-card[data-visibility="hidden"]');
  assert.ok((await status(page)).includes('布阵阶段 · 红方'));
  assert.equal(await page.locator('.piece--face').count(), 25);
  await page.locator('[data-action="confirm-setup"]').click();
  await page.waitForSelector('.curtain');
  await page.waitForTimeout(700);
  assert.ok((await txt(page, '.curtain__title')).includes('蓝方'));
  await shot(page, '13-curtain-setup-blue');
  await page.locator('[data-action="dismiss-curtain"]').click();
  await page.waitForTimeout(1200);
  assert.equal(await page.locator('.curtain').count(), 0);
  assert.equal(await page.locator('.piece--face.piece--blue').count(), 25);
  assert.equal(await page.locator('.piece--face.piece--red').count(), 0);
  await shot(page, '14-setup-blue-hidden');
  await page.locator('[data-action="confirm-setup"]').click();
  await page.waitForSelector('.curtain');
  await page.waitForTimeout(600);
  console.log('first curtain title:', await txt(page, '.curtain__title'));
  assert.ok((await txt(page, '.curtain__title')).includes('红方'));
  await shot(page, '15-curtain-first-turn');
  await page.locator('[data-action="dismiss-curtain"]').click();
  await page.waitForTimeout(1200);
  assert.equal(await page.locator('.piece--face.piece--red').count(), 25);
  assert.equal(await page.locator('.piece--face.piece--blue').count(), 0);
  assert.equal(await page.locator('.piece--back.piece--blue').count(), 25);
  await shot(page, '16-dark-red-turn');

  // Red makes a quiet move.
  const redPick = await selectAnyMovable(page, 'red', 'any');
  assert.ok(redPick, 'red should have a movable piece');
  const redTarget = await pickAdvancingTarget(page, 'red');
  assert.ok(redTarget !== null, 'red should have an empty target');
  await page.locator(`.node[data-cell="${redTarget}"]`).click();
  await page.waitForSelector('.curtain', { timeout: 5000 });
  await page.waitForTimeout(550);
  const turn2Title = await txt(page, '.curtain__title');
  console.log('turn-2 curtain title:', turn2Title);
  assert.ok(turn2Title.includes('蓝方'));
  await shot(page, '17-curtain-blue-turn');
  await page.locator('[data-action="dismiss-curtain"]').click();
  await page.waitForTimeout(1000);
  assert.equal(await page.locator('.piece--face.piece--blue').count(), 25);
  assert.equal(await page.locator('.piece--face.piece--red').count(), 0, 'quiet move should not reveal the red mover');
  await shot(page, '18-dark-blue-turn');

  // Blue makes a quiet or attacking move.
  const bluePick = await selectAnyMovable(page, 'blue', 'any');
  assert.ok(bluePick, 'blue should have a movable piece');
  const blueTarget = await pickAdvancingTarget(page, 'blue');
  assert.ok(blueTarget !== null);
  await page.locator(`.node[data-cell="${blueTarget}"]`).click();
  if (bluePick.hasAttack && (await page.locator('.node.is-attack').count()) === 0) {
    // not used; marker snapshot no longer present after move
  }
  await page.waitForSelector('.curtain', { timeout: 6000 });
  await page.waitForTimeout(500);
  console.log('after blue move curtain:', await txt(page, '.curtain__title'));
  assert.ok((await txt(page, '.curtain__title')).includes('红方'));
  await page.locator('[data-action="dismiss-curtain"]').click();
  await page.waitForTimeout(900);
  console.log('dark battle log:', await txt(page, '#log-list'));
  const leaked = await page.evaluate(() => {
    const pieces = [...document.querySelectorAll('.piece--back.piece--blue')];
    return pieces.some((el) => el.hasAttribute('data-kind') || el.textContent.includes('司令'));
  });
  assert.equal(leaked, false, 'a back-facing piece must not expose its kind');
  await shot(page, '19-dark-after-two-moves');

  assert.deepEqual(errors, []);
  await context.close();
  console.log('LOCAL-HIDDEN passed');
}

// ==========================================================================
// B. Human vs AI
// ==========================================================================
{
  const { context, page, errors, workers } = await newPage();
  console.log('\n=== B. HUMAN VS AI ===');
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.locator('.mode-card--ai').click();
  await page.waitForTimeout(500);
  await shot(page, '20-ai-options');
  assert.equal(await page.locator('.ai-card').count(), 3);
  await page.locator('.ai-card[data-difficulty="veteran"]').click();
  await page.waitForSelector('.game');
  await page.waitForTimeout(1300);
  assert.ok((await status(page)).includes('布阵阶段 · 红方'));
  assert.equal(await page.locator('.piece--face.piece--red').count(), 25);
  assert.equal(await page.locator('.piece--back.piece--blue').count(), 25);
  assert.equal(await page.locator('.piece--face.piece--blue').count(), 0);
  await shot(page, '21-ai-setup');
  await page.locator('[data-action="confirm-setup"]').click();
  await page.waitForTimeout(1200);
  assert.ok((await status(page)).includes('红方行棋'));
  console.log('turn title:', await txt(page, '.turn-title'));
  assert.equal(await page.locator('.piece--face.piece--blue').count(), 0);
  assert.equal(await page.locator('.piece--back.piece--blue').count(), 25);
  await shot(page, '22-ai-battle-start');

  // Human selects a red piece and makes a quiet move if possible.
  const pick = await selectAnyMovable(page, 'red', 'any');
  assert.ok(pick, 'human should have a legal move');
  const legalCount = await page.locator('.node.is-legal').count();
  console.log('human pick', pick, 'legal empties', legalCount, 'attacks', await page.locator('.node.is-attack').count());
  assert.ok(legalCount > 0, 'expected at least one empty target in the opening');
  const target = await pickAdvancingTarget(page, 'red');
  assert.ok(target !== null);
  await page.locator(`.node[data-cell="${target}"]`).click();
  // AI should start thinking.
  await page.waitForSelector('.thinking-bars', { timeout: 5000 });
  await page.waitForTimeout(250);
  console.log('thinking title:', await txt(page, '.turn-title'));
  assert.ok((await txt(page, '.turn-title')).includes('蓝方'));
  await shot(page, '23-ai-thinking');
  // Wait for the AI worker response and the turn to come back to red.
  await page.waitForFunction(
    () => {
      const st = document.querySelector('.topbar__status')?.textContent ?? '';
      return !document.querySelector('.thinking-bars') && st.includes('红方行棋');
    },
    null,
    { timeout: 20000 },
  );
  await page.waitForTimeout(350);
  assert.ok((await status(page)).includes('红方行棋'));
  console.log('after AI log:', await txt(page, '#log-list'));
  assert.ok((await txt(page, '#log-list')).includes('蓝方'), 'AI move should be logged');
  assert.ok(workers.length > 0, 'AI worker should have started');
  await shot(page, '24-ai-after-response');
  assert.deepEqual(errors, []);
  await context.close();
  console.log('HUMAN-VS-AI passed');
}

await browser.close();
console.log('\nALL FLOW CHECKS PASSED');
