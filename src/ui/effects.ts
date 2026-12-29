/**
 * Visual effects — all transient animation that lives on top of the board.
 *
 * Nothing here changes game state. These helpers only read the DOM elements
 * created by `boardView.ts` / `app.ts` and spawn short-lived nodes or WAAPI
 * animations. They must be called AFTER the render they belong to, because the
 * app rebuilds `#app`'s innerHTML on every state change and that removes old
 * fx/callout/route nodes.
 *
 * Lifecycles to understand before editing:
 * - Move animation (`animatePieceMove`): a forward-filling WAAPI animation on
 *   the piece element. The app updates state only after `finished`. For an
 *   attack it first calls `rebasePieceToCell()` to move the layout anchor to
 *   the target, then cancels the animation, then runs the clash. Without that
 *   rebase, cancelling would snap the tile back to its origin.
 * - Bursts/confetti/floating text: each created node removes itself on
 *   `animation.finished` (or via a timeout for CSS-driven confetti). They are
 *   safe to fire-and-forget.
 * - `showCallout` holds for `holdMs` then fades out. `App.outcomeDelay()` is
 *   tuned to keep input blocked while these effects remain visible.
 * - `prefersReducedMotion()` guards WAAPI helpers; board.css also has a global
 *   reduced-motion override for CSS animations.
 *
 * Coordinate systems: `cellPoint()` is in logical viewBox units (1000×1560);
 * the board element is scaled responsively. `pxPoint()` / `boardScale()` convert
 * logical units to CSS pixels relative to the current board element. Effects
 * are absolutely positioned inside the board, so sizes that use px here are
 * tuned for the desktop screenshot scale; `cqw`-based CSS sizes scale with the
 * board via container query units.
 */
import { VIEW_H, VIEW_W, cellPoint } from '../engine/board';
import type { Move } from '../engine/types';

const NS = 'http://www.w3.org/2000/svg';
type Point = { x: number; y: number };
const fxProjection = new WeakMap<HTMLElement, (cell: number) => Point>();
const fxRouteProjection = new WeakMap<
  HTMLElement,
  { point: (cell: number) => Point; width: number; height: number }
>();

/**
 * Optional alternate coordinate source for a board-like effect host.
 * Used by the 3-D view so the existing particle/blast/callout helpers can
 * position their transient DOM effects at projected cell centres.
 */
export function setEffectCellPoint(boardEl: HTMLElement, mapper: (cell: number) => Point): void {
  fxProjection.set(boardEl, mapper);
}

/** Optional alternate route projection for the 3-D route/trail SVG layer. */
export function setEffectRouteProjection(
  boardEl: HTMLElement,
  point: (cell: number) => Point,
  width: number,
  height: number,
): void {
  fxRouteProjection.set(boardEl, { point, width, height });
}

/** Promise-based timeout used by App for animation-aware sequencing. */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/** True when the OS/browser asks for reduced motion. Checked at call time so tests can stub it. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Ratio between rendered CSS pixels and logical board units. */
function boardScale(boardEl: HTMLElement): { sx: number; sy: number } {
  const rect = boardEl.getBoundingClientRect();
  return { sx: rect.width / VIEW_W, sy: rect.height / VIEW_H };
}

/** Logical board point → CSS pixels relative to the top-left of `boardEl`. */
function pxPoint(cell: number, boardEl: HTMLElement): { x: number; y: number } {
  const custom = fxProjection.get(boardEl);
  if (custom) return custom(cell);
  const p = cellPoint(cell);
  const { sx, sy } = boardScale(boardEl);
  return { x: p.x * sx, y: p.y * sy };
}

function pxPointFromLogical(point: { x: number; y: number }, boardEl: HTMLElement): { x: number; y: number } {
  const { sx, sy } = boardScale(boardEl);
  return { x: point.x * sx, y: point.y * sy };
}

/** State returned by `animatePieceMove`. `animation === null` means "no motion needed". */
export interface MoveAnimationHandle {
  animation: Animation | null;
  duration: number;
}

