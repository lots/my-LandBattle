import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { allLegalMoves, applyMove, resign } from './rules';
import { randomGameState } from './setup';
import { mulberry32 } from './rng';
import {
  LZQ_SIDECAR_FORMAT,
  LZQ_SIDECAR_SEPARATOR,
  Ac2GameRecorder,
  LzqGameRecorder,
  ac2Coord,
  ac2OutcomeCode,
  buildLzqReplay,
  encodeAc2Layout,
  splitLzqRecord,
} from './record';
import type { MoveOutcome } from './types';

describe('AC2 layout and coordinate encoding', () => {
  it('uses rows A–L and 0-based columns, matching the AC2 sample layout', () => {
    const state = randomGameState(mulberry32(20261225), 'playing', 'classic');
    expect(encodeAc2Layout(state, 'red')).toBe('fdegiiicahhggdbcejkkflhjj');
    expect(encodeAc2Layout(state, 'blue')).toBe('jlijgigjahfihbdckkdegehcf');
    expect(ac2Coord(0)).toBe('A0');
    expect(ac2Coord(3 * 5 + 2)).toBe('D2');
    expect(ac2Coord(11 * 5 + 4)).toBe('L4');
  });
});

describe('Modern record container', () => {
  it('records a real Modern Rules sequence with an AC2 core and JSON sidecar', () => {
    let state = randomGameState(mulberry32(20261225), 'playing', 'modern');
    const battleRng = mulberry32(0x5e6f7a8b);
    const recorder = new LzqGameRecorder(state, {
      red: { name: 'Test Red', difficulty: 'veteran' },
      blue: { name: 'Test Blue', difficulty: 'veteran' },
      mode: 'ai-vs-ai',
      createdAt: '2026-12-25T00:00:00.000Z',
      seeds: { setup: 20261225, battle: 0x5e6f7a8b },
    });

    let hasModernBattle = false;
    for (let ply = 0; ply < 70 && state.phase === 'playing'; ply++) {
      const legal = allLegalMoves(state, state.turn);
      const battle = legal.find((move) => state.cells[move.to] !== null);
      const move = battle ?? legal[0]!;
      const outcome = applyMove(state, move, { rng: battleRng });
      recorder.add(move, outcome);
      if (outcome.modern) hasModernBattle = true;
      state = outcome.state;
      if (hasModernBattle && ply >= 3) break;
    }

    expect(hasModernBattle).toBe(true);
    const record = recorder.build();
    const { ac2, sidecar } = splitLzqRecord(record.text);
    expect(ac2).toBe(record.ac2);
    expect(sidecar).toEqual(record.sidecar);

    const lines = ac2.split('\n');
    expect(lines[0]).toBe('(');
    expect(lines.at(-1)).toBe(')');
    expect(lines[1]).toMatch(/^;INFO\[1\.0\]PA\[Test Red\]PB\[Test Blue\]TL\[0\]SL\[160\]$/);
    expect(lines[2]).toMatch(/^;AA\[[a-l]{25}\]$/);
    expect(lines[3]).toMatch(/^;AB\[[a-l]{25}\]$/);

    const moveLines = lines.slice(4, -1);
    expect(moveLines).toHaveLength(recorder.moveCount);
    moveLines.forEach((line, index) => {
      const side = sidecar.events[index]!.side;
      expect(line).toMatch(
        new RegExp(`^;M${side === 'red' ? 'A' : 'B'}\\[[A-L][0-4][A-L][0-4]\\]R${side === 'red' ? 'A' : 'B'}\\[[0-3]\\]F${side === 'red' ? 'B' : 'A'}\\[(?:00|[A-L][0-4])\\]$`),
      );
    });

    expect(sidecar.format).toBe(LZQ_SIDECAR_FORMAT);
    expect(sidecar.ruleset).toBe('modern');
    expect(sidecar.authoritative).toBe(true);
    expect(sidecar.events).toHaveLength(recorder.moveCount);
    expect(sidecar.events.some((event) => event.modern !== null)).toBe(true);
    for (const event of sidecar.events) {
      expect(event.from).toMatch(/^[A-L][0-4]$/);
      expect(event.pieceId).toMatch(/^(red|blue)-\d+$/);
    }
    expect(record.text).toContain(`\n${LZQ_SIDECAR_SEPARATOR}\n`);
    expect(JSON.parse(record.text.split(LZQ_SIDECAR_SEPARATOR)[1]!)).toEqual(sidecar);

    const replay = buildLzqReplay(record.text);
    expect(replay.states).toHaveLength(recorder.moveCount + 1);
    expect(replay.states.at(-1)).toEqual(state);
  });

  it('does not let brackets or newlines in names break the AC2 framing', () => {
    const state = randomGameState(mulberry32(20261225), 'playing', 'modern');
    const recorder = new LzqGameRecorder(state, {
      red: { name: 'Red [A]\nTeam' },
      blue: { name: 'Blue' },
      mode: 'local',
      createdAt: '2026-12-25T00:00:00.000Z',
    });
    const { ac2 } = splitLzqRecord(recorder.toText());
    expect(ac2).toContain(';INFO[1.0]PA[Red (A) Team]PB[Blue]');
  });

  it('round-trips revealOnCombat and hidden Modern casualties', () => {
    let state = randomGameState(mulberry32(20261225), 'playing', 'modern', false);
    const battleRng = mulberry32(0x1234abcd);
    const recorder = new LzqGameRecorder(state, {
      red: { name: 'Hidden Red' },
      blue: { name: 'Hidden Blue' },
      mode: 'ai-vs-ai',
      createdAt: '2026-12-26T00:00:00.000Z',
    });
    for (let ply = 0; ply < 140 && state.phase === 'playing'; ply++) {
      const legal = allLegalMoves(state, state.turn);
      const move = legal.find((candidate) => state.cells[candidate.to] !== null) ?? legal[0]!;
      const outcome = applyMove(state, move, { rng: battleRng });
      recorder.add(move, outcome);
      state = outcome.state;
      if (state.dead.length > 0) break;
    }
    const record = recorder.build();
    expect(record.sidecar.revealOnCombat).toBe(false);
    expect(state.dead.length).toBeGreaterThan(0);
    expect(state.dead.some((piece) => !piece.revealed)).toBe(true);
    expect(state.dead.some((piece) => piece.revealed)).toBe(false);
    const replay = buildLzqReplay(record.text);
    expect(replay.states[0]!.revealOnCombat).toBe(false);
    expect(replay.states.at(-1)).toEqual(state);
  });
});

