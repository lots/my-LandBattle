/**
 * Online man-vs-man transport and shared room schema.
 *
 * The game is hosted by the browser that creates a GameXX slot (Red). A public
 * MQTT-over-WebSocket broker relays small JSON messages: presence/heartbeats
 * (retained), host→Blue state snapshots, Blue→host move requests, and a
 * retained sanitized spectator snapshot. There is no game server/account
 * system; the host is authoritative for rules on its own machine.
 *
 * Topics (all under `luzhanqi/lots/v1`):
 *   presence/<GameXX>            retained {GamePresence}
 *   game/<GameXX>/guest/<id>     Blue → host {GuestToHostMessage}
 *   game/<GameXX>/blue/<id>      host → Blue {HostToGuestMessage}
 *   game/<GameXX>/spectate       retained {RemoteStateMessage} (HQ redacted)
 */
import mqtt, { type MqttClient } from 'mqtt';
import { HQ_SET } from '../engine/board';
import type { GameState, Kind, Move, Piece, Ruleset, Side } from '../engine/types';

export const BROKER_URL = 'wss://broker.emqx.io:8084/mqtt';
export const TOPIC_PREFIX = 'luzhanqi/lots/v1';
export const PRESENCE_STALE_MS = 15000;
export const GAME_IDS: readonly string[] = Array.from(
  { length: 99 },
  (_, i) => `Game${String(i + 1).padStart(2, '0')}`,
);

export type GameStatus = 'waiting-red' | 'waiting-blue' | 'setup-blue' | 'playing' | 'over';
export type OnlineRole = 'red' | 'blue' | 'spectator';
export type NetStatus = 'offline' | 'connecting' | 'online';

export interface GamePresence {
  gameId: string;
  status: GameStatus;
  hostId: string;
  hostNick: string;
  guestNick: string | null;
  ruleset: Ruleset;
  /** Host's pre-game combat-reveal choice; absent on older retained presences. */
  revealOnCombat?: boolean;
  /** Host's per-side quiet-move limit; absent on older retained presences. */
  quietMoveLimit?: number;
  /** True while the host is running an automatic AI-vs-AI live room. */
  aiVsAi?: boolean;
  updatedAt: number;
}

export interface GeneralName {
  zh: string;
  en: string;
  zhTitle: string;
  enTitle: string;
}

