/**
 * Bilingual UI copy (简体中文 / English).
 *
 * - `Language` and the persistence helpers are shared by the controller and
 *   board renderer. The language preference is stored in localStorage under
 *   `luzhanqi-lang`; fresh sessions default to Chinese to preserve the
 *   original game's copy and all existing tests.
 * - Static UI strings live in `COPY[language]`. Dynamic text that needs both
 *   languages at the same time (battle log history) uses functions or the
 *   `localize()` helper at its call site.
 * - Game-rule metadata (piece names/blurbs, AI level copy, setup-swap hints)
 *   carries English fields next to the Chinese ones so every language view
 *   reads the same source of truth.
 */
import type { AILevel } from '../engine/ai';
import { KIND_INFO } from '../engine/pieces';
import type { Kind, Side } from '../engine/types';

export type Language = 'zh' | 'en';
export const LANG_STORAGE_KEY = 'luzhanqi-lang';

export function isLanguage(value: unknown): value is Language {
  return value === 'zh' || value === 'en';
}

/** Reads the saved language preference; falls back to Chinese. */
export function loadLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    return isLanguage(saved) ? saved : 'zh';
  } catch {
    return 'zh';
  }
}

export function saveLanguage(lang: Language): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    /* storage unavailable: the in-memory language still switches */
  }
}

export function htmlLang(lang: Language): string {
  return lang === 'en' ? 'en' : 'zh-CN';
}

/** Pick the string for the active UI language. */
export function localize(lang: Language, zh: string, en: string): string {
  return lang === 'en' ? en : zh;
}

export function kindName(kind: Kind, lang: Language): string {
  const info = KIND_INFO[kind];
  return lang === 'en' ? info.nameEn : info.name;
}

export function kindBlurb(kind: Kind, lang: Language): string {
  const info = KIND_INFO[kind];
  return lang === 'en' ? info.blurbEn : info.blurb;
}

export function sideName(side: Side, lang: Language): string {
  if (lang === 'en') return side === 'red' ? 'Red' : 'Blue';
  return side === 'red' ? '红方' : '蓝方';
}

export function sideChar(side: Side, lang: Language): string {
  if (lang === 'en') return side === 'red' ? 'R' : 'B';
  return side === 'red' ? '红' : '蓝';
}

/** English/Chinese AI display copy, selected from the same `AI_LEVELS` entry. */
export function aiCopy(level: AILevel, lang: Language): {
  name: string;
  rank: string;
  tagline: string;
  description: string;
} {
  return lang === 'en'
    ? { name: level.nameEn, rank: level.rankEn, tagline: level.taglineEn, description: level.descriptionEn }
    : { name: level.name, rank: level.rank, tagline: level.tagline, description: level.description };
}

/** Rotating one-line tips shown in the left sidebar; index derived from moveNo. */
export const TIPS: Record<Language, readonly string[]> = {
  zh: [
    '铁路之上，直行不限步数；工兵却能拐弯穿行。',
    '行营是安全岛，敌军不能攻击营中棋子，但你可以从营中出击。',
    '炸弹不与军旗同归于尽：炸旗，亦算夺旗。',
    '司令阵亡，己方军旗便会暴露位置——大将不可轻动。',
    '地雷只惧工兵；用大子硬闯雷区，只会折损战力。',
    '大本营中的棋子无法移动，布阵时请三思。',
    '试探、判断、取舍：暗棋的胜负，往往在碰撞之外。',
  ],
  en: [
    'On railways, most pieces slide any distance in a straight line — but Engineers can turn.',
    'Camps are safe islands: enemies cannot attack inside, but you can strike out from one.',
    'A bomb does not spare the enemy flag: bombing the flag still captures it.',
    'When your Field Marshal dies, your flag is exposed — never risk your Field Marshal lightly.',
    'Only an Engineer clears a landmine; feeding heavy pieces to a landmine only wastes strength.',
    'Pieces in a headquarters can never move again — choose carefully during deployment.',
    'Probe, read, decide: hidden play is often won away from the clash.',
  ],
};

