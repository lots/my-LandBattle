# 三 AI 循环赛档案 / Three-AI Round-Robin Archive

所有轮次均为经典规则、默认不亮子、每对 AI 双循环（两局、红蓝互换），共 6 局。旧轮次的棋谱与成绩文件保持原样。

## Round 1 — 2026-12-27（旧纪录，保留）

位于本目录（`tournament/`）根目录；6 份 `.lzq`、`README.md`、`standings.csv`、`results.json` 未改动。

| 排名 | AI | 对局 | 胜 | 和 | 负 | 得分 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 并列 1 | AI-新兵 | 4 | 2 | 0 | 2 | 2 |
| 并列 1 | AI-老兵 | 4 | 2 | 0 | 2 | 2 |
| 并列 1 | AI-名将 | 4 | 2 | 0 | 2 | 2 |

- [Round 1 总成绩表与对局记录](README.md)

## Round 2 — 2026-12-27（当前 AI，包含阵型库 50% 左右镜像）

位于 `tournament/round-2/`；种子 2026122707–2026122712。

| 排名 | AI | 对局 | 胜 | 和 | 负 | 得分 | 得分率 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | **AI-名将** | 4 | 3 | 0 | 1 | 3 | 0.750 |
| 2 | AI-老兵 | 4 | 2 | 0 | 2 | 2 | 0.500 |
| 3 | AI-新兵 | 4 | 1 | 0 | 3 | 1 | 0.250 |

- [Round 2 总成绩表与 6 局记录](round-2/README.md)
- [Round 2 数据（standings.csv）](round-2/standings.csv)

### 复现 Round 2

```powershell
npm run tournament -- tournament/round-2 --round=2
```

## Round 3 — 2026-12-27（当前 AI：六个内置范例 + 镜像）

位于 `tournament/round-3/`；种子 2026122713–2026122718。

| 排名 | AI | 对局 | 胜 | 和 | 负 | 得分 | 得分率 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | **AI-名将** | 4 | 4 | 0 | 0 | 4 | 1.000 |
| 2 | AI-老兵 | 4 | 2 | 0 | 2 | 2 | 0.500 |
| 3 | AI-新兵 | 4 | 0 | 0 | 4 | 0 | 0.000 |

- [Round 3 总成绩表与 6 局记录](round-3/README.md)
- [Round 3 数据（standings.csv）](round-3/standings.csv)

### 复现 Round 3

```powershell
npm run tournament -- tournament/round-3 --round=3
```

## 阵型自对弈对比（v1.8.21 新范例）

`tournament/formation-comparison/README.md` records the small equal-strength Veteran/Master screening of the two online-inspired presets vs the original Balanced formation. Veteran: both new presets won 6–2 (6 points); Master spot-check: both won 2–0. Small samples, not a definitive “best” ranking.

- [阵型对比报告](formation-comparison/README.md)
