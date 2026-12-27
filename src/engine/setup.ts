/**
 * Setup-phase helpers: random deployments, layout validation and setup swaps.
 *
 * A formation is represented as a `SideLayout` (60-cell array with kinds only
 * on the side's own non-camp cells) while it is being generated. Once the game
 * state exists, the formation lives in `GameState.cells` as `Piece` objects.
 *
 * Setup rules implemented here:
 * - 25 pieces occupy all own non-camp cells (the five camps stay empty);
 * - the flag must be on an own headquarters;
 * - mines are restricted to the back two rows;
 * - bombs may not be on the front row;
 * - during setup two own pieces may be swapped only if the resulting positions
 *   are still legal for both kinds.
 *
 * `randomLayout()` also chooses to put a mine in the second headquarters. That
 * is a heuristic (not a rule): it avoids wasting a mobile piece on an HQ cell
 * that can never move. Manual swaps can still change that arrangement.
 */
import {
  CAMPS,
  CELL_COUNT,
  HQ,
  backRows,
  deployCells,
  frontRow,
  isBackRow,
  isOwnTerritory,
  rowOf,
} from './board';
import {
  KIND_INFO,
  TOTAL_PIECES_PER_SIDE,
  createFullBag,
  isRegularCombatKind,
} from './pieces';
import { shuffle, type Rng } from './rng';
import type { GameState, Kind, Piece, Ruleset, Side, SideLayout } from './types';

/** A 60-cell layout filled with `null`. */
export function emptyLayout(): SideLayout {
  return new Array<Kind | null>(CELL_COUNT).fill(null);
}

/** Is `kind` allowed on `cell` for this side while laying out the army? */
export function canPlaceKind(side: Side, cell: number, kind: Kind): boolean {
  if (CAMPS.has(cell)) return false;
  if (!isOwnTerritory(side, cell)) return false;
  switch (kind) {
    case 'flag':
      return HQ[side].includes(cell);
    case 'mine':
      return isBackRow(side, rowOf(cell));
    case 'bomb':
      return rowOf(cell) !== frontRow(side);
    default:
      return true;
  }
}

/** Headquarter guard policy: legacy random mine, or Master AI's officer policy. */
export type HqGuard = 'mine' | 'officer';

/**
 * Builds a legal, fully random deployment for one side.
 *
 * The flag takes one headquarters. By default a mine occupies the other (so no
 * mobile piece is wasted on an immobile headquarters slot). Master AI uses the
 * `officer` policy instead: its second headquarters holds a platoon or company,
 * following the Master combat/action guideline "大本营除了军旗只能用排长或连长".
 * The remaining mines go into the back two rows, bombs avoid the front line,
 * and every other piece is shuffled into the remaining stations.
 */
export function randomLayout(side: Side, rng: Rng, hqGuard: HqGuard = 'mine'): SideLayout {
  const layout = emptyLayout();
  // Step 1: flag + guard in the two headquarters. `shuffle` avoids making the
  // same HQ the flag every game.
  const hq = shuffle(HQ[side], rng);
  const flagCell = hq[0]!;
  const otherHq = hq[1]!;
  layout[flagCell] = 'flag';
  const guardKind: Kind =
    hqGuard === 'officer' ? (rng() < 0.5 ? 'platoon' : 'company') : 'mine';
  layout[otherHq] = guardKind;

  const cells = deployCells(side);
  const [backA, backB] = backRows(side);

  // Step 2: the remaining mines go into any free back-row cells.
  const mineCandidates = cells.filter((cell) => {
    const row = rowOf(cell);
    return (row === backA || row === backB) && layout[cell] === null;
  });
  const minesLeft = KIND_INFO.mine.count - (guardKind === 'mine' ? 1 : 0);
  const mineSpots = shuffle(mineCandidates, rng).slice(0, minesLeft);
  for (const cell of mineSpots) layout[cell] = 'mine';

  // Step 3: bombs avoid the front row and the already occupied cells.
  const bombCandidates = cells.filter(
    (cell) => layout[cell] === null && rowOf(cell) !== frontRow(side),
  );
  const bombSpots = shuffle(bombCandidates, rng).slice(0, 2);
  for (const cell of bombSpots) layout[cell] = 'bomb';

  // Step 4: every remaining kind is mobile. If the counts ever stop matching
  // this check fails loudly — that is a signal that KIND_INFO or the board
  // rules were edited without updating this generator.
  const mobileKinds: Kind[] = [];
  for (const kind of Object.keys(KIND_INFO) as Kind[]) {
    if (kind === 'bomb' || kind === 'mine' || kind === 'flag') continue;
    for (let i = 0; i < KIND_INFO[kind].count; i++) mobileKinds.push(kind);
  }
  if (guardKind !== 'mine') {
    const guardIndex = mobileKinds.indexOf(guardKind);
    if (guardIndex < 0) throw new Error(`missing HQ guard kind: ${guardKind}`);
    mobileKinds.splice(guardIndex, 1);
  }
  const free = shuffle(
    cells.filter((cell) => layout[cell] === null),
    rng,
  );
  const bag = shuffle(mobileKinds, rng);
  if (bag.length !== free.length) {
    throw new Error(`layout size mismatch: ${bag.length} kinds for ${free.length} cells`);
  }
  for (let i = 0; i < free.length; i++) layout[free[i]!] = bag[i]!;
  return layout;
}

