/**
 * Deterministic three-AI Classic double round-robin.
 *
 *   npm run tournament
 *
 * Every pair plays twice (one game with each colour). Games use Classic Rules,
 * the current app default (Reveal after combat = Do not reveal), deterministic
 * seeds, and the AI deployment logic: 50% random layout / 50% built-in Formation
 * Library preset; a drawn preset has a further 50% chance to be left-right
 * mirrored. Master's own layout always uses the officer HQ guard; its library
 * draws are filtered to officer-guard presets. Records and the resulting
 * standings are written into the output directory (default tournament/).
 *
 *   npm run tournament -- tournament/round-2 --round=2
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chooseAIMove, type Difficulty } from '../src/engine/ai';
import {
  FORMATION_PRESETS,
  formationToLayout,
  maybeFlipFormationCells,
  pickAILibraryFormation,
} from '../src/engine/formations';
import { Ac2GameRecorder, buildLzqReplay } from '../src/engine/record';
import { mulberry32 } from '../src/engine/rng';
import { allLegalMoves, applyMove } from '../src/engine/rules';
import { layoutsToState, randomLayout } from '../src/engine/setup';
import type { GameState, Side, SideLayout } from '../src/engine/types';

const args = process.argv.slice(2);
const OUT_DIR = args.find((arg) => !arg.startsWith('--')) ?? 'tournament';
const roundArg = args.find((arg) => arg.startsWith('--round='));
const ROUND = Math.max(1, Math.floor(Number(roundArg?.split('=')[1] ?? 1)) || 1);
const MAX_PLIES = 2000;
const AI_ORDER: readonly Difficulty[] = ['recruit', 'veteran', 'master'];
const NAME: Record<Difficulty, string> = { recruit: '新兵', veteran: '老兵', master: '名将' };
const EN_NAME: Record<Difficulty, string> = { recruit: 'Recruit', veteran: 'Veteran', master: 'Master' };
const REASON_LABEL: Record<string, string> = {
  flag: '夺旗',
  'no-moves': '困毙',
  resign: '认输',
  draw: '和棋',
};

interface Fixture {
  number: number;
  round: number;
  red: Difficulty;
  blue: Difficulty;
  seed: number;
}

/** Double round-robin: each pair plays both colours. */
const FIXTURES: Fixture[] = [
  { number: 1, round: 1, red: 'recruit', blue: 'veteran', seed: 2026122701 },
  { number: 2, round: 1, red: 'veteran', blue: 'recruit', seed: 2026122702 },
  { number: 3, round: 2, red: 'veteran', blue: 'master', seed: 2026122703 },
  { number: 4, round: 2, red: 'master', blue: 'veteran', seed: 2026122704 },
  { number: 5, round: 3, red: 'master', blue: 'recruit', seed: 2026122705 },
  { number: 6, round: 3, red: 'recruit', blue: 'master', seed: 2026122706 },
];

interface GameResult {
  game: number;
  round: number;
  red: Difficulty;
  blue: Difficulty;
  seed: number;
  file: string;
  plies: number;
  winner: Difficulty | null;
  winnerSide: Side | null;
  reason: string | null;
  redLayoutSource: string;
  blueLayoutSource: string;
  durationMs: number;
  redPiecesAlive: number;
  bluePiecesAlive: number;
}

interface Standing {
  id: Difficulty;
  rank: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  scoreRate: number;
  headToHead: Record<Difficulty, number>;
}

function layoutName(source: string): string {
  if (source === 'random') return '随机';
  const [id, mirrored] = source.split('|');
  const preset = FORMATION_PRESETS.find((p) => p.id === id);
  return `${preset ? preset.name.replace('范例 · ', '') : id}${mirrored ? '（镜像）' : ''}`;
}

