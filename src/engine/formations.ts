/**
 * Classic formation text <-> deployment layouts.
 *
 * A formation is entered as 6 rows x 5 columns from the player's back row
 * toward the front row. The five camps are written as `.` / `·` / `空` (or
 * any empty marker); every other cell contains one piece. Both sides use the
 * same relative rows: blue rows 0..5 map to the top half, red rows 0..5 map
 * to its bottom half in reverse visual order.
 *
 * The parser is deliberately strict about counts and placement so a saved
 * library entry is always a legal army; the library can therefore feed both
 * the human setup and AI deployment without extra validation.
 */
import { CELL_COUNT, idx } from './board';
import { KIND_INFO, KIND_ORDER } from './pieces';
import { canPlaceKind, emptyLayout, validateLayout } from './setup';
import type { GameState, Kind, Side, SideLayout } from './types';

export const FORMATION_ROWS = 6;
export const FORMATION_COLS = 5;
export const FORMATION_CELLS = FORMATION_ROWS * FORMATION_COLS;

export type FormationCell = Kind | null;
export type FormationErrorCode = 'empty' | 'rows' | 'columns' | 'unknown' | 'counts' | 'placement';

export interface FormationParseResult {
  ok: boolean;
  cells?: FormationCell[];
  error?: FormationErrorCode;
  detail?: string;
}

export interface FormationPreset {
  id: string;
  name: string;
  nameEn: string;
  grid: string;
  cells: FormationCell[];
}

const SYMBOL_TO_KIND: Record<string, Kind> = {
  司: 'commander',
  军: 'army',
  师: 'division',
  旅: 'brigade',
  团: 'regiment',
  营: 'battalion',
  连: 'company',
  排: 'platoon',
  工: 'engineer',
  炸: 'bomb',
  雷: 'mine',
  旗: 'flag',
  FM: 'commander',
  GEN: 'army',
  MG: 'division',
  BG: 'brigade',
  COL: 'regiment',
  MAJ: 'battalion',
  CPT: 'company',
  LT: 'platoon',
  ENG: 'engineer',
  B: 'bomb',
  M: 'mine',
  FLG: 'flag',
};

const FULL_NAME_TO_KIND: Record<string, Kind> = {
  司令: 'commander',
  军长: 'army',
  师长: 'division',
  旅长: 'brigade',
  团长: 'regiment',
  营长: 'battalion',
  连长: 'company',
  排长: 'platoon',
  工兵: 'engineer',
  炸弹: 'bomb',
  地雷: 'mine',
  军旗: 'flag',
};

const EMPTY_MARKERS = new Set(['.', '·', '空', '_', '-']);
const KIND_TO_SYMBOL: Record<Kind, string> = {
  commander: '司',
  army: '军',
  division: '师',
  brigade: '旅',
  regiment: '团',
  battalion: '营',
  company: '连',
  platoon: '排',
  engineer: '工',
  bomb: '炸',
  mine: '雷',
  flag: '旗',
};

function tokenToCell(token: string): FormationCell | undefined {
  if (EMPTY_MARKERS.has(token)) return null;
  return FULL_NAME_TO_KIND[token] ?? SYMBOL_TO_KIND[token.toUpperCase()] ?? SYMBOL_TO_KIND[token];
}

