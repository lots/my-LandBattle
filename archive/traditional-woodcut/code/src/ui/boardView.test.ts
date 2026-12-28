import { describe, expect, it } from 'vitest';
import { KIND_INFO, KIND_ORDER } from '../engine/pieces';
import { mulberry32 } from '../engine/rng';
import { randomGameState } from '../engine/setup';
import { renderBoardInner } from './boardView';

const EN_INSIGNIA_CODES = ['FM', 'GEN', 'MG', 'BG', 'COL', 'MAJ', 'CPT', 'LT', 'ENG', 'B', 'M', 'FLG'];

function countMatches(html: string, re: RegExp): number {
  return [...html.matchAll(re)].length;
}

describe('insignia piece skin in both UI languages', () => {
  const state = randomGameState(mulberry32(20261225), 'playing', 'modern');
  const base = { state, selected: null, legalMoves: null };

  it('uses insignia badges, reference codes and symbol chips for an open English board', () => {
    const html = renderBoardInner({ ...base, viewSide: null, lang: 'en', showHqInOpen: true });
    expect(countMatches(html, /class="[^"]*piece--insignia/g)).toBe(50);
    expect(countMatches(html, /class="piece__name"/g)).toBe(0);
    const codes = [...html.matchAll(/class="piece__insignia-code">([^<]+)<\/span>/g)].map(
      (match) => match[1],
    );
    expect(codes).toHaveLength(50);
    expect(new Set(codes)).toEqual(new Set(EN_INSIGNIA_CODES));
    expect(countMatches(html, /class="[^"]*piece__insignia-symbol/g)).toBe(50);
    expect(countMatches(html, /class="piece__insignia-icon"><img src="[^"]+\.png"/g)).toBe(50);
    expect(countMatches(html, /class="[^"]*piece--insignia-en/g)).toBe(50);
    // Default open-board display hides the four pieces standing in HQ.
    const defaultOpen = renderBoardInner({ ...base, viewSide: null, lang: 'en' });
    expect(countMatches(defaultOpen, /class="[^"]*piece--back/g)).toBe(4);
    expect(countMatches(defaultOpen, /class="[^"]*piece--insignia/g)).toBe(46);
  });

  it('uses Chinese names in the large label slot of the same skin', () => {
    const html = renderBoardInner({ ...base, viewSide: null, lang: 'zh', showHqInOpen: true });
    expect(countMatches(html, /class="[^"]*piece--insignia/g)).toBe(50);
    expect(countMatches(html, /class="[^"]*piece--insignia-zh/g)).toBe(50);
    expect(countMatches(html, /class="[^"]*piece--insignia-en/g)).toBe(0);
    expect(countMatches(html, /class="[^"]*piece__insignia-symbol/g)).toBe(50);
    expect(countMatches(html, /class="piece__insignia-icon"><img src="[^"]+\.png"/g)).toBe(50);
    expect(countMatches(html, /class="[^"]*piece__glyph--badge/g)).toBe(50);
    const labels = [...html.matchAll(/class="piece__insignia-code[^"]*">([^<]+)<\/span>/g)].map(
      (match) => match[1],
    );
    expect(labels).toHaveLength(50);
    expect(new Set(labels)).toEqual(new Set(KIND_ORDER.map((kind) => KIND_INFO[kind].name)));
    expect(countMatches(html, /class="[^"]*piece__name[^"]*"/g)).toBe(50);
    expect(html).toContain(KIND_INFO.commander.name);

    const woodcut = renderBoardInner({
      ...base,
      viewSide: null,
      lang: 'zh',
      showHqInOpen: true,
      pieceSkin: 'woodcut',
    });
    expect(countMatches(woodcut, /class="[^"]*piece--woodcut/g)).toBe(50);
    expect(countMatches(woodcut, /piece--insignia/g)).toBe(0);
    expect(countMatches(woodcut, /class="piece__woodcut-image"/g)).toBe(50);
    const woodcutSources = [...woodcut.matchAll(/class="piece__woodcut-image" src="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(woodcutSources).toHaveLength(50);
    expect(woodcutSources.some((src) => src.includes('-red'))).toBe(true);
    expect(woodcutSources.some((src) => src.includes('-blue'))).toBe(true);
  });

  it('does not expose insignia codes on hidden enemy backs in English mode', () => {
    const html = renderBoardInner({ ...base, viewSide: 'red', lang: 'en' });
    expect(countMatches(html, /class="[^"]*piece--insignia/g)).toBe(25);
    expect(countMatches(html, /class="piece__seal"/g)).toBe(25);
    expect(countMatches(html, /data-kind=/g)).toBe(25);
  });
});
