# 军种徽章棋子 · 样张 / Insignia Piece Samples

这是一个徽章棋子的概念样张与素材来源文件夹：12 种棋子各做了一枚「红方」和一枚「蓝方」实体化棋子和对应的透明徽章图标。

> **当前状态（v1.6.0 起）：** 两种语言的**明子棋子**都已采用本文件夹的徽章方案：`icons/` 的 12 枚透明徽章图标复制到 `src/assets/insignia/` 并由 `src/ui/boardView.ts` 渲染为「徽章窗 + 大标签 + 符号徽记」皮肤。大标签在中文模式显示中文棋名（司令…军旗），English 模式显示按 `Piece Symbol (EN)` 表的参考代码（FM、GEN…FLG）；符号徽记在下方（9…1 / B / M / F）。`icons/` 源自项目使用 Google Gemini **Nano Banana** 生成、于 2026-12-25 记录的参考图 `../军种EN4.jpeg`；完整生成链与条款记录见 [`../AI-GENERATION.md`](../AI-GENERATION.md)，来源汇总见 [`../CREDITS.md`](../CREDITS.md)。`samples/`、`blue/`、`contact-sheet*.png`、`preview.html` 仍是离线设计样张，不会全部打入站点。

## 先看什么

- 用浏览器打开 [`preview.html`](preview.html)：可在「双方 / 红方 / 蓝方」之间切换，点击棋子可打开 896×592 的原尺寸 PNG。
- [`contact-sheet.png`](contact-sheet.png)：红方 12 枚样张总览（4 × 3）。
- [`contact-sheet-blue.png`](contact-sheet-blue.png)：蓝方 12 枚样张总览。
- [`english-mode-replay-preview.jpg`](english-mode-replay-preview.jpg)、[`chinese-mode-replay-preview.jpg`](chinese-mode-replay-preview.jpg) 与 [`english-mode-setup-preview.jpg`](english-mode-setup-preview.jpg)：两种语言的实机皮肤截图（回放全明棋 / English 人机布阵；暗子背面保持原设计）。

> 两张 `contact-sheet*.png` 总览图现为**纯英文标签**，英文名、符号与 Reference Code 按参考文档 [`../军种2.md`](../军种2.md) 底部的 `Piece Symbol (EN)` 表。`samples/`、`blue/` 与 `preview.html` 仍是中文/双语版单枚样张，但其中的英文名也已于 v1.6.4 统一为同一张表的新名称（Field Marshal、General、Major General…FLG / Landmine）。

## 文件夹内容

- `icons/` — 从项目用 Nano Banana 生成的 [`../军种EN4.jpeg`](../军种EN4.jpeg) 裁切并去底的 12 枚透明徽章图标（约 2× 放大）；生成链与日期见 [`../AI-GENERATION.md`](../AI-GENERATION.md)。
- `samples/` — 12 枚**红方**棋子样张，896×592 PNG，透明背景（棋子本身带投影）。
- `blue/` — 12 枚**蓝方**棋子样张，尺寸和命名与红方一一对应。
- `preview.html` — 独立画廊，双击即可离线打开。
- `contact-sheet.png`、`contact-sheet-blue.png` — 双方总览图。

## 徽章与棋子对应关系

棋子中文名沿用游戏现有的 `司令…排长 / 工兵 / 炸弹 / 地雷 / 军旗` 体系；徽章图案与英文等级称号来自参考图 `军种EN4.jpeg`。自 v1.6.3 起游戏英文名已统一采用参考表的英文名（Field Marshal、General、Major General…），因此样张卡片与游戏内使用同一套英文名。

| # | 游戏棋子 | 游戏英文名 | 现有符号 | 参考图徽章 | 参考图代码 | 样张文件 |
|---|---|---|---|---|---|---|
| 01 | 司令 | Field Marshal | 9 | Field Marshal | FM | `01-commander.png` |
| 02 | 军长 | General | 8 | General | GEN | `02-army.png` |
| 03 | 师长 | Major General | 7 | Major General | MG | `03-division.png` |
| 04 | 旅长 | Brigadier General | 6 | Brigadier General | BG | `04-brigade.png` |
| 05 | 团长 | Colonel | 5 | Colonel | COL | `05-regiment.png` |
| 06 | 营长 | Major | 4 | Major | MAJ | `06-battalion.png` |
| 07 | 连长 | Captain | 3 | Captain | CPT | `07-company.png` |
| 08 | 排长 | Lieutenant | 2 | Lieutenant | LT | `08-platoon.png` |
| 09 | 工兵 | Engineer | 1 | Engineer | ENG | `09-engineer.png` |
| 10 | 炸弹 | Bomb | B | Bomb | B | `10-bomb.png` |
| 11 | 地雷 | Landmine | M | Landmine | M | `11-mine.png` |
| 12 | 军旗 | Flag | F | Flag | F | `12-flag.png` |

每个文件名同时存在于 `samples/`（红方）和 `blue/`（蓝方）。

## 设计与来源说明

- 参考图 [`../军种EN4.jpeg`](../军种EN4.jpeg) 由项目于 2026-12-25 使用 Google Gemini Nano Banana 生成（本地文件日期；完整记录见 [`../AI-GENERATION.md`](../AI-GENERATION.md)）。12 枚徽章从该 JPEG 的 12 个格子中裁切后去除深蓝背景；边缘做了轻度平滑，并在透明底上保留原图的徽章细节。
- 棋子版式沿用现有棋子的材质语言：红/蓝渐变底、圆角金属边框、顶部高光、暗色徽章窗、楷体中文名、Georgia 英文名和现有角落符号徽记（9…1 / B / M / F）。司令额外保留金色强调边框。
- 参考图是 1152×864 的位图，因此图标放大约 2× 后仍略有柔化；这适合作为样张评审，不适合作为最终高分素材。确定方向后建议按徽章重绘矢量版。
- 该徽章方案自 v1.6.0 起已是运行时明子皮肤；本目录的 `samples/`、`blue/`、`contact-sheet*.png` 与 `preview.html` 仍保留为设计样张。
