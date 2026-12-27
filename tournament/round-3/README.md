# 三 AI 循环赛 · Round 3 / Three-AI Round Robin

生成时间：2026-12-27T11:56:20.187Z

## 赛制

- **参赛 AI：** AI-新兵 (Recruit)、AI-老兵 (Veteran)、AI-名将 (Master)
- **规则：** 经典规则（Classic Rules），交战亮子关闭（使用当前应用默认的「不亮子」）。
- **赛制：** 双循环（Double Round Robin），每对 AI 交手两局，分别执红、执蓝；共 **6 局**。
- **种子：** 每局固定种子；种子同时决定初始阵型与 AI 抽样的随机序列，结果可复现。
- **计分：** 胜 1 分，和 0.5 分，负 0 分；得分率 = 得分 / 对局数。
- **同分排序：** 积分 → 胜局数 → 同分选手之间直接交手得分；若仍完全相同则并列（表中按名单顺序列示）。
- **AI 布阵：** 每个 AI 的阵型为「随机构建 50% / 内置阵型库范例 50%」。名将的阵型库抽取只使用守大本营原则的范例；随机分支也使用排长/连长守大本营。参赛者不读取本机用户私库，确保其他人可复现。
- **记录格式：** `.lzq`（经典规则纯 AC2）；可在站内「棋谱回放 / Record replay」打开并逐步查看。`results.json` 含种子、手数、胜负与阵型来源；`standings.csv` 是成绩表的数据版。

## 总成绩表

| 排名 | AI | 对局 | 胜 | 和 | 负 | 得分 | 得分率 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | **AI-名将** | 4 | 4 | 0 | 0 | 4 | 1.000 |
| 2 | **AI-老兵** | 4 | 2 | 0 | 2 | 2 | 0.500 |
| 3 | **AI-新兵** | 4 | 0 | 0 | 4 | 0 | 0.000 |

> 注：若多位 AI 的积分、胜局数与直接交手得分均相同，则并列；表中按名单顺序列示。胜局数相同但直接交手不同则按直接交手破同分。

## 对局记录

| 局 | 轮次 | 红方 | 蓝方 | 种子 | 手数 | 胜者（方） | 结束方式 | 红 / 蓝阵型 | 棋谱 |
| ---: | :---: | --- | --- | ---: | ---: | --- | --- | --- | --- |
| 1 | R1 | AI-新兵 | AI-老兵 | 2026122713 | 18 | AI-老兵（蓝方） | 夺旗 | 随机 / 随机 | [01-recruit-red-vs-veteran-blue.lzq](01-recruit-red-vs-veteran-blue.lzq) |
| 2 | R1 | AI-老兵 | AI-新兵 | 2026122714 | 57 | AI-老兵（红方） | 夺旗 | 随机 / 均衡阵（镜像） | [02-veteran-red-vs-recruit-blue.lzq](02-veteran-red-vs-recruit-blue.lzq) |
| 3 | R2 | AI-老兵 | AI-名将 | 2026122715 | 146 | AI-名将（蓝方） | 夺旗 | 在线均衡（镜像） / 一强两保 | [03-veteran-red-vs-master-blue.lzq](03-veteran-red-vs-master-blue.lzq) |
| 4 | R2 | AI-名将 | AI-老兵 | 2026122716 | 91 | AI-名将（红方） | 夺旗 | 随机 / 随机 | [04-master-red-vs-veteran-blue.lzq](04-master-red-vs-veteran-blue.lzq) |
| 5 | R3 | AI-名将 | AI-新兵 | 2026122717 | 43 | AI-名将（红方） | 夺旗 | 随机 / 随机 | [05-master-red-vs-recruit-blue.lzq](05-master-red-vs-recruit-blue.lzq) |
| 6 | R3 | AI-新兵 | AI-名将 | 2026122718 | 94 | AI-名将（蓝方） | 夺旗 | 防守阵 / 随机 | [06-recruit-red-vs-master-blue.lzq](06-recruit-red-vs-master-blue.lzq) |

## 复现

```powershell
npm run tournament -- tournament/round-3 --round=3
```

脚本位于 `scripts/run-tournament.ts`，默认输出到 `tournament/`；可由参数覆盖输出目录。重新运行会覆盖本目录下的棋谱与成绩文件。