/**
 * Counts every kind and checks all placement rules. Throws on the first
 * violation. Used by unit tests (400 seeds) and useful when debugging a new
 * generator, but not called on every move.
 */
export function validateLayout(side: Side, layout: SideLayout): void {
  if (layout.length !== CELL_COUNT) throw new Error('invalid layout length');
  const counts = new Map<Kind, number>();
  let placed = 0;
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    const kind = layout[cell];
    if (kind === null) continue;
    if (!canPlaceKind(side, cell, kind)) {
      throw new Error(`${side} ${kind} cannot be placed at cell ${cell}`);
    }
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    placed++;
  }
  if (placed !== TOTAL_PIECES_PER_SIDE) {
    throw new Error(`${side} placed ${placed} pieces instead of ${TOTAL_PIECES_PER_SIDE}`);
  }
  const expected = new Map<Kind, number>();
  for (const kind of createFullBag()) expected.set(kind, (expected.get(kind) ?? 0) + 1);
  for (const [kind, count] of expected) {
    if ((counts.get(kind) ?? 0) !== count) {
      throw new Error(`${side} has ${counts.get(kind) ?? 0} × ${kind}, expected ${count}`);
    }
  }
}

/**
 * Creates a fresh piece object for a starting layout or a setup re-deal.
 * Modern Rules give ranked pieces 100 health; special pieces keep health
 * undefined. Classic pieces never carry health.
 */
export function makePiece(
  id: string,
  side: Side,
  kind: Kind,
  ruleset: Ruleset,
): Piece {
  const piece: Piece = { id, side, kind, revealed: false, hasMoved: false };
  if (ruleset === 'modern' && isRegularCombatKind(kind)) piece.health = 100;
  return piece;
}

/**
 * Converts two partial layout arrays into a fresh `GameState`.
 *
 * Details to preserve:
 * - IDs are deterministic and derived from the starting cell:
 *   `${side}-${cell}`. Piece IDs are used as DOM keys and to add reveal
 *   animations, so keep them unique and stable for a whole game.
 * - `phase` defaults to `'setup'`; pass `'playing'` in tests/benchmarks.
 * - This function does not validate the layouts (call `validateLayout` in
 *   tests if you build layouts programmatically). The UI starts from
 *   `randomGameState`, which is always valid.
 * - `turn` is always red: red is the human/starting side in every mode.
 * - `ruleset` defaults to 'classic' to keep old tests/callers unchanged; pass
 *   'modern' to give ranked pieces health and initialise an empty campStacks
 *   map (modern stores every camp occupant there, cells[camp] stay null).
 * - `revealOnCombat` defaults to true for legacy test/record callers. New
 *   UI games pass the selected pre-game option (default false = do not reveal).
 * - `quietMoveLimit` activates the per-side consecutive non-battle loss rule
 *   and starts both counters at zero. Omit it for legacy states (old records,
 *   most tests) that keep the 100-quiet-ply draw rule.
 */
