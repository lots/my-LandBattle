# 示例棋谱 / Sample games

本目录会随站点一起发布到 `/samples/`，内含两份可自动播放的 AI 对 AI 示例：

- `ai-vs-ai-classic.lzq` — 经典规则，纯 AC2 记录。
- `ai-vs-ai-modern.lzq` — 现代规则，AC2 + JSON sidecar（生命、战斗、退守与疗伤）。
- `index.html` — 示例目录页；「自动播放」链接到 `../?sample=classic` / `../?sample=modern`，应用会跳过启动画面、加载对应记录并自动开始回放。

在站内首页也可以用「棋谱回放 / Record replay」手动选择下载后的 `.lzq` 文件；回放器为只读观看，双方棋子全部明示。

## 更新示例

两份 `.lzq` 的源文件同时保存在仓库根目录的 `records/`（单元测试也读取它）。重新生成 AI 对局后，请把新文件同步到本目录：

```powershell
npm run record:ai -- --rules=modern --out=records/ai-vs-ai-modern.lzq
Copy-Item records/ai-vs-ai-modern.lzq public/samples/ai-vs-ai-modern.lzq -Force
```

经典示例可用 `--rules=classic --out=records/ai-vs-ai-classic.lzq`；经典测试目前断言该示例为 76 个状态 / 75 手、红旗获胜，重新生成时请避免覆盖它，除非同时更新测试与文档。更新后请检查 `public/samples/index.html` 中的手数/时长描述，并运行 `npm test` 与站点构建。
