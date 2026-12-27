/**
 * Head-to-head formation comparison at equal AI strength.
 *
 *   npm run compare:formations -- --games=8 --level=veteran
 *   npm run compare:formations -- --games=4 --level=master --baseline=preset-balanced \
 *     --candidates=preset-online-balanced,preset-one-strong-two-bombs
 *
 * Each candidate plays the baseline for the same set of seeded games; the
 * candidate switches colours every game. Rules mirror the app's new-game
 * defaults (Classic, Do not reveal, per-side no-combat limit 20). Layouts are
 * used unmirrored so this isolates the formation itself from the AI's 50%
 * library mirror variation. This is a small screening tool, not a statistically
 * rigorous strength ranking; use more games before drawing strong conclusions.
 */
import { chooseAIMove, type Difficulty } from '../src/engine/ai';
import {
  FORMATION_PRESETS,
  formationToLayout,
  type FormationPreset,
} from '../src/engine/formations';
import { mulberry32 } from '../src/engine/rng';
import {
  DEFAULT_QUIET_MOVE_LIMIT,
  allLegalMoves,
  applyMove,
} from '../src/engine/rules';
import { layoutsToState } from '../src/engine/setup';

const args = process.argv.slice(2);
function arg(name: string, fallback: string): string {
  const prefix = `--${name}=`;
  const found = args.find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

const MAX_PLIES = 2000;
const SEED_BASE = 2026122801;
const GAMES = Math.max(2, Math.floor(Number(arg('games', '8')) || 8));
const levelArg = arg('level', 'veteran');
if (!['recruit', 'veteran', 'master'].includes(levelArg)) {
  throw new Error(`unknown AI level: ${levelArg}`);
}
const LEVEL = levelArg as Difficulty;
const baselineId = arg('baseline', 'preset-balanced');
const candidateIds = arg(
  'candidates',
  'preset-online-balanced,preset-one-strong-two-bombs',
)
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

function findPreset(id: string): FormationPreset {
  const preset = FORMATION_PRESETS.find((entry) => entry.id === id);
  if (!preset) {
    throw new Error(
      `unknown formation preset: ${id}. Available: ${FORMATION_PRESETS.map((entry) => entry.id).join(', ')}`,
    );
  }
  return preset;
}

const baseline = findPreset(baselineId);
const candidates = candidateIds.map(findPreset);

interface CandidateResult {
  preset: FormationPreset;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  plies: number;
}

const results: CandidateResult[] = [];
for (const candidate of candidates) {
  const result: CandidateResult = {
    preset: candidate,
    games: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    points: 0,
    plies: 0,
  };
  for (let index = 0; index < GAMES; index++) {
    const seed = (SEED_BASE + index) >>> 0;
    const candidateSide = index % 2 === 0 ? 'red' : 'blue';
    const redCells = candidateSide === 'red' ? candidate.cells : baseline.cells;
    const blueCells = candidateSide === 'blue' ? candidate.cells : baseline.cells;
    const initial = layoutsToState(
      formationToLayout('red', redCells),
      formationToLayout('blue', blueCells),
      'playing',
      'classic',
      false,
      DEFAULT_QUIET_MOVE_LIMIT,
    );
    const aiRng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
    let state = initial;
    const started = performance.now();
    while (state.phase === 'playing' && state.moveNo < MAX_PLIES) {
      const side = state.turn;
      const move = chooseAIMove(state, side, LEVEL, aiRng);
      if (!move || !allLegalMoves(state, side).some((m) => m.from === move.from && m.to === move.to)) {
        throw new Error(`${candidate.id} seed ${seed}: illegal or missing AI move`);
      }
      state = applyMove(state, move).state;
    }
    if (state.phase !== 'over') {
      throw new Error(`${candidate.id} seed ${seed}: game did not finish within ${MAX_PLIES} plies`);
    }
    const winnerSide = state.winner;
    const outcome =
      winnerSide === null
        ? 'draw'
        : winnerSide === candidateSide
          ? 'win'
          : 'loss';
    result.games++;
    result.plies += state.moveNo;
    if (outcome === 'win') {
      result.wins++;
      result.points += 1;
    } else if (outcome === 'draw') {
      result.draws++;
      result.points += 0.5;
    } else {
      result.losses++;
    }
    console.log(
      `${candidate.id} game ${index + 1}/${GAMES} seed ${seed} ${candidateSide} ${outcome} ` +
        `(${state.moveNo} plies, ${state.reason ?? 'draw'}, ${Math.round(performance.now() - started)} ms)`,
    );
  }
  results.push(result);
}

console.log(`\n${LEVEL} vs ${LEVEL} · Classic · no reveal · quiet limit ${DEFAULT_QUIET_MOVE_LIMIT}`);
console.log('Candidate vs baseline:', baseline.id);
console.log('| Candidate | Games | Wins | Draws | Losses | Points | Score rate | Avg plies |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
for (const result of results) {
  console.log(
    `| ${result.preset.name} (\`${result.preset.id}\`) | ${result.games} | ${result.wins} | ${result.draws} | ${result.losses} | ${result.points} | ` +
      `${(result.points / result.games).toFixed(3)} | ${(result.plies / result.games).toFixed(1)} |`,
  );
}
