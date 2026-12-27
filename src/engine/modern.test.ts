import { describe, expect, it } from 'vitest';
import { CAMPS, HQ, idx } from './board';
import { piecesAt } from './occupancy';
import {
  KIND_INFO,
  KIND_ORDER,
  abilityOf,
  isRegularCombatKind,
  modernLevelOf,
} from './pieces';
import { mulberry32, type Rng } from './rng';
import {
  MODERN_EXIT_THRESHOLD,
  MODERN_HEAL_PER_ROUND,
  MODERN_RETREAT_THRESHOLD,
  allLegalMoves,
  applyMove,
  getLegalMoves,
  healthOf,
  nearestOwnCamp,
  rollModernBattle,
} from './rules';
import { randomGameState } from './setup';
import type { GameState, Kind, Piece, Side } from './types';

/**
 * Modern Rules regression suite. These tests pin the statistical contract:
 * the engine receives a scripted Rng and each battle consumes exactly three
 * raw values (attacker roll, defender roll, damage roll); roll = 1 - raw.
 * Raw 0 → roll 1; raw 0.5 → roll 0.5; raw 0.999 → roll 0.001.
 */
function seqRng(values: number[]): Rng {
  let i = 0;
  return () => values[i++] ?? 0.5;
}

function modernState(
  specs: Array<[cell: number, side: Side, kind: Kind, health?: number]>,
  turn: Side = 'red',
): GameState {
  const cells: (Piece | null)[] = new Array(60).fill(null);
  for (const [cell, side, kind, health] of specs) {
    const piece: Piece = {
      id: `${side}-${cell}`,
      side,
      kind,
      revealed: false,
      hasMoved: false,
    };
    if (isRegularCombatKind(kind)) piece.health = health ?? 100;
    cells[cell] = piece;
  }
  return {
    cells,
    ruleset: 'modern',
    revealOnCombat: true,
    campStacks: {},
    turn,
    phase: 'playing',
    winner: null,
    reason: null,
    moveNo: 0,
    idlePlies: 0,
    lastMove: null,
    dead: [],
  };
}

let campSeq = 0;
function addCamp(
  state: GameState,
  cell: number,
  side: Side,
  kind: Kind,
  health?: number,
): Piece {
  expect(CAMPS.has(cell)).toBe(true);
  expect(state.cells[cell]).toBeNull();
  const piece: Piece = {
    id: `${side}-camp-${cell}-${++campSeq}`,
    side,
    kind,
    revealed: false,
    hasMoved: true,
  };
  if (isRegularCombatKind(kind)) piece.health = health ?? 100;
  const stacks = state.campStacks!;
  (stacks[cell] ??= []).push(piece);
  return piece;
}

function findMove(state: GameState, from: number, to: number, pieceId?: string) {
  const move = getLegalMoves(state, from, pieceId).find((m) => m.to === to);
  expect(move, `expected legal move ${from} -> ${to}`).toBeDefined();
  return move!;
}

describe('Modern Rules — catalogue and setup', () => {
  it('exposes 军种2 ability (20…100) and modern level (2…10), specials stay special', () => {
    expect(abilityOf('commander')).toBe(100);
    expect(abilityOf('army')).toBe(90);
    expect(abilityOf('engineer')).toBe(20);
    expect(abilityOf('bomb')).toBe(0);
    expect(modernLevelOf('commander')).toBe(10);
    expect(modernLevelOf('engineer')).toBe(2);
    expect(modernLevelOf('mine')).toBe(0);
    expect(isRegularCombatKind('battalion')).toBe(true);
    expect(isRegularCombatKind('mine')).toBe(false);
    // Language-neutral upper-left badges (R2): rank numbers 9…1 plus B/M/F.
    expect(Object.fromEntries(KIND_ORDER.map((kind) => [kind, KIND_INFO[kind].symbol]))).toEqual({
      commander: '9',
      army: '8',
      division: '7',
      brigade: '6',
      regiment: '5',
      battalion: '4',
      company: '3',
      platoon: '2',
      engineer: '1',
      bomb: 'B',
      mine: 'M',
      flag: 'F',
    });
    expect(KIND_ORDER.every((kind) => KIND_INFO[kind].nameEn.length > 0)).toBe(true);
  });

  it('initialises modern pieces with 100 health and Classic pieces without health', () => {
    const modern = randomGameState(mulberry32(101), 'playing', 'modern');
    expect(modern.ruleset).toBe('modern');
    expect(modern.campStacks).toEqual({});
    expect(modern.cells.filter(Boolean)).toHaveLength(50);
    for (const piece of modern.cells) {
      if (!piece) continue;
      if (isRegularCombatKind(piece.kind)) expect(piece.health).toBe(100);
      else expect(piece.health).toBeUndefined();
    }
    const classic = randomGameState(mulberry32(101), 'playing', 'classic');
    expect(classic.ruleset).toBe('classic');
    expect(classic.campStacks).toBeUndefined();
    expect(classic.cells.every((p) => !p || p.health === undefined)).toBe(true);
  });
});

