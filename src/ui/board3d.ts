/**
 * 3-D board view — a second, toggleable presentation of the same game state.
 *
 * The game rules remain owned by the engine and the 2-D board remains the
 * authoritative hit-target DOM. This module paints a one-point-perspective
 * version of the board onto a Canvas 2D surface: a wooden board on a tilted
 * plane, upright cuboid pieces, their bases, and the same visibility rules as
 * the 2-D board. It is deliberately a pure renderer: all interaction is
 * forwarded back to App.handleCellClick().
 */
import { CAMPS, HQ_SET } from '../engine/board';
import { piecesAt } from '../engine/occupancy';
import { KIND_INFO } from '../engine/pieces';
import type { GameState, Kind, Move, Piece, Side } from '../engine/types';
import { INSIGNIA_CODES } from './boardView';
import { localize, type Language } from './i18n';
import boardWoodUrl from '../assets/wood/boardwood.png';
import redWoodUrl from '../assets/wood/redwood.png';
import blueWoodUrl from '../assets/wood/bluewood.png';
import inkCommander from '../assets/wood/ink/commander.png';
import inkArmy from '../assets/wood/ink/army.png';
import inkDivision from '../assets/wood/ink/division.png';
import inkBrigade from '../assets/wood/ink/brigade.png';
import inkRegiment from '../assets/wood/ink/regiment.png';
import inkBattalion from '../assets/wood/ink/battalion.png';
import inkCompany from '../assets/wood/ink/company.png';
import inkPlatoon from '../assets/wood/ink/platoon.png';
import inkEngineer from '../assets/wood/ink/engineer.png';
import inkBomb from '../assets/wood/ink/bomb.png';
import inkMine from '../assets/wood/ink/mine.png';
import inkFlag from '../assets/wood/ink/flag.png';

const INK_URLS: Record<Kind, string> = {
  commander: inkCommander,
  army: inkArmy,
  division: inkDivision,
  brigade: inkBrigade,
  regiment: inkRegiment,
  battalion: inkBattalion,
  company: inkCompany,
  platoon: inkPlatoon,
  engineer: inkEngineer,
  bomb: inkBomb,
  mine: inkMine,
  flag: inkFlag,
};

export interface Board3dOptions {
  state: GameState;
  viewSide: Side | null;
  spectator?: boolean;
  showHqInOpen?: boolean;
  lang?: Language;
  selected: number | null;
  selectedPieceId?: string | null;
  legalMoves: readonly { from: number; to: number }[] | null;
  swapTargets?: ReadonlySet<number> | null;
  canControl?: boolean;
  /** One-shot scatter/drop animation on the next frame (new game). */
  entering?: boolean;
  /** Piece ids that should play a reveal flip on the next frame. */
  flipIds?: ReadonlySet<string> | null;
}

/* Logical canvas size (10:7). A taller frame keeps the raised camera's board
   large while leaving room above/below for the full perspective footprint. */
const W = 1000;
const H = 700;

/* World dimensions: 5 columns x 12 rows with the Blender script's spacing. */
const BX = 3.6;
const BY = 6.9;
const BZ = 0.25;
const CELL_X = 1.25;
const CELL_Y = 1.10;
const START_X = -2 * CELL_X;
const START_Y = -(11 * CELL_Y) / 2;

/* Reference-inspired proportions, tuned for the raised gameplay camera:
   a wider 7.2-unit board, more air between cell centres, slimmer upright
   blocks, and a tight rectangular mat around each piece footprint. */
const BASE_W = 0.80;
const BASE_D = 0.34;
const BASE_H = 0.05;
const PIECE_W = 0.76;
const PIECE_D = 0.24;
const PIECE_H = 0.40;

/* One-point camera. Raised above the original 25-degree concept view so the
   closer rows overlap less and pieces/bases are easier to tap in live play. */
const PITCH = (36 * Math.PI) / 180;
const CAM_DIST = 10.5;
const TARGET = [0, -3.0, 0.15] as const;
const cam = [
  0,
  TARGET[1] - CAM_DIST * Math.cos(PITCH),
  TARGET[2] + CAM_DIST * Math.sin(PITCH),
] as const;
const forward = normalize([TARGET[0] - cam[0], TARGET[1] - cam[1], TARGET[2] - cam[2]]);
const right = normalize(cross(forward, [0, 0, 1]));
const up = normalize(cross(right, forward));
const FOCAL = W;

type Vec3 = [number, number, number];
type Pt = [number, number];

function normalize(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function project(x: number, y: number, z = 0): Pt {
  const v: Vec3 = [x - cam[0], y - cam[1], z - cam[2]];
  const depth = dot(v, forward);
  // The camera looks at the board from outside, so depth is always positive here.
  return [
    W / 2 + (FOCAL * dot(v, right)) / depth,
    H / 2 - (FOCAL * dot(v, up)) / depth,
  ];
}

function cellWorld(cell: number): { x: number; y: number; col: number; row: number } {
  const row = Math.floor(cell / 5);
  const col = cell % 5;
  return {
    x: START_X + col * CELL_X,
    // Cell 0 is the far Blue row; cell 59 is the near Red row.
    y: START_Y + (11 - row) * CELL_Y,
    col,
    row,
  };
}
function cellP(cell: number): Pt {
  const c = cellWorld(cell);
  return project(c.x, c.y, 0);
}

/* ------------------------------------------------------------------ */
/* Transient presentation state (never part of GameState)              */
/* ------------------------------------------------------------------ */

interface MoveAnim {
  canvas: HTMLCanvasElement;
  state: GameState;
  piece: Piece;
  pieceId: string;
  move: Move;
  start: number;
  duration: number;
  faceUp: boolean;
}
interface ClashAnim {
  canvas: HTMLCanvasElement;
  state: GameState;
  cell: number;
  start: number;
  duration: number;
  heavy: boolean;
}
interface EnterAnim {
  canvas: HTMLCanvasElement;
  state: GameState;
  start: number;
  duration: number;
}

let activeMove: MoveAnim | null = null;
let activeClash: ClashAnim | null = null;
let enterAnim: EnterAnim | null = null;
let flipState: GameState | null = null;
let activeFlips = new Map<string, { start: number; duration: number }>();
let animHandle = 0;
let animCanvas: HTMLCanvasElement | null = null;
let animOptions: Board3dOptions | null = null;

function reducedMotion3d(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}
function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}
function pruneAnimations(now: number): void {
  if (enterAnim && now - enterAnim.start >= enterAnim.duration) enterAnim = null;
  if (activeClash && now - activeClash.start >= activeClash.duration) activeClash = null;
  for (const [id, flip] of activeFlips) {
    if (now - flip.start >= flip.duration) activeFlips.delete(id);
  }
}
function hasLiveAnimation(now: number): boolean {
  if (activeMove && now - activeMove.start < activeMove.duration) return true;
  return Boolean(activeClash || enterAnim || activeFlips.size);
}

