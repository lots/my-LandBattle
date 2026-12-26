import { HQ, isBackRow, rowOf } from './board';
import { cloneCampStacks, forEachBoardPiece } from './occupancy';
import { KIND_INFO, KIND_ORDER, isRegularCombatKind } from './pieces';
import type { Rng } from './rng';
import { shuffle } from './rng';
import type { GameState, Kind, Piece, Side } from './types';
import { other } from './types';

/**
 * Information-set bookkeeping for 暗棋 — the AI's model of what it cannot see.
 *
 * This module is AI-facing only. The UI must never use `sampleWorld()` to
 * decide what a human may see; visibility is a presentation concern handled by
 * `BoardRenderOptions.viewSide` in `boardView.ts`.
 *
 * The AI only samples worlds that are consistent with everything it has
 * legitimately observed:
 *  - fight participants are public after a battle when `revealOnCombat` is
 *    on; with it off, unrevealed casualties are anonymous "ghost" slots that
 *    consume kinds from the unknown pool without appearing on the board;
 *  - mines and flags have never moved;
 *  - mines started in the back two rows, the flag started in a headquarters,
 *    and bombs were never on the front line at setup.
 * A piece that has visibly moved cannot be a mine or flag, although a bomb may
 * move later. Slots in a headquarters may even hide the enemy flag, because a
 * piece there can never leave.
 *
 * IMPORTANT SAFETY RULE: nothing in this file may read `piece.kind` for an
 * unrevealed enemy piece. It may only use public facts: the piece's side,
 * `revealed`, `hasMoved`, its cell (hence row/column), and aggregate counts of
 * kinds that have already been exposed. `sampleWorld()` rebuilds hidden kinds
 * from scratch.
 *
 * Modern Rules specifics: occupancy uses `forEachBoardPiece`, so enemy pieces
 * stacked in their own camp are included. `hiddenEnemyRefs` returns one
 * `{cell,piece}` per hidden piece (a camp cell repeats); sampling assigns by
 * `piece.id` and writes the updated pieces back into BOTH `cells` and
 * `campStacks` (preserving stack order). Hidden `piece.health` is never read:
 * a sampled ranked kind receives health100, a sampled special gets `undefined`
 * (any battle reveals its participants, so a hidden piece cannot be wounded).
 *
 * This is a constrained, approximately uniform sampler, not an exact Bayesian
 * posterior. It ignores some inferences a human could make (for example that
 * a piece which just made a long straight rail move is unlikely to be a low
 * rank, or that a piece turning on the railway must be an engineer). That is
 * intentional for now to keep the AI fast and predictable. If you add a new
 * setup restriction to `setup.ts`, add the matching restriction here or the AI
 * will consider impossible worlds possible.
 */

const REGULAR_KINDS: readonly Kind[] = KIND_ORDER.filter(
  (kind) => kind !== 'flag' && kind !== 'mine' && kind !== 'bomb',
);

function makeCounts(): Record<Kind, number> {
  const counts = {} as Record<Kind, number>;
  for (const kind of KIND_ORDER) counts[kind] = 0;
  return counts;
}

/**
 * How many pieces of each kind the opponent could still be hiding.
 *
 * Starts from the full 25-piece bag in `KIND_INFO` and subtracts every revealed
 * opponent piece — both pieces still on the board and revealed casualties in
 * `state.dead`. Unrevealed casualties are not subtracted: their kinds remain
 * part of the unknown pool as anonymous ghost slots. The returned counts sum
 * to `hiddenEnemySlots().length` plus the number of unrevealed enemy dead.
 */
export function remainingUnknownCounts(state: GameState, viewerSide: Side): Record<Kind, number> {
  const opponent = other(viewerSide);
  const counts = makeCounts();
  for (const kind of KIND_ORDER) counts[kind] = KIND_INFO[kind].count;
  // All revealed opponent pieces on the board (ordinary cells AND Modern camp
  // stacks) are public. Revealed `state.dead` casualties are public too;
  // unrevealed casualties stay anonymous in the unknown pool.
  forEachBoardPiece(state, (piece) => {
    if (piece.side === opponent && piece.revealed) counts[piece.kind] -= 1;
  });
  for (const piece of state.dead) {
    if (piece.side === opponent && piece.revealed) counts[piece.kind] -= 1;
  }
  return counts;
}

