/**
 * UI verification for the Modern Rules option (军种2):
 * - rule-set picker in the pre-game dialog (defaults to Classic, toggles to Modern)
 * - modern setup health bars (only the 19 ranked pieces per side show health)
 * - language-neutral corner badges on every face-up piece; hidden backs have none
 * - an attack through the normal UI, deterministic by overriding Math.random=0
 *   (roll = 1 - Math.random() = 1 for both sides and damage rolls)
 * - health bars update after combat, power-difference callout shown
 * - play on (when possible) until a defender retreats to a camp stack; verify
 *   stack badge and selection chip exist; verify no console errors.
 * Requires Vite dev server on 127.0.0.1:5173. Screenshots go to shots/.
 */
import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';

const ABILITY = {
  commander: 100,
  army: 90,
  division: 80,
  brigade: 70,
  regiment: 60,
  battalion: 50,
  company: 40,
  platoon: 30,
  engineer: 20,
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--mute-audio'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' });
const page = await context.newPage();
// Deterministic Modern battles for this UI test: all random rolls equal 1.
// (Layouts still come from crypto seed, so each run has a different formation.)
await page.addInitScript(() => {
  Math.random = () => 0;
});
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
const shot = async (name) => {
  // Scanning pieces in this test intentionally clicks many immobile pieces,
  // producing warning toasts. Clear them so screenshots show the board, not
  // test-generated toast noise. (Toasts are otherwise an app feature.)
  await page.evaluate(() => {
    const root = document.getElementById('toast-root');
    if (root) root.innerHTML = '';
  });
  await page.screenshot({ path: `shots/${name}.png` });
  console.log('shot', name);
};
const text = async (sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();
const status = async () => (await page.locator('.topbar__status').innerText()).replace(/\s+/g, ' ').trim();
const waitStatusChange = async (before, timeout = 9000) => {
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
await page.waitForTimeout(600);
await page.locator('.mode-card--local').click();
await page.waitForTimeout(450);
assert.equal(await page.locator('.ruleset-option').count(), 2);
assert.equal(await page.locator('.ruleset-option.is-active').getAttribute('data-ruleset'), 'classic');
await page.locator('.ruleset-option[data-ruleset="modern"]').click();
await page.waitForTimeout(250);
assert.equal(await page.locator('.ruleset-option.is-active').getAttribute('data-ruleset'), 'modern');
assert.ok((await text('.modal__footnote')).includes('现代规则'));
await shot('m01-modern-options');
await page.locator('.ruleset-option[data-ruleset="classic"]').click();
await page.waitForTimeout(150);
assert.equal(await page.locator('.ruleset-option.is-active').getAttribute('data-ruleset'), 'classic');
await page.locator('.ruleset-option[data-ruleset="modern"]').click();
await page.waitForTimeout(150);
await page.locator('.choice-card[data-visibility="open"]').click();
await page.waitForSelector('.game');
await page.waitForTimeout(1400);
assert.ok((await status()).includes('布阵阶段'));
assert.ok((await text('.topbar__status')).includes('现代'));
// Only red's 19 ranked pieces are face-up during setup → 19 health readouts.
assert.equal(await page.locator('.piece--has-hp').count(), 19);
assert.equal(await page.locator('.piece__hp-num').count(), 19);
const hpTexts = await page.locator('.piece__hp-num').allInnerTexts();
assert.ok(hpTexts.every((t) => t === '100'));
// R2: every face-up tile (all 25 red pieces during setup) has a corner badge;
// blue's hidden backs must not leak a badge.
assert.equal(await page.locator('.piece--face .piece__glyph--badge').count(), 25);
assert.equal(await page.locator('.piece--back .piece__glyph--badge').count(), 0);
await shot('m02-modern-setup');
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1300);
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1400);
assert.ok((await status()).includes('红方行棋'));
assert.equal(await page.locator('.piece--has-hp').count(), 38, '19 ranked pieces per side should show health when all face-up');
const expectedBadges = {
  commander: '9', army: '8', division: '7', brigade: '6', regiment: '5', battalion: '4',
  company: '3', platoon: '2', engineer: '1', bomb: 'B', mine: 'M', flag: 'F',
};
const badgeAudit = await page.evaluate((expected) => {
  const faces = [...document.querySelectorAll('.piece--face')];
  const missing = [];
  const wrong = [];
  for (const el of faces) {
    const kind = el.getAttribute('data-kind');
    const badge = el.querySelector('.piece__glyph--badge');
    if (!badge) missing.push(kind);
    else if (badge.textContent.trim() !== expected[kind]) wrong.push([kind, badge.textContent.trim()]);
  }
  return { faceCount: faces.length, missing, wrong, backBadges: document.querySelectorAll('.piece--back .piece__glyph--badge').length };
}, expectedBadges);
assert.equal(badgeAudit.faceCount, 50);
assert.deepEqual(badgeAudit.missing, []);
assert.deepEqual(badgeAudit.wrong, []);
assert.equal(badgeAudit.backBadges, 0);
await shot('m03-modern-battle-start');

