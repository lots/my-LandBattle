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
import type { GameState, Kind, Piece, Side } from '../engine/types';
import { INSIGNIA_CODES, INSIGNIA_ICONS } from './boardView';
import { localize, type Language } from './i18n';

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
}

/* Logical canvas size (10:7). A taller frame keeps the raised camera's board
   large while leaving room above/below for the full perspective footprint. */
const W = 1000;
const H = 700;

/* World dimensions: 5 columns x 12 rows with the Blender script's spacing. */
const BX = 3.1;
const BY = 6.9;
const BZ = 0.25;
const CELL_X = 1.0;
const CELL_Y = 1.05;
const START_X = -2 * CELL_X;
const START_Y = -(11 * CELL_Y) / 2;

/* Blender-script piece and base dimensions. */
const BASE_W = 0.86;
const BASE_D = 0.86;
const BASE_H = 0.06;
const PIECE_W = 0.76;
const PIECE_D = 0.34;
const PIECE_H = 0.48;

/* One-point camera. Raised above the original 25-degree concept view so the
   closer rows overlap less and pieces/bases are easier to tap in live play. */
const PITCH = (36 * Math.PI) / 180;
const CAM_DIST = 9.5;
const TARGET = [0, -3.5, 0.15] as const;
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

const images: Partial<Record<Kind, HTMLImageElement>> = {};
let imagesPromise: Promise<void> | null = null;

/** Preload the existing insignia PNGs; call once from App startup. */
export function preloadBoard3dImages(): Promise<void> {
  if (imagesPromise) return imagesPromise;
  if (typeof Image === 'undefined') {
    imagesPromise = Promise.resolve();
    return imagesPromise;
  }
  imagesPromise = Promise.all(
    (Object.keys(INSIGNIA_ICONS) as Kind[]).map(
      (kind) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = INSIGNIA_ICONS[kind];
          images[kind] = img;
        }),
    ),
  ).then(() => undefined);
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