/** Suggested commander names for the nickname picker (Republic of China / warlord era + WWII). */
export const GENERAL_NAMES: readonly GeneralName[] = [
  { zh: '袁世凯', en: 'Yuan Shikai', zhTitle: '北洋军阀首领 / 中华民国大总统', enTitle: 'Leader of the Beiyang Warlords; President of the Republic of China' },
  { zh: '段祺瑞', en: 'Duan Qirui', zhTitle: '皖系军阀首领 / 北洋政府国务总理', enTitle: 'Leader of the Anhui Clique; Premier of the Beiyang Government' },
  { zh: '冯国璋', en: 'Feng Guozhang', zhTitle: '直系军阀首领 / 中华民国代理大总统', enTitle: 'Leader of the Zhili Clique; Acting President of the Republic of China' },
  { zh: '曹锟', en: 'Cao Kun', zhTitle: '直系军阀首领 / 中华民国大总统', enTitle: 'Leader of the Zhili Clique; President of the Republic of China' },
  { zh: '吴佩孚', en: 'Wu Peifu', zhTitle: '直系军阀名将 / 直鲁豫巡阅使', enTitle: 'Zhili Clique general; Inspector-General of Zhili, Shandong and Henan' },
  { zh: '张作霖', en: 'Zhang Zuolin', zhTitle: '奉系军阀首领 / 东三省保安总司令', enTitle: 'Leader of the Fengtian Clique; Commander-in-Chief of the Three Eastern Provinces Defense Forces' },
  { zh: '孙传芳', en: 'Sun Chuanfang', zhTitle: '直系军阀名将 / 五省联军总司令', enTitle: 'Zhili Clique general; Commander-in-Chief of the Five-Province Allied Army' },
  { zh: '张宗昌', en: 'Zhang Zongchang', zhTitle: '奉系军阀 / 山东军务督办', enTitle: 'Fengtian Clique warlord; Military Governor of Shandong' },
  { zh: '冯玉祥', en: 'Feng Yuxiang', zhTitle: '西北军领袖 / 国民军总司令', enTitle: 'Leader of the Northwest Army; Commander-in-Chief of the National Army' },
  { zh: '蔡锷', en: 'Cai E', zhTitle: '护国军第一军总司令 / 云南都督', enTitle: 'Commander of the First National Protection Army; Military Governor of Yunnan' },
  { zh: '唐继尧', en: 'Tang Jiyao', zhTitle: '滇系军阀首领 / 云南督军', enTitle: 'Leader of the Yunnan Clique; Military Governor of Yunnan' },
  { zh: '陆荣廷', en: 'Lu Rongting', zhTitle: '旧桂系军阀首领 / 两广巡阅使', enTitle: 'Leader of the Old Guangxi Clique; Inspector-General of Guangdong and Guangxi' },
  { zh: '陈炯明', en: 'Chen Jiongming', zhTitle: '粤系军阀 / 粤军总司令', enTitle: 'Leader of the Guangdong Clique; Commander-in-Chief of the Guangdong Army' },
  { zh: '郭松龄', en: 'Guo Songling', zhTitle: '奉系将领 / 第三军团副军团长', enTitle: 'Fengtian Clique general; Deputy Commander of the Third Army Corps' },
  { zh: '徐树铮', en: 'Xu Shuzheng', zhTitle: '皖系将领 / 西北筹边使', enTitle: 'Anhui Clique general; Commissioner for the Northwest Frontier' },
  { zh: '张勋', en: 'Zhang Xun', zhTitle: '定武军首领 / 长江巡阅使', enTitle: 'Leader of the Dingwu Army; Inspector-General of the Yangtze' },
  { zh: '王士珍', en: 'Wang Shizhen', zhTitle: '北洋三杰之首 / 北洋政府陆军总长', enTitle: 'Eldest of the Three Outstanding Beiyang Men; Minister of the Army' },
  { zh: '刘湘', en: 'Liu Xiang', zhTitle: '川军领袖 / 四川省政府主席', enTitle: 'Leader of the Sichuan Army; Chairman of Sichuan Province' },
  { zh: '龙云', en: 'Long Yun', zhTitle: '滇军首领 / 云南省政府主席', enTitle: 'Leader of the Yunnan Army; Chairman of Yunnan Province' },
  { zh: '韩复榘', en: 'Han Fuqu', zhTitle: '西北军将领 / 山东省政府主席', enTitle: 'Northwest Army general; Chairman of Shandong Province' },
  { zh: '朱德', en: 'Zhu De', zhTitle: '八路军总司令', enTitle: 'Eighth Route Army Commander-in-Chief' },
  { zh: '彭德怀', en: 'Peng Dehuai', zhTitle: '八路军副总司令', enTitle: 'Deputy Commander-in-Chief, Eighth Route Army' },
  { zh: '左权', en: 'Zuo Quan', zhTitle: '八路军副参谋长', enTitle: 'Deputy Chief of Staff, Eighth Route Army' },
  { zh: '林彪', en: 'Lin Biao', zhTitle: '八路军115师师长', enTitle: 'Commander, 115th Division' },
  { zh: '刘伯承', en: 'Liu Bocheng', zhTitle: '八路军129师师长', enTitle: 'Commander, 129th Division' },
  { zh: '贺龙', en: 'He Long', zhTitle: '八路军120师师长', enTitle: 'Commander, 120th Division' },
  { zh: '陈毅', en: 'Chen Yi', zhTitle: '新四军代军长', enTitle: 'Acting Commander, New Fourth Army' },
  { zh: '粟裕', en: 'Su Yu', zhTitle: '新四军第一师师长', enTitle: 'Commander, 1st Division, New Fourth Army' },
  { zh: '张自忠', en: 'Zhang Zizhong', zhTitle: '第33集团军总司令', enTitle: 'Commander, 33rd Army Group' },
  { zh: '李宗仁', en: 'Li Zongren', zhTitle: '第五战区司令长官', enTitle: 'Commander, 5th War Area' },
  { zh: '白崇禧', en: 'Bai Chongxi', zhTitle: '副参谋总长', enTitle: 'Deputy Chief of the General Staff' },
  { zh: '薛岳', en: 'Xue Yue', zhTitle: '第九战区司令长官', enTitle: 'Commander, 9th War Area' },
  { zh: '孙立人', en: 'Sun Liren', zhTitle: '新38师师长', enTitle: 'Commander, New 38th Division' },
  { zh: '戴安澜', en: 'Dai Anlan', zhTitle: '第200师师长', enTitle: 'Commander, 200th Division' },
  { zh: '傅作义', en: 'Fu Zuoyi', zhTitle: '第八战区副司令长官', enTitle: 'Deputy Commander, 8th War Area' },
  { zh: '卫立煌', en: 'Wei Lihuang', zhTitle: '第一战区司令长官', enTitle: 'Commander, 1st War Area' },
  { zh: '陈诚', en: 'Chen Cheng', zhTitle: '军政部部长', enTitle: 'Minister of Military Affairs' },
  { zh: '杜聿明', en: 'Du Yuming', zhTitle: '第五军军长', enTitle: 'Commander, 5th Army' },
  { zh: '王耀武', en: 'Wang Yaowu', zhTitle: '第74军军长', enTitle: 'Commander, 74th Army' },
  { zh: '阎锡山', en: 'Yan Xishan', zhTitle: '第二战区司令长官', enTitle: 'Commander, 2nd War Area' },
  { zh: '艾森豪威尔', en: 'Dwight D. Eisenhower', zhTitle: '盟军欧洲最高司令', enTitle: 'Supreme Allied Commander, Europe' },
  { zh: '巴顿', en: 'George S. Patton', zhTitle: '美国第三集团军司令', enTitle: 'Commander, US Third Army' },
  { zh: '麦克阿瑟', en: 'Douglas MacArthur', zhTitle: '盟军西南太平洋战区总司令', enTitle: 'Supreme Commander, Southwest Pacific Area' },
  { zh: '蒙哥马利', en: 'Bernard Montgomery', zhTitle: '英国第8集团军司令', enTitle: 'Commander, British Eighth Army' },
  { zh: '朱可夫', en: 'Georgy Zhukov', zhTitle: '苏军副最高统帅', enTitle: 'Deputy Supreme Commander, Soviet Forces' },
  { zh: '隆美尔', en: 'Erwin Rommel', zhTitle: '德国非洲军团司令', enTitle: 'Commander, German Afrika Korps' },
  { zh: '古德里安', en: 'Heinz Guderian', zhTitle: '德国装甲兵总监', enTitle: 'Inspector General of Armoured Troops' },
  { zh: '山本五十六', en: 'Isoroku Yamamoto', zhTitle: '日本联合舰队司令长官', enTitle: 'Commander-in-Chief, Combined Fleet' },
  { zh: '尼米兹', en: 'Chester W. Nimitz', zhTitle: '美国太平洋舰队总司令', enTitle: 'Commander-in-Chief, US Pacific Fleet' },
  { zh: '戴高乐', en: 'Charles de Gaulle', zhTitle: '自由法国领袖', enTitle: 'Leader of Free France' },
  { zh: '陈纳德', en: 'Claire Lee Chennault', zhTitle: '飞虎队指挥官', enTitle: 'Commander, Flying Tigers' },
  { zh: '布莱德雷', en: 'Omar Bradley', zhTitle: '美国第12集团军群司令', enTitle: 'Commander, US 12th Army Group' },
  { zh: '曼施坦因', en: 'Erich von Manstein', zhTitle: '德国南方集团军群司令', enTitle: 'Commander, German Army Group South' },
  { zh: '科涅夫', en: 'Ivan Konev', zhTitle: '苏军乌克兰第一方面军司令', enTitle: 'Commander, 1st Ukrainian Front' },
  { zh: '崔可夫', en: 'Vasily Chuikov', zhTitle: '苏军第62集团军司令', enTitle: 'Commander, Soviet 62nd Army' },
];

