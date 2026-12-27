import { describe, expect, it } from 'vitest';
import {
  FORMATION_PRESETS,
  canPlaceFormation,
  formatFormationGrid,
  flipFormationCells,
  formationCellsFromState,
  formationToLayout,
  isMasterGuidelineFormation,
  layoutToFormation,
  parseFormationGrid,
  maybeFlipFormationCells,
  pickAILibraryFormation,
  trySwapFormationCells,
} from './formations';
import { HQ, idx } from './board';
import { mulberry32 } from './rng';
import { randomGameState, validateLayout } from './setup';

describe('formation library parser', () => {
  it('has valid built-in formations, with an officer-guard example for Master', () => {
    expect(FORMATION_PRESETS.length).toBeGreaterThanOrEqual(2);
    for (const preset of FORMATION_PRESETS) {
      const parsed = parseFormationGrid(preset.grid);
      expect(parsed.ok, preset.id).toBe(true);
      validateLayout('blue', formationToLayout('blue', parsed.cells!));
      validateLayout('red', formationToLayout('red', parsed.cells!));
      expect(canPlaceFormation('blue', parsed.cells!)).toBe(true);
      expect(parsed.cells).toEqual(preset.cells);
    }
    expect(isMasterGuidelineFormation(FORMATION_PRESETS[0]!.cells)).toBe(true);
    expect(FORMATION_PRESETS.some((p) => !isMasterGuidelineFormation(p.cells))).toBe(true);
    for (const id of [
      'preset-balanced',
      'preset-aggressive',
      'preset-defensive',
      'preset-online-balanced',
      'preset-one-strong-two-bombs',
    ]) {
      const entry = FORMATION_PRESETS.find((p) => p.id === id);
      expect(entry, id).toBeDefined();
      expect(isMasterGuidelineFormation(entry!.cells), id).toBe(true);
    }
  });

  it('accepts spaced, compact and full-name input and round-trips the formatted grid', () => {
    const grid = FORMATION_PRESETS[0]!.grid;
    const spaced = parseFormationGrid(grid);
    const compact = parseFormationGrid(
      grid
        .split('\n')
        .map((row) => row.replace(/\s+/g, ''))
        .join('\n'),
    );
    const fullNames = parseFormationGrid(
      grid
        .split('\n')
        .map((row) => row.replace(/雷/g, '地雷').replace(/旗/g, '军旗').replace(/排/g, '排长'))
        .join('\n'),
    );
    expect(spaced.ok).toBe(true);
    expect(compact.ok).toBe(true);
    expect(fullNames.ok).toBe(true);
    expect(compact.cells).toEqual(spaced.cells);
    expect(fullNames.cells).toEqual(spaced.cells);

    const roundTrip = parseFormationGrid(formatFormationGrid(spaced.cells!));
    expect(roundTrip.ok).toBe(true);
    expect(roundTrip.cells).toEqual(spaced.cells);
  });

  it('reports useful errors for wrong rows, unknown tokens, counts and placements', () => {
    expect(parseFormationGrid('')).toMatchObject({ ok: false, error: 'empty' });
    expect(parseFormationGrid('雷 旗 雷 排 雷')).toMatchObject({ ok: false, error: 'rows' });
    expect(
      parseFormationGrid(FORMATION_PRESETS[0]!.grid.replace('司', '?')),
    ).toMatchObject({ ok: false, error: 'unknown' });

    const missing = FORMATION_PRESETS[0]!.grid.replace('司', '·');
    expect(parseFormationGrid(missing)).toMatchObject({ ok: false, error: 'counts' });

    const illegal = [
      '雷 旗 雷 排 雷',
      '司 军 师 旅 师',
      '师 · 炸 · 旅',
      '团 营 · 连 排',
      '连 · 营 · 工',
      '团 连 排 工 工',
    ].join('\n');
    expect(parseFormationGrid(illegal)).toMatchObject({ ok: false, error: 'counts' });

    const bombOnFrontRows = FORMATION_PRESETS[0]!.grid.split('\n');
    // Swap the row-1 bomb with a front-row engineer: counts stay legal, but
    // a bomb on the front row violates the placement rule.
    bombOnFrontRows[1] = '司 军 师 旅 工';
    bombOnFrontRows[5] = '团 连 排 工 炸';
    expect(parseFormationGrid(bombOnFrontRows.join('\n'))).toMatchObject({
      ok: false,
      error: 'placement',
    });
  });

  it('maps relative rows back-to-front for both colours', () => {
    const cells = FORMATION_PRESETS[0]!.cells;
    const blue = formationToLayout('blue', cells);
    const red = formationToLayout('red', cells);
    expect(blue[HQ.blue[0]] ?? blue[HQ.blue[1]]).toBe('flag');
    expect(red[HQ.red[0]] ?? red[HQ.red[1]]).toBe('flag');
    // The flag is in relative row 0, column 1 for this preset.
    expect(cells[1]).toBe('flag');
    expect(blue[idx(0, 1)]).toBe('flag');
    expect(red[idx(11, 1)]).toBe('flag');
    expect(layoutToFormation('blue', blue)).toEqual(cells);
    expect(layoutToFormation('red', red)).toEqual(cells);
  });

  it('extracts the current side formation from a live state', () => {
    const state = randomGameState(mulberry32(123), 'setup');
    const blue = formationCellsFromState(state, 'blue');
    const expected: (string | null)[] = new Array(60).fill(null);
    state.cells.forEach((piece, cell) => {
      if (piece?.side === 'blue') expected[cell] = piece.kind;
    });
    expect(formationToLayout('blue', blue)).toEqual(expected);
    expect(parseFormationGrid(formatFormationGrid(blue)).ok).toBe(true);
  });

  it('lets the AI choose between random (null) and library examples, filtering Master to officer guard', () => {
    const choices = FORMATION_PRESETS;
    // rng: choose library (0.1), then index 0.0.
    expect(pickAILibraryFormation(choices, false, () => 0.1)?.id).toBe(FORMATION_PRESETS[0]!.id);
    // rng >= 0.5 means "build randomly" (null).
    expect(pickAILibraryFormation(choices, false, () => 0.6)).toBeNull();
    // Master must skip the traditional mine-guard preset even when its index
    // would otherwise be selected. Both calls return the officer-guard preset.
    const masterChoice = pickAILibraryFormation(choices, true, () => 0.1);
    expect(masterChoice).not.toBeNull();
    expect(isMasterGuidelineFormation(masterChoice!.cells)).toBe(true);
    const nonMaster = FORMATION_PRESETS.find((p) => !isMasterGuidelineFormation(p.cells))!;
    expect(pickAILibraryFormation([nonMaster], true, () => 0.1)).toBeNull();
  });

  it('swaps formation cells only when the resulting deployment stays legal', () => {
    const cells = FORMATION_PRESETS[0]!.cells;
    // Swap a mine in the back row with the Commander in the next row.
    const legal = trySwapFormationCells(cells, 4, 5);
    expect(legal).not.toBeNull();
    expect(legal![4]).toBe('commander');
    expect(legal![5]).toBe('mine');
    // Moving the flag out of HQ must be rejected, as is selecting a camp.
    expect(trySwapFormationCells(cells, 1, 5)).toBeNull();
    expect(trySwapFormationCells(cells, 1, 11)).toBeNull();
    expect(trySwapFormationCells(cells, 1, 1)).toBeNull();
  });

  it('mirrors formations left-right and uses a 50% AI mirror chance', () => {
    const cells = FORMATION_PRESETS[0]!.cells;
    const flipped = flipFormationCells(cells);
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 5; c++) {
        expect(flipped[r * 5 + c]).toBe(cells[r * 5 + (4 - c)]);
      }
    }
    expect(parseFormationGrid(formatFormationGrid(flipped)).ok).toBe(true);
    expect(isMasterGuidelineFormation(flipped)).toBe(true);
    expect(maybeFlipFormationCells(cells, () => 0.1)).toMatchObject({ flipped: true });
    const normal = maybeFlipFormationCells(cells, () => 0.6);
    expect(normal.flipped).toBe(false);
    expect(normal.cells).toEqual(cells);
  });
});
