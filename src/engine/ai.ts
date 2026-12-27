/**
 * AI opponent — Perfect-Information Monte Carlo over sampled hidden worlds.
 *
 * Algorithm in one paragraph: for a decision, sample N plausible enemy armies
 * with `sampleWorld()` (one shared set of worlds is used for every candidate
 * move to reduce variance), score every legal AI move by averaging its result
 * across those worlds, and let shallow Alpha-Beta search (0, 1 or 2 plies
 * depending on level) estimate each result. Inside a sampled world all pieces
 * are visible — that is safe to simulate because the hidden kinds came from
 * the sampler, never from the real hidden state. Only `sampleWorld()` reads
 * hidden information, and it generates it; `chooseAIMove()` itself never peeks.
 *
 * Both rule sets use the same belief sampler. In Modern Rules evaluateFor()
 * weights material/position by current health (hidden sampled regulars always
 * get health100; specials have no health), and the injected rng is threaded
 * through every applyMove()/minimax()/scoreCandidate() simulation so random
 * battles are sampled reproducibly. Never read real hidden health/kinds here.
 *
 * This is a heuristic for a casual browser game, not a solved-optimal player.
 * Search is intentionally limited (Classic opening benchmark on the current
 * dev machine: roughly recruit ~4 ms, veteran ~77 ms, master ~740 ms per
 * decision with the Master guideline layer).
 * If you raise `worlds`/`replyPlies`, measure the worst-case branchy midgame
 * with `npm run ai:bench` and remember the work runs on the UI thread's Worker.
 *
 * Master (difficulty === 'master') additionally applies the heuristic
 * combat/action principles in docs/AI-GUIDELINES.md: officer-only non-flag HQ
 * deployment (wired in setup/app), revealed-flag priority, Bomb target
 * priorities and low-rank Bomb trades, division/brigade vanguard with support
 * behind, and lower-rank caution after a higher own rank is eliminated.
 * Recruit/Veteran never enable the Master guideline layer.
 *
 * Public entry points:
 * - `chooseAIMove(state, side, difficulty, rng?)` — the only function the app
 *   calls (via `aiWorker.ts`);
 * - `evaluateFor()` and `minimax()` are exported for tests/benchmarks.
 */
import { CAMPS, HQ, colOf, isOwnTerritory, rowOf } from './board';
import { deterministicWorld, sampleWorld } from './belief';
import { forEachBoardPiece } from './occupancy';
import { KIND_INFO, KIND_ORDER, isMobileKind } from './pieces';
import { shuffle, type Rng } from './rng';
import { allLegalMoves, applyMove, hasAnyLegalMove } from './rules';
import type { GameState, Kind, Move, MoveOutcome, Piece, Side } from './types';

/** Difficulty ids. Keep in sync with `AI_LEVELS` and UI data attributes. */
export type Difficulty = 'recruit' | 'veteran' | 'master';

/** Tuning + display copy for one AI level. */
export interface AILevel {
  id: Difficulty;
  name: string;
  rank: string;
  tagline: string;
  description: string;
  /** English display copy for the bilingual UI (same meaning as the fields above). */
  nameEn: string;
  rankEn: string;
  taglineEn: string;
  descriptionEn: string;
  /** Number of sampled enemy formations evaluated per candidate move. */
  worlds: number;
  /** Plies searched after the AI's candidate move. 1 = opponent's reply. */
  replyPlies: number;
  /**
   * Deep levels first screen every move at a shallower depth, then spend the
   * expensive deep search only on the most promising candidates.
   */
  screenPlies?: number;
  deepCandidates?: number;
  /** For weaker levels: randomly choose among this many best-looking moves. */
  topChoices: number;
}

/**
 * Difficulty table. Editing these numbers also changes difficulty feel and
 * worker latency; `scripts/bench-ai.ts` reads them automatically, but the
 * README table is hand-maintained and should be updated when values change.
 */