export const presenceFilter = `${TOPIC_PREFIX}/presence/+`;
export const presenceTopic = (gameId: string): string => `${TOPIC_PREFIX}/presence/${gameId}`;
export const userFilter = `${TOPIC_PREFIX}/users/+`;
export const userTopic = (clientId: string): string => `${TOPIC_PREFIX}/users/${clientId}`;
/** Broadcast "I just entered the lobby"; active hosts answer immediately with presence. */
export const lobbyHelloTopic = `${TOPIC_PREFIX}/lobby/hello`;
export const guestFilter = (gameId: string): string => `${TOPIC_PREFIX}/game/${gameId}/guest/+`;
export const guestTopic = (gameId: string, clientId: string): string =>
  `${TOPIC_PREFIX}/game/${gameId}/guest/${clientId}`;
export const blueTopic = (gameId: string, clientId: string): string =>
  `${TOPIC_PREFIX}/game/${gameId}/blue/${clientId}`;
export const spectateTopic = (gameId: string): string => `${TOPIC_PREFIX}/game/${gameId}/spectate`;
/** Existing-host veto sent to a competing host client id. */
export const hostClaimTopic = (gameId: string, clientId: string): string =>
  `${TOPIC_PREFIX}/game/${gameId}/claim/${clientId}`;