/** Every unrevealed enemy piece together with its board cell (Modern camp stacks repeat the cell). */
export function hiddenEnemyRefs(state: GameState, viewerSide: Side): { cell: number; piece: Piece }[] {
  const opponent = other(viewerSide);
  const result: { cell: number; piece: Piece }[] = [];
  forEachBoardPiece(state, (piece, cell) => {
    if (piece.side === opponent && !piece.revealed) result.push({ cell, piece });
  });
  return result;
}

/**
 * Cells currently holding an unrevealed enemy piece (as seen from `viewerSide`).
 * Classic: one entry per cell. Modern: a camp with several hidden stacked
 * pieces contributes its cell once per hidden piece (duplicates intentional —
 * the count must match `remainingUnknownCounts`). Used by tests/diagnostics;
 * `sampleWorld` uses hiddenEnemyRefs so it can address pieces by id.
 */
export function hiddenEnemySlots(state: GameState, viewerSide: Side): number[] {
  return hiddenEnemyRefs(state, viewerSide).map((entry) => entry.cell);
}

/** Removes and returns one random item; returns `undefined` for an empty list. */
function randomTake<T>(items: T[], rng: Rng): T | undefined {
  if (items.length === 0) return undefined;
  const i = Math.floor(rng() * items.length);
  return items.splice(i, 1)[0];
}

/**
 * Creates one concrete, plausible enemy army to replace the hidden pieces in
 * `state`. The returned state is a valid position and is safe to simulate on.
 *
 * The real hidden kinds are overwritten in the returned copy, while all other
 * state fields (own pieces, revealed enemy pieces, turn, dead list, ...) are
 * copied unchanged. The input state is not mutated.
 *
 * Sampling order is deliberate: the flag, mines and bombs have tight placement
 * constraints, so they are placed first by rejection-free random choice from
 * currently allowed slots; the remaining ordinary mobile kinds can go
 * anywhere and fill the rest in random order. If the constraints are ever
 * inconsistent (e.g. a setup rule changed but this sampler did not), it throws
 * loudly instead of silently returning a biased world.
 */
