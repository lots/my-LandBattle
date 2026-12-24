/**
 * Tiny synthesized sound kit (no assets). All calls fail silently if audio is
 * unavailable — sound is strictly an enhancement.
 *
 * Browser autoplay policy: an AudioContext can only start/resume after a user
 * gesture. `App.onClick` calls `unlock()` on every click, and `play()` calls it
 * too. `enabled` persists in localStorage under `luzhanqi-sound` ("on"/"off").
 * Each SoundName is a small recipe of oscillators and filtered noise in
 * `play()`; tweak volumes/durations there, not in App.
 */
/**
 * Every recipe below, in the order used by the sound audition page. Keep this
 * list in sync with the switch in `play()` — `SoundName` is derived from it.
 */
export const SOUND_NAMES = [
  'select',
  'move',
  'clash',
  'explosion',
  'hit',
  'block',
  'retreat',
  'mine-clear',
  'mine-hit',
  'capture',
  'reveal',
  'win',
  'lose',
  'click',
  'error',
] as const;

export type SoundName = (typeof SOUND_NAMES)[number];

const STORAGE_KEY = 'luzhanqi-sound';

export class SoundKit {
  private ctx: AudioContext | null = null;
  enabled: boolean;

  constructor() {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY);
    } catch {
      stored = null;
    }
    this.enabled = stored !== 'off';
  }

  /** Flips mute, persists the new state and returns whether sound is now enabled. */
  toggle(): boolean {
    this.enabled = !this.enabled;
    try {
      localStorage.setItem(STORAGE_KEY, this.enabled ? 'on' : 'off');
    } catch {
      /* storage may be unavailable in private modes */
    }
    if (this.enabled) this.unlock();
    return this.enabled;
  }

  /** Call from a pointer/keyboard gesture to satisfy autoplay policies. */
  unlock(): void {
    if (!this.enabled) return;
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  /** Plays a named recipe; no-op when muted or when Web Audio is unavailable. */
  play(name: SoundName): void {
    if (!this.enabled) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const t = ctx.currentTime + 0.005;
      switch (name) {
        case 'select':
          this.tone(ctx, 620, 780, 0.07, 'sine', 0.035, t);
          break;
        case 'click':
          this.tone(ctx, 420, 420, 0.035, 'triangle', 0.03, t);
          break;
        case 'error':
          this.tone(ctx, 190, 120, 0.16, 'sawtooth', 0.035, t);
          break;
        case 'move':
          this.noise(ctx, 0.2, 0.035, 900, 320, t);
          this.tone(ctx, 150, 105, 0.14, 'sine', 0.05, t + 0.1);
          break;
        case 'clash':
          // Collision contact: a bright snap + metal ring over a low body thud.
          this.noise(ctx, 0.09, 0.1, 3000, 1400, t);
          this.noise(ctx, 0.2, 0.14, 1300, 420, t);
          this.tone(ctx, 760, 300, 0.11, 'square', 0.028, t);
          this.tone(ctx, 135, 52, 0.28, 'triangle', 0.17, t);
          this.tone(ctx, 72, 40, 0.38, 'sine', 0.12, t + 0.02);
          break;
        case 'explosion':
          this.noise(ctx, 0.65, 0.22, 900, 90, t);
          this.tone(ctx, 95, 33, 0.65, 'sine', 0.22, t);
          this.tone(ctx, 48, 28, 0.8, 'triangle', 0.16, t + 0.02);
          break;
        case 'hit':
          // Combat result: attacker wins — a crisp upward strike.
          this.noise(ctx, 0.12, 0.11, 2800, 900, t);
          this.tone(ctx, 300, 760, 0.22, 'triangle', 0.075, t);
          this.tone(ctx, 620, 1240, 0.16, 'sine', 0.04, t + 0.025);
          break;
        case 'block':
          // Combat result: defender holds — a dull, downward clang.
          this.noise(ctx, 0.16, 0.09, 1150, 280, t);
          this.tone(ctx, 240, 105, 0.22, 'sawtooth', 0.05, t);
          this.tone(ctx, 470, 300, 0.13, 'triangle', 0.055, t);
          break;
        case 'retreat':
          // Modern Rules: a wounded defender falls back toward its camp.
          this.noise(ctx, 0.3, 0.065, 1600, 180, t);
          this.tone(ctx, 520, 190, 0.32, 'sine', 0.055, t);
          break;
        case 'mine-clear':
          // Engineer clears a mine: metallic clink followed by a clean ping.
          this.noise(ctx, 0.14, 0.085, 2400, 500, t);
          this.tone(ctx, 880, 880, 0.13, 'sine', 0.05, t);
          this.tone(ctx, 1320, 1320, 0.16, 'sine', 0.045, t + 0.08);
          break;
        case 'mine-hit':
          // Mine kills the attacker: bright metal ring with a heavy thud.
          this.noise(ctx, 0.18, 0.1, 1900, 320, t);
          this.tone(ctx, 1040, 420, 0.12, 'square', 0.03, t);
          this.tone(ctx, 220, 70, 0.3, 'triangle', 0.15, t);
          break;
        case 'capture':
          // Flag captured: a quick rising flourish (the win fanfare follows).
          [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
            this.tone(ctx, freq, freq, 0.28, 'triangle', 0.065, t + i * 0.075);
          });
          break;
        case 'reveal':
          [0, 0.07, 0.14].forEach((offset, i) => {
            this.tone(ctx, 660 + i * 190, 660 + i * 190, 0.12, 'sine', 0.025, t + offset);
          });
          break;
        case 'win':
          [392, 523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
            this.tone(ctx, freq, freq, 0.42, 'triangle', 0.075, t + i * 0.13);
            this.tone(ctx, freq / 2, freq / 2, 0.42, 'sine', 0.035, t + i * 0.13);
          });
          break;
        case 'lose':
          [392, 349.23, 293.66, 220].forEach((freq, i) => {
            this.tone(ctx, freq, freq * 0.98, 0.42, 'triangle', 0.06, t + i * 0.18);
          });
          break;
      }
    } catch {
      /* audio is an enhancement, never a blocker */
    }
  }

  /** Simple oscillator voice with exponential frequency/amplitude ramps. */
  private tone(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    when: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), when);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), when + duration);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(when);
    osc.stop(when + duration + 0.03);
  }

  /** Short band-pass filtered white-noise burst for whooshes/impacts. */
  private noise(
    ctx: AudioContext,
    duration: number,
    volume: number,
    startFreq: number,
    endFreq: number,
    when: number,
  ): void {
    const frames = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(startFreq, when);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), when + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.0001, volume), when);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(when);
    source.stop(when + duration + 0.03);
  }
}