describe('AC2 projection of Modern outcomes', () => {
  const withModern = (result: MoveOutcome['result'], attackerDied: boolean, defenderDied: boolean): MoveOutcome =>
    ({ result, modern: { attackerDied, defenderDied } }) as MoveOutcome;

  it('keeps full Modern outcomes in JSON while projecting only board removals into RA/RB', () => {
    expect(ac2OutcomeCode(withModern('attackerWins', false, true))).toBe(1);
    expect(ac2OutcomeCode(withModern('attackerWins', true, false))).toBe(0);
    expect(ac2OutcomeCode(withModern('tie', true, true))).toBe(2);
    expect(ac2OutcomeCode(withModern('attackerWins', false, false))).toBe(3);
    expect(ac2OutcomeCode({ result: 'defenderWins' } as MoveOutcome)).toBe(0);
    expect(ac2OutcomeCode({ result: 'flagCaptured' } as MoveOutcome)).toBe(1);
    expect(ac2OutcomeCode({ result: 'quiet' } as MoveOutcome)).toBe(3);
  });
});

describe('container framing validation', () => {
  it('rejects a record without the sidecar separator', () => {
    expect(() => splitLzqRecord('(;INFO[1.0]PA[A]PB[B])\n{}')).toThrow(/separator/);
  });

  it('replays the checked-in AI-vs-AI Modern game to its recorded result', () => {
    const file = fileURLToPath(new URL('../../records/ai-vs-ai-modern.lzq', import.meta.url));
    const replay = buildLzqReplay(readFileSync(file, 'utf8'));
    expect(replay.format).toBe('lzq-modern');
    expect(replay.ruleset).toBe('modern');
    expect(replay.sidecar).not.toBeNull();
    expect(replay.states).toHaveLength(replay.result.plies + 1);
    expect(replay.states.at(-1)?.phase).toBe('over');
    expect(replay.states.at(-1)?.winner).toBe(replay.result.winner);
    expect(replay.states.at(-1)?.reason).toBe(replay.result.reason);
    expect(replay.events).toHaveLength(replay.result.plies);
  });

  it('replays the checked-in Classic AI-vs-AI game from pure AC2', () => {
    const file = fileURLToPath(new URL('../../records/ai-vs-ai-classic.lzq', import.meta.url));
    const replay = buildLzqReplay(readFileSync(file, 'utf8'));
    expect(replay.format).toBe('ac2-classic');
    expect(replay.ruleset).toBe('classic');
    expect(replay.sidecar).toBeNull();
    expect(replay.states).toHaveLength(76);
    expect(replay.result).toMatchObject({ status: 'over', winner: 'red', reason: 'flag', plies: 75 });
    expect(replay.states.at(-1)?.winner).toBe('red');
    expect(replay.players).toEqual({
      red: { name: 'Recruit AI Red' },
      blue: { name: 'Recruit AI Blue' },
    });
  });

  it('replays the two additional AI-vs-AI sample records', () => {
    const classic = buildLzqReplay(
      readFileSync(fileURLToPath(new URL('../../records/ai-vs-ai-classic-2.lzq', import.meta.url)), 'utf8'),
    );
    expect(classic.format).toBe('ac2-classic');
    expect(classic.states).toHaveLength(104);
    expect(classic.result).toMatchObject({ status: 'over', winner: 'red', reason: 'flag', plies: 103 });

    const modern = buildLzqReplay(
      readFileSync(fileURLToPath(new URL('../../records/ai-vs-ai-modern-2.lzq', import.meta.url)), 'utf8'),
    );
    expect(modern.format).toBe('lzq-modern');
    expect(modern.sidecar).not.toBeNull();
    expect(modern.states).toHaveLength(89);
    expect(modern.events).toHaveLength(88);
    expect(modern.result).toMatchObject({ status: 'over', winner: 'blue', reason: 'flag', plies: 88 });
  });
});

