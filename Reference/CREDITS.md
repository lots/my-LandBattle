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

## AI 生成美术素材

启动画面与运行时军种徽章由本项目使用 Google Gemini 的 **Nano Banana** 图像模型生成，不是第三方图库、扫描件或库存素材。生成日期、完整生成链、来源说明及条款记录见 [AI-GENERATION.md](AI-GENERATION.md)。

### 启动画面

- 文件：`splash-screen/陆军棋1.jpeg`、`陆军棋2.jpeg`、`陆军棋3.jpeg`、`陆军棋4.jpeg`、`陆军棋5.jpeg`（均为 864×1152 竖版插画候选），由项目使用 Nano Banana 生成；运行时采用 `陆军棋3.jpeg` 并复制为 `src/assets/splash-screen.jpg`。
- 日期：采用的 `陆军棋3.jpeg` 生成于 2026-12-24；同组其余候选的文件时间记录为 2026-12-24 至 2026-12-25。

## 首页战地影像（`public/media/home-reel/`）

- 五段 4.0 秒、640×360、24 fps、静音 H.264 MP4 及对应的 JPG 海报：`01-mortar-strike`（迫击炮）、`02-tank-hit`（坦克中弹）、`03-aerial-bomb`（航拍轰炸）、`04-dusk-barrage`（黄昏炮击）、`05-ammo-dump`（弹药堆殉爆）。
- 来源：本项目自制的 **Blast Lab — Five WWII battlefield explosion studies** 程序化动画。素材说明（`explosion-samples/README.md`）明确写明全部画面由程序逐帧绘制，不使用 stock footage、照片或真实弹药影像，仅作风格化战地效果研究。
- 本地文件：从工作区 `explosion-samples/clips/*.mp4` 与 `explosion-samples/posters/*-hero.jpg` 复制到 `public/media/home-reel/`；未记录第三方作者或开放许可，版权按项目自制素材处理。渲染脚本与原始画廊不属于本仓库发布内容；如需修改影像，请先在 `explosion-samples/render.py` 重新渲染并同步此目录与 `docs/MAINTENANCE.md`。

## 军种参考图与徽章棋子（v1.5.0 / v1.6.0）

- 参考图：`军种EN4.jpeg` 是运行时徽章所依据的参考图，由项目于 2026-12-25 使用 Google Gemini Nano Banana 生成（完整生成链见 [AI-GENERATION.md](AI-GENERATION.md)）。`军种EN1.jpeg`–`军种EN3.jpeg` 仅作参考、不在运行时生成链中，来源尚未记录。自 v1.6.3 起游戏英文名已与参考图的西式军衔称呼一致（Field Marshal、General、Major General…），映射对照见 `Reference/军种2.md` 底部的 `Piece Symbol (EN)` 表。
- 样张与图标：`Reference/insignia-piece-samples/` 中的 12 枚透明徽章图标（`icons/*.png`）是从项目生成的 `军种EN4.jpeg` 的 12 个格子裁切、去除深蓝底并轻度平滑而来；`samples/`、`blue/`、`contact-sheet*.png` 和 `preview.html` 是基于这些图标的项目衍生样张/预览。
- 运行时资源：`src/assets/insignia/*.png` 是上述 `icons/*.png` 的 12 个对应文件（army、battalion、bomb、brigade、commander、company、division、engineer、flag、mine、platoon、regiment）。自 **v1.6.0** 起，两种语言的明子默认都使用它们渲染的军种徽章皮肤：徽章窗下方的大标签在中文模式为中文棋名，English 模式为参考代码（FM…FLG），再下方为符号徽记（9…1 / B / M / F）；暗子背面在两语言都沿用原设计、不显示徽记。自 v1.8.26 起选项页可选的「传统木刻」皮肤改用本文件下文所列的旧式木刻原图；只有「徽章」皮肤显示上述徽章窗和大标签。

## 离线 PDF 参考资料（`Reference/PDF/`，2026-12-26）

