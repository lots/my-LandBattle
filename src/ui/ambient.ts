/**
 * Subtle drifting embers + volumetric glows behind the whole app.
 * A single rAF loop draws on one fixed canvas. Respects reduced-motion and
 * pauses when the tab is hidden.
 *
 * Lifecycle: `main.ts` creates one instance and calls `mount()` once. The
 * canvas is prepended to <body>, is `position: fixed`, and is purely
 * decorative (`pointer-events: none`, `aria-hidden`). No app state is read.
 * The embers are random cosmetic particles — unlike the engine RNG this does
 * not need to be deterministic.
 */
/** A single glowing ember particle in screen pixels. */
interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  hue: number;
  alpha: number;
  phase: number;
  spin: number;
}

/**
 * Background canvas manager. It is never destroyed during a session, so the
 * resize/visibility listeners stay valid; the rAF loop is cancelled while the
 * page is hidden to save battery.
 */
export class AmbientField {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private embers: Ember[] = [];
  private width = 0;
  private height = 0;
  private raf = 0;
  private last = 0;
  private reduced = false;
  private running = false;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'ambient-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.ctx = this.canvas.getContext('2d');
    this.reduced =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /** Creates canvas content, attaches listeners and starts (or statically draws) the loop. */
  mount(): void {
    document.body.prepend(this.canvas);
    this.resize();
    this.seed();
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.running = true;
    this.last = performance.now();
    if (this.reduced) this.drawStatic();
    else this.raf = requestAnimationFrame(this.tick);
  }

  private onResize = (): void => {
    this.resize();
    this.seed();
    if (this.reduced) this.drawStatic();
  };

  private onVisibility = (): void => {
    if (document.hidden) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    } else if (!this.reduced && this.running && !this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  };

  /** Matches the backing store to CSS pixels × capped DPR (max 2) for crisp glow. */
  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    const ctx = this.ctx;
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Particle density scales with viewport area, clamped to 24–60 embers. */
  private seed(): void {
    const count = Math.max(24, Math.min(60, Math.round((this.width * this.height) / 34000)));
    this.embers = Array.from({ length: count }, () => this.makeEmber(true));
  }

  /** `randomY=true` scatters embers across the screen on first seed; respawns enter from the bottom. */
  private makeEmber(randomY = false): Ember {
    const hue = Math.random() < 0.16 ? 8 : 36 + Math.random() * 16;
    return {
      x: Math.random() * this.width,
      y: randomY ? Math.random() * this.height : this.height + 20,
      vx: (Math.random() - 0.5) * 7,
      vy: -(5 + Math.random() * 16),
      size: 0.7 + Math.random() * 2.1,
      hue,
      alpha: 0.12 + Math.random() * 0.35,
      phase: Math.random() * Math.PI * 2,
      spin: Math.random() * Math.PI * 2,
    };
  }

  /** Reduced-motion fallback: one still frame instead of an animated loop. */
  private drawStatic(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.width, this.height);
    for (const e of this.embers) this.drawEmber(ctx, e, 0);
  }

  /** Main loop: drift, wobble, respawn off-screen, pulse brightness and draw. dt is capped to avoid jumps. */
  private tick = (now: number): void => {
    if (!this.running) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const ctx = this.ctx;
    if (ctx) {
      ctx.clearRect(0, 0, this.width, this.height);
      for (const e of this.embers) {
        e.phase += e.spin * dt;
        e.x += (e.vx + Math.sin(e.phase) * 6) * dt;
        e.y += e.vy * dt;
        if (e.y < -30 || e.x < -40 || e.x > this.width + 40) {
          Object.assign(e, this.makeEmber(false));
        }
        this.drawEmber(ctx, e, now / 1000);
      }
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  /** Draws one ember as a radial-gradient glow with a slow sine pulse. */
  private drawEmber(ctx: CanvasRenderingContext2D, e: Ember, time: number): void {
    const pulse = 0.72 + 0.28 * Math.sin(e.phase + time * 0.8);
    ctx.save();
    ctx.globalAlpha = e.alpha * pulse;
    const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.size * 6);
    g.addColorStop(0, `hsla(${e.hue}, 92%, 67%, 1)`);
    g.addColorStop(0.35, `hsla(${e.hue}, 88%, 58%, .55)`);
    g.addColorStop(1, `hsla(${e.hue}, 85%, 55%, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.size * 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
