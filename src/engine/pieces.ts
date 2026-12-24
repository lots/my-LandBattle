/**
 * Piece catalogue — single source of truth for all piece metadata.
 *
 * If you change counts, names, ranks, AI values or blurbs here, check:
 * - `setup.ts` → `randomLayout()` builds its bag from `KIND_INFO` counts;
 * - `rules.ts` → `rankOf()` and `resolveCombat()` implement the actual combat
 *   rules independently (they must agree with `rank` below);
 * - `belief.ts` → uses counts to narrow hidden enemy possibilities;
 * - `boardView.ts`, `app.ts` → render localized names and rule text via
 *   `src/ui/i18n.ts` helpers (`name`/`nameEn`, `blurb`/`blurbEn`, `symbol`).
 *   Keep both language fields and the badge symbol when editing a piece kind.
 */
import type { Kind } from './types';

/** Static metadata for one kind of piece. */
export interface KindInfo {
  kind: Kind;
  /** Chinese display name, e.g. 司令 / 工兵 / 军旗. */
  name: string;
  /**
   * Language-neutral badge shown in the upper-left corner of every face-up
   * tile. Ranked pieces use their comparable strength number (9 strongest …
   * 1 weakest); special pieces use mnemonic letters B(omb) / M(ine) / F(lag).
   * This lets players who cannot read the Chinese names compare pieces.
   */
  symbol: string;
  /** English display name used in legends, ARIA labels and English help. */
  nameEn: string;
  /** Single-character abbreviation (reserved for compact displays). */
  short: string;
  /** How many pieces of this kind each player owns. */
  count: number;
  /** 1 = 工兵 … 9 = 司令. Non-ranked pieces use 0. */
  rank: number;
  /** Rough material value used by the AI. */
  value: number;
  /** Short Chinese rule summary used by the 作战手册 modal. */
  blurb: string;
  /** English rule summary for the bilingual manual. */
  blurbEn: string;
}

/** Display / teaching order: strongest to weakest, then special pieces. */
export const KIND_ORDER: readonly Kind[] = [
  'commander',
  'army',
  'division',
  'brigade',
  'regiment',
  'battalion',
  'company',
  'platoon',
  'engineer',
  'bomb',
  'mine',
  'flag',
];

/** Lookup table for every possible `Kind`. */
export const KIND_INFO: Record<Kind, KindInfo> = {
  commander: {
    kind: 'commander',
    name: '司令',
    symbol: '9',
    nameEn: 'Commander',
    short: '司',
    count: 1,
    rank: 9,
    value: 100,
    blurb: '全军统帅，战力最高。阵亡后己方军旗位置将暴露。',
    blurbEn: 'Supreme commander with the highest battle power. If killed, your flag is revealed.',
  },
  army: {
    kind: 'army',
    name: '军长',
    symbol: '8',
    nameEn: 'Army Commander',
    short: '军',
    count: 1,
    rank: 8,
    value: 82,
    blurb: '仅次于司令的重臣，可横扫师长及以下棋子。',
    blurbEn: 'Second only to the Commander; beats Division Commanders and everything below.',
  },
  division: {
    kind: 'division',
    name: '师长',
    symbol: '7',
    nameEn: 'Division Commander',
    short: '师',
    count: 2,
    rank: 7,
    value: 62,
    blurb: '攻守兼备的中坚力量。',
    blurbEn: 'A balanced core piece — strong in both attack and defense.',
  },
  brigade: {
    kind: 'brigade',
    name: '旅长',
    symbol: '6',
    nameEn: 'Brigade Commander',
    short: '旅',
    count: 2,
    rank: 6,
    value: 46,
    blurb: '可压制团长及以下的来犯之敌。',
    blurbEn: 'Beats Regiment Commanders and everything below.',
  },
  regiment: {
    kind: 'regiment',
    name: '团长',
    symbol: '5',
    nameEn: 'Regiment Commander',
    short: '团',
    count: 2,
    rank: 5,
    value: 35,
    blurb: '灵活的中层战力，进可攻退可守。',
    blurbEn: 'A flexible mid-tier piece — good on offense and defense.',
  },
  battalion: {
    kind: 'battalion',
    name: '营长',
    symbol: '4',
    nameEn: 'Battalion Commander',
    short: '营',
    count: 2,
    rank: 4,
    value: 28,
    blurb: '小心避开敌方大子，专咬软肋。',
    blurbEn: 'Avoid enemy heavyweights; strike where the line is weak.',
  },
  company: {
    kind: 'company',
    name: '连长',
    symbol: '3',
    nameEn: 'Company Commander',
    short: '连',
    count: 3,
    rank: 3,
    value: 21,
    blurb: '以数量取胜的中层棋子。',
    blurbEn: 'A mid-tier piece that wins through numbers.',
  },
  platoon: {
    kind: 'platoon',
    name: '排长',
    symbol: '2',
    nameEn: 'Platoon Commander',
    short: '排',
    count: 3,
    rank: 2,
    value: 15,
    blurb: '身先士卒，可试探敌情。',
    blurbEn: 'Leads from the front and is useful for probing the enemy.',
  },
  engineer: {
    kind: 'engineer',
    name: '工兵',
    symbol: '1',
    nameEn: 'Engineer',
    short: '工',
    count: 3,
    rank: 1,
    value: 17,
    blurb: '铁路拐弯唯一特权，也能拆除地雷。',
    blurbEn: 'The only piece that can turn on railways; also clears mines.',
  },
  bomb: {
    kind: 'bomb',
    name: '炸弹',
    symbol: 'B',
    nameEn: 'Bomb',
    short: '炸',
    count: 2,
    rank: 0,
    value: 42,
    blurb: '与任何敌子（军旗除外）同归于尽。不可布于第一排。',
    blurbEn: 'Destroys any opposing piece except a flag. Cannot start on the front row.',
  },
  mine: {
    kind: 'mine',
    name: '地雷',
    symbol: 'M',
    nameEn: 'Mine',
    short: '雷',
    count: 3,
    rank: 0,
    value: 25,
    blurb: '不可移动，仅工兵可排。布阵时须放在最后两排。',
    blurbEn: 'Immobile; only an Engineer can clear it. Must start in the last two rows.',
  },
  flag: {
    kind: 'flag',
    name: '军旗',
    symbol: 'F',
    nameEn: 'Flag',
    short: '旗',
    count: 1,
    rank: 0,
    value: 0,
    blurb: '不可移动，必须放在己方大本营。被夺取即告负。',
    blurbEn: 'Immobile; must occupy your headquarters. Its capture loses the game.',
  },
};