function movingWorld(anim: MoveAnim, now: number): { x: number; y: number } {
  const path = anim.move.path.length ? anim.move.path : [anim.move.from, anim.move.to];
  const from = cellWorld(path[0]!);
  if (path.length < 2) return { x: from.x, y: from.y };
  const progress = easeOutCubic((now - anim.start) / Math.max(1, anim.duration));
  const pts = path.map((cell) => cellWorld(cell));
  const lengths: number[] = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
    lengths.push(total);
  }
  const target = progress * (total || 1);
  let i = 1;
  while (i < lengths.length - 1 && lengths[i]! < target) i++;
  const a = pts[i - 1]!;
  const b = pts[i]!;
  const seg = (lengths[i]! - lengths[i - 1]!) || 1;
  const u = clamp01((target - lengths[i - 1]!) / seg);
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
}

function clashOffset(now: number, cell: number, state: GameState, canvas: HTMLCanvasElement): Pt {
  if (!activeClash || activeClash.canvas !== canvas || activeClash.state !== state || activeClash.cell !== cell) {
    return [0, 0];
  }
  const p = clamp01((now - activeClash.start) / Math.max(1, activeClash.duration));
  if (p >= 1) return [0, 0];
  const amp = (activeClash.heavy ? 4.2 : 2.4) * (1 - p);
  return [Math.sin(p * Math.PI * 7) * amp, Math.sin(p * Math.PI * 5) * amp * 0.4];
}

const woodImages: { board?: HTMLImageElement; red?: HTMLImageElement; blue?: HTMLImageElement } = {};
const inkImages: Partial<Record<Kind, HTMLImageElement>> = {};
let imagesPromise: Promise<void> | null = null;
let woodAssetsVersion = 0;
let boardLayerCache: { key: string; canvas: HTMLCanvasElement } | null = null;

