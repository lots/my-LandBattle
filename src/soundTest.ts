/**
 * Sound audition page (sound-test.html).
 *
 * Lists every `SoundName` from the real SoundKit and plays them through the
 * same Web Audio recipes used in-game. "Play all" spaces each effect one
 * three seconds apart; individual cards can also be auditioned on their own. The
 * `npm run test:sound` launcher opens this page in a visible Chrome window and
 * clicks "Play all" for an automatic 45-second listen-through.
 */
import './styles/base.css';
import './styles/sound-test.css';
import { SOUND_NAMES, SoundKit, type SoundName } from './ui/audio';

type Group = 'flow' | 'combat' | 'result' | 'system';

interface SoundMeta {
  zh: string;
  group: Group;
  desc: string;
}

const GROUP_LABEL: Record<Group, string> = {
  flow: 'Flow',
  combat: 'Combat',
  result: 'Game flow',
  system: 'Interface',
};

const META: Record<SoundName, SoundMeta> = {
  select: { zh: '选子', group: 'flow', desc: 'Short chirp when a piece is selected.' },
  move: { zh: '走子', group: 'flow', desc: 'Soft whoosh and landing thump.' },
  clash: {
    zh: '两子交火',
    group: 'combat',
    desc: 'Battle clash: a blast, a rapid machine-gun burst and bullets whizzing past.',
  },
  explosion: { zh: '炸弹爆炸', group: 'combat', desc: 'A bomb detonates in battle.' },
  hit: { zh: '进攻得手', group: 'combat', desc: 'Result cue when the attacker wins.' },
  block: { zh: '防守成功', group: 'combat', desc: 'Result cue when the defender holds.' },
  retreat: { zh: '负伤退守', group: 'combat', desc: 'A wounded defender falls back to camp.' },
  'mine-clear': { zh: '工兵排雷', group: 'combat', desc: 'An engineer clears a mine.' },
  'mine-hit': { zh: '触雷阵亡', group: 'combat', desc: 'An attacker hits a mine.' },
  capture: { zh: '夺旗', group: 'combat', desc: 'Quick rising flourish when the flag falls.' },
  reveal: { zh: '翻子揭示', group: 'result', desc: 'A hidden piece becomes public.' },
  win: { zh: '胜利', group: 'result', desc: 'Ascending victory fanfare.' },
  lose: { zh: '失败', group: 'result', desc: 'Descending defeat motif.' },
  click: { zh: '界面点击', group: 'system', desc: 'Light interface click.' },
  error: { zh: '无效操作', group: 'system', desc: 'Buzz for an illegal action.' },
};

const SLOT_MS = 3000;
const SLOT_SECONDS = SLOT_MS / 1000;
const TOTAL = SOUND_NAMES.length;

const root = document.getElementById('sound-test');
if (!root) throw new Error('Missing #sound-test mount point');

const cardsMarkup = SOUND_NAMES.map((name, index) => {
  const meta = META[name];
  return `
    <button type="button" class="sound-card" data-sound="${name}" data-group="${meta.group}" aria-label="Play ${name} — ${meta.zh}">
      <span class="sound-card__no">${String(index + 1).padStart(2, '0')}</span>
      <span class="sound-card__body">
        <span class="sound-card__title">
          <span class="sound-card__name">${name}</span>
          <span class="chip chip--tiny sound-card__group">${GROUP_LABEL[meta.group]}</span>
        </span>
        <span class="sound-card__zh">${meta.zh}</span>
        <span class="sound-card__desc">${meta.desc}</span>
      </span>
      <span class="sound-card__play" aria-hidden="true">▶</span>
    </button>`;
}).join('');