export const AI_LEVELS: Record<Difficulty, AILevel> = {
  recruit: {
    id: 'recruit',
    name: '新兵',
    rank: '一等兵',
    tagline: '初上战场',
    description: '凭直觉落子，偶尔会露出破绽。适合第一次接触军棋的你。',
    nameEn: 'Recruit',
    rankEn: 'Private',
    taglineEn: 'First time on the field',
    descriptionEn: 'Plays on instinct and sometimes leaves an opening. Best for your first game of Luzhanqi.',
    worlds: 4,
    replyPlies: 0,
    topChoices: 3,
  },
  veteran: {
    id: 'veteran',
    name: '老兵',
    rank: '上尉',
    tagline: '沉稳老练',
    description: '会推演你的应手，懂得趋利避害。一场势均力敌的较量。',
    nameEn: 'Veteran',
    rankEn: 'Captain',
    taglineEn: 'Calm and seasoned',
    descriptionEn: 'Anticipates your replies and knows when to advance or hold back. An even match.',
    worlds: 10,
    replyPlies: 1,
    topChoices: 1,
  },
  master: {
    id: 'master',
    name: '名将',
    rank: '元帅',
    tagline: '算无遗策',
    description: '更深的两层推演，并运用师长/旅长前锋、炸弹优先追高阶与优先夺旗等作战原则。请全力以赴。',
    nameEn: 'Master',
    rankEn: 'Marshal',
    taglineEn: 'Calculates every move',
    descriptionEn: 'Searches two plies deeper and follows Master principles: vanguard, Bomb priorities and flag focus. Give it everything you have.',
    worlds: 14,
    replyPlies: 2,
    screenPlies: 1,
    deepCandidates: 10,
    topChoices: 1,
  },
};

export const WIN_SCORE = 1_000_000;
const INF = WIN_SCORE * 2;

/** Master-only tactical guidelines (docs/AI-GUIDELINES.md). */
const BOMB_PRIMARY = new Set<Kind>(['commander', 'army']);
const BOMB_SECONDARY = new Set<Kind>(['division', 'brigade', 'regiment', 'mine']);
const BOMB_AVOID = new Set<Kind>(['battalion', 'company', 'platoon', 'engineer']);
const BOMB_TRADE_LOW = new Set<Kind>(['battalion', 'company', 'platoon', 'engineer']);
const VANGUARD_KINDS = new Set<Kind>(['division', 'brigade']);
const SUPPORT_KINDS = new Set<Kind>(['bomb', 'army', 'commander']);

type BoardPieceRef = { cell: number; piece: Piece };

function pieceHealthFactor(state: GameState, piece: Piece): number {
  return state.ruleset === 'modern' && piece.health !== undefined
    ? Math.max(0, piece.health) / 100
    : 1;
}

function cellDistance(a: number, b: number): number {
  return Math.abs(rowOf(a) - rowOf(b)) + Math.abs(colOf(a) - colOf(b));
}

function advanceOf(side: Side, cell: number): number {
  const row = rowOf(cell);
  return side === 'blue' ? row - 5 : 6 - row;
}

function ownAliveRankCounts(state: GameState, side: Side): Map<Kind, number> {
  const counts = new Map<Kind, number>();
  forEachBoardPiece(state, (piece) => {
    if (piece.side !== side || KIND_INFO[piece.kind].rank <= 0) return;
    counts.set(piece.kind, (counts.get(piece.kind) ?? 0) + 1);
  });
  return counts;
}

/** True when a higher-ranked own kind has been completely eliminated. */
function lowerRankUnderElimination(alive: Map<Kind, number>, kind: Kind): boolean {
  const rank = KIND_INFO[kind].rank;
  if (rank <= 0) return false;
  let highestEliminated = 0;
  for (const otherKind of KIND_ORDER) {
    const otherRank = KIND_INFO[otherKind].rank;
    if (otherRank > highestEliminated && (alive.get(otherKind) ?? 0) === 0) {
      highestEliminated = otherRank;
    }
  }
  return rank < highestEliminated;
}

