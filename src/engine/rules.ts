/**
 * Rules engine — movement, combat and state transitions for BOTH rule sets.
 *
 * This module is pure TypeScript: no DOM, no timers, no hidden global state.
 * Everything is derived from `GameState` and returns new values; input states
 * are never mutated. Randomness needed by Modern Rules is injected through
 * `ApplyOptions.rng` (defaults to Math.random) so tests can be deterministic.
 *
 * ── Rule sets ──────────────────────────────────────────────────────────────
 *
 * CLASSIC (`state.ruleset === 'classic'`)
 *   The original implementation: ranked pieces compare rank, higher wins;
 *   equal ranks destroy both; the winner moves into the defender's cell.
 *   A camp holds at most one piece and protects it from attack. Mines and
 *   bombs behave as special pieces. `Piece.health` is unused/undefined.
 *
 * MODERN (`state.ruleset === 'modern'`) — see 军种2.md + user R1–R9
 *   Ranked pieces carry health (0–100). Special pieces (bomb / mine / flag)
 *   and their outcomes are IDENTICAL to Classic; engineer railway turning and
 *   mine clearing are unchanged.
 *
 *   Ranked-vs-ranked battle:
 *     1. Each side rolls r ∈ (0, 1]. Its battle power is
 *        `ability × (currentHealth / 100) × r`, where ability is 司令 100,
 *        军长 90 … 工兵 20 (`abilityOf()` in pieces.ts).
 *     2. Higher rolled battle power is the winner; it loses no health.
 *     3. Damage = |winnerPower - loserPower| × another random factor d ∈ (0,1],
 *        rounded to an integer health percentage (minimum 1). Only the loser
 *        loses health. Health is clamped at 0.
 *     4. If the losing DEFENDER ends at 0 → dead, attacker advances into the
 *        defender's cell. If it ends at 1–29 → relocated to the nearest own-half
 *        camp (auto-chosen; camp stacks are unlimited) and the winning attacker
 *        advances into the vacated defender cell. If it ends at 30–100 → both
 *        pieces stay exactly where they are. A winning or non-dying defender
 *        never moves.
 *     5. If the attacker is the loser it stays at its original cell (even at
 *        1–29% health) and remains active; if it dies it is simply removed.
 *     6. Exact power tie: both sides lose health. Our rare-tie convention:
 *        base = tied battle power; both lose round(base × damageRoll), min 1.
 *        Then each surviving piece follows normal rules (defender <30 retreats;
 *        dead pieces removed; a sole surviving attacker advances if the defender
 *        died).
 *     7. Own camps accept only their owner's pieces; a VOLUNTARY road move may
 *        enter an own camp only while it is empty. Automatic low-health retreat
 *        may still stack into an occupied own camp (unlimited same-side stack).
 *        Opponent camps cannot be entered or attacked.
 *        Camp pieces cannot be attacked. A ranked camp piece needs health >50
 *        to leave or attack from camp (a camp piece at ≤50 is stuck until
 *        healed); mobile special pieces (bomb) may still move as usual. Once
 *        out of camp, a low-health attacker may still move/attack at reduced
 *        battle power.
 *     8. Healing: after every FULL ROUND (after Blue's move, since Red always
 *        starts), every ranked piece in any camp regains +5 health, capped at
 *        100. Pieces healed include those that arrived during that round.
 *        Special pieces have no health. Healing happens before the quiet-limit /
 *        draw / no-moves checks so a piece at 50% can become able to move.
 *
 * Turn-flow contract (both rule sets):
 *   setup --(UI calls confirmSetup)--> playing --(applyMove/resign)--> over
 *
 * `applyMove()` assumes the supplied `Move` was produced by `getLegalMoves()`
 * or `allLegalMoves()` for the current position. It does not re-validate every
 * path rule (that would double the work in AI search); it only asserts the
 * basic preconditions (playing phase, piece exists, correct side, not a
 * friendly target). `getLegalMoves()` ignores `state.turn`.
 *
 * Other shared rule choices (see README):
 * - Non-engineers slide along a straight railway but may not turn;
 * - Engineers BFS the whole railway network and may turn freely;
 * - any piece that has ever moved/been deployed is flagged `hasMoved` forever;
 * - any battle exposes both participants; a fallen commander exposes its flag;
 * - Quiet-move rule: modern games normally set `state.quietMoveLimit`
 *   (default 20). Each side counts its own consecutive non-battle moves; when
 *   a side initiates an attack, only that attacker's counter resets (the
 *   defender's is untouched). In Modern Rules a battle is valid for this
 *   counter only if it removes health from either participant; special-piece
 *   fights without health loss count as non-combat for the attacker. The side
 *   whose own counter reaches the limit
 *   loses (`reason: 'passivity'`). Legacy states without the field keep the
 *   old 100-quiet-ply draw rule. A side with no legal move also loses.
 */