/** Named lobby/room occupant used to keep player nicknames unique. */
export interface UserPresence {
  clientId: string;
  nickname: string;
  updatedAt: number;
}

export interface RemoteStateMessage {
  kind: 'state';
  seq: number;
  status: 'playing' | 'over';
  state: GameState;
  redNick: string;
  blueNick: string;
  /** Host's open-board HQ display option; absent = old host (HQ hidden). */
  showHqInOpen?: boolean;
  /** Finished LZQ/AC2 record, attached only to the final state for saving. */
  record?: string;
}

export interface WelcomeMessage {
  kind: 'welcome';
  seq: number;
  status: 'playing' | 'over';
  state: GameState;
  redNick: string;
  blueNick: string;
  gameId: string;
  hostId: string;
  showHqInOpen?: boolean;
}

export interface RejectMessage {
  kind: 'reject';
  reason: 'full' | 'closed' | 'invalid';
}

export type HostToGuestMessage = WelcomeMessage | RemoteStateMessage | RejectMessage;

export type GuestToHostMessage =
  | { kind: 'join'; gameId: string; clientId: string; nickname: string }
  | { kind: 'move'; gameId: string; clientId: string; move: Move }
  | { kind: 'resign'; gameId: string; clientId: string }
  | { kind: 'leave'; gameId: string; clientId: string };

/** Legacy-safe placeholder for any kind that must not leave the host. */
const HIDDEN_KIND: Kind = 'engineer';
const hiddenPiece = (piece: Piece): Piece => ({
  ...piece,
  kind: HIDDEN_KIND,
  health: undefined,
  revealed: false,
});

const redactCells = (cells: (Piece | null)[], redact: (cell: number, piece: Piece) => boolean): (Piece | null)[] =>
  cells.map((piece, cell) => (piece && redact(cell, piece) ? hiddenPiece(piece) : piece));

/**
 * State sent to a player. The viewer always knows their own pieces; enemy
 * pieces are only identifiable once `revealed`. (Client display still uses
 * the normal viewSide rule; this is merely belt-and-braces.)
 */
export function redactForSide(state: GameState, viewer: Side): GameState {
  const redact = (_cell: number, piece: Piece): boolean => piece.side !== viewer && !piece.revealed;
  const campStacks = state.campStacks
    ? Object.fromEntries(
        Object.entries(state.campStacks).map(([cell, stack]) => [
          cell,
          stack.map((piece) => (redact(Number(cell), piece) ? hiddenPiece(piece) : piece)),
        ]),
      )
    : undefined;
  return {
    ...state,
    cells: redactCells(state.cells, redact),
    // With revealOnCombat off, casualties can still be hidden from the
    // opponent. The dead list is part of the network state, so redact those
    // identities too (the UI only shows counts).
    dead: state.dead.map((piece) => (redact(0, piece) ? hiddenPiece(piece) : piece)),
    ...(campStacks ? { campStacks } : {}),
  };
}

/**
 * State sent to a spectator: both armies are public, except anything standing
 * on a Headquarters cell. Only non-HQ pieces keep their real kind/health.
 */
export function redactForSpectator(state: GameState): GameState {
  const redact = (cell: number, _piece: Piece): boolean => HQ_SET.has(cell);
  return { ...state, cells: redactCells(state.cells, redact) };
}

type MessageHandler = (payload: string, topic: string) => void;
type StatusHandler = (status: NetStatus) => void;