/** Mirrors the app's AI deployment: random or built-in library, 50/50. */
function aiLayout(
  side: Side,
  difficulty: Difficulty,
  rng: () => number,
): { layout: SideLayout; source: string } {
  const master = difficulty === 'master';
  const guard = master ? 'officer' : 'mine';
  const chosen = pickAILibraryFormation(FORMATION_PRESETS, master, rng);
  if (chosen) {
    const oriented = maybeFlipFormationCells(chosen.cells, rng);
    return {
      layout: formationToLayout(side, oriented.cells),
      source: `${chosen.id}${oriented.flipped ? '|mirrored' : ''}`,
    };
  }
  return { layout: randomLayout(side, rng, guard), source: 'random' };
}

function aliveCount(state: GameState, side: Side): number {
  let n = 0;
  for (const piece of state.cells) if (piece?.side === side) n++;
  // Modern camp stacks are not relevant: this tournament is Classic, where
  // every piece lives directly in state.cells. Keep the helper simple.
  return n;
}

function participantName(id: Difficulty): string {
  return `AI-${NAME[id]}`;
}

function participantFullName(id: Difficulty): string {
  return `AI-${NAME[id]} (${EN_NAME[id]})`;
}

function formatPoints(points: number): string {
  return Number.isInteger(points) ? String(points) : points.toFixed(1);
}

function compareStanding(a: Standing, b: Standing): number {
  return (
    b.points - a.points ||
    b.wins - a.wins ||
    b.headToHead[a.id] - a.headToHead[b.id] ||
    AI_ORDER.indexOf(a.id) - AI_ORDER.indexOf(b.id)
  );
}

function buildReadme(
  results: GameResult[],
  standings: Standing[],
  generatedAt: string,
  round: number,
): string {
  const reproArgs = `${OUT_DIR}${round > 1 ? ` --round=${round}` : ''}`;
  const rankCounts = new Map<number, number>();
  for (const s of standings) rankCounts.set(s.rank, (rankCounts.get(s.rank) ?? 0) + 1);
  const standingRows = standings
    .map(
      (s) => {
        const rankLabel = (rankCounts.get(s.rank) ?? 0) > 1 ? `并列 ${s.rank}` : String(s.rank);
        return `| ${rankLabel} | **${participantName(s.id)}** | ${s.games} | ${s.wins} | ${s.draws} | ${s.losses} | ${formatPoints(s.points)} | ${s.scoreRate.toFixed(3)} |`;
      },
    )
    .join('\n');
  const gameRows = results
    .map((g) => {
      const winner = g.winner ? participantName(g.winner) : '和棋';
      const side = g.winnerSide ? (g.winnerSide === 'red' ? '红方' : '蓝方') : '—';
      return `| ${g.game} | R${g.round} | ${participantName(g.red)} | ${participantName(g.blue)} | ${g.seed} | ${g.plies} | ${winner}（${side}） | ${REASON_LABEL[g.reason ?? ''] ?? g.reason ?? '—'} | ${layoutName(g.redLayoutSource)} / ${layoutName(g.blueLayoutSource)} | [${g.file}](${g.file}) |`;
    })
    .join('\n');
  return `# 三 AI 循环赛${round > 1 ? ` · Round ${round}` : ''} / Three-AI Round Robin

生成时间：${generatedAt}

## 赛制

- **参赛 AI：** ${AI_ORDER.map(participantFullName).join('、')}
- **规则：** 经典规则（Classic Rules），交战亮子关闭（使用当前应用默认的「不亮子」）。
- **赛制：** 双循环（Double Round Robin），每对 AI 交手两局，分别执红、执蓝；共 **6 局**。
- **种子：** 每局固定种子；种子同时决定初始阵型与 AI 抽样的随机序列，结果可复现。
- **计分：** 胜 1 分，和 0.5 分，负 0 分；得分率 = 得分 / 对局数。
- **同分排序：** 积分 → 胜局数 → 同分选手之间直接交手得分；若仍完全相同则并列（表中按名单顺序列示）。
- **AI 布阵：** 每个 AI 的阵型为「随机构建 50% / 内置阵型库范例 50%」。名将的阵型库抽取只使用守大本营原则的范例；随机分支也使用排长/连长守大本营。参赛者不读取本机用户私库，确保其他人可复现。
- **记录格式：** \`.lzq\`（经典规则纯 AC2）；可在站内「棋谱回放 / Record replay」打开并逐步查看。\`results.json\` 含种子、手数、胜负与阵型来源；\`standings.csv\` 是成绩表的数据版。

## 总成绩表

| 排名 | AI | 对局 | 胜 | 和 | 负 | 得分 | 得分率 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
${standingRows}

> 注：若多位 AI 的积分、胜局数与直接交手得分均相同，则并列；表中按名单顺序列示。胜局数相同但直接交手不同则按直接交手破同分。

## 对局记录

| 局 | 轮次 | 红方 | 蓝方 | 种子 | 手数 | 胜者（方） | 结束方式 | 红 / 蓝阵型 | 棋谱 |
| ---: | :---: | --- | --- | ---: | ---: | --- | --- | --- | --- |
${gameRows}

## 复现

\`\`\`powershell
npm run tournament -- ${reproArgs}
\`\`\`

脚本位于 \`scripts/run-tournament.ts\`，默认输出到 \`tournament/\`；可由参数覆盖输出目录。重新运行会覆盖本目录下的棋谱与成绩文件。
`;
}

