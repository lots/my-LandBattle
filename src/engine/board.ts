/**
 * Board geometry — the single source of truth for where everything is.
 *
 * Grid: 12 rows × 5 columns, row-major cells (`idx = row * 5 + col`).
 * Red sits at the bottom (rows 6–11), Blue at the top (rows 0–5).
 *
 *   row  0  [blue back row: HQ at cols 1 & 3]
 *   row  1  ═════════ railway row ═════════
 *   row  2  camps at cols 1 & 3
 *   row  3        camp at col 2
 *   row  4  camps at cols 1 & 3
 *   row  5  ═════════ blue front railway ═════════
 *           (central gap: railways cross at cols 0, 2 and 4)
 *   row  6  ═════════ red front railway ═════════
 *   row  7  camps at cols 1 & 3
 *   row  8        camp at col 2
 *   row  9  camps at cols 1 & 3
 *   row 10  ═════════ railway row ═════════
 *   row 11  [red back row: HQ at cols 1 & 3]
 *
 * Consumers:
 * - `rules.ts` reads CAMPS / HQ / ADJ / RAIL_* to generate and resolve moves;
 * - `setup.ts` reads CAMPS / HQ / backRows / frontRow / deployCells;
 * - `belief.ts` reads HQ / isBackRow / rowOf for hidden-world constraints;
 * - `boardView.ts` and `effects.ts` read `cellPoint()` + VIEW_W/VIEW_H to draw
 *   SVG lines, position DOM pieces and place effects.
 *
 * If board geometry changes, update this file first, then check every consumer
 * above plus `src/styles/board.css` (the 1000 / 1560 aspect ratio). None of the
 * geometry is stored in the save/session data, so there is no migration path.
 */
import type { Side } from './types';

/** Grid dimensions. A board always has 12 × 5 = 60 cells. */
export const ROWS = 12;
export const COLS = 5;
export const CELL_COUNT = ROWS * COLS;

/** Convert between (row, col) and the flat cell index. */
export const idx = (row: number, col: number): number => row * COLS + col;
export const rowOf = (cell: number): number => Math.floor(cell / COLS);
export const colOf = (cell: number): number => cell % COLS;

/**
 * Board geometry (derived from the classic 12 × 5 陸戰棋 board):
 *  - every orthogonally adjacent pair is joined by a road;
 *  - five camps per side in a quincunx, rows 2–4 / 7–9;
 *  - every diagonal step touching a camp is also a road;
 *  - railways: rows 1, 5, 6, 10 (all columns), columns 0 and 4 (rows 1–10),
 *    and the central bridge between (5,2) and (6,2);
 *  - two headquarters per side sit on the back row at columns 1 and 3.
 */
export const CAMPS: ReadonlySet<number> = new Set([
  idx(2, 1),
  idx(2, 3),
  idx(3, 2),
  idx(4, 1),
  idx(4, 3),
  idx(7, 1),
  idx(7, 3),
  idx(8, 2),
  idx(9, 1),
  idx(9, 3),
]);

/**
 * The two headquarters of each side. Red's are on row 11, Blue's on row 0,
 * always at columns 1 and 3. Pieces standing on any HQ cell are immobile.
 */
export const HQ: Record<Side, readonly [number, number]> = {
  red: [idx(11, 1), idx(11, 3)],
  blue: [idx(0, 1), idx(0, 3)],
};

export const HQ_SET: ReadonlySet<number> = new Set([...HQ.red, ...HQ.blue]);

/** Rows (inclusive) in which each side may lay its mines during setup. */
export function backRows(side: Side): readonly [number, number] {
  return side === 'blue' ? [0, 1] : [10, 11];
}

/** The "first row" (front line) where bombs are forbidden during setup. */
export function frontRow(side: Side): number {
  return side === 'blue' ? 5 : 6;
}

export function isBackRow(side: Side, row: number): boolean {
  const [a, b] = backRows(side);
  return row === a || row === b;
}

export function isOwnTerritory(side: Side, cell: number): boolean {
  const row = rowOf(cell);
  return side === 'blue' ? row <= 5 : row >= 6;
}

const RAIL_ROWS: ReadonlySet<number> = new Set([1, 5, 6, 10]);
const RAIL_COLS: ReadonlySet<number> = new Set([0, 4]);

export interface RailEdge {
  a: number;
  b: number;
}

function buildRailEdges(): RailEdge[] {
  const edges: RailEdge[] = [];
  // Horizontal railway rows.
  for (const row of RAIL_ROWS) {
    for (let col = 0; col < COLS - 1; col++) {
      edges.push({ a: idx(row, col), b: idx(row, col + 1) });
    }
  }
  // Vertical railway columns.
  for (const col of RAIL_COLS) {
    for (let row = 1; row < ROWS - 2; row++) {
      edges.push({ a: idx(row, col), b: idx(row + 1, col) });
    }
  }
  // The single central bridge.
  edges.push({ a: idx(5, 2), b: idx(6, 2) });
  return edges;
}

export const RAIL_EDGES: readonly RailEdge[] = buildRailEdges();

