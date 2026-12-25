# 首页战地影像 / Home field reel

本目录的 `home-reel/` 提供首页背景轮播使用的 5 段战地短片与对应海报。素材由本项目的 **Blast Lab — Five WWII battlefield explosion studies** 程序化渲染生成，不使用 stock footage、照片或真实弹药影像；风格化效果研究，不用于技术复原。来源与许可说明也记录在 [Reference/CREDITS.md](../../Reference/CREDITS.md)。

| 片段 / Clip | 视频 | 海报 | 画面 |
| --- | --- | --- | --- |
| 01 · 迫击炮 / Mortar strike | `01-mortar-strike.mp4` | `01-mortar-strike.jpg` | 诺曼底树篱草地中的迫击炮落点 |
| 02 · 坦克中弹 / Tank hit | `02-tank-hit.mp4` | `02-tank-hit.jpg` | 公路上的 M4 谢尔曼中弹 |
| 03 · 航拍轰炸 / Aerial bomb | `03-aerial-bomb.mp4` | `03-aerial-bomb.jpg` | 侦察照片视角的炸弹落点 |
| 04 · 黄昏炮击 / Dusk barrage | `04-dusk-barrage.mp4` | `04-dusk-barrage.jpg` | 黄昏中的村庄炮击 |
| 05 · 弹药堆殉爆 / Ammo dump | `05-ammo-dump.mp4` | `05-ammo-dump.jpg` | 前线补给点的弹药堆连锁爆炸 |

- 规格：每段 **4.0 秒、640×360、24 fps、静音 H.264 MP4**；JPG 为冲击瞬间的海报帧。
- 首页行为：随机播放一段，`ended` 后保持最后一帧 **2 秒**，再从其余 4 段中随机选下一段（不会连续重复）；一次只加载当前片段，静音、无控件。
- 回退：`prefers-reduced-motion`、视频加载失败或未就绪时显示静态海报（`.home::before`）；离开首页（对局、布阵、棋谱回放）会停止视频并释放计时器/缓冲。
- 实现：`src/ui/homeReel.ts`、`src/ui/app.ts`（`mountHomeReel`/`stopHomeReel`）、`src/styles/home.css`；测试：`src/ui/homeReel.test.ts`。
- 生成来源：`explosion-samples/` 工作目录中的 Blast Lab（`README.md`、`render.py`、`manifest.json`、`clips/`、`posters/`）；本仓库只携带发布用 MP4 与 JPG 海报。若重新生成，请同步此目录并更新 `Reference/CREDITS.md`。

## English

`home-reel/` contains five battlefield clips and poster stills used by the randomized home-screen backdrop. They come from the project's **Blast Lab — Five WWII battlefield explosion studies**, drawn procedurally frame by frame with no stock footage, photographs or real ordnance; they are stylised effect studies, not technical reconstructions. See [Reference/CREDITS.md](../../Reference/CREDITS.md) for the provenance note.

Each clip is a **4.0 s, 640×360, 24 fps, silent H.264 MP4**; the matching JPG is its impact-still poster. The home reel plays one clip muted at a time, holds the final frame for **2 seconds**, then picks another clip at random (never the same one twice in a row). Reduced-motion visitors and load failures fall back to the static poster. Leaving the home screen pauses the video and releases its timers/buffer.
