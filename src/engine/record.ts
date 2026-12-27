/**
 * LZQ-1 game record.
 *
 * Classic Rules use a pure AC2 record. Modern Rules use an AC2 core followed
 * by a JSON sidecar carrying the authoritative health/roll/retreat/heal data.
 *
 * The AC2 block is syntactically the standard two-player Army Chess record
 * (rows A–L, columns 0–4, piece codes a–l). It is independently parseable.
 * For Modern Rules, AC2's RA/RB fields are an explicit board-occupancy
 * projection; the JSON sidecar is authoritative for health, rolls, retreats
 * and camp healing.
 *
 * File layout:
 *   (
 *   ;INFO[1.0]PA[...]PB[...]TL[...]SL[...]
 *   ;AA[...25 layout codes...]
 *   ;AB[...25 layout codes...]
 *   ;MA[G0H0]RA[3]FB[00]
 *   ...
 *   ;LZQ-RESIGN[A]            (optional Classic extension: resign winner A=red/B=blue)
 *   ;LZQ-QUIET[20]            (optional extension: per-side quiet-move limit for this game)
 *   ;EA[1]EB[0]
 *   )
 *   --- LZQ-MODERN-SIDECAR v1 ---
 *   { ... }
 */
import { CAMPS, CELL_COUNT, colOf, rowOf } from './board';
import { countAlive, forEachBoardPiece } from './occupancy';
import { applyMove, getLegalMoves, resign } from './rules';
import { layoutsToState } from './setup';
import type {
  CampHealReport,
  GameState,
  Kind,
  ModernBattleReport,
  Move,
  MoveOutcome,
  MoveResult,
  Ruleset,
  Side,
  SideLayout,
  WinReason,
} from './types';

export const LZQ_SIDECAR_SEPARATOR = '--- LZQ-MODERN-SIDECAR v1 ---';
export const LZQ_SIDECAR_FORMAT = 'lzq-modern-sidecar/1';

const KIND_CODE: Record<Kind, string> = {
  commander: 'a',
  army: 'b',
  division: 'c',
  brigade: 'd',
  regiment: 'e',
  battalion: 'f',
  company: 'g',
  platoon: 'h',
  engineer: 'i',
  mine: 'j',
  bomb: 'k',
  flag: 'l',
};

const CODE_KIND: Record<string, Kind> = Object.fromEntries(
  Object.entries(KIND_CODE).map(([kind, code]) => [code, kind as Kind]),
);

export interface LzqPlayer {
  name: string;
  difficulty?: string;
}

export interface LzqRecordMeta {
  red: LzqPlayer;
  blue: LzqPlayer;
  mode: string;
  createdAt?: string;
  timeLimitSeconds?: number;
  slowMoveLimit?: number;
  seeds?: Record<string, number | string>;
}

export interface LzqRecordedEvent {
  ply: number;
  side: Side;
  from: string;
  to: string;
  pieceId: string;
  attacker: { kind: Kind; healthBefore: number | null };
  defender: { pieceId: string; kind: Kind; healthBefore: number | null } | null;
  result: MoveResult;
  ac2Outcome: 0 | 1 | 2 | 3;
  commandersLost: Side[];
  revealed: { pieceId: string; side: Side; kind: Kind }[];
  modern: ModernBattleReport | null;
  healed: CampHealReport[] | null;
}

export interface LzqSidecar {
  format: typeof LZQ_SIDECAR_FORMAT;
  ruleset: 'modern';
  /**
   * Combat reveal option in effect for this game. Old sidecars omitted it when
   * reveal was always on, so a missing value means true on replay.
   */
  revealOnCombat?: boolean;
  /**
   * Per-side consecutive no-combat move limit for this game. Old sidecars
 * omitted it (they used the legacy 100-quiet-ply draw); replay without it
   * therefore leaves `quietMoveLimit` undefined.
   */
  quietMoveLimit?: number;
  mode: string;
  authoritative: true;
  createdAt: string;
  players: { red: LzqPlayer; blue: LzqPlayer };
  ac2Projection: {
    resultCodes: Record<'0' | '1' | '2' | '3', string>;
    note: string;
  };
  status: GameState['phase'];
  result: { winner: Side | null; reason: WinReason | null; plies: number };
  alive: { red: number; blue: number };
  seeds?: Record<string, number | string>;
  events: LzqRecordedEvent[];
}

