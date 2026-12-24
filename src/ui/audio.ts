/**
 * Sound kit: ten bundled CC0 clips (Kenney / tuff-stuff/game-sounds) plus
 * five synthesized recipes. All calls fail silently if audio is unavailable —
 * sound is strictly an enhancement. If a clip has not loaded (or fails), the
 * matching synthesized recipe in `play()` remains as a fallback.
 *
 * Browser autoplay policy: an AudioContext can only start/resume after a user
 * gesture. `App.onClick` calls `unlock()` on every click, and `play()` calls it
 * too. `enabled` persists in localStorage under `luzhanqi-sound` ("on"/"off").
 * The five non-sampled names and every fallback are small recipes of
 * oscillators and filtered noise in `play()`; tweak volumes/durations there,
 * not in App.
 */
/**
 * Every effect below, in the order used by the sound audition page. Keep this
 * list in sync with `SAMPLE_DEFS` and the synth switch in `play()` —
 * `SoundName` is derived from it.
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

interface SampleDef {
  /** Path beneath `public/sounds/`. */
  file: string;
  /** Final playback gain, normalized so the clip peaks near -1.5 dBFS. */
  gain: number;
}

/**
 * Direct-use CC0 clips selected from tuff-stuff/game-sounds. The remaining
 * five names (clash, hit, retreat, mine-clear, mine-hit) stay synthesized.
 * The MP3s are unmodified; `gain` raises the source library's suggested
 * volume so quiet clips are usable at full device volume without clipping.
 */
const SAMPLE_DEFS: Partial<Record<SoundName, SampleDef>> = {
  select: { file: 'ui/select_01.mp3', gain: 0.837 },
  move: { file: 'ui/drop_02.mp3', gain: 0.838 },
  explosion: { file: 'scifi/explosion_deep_01.mp3', gain: 0.838 },
  block: { file: 'impacts/metal_medium_01.mp3', gain: 0.846 },
  capture: { file: 'ui/confirm_04.mp3', gain: 0.988 },
  reveal: { file: 'ui/glass_01.mp3', gain: 1.009 },
  win: { file: 'jingles/jingle_hit_11.mp3', gain: 1.44 },
  lose: { file: 'jingles/jingle_hit_10.mp3', gain: 1.423 },
  click: { file: 'ui/click_04.mp3', gain: 1.072 },
  error: { file: 'ui/error_07.mp3', gain: 0.867 },
};

/**
 * Make-up gains for synthesized paths (always-synth effects and sample-load
 * fallbacks). Measured across six random renders; peaks land around -2 dBFS
 * even for the loudest noise realisations, so repeated combat cues stay clean.
 */
const SYNTH_GAINS: Record<SoundName, number> = {
  select: 23.442,
  move: 16.788,
  clash: 3.428,
  explosion: 1,
  hit: 7.852,
  block: 7.499,
  retreat: 9.441,
  'mine-clear': 10.593,
  'mine-hit': 4.467,
  capture: 10.965,
  reveal: 31.261,
  win: 6.839,
  lose: 13.335,
  click: 30.2,
  error: 24.266,
};

export class SoundKit {
  private ctx: AudioContext | null = null;
  private samples = new Map<SoundName, { buffer: AudioBuffer; gain: number }>();
  private readonly samplesReady: Promise<void>;
  /** Per-play synth output bus; set only around the switch in `play()`. */
  private output: AudioNode | null = null;
  enabled: boolean;