/** Alias kept as a convenient `readonly Kind[]` list. */
export const ALL_KINDS: readonly Kind[] = KIND_ORDER;

/**
 * Whether a piece may ever move. Mines and the flag are permanently immobile;
 * pieces sitting in headquarters are additionally pinned by `rules.ts`.
 */
export function isMobileKind(kind: Kind): boolean {
  return kind !== 'mine' && kind !== 'flag';
}

/**
 * True for the nine ranked pieces that take part in Modern Rules health
 * battles. Bombs, mines and the flag are "special" and keep their Classic
 * behaviour (mutual destruction / mine rules / flag capture).
 */
export function isRegularCombatKind(kind: Kind): boolean {
  return KIND_INFO[kind].rank > 0;
}

/**
 * Base ability from 军种2.md: 司令 100, 军长 90, …, 工兵 20. Since the
 * Classic `rank` is 1 (工兵) … 9 (司令), modern level is `rank + 1` and ability
 * is `(rank + 1) * 10`. This is NOT the AI material `value` (which is tuned
 * separately for evaluation). Special pieces return 0 because they never use
 * health combat.
 */
export function abilityOf(kind: Kind): number {
  return KIND_INFO[kind].rank > 0 ? (KIND_INFO[kind].rank + 1) * 10 : 0;
}

/**
 * Modern Rules display level from 军种2.md: 司令 10, 军长 9, …, 工兵 2.
 * Internally the Classic rank remains 9…1; Modern level is rank + 1. Special
 * pieces have no level and return 0. (R8: no change to level.)
 */
export function modernLevelOf(kind: Kind): number {
  const rank = KIND_INFO[kind].rank;
  return rank > 0 ? rank + 1 : 0;
}

/** Builds a fresh 25-piece bag for one side in KIND_ORDER order. */
export function createFullBag(): Kind[] {
  const bag: Kind[] = [];
  for (const kind of KIND_ORDER) {
    for (let i = 0; i < KIND_INFO[kind].count; i++) bag.push(kind);
  }
  return bag;
}

/** 25 pieces per side; constants are shared by setup/tests/AI. */
export const TOTAL_PIECES_PER_SIDE = 25;
export const TOTAL_PIECES = TOTAL_PIECES_PER_SIDE * 2;
