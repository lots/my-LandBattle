/**
 * Launch splash screen (markup in index.html, styles in styles/splash.css).
 *
 * The poster stays in front of the already-mounted app for two seconds, then
 * fades away to reveal the home screen. A click/tap anywhere on it (or
 * Enter/Space/Escape while focused) dismisses it early. Runs once per page
 * load; navigating back to the home screen later does not replay it.
 */

/** How long the splash stays up before automatically continuing. */
export const SPLASH_MS = 5000;
/** Keep in sync with `.splash` transition duration in splash.css. */
const SPLASH_FADE_MS = 340;

/** Immediately remove the launch poster for direct sample-watch links. */
export function skipSplash(): void {
  document.getElementById('splash')?.remove();
  document.documentElement.classList.remove('splash-active');
}

export function initSplash(onDismissed?: () => void): void {
  const splash = document.getElementById('splash');
  if (!splash) {
    onDismissed?.();
    return;
  }

  document.documentElement.classList.add('splash-active');
  let dismissed = false;

  const dismiss = (): void => {
    if (dismissed) return;
    dismissed = true;
    window.clearTimeout(autoTimer);
    splash.classList.add('splash--hiding');
    splash.setAttribute('aria-hidden', 'true');
    splash.removeAttribute('tabindex');
    document.documentElement.classList.remove('splash-active');
    window.setTimeout(() => {
      splash.remove();
      onDismissed?.();
    }, SPLASH_FADE_MS);
  };

  const autoTimer = window.setTimeout(dismiss, SPLASH_MS);
  // pointerdown rather than click so touch devices proceed on finger-down,
  // without waiting for the synthetic click that follows a tap.
  splash.addEventListener('pointerdown', dismiss, { passive: true });
  splash.addEventListener('click', dismiss);
  splash.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
      event.preventDefault();
      dismiss();
    }
  });
}