export interface LzqRecord {
  ac2: string;
  sidecar: LzqSidecar;
  text: string;
}

export interface LzqReplay {
  format: 'lzq-modern' | 'ac2-classic';
  ruleset: Ruleset;
  mode: string;
  ac2: string;
  sidecar: LzqSidecar | null;
  /** frames[i] is the position after i plies; frames[0] is the initial position. */
  states: GameState[];
  events: LzqRecordedEvent[];
  players: { red: LzqPlayer; blue: LzqPlayer };
  result: {
    status: GameState['phase'];
    winner: Side | null;
    reason: WinReason | null;
    plies: number;
    alive: { red: number; blue: number };
  };
}

/** Official AC2 coordinate: row A–L top-to-bottom, column 0–4 left-to-right. */
export function ac2Coord(cell: number): string {
  return `${String.fromCharCode(65 + rowOf(cell))}${colOf(cell)}`;
}

function ac2Text(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/\[/g, '(').replace(/\]/g, ')').trim();
}

/** Serialize one side's 25 deployable cells in AC2 AA/AB board order. */
export function encodeAc2Layout(state: GameState, side: Side): string {
  const kinds = new Map<number, Kind>();
  forEachBoardPiece(state, (piece, cell) => {
    if (piece.side === side) kinds.set(cell, piece.kind);
  });
  const [firstRow, lastRow] = side === 'blue' ? [0, 5] : [6, 11];
  let layout = '';
  for (let row = firstRow; row <= lastRow; row++) {
    for (let col = 0; col < 5; col++) {
      const cell = row * 5 + col;
      if (CAMPS.has(cell)) continue;
      const kind = kinds.get(cell);
      if (!kind) throw new Error(`missing ${side} piece at deployable cell ${ac2Coord(cell)}`);
      layout += KIND_CODE[kind];
    }
  }
  return layout;
}

function occupancyCode(attackerDied: boolean, defenderDied: boolean): 0 | 1 | 2 | 3 {
  if (attackerDied && defenderDied) return 2;
  if (attackerDied) return 0;
  if (defenderDied) return 1;
  return 3;
}

/**
 * Map a move outcome to AC2's RA/RB codes.
 * Modern battles use deaths only; damage, ties with both survivors and retreats
 * are all projected to 3. The JSON event keeps the full truth.
 */
export function ac2OutcomeCode(outcome: MoveOutcome): 0 | 1 | 2 | 3 {
  if (outcome.result === 'quiet') return 3;
  if (outcome.result === 'bothDie') return 2;
  if (outcome.modern) {
    return occupancyCode(outcome.modern.attackerDied, outcome.modern.defenderDied);
  }
  if (outcome.result === 'attackerWins' || outcome.result === 'flagCaptured') return 1;
  if (outcome.result === 'defenderWins') return 0;
  return 3;
}

/** Pure helper shared by the Modern recorder and Classic AC2 replay. */
export function recordedEventFromOutcome(move: Move, outcome: MoveOutcome): LzqRecordedEvent {
  const defender = outcome.defender;
  return {
    ply: outcome.state.moveNo,
    side: outcome.attacker.side,
    from: ac2Coord(move.from),
    to: ac2Coord(move.to),
    pieceId: outcome.attacker.id,
    attacker: { kind: outcome.attacker.kind, healthBefore: outcome.attacker.health ?? null },
    defender: defender
      ? {
          pieceId: defender.id,
          kind: defender.kind,
          healthBefore: defender.health ?? null,
        }
      : null,
    result: outcome.result,
    ac2Outcome: ac2OutcomeCode(outcome),
    commandersLost: outcome.commandersLost.slice(),
    revealed: outcome.revealed.map((piece) => ({
      pieceId: piece.id,
      side: piece.side,
      kind: piece.kind,
    })),
    modern: outcome.modern ? { ...outcome.modern } : null,
    healed: outcome.healed ? outcome.healed.map((heal) => ({ ...heal })) : null,
  };
}