/** Split one row into exactly five tokens, accepting spaced or compact input. */
function tokenizeRow(row: string): { tokens: string[] } | { error: 'unknown'; detail: string } {
  const trimmed = row.trim();
  if (/\s|[,，|、]/.test(trimmed)) {
    return { tokens: trimmed.split(/[\s,，|、]+/).filter(Boolean) };
  }
  const tokens: string[] = [];
  let i = 0;
  const names = Object.keys(FULL_NAME_TO_KIND).sort((a, b) => b.length - a.length);
  while (i < trimmed.length) {
    const name = names.find((candidate) => trimmed.startsWith(candidate, i));
    if (name) {
      tokens.push(name);
      i += name.length;
      continue;
    }
    const ch = trimmed[i]!;
    if (EMPTY_MARKERS.has(ch) || SYMBOL_TO_KIND[ch] || SYMBOL_TO_KIND[ch.toUpperCase()]) {
      tokens.push(ch);
      i += 1;
      continue;
    }
    // English codes may be adjacent without spaces (e.g. FMGEN...); try a
    // longest known code prefix here so compact English input also works.
    const code = Object.keys(SYMBOL_TO_KIND)
      .filter((key) => /^[A-Z]+$/.test(key))
      .sort((a, b) => b.length - a.length)
      .find((candidate) => trimmed.slice(i).toUpperCase().startsWith(candidate));
    if (code) {
      tokens.push(code);
      i += code.length;
      continue;
    }
    return { error: 'unknown', detail: ch };
  }
  return { tokens };
}

/**
 * Parse a 6x5 formation. `detail` is the offending character/token for
 * `unknown` errors; the UI localizes the result.
 */
export function parseFormationGrid(input: string): FormationParseResult {
  const raw = input.replace(/\r/g, '').trim();
  if (!raw) return { ok: false, error: 'empty' };
  const rows = raw
    .split('\n')
    .map((row) => row.trim())
    .filter(Boolean);
  if (rows.length !== FORMATION_ROWS) return { ok: false, error: 'rows' };

  const cells: FormationCell[] = [];
  for (let r = 0; r < FORMATION_ROWS; r++) {
    const rowResult = tokenizeRow(rows[r]!);
    if ('error' in rowResult) return { ok: false, error: 'unknown', detail: rowResult.detail };
    if (rowResult.tokens.length !== FORMATION_COLS) {
      return { ok: false, error: 'columns', detail: String(r + 1) };
    }
    for (const token of rowResult.tokens) {
      const cell = tokenToCell(token);
      if (cell === undefined) return { ok: false, error: 'unknown', detail: token };
      cells.push(cell);
    }
  }

  // Count check precedes placement validation so the user sees a useful
  // "wrong number of pieces" message rather than a generic illegal placement.
  for (const kind of KIND_ORDER) {
    const expected = KIND_INFO[kind].count;
    const actual = cells.filter((cell) => cell === kind).length;
    if (actual !== expected) return { ok: false, error: 'counts', detail: `${kind}:${actual}/${expected}` };
  }

  try {
    validateLayout('blue', formationToLayout('blue', cells));
  } catch {
    return { ok: false, error: 'placement' };
  }
  return { ok: true, cells };
}

/** Convert relative formation cells into a full side layout (60 cells). */
export function formationToLayout(side: Side, cells: FormationCell[]): SideLayout {
  const layout = emptyLayout();
  for (let r = 0; r < FORMATION_ROWS; r++) {
    for (let c = 0; c < FORMATION_COLS; c++) {
      const kind = cells[r * FORMATION_COLS + c];
      if (!kind) continue;
      const row = side === 'blue' ? r : 11 - r;
      layout[idx(row, c)] = kind;
    }
  }
  return layout;
}

/** Inverse of formationToLayout. */
export function layoutToFormation(side: Side, layout: SideLayout): FormationCell[] {
  const cells: FormationCell[] = [];
  for (let r = 0; r < FORMATION_ROWS; r++) {
    for (let c = 0; c < FORMATION_COLS; c++) {
      const row = side === 'blue' ? r : 11 - r;
      cells.push(layout[idx(row, c)] ?? null);
    }
  }
  return cells;
}

/** Extract the current side's formation from a live GameState. */
export function formationCellsFromState(state: GameState, side: Side): FormationCell[] {
  const layout = emptyLayout();
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    const piece = state.cells[cell];
    if (piece?.side === side) layout[cell] = piece.kind;
  }
  return layoutToFormation(side, layout);
}