/** Minimal MQTT-over-WebSocket wrapper with stable per-page client id + topic fan-out. */
export class OnlineNet {
  status: NetStatus = 'offline';
  private client: MqttClient | null = null;
  private connecting: Promise<void> | null = null;
  private readonly subscriptions: { filter: string; handler: MessageHandler }[] = [];
  private readonly statusHandlers = new Set<StatusHandler>();

  constructor(readonly clientId: string) {}

  onStatus(handler: StatusHandler): void {
    this.statusHandlers.add(handler);
  }

  private setStatus(status: NetStatus): void {
    if (this.status === status) return;
    this.status = status;
    for (const handler of this.statusHandlers) handler(status);
  }

  connect(): Promise<void> {
    if (this.client?.connected) return Promise.resolve();
    if (this.connecting) return this.connecting;
    this.setStatus('connecting');
    this.connecting = new Promise<void>((resolve, reject) => {
      let settled = false;
      const client = mqtt.connect(BROKER_URL, {
        clientId: this.clientId,
        keepalive: 25,
        connectTimeout: 12000,
        reconnectPeriod: 3000,
        clean: true,
      });
      this.client = client;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        this.connecting = null;
        this.setStatus('offline');
        client.end(true);
        if (this.client === client) this.client = null;
        reject(new Error('timeout'));
      }, 15000);
      client.on('connect', () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.connecting = null;
        this.setStatus('online');
        for (const filter of new Set(this.subscriptions.map((item) => item.filter))) {
          client.subscribe(filter, { qos: 0 });
        }
        resolve();
      });
      client.on('reconnect', () => this.setStatus('connecting'));
      client.on('offline', () => this.setStatus('offline'));
      client.on('close', () => this.setStatus('offline'));
      client.on('error', (error: Error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.connecting = null;
        this.setStatus('offline');
        client.end(true);
        if (this.client === client) this.client = null;
        reject(error);
      });
      client.on('message', (topic, payload) => {
        const text = payload.toString();
        for (const sub of [...this.subscriptions]) {
          if (topicMatches(sub.filter, topic)) {
            try {
              sub.handler(text, topic);
            } catch (error) {
              /* A malformed third-party payload must not break other handlers. */
              console.error('Online message handler failed:', error);
            }
          }
        }
      });
    });
    return this.connecting;
  }

  /** Subscribes and resolves once the broker acknowledged (SUBACK) the filter. */
  subscribe(filter: string, handler: MessageHandler): Promise<void> {
    this.subscriptions.push({ filter, handler });
    const client = this.client;
    if (!client?.connected) return Promise.resolve();
    return new Promise<void>((resolve) => {
      client.subscribe(filter, { qos: 0 }, () => resolve());
    });
  }

  unsubscribe(filter: string, handler?: MessageHandler): void {
    let removed = false;
    for (let i = this.subscriptions.length - 1; i >= 0; i--) {
      const sub = this.subscriptions[i]!;
      if (sub.filter === filter && (!handler || sub.handler === handler)) {
        this.subscriptions.splice(i, 1);
        removed = true;
      }
    }
    if (removed && !this.subscriptions.some((sub) => sub.filter === filter) && this.client?.connected) {
      this.client.unsubscribe(filter);
    }
  }

  publishJson(topic: string, payload: unknown, retain = false): void {
    if (!this.client?.connected) return;
    this.client.publish(topic, JSON.stringify(payload), { qos: 0, retain });
  }

  /** Clears a retained topic by publishing a zero-byte retained message. */
  clearRetained(topic: string): void {
    if (!this.client?.connected) return;
    this.client.publish(topic, '', { qos: 0, retain: true });
  }

  close(): void {
    this.client?.end(true);
    this.client = null;
    this.connecting = null;
    this.subscriptions.length = 0;
    this.setStatus('offline');
  }
}

/** MQTT topic filter match supporting `+` single-level wildcards. */
export function topicMatches(filter: string, topic: string): boolean {
  const f = filter.split('/');
  const t = topic.split('/');
  if (f.length !== t.length) return false;
  return f.every((part, index) => part === '+' || part === t[index]);
}

export function parseJsonObject<T>(text: string): T | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' ? (value as T) : null;
  } catch {
    return null;
  }
}
