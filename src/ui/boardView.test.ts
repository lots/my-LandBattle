import { describe, expect, it } from 'vitest';
import { KIND_INFO } from '../engine/pieces';
import { mulberry32 } from '../engine/rng';
import { randomGameState } from '../engine/setup';
import { renderBoardInner } from './boardView';

const EN_INSIGNIA_CODES = ['FM', 'GEN', 'MG', 'BG', 'COL', 'MAJ', 'CPT', 'LT', 'ENG', 'B', 'M', 'FLG'];

function countMatches(html: string, re: RegExp): number {
  return [...html.matchAll(re)].length;
}

describe('English-mode insignia piece skin', () => {
  const state = randomGameState(mulberry32(20261225), 'playing', 'modern');
  const base = { state, selected: null, legalMoves: null };

  it('uses insignia badges, reference codes and symbol chips for an open English board', () => {
    const html = renderBoardInner({ ...base, viewSide: null, lang: 'en' });
    expect(countMatches(html, /class="[^"]*piece--insignia/g)).toBe(50);
    expect(countMatches(html, /class="piece__name"/g)).toBe(0);
    const codes = [...html.matchAll(/class="piece__insignia-code">([^<]+)<\/span>/g)].map(
      (match) => match[1],
    );
    expect(codes).toHaveLength(50);
    expect(new Set(codes)).toEqual(new Set(EN_INSIGNIA_CODES));
    expect(countMatches(html, /class="piece__insignia-symbol"/g)).toBe(50);
    expect(countMatches(html, /class="piece__insignia-icon"><img src="[^"]+\.png"/g)).toBe(50);
  });

  it('leaves Chinese mode on the existing name tiles', () => {
    const html = renderBoardInner({ ...base, viewSide: null, lang: 'zh' });
    expect(html).not.toContain('piece--insignia');
    expect(countMatches(html, /class="piece__name"/g)).toBe(50);
    expect(html).toContain(KIND_INFO.commander.name);
  });

  it('does not expose insignia codes on hidden enemy backs in English mode', () => {
    const html = renderBoardInner({ ...base, viewSide: 'red', lang: 'en' });
    expect(countMatches(html, /class="[^"]*piece--insignia/g)).toBe(25);
    expect(countMatches(html, /class="piece__seal"/g)).toBe(25);
    expect(countMatches(html, /data-kind=/g)).toBe(25);
  });
});