/**
 * Accumulates a Modern Rules game as it is played.
 * Feed every `applyMove()` result in order through `add()`.
 */
export class LzqGameRecorder {
  private readonly redLayout: string;
  private readonly blueLayout: string;
  private last: GameState;
  private readonly events: LzqRecordedEvent[] = [];
  private readonly moveLines: string[] = [];
  private readonly flagPos: Record<Side, string> = { red: '00', blue: '00' };

  constructor(initialState: GameState, private readonly meta: LzqRecordMeta) {
    if (initialState.phase === 'over' || initialState.moveNo !== 0) {
      throw new Error('LzqGameRecorder requires the initial pre-move state');
    }
    this.last = initialState;
    this.redLayout = encodeAc2Layout(initialState, 'red');
    this.blueLayout = encodeAc2Layout(initialState, 'blue');
    this.refreshRevealedFlags(initialState);
  }

  get moveCount(): number {
    return this.events.length;
  }

  add(move: Move, outcome: MoveOutcome): void {
    const side = outcome.attacker.side;
    const ply = outcome.state.moveNo;
    if (ply !== this.last.moveNo + 1) {
      throw new Error(`expected ply ${this.last.moveNo + 1}, got ${ply}`);
    }
    if (this.last.phase !== 'playing' || this.last.turn !== side) {
      throw new Error(`move ${ply} does not belong to the recorded turn`);
    }
    if (move.from !== outcome.state.lastMove?.from || move.to !== outcome.state.lastMove?.to) {
      throw new Error(`move ${ply} does not match outcome.lastMove`);
    }
    const ac2Outcome = ac2OutcomeCode(outcome);
    const moverFlag = side === 'red' ? 'FB' : 'FA';
    if (outcome.result === 'flagCaptured' && outcome.defender?.kind === 'flag') {
      this.flagPos[outcome.defender.side] = ac2Coord(move.to);
    }
    this.refreshRevealedFlags(outcome.state);
    const flagValue = side === 'red' ? this.flagPos.blue : this.flagPos.red;
    const moveTag = side === 'red' ? 'MA' : 'MB';
    const resultTag = side === 'red' ? 'RA' : 'RB';
    this.moveLines.push(
      `;${moveTag}[${ac2Coord(move.from)}${ac2Coord(move.to)}]${resultTag}[${ac2Outcome}]${moverFlag}[${flagValue}]`,
    );
    this.events.push(recordedEventFromOutcome(move, outcome));
    this.last = outcome.state;
  }

