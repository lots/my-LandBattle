/**
 * Core domain types shared by the engine, the UI and the AI.
 *
 * This file contains types only (plus the tiny `other()` helper), so it is safe
 * for every layer to import. Keep the engine free of DOM types and UI imports:
 * the exact same `GameState` is used in the browser, in unit tests and inside
 * the AI Web Worker.
 *
 * Important invariants used throughout the codebase:
 * - `GameState.cells` always contains exactly 60 entries. Index is row-major:
 *   `cell = row * 5 + col`, rows 0–5 are blue's half, rows 6–11 are red's half.
 *   Modern camp occupants are the exception to "cells holds every piece": they
 *   live in `campStacks[cell]` and `cells[cell]` stays null (see occupancy.ts).
 *   All other board consumers must use `piecesAt`/`forEachBoardPiece`.
 * - A `Piece` is treated as immutable-ish. Functions in `rules.ts` clone the
 *   pieces they change (`revealed`, `hasMoved`) instead of mutating the input,
 *   so snapshots/outcomes can safely be compared with the previous state.
 * - `revealed` means "public knowledge", not "the owner knows" and not "the AI
 *   knows". Own pieces are always visible to their owner even while
 *   `revealed === false`; the UI decides that from `viewSide`.
 * - `hasMoved` is a one-way flag (false → true). It is used to keep sampled
 *   hidden worlds plausible for the AI (mines and flags have never moved).
 * - `dead` keeps removed pieces for history/statistics and for the AI's count
 *   of already-identified enemy pieces. Battle casualties in `dead` are
 *   revealed.
 */

/** The two players. Red is the human side and always moves first. */
export type Side = 'red' | 'blue';

/**
 * Rule set selected before a game starts.
 * - `classic`: the original rules (rank comparison, single occupant per camp).
 * - `modern`: health/random battle rules, stacks of own pieces in own camps,
 *   camp healing and wounded-defender retreat.
 */
export type Ruleset = 'classic' | 'modern';

/**
 * Logical piece kind. English ids are used in code/CSS; `KIND_INFO` in
 * `pieces.ts` holds the Chinese display name, rank, count and AI value.
 */
export type Kind =
  | 'commander'
  | 'army'
  | 'division'
  | 'brigade'
  | 'regiment'
  | 'battalion'
  | 'company'
  | 'platoon'
  | 'engineer'
  | 'bomb'
  | 'mine'
  | 'flag';

/** One physical piece on the board or in the casualty list. */
export interface Piece {
  /** Stable across a game; also survives sampled worlds. */
  readonly id: string;
  readonly side: Side;
  /** Gameplay identity. Never rendered for a hidden enemy piece. */
  kind: Kind;
  /** Publicly known identity. Battles expose every participating piece. */
  revealed: boolean;
  /** Whether this piece has ever moved. Mines and flags can never have moved. */
  hasMoved: boolean;
  /**
   * Modern Rules only: integer health percentage (0–100) for ordinary ranked
   * pieces. `undefined` for special pieces (bomb/mine/flag) and in Classic
   * Rules. A living regular piece always has a value; dead pieces in `dead`
   * have 0. Never shown for a hidden enemy piece.
   */
  health?: number;
}

/**
 * `setup`  — layout phase; only setup helpers may modify positions.
 * `playing` — ordinary turns; `rules.ts` owns all changes.
 * `over`    — terminal state; `winner`/`reason` describe the result.
 */
export type Phase = 'setup' | 'playing' | 'over';

/**
 * Why the game ended. `draw` has `winner === null`; every other reason names
 * the winning side. `passivity` is the per-side quiet-move limit (a side that
 * reaches the configured limit without a battle loses).
 */
export type WinReason = 'flag' | 'no-moves' | 'resign' | 'draw' | 'passivity';

/**
 * A legal move as produced by `rules.ts`.
 *
 * `path` is essential for more than animation:
 * - a road move always has two entries (`[from, to]`);
 * - a railway move lists every intermediate rail cell so the UI can draw the
 *   exact line and the move animation can visit each stop;
 * - the path always includes both endpoints.
 */
export interface Move {
  from: number;
  to: number;
  /**
   * Modern Rules: identifies the moving piece when several own pieces are
   * stacked in one camp. Always set by getLegalMoves(); optional only because
   * hand-written test moves for ordinary cells may omit it.
   */
  pieceId?: string;
  /** Every cell visited, including `from` and `to`. Used for animation. */
  path: number[];
  kind: 'road' | 'rail';
}

/** Result of resolving a move that lands on an enemy piece. */
export type MoveResult =
  | 'quiet'
  | 'attackerWins'
  | 'defenderWins'
  | 'bothDie'
  | 'flagCaptured'
  /** Modern Rules exact power tie (may result in zero, one or two deaths). */
  | 'tie';

/**
 * Detailed outcome of a Modern Rules ordinary (ranked vs ranked) battle.
 * Present on MoveOutcome.modern only for those battles; special fights
 * (bomb/mine/flag) and all Classic battles leave it undefined.
 *
 * 'attackerWins' / 'defenderWins' in MoveOutcome.result only says whose
 * rolled combat power was higher. Positional consequences must be read from
 * `defenderDied`, `defenderRetreatedTo` and `attackerAdvanced` (or from the
 * resulting state).
 */