describe('Modern Rules — randomized combat and health', () => {
  /**
   * Common board: red attacker at (5,0)=25, blue defender at (4,0)=20,
   * adjacent orthogonally (and on the col-0 railway). Defender's nearest blue
   * camp is (4,1)=21. Each test uses a scripted Rng sequence.
   */
  const attackerCell = idx(5, 0);
  const defenderCell = idx(4, 0);

  it('winner keeps health; loser loses the rolled power difference × damage roll', () => {
    const state = modernState([
      [attackerCell, 'red', 'commander'],
      [defenderCell, 'blue', 'army'],
    ]);
    const move = findMove(state, attackerCell, defenderCell);
    // raw [0, .5, .5] → rolls [1, .5, .5]:
    // red 100×100%×1 = 100; blue 90×100%×.5 = 45; diff 55 × .5 = 27.5 → 28
    const out = applyMove(state, move, { checkNoMoves: false, rng: seqRng([0, 0.5, 0.5]) });
    expect(out.result).toBe('attackerWins');
    expect(out.modern).toBeDefined();
    const r = out.modern!;
    expect(r.attackerBattlePower).toBeCloseTo(100);
    expect(r.defenderBattlePower).toBeCloseTo(45);
    expect(r.damageRoll).toBeCloseTo(0.5);
    expect(r.attackerDamage).toBe(0);
    expect(r.defenderDamage).toBe(28);
    expect(r.attackerHealthAfter).toBe(100);
    expect(r.defenderHealthAfter).toBe(72);
    expect(r.winner).toBe('red');
    expect(r.defenderDied).toBe(false);
    expect(r.defenderRetreatedTo).toBeNull();
    expect(r.attackerAdvanced).toBe(false);

    const red = out.state.cells[attackerCell]!;
    const blue = out.state.cells[defenderCell]!;
    expect(red).toMatchObject({ side: 'red', kind: 'commander', health: 100, revealed: true });
    expect(blue).toMatchObject({ side: 'blue', kind: 'army', health: 72, revealed: true });
    expect(out.state.dead).toHaveLength(0);
    expect(out.revealed.map((p) => p.health).sort((a, b) => a! - b!)).toEqual([72, 100]);
    // Classic input objects remain untouched.
    expect(state.cells[attackerCell]!.revealed).toBe(false);
    expect(state.cells[defenderCell]!.health).toBe(100);
  });

  it('a damage-only modern clash resets the attacker’s quiet counter but keeps the defender’s', () => {
    const state = modernState([
      [attackerCell, 'red', 'commander'],
      [defenderCell, 'blue', 'army'],
    ]);
    state.quietMoveLimit = 3;
    state.quietMoves = { red: 2, blue: 2 };
    const out = applyMove(state, findMove(state, attackerCell, defenderCell), {
      checkNoMoves: false,
      rng: seqRng([0, 0.5, 0.5]),
    });
    // Both pieces survive (attacker 100%, defender 72%) — this is still a battle.
    expect(out.result).toBe('attackerWins');
    expect(out.state.dead).toHaveLength(0);
    expect(out.state.phase).toBe('playing');
    expect(out.state.quietMoves).toEqual({ red: 0, blue: 2 });
    expect(out.state.idlePlies).toBe(0);
  });

  it('a modern battle that damages only the attacker is still valid and resets the attacker’s counter', () => {
    const state = modernState([
      [attackerCell, 'red', 'army'],
      [defenderCell, 'blue', 'commander'],
    ]);
    state.quietMoveLimit = 3;
    state.quietMoves = { red: 2, blue: 2 };
    // raw [.5, 0, .5] → rolls [.5, 1, .5]: red 45, blue 100 → Blue wins;
    // red army loses 28 health and survives at 72%.
    const out = applyMove(state, findMove(state, attackerCell, defenderCell), {
      checkNoMoves: false,
      rng: seqRng([0.5, 0, 0.5]),
    });
    expect(out.result).toBe('defenderWins');
    expect(out.modern?.attackerDamage).toBe(28);
    expect(out.modern?.defenderDamage).toBe(0);
    expect(out.state.cells[attackerCell]).toMatchObject({ side: 'red', kind: 'army', health: 72 });
    expect(out.state.quietMoves).toEqual({ red: 0, blue: 2 });
    expect(out.state.phase).toBe('playing');
  });

  it('a modern special-piece fight without any health loss does not reset the attacker’s counter', () => {
    const state = modernState([
      [attackerCell, 'red', 'bomb'],
      [defenderCell, 'blue', 'army'],
      [idx(0, 0), 'blue', 'commander'],
    ]);
    state.quietMoveLimit = 3;
    state.quietMoves = { red: 0, blue: 2 };
    const out = applyMove(state, findMove(state, attackerCell, defenderCell), { checkNoMoves: false });
    // Bomb vs army: both die, no health is involved. This is non-combat for
    // the quiet counter, so Red's count increments and Blue's stays at 2.
    expect(out.result).toBe('bothDie');
    expect(out.modern).toBeUndefined();
    expect(out.state.quietMoves).toEqual({ red: 1, blue: 2 });
    expect(out.state.phase).toBe('playing');
  });

  it('keeps both ranked combatants and their health hidden when revealOnCombat is false', () => {
    const state = modernState([
      [attackerCell, 'red', 'commander'],
      [defenderCell, 'blue', 'army'],
    ]);
    state.revealOnCombat = false;
    const move = findMove(state, attackerCell, defenderCell);
    const out = applyMove(state, move, { checkNoMoves: false, rng: seqRng([0, 0.5, 0.5]) });
    expect(out.result).toBe('attackerWins');
    expect(out.state.cells[attackerCell]).toMatchObject({
      side: 'red',
      kind: 'commander',
      health: 100,
      revealed: false,
    });
    expect(out.state.cells[defenderCell]).toMatchObject({
      side: 'blue',
      kind: 'army',
      health: 72,
      revealed: false,
    });
    expect(out.revealed).toEqual([]);
  });

  it('retreats a losing defender below 30% to its nearest own camp and advances the winning attacker', () => {
    const state = modernState([
      [attackerCell, 'red', 'commander'],
      [defenderCell, 'blue', 'engineer'],
    ]);
    const move = findMove(state, attackerCell, defenderCell);
    // raw [0,0,0] → rolls all 1: 100 vs 20; diff 80 × 1 = 80 dmg → health 20.
    const out = applyMove(state, move, { checkNoMoves: false, rng: seqRng([0, 0, 0]) });
    expect(out.result).toBe('attackerWins');
    const r = out.modern!;
    expect(r.defenderHealthAfter).toBe(20);
    expect(r.defenderDamage).toBe(80);
    expect(r.defenderDied).toBe(false);
    expect(r.defenderRetreatedTo).toBe(idx(4, 1));
    expect(r.defenderRetreatedTo).toBe(nearestOwnCamp('blue', defenderCell));
    expect(r.attackerAdvanced).toBe(true);

    expect(out.state.cells[attackerCell]).toBeNull();
    expect(out.state.cells[defenderCell]).toMatchObject({
      side: 'red',
      kind: 'commander',
      health: 100,
      revealed: true,
      hasMoved: true,
    });
    const camp = out.state.campStacks![idx(4, 1)]!;
    expect(camp).toHaveLength(1);
    expect(camp[0]).toMatchObject({
      side: 'blue',
      kind: 'engineer',
      health: 20,
      revealed: true,
      hasMoved: true,
    });
    expect(out.state.cells[idx(4, 1)]).toBeNull();
    expect(out.state.dead).toHaveLength(0);
  });

  it('uses a 30% retreat boundary (29 retreats, 30 stays) while the camp exit gate remains 50%', () => {
    expect(MODERN_RETREAT_THRESHOLD).toBe(30);
    expect(MODERN_EXIT_THRESHOLD).toBe(50);
    const attacker: Piece = {
      id: 'r-regiment',
      side: 'red',
      kind: 'regiment', // ability 60 × 100% × roll 1 = 60
      revealed: true,
      hasMoved: false,
      health: 100,
    };
    // defender engineer ability 20: health75 → power15 → 45 damage → ends 30.
    const at30 = rollModernBattle(
      attacker,
      { id: 'b-75', side: 'blue', kind: 'engineer', revealed: true, hasMoved: false, health: 75 },
      defenderCell,
      seqRng([0, 0, 0]),
    );
    expect(at30.defenderHealthAfter).toBe(30);
    expect(at30.defenderDamage).toBe(45);
    expect(at30.defenderDied).toBe(false);
    expect(at30.defenderRetreatedTo).toBeNull();
    // health74 → power14.8 → diff45.2 → rounds to 45 damage → ends 29 → retreat.
    const at29 = rollModernBattle(
      attacker,
      { id: 'b-74', side: 'blue', kind: 'engineer', revealed: true, hasMoved: false, health: 74 },
      defenderCell,
      seqRng([0, 0, 0]),
    );
    expect(at29.defenderHealthAfter).toBe(29);
    expect(at29.defenderDied).toBe(false);
    expect(at29.defenderRetreatedTo).toBe(idx(4, 1));
  });

  it('kills a defender whose health reaches 0 and the attacker takes its cell', () => {
    const state = modernState([
      [attackerCell, 'red', 'commander'],
      [defenderCell, 'blue', 'engineer'],
    ]);
    const move = findMove(state, attackerCell, defenderCell);
    // raw [0,.999,0] → rolls [1,.001,1]: 100 vs 20×.001=0.02; diff≈99.98 → 100 dmg.
    const out = applyMove(state, move, { checkNoMoves: false, rng: seqRng([0, 0.999, 0]) });
    const r = out.modern!;
    expect(r.defenderHealthAfter).toBe(0);
    expect(r.defenderDied).toBe(true);
    expect(r.defenderRetreatedTo).toBeNull();
    expect(r.attackerAdvanced).toBe(true);
    expect(out.state.cells[defenderCell]).toMatchObject({
      side: 'red',
      kind: 'commander',
      health: 100,
      revealed: true,
    });
    expect(out.state.cells[attackerCell]).toBeNull();
    expect(out.state.dead).toHaveLength(1);
    expect(out.state.dead[0]).toMatchObject({ side: 'blue', kind: 'engineer', health: 0, revealed: true });
    expect(out.state.campStacks).toEqual({});
  });

  it('lets the defender win without losing health; a surviving attacker stays active even below 50%', () => {
    const state = modernState([
      [attackerCell, 'red', 'platoon'],
      [defenderCell, 'blue', 'commander'],
    ]);
    const move = findMove(state, attackerCell, defenderCell);
    // Raw [.5,0,0] → rolls [.5,1,1]: red 30×.5=15; blue 100; diff 85 → 85 dmg.
    const out = applyMove(state, move, { checkNoMoves: false, rng: seqRng([0.5, 0, 0]) });
    const r = out.modern!;
    expect(r.winner).toBe('blue');
    expect(out.result).toBe('defenderWins');
    expect(r.attackerHealthAfter).toBe(15);
    expect(r.attackerDamage).toBe(85);
    expect(r.defenderDamage).toBe(0);
    expect(r.attackerDied).toBe(false);
    expect(r.defenderRetreatedTo).toBeNull();
    expect(out.state.cells[attackerCell]).toMatchObject({
      side: 'red',
      kind: 'platoon',
      health: 15,
      revealed: true,
    });
    expect(out.state.cells[defenderCell]).toMatchObject({
      side: 'blue',
      kind: 'commander',
      health: 100,
      revealed: true,
    });
    // R6 only restricts leaving a camp. A wounded attacker outside is active:
    expect(getLegalMoves(out.state, attackerCell).length).toBeGreaterThan(0);
  });

  it('resolves an exact power tie by damaging both pieces', () => {
    const state = modernState([
      [attackerCell, 'red', 'commander'],
      [defenderCell, 'blue', 'commander'],
    ]);
    const move = findMove(state, attackerCell, defenderCell);
    // raw [.5,.5,.5] → rolls all .5: both power 50; tie damage 50×.5=25 each.
    const out = applyMove(state, move, { checkNoMoves: false, rng: seqRng([0.5, 0.5, 0.5]) });
    const r = out.modern!;
    expect(r.winner).toBeNull();
    expect(out.result).toBe('tie');
    expect(r.attackerBattlePower).toBeCloseTo(50);
    expect(r.defenderBattlePower).toBeCloseTo(50);
    expect(r.attackerDamage).toBe(25);
    expect(r.defenderDamage).toBe(25);
    expect(r.attackerHealthAfter).toBe(75);
    expect(r.defenderHealthAfter).toBe(75);
    expect(out.state.cells[attackerCell]).toMatchObject({ side: 'red', health: 75 });
    expect(out.state.cells[defenderCell]).toMatchObject({ side: 'blue', health: 75 });
    expect(out.state.dead).toHaveLength(0);
  });

  it('computes battle power from current health, not just max ability', () => {
    const state = modernState([
      [attackerCell, 'red', 'division', 50], // ability 80 × 50% × 1 = 40
      [defenderCell, 'blue', 'company', 100], // ability 40 × 100% × .25 = 10
    ]);
    const move = findMove(state, attackerCell, defenderCell);
    // raw [0,.75,.5] → rolls [1,.25,.5]; diff 30 × .5 = 15 damage.
    const out = applyMove(state, move, { checkNoMoves: false, rng: seqRng([0, 0.75, 0.5]) });
    const r = out.modern!;
    expect(r.attackerBattlePower).toBeCloseTo(40);
    expect(r.defenderBattlePower).toBeCloseTo(10);
    expect(r.defenderHealthAfter).toBe(85);
    expect(r.attackerHealthAfter).toBe(50); // winner health unchanged
    expect(out.state.cells[defenderCell]!.health).toBe(85);
  });

  it('rollModernBattle is pure and consumes three rolls in attacker/defender/damage order', () => {
    const attacker: Piece = { id: 'a', side: 'red', kind: 'army', revealed: true, hasMoved: false, health: 100 };
    const defender: Piece = { id: 'd', side: 'blue', kind: 'brigade', revealed: true, hasMoved: false, health: 70 };
    const rng = seqRng([0.5, 0, 0]);
    const r = rollModernBattle(attacker, defender, idx(4, 0), rng);
    // rolls [.5,1,1]: attacker 90×.5=45; defender 70×70%=49; defender wins; diff4 →4 dmg.
    expect(r.attackerBattlePower).toBeCloseTo(45);
    expect(r.defenderBattlePower).toBeCloseTo(49);
    expect(r.winner).toBe('blue');
    expect(r.attackerDamage).toBe(4);
    expect(r.attackerHealthAfter).toBe(96);
    expect(attacker.health).toBe(100);
    expect(defender.health).toBe(70);
    expect(healthOf(attacker)).toBe(100);
  });
});