export function sampleWorld(state: GameState, viewerSide: Side, rng: Rng): GameState {
  const opponent = other(viewerSide);
  const counts = remainingUnknownCounts(state, viewerSide);
  const hiddenRefs = hiddenEnemyRefs(state, viewerSide);
  const hidden = hiddenRefs; // each entry is one hidden piece occurrence (camp stacks included)
  // Unrevealed dead enemies are real pieces whose kinds are unknown to the
  // viewer. They are not on the board, but their kinds still consume the
  // unknown bag. Model each as a ghost slot with no cell constraints.
  const unrevealedDead = state.dead.filter(
    (piece) => piece.side === opponent && !piece.revealed,
  ).length;
  type PendingRef =
    | { id: string; cell: number; piece: Piece; ghost: false }
    | { id: null; cell: null; piece: null; ghost: true };
  const pending: PendingRef[] = hidden.map(({ cell, piece }) => ({
    id: piece.id,
    cell,
    piece,
    ghost: false,
  }));
  for (let i = 0; i < unrevealedDead; i++) {
    pending.push({ id: null, cell: null, piece: null, ghost: true });
  }

  // Verify that our bookkeeping adds up; a mismatch means a caller passed an
  // inconsistent state and it is better to know loudly than to bias the search.
  let unknownTotal = 0;
  for (const kind of KIND_ORDER) {
    if (counts[kind] < 0) {
      throw new Error(`belief: negative count for ${kind}`);
    }
    unknownTotal += counts[kind];
  }
  if (unknownTotal !== pending.length) {
    throw new Error(`belief: ${unknownTotal} unknown kinds for ${pending.length} unknown pieces`);
  }

  // Assign living pieces by id rather than by cell: Modern Rules can stack
  // several hidden enemy pieces in one camp. Ghost slots have no id/cell.
  const assigned = new Map<string, Kind>();

  const placeOne = (kind: Kind, allowed: (cell: number, piece: Piece) => boolean): void => {
    const candidates = pending.filter((ref) =>
      ref.ghost ? kind !== 'flag' : allowed(ref.cell, ref.piece),
    );
    const chosen = randomTake(candidates, rng);
    if (chosen === undefined) {
      throw new Error(`belief: no legal hiding place for ${kind}`);
    }
    if (!chosen.ghost) assigned.set(chosen.id, kind);
    pending.splice(pending.indexOf(chosen), 1);
    counts[kind] -= 1;
  };

  // 1. The flag must occupy an unknown headquarters.
  while (counts.flag > 0) {
    // A piece that has demonstrably moved can never be the flag. This matters
    // once a mobile piece has stepped into an emptied (non-flag) headquarters.
    placeOne('flag', (cell, piece) => !piece.hasMoved && HQ[opponent].includes(cell));
  }

  // 2. Mines are frozen, never moved, and were laid out in the last two rows.
  while (counts.mine > 0) {
    placeOne('mine', (cell, piece) => !piece.hasMoved && isBackRow(opponent, rowOf(cell)));
  }

  // 3. A never-moved piece on the front line cannot be a bomb (setup rule).
  //    Bombs that have moved may stand anywhere.
  while (counts.bomb > 0) {
    placeOne('bomb', (cell, piece) => piece.hasMoved || rowOf(cell) !== (opponent === 'red' ? 6 : 5));
  }

  // 4. Everything left is an ordinary mobile piece, equally at home anywhere.
  //    Shuffling both lists independently gives a uniform assignment over the
  //    remaining slots without needing nested loops/backtracking.
  const ordinary: Kind[] = [];
  for (const kind of REGULAR_KINDS) {
    for (let i = 0; i < counts[kind]; i++) ordinary.push(kind);
  }
  const remainingSlots = [...pending];
  if (ordinary.length !== remainingSlots.length) {
    throw new Error('belief: ordinary piece count does not match remaining slots');
  }
  const shuffledKinds = shuffle(ordinary, rng);
  const shuffledSlots = shuffle(remainingSlots, rng);
  for (let i = 0; i < shuffledSlots.length; i++) {
    const ref = shuffledSlots[i]!;
    const kind = shuffledKinds[i]!;
    if (!ref.ghost) assigned.set(ref.id, kind);
    counts[kind] -= 1;
  }

  // Rebuild hidden pieces in a fresh copy. For Modern Rules the sampled kind
  // decides whether the piece has health: regular → 100, special → undefined.
  // (With reveal on, an unrevealed piece can never be wounded; with reveal
  // off, hidden live pieces still never carry public damage, so use 100.)
  const updatedById = new Map<string, Piece>();
  for (const ref of hidden) {
    const kind = assigned.get(ref.piece.id)!;
    const updated: Piece = { ...ref.piece, kind, revealed: false };
    if (state.ruleset === 'modern') {
      if (isRegularCombatKind(kind)) updated.health = 100;
      else delete updated.health;
    }
    updatedById.set(ref.piece.id, updated);
  }

  const cells = state.cells.slice();
  for (let cell = 0; cell < cells.length; cell++) {
    const piece = cells[cell];
    if (!piece) continue;
    const updated = updatedById.get(piece.id);
    if (updated) cells[cell] = updated;
  }
  let campStacks: Record<number, Piece[]> | undefined;
  if (state.campStacks) {
    campStacks = cloneCampStacks(state);
    for (const [key, stack] of Object.entries(campStacks)) {
      campStacks[Number(key)] = stack.map((piece) => updatedById.get(piece.id) ?? piece);
    }
  }
  return { ...state, cells, ...(campStacks ? { campStacks } : {}) };
}

/**
 * Deterministic, last-resort world generator used only when sampling throws.
 * With a constant RNG value of 0.5 it always makes the same choices for a
 * given state. If sampling still throws, the original state is returned as a
 * final fallback. That final branch should never be reached for valid game
 * states; it exists so a bug cannot freeze a match. Its safety caveat: the
 * returned original state still contains the real hidden kinds, so if you see
 * this fallback being used, investigate the sampler rather than treating it as
 * a normal path.
 */
export function deterministicWorld(state: GameState, viewerSide: Side): GameState {
  try {
    return sampleWorld(state, viewerSide, () => 0.5);
  } catch {
    return state;
  }
}