  /** Build both the AC2 slice and the Modern sidecar for the current position. */
  build(): LzqRecord {
    const finalState = this.last;
    const sidecar: LzqSidecar = {
      format: LZQ_SIDECAR_FORMAT,
      ruleset: 'modern',
      revealOnCombat: finalState.revealOnCombat !== false,
      ...(finalState.quietMoveLimit !== undefined
        ? { quietMoveLimit: finalState.quietMoveLimit }
        : {}),
      mode: this.meta.mode,
      authoritative: true,
      createdAt: this.meta.createdAt ?? new Date().toISOString(),
      players: {
        red: { ...this.meta.red },
        blue: { ...this.meta.blue },
      },
      ac2Projection: {
        resultCodes: {
          '0': 'mover removed from board',
          '1': 'defender removed, mover survives',
          '2': 'both removed',
          '3': 'neither removed (quiet, damage-only, tie without death, or retreat)',
        },
        note: 'RA/RB are an occupancy-only AC2 projection. The following JSON events are authoritative for Modern Rules.',
      },
      status: finalState.phase,
      result: {
        winner: finalState.winner,
        reason: finalState.reason,
        plies: finalState.moveNo,
      },
      alive: {
        red: countAlive(finalState, 'red'),
        blue: countAlive(finalState, 'blue'),
      },
      ...(this.meta.seeds ? { seeds: { ...this.meta.seeds } } : {}),
      events: this.events.map((event) => ({
        ...event,
        commandersLost: event.commandersLost.slice(),
        revealed: event.revealed.map((piece) => ({ ...piece })),
        modern: event.modern ? { ...event.modern } : null,
        healed: event.healed ? event.healed.map((heal) => ({ ...heal })) : null,
      })),
    };
    const ac2Lines = [
      '(',
      `;INFO[1.0]PA[${ac2Text(this.meta.red.name)}]PB[${ac2Text(this.meta.blue.name)}]TL[${
        this.meta.timeLimitSeconds ?? 0
      }]SL[${this.meta.slowMoveLimit ?? 160}]`,
      `;AA[${this.redLayout}]`,
      `;AB[${this.blueLayout}]`,
      ...this.moveLines,
    ];
    if (finalState.quietMoveLimit !== undefined) {
      // LZQ extension ignored by standard AC2 consumers; newer LZQ replays
      // read it so the per-side passivity limit is reproduced faithfully.
      ac2Lines.push(`;LZQ-QUIET[${finalState.quietMoveLimit}]`);
    }
    if (finalState.phase === 'over' && finalState.winner) {
      const redWon = finalState.winner === 'red';
      ac2Lines.push(`;EA[${redWon ? 1 : 0}]EB[${redWon ? 0 : 1}]`);
    }
    ac2Lines.push(')');
    const ac2 = ac2Lines.join('\n');
    const text = `${ac2}\n${LZQ_SIDECAR_SEPARATOR}\n${JSON.stringify(sidecar, null, 2)}\n`;
    return { ac2, sidecar, text };
  }

  toText(): string {
    return this.build().text;
  }

  /**
   * Finalize a game that ended without another move (for example, resignation)
   * so `build()` records the final status/winner/result. The move number must
   * match the last recorded ply.
   */
  finish(finalState: GameState): void {
    if (finalState.moveNo !== this.last.moveNo) {
      throw new Error('final state does not match the last recorded move number');
    }
    this.last = finalState;
  }

  private refreshRevealedFlags(state: GameState): void {
    forEachBoardPiece(state, (piece, cell) => {
      if (piece.kind === 'flag' && piece.revealed) {
        this.flagPos[piece.side] = ac2Coord(cell);
      }
    });
  }
}

export interface Ac2RecordMeta {
  redName: string;
  blueName: string;
  timeLimitSeconds?: number;
  slowMoveLimit?: number;
}

/** Builds a pure AC2 text record for a Classic Rules game. */
export class Ac2GameRecorder {
  private readonly redLayout: string;
  private readonly blueLayout: string;
  private last: GameState;
  private readonly moveLines: string[] = [];
  private readonly flagPos: Record<Side, string> = { red: '00', blue: '00' };

  constructor(initialState: GameState, private readonly meta: Ac2RecordMeta) {
    if (initialState.ruleset !== 'classic') {
      throw new Error('Ac2GameRecorder requires Classic Rules');
    }
    if (initialState.phase === 'over' || initialState.moveNo !== 0) {
      throw new Error('Ac2GameRecorder requires the initial pre-move state');
    }
    this.last = initialState;
    this.redLayout = encodeAc2Layout(initialState, 'red');
    this.blueLayout = encodeAc2Layout(initialState, 'blue');
    this.refreshRevealedFlags(initialState);
  }

  get moveCount(): number {
    return this.moveLines.length;
  }