describe('Modern Rules — special pieces and engineer skill unchanged', () => {
  const a = idx(5, 0);
  const d = idx(4, 0);

  it('engineer clears a mine, takes its cell and keeps health; no modern report', () => {
    const state = modernState([
      [a, 'red', 'engineer'],
      [d, 'blue', 'mine'],
    ]);
    const out = applyMove(state, findMove(state, a, d), { checkNoMoves: false, rng: seqRng([0, 0, 0]) });
    expect(out.result).toBe('attackerWins');
    expect(out.modern).toBeUndefined();
    expect(out.state.cells[d]).toMatchObject({ side: 'red', kind: 'engineer', health: 100, revealed: true });
    expect(out.state.cells[a]).toBeNull();
    expect(out.state.dead[0]).toMatchObject({ kind: 'mine', side: 'blue' });
  });

  it('non-engineer still dies attacking a mine (mine survives), with no health damage applied', () => {
    const state = modernState([
      [a, 'red', 'commander'],
      [d, 'blue', 'mine'],
    ]);
    const out = applyMove(state, findMove(state, a, d), { checkNoMoves: false, rng: seqRng([0, 0, 0]) });
    expect(out.result).toBe('defenderWins');
    expect(out.modern).toBeUndefined();
    expect(out.state.cells[a]).toBeNull();
    expect(out.state.cells[d]).toMatchObject({ side: 'blue', kind: 'mine', revealed: true });
    expect(out.state.cells[d]!.health).toBeUndefined();
  });

  it('bomb still destroys both sides', () => {
    const state = modernState([
      [a, 'red', 'platoon'],
      [d, 'blue', 'bomb'],
    ]);
    const out = applyMove(state, findMove(state, a, d), { checkNoMoves: false, rng: seqRng([0, 0, 0]) });
    expect(out.result).toBe('bothDie');
    expect(out.modern).toBeUndefined();
    expect(out.state.cells[a]).toBeNull();
    expect(out.state.cells[d]).toBeNull();
    expect(out.state.dead.map((p) => p.kind).sort()).toEqual(['bomb', 'platoon']);
  });

  it('flag capture is still immediate regardless of health', () => {
    const state = modernState([
      [a, 'red', 'commander', 12],
      [d, 'blue', 'flag'],
    ]);
    const out = applyMove(state, findMove(state, a, d), { checkNoMoves: false, rng: seqRng([0, 0, 0]) });
    expect(out.result).toBe('flagCaptured');
    expect(out.modern).toBeUndefined();
    expect(out.state.phase).toBe('over');
    expect(out.state.winner).toBe('red');
    expect(out.state.cells[d]).toMatchObject({ side: 'red', kind: 'commander', health: 12 });
  });
});