/**
 * Master-only static guideline bonus. Called only on determinized/sampled
 * worlds by the search. It implements the product-owner Master principles:
 * - prioritize a publicly revealed enemy flag;
 * - lead with Major General / Brigadier General, support with Bombs /
 *   General / Field Marshal just behind them;
 * - Bombs seek high-priority targets and avoid low-ranked targets;
 * - after a higher own rank is eliminated, lower ranks avoid advancing into
 *   contact with the enemy.
 * It never applies to Recruit or Veteran.
 */
function masterGuidelineScore(state: GameState, aiSide: Side): number {
  if (state.phase === 'over') return 0;
  const own: BoardPieceRef[] = [];
  const enemy: BoardPieceRef[] = [];
  const aliveRanks = new Map<Kind, number>();
  forEachBoardPiece(state, (piece, cell) => {
    if (piece.side === aiSide) {
      own.push({ cell, piece });
      const rank = KIND_INFO[piece.kind].rank;
      if (rank > 0) aliveRanks.set(piece.kind, (aliveRanks.get(piece.kind) ?? 0) + 1);
    } else {
      enemy.push({ cell, piece });
    }
  });
  if (own.length === 0) return 0;

  let highestEliminated = 0;
  for (const kind of KIND_ORDER) {
    const rank = KIND_INFO[kind].rank;
    if (rank > highestEliminated && (aliveRanks.get(kind) ?? 0) === 0) highestEliminated = rank;
  }
  let bonus = 0;

  // A discovered (publicly revealed) enemy flag gets a strong pull.
  const enemyFlag = enemy.find((ref) => ref.piece.kind === 'flag');
  const revealedFlag = enemyFlag?.piece.revealed ? enemyFlag.cell : null;
  if (revealedFlag !== null) {
    for (const ref of own) {
      if (!isMobileKind(ref.piece.kind)) continue;
      if (HQ.red.includes(ref.cell) || HQ.blue.includes(ref.cell)) continue;
      const dist = cellDistance(ref.cell, revealedFlag);
      bonus += Math.max(0, 16 - dist) * 0.28 * pieceHealthFactor(state, ref.piece);
    }
  }

  // Major General / Brigadier General lead; Bombs / General / Field Marshal
  // stand one to three ranks behind them in support.
  const vanguards = own.filter(
    (ref) =>
      VANGUARD_KINDS.has(ref.piece.kind) &&
      isMobileKind(ref.piece.kind) &&
      !HQ.red.includes(ref.cell) &&
      !HQ.blue.includes(ref.cell),
  );
  for (const ref of vanguards) {
    const advance = advanceOf(ref.piece.side, ref.cell);
    bonus += advance * 0.45 * pieceHealthFactor(state, ref.piece);
  }
  if (vanguards.length > 0) {
    const frontAdvance = Math.max(...vanguards.map((ref) => advanceOf(ref.piece.side, ref.cell)));
    for (const ref of own) {
      if (!SUPPORT_KINDS.has(ref.piece.kind)) continue;
      if (!isMobileKind(ref.piece.kind) || HQ.red.includes(ref.cell) || HQ.blue.includes(ref.cell)) {
        continue;
      }
      const advance = advanceOf(ref.piece.side, ref.cell);
      const closeBehind = vanguards.some((vanguard) => {
        const gap = advanceOf(vanguard.piece.side, vanguard.cell) - advance;
        return gap >= 1 && gap <= 3 && cellDistance(ref.cell, vanguard.cell) <= 5;
      });
      if (closeBehind) bonus += 0.45 * pieceHealthFactor(state, ref.piece);
      else if (advance > frontAdvance) bonus -= 0.2 * pieceHealthFactor(state, ref.piece);
    }
  }

  // Bomb target selection: approach primary/secondary targets, steer away from
  // low-ranked enemies it should not trade itself for.
  for (const ref of own) {
    if (ref.piece.kind !== 'bomb') continue;
    let bestTarget = 0;
    let adjacentAvoid = 0;
    for (const target of enemy) {
      const dist = cellDistance(ref.cell, target.cell);
      let weight = 0;
      if (BOMB_PRIMARY.has(target.piece.kind)) weight = 0.3;
      else if (BOMB_SECONDARY.has(target.piece.kind)) weight = 0.18;
      if (weight > 0) bestTarget = Math.max(bestTarget, weight * Math.max(0, 16 - dist));
      if (BOMB_AVOID.has(target.piece.kind) && dist <= 1) adjacentAvoid++;
    }
    bonus += bestTarget - adjacentAvoid * 1.1;
  }

  // After a higher own rank is gone, lower ranks prefer not to advance or
  // stand next to enemy pieces. Camps are safe and skipped for adjacency.
  for (const ref of own) {
    const rank = KIND_INFO[ref.piece.kind].rank;
    if (rank <= 0 || rank >= highestEliminated) continue;
    if (HQ.red.includes(ref.cell) || HQ.blue.includes(ref.cell)) continue;
    const advance = advanceOf(ref.piece.side, ref.cell);
    const healthFactor = pieceHealthFactor(state, ref.piece);
    if (advance > 0) bonus -= advance * 0.5 * healthFactor;
    if (!CAMPS.has(ref.cell)) {
      const adjacent = enemy.filter((target) => cellDistance(ref.cell, target.cell) <= 1).length;
      bonus -= adjacent * healthFactor;
    }
  }
  return bonus;
}