/**
 * Lifts a piece and carries it through every cell of its move path.
 *
 * The WAAPI keyframes use offsets proportional to cumulative distance along
 * the path, so long rail rides do not feel slower per cell than short hops.
 * The resulting duration is clamped to 300–980 ms before an optional
 * `durationScale` (used by the slower replay viewer). The animation uses
 * `fill: 'forwards'` and leaves `style.zIndex = '70'` on the element so it
 * rides above other tiles. Callers must await `animation.finished` (catching
 * cancellation) before rebasing or committing the move.
 */
export function animatePieceMove(
  pieceEl: HTMLElement,
  move: Move,
  boardEl: HTMLElement,
  durationScale = 1,
): MoveAnimationHandle {
  if (prefersReducedMotion()) return { animation: null, duration: 0 };
  const { sx, sy } = boardScale(boardEl);
  const start = cellPoint(move.path[0]!);
  let cumulative = 0;
  let total = 0;
  const logicalDistances: number[] = [0];
  for (let i = 1; i < move.path.length; i++) {
    const a = cellPoint(move.path[i - 1]!);
    const b = cellPoint(move.path[i]!);
    cumulative += Math.hypot((b.x - a.x) * sx, (b.y - a.y) * sy);
    logicalDistances.push(cumulative);
  }
  total = cumulative || 1;
  const edgeCount = move.path.length - 1;
  const duration = Math.round(Math.min(980, Math.max(300, 300 + edgeCount * 52)) * Math.max(0.1, durationScale));
  const keyframes: Keyframe[] = [];
  for (let i = 0; i < move.path.length; i++) {
    const p = cellPoint(move.path[i]!);
    const dx = (p.x - start.x) * sx;
    const dy = (p.y - start.y) * sy;
    const offset = Math.min(1, Math.max(0, logicalDistances[i]! / total));
    const wobble = i === 0 || i === move.path.length - 1 ? 0 : Math.sin(i * 1.7) * 1.1;
    const scale = i === move.path.length - 1 ? 1.06 : 1.09;
    keyframes.push({
      offset,
      transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px) scale(${scale}) rotate(${wobble}deg)`,
    });
  }
  // Keep the final frame at the target scale; for attacks the next step is
  // `rebasePieceToCell()` + cancel + `animateClash()`, so no extra settle
  // keyframe is needed here.
  pieceEl.style.zIndex = '70';
  const animation = pieceEl.animate(keyframes, {
    duration,
    easing: 'cubic-bezier(0.2, 0.72, 0.24, 1)',
    fill: 'forwards',
  });
  return { animation, duration };
}

/**
 * Moves the element's layout anchor to a cell so a forward-filling animation
 * can be cancelled without snapping back. Must be called only after the move
 * animation has finished.
 */
export function rebasePieceToCell(pieceEl: HTMLElement, cell: number): void {
  const p = cellPoint(cell);
  pieceEl.style.left = `${(p.x / VIEW_W) * 100}%`;
  pieceEl.style.top = `${(p.y / VIEW_H) * 100}%`;
  pieceEl.style.zIndex = '70';
}

/**
 * The brief body-to-body collision before the outcome is applied.
 * Both piece elements already stand at the target cell at this point. `heavy`
 * is used for bomb hits and lasts longer; it also adds `.board--shake` to the
 * *current* board (App adds `.board--shake-after` to the next render because
 * commitOutcome replaces this DOM).
 */
export async function animateClash(
  attackerEl: HTMLElement | null,
  defenderEl: HTMLElement | null,
  boardEl: HTMLElement,
  heavy: boolean,
): Promise<void> {
  if (prefersReducedMotion()) return;
  const duration = heavy ? 380 : 260;
  const animations: Animation[] = [];
  if (defenderEl) {
    animations.push(
      defenderEl.animate(
        [
          { transform: 'translate(-50%, -50%) scale(1) rotate(0deg)' },
          { transform: 'translate(-50%, -50%) translate(3px, 0) scale(0.93) rotate(-2.4deg)' },
          { offset: 0.45, transform: 'translate(-50%, -50%) translate(-4px, 1px) scale(1.04) rotate(2.2deg)' },
          { transform: 'translate(-50%, -50%) translate(0, 0) scale(1) rotate(0deg)' },
        ],
        { duration, easing: 'ease-out' },
      ),
    );
  }
  if (attackerEl) {
    animations.push(
      attackerEl.animate(
        [
          { transform: 'translate(-50%, -50%) scale(1.06) translate(0, 0)' },
          { offset: 0.35, transform: 'translate(-50%, -50%) scale(1.16) translate(0, -5px) rotate(-2deg)' },
          { offset: 0.6, transform: 'translate(-50%, -50%) scale(0.95) translate(0, 2px)' },
          { transform: 'translate(-50%, -50%) scale(1.06) translate(0, 0)' },
        ],
        { duration, easing: 'ease-out' },
      ),
    );
  }
  if (heavy) {
    boardEl.classList.remove('board--shake');
    void boardEl.offsetWidth;
    boardEl.classList.add('board--shake');
    window.setTimeout(() => boardEl.classList.remove('board--shake'), 650);
  }
  await Promise.allSettled(animations.map((a) => a.finished));
}

/** Kinds of particle burst; each maps to colors in BURST_COLORS and CSS hooks. */
export type BurstVariant = 'clash' | 'bomb' | 'mine-clear' | 'mine-hit' | 'flag' | 'quiet';

const BURST_COLORS: Record<BurstVariant, string[]> = {
  clash: ['#ffd98a', '#ffb347', '#fff3cf', '#e66b3c'],
  bomb: ['#ffb347', '#ff7a2f', '#ffde9e', '#d33b26', '#ffe9b8'],
  'mine-clear': ['#f0d59a', '#9fb0a4', '#d9b46a', '#7ce0cf', '#fff3d4'],
  'mine-hit': ['#c79a63', '#8f6a42', '#e2bd83', '#656c5a', '#f5e0b7'],
  flag: ['#ffe6a3', '#ffc94d', '#fff7da', '#e7a72c', '#ff9d5c'],
  quiet: ['#ead6aa', '#c9aa72'],
};

/**
 * Emits sparks, shockwaves or dust at a cell. All particles self-remove.
 * Must be called after the latest board render since it relies on the fx layer.
 * `options.intensity` scales travel distance (default 1); counts/sizes live in
 * the local `cfg` table below. Tune with care: too many nodes per hit can make
 * mobile Safari drop frames. `flag` is the largest burst (52 particles + three
 * shockwaves + flash).
 */
export function spawnBurst(
  boardEl: HTMLElement,
  cell: number,
  variant: BurstVariant,
  options: { intensity?: number } = {},
): void {
  if (prefersReducedMotion()) return;
  const layer = boardEl.querySelector<HTMLElement>('.fx-layer');
  if (!layer) return;
  const { x, y } = pxPoint(cell, boardEl);
  const cfg: Record<BurstVariant, { count: number; range: number; size: number; ring: number }> = {
    clash: { count: 16, range: 90, size: 1, ring: 1 },
    bomb: { count: 38, range: 150, size: 1.6, ring: 1.5 },
    'mine-clear': { count: 18, range: 100, size: 1.1, ring: 1 },
    'mine-hit': { count: 14, range: 80, size: 1.15, ring: 0.8 },
    flag: { count: 52, range: 210, size: 1.2, ring: 1.9 },
    quiet: { count: 5, range: 25, size: 0.6, ring: 0 },
  };
  const c = cfg[variant];
  const intensity = options.intensity ?? 1;
  const colors = BURST_COLORS[variant];

  if (c.ring > 0) {
    for (let i = 0; i < (variant === 'flag' ? 3 : 1); i++) {
      const ring = document.createElement('span');
      ring.className = `shockwave shockwave--${variant}`;
      ring.style.left = `${x}px`;
      ring.style.top = `${y}px`;
      layer.appendChild(ring);
      const size = 26 * c.ring * (1 + i * 0.9);
      const anim = ring.animate(
        [
          { width: '0px', height: '0px', opacity: 0.9, borderWidth: '3px' },
          { width: `${size * 3.2}px`, height: `${size * 3.2}px`, opacity: 0, borderWidth: '1px' },
        ],
        { duration: (variant === 'flag' ? 900 : 560) + i * 90, delay: i * 100, easing: 'cubic-bezier(.16,.7,.2,1)', fill: 'both' },
      );
      anim.finished.then(() => ring.remove(), () => ring.remove());
    }
  }

  for (let i = 0; i < c.count; i++) {
    const p = document.createElement('span');
    const isFlake = variant === 'flag' || variant === 'mine-hit';
    const isConfetti = variant === 'flag';
    p.className = `burst-particle burst-particle--${variant}${isConfetti ? ' burst-particle--confetti' : isFlake ? ' burst-particle--flake' : ''}`;
    const angle = Math.random() * Math.PI * 2;
    const distance = (0.25 + Math.random() * 0.85) * c.range * intensity;
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance - (variant === 'flag' ? 70 : 10);
    const w = (isConfetti ? 5 + Math.random() * 7 : 2.5 + Math.random() * 3.4) * c.size;
    const h = (isConfetti ? 3 + Math.random() * 5 : 2.5 + Math.random() * 3.4) * c.size;
    p.style.width = `${w}px`;
    p.style.height = `${h}px`;
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    p.style.background = colors[i % colors.length]!;
    p.style.borderRadius = isConfetti ? '1px' : '50%';
    if (variant === 'bomb' || variant === 'clash') {
      p.style.boxShadow = `0 0 ${4 + Math.random() * 5}px ${colors[i % colors.length]}`;
    }
    layer.appendChild(p);
    const rotateStart = Math.random() * 360;
    const rotateEnd = rotateStart + (Math.random() - 0.5) * 520;
    const anim = p.animate(
      [
        { transform: 'translate(-50%, -50%) translate(0, 0) scale(0.65) rotate(0deg)', opacity: 1 },
        { offset: 0.55, opacity: 0.95 },
        {
          transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px) scale(0.35) rotate(${rotateEnd - rotateStart}deg)`,
          opacity: 0,
        },
      ],
      {
        duration: (variant === 'flag' ? 850 : variant === 'bomb' ? 800 : 540) + Math.random() * 260,
        easing: 'cubic-bezier(0.16, 0.65, 0.3, 1)',
        delay: Math.random() * 55,
        fill: 'both',
      },
    );
    anim.finished.then(() => p.remove(), () => p.remove());
  }

  if (variant === 'bomb' || variant === 'clash' || variant === 'flag') {
    const flash = document.createElement('span');
    flash.className = `clash-flash clash-flash--${variant}`;
    flash.style.left = `${x}px`;
    flash.style.top = `${y}px`;
    layer.appendChild(flash);
    const fa = flash.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.2)', opacity: 0.95 },
        { transform: 'translate(-50%, -50%) scale(1.1)', opacity: 0 },
      ],
      { duration: variant === 'flag' ? 600 : 360, easing: 'ease-out' },
    );
    fa.finished.then(() => flash.remove(), () => flash.remove());
  }
}