const zh = {
  common: {
    close: '关闭',
    cancel: '取消',
    soundMute: '关闭音效',
    soundUnmute: '开启音效',
    backHome: '返回首页',
    switchLanguage: '切换为英文',
    languageButton: 'EN',
  },
  brandTitle: '陆战军棋',
  brandSubtitle: 'LAND BATTLE CHESS',
  brandSeal: '军',
  ruleset: {
    classic: '经典规则',
    modern: '现代规则',
    classicShort: '经典',
    modernShort: '现代',
  },
  home: {
    navAria: '主导航',
    manual: '作战手册',
    startGame: '开始对弈',
    eyebrow: '经典军棋 · 暗棋对弈',
    heroAria: '陆战军棋',
    heroLine1: '陆战',
    heroLine2: '军棋',
    lede: '方寸沙场，一子千钧。<br>于迷雾中洞察敌情，于无声处夺取军旗。',
    localKicker: '人人对战 · 联机',
    localDesc: '异地联机 · 昵称 · 旁观',
    underConstruction: '施工中 · Under construction',
    localUnavailable: '双人对弈正在施工中，暂未开放，请先试试人机对战。',
    aiKicker: '人机对战',
    aiDesc: '三档难度 · 暗棋博弈',
    replayKicker: '棋谱回放',
    replayDesc: '读取 .lzq 记录 · 双方明棋 · 仅限观看',
    readManual: '先读一遍作战手册',
    noLogin: '无需登录',
    localInstant: '本地即开即玩',
    stageChipOne: '暗棋 · 运筹帷幄',
    stageChipTwo: '兵不厌诈',
    scrollHint: '沙场秋点兵',
    footerPure: '纯前端打造',
    footerModes: '单人 vs AI · 异地人人对战 · 棋谱回放',
    reelLabel: '战地影像',
    reelTitles: ['迫击炮阵地', '坦克中弹', '航弹轰炸', '黄昏炮击', '弹药库殉爆'],
  },
  online: {
    entryTitle: '人人对战 · 异地联机',
    entryDesc: '和另一台设备上的棋手对弈。玩家须先取一个绰号；不填绰号也可以直接进入旁观席。',
    nickLabel: '你的绰号',
    nickPlaceholder: '输入绰号，或从下方名将录中点选',
    nickHint: '玩家必须提供绰号（最多 24 个字符）；留空则只能旁观。',
    generalsLabel: '二战名将名录',
    generalsHint: '点击即可选用，也可以直接输入自己的绰号。',
    enterAsPlayer: '以玩家身份进入大厅',
    enterAsSpectator: '不填绰号 · 进入旁观席',
    noNicknameNote: '无名旁观者可以选择任意进行中的棋局观看：双方棋子全部明示，唯独大本营内的棋子保持暗置。',
    lobbyTitle: '联机大厅 · Game01–Game99',
    lobbyPlayerBadge: '玩家',
    lobbySpectatorBadge: '旁观席',
    lobbySpectator: '未署名旁观者',
    back: '更换身份',
    lobbyConnecting: '正在连接联机大厅…',
    lobbyConnectFailed: '联机服务暂时不可用，请检查网络后重试。',
    retry: '重新连接',
    connected: '已连接',
    lobbyLive: (n: number) => `进行中 ${n} 局`,
    slotFreePlayer: '空闲 · 在此开局（红方）',
    slotFreeSpectator: '暂无对局',
    slotWaiting: '红方等待蓝方 · 加入',
    slotJoinBadge: '可加入',
    slotWaitingSpectator: '等待蓝方 · 尚未开战',
    slotPlayingPlayer: '对局中 · 点击旁观',
    slotPlayingSpectator: '正在对战 · 点击旁观',
    slotSetting: '布阵中…',
    slotOver: '对局结束 · 回看',
    quickStartNote: '联机对战使用随机阵型直接开局，你执红方先行。点击空闲棋盘即可创建 Game。',
    noLiveGames: '未填写绰号的访客是旁观者。请选择任意正在进行的棋局：双方棋子明示，大本营除外。',
    hosting: (gameId: string) => `正在创建 ${gameId}…`,
    joining: (gameId: string) => `正在加入 ${gameId}…`,
    watching: (gameId: string) => `正在连接 ${gameId} 旁观席…`,
    hostFailed: '创建房间失败：该棋盘已被占用或联机服务不可用。',
    joinFailed: '加入失败：房间已关闭、已满或联机服务不可用。',
    watchFailed: '无法观看：对局尚未开始或已关闭。',
    notStarted: '这局还没开始，暂时不能旁观。',
    blueJoined: (name: string) => `${name} 已入座 · 对局开始，红方先行。`,
    roomClosed: '房主已关闭房间。',
    opponentLeft: '对手已离开房间。',
    invalidNickname: '玩家需要先填写或点选一个绰号。',
    nicknameTaken: '这个绰号已被其他玩家选用，请换一个。',
    waitingNick: '等待入座',
    waitingBlueTitle: '等待蓝方入座',
    waitingBlueText: '你的随机阵型已经就绪。保持此页面打开，等待蓝方从联机大厅加入这盘 Game。',
    waitingBlueShort: '等待蓝方加入',
    spectatorTitle: '旁观模式',
    spectatorHint: '双方棋子全部明示，但大本营内的棋子保持暗置。',
    leaveTitle: '离开联机对局？',
    leaveMessage: '离开后房间会关闭或通知对手。确定要退出吗？',
  },
  topbar: {
    statusSetup: (side: string) => `布阵阶段 · ${side}`,
    statusOver: '对局结束',
    statusTurn: (side: string, move: number) => `${side}行棋 · 第 ${move} 手`,
    modeAi: (rule: string, level: string) => `人机 · ${rule} · ${level}`,
    modeLocal: (rule: string, visibility: string) => `双人 · ${rule} · ${visibility}`,
    modeOnline: (gameId: string, red: string, blue: string) => `${gameId} · ${red} vs ${blue}`,
    open: '明棋',
    hidden: '暗棋',
    manual: '手册',
    restart: '重开',
    exit: '退出',
    ariaHome: '返回首页',
  },
  underBoard: {
    setup: (side: string, rule: string) => `${side}布阵中 · ${rule}`,
    swapHint: '点击两枚己方棋子即可互换位置',
    ai: '暗棋对弈 · 敌方暗子按「交战亮子」选项决定是否公开',
    hidden: '暗棋对弈 · 轮流查看己方棋子，交战亮子可选（默认不亮子）',
    open: '明棋对弈 · 双方棋子全部明示',
    replay: '棋谱回放 · 双方明棋 · 仅限观看',
  },
  curtain: {
    kickerTurn: '暗棋 · 轮流查看',
    titleTurn: (side: string) => `轮到${side}`,
    textTurn: (side: string) => `请将设备交给${side}玩家，确认对方无法看到屏幕后再继续。`,
    buttonTurn: (_side: string, sideCh: string) => `${sideCh}方就位 · 查看棋盘`,
    kickerSetup: '布阵交接',
    titleSetup: (side: string) => `请${side}布阵`,
    textSetup: (side: string) => `红方已布阵完毕。请将设备交给${side}玩家，开始布置己方兵力。`,
    buttonSetup: (_side: string, sideCh: string) => `${sideCh}方就位 · 开始布阵`,
    kickerStart: '战斗开始',
    titleStart: (side: string) => `请${side}先行`,
    textStart: '双方布阵完毕，战鼓已响。请将设备交给先手玩家。',
    buttonStart: (_side: string, sideCh: string) => `${sideCh}方就位 · 开始行棋`,
    note: '请确保他人看不到屏幕，再揭开棋盘',
  },
  setup: {
    opponentHuman: (side: string) => `${side}玩家`,
    descAi: (opponent: string) =>
      `以静制动。你的对手是「${opponent}」，它不会偷看你的暗子。`,
    descHidden: '暗棋布阵：轮流布置，只有自己能看到己方棋子。',
    descOpen: '明棋布阵：开局后双方棋子全部明示，适合推演与教学。',
    modernHint:
      '<p class="setup-rule-hint"><strong>现代规则</strong> · 战力随机浮动，生命受损可退守行营疗伤。</p>',
    classicHint:
      '<p class="setup-rule-hint"><strong>经典规则</strong> · 军衔压制，同级同归于尽。</p>',
    title: (side: string) => `${side}布阵`,
    steps: ['点击一枚己方棋子', '再点另一枚己方棋子，互换位置', '满意后确认布阵'],
    stepMarks: ['壹', '贰', '叁'],
    shuffle: '随机布阵',
    confirm: '确认布阵 · 开战',
    tip: '军旗与军衔可互换，但必须遵守布阵规则。',
    quoteHtml: '兵者，诡道也。<br>藏于九地之下，动于九天之上。',
    quoteSource: '— 《孙子兵法》',
    quickTitle: '布阵要诀',
    quickFlagTitle: '军旗',
    quickFlagText: '必须藏于己方大本营',
    quickMineTitle: '地雷',
    quickMineText: '只能放在己方最后两排',
    quickBombTitle: '炸弹',
    quickBombText: '不可放在第一排（前线）',
    quickCampTitle: '行营',
    quickCampText: '布阵时必须留空',
    troopsTitle: '兵力配置',
    troopsPerSide: '每方 25 枚',
  },
  player: {
    redYou: '红方 · 你',
    redHuman: '红方玩家',
    blueHuman: '蓝方玩家',
    waitingNick: '等待入座',
    blueAi: (name: string) => `蓝方 · ${name}`,
    roleRed: '守旗待敌 · 运筹帷幄',
    roleBlue: '厉兵秣马 · 伺机而动',
    thinking: '推演中…',
    badgeThink: '思',
    badgeMove: '行',
    badgeSetup: '布',
    aliveTitle: '存活棋子',
  },
  battle: {
    titleOver: '对局结束',
    hintOver: '硝烟散尽，胜负已分。',
    titleAiThinking: '蓝方推演中…',
    hintAiThinking: '对手正在衡量每一步的得失。',
    titleYourMove: '轮到你落子',
    hintYourMove: '点击己方棋子，金点可走，红环可攻。',
    titleTurn: (side: string) => `${side}行棋`,
    hintHidden: '只有你能看到己方棋子。',
    hintOpen: '明棋对弈，落子无悔。',
    selected: (nameWithHp: string) => `已选 · ${nameWithHp}`,
    moveCount: (n: number) => `可行动 ${n} 处`,
    cycleHint: ' · 再点行营换子',
    abilityTitle: (level: number, ability: number, health: number) =>
      `等级 ${level} · 能力 ${ability} · 当前生命 ${health}%`,
    moveLabel: (n: number) => `第 ${n} 手`,
    resign: '认输',
    redeploy: '重新布阵',
    sayingTag: '军争箴言',
    logEmpty: '战鼓未响，静候第一手棋。',
    logTitle: '战场纪要',
    logCount: (n: number) => `${n} 手`,
    logAria: '战场纪要',
    quickTitle: '行棋提示',
    quickHintAi: '敌方棋子按「交战亮子」选项决定是否公开；默认交战后双方仍保持暗置。',
    quickHintHidden: '每次行动后请交接设备；己方棋子与已亮明的敌子会保持可见。',
    quickHintOpen: '点击己方棋子查看可落点：金点为空位，红环为可攻击的敌子。',
    modernHelp:
      '现代规则：战力 = 能力×当前生命%×随机数；胜者无损，败者按战力差×随机数扣血。防守方低于30%自动退守己方行营并可与营中己方棋子叠放；玩家主动走子只能进入空行营。行营免战，生命高于50%才能出战，每整回合恢复5%。',
    saveRecord: '保存棋谱',
    savedRecord: '棋谱已保存。',
    saveRecordFailed: '无法生成棋谱文件。',
    badgeHelp:
      '符号徽记位于大标签下方：9 司令（最强）… 1 工兵（最弱）· B 炸弹 · M 地雷 · F 军旗。',
  },
  replay: {
    topbar: (rule: string, file: string) => `棋谱回放 · ${rule} · ${file}`,
    status: (ply: number, total: number) => `回放 · 第 ${ply} / ${total} 手`,
    statusStart: '回放 · 开局',
    statusEnd: '回放 · 终局',
    title: '棋谱回放',
    hint: '读取已保存的 LZQ 棋谱，仅用于回看；双方棋子全部明示，不能落子。',
    viewOnly: '观看模式 · 不可操作',
    controlsAria: '棋谱回放控制',
    play: '播放',
    pause: '暂停',
    prev: '上一步',
    next: '下一步',
    start: '回到开局',
    end: '跳到终局',
    recordTag: '记录',
    autoNote: '自动播放会在每步动画结束后继续',
    finishedHint: '回放结束 · 可停留查看终局，或选择另一份棋谱继续观看。',
    chooseAnother: '选择另一份棋谱',
    loadError: '无法读取棋谱：文件无效、已损坏，或不是受支持的 LZQ 棋谱。',
    playerBadge: '棋谱回放',
    players: (red: string, blue: string) => `红方：${red} · 蓝方：${blue}`,
  },
  options: {
    localTitle: '双人对弈',
    localDesc: '同一台设备，两位棋手轮流落子。选择你们喜欢的作战方式。',
    classicBadge: '经典推荐',
    hiddenTitle: '暗棋 · 迷雾博弈',
    hiddenText:
      '轮流查看棋盘，只有己方与已亮明的棋子可见。布阵、试探、研判，是最原汁原味的军棋体验。',
    hiddenTags: ['回合交接幕布', '交战亮子可选', '司令阵亡亮旗'],
    hiddenCta: '进入布阵',
    openTitle: '明棋 · 沙盘推演',
    openText: '双方棋子全部明示，专注棋路与吃子关系。适合刚接触军棋的新手，也适合切磋布局。',
    openTags: ['全局明示', '快速上手'],
    openCta: '进入布阵',
    localFootnote: (rule: string) =>
      `当前规则：${rule}。两位玩家将依次轮流布阵；确认后即可开始对局。`,
    aiTitle: '人机对战',
    aiDesc:
      '执红方御敌，蓝方由 AI 执掌。它只依据你已暴露的棋子与合理的推断落子——不会偷看你的暗子。',
    featuredBadge: '均衡之选',
    challengeCta: '挑战',
    aiFootnote: (rule: string) =>
      `当前规则：${rule}。你是红方，先手布阵并先行。人机对战固定采用暗棋视野。`,
    rulesetAria: '选择规则版本',
    classicTagline: '军衔吃子 · 单子行营 · 原汁原味',
    modernTagline: '生命值 · 随机战力 · 行营叠子疗伤',
    revealTitle: '交战亮子',
    revealAria: '交战亮子设置',
    revealDefault: '默认',
    revealOptional: '可选',
    revealOff: '不亮子',
    revealOffHint: '交战后双方身份保持暗置；司令阵亡仍会亮旗。',
    revealOn: '亮子',
    revealOnHint: '交战后双方身份公开。',
  },
  confirm: {
    leaveTitle: '离开当前对局？',
    leaveMessage: '未完成的棋局不会保存，双方将回到首页。',
    leaveConfirm: '离开对局',
    newTitle: '重新开始？',
    newMessageAi: '将以相同难度重新布阵，当前棋局作废。',
    newMessageLocal: '将以相同规则重新布阵，当前棋局作废。',
    newConfirm: '重新开局',
    resignTitle: '确定认输？',
    resignMessageAi: '认输后本局直接判负，不再显示确认。',
    resignMessageLocal: '认输后本局直接判负，胜者属于对方。',
    resignConfirm: '认输',
  },
  rules: {
    title: '作战手册',
    desc: '陆战军棋：双方各执二十五子，逐鹿沙场，先夺对方军旗者胜。开始前可在模式选择框切换「经典规则」或「现代规则」。',
    versionNote: '01–04 为经典规则；现代规则下，未与 05 冲突的部分继续适用，冲突时以 05 为准。',
    seal: ['兵', '法'],
    section01: '棋子与战力 · 经典',
    section02: '行棋与地形 · 通用',
    section03: '布阵规则 · 通用',
    section04: '暗棋与胜负 · 通用',
    section05: '现代规则 · 生命与行营',
    section01Bullets: [
      '<strong>大吃小</strong>：军衔较高者胜；<strong>同级</strong>相遇，同归于尽。',
      '<strong>军旗</strong>：不可移动，须置于大本营；被任意敌子攻击即告负。',
      '<strong>炸弹</strong>：与任何非军旗敌子同归于尽；炸旗同样算夺旗。',
      '<strong>地雷</strong>：不可移动，只有<strong>工兵</strong>能排除；炸弹与地雷同归于尽；其余棋子攻击地雷皆阵亡。地雷可以布在最后两排。',
      '<strong>司令</strong>：最高统帅。阵亡后，己方军旗自动亮明位置。',
    ],
    section02Bullets: [
      '<strong>公路</strong>（细线）：每次沿连线走一格。行营与周围斜向相连。',
      '<strong>铁路</strong>（粗虚线）：无阻挡时，可沿直线任意前进；<strong>不能转弯</strong>。',
      '<strong>工兵</strong>：在铁路上可自由转弯，是唯一能走“铁路拐角”的棋子。',
      '<strong>行营</strong>（圆圈）：营中棋子不可被攻击。经典规则每个行营只能容纳一枚棋子且可正常走出；现代规则中，玩家主动走子只能进入空行营，但低血自动退守可以与营中己方棋子叠放并疗伤，详见 05。',
      '<strong>大本营</strong>（深色方框）：进入或初始放在其中的棋子均不可移动；军旗只能放在此处。',
      '<strong>地雷、军旗</strong>不可移动；任何棋子不得攻击己方棋子。',
    ],
    section03Bullets: [
      '每方 25 枚棋子，摆满己方除 5 个行营外的所有兵站与大本营。',
      '<strong>军旗</strong>必须放在己方两座大本营之一。',
      '<strong>地雷</strong>只能布置在己方最后两排。',
      '<strong>炸弹</strong>不可布置在第一排（前线）。',
      '行营在布阵时必须留空。',
      '布阵时可点击两枚己方棋子交换，但交换后的阵型须依然合法。',
    ],
    section04Bullets: [
      '暗棋模式下，对方未亮明的棋子只显示背面；己方棋子始终可见。',
      '<strong>交战亮子（可选项）</strong>：开局时可选「亮子」或「不亮子」，默认「不亮子」；选「亮子」时，参战双方的真实身份在交战后公开（包括阵亡者）；选「不亮子」时，交战后双方继续保持暗置（司令阵亡仍会亮旗）。',
      '红方先行，双方轮流各走一步。认输即判负。',
      '<strong>夺旗</strong>：夺取对方军旗立即获胜。',
      '<strong>困毙</strong>：轮到一方时若没有任何合法步，则该方判负。',
      '<strong>和棋</strong>：连续 160 个半回合（双方各 80 步）没有发生战斗，判为和棋。',
    ],
    section05Left: [
      '<strong>适用与不变项</strong>：选择「现代规则」时启用。布阵、走法、工兵铁路拐弯与排雷、炸弹/地雷/军旗的特殊规则、司令阵亡亮旗、交战亮子选项、夺旗与困毙等均与经典相同。',
      '<strong>等级与能力</strong>：常规棋子能力为 司令100、军长90、师长80、旅长70、团长60、营长50、连长40、排长30、工兵20（对应等级10至2，R8 不变）。炸弹、地雷、军旗无生命值，保持特殊规则。',
      '<strong>战斗值</strong>：每个常规棋子初始生命100%。交战双方各取一个介于 0 与 1 之间（不含0，可含1）的随机数 r；战斗值 = 能力 × 当前生命% × r。战斗值较高者胜。',
      '<strong>伤害</strong>：胜者不损失生命；败者失去「双方战斗值之差 × 另一个随机数（0,1]」的生命（四舍五入到整数百分比，至少1点），最低降到0%。双方随机值恰好相等时视为平局，双方均按并列战斗值扣血。',
    ],
    section05Right: [
      '<strong>防守方结算</strong>：生命≤0%阵亡，胜方进入其格（攻方胜时）；生命1–29%时自动退往最近的己方半场行营，攻方进占退出的战斗格；生命≥30%时留在原地，攻方也留在原位。',
      '<strong>攻击方结算</strong>：攻击方落败只扣生命，不撤退；即使低于50%仍可继续移动与攻击（战斗值按当前生命计算），生命≤0%才阵亡。胜方在防守方阵亡或退守行营时进占其位置；平局时按上面的特殊约定处理。',
      '<strong>行营（现代）</strong>：只有己方半场的5个行营可以进入。<strong>玩家主动走子进入行营时，该行营必须为空</strong>；只有防守方生命降到1–29%触发的<strong>自动退守</strong>可以进入已有己方棋子的行营，因此行营内可以叠放多枚己方棋子。营中棋子不能被攻击、不参加战斗。常规棋子生命值高于50%才能离开行营或从行营发动攻击；恰好50%或更低时只能留营疗伤。炸弹等特殊棋子按原规则可正常行动。',
      '<strong>疗伤</strong>：每完成一个完整回合（红方、蓝方各行动一次，即蓝方走完后），所有停在行营中的常规棋子恢复5%生命，上限100%，在无子可动/和棋判定前结算。行营中的棋子每被点击一次可循环切换同营其他可出战棋子。',
    ],
    insigniaTitle:
      '<strong>棋子徽章与符号对照</strong> — 所有明子使用军种徽章皮肤：中文模式的大标签为棋名（司令…军旗），English 模式为参考代码（FM、GEN、MG、BG、COL、MAJ、CPT、LT、ENG、B、M、FLG）；下方符号徽记为 <b>9</b> 司令（最强）… <b>1</b> 工兵（最弱）· <b>B</b> 炸弹 · <b>M</b> 地雷 · <b>F</b> 军旗。',
    insigniaAria: '棋子徽章与符号对照',
    legendSummary: '棋子图鉴',
    legendSub: '12 种棋子，每方 25 枚',
    note: '各地军棋细则略有差异，本作采用常见网络军棋规则。人机对战中，AI 依据已公开信息进行概率推演，不会读取隐藏棋子的真实身份。',
    closeButton: '读完手册 · 奔赴沙场',
  },
  gameover: {
    titleVictory: '大获全胜',
    sealWin: '胜',
    drawTitle: '棋逢对手',
    sealDraw: '和',
    drawDesc: '双方久战不下，握手言和。',
    defeatTitle: '惜败一局',
    sealLose: '败',
    defeatDesc: (ai: string) => `蓝方「${ai}」技高一筹。重整旗鼓，再来一局。`,
    aiVictoryDesc: (ai: string) => `你击败了蓝方「${ai}」，夺得军旗！`,
    localVictoryTitle: (side: string) => `${side}获胜`,
    localVictoryDesc: (side: string) => `${side}棋高一着，成功夺取对方军旗。`,
    resignDesc: (side: string) => `${side}获胜 · 对方认输`,
    noMovesDesc: (side: string) => `${side}获胜 · 对方无子可动`,
    drawByRuleDesc: '双方 160 个半回合无吃子，依规则判和。',
    labelYouRed: '我方 · 红方',
    labelRed: '红方',
    labelEnemyBlue: '敌方 · 蓝方',
    labelBlue: '蓝方',
    alive: '存活',
    moveLabel: (n: number) => `第 <em>${n}</em> 手`,
    deadCount: (n: number) => `${n} 枚棋子阵亡`,
    goHome: '返回首页',
    rematch: '再战一局',
    footer: '本局棋盘上的棋子已全部亮明',
  },
  modal: {
    cancel: '取消',
  },
};