describe('Modern Rules — own-half camp entry, automatic retreat stacks, and exit', () => {
  it('voluntarily enters an empty own camp; an occupied own camp is not a legal entry target', () => {
    const redCamp = idx(9, 1); // 46, red own-half camp
    const adjacent = idx(10, 1); // 51, red station directly below it
    const state = modernState([[adjacent, 'red', 'regiment']]);
    const move = findMove(state, adjacent, redCamp);
    expect(move.pieceId).toBe('red-51');
    expect(move.kind).toBe('road');
    const out = applyMove(state, move, { checkNoMoves: false });
    expect(out.result).toBe('quiet');
    expect(out.defender).toBeNull();
    expect(out.state.cells[adjacent]).toBeNull();
    expect(out.state.cells[redCamp]).toBeNull();
    expect(piecesAt(out.state, redCamp)).toHaveLength(1);
    expect(out.state.campStacks![redCamp][0]).toMatchObject({
      side: 'red',
      kind: 'regiment',
      health: 100,
      hasMoved: true,
    });

    // An occupied own camp cannot be entered voluntarily, even by a healthy
    // piece. (Automatic low-health retreat stacking is covered separately.)
    const occupied = modernState([[adjacent, 'red', 'regiment']]);
    addCamp(occupied, redCamp, 'red', 'platoon', 60);
    expect(getLegalMoves(occupied, adjacent).some((m) => m.to === redCamp)).toBe(false);

    // A red piece adjacent to a blue camp cannot enter that camp.
    const blueCamp = idx(2, 1); // 11
    const redAtBlueSide = idx(2, 0); // 10
    const blocker = modernState([
      [redAtBlueSide, 'red', 'commander'],
      [idx(3, 0), 'blue', 'commander'],
    ]);
    addCamp(blocker, blueCamp, 'blue', 'platoon', 100);
    expect(getLegalMoves(blocker, redAtBlueSide).some((m) => m.to === blueCamp)).toBe(false);
    // A blue piece adjacent to a red camp cannot enter it either.
    const blueNearRedCamp = idx(8, 1); // 41, station above red camp 46
    const redCamp2 = idx(9, 1);
    const blocker2 = modernState([[blueNearRedCamp, 'blue', 'commander']]);
    addCamp(blocker2, redCamp2, 'red', 'platoon', 80);
    expect(getLegalMoves(blocker2, blueNearRedCamp).some((m) => m.to === redCamp2)).toBe(false);
  });

  it('allows an automatic low-health retreat to stack into an occupied own camp', () => {
    const attackerCell = idx(5, 0);
    const defenderCell = idx(4, 0);
    const state = modernState([
      [attackerCell, 'red', 'commander'],
      [defenderCell, 'blue', 'engineer'],
    ]);
    const retreatCamp = idx(4, 1);
    const resident = addCamp(state, retreatCamp, 'blue', 'platoon', 70);
    const move = findMove(state, attackerCell, defenderCell);
    // raw [0,0,0] → rolls all 1: 100 vs 20; 80 damage → defender ends at 20.
    const out = applyMove(state, move, { checkNoMoves: false, rng: seqRng([0, 0, 0]) });
    expect(out.modern!.defenderRetreatedTo).toBe(retreatCamp);
    expect(out.modern!.attackerAdvanced).toBe(true);
    expect(out.state.cells[attackerCell]).toBeNull();
    expect(out.state.cells[defenderCell]).toMatchObject({ side: 'red', kind: 'commander', health: 100 });
    const camp = out.state.campStacks![retreatCamp]!;
    expect(camp).toHaveLength(2);
    expect(camp[0].id).toBe(resident.id);
    expect(camp[1]).toMatchObject({
      side: 'blue',
      kind: 'engineer',
      health: 20,
      revealed: true,
      hasMoved: true,
    });
  });

  it('requires health > 50 to leave/attack from camp; exactly 50 is stuck, specials are not health-gated', () => {
    const camp = idx(9, 1);
    const state = modernState([]);
    const wounded = addCamp(state, camp, 'red', 'platoon', 50);
    expect(getLegalMoves(state, camp, wounded.id)).toEqual([]);
    wounded.health = 51;
    const moves = getLegalMoves(state, camp, wounded.id);
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.every((m) => m.pieceId === wounded.id && m.from === camp)).toBe(true);
    wounded.health = 49;
    expect(getLegalMoves(state, camp, wounded.id)).toEqual([]);

    const bomb = addCamp(state, camp, 'red', 'bomb');
    expect(getLegalMoves(state, camp, bomb.id).length).toBeGreaterThan(0);
    // Without pieceId a multi-piece stack is ambiguous and returns no moves.
    expect(getLegalMoves(state, camp)).toEqual([]);
  });

  it('leaves a stack only for the selected pieceId and removes it from the stack', () => {
    const camp = idx(9, 1);
    const target = idx(10, 1);
    const state = modernState([]);
    const first = addCamp(state, camp, 'red', 'platoon', 80);
    const second = addCamp(state, camp, 'red', 'company', 70);
    const move = findMove(state, camp, target, second.id);
    expect(move.pieceId).toBe(second.id);
    const out = applyMove(state, move, { checkNoMoves: false });
    expect(out.state.cells[target]).toMatchObject({ id: second.id, kind: 'company', health: 70, hasMoved: true });
    expect(out.state.campStacks![camp].map((p) => p.id)).toEqual([first.id]);
    expect(out.state.cells[camp]).toBeNull();
  });

  it('keeps camp pieces immune to attack and allows a healthy camp piece to attack out', () => {
    const redCamp = idx(9, 1); // 46
    const enemyBelow = idx(8, 1); // 41, station above camp 46 (orth adjacent)
    const state = modernState([[enemyBelow, 'blue', 'platoon', 30]]);
    const defender = addCamp(state, redCamp, 'red', 'regiment', 60);
    const attacker = state.cells[enemyBelow]!;
    // Blue cannot attack the camp...
    expect(getLegalMoves(state, enemyBelow).some((m) => m.to === redCamp)).toBe(false);
    // ...but the healthy red camp piece can move out and attack the blue piece.
    const attack = findMove(state, redCamp, enemyBelow, defender.id);
    expect(attack.kind).toBe('road');
    // Give red the turn and a deterministic roll. raw [0, .999, 0] → rolls
    // [1, .001, 1]: red regiment ability 60 × 60% = 36; blue platoon ability
    // 30 × 30% × .001 ≈ 0.009; diff ≈ 35.99 → 36 damage kills the blue piece.
    state.turn = 'red';
    const out = applyMove(state, attack, { checkNoMoves: false, rng: seqRng([0, 0.999, 0]) });
    expect(out.result).toBe('attackerWins');
    expect(out.state.cells[enemyBelow]).toMatchObject({ side: 'red', kind: 'regiment', health: 60 });
    expect(out.state.cells[redCamp]).toBeNull();
    expect(out.state.campStacks![redCamp]).toBeUndefined();
    expect(attacker.id).not.toBe(defender.id);
  });

  it('nearestOwnCamp uses Manhattan distance with lowest cell index as tie-break', () => {
    expect(nearestOwnCamp('blue', idx(4, 0))).toBe(idx(4, 1));
    expect(nearestOwnCamp('red', idx(6, 0))).toBe(idx(7, 1));
    // Camps (7,1)=36 and (9,1)=46 are both distance 2 from (8,0); lower index wins.
    expect(nearestOwnCamp('red', idx(8, 0))).toBe(idx(7, 1));
    expect(CAMPS.has(nearestOwnCamp('red', idx(9, 2)))).toBe(true);
  });
});