/**
 * In-situ bomb-blast + smoke overlay for a clash/combat at `cell`.
 *
 * Everything is anchored to the impact cell via `pxPoint(cell, boardEl)` and
 * lives in `#fx-layer`, so the flash, fireball lobes and smoke puffs sit on top
 * of the two pieces rather than replacing the whole board. The normal effect
 * finishes inside 1.2 s (App's fight hold is 1.35 s); bombs use the heavier set
 * and fit inside the 1.55 s bomb hold. All nodes self-remove when their WAAPI
 * animations settle; reduced-motion skips the effect entirely.
 */
export function spawnCombatBlast(
  boardEl: HTMLElement,
  cell: number,
  variant: BurstVariant = 'clash',
): void {
  if (prefersReducedMotion() || variant === 'quiet') return;
  const layer = boardEl.querySelector<HTMLElement>('.fx-layer');
  if (!layer) return;
  const { x, y } = pxPoint(cell, boardEl);
  const unit = boardEl.getBoundingClientRect().width / 100; // 1cqw in CSS px
  const heavy = variant === 'bomb';
  const size = heavy ? 1.32 : 1;

  const root = document.createElement('span');
  root.className = `combat-blast combat-blast--${heavy ? 'heavy' : 'normal'}`;
  root.style.left = `${x}px`;
  root.style.top = `${y}px`;
  layer.appendChild(root);

  const animations: Animation[] = [];
  const add = (className: string, keyframes: Keyframe[], options: KeyframeAnimationOptions): void => {
    const el = document.createElement('span');
    el.className = className;
    root.appendChild(el);
    animations.push(el.animate(keyframes, options));
  };

  // 1) Wide flash and hot core of the blast.
  add(
    'combat-blast__flash',
    [
      { transform: 'translate(-50%, -50%) scale(0.16)', opacity: 0.98 },
      { offset: 0.32, transform: 'translate(-50%, -50%) scale(0.86)', opacity: 0.86 },
      { transform: 'translate(-50%, -50%) scale(1.5)', opacity: 0 },
    ],
    { duration: heavy ? 540 : 400, easing: 'linear', fill: 'both' },
  );
  add(
    'combat-blast__core',
    [
      { transform: 'translate(-50%, -50%) scale(0.2)', opacity: 1 },
      { offset: 0.4, transform: 'translate(-50%, -50%) scale(1.05)', opacity: 0.96 },
      { transform: 'translate(-50%, -50%) scale(1.7)', opacity: 0 },
    ],
    { duration: heavy ? 400 : 300, easing: 'linear', fill: 'both' },
  );

  // 2) Fireball lobes thrown out of the impact point in all directions.
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + 0.45 + Math.random() * 0.45;
    const distance = (i === 0 ? 2.2 : 4.5 + Math.random() * 3.2) * unit * size;
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance * 0.82 - 1.4 * unit;
    const delay = Math.random() * 28;
    add(
      'combat-blast__fireball',
      [
        { transform: 'translate(-50%, -50%) translate(0px, 0px) scale(0.2)', opacity: 0 },
        {
          offset: 0.18,
          transform: `translate(-50%, -50%) translate(${dx * 0.35}px, ${dy * 0.35}px) scale(1.02)`,
          opacity: 1,
        },
        {
          offset: 0.58,
          transform: `translate(-50%, -50%) translate(${dx * 0.86}px, ${dy * 0.86}px) scale(1.12)`,
          opacity: 0.84,
        },
        {
          transform: `translate(-50%, -50%) translate(${dx}px, ${dy - 2 * unit}px) scale(1.46)`,
          opacity: 0,
        },
      ],
      {
        duration: (heavy ? 560 : 450) + Math.random() * 110,
        delay,
        easing: 'linear',
        fill: 'both',
      },
    );
  }

  // 3) Rolling smoke puffs: born at the impact point, drift outward and rise.
  const smokeCount = heavy ? 13 : 9;
  for (let i = 0; i < smokeCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const startRadius = (1.2 + Math.random() * 2.4) * unit * size;
    const sx = Math.cos(angle) * startRadius;
    const sy = Math.sin(angle) * startRadius * 0.72;
    const travel = (7 + Math.random() * 12) * unit * size;
    const tx = sx + Math.cos(angle) * travel;
    const ty = sy + Math.sin(angle) * travel - (5.5 + Math.random() * 8) * unit * size;
    const rotateStart = (Math.random() - 0.5) * 70;
    const rotateEnd = rotateStart + (Math.random() - 0.5) * 150;
    const mix = (t: number): string =>
      `translate(-50%, -50%) translate(${sx + (tx - sx) * t}px, ${sy + (ty - sy) * t}px)`;
    add(
      `combat-blast__smoke${i % 3 === 0 ? ' combat-blast__smoke--light' : ''}`,
      [
        { transform: `${mix(0)} scale(0.28) rotate(${rotateStart}deg)`, opacity: 0 },
        { offset: 0.16, transform: `${mix(0.22)} scale(0.72) rotate(${rotateStart + 12}deg)`, opacity: 0.9 },
        {
          offset: 0.56,
          transform: `${mix(0.66)} scale(1.16) rotate(${rotateStart + (rotateEnd - rotateStart) * 0.6}deg)`,
          opacity: 0.54,
        },
        { transform: `${mix(1)} scale(1.72) rotate(${rotateEnd}deg)`, opacity: 0 },
      ],
      {
        duration: (heavy ? 920 : 780) + Math.random() * (heavy ? 240 : 200),
        delay: 20 + Math.random() * 105,
        easing: 'linear',
        fill: 'both',
      },
    );
  }

  Promise.allSettled(animations.map((animation) => animation.finished)).then(() => root.remove());
}