/**
 * Master-only root-move guideline term. It is evaluated only on a sampled
 * world (never on the real hidden state) after applyMove, so it uses the
 * sampled kinds legitimately. Rewards Bombs attacking primary/secondary
 * targets, rewards low-ranked attackers trading into an enemy Bomb, and
 * penalizes a lower-ranked attacker when a higher own rank is already gone.
 */
function masterGuidelineMoveBonus(
  before: GameState,
  outcome: MoveOutcome,
  side: Side,
): number {
  let bonus = 0;
  // Sixth Master guideline: if the opponent could enter one of our empty
  // camps next turn, occupying that camp first denies the safe/mobile camp
  // spot. Threat checks use legal moves in the sampled world only.
  if (CAMPS.has(outcome.state.lastMove?.to ?? -1) && isOwnTerritory(side, outcome.state.lastMove!.to)) {
    const threats = threatenedOwnCamps(before, side);
    if (threats.has(outcome.state.lastMove!.to)) bonus += 4.5;
  }
  const defender = outcome.defender;
  if (!defender) return bonus;
  const attacker = outcome.attacker;
  if (attacker.kind === 'bomb') {
    if (BOMB_PRIMARY.has(defender.kind)) bonus += 2.8;
    else if (BOMB_SECONDARY.has(defender.kind)) bonus += 1.6;
    else if (BOMB_AVOID.has(defender.kind)) bonus -= 2.4;
  }
  if (defender.kind === 'bomb' && BOMB_TRADE_LOW.has(attacker.kind)) bonus += 1.8;
  if (
    attacker.kind !== 'bomb' &&
    defender.kind !== 'bomb' &&
    KIND_INFO[attacker.kind].rank > 0 &&
    lowerRankUnderElimination(ownAliveRankCounts(before, side), attacker.kind)
  ) {
    bonus -= 2.0;
  }
  return bonus;
}

/**
 * Empty camps in `aiSide`'s own half that an enemy piece can legally enter
 * right now in the given (sampled) world. Classic camps are shared safe zones;
 * in Modern the opponent cannot enter our camps, so this naturally returns an
 * empty set there. Only public/sampled positions and legal moves are used.
 */
export function threatenedOwnCamps(state: GameState, aiSide: Side): Set<number> {
  const emptyOwnCamps = [...CAMPS].filter((camp) => {
    if (!isOwnTerritory(aiSide, camp)) return false;
    if (state.ruleset === 'modern') return (state.campStacks?.[camp]?.length ?? 0) === 0;
    return state.cells[camp] === null;
  });
  const threats = new Set<number>();
  if (emptyOwnCamps.length === 0) return threats;
  const empty = new Set(emptyOwnCamps);
  const enemy = aiSide === 'red' ? 'blue' : 'red';
  for (const move of allLegalMoves(state, enemy)) {
    if (empty.has(move.to)) threats.add(move.to);
  }
  return threats;
}

