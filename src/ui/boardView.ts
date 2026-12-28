/**
 * Board view — turns `GameState` into the inner HTML of the board.
 *
 * This module is intentionally a pure-ish string builder: it has no event
 * listeners and no mutable game state. `App.render()` recreates the whole
 * board innerHTML on every render and delegates clicks to `data-action="cell"`
 * plus `data-cell`. Hover previews read `.node.is-legal` / `.node.is-attack`.
 *
 * DOM layers inside `.board` (bottom → top; z-indices live in board.css):
 *   .board__lines   static SVG artwork (roads, railways, compass)
 *   .nodes         60 <button class="node"> hit targets / accessible labels
 *   .route-layer   last-move trail and the hover preview polyline
 *   .pieces        absolutely positioned piece tiles (pointer-events: none).
 *                  Modern camp stacks are rendered from state.campStacks, fanned
 *                  via --stack-pos; hidden backs never include health markup.
 *   .markers       selected ring, gold dots for empty destinations, red rings
 *                  for attacks, swap hints, a dashed last-move marker and
 *                  Modern stack-count badges (data-cell on badge)
 *   #fx-layer      transient WAAPI particles/flashes created by effects.ts
 *   #callout-layer centered combat callout text
 *
 * Visibility rule (`viewSide`):
 *   - `null` → open board, every piece face-up;
 *   - otherwise the viewer sees own side's pieces face-up plus ONLY enemy
 *     pieces with `revealed === true`.
 * A hidden piece's markup contains no kind and no health — only `piece--back`
 * + side — so neither sighted players nor casual DOM inspection in pass-and-play
 * see its identity/health. Visible Modern ranked tiles add `piece--has-hp`,
 * `.piece__hp-bar` and `.piece__hp-num`. ariaLabelForCell() uses `piecesAt()`
 * so Modern camp stacks list every occupant the viewer may know.
 * (This is a local display-layer protection, not network security.)
 *
 * Occupancy: never scan state.cells directly here — use piecesAt()/campStacks
 * for cells, piece ids and accessible labels.
 *
 * Position conversion: the engine's `cellPoint()` is in a logical 1000×1560
 * board space; templates use CSS percentages. `effects.ts` does the pixel
 * conversion for WAAPI animations using `getBoundingClientRect()`.
 */
import {
  ALL_ROAD_EDGES,
  CAMPS,
  CELL_COUNT,
  HQ_SET,
  RAIL_EDGES,
  VIEW_H,
  VIEW_W,
  cellPoint,
  isRailEdge,
} from '../engine/board';
import { piecesAt } from '../engine/occupancy';
import { KIND_INFO } from '../engine/pieces';
import type { GameState, Kind, Move, Piece, Side } from '../engine/types';
import { kindName, localize, sideName, type Language } from './i18n';
import armyIcon from '../assets/insignia/army.png';
import battalionIcon from '../assets/insignia/battalion.png';
import bombIcon from '../assets/insignia/bomb.png';
import brigadeIcon from '../assets/insignia/brigade.png';
import commanderIcon from '../assets/insignia/commander.png';
import companyIcon from '../assets/insignia/company.png';
import divisionIcon from '../assets/insignia/division.png';
import engineerIcon from '../assets/insignia/engineer.png';
import flagIcon from '../assets/insignia/flag.png';
import mineIcon from '../assets/insignia/mine.png';
import platoonIcon from '../assets/insignia/platoon.png';
import regimentIcon from '../assets/insignia/regiment.png';

/** English-mode face skin: reference insignia, code and symbol per piece kind. */
export const INSIGNIA_ICONS: Record<Kind, string> = {
  commander: commanderIcon,
  army: armyIcon,
  division: divisionIcon,
  brigade: brigadeIcon,
  regiment: regimentIcon,
  battalion: battalionIcon,
  company: companyIcon,
  platoon: platoonIcon,
  engineer: engineerIcon,
  bomb: bombIcon,
  mine: mineIcon,
  flag: flagIcon,
};

export const INSIGNIA_CODES: Record<Kind, string> = {
  commander: 'FM',
  army: 'GEN',
  division: 'MG',
  brigade: 'BG',
  regiment: 'COL',
  battalion: 'MAJ',
  company: 'CPT',
  platoon: 'LT',
  engineer: 'ENG',
  bomb: 'B',
  mine: 'M',
  flag: 'FLG',
};

