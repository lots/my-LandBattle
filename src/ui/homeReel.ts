/**
 * Home screen field reel — five short battle clips played as a random,
 * hands-off backdrop on the landing page.
 *
 * Behaviour:
 *  - Pick one clip at random when the home screen appears (never the clip that
 *    was showing before a re-render, so language switches don't show the same
 *    clip twice in a row).
 *  - Let it play once, silently. When `ended` fires, hold the final frame for
 *    exactly `HOME_REEL_GAP_MS` (2 s), then pick another clip and start it.
 *  - Only one video element exists and only the current clip is fetched;
 *    switching replaces `video.src` rather than preloading all five files.
 *  - `prefers-reduced-motion` and load failures simply leave the existing
 *    static `.home::before` artwork visible. No JS is needed for that fallback.
 *
 * The markup lives in `App.homeMarkup()`; this module only drives it. CSS
 * classes (`is-ready`, `is-gap`, `home__reel-failed`) are defined in home.css.
 */

export interface HomeReelClip {
  id: string;
  /** Path relative to the document base, so Vite's `base: './'` builds work. */
  src: string;
  poster: string;
}

export interface HomeReelCopy {
  label: string;
  titles: readonly string[];
}

/** A clip plays for 4 s, then the viewer waits 2 s before the next one starts. */
export const HOME_REEL_GAP_MS = 2000;

export const HOME_REEL_CLIPS: readonly HomeReelClip[] = [
  { id: 'mortar', src: 'media/home-reel/01-mortar-strike.mp4', poster: 'media/home-reel/01-mortar-strike.jpg' },
  { id: 'tank', src: 'media/home-reel/02-tank-hit.mp4', poster: 'media/home-reel/02-tank-hit.jpg' },
  { id: 'aerial', src: 'media/home-reel/03-aerial-bomb.mp4', poster: 'media/home-reel/03-aerial-bomb.jpg' },
  { id: 'dusk', src: 'media/home-reel/04-dusk-barrage.mp4', poster: 'media/home-reel/04-dusk-barrage.jpg' },
  { id: 'depot', src: 'media/home-reel/05-ammo-dump.mp4', poster: 'media/home-reel/05-ammo-dump.jpg' },
] as const;

let activeCleanup: (() => void) | null = null;
let lastPickedIndex = -1;

/**
 * Choose a random clip index, avoiding the previous index when there is more
 * than one clip. Exported so the selection rule is unit-testable without a DOM.
 */
export function pickHomeReelIndex(count: number, previous: number, random: () => number = Math.random): number {
  if (count <= 0) return -1;
  if (count === 1) return 0;
  if (previous < 0 || previous >= count) {
    return Math.min(count - 1, Math.max(0, Math.floor(random() * count)));
  }
  // There are count - 1 candidates: [0..previous-1, previous+1..count-1].
  const slot = Math.min(count - 2, Math.max(0, Math.floor(random() * (count - 1))));
  return slot >= previous ? slot + 1 : slot;
}

function assetUrl(relativePath: string): string {
  return new URL(relativePath, document.baseURI).href;
}

/** Stop the reel, cancel its timers and release the current video buffer. Idempotent. */
export function stopHomeReel(): void {
  const cleanup = activeCleanup;
  activeCleanup = null;
  cleanup?.();
}

/**
 * Mount the reel into a freshly rendered home screen. Calling this again first
 * tears down the previous mount (language switches rebuild `.home`), and
 * `App.render()` calls `stopHomeReel()` before replacing `#app`'s contents.
 */
export function mountHomeReel(root: HTMLElement | null, copy: HomeReelCopy): void {
  stopHomeReel();
  if (!root) return;

  const reel = root.querySelector<HTMLElement>('[data-home-reel]');
  const video = root.querySelector<HTMLVideoElement>('[data-home-reel-video]');
  const now = root.querySelector<HTMLElement>('[data-home-reel-now]');
  if (!reel || !video) return;

  const reducedMotion =
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) {
    // Keep the static `.home::before` fallback. CSS also hides the reel HUD.
    reel.classList.remove('is-ready', 'is-gap');
    return;
  }

  let current = -1;
  let gapTimer = 0;
  let retryTimer = 0;
  let failedAttempts = 0;
  let stopped = false;

  const clearTimers = (): void => {
    if (gapTimer) {
      window.clearTimeout(gapTimer);
      gapTimer = 0;
    }
    if (retryTimer) {
      window.clearTimeout(retryTimer);
      retryTimer = 0;
    }
  };

  const updateCaption = (): void => {
    if (!now || current < 0) return;
    const title = copy.titles[current] ?? HOME_REEL_CLIPS[current]?.id ?? '';
    const position = `${String(current + 1).padStart(2, '0')}/${String(HOME_REEL_CLIPS.length).padStart(2, '0')}`;
    now.textContent = title ? `${title}  ${position}` : position;
  };

  const requestPlay = (): void => {
    const attempt = video.play();
    // Muted autoplay is normally allowed. If a browser refuses it, leave the
    // static home artwork in place rather than showing an unstarted video.
    if (attempt && typeof attempt.catch === 'function') {
      attempt.catch(() => {
        if (!stopped) root.classList.add('home__reel-failed');
      });
    }
  };

  const startClip = (index: number): void => {
    if (stopped) return;
    clearTimers();
    const clip = HOME_REEL_CLIPS[index];
    if (!clip) return;
    current = index;
    lastPickedIndex = index;
    reel.classList.remove('is-gap');
    video.pause();
    video.poster = assetUrl(clip.poster);
    video.src = assetUrl(clip.src);
    updateCaption();
    video.load();
    requestPlay();
  };

  const chooseNext = (): number => pickHomeReelIndex(HOME_REEL_CLIPS.length, lastPickedIndex);

  const onPlaying = (): void => {
    if (stopped) return;
    failedAttempts = 0;
    root.classList.remove('home__reel-failed');
    reel.classList.add('is-ready');
    reel.classList.remove('is-gap');
  };

  const onEnded = (): void => {
    if (stopped) return;
    reel.classList.add('is-gap');
    if (gapTimer) window.clearTimeout(gapTimer);
    gapTimer = window.setTimeout(() => {
      gapTimer = 0;
      if (stopped || !root.isConnected) return;
      startClip(chooseNext());
    }, HOME_REEL_GAP_MS);
  };

  const onError = (): void => {
    if (stopped) return;
    failedAttempts += 1;
    if (failedAttempts >= HOME_REEL_CLIPS.length) {
      reel.classList.remove('is-ready', 'is-gap');
      root.classList.add('home__reel-failed');
      return;
    }
    if (retryTimer) window.clearTimeout(retryTimer);
    retryTimer = window.setTimeout(() => {
      retryTimer = 0;
      if (!stopped) startClip(chooseNext());
    }, 250);
  };

  video.addEventListener('playing', onPlaying);
  video.addEventListener('ended', onEnded);
  video.addEventListener('error', onError);

  const cleanup = (): void => {
    if (stopped) return;
    stopped = true;
    clearTimers();
    video.removeEventListener('playing', onPlaying);
    video.removeEventListener('ended', onEnded);
    video.removeEventListener('error', onError);
    reel.classList.remove('is-ready', 'is-gap');
    root.classList.remove('home__reel-failed');
    video.pause();
    video.removeAttribute('src');
    video.removeAttribute('poster');
    try {
      video.load();
    } catch {
      /* the element may already be detached */
    }
  };
  activeCleanup = cleanup;

  // The first reel is selected fresh (uniformly among all five); later picks
  // use `chooseNext()` and avoid repeating the current clip.
  startClip(chooseNext());
}