/**
 * Material value plus small positional preferences. Positive is good for aiSide
 * and the score is zero-sum between the two sides for the same state. It reads
 * `state` as if it were fully visible; callers must only pass the real state
 * for terminal checks or use it on sampled worlds.
 */
export function evaluateFor(state: GameState, aiSide: Side, master = false): number {
  if (state.phase === 'over') {
    if (state.winner === null) return 0;
    return state.winner === aiSide ? WIN_SCORE : -WIN_SCORE;
  }
  const enemy = aiSide === 'red' ? 'blue' : 'red';
  const flagCell = (side: Side): number => {
    let found = -1;
    forEachBoardPiece(state, (p, cell) => {
      if (found < 0 && p.side === side && p.kind === 'flag') found = cell;
    });
    if (found >= 0) return found;
    return HQ[side][0];
  };
  const ownFlag = flagCell(aiSide);
  const enemyFlag = flagCell(enemy);

  let score = 0;
  // Use the occupancy helper so Modern camp stacks are evaluated too.
  forEachBoardPiece(state, (piece, cell) => {
    const info = KIND_INFO[piece.kind];
    const sign = piece.side === aiSide ? 1 : -1;
    // In Modern Rules a wounded ranked piece is worth proportionally less
    // (special pieces and Classic pieces have no health factor → 1).
    const healthFactor =
      state.ruleset === 'modern' && piece.health !== undefined ? Math.max(0, piece.health) / 100 : 1;
    score += sign * info.value * healthFactor;
    // Position is always judged from the piece's own point of view: its
    // advance, its safety in a camp, and its distance to the enemy flag.
    score +=
      sign *
      positionalValue(
        piece,
        cell,
        piece.side === aiSide ? enemyFlag : ownFlag,
        healthFactor,
      );
  });
  if (master) score += masterGuidelineScore(state, aiSide);
  // Per-side quiet-move limit: an attack resets only the attacker's count, so
  // a side close to its limit must not look safe just because the terminal
  // loss is outside the search horizon. Symmetric pressure term over each
  // side's preserved count; legacy states without quietMoveLimit are unaffected.
  const quietLimit = state.quietMoveLimit;
  if (quietLimit !== undefined && quietLimit > 0) {
    const own = state.quietMoves?.[aiSide] ?? 0;
    const foe = state.quietMoves?.[enemy] ?? 0;
    const cautionFrom = quietLimit - 4;
    const ownUrgency = Math.max(0, own - cautionFrom);
    const foeUrgency = Math.max(0, foe - cautionFrom);
    score += (foeUrgency - ownUrgency) * (master ? 24 : 16);
  }
  return score;
}

/**
 * Tiny positional nudge per mobile piece:
 * - advancement past the middle of the board (symmetric for both colours);
 * - a small bonus for sitting in a protected camp;
 * - attraction toward the enemy flag (in a sampled world its location is known).
 * Values are deliberately small compared with material values; they break ties
 * and make the AI advance rather than shuffle forever.
 */
function positionalValue(
  piece: Piece,
  cell: number,
  targetFlag: number,
  healthFactor = 1,
): number {
  const info = KIND_INFO[piece.kind];
  if (!isMobileKind(piece.kind)) return 0;
  // A pinned piece in a headquarters contributes no mobility.
  if (HQ.red.includes(cell) || HQ.blue.includes(cell)) return 0;

  const row = rowOf(cell);
  // How far the piece has advanced beyond its own half (negative = still at home).
  const advance = piece.side === 'blue' ? row - 5 : 6 - row;
  let value = advance * Math.min(info.value, 48) * 0.013;

  if (CAMPS.has(cell)) value += 1.1;

  // Pull mobile pieces toward the enemy flag. The flag's location is known in
  // the sampled world; on average this gently shapes the attack.
  const dist = Math.abs(row - rowOf(targetFlag)) + Math.abs(colOf(cell) - colOf(targetFlag));
  value += (16 - dist) * 0.11;
  return value * healthFactor;
}