function loadImage(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Preload baked wood textures + printed-insignia ink stamps once from App startup. */
export function preloadBoard3dImages(): Promise<void> {
  if (imagesPromise) return imagesPromise;
  if (typeof Image === 'undefined') {
    imagesPromise = Promise.resolve();
    return imagesPromise;
  }
  imagesPromise = Promise.all([
    loadImage(boardWoodUrl).then((img) => {
      if (img) woodImages.board = img;
    }),
    loadImage(redWoodUrl).then((img) => {
      if (img) woodImages.red = img;
    }),
    loadImage(blueWoodUrl).then((img) => {
      if (img) woodImages.blue = img;
    }),
    ...(Object.keys(INK_URLS) as Kind[]).map((kind) =>
      loadImage(INK_URLS[kind]).then((img) => {
        if (img) inkImages[kind] = img;
      }),
    ),
  ]).then(() => {
    woodAssetsVersion++;
    boardLayerCache = null;
  });
  return imagesPromise;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function poly(ctx: CanvasRenderingContext2D, pts: Pt[], fill: string | CanvasGradient): void {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
function strokePoly(ctx: CanvasRenderingContext2D, pts: Pt[], color: string, width: number): void {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.stroke();
}
function worldLine(ctx: CanvasRenderingContext2D, a: [number, number], b: [number, number], color: string, width: number): void {
  const p = project(a[0], a[1], 0);
  const q = project(b[0], b[1], 0);
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  ctx.lineTo(q[0], q[1]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
}

/* ------------------------------------------------------------------ */
/* Shared wood materials (Phase 1)                                     */
/* ------------------------------------------------------------------ */

const woodPatternCache = new WeakMap<CanvasRenderingContext2D, Map<HTMLImageElement, CanvasPattern>>();

function getWoodPattern(ctx: CanvasRenderingContext2D, img: HTMLImageElement): CanvasPattern | null {
  let map = woodPatternCache.get(ctx);
  if (!map) {
    map = new Map();
    woodPatternCache.set(ctx, map);
  }
  const cached = map.get(img);
  if (cached) return cached;
  const pattern = ctx.createPattern(img, 'repeat');
  if (pattern) map.set(img, pattern);
  return pattern;
}

function fillPolyWood(
  ctx: CanvasRenderingContext2D,
  pts: Pt[],
  img: HTMLImageElement | undefined,
  fallback: string,
  scale = 0.30,
  rotation = 0,
  offX = 0,
  offY = 0,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
  ctx.clip();
  if (img?.complete && img.naturalWidth > 0) {
    const pattern = getWoodPattern(ctx, img);
    if (pattern) {
      const m = new DOMMatrix();
      m.translateSelf(offX, offY);
      m.rotateSelf((rotation * 180) / Math.PI);
      m.scaleSelf(scale, scale);
      pattern.setTransform(m);
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = fallback;
      ctx.fillRect(0, 0, W, H);
    }
  } else {
    ctx.fillStyle = fallback;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

function shadePoly(
  ctx: CanvasRenderingContext2D,
  pts: Pt[],
  topAlpha: number,
  bottomAlpha: number,
  topColor = '255, 238, 203',
  bottomColor = '0, 0, 0',
): void {
  const ys = pts.map((p) => p[1]);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
  ctx.clip();
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, `rgba(${topColor}, ${topAlpha})`);
  g.addColorStop(1, `rgba(${bottomColor}, ${bottomAlpha})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, y0 - 2, W, y1 - y0 + 4);
  ctx.restore();
}

function drawTriangleImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  s0: Pt, s1: Pt, s2: Pt,
  d0: Pt, d1: Pt, d2: Pt,
): void {
  const denom = s0[0] * (s1[1] - s2[1]) + s1[0] * (s2[1] - s0[1]) + s2[0] * (s0[1] - s1[1]);
  if (Math.abs(denom) < 1e-6) return;
  const a = (d0[0] * (s1[1] - s2[1]) + d1[0] * (s2[1] - s0[1]) + d2[0] * (s0[1] - s1[1])) / denom;
  const c = (d0[0] * (s2[0] - s1[0]) + d1[0] * (s0[0] - s2[0]) + d2[0] * (s1[0] - s0[0])) / denom;
  const e = (d0[0] * (s1[0] * s2[1] - s2[0] * s1[1]) + d1[0] * (s2[0] * s0[1] - s0[0] * s2[1]) + d2[0] * (s0[0] * s1[1] - s1[0] * s0[1])) / denom;
  const b = (d0[1] * (s1[1] - s2[1]) + d1[1] * (s2[1] - s0[1]) + d2[1] * (s0[1] - s1[1])) / denom;
  const d = (d0[1] * (s2[0] - s1[0]) + d1[1] * (s0[0] - s2[0]) + d2[1] * (s1[0] - s0[0])) / denom;
  const f = (d0[1] * (s1[0] * s2[1] - s2[0] * s1[1]) + d1[1] * (s2[0] * s0[1] - s0[0] * s2[1]) + d2[1] * (s0[0] * s1[1] - s1[0] * s0[1])) / denom;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(d0[0], d0[1]);
  ctx.lineTo(d1[0], d1[1]);
  ctx.lineTo(d2[0], d2[1]);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

function drawBoardWoodTexture(ctx: CanvasRenderingContext2D, img: HTMLImageElement, inset: number): void {
  const x0 = -BX + inset, x1 = BX - inset;
  const topY = BY - inset, botY = -BY + inset;
  const cols = 8, rows = 18;
  const sw = img.naturalWidth, sh = img.naturalHeight;
  const worldPoint = (u: number, v: number): Pt =>
    project(x0 + (x1 - x0) * u, topY + (botY - topY) * v, 0);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const u0 = i / cols, u1 = (i + 1) / cols;
      const v0 = j / rows, v1 = (j + 1) / rows;
      const d00 = worldPoint(u0, v0), d10 = worldPoint(u1, v0);
      const d01 = worldPoint(u0, v1), d11 = worldPoint(u1, v1);
      const s00: Pt = [u0 * sw, v0 * sh], s10: Pt = [u1 * sw, v0 * sh];
      const s01: Pt = [u0 * sw, v1 * sh], s11: Pt = [u1 * sw, v1 * sh];
      drawTriangleImage(ctx, img, s00, s10, s11, d00, d10, d11);
      drawTriangleImage(ctx, img, s00, s11, s01, d00, d11, d01);
    }
  }
}

function drawBoardBase(ctx: CanvasRenderingContext2D, lang: Language): void {
  const boardWood = woodImages.board?.complete && woodImages.board.naturalWidth > 0 ? woodImages.board : undefined;
  // Front wooden edge / thickness.
  const front: Pt[] = [
    project(-BX, -BY, -BZ),
    project(BX, -BY, -BZ),
    project(BX, -BY, 0),
    project(-BX, -BY, 0),
  ];
  fillPolyWood(ctx, front, boardWood, '#392516', 0.34, 0, 0, 0);
  shadePoly(ctx, front, 0.48, 0.76, '26, 16, 9', '14, 9, 5');
  worldLine(ctx, [-BX, -BY], [BX, -BY], '#8f6c43', 1.2);

  // Outer wooden rim.
  const outer: Pt[] = [
    project(-BX, BY, 0),
    project(BX, BY, 0),
    project(BX, -BY, 0),
    project(-BX, -BY, 0),
  ];
  fillPolyWood(ctx, outer, boardWood, '#67472b', 0.30, 0, 0, 0);
  shadePoly(ctx, outer, 0.18, 0.60, '40, 25, 14', '30, 19, 11');

  // Slightly inset warm wooden playing surface.
  const inset = 0.14;
  const inner: Pt[] = [
    project(-BX + inset, BY - inset, 0),
    project(BX - inset, BY - inset, 0),
    project(BX - inset, -BY + inset, 0),
    project(-BX + inset, -BY + inset, 0),
  ];
  const grad = ctx.createLinearGradient(0, inner[0]![1], 0, inner[3]![1]);
  grad.addColorStop(0, '#947349');
  grad.addColorStop(0.45, '#b89664');
  grad.addColorStop(1, '#c5a575');
  poly(ctx, inner, grad);
  if (boardWood) {
    // Baked oak-grain wood maps across the whole inner playing surface.
    drawBoardWoodTexture(ctx, boardWood, inset);
    shadePoly(ctx, inner, 0.11, 0.03);
  } else {
    // Pre-load fallback: the previous subtle procedural streaks.
    ctx.save();
    ctx.globalAlpha = 0.13;
    for (let i = 0; i < 48; i++) {
      const y = -BY + 0.25 + ((i * 0.37) % 13.2);
      const a = project(-BX + 0.2 + ((i * 0.71) % 0.8), y, 0);
      const b = project(BX - 0.2 - ((i * 0.29) % 0.8), y + 0.07, 0);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = i % 2 ? '#6e4e2d' : '#f3d7a5';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    ctx.restore();
  }
  strokePoly(ctx, inner, 'rgba(53, 34, 20, 0.62)', 1.4);
  strokePoly(ctx, outer, 'rgba(42, 27, 16, 0.6)', 1.2);

  // Thin road/rail grid. Cell indexing is the same 5x12 board used by the engine.
  const road = 'rgba(77, 54, 31, 0.62)';
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 5; col++) {
      const a = cellWorld(row * 5 + col);
      if (col < 4) {
        const b = cellWorld(row * 5 + col + 1);
        worldLine(ctx, [a.x, a.y], [b.x, b.y], road, 1.05);
      }
      if (row < 11) {
        const b = cellWorld((row + 1) * 5 + col);
        worldLine(ctx, [a.x, a.y], [b.x, b.y], road, 1.05);
      }
    }
  }

  // Camp diagonals (the five-camps-per-side quincunx on each half).
  for (const cell of CAMPS) {
    const c = cellWorld(cell);
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
      const col2 = c.col + dc;
      const row2 = c.row + dr;
      if (col2 < 0 || col2 > 4 || row2 < 0 || row2 > 11) continue;
      const b = cellWorld(row2 * 5 + col2);
      worldLine(ctx, [c.x, c.y], [b.x, b.y], 'rgba(82, 58, 34, 0.45)', 0.7);
    }
  }

  // Railways: side columns, rows 1/5/6/10, with small ties.
  const rail = 'rgba(59, 42, 25, 0.9)';
  for (const col of [0, 4]) {
    for (let row = 1; row < 11; row++) {
      const a = cellWorld(row * 5 + col);
      const b = cellWorld((row + 1) * 5 + col);
      worldLine(ctx, [a.x, a.y], [b.x, b.y], rail, 2.1);
      worldLine(ctx, [a.x, a.y], [b.x, b.y], 'rgba(160, 123, 78, 0.65)', 0.55);
    }
  }
  for (const row of [1, 5, 6, 10]) {
    const a = cellWorld(row * 5);
    const b = cellWorld(row * 5 + 4);
    worldLine(ctx, [a.x, a.y], [b.x, b.y], rail, 2.1);
    worldLine(ctx, [a.x, a.y], [b.x, b.y], 'rgba(160, 123, 78, 0.65)', 0.55);
    for (let i = 1; i < 28; i++) {
      const x = a.x + ((b.x - a.x) * i) / 28;
      worldLine(ctx, [x, a.y - 0.035], [x, a.y + 0.035], rail, 0.7);
    }
  }

  // Cell markers are part of the board itself, so they are painted even when
  // the board is empty. Ordinary cells are station/outpost squares; HQ cells
  // get a darker, thicker square; camps get circles below.
  const cellQuad = (c: { x: number; y: number }, hx: number, hy: number, z = 0.012): Pt[] => [
    project(c.x - hx, c.y + hy, z),
    project(c.x + hx, c.y + hy, z),
    project(c.x + hx, c.y - hy, z),
    project(c.x - hx, c.y - hy, z),
  ];
  for (let cell = 0; cell < 60; cell++) {
    if (CAMPS.has(cell)) continue;
    const c = cellWorld(cell);
    if (HQ_SET.has(cell)) {
      const outer = cellQuad(c, 0.50, 0.52);
      poly(ctx, outer, 'rgba(55, 38, 23, 0.80)');
      strokePoly(ctx, outer, 'rgba(229, 198, 143, 0.95)', 1.7);
      const inner = cellQuad(c, 0.42, 0.44);
      strokePoly(ctx, inner, 'rgba(235, 207, 156, 0.38)', 0.8);
      const center = project(c.x, c.y, 0.013);
      ctx.save();
      ctx.fillStyle = 'rgba(239, 214, 168, 0.88)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 8px "KaiTi", "STKaiti", Georgia, serif';
      ctx.fillText(localize(lang, '大本营', 'HQ'), center[0], center[1]);
      ctx.restore();
    } else {
      const q = cellQuad(c, 0.45, 0.47);
      poly(ctx, q, 'rgba(255, 246, 220, 0.10)');
      strokePoly(ctx, q, 'rgba(94, 67, 38, 0.58)', 1.0);
      const inner = cellQuad(c, 0.365, 0.385, 0.013);
      strokePoly(ctx, inner, 'rgba(255, 245, 216, 0.24)', 0.7);
    }
  }

  // Camp circles + labels.
  for (const cell of CAMPS) {
    const c = cellWorld(cell);
    const center = project(c.x, c.y, 0);
    const r = 0.42;
    const pts: Pt[] = [];
    for (let k = 0; k < 28; k++) {
      const a = (Math.PI * 2 * k) / 28;
      pts.push(project(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, 0));
    }
    poly(ctx, pts, 'rgba(231, 204, 158, 0.62)');
    strokePoly(ctx, pts, 'rgba(94, 68, 39, 0.86)', 1.1);
    const inner: Pt[] = [];
    for (let k = 0; k < 24; k++) {
      const a = (Math.PI * 2 * k) / 24;
      inner.push(project(c.x + Math.cos(a) * r * 0.78, c.y + Math.sin(a) * r * 0.78, 0.011));
    }
    ctx.save();
    ctx.setLineDash([2.5, 2.2]);
    strokePoly(ctx, inner, 'rgba(108, 78, 43, 0.55)', 0.7);
    ctx.restore();
    ctx.save();
    ctx.fillStyle = 'rgba(78, 57, 34, 0.82)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 8.5px Georgia, "Times New Roman", serif';
    ctx.fillText(localize(lang, '行营', 'Camp'), center[0], center[1]);
    ctx.restore();
  }

  // Central compass watermark.
  const cp = project(0, 0, 0);
  ctx.save();
  ctx.strokeStyle = 'rgba(105, 79, 48, 0.34)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  const cr = 0.8;
  for (let k = 0; k <= 40; k++) {
    const a = (Math.PI * 2 * k) / 40;
    const p = project(Math.cos(a) * cr, Math.sin(a) * cr, 0);
    if (k === 0) ctx.moveTo(p[0], p[1]);
    else ctx.lineTo(p[0], p[1]);
  }
  ctx.stroke();
  for (let k = 0; k < 16; k++) {
    const a = (Math.PI * 2 * k) / 16;
    const p = project(Math.cos(a) * (k % 2 ? 0.55 : 0.9), Math.sin(a) * (k % 2 ? 0.55 : 0.9), 0);
    ctx.beginPath();
    ctx.moveTo(cp[0], cp[1]);
    ctx.lineTo(p[0], p[1]);
    ctx.strokeStyle = 'rgba(105, 79, 48, 0.3)';
    ctx.lineWidth = k % 2 ? 0.6 : 1;
    ctx.stroke();
  }
  ctx.restore();
}

function faceUpForCell(cell: number, piece: Piece, options: Board3dOptions): boolean {
  const hqHidden =
    !HQ_SET.has(cell) || options.showHqInOpen
      ? false
      : !!options.spectator || options.viewSide === null;
  if (hqHidden) return false;
  if (options.viewSide === null) return true;
  return piece.side === options.viewSide || piece.revealed;
}

function drawBase(ctx: CanvasRenderingContext2D, x: number, y: number, side: Side): void {
  // Contact shadow on the board.
  const shadowPts: Pt[] = [
    project(x - BASE_W / 2 - 0.06, y - BASE_D / 2 - 0.06, 0.005),
    project(x + BASE_W / 2 + 0.06, y - BASE_D / 2 - 0.06, 0.005),
    project(x + BASE_W / 2 + 0.06, y + BASE_D / 2 + 0.06, 0.005),
    project(x - BASE_W / 2 - 0.06, y + BASE_D / 2 + 0.06, 0.005),
  ];
  poly(ctx, shadowPts, 'rgba(20, 10, 5, 0.32)');

  const wood = side === 'red' ? woodImages.red : woodImages.blue;
  const m = side === 'red'
    ? { top: '#b34838', front: '#883024', side: '#592018', edge: '#dfa274', dark: '#542018' }
    : { top: '#37637d', front: '#23475d', side: '#142d3d', edge: '#93b9cc', dark: '#102633' };
  const xl = x - BASE_W / 2, xr = x + BASE_W / 2;
  const yf = y - BASE_D / 2, yb = y + BASE_D / 2;
  // Side face toward the centreline.
  if (x > 0.01) {
    const q = [project(xl, yf, 0), project(xl, yb, 0), project(xl, yb, BASE_H), project(xl, yf, BASE_H)];
    fillPolyWood(ctx, q, wood, m.side, 0.34, 0, x * 0.43, y * 0.37);
    shadePoly(ctx, q, 0.02, 0.52, '255, 226, 186', '0, 0, 0');
    strokePoly(ctx, q, 'rgba(255, 230, 190, 0.16)', 0.6);
  } else if (x < -0.01) {
    const q = [project(xr, yf, 0), project(xr, yb, 0), project(xr, yb, BASE_H), project(xr, yf, BASE_H)];
    fillPolyWood(ctx, q, wood, m.side, 0.34, 0, x * 0.43, y * 0.37);
    shadePoly(ctx, q, 0.02, 0.52, '255, 226, 186', '0, 0, 0');
    strokePoly(ctx, q, 'rgba(255, 230, 190, 0.16)', 0.6);
  }
  const frontQ = [project(xl, yf, 0), project(xr, yf, 0), project(xr, yf, BASE_H), project(xl, yf, BASE_H)];
  fillPolyWood(ctx, frontQ, wood, m.front, 0.34, 0, x * 0.3, y * 0.51);
  shadePoly(ctx, frontQ, 0.04, 0.38, '255, 226, 186', '0, 0, 0');
  strokePoly(ctx, frontQ, 'rgba(25, 12, 7, 0.55)', 0.5);
  const top = [project(xl, yb, BASE_H), project(xr, yb, BASE_H), project(xr, yf, BASE_H), project(xl, yf, BASE_H)];
  fillPolyWood(ctx, top, wood, m.top, 0.30, Math.PI / 2, x * 0.31, y * 0.29);
  shadePoly(ctx, top, 0.20, 0.06, '255, 238, 202', '0, 0, 0');
  // A shallow recessed lip around the upright piece reads as a wooden tray.
  const inner = [
    project(xl + 0.06, yb - 0.07, BASE_H + 0.001),
    project(xr - 0.06, yb - 0.07, BASE_H + 0.001),
    project(xr - 0.06, yf + 0.07, BASE_H + 0.001),
    project(xl + 0.06, yf + 0.07, BASE_H + 0.001),
  ];
  strokePoly(ctx, inner, 'rgba(35, 18, 10, 0.48)', 0.7);
  strokePoly(ctx, top, 'rgba(45, 25, 15, 0.55)', 0.8);
  const lip = project(xl, yf, BASE_H);
  const lip2 = project(xr, yf, BASE_H);
  ctx.beginPath();
  ctx.moveTo(lip[0], lip[1]);
  ctx.lineTo(lip2[0], lip2[1]);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

function drawFrontFace(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  w: number,
  h: number,
  side: Side,
  piece: Piece,
  faceUp: boolean,
  options: Board3dOptions,
): void {
  const r = Math.min(w, h) * 0.12;
  const wood = side === 'red' ? woodImages.red : woodImages.blue;
  const fallback0 = side === 'red' ? '#a53b2e' : '#37637d';
  const fallback1 = side === 'red' ? '#6b1e18' : '#112a3d';

  // Stained wood substrate (shared atlas with board/bases), clipped to tile.
  ctx.save();
  roundRect(ctx, left, top, w, h, r);
  ctx.clip();
  if (wood?.complete && wood.naturalWidth > 0) {
    const pattern = getWoodPattern(ctx, wood);
    if (pattern) {
      const m = new DOMMatrix();
      m.translateSelf(left * 0.23, top * 0.31);
      m.scaleSelf(0.33, 0.33);
      pattern.setTransform(m);
      ctx.fillStyle = pattern;
      ctx.fillRect(left - 2, top - 2, w + 4, h + 4);
    } else {
      const g = ctx.createLinearGradient(left, top, left + w, top + h);
      g.addColorStop(0, fallback0);
      g.addColorStop(1, fallback1);
      ctx.fillStyle = g;
      ctx.fillRect(left - 2, top - 2, w + 4, h + 4);
    }
  } else {
    const g = ctx.createLinearGradient(left, top, left + w, top + h);
    g.addColorStop(0, fallback0);
    g.addColorStop(1, fallback1);
    ctx.fillStyle = g;
    ctx.fillRect(left - 2, top - 2, w + 4, h + 4);
  }
  // Shared warm key-light / lower-right shade for every face.
  const shade = ctx.createLinearGradient(left, top, left + w, top + h);
  shade.addColorStop(0, side === 'red' ? 'rgba(255, 222, 170, 0.16)' : 'rgba(204, 229, 246, 0.13)');
  shade.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
  shade.addColorStop(1, faceUp ? 'rgba(12, 6, 3, 0.30)' : 'rgba(0, 0, 0, 0.36)');
  ctx.fillStyle = shade;
  ctx.fillRect(left, top, w, h);
  ctx.restore();

  // Soft wooden bevel + a faint printed inner frame.
  ctx.save();
  roundRect(ctx, left, top, w, h, r);
  ctx.strokeStyle = side === 'red' ? 'rgba(245, 216, 168, 0.62)' : 'rgba(199, 224, 239, 0.55)';
  ctx.lineWidth = Math.max(0.7, h * 0.018);
  ctx.stroke();
  roundRect(ctx, left + w * 0.055, top + h * 0.075, w * 0.89, h * 0.85, r * 0.65);
  ctx.strokeStyle = 'rgba(244, 224, 184, 0.20)';
  ctx.lineWidth = Math.max(0.35, h * 0.009);
  ctx.stroke();
  ctx.restore();

  if (faceUp) {
    const img = inkImages[piece.kind];
    const iconSize = Math.min(h * 0.64, w * 0.32);
    const iconX = left + w * 0.115;
    const iconY = top + (h - iconSize) / 2;
    if (img?.complete && img.naturalWidth > 0) {
      ctx.save();
      ctx.globalAlpha = 0.93;
      ctx.drawImage(img, iconX, iconY, iconSize, iconSize);
      ctx.restore();
    }
    const english = (options.lang ?? 'zh') === 'en';
    const label = english ? INSIGNIA_CODES[piece.kind] : KIND_INFO[piece.kind].name;
    const labelSize = english
      ? Math.min(h * 0.39, w * 0.29)
      : Math.min(h * 0.39, w * 0.23);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = english
      ? `700 ${labelSize}px Georgia, "Times New Roman", serif`
      : `700 ${labelSize}px "KaiTi", "STKaiti", "Noto Serif SC", Georgia, serif`;
    ctx.fillStyle = 'rgba(250, 233, 198, 0.95)';
    ctx.shadowColor = 'rgba(18, 7, 3, 0.5)';
    ctx.shadowBlur = Math.max(1, h * 0.022);
    ctx.shadowOffsetY = Math.max(0.5, h * 0.015);
    ctx.fillText(label, left + w * 0.42, top + h * (english ? 0.39 : 0.37));
    ctx.restore();

    // Printed symbol stamp (outline only, no opaque UI chip).
    const sym = KIND_INFO[piece.kind].symbol;
    const symSize = Math.max(h * 0.125, 5);
    const chipW = Math.max(w * 0.085, symSize * 1.45);
    const chipH = symSize * 1.35;
    const chipX = left + w * 0.43;
    const chipY = top + h * 0.66;
    roundRect(ctx, chipX, chipY, chipW, chipH, chipH * 0.3);
    ctx.strokeStyle = 'rgba(243, 222, 180, 0.50)';
    ctx.lineWidth = Math.max(0.4, h * 0.011);
    ctx.stroke();
    ctx.fillStyle = 'rgba(249, 233, 198, 0.93)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${symSize}px Georgia, "Times New Roman", serif`;
    ctx.fillText(sym, chipX + chipW / 2, chipY + chipH * 0.52);

    // Modern Rules health readout.
    if (options.state.ruleset === 'modern' && piece.health !== undefined) {
      const pct = Math.max(0, Math.min(100, piece.health));
      const bx = left + w * 0.11;
      const bw = w * 0.78;
      const by = top + h * 0.89;
      const bh = Math.max(1, h * 0.035);
      roundRect(ctx, bx, by, bw, bh, bh / 2);
      ctx.fillStyle = 'rgba(12, 8, 4, 0.58)';
      ctx.fill();
      if (pct > 0) {
        roundRect(ctx, bx, by, Math.max(1, (bw * pct) / 100), bh, bh / 2);
        ctx.fillStyle = pct < 50 ? '#ee8d67' : '#e6cf87';
        ctx.fill();
      }
      ctx.fillStyle = '#fff1cf';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.font = `700 ${Math.max(6, h * 0.14)}px Georgia, serif`;
      ctx.fillText(String(piece.health), left + w * 0.92, top + h * 0.07);
    }
  } else {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.min(h * 0.42, w * 0.26)}px "KaiTi", "STKaiti", Georgia, serif`;
    ctx.fillStyle = 'rgba(236, 216, 178, 0.86)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 2;
    ctx.fillText('军', left + w / 2, top + h * 0.51);
    ctx.restore();
  }
}

function drawBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  side: Side,
  piece: Piece,
  faceUp: boolean,
  options: Board3dOptions,
  selected = false,
): void {
  const z0 = BASE_H;
  const z1 = BASE_H + PIECE_H;
  const xl = x - PIECE_W / 2, xr = x + PIECE_W / 2;
  const yf = y - PIECE_D / 2, yb = y + PIECE_D / 2;
  const wood = side === 'red' ? woodImages.red : woodImages.blue;
  const sideColor = side === 'red' ? '#5e2619' : '#112535';
  const topColor = side === 'red' ? '#b08a5a' : '#3d5a6d';

  // Side face toward the centreline.
  if (x > 0.01) {
    const q = [project(xl, yf, z0), project(xl, yb, z0), project(xl, yb, z1), project(xl, yf, z1)];
    fillPolyWood(ctx, q, wood, sideColor, 0.36, 0, x * 0.37, y * 0.49);
    shadePoly(ctx, q, 0.02, 0.56, '255, 230, 190', '0, 0, 0');
    strokePoly(ctx, q, 'rgba(255, 230, 190, 0.16)', 0.6);
  } else if (x < -0.01) {
    const q = [project(xr, yf, z0), project(xr, yb, z0), project(xr, yb, z1), project(xr, yf, z1)];
    fillPolyWood(ctx, q, wood, sideColor, 0.36, 0, x * 0.37, y * 0.49);
    shadePoly(ctx, q, 0.02, 0.56, '255, 230, 190', '0, 0, 0');
    strokePoly(ctx, q, 'rgba(255, 230, 190, 0.16)', 0.6);
  }

  // Top face, slightly bevel-lit.
  const top = [project(xl, yb, z1), project(xr, yb, z1), project(xr, yf, z1), project(xl, yf, z1)];
  fillPolyWood(ctx, top, wood, topColor, 0.31, Math.PI / 2, x * 0.29, y * 0.33);
  shadePoly(ctx, top, 0.22, 0.06, '255, 238, 202', '0, 0, 0');
  strokePoly(ctx, top, 'rgba(255, 235, 200, 0.28)', 0.7);

  // Front face is screen-axis-aligned in this centered one-point camera.
  const tl = project(xl, yf, z1);
  const tr = project(xr, yf, z1);
  const bl = project(xl, yf, z0);
  const left = tl[0];
  const topY = Math.min(tl[1], tr[1]);
  const w = tr[0] - tl[0];
  const h = bl[1] - tl[1];
  if (w > 0.2 && h > 0.2) {
    drawFrontFace(ctx, left, topY, w, h, side, piece, faceUp, options);
  }
  if (selected) {
    // A selected piece is marked on the piece itself. Do not draw an extra
    // "selected circle" in the marker layer — that layer is only for offered
    // movement/combat destinations.
    strokePoly(ctx, top, 'rgba(255, 211, 124, 0.98)', 1.5);
    if (w > 0.2 && h > 0.2) {
      const front: Pt[] = [
        [left, topY],
        [left + w, topY],
        [left + w, topY + h],
        [left, topY + h],
      ];
      strokePoly(ctx, front, 'rgba(255, 211, 124, 0.9)', 1.35);
    }
  }
}

function occupiedAt(state: GameState, cell: number): boolean {
  return piecesAt(state, cell).length > 0;
}

function drawMarkers(ctx: CanvasRenderingContext2D, options: Board3dOptions): void {
  const { state, legalMoves, swapTargets } = options;
  const drawCellOutline = (cell: number, color: string, width: number, scale = 0.82) => {
    const c = cellWorld(cell);
    const rx = 0.50 * scale, ry = 0.50 * scale;
    const pts: Pt[] = [
      project(c.x - rx, c.y + ry, 0.02),
      project(c.x + rx, c.y + ry, 0.02),
      project(c.x + rx, c.y - ry, 0.02),
      project(c.x - rx, c.y - ry, 0.02),
    ];
    strokePoly(ctx, pts, color, width);
  };
  if (swapTargets) {
    for (const cell of swapTargets) drawCellOutline(cell, 'rgba(127, 224, 190, 0.95)', 1.6, 0.98);
  }
  if (legalMoves) {
    const seen = new Set<number>();
    for (const move of legalMoves) {
      const cell = move.to;
      if (seen.has(cell)) continue;
      seen.add(cell);
      const c = cellWorld(cell);
      const p = project(c.x, c.y, 0.02);
      const rightP = project(c.x + 0.55, c.y, 0);
      const radius = Math.max(3.5, Math.abs(rightP[0] - p[0]) * 0.5);
      ctx.save();
      if (occupiedAt(state, cell)) {
        // One perspective-correct frame per combat destination, plus a small
        // X (matching the 2-D attack marker). Replaces the old double circles.
        drawCellOutline(cell, 'rgba(255, 112, 88, 0.98)', 1.8, 0.98);
        const crossR = radius * 0.42;
        ctx.beginPath();
        ctx.moveTo(p[0] - crossR, p[1] - crossR * 0.65);
        ctx.lineTo(p[0] + crossR, p[1] + crossR * 0.65);
        ctx.moveTo(p[0] + crossR, p[1] - crossR * 0.65);
        ctx.lineTo(p[0] - crossR, p[1] + crossR * 0.65);
        ctx.strokeStyle = 'rgba(255, 196, 134, 0.95)';
        ctx.lineWidth = Math.max(1.2, radius * 0.16);
        ctx.lineCap = 'round';
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(p[0], p[1], radius * 0.42, 0, Math.PI * 2);
        const g = ctx.createRadialGradient(p[0], p[1], 0.5, p[0], p[1], radius * 0.42);
        g.addColorStop(0, 'rgba(255, 238, 176, 1)');
        g.addColorStop(1, 'rgba(238, 180, 80, 0.95)');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(68, 39, 16, 0.55)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

function animationTick(_time: number): void {
  animHandle = 0;
  const canvas = animCanvas;
  const options = animOptions;
  if (!canvas || !canvas.isConnected || !options) {
    animCanvas = null;
    animOptions = null;
    return;
  }
  renderBoard3d(canvas, { ...options, entering: false, flipIds: null });
}

/** Paint the 3-D view. Safe to call after every render; no state is mutated. */
export function renderBoard3d(canvas: HTMLCanvasElement, options: Board3dOptions): void {
  const now = performance.now();
  // A committed/new state ends all transient animations tied to the old state.
  if (activeMove && (activeMove.canvas !== canvas || activeMove.state !== options.state)) activeMove = null;
  if (activeClash && (activeClash.canvas !== canvas || activeClash.state !== options.state)) activeClash = null;
  if (enterAnim && (enterAnim.canvas !== canvas || enterAnim.state !== options.state)) enterAnim = null;
  if (flipState !== options.state) {
    activeFlips.clear();
    flipState = options.state;
  }
  pruneAnimations(now);
  if (options.entering && !reducedMotion3d()) {
    if (!enterAnim || enterAnim.canvas !== canvas || enterAnim.state !== options.state) {
      enterAnim = { canvas, state: options.state, start: now, duration: 620 };
    }
  }
  if (options.flipIds && options.flipIds.size && !reducedMotion3d()) {
    for (const id of options.flipIds) {
      if (!activeFlips.has(id)) activeFlips.set(id, { start: now, duration: 360 });
    }
  }

  const rect = canvas.getBoundingClientRect();
  const cssW = rect.width || 900;
  const cssH = rect.height || (cssW * H) / W;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const bw = Math.max(1, Math.round(cssW * dpr));
  const bh = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(bw / W, 0, 0, bh / H, 0, 0);
  ctx.clearRect(0, 0, W, H);

  // Warm studio backdrop.
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.35, 10, W * 0.5, H * 0.35, W * 0.78);
  bg.addColorStop(0, '#4a3b2d');
  bg.addColorStop(0.55, '#2a231c');
  bg.addColorStop(1, '#100e0c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // The board surface (wood texture + rails + cell marks) is state-independent;
  // cache it at backing-store resolution so per-frame piece/effect animation
  // does not re-map the wood atlas hundreds of times.
  const lang = options.lang ?? 'zh';
  const cacheKey = `${bw}x${bh}|${lang}|${woodAssetsVersion}`;
  if (!boardLayerCache || boardLayerCache.key !== cacheKey) {
    const layer = document.createElement('canvas');
    layer.width = bw;
    layer.height = bh;
    const layerCtx = layer.getContext('2d');
    if (layerCtx) {
      layerCtx.setTransform(bw / W, 0, 0, bh / H, 0, 0);
      drawBoardBase(layerCtx, lang);
      boardLayerCache = { key: cacheKey, canvas: layer };
    }
  }
  if (boardLayerCache) ctx.drawImage(boardLayerCache.canvas, 0, 0, W, H);
  else drawBoardBase(ctx, lang);

  const enterT =
    enterAnim && enterAnim.canvas === canvas && enterAnim.state === options.state
      ? clamp01((now - enterAnim.start) / enterAnim.duration)
      : null;
  const movingId =
    activeMove && activeMove.canvas === canvas && activeMove.state === options.state
      ? activeMove.pieceId
      : null;

  // Collect occupants and paint far-to-near (larger world y first).
  const cells: { cell: number; occupants: readonly Piece[] }[] = [];
  for (let cell = 0; cell < 60; cell++) {
    const occupants = piecesAt(options.state, cell);
    if (occupants.length) cells.push({ cell, occupants });
  }
  cells.sort((a, b) => cellWorld(b.cell).y - cellWorld(a.cell).y);
  for (const { cell, occupants } of cells) {
    let drawn = occupants;
    if (movingId !== null) {
      const remaining = occupants.filter((piece) => piece.id !== movingId);
      if (remaining.length !== occupants.length) drawn = remaining;
    }
    // The moving piece carries its own base in the transient layer. Keep the
    // base here only when other stacked pieces remain on the source cell.
    if (!drawn.length) continue;
    const c = cellWorld(cell);
    ctx.save();
    if (enterT !== null) {
      const delay = ((c.row * 5 + c.col) % 60) * 0.004;
      const local = easeOutCubic(clamp01((enterT - delay) / 0.76));
      ctx.translate(0, -24 * (1 - local));
      ctx.globalAlpha = 0.15 + 0.85 * local;
    }
    const shake = clashOffset(now, cell, options.state, canvas);
    if (shake[0] !== 0 || shake[1] !== 0) ctx.translate(shake[0], shake[1]);
    drawBase(ctx, c.x, c.y, drawn[0]!.side);
    drawn.forEach((piece, idx) => {
      const n = drawn.length;
      const offset = n > 1 ? (idx - (n - 1) / 2) * 0.11 : 0;
      const isSelected =
        options.selectedPieceId != null
          ? piece.id === options.selectedPieceId
          : options.selected === cell;
      const flip = activeFlips.get(piece.id);
      const flipScale = flip
        ? 0.06 + 0.94 * easeOutCubic(clamp01((now - flip.start) / flip.duration))
        : 1;
      ctx.save();
      if (flipScale < 0.999) {
        const centerX = project(c.x + offset, c.y, 0)[0];
        ctx.translate(centerX, 0);
        ctx.scale(flipScale, 1);
        ctx.translate(-centerX, 0);
      }
      drawBlock(
        ctx,
        c.x + offset,
        c.y,
        piece.side,
        piece,
        faceUpForCell(cell, piece, options),
        options,
        isSelected,
      );
      ctx.restore();
    });
    ctx.restore();
  }

  // The piece in flight (or held at the collision point until state commits).
  if (activeMove && activeMove.canvas === canvas && activeMove.state === options.state) {
    const pos = movingWorld(activeMove, now);
    ctx.save();
    const shake = clashOffset(now, activeMove.move.to, options.state, canvas);
    if (shake[0] !== 0 || shake[1] !== 0) ctx.translate(shake[0], shake[1]);
    drawBase(ctx, pos.x, pos.y, activeMove.piece.side);
    drawBlock(ctx, pos.x, pos.y, activeMove.piece.side, activeMove.piece, activeMove.faceUp, options, false);
    ctx.restore();
  }

  drawMarkers(ctx, options);

  if (hasLiveAnimation(now)) {
    animCanvas = canvas;
    animOptions = options;
    if (!animHandle) animHandle = requestAnimationFrame(animationTick);
  }
}

/** Start the 3-D equivalent of effects.animatePieceMove (same duration/waits). */
export function startBoard3dMoveAnimation(
  canvas: HTMLCanvasElement,
  move: Move,
  piece: Piece,
  pieceId: string,
  duration: number,
  options: Board3dOptions,
): void {
  if (duration <= 0 || reducedMotion3d()) return;
  activeMove = {
    canvas,
    state: options.state,
    piece,
    pieceId,
    move,
    start: performance.now(),
    duration,
    faceUp: faceUpForCell(move.from, piece, options),
  };
  renderBoard3d(canvas, options);
}

/** Brief target-piece wobble while the hidden 2-D clash animation runs. */
export function startBoard3dClashAnimation(
  canvas: HTMLCanvasElement,
  cell: number,
  heavy: boolean,
  options: Board3dOptions,
): void {
  if (reducedMotion3d()) return;
  activeClash = {
    canvas,
    state: options.state,
    cell,
    start: performance.now(),
    duration: heavy ? 380 : 260,
    heavy,
  };
  renderBoard3d(canvas, options);
}

/** Logical 1000x700 point of a cell (used by projected SVG trails). */
export function board3dCellLogical(cell: number, z = 0.02): Pt {
  const c = cellWorld(cell);
  return project(c.x, c.y, z);
}

/** CSS-pixel point relative to the canvas/stage (used by DOM FX helpers). */
export function board3dCellPixel(
  canvas: HTMLCanvasElement,
  cell: number,
  z = 0.25,
): { x: number; y: number } {
  const p = board3dCellLogical(cell, z);
  const rect = canvas.getBoundingClientRect();
  return { x: (p[0] / W) * rect.width, y: (p[1] / H) * rect.height };
}

function pointInPoly(x: number, y: number, pts: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i]![0], yi = pts[i]![1];
    const xj = pts[j]![0], yj = pts[j]![1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Does a point hit the visible front, top or near-side face of an upright block? */
function hitsPiece(x: number, y: number, px: number, py: number): boolean {
  const z0 = BASE_H;
  const z1 = BASE_H + PIECE_H;
  const xl = px - PIECE_W / 2, xr = px + PIECE_W / 2;
  const yf = py - PIECE_D / 2, yb = py + PIECE_D / 2;
  const front: Pt[] = [
    project(xl, yf, z1),
    project(xr, yf, z1),
    project(xr, yf, z0),
    project(xl, yf, z0),
  ];
  if (pointInPoly(x, y, front)) return true;
  const top: Pt[] = [
    project(xl, yb, z1),
    project(xr, yb, z1),
    project(xr, yf, z1),
    project(xl, yf, z1),
  ];
  if (pointInPoly(x, y, top)) return true;
  if (px > 0.01) {
    const side = [project(xl, yf, z0), project(xl, yb, z0), project(xl, yb, z1), project(xl, yf, z1)];
    if (pointInPoly(x, y, side)) return true;
  } else if (px < -0.01) {
    const side = [project(xr, yf, z0), project(xr, yb, z0), project(xr, yb, z1), project(xr, yf, z1)];
    if (pointInPoly(x, y, side)) return true;
  }
  return false;
}

/** Convert a pointer event on the 3-D canvas into a board cell (or null). */
export function pickBoard3dCell(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  options?: Board3dOptions,
): number | null {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const x = ((clientX - rect.left) / rect.width) * W;
  const y = ((clientY - rect.top) / rect.height) * H;

  // Only accept taps inside the projected board surface.
  const boardPoly: Pt[] = [
    project(-BX, BY, 0),
    project(BX, BY, 0),
    project(BX, -BY, 0),
    project(-BX, -BY, 0),
  ];
  if (!pointInPoly(x, y, boardPoly)) return null;

  // A selected piece paints its legal destinations above the blocks so the
  // marker stays visible even when a nearer row overlaps it. Give those
  // explicitly offered destination markers priority over the block faces
  // beneath them; otherwise a valid move/attack target behind a tall near
  // piece would select that near piece instead.
  if (options) {
    const targets = new Set<number>();
    options.legalMoves?.forEach((move) => targets.add(move.to));
    options.swapTargets?.forEach((cell) => targets.add(cell));
    let bestTarget: number | null = null;
    let bestTargetD = Infinity;
    for (const cell of targets) {
      const c = cellWorld(cell);
      const p = project(c.x, c.y, 0);
      const scaleP = project(c.x + 0.55, c.y, 0);
      const radius = Math.max(4, Math.abs(scaleP[0] - p[0]) * 0.68);
      const d = (p[0] - x) ** 2 + (p[1] - y) ** 2;
      if (d <= radius * radius && d < bestTargetD) {
        bestTargetD = d;
        bestTarget = cell;
      }
    }
    if (bestTarget !== null) return bestTarget;
  }

  // Pieces rise above their cell centres. Hit-test the visible cuboid faces
  // first, nearest cell to farthest, so tapping a tall face/body selects that
  // piece rather than the background cell whose centre is closest on screen.
  if (options) {
    const nearFirst: { cell: number; occupants: readonly Piece[] }[] = [];
    for (let cell = 0; cell < 60; cell++) {
      const occupants = piecesAt(options.state, cell);
      if (occupants.length) nearFirst.push({ cell, occupants });
    }
    nearFirst.sort((a, b) => cellWorld(a.cell).y - cellWorld(b.cell).y);
    for (const { cell, occupants } of nearFirst) {
      const c = cellWorld(cell);
      for (let i = occupants.length - 1; i >= 0; i--) {
        const offset = occupants.length > 1 ? (i - (occupants.length - 1) / 2) * 0.11 : 0;
        if (hitsPiece(x, y, c.x + offset, c.y)) return cell;
      }
    }
  }

  let best: number | null = null;
  let bestD = Infinity;
  for (let cell = 0; cell < 60; cell++) {
    const p = cellP(cell);
    const d = (p[0] - x) ** 2 + (p[1] - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = cell;
    }
  }
  return best;
}
