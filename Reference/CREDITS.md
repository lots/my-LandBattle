# 来源与许可 / Credits & Licences

收集日期：2026-12-23。本文件说明 `Reference/` 中各素材的来源、作者、许可及本地改动。

## 开放许可的图片（Wikimedia Commons）

### 二人军棋棋盘

- 原图：[File:陸戰棋 board.svg](https://commons.wikimedia.org/wiki/File:%E9%99%B8%E6%88%B0%E6%A3%8B_board.svg)
- 作者：Mliu92
- 许可：[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- 本地文件：[diagrams/junqi-board-2p.svg](diagrams/junqi-board-2p.svg) 为原图；[diagrams/junqi-board-2p.png](diagrams/junqi-board-2p.png) 是 Wikimedia 提供的 960×1680 PNG 缩略渲染，未裁剪内容。

### 四国军棋棋盘

- 原图：[File:4LZQ board.svg](https://commons.wikimedia.org/wiki/File:4LZQ_board.svg)
- 作者：Mliu92
- 许可：[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- 来源说明：作者标注该图衍生自 [File:Junqi Gameboard.svg](https://commons.wikimedia.org/wiki/File:Junqi_Gameboard.svg)（Blodance，公共领域）。原旧图每方少画了一个行营，本目录采用修正后的 4LZQ 图。
- 本地改动：
  - [diagrams/junqi-board-4p.svg](diagrams/junqi-board-4p.svg) 仅在根部增加 20px 绘图边距：`width="560" height="560" viewBox="-20 -20 560 560"`，图形本身未改。
  - [diagrams/junqi-board-4p.png](diagrams/junqi-board-4p.png) 为 Wikimedia 的 960×960 渲染图加 37px 白边，并已合并到白色背景（1034×1034）。

### 棋子图标（24 张）

- 作者：Mliu92
- 来源：Wikimedia Commons 的 [Land Battle Chess 分类](https://commons.wikimedia.org/wiki/Category:Land_Battle_Chess)。原始 SVG 文件为 `File:LZQ-XXy.svg`，其中 `XX` ∈ `01,02,03,04,05,06,07,08,09,BB,FF,MM`，`y` ∈ `r,b`；例如 [File:LZQ-09r.svg](https://commons.wikimedia.org/wiki/File:LZQ-09r.svg)、[File:LZQ-09b.svg](https://commons.wikimedia.org/wiki/File:LZQ-09b.svg)。
- 许可：[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- 本地文件：[pieces/LZQ-*.png](pieces/) 是 Wikimedia 生成的 500×250 透明 PNG 缩略图，内容为对应的原始 SVG，仅更改了文件名后缀。
- 本地衍生图：[pieces/junqi-pieces-contact-sheet.png](pieces/junqi-pieces-contact-sheet.png) 将上述 24 张 PNG 缩小后排版，附中文名称与编号，按 CC BY-SA 4.0 提供。

### 实体棋子照片

- 原图：[File:HK 軍棋 Land Battle Chess.jpg](https://commons.wikimedia.org/wiki/File:HK_%E8%BB%8D%E6%A3%8B_Land_Battle_Chess.jpg)
- 作者：Unaowphm
- 许可：[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- 本地文件：[diagrams/junqi-pieces-photo.jpg](diagrams/junqi-pieces-photo.jpg)，原图未修改。

## 规则原文

### 二人军棋项目规则

- 文件：[rules/junqi-2p-competition-rules.docx](rules/junqi-2p-competition-rules.docx)
- 标题：《二人军棋项目规则》
- 发布位置：[中国大学生计算机博弈大赛网站 · 规则下载](http://computergames.caai.cn/download/rules/%e5%86%9b%e6%a3%8b%e9%a1%b9%e7%9b%ae%e8%a7%84%e5%88%99.docx)
- 说明：网页未标明具体作者和开放许可，版权归原发布方所有；这里保留原始 Word 文件供离线规则核对，未作修改。文档内的两幅图片为同一张棋盘图（本目录没有另行拆分）。

## 启动画面原图

- 文件：`splash-screen/陆军棋1.jpeg`、`陆军棋2.jpeg`、`陆军棋3.jpeg`、`陆军棋4.jpeg`、`陆军棋5.jpeg`（均为 864×1152 竖版插画候选）。
- 来源：随项目提供的启动画面候选图，仓库内未记录第三方作者或开放许可。应用使用 `陆军棋3.jpeg`（打包副本 `src/assets/splash-screen.jpg`）；如日后确认外部来源，请在此补充作者与许可信息。

## 首页战地影像（`public/media/home-reel/`）

- 五段 4.0 秒、640×360、24 fps、静音 H.264 MP4 及对应的 JPG 海报：`01-mortar-strike`（迫击炮）、`02-tank-hit`（坦克中弹）、`03-aerial-bomb`（航拍轰炸）、`04-dusk-barrage`（黄昏炮击）、`05-ammo-dump`（弹药堆殉爆）。
- 来源：本项目自制的 **Blast Lab — Five WWII battlefield explosion studies** 程序化动画。素材说明（`explosion-samples/README.md`）明确写明全部画面由程序逐帧绘制，不使用 stock footage、照片或真实弹药影像，仅作风格化战地效果研究。
- 本地文件：从工作区 `explosion-samples/clips/*.mp4` 与 `explosion-samples/posters/*-hero.jpg` 复制到 `public/media/home-reel/`；未记录第三方作者或开放许可，版权按项目自制素材处理。渲染脚本与原始画廊不属于本仓库发布内容；如需修改影像，请先在 `explosion-samples/render.py` 重新渲染并同步此目录与 `docs/MAINTENANCE.md`。

## 军种参考图与徽章棋子（v1.5.0 / v1.6.0）

- 参考图：`军种EN1.jpeg`、`军种EN2.jpeg`、`军种EN3.jpeg`、`军种EN4.jpeg`。由项目随任务提供的英文军种徽章/棋子参考图；仓库内未记录第三方作者、来源链接或开放许可。参考图中的西式军衔称呼与游戏现有英文名不完全一致，映射对照见 `Reference/军种2.md` 底部的 `Piece Symbol (EN)` 表。
- 样张与图标：`Reference/insignia-piece-samples/` 中的 12 枚透明徽章图标（`icons/*.png`）从 `军种EN4.jpeg` 的 12 个格子裁切、去除深蓝底并轻度平滑；`samples/`、`blue/`、`contact-sheet*.png` 和 `preview.html` 是基于这些图标的样张/预览，按项目自制整理素材提供。
- 运行时资源：`src/assets/insignia/*.png` 是上述 `icons/*.png` 的一一对应副本（army、battalion、bomb、brigade、commander、company、division、engineer、flag、mine、platoon、regiment）。自 **v1.6.0** 起，两种语言的**所有明子**都使用它们渲染的军种徽章皮肤：徽章窗下方的大标签在中文模式为中文棋名，English 模式为参考代码（FM…FLG），再下方为符号徽记（9…1 / B / M / F）；暗子背面在两语言都沿用原设计、不显示徽记。
- 如确认了参考图或徽章的外部作者/许可，请在此补充署名与许可说明，并同步更新 `Reference/insignia-piece-samples/README.md`。

## 规则速查文字的参考来源

[README.md](README.md) 中的中文《规则速查》是基于以下开放许可文本及上述竞赛规则原文重新整理的摘要：

- [中文维基百科《陆军棋》](https://zh.wikipedia.org/w/index.php?oldid=93254870)，CC BY-SA 4.0
- [中文维基百科《四国军棋》](https://zh.wikipedia.org/w/index.php?oldid=71916369)，CC BY-SA 4.0
- [English Wikipedia《Luzhanqi》](https://en.wikipedia.org/w/index.php?oldid=1383204181)，CC BY-SA 4.0

按 CC BY-SA 4.0 的要求，本目录内的中文说明文字及注明为衍生图的文件按同一许可提供；第三方规则文档和未注明开放许可的素材仍遵循其原有版权条件。CC BY-SA 4.0 是对原作品的许可，不表示原作者认可本项目的使用。
