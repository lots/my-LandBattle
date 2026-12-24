/**
 * Board occupancy helpers shared by rules, AI, belief sampling and the UI.
 *
 * Classic Rules keep every piece in `state.cells[cell]` and allow at most one
 * piece per camp. Modern Rules treat the ten camps as hospitals: any number
 * of same-side pieces may be stacked in an own-half camp. Those stacks live
 * in `state.campStacks[camp]` and `state.cells[camp]` is always null.
 *
 * Never scan `state.cells` directly when you mean "all pieces on the board":
 * use `forEachBoardPiece` / `piecesAt` so camp stacks are included. Pieces in
 * `state.dead` are not on the board and are intentionally not returned.
 */
import { CAMPS, CELL_COUNT } from './board';
import type { GameState, Move, Piece, Side } from './types';

/** A piece together with the cell it currently occupies (for camp stacks, the camp cell). */
export interface PieceOnBoard {
  piece: Piece;
  cell: number;
}

/**
 * All living pieces standing on `cell`, including all pieces stacked in a
 * Modern Rules camp. Returns an empty array for an empty cell. The returned
 * array is always safe to read; for camps it is the real stack array (do not
 * mutate it from callers — engine transitions clone stacks first).
 */
export function piecesAt(state: GameState, cell: number): readonly Piece[] {
  if (state.ruleset === 'modern' && CAMPS.has(cell)) {
    return state.campStacks?.[cell] ?? [];
  }
  const piece = state.cells[cell];
  return piece ? [piece] : [];
}

/** Calls `callback` for every living piece exactly once (camp stacks included). */
export function forEachBoardPiece(
  state: GameState,
  callback: (piece: Piece, cell: number) => void,
): void {
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    if (state.ruleset === 'modern' && CAMPS.has(cell)) {
      const stack = state.campStacks?.[cell];
      if (stack) for (const piece of stack) callback(piece, cell);
      continue;
    }
    const piece = state.cells[cell];
    if (piece) callback(piece, cell);
  }
}

/** Array form of forEachBoardPiece; mainly for tests, statistics and small views. */
export function collectBoardPieces(state: GameState): PieceOnBoard[] {
  const result: PieceOnBoard[] = [];
  forEachBoardPiece(state, (piece, cell) => result.push({ piece, cell }));
  return result;
}

/** Number of living pieces of a side, including pieces waiting in camp stacks. */
export function countAlive(state: GameState, side: Side): number {
  let count = 0;
  forEachBoardPiece(state, (piece) => {
    if (piece.side === side) count++;
  });
  return count;
}

/**
 * Finds the piece that would execute `move`.
 *
 * Ordinary cells have exactly one occupant. In Modern Rules a move from a
 * camp is ambiguous unless it carries `move.pieceId`; if omitted, a stack of
 * one piece still resolves (useful for tests and older call sites), otherwise
 * this returns null. `getLegalMoves()` always sets `pieceId` on generated
 * moves, so real moves should never be ambiguous.
 */
export function pieceForMove(state: GameState, move: Move): Piece | null {
  if (state.ruleset === 'modern' && CAMPS.has(move.from)) {
    const stack = state.campStacks?.[move.from] ?? [];
    if (move.pieceId) return stack.find((p) => p.id === move.pieceId) ?? null;
    return stack.length === 1 ? (stack[0] ?? null) : null;
  }
  const piece = state.cells[move.from];
  if (!piece) return null;
  if (move.pieceId && piece.id !== move.pieceId) return null;
  return piece;
}

/** Shallow copy of a camp-stack map where each stack array is fresh. */
export function cloneCampStacks(state: GameState): Record<number, Piece[]> {
  const copy: Record<number, Piece[]> = {};
  for (const [key, stack] of Object.entries(state.campStacks ?? {})) {
    copy[Number(key)] = stack.slice();
  }
  return copy;
}

/**
 * Adds `piece` to the top of a camp stack (mutates the passed map, which
 * should already be a fresh copy created by the caller).
 */
export function pushCampPiece(stacks: Record<number, Piece[]>, cell: number, piece: Piece): void {
  const stack = stacks[cell] ?? [];
  stack.push(piece);
  stacks[cell] = stack;
}

/**
 * Removes a piece by id from a camp stack (mutates the passed fresh map) and
 * deletes the entry when the stack becomes empty. Returns true if removed.
 */
export function removeCampPiece(
  stacks: Record<number, Piece[]>,
  cell: number,
  pieceId: string,
): boolean {
  const stack = stacks[cell];
  if (!stack) return false;
  const index = stack.findIndex((p) => p.id === pieceId);
  if (index < 0) return false;
  const rest = stack.slice(0, index).concat(stack.slice(index + 1));
  if (rest.length === 0) delete stacks[cell];
  else stacks[cell] = rest;
  return true;
}