root.innerHTML = `
  <header class="sound-test__top">
    <a class="text-link" href="./">← Back to the game</a>
    <span class="chip">Web Audio API · Live synthesis</span>
  </header>

  <section class="sound-test__hero">
    <p class="eyebrow"><span class="eyebrow-line"></span>Sound Lab</p>
    <h1 class="sound-test__title">Sound effect test</h1>
    <p class="sound-test__lede">
      All ${TOTAL} sounds from Land Battle Chess. Press <strong>Play all</strong> and each effect plays
      in turn, about ${SLOT_SECONDS} seconds apart. Every sound is synthesized live in the browser — there are no
      audio files to download.
    </p>
  </section>

  <section class="sound-test__console" aria-label="Playback controls">
    <div class="sound-test__buttons">
      <button type="button" id="play-all" class="btn btn--primary btn--xl">▶ Play all · ${SLOT_SECONDS} s each</button>
      <button type="button" id="stop-all" class="btn btn--ghost btn--xl">■ Stop</button>
    </div>
    <div
      id="sound-progress"
      class="sound-test__progress"
      role="progressbar"
      aria-label="Sound audition progress"
      aria-valuemin="0"
      aria-valuemax="${TOTAL}"
      aria-valuenow="0"
    ><span id="sound-progress-fill"></span></div>
    <p id="sound-status" class="sound-test__status" aria-live="polite">
      Ready — press Play all to hear all ${TOTAL} effects.
    </p>
  </section>

  <section class="sound-grid" aria-label="All sound effects">
    ${cardsMarkup}
  </section>

  <p class="sound-test__foot">
    Tip: play this page in a quiet room. In a real battle you hear <strong>clash</strong> at the moment
    of contact, then the result cue — <strong>hit</strong> or <strong>block</strong> — a fraction of a
    second later.
  </p>
`;

const kit = new SoundKit();
// The audition is always audible, even if sound was muted in the game before.
kit.enabled = true;

const statusEl = root.querySelector<HTMLElement>('#sound-status')!;
const progressBar = root.querySelector<HTMLElement>('#sound-progress')!;
const progressFill = root.querySelector<HTMLElement>('#sound-progress-fill')!;
const cards = new Map<SoundName, HTMLButtonElement>();
for (const card of root.querySelectorAll<HTMLButtonElement>('.sound-card')) {
  const name = card.dataset.sound as SoundName;
  cards.set(name, card);
  card.addEventListener('click', () => void playSingle(name));
}

let run = 0;
let active: SoundName | null = null;

function highlight(name: SoundName | null): void {
  if (active) cards.get(active)?.classList.remove('is-playing');
  active = name;
  if (name) cards.get(name)?.classList.add('is-playing');
}

function setProgress(done: number): void {
  progressFill.style.width = `${(done / TOTAL) * 100}%`;
  progressBar.setAttribute('aria-valuenow', String(done));
}

function stopPlayback(): void {
  run += 1;
  highlight(null);
  setProgress(0);
  statusEl.textContent = 'Stopped.';
  document.body.dataset.auditionState = 'idle';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function playSingle(name: SoundName): Promise<void> {
  const current = ++run;
  kit.enabled = true;
  kit.unlock();
  document.body.dataset.auditionState = 'playing';
  highlight(name);
  const meta = META[name];
  setProgress(SOUND_NAMES.indexOf(name) + 1);
  statusEl.textContent = `Playing ${name} — ${meta.zh}`;
  console.log(`[sound-test] ${name} — ${meta.zh}`);
  kit.play(name);
  await sleep(SLOT_MS);
  if (current !== run) return;
  highlight(null);
  setProgress(0);
  statusEl.textContent = `Played ${name} — ${meta.zh}`;
  document.body.dataset.auditionState = 'done';
}

async function playAll(): Promise<void> {
  const current = ++run;
  kit.enabled = true;
  kit.unlock();
  document.body.dataset.auditionState = 'playing';
  console.log(`[sound-test] start — ${TOTAL} effects, ${SLOT_MS / 1000} s each`);
  for (let i = 0; i < TOTAL; i++) {
    if (current !== run) return;
    const name = SOUND_NAMES[i]!;
    const meta = META[name];
    highlight(name);
    setProgress(i + 1);
    statusEl.textContent = `Playing ${i + 1}/${TOTAL}: ${name} — ${meta.zh}`;
    console.log(`[sound-test] ${i + 1}/${TOTAL} ${name} — ${meta.zh}`);
    kit.play(name);
    await sleep(SLOT_MS);
  }
  if (current !== run) return;
  highlight(null);
  setProgress(TOTAL);
  statusEl.textContent = `Done — played all ${TOTAL} effects.`;
  console.log('[sound-test] done');
  document.body.dataset.auditionState = 'done';
}

document.body.dataset.auditionState = 'ready';
root.querySelector<HTMLButtonElement>('#play-all')!.addEventListener('click', () => void playAll());
root.querySelector<HTMLButtonElement>('#stop-all')!.addEventListener('click', stopPlayback);