  add(move: Move, outcome: MoveOutcome): void {
    const side = outcome.attacker.side;
    const ply = outcome.state.moveNo;
    if (outcome.state.ruleset !== 'classic') {
      throw new Error('Ac2GameRecorder only accepts Classic Rules outcomes');
    }
    if (ply !== this.last.moveNo + 1) {
      throw new Error(`expected ply ${this.last.moveNo + 1}, got ${ply}`);
    }
    if (this.last.phase !== 'playing' || this.last.turn !== side) {
      throw new Error(`move ${ply} does not belong to the recorded turn`);
    }
    if (move.from !== outcome.state.lastMove?.from || move.to !== outcome.state.lastMove?.to) {
      throw new Error(`move ${ply} does not match outcome.lastMove`);
    }
    const ac2Outcome = ac2OutcomeCode(outcome);
    const moverFlag = side === 'red' ? 'FB' : 'FA';
    if (outcome.result === 'flagCaptured' && outcome.defender?.kind === 'flag') {
      this.flagPos[outcome.defender.side] = ac2Coord(move.to);
    }
    this.refreshRevealedFlags(outcome.state);
    const flagValue = side === 'red' ? this.flagPos.blue : this.flagPos.red;
    const moveTag = side === 'red' ? 'MA' : 'MB';
    const resultTag = side === 'red' ? 'RA' : 'RB';
    this.moveLines.push(
      `;${moveTag}[${ac2Coord(move.from)}${ac2Coord(move.to)}]${resultTag}[${ac2Outcome}]${moverFlag}[${flagValue}]`,
    );
    this.last = outcome.state;
  }

  build(): string {
    const finalState = this.last;
    const lines = [
      '(',
      `;INFO[1.0]PA[${ac2Text(this.meta.redName)}]PB[${ac2Text(this.meta.blueName)}]TL[${
        this.meta.timeLimitSeconds ?? 0
      }]SL[${this.meta.slowMoveLimit ?? 160}]`,
      `;AA[${this.redLayout}]`,
      `;AB[${this.blueLayout}]`,
      ...this.moveLines,
    ];
    if (finalState.quietMoveLimit !== undefined) {
      // LZQ extension ignored by standard AC2 consumers; newer LZQ replays
      // read it so the per-side passivity limit is reproduced faithfully.
      lines.push(`;LZQ-QUIET[${finalState.quietMoveLimit}]`);
    }
    if (finalState.phase === 'over' && finalState.winner) {
      if (finalState.reason === 'resign') {
        // AC2 has no native resignation outcome; this comment-tag extension is
        // ignored by standard AC2 consumers and replayed by LZQ.
        lines.push(`;LZQ-RESIGN[${finalState.winner === 'red' ? 'A' : 'B'}]`);
      }
      const redWon = finalState.winner === 'red';
      lines.push(`;EA[${redWon ? 1 : 0}]EB[${redWon ? 0 : 1}]`);
    }
    lines.push(')');
    return `${lines.join('\n')}\n`;
  }

  toText(): string {
    return this.build();
  }

  /** Finalize a Classic game that ended without a move (for example, resignation). */
  finish(finalState: GameState): void {
    if (finalState.moveNo !== this.last.moveNo) {
      throw new Error('final state does not match the last recorded move number');
    }
    this.last = finalState;
  }

  private refreshRevealedFlags(state: GameState): void {
    forEachBoardPiece(state, (piece, cell) => {
      if (piece.kind === 'flag' && piece.revealed) {
        this.flagPos[piece.side] = ac2Coord(cell);
      }
    });
  }
}