import {
  ADJ,
  CAMPS,
  HQ_SET,
  RAIL_ADJ,
  colOf,
  isOwnTerritory,
  isRailEdge,
  rowOf,
} from './board';
import {
  cloneCampStacks,
  forEachBoardPiece,
  pieceForMove,
  pushCampPiece,
  removeCampPiece,
} from './occupancy';
import { abilityOf, isMobileKind, isRegularCombatKind } from './pieces';
import type { Rng } from './rng';
import type {
  CampHealReport,
  GameState,
  Kind,
  ModernBattleReport,
  Move,
  MoveOutcome,
  MoveResult,
  Piece,
  Side,
} from './types';
import { other } from './types';

/**
 * Legacy fallback: after this many quiet plies (Classic or Modern) the game is
 * a draw. Only used when `state.quietMoveLimit` is absent; all new UI games
 * set a per-side quiet-move limit and never reach this draw.
 */
export const MAX_IDLE_PLIES = 100;

/** Default per-side consecutive no-combat move limit for new games. */
export const DEFAULT_QUIET_MOVE_LIMIT = 20;
/** Inclusive configurable range shown on the Options screen. */
export const MIN_QUIET_MOVE_LIMIT = 5;
export const MAX_QUIET_MOVE_LIMIT = 50;

/** Clamp any numeric preference to an integer within the configurable range. */
export function clampQuietMoveLimit(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_QUIET_MOVE_LIMIT;
  return Math.min(MAX_QUIET_MOVE_LIMIT, Math.max(MIN_QUIET_MOVE_LIMIT, Math.round(value)));
}

/** Modern Rules: health regained per full round while stacked in an own camp. */
export const MODERN_HEAL_PER_ROUND = 5;
/**
 * Modern Rules: a losing defender automatically retreats when its health ends
 * strictly below this value (1–29%). This is intentionally separate from the
 * camp-exit/attack gate, which stays at >50%.
 */
export const MODERN_RETREAT_THRESHOLD = 30;
/** Modern Rules: a ranked camp piece needs strictly more than this to leave/attack. */
export const MODERN_EXIT_THRESHOLD = 50;

/**
 * Is `piece` allowed to enter `to` (empty cell, own camp stack, or attack)?
 *
 * Classic:
 *  - empty → yes; friendly occupied → no; enemy in a camp → no (protected);
 *    enemy elsewhere → yes (attack).
 * Modern:
 *  - any camp: only the owner's own-half camps are enterable, and a voluntary
 *    move may enter only an EMPTY camp; automatic low-health retreats bypass
 *    this helper and may stack into an occupied own camp. Opponent camps are
 *    never enterable or attackable.
 *  - non-camp: empty → yes; own → no; enemy → yes (battle).
 *
 * Rail path updates in Modern never hit camp cells because camps are not rail
 * nodes, but this helper is used by both road and rail generation.
 */
function canEnter(state: GameState, piece: Piece, to: number): boolean {
  const target = state.cells[to];
  if (state.ruleset === 'modern') {
    if (CAMPS.has(to)) {
      if (!isOwnTerritory(piece.side, to)) return false;
      // Voluntary entry is legal only into an empty camp. The automatic
      // below-threshold retreat in rollModernBattle() pushes directly into the
      // nearest own camp and is allowed to form/join a stack.
      return (state.campStacks?.[to]?.length ?? 0) === 0;
    }
    if (!target) return true;
    return target.side !== piece.side;
  }
  // Classic Rules.
  if (!target) return true;
  if (target.side === piece.side) return false;
  // A piece in a camp is protected and may not be attacked.
  return !CAMPS.has(to);
}

/** Adds the single-step road moves from `from` into `map` (one entry per target). */
function addRoadMoves(state: GameState, piece: Piece, from: number, map: Map<number, Move>): void {
  for (const to of ADJ[from] ?? []) {
    if (canEnter(state, piece, to)) {
      map.set(to, { from, to, path: [from, to], kind: 'road', pieceId: piece.id });
    }
  }
}

/**
 * Finds which piece on `from` a getLegalMoves() call refers to without
 * importing App concerns. In Modern camps a caller must pass pieceId when the
 * stack has more than one piece; a single piece is resolved automatically so
 * simple callers/tests stay ergonomic.
 */
function pieceForQuery(state: GameState, from: number, pieceId?: string): Piece | null {
  if (state.ruleset === 'modern' && CAMPS.has(from)) {
    const stack = state.campStacks?.[from] ?? [];
    if (pieceId) return stack.find((p) => p.id === pieceId) ?? null;
    return stack.length === 1 ? (stack[0] ?? null) : null;
  }
  const piece = state.ruleset === 'modern' && CAMPS.has(from) ? null : state.cells[from];
  if (!piece) return null;
  if (pieceId && piece.id !== pieceId) return null;
  return piece;
}

