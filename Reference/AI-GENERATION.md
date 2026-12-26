# AI 生成素材来源记录 / AI-generated artwork provenance

记录编制日期：**2026-12-26**（Asia/Kuala_Lumpur）

依据：项目负责人于 2026-12-26 的说明，以及仓库文件的本地时间记录。本记录用于保存来源信息，不是法律意见。

本项目使用 Google Gemini 的 **Nano Banana** 图像模型生成了以下美术素材。两组素材均为项目生成素材，不是第三方图库、扫描件或库存素材。

## 1. 启动画面 / Splash artwork

- **产物：** `Reference/splash-screen/陆军棋1.jpeg` … `陆军棋5.jpeg`；应用采用 `陆军棋3.jpeg`，运行时副本为 `src/assets/splash-screen.jpg`。
- **生成模型：** Google Gemini Nano Banana。
- **生成日期：** 运行时采用的 `陆军棋3.jpeg` 生成于 **2026-12-24**（项目负责人说明为两天前生成，与本地文件时间记录一致）。同组候选的文件时间记录为：`陆军棋1`–`陆军棋3` 日期 2026-12-24，`陆军棋4`–`陆军棋5` 日期 2026-12-25。
- **生成链：** Nano Banana 生成 → `Reference/splash-screen/陆军棋3.jpeg` → 复制为运行时 `src/assets/splash-screen.jpg`（两文件 SHA-256 相同）→ 启动画面、首页背景回退及 `docs/screenshots/` 中的启动画面截图。

## 2. 军种徽章图标 / Insignia icons

- **产物：** 参考图 `Reference/军种EN4.jpeg`（1152×864，含 12 个徽章格）、`Reference/insignia-piece-samples/icons/*.png`（12 枚透明图标）及运行时 `src/assets/insignia/*.png`（12 个对应文件）。
- **生成模型：** Google Gemini Nano Banana（参考图 `军种EN4.jpeg`）。
- **生成日期：** **2026-12-25**（`军种EN4.jpeg` 与 `icons/*.png` 的本地文件时间记录；运行时副本于 2026-12-26 随 v1.6.0 纳入）。
- **生成链：** Nano Banana 生成参考图 `军种EN4.jpeg` → 项目从 12 个格子裁切、去除深蓝底并轻度平滑为 `Reference/insignia-piece-samples/icons/*.png` → 复制为运行时 `src/assets/insignia/*.png` → 由 `src/ui/boardView.ts` 渲染到明子棋子。`samples/`、`blue/`、`contact-sheet*.png`、`preview.html` 与 `docs/screenshots/` 中的徽章界面是这些图标的项目衍生样张。

仅作参考、不参与上述运行时生成链的 `Reference/军种EN1.jpeg`–`军种EN3.jpeg` 尚未记录来源；它们不影响运行时徽章图标的来源记录。

## 条款记录 / Terms record

- Google 生成内容所适用的条款取决于实际使用的服务入口（例如 Gemini 应用，或经 Google AI Studio / Gemini API 调用）。核对日期 2026-12-26 的官方入口：
  - [Gemini API Additional Terms of Service](https://ai.google.dev/gemini-api/terms)
  - [Google Terms of Service](https://policies.google.com/terms)
- Google 的 Gemini API 附加条款说明：Google 不主张对生成内容的所有权，但可能为其他用户生成相同或相似的内容，使用者需对生成内容的使用负责。
- **尚未归档的生成记录：** 当时使用的具体 Google 产品入口、账户/套餐层级、提示词、模型版本与响应 ID、以及生成当日的条款快照。这些应由项目负责人在私有来源记录中补齐。现有仓库不将它们表述为已归档。

## 维护说明

素材重新生成或替换时，请同步更新本文件的日期、模型、生成链与产物路径，并在 [CREDITS.md](CREDITS.md) 保持对应说明。不要删除原始生成图，也不要把 AI 生成素材描述为人类手绘或外部授权素材。
