import { describe, expect, it } from 'vitest';
import { AI_LEVELS } from '../engine/ai';
import { KIND_INFO, KIND_ORDER } from '../engine/pieces';
import {
  COPY,
  LOG_TEXT,
  TIPS,
  aiCopy,
  kindBlurb,
  kindName,
  localize,
  sideChar,
  sideName,
  type Language,
} from './i18n';

/** Structural shape only (keys, leaf types, array lengths) — not translated text. */
function shape(value: unknown): unknown {
  if (Array.isArray(value)) return ['array', value.length, shape(value[0])];
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, shape((value as Record<string, unknown>)[key])]),
    );
  }
  return typeof value;
}

describe('bilingual UI copy', () => {
  it('has complete English metadata for every piece kind and AI level', () => {
    for (const kind of KIND_ORDER) {
      expect(KIND_INFO[kind].nameEn.trim().length, kind).toBeGreaterThan(0);
      expect(KIND_INFO[kind].blurbEn.trim().length, kind).toBeGreaterThan(0);
      expect(KIND_INFO[kind].symbol, kind).toMatch(/^[1-9BMF]$/);
    }
    expect(new Set(KIND_ORDER.map((kind) => KIND_INFO[kind].symbol)).size).toBe(KIND_ORDER.length);
    for (const level of Object.values(AI_LEVELS)) {
      const en = aiCopy(level, 'en');
      expect(en.name.length, level.id).toBeGreaterThan(0);
      expect(en.rank.length, level.id).toBeGreaterThan(0);
      expect(en.tagline.length, level.id).toBeGreaterThan(0);
      expect(en.description.length, level.id).toBeGreaterThan(0);
    }
  });

  it('keeps Chinese and English copy structures in sync', () => {
    expect(shape(COPY.en)).toEqual(shape(COPY.zh));
    expect(shape(LOG_TEXT.en)).toEqual(shape(LOG_TEXT.zh));
    expect(shape(TIPS.en)).toEqual(shape(TIPS.zh));
  });

  it('maps sides and kinds independently for each language', () => {
    const zh: Language = 'zh';
    const en: Language = 'en';
    expect([sideName('red', zh), sideName('blue', zh)]).toEqual(['红方', '蓝方']);
    expect([sideName('red', en), sideName('blue', en)]).toEqual(['Red', 'Blue']);
    expect([sideChar('red', zh), sideChar('blue', zh)]).toEqual(['红', '蓝']);
    expect([sideChar('red', en), sideChar('blue', en)]).toEqual(['R', 'B']);
    expect(kindName('commander', zh)).toBe('司令');
  expect(kindName('commander', en)).toBe('Field Marshal');
    expect(kindBlurb('bomb', en)).toContain('except a flag');
    expect(kindBlurb('bomb', zh)).toContain('同归于尽');
    expect(localize(zh, '中文', 'English')).toBe('中文');
    expect(localize(en, '中文', 'English')).toBe('English');
    expect(COPY.zh.common.languageButton).toBe('EN');
    expect(COPY.en.common.languageButton).toBe('中文');
    expect(COPY.zh.common.switchLanguage).toContain('英文');
    expect(COPY.en.common.switchLanguage).toContain('Chinese');
  });
});