export const RAIL_NODES: ReadonlySet<number> = (() => {
  const set = new Set<number>();
  for (const e of RAIL_EDGES) {
    set.add(e.a);
    set.add(e.b);
  }
  return set;
})();

/** Order-independent key for an undirected edge; used only for lookup sets. */
const edgeKey = (a: number, b: number): string => (a < b ? `${a}:${b}` : `${b}:${a}`);

export const RAIL_EDGE_KEYS: ReadonlySet<string> = new Set(
  RAIL_EDGES.map((e) => edgeKey(e.a, e.b)),
);

export function isRailEdge(a: number, b: number): boolean {
  return RAIL_EDGE_KEYS.has(edgeKey(a, b));
}

export function isRailNode(cell: number): boolean {
  return RAIL_NODES.has(cell);
}

/**
 * Road adjacency used for single-step movement (and for drawing thin roads):
 * - every orthogonal pair of neighbouring cells;
 * - diagonals are added only when one endpoint is a camp. The engine adds
 *   diagonals while iterating from the camp itself, which is why no separate
 *   "other endpoint" pass is required.
 *
 * Railway edges are also orthogonal pairs and therefore already present here.
 * The faster railway movement rules are implemented separately in `rules.ts`
 * using RAIL_ADJ / isRailEdge.
 */
function buildAdjacency(): number[][] {
  const adj: number[][] = Array.from({ length: CELL_COUNT }, () => []);
  const add = (a: number, b: number): void => {
    if (!adj[a].includes(b)) adj[a].push(b);
    if (!adj[b].includes(a)) adj[b].push(a);
  };
  const orth = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const;
  const diag = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const from = idx(row, col);
      for (const [dr, dc] of orth) {
        const r = row + dr;
        const c = col + dc;
        if (r >= 0 && r < ROWS && c >= 0 && c < COLS) add(from, idx(r, c));
      }
      // Diagonal movement is only possible when at least one end is a camp.
      if (CAMPS.has(from)) {
        for (const [dr, dc] of diag) {
          const r = row + dr;
          const c = col + dc;
          if (r >= 0 && r < ROWS && c >= 0 && c < COLS) add(from, idx(r, c));
        }
      }
    }
  }
  for (const list of adj) list.sort((a, b) => a - b);
  return adj;
}

export const ADJ: readonly (readonly number[])[] = buildAdjacency();

/** Railway-only undirected adjacency. Used by the engineer BFS in `rules.ts`. */
export const RAIL_ADJ: readonly (readonly number[])[] = (() => {
  const adj: number[][] = Array.from({ length: CELL_COUNT }, () => []);
  for (const e of RAIL_EDGES) {
    adj[e.a].push(e.b);
    adj[e.b].push(e.a);
  }
  for (const list of adj) list.sort((a, b) => a - b);
  return adj;
})();

export interface Point {
  x: number;
  y: number;
}

/**
 * Logical coordinate system shared by the SVG board artwork, the DOM pieces
 * (`left/top` percentages) and the WAAPI effects (`board.getBoundingClientRect()`).
 * VIEW_W/VIEW_H must stay in sync with `.board-frame { aspect-ratio: 1000/1560 }`
 * in `src/styles/board.css`.
 */
export const VIEW_W = 1000;
export const VIEW_H = 1560;

/**
 * Board-space centre of a cell. Shared by SVG lines, DOM pieces and effects.
 *
 * The first six rows use 78 + row*108. The last six start at 942, leaving a
 * 324-unit central band between the two front rows (large enough for the
 * compass watermark and the combat callout). Both formulas are intentional;
 * do not replace them with a single uniform row spacing without adjusting
 * `board.css`, the compass position and the hit-testing/effect math.
 */
export function cellPoint(cell: number): Point {
  const row = rowOf(cell);
  const col = colOf(cell);
  const x = 100 + col * 200;
  const y = row <= 5 ? 78 + row * 108 : 942 + (row - 6) * 108;
  return { x, y };
}

/**
 * Every adjacency edge (a < b), including edges that are also railways.
 * `boardView.ts` filters out `isRailEdge(a, b)` before drawing thin roads.
 */
export const ALL_ROAD_EDGES: readonly { a: number; b: number }[] = (() => {
  const seen = new Set<string>();
  const result: { a: number; b: number }[] = [];
  for (let a = 0; a < CELL_COUNT; a++) {
    for (const b of ADJ[a]) {
      if (a >= b) continue;
      const key = edgeKey(a, b);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ a, b });
    }
  }
  return result;
})();

/**
 * The 25 cells each side fills during setup: own territory, excluding camps.
 * That is 30 own cells minus 5 camps.
 */
export function deployCells(side: Side): number[] {
  const result: number[] = [];
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    if (CAMPS.has(cell)) continue;
    if (isOwnTerritory(side, cell)) result.push(cell);
  }
  return result;
}

/** 50 non-camp cells across the whole board (25 per side). */
export const NON_CAMP_COUNT = CELL_COUNT - CAMPS.size;

/** 1-based human-readable coordinate, useful in debug output/tests. */
export function cellName(cell: number): string {
  return `${rowOf(cell) + 1} 行 ${colOf(cell) + 1} 列`;
}