export type UiCopy = typeof zh;

const en: UiCopy = {
  common: {
    close: 'Close',
    cancel: 'Cancel',
    soundMute: 'Mute sound',
    soundUnmute: 'Unmute sound',
    backHome: 'Back to home',
    switchLanguage: 'Switch to Chinese',
    languageButton: '中文',
  },
  brandTitle: 'Land Battle Chess',
  brandSubtitle: 'LUZHANQI · FIELD COMMAND',
  brandSeal: '军',
  ruleset: {
    classic: 'Classic Rules',
    modern: 'Modern Rules',
    classicShort: 'Classic',
    modernShort: 'Modern',
  },
  home: {
    navAria: 'Main navigation',
    manual: 'Field Manual',
    startGame: 'Start a Game',
    eyebrow: 'Classic Luzhanqi · Open & Hidden Play',
    heroAria: 'Land Battle Chess',
    heroLine1: 'Land',
    heroLine2: 'Battle',
    lede: 'A board of battlefields, every piece a heavy weight.<br>Read the fog, seize the moment, and take the flag.',
    localKicker: 'Man-vs-Man · Online',
    localDesc: 'Different devices · Nicknames · Spectating',
    underConstruction: 'Under construction',
    localUnavailable: 'Local two-player is under construction. Try a game against the AI for now.',
    aiKicker: 'Versus AI',
    aiDesc: 'Three levels · Hidden play',
    replayKicker: 'Record Replay',
    replayDesc: 'Load .lzq record · open board · watch only',
    readManual: 'Read the Field Manual',
    noLogin: 'No sign-in',
    localInstant: 'Local · instant play',
    stageChipOne: 'Hidden play · plan ahead',
    stageChipTwo: 'Deception wins',
    scrollHint: 'Review the army',
    footerPure: 'Vanilla front end',
    footerModes: 'Solo vs AI · online man-vs-man · record replay',
    reelLabel: 'Field reel',
    reelTitles: ['Mortar strike', 'Tank hit', 'Aerial bomb', 'Dusk barrage', 'Ammo dump'],
  },
  online: {
    entryTitle: 'Man-vs-Man · Online Duel',
    entryDesc: 'Play against a commander on another device. A nickname is required to play; leave it blank to enter as a spectator.',
    nickLabel: 'Your nickname',
    nickPlaceholder: 'Type a nickname, or pick a WWII commander below',
    nickHint: 'Players need a nickname (up to 24 characters). Leave it empty to watch only.',
    generalsLabel: 'WWII commanders',
    generalsHint: 'Click one to use it, or type your own nickname above.',
    enterAsPlayer: 'Enter lobby as a player',
    enterAsSpectator: 'Skip nickname · Watch as spectator',
    noNicknameNote: 'A spectator without a nickname can choose any live game: both sides are visible except pieces inside Headquarters.',
    lobbyTitle: 'Online lobby · Game01–Game99',
    lobbyPlayerBadge: 'Player',
    lobbySpectatorBadge: 'Spectator',
    lobbySpectator: 'Anonymous spectator',
    back: 'Change identity',
    lobbyConnecting: 'Connecting to the online lobby…',
    lobbyConnectFailed: 'The online service is unavailable. Check your connection and retry.',
    retry: 'Reconnect',
    connected: 'Connected',
    lobbyLive: (n: number) => `${n} live`,
    slotFreePlayer: 'Free · Host here (Red)',
    slotFreeSpectator: 'No game',
    slotWaiting: 'Red waiting for Blue · Join',
    slotJoinBadge: 'JOIN',
    slotWaitingSpectator: 'Waiting for Blue · not started',
    slotPlayingPlayer: 'In play · click to watch',
    slotPlayingSpectator: 'Live · click to watch',
    slotSetting: 'Setting up…',
    slotOver: 'Finished · review',
    quickStartNote: 'Online games start immediately with random deployments. You play Red and move first. Click a free board to create a Game.',
    noLiveGames: 'Visitors without a nickname are spectators. Choose any live game: all pieces are visible except those in Headquarters.',
    hosting: (gameId: string) => `Creating ${gameId}…`,
    joining: (gameId: string) => `Joining ${gameId}…`,
    watching: (gameId: string) => `Connecting to ${gameId} as spectator…`,
    hostFailed: 'Could not create the room: that board is taken or the service is unavailable.',
    joinFailed: 'Could not join: the room is closed, full, or the service is unavailable.',
    watchFailed: 'Cannot watch: the game has not started or has closed.',
    notStarted: 'This game has not started yet, so it cannot be watched.',
    blueJoined: (name: string) => `${name} has taken the Blue seat · Red moves first.`,
    roomClosed: 'The host closed the room.',
    opponentLeft: 'The opponent left the room.',
    invalidNickname: 'A player needs to enter or pick a nickname first.',
    nicknameTaken: 'That nickname is already taken by another player. Please choose another.',
    waitingNick: 'Waiting…',
    waitingBlueTitle: 'Waiting for Blue',
    waitingBlueText: 'Your random deployment is ready. Keep this page open while Blue joins this Game from the online lobby.',
    waitingBlueShort: 'Waiting for Blue',
    spectatorTitle: 'Spectator mode',
    spectatorHint: 'All pieces are revealed except the ones inside Headquarters.',
    leaveTitle: 'Leave the online match?',
    leaveMessage: 'Leaving closes the room or notifies your opponent. Are you sure?',
  },
  topbar: {
    statusSetup: (side: string) => `Deployment · ${side}`,
    statusOver: 'Game over',
    statusTurn: (side: string, move: number) => `${side} to move · Move ${move}`,
    modeAi: (rule: string, level: string) => `VS AI · ${rule} · ${level}`,
    modeLocal: (rule: string, visibility: string) => `Local · ${rule} · ${visibility}`,
    modeOnline: (gameId: string, red: string, blue: string) => `Online · ${gameId} · ${red} vs ${blue}`,
    open: 'Open',
    hidden: 'Hidden',
    manual: 'Manual',
    restart: 'Restart',
    exit: 'Exit',
    ariaHome: 'Back to home',
  },
  underBoard: {
    setup: (side: string, rule: string) => `${side} deployment · ${rule}`,
    swapHint: 'Click one of your pieces, then another, to swap them',
    ai: 'Hidden play · enemy identities follow the Combat reveal setting (default: do not reveal)',
    hidden: 'Hidden play · pass the device; combat reveal is optional (default: off)',
    open: 'Open play · every piece is visible',
    replay: 'Record replay · open board · watch only',
  },
  curtain: {
    kickerTurn: 'Hidden play · pass and peek',
    titleTurn: (side: string) => `${side}'s turn`,
    textTurn: (side: string) =>
      `Hand the device to ${side}. Make sure no one else can see the screen, then continue.`,
    buttonTurn: (side: string) => `${side} ready · View board`,
    kickerSetup: 'Deployment hand-off',
    titleSetup: (side: string) => `${side}: deploy your army`,
    textSetup: (side: string) =>
      `Red has finished deployment. Hand the device to ${side} to deploy their forces.`,
    buttonSetup: (side: string) => `${side} ready · Deploy`,
    kickerStart: 'Battle begins',
    titleStart: (side: string) => `${side} moves first`,
    textStart: 'Both armies are ready. Hand the device to the first player.',
    buttonStart: (side: string) => `${side} ready · Start playing`,
    note: 'Make sure nobody else can see the screen before uncovering the board',
  },
  setup: {
    opponentHuman: (side: string) => `${side} player`,
    descAi: (opponent: string) =>
      `Wait for the right moment. Your opponent is “${opponent}”; it will not peek at your hidden pieces.`,
    descHidden: 'Hidden deployment: take turns placing pieces; only you can see your own army.',
    descOpen: 'Open deployment: both armies are fully visible. Great for learning and theory.',
    modernHint:
      '<p class="setup-rule-hint"><strong>Modern Rules</strong> · Random battle power and wounded pieces who retreat to camps for healing.</p>',
    classicHint:
      '<p class="setup-rule-hint"><strong>Classic Rules</strong> · Rank captures rank; equals fall together.</p>',
    title: (side: string) => `${side} deployment`,
    steps: ['Click one of your pieces', 'Click another own piece to swap them', 'Confirm deployment when ready'],
    stepMarks: ['1', '2', '3'],
    shuffle: 'Shuffle setup',
    confirm: 'Confirm setup · Start battle',
    tip: 'Flags and officers can be swapped, but the formation must stay legal.',
    quoteHtml: 'Warfare is the art of deception.<br>Hide deep as the earth; move swift as the heavens.',
    quoteSource: '— Sun Tzu, The Art of War',
    quickTitle: 'Deployment essentials',
    quickFlagTitle: 'Flag',
    quickFlagText: 'Must be hidden in one of your headquarters',
    quickMineTitle: 'Landmine',
    quickMineText: 'Only in your last two rows',
    quickBombTitle: 'Bomb',
    quickBombText: 'Never on the front row',
    quickCampTitle: 'Camp',
    quickCampText: 'Must be empty during deployment',
    troopsTitle: 'Army roster',
    troopsPerSide: '25 pieces per side',
  },
  player: {
    redYou: 'Red · You',
    redHuman: 'Red player',
    blueHuman: 'Blue player',
    waitingNick: 'Waiting…',
    blueAi: (name: string) => `Blue · ${name}`,
    roleRed: 'Guard the flag · Plan ahead',
    roleBlue: 'Prepare · Await the opening',
    thinking: 'Thinking…',
    badgeThink: 'T',
    badgeMove: 'M',
    badgeSetup: 'D',
    aliveTitle: 'Living pieces',
  },
  battle: {
    titleOver: 'Game over',
    hintOver: 'The smoke clears. The result is settled.',
    titleAiThinking: 'Blue is thinking…',
    hintAiThinking: 'Your opponent is weighing every move.',
    titleYourMove: 'Your move',
    hintYourMove: 'Pick one of your pieces: gold dots move, red rings attack.',
    titleTurn: (side: string) => `${side} to move`,
    hintHidden: 'Only you can see your own pieces.',
    hintOpen: 'Open play. Choose carefully.',
    selected: (nameWithHp: string) => `Selected · ${nameWithHp}`,
    moveCount: (n: number) => `${n} legal move${n === 1 ? '' : 's'}`,
    cycleHint: ' · click the camp to switch pieces',
    abilityTitle: (level: number, ability: number, health: number) =>
      `Level ${level} · Ability ${ability} · Health ${health}%`,
    moveLabel: (n: number) => `Move ${n}`,
    resign: 'Resign',
    redeploy: 'Redeploy',
    sayingTag: 'Battle maxim',
    logEmpty: 'The drums are silent. Waiting for the first move.',
    logTitle: 'Battle Report',
    logCount: (n: number) => `${n} move${n === 1 ? '' : 's'}`,
    logAria: 'Battle report',
    quickTitle: 'Play hints',
    quickHintAi: 'Enemy identities follow the Combat reveal setting; by default both sides stay hidden after a clash.',
    quickHintHidden: 'Pass the device after each move. Your pieces and revealed enemies stay visible.',
    quickHintOpen: 'Click one of your pieces to see legal destinations: gold = empty, red = attack.',
    modernHelp:
      'Modern Rules: battle power = ability × current health% × random roll. The winner loses no health; the loser takes (power gap × random roll) damage. A losing defender below 30% automatically retreats to its own camp and may stack with friends already there; the winning attacker advances into the vacated defender cell. A voluntary move may enter only an empty camp. Camps grant immunity, and camped ranked pieces heal 5% every full round; a camp piece needs more than 50% health to leave or attack.',
    saveRecord: 'Save record',
    savedRecord: 'Record saved.',
    saveRecordFailed: 'Could not generate the game record file.',
    badgeHelp:
      'Symbol chip below the large label: 9 Field Marshal (strongest) … 1 Engineer (weakest) · B Bomb · M Landmine · F Flag.',
  },
  replay: {
    topbar: (rule: string, file: string) => `Replay · ${rule} · ${file}`,
    status: (ply: number, total: number) => `Replay · ply ${ply} / ${total}`,
    statusStart: 'Replay · start',
    statusEnd: 'Replay · final position',
    title: 'Record Replay',
    hint: 'Load a saved LZQ record to watch. Both armies are fully visible and moves are disabled.',
    viewOnly: 'View-only · no moves',
    controlsAria: 'Record replay controls',
    play: 'Play',
    pause: 'Pause',
    prev: 'Previous',
    next: 'Next',
    start: 'Go to start',
    end: 'Go to end',
    recordTag: 'Record',
    autoNote: 'Auto-play continues after each animation',
    finishedHint: 'Replay complete — stay on the final position, or choose another record to watch.',
    chooseAnother: 'Choose another record',
    loadError: 'Could not load record: invalid, damaged, or unsupported LZQ file.',
    playerBadge: 'Replay',
    players: (red: string, blue: string) => `Red: ${red} · Blue: ${blue}`,
  },
  options: {
    localTitle: 'Local Duel',
    localDesc: 'Two players, one device, alternating turns. Choose how you want to play.',
    classicBadge: 'Classic favorite',
    hiddenTitle: 'Hidden · Fog of War',
    hiddenText:
      'Pass the board around: only your own pieces and already-revealed enemies are visible. Deploy, probe, and read the board — the original Luzhanqi experience.',
    hiddenTags: ['Turn hand-off curtain', 'Combat reveal optional', 'Field Marshal death reveals flag'],
    hiddenCta: 'Enter deployment',
    openTitle: 'Open · Sand-table Duel',
    openText:
      'Both armies are fully visible. Focus on lines and captures — great for newcomers and tactical practice.',
    openTags: ['All visible', 'Easy to learn'],
    openCta: 'Enter deployment',
    localFootnote: (rule: string) =>
      `Current rules: ${rule}. Players deploy in turn; the game starts after both confirm.`,
    aiTitle: 'Versus AI',
    aiDesc:
      'You command Red; AI commands Blue. It moves only from exposed pieces and reasonable inference — it never peeks at your hidden pieces.',
    featuredBadge: 'Balanced pick',
    challengeCta: 'Challenge',
    aiFootnote: (rule: string) =>
      `Current rules: ${rule}. You are Red: deploy first and move first. AI games always use the hidden view.`,
    rulesetAria: 'Choose a ruleset',
    classicTagline: 'Rank captures · Single-occupant camps · Original',
    modernTagline: 'Health · Random power · Stacking camps & healing',
    revealTitle: 'Reveal after combat',
    revealAria: 'Combat reveal setting',
    revealDefault: 'DEFAULT',
    revealOptional: 'OPTIONAL',
    revealOff: 'Do not reveal',
    revealOffHint: 'Identities stay hidden after a clash; a fallen Field Marshal still reveals the flag.',
    revealOn: 'Reveal',
    revealOnHint: 'Both combat participants become public after a clash.',
  },
  confirm: {
    leaveTitle: 'Leave the current game?',
    leaveMessage: "The unfinished game will not be saved. Both players return to the home screen.",
    leaveConfirm: 'Leave game',
    newTitle: 'Start over?',
    newMessageAi: 'You will deploy again at the same difficulty. This game will be discarded.',
    newMessageLocal: 'You will deploy again with the same rules. This game will be discarded.',
    newConfirm: 'Start over',
    resignTitle: 'Resign this game?',
    resignMessageAi: 'Resigning ends the game immediately. No further confirmation will appear.',
    resignMessageLocal: 'Resigning ends the game immediately. The opponent wins.',
    resignConfirm: 'Resign',
  },
  rules: {
    title: 'Field Manual',
    desc: 'Land Battle Chess: each side commands 25 pieces. Capture the enemy flag to win. Choose Classic or Modern Rules in the pre-game dialog before you begin.',
    versionNote:
      '01–04 describe Classic Rules. Under Modern Rules, anything not contradicted here still applies; section 05 takes precedence where the two differ.',
    seal: ['F', 'M'],
    section01: 'Pieces & Combat · Classic',
    section02: 'Movement & Terrain · Both',
    section03: 'Deployment · Both',
    section04: 'Hidden Play & Winning · Both',
    section05: 'Modern Rules · Health & Camps',
    section01Bullets: [
      '<strong>Rank captures</strong>: the higher rank wins; <strong>equal ranks</strong> destroy each other.',
      '<strong>Flag</strong>: immobile and confined to a headquarters; if any enemy attacks it, its owner loses.',
      '<strong>Bomb</strong>: destroys itself and any opposing piece except a flag; bombing a flag still captures it.',
      '<strong>Landmine</strong>: immobile; only an <strong>Engineer</strong> can clear it. A bomb and a landmine destroy each other; every other attacker dies to the landmine and the landmine survives. Landmines may start in the last two rows.',
      "<strong>Field Marshal</strong>: supreme leader. When killed, your flag's position is automatically revealed.",
    ],
    section02Bullets: [
      '<strong>Roads</strong> (thin lines): move one step per turn along a line. Camps connect diagonally to their neighbours.',
      '<strong>Railways</strong> (thick dashed lines): with no blocker, slide any distance in a straight line; <strong>no turning</strong>.',
      '<strong>Engineer</strong>: may turn freely on railways — the only piece that can take a “railway corner”.',
      '<strong>Camp</strong> (circle): a piece inside cannot be attacked. In Classic each camp holds one piece and pieces may leave normally. In Modern a voluntary move may only enter an <strong>empty</strong> camp, while automatic low-health retreats may stack with friendly pieces already there; camps also heal, see 05.',
      '<strong>Headquarters</strong> (dark square): a piece that starts in or enters a headquarters can never move again; the flag may be placed only here.',
      '<strong>Landmines and flags</strong> never move; no piece may attack a friendly piece.',
    ],
    section03Bullets: [
      'Each side has 25 pieces, filling every non-camp station and both headquarters in its own half.',
      'The <strong>flag</strong> must occupy one of your two headquarters.',
      '<strong>Landmines</strong> may be placed only in your last two rows.',
      '<strong>Bombs</strong> may not be placed on the front row.',
      'Camps must be empty during deployment.',
      'During deployment you may click two friendly pieces to swap them, provided the formation remains legal.',
    ],
    section04Bullets: [
      'In Hidden mode, unrevealed enemy pieces show only their backs; your own pieces are always visible.',
      "<strong>Combat reveal (optional)</strong>: choose Reveal or Do not reveal before the game; default is Do not reveal. With Reveal, both participants' true identities become public after a fight (including casualties); with Do not reveal they stay hidden (a fallen Field Marshal still reveals its own flag).",
      'Red moves first; players alternate one move each. Resigning loses the game.',
      '<strong>Flag capture</strong>: capture the enemy flag to win immediately.',
      '<strong>No legal moves</strong>: if the side to move has no legal move, that side loses.',
      '<strong>Draw</strong>: 160 consecutive plies (80 moves per side) without a battle end in a draw.',
    ],
    section05Left: [
      '<strong>Scope & unchanged rules</strong>: applies when Modern Rules is selected. Deployment, movement, Engineer rail turns and mine clearing, Bomb/Landmine/Flag special rules, Field Marshal-death flag reveal, the Combat reveal setting, flag capture, no-moves loss and the rest match Classic Rules except as noted here.',
      '<strong>Levels & abilities</strong>: ranked pieces have ability Field Marshal 100, General 90, Major General 80, Brigadier General 70, Colonel 60, Major 50, Captain 40, Lieutenant 30, Engineer 20 (levels 10 down to 2). Bombs, landmines and flags have no health and keep their special rules.',
      '<strong>Battle power</strong>: each ranked piece starts at 100% health. Both sides roll r between 0 and 1 (excluding 0, including 1). Battle power = ability × current health% × r. The higher battle power wins.',
      '<strong>Damage</strong>: the winner loses no health; the loser loses “(battle power difference) × another random number in (0,1]” health, rounded to the nearest whole percentage point (minimum 1), down to 0%. If the two random values are exactly equal, both sides take damage based on the tied battle power.',
    ],
    section05Right: [
      '<strong>Defender resolution</strong>: at ≤0% health the defender dies and the winning attacker enters its cell. At 1–29% it retreats automatically to its nearest own-half camp and the winning attacker advances into the vacated cell. At ≥30% it stays in place and so does the attacker.',
      '<strong>Attacker resolution</strong>: a losing attacker loses health but never retreats; even below 50% it can keep moving or attacking (battle power uses current health). It dies only at ≤0% health. A winning attacker advances when the defender dies or retreats to a camp; the rare exact-tie case follows the tie convention above.',
      "<strong>Camps (Modern)</strong>: only your own half's 5 camps may be entered. <strong>A voluntary road move may enter an own camp only while it is empty</strong>; only an automatic retreat caused by a defender ending at <strong>1–29%</strong> health may enter an occupied own camp, which is why camps may hold multiple friendly pieces. Pieces in camps cannot be attacked or fight. A ranked piece needs health above 50% to leave a camp or attack from it; at exactly 50% or below it can only stay and heal. Special pieces such as Bombs keep their normal movement and are not health-gated.",
      "<strong>Healing</strong>: after each full round (Red and Blue have each moved, i.e. after Blue's move), every ranked piece in a camp regains 5% health, capped at 100%, applied before the draw/no-move checks. Clicking a camp cycles through the pieces in that stack that can act.",
    ],
    insigniaTitle:
      '<strong>Piece badge &amp; symbol key</strong> — every face-up piece uses the insignia skin: the large label is the Chinese name in 中文 mode or the reference code in English (FM, GEN, MG, BG, COL, MAJ, CPT, LT, ENG, B, M, FLG); the symbol chip below is <b>9</b> Field Marshal (strongest) … <b>1</b> Engineer (weakest) · <b>B</b> Bomb · <b>M</b> Landmine · <b>F</b> Flag.',
    insigniaAria: 'Piece badge and symbol key',
    legendSummary: 'Piece guide',
    legendSub: '12 kinds · 25 pieces per side',
    note: 'Regional Luzhanqi rules vary; this game follows common online rules. In AI games, the AI reasons probabilistically from public information and never reads hidden piece identities.',
    closeButton: 'Done · To the battlefield',
  },
  gameover: {
    titleVictory: 'Glorious Victory',
    sealWin: 'W',
    drawTitle: 'A Worthy Draw',
    sealDraw: 'D',
    drawDesc: 'Neither side could break through. A draw is declared.',
    defeatTitle: 'A Close Defeat',
    sealLose: 'L',
    defeatDesc: (ai: string) => `Blue's "${ai}" was one step ahead. Rally your forces and try again.`,
    aiVictoryDesc: (ai: string) => `You defeated Blue's "${ai}" and captured the flag!`,
    localVictoryTitle: (side: string) => `${side} wins`,
    localVictoryDesc: (side: string) => `${side} outplayed the opponent and captured the flag.`,
    resignDesc: (side: string) => `${side} wins · Opponent resigned`,
    noMovesDesc: (side: string) => `${side} wins · Opponent has no legal move`,
    drawByRuleDesc: '160 plies without a battle — a draw by rule.',
    labelYouRed: 'You · Red',
    labelRed: 'Red',
    labelEnemyBlue: 'Opponent · Blue',
    labelBlue: 'Blue',
    alive: 'Alive',
    moveLabel: (n: number) => `Move <em>${n}</em>`,
    deadCount: (n: number) => `${n} piece${n === 1 ? '' : 's'} lost`,
    goHome: 'Back to home',
    rematch: 'Play again',
    footer: 'All pieces on the board are now revealed',
  },
  modal: {
    cancel: 'Cancel',
  },
};