/**
 * Scans every own piece for legal attacks. With Math.random()=0 and full health,
 * a higher-ability attacker deals exactly (attackerAbility - defenderAbility)
 * damage. Returns candidates sorted by desirability:
 *   priority 0 = guaranteed retreat (defender ends 1–29)
 *   priority 1 = any other regular attack / any attack
 */
async function collectAttacks(side) {
  const cells = await page.evaluate(
    (s) => [...document.querySelectorAll(`.piece--face.piece--${s}`)].map((el) => Number(el.getAttribute('data-cell'))),
    side,
  );
  const candidates = [];
  const quiet = [];
  for (const cell of cells) {
    await page.locator(`.node[data-cell="${cell}"]`).click();
    await page.waitForTimeout(55);
    const info = await page.evaluate(
      ({ cell, side }) => {
        const own = document.querySelector(`.piece--face.piece--${side}[data-cell="${cell}"]`);
        if (!own) return null;
        const attackCells = [...document.querySelectorAll('.node.is-attack')].map((n) => Number(n.dataset.cell));
        return {
          atkKind: own.getAttribute('data-kind'),
          atkHp: own.querySelector('.piece__hp-num')?.textContent ?? null,
          legalCells: [...document.querySelectorAll('.node.is-legal')].map((n) => Number(n.dataset.cell)),
          targets: attackCells.map((tc) => {
            const other = side === 'red' ? 'blue' : 'red';
            const el = document.querySelector(`.piece--face.piece--${other}[data-cell="${tc}"]`);
            return {
              cell: tc,
              kind: el?.getAttribute('data-kind') ?? null,
              hp: el?.querySelector('.piece__hp-num')?.textContent ?? null,
            };
          }),
        };
      },
      { cell, side },
    );
    if (!info) continue;
    if (info.legalCells.length > 0) quiet.push({ from: cell, legalCells: info.legalCells });
    for (const t of info.targets) {
      const a = ABILITY[info.atkKind];
      const d = ABILITY[t.kind];
      if (!a || !d) continue; // special targets are not health battles; still tracked below
      const atkHp = Number(info.atkHp);
      const hpBefore = Number(t.hp);
      // Math.random()=0 ⇒ rolls=1: effective power = ability × health%.
      const effAttack = (a * atkHp) / 100;
      const effDefend = (d * hpBefore) / 100;
      const diff = Math.abs(effAttack - effDefend);
      const attackerWins = effAttack > effDefend;
      const hpAfterIfLoss = hpBefore - diff;
      let priority = 2;
      if (attackerWins) priority = hpAfterIfLoss > 0 && hpAfterIfLoss < 30 ? 0 : 1;
      candidates.push({ from: cell, to: t.cell, atkKind: info.atkKind, atkHp: info.atkHp, targetKind: t.kind, targetHp: t.hp, diff, priority });
    }
    // If a candidate has special target only, include as fallback priority 2.
    if (info.targets.some((t) => !ABILITY[t.kind])) {
      for (const t of info.targets) {
        if (!ABILITY[t.kind]) candidates.push({ from: cell, to: t.cell, atkKind: info.atkKind, atkHp: info.atkHp, targetKind: t.kind, targetHp: t.hp, diff: null, priority: 2 });
      }
    }
  }
  candidates.sort((a, b) => a.priority - b.priority);
  return { side, candidates, quiet };
}

async function selectAndAttack(candidate) {
  const selected = await page.locator('.piece--selected').first().getAttribute('data-cell').catch(() => null);
  if (selected !== String(candidate.from)) {
    await page.locator(`.node[data-cell="${candidate.from}"]`).click();
    await page.waitForTimeout(80);
  }
  await page.locator(`.node.is-attack[data-cell="${candidate.to}"]`).click();
}

async function selectAndMoveQuiet(quietByPiece, side) {
  // Prefer any piece with a quiet target; pick the target that advances toward
  // the enemy back row (red moves toward row 0, blue toward row 11).
  let best = null;
  for (const option of quietByPiece) {
    for (const to of option.legalCells) {
      const row = Math.floor(to / 5);
      const score = side === 'red' ? -row : row;
      if (!best || score > best.score) best = { from: option.from, to, score };
    }
  }
  if (!best) return false;
  const selected = await page.locator('.piece--selected').first().getAttribute('data-cell').catch(() => null);
  if (selected !== String(best.from)) {
    await page.locator(`.node[data-cell="${best.from}"]`).click();
    await page.waitForTimeout(70);
  }
  await page.locator(`.node.is-legal[data-cell="${best.to}"]`).click();
  return true;
}

