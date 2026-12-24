/**
 * UI regression: 390×844 phone layout (home, rules modal, local options,
 * setup, battle, sidebars) and 1024×768 three-column layout. Checks document
 * horizontal overflow, takes screenshots and verifies mobile scroll resets to
 * the top after phase changes. Requires dev server at 127.0.0.1:5173.
 */
import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--mute-audio'],
});

const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'zh-CN' });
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
const shot = async (name, fullPage = false) => {
  await page.screenshot({ path: `shots/${name}.png`, fullPage });
  console.log('shot', name);
};
const noOverflowX = async (label) => {
  const info = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  console.log(label, 'scrollWidth', info.sw, 'innerWidth', info.iw);
  if (info.sw > info.iw + 1) {
    const offenders = await page.evaluate(() => {
      const iw = window.innerWidth;
      const all = [...document.querySelectorAll('body *')]
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { tag: el.tagName, cls: el.className && typeof el.className === 'string' ? el.className.slice(0, 80) : '', left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) };
        })
        .filter((x) => x.right > iw - 4 || x.left < 2);
      return {
        maxRight: Math.max(...all.map((x) => x.right)),
        items: all.sort((a, b) => b.right - a.right).slice(0, 12),
        doc: { de: document.documentElement.scrollWidth, body: document.body.scrollWidth, deClient: document.documentElement.clientWidth },
      };
    });
    console.log('offenders', offenders);
  }
  assert.ok(info.sw <= info.iw + 1, `${label} should not overflow horizontally`);
};

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(950);
await noOverflowX('mobile home');
await shot('m01-home', false);
await shot('m02-home-full', true);

// Rules dialog on a phone.
await page.locator('.home__nav [data-action="open-rules"]').click();
await page.waitForTimeout(500);
await noOverflowX('mobile rules');
await shot('m03-rules');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

// Start a local open game on mobile.
await page.locator('.mode-card--local').click();
await page.waitForTimeout(450);
await noOverflowX('mobile local options');
await shot('m04-local-options');
await page.locator('.choice-card[data-visibility="open"]').click();
await page.waitForSelector('.game');
await page.waitForTimeout(1400);
await noOverflowX('mobile setup');
await shot('m05-setup-top');
await shot('m06-setup-full', true);

// Scroll to the board's bottom-action positions and confirm both sides.
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1300);
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1400);
const mobileScroll = await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }));
console.log('mobile scroll after starting battle:', mobileScroll);
assert.equal(mobileScroll.y, 0, 'the board should be visible from the top after a phase change on mobile');
await noOverflowX('mobile battle');
await shot('m07-battle-top');
// Bring the left panel (turn + controls) into view for a screenshot.
await page.evaluate(() => document.querySelector('.sidebar--left')?.scrollIntoView({ block: 'start' }));
await page.waitForTimeout(350);
await shot('m08-battle-panels');

// Mid-size tablet-ish viewport: 1024 x 768.
const context2 = await browser.newContext({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1, locale: 'zh-CN' });
const page2 = await context2.newPage();
await page2.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page2.waitForTimeout(500);
await page2.locator('.mode-card--local').click();
await page2.waitForTimeout(300);
await page2.locator('.choice-card[data-visibility="open"]').click();
await page2.waitForSelector('.game');
await page2.waitForTimeout(1400);
const info2 = await page2.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, sh: document.documentElement.scrollHeight, ih: window.innerHeight }));
console.log('1024x768 layout', info2);
await page2.screenshot({ path: 'shots/t01-1024-setup.png' });
await page2.locator('[data-action="confirm-setup"]').click();
await page2.waitForTimeout(1000);
await page2.locator('[data-action="confirm-setup"]').click();
await page2.waitForTimeout(1300);
await page2.screenshot({ path: 'shots/t02-1024-battle.png' });

assert.deepEqual(errors, []);
await browser.close();
console.log('RESPONSIVE CHECKS PASSED');