export interface ModernBattleReport {
  /** Random multiplicands in (0, 1] applied to ability × health%. */
  attackerRoll: number;
  defenderRoll: number;
  /** Random factor in (0, 1] applied to the power difference. */
  damageRoll: number;
  /** ability × health/100 × roll */
  attackerBattlePower: number;
  defenderBattlePower: number;
  attackerHealthBefore: number;
  defenderHealthBefore: number;
  /** Health points removed (integer). Winner normally loses none. */
  attackerDamage: number;
  defenderDamage: number;
  attackerHealthAfter: number;
  defenderHealthAfter: number;
  /** Winner by rolled battle power; null means an exact tie. */
  winner: Side | null;
  attackerDied: boolean;
  defenderDied: boolean;
  /** Camp cell the losing defender retreated to, or null. */
  defenderRetreatedTo: number | null;
  /** True if the attacker moved into the defender's former cell. */
  attackerAdvanced: boolean;
}

/** One camp-healing tick applied to a piece at the end of a full round. */
export interface CampHealReport {
  pieceId: string;
  side: Side;
  /** Camp cell where the piece is stacked. */
  cell: number;
  before: number;
  after: number;
}

/**
 * Complete state of one game. Treated as immutable by the UI and AI: every
 * transition creates a new object (shallow copies of arrays + cloned pieces).
 * There is no hidden "undo" history here; the UI only keeps the current state
 * plus a presentation log.
 */
export interface GameState {
  /** 60 cells, row-major: index = row * 5 + col. */
  cells: (Piece | null)[];
  /** Selected before the game starts; never changes during a game. */
  ruleset: Ruleset;
  /**
   * Pre-game option: when true, both combat participants become publicly
   * `revealed` after a fight. When false, combat alone never exposes an
   * unrevealed participant (commander death still reveals its own flag, and
   * the result screen opens all remaining board pieces). The app defaults to
   * false; legacy states/records without this field behave as true.
   */
  revealOnCombat: boolean;
  /**
   * Modern Rules only: every piece standing in a camp is stored here, indexed
   * by the camp's cell index. The corresponding `cells[camp]` entry is always
   * `null` in Modern Rules. Stacks are ordered (last = top-most/recently
   * added); one camp may hold several pieces of its owning side. Undefined in
   * Classic Rules (where camps occupy `cells[camp]` directly).
   */
  campStacks?: Record<number, Piece[]>;
  /** Side whose turn it is. During setup this is `red` and not used for moves. */
  turn: Side;
  phase: Phase;
  /** Winning side, or `null` while playing or for a draw. */
  winner: Side | null;
  /** Set when `phase === 'over'`. */
  reason: WinReason | null;
  /** Number of completed plies. */
  moveNo: number;
  /** Plies since the last battle; legacy 100-ply draw fallback and display. */
  idlePlies: number;
  /**
   * Per-side consecutive non-combat moves. A quiet move increments the mover's
   * own count; when a side initiates a battle, only that attacker's count
   * resets — the defender's count is unchanged. In Modern Rules only a battle
   * that removed health from either participant qualifies; non-damaging
   * special-piece fights are treated as non-combat for the attacker. Present
   * when `quietMoveLimit` is active; missing fields default to zero. Public
   * information.
   */
  quietMoves?: Record<Side, number>;
  /**
   * Per-game limit for `quietMoves`. When a side's own count reaches this
   * number immediately after one of its quiet moves, that side loses
   * (`reason: 'passivity'`). Undefined enables the legacy 100-quiet-ply draw
   * rule instead (old records/test fixtures).
   */
  quietMoveLimit?: number;
  /** Most recent move, used for last-move markers and route remnants. */
  lastMove: Move | null;
  /** Removed pieces, exposed for post-game review and AI bookkeeping. */
  dead: Piece[];
}

/**
 * Everything the UI needs to animate and announce one move. `state` is the
 * position *after* the move; `attacker`/`defender` are snapshots from before
 * the move so callers can still name a piece that was removed.
 */
export interface MoveOutcome {
  state: GameState;
  /** Snapshot of the moving piece before the move. */
  attacker: Piece;
  /** Snapshot of the defender before the move, if any. */
  defender: Piece | null;
  result: MoveResult;
  /** Pieces whose identity became public because of this move. */
  revealed: Piece[];
  /** Sides whose commander died in this move. */
  commandersLost: Side[];
  /** Detailed data for a Modern Rules ranked-vs-ranked fight only. */
  modern?: ModernBattleReport;
  /**
   * Modern Rules: camp pieces healed at the end of this move when it completed
   * a full round (after Blue's move). Absent Classic Rules.
   */
  healed?: CampHealReport[];
}

/**
 * Partial representation of one side's formation, indexed by board cell:
 * `null` = empty or not part of this side's formation. Only the 25 own,
 * non-camp cells are expected to be filled. Used by setup helpers and tests;
 * the live game stores the formation in `GameState.cells` (Modern camp pieces
 * later move to `campStacks`; setup camps always start empty in both rule sets).
 */
export type SideLayout = (Kind | null)[];

/** Returns the opposing side. Kept here because almost every layer needs it. */
export function other(side: Side): Side {
  return side === 'red' ? 'blue' : 'red';
}
