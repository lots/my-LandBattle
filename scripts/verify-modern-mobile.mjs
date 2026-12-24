/**
 * Modern Rules mobile check (390×844): option dialog picker, modern setup,
 * battle health bars, field manual's Modern section — no horizontal overflow.
 */
import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--mute-audio'],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  locale: 'zh-CN',
});
const page = await context.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(e.message));
const overflow = async (label) => {
  const result = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
  }));
  console.log('mobile', label, result);
  assert.ok(result.sw <= result.iw, `${label} has horizontal overflow ${result.sw} > ${result.iw}`);
};
const shot = async (name, fullPage = false) => {
  await page.screenshot({ path: `shots/${name}.png`, fullPage });
  console.log('shot', name);
};

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await page.locator('.mode-card--local').click();
await page.waitForTimeout(450);
await overflow('modern options');
assert.equal(await page.locator('.ruleset-option').count(), 2);
await page.locator('.ruleset-option[data-ruleset="modern"]').click();
await page.waitForTimeout(220);
const picker = await page.locator('.ruleset-picker').boundingBox();
assert.ok(picker && picker.width <= 390);
await shot('m30-modern-mobile-options');
await page.locator('.choice-card[data-visibility="open"]').click();
await page.waitForSelector('.game');
await page.waitForTimeout(1400);
await overflow('modern setup');
assert.equal(await page.locator('.piece--has-hp').count(), 19);
await shot('m31-modern-mobile-setup');
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1000);
await page.locator('[data-action="confirm-setup"]').click();
await page.waitForTimeout(1400);
await overflow('modern battle');
assert.equal(await page.locator('.piece--has-hp').count(), 38);
await shot('m32-modern-mobile-battle');

// Field manual, scrolled to the Modern section.
await page.locator('[data-action="open-rules"]').last().click();
await page.waitForTimeout(450);
await overflow('modern rules modal');
await page.evaluate(() => {
  const modal = document.querySelector('.modal--rules');
  if (modal) modal.scrollTop = modal.scrollHeight;
});
await page.waitForTimeout(250);
await shot('m33-modern-mobile-rules');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
assert.deepEqual(errors, []);
await browser.close();
console.log('MODERN MOBILE CHECKS PASSED');
