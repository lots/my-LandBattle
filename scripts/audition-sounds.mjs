/**
 * Sound audition launcher — `npm run test:sound`.
 *
 * Starts Vite, opens sound-test.html in a visible Chrome window and clicks
 * "Play all": every SoundKit recipe is played once, three seconds apart, so you
 * can listen to all of them. Unlike scripts/verify*.mjs this script must NOT
 * mute audio — Playwright adds `--mute-audio` by default, so it is removed
 * with `ignoreDefaultArgs`. Set CHROME_PATH if Chrome is not in a standard
 * location.
 */
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);
const executablePath = candidates.find((path) => existsSync(path));

let server;
let browser;
try {
  server = await createServer({
    server: { host: '127.0.0.1', port: 5173 },
    logLevel: 'error',
  });
  await server.listen();
  const base = server.resolvedUrls?.local?.[0];
  if (!base) throw new Error('Vite dev server did not report a local URL');
  const url = new URL('sound-test.html', base).href;

  console.log(`Sound audition page: ${url}`);
  console.log('Opening Chrome — turn your speakers on.\n');

  browser = await chromium.launch({
    // Visible browser with sound by default; SOUND_TEST_HEADLESS=1 is only for
    // non-interactive checks of the launcher itself.
    headless: process.env.SOUND_TEST_HEADLESS === '1',
    ...(executablePath ? { executablePath } : { channel: 'chrome' }),
    ignoreDefaultArgs: ['--mute-audio'],
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.startsWith('[sound-test]')) console.log(`  ${text.replace('[sound-test]', '•')}`);
  });
  page.on('pageerror', (error) => console.error('Page error:', error.message));

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('#play-all').waitFor({ state: 'visible' });
  await page.locator('#play-all').click();
  await page.waitForFunction(() => document.body.dataset.auditionState === 'done', null, {
    timeout: 90000,
  });
  await page.waitForTimeout(500);
  console.log('\nAll 15 effects played — three seconds each.');
} catch (error) {
  console.error('\nSound audition failed:', error instanceof Error ? error.message : error);
  if (!executablePath) {
    console.error('Google Chrome was not found automatically. Install Chrome or set CHROME_PATH.');
  }
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
}