async function main(): Promise<void> {
  const startedAt = performance.now();
  const fixtures = FIXTURES.map((fixture) => ({
    ...fixture,
    seed: (fixture.seed + (ROUND - 1) * 6) >>> 0,
  }));
  const results: GameResult[] = [];
  for (const fixture of fixtures) {
    const started = performance.now();
    const seed = fixture.seed >>> 0;
    const setupRng = mulberry32(seed);
    const redLayout = aiLayout('red', fixture.red, setupRng);
    const blueLayout = aiLayout('blue', fixture.blue, setupRng);
    // Classic + app default reveal setting. This is an engine-level game, so
    // no UI/online side effects exist.
    const initial = layoutsToState(
      redLayout.layout,
      blueLayout.layout,
      'playing',
      'classic',
      false,
    );
    const aiRng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
    const redName = `${participantName(fixture.red)} ${EN_NAME[fixture.red]}`;
    const blueName = `${participantName(fixture.blue)} ${EN_NAME[fixture.blue]}`;
    const recorder = new Ac2GameRecorder(initial, { redName, blueName });
    let state = initial;
    const label = `${fixture.number}/6 ${participantName(fixture.red)} vs ${participantName(fixture.blue)}`;
    console.log(`${label} start (seed ${fixture.seed})`);
    while (state.phase === 'playing' && state.moveNo < MAX_PLIES) {
      const side = state.turn;
      const difficulty = side === 'red' ? fixture.red : fixture.blue;
      const move = chooseAIMove(state, side, difficulty, aiRng);
      if (!move || !allLegalMoves(state, side).some((m) => m.from === move.from && m.to === move.to)) {
        throw new Error(`${label}: illegal or missing move at ply ${state.moveNo + 1}`);
      }
      const outcome = applyMove(state, move);
      recorder.add(move, outcome);
      state = outcome.state;
      if (state.moveNo % 50 === 0) {
        console.log(`  ${label} ply ${state.moveNo}: alive red ${aliveCount(state, 'red')}, blue ${aliveCount(state, 'blue')}`);
      }
    }
    if (state.phase !== 'over') {
      throw new Error(`${label}: did not finish within ${MAX_PLIES} plies (phase=${state.phase})`);
    }
    const text = recorder.build();
    const replay = buildLzqReplay(text);
    if (replay.events.length !== state.moveNo || replay.ruleset !== 'classic') {
      throw new Error(`${label}: generated record failed its replay check`);
    }
    const file = `${String(fixture.number).padStart(2, '0')}-${fixture.red}-red-vs-${fixture.blue}-blue.lzq`;
    await mkdir(OUT_DIR, { recursive: true });
    await writeFile(join(OUT_DIR, file), text, 'utf8');
    const winnerSide = state.winner;
    const winner = winnerSide === 'red' ? fixture.red : winnerSide === 'blue' ? fixture.blue : null;
    const durationMs = Math.round(performance.now() - started);
    const result: GameResult = {
      game: fixture.number,
      round: fixture.round,
      red: fixture.red,
      blue: fixture.blue,
      seed: fixture.seed,
      file,
      plies: state.moveNo,
      winner,
      winnerSide,
      reason: state.reason,
      redLayoutSource: redLayout.source,
      blueLayoutSource: blueLayout.source,
      durationMs,
      redPiecesAlive: aliveCount(state, 'red'),
      bluePiecesAlive: aliveCount(state, 'blue'),
    };
    results.push(result);
    console.log(
      `  ${label} done: ${state.moveNo} plies, winner=${winner ?? 'draw'}, reason=${state.reason ?? '—'}, ${durationMs}ms, file=${file}, layouts=${redLayout.source}/${blueLayout.source}`,
    );
  }

  const standings: Standing[] = AI_ORDER.map((id) => ({
    id,
    rank: 0,
    games: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    points: 0,
    scoreRate: 0,
    headToHead: { recruit: 0, veteran: 0, master: 0 },
  }));
  const byId = new Map(standings.map((s) => [s.id, s]));
  for (const result of results) {
    const red = byId.get(result.red)!;
    const blue = byId.get(result.blue)!;
    for (const player of [red, blue]) player.games++;
    if (result.winner === null) {
      red.draws++;
      blue.draws++;
      red.points += 0.5;
      blue.points += 0.5;
      red.headToHead[result.blue] += 0.5;
      blue.headToHead[result.red] += 0.5;
    } else {
      const winner = byId.get(result.winner)!;
      const loser = byId.get(result.winner === result.red ? result.blue : result.red)!;
      winner.wins++;
      loser.losses++;
      winner.points += 1;
      winner.headToHead[loser.id] += 1;
    }
  }
  for (const standing of standings) standing.scoreRate = standing.points / standing.games;
  standings.sort(compareStanding);
  let previous: Standing | null = null;
  standings.forEach((standing, index) => {
    if (!previous) {
      standing.rank = 1;
      previous = standing;
      return;
    }
    const tied =
      standing.points === previous.points &&
      standing.wins === previous.wins &&
      standing.draws === previous.draws &&
      standing.losses === previous.losses &&
      standing.headToHead[previous.id] === previous.headToHead[standing.id];
    standing.rank = tied ? previous.rank : index + 1;
    previous = standing;
  });

  const generatedAt = new Date().toISOString();
  const totalMs = Math.round(performance.now() - startedAt);
  const payload = {
    generatedAt,
    round: ROUND,
    ruleset: 'classic',
    revealOnCombat: false,
    format: 'double-round-robin',
    participants: AI_ORDER.map((id) => ({ id, name: participantName(id), nameEn: EN_NAME[id] })),
    scoring: { win: 1, draw: 0.5, loss: 0 },
    fixtures,
    results,
    standings,
    totalDurationMs: totalMs,
  };
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(join(OUT_DIR, 'results.json'), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  await writeFile(
    join(OUT_DIR, 'standings.csv'),
    ['rank,ai,id,games,wins,draws,losses,points,scoreRate',
      ...standings.map((s) =>
        [s.rank, participantName(s.id), s.id, s.games, s.wins, s.draws, s.losses, formatPoints(s.points), s.scoreRate.toFixed(3)].join(','),
      ),
    ].join('\n') + '\n',
    'utf8',
  );
  await writeFile(join(OUT_DIR, 'README.md'), buildReadme(results, standings, generatedAt, ROUND), 'utf8');
  console.log(`\nTOURNAMENT COMPLETE in ${(totalMs / 1000).toFixed(1)}s`);
  for (const s of standings) {
    console.log(`${s.rank}. ${participantName(s.id)}: ${formatPoints(s.points)} pts (${s.wins}W ${s.draws}D ${s.losses}L)`);
  }
  console.log(`Wrote ${results.length} records + README.md + standings.csv + results.json to ${OUT_DIR}/`);
}

await main();