export type PieceSkin = 'insignia' | 'woodcut';

/** Traditional vertical labels for the woodcut skin (red and blue share them). */
export const WOODCUT_NAMES: Record<Kind, string> = {
  commander: '司令',
  army: '軍長',
  division: '師長',
  brigade: '旅長',
  regiment: '團長',
  battalion: '營長',
  company: '連長',
  platoon: '排長',
  engineer: '工兵',
  bomb: '炸彈',
  mine: '地雷',
  flag: '軍旗',
};

const woodcutSvg = (body: string): string =>
  `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** Original woodblock-inspired line art (not copied from the reference booklet). */
export const WOODCUT_ART: Record<Kind, string> = {
  commander: woodcutSvg(
    '<circle cx="32" cy="32" r="23"/><path d="M32 7l5.4 18.2L56 30l-15 8.4L44 57 32 45 20 57l3-18.6L8 30l18.6-4.8z"/><circle cx="32" cy="32" r="6"/>',
  ),
  army: woodcutSvg(
    '<path d="M17 50L47 18M47 50L17 18"/><circle cx="49" cy="16" r="4"/><circle cx="15" cy="16" r="4"/><path d="M29 29l6 6M29 35l6-6"/><path d="M10 56h44"/>',
  ),
  division: woodcutSvg(
    '<path d="M32 7l25 25-25 25L7 32z"/><path d="M32 19l3.7 8.4L44 31l-8.3 3.6L32 43l-3.7-8.4L20 31l8.3-3.6z"/>',
  ),
  brigade: woodcutSvg(
    '<path d="M15 10h34v23c0 10-8 16-17 21-9-5-17-11-17-21z"/><path d="M22 23l10 8 10-8M22 35l10 8 10-8"/>',
  ),
  regiment: woodcutSvg(
    '<path d="M16 9h32v25L32 53 16 34z"/><path d="M23 24l9 8 9-8M23 35l9 8 9-8"/>',
  ),
  battalion: woodcutSvg(
    '<path d="M20 11v44M20 15h28l-7 9 7 9H20"/><path d="M11 56h28"/>',
  ),
  company: woodcutSvg(
    '<circle cx="32" cy="31" r="20"/><path d="M22 29l10 8 10-8M22 40l10 8 10-8"/>',
  ),
  platoon: woodcutSvg(
    '<path d="M13 23l19 15 19-15"/><path d="M13 41h38"/><circle cx="32" cy="13" r="3"/>',
  ),
  engineer: woodcutSvg(
    '<circle cx="32" cy="32" r="11"/><circle cx="32" cy="32" r="4"/><path d="M32 8v10M32 46v10M8 32h10M46 32h10M15 15l7 7M42 42l7 7M49 15l-7 7M22 42l-7 7"/>',
  ),
  bomb: woodcutSvg(
    '<circle cx="27" cy="39" r="15"/><path d="M37 27c2-8 9-12 17-9M44 14l-2 5M52 18l-4 3M49 10l1 6"/><path d="M21 35c1-4 4-7 8-8"/>',
  ),
  mine: woodcutSvg(
    '<circle cx="32" cy="32" r="13"/><circle cx="32" cy="32" r="5"/><path d="M32 8v11M32 45v11M8 32h11M45 32h11M15 15l8 8M41 41l8 8M49 15l-8 8M23 41l-8 8"/>',
  ),
  flag: woodcutSvg(
    '<path d="M20 10v46M20 14h29l-7 9 7 9H20"/><path d="M11 56h42"/><path d="M26 31c5-5 10-5 15 0"/>',
  ),
};

/** Inputs needed to render one board snapshot. Owned by `App.render()`. */
export interface BoardRenderOptions {
  /** Authoritative game state (never mutate it from the view). */
  state: GameState;
  /** null = open board (all faces visible). */
  viewSide: Side | null;
  /**
   * Active UI language. English switches face-up tiles to the insignia skin
   * (icon + reference code + symbol); Chinese keeps the standard name tiles.
   * Hidden backs and all data/identity attributes are identical in both modes.
   */
  lang?: Language;
  /**
   * Online spectator: every piece is face-up except Headquarters cells when
   * `showHqInOpen` is off. Ignored for normal hidden-view players.
   */
  spectator?: boolean;
  /**
   * Open-board display: show pieces standing inside Headquarters. Default
   * false, so open play / replay / spectator / game-over hide HQ contents.
   */
  showHqInOpen?: boolean;
  /** Face-up skin: current insignia (default) or traditional woodcut. */
  pieceSkin?: PieceSkin;
  /** Cell index of the currently selected piece, or null. */
  selected: number | null;
  /**
   * Stable id of the selected piece. Required in Modern Rules when several
   * pieces are stacked in one camp (the cell alone cannot identify which one).
   * If omitted, the old cell-only behavior is used (Classic/simple callers).
   */
  selectedPieceId?: string | null;
  /** Legal destinations of the selected piece; empty/null when nothing is selected. */
  legalMoves: readonly Move[] | null;
  /** During setup: own pieces that can legally be swapped with the selected one. */
  swapTargets?: ReadonlySet<number> | null;
  /** Ids that have just become public and should play a reveal flip. */
  flipIds?: ReadonlySet<string>;
  /** Play the initial scattering animation on the pieces layer. */
  entering?: boolean;
  /** Whether the current viewer may give commands (used for aria hints only). */
  canControl?: boolean;
}

const fmt = (n: number): string => Number(n.toFixed(3)).toString();
const pctX = (x: number): string => `${fmt((x / VIEW_W) * 100)}%`;
const pctY = (y: number): string => `${fmt((y / VIEW_H) * 100)}%`;

/** Cached static SVG artwork; it only depends on board geometry. */
let cachedLines: string | null = null;

function pointsOf(path: readonly number[]): string {
  return path.map((c) => `${fmt(cellPoint(c).x)},${fmt(cellPoint(c).y)}`).join(' ');
}

/**
 * Static SVG artwork for the board: margins, roads, railway, compass watermark.
 * Cached after first call. Markup relies on CSS classes in board.css
 * (`board__border`, `rail-base`, `rail-dash`, `compass-*`, ...).
 */
export function boardLinesMarkup(): string {
  if (cachedLines) return cachedLines;
  const roadParts: string[] = [];
  for (const { a, b } of ALL_ROAD_EDGES) {
    if (isRailEdge(a, b)) continue;
    const pa = cellPoint(a);
    const pb = cellPoint(b);
    roadParts.push(`M${fmt(pa.x)} ${fmt(pa.y)}L${fmt(pb.x)} ${fmt(pb.y)}`);
  }
  const railParts: string[] = [];
  for (const { a, b } of RAIL_EDGES) {
    const pa = cellPoint(a);
    const pb = cellPoint(b);
    railParts.push(`M${fmt(pa.x)} ${fmt(pa.y)}L${fmt(pb.x)} ${fmt(pb.y)}`);
  }
  cachedLines = `
    <defs>
      <radialGradient id="boardVignette" cx="50%" cy="44%" r="75%">
        <stop offset="0%" stop-color="#fff7e4" stop-opacity="0.55"/>
        <stop offset="65%" stop-color="#f3e2c0" stop-opacity="0.08"/>
        <stop offset="100%" stop-color="#3b2412" stop-opacity="0.22"/>
      </radialGradient>
      <filter id="railGlow" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="7"/>
      </filter>
    </defs>
    <rect x="0" y="0" width="${VIEW_W}" height="${VIEW_H}" fill="url(#boardVignette)"/>
    <rect x="24" y="24" width="952" height="1512" rx="34" class="board__border"/>
    <rect x="39" y="39" width="922" height="1482" rx="24" class="board__border board__border--inner"/>
    <g class="board__corner" aria-hidden="true">
      <path d="M60 118V74q0-14 14-14h44" />
      <path d="M940 118V74q0-14-14-14h-44" />
      <path d="M60 1442v44q0 14 14 14h44" />
      <path d="M940 1442v44q0 14-14 14h-44" />
    </g>
    <g class="board__roads">${roadParts.map((d) => `<path d="${d}"/>`).join('')}</g>
    <g class="board__rails" fill="none">
      <path class="rail-glow" d="${railParts.join('')}" filter="url(#railGlow)"/>
      <path class="rail-glow-slim" d="${railParts.join('')}"/>
      <path class="rail-base" d="${railParts.join('')}"/>
      <path class="rail-dash" d="${railParts.join('')}"/>
    </g>
    <g class="board__compass" transform="translate(500 780)" aria-hidden="true">
      <circle r="124" class="compass-ring compass-ring--outer"/>
      <circle r="96" class="compass-ring"/>
      <circle r="8" class="compass-core"/>
      <g class="compass-ticks">
        ${Array.from(
          { length: 32 },
          (_, i) =>
            `<line x1="0" y1="${i % 4 === 0 ? -116 : -112}" x2="0" y2="-104" transform="rotate(${i * 11.25})"/>`,
        ).join('')}
      </g>
      <path class="compass-star" d="M0-82 14-18 72 0 14 18 0 82-14 18-72 0-14-18Z"/>
      <path class="compass-star compass-star--diag" d="M0-58 8-12 48 0 8 12 0 58-8 12-48 0-8-12Z" transform="rotate(45)"/>
      <text y="142" text-anchor="middle" class="compass-label">陆 战</text>
    </g>
  `;
  return cachedLines;
}

/**
 * Visibility rule for one piece as seen by `viewSide`. Do not replace this
 * with a check on `piece.revealed` alone: owners must always see their own
 * un-revealed pieces.
 */
function isVisible(piece: Piece, viewSide: Side | null): boolean {
  if (viewSide === null) return true;
  if (piece.side === viewSide) return true;
  return piece.revealed;
}

/**
 * HQ visibility rule: in an open board (viewSide === null) or online spectator
 * view, Headquarters stays face-down unless the option explicitly enables it.
 * Hidden-player views keep their existing own-piece/revealed rules.
 */
function hqHidden(
  cell: number,
  spectator: boolean | undefined,
  viewSide: Side | null,
  showHqInOpen: boolean | undefined,
): boolean {
  if (!HQ_SET.has(cell) || showHqInOpen) return false;
  return !!spectator || viewSide === null;
}

/**
 * Accessible name for a cell button. It must describe only what the viewer is
 * allowed to see — never use KIND_INFO for an unrevealed enemy here.
 */
function ariaLabelForCell(
  state: GameState,
  cell: number,
  viewSide: Side | null,
  canControl: boolean,
  lang: Language,
  spectator: boolean | undefined,
  showHqInOpen: boolean | undefined,
): string {
  const kindText = CAMPS.has(cell)
    ? localize(lang, '行营', 'Camp')
    : HQ_SET.has(cell)
      ? localize(lang, '大本营', 'Headquarters')
      : localize(lang, '兵站', 'Station');
  const occupants = piecesAt(state, cell);
  if (occupants.length === 0) return localize(lang, `空${kindText}`, `Empty ${kindText.toLowerCase()}`);
  const seatHidden = hqHidden(cell, spectator, viewSide, showHqInOpen);
  if (state.ruleset === 'modern' && CAMPS.has(cell)) {
    // Camp stack: describe every piece the viewer is allowed to know about.
    const parts = occupants.map((piece) => {
      if (seatHidden || !isVisible(piece, viewSide)) return localize(lang, `${sideName(piece.side, 'zh')}暗子`, `${sideName(piece.side, 'en')} hidden piece`);
      const hp = piece.health !== undefined ? localize(lang, `，生命 ${piece.health}%`, `, health ${piece.health}%`) : '';
      return localize(
        lang,
        `${sideName(piece.side, 'zh')}${kindName(piece.kind, 'zh')} [${kindName(piece.kind, 'en')} / ${KIND_INFO[piece.kind].symbol}]${hp}`,
        `${sideName(piece.side, 'en')} ${kindName(piece.kind, 'en')} (${KIND_INFO[piece.kind].symbol})${hp}`,
      );
    });
    return localize(
      lang,
      `${kindText}，共 ${occupants.length} 枚：${parts.join('；')}${canControl ? '，可操作' : ''}`,
      `${kindText}, ${occupants.length} piece${occupants.length === 1 ? '' : 's'}: ${parts.join('; ')}${canControl ? ', playable' : ''}`,
    );
  }
  const piece = occupants[0]!;
  if (!seatHidden && isVisible(piece, viewSide)) {
    const hp =
      state.ruleset === 'modern' && piece.health !== undefined
        ? localize(lang, `，生命 ${piece.health}%`, `, health ${piece.health}%`)
        : '';
    return localize(
      lang,
      `${sideName(piece.side, 'zh')}${kindName(piece.kind, 'zh')} [${kindName(piece.kind, 'en')} / ${KIND_INFO[piece.kind].symbol}]${hp}，${kindText}${canControl ? '，可操作' : ''}`,
      `${sideName(piece.side, 'en')} ${kindName(piece.kind, 'en')} (${KIND_INFO[piece.kind].symbol})${hp}, ${kindText.toLowerCase()}${canControl ? ', playable' : ''}`,
    );
  }
  return localize(
    lang,
    `${sideName(piece.side, 'zh')}暗子，${kindText}`,
    `${sideName(piece.side, 'en')} hidden piece, ${kindText.toLowerCase()}`,
  );
}

/**
 * One piece tile. Classes drive colors via board.css. Every FACE-UP tile uses
 * the insignia skin: cutout badge, a large label and the language-neutral
 * symbol chip (KIND_INFO[kind].symbol: rank 9…1 / B(omb) M(ine) F(lag)).
 * Chinese mode puts the game name in the large label; English mode puts the
 * reference code from the Piece Symbol (EN) table there. Hidden backs get NO
 * badge, code, name or data-kind in either mode. `--x`/`--y` are percentages
 * of the board's inner box; `--i` is used for stagger delays of entry/reveal
 * animations.
 */
function pieceMarkup(
  piece: Piece,
  cell: number,
  options: BoardRenderOptions,
  index: number,
  stackPos: number,
  stackSize: number,
): string {
  const point = cellPoint(cell);
  const faceUp =
    !hqHidden(cell, options.spectator, options.viewSide, options.showHqInOpen) &&
    isVisible(piece, options.viewSide);
  const english = options.lang === 'en';
  const woodcut = options.pieceSkin === 'woodcut';
  const isSelected =
    options.selectedPieceId !== undefined && options.selectedPieceId !== null
      ? piece.id === options.selectedPieceId
      : options.selected === cell;
  const classes = ['piece', `piece--${piece.side}`, faceUp ? 'piece--face' : 'piece--back'];
  if (isSelected) classes.push('piece--selected');
  if (faceUp) classes.push(`piece--${piece.kind}`);
  if (faceUp) {
    if (woodcut) classes.push('piece--woodcut');
    else classes.push('piece--insignia', english ? 'piece--insignia-en' : 'piece--insignia-zh');
  }
  if (stackSize > 1) classes.push('piece--stacked');
  if (faceUp && options.state.ruleset === 'modern' && piece.health !== undefined) {
    classes.push('piece--has-hp');
    if (piece.health < 50) classes.push('piece--hp-low');
  }
  if (piece.kind === 'commander' && faceUp) classes.push('piece--commander');
  if (options.flipIds?.has(piece.id)) classes.push('piece--flip-in');
  if (
    faceUp &&
    options.viewSide !== null &&
    piece.side !== options.viewSide &&
    piece.revealed
  ) {
    classes.push('piece--intel');
  }
  const style = `--x:${pctX(point.x)};--y:${pctY(point.y)};--i:${index};--stack-pos:${stackPos};--stack-size:${stackSize}`;
  const attrs = `class="${classes.join(' ')}" style="${style}" data-piece-id="${piece.id}" data-cell="${cell}"`;
  if (!faceUp) {
    return `<div ${attrs} aria-hidden="true">
      <span class="piece__back-weave"></span>
      <span class="piece__seal">军</span>
      <span class="piece__corner-dot piece__corner-dot--tl"></span>
      <span class="piece__corner-dot piece__corner-dot--br"></span>
    </div>`;
  }
  const info = KIND_INFO[piece.kind];
  const hpMarkup =
    options.state.ruleset === 'modern' && piece.health !== undefined
      ? `<span class="piece__hp-bar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, piece.health))}%"></i></span><span class="piece__hp-num" aria-hidden="true">${piece.health}</span>`
      : '';
  if (woodcut) {
    const glyphs = [...WOODCUT_NAMES[piece.kind]].map((char) => `<b>${char}</b>`).join('');
    return `<div ${attrs} data-kind="${piece.kind}" aria-hidden="true">
    <span class="piece__woodcut-grain"></span>
    <span class="piece__woodcut-name">${glyphs}</span>
    <span class="piece__woodcut-art">${WOODCUT_ART[piece.kind]}</span>
    <span class="piece__woodcut-code">${INSIGNIA_CODES[piece.kind]}</span>
    ${hpMarkup}
    ${piece.revealed ? '<span class="piece__reveal-mark"></span>' : ''}
  </div>`;
  }
  const label = english ? INSIGNIA_CODES[piece.kind] : info.name;
  // Keep `piece__name` on the Chinese label and the old badge hook classes on
  // the symbol chip so existing browser checks can still find them.
  const labelClass = english ? 'piece__insignia-code' : 'piece__insignia-code piece__name';
  return `<div ${attrs} data-kind="${piece.kind}" aria-hidden="true">
    <span class="piece__sheen"></span>
    <span class="piece__insignia-icon"><img src="${INSIGNIA_ICONS[piece.kind]}" alt="" draggable="false"></span>
    <span class="piece__insignia-body">
      <span class="${labelClass}">${label}</span>
      <span class="piece__insignia-symbol piece__glyph--badge piece__glyph--${piece.kind}">${info.symbol}</span>
    </span>
    ${hpMarkup}
    ${piece.revealed ? '<span class="piece__reveal-mark"></span>' : ''}
  </div>`;
}

/**
 * A positioning-only overlay marker. Kinds map to CSS:
 * selected, last, empty, attack, swap (see `.marker--*` in board.css).
 */
function markerMarkup(kind: string, cell: number, extra = ''): string {
  const point = cellPoint(cell);
  return `<div class="marker marker--${kind}" data-cell="${cell}" style="--x:${pctX(point.x)};--y:${pctY(point.y)}"${extra}><span></span></div>`;
}

/** Count badge for a Modern camp stack (drawn in the markers layer, above tiles). */
function stackBadgeMarkup(cell: number, count: number): string {
  const point = cellPoint(cell);
  return `<div class="stack-badge" data-cell="${cell}" style="--x:${pctX(point.x)};--y:${pctY(point.y)}" aria-hidden="true">×${count}</div>`;
}

/**
 * Complete inner markup for the board (everything inside `.board`).
 * The surrounding frame is produced by the app so that effects can target it.
 *
 * Marker/class contract with `App` + `effects.ts`:
 * - `.node.is-legal` → empty destination (gold dot + hover preview)
 * - `.node.is-attack` → occupied enemy destination (red ring)
 * - `.node.is-swap` → valid setup-swap partner
 * - `.node.is-own` → belongs to the side that may currently click (CSS affordance)
 * - `.piece--selected` → lifted/highlighted selected piece
 * - `.pieces--enter` / `.piece--flip-in` → one-shot entrance/reveal animations
 * - `#fx-layer`, `#callout-layer`, `#route-preview` → hooks for effects.ts
 *
 * Everything is recomputed on each full render; there is no DOM diffing here.
 */