/** Format for the textarea/storage: five symbols per line, dots for camps. */
export function formatFormationGrid(cells: FormationCell[]): string {
  const rows: string[] = [];
  for (let r = 0; r < FORMATION_ROWS; r++) {
    rows.push(
      cells
        .slice(r * FORMATION_COLS, (r + 1) * FORMATION_COLS)
        .map((cell) => (cell ? KIND_TO_SYMBOL[cell] : '·'))
        .join(' '),
    );
  }
  return rows.join('\n');
}

/**
 * Master AI deployment requires the non-flag HQ to be a platoon or company.
 * A user library entry with the traditional mine guard is still usable by
 * Recruit/Veteran but skipped for Master.
 */
export function isMasterGuidelineFormation(cells: FormationCell[]): boolean {
  const hqCells = [1, 3]; // relative row 0, columns 1 and 3
  const flagCell = hqCells.find((cell) => cells[cell] === 'flag');
  if (flagCell === undefined) return false;
  const guardCell = hqCells.find((cell) => cell !== flagCell)!;
  return cells[guardCell] === 'platoon' || cells[guardCell] === 'company';
}

/**
 * Swap two occupied cells in a formation when the result remains a legal
 * deployment. This mirrors the Deployment screen's click-piece/click-piece
 * swap rule (camps and empty cells cannot be selected).
 */
export function trySwapFormationCells(
  cells: readonly FormationCell[],
  first: number,
  second: number,
): FormationCell[] | null {
  if (
    first === second ||
    !Number.isInteger(first) ||
    !Number.isInteger(second) ||
    first < 0 ||
    second < 0 ||
    first >= cells.length ||
    second >= cells.length
  ) {
    return null;
  }
  const a = cells[first];
  const b = cells[second];
  if (!a || !b) return null;
  const next = cells.slice();
  next[first] = b;
  next[second] = a;
  try {
    validateLayout('blue', formationToLayout('blue', next));
  } catch {
    return null;
  }
  return next;
}

/** Mirror every relative row left-to-right (columns 0↔4, 1↔3). */
export function flipFormationCells(cells: readonly FormationCell[]): FormationCell[] {
  const flipped: FormationCell[] = [];
  for (let r = 0; r < FORMATION_ROWS; r++) {
    for (let c = 0; c < FORMATION_COLS; c++) {
      flipped.push(cells[r * FORMATION_COLS + (FORMATION_COLS - 1 - c)] ?? null);
    }
  }
  return flipped;
}

/**
 * AI library deployment variation: with 50% probability return a left-right
 * mirrored copy, otherwise a normal copy. `rng` is the same injected random
 * source used by AI selection (mulberry32 in the app/tests).
 */
export function maybeFlipFormationCells(
  cells: readonly FormationCell[],
  rng: () => number,
): { cells: FormationCell[]; flipped: boolean } {
  return rng() < 0.5
    ? { cells: flipFormationCells(cells), flipped: true }
    : { cells: cells.slice(), flipped: false };
}

/**
 * AI deployment helper: half the time choose a library example, otherwise
 * return null so the caller uses randomLayout. `masterOnly` filters out
 * formations whose non-flag HQ is not platoon/company, preserving Master's
 * HQ guideline. `rng` is a uniform [0,1) source (mulberry32 in the app/tests).
 */
export function pickAILibraryFormation<T extends { cells: FormationCell[] }>(
  choices: readonly T[],
  masterOnly: boolean,
  rng: () => number,
): T | null {
  const eligible = choices.filter((entry) => !masterOnly || isMasterGuidelineFormation(entry.cells));
  if (eligible.length === 0 || rng() >= 0.5) return null;
  return eligible[Math.min(eligible.length - 1, Math.floor(rng() * eligible.length))]!;
}

function preset(id: string, name: string, nameEn: string, grid: string): FormationPreset {
  const parsed = parseFormationGrid(grid);
  if (!parsed.ok || !parsed.cells) throw new Error(`invalid built-in formation ${id}: ${parsed.error}`);
  return { id, name, nameEn, grid, cells: parsed.cells };
}