function drawBoardBase(ctx: CanvasRenderingContext2D, lang: Language): void {
  // Front wooden edge / thickness.
  const front: Pt[] = [
    project(-BX, -BY, -BZ),
    project(BX, -BY, -BZ),
    project(BX, -BY, 0),
    project(-BX, -BY, 0),
  ];
  poly(ctx, front, '#392516');
  worldLine(ctx, [-BX, -BY], [BX, -BY], '#8f6c43', 1.2);

  // Outer wooden rim.
  const outer: Pt[] = [
    project(-BX, BY, 0),
    project(BX, BY, 0),
    project(BX, -BY, 0),
    project(-BX, -BY, 0),
  ];
  poly(ctx, outer, '#67472b');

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

  // Wood grain: faint, deterministic streaks.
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

  // Camp circles + labels.
  for (const cell of CAMPS) {
    const c = cellWorld(cell);
    const center = project(c.x, c.y, 0);
    const r = 0.36;
    const pts: Pt[] = [];
    for (let k = 0; k < 28; k++) {
      const a = (Math.PI * 2 * k) / 28;
      pts.push(project(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, 0));
    }
    poly(ctx, pts, 'rgba(211, 181, 131, 0.6)');
    strokePoly(ctx, pts, 'rgba(99, 74, 43, 0.7)', 0.8);
    ctx.save();
    ctx.fillStyle = 'rgba(78, 57, 34, 0.75)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 8px Georgia, "Times New Roman", serif';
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

  const m = side === 'red'
    ? { top: '#b34838', front: '#883024', side: '#592018', edge: '#dfa274' }
    : { top: '#37637d', front: '#23475d', side: '#142d3d', edge: '#93b9cc' };
  const xl = x - BASE_W / 2, xr = x + BASE_W / 2;
  const yf = y - BASE_D / 2, yb = y + BASE_D / 2;
  // Side face toward the centreline.
  if (x > 0.01) {
    poly(ctx, [project(xl, yf, 0), project(xl, yb, 0), project(xl, yb, BASE_H), project(xl, yf, BASE_H)], m.side);
  } else if (x < -0.01) {
    poly(ctx, [project(xr, yf, 0), project(xr, yb, 0), project(xr, yb, BASE_H), project(xr, yf, BASE_H)], m.side);
  }
  poly(ctx, [project(xl, yf, 0), project(xr, yf, 0), project(xr, yf, BASE_H), project(xl, yf, BASE_H)], m.front);
  const top = [project(xl, yb, BASE_H), project(xr, yb, BASE_H), project(xr, yf, BASE_H), project(xl, yf, BASE_H)];
  poly(ctx, top, m.top);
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
  roundRect(ctx, left, top, w, h, r);
  if (faceUp) {
    const g = ctx.createLinearGradient(left, top, left + w, top + h);
    if (side === 'red') {
      g.addColorStop(0, '#bd3d2e');
      g.addColorStop(0.48, '#982a21');
      g.addColorStop(1, '#6e1c17');
    } else {
      g.addColorStop(0, '#3b6a88');
      g.addColorStop(0.48, '#274b64');
      g.addColorStop(1, '#112a3d');
    }
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = side === 'red' ? 'rgba(255, 211, 162, 0.72)' : 'rgba(190, 226, 247, 0.68)';
    ctx.lineWidth = Math.max(0.7, h * 0.018);
    ctx.stroke();
    roundRect(ctx, left + w * 0.055, top + h * 0.075, w * 0.89, h * 0.85, r * 0.65);
    ctx.strokeStyle = 'rgba(255, 239, 211, 0.22)';
    ctx.lineWidth = Math.max(0.35, h * 0.009);
    ctx.stroke();

    const img = images[piece.kind];
    const iconSize = Math.min(h * 0.64, w * 0.32);
    const iconX = left + w * 0.115;
    const iconY = top + (h - iconSize) / 2;
    if (img?.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, iconX, iconY, iconSize, iconSize);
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
    ctx.fillStyle = '#ffebc5';
    ctx.shadowColor = 'rgba(45, 7, 3, 0.72)';
    ctx.shadowBlur = Math.max(1, h * 0.025);
    ctx.shadowOffsetY = Math.max(0.5, h * 0.018);
    ctx.fillText(label, left + w * 0.42, top + h * (english ? 0.39 : 0.37));
    ctx.restore();

    // Symbol chip.
    const sym = KIND_INFO[piece.kind].symbol;
    const symSize = Math.max(h * 0.125, 5);
    const chipW = Math.max(w * 0.085, symSize * 1.45);
    const chipH = symSize * 1.35;
    const chipX = left + w * 0.43;
    const chipY = top + h * 0.66;
    roundRect(ctx, chipX, chipY, chipW, chipH, chipH * 0.3);
    ctx.fillStyle = 'rgba(30, 13, 7, 0.4)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 233, 188, 0.62)';
    ctx.lineWidth = Math.max(0.4, h * 0.011);
    ctx.stroke();
    ctx.fillStyle = '#fff0cf';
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
    const g = ctx.createLinearGradient(left, top, left + w, top + h);
    g.addColorStop(0, '#2b4254');
    g.addColorStop(0.6, '#142432');
    g.addColorStop(1, '#08111a');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(207, 181, 125, 0.58)';
    ctx.lineWidth = Math.max(0.7, h * 0.018);
    ctx.stroke();
    roundRect(ctx, left + w * 0.055, top + h * 0.075, w * 0.89, h * 0.85, r * 0.65);
    ctx.strokeStyle = 'rgba(219, 194, 140, 0.24)';
    ctx.lineWidth = Math.max(0.35, h * 0.009);
    ctx.stroke();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.min(h * 0.42, w * 0.26)}px "KaiTi", "STKaiti", Georgia, serif`;
    ctx.fillStyle = 'rgba(226, 198, 140, 0.82)';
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
  const sideColor = side === 'red' ? '#5e2619' : '#112535';
  const topColor = side === 'red' ? '#b08a5a' : '#3d5a6d';

  // Side face toward the centreline.
  if (x > 0.01) {
    const q = [project(xl, yf, z0), project(xl, yb, z0), project(xl, yb, z1), project(xl, yf, z1)];
    poly(ctx, q, sideColor);
    strokePoly(ctx, q, 'rgba(255, 230, 190, 0.16)', 0.6);
  } else if (x < -0.01) {
    const q = [project(xr, yf, z0), project(xr, yb, z0), project(xr, yb, z1), project(xr, yf, z1)];
    poly(ctx, q, sideColor);
    strokePoly(ctx, q, 'rgba(255, 230, 190, 0.16)', 0.6);
  }

  // Top face, slightly bevel-lit.
  const top = [project(xl, yb, z1), project(xr, yb, z1), project(xr, yf, z1), project(xl, yf, z1)];
  const tg = ctx.createLinearGradient(top[0]![0], top[0]![1], top[3]![0], top[3]![1]);
  tg.addColorStop(0, side === 'red' ? '#cda875' : '#577688');
  tg.addColorStop(1, topColor);
  poly(ctx, top, tg);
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
    const rx = 0.44 * scale, ry = 0.44 * scale;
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

/** Paint the 3-D view. Safe to call after every render; no state is mutated. */
export function renderBoard3d(canvas: HTMLCanvasElement, options: Board3dOptions): void {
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

  drawBoardBase(ctx, options.lang ?? 'zh');

  // Collect occupants and paint far-to-near (larger world y first).
  const cells: { cell: number; occupants: readonly Piece[] }[] = [];
  for (let cell = 0; cell < 60; cell++) {
    const occupants = piecesAt(options.state, cell);
    if (occupants.length) cells.push({ cell, occupants });
  }
  cells.sort((a, b) => cellWorld(b.cell).y - cellWorld(a.cell).y);
  for (const { cell, occupants } of cells) {
    const c = cellWorld(cell);
    drawBase(ctx, c.x, c.y, occupants[0]!.side);
    occupants.forEach((piece, idx) => {
      const n = occupants.length;
      const offset = n > 1 ? (idx - (n - 1) / 2) * 0.11 : 0;
      const isSelected =
        options.selectedPieceId != null
          ? piece.id === options.selectedPieceId
          : options.selected === cell;
      drawBlock(ctx, c.x + offset, c.y, piece.side, piece, faceUpForCell(cell, piece, options), options, isSelected);
    });
  }
  drawMarkers(ctx, options);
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