export function renderBoardInner(options: BoardRenderOptions): string {
  const { state, viewSide, selected, legalMoves, canControl = true } = options;
  const lang = options.lang ?? 'zh';
  const targetKinds = new Map<number, 'empty' | 'attack'>();
  if (legalMoves) {
    for (const move of legalMoves) {
      targetKinds.set(move.to, state.cells[move.to] ? 'attack' : 'empty');
    }
  }
  // Setup: the player laying out their army. Playing: only when App allows
  // input (human's turn, not busy, not thinking) may own pieces look clickable.
  const controllerSide: Side | null =
    state.phase === 'setup' ? viewSide : canControl ? state.turn : null;

  const nodes: string[] = [];
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    const point = cellPoint(cell);
    const classes = ['node'];
    let label = '';
    if (CAMPS.has(cell)) {
      classes.push('node--camp');
      label = localize(lang, '行营', 'Camp');
    } else if (HQ_SET.has(cell)) {
      classes.push('node--hq');
      label = localize(lang, '大本营', 'HQ');
    } else {
      classes.push('node--station');
      label = localize(lang, '兵站', 'Station');
    }
    if (selected === cell) classes.push('is-selected');
    const targetKind = targetKinds.get(cell);
    if (targetKind === 'empty') classes.push('is-legal');
    if (targetKind === 'attack') classes.push('is-attack');
    if (options.swapTargets?.has(cell)) classes.push('is-swap');
    const occupants = piecesAt(state, cell);
    if (occupants.some((piece) => piece.side === controllerSide)) classes.push('is-own');
    const style = `left:${pctX(point.x)};top:${pctY(point.y)}`;
    nodes.push(
      `<button type="button" class="${classes.join(' ')}" style="${style}" data-action="cell" data-cell="${cell}" aria-label="${ariaLabelForCell(
        state,
        cell,
        viewSide,
        canControl,
        lang,
        options.spectator,
        options.showHqInOpen,
      )}"><span class="node__label">${label}</span></button>`,
    );
  }

  const pieceParts: string[] = [];
  let index = 0;
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    if (state.ruleset === 'modern' && CAMPS.has(cell)) {
      const stack = state.campStacks?.[cell] ?? [];
      for (let i = 0; i < stack.length; i++) {
        // Last in the stack is visually on top (offset 0); earlier pieces fan
        // slightly to the upper-left.
        pieceParts.push(
          pieceMarkup(stack[i]!, cell, options, index++, i - (stack.length - 1), stack.length),
        );
      }
      continue;
    }
    const piece = state.cells[cell];
    if (!piece) continue;
    pieceParts.push(pieceMarkup(piece, cell, options, index, 0, 1));
    index++;
  }

  const markers: string[] = [];
  if (selected !== null) markers.push(markerMarkup('selected', selected));
  for (const [cell, kind] of targetKinds) {
    markers.push(markerMarkup(kind, cell));
  }
  if (options.swapTargets) {
    for (const cell of options.swapTargets) markers.push(markerMarkup('swap', cell));
  }
  if (state.lastMove) {
    markers.push(markerMarkup('last', state.lastMove.to));
  }
  if (state.ruleset === 'modern' && state.campStacks) {
    for (const [key, stack] of Object.entries(state.campStacks)) {
      if (stack.length > 1) markers.push(stackBadgeMarkup(Number(key), stack.length));
    }
  }

  let lastRoute = '';
  if (state.lastMove) {
    lastRoute = `<polyline class="route-last" points="${pointsOf(state.lastMove.path)}"/>`;
  }

  return `
    <svg class="board__lines" viewBox="0 0 ${VIEW_W} ${VIEW_H}" preserveAspectRatio="none" aria-hidden="true">
      ${boardLinesMarkup()}
    </svg>
    <svg class="route-layer" viewBox="0 0 ${VIEW_W} ${VIEW_H}" preserveAspectRatio="none" aria-hidden="true">
      ${lastRoute}
      <g id="route-preview"></g>
    </svg>
    <div class="nodes" role="group" aria-label="${localize(lang, '棋盘', 'Board')}">${nodes.join('')}</div>
    <div class="pieces${options.entering ? ' pieces--enter' : ''}" aria-hidden="true">${pieceParts.join('')}</div>
    <div class="markers" aria-hidden="true">${markers.join('')}</div>
    <div class="fx-layer" id="fx-layer" aria-hidden="true"></div>
    <div class="callout-layer" id="callout-layer" aria-live="polite"></div>
  `;
}

/** Logical (viewBox) point sequence for a move path. Used by geometry helpers/tests. */
export function movePathPoints(move: Move): { x: number; y: number }[] {
  return move.path.map((c) => cellPoint(c));
}

/** Percentage position helpers kept for custom overlays/debug tools. */
export function boardPointPct(cell: number): { x: string; y: string } {
  const p = cellPoint(cell);
  return { x: pctX(p.x), y: pctY(p.y) };
}

export function pctForPoint(point: { x: number; y: number }): { x: string; y: string } {
  return { x: pctX(point.x), y: pctY(point.y) };
}