export const COPY: Record<Language, UiCopy> = { zh, en };

/** Bilingual UI battle-log factories. Call both languages when storing history. */
export const LOG_TEXT = {
  zh: {
    battleStart: '战斗开始 · 红方先行',
    startAi: (rule: string) => `规则：${rule}`,
    opponent: (name: string, rank: string) => `对手：${name} · ${rank}`,
    resign: (loser: string, winner: string) => `${loser}认输，${winner}获胜`,
    quietMove: (mover: string, name: string, via: string) => `${mover} ${name} ${via}`,
    roadVia: '沿公路线移动',
    railVia: '沿铁路线机动',
    hiddenPiece: '暗子',
    hiddenAttackerWins: (as: string, ds: string) => `${as} 击败 ${ds}（双方身份未公开）`,
    hiddenDefenderWins: (ds: string, as: string) => `${ds} 击退 ${as}（双方身份未公开）`,
    hiddenBothDie: (as: string, ds: string) => `${as} 与 ${ds} 同归于尽（双方身份未公开）`,
    hiddenTie: (as: string, ds: string) => `${as} 与 ${ds} 势均力敌（双方身份未公开）`,
    flagRevealed: (side: string) => `${side} 军旗位置暴露`,
    modernDefeat: (ws: string, wn: string, ls: string, ln: string) =>
      `${ws} ${wn} 击败 ${ls} ${ln}（生命归零）`,
    modernRetreat: (ws: string, wn: string, ls: string, ln: string, health: number) =>
      `${ws} ${wn} 击退 ${ls} ${ln} → 退守行营（${health}%），攻方进占`,
    modernDamage: (
      ws: string,
      wn: string,
      ls: string,
      ln: string,
      damage: number,
      health: number,
    ) => `${ws} ${wn} 重创 ${ls} ${ln}（-${damage}% → ${health}%）`,
    modernTie: (as: string, an: string, ah: number, ds: string, dn: string, dh: number) =>
      `双方势均力敌：${as} ${an} ${ah}% / ${ds} ${dn} ${dh}%`,
    classicAttackerWins: (as: string, an: string, ds: string, dn: string) =>
      `${as} ${an} 击败 ${ds} ${dn}`,
    classicDefenderWins: (ds: string, dn: string, as: string, an: string) =>
      `${ds} ${dn} 击退 ${as} ${an}`,
    classicBothDie: (as: string, an: string, ds: string, dn: string) =>
      `${as} ${an} 与 ${ds} ${dn} 同归于尽`,
    classicFlag: (as: string, an: string, ds: string) => `${as} ${an} 夺取 ${ds} 军旗！`,
    commanderLost: (side: string) => `${side} 司令阵亡，军旗位置暴露`,
    heal: (count: number, amount: number) => `行营休整 · ${count} 枚棋子恢复 ${amount}% 生命`,
    noMoves: (losingSide: string, winner: string) => `${losingSide}无子可动，${winner}获胜`,
    draw: '久战无获，双方和棋',
  },
  en: {
    battleStart: 'Battle begins · Red moves first',
    startAi: (rule: string) => `Rules: ${rule}`,
    opponent: (name: string, rank: string) => `Opponent: ${name} · ${rank}`,
    resign: (loser: string, winner: string) => `${loser} resigned. ${winner} wins.`,
    quietMove: (mover: string, name: string, via: string) => `${mover} ${name} ${via}`,
    roadVia: 'moved along the road',
    railVia: 'advanced along the railway',
    hiddenPiece: 'hidden piece',
    hiddenAttackerWins: (as: string, ds: string) => `${as} defeated ${ds} (identities concealed)`,
    hiddenDefenderWins: (ds: string, as: string) => `${ds} repelled ${as} (identities concealed)`,
    hiddenBothDie: (as: string, ds: string) => `${as} and ${ds} destroyed each other (identities concealed)`,
    hiddenTie: (as: string, ds: string) => `${as} and ${ds} are dead even (identities concealed)`,
    flagRevealed: (side: string) => `${side} flag position revealed`,
    modernDefeat: (ws: string, wn: string, ls: string, ln: string) =>
      `${ws} ${wn} defeated ${ls} ${ln} (health 0)`,
    modernRetreat: (ws: string, wn: string, ls: string, ln: string, health: number) =>
      `${ws} ${wn} drove back ${ls} ${ln} → retreated to camp (${health}%), attacker advances`,
    modernDamage: (
      ws: string,
      wn: string,
      ls: string,
      ln: string,
      damage: number,
      health: number,
    ) => `${ws} ${wn} damaged ${ls} ${ln} (-${damage}% → ${health}%)`,
    modernTie: (as: string, an: string, ah: number, ds: string, dn: string, dh: number) =>
      `Dead even: ${as} ${an} ${ah}% / ${ds} ${dn} ${dh}%`,
    classicAttackerWins: (as: string, an: string, ds: string, dn: string) =>
      `${as} ${an} defeated ${ds} ${dn}`,
    classicDefenderWins: (ds: string, dn: string, as: string, an: string) =>
      `${ds} ${dn} repelled ${as} ${an}`,
    classicBothDie: (as: string, an: string, ds: string, dn: string) =>
      `${as} ${an} and ${ds} ${dn} destroyed each other`,
    classicFlag: (as: string, an: string, ds: string) => `${as} ${an} captured the ${ds} flag!`,
    commanderLost: (side: string) => `${side} Field Marshal died — flag position revealed`,
    heal: (count: number, amount: number) =>
      `Camp rest · ${count} piece${count === 1 ? '' : 's'} regained ${amount}% health`,
    noMoves: (losingSide: string, winner: string) =>
      `${losingSide} has no legal move — ${winner} wins`,
    draw: 'Long battle, no winner — the game is a draw',
  },
} as const;