/**
 * All legal moves for a piece on `from` (ignoring whose turn it is).
 *
 * @param from    board cell index of the piece (for Modern camp stacks: the camp cell)
 * @param pieceId required in Modern Rules when the camp stack has >1 piece;
 *                optional otherwise. Generated moves always carry pieceId.
 *
 * Common behavior: mines/flag and any piece in a headquarters are immobile;
 * engineers may turn on railways; others only slide straight; the returned
 * list is sorted by destination (then pieceId) for deterministic snapshots.
 *
 * Modern differences:
 *  - camp stacks live in `state.campStacks`, not `state.cells`;
 *  - a ranked camp piece with health ≤ 50 cannot leave/attack; mobile specials
 *    (bomb) are not blocked by health;
 *  - own camps of the mover are voluntarily enterable only while EMPTY;
 *    automatic low-health retreats may still stack into an occupied own camp;
 *    opponent camps are not enterable;
 *  - a camp piece only moves via road adjacency (camps are not railway nodes).
 * Low-health attackers OUTSIDE a camp are fully active at reduced power.
 */
export function getLegalMoves(state: GameState, from: number, pieceId?: string): Move[] {
  if (state.phase !== 'playing') return [];
  const piece = pieceForQuery(state, from, pieceId);
  if (!piece) return [];
  if (!isMobileKind(piece.kind)) return [];
  // Any piece standing in a headquarters is pinned and can never move.
  if (HQ_SET.has(from)) return [];

  const inCamp = CAMPS.has(from);
  if (state.ruleset === 'modern' && inCamp) {
    // A ranked wounded piece cannot leave until healed above 50. Specials have
    // no health field and keep their normal Classic mobility.
    if (piece.health !== undefined && piece.health <= MODERN_EXIT_THRESHOLD) return [];
    const campMap = new Map<number, Move>();
    addRoadMoves(state, piece, from, campMap);
    // Camps are never railway nodes, so there is no rail branch here.
    return [...campMap.values()].sort(compareMoves);
  }

  const map = new Map<number, Move>();
  addRoadMoves(state, piece, from, map);

  if (piece.kind === 'engineer') {
    // Engineers roam the connected railway network freely and may turn corners.
    // BFS visits only rail edges through empty cells. The first occupied cell
    // on a route can be captured (if legal) but is never enqueued; this is what
    // "cannot pass through occupied cells" means in code. `prev` also rebuilds
    // the exact path for the animation.
    const prev = new Map<number, number>([[from, from]]);
    const queue: number[] = [from];
    const rebuild = (to: number): number[] => {
      const path: number[] = [to];
      let cur = to;
      while (cur !== from) {
        cur = prev.get(cur)!;
        path.push(cur);
      }
      path.reverse();
      return path;
    };
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const next of RAIL_ADJ[cur] ?? []) {
        if (prev.has(next)) continue;
        const target = state.cells[next];
        if (!target) {
          prev.set(next, cur);
          const path = rebuild(next);
          // A longer railway path can replace the single-step road move.
          map.set(next, { from, to: next, path, kind: 'rail', pieceId: piece.id });
          queue.push(next);
        } else if (canEnter(state, piece, next)) {
          prev.set(next, cur);
          const path = rebuild(next);
          map.set(next, { from, to: next, path, kind: 'rail', pieceId: piece.id });
          // An occupied cell stops movement but can still be captured.
        }
      }
    }
  } else if (RAIL_ADJ[from].length > 0) {
    // Everyone else may slide any distance along a straight railway line.
    // Walk outward in each of the four cardinal directions. The loop breaks
    // when the next edge is not a railway edge, or when any piece is met (an
    // attackable enemy is added first; a friendly piece is not). A non-engineer
    // standing on the central bridge cannot continue onto the road beyond its
    // endpoint because that next edge is not in RAIL_EDGE_KEYS. Camps are not
    // rail nodes, so opponent-camp restrictions cannot occur on this path.
    const dirs: readonly [number, number][] = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [dr, dc] of dirs) {
      let cur = from;
      let r = rowOf(from) + dr;
      let c = colOf(from) + dc;
      const path: number[] = [from];
      while (r >= 0 && r < 12 && c >= 0 && c < 5) {
        const next = r * 5 + c;
        if (!isRailEdge(cur, next)) break;
        const target = state.cells[next];
        path.push(next);
        if (!target) {
          map.set(next, { from, to: next, path: path.slice(), kind: 'rail', pieceId: piece.id });
        } else {
          if (canEnter(state, piece, next)) {
            map.set(next, { from, to: next, path: path.slice(), kind: 'rail', pieceId: piece.id });
          }
          break;
        }
        cur = next;
        r += dr;
        c += dc;
      }
    }
  }

  return [...map.values()].sort(compareMoves);
}

function compareMoves(a: Move, b: Move): number {
  if (a.to !== b.to) return a.to - b.to;
  return (a.pieceId ?? '').localeCompare(b.pieceId ?? '');
}

/**
 * All legal moves for every living piece of `side` in the current position.
 * Uses forEachBoardPiece so Modern camp stacks are included and each stacked
 * piece contributes its own moves (distinguished by Move.pieceId).
 */