describe('Modern Rules — camp healing each full round', () => {
  it('heals every camped ranked piece +5 after Blue moves (end of full round), capped at 100', () => {
    const blueMover = idx(1, 0); // 5, ordinary blue piece on the railway row
    const moveTo = idx(1, 1); // 6, empty ordinary blue-side station
    const redCamp = idx(9, 1);
    const blueCamp = idx(2, 1);
    const state = modernState(
      [
        [blueMover, 'blue', 'company', 100],
        [idx(0, 0), 'red', 'commander', 100],
      ],
      'blue',
    );
    const redWounded = addCamp(state, redCamp, 'red', 'platoon', 42);
    const blueWounded = addCamp(state, blueCamp, 'blue', 'brigade', 98);
    const blueSpecial = addCamp(state, blueCamp, 'blue', 'bomb');
    const move = findMove(state, blueMover, moveTo);
    const out = applyMove(state, move, { checkNoMoves: false });
    expect(out.result).toBe('quiet');
    expect(out.healed).toBeDefined();
    const expectedBlue = Math.min(100, 98 + MODERN_HEAL_PER_ROUND); // capped at 100
    expect(out.state.campStacks![redCamp][0]).toMatchObject({ id: redWounded.id, health: 47 });
    expect(out.state.campStacks![blueCamp][0]).toMatchObject({ id: blueWounded.id, health: expectedBlue });
    expect(out.state.campStacks![blueCamp][1]).toMatchObject({ id: blueSpecial.id, kind: 'bomb' });
    expect(out.state.campStacks![blueCamp][1].health).toBeUndefined();
    expect(out.healed).toHaveLength(2);
    expect(out.healed).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ pieceId: redWounded.id, before: 42, after: 47 }),
        expect.objectContaining({ pieceId: blueWounded.id, before: 98, after: 100 }),
      ]),
    );
  });

  it('does not heal after Red moves; heal happens before no-move evaluation', () => {
    const redCamp = idx(9, 1);
    const redMover = idx(10, 0); // 50
    const redTarget = idx(10, 1); // 51 — but camp? row10 is not camp; station
    const state = modernState([[redMover, 'red', 'company', 100]], 'red');
    const wounded = addCamp(state, redCamp, 'red', 'platoon', 46);
    const move = findMove(state, redMover, redTarget);
    const out = applyMove(state, move, { checkNoMoves: false });
    expect(out.healed).toEqual([]);
    expect(out.state.campStacks![redCamp][0].health).toBe(46);
    expect(getLegalMoves(out.state, redCamp, wounded.id)).toEqual([]);
  });

  it('a piece at 46% heals to 51% at the end of Blue’s move and becomes able to move instead of losing by no-moves', () => {
    const blueMover = idx(1, 0);
    const blueTarget = idx(1, 1);
    const redCamp = idx(9, 1);
    const state = modernState([[blueMover, 'blue', 'company', 100]], 'blue');
    const redOnlyPiece = addCamp(state, redCamp, 'red', 'commander', 46);
    const move = findMove(state, blueMover, blueTarget);
    const out = applyMove(state, move, { rng: seqRng([0.5]) }); // default checkNoMoves: true
    expect(out.state.phase).toBe('playing');
    expect(out.state.campStacks![redCamp][0]).toMatchObject({ id: redOnlyPiece.id, health: 51 });
    expect(getLegalMoves(out.state, redCamp, redOnlyPiece.id).length).toBeGreaterThan(0);
    expect(out.healed!.some((h) => h.pieceId === redOnlyPiece.id && h.after === 51)).toBe(true);
  });
});

describe('Modern Rules — AI integration sanity', () => {
  it('allLegalMoves includes stacked camp pieces with distinct pieceIds', () => {
    const camp = idx(9, 1);
    const state = modernState([[idx(8, 0), 'blue', 'platoon']], 'red');
    const a = addCamp(state, camp, 'red', 'company', 80);
    const b = addCamp(state, camp, 'red', 'company', 90);
    const moves = allLegalMoves(state, 'red');
    expect(moves.some((m) => m.pieceId === a.id)).toBe(true);
    expect(moves.some((m) => m.pieceId === b.id)).toBe(true);
    expect(new Set(moves.map((m) => m.pieceId)).size).toBe(2);
  });

  it('modern and classic setup counts share the same 25-piece roster', () => {
    expect(Object.values(KIND_INFO).reduce((n, info) => n + info.count, 0)).toBe(25);
    expect(HQ.red).toHaveLength(2);
  });
});
