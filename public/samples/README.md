# 示例棋谱 / Sample games

本目录会随站点一起发布到 `/samples/`，内含四份可自动播放的 AI 对 AI 示例：

- `ai-vs-ai-classic.lzq` — 经典规则，纯 AC2 记录，75 手，红方夺旗胜（种子 20261225）。
- `ai-vs-ai-modern.lzq` — 现代规则，AC2 + JSON sidecar（生命、战斗、退守与疗伤），325 手，红方夺旗胜（种子 20261225）。
- `ai-vs-ai-classic-2.lzq` — 经典规则第二局，纯 AC2，103 手，红方夺旗胜（种子 20261226）。
- `ai-vs-ai-modern-2.lzq` — 现代规则第二局，AC2 + JSON sidecar，88 手，蓝方夺旗胜（种子 20261227）。
- `index.html` — 示例目录页；四张卡片的「自动播放」分别链接到 `../?sample=classic`、`../?sample=modern`、`../?sample=classic-2`、`../?sample=modern-2`，应用会跳过启动画面并加载对应记录。开启音效时会先显示「点击开始自动播放（开启音效）」提示，点击一次后从头自动连续播放并启用全部音效（手机浏览器需要此手势才允许播放声音）；关闭音效时直接静音自动播放。

在站内首页也可以用「棋谱回放 / Record replay」手动选择下载后的 `.lzq` 文件；回放器为只读观看，双方棋子明示（大本营内的棋子默认暗置，可在选项页开启「明棋显示大本营棋子」）。

## 更新示例

四份 `.lzq` 的源文件同时保存在仓库根目录的 `records/`（单元测试也读取它们）。重新生成 AI 对局后，请把新文件同步到本目录：

```powershell
npm run record:ai -- --rules=modern --out=records/ai-vs-ai-modern.lzq
Copy-Item records/ai-vs-ai-modern.lzq public/samples/ai-vs-ai-modern.lzq -Force
```

经典示例可用 `--rules=classic --out=records/ai-vs-ai-classic.lzq`；经典测试目前断言该示例为 76 个状态 / 75 手、红旗获胜，重新生成时请避免覆盖它，除非同时更新测试与文档。第二组记录对应 `--seed=20261226`（经典）与 `--seed=20261227`（现代）；可用 `--red=recruit --blue=recruit` 复现。更新后请同步 `public/samples/` 与 `index.html` 中的手数/胜负描述，并运行 `npm test` 与站点构建。