/** Split an LZQ file into its AC2 slice and optional Modern sidecar. */
function splitAc2AndSidecar(text: string): { ac2: string; sidecar: LzqSidecar | null } {
  if (!text.startsWith('(')) throw new Error('LZQ record must start with the AC2 "("');
  let inBracket = false;
  let closeAt = -1;
  for (let i = 1; i < text.length; i++) {
    const ch = text[i];
    if (ch === '[') inBracket = true;
    else if (ch === ']') inBracket = false;
    else if (ch === ')' && !inBracket) {
      closeAt = i;
      break;
    }
  }
  if (closeAt < 0) throw new Error('AC2 core has no closing parenthesis');
  const ac2 = text.slice(0, closeAt + 1);
  const rest = text.slice(closeAt + 1).trimStart();
  if (!rest) return { ac2, sidecar: null };
  if (!rest.startsWith(LZQ_SIDECAR_SEPARATOR)) {
    throw new Error('missing LZQ sidecar separator');
  }
  const json = rest.slice(LZQ_SIDECAR_SEPARATOR.length).trim();
  const sidecar = JSON.parse(json) as LzqSidecar;
  if (
    sidecar.format !== LZQ_SIDECAR_FORMAT ||
    sidecar.ruleset !== 'modern' ||
    (sidecar.revealOnCombat !== undefined && typeof sidecar.revealOnCombat !== 'boolean') ||
    (sidecar.quietMoveLimit !== undefined &&
      (!Number.isInteger(sidecar.quietMoveLimit) || sidecar.quietMoveLimit <= 0)) ||
    sidecar.authoritative !== true ||
    !Array.isArray(sidecar.events)
  ) {
    throw new Error('unsupported or invalid LZQ Modern sidecar');
  }
  return { ac2, sidecar };
}

/**
 * Split an LZQ Modern container into its independently parseable AC2 slice and
 * sidecar. This validates the container framing only; pass `ac2` to an AC2 parser.
 */
export function splitLzqRecord(text: string): { ac2: string; sidecar: LzqSidecar } {
  const parsed = splitAc2AndSidecar(text);
  if (!parsed.sidecar) throw new Error('missing LZQ sidecar separator');
  return { ac2: parsed.ac2, sidecar: parsed.sidecar };
}

/** Inverse of `ac2Coord`. */
export function parseAc2Coord(value: string): number {
  const match = /^([A-L])([0-4])$/.exec(value);
  if (!match) throw new Error(`invalid AC2 coordinate: ${value}`);
  const row = match[1]!.charCodeAt(0) - 65;
  const col = Number(match[2]);
  return row * 5 + col;
}

function decodeAc2Layout(ac2: string, tag: 'AA' | 'AB'): SideLayout {
  const match = new RegExp(`^;${tag}\\[([a-l]{25})\\]$`, 'm').exec(ac2);
  if (!match) throw new Error(`missing or invalid AC2 layout ${tag}`);
  const seq = match[1]!;
  const layout = new Array<Kind | null>(CELL_COUNT).fill(null);
  const side: Side = tag === 'AA' ? 'red' : 'blue';
  const [firstRow, lastRow] = side === 'blue' ? [0, 5] : [6, 11];
  let index = 0;
  for (let row = firstRow; row <= lastRow; row++) {
    for (let col = 0; col < 5; col++) {
      const cell = row * 5 + col;
      if (CAMPS.has(cell)) continue;
      const kind = CODE_KIND[seq[index++]!];
      if (!kind) throw new Error(`unknown piece code in ${tag}`);
      layout[cell] = kind;
    }
  }
  if (index !== 25) throw new Error(`layout ${tag} does not contain 25 pieces`);
  return layout;
}

const MODERN_KEYS: readonly (keyof ModernBattleReport)[] = [
  'attackerRoll',
  'defenderRoll',
  'damageRoll',
  'attackerBattlePower',
  'defenderBattlePower',
  'attackerHealthBefore',
  'defenderHealthBefore',
  'attackerDamage',
  'defenderDamage',
  'attackerHealthAfter',
  'defenderHealthAfter',
  'winner',
  'attackerDied',
  'defenderDied',
  'defenderRetreatedTo',
  'attackerAdvanced',
];

function sameBattleValue(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9;
  return a === b;
}

function parseAc2InfoName(ac2: string, tag: 'PA' | 'PB'): string | null {
  const info = ac2.split('\n').find((line) => line.startsWith(';INFO['));
  if (!info) return null;
  return new RegExp(`${tag}\\[([^\\]]*)\\]`).exec(info)?.[1] ?? null;
}

interface Ac2MoveLine {
  side: Side;
  from: string;
  to: string;
  ac2Outcome: 0 | 1 | 2 | 3;
}