  constructor() {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY);
    } catch {
      stored = null;
    }
    this.enabled = stored !== 'off';
    this.samplesReady = this.loadSamples();
  }

  /** Resolves when all bundled CC0 clips have loaded and decoded (or failed). */
  ready(): Promise<void> {
    return this.samplesReady;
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

  /** Plays a named sound; falls back to its synth recipe until/unless the clip is ready. */
  play(name: SoundName): void {
    if (!this.enabled) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const t = ctx.currentTime + 0.005;
      if (this.playSample(ctx, name)) return;
      const output = ctx.createGain();
      output.gain.value = SYNTH_GAINS[name];
      output.connect(ctx.destination);
      this.output = output;
      try {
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
          // Battle clash: a blast, a rapid machine-gun burst and bullets
          // whizzing past, all synthesized within a single ~0.8 s slot.
          // 1) Blast — initial crack, fireball noise and a sub-bass shockwave.
          this.noise(ctx, 0.1, 0.16, 4200, 700, t);
          this.noise(ctx, 0.5, 0.17, 950, 70, t);
          this.tone(ctx, 110, 32, 0.6, 'sine', 0.15, t);
          this.tone(ctx, 58, 27, 0.75, 'triangle', 0.11, t + 0.02);
          // 2) Machine-gun burst — nine tight rounds with alternating stereo
          // placement, each a short bright crack over a low gunshot body.
          for (let i = 0; i < 9; i++) {
            const shot = t + 0.09 + i * 0.064;
            const pan = i % 2 === 0 ? -0.22 : 0.22;
            this.noise(ctx, 0.04, 0.095, 2600, 650, shot, 0.9, pan, pan);
            this.tone(ctx, 185, 65, 0.06, 'square', 0.04, shot);
          }
          // 3) Flying bullets — resonant high-to-low whips crossing the stereo
          // field from left to right, then back again.
          this.noise(ctx, 0.24, 0.06, 5200, 800, t + 0.04, 3.2, -0.9, 0.9);
          this.noise(ctx, 0.22, 0.05, 4400, 650, t + 0.3, 3.4, 0.85, -0.85);
          break;
        case 'explosion':
          // Layered explosion, synthesized live. A bright high-pass snap and
          // short fireball give the initial crack; a fast-falling sub hit and
          // overlapping low-passed noise columns supply weight; band-passed
          // body layers, delayed sub hits and debris crackles keep the blast
          // rolling for about two seconds instead of a single thin whoosh.
          // Crack and fireball.
          this.noise(ctx, 0.055, 0.22, 6000, 1800, t, 0.5, -0.25, 0.25, {
            filter: 'highpass',
            attack: 0.002,
          });
          this.noise(ctx, 0.13, 0.28, 3600, 650, t, 0.7, 0.25, -0.3, {
            filter: 'bandpass',
            attack: 0.003,
            hold: 0.01,
          });
          this.noise(ctx, 0.82, 0.6, 1700, 250, t, 0.6, 0, 0, {
            filter: 'lowpass',
            attack: 0.006,
            hold: 0.1,
            tail: 0.025,
          });
          // Sustained low and low-mid blast body, panned for width.
          this.noise(ctx, 2.15, 1.0, 720, 220, t + 0.02, 0.55, -0.3, 0.3, {
            filter: 'lowpass',
            attack: 0.015,
            hold: 0.62,
            tail: 0.07,
          });
          this.noise(ctx, 2.05, 0.8, 600, 190, t + 0.1, 0.65, 0.3, -0.3, {
            filter: 'lowpass',
            attack: 0.05,
            hold: 0.55,
            tail: 0.065,
          });
          this.noise(ctx, 1.75, 0.8, 360, 190, t + 0.035, 1.2, 0.35, -0.3, {
            filter: 'bandpass',
            attack: 0.04,
            hold: 0.42,
            tail: 0.055,
          });
          this.noise(ctx, 1.7, 0.55, 300, 170, t + 0.16, 1.3, 0.15, -0.15, {
            filter: 'bandpass',
            attack: 0.06,
            hold: 0.4,
            tail: 0.055,
          });
          this.noise(ctx, 2.2, 0.18, 380, 90, t + 0.03, 0.7, 0.25, -0.25, {
            filter: 'lowpass',
            attack: 0.04,
            hold: 0.55,
            tail: 0.055,
          });
          // Falling sub-bass hits: the initial punch, then two delayed booms.
          this.tone(ctx, 112, 42, 0.9, 'sine', 0.28, t, 0.06, 0.005, 0.02);
          this.tone(ctx, 65, 36, 2.15, 'triangle', 0.18, t + 0.012, 0.62, 0.012, 0.055);
          this.tone(ctx, 80, 38, 1.85, 'sine', 0.12, t + 0.15, 0.4, 0.05, 0.04);
          this.tone(ctx, 58, 32, 1.75, 'sine', 0.09, t + 0.38, 0.42, 0.08, 0.045);
          // Short stereo debris crackles across the wake.
          this.noise(ctx, 0.09, 0.19, 4300, 1500, t + 0.06, 1.1, -0.5, 0.25, {
            filter: 'bandpass',
            attack: 0.002,
          });
          this.noise(ctx, 0.08, 0.15, 3000, 1000, t + 0.12, 1.1, 0.5, -0.2, {
            filter: 'bandpass',
            attack: 0.002,
          });
          this.noise(ctx, 0.1, 0.1, 4800, 1800, t + 0.21, 1.1, 0.15, -0.4, {
            filter: 'bandpass',
            attack: 0.004,
          });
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
      } finally {
        this.output = null;
      }
    } catch {
      /* audio is an enhancement, never a blocker */
    }
  }

  /**
   * Decode the bundled MP3s once, without creating a live AudioContext (so
   * preloading does not fight browser autoplay policy). Failures stay silent
   * and leave the synth fallback in place.
   */
  private async loadSamples(): Promise<void> {
    try {
      const OfflineCtor =
        window.OfflineAudioContext ??
        (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
      if (!OfflineCtor) return;
      const decoder = new OfflineCtor(1, 1, 44100);
      for (const [name, def] of Object.entries(SAMPLE_DEFS) as [SoundName, SampleDef][]) {
        try {
          const url = new URL(`sounds/${def.file}`, document.baseURI).href;
          const response = await fetch(url);
          if (!response.ok) continue;
          const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
          this.samples.set(name, { buffer, gain: def.gain });
        } catch {
          /* Leave this sound on its synth recipe. */
        }
      }
    } catch {
      /* Web Audio unavailable; synth recipes still handle playback. */
    }
  }

  /** Play a decoded MP3 with its normalized gain; false → use synth. */
  private playSample(ctx: AudioContext, name: SoundName): boolean {
    const sample = this.samples.get(name);
    if (!sample) return false;
    try {
      const source = ctx.createBufferSource();
      source.buffer = sample.buffer;
      const gain = ctx.createGain();
      gain.gain.value = sample.gain;
      source.connect(gain).connect(this.output ?? ctx.destination);
      source.start(ctx.currentTime + 0.005);
      return true;
    } catch {
      return false;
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
    hold = 0,
    attack = 0.012,
    tail = 0.0001,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), when);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), when + duration);
    this.envelope(gain.gain, when, duration, volume, attack, hold, tail);
    osc.connect(gain).connect(this.output ?? ctx.destination);
    osc.start(when);
    osc.stop(when + duration + 0.03);
  }

  /**
   * Short band-pass filtered white-noise burst for whooshes/impacts.
   * Optional `q` sharpens the resonance (bullet whips), and `panFrom`/`panTo`
   * sweep a stereo panner across the field when the browser supports one.
   * `options` can switch the filter (a low-pass blast keeps its low-end
   * body), lengthen the attack, and add sustain and a slower-decaying tail.
   */
  private noise(
    ctx: AudioContext,
    duration: number,
    volume: number,
    startFreq: number,
    endFreq: number,
    when: number,
    q = 0.8,
    panFrom?: number,
    panTo?: number,
    options?: { filter?: BiquadFilterType; attack?: number; hold?: number; tail?: number },
  ): void {
    const frames = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = options?.filter ?? 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(startFreq, when);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), when + duration);
    const gain = ctx.createGain();
    this.envelope(
      gain.gain,
      when,
      duration,
      volume,
      options?.attack ?? 0.001,
      options?.hold ?? 0,
      options?.tail ?? 0.0001,
    );
    source.connect(filter).connect(gain);
    const dest = this.output ?? ctx.destination;
    if (panFrom !== undefined && panTo !== undefined && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(panFrom, when);
      panner.pan.linearRampToValueAtTime(panTo, when + duration);
      gain.connect(panner).connect(dest);
    } else {
      gain.connect(dest);
    }
    source.start(when);
    source.stop(when + duration + 0.03);
  }

  /**
   * Shared gain envelope: quick rise, optional sustain, then an exponential
   * fall. A `tail` above the default silence floor keeps some level at the
   * end of long layers (applied to the peak volume as a ratio), followed by a
   * short release so the source can stop cleanly without a click.
   */
  private envelope(
    param: AudioParam,
    when: number,
    duration: number,
    volume: number,
    attack: number,
    hold: number,
    tail: number,
  ): void {
    const end = when + duration;
    const peak = Math.max(0.0001, volume);
    const attackEnd = Math.min(end - 0.001, when + Math.max(0, attack));
    const holdEnd = Math.min(end - 0.001, attackEnd + Math.max(0, hold));
    param.setValueAtTime(0.0001, when);
    param.exponentialRampToValueAtTime(peak, attackEnd);
    if (hold > 0 && holdEnd > attackEnd) param.setValueAtTime(peak, holdEnd);
    const sustainEnd = Math.max(attackEnd, holdEnd);
    if (tail > 0.0001) {
      const release = Math.min(0.09, Math.max(0.03, (end - sustainEnd) * 0.1));
      const tailEnd = Math.min(end - 0.001, Math.max(sustainEnd + 0.002, end - release));
      if (tailEnd > sustainEnd) {
        param.exponentialRampToValueAtTime(Math.max(0.0001, peak * tail), tailEnd);
      }
    }
    param.exponentialRampToValueAtTime(0.0001, end);
  }
}