export function allLegalMoves(state: GameState, side: Side): Move[] {
  if (state.phase !== 'playing') return [];
  const moves: Move[] = [];
  forEachBoardPiece(state, (piece, cell) => {
    if (piece.side === side) {
      for (const move of getLegalMoves(state, cell, piece.id)) moves.push(move);
    }
  });
  return moves;
}

/**
 * Early-exit version of `allLegalMoves(...).length > 0` (used after every move).
 * `forEachBoardPiece` cannot break, so a boolean flag stops further work.
 */
export function hasAnyLegalMove(state: GameState, side: Side): boolean {
  if (state.phase !== 'playing') return false;
  let found = false;
  forEachBoardPiece(state, (piece, cell) => {
    if (found || piece.side !== side) return;
    if (getLegalMoves(state, cell, piece.id).length > 0) found = true;
  });
  return found;
}

/**
 * Deterministic Classic/special fight resolver. The moving side is always the
 * attacker. Order of checks matters:
 *  - Flag falls to any attacker (bombs included).
 *  - A bomb and any non-flag opponent die together.
 *  - Only an engineer defeats a mine; every other attacker is repelled
 *    (the mine survives; bombs are handled by the bomb branch above).
 *  - Otherwise the higher rank wins and an equal rank destroys both.
 *
 * Modern Rules use this function only for special fights and for engineer-vs-
 * mine; ordinary ranked-vs-ranked fights use the randomized health rules
 * inside applyMove(). This function is deterministic in both modes by design.
 */
export function resolveCombat(attacker: Kind, defender: Kind): MoveResult {
  if (defender === 'flag') return 'flagCaptured';
  if (attacker === 'bomb' || defender === 'bomb') return 'bothDie';
  if (defender === 'mine') {
    return attacker === 'engineer' ? 'attackerWins' : 'defenderWins';
  }
  // A mine can never be the attacker (it cannot move).
  const aRank = rankOf(attacker);
  const dRank = rankOf(defender);
  if (aRank > dRank) return 'attackerWins';
  if (aRank < dRank) return 'defenderWins';
  return 'bothDie';
}

/**
 * Numeric rank used for Classic combat comparisons (工兵=1 … 司令=9). Kept in
 * sync with `KIND_INFO[kind].rank`; tests exercise the whole combat table.
 * Modern battle ability is `rank * 10` (see abilityOf in pieces.ts).
 */
function rankOf(kind: Kind): number {
  switch (kind) {
    case 'engineer':
      return 1;
    case 'platoon':
      return 2;
    case 'company':
      return 3;
    case 'battalion':
      return 4;
    case 'regiment':
      return 5;
    case 'brigade':
      return 6;
    case 'division':
      return 7;
    case 'army':
      return 8;
    case 'commander':
      return 9;
    default:
      return 0;
  }
}

// ───────────────────────────────────────────────────────────────────────────
// Modern Rules helpers
// ───────────────────────────────────────────────────────────────────────────

/**
 * Reads a ranked piece's health. Modern ranked pieces always carry a number;
 * a missing value falls back to 100 for resilience in synthetic tests. Never
 * call this for bombs/mines/flags (they have no health-based combat).
 */
export function healthOf(piece: Piece): number {
  return piece.health ?? 100;
}

/**
 * Modern battle power for one roll: ability × current health fraction × roll.
 * `roll` must be in (0, 1]; `abilityOf()` returns 100 for 司令 … 20 for 工兵.
 * Only ranked pieces should be passed here.
 */
export function modernBattlePower(piece: Piece, roll: number): number {
  return abilityOf(piece.kind) * (healthOf(piece) / 100) * roll;
}

/**
 * The random factors in Modern battles must be strictly greater than 0 and at
 * most 1. JavaScript Math.random() returns [0,1), so `1 - u` gives (0,1] — a
 * valid roll with no zero. If a custom Rng returns 1 (or something outside
 * 0..1) clamp to a valid positive range so a battle can never stall on a 0
 * multiplier. Tests can pass a scripted Rng: rng() = 0 → roll 1, 0.5 → 0.5.
 */
function rollInZeroOneExclusive(rng: Rng): number {
  const u = rng();
  const roll = 1 - u;
  if (!Number.isFinite(roll) || roll <= 0) return Number.MIN_VALUE;
  return Math.min(1, roll);
}

/**
 * Converts raw Modern damage to integer health points: round to nearest,
 * minimum 1 for any positive raw damage, otherwise 0.
 */
function modernDamageFromRaw(raw: number): number {
  if (!(raw > 0)) return 0;
  return Math.max(1, Math.round(raw));
}

/**
 * Nearest camp in `side`'s own half measured by Manhattan grid distance, with
 * lowest cell index as the deterministic tie-break. Used automatically when a
 * losing defender ends at 1–29% health (no extra UI prompt). Returns -1 only
 * if the board geometry somehow has no own camp.
 */
export function nearestOwnCamp(side: Side, fromCell: number): number {
  const fr = rowOf(fromCell);
  const fc = colOf(fromCell);
  let best = -1;
  let bestDistance = Infinity;
  for (const camp of CAMPS) {
    if (!isOwnTerritory(side, camp)) continue;
    const distance = Math.abs(rowOf(camp) - fr) + Math.abs(colOf(camp) - fc);
    if (distance < bestDistance || (distance === bestDistance && (best < 0 || camp < best))) {
      bestDistance = distance;
      best = camp;
    }
  }
  return best;
}