- `AncientChess_Luzhanqi_Rules_Booklet.pdf`（3 页）— 从 fichier-pdf.fr 公开副本下载的 AncientChess.com 英文小册子，© 2007 Rick Knowlton；原文件未改动，原页允许非营利的印刷/电子再分发（须完整保留版权与联系信息且不得修改）。
- `AncientChess_Luzhanqi_Rules_Booklet_Bilingual_EN_ZH.pdf`（6 页）— 本项目据上述小册子编制的英中双语参考版（原文署名保留）；属于翻译/排版衍生文件，不是未改动的原始小册子。
- `Two_Player_Luzhanqi_Competition_Rules_CN.pdf`（2 页）— 由 China Computer Game Competition 网站发布的 `junqi-2p-competition-rules.docx` 排版转换；原作者/开放许可未记录，权利归原发布方。原 DOCX 已于 v1.6.1 从本仓库移除，本 PDF 保留作规则参考。
- `Two_Player_Luzhanqi_Competition_Rules_Bilingual_EN_ZH.pdf`（4 页）— 同一竞赛规则的英中双语参考版，由项目翻译/排版；原文权利仍归原发布者。
- `Luzhanqi_Reference_Packet_EN_ZH.pdf`（5 页）与 `Luzhanqi_Reference_Packet_Bilingual_EN_ZH.pdf`（10 页）— 项目自编的参考资料包（书目、合法访问链接、许可说明、规则对照与来源；双语版为扩充版），不复制任何受版权保护的整本书正文。
- 完整说明、版本差异、完整性校验（`SHA256SUMS.txt`）与在线来源见 [PDF/README.md](PDF/README.md)。MIT 许可不覆盖这些第三方 PDF；再分发前请按各自条款核对权利。

## 传统木刻棋子皮肤（v1.8.26，v1.8.28 改用原图）

- 图案来源：**Rick Knowlton / AncientChess.com** 的 *Luzhanqi Rules Booklet*（© 2007），见本项目参考册 [PDF/AncientChess_Luzhanqi_Rules_Booklet_Bilingual_EN_ZH.pdf](PDF/AncientChess_Luzhanqi_Rules_Booklet_Bilingual_EN_ZH.pdf) 第 6 页（原英文页第 5 页的较高分辨率嵌入图 Img9–Img20）：每张照片左半为现代黑字棋子，右半为**旧式红色木质棋子**。
- 本地文件：`src/assets/woodcut/{commander,army,division,brigade,regiment,battalion,company,platoon,engineer,bomb,mine,flag}-red.png` 共 12 张，是从上述嵌入图裁出右侧旧式红色棋子并**上下翻转**（仅垂直翻转，不做左右镜像）得的原图；v1.8.30 起修正了此前 180° 旋转造成的左右镜像；对应 `-blue.png` 是同一原图经**深绿色**复色后的蓝方版本（未重画图形或文字；v1.8.31 起由靛蓝色改为深绿色）。`docs/screenshots/woodcut-skin.png` 为运行截图。
- 署名：**Rick Knowlton · AncientChess.com**（联系方式见原册 “contact” 页：www.AncientChess.com）；© 2007 Rick Knowlton。
- 权利说明：原册第一页允许非营利地自由印刷/电子分发，但要求**小册子不得修改且保留全部版权/联系信息**；本项目的木刻皮肤是从参考册提取并用于应用的改作，不当然属于该许可范围。版权仍归原作者；本项目仅作署名来源记录，不主张对原图享有著作权，亦不将 `src/assets/woodcut/` 纳入 MIT 许可。再分发或商用前请核对原册条款并联系原作者/AncientChess.com 取得许可。

## 规则速查文字的参考来源

[README.md](README.md) 中的中文《规则速查》是基于以下开放许可文本重新整理的摘要：

- [中文维基百科《陆军棋》](https://zh.wikipedia.org/w/index.php?oldid=93254870)，CC BY-SA 4.0
- [中文维基百科《四国军棋》](https://zh.wikipedia.org/w/index.php?oldid=71916369)，CC BY-SA 4.0
- [English Wikipedia《Luzhanqi》](https://en.wikipedia.org/w/index.php?oldid=1383204181)，CC BY-SA 4.0

按 CC BY-SA 4.0 的要求，本目录内的中文说明文字及注明为衍生图的文件按同一许可提供；未注明开放许可的素材仍遵循其原有版权条件。CC BY-SA 4.0 是对原作品的许可，不表示原作者认可本项目的使用。
