# Land Battle Chess · 陆战军棋

An online man-vs-man and AI **Luzhanqi (Land Battle Chess)** game built with **HTML5 + CSS + TypeScript**. It supports **Classic Rules** and **Modern Rules (军种2)**, a **Game01–Game99 online lobby** with nicknames and spectating, and instant switching between **English** and **Simplified Chinese**. There is no UI framework; artwork, animation, sound and AI run in the browser, and online rooms are relayed through a public MQTT broker.

> 中文说明：[README.md](README.md). Maintainer guide (English): [docs/MAINTENANCE.md](docs/MAINTENANCE.md).
> Current AI principles, Master's implementation of the combat/action guidelines, and the original guidelines: [docs/AI-GUIDELINES.md](docs/AI-GUIDELINES.md).

**Current release: v1.8.45** · [Play online](https://lots.github.io/my-LandBattle/)

![English home screen](docs/screenshots/en-home.png)

## Features

- **Online Man-vs-Man Duel**
  - **Home online-entry icon**: the icon in front of the **Man-vs-Man · Online** card is now a `duel` symbol — two opposing player busts with a clash bolt between them — making it read clearly as player-vs-player combat rather than an ambiguous crossed-blades mark.
  - Play against another commander on a different device or browser through the **Game01–Game99** lobby. The old local hot-seat entry has been replaced by this online mode; the local hidden-play engine code remains for development.
- **Nicknames are required for players and unique while online**: pick one of 55 suggested Republic of China / WWII commanders (including warlord-era figures) or type a custom nickname (up to 24 characters); a name already claimed by a lobby user or seated player is rejected immediately.
  - **Red hosts, Blue joins**: click a free GameXX slot to host as Red and wait for a named Blue opponent; Blue joins a waiting `红方等待蓝方` slot. Games start immediately with randomised deployments; Red moves first.
  - **Joinable-room highlight**: rooms with a Red host already waiting for Blue are emphasised in the lobby with an amber rim, a soft pulse glow and a **JOIN** badge, so the second player can spot and click them at a glance. Spectators do not get the join highlight.
  - **The Red seat is protected**: once a host has opened a room, a later device cannot reopen the same slot as another Red player. The existing host vetoes competing Red claims; the second player joins as Blue, and a full room is watch-only.
  - **Spectators**: enter the lobby without a nickname and pick any live game; they cannot select or move pieces. Spectators see both sides, but **pieces standing in 大本营 (Headquarters) stay face-down by default**; the host’s open-board “Show Headquarters pieces” option controls whether they are shown.
  - Nicknames appear in the top bar and both player cards. Online rooms support both rule sets and use `wss://broker.emqx.io:8084/mqtt` for relayed messages; the Red host browser is authoritative while the room is open.
- **Versus AI**
  - Three difficulties: **Recruit / Veteran / Master**.
  - Runs in a Web Worker so animations stay responsive.
  - **Fair hidden information**: AI samples plausible hidden armies from public facts only and does not peek at hidden kinds or health.
  - **Formation Library**: open it from the home header or deployment page. Entry works like Deployment: in the 6 × 5 own-side formation editor, **click one piece and then another piece to swap them** (flag/mine/bomb/camp placement must remain legal). When satisfied, enter a name and click **Confirm formation · Add to library**; entries persist in `localStorage["luzhanqi-formations"]`. **Both built-in examples and user formations can be edited** (built-in edits persist in `luzhanqi-formation-overrides`; a modified built-in can be reset to default). Entries can also be applied to your setup, filled from the current setup, reset to the sample, or deleted; six built-in examples ship with the app: **Balanced, Aggressive, Defensive, Online Balanced and One Strong, Two Bombs** (all Master-compatible) plus Traditional Guard. Online Balanced and One Strong, Two Bombs are v1.8.23 online-guide-inspired layouts rebuilt legally for this game's 6 × 5 board. The AI chooses between a random deployment and a library example (50/50); a drawn example has a further **50% chance to be mirrored left-right** for unpredictability; Master only draws formations satisfying its HQ rule (non-flag HQ a platoon or company). Run `npm run compare:formations` for equal-strength head-to-head screening; a small self-play screen gave both new presets 6–2 vs the original Balanced at Veteran and 2–0 at Master ([report](tournament/formation-comparison/README.md), small samples); see [docs/MAINTENANCE.md](docs/MAINTENANCE.md).
- **AI-vs-AI live room (v1.8.24)**
  - New home entry **AI vs AI live**: choose the Red and Blue AI levels (Recruit / Veteran / Master) and the rule set, then create a public room.
  - Both sides are played automatically by the in-browser AI Worker, using the same Formation Library / 50% mirror deployment logic as normal AI games. Keep the host page open: it owns the authoritative state and re-broadcasts the public snapshot every 3 seconds.
  - The room occupies one `Game01–Game99` slot. The online lobby shows an **AI LIVE** badge and names such as `AI-Recruit vs AI-Master`; **human players cannot sit in it**. Anyone can click the room to enter the existing spectator mode and watch live (Headquarters pieces stay face-down by default; the host’s “Show Headquarters pieces in open play” setting at room creation controls them).
  - Spectators receive the final record; the host can save the game record or click **New AI live match** to return to the level picker. Leaving the page closes and clears the room.
- **Two rule sets, selectable before every game**
  - **Classic Rules**: original rank captures, single-occupant camps, special pieces.
  - **Modern Rules (军种2)**: health, random battle power, health damage, camp stacks/immunity, automatic retreats and full-round healing.
- **Bilingual UI (English / 简体中文)**
  - `EN` / `中文` buttons in the home header and game topbar switch immediately without losing the game.
  - Choice is saved in `localStorage["luzhanqi-lang"]`; a first visit defaults to English regardless of browser locale.
  - Home, options, setup, battle, battle log/history, toasts, callouts, modal dialogs, end screen, field manual, AI copy, ARIA labels and meta title/description are localized.
  - Both languages use the same **insignia piece skin** on face-up tiles: a badge in a dark medallion, the large label, and the symbol chip (`9…1`, `B`, `M`, `F`) underneath. In Chinese the large label is the game name (`司令`, `军长` … `军旗`); in English it is the reference code from the `Piece Symbol (EN)` table (`FM`, `GEN`, `MG`, `BG`, `COL`, `MAJ`, `CPT`, `LT`, `ENG`, `B`, `M`, `FLG`). The tile footprint is unchanged, and English face-up tiles do not print the full English name; it stays in English ARIA labels, reports and the manual. Hidden backs remain unchanged and show no badge/health.
- **Combat power summary**: both player cards show total combat power, average combat power and **special points**. Only surviving ranked pieces count (Field Marshal 100 … Engineer 20); Modern Rules scale by current health. Average = total ÷ surviving ranked pieces. Bombs and Landmines count separately as special points: 1 point each, **5 at the start** (2 Bombs + 3 Landmines). Replay/open play and game-over show both sides; in hidden play only your own side is shown and the opponent's values are masked as “—” to avoid leaking hidden pieces.
- **Complete local board engine**
  - 12 × 5 Luzhanqi board with roads, railways, camps, headquarters and diagonal camp links.
  - Full deployment constraints, combat, bomb/mine/engineer/flag rules.
- **Separate Options page**: the home header and in-game topbar both have an **Options** entry that opens a full page (not a modal). It manages **Reveal after combat**, the **no-combat move limit**, **Show Headquarters pieces in open play**, **Piece skin** and **Battle Report detail**, with room for more settings. Preferences are saved on this device and used for upcoming games; HQ display is off by default.
  - **Combat reveal option** (on the Options page): choose **Reveal** or **Do not reveal**; the **default is Do not reveal**. With Do not reveal, combatants stay hidden after a clash; a fallen Field Marshal still reveals its flag. With Reveal, both identities become public. Rematch/live-session replay keeps the current game's setting; edits on the Options page take effect next game.
  - **Battle Report detail** (on the Options page): **Full / Compact / Minimal**; the **default is Compact**. Compact shows only sides, actions and outcomes — no piece names, health or power. Minimal omits ordinary moves and routine clashes, keeping only key system events. Changes apply to new report entries only and never change what the board makes public.
  - **No-combat move limit** (on the Options page): default **20 moves**, adjustable with −/+ between **5–50** and saved on this device. A game started from a mode entry or **Play again** uses the latest value; a running game keeps the value it started with. A side that makes this many consecutive moves of its own without any battle loses immediately and the opponent wins. Counters are separate: **only the side that initiates a valid battle** resets its own counter; **the defender's count is unchanged**. In Modern Rules a battle is valid only when it removes health from either participant; an attack without health loss counts as a non-combat move and increases the attacker's counter. The left sidebar shows both live counters; either side approaching its limit (three or fewer quiet moves left) is highlighted, and the side to move also gets an “engage now” warning.
- Field Marshal-death flag reveal, no-moves loss, passivity loss on exceeding the per-side no-combat limit (legacy records without that field still replay with the old 100-ply draw); the selected Combat reveal setting and the quiet-move limit apply in both rule sets and to AI.
- **Animation & accessibility**
- Scatter-in, swap flips, lift/selection, route-following moves and railway trails, clashes, bursts, **in-situ blast + rolling smoke overlays** on every combat (heavier for bombs), floating damage labels, callouts, victory rays and confetti.
- **Record replay**: the third home option loads a saved `.lzq` record (pure AC2 for Classic, AC2 + JSON for Modern) into a view-only, fully open board with play/pause, step and jump controls. Piece travel is slowed down and combat replays the flash, shockwave and smoke overlay. The left **Record Replay** panel uses compact typography/spacing so the player cards directly above and below and the record meta stay visible without scrolling at 1280×720 / 1366×768 desktop viewports.
- **Save finished game records**: after game over (including resignation or no-moves), both the left sidebar and the result modal show a **Save record** button. Clicking it downloads a `.lzq` file — pure AC2 for Classic (with an LZQ resignation marker when needed), AC2 + JSON sidecar for Modern — which can be reopened from **Record replay** on the home screen. In online rooms the Red host records the authoritative game and sends the final record with the game-over snapshot to Blue and spectators.
- **Published sample-games folder**: the deployed site includes `samples/` with four complete AI-vs-AI games: the original **Classic, 75 plies** (Red wins) and **Modern, 325 plies** (Red wins), plus **Classic #2, 103 plies** (Red wins) and **Modern #2, 88 plies** (Blue wins). The home meta row has a visible **Sample games** link next to **Read the Field Manual**, and the replay page has **Browse sample games**; the gallery is also directly at `https://lots.github.io/my-LandBattle/samples/`. Choose **Auto-play / 自动播放** on any card to enter the view-only replay (`?sample=classic`, `?sample=modern`, `?sample=classic-2`, `?sample=modern-2`, skipping the splash). **The first visit shows “Tap to start auto-play with sound”**; one tap starts continuous playback from the beginning with every sound enabled (mobile browsers require this user gesture for audio). All four `.lzq` files can also be downloaded and opened manually from **Record replay** on the home screen.
- **Three-AI round robin (`tournament/`)**: `npm run tournament` runs a Classic double round-robin between Recruit / Veteran / Master (each pair plays both colours, six games, default Do-not-reveal and fixed seeds). **Round 1** (old records, kept in the `tournament/` root): all three finished tied first on 2 wins, 2 losses and 2 points. **Round 2** (`tournament/round-2/`): **Master won with 3 points (3W-1L)**, Veteran 2 points, Recruit 1 point. **Round 3** (`tournament/round-3/`, current AI with all six built-in presets and mirroring): **Master 4 points (4W-0L) first**, Veteran 2 points (2W-2L), Recruit 0 points (0W-4L); all six games ended by flag capture. Each round has six `.lzq` records, a standings `README.md`, `standings.csv` and `results.json` in its own subfolder; see [tournament/INDEX.md](tournament/INDEX.md) for all rounds. Each AI deploys with the app rule: 50% random / 50% built-in Formation Library example, then a 50% mirror chance; Master only draws officer-guard examples. The runner is `scripts/run-tournament.ts`.
  - **Combat audio**: a layered `clash` (blast + machine-gun burst + whizzing bullets), result cues (`hit`, `block`, `retreat`, `mine-clear`, `mine-hit`, `capture`), bomb explosions, and UI/game-flow sounds. Ten effects use bundled CC0 clips (Kenney via tuff-stuff/game-sounds, see [public/sounds/README.md](public/sounds/README.md)); five are synthesized live with Web Audio and sampled effects keep synth fallbacks.
- **Launch splash & home screen**: the portrait splash artwork is shown before the app for about **5 seconds**; click/tap it (or press Enter/Space/Escape) to continue early. The same artwork stays behind the home screen as a dimmed, softly blurred static fallback (shown before a clip has loaded, on load failure, and for `prefers-reduced-motion`), whose footer shows the app version (`Ver. 1.8.37`, injected from `package.json`).
  - **Home field reel**: the home backdrop randomly plays one of five battle clips from `public/media/home-reel/`. When a clip ends its last frame is held for **2 seconds**, then another clip is picked at random from the other four (no immediate repeats). Only the current clip is fetched; playback is muted and control-free. Navigating to a game stops the video and cancels its timers, and reduced-motion visitors / failed loads fall back to the static poster. A small HUD at the top-left of the hero stage names the current clip and its `01/05` position (localized as `战地影像` / `Field reel`). Logic: `src/ui/homeReel.ts`; ten unit tests: `src/ui/homeReel.test.ts`.
  - **Other screens**: setup, battle and replay use the splash poster as their full-bleed backdrop (softly blurred, dimmed and darkened with a vertical gradient). It is defined by `body[data-screen]:not([data-screen="home"])::before` in `base.css`; the home screen is excluded and keeps its field reel.
  - Keyboard focus rings, semantic buttons, board-node `aria-label`s, Escape closes non-result modals, `prefers-reduced-motion` support and a sound toggle.
- **Localized game-over tomb icon**: the battle marker in the middle of the result stats is now a tomb instead of crossed swords, switching with the UI language — a rounded burial mound with an upright tablet in Chinese mode, and a rounded Western headstone with a cross in English mode. The surrounding stats (alive counts, move number, casualties) are unchanged.
- **Responsive** across desktop, tablet and 390px phones. On phones the Chinese home title 陆战军棋 fits on one line at a slightly smaller size; desktop keeps the original two-line treatment.
- **Toggleable 3D perspective board (v1.8.37+; picking v1.8.38, prompts v1.8.39, animations/audio v1.8.40, proportions v1.8.41, cell marks v1.8.42, wood Phase 1 v1.8.43, rect marks + colour medallions v1.8.45)**: the game topbar now has a 3D/2D button that switches between the flat board and a 3D perspective board at any time during the same game without losing state. The 3D view paints a wooden board, board-plane base trays and upright block pieces on Canvas in centered one-point perspective; distant pieces scale with perspective. Canvas taps map back to the same 60 cells for moving, deployment, record replay, online play and AI live rooms. v1.8.38 raises the camera to a 36° downward pitch in a taller 10:7 frame, prioritises the current legal/swap destination markers, then hit-tests the visible front/top/side faces of each cuboid before falling back to the nearest cell. v1.8.39 removes the extra selected ring and double attack rings: the selected block gets a thin gold outline on the piece itself, while the prompt layer shows only deduplicated gold dots (move) and red perspective frames + X (combat), with teal frames for setup swaps. v1.8.40 brings 3D to animation/sound parity with 2D: eased piece travel along the route, move trails and hover route previews, clash wobble, new-game drop-in, reveal/setup-swap flips, in-situ combat blasts/smoke, bursts, floating score text, battle callouts, victory rays and confetti; audio uses the same shared `SoundKit` calls. v1.8.41 tunes the proportions to the reference: wider 7.2-unit board, larger `1.25 × 1.10` cell pitch, slimmer `0.76 × 0.24 × 0.40` blocks, and bases shrunk from 0.86-square trays to tight `0.80 × 0.34` rectangular mats, using nearly the full 10:7 frame. v1.8.42 paints the cell taxonomy directly onto the board surface: ordinary stations are footprint rectangles, camps are circles (inner dashed ring + Camp label), and headquarters are darker thicker double-framed footprint rectangles (HQ label); these marks are always drawn even on an empty board. v1.8.43 completes wood-feel Phase 1: a baked oak board grain plus shared red/blue stained-wood atlas for piece fronts/tops/sides and trays, full-colour insignia medallions with cream ink name/symbol printing on the wood (no opaque UI panels), unified warm key-light and lower-right shade, and baked assets under `src/assets/wood/` regenerable with `scripts/generate-wood-assets.py`. The preference is stored locally in `luzhanqi-board-view`; the 2D DOM board still drives timing/accessibility structure, and the 3D view does not affect rules or AI.

## Quick start

Node.js 22+ is recommended (Vite 8 / TypeScript 7).

```bash
npm install
npm run dev
# Open the printed URL, normally http://127.0.0.1:5173/
```

On Windows you can double-click `play.bat`; it installs missing dependencies, starts Vite and opens the browser. **Closing the game page stops the server after a 2-second reload grace period and closes the `play.bat` window automatically.** Use `play.bat --no-open` to only start the server.

Production build and preview:

```bash
npm run build
npm run preview
```

`dist/` is a fully static site.

## How to play

1. After the launch splash the app **stays on the home screen** and waits for the player to choose **Man-vs-Man · Online** or **Versus AI**; it no longer preselects online mode automatically. In the online entry dialog, choose/type a nickname to enter the lobby, or leave it blank and click the spectator button. Use the `EN` / `中文` button (home header or in-game topbar) to switch language at any time.
2. Choose **Classic Rules** or **Modern Rules** in the online entry or AI options dialog. For online play, enter or pick a nickname and enter the lobby; skip the nickname to enter as a spectator.
3. Online: click a free **GameXX** slot to host as Red, or join a waiting Red slot as Blue. Games start immediately with random deployments. AI mode: in the options dialog choose a difficulty, then deploy by swapping your own pieces or using **Shuffle setup**, and confirm when satisfied.
4. Move: select your piece, then click a gold marker (empty target) or a red ring (legal attack). Hover/focus previews the route. In Modern Rules a voluntary move may enter an own camp **only when that camp is empty**; only automatic low-health defender retreats may enter an occupied camp and stack. When a camp holds a stack, clicking it cycles through selectable pieces.
5. Use the sidebars for turn/AI state, living-piece counts and battle report; the topbar opens the manual, restarts or exits and toggles sound/language.
6. Replay: choose **Record replay** on the home screen and select a `.lzq`, `.ac2` or `.txt` record. The viewer shows both armies face-up and is watch-only, with play/pause, previous/next and jump-to-start/end; moves and combats replay at a slower cinematic pace and cannot be edited or played as live moves. A finished game can be downloaded with **Save record** in the result modal or left sidebar, then reopened here. You can also open the published `samples/` folder and press **Auto-play** on any of the four bundled sample games. When sound is enabled, sample deep links first show a **Tap to start auto-play with sound** prompt — mobile browsers need that tap to permit audio.

### Piece symbol badges

Every visible piece carries the same language-neutral symbol badge beneath the large label in the insignia skin:

| Badge | Ranked piece |
|---|---|
| `9` | Field Marshal (司令) |
| `8` | General (军长) |
| `7` | Major General (师长) |
| `6` | Brigadier General (旅长) |
| `5` | Colonel (团长) |
| `4` | Major (营长) |
| `3` | Captain (连长) |
| `2` | Lieutenant (排长) |
| `1` | Engineer (工兵) |
| `B` | Bomb |
| `M` | Landmine |
| `F` | Flag |

The numerals are comparable strength ranks (9 strongest → 1 weakest); they are not scores. Hidden pieces carry no badge, kind class or health markup.

## Classic Rules summary

- Roads move one step; camps also connect diagonally.
- Railways: non-engineers move any distance in a straight line and cannot turn; an Engineer may turn freely anywhere on the rail network.
- Higher rank beats lower rank; equal ranks destroy both. Ranks run Field Marshal > General > Major General > Brigadier General > Colonel > Major > Captain > Lieutenant > Engineer.
- A camp protects its occupant (Classic: one piece per camp; it may leave normally).
- Headquarters pin any piece inside; mines and flags never move. Flag must start in a headquarters, mines in the last two ranks, bombs not on the front row; camps start empty.
- A bomb destroys itself and any opposing piece except a flag; bombing a flag still wins. Only an Engineer clears a landmine; every other attacker dies to a landmine and the landmine survives. Engineer-vs-landmine leaves the Engineer alive in the landmine's cell.
- After a clash, both participants become public only when **Reveal after combat** was selected before the game; the default is **Do not reveal**. If a Field Marshal dies, its side's flag is revealed regardless.
- Capture the enemy flag to win. A side with no legal move when its turn arrives loses. A side with N consecutive non-battle moves of its own loses (N defaults to 20 and is adjustable between 5 and 50 on the Options page; only a valid battle resets the initiator's own counter, the defender's is unchanged; in Modern Rules a battle is valid only when it reduces either participant's health, otherwise it counts as a non-combat move). The old 100-ply draw remains only for legacy records that lack the limit field.
- Online play hides unrevealed pieces per player in the UI and in relayed snapshots; spectators receive all non-Headquarters pieces face-up. The public MQTT relay and host-authoritative room are a lightweight casual-play solution, not a hardened anti-cheat server.

## Modern Rules (军种2) summary

Unchanged from Classic unless stated: deployment, movement, Engineer railway turns and landmine clearing, Bomb/Landmine/Flag special rules, Field Marshal-death flag reveal, the Combat reveal setting, flag capture, no-moves loss and the per-side no-combat move limit.

- **Health**: ranked pieces start at 100%, an integer 0–100. Bombs/mines/flags have no health and are not health-fought.
- **Ability**: Field Marshal 100, General 90, Major General 80, Brigadier General 70, Colonel 60, Major 50, Captain 40, Lieutenant 30, Engineer 20 (levels 10…2).
- **Battle power**: each side rolls `r ∈ (0,1]`; power = `ability × current health% × r`. Higher power wins.
- **Damage**: the winner loses no health. The loser loses `(power difference) × another independent roll d ∈ (0,1]`, rounded to the nearest whole percentage, minimum 1 for positive damage, clamped at 0%. Implementation uses `roll = 1 − Math.random()` for each factor; AI search passes a seeded RNG through every simulated battle.
- **Rare exact tie convention**: both sides lose `round(tied battle power × damage roll)`, minimum 1; then normal death/retreat rules apply.
- **Losing defender**: health ≤0 → dies; the winning attacker advances into its cell. Health **1–29** → automatically retreats to the nearest own-half camp; **the winning attacker advances into the vacated cell**. Health **≥30** → stays in its cell; the attacker also stays.
- **Losing attacker**: never retreats; stays at its origin with its remaining health and can keep moving/attacking even below 50% (power uses current health). It only dies at ≤0 health. **A winning attacker advances when the defender dies or retreats to a camp**; the rare exact-tie case follows the tie convention above.
- **Modern camps**: only the 5 camps in your own half can be entered/used. **A voluntary road move may enter an own camp only while it is empty**; only an automatic retreat caused by a defender ending at **1–29%** health may enter an occupied own camp (and stack there). That is why Modern camps can hold multiple same-side pieces even though players cannot voluntarily stack into them. Camp pieces cannot be attacked or fight. A ranked piece needs health **strictly above 50%** to leave a camp or attack from it; at ≤50% it can only stay and heal. Specials such as Bombs keep normal mobility and are not health-gated. Any own mobile piece may enter an **empty** own camp via a normal road move.
- **Healing**: after every full round (Red and Blue have each acted; i.e. after Blue's move), every ranked piece in any camp regains **+5%** health, capped at 100%, before the no-combat-limit / no-moves checks. Specials have no health and are skipped.
- **Quiet-move accounting**: new games use the per-side limit above — whichever side's own consecutive battle-free count reaches N loses. When a side initiates a valid battle, only that attacker resets its counter; the defender's count is unchanged. In Modern Rules a battle is valid only when it removes health from either participant (including an exchange where only the attacker is damaged); special-piece fights with no health loss count as non-combat and increase the attacker's counter. Replays of legacy records without the limit field keep the old 100-ply draw rule.
- **Retreat destination**: nearest own-half camp by Manhattan grid distance; ties choose the lower cell index.
- **Local choices / assumptions**: health is an integer; damage uses already-rolled battle powers; the camp distance tie-break and rare-tie damage rule above are documented implementation choices. These are mirrored in the in-app field manual (both languages) and unit tests.

## AI

Implemented in `src/engine/belief.ts`, `src/engine/ai.ts` and `src/engine/aiWorker.ts`; the full rules engine is `src/engine/rules.ts`.

1. **Information-set sampling**: from revealed enemies, public movement (`hasMoved`) and setup constraints, AI samples plausible hidden formations. Modern camp stacks are sampled by piece ID, not cell; hidden regular pieces get 100 health, hidden specials get none.
2. **Candidate scoring**: for every legal AI move, simulate across shared sampled worlds and average the result. Modern randomized combat also uses the injected seeded RNG, never the real hidden state.
3. **Search**: Recruit = top-3 weighted random after static scoring; Veteran = 1-ply opponent reply; Master = 1-ply screening then 2-ply search for the top 10 candidates.
4. **Evaluation**: signed material value + positional value (advancement, camp, distance to enemy flag); Modern scales both by current health fraction. Zero-sum across colours. New games also include the per-side no-combat limit: counters above `limit − 4` add urgency — each extra quiet move is worth 16 for Recruit/Veteran or 24 for Master, rewarding pressure on the opponent while penalizing the AI's own count. Legacy states without the limit are unchanged.
5. **AI deployment source**: each AI game chooses between random layout construction and a library example (50/50); the library contains built-in examples and user-saved formations. A drawn example has a further 50% chance to be mirrored left-right (columns 0↔4 and 1↔3) for unpredictability. Master only draws formations whose non-flag HQ is a platoon or company (mirroring swaps the two HQ columns and preserves that rule); Recruit/Veteran may use any legal example. With no eligible example it falls back to random construction.
6. **Master guideline layer**: Master additionally applies the six heuristic principles in [docs/AI-GUIDELINES.md](docs/AI-GUIDELINES.md) — officer/platoon HQ guard, Bomb priority targets and avoiding low-ranked trades, revealed-flag priority, Major General/Brigadier General vanguard with Bombs/General/Field Marshal support, caution after a higher rank is eliminated, and **occupying an empty own-half camp first when the opponent could legally enter it next turn to gain mobility** (Classic shared camps; Modern forbids opponent camp entry). Master's Blue deployment enforces the HQ rule; Recruit and Veteran keep their original evaluation.

| Level | Worlds | Reply plies | Selection |
|---|---:|---|---|
| Recruit 新兵 | 4 | 0 | weighted random among top 3 — sometimes errs |
| Veteran 老兵 | 10 | 1 (opponent reply) | highest expected score |
| Master 名将 | 14 | screen 1 ply, then deep search 2 plies for top 10 | highest expected score; Master guideline layer enabled |

> The current implemented AI principles, Master's heuristic implementation of the guidelines, and the product-owner's original principles are all recorded in [docs/AI-GUIDELINES.md](docs/AI-GUIDELINES.md). They are not absolute hard rules: Master still weighs material, tactics and opponent replies.

AI is a heuristic PIMC player, not a solved-optimal engine. Settings are tuned for browser latency.

## Project layout

```text
src/
  engine/             pure TypeScript rules, belief and AI (no DOM)
    types.ts          GameState / Piece / Move / ruleset / health / outcome types
    board.ts          coordinates, adjacency, rail edges, camps, headquarters, territory
    pieces.ts         piece metadata incl. zh/en names, blurbs, badges, ability/level
    setup.ts          random legal layouts, validation, swaps, makePiece/health
    occupancy.ts      unified cells + Modern campStacks occupancy helpers
    rules.ts          move generation, Classic/Modern battles, retreats, heal, state transitions
    belief.ts         AI information-set sampling (camp stacks by piece id; hidden health reset)
    ai.ts             evaluation, RNG-threaded minimax, three levels, English/Chinese copy
    aiWorker.ts       Worker entry
    record.ts         LZQ record parser and replay-frame validation (AC2 / AC2+JSON)
  ui/
    app.ts            stateful controller + all screen markup (localized via i18n)
    i18n.ts           all EN/中文 UI copy, language persistence, labels, log text
    boardView.ts      board SVG + piece/node/marker markup, bilingual ARIA labels
    effects.ts        movement, clashes, bursts, callouts, route preview
    audio.ts / ambient.ts / icons.ts / splash.ts
    homeReel.ts       randomized five-clip home field reel, muted autoplay and poster fallback
    homeReel.test.ts  reel selection / no-repeat / fallback tests
  net/online.ts       MQTT lobby presence, room protocol, hidden-info redaction, general-name list
  styles/             design tokens, home, board, game, overlays, online lobby, splash
public/media/home-reel/   five home field-reel clips + poster stills; provenance in public/media/README.md
records/              bundled Classic/Modern AI-vs-AI .lzq samples for replay and tests
tournament/           three-AI archive (Round 1 root, round-2/, round-3/, formation-comparison/)
public/samples/       published sample-games folder (index.html + four .lzq records) with auto-play links
Reference/PDF/        six offline reference/bilingual PDFs; provenance, rights and SHA256 checksums in Reference/PDF/README.md
scripts/play-ai-record.ts  AI-vs-AI record generator (`npm run record:ai`)
scripts/run-tournament.ts  three-AI double round-robin + standings generator (`npm run tournament`)
scripts/compare-formations.ts  equal-strength formation self-play screening (`npm run compare:formations`)
  scripts/              Playwright verification + AI benchmark
  docs/                 maintainer guide + curated screenshots
  public/sounds/        10 CC0 clips + source/license notes
```

## Commands & verification

```bash
npm run dev           # Vite dev server, normally 127.0.0.1:5173
npm run build         # tsc --noEmit + vite build
npm run preview       # preview dist
npm test              # 140 Vitest tests
npm run ai:bench      # AI latency and self-play
npm run record:ai     # generate the classic/modern AI-vs-AI .lzq sample records
npm run compare:formations # equal-strength self-play screening of new formations vs Balanced
npm run verify:ui     # Classic browser regressions (dev server + system Chrome)
npm run verify:modern # Modern rules UI: options, health, combat, camps, AI, mobile
npm run verify:language # EN/中文 switching, English battle copy, persistence, English mobile
```

All browser scripts use `playwright-core` with the locally installed Chrome; override `CHROME_PATH` if needed. They write process screenshots to ignored `shots/`; selected final images are kept in `docs/screenshots/`.

The checked-in `npm run verify:ui` / `verify:modern` / `verify:language` scripts were written for the earlier **local hot-seat** entry (they click the old Local Duel card and the old options dialog) and have **not yet been updated for the online lobby/splash flow**; treat them as legacy regression references rather than the current release gate. The release gate is `npx tsc --noEmit`, `npm test` (140 tests) and `npm run build`, which run in the GitHub Pages deployment workflow. Online/spectator/splash flows are verified manually with three isolated browser profiles as described in the maintainer guide. Production preview verification (`node scripts/verify-prod.mjs`) also follows the legacy local-flow selectors.

Latest verified results for **v1.8.45**: `npm test` **140/140 passed**; `tsc --noEmit` passed; production build passed; the GitHub Pages deployment passed. The earlier Classic/Modern/bilingual browser suites passed on the pre-online snapshot; online lobby, nickname, spectator-HQ-hiding, and two-way move sync were verified in separate headless browser sessions. Home field-reel playback and the replay viewer (bundled `.lzq` upload, step, pause/play, live animation) were verified in headless Chrome.

## More screenshots

| | |
|---|---|
| ![Launch splash](docs/screenshots/splash.png) | ![Online lobby](docs/screenshots/online-lobby.png) |
| Launch splash (≈5 s; click/tap to skip) | Online lobby with Game01–Game99 |
| ![Online battle](docs/screenshots/online-battle.png) | ![Spectator view](docs/screenshots/online-spectator.png) |
| Online duel: nicknames in the topbar and player cards | Spectator: all pieces visible except Headquarters |
| ![English options](docs/screenshots/en-options.png) | ![English deployment](docs/screenshots/en-setup.png) |
| English options dialog | English Modern deployment screen |
| ![English field manual](docs/screenshots/en-rules.png) | ![English AI options](docs/screenshots/en-ai-options.png) |
| English field manual | English AI difficulty cards |
| ![English modern battle](docs/screenshots/en-battle.png) | ![English modern callout](docs/screenshots/en-modern-callout.png) |
| English Modern battle UI | English Modern battle callout and log |

More images (all in `docs/screenshots/`): `home.png`, `replay.png`, `save-record.png`, `samples.png`, `rules.png`, `options.png`, `formations.png` (Formation Library), `ai-live-options.png` (AI live room), `3d-view.png` (3D perspective view), `setup.png`, `route-preview.png`, `battle-callout.png`, `modern-options.png`, `modern-battle.png`, `modern-callout.png`, `modern-camp-stack.png`, `modern-camp-select.png`, `modern-ai-callout.png`, `modern-ai-after-response.png`, `en-options.png`, `en-setup.png`, `en-battle.png`, `en-rules.png`, `en-ai-options.png`, `en-modern-callout.png`, `en-modern-thinking.png`, `en-mobile-home.png`, `en-insignia.png`, `zh-insignia.png` (bilingual insignia piece skin: English reference codes vs Chinese names).

## Scope & notes

- Included: online man-vs-man duel (Game01–Game99, nickname picker/custom names, Blue join, live spectators with HQ-only hiding), AI hidden play at three levels, AI-vs-AI live rooms with online spectators, Classic and Modern Rules, live English/Chinese switching, splash screen, randomized home field reel over a static fallback, full-bleed non-home backdrop, version in the home footer, layered combat sound/visual effects, sound audition page, **record replay** (`.lzq` / AC2 loading, play/pause/step/jump and combat replay), **saving finished game records** (`.lzq` download from the left sidebar and result modal), **published sample-games folder** (`samples/` with two AI games and auto-play deep links), responsive layout, static build, GitHub Pages deployment, auto-closing `play.bat`.
- Not included: accounts/authentication, reconnect/resync after a page reload, private/self-hosted game servers, turn timers, anti-cheat guarantees, save/resume, flip-chess mode, record editing, board editor. Changing the commander suggestion list is server-free: edit `GENERAL_NAMES` in `src/net/online.ts`. Replays re-simulate records with the current rules; a Modern record made before v1.2.1 that contains a defender retreat may fail validation because of the attacker-advance change (records do not yet carry a rule-version tag).
- Online rooms rely on the public MQTT broker `broker.emqx.io`: both players need internet access, the Red host must keep the page open, and closing the page ends the room. Snapshots sent to Blue and spectators are redacted by role, but the host browser holds the full state and there is no authenticated server arbiter.
- Fonts prefer installed Chinese brush/Kai fonts for Chinese names/headings; Latin UI falls back to serif stacks. Decorative brand and hidden-back seals, Chinese piece-name calligraphy, and the bilingual default Insignia skin are part of the visual identity. The home hero stage shows three large tiles: face-up Red 司令, face-up Blue 军长 and one hidden-back tile with the 军 seal; both face-up tiles use the Insignia skin (`FM`/`GEN` labels and `9`/`8` chips in English; `司令`/`军长` and `9`/`8` in Chinese). Functional text is localized through `src/ui/i18n.ts`.

## Licence

Unless otherwise stated, the project's original source code and project-authored content are available under the [MIT License](LICENSE). The MIT License does not change the terms of third-party material: reference assets and derived Chinese notes marked CC BY-SA or under other terms in `Reference/`, the third-party rules/reference PDFs in `Reference/PDF/`, and the CC0 sound samples in `public/sounds/`, remain under their respective terms. See [Reference/CREDITS.md](Reference/CREDITS.md), [Reference/PDF/README.md](Reference/PDF/README.md) and [public/sounds/README.md](public/sounds/README.md) for full attribution and licence details.