/**
 * Rolls and resolves the health part of a Modern Rules ranked battle. Does not
 * modify placement, revealed flags, death lists or state — callers apply the
 * returned report to cells/camp stacks. Keeping this pure makes it easy to
 * test the probability/damage rules in isolation.
 *
 * Random draws (in order):
 *   - non-tie: attacker roll, defender roll, damage roll (3 draws);
 *   - exact tie: attacker roll, defender roll, shared tie damage roll (3 draws).
 * Health after is integer and clamped to 0..100. Damage values in the report
 * are actual points lost (never negative; capped by remaining health).
 */
export function rollModernBattle(
  attacker: Piece,
  defender: Piece,
  defenderCell: number,
  rng: Rng,
): ModernBattleReport {
  const attackerHealthBefore = healthOf(attacker);
  const defenderHealthBefore = healthOf(defender);
  const attackerRoll = rollInZeroOneExclusive(rng);
  const defenderRoll = rollInZeroOneExclusive(rng);
  const attackerBattlePower = modernBattlePower(attacker, attackerRoll);
  const defenderBattlePower = modernBattlePower(defender, defenderRoll);
  const damageRoll = rollInZeroOneExclusive(rng);

  let attackerHealthAfter = attackerHealthBefore;
  let defenderHealthAfter = defenderHealthBefore;
  let winner: Side | null;

  if (attackerBattlePower > defenderBattlePower) {
    winner = attacker.side;
    const raw = (attackerBattlePower - defenderBattlePower) * damageRoll;
    defenderHealthAfter = Math.max(0, defenderHealthBefore - modernDamageFromRaw(raw));
  } else if (defenderBattlePower > attackerBattlePower) {
    winner = defender.side;
    const raw = (defenderBattlePower - attackerBattlePower) * damageRoll;
    attackerHealthAfter = Math.max(0, attackerHealthBefore - modernDamageFromRaw(raw));
  } else {
    // Exact tie (measure-zero with continuous random numbers, but scripted
    // RNGs/tests can hit it). Both sides lose health; use the tied power for
    // the otherwise undefined zero difference so "both lose health" is real.
    winner = null;
    const raw = attackerBattlePower * damageRoll;
    const damage = modernDamageFromRaw(raw);
    attackerHealthAfter = Math.max(0, attackerHealthBefore - damage);
    defenderHealthAfter = Math.max(0, defenderHealthBefore - damage);
  }

  const attackerDamage = attackerHealthBefore - attackerHealthAfter;
  const defenderDamage = defenderHealthBefore - defenderHealthAfter;
  const attackerDied = attackerHealthAfter <= 0;
  const defenderDied = defenderHealthAfter <= 0;

  // R3: only a losing DEFENDER that survives below 30% retreats. A defender
  // that took no damage (defender won) never retreats even if already below 30.
  let defenderRetreatedTo: number | null = null;
  if (defenderDamage > 0 && !defenderDied && defenderHealthAfter < MODERN_RETREAT_THRESHOLD) {
    defenderRetreatedTo = nearestOwnCamp(defender.side, defenderCell);
  }

  // R4: an attacker that wins advances into the defender's cell whether the
  // defender died or retreated to a camp. In a tie the attacker does not
  // advance even when the defender retreats (the rare tie convention is
  // documented at the top); it only takes a vacated cell when the defender died.
  const attackerAdvanced =
    winner === attacker.side && !attackerDied && (defenderDied || defenderRetreatedTo !== null);

  return {
    attackerRoll,
    defenderRoll,
    damageRoll,
    attackerBattlePower,
    defenderBattlePower,
    attackerHealthBefore,
    defenderHealthBefore,
    attackerDamage,
    defenderDamage,
    attackerHealthAfter,
    defenderHealthAfter,
    winner,
    attackerDied,
    defenderDied,
    defenderRetreatedTo,
    attackerAdvanced,
  };
}

/**
 * End-of-full-round camp healing (Modern Rules). Mutates the passed campStacks
 * map (which belongs to the newly built state) and returns a report for the UI
 * and tests. Only ranked pieces (health defined) are healed, +5 capped at 100.
 * Special pieces in camps are ignored.
 */
function healCampPieces(campStacks: Record<number, Piece[]>): CampHealReport[] {
  const reports: CampHealReport[] = [];
  for (const [key, stack] of Object.entries(campStacks)) {
    const cell = Number(key);
    let changed = false;
    const updated = stack.map((piece) => {
      if (piece.health === undefined) return piece;
      const before = piece.health;
      const after = Math.min(100, before + MODERN_HEAL_PER_ROUND);
      if (after === before) return piece;
      changed = true;
      reports.push({ pieceId: piece.id, side: piece.side, cell, before, after });
      return { ...piece, health: after };
    });
    if (changed) campStacks[cell] = updated;
  }
  return reports;
}

