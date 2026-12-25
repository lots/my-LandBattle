import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY } from './i18n';
import {
  HOME_REEL_CLIPS,
  HOME_REEL_GAP_MS,
  mountHomeReel,
  pickHomeReelIndex,
  stopHomeReel,
} from './homeReel';

describe('home field reel', () => {
  it('has five distinct clips and matching local MP4 / poster assets', () => {
    expect(HOME_REEL_CLIPS).toHaveLength(5);
    expect(new Set(HOME_REEL_CLIPS.map((clip) => clip.id)).size).toBe(5);
    expect(new Set(HOME_REEL_CLIPS.map((clip) => clip.src)).size).toBe(5);
    for (const clip of HOME_REEL_CLIPS) {
      expect(clip.src.endsWith('.mp4')).toBe(true);
      expect(clip.poster.endsWith('.jpg')).toBe(true);
      expect(existsSync(fileURLToPath(new URL(`../../public/${clip.src}`, import.meta.url))), clip.src).toBe(true);
      expect(existsSync(fileURLToPath(new URL(`../../public/${clip.poster}`, import.meta.url))), clip.poster).toBe(true);
    }
  });

  it('has a localized title for every clip in both languages', () => {
    expect(COPY.zh.home.reelTitles).toHaveLength(HOME_REEL_CLIPS.length);
    expect(COPY.en.home.reelTitles).toHaveLength(HOME_REEL_CLIPS.length);
    for (const title of [...COPY.zh.home.reelTitles, ...COPY.en.home.reelTitles]) {
      expect(title.trim().length).toBeGreaterThan(0);
    }
  });

  it('waits exactly two seconds after a clip ends', () => {
    expect(HOME_REEL_GAP_MS).toBe(2000);
  });

  it('picks a fresh index uniformly when there is no previous clip', () => {
    expect(pickHomeReelIndex(5, -1, () => 0)).toBe(0);
    expect(pickHomeReelIndex(5, -1, () => 0.21)).toBe(1);
    expect(pickHomeReelIndex(5, -1, () => 0.499)).toBe(2);
    expect(pickHomeReelIndex(5, -1, () => 0.999)).toBe(4);
  });

  it('never immediately repeats the clip that just played', () => {
    for (let previous = 0; previous < 5; previous++) {
      const seen = new Set<number>();
      for (let step = 0; step < 40; step++) {
        const picked = pickHomeReelIndex(5, previous, () => (step + 0.5) / 40);
        expect(picked).toBeGreaterThanOrEqual(0);
        expect(picked).toBeLessThan(5);
        expect(picked).not.toBe(previous);
        seen.add(picked);
      }
      expect(seen.size).toBeGreaterThan(1);
    }
  });

  it('handles single-clip and empty lists gracefully', () => {
    expect(pickHomeReelIndex(0, -1)).toBe(-1);
    expect(pickHomeReelIndex(1, -1)).toBe(0);
    expect(pickHomeReelIndex(1, 0)).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/*  DOM-level playback loop with lightweight fakes (no browser needed)         */
/* -------------------------------------------------------------------------- */

class FakeClassList {
  private readonly values = new Set<string>();
  add(...names: string[]): void {
    for (const name of names) this.values.add(name);
  }
  remove(...names: string[]): void {
    for (const name of names) this.values.delete(name);
  }
  contains(name: string): boolean {
    return this.values.has(name);
  }
}

class FakeVideo {
  paused = true;
  src = '';
  poster = '';
  playCalls = 0;
  loadCalls = 0;
  private readonly listeners = new Map<string, Set<() => void>>();

  addEventListener(type: string, listener: () => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }
  emit(type: string): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener();
  }
  play(): Promise<void> {
    this.playCalls += 1;
    this.paused = false;
    // Mirrors the browser: "playing" is fired asynchronously once playback starts.
    void Promise.resolve().then(() => this.emit('playing'));
    return Promise.resolve();
  }
  pause(): void {
    this.paused = true;
  }
  load(): void {
    this.loadCalls += 1;
  }
  removeAttribute(name: string): void {
    if (name === 'src') this.src = '';
    if (name === 'poster') this.poster = '';
  }
}

function installFakeReelDom(options: { reducedMotion?: boolean } = {}) {
  const reel = { classList: new FakeClassList() };
  const video = new FakeVideo();
  const caption = { textContent: '' };
  const home = {
    isConnected: true,
    classList: new FakeClassList(),
    querySelector(selector: string) {
      if (selector === '[data-home-reel]') return reel;
      if (selector === '[data-home-reel-video]') return video;
      if (selector === '[data-home-reel-now]') return caption;
      return null;
    },
  };
  vi.stubGlobal('document', { baseURI: 'http://localhost/game/' });
  vi.stubGlobal('window', {
    matchMedia: () => ({ matches: Boolean(options.reducedMotion) }),
    setTimeout: (fn: () => void, ms?: number) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id: number) => globalThis.clearTimeout(id),
  });
  return { home, reel, video, caption };
}

describe('home field reel playback loop', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    stopHomeReel();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('plays a clip, holds the ended frame for 2 s, then swaps to another clip', async () => {
    const { home, reel, video, caption } = installFakeReelDom();
    mountHomeReel(home as unknown as HTMLElement, { label: COPY.zh.home.reelLabel, titles: COPY.zh.home.reelTitles });
    await vi.advanceTimersByTimeAsync(0);

    const firstSrc = video.src;
    const firstCaption = caption.textContent;
    expect(firstSrc).toMatch(/\/media\/home-reel\/(01-mortar-strike|02-tank-hit|03-aerial-bomb|04-dusk-barrage|05-ammo-dump)\.mp4$/);
    expect(video.playCalls).toBe(1);
    expect(reel.classList.contains('is-ready')).toBe(true);
    expect(reel.classList.contains('is-gap')).toBe(false);
    expect(caption.textContent).toMatch(/\s0[1-5]\/05$/);

    // Finishing the clip dims/holds the last frame and starts a 2 s countdown.
    video.emit('ended');
    expect(reel.classList.contains('is-gap')).toBe(true);
    await vi.advanceTimersByTimeAsync(HOME_REEL_GAP_MS - 1);
    expect(video.src).toBe(firstSrc);
    expect(caption.textContent).toBe(firstCaption);

    // One millisecond later the next random (and different) clip is assigned.
    await vi.advanceTimersByTimeAsync(1);
    expect(video.src).not.toBe(firstSrc);
    expect(caption.textContent).not.toBe(firstCaption);
    expect(video.playCalls).toBe(2);
    expect(reel.classList.contains('is-gap')).toBe(false);
    expect(reel.classList.contains('is-ready')).toBe(true);
  });

  it('cancels the pending 2 s swap when the home screen is torn down', async () => {
    const { home, video } = installFakeReelDom();
    mountHomeReel(home as unknown as HTMLElement, { label: COPY.zh.home.reelLabel, titles: COPY.zh.home.reelTitles });
    await vi.advanceTimersByTimeAsync(0);
    const firstSrc = video.src;
    video.emit('ended');
    await vi.advanceTimersByTimeAsync(1000);
    stopHomeReel();
    expect(video.src).toBe('');
    await vi.advanceTimersByTimeAsync(5000);
    expect(video.src).toBe('');
    expect(video.playCalls).toBe(1);
    expect(firstSrc).not.toBe('');
  });

  it('tries another clip when one fails to load, and falls back after all fail', async () => {
    const { home, reel, video } = installFakeReelDom();
    mountHomeReel(home as unknown as HTMLElement, { label: COPY.zh.home.reelLabel, titles: COPY.zh.home.reelTitles });
    await vi.advanceTimersByTimeAsync(0);
    expect(reel.classList.contains('is-ready')).toBe(true);

    // One transient error: retry after 250 ms with a different clip.
    const beforeError = video.src;
    video.emit('error');
    await vi.advanceTimersByTimeAsync(249);
    expect(video.src).toBe(beforeError);
    await vi.advanceTimersByTimeAsync(1);
    expect(video.src).not.toBe(beforeError);
    await vi.advanceTimersByTimeAsync(0);
    expect(reel.classList.contains('is-ready')).toBe(true);

    // With playback unable to start, five consecutive failures exhaust the list
    // and reveal the static fallback instead of retrying forever.
    stopHomeReel();
    video.play = () => {
      video.playCalls += 1;
      return Promise.resolve();
    };
    mountHomeReel(home as unknown as HTMLElement, { label: COPY.zh.home.reelLabel, titles: COPY.zh.home.reelTitles });
    await vi.advanceTimersByTimeAsync(0);
    expect(reel.classList.contains('is-ready')).toBe(false);
    for (let i = 0; i < HOME_REEL_CLIPS.length; i++) {
      video.emit('error');
      await vi.advanceTimersByTimeAsync(250);
    }
    expect(home.classList.contains('home__reel-failed')).toBe(true);
    expect(reel.classList.contains('is-ready')).toBe(false);
  });

  it('does not start any video when the visitor prefers reduced motion', async () => {
    const { home, reel, video, caption } = installFakeReelDom({ reducedMotion: true });
    mountHomeReel(home as unknown as HTMLElement, { label: COPY.zh.home.reelLabel, titles: COPY.zh.home.reelTitles });
    await vi.advanceTimersByTimeAsync(HOME_REEL_GAP_MS);
    expect(video.src).toBe('');
    expect(video.playCalls).toBe(0);
    expect(reel.classList.contains('is-ready')).toBe(false);
    expect(caption.textContent).toBe('');
  });
});