/** Returns null while playing; otherwise +WIN_SCORE / -WIN_SCORE / 0 for a draw. */
function terminalScore(state: GameState, aiSide: Side): number | null {
  if (state.phase !== 'over') return null;
  if (state.winner === null) return 0;
  return state.winner === aiSide ? WIN_SCORE : -WIN_SCORE;
}

/**
 * Alpha-beta negamax over a *determinized* (fully visible) sample world.
 * depth counts plies from the current position: 1 = the opponent's immediate
 * reply is evaluated; 2 = opponent reply plus our best follow-up.
 *
 * NOTE: This assumes the sampled world is the true world for both sides. That
 * is the standard "perfect-information Monte Carlo" approximation; it may be
 * pessimistic about hidden threats but keeps the search cheap and avoids
 * reading the real hidden state. Moves are generated freshly at each node and
 * `checkNoMoves` is disabled only for speed — a node with zero moves is
 * handled explicitly below. `alpha`/`beta` use +/-INF bounds; do not pass a
 * zero-width window unless you know the usual alpha-beta invariants hold.
 */
export function minimax(
  state: GameState,
  aiSide: Side,
  depth: number,
  alpha: number,
  beta: number,
  rng: Rng = Math.random,
  master = false,
): number {
  const terminal = terminalScore(state, aiSide);
  if (terminal !== null) return terminal;
  if (depth <= 0) return evaluateFor(state, aiSide, master);

  const mover = state.turn;
  const moves = allLegalMoves(state, mover);
  if (moves.length === 0) return mover === aiSide ? -WIN_SCORE : WIN_SCORE;

  if (mover === aiSide) {
    let best = -INF;
    for (const move of moves) {
      const value = minimax(
        applyMove(state, move, { checkNoMoves: false, rng }).state,
        aiSide,
        depth - 1,
        alpha,
        beta,
        rng,
        master,
      );
      if (value > best) best = value;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  let best = INF;
  for (const move of moves) {
    const value = minimax(
      applyMove(state, move, { checkNoMoves: false, rng }).state,
      aiSide,
      depth - 1,
      alpha,
      beta,
      rng,
      master,
    );
    if (value < best) best = value;
    if (best < beta) beta = best;
    if (alpha >= beta) break;
  }
  return best;
}

/**
 * Expected score of one candidate move over all sample worlds.
 * Applies the move on each world (immutable engine call) and averages either
 * the static evaluation (replyPlies === 0) or the minimax value.
 */
function scoreCandidate(
  move: Move,
  worlds: GameState[],
  side: Side,
  replyPlies: number,
  rng: Rng,
  master = false,
): number {
  let total = 0;
  for (const world of worlds) {
    // Modern battles depend on RNG. Passing the same seeded rng object through
    // the whole decision keeps tests/benchmarks reproducible; Classic ignores it.
    const first = applyMove(world, move, { checkNoMoves: false, rng });
    const terminal = terminalScore(first.state, side);
    if (terminal !== null) {
      total += terminal;
      continue;
    }
    const guidelineBonus = master ? masterGuidelineMoveBonus(world, first, side) : 0;
    if (replyPlies === 0) {
      // Even at depth zero, a move that leaves the enemy with no move wins.
      // The engine's own no-moves check is disabled during simulations, so do
      // this lookup explicitly here.
      if (!hasAnyLegalMove(first.state, first.state.turn)) {
        total += WIN_SCORE;
      } else {
        total += evaluateFor(first.state, side, master) + guidelineBonus;
      }
    } else {
      total += minimax(first.state, side, replyPlies, -INF, INF, rng, master) + guidelineBonus;
    }
  }
  return total / worlds.length;
}

/**
 * Chooses a move using Perfect-Information Monte Carlo over sampled enemy
 * formations (a determinized belief). No hidden enemy identity is ever read
 * directly from the real state: only `sampleWorld` decides what might be there.
 *
 * @param state      current real game state (must be `playing`, `turn` = side)
 * @param side       side to move (currently always blue / the AI)
 * @param difficulty selects search budget + candidate randomness
 * @param rng        deterministic hook for tests/benchmarks; Math.random in play
 * @returns a legal Move, or null only when the side has no legal move
 *
 * Randomization is intentionally part of gameplay of the weakest level and of
 * equal-score tie breaking; pass `mulberry32(seed)` to reproduce a decision.
 */
export function chooseAIMove(
  state: GameState,
  side: Side,
  difficulty: Difficulty,
  rng: Rng = Math.random,
): Move | null {
  const baseMoves = allLegalMoves(state, side);
  if (baseMoves.length === 0) return null;
  if (baseMoves.length === 1) return baseMoves[0]!;

  const level = AI_LEVELS[difficulty];
  const master = difficulty === 'master';

  // One set of plausible worlds is shared by every candidate so that moves are
  // compared under identical enemy formations (common random numbers).
  const worlds: GameState[] = [];
  for (let i = 0; i < level.worlds; i++) {
    try {
      worlds.push(sampleWorld(state, side, rng));
    } catch {
      // Should never happen with consistent state, but never leave a match
      // hanging because of an unusual bookkeeping edge case.
      worlds.push(deterministicWorld(state, side));
    }
  }
  if (worlds.length === 0) worlds.push(deterministicWorld(state, side));

  // Shuffle first so equal evaluations do not always prefer the same cell.
  const moves = shuffle(baseMoves, rng);
  const evaluateMoves = (list: Move[], plies: number): { move: Move; score: number }[] =>
    list.map((move) => ({
      move,
      score: scoreCandidate(move, worlds, side, plies, rng, master),
    }));

  let scored: { move: Move; score: number }[];
  if (level.deepCandidates && level.deepCandidates < moves.length) {
    // Screen broadly with a cheap one-ply lookahead, then deep-search only
    // the most promising ideas. This keeps 名将 responsive without giving up
    // its two-ply tactics. `screenPlies` defaults to 1; `deepCandidates` is
    // only used when smaller than the legal-move count.
    const screened = evaluateMoves(moves, level.screenPlies ?? 1);
    screened.sort((a, b) => b.score - a.score);
    const shortlist = screened.slice(0, level.deepCandidates).map((item) => item.move);
    scored = evaluateMoves(shortlist, level.replyPlies);
  } else {
    scored = evaluateMoves(moves, level.replyPlies);
  }
  scored.sort((a, b) => b.score - a.score);

  if (level.topChoices <= 1) return scored[0]!.move;

  // Weaker levels do not always execute their best idea. Keep the choice
  // among near-best moves so the recruit feels human and beatable.
  const weights = [0.62, 0.26, 0.12];
  const count = Math.min(level.topChoices, scored.length);
  let pickWeights = weights.slice(0, count);
  if (count === 2) pickWeights = [0.7, 0.3];
  const totalWeight = pickWeights.reduce((a, b) => a + b, 0);
  let roll = rng() * totalWeight;
  // Weighted pick among the top N moves. Weights sum to 1 for three choices;
  // with two choices we use a simple 70/30 split. Returning scored[0] at the
  // end guards against floating-point rollovers.
  for (let i = 0; i < count; i++) {
    roll -= pickWeights[i]!;
    if (roll <= 0) return scored[i]!.move;
  }
  return scored[0]!.move;
}

/** Rough count of how many enemy pieces the AI still has not identified. */
export function unknownEnemyCount(state: GameState, side: Side): number {
  const opponent = side === 'red' ? 'blue' : 'red';
  let count = 0;
  forEachBoardPiece(state, (p) => {
    if (p.side === opponent && !p.revealed) count++;
  });
  return count;
}