export interface ApplyOptions {
  /**
   * When true (the default) the engine checks whether the next player has any
   * legal move and ends the game if not. AI simulations turn this off for speed.
   * If you turn it off outside AI code, remember to handle "no legal moves"
   * yourself (the AI's minimax does this).
   */
  checkNoMoves?: boolean;
  /**
   * Random source for Modern Rules battles. Defaults to Math.random.
   * The UI calls applyMove without options (Math.random); AI passes its seeded
   * Rng so decisions/simulations stay reproducible in tests. Classic Rules
   * ignore this field entirely.
   *
   * Internally each roll is `1 - rng()`, mapping [0,1) → (0,1] as required by
   * the "random number between 0 and 1, not inclusive of zero" rule.
   */
  rng?: Rng;
}

/**
 * Applies a move obtained from getLegalMoves()/allLegalMoves().
 *
 * Purity: the input state and its piece objects are not modified. Only the
 * touched cells/stacks and changed pieces are cloned. When
 * `state.revealOnCombat` is true, all battle participants are exposed
 * (`revealed = true`) regardless of result; when false, combat alone does not
 * expose unrevealed participants (a fallen commander still exposes its flag).
 * `outcome.revealed` lists only pieces that were not public before this move.
 *
 * Classic Rules behave exactly as before (rank combat, winner advances on
 * attacker win). Modern Rules additionally:
 *  - move pieces into/out of own-half camp stacks (`campStacks`, same-side);
 *  - use the randomized health battle for ranked-vs-ranked fights (outcome.modern);
 *  - relocate a losing defender below 30% to its nearest own camp;
 *  - heal all camp pieces +5 after Blue completes a full round (outcome.healed);
 *  - leave `outcome.result` as 'tie' for exact power ties.
 *
 * End-of-game checks run in this order:
 *   1. flag captured → `winner` = moving side, `reason` = 'flag';
 *   2. (Modern) heal camp pieces after Blue's move completes a full round;
 *   3. active per-side quiet limit: if the mover's own counter reached the
 *      limit → mover loses, `reason` = 'passivity';
 *      (Modern: only attacks that removed health from either side reset the
 *      attacker's counter; non-damaging special fights count as quiet)
 *      (legacy states without `quietMoveLimit`: 100 quiet plies → draw)
 *   4. next side has no legal move → mover wins, `reason` = 'no-moves'
 *      (unless `checkNoMoves` is false, as in AI simulations).
 */