function parseAc2MoveLines(ac2: string): Ac2MoveLine[] {
  const result: Ac2MoveLine[] = [];
  for (const raw of ac2.split('\n')) {
    const line = raw.trim();
    if (!line.startsWith(';M')) continue;
    const match = /^;M([AB])\[([A-L][0-4])([A-L][0-4])\]R([AB])\[([0-3])\]F([AB])\[(00|[A-L][0-4])\]$/.exec(line);
    if (!match) throw new Error(`invalid AC2 move line: ${line}`);
    const [, moveTag, from, to, resultTag, code, flagTag] = match;
    const side: Side = moveTag === 'A' ? 'red' : 'blue';
    if (resultTag !== (side === 'red' ? 'A' : 'B')) {
      throw new Error(`AC2 move/result tag mismatch in: ${line}`);
    }
    if (flagTag !== (side === 'red' ? 'B' : 'A')) {
      throw new Error(`AC2 move/flag tag mismatch in: ${line}`);
    }
    result.push({ side, from: from!, to: to!, ac2Outcome: Number(code) as 0 | 1 | 2 | 3 });
  }
  return result;
}

function replayModern(ac2: string, sidecar: LzqSidecar): LzqReplay {
  const initial = layoutsToState(
    decodeAc2Layout(ac2, 'AA'),
    decodeAc2Layout(ac2, 'AB'),
    'playing',
    'modern',
    // Legacy sidecars had no option field and were recorded with reveal on.
    sidecar.revealOnCombat !== false,
    // Legacy sidecars also had no quiet limit: keep the 100-ply draw rule for
    // them. New sidecars carry the limit so passivity endings replay exactly.
    sidecar.quietMoveLimit,
  );
  const states: GameState[] = [initial];
  let state = initial;
  for (const event of sidecar.events) {
    const expectedPly = state.moveNo + 1;
    if (event.ply !== expectedPly) {
      throw new Error(`record event ${event.ply} is out of order (expected ${expectedPly})`);
    }
    if (state.phase !== 'playing' || state.turn !== event.side) {
      throw new Error(`record event ${event.ply} does not match the position's turn`);
    }
    const from = parseAc2Coord(event.from);
    const to = parseAc2Coord(event.to);
    const move = getLegalMoves(state, from, event.pieceId).find((candidate) => candidate.to === to);
    if (!move) throw new Error(`record event ${event.ply} (${event.from}-${event.to}) is not legal`);
    const rolls = event.modern
      ? [event.modern.attackerRoll, event.modern.defenderRoll, event.modern.damageRoll]
      : [];
    let rollIndex = 0;
    const outcome = applyMove(state, move, {
      rng: () => {
        const roll = rolls[rollIndex++];
        return roll === undefined ? 0 : 1 - roll;
      },
    });
    if (outcome.result !== event.result) {
      throw new Error(`record event ${event.ply} outcome mismatch: ${outcome.result} vs ${event.result}`);
    }
    if (ac2OutcomeCode(outcome) !== event.ac2Outcome) {
      throw new Error(`record event ${event.ply} AC2 projection mismatch`);
    }
    if (event.modern || outcome.modern) {
      if (!event.modern || !outcome.modern) {
        throw new Error(`record event ${event.ply} modern battle report presence mismatch`);
      }
      for (const key of MODERN_KEYS) {
        if (!sameBattleValue(event.modern[key], outcome.modern[key])) {
          throw new Error(`record event ${event.ply} modern report mismatch at ${key}`);
        }
      }
    }
    state = outcome.state;
    states.push(state);
  }
  if (
    sidecar.result.reason === 'resign' &&
    state.phase === 'playing' &&
    sidecar.result.winner !== null &&
    state.moveNo === sidecar.result.plies
  ) {
    state = resign(state, sidecar.result.winner === 'red' ? 'blue' : 'red');
    states.push(state);
  }
  if (state.moveNo !== sidecar.result.plies) {
    throw new Error('record has a different number of moves than its sidecar result');
  }
  if (state.phase !== sidecar.status || state.winner !== sidecar.result.winner || state.reason !== sidecar.result.reason) {
    throw new Error('record final result does not match the sidecar');
  }
  if (
    sidecar.alive.red !== countAlive(state, 'red') ||
    sidecar.alive.blue !== countAlive(state, 'blue')
  ) {
    throw new Error('record final alive counts do not match the sidecar');
  }
  return {
    format: 'lzq-modern',
    ruleset: 'modern',
    mode: sidecar.mode,
    ac2,
    sidecar,
    states,
    events: sidecar.events,
    players: sidecar.players,
    result: {
      status: sidecar.status,
      winner: sidecar.result.winner,
      reason: sidecar.result.reason,
      plies: sidecar.result.plies,
      alive: sidecar.alive,
    },
  };
}

