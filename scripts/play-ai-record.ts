/**
 * Play a deterministic AI-vs-AI game (Classic or Modern Rules) and save an
 * LZQ-1 record: pure AC2 for Classic, AC2 + JSON sidecar for Modern.
 *
 *   npm run record:ai -- --rules=classic --seed=20261225 --red=recruit \
 *     --blue=recruit --out=records/ai-vs-ai-classic.lzq
 *
 * Both AIs use chooseAIMove() with seeded RNGs; Modern battle rolls use a
 * separate seeded RNG. Classic records are pure AC2; Modern records append the
 * authoritative JSON sidecar described in src/engine/record.ts.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { AI_LEVELS, chooseAIMove, type Difficulty } from '../src/engine/ai';
import { applyMove, allLegalMoves } from '../src/engine/rules';
import { mulberry32 } from '../src/engine/rng';
import { randomGameState } from '../src/engine/setup';
import { Ac2GameRecorder, LzqGameRecorder, buildLzqReplay } from '../src/engine/record';
import type { Ruleset } from '../src/engine/types';

interface Options {
  seed: number;
  red: Difficulty;
  blue: Difficulty;
  rules: Ruleset;
  maxPlies: number;
  out: string;
}

function isDifficulty(value: string): value is Difficulty {
  return value in AI_LEVELS;
}

function parseOptions(argv: string[]): Options {
  const options: Omit<Options, 'out'> = {
    seed: 20261225,
    red: 'recruit',
    blue: 'recruit',
    rules: 'modern',
    maxPlies: 1000,
  };
  let out: string | null = null;
  for (const arg of argv) {
    const match = /^--([a-z-]+)=(.*)$/.exec(arg);
    if (!match) throw new Error(`unrecognized argument: ${arg}`);
    const [, key, value] = match;
    if (key === 'seed') options.seed = Number(value) >>> 0;
    else if (key === 'red' || key === 'blue') {
      if (!isDifficulty(value)) throw new Error(`unknown difficulty: ${value}`);
      options[key] = value;
    } else if (key === 'rules') {
      if (value !== 'classic' && value !== 'modern') throw new Error(`unknown ruleset: ${value}`);
      options.rules = value;
    } else if (key === 'max-plies') options.maxPlies = Number(value) >>> 0;
    else if (key === 'out') out = value;
    else throw new Error(`unknown option: ${key}`);
  }
  return { ...options, out: out ?? `records/ai-vs-ai-${options.rules}.lzq` };
}

const options = parseOptions(process.argv.slice(2));
if (!Number.isFinite(options.seed) || options.maxPlies < 1) {
  throw new Error('invalid seed or max-plies');
}

const aiSeed = (options.seed ^ 0x9e3779b9) >>> 0;
const battleSeed = (options.seed + 0x85ebca6b) >>> 0;
const aiRng = mulberry32(aiSeed);
const battleRng = mulberry32(battleSeed);
const initial = randomGameState(mulberry32(options.seed), 'playing', options.rules);
const redName = `${AI_LEVELS[options.red].nameEn} AI Red`;
const blueName = `${AI_LEVELS[options.blue].nameEn} AI Blue`;
const modernRecorder =
  options.rules === 'modern'
    ? new LzqGameRecorder(initial, {
        red: { name: redName, difficulty: options.red },
        blue: { name: blueName, difficulty: options.blue },
        mode: 'ai-vs-ai',
        createdAt: new Date().toISOString(),
        seeds: { setup: options.seed, ai: aiSeed, battle: battleSeed },
      })
    : null;
const classicRecorder =
  options.rules === 'classic' ? new Ac2GameRecorder(initial, { redName, blueName }) : null;

let state = initial;
const started = performance.now();
while (state.phase === 'playing' && state.moveNo < options.maxPlies) {
  const side = state.turn;
  const difficulty = side === 'red' ? options.red : options.blue;
  const move = chooseAIMove(state, side, difficulty, aiRng);
  if (!move || !allLegalMoves(state, side).some((m) => m.from === move.from && m.to === move.to)) {
    throw new Error(`AI returned an illegal or missing move at ply ${state.moveNo + 1}`);
  }
  const outcome =
    options.rules === 'modern' ? applyMove(state, move, { rng: battleRng }) : applyMove(state, move);
  if (modernRecorder) modernRecorder.add(move, outcome);
  else classicRecorder!.add(move, outcome);
  state = outcome.state;
  if (state.moveNo % 20 === 0) {
    console.log(`  ply ${state.moveNo}: ${state.phase}, alive red=${25 - state.dead.filter((p) => p.side === 'red').length} blue=${25 - state.dead.filter((p) => p.side === 'blue').length}`);
  }
}

if (state.phase !== 'over') {
  throw new Error(`game did not finish within ${options.maxPlies} plies (phase=${state.phase})`);
}

const text = modernRecorder ? modernRecorder.build().text : classicRecorder!.build();
const replayed = buildLzqReplay(text);
if (
  replayed.events.length !== state.moveNo ||
  replayed.ruleset !== options.rules ||
  (options.rules === 'modern') !== (replayed.sidecar !== null)
) {
  throw new Error('generated record failed its container check');
}

await mkdir(dirname(options.out), { recursive: true });
await writeFile(options.out, text, 'utf8');
console.log(
  `AI vs AI (${options.rules}) finished: red ${options.red} vs blue ${options.blue}, plies=${state.moveNo}, ` +
    `winner=${state.winner ?? 'draw'}, reason=${state.reason ?? 'draw'}, ` +
    `${Math.round(performance.now() - started)}ms`,
);
console.log(`Saved ${options.out} (${text.length} chars)`);