/** A wide, soft shockwave across the board for a flag capture or game over. */
export function spawnVictoryRays(boardEl: HTMLElement): void {
  if (prefersReducedMotion()) return;
  const layer = boardEl.querySelector<HTMLElement>('.fx-layer');
  if (!layer) return;
  for (let i = 0; i < 4; i++) {
    const ring = document.createElement('span');
    ring.className = 'victory-ring';
    ring.style.left = '50%';
    ring.style.top = '50%';
    layer.appendChild(ring);
    const anim = ring.animate(
      [
        { width: '0px', height: '0px', opacity: 0.55, borderWidth: '2px' },
        { width: '150%', height: '150%', opacity: 0, borderWidth: '0.5px' },
      ],
      { duration: 1400, delay: i * 180, easing: 'ease-out', fill: 'both' },
    );
    anim.finished.then(() => ring.remove(), () => ring.remove());
  }
}

/**
 * Shows a two-line battle callout in the centre band of the board.
 * Text passed by App is always internal game copy (kinds/side names), never
 * user input. Holds for `holdMs`, then removes itself after a short fade.
 */
export function showCallout(
  boardEl: HTMLElement,
  title: string,
  subtitle: string,
  tone: 'gold' | 'red' | 'blue' | 'steel',
  holdMs = 1500,
): void {
  const layer = boardEl.querySelector<HTMLElement>('.callout-layer');
  if (!layer) return;
  const el = document.createElement('div');
  el.className = `battle-callout battle-callout--${tone}`;
  el.innerHTML = `<span class="battle-callout__title">${title}</span><span class="battle-callout__subtitle">${subtitle}</span>`;
  layer.appendChild(el);
  if (!prefersReducedMotion()) {
    el.animate(
      [
        { opacity: 0, transform: 'translate(-50%, 10px) scale(0.86)', filter: 'blur(4px)' },
        { opacity: 1, transform: 'translate(-50%, 0) scale(1)', filter: 'blur(0)' },
      ],
      { duration: 280, easing: 'cubic-bezier(.2,.9,.25,1.2)', fill: 'both' },
    );
  }
  window.setTimeout(() => {
    const anim = el.animate(
      [
        { opacity: 1, transform: 'translate(-50%, 0) scale(1)' },
        { opacity: 0, transform: 'translate(-50%, -8px) scale(0.96)' },
      ],
      { duration: 260, easing: 'ease-in', fill: 'both' },
    );
    anim.finished.then(() => el.remove(), () => el.remove());
  }, holdMs);
}