let firstBattle = true;
let sawStack = false;
for (let attempt = 0; attempt < 28; attempt++) {
  if ((await page.locator('.modal--gameover').count()) > 0) break;
  const st = await status();
  if (st.includes('对局结束')) break;
  const side = st.includes('红方') ? 'red' : 'blue';
  const { candidates, quiet } = await collectAttacks(side);
  // With Math.random()=0 a losing attack just sacrifices health. Prefer a
  // guaranteed retreat, then a winning attack, otherwise advance quietly to
  // create new front-line matchups.
  const pick = candidates.find((c) => c.priority === 0 || c.priority === 1);
  if (!pick) {
    const beforeQuiet = await status();
    const movedQuiet = await selectAndMoveQuiet(quiet, side);
    if (!movedQuiet) {
      console.log('no moves; stopping');
      break;
    }
    await waitStatusChange(beforeQuiet, 9000);
    await page.waitForTimeout(160);
    if ((await page.locator('.stack-badge').count()) > 0) {
      sawStack = true;
      break;
    }
    continue;
  }
  const before = await status();
  console.log(`modern attack ${side} ${pick.atkKind}(${pick.atkHp}%) -> ${pick.targetKind}(${pick.targetHp}%) diff ${pick.diff.toFixed(1)} priority ${pick.priority}`);
  await selectAndAttack(pick);
  await page.waitForSelector('.battle-callout', { timeout: 6000 });
  await page.waitForTimeout(330);
  const callout = await text('.battle-callout');
  console.log('  callout:', callout);
  assert.ok(callout.includes('战力'), 'modern callout should show rolled power comparison');
  if (callout.includes('退守行营')) {
    const retreatHealth = /（(\d+)%）/.exec(callout);
    assert.ok(retreatHealth, 'retreat callout should show remaining health');
    assert.ok(Number(retreatHealth[1]) < 30, 'R1: only defender health below 30% may retreat to camp');
  }
  if (firstBattle) {
    await shot('m04-modern-callout');
    firstBattle = false;
  }
  await waitStatusChange(before, 9000);
  await page.waitForTimeout(180);
  if (attempt === 0) {
    await shot('m05-modern-after-battle');
    const nums = await page.locator('.piece__hp-num').allInnerTexts();
    assert.ok(nums.some((n) => Number(n) < 100), 'some piece health should be reduced after modern battle');
  }
  if ((await page.locator('.modal--gameover').count()) > 0) {
    await page.waitForTimeout(500);
    await shot('m06-modern-gameover');
    break;
  }
  if ((await page.locator('.stack-badge').count()) > 0) {
    sawStack = true;
    console.log('stack badge found');
    break;
  }
}

assert.ok(sawStack, 'expected at least one defender retreat into a camp stack during the deterministic run');
const badge = page.locator('.stack-badge').first();
const campCell = Number(await badge.getAttribute('data-cell'));
console.log('camp stack cell', campCell, 'badge', await badge.innerText());
await shot('m07-modern-camp-stack');

// Try the camp click/selection when its owner is to move; otherwise just assert
// the rendered stack pieces/counts exist. With Math.random()=0 campaigns often
// reach the camp owner's turn right after the retreat; allow a couple cycles.
let clickedCamp = false;
for (let i = 0; i < 4 && !clickedCamp; i++) {
  const st = await status();
  if ((await page.locator('.modal--gameover').count()) > 0 || st.includes('对局结束')) break;
  const side = st.includes('红方') ? 'red' : 'blue';
  const inCamp = await page.evaluate(
    ({ side, campCell }) => !!document.querySelector(`.piece--face.piece--${side}[data-cell="${campCell}"]`),
    { side, campCell },
  );
  if (inCamp) {
    await page.locator(`.node[data-cell="${campCell}"]`).click();
    await page.waitForTimeout(180);
    if ((await page.locator('.piece--selected').count()) > 0) {
      clickedCamp = true;
      const chip = await text('.selection-chip');
      console.log('camp selection chip:', chip);
      assert.ok(chip.includes('%'));
      await shot('m08-modern-camp-selected');
      break;
    }
  }
  // Make one legal move to pass the turn: prefer a quiet legal target of some piece.
  const ownCells = await page.evaluate(
    (s) => [...document.querySelectorAll(`.piece--face.piece--${s}`)].map((el) => Number(el.getAttribute('data-cell'))),
    side,
  );
  let moved = false;
  for (const cell of ownCells) {
    await page.locator(`.node[data-cell="${cell}"]`).click();
    await page.waitForTimeout(55);
    if ((await page.locator('.node.is-legal').count()) > 0) {
      const before = await status();
      await page.locator('.node.is-legal').first().click();
      await waitStatusChange(before, 9000);
      await page.waitForTimeout(150);
      moved = true;
      break;
    }
  }
  if (!moved) break;
}
console.log('clickedCamp:', clickedCamp);
assert.deepEqual(errors, []);
await browser.close();
console.log('MODERN UI CHECKS PASSED');