/**
 * Built-in examples (not user-deletable):
 * - Balanced: officer HQ guard, mixed high/mid pieces on both wings.
 * - Aggressive: Major General / Brigadier General vanguard on the front row,
 *   with General / Field Marshal / Bombs directly behind it.
 * - Defensive: low-cost front screen, divisions and commanders on the second
 *   line, Bombs guarding the approach, officer guard beside the flag.
 * - Traditional Guard: legacy mine-guard formation for comparison.
 * - Online Balanced: two-player web-guide inspired balanced layout; strong
 *   pieces and Bombs distributed through the front/middle lines, engineers
 *   spread across the back and one flank.
 * - One Strong, Two Bombs: commander/army on the second line from the front,
 *   two Bombs on the third line, low-cost probing front row and officer HQ
 *   guard; inspired by the online "一强两保" beginner recommendation.
 * All are legal under Classic and Modern placement rules; Modern health is
 * assigned when a formation is converted to a GameState.
 */
export const FORMATION_PRESETS: readonly FormationPreset[] = [
  preset(
    'preset-balanced',
    '范例 · 均衡阵',
    'Example · Balanced',
    [
      '雷 旗 雷 排 雷',
      '司 军 师 旅 炸',
      '师 · 炸 · 旅',
      '团 营 · 连 排',
      '连 · 营 · 工',
      '团 连 排 工 工',
    ].join('\n'),
  ),
  preset(
    'preset-aggressive',
    '范例 · 进攻阵',
    'Example · Aggressive',
    [
      '雷 旗 雷 排 雷',
      '连 排 排 工 工',
      '营 · 连 · 工',
      '炸 团 · 营 连',
      '炸 · 军 · 司',
      '师 旅 师 旅 团',
    ].join('\n'),
  ),
  preset(
    'preset-defensive',
    '范例 · 防守阵',
    'Example · Defensive',
    [
      '雷 旗 雷 排 雷',
      '连 排 工 工 团',
      '旅 · 炸 · 连',
      '旅 军 · 司 炸',
      '师 · 师 · 营',
      '团 营 连 排 工',
    ].join('\n'),
  ),
  preset(
    'preset-mine-guard',
    '范例 · 传统守旗',
    'Example · Traditional Guard',
    [
      '雷 旗 排 雷 雷',
      '司 军 师 旅 炸',
      '师 · 炸 · 旅',
      '团 营 · 连 排',
      '连 · 营 · 工',
      '团 连 排 工 工',
    ].join('\n'),
  ),
  preset(
    'preset-online-balanced',
    '范例 · 在线均衡',
    'Example · Online Balanced',
    [
      '雷 旗 雷 排 雷',
      '工 连 工 排 连',
      '团 · 师 · 营',
      '炸 旅 · 营 炸',
      '师 · 军 · 司',
      '旅 排 团 连 工',
    ].join('\n'),
  ),
  preset(
    'preset-one-strong-two-bombs',
    '范例 · 一强两保',
    'Example · One Strong, Two Bombs',
    [
      '雷 旗 雷 排 雷',
      '工 连 工 排 连',
      '师 · 师 · 营',
      '炸 旅 · 团 炸',
      '旅 · 军 · 司',
      '连 排 团 工 营',
    ].join('\n'),
  ),
];

/** Whether a formation can be placed for `side` (kept for future validation). */
export function canPlaceFormation(side: Side, cells: FormationCell[]): boolean {
  for (let r = 0; r < FORMATION_ROWS; r++) {
    for (let c = 0; c < FORMATION_COLS; c++) {
      const kind = cells[r * FORMATION_COLS + c];
      if (!kind) continue;
      const row = side === 'blue' ? r : 11 - r;
      if (!canPlaceKind(side, idx(row, c), kind)) return false;
    }
  }
  return true;
}