/**
 * Draws the animated dashed route when hovering or keyboard-focusing a
 * reachable cell. The `#route-preview` group is cleared separately on
 * pointer-out/focus-out by App. Attack routes turn red by reading the target
 * node's `.is-attack` class.
 */
export function showRoutePreview(boardEl: HTMLElement, move: Move, attackOverride?: boolean): void {
  const host = boardEl.querySelector<SVGGElement>('#route-preview');
  if (!host) return;
  const custom = fxRouteProjection.get(boardEl);
  if (custom) host.setAttribute('viewBox', `0 0 ${custom.width} ${custom.height}`);
  const at = (c: number): { x: number; y: number } => (custom ? custom.point(c) : cellPoint(c));
  const points = move.path.map((c) => {
    const p = at(c);
    return `${p.x},${p.y}`;
  });
  const attack =
    attackOverride ??
    boardEl.querySelector(`.node[data-cell="${move.to}"]`)?.classList.contains('is-attack');
  const styleClass = attack ? 'route-preview route-preview--attack' : 'route-preview';
  const dots = move.path
    .map((c) => {
      const p = at(c);
      return `<circle class="route-preview__dot" cx="${p.x}" cy="${p.y}" r="${move.path.length > 2 ? 6 : 4}"/>`;
    })
    .join('');
  const target = at(move.to);
  host.innerHTML = `<polyline class="${styleClass}" points="${points.join(' ')}"/>${dots}<circle class="route-preview__target" cx="${target.x}" cy="${target.y}" r="18"/>`;
}