describe('Classic pure AC2 record', () => {
  it('records and replays a Classic game without a sidecar', () => {
    let state = randomGameState(mulberry32(20261225), 'playing', 'classic');
    const recorder = new Ac2GameRecorder(state, { redName: 'Classic Red', blueName: 'Classic Blue' });
    for (let ply = 0; ply < 16 && state.phase === 'playing'; ply++) {
      const legal = allLegalMoves(state, state.turn);
      const battle = legal.find((move) => state.cells[move.to] !== null);
      const move = battle ?? legal[0]!;
      const outcome = applyMove(state, move);
      recorder.add(move, outcome);
      state = outcome.state;
    }
    const text = recorder.build();
    expect(text).not.toContain(LZQ_SIDECAR_SEPARATOR);
    const replay = buildLzqReplay(text);
    expect(replay.format).toBe('ac2-classic');
    expect(replay.ruleset).toBe('classic');
    expect(replay.sidecar).toBeNull();
    expect(replay.players).toEqual({ red: { name: 'Classic Red' }, blue: { name: 'Classic Blue' } });
    expect(replay.states).toHaveLength(recorder.moveCount + 1);
    expect(replay.events).toHaveLength(recorder.moveCount);
    expect(replay.states.at(-1)).toEqual(state);
  });
});