export function applyMove(state: GameState, move: Move, options?: ApplyOptions): MoveOutcome {
  if (state.phase !== 'playing') throw new Error('game is not in progress');
  const isModern = state.ruleset === 'modern';
  // Legacy states/records may omit revealOnCombat; absence keeps the original
  // always-reveal rule. New UI games set the option explicitly (default false).
  const revealOnCombat = state.revealOnCombat !== false;
  const attacker = pieceForMove(state, move);
  if (!attacker) throw new Error(`no piece for move from ${move.from}`);
  if (attacker.side !== state.turn) throw new Error('not this side’s turn');
  const rng = options?.rng ?? Math.random;

  // In Modern Rules a move into one's own camp is always a quiet join, even if
  // the camp already holds friendly pieces (state.cells[camp] is null anyway).
  const targetIsOwnCamp = isModern && CAMPS.has(move.to);
  const defender = targetIsOwnCamp ? null : state.cells[move.to];
  if (defender && defender.side === attacker.side) throw new Error('cannot attack a friendly piece');

  const cells = state.cells.slice();
  const dead = state.dead.slice();
  let campStacks = isModern ? cloneCampStacks(state) : undefined;
  const revealed: Piece[] = [];
  const commandersLost: Side[] = [];
  let result: MoveResult;
  let modern: ModernBattleReport | undefined;
  let winner: Side | null = null;
  let reason: GameState['reason'] = null;
  let over = false;
  let capturedAny = false;

  // Remove the attacker from its origin first. Modern camp stacks keep their
  // own arrays in campStacks; normal cells are cleared here as well.
  if (isModern && campStacks && CAMPS.has(move.from)) {
    if (!removeCampPiece(campStacks, move.from, attacker.id)) {
      throw new Error(`piece ${attacker.id} is not in camp ${move.from}`);
    }
  } else {
    cells[move.from] = null;
  }

  /**
   * Marks a piece public and records it once. Existing public pieces are
   * returned unchanged so no duplicate "reveal" animations are triggered.
   * Used by Classic and Modern special battles (health-empty pieces); Modern
   * ranked battles build revealed + health-updated copies separately.
   */
  const expose = (piece: Piece): Piece => {
    if (!revealOnCombat || piece.revealed) return piece;
    const copy: Piece = { ...piece, revealed: true };
    revealed.push(copy);
    return copy;
  };

  /** Puts a surviving/updated attacker back on its original square or camp stack. */
  const placeAttackerAtOrigin = (updated: Piece): void => {
    if (isModern && campStacks && CAMPS.has(move.from)) {
      pushCampPiece(campStacks, move.from, updated);
    } else {
      cells[move.from] = updated;
    }
  };

  /** Puts a surviving defender back on the contested non-camp cell. */
  const placeDefenderAtTarget = (updated: Piece): void => {
    cells[move.to] = updated;
  };

  if (!defender) {
    // Quiet move. In Modern Rules this includes joining/stacking in an own camp.
    if (isModern && campStacks && CAMPS.has(move.to)) {
      pushCampPiece(campStacks, move.to, { ...attacker, hasMoved: true });
    } else {
      cells[move.to] = { ...attacker, hasMoved: true };
    }
    result = 'quiet';
  } else {
    capturedAny = true;
    const useModernHealthBattle =
      isModern && isRegularCombatKind(attacker.kind) && isRegularCombatKind(defender.kind);

    if (!useModernHealthBattle) {
      // Classic Rules and ALL special-piece fights in Modern Rules.
      result = resolveCombat(attacker.kind, defender.kind);
      const exposedAttacker = expose(attacker);
      const exposedDefender = expose(defender);
      switch (result) {
        case 'flagCaptured': {
          cells[move.to] = { ...exposedAttacker, hasMoved: true };
          dead.push({ ...exposedDefender });
          winner = attacker.side;
          reason = 'flag';
          over = true;
          break;
        }
        case 'attackerWins': {
          cells[move.to] = { ...exposedAttacker, hasMoved: true };
          dead.push({ ...exposedDefender });
          break;
        }
        case 'defenderWins': {
          placeDefenderAtTarget(exposedDefender);
          dead.push({ ...exposedAttacker });
          break;
        }
        case 'bothDie': {
          cells[move.to] = null;
          dead.push({ ...exposedAttacker });
          dead.push({ ...exposedDefender });
          break;
        }
        default:
          break;
      }
    } else {
      // Modern Rules: ranked-vs-ranked health battle.
      const report = rollModernBattle(attacker, defender, move.to, rng);
      modern = report;
      // Both participants become public with their updated health. Build the
      // updated copies directly instead of calling expose() so the revealed
      // pieces stored in the state/camp stacks carry the new health values.
      const attackerUpdated: Piece = {
        ...attacker,
        health: report.attackerHealthAfter,
        revealed: attacker.revealed || revealOnCombat,
        hasMoved: true,
      };
      const defenderUpdated: Piece = {
        ...defender,
        health: report.defenderHealthAfter,
        revealed: defender.revealed || revealOnCombat,
        hasMoved: defender.hasMoved || report.defenderRetreatedTo !== null,
      };
      if (revealOnCombat && !attacker.revealed) revealed.push(attackerUpdated);
      if (revealOnCombat && !defender.revealed) revealed.push(defenderUpdated);
      if (report.attackerDied) dead.push(attackerUpdated);
      if (report.defenderDied) dead.push(defenderUpdated);

      // The defender is no longer at its original cell unless placed back in
      // one of the branches below.
      cells[move.to] = null;

      if (report.winner === attacker.side) {
        if (report.defenderDied) {
          if (!report.attackerDied) cells[move.to] = attackerUpdated;
        } else if (report.defenderRetreatedTo !== null) {
          pushCampPiece(campStacks!, report.defenderRetreatedTo, defenderUpdated);
          // The defender retreated to a camp, so the winning attacker occupies
          // the now-vacant contested cell.
          if (!report.attackerDied) cells[move.to] = attackerUpdated;
        } else {
          placeDefenderAtTarget(defenderUpdated);
          if (!report.attackerDied) placeAttackerAtOrigin(attackerUpdated);
        }
      } else if (report.winner === defender.side) {
        // Winner defender takes no health loss and stays in its cell.
        placeDefenderAtTarget(defenderUpdated);
        if (!report.attackerDied) placeAttackerAtOrigin(attackerUpdated);
      } else {
        // Exact tie: both may be damaged. Only a sole surviving attacker
        // advances when the defender died; otherwise the attacker stays at its
        // origin (or in its origin camp stack).
        if (report.defenderDied) {
          if (report.attackerAdvanced && !report.attackerDied) cells[move.to] = attackerUpdated;
        } else if (report.defenderRetreatedTo !== null) {
          pushCampPiece(campStacks!, report.defenderRetreatedTo, defenderUpdated);
        } else {
          placeDefenderAtTarget(defenderUpdated);
        }
        if (!report.attackerDied && !report.attackerAdvanced) placeAttackerAtOrigin(attackerUpdated);
      }

      result = report.winner === null ? 'tie' : report.winner === attacker.side ? 'attackerWins' : 'defenderWins';
    }
  }

  // A fallen commander exposes that side's flag (same in both rule sets).
  if (capturedAny) {
    // Only commanders that died in this move count. `dead` also contains older
    // casualties, so membership there alone is not used as the trigger.
    const lostNow = new Set<Side>();
    for (const p of [attacker, defender]) {
      if (!p || p.kind !== 'commander') continue;
      if (dead.some((d) => d.id === p.id)) lostNow.add(p.side);
    }
    for (const side of lostNow) {
      commandersLost.push(side);
      for (let cell = 0; cell < cells.length; cell++) {
        const fp = cells[cell];
        if (fp && fp.side === side && fp.kind === 'flag' && !fp.revealed) {
          const exposedFlag: Piece = { ...fp, revealed: true };
          cells[cell] = exposedFlag;
          revealed.push(exposedFlag);
        }
      }
    }
  }

  const turn = other(attacker.side);
  const quietLimit =
    typeof state.quietMoveLimit === 'number' && state.quietMoveLimit > 0
      ? state.quietMoveLimit
      : null;
  // "Battle" means any attack resolution, including mutual destruction.
  const battleOccurred = result !== 'quiet';
  // Modern quiet-move rule: an attack is valid combat only if it actually
  // removed health from at least one participant (the attacker may be the one
  // damaged). Special-piece fights (bomb/mine/flag) have no health and are
  // therefore not valid combat for this counter; Classic has no health system,
  // so every battle counts there.
  const healthLost =
    modern !== undefined && (modern.attackerDamage > 0 || modern.defenderDamage > 0);
  const validCombat = isModern ? healthLost : battleOccurred;
  // Legacy states keep the battle-reset 100-ply draw counter; new games
  // use the per-side quiet counters below.
  const idlePlies =
    quietLimit === null
      ? capturedAny
        ? 0
        : state.idlePlies + 1
      : battleOccurred
        ? 0
        : state.idlePlies + 1;
  let quietMoves: Record<Side, number> | undefined;
  if (quietLimit !== null) {
    const priorQuiet = {
      red: state.quietMoves?.red ?? 0,
      blue: state.quietMoves?.blue ?? 0,
    };
    // Only the side that started a valid battle resets its own counter. A
    // defender (even one that wins or retreats, or dealt/took damage) keeps
    // its consecutive quiet-move count. An invalid non-damaging Modern attack
    // is treated as a non-combat move for the attacker and increments its
    // counter instead.
    quietMoves = validCombat
      ? {
          red: attacker.side === 'red' ? 0 : priorQuiet.red,
          blue: attacker.side === 'blue' ? 0 : priorQuiet.blue,
        }
      : {
          red: priorQuiet.red + (attacker.side === 'red' ? 1 : 0),
          blue: priorQuiet.blue + (attacker.side === 'blue' ? 1 : 0),
        };
  } else {
    quietMoves = state.quietMoves;
  }
  let next: GameState = {
    ...state,
    cells,
    dead,
    turn,
    moveNo: state.moveNo + 1,
    idlePlies,
    ...(quietMoves !== undefined ? { quietMoves } : {}),
    lastMove: move,
    phase: over ? 'over' : 'playing',
    winner,
    reason,
  };
  if (isModern) next.campStacks = campStacks;

  // Modern camp healing happens at the end of each full round. Since red always
  // starts, a full round is completed exactly when Blue is the mover. Healing
  // runs before the quiet-limit / no-move checks so newly >50% camp pieces
  // count as mobile.
  let healed: CampHealReport[] | undefined;
  if (isModern) {
    healed = [];
    if (!over && attacker.side === 'blue' && next.campStacks) {
      healed = healCampPieces(next.campStacks);
    }
  }

  if (
    !over &&
    quietLimit !== null &&
    quietMoves !== undefined &&
    quietMoves[attacker.side] >= quietLimit
  ) {
    // The mover completed another non-battle move while already at the limit
    // minus one. Only the mover's own counter is checked; the opponent wins by
    // passivity and no draw is possible.
    next = { ...next, phase: 'over', winner: other(attacker.side), reason: 'passivity' };
  } else if (!over && quietLimit === null && idlePlies >= MAX_IDLE_PLIES) {
    // Legacy states/records without a per-side quiet limit keep the old draw.
    next = { ...next, phase: 'over', winner: null, reason: 'draw' };
  }

  if (
    !over &&
    next.phase === 'playing' &&
    options?.checkNoMoves !== false &&
    !hasAnyLegalMove(next, turn)
  ) {
    // The mover made a legal move; the next side cannot. Award the win now so
    // the UI never enters a dead position waiting for input.
    next = { ...next, phase: 'over', winner: attacker.side, reason: 'no-moves' };
  }

  const outcome: MoveOutcome = {
    state: next,
    attacker,
    defender,
    result,
    revealed,
    commandersLost,
  };
  if (modern) outcome.modern = modern;
  if (healed !== undefined) outcome.healed = healed;
  return outcome;
}

/**
 * Ends the game by concession. Does not touch the board/pieces — the UI
 * reveals everything for the result screen itself. No-op if not playing.
 */
export function resign(state: GameState, side: Side): GameState {
  if (state.phase !== 'playing') return state;
  return {
    ...state,
    phase: 'over',
    winner: other(side),
    reason: 'resign',
  };
}