/** Clears the hover/focus preview without touching the persistent last-move trail. */
export function clearRoutePreview(boardEl: HTMLElement): void {
  const host = boardEl.querySelector<SVGGElement>('#route-preview');
  if (host) host.innerHTML = '';
}

/**
 * Faint fading trace left behind by a real move. App calls this on the board
 * before the moving piece starts, so the trace is already there when the piece
 * lifts off. The polyline removes itself after the CSS fade (1100 ms).
 */
export function trailMove(boardEl: HTMLElement, move: Move): void {
  if (prefersReducedMotion()) return;
  const layer = boardEl.querySelector<SVGSVGElement>('.route-layer');
  if (!layer) return;
  const custom = fxRouteProjection.get(boardEl);
  if (custom) {
    layer.setAttribute('viewBox', `0 0 ${custom.width} ${custom.height}`);
  }
  const line = document.createElementNS(NS, 'polyline');
  line.setAttribute(
    'points',
    move.path
      .map((c) => {
        const p = custom ? custom.point(c) : cellPoint(c);
        return `${p.x},${p.y}`;
      })
      .join(' '),
  );
  line.setAttribute('class', 'route-trail');
  layer.appendChild(line);
  window.setTimeout(() => line.remove(), 1100);
}

/**
 * Adds a one-shot `.board-frame--flash` class (currently not called by App;
 * kept as a simple hook for extra impact effects). Forces reflow so the CSS
 * animation restarts if called repeatedly.
 */