function replayClassic(ac2: string): LzqReplay {
  const quietMatch = /^;LZQ-QUIET\[(\d+)\]$/m.exec(ac2);
  const quietMoveLimit = quietMatch ? Number(quietMatch[1]) : undefined;
  const initial = layoutsToState(
    decodeAc2Layout(ac2, 'AA'),
    decodeAc2Layout(ac2, 'AB'),
    'playing',
    'classic',
    true,
    quietMoveLimit,
  );
  const states: GameState[] = [initial];
  const events: LzqRecordedEvent[] = [];
  let state = initial;
  for (const entry of parseAc2MoveLines(ac2)) {
    if (state.phase !== 'playing' || state.turn !== entry.side) {
      throw new Error(`AC2 move ${entry.from}${entry.to} does not match the position's turn`);
    }
    const from = parseAc2Coord(entry.from);
    const to = parseAc2Coord(entry.to);
    const move = getLegalMoves(state, from).find((candidate) => candidate.to === to);
    if (!move) throw new Error(`AC2 move ${entry.from}${entry.to} is not legal at ply ${state.moveNo + 1}`);
    const outcome = applyMove(state, move);
    if (ac2OutcomeCode(outcome) !== entry.ac2Outcome) {
      throw new Error(`AC2 result code mismatch at ply ${state.moveNo + 1}`);
    }
    state = outcome.state;
    states.push(state);
    events.push(recordedEventFromOutcome(move, outcome));
  }
  const resignTag = /^;LZQ-RESIGN\[([AB])\]$/m.exec(ac2);
  if (resignTag) {
    if (state.phase !== 'playing') throw new Error('resign marker appears after a finished game');
    const winner: Side = resignTag[1] === 'A' ? 'red' : 'blue';
    state = resign(state, winner === 'red' ? 'blue' : 'red');
    states.push(state);
  }
  const eaeb = /^;EA\[(\d)\]EB\[(\d)\]$/m.exec(ac2);
  if (eaeb && state.phase === 'over' && state.winner !== null) {
    const [, ea, eb] = eaeb;
    const expectedEa = state.winner === 'red' ? '1' : '0';
    const expectedEb = state.winner === 'blue' ? '1' : '0';
    if (ea !== expectedEa || eb !== expectedEb) throw new Error('AC2 EA/EB does not match the final winner');
  }
  return {
    format: 'ac2-classic',
    ruleset: 'classic',
    mode: 'classic-ac2',
    ac2,
    sidecar: null,
    states,
    events,
    players: {
      red: { name: parseAc2InfoName(ac2, 'PA') ?? 'Red' },
      blue: { name: parseAc2InfoName(ac2, 'PB') ?? 'Blue' },
    },
    result: {
      status: state.phase,
      winner: state.winner,
      reason: state.reason,
      plies: state.moveNo,
      alive: { red: countAlive(state, 'red'), blue: countAlive(state, 'blue') },
    },
  };
}

/**
 * Parse and replay an LZQ-1 record into immutable states.
 * Modern records carry recorded battle rolls in JSON; Classic records are pure
 * AC2 and replay deterministically from the move list.
 */
export function buildLzqReplay(text: string): LzqReplay {
  const { ac2, sidecar } = splitAc2AndSidecar(text);
  return sidecar ? replayModern(ac2, sidecar) : replayClassic(ac2);
}