describe('quiet-move limit records', () => {
  it('round-trips a Modern passivity loss with the configured limit', () => {
    const initial = randomGameState(mulberry32(20261225), 'playing', 'modern', true, 'mine', 1);
    const recorder = new LzqGameRecorder(initial, {
      red: { name: 'Quiet Red' },
      blue: { name: 'Patient Blue' },
      mode: 'ai-vs-ai',
      createdAt: '2026-12-27T00:00:00.000Z',
    });
    const quiet = allLegalMoves(initial, 'red').find((move) => initial.cells[move.to] === null)!;
    expect(quiet).toBeDefined();
    const outcome = applyMove(initial, quiet, { rng: mulberry32(1) });
    expect(outcome.result).toBe('quiet');
    expect(outcome.state).toMatchObject({ phase: 'over', winner: 'blue', reason: 'passivity' });
    recorder.add(quiet, outcome);

    const record = recorder.build();
    expect(record.sidecar.quietMoveLimit).toBe(1);
    expect(record.ac2).toContain(';LZQ-QUIET[1]');
    const replay = buildLzqReplay(record.text);
    expect(replay.states[0]!.quietMoveLimit).toBe(1);
    expect(replay.result).toMatchObject({ status: 'over', winner: 'blue', reason: 'passivity', plies: 1 });
    expect(replay.states.at(-1)).toEqual(outcome.state);
  });

  it('round-trips a Classic passivity loss using the AC2 extension tag', () => {
    const initial = randomGameState(mulberry32(20261225), 'playing', 'classic', true, 'mine', 1);
    const recorder = new Ac2GameRecorder(initial, { redName: 'Quiet Red', blueName: 'Patient Blue' });
    const quiet = allLegalMoves(initial, 'red').find((move) => initial.cells[move.to] === null)!;
    expect(quiet).toBeDefined();
    const outcome = applyMove(initial, quiet);
    expect(outcome.result).toBe('quiet');
    expect(outcome.state).toMatchObject({ phase: 'over', winner: 'blue', reason: 'passivity' });
    recorder.add(quiet, outcome);

    const text = recorder.build();
    expect(text).toContain(';LZQ-QUIET[1]');
    expect(text).not.toContain(LZQ_SIDECAR_SEPARATOR);
    const replay = buildLzqReplay(text);
    expect(replay.states[0]!.quietMoveLimit).toBe(1);
    expect(replay.result).toMatchObject({ status: 'over', winner: 'blue', reason: 'passivity', plies: 1 });
    expect(replay.states.at(-1)).toEqual(outcome.state);
  });
});

describe('resignation records', () => {
  it('finalizes and replays a Modern record ended by resignation', () => {
    const initial = randomGameState(mulberry32(20261225), 'playing', 'modern');
    const recorder = new LzqGameRecorder(initial, {
      red: { name: 'Resign Red' },
      blue: { name: 'Resign Blue' },
      mode: 'ai',
      createdAt: '2026-12-25T00:00:00.000Z',
    });
    recorder.finish(resign(initial, 'blue'));
    const record = recorder.build();
    expect(record.sidecar.result).toMatchObject({ winner: 'red', reason: 'resign', plies: 0 });
    const replay = buildLzqReplay(record.text);
    expect(replay.result).toMatchObject({ status: 'over', winner: 'red', reason: 'resign', plies: 0 });
    expect(replay.states.at(-1)).toMatchObject({ phase: 'over', winner: 'red', reason: 'resign' });
    expect(replay.states).toHaveLength(2);
  });

  it('finalizes and replays a Classic AC2 record ended by resignation', () => {
    const initial = randomGameState(mulberry32(20261225), 'playing', 'classic');
    const recorder = new Ac2GameRecorder(initial, { redName: 'Resign Red', blueName: 'Resign Blue' });
    recorder.finish(resign(initial, 'red'));
    const text = recorder.build();
    expect(text).toContain(';LZQ-RESIGN[B]');
    const replay = buildLzqReplay(text);
    expect(replay.result).toMatchObject({ status: 'over', winner: 'blue', reason: 'resign', plies: 0 });
    expect(replay.states.at(-1)).toMatchObject({ phase: 'over', winner: 'blue', reason: 'resign' });
    expect(replay.states).toHaveLength(2);
  });
});