export function layoutsToState(
  red: SideLayout | null,
  blue: SideLayout | null,
  phase: GameState['phase'] = 'setup',
  ruleset: Ruleset = 'classic',
  revealOnCombat = true,
  quietMoveLimit?: number,
): GameState {
  const cells: (Piece | null)[] = new Array(CELL_COUNT).fill(null);
  const fill = (side: Side, layout: SideLayout | null): void => {
    if (!layout) return;
    for (let cell = 0; cell < CELL_COUNT; cell++) {
      const kind = layout[cell];
      if (!kind) continue;
      cells[cell] = makePiece(`${side}-${cell}`, side, kind, ruleset);
    }
  };
  fill('red', red);
  fill('blue', blue);
  const state: GameState = {
    cells,
    ruleset,
    revealOnCombat,
    turn: 'red',
    phase,
    winner: null,
    reason: null,
    moveNo: 0,
    idlePlies: 0,
    ...(quietMoveLimit !== undefined
      ? { quietMoveLimit, quietMoves: { red: 0, blue: 0 } }
      : {}),
    lastMove: null,
    dead: [],
  };
  if (ruleset === 'modern') state.campStacks = {};
  return state;
}

/**
 * Generates both armies randomly and returns a ready `GameState` for the chosen
 * ruleset. `blueHqGuard='officer'` is used by Master AI games: Blue's non-flag
 * HQ gets a platoon or company; Red (human setup) still uses the default mine.
 */
export function randomGameState(
  rng: Rng,
  phase: GameState['phase'] = 'setup',
  ruleset: Ruleset = 'classic',
  revealOnCombat = true,
  blueHqGuard: HqGuard = 'mine',
  quietMoveLimit?: number,
): GameState {
  const red = randomLayout('red', rng);
  const blue = randomLayout('blue', rng, blueHqGuard);
  return layoutsToState(red, blue, phase, ruleset, revealOnCombat, quietMoveLimit);
}

/**
 * Swap two friendly pieces during the setup phase, if the result is legal.
 * Returns a new state (pieces themselves are shared by reference; only the
 * cells array is copied). Returns `null` for illegal swaps; the UI pairs this
 * with `explainSwap()` to show a helpful toast.
 */
export function trySwapSetup(state: GameState, cellA: number, cellB: number, side: Side): GameState | null {
  if (state.phase !== 'setup') return null;
  if (cellA === cellB) return null;
  const a = state.cells[cellA];
  const b = state.cells[cellB];
  if (!a || !b || a.side !== side || b.side !== side) return null;
  if (!canPlaceKind(side, cellA, b.kind) || !canPlaceKind(side, cellB, a.kind)) return null;
  const cells = state.cells.slice();
  cells[cellA] = b;
  cells[cellB] = a;
  return { ...state, cells };
}

/**
 * Explains why swapping two own pieces is illegal, or returns `null` when the
 * swap is allowed. `cellA === cellB` also returns `null` (no-op) — the
 * difference from `trySwapSetup` is intentional: clicking the same piece twice
 * is handled by the UI as "deselect", not as an error.
 *
 * The returned strings are Chinese user-facing toast messages; update UI copy
 * and tests together if the rules change.
 */
export function explainSwap(
  state: GameState,
  cellA: number,
  cellB: number,
  side: Side,
  lang: 'zh' | 'en' = 'zh',
): string | null {
  const en = lang === 'en';
  if (state.phase !== 'setup') return en ? 'The game is no longer in the setup phase.' : '已不在布阵阶段';
  const a = state.cells[cellA];
  const b = state.cells[cellB];
  if (!a || !b || a.side !== side || b.side !== side) {
    return en ? 'You can only swap two of your own pieces.' : '只能交换己方两枚棋子';
  }
  if (cellA === cellB) return null;
  if (!canPlaceKind(side, cellA, b.kind)) return kindPlacementHint(b.kind, en);
  if (!canPlaceKind(side, cellB, a.kind)) return kindPlacementHint(a.kind, en);
  return null;
}

/** User-facing reason for a rejected destination, chosen by the piece kind. */
function kindPlacementHint(kind: Kind, en: boolean): string {
  if (kind === 'flag') {
    return en ? 'The flag must be placed in one of your headquarters.' : '军旗必须放在己方大本营';
  }
  if (kind === 'mine') {
    return en ? 'Mines can only be placed in your last two rows.' : '地雷只能布置在己方最后两排';
  }
  if (kind === 'bomb') {
    return en ? 'Bombs cannot be placed on the front row.' : '炸弹不能布置在第一排（前线）';
  }
  return en ? 'That placement does not satisfy the setup rules.' : '该位置不符合布阵规则';
}
