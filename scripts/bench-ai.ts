/**
 * Quick AI sanity/benchmark script.
 *   npm run ai:bench
 * Runs selected positions for each difficulty and reports thinking time.
 * Also plays full games between levels to make sure no exceptions occur.
 *
 * Not a pass/fail test: timing is machine-dependent. It is a calibration tool
 * for AI_LEVELS changes. `npm run ai:bench` bundles this file with rolldown
 * into .bench/bench.mjs (gitignored) and runs the Node bundle. Because the
 * bundled entry lives outside src, it is not part of the Vite client build.
 */
import { AI_LEVELS, chooseAIMove, type Difficulty } from '../src/engine/ai';
import { mulberry32 } from '../src/engine/rng';
import { applyMove, allLegalMoves } from '../src/engine/rules';
import { randomGameState } from '../src/engine/setup';
import type { GameState, Side } from '../src/engine/types';

function checkMove(state: GameState, side: Side, difficulty: Difficulty, seed: number): number {
  const start = performance.now();
  const move = chooseAIMove(state, side, difficulty, mulberry32(seed));
  const elapsed = performance.now() - start;
  if (!move) throw new Error('no move');
  const legal = allLegalMoves(state, side);
  if (!legal.some((m) => m.from === move.from && m.to === move.to)) {
    throw new Error('AI returned an illegal move');
  }
  return elapsed;
}

function playGame(red: Difficulty, blue: Difficulty, seed: number, maxPlies = 240): void {
  let state = randomGameState(mulberry32(seed), 'playing');
  let plies = 0;
  let redMs = 0;
  let blueMs = 0;
  while (state.phase === 'playing' && plies < maxPlies) {
    const side = state.turn;
    const difficulty = side === 'red' ? red : blue;
    const start = performance.now();
    const move = chooseAIMove(state, side, difficulty, mulberry32(seed * 1000 + plies));
    const elapsed = performance.now() - start;
    if (!move) throw new Error(`no move for ${side} at ply ${plies}`);
    if (side === 'red') redMs += elapsed;
    else blueMs += elapsed;
    state = applyMove(state, move).state;
    plies++;
  }
  console.log(
    `  ${red} vs ${blue}: ${plies} plies, ${state.phase}${
      state.phase === 'over' ? ` winner=${state.winner ?? 'draw'} reason=${state.reason}` : ''
    }, red ${redMs.toFixed(0)}ms, blue ${blueMs.toFixed(0)}ms`,
  );
}

console.log('Single-position thinking times');
for (const difficulty of Object.keys(AI_LEVELS) as Difficulty[]) {
  const times: number[] = [];
  for (let seed = 1; seed <= 5; seed++) {
    const state = randomGameState(mulberry32(seed), 'playing');
    state.moveNo = 8;
    times.push(checkMove(state, 'red', difficulty, seed));
  }
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  console.log(`  ${difficulty}: ${times.map((t) => t.toFixed(0)).join(', ')} ms (avg ${avg.toFixed(0)}ms)`);
}

console.log('Self-play games');
playGame('recruit', 'recruit', 1);
playGame('veteran', 'recruit', 2);
playGame('master', 'veteran', 3, 160);