export function spawnAmbientFlash(boardEl: HTMLElement): void {
  if (prefersReducedMotion()) return;
  const frame = boardEl.closest<HTMLElement>('.board-frame');
  if (!frame) return;
  frame.classList.remove('board-frame--flash');
  void frame.offsetWidth;
  frame.classList.add('board-frame--flash');
  window.setTimeout(() => frame.classList.remove('board-frame--flash'), 700);
}

/**
 * Floating casualty label such as `−军长` or `夺旗！`. The DOM node removes
 * itself on animation end. `text` comes from KIND_INFO and is internal.
 */
export function flyScore(
  boardEl: HTMLElement,
  cell: number,
  text: string,
  tone: 'red' | 'blue' | 'gold',
): void {
  if (prefersReducedMotion()) return;
  const layer = boardEl.querySelector<HTMLElement>('.fx-layer');
  if (!layer) return;
  const { x, y } = pxPoint(cell, boardEl);
  const el = document.createElement('span');
  el.className = `fly-score fly-score--${tone}`;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y - 10}px`;
  layer.appendChild(el);
  const anim = el.animate(
    [
      { opacity: 0, transform: 'translate(-50%, -50%) scale(0.7)' },
      { opacity: 1, transform: 'translate(-50%, -110%) scale(1.08)', offset: 0.25 },
      { opacity: 0, transform: 'translate(-50%, -260%) scale(0.95)' },
    ],
    { duration: 1050, easing: 'cubic-bezier(.2,.8,.3,1)' },
  );
  anim.finished.then(() => el.remove(), () => el.remove());
}

/** Converts a point in logical board units to CSS pixels for custom overlays. */
export function logicalToCssPx(point: { x: number; y: number }, boardEl: HTMLElement): { x: number; y: number } {
  return pxPointFromLogical(point, boardEl);
}
